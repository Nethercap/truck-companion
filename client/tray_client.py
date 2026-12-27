"""
Version con icono de bandeja del sistema del cliente de Truck Dash.

Es la que se empaqueta como .exe. Corre el mismo loop de client.py en un
hilo de fondo, muestra un icono en la bandeja con el estado de conexion y el
codigo de pairing actual, y una ventana de "Setup & status" (tkinter) que
detecta la instalacion del juego, instala el plugin de telemetria con un
click, muestra el estado en vivo y permite activar el inicio con Windows.

Uso (antes de empaquetar, para probar):
  python tray_client.py
  python tray_client.py --backend wss://tu-backend.up.railway.app --web-url https://trucksim-dash.com/app/
"""

import argparse
import asyncio
import json
import logging
import os
import sys
import queue
import threading
import time
import tkinter as tk
from tkinter import filedialog
import urllib.parse
from urllib.request import Request, urlopen

import red

try:
    import pystray
    PYSTRAY_ERROR = None
except Exception as _exc:  # falta GTK, no hay AppIndicator, no hay display...
    # En Linux la bandeja no esta garantizada: GNOME no tiene uno propio y
    # depende de una extension, y pystray revienta al IMPORTARSE si no
    # encuentra backend. Morir ahi seria absurdo: la bandeja es la puerta de
    # entrada, pero el trabajo lo hacen los hilos de fondo.
    pystray = None
    PYSTRAY_ERROR = _exc
from PIL import Image, ImageDraw

import client as client_lib
import discord_presence
import local_server
import map_builder
import overlay
import partida_gps
import account
import account_sync
import plugin_installer
import tmp_players
import vtc
import win_integration
import i18n
from i18n import T

# En modo --windowed (sin consola) PyInstaller deja sys.stdout/stderr en None,
# no solo silenciados. Cualquier print() o log interno revienta con
# AttributeError al escribir en None. Se redirigen a un sumidero inofensivo.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w")

DEFAULT_WEB_URL = "https://trucksim-dash.com/app/"
# Con el relay de siempre, el link del celular va sin ?backend=: mas corto,
# y el QR sale con modulos mas grandes, que la camara lee mejor de lejos.
DEFAULT_BACKEND = "wss://truck-companion-production.up.railway.app"
URL_CUENTA = "https://trucksim-dash.com/account/"
DONATE_URL = "https://tecito.app/truckdash"  # Tecito. Vacio, el item "Apoyar" del menu no aparece

LOG_PATH = os.path.join(win_integration.base_dir(), "truckdash.log")
# Con rotacion (2 MB y dos copias) y en UTF-8: el log crecia sin limite (2,7
# MB en dos dias y medio de un usuario) y en cp1252 una ciudad o un mod con
# letras de otro alfabeto se perdia. Si al lado del .exe no se puede escribir
# (Program Files), %LOCALAPPDATA%: antes la app no arrancaba.
def _abrir_log(path):
    from logging.handlers import RotatingFileHandler
    return RotatingFileHandler(path, maxBytes=2 * 1024 * 1024, backupCount=2, encoding="utf-8")


try:
    _log_handler = _abrir_log(LOG_PATH)
except OSError:
    LOG_PATH = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "TruckDash", "truckdash.log")
    os.makedirs(os.path.dirname(LOG_PATH), exist_ok=True)
    _log_handler = _abrir_log(LOG_PATH)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", handlers=[_log_handler])
# "connection open/closed" de cada visor LAN no dice nada util.
logging.getLogger("websockets").setLevel(logging.WARNING)

GAME_LABELS = {"ats": "American Truck Simulator", "ets2": "Euro Truck Simulator 2"}

# Estados del cliente - el mismo string viaja a la web (mensaje client_status)
# para que el dashboard pueda decir "el cliente esta conectado pero el juego
# no esta abierto" en vez de un generico "waiting for telemetry".
STATUS_KEYS = ("starting", "waiting_game", "plugin_not_installed", "plugin_missing", "waiting_truck", "live")
CLOUD_KEYS = ("connecting", "connected", "offline", "reconnecting")


# El texto del icono de la bandeja va a un WCHAR[128] de Windows (szTip), y
# pystray tira ValueError si no entra. Como set_status corre adentro del bucle
# de telemetria, esa excepcion lo mataba: en castellano, "plugin_missing" +
# "Conectado" mide 129, y el cliente abierto antes que el juego se quedaba
# para siempre sin leerlo (29-09-2026).
TITULO_MAX = 127


def recortar_titulo(texto: str) -> str:
    return texto if len(texto) <= TITULO_MAX else texto[:TITULO_MAX - 3].rstrip() + "..."


def vigilar(task: asyncio.Task, nombre: str) -> asyncio.Task:
    """Deja en el log si una tarea de fondo muere. Con create_task pelado la
    excepcion queda guardada en la tarea y nadie la ve: el cliente sigue
    abierto, sin hacer nada y sin decir por que."""
    def _al_terminar(t: asyncio.Task):
        if not t.cancelled() and t.exception() is not None:
            logging.error("La tarea %s murio", nombre, exc_info=t.exception())
    task.add_done_callback(_al_terminar)
    return task


class AppState:
    def __init__(self):
        self.status = "starting"  # estado de la telemetria (ver STATUS_TEXT)
        # Si el juego estuvo abierto en esta corrida. Sin esto, el cierre
        # automatico apagaria el cliente al minuto de arrancarlo con el juego
        # todavia cerrado, que es justo lo que hace quien lo deja en el inicio
        # de Windows.
        self.vio_el_juego = False
        # Acumulador + cola de la cuenta. Sin cuenta vinculada no
        # acumula nada; ver account_sync.
        self.cuenta = account_sync.Sincronizador()
        self.status_detail: str | None = None  # diagnostico fino (ingles) cuando status == plugin_missing
        self.map_mods: dict | None = None  # {'ets2': {promods,..}|None, 'ats': {...}|None} leido de game.log.txt
        self.map_mods_read_at = 0.0
        # Nombres de los mods activos por juego: la web los manda al relay
        # solo si el camion queda fuera del mapa (un mapa que no conocemos).
        self.active_mods: dict | None = None
        # DLC de mapa instalados por juego ({'ats': ['co', ...]}), de los
        # dlc_*.scs de la carpeta del juego: la web los usa para que las
        # rutas eviten los que no tenes.
        self.map_dlcs: dict | None = None
        # Mapa armado en esta PC (map_builder.py). Rutas de los mods montados
        # por juego, el mapa armado que coincide con ellos, los juegos donde
        # la web vio el camion fuera del mapa (eso es lo que hace ofrecerlo),
        # y el armado en curso.
        self.mounted_mods: dict | None = None
        self.local_maps: dict = {}
        self.offmap_games: set = set()
        self.offmap_places: dict = {}  # juego -> destino de un trabajo que no esta en el mapa de la web
        self.cloud_viewers = None  # tableros conectados por el relay (None: no se sabe todavia)
        self.last_known_mods: dict = {}  # ultimos mods de mapa no-None por juego
        self.offmap_notified: set = set()
        self.map_build: dict | None = None  # {'game', 'step', 'error', 'out_of_memory', 'running', 'started'}
        self.map_build_cancel = threading.Event()
        self.map_build_thread: threading.Thread | None = None
        self.cloud = "connecting"  # estado de la conexion al backend (ver CLOUD_TEXT)
        self.game = None
        self.vehicle = None  # "Marca Modelo" mientras esta en vivo, para el log
        self.code = None
        self.icon = None
        self.backend_url = None
        self.web_url = DEFAULT_WEB_URL
        self.autostart_mode = False  # lanzado por el inicio automatico de Windows
        self.update_available = None  # (version, download_url, sha256) o None
        self.installs = []  # ver plugin_installer.find_game_installs()
        self.plugins_revisados_at = 0.0  # ver actualizar_plugins_viejos
        # La empresa virtual de la cuenta, si tiene, y en que modo esta (vtc.py).
        self.vtc = vtc.Vtc(lambda: win_integration.load_settings(), lambda: cuentas_visibles(),
                           self.refresh_menu)
        self.local: local_server.LocalServer | None = None  # modo LAN (ver local_server.py)
        # Si el modo LAN arranca escuchando en la red o solo en esta PC
        # (local_server.lan_al_arrancar); abrir_modo_lan lo cambia.
        self.lan_en_la_red = True
        # Rich Presence de Discord: se prende desde Ajustes, apagado por defecto.
        self.discord = discord_presence.DiscordPresence()
        # El GPS del juego leido de la partida guardada (partida_gps.py), del
        # juego en vivo, o None. Solo con el ajuste prendido (read_saves):
        # vigilar_partidas lo llena y el dato a la web lo lleva en gameGps.
        self.gps_partida: dict | None = None
        # El ajuste de leer la partida (True, False o None si nadie contesto),
        # para `readSaves` del client_status: aca y no del disco, porque
        # publish_status lo mira una vez por segundo.
        self.leer_partidas: bool | None = None
        # Overlay en el juego (overlay.py): apagado por defecto. La ventana
        # lee la esquina y el tamano de aca, sin ir al disco en cada cuadro.
        self.overlay_data = overlay.OverlayData()
        # Las mismas claves que win_integration.overlay_settings().
        self.overlay_layout = {"corner": overlay.DEFAULT_CORNER, "size": overlay.DEFAULT_SIZE,
                               "items": overlay.ITEMS_POR_DEFECTO, "pos": None, "screen": None,
                               "opacity": overlay.DEFAULT_OPACITY}
        self.overlay = overlay.Overlay(self.overlay_data, lambda: self.overlay_layout,
                                       lambda: (T("overlay_remaining"), T("overlay_arrival"),
                                                T("overlay_arrival_game"), self.aviso_giro(),
                                                T("overlay_compass")))
        # Arrastrado en el modo Mover: queda en esa posicion, en el juego o
        # fuera de el (overlay.lugar_al_soltar); estirado desde la esquina o
        # con la rueda, con ese tamano.
        self.overlay.al_mover = lambda cambios: set_overlay_layout(**cambios)
        self.overlay.al_redimensionar = lambda tamano: set_overlay_layout(size=tamano)
        # Tecla rapida que prende y apaga el overlay desde el juego.
        self.overlay_tecla = overlay.TeclaRapida(lambda: tecla_del_overlay())

    def aviso_giro(self) -> str:
        """La pista del overlay sin tablero, con la tecla que lo esconde: el
        overlay prendido sin tablero quedaba en el juego y no se sabia como
        sacarlo (Discord, 21-10)."""
        texto = T("overlay_turn_hint")
        tecla = getattr(getattr(self, "overlay_tecla", None), "actual", "")
        return f"{texto} {T('overlay_hide_hint', combo=overlay.nombre_tecla(tecla))}" if tecla else texto

    def status_text(self) -> str:
        text = T(f"status_{self.status}") if self.status in STATUS_KEYS else self.status
        if self.status == "live" and self.game:
            text = T("status_live_playing", game=GAME_LABELS.get(self.game, self.game))
        cloud = T(f"cloud_{self.cloud}") if self.cloud in CLOUD_KEYS else self.cloud
        return f"{text} ({cloud})"

    def refresh_title(self):
        if self.icon:
            code_part = f" - code {self.code}" if self.code else ""
            self.icon.title = recortar_titulo(f"Truck Dash{code_part} - {self.status_text()}")

    def refresh_menu(self):
        if self.icon is not None:
            try:
                self.icon.update_menu()
            except Exception:
                pass

    def set_status(self, status: str, game: str | None = None, vehicle: str | None = None):
        changed = status != self.status or game != self.game
        # Una linea por cambio, no por frame: sin esto un log no dice si el
        # tablero llego a estar en vivo ni con que vehiculo (los autos de
        # ATS 1.61 usan los mismos canales que el camion).
        if changed or vehicle != self.vehicle:
            detalle = ", ".join(p for p in (game, vehicle) if p)
            logging.info("Status: %s%s", status, f" ({detalle})" if detalle else "")
        if status == "live" and self.status != "live":
            # Sin el juego se lee la empresa cada 15 minutos: al empezar a
            # manejar, el pase del mapa en vivo pudo haber vencido.
            self.vtc.despertar()
        self.status = status
        self.game = game
        self.vehicle = vehicle
        self.refresh_title()
        return changed

    def set_cloud(self, cloud: str):
        self.cloud = cloud
        self.refresh_title()

    def set_code(self, code: str | None):
        self.code = code

    def refresh_installs(self):
        try:
            self.installs = plugin_installer.find_game_installs()
        except Exception:
            logging.exception("Failed to detect game installs")
            self.installs = []
        # Carpetas agregadas a mano (instalaciones fuera de Steam)
        for bin_dir in win_integration.load_settings().get("extra_game_dirs", []):
            # tiene_ejecutable y no isdir: una carpeta que quedo vacia tras
            # desinstalar el juego no es una instalacion, y mostrarla solo
            # suma una fila que no se puede usar.
            if (plugin_installer.tiene_ejecutable(bin_dir)
                    and not any(plugin_installer.same_dir(i["bin_dir"], bin_dir) for i in self.installs)):
                self.installs.append(plugin_installer.describe_install(
                    plugin_installer.game_for_bin_dir(bin_dir), bin_dir, origen="manual"))
        try:
            dlcs = client_lib.read_installed_dlcs(self.installs)
        except Exception:
            logging.exception("read_installed_dlcs failed")
            dlcs = self.map_dlcs
        if dlcs != self.map_dlcs:
            logging.info("Map DLCs detected: %s", {g: len(v) for g, v in (dlcs or {}).items()})
        self.map_dlcs = dlcs
        return self.installs

    def any_plugin_installed(self) -> bool:
        return any(i["state"] in ("installed", "outdated") or i.get("other_plugin")
                   for i in self.installs)


state = AppState()


def make_icon_image():
    # Logo real (mismo que la web), empaquetado como data - con fallback al
    # dibujo generico si no esta (ej. corriendo desde fuente sin assets).
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    for candidate in (os.path.join(base, "assets", "icon.png"), os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "icon.png")):
        if os.path.exists(candidate):
            try:
                return Image.open(candidate).convert("RGBA").resize((64, 64), Image.LANCZOS)
            except Exception:
                pass
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.ellipse((2, 2, size - 2, size - 2), fill=(59, 158, 255, 255))
    draw.rectangle((16, 26, 48, 42), fill=(255, 255, 255, 255))
    draw.rectangle((16, 18, 34, 26), fill=(255, 255, 255, 255))
    draw.ellipse((18, 40, 28, 50), fill=(30, 30, 30, 255))
    draw.ellipse((36, 40, 46, 50), fill=(30, 30, 30, 255))
    return img


def show_text_dialog(title: str, message: str, copy_value: str | None = None):
    def _show():
        root = tk.Tk()
        root.title(title)
        root.attributes("-topmost", True)
        root.resizable(False, False)
        tk.Label(root, text=message, padx=12, justify="left").pack(pady=(12, 6))
        if copy_value:
            entry = tk.Entry(root, width=max(40, min(90, len(copy_value) + 2)), justify="center")
            entry.insert(0, copy_value)
            entry.pack(padx=12, pady=(0, 6))
            entry.focus()
            entry.select_range(0, tk.END)
            root.clipboard_clear()
            root.clipboard_append(copy_value)
            tk.Label(root, text=T("copied"), fg="#4caf50", padx=12).pack()
        tk.Button(root, text=T("close"), command=root.destroy, padx=20, pady=4).pack(pady=12)
        root.mainloop()

    threading.Thread(target=_show, daemon=True).start()


def abrir_ajustes_de_red() -> None:
    """Configuracion de Windows > Red, donde se cambia el perfil a Privada."""
    try:
        os.startfile("ms-settings:network-status")
    except (AttributeError, OSError):
        logging.exception("No se pudo abrir la configuracion de red")


def abrir_navegador(url: str) -> None:
    """Toda apertura del navegador pasa por aca (ver
    win_integration.open_in_browser: bajo Proton, webbrowser tiraba abajo el
    cliente). Si no se pudo lanzar nada, la direccion queda en pantalla y en
    el portapapeles.

    Bajo Wine la direccion se muestra siempre: que winebrowser arranque no
    dice nada, porque lanza el navegador del lado de Linux sin esperarlo. Con
    Proton, xdg-open corre adentro del contenedor de Steam y puede no llegar
    al navegador de la sesion (paso en Reddit con Zen), y el boton quedaba
    mudo."""
    try:
        abierto = win_integration.open_in_browser(url)
    except Exception:
        logging.exception("Could not open the browser")
        abierto = False
    if not abierto:
        show_text_dialog("Truck Dash", T("dlg_open_manually"), copy_value=url)
    elif win_integration.is_wine():
        show_text_dialog("Truck Dash", T("dlg_open_if_not_opened"), copy_value=url)


# ---------------------------------------------------------------------------
# Ventana de Setup & status (tkinter, en su propio hilo, una sola instancia)
# ---------------------------------------------------------------------------

_setup_window_open = False
_setup_window_lock = threading.Lock()

BG = "#14171c"
FG = "#f2f3f5"
MUTED = "#9aa4b2"
PAUSA_APROBACION = 3  # segundos entre consultas al vincular

# Cuanto tiene que estar ausente la memoria compartida para dar el juego por
# cerrado. Es holgado a proposito: el costo de equivocarse para arriba es
# esperar un minuto de mas antes de soltar el prefijo de Proton, y el de
# equivocarse para abajo es cerrarse encima de alguien que esta jugando.
GRACIA_CIERRE = 60

# La seccion de cuenta esta escrita y probada, pero apagada hasta haber
# manejado de verdad con ella y comprobado que los kilometros del perfil
# coinciden con los del juego. Anunciar viajes guardados y que los numeros
# esten corridos es peor que no tenerlos.
#
# Se puede prender sin tocar el codigo:
#     set TRUCKDASH_CUENTAS=1  (Windows)   export TRUCKDASH_CUENTAS=1 (Linux)
# Asi la prueba no pasa por editar un archivo que despues hay que acordarse
# de volver atras antes de publicar.
# Encendidas desde la 1.5.27. TRUCKDASH_CUENTAS=0 las esconde (para probar
# como se ve el cliente sin ellas).
CUENTAS_VISIBLES = os.environ.get("TRUCKDASH_CUENTAS", "1") != "0"


def cuentas_visibles() -> bool:
    """Prendidas en este build y no apagadas desde el relay (ver
    aplicar_interruptor)."""
    return CUENTAS_VISIBLES and account.cuentas_encendidas(win_integration.load_settings())


def aplicar_interruptor(data: dict) -> None:
    """Lo que dice /version del relay sobre las cuentas. Solo se escribe si
    cambio, y un relay viejo (sin el campo) no toca nada."""
    valor = data.get("accounts") if isinstance(data, dict) else None
    if not isinstance(valor, bool):
        return
    settings = win_integration.load_settings()
    if account.cuentas_encendidas(settings) == valor:
        return
    settings[account.CLAVE_INTERRUPTOR] = valor
    win_integration.save_settings(settings)
    logging.info("Cuentas %s desde el relay", "encendidas" if valor else "apagadas")


def debe_cerrarse(vio_el_juego: bool, opcion_activa: bool,
                  sin_memoria_desde: float | None, ahora: float) -> bool:
    """Si corresponde cerrar el cliente porque el juego se fue.

    Las tres condiciones tienen que darse juntas, y cada una tapa una forma
    distinta de cerrarse cuando no hay que hacerlo:

    - El juego estuvo abierto en esta corrida. Si no, el cliente dejado en el
      inicio de Windows se apagaria solo al minuto, antes de que nadie juegue.
    - La opcion esta activa. Viene prendida solo bajo Proton.
    - La memoria compartida lleva un rato ausente. Que falte UN momento no
      alcanza: aparece y desaparece entre cargas de partida.
    """
    if not (vio_el_juego and opcion_activa) or sin_memoria_desde is None:
        return False
    return (ahora - sin_memoria_desde) > GRACIA_CIERRE
BLUE = "#3b9eff"
GREEN = "#4caf50"
ORANGE = "#ff8a3d"
RED = "#ff6b6b"
CARD = "#1a2130"  # el recuadro de la cuenta


def open_account_menu_item(icon=None, item=None):
    """Con cuenta, a la web de la cuenta; sin cuenta, a Setup, que es donde
    se vincula y donde esta la explicacion."""
    if account.token_guardado(win_integration.load_settings()):
        abrir_navegador(URL_CUENTA)
    else:
        open_setup_window()


def leer_partidas_prendido() -> bool:
    return win_integration.load_settings().get(partida_gps.CLAVE_AJUSTE) is True


def vigia_de_partidas() -> partida_gps.Vigia:
    """Con los dos lugares donde el juego guarda: Documentos y, los perfiles
    de Steam Cloud, la carpeta de Steam."""
    return partida_gps.Vigia(client_lib.documents_folder(), plugin_installer.steam_roots())


CLAVE_CARPETAS_DE_DATOS = "game_data_dirs"


def cargar_carpetas_de_datos() -> None:
    """Las carpetas elegidas en Setup (client.documents_for), de los ajustes."""
    guardadas = win_integration.load_settings().get(CLAVE_CARPETAS_DE_DATOS)
    client_lib.carpetas_elegidas.clear()
    if isinstance(guardadas, dict):
        client_lib.carpetas_elegidas.update({g: r for g, r in guardadas.items()
                                             if g in client_lib.GAME_DATA_DIRS and isinstance(r, str) and r})


def guardar_carpetas_de_datos(nuevas: dict) -> None:
    """Elegir la de Documentos saca la que estaba: no queda nada guardado."""
    settings = win_integration.load_settings()
    guardadas = settings.get(CLAVE_CARPETAS_DE_DATOS)
    guardadas = dict(guardadas) if isinstance(guardadas, dict) else {}
    docs = client_lib.documents_folder()
    for game, raiz in nuevas.items():
        if plugin_installer.same_dir(raiz, docs):
            guardadas.pop(game, None)
        else:
            guardadas[game] = raiz
    settings[CLAVE_CARPETAS_DE_DATOS] = guardadas
    win_integration.save_settings(settings)
    cargar_carpetas_de_datos()


def vigilar_partidas(cada_s: float = 3.0) -> None:
    """Hilo propio: con el ajuste prendido y el juego en vivo, mira la
    partida mas nueva y la relee cuando cambia (partida_gps.Vigia). Solo lee.
    Descifrar y recorrer una partida grande lleva hasta un segundo: aca, y no
    en el bucle de la telemetria."""
    vigia = vigia_de_partidas()
    while True:
        try:
            if leer_partidas_prendido() and state.status == "live" and state.game:
                vigia.documentos = client_lib.documents_for(state.game)
                state.gps_partida = vigia.mirar(state.game, time.time())
            else:
                state.gps_partida = None
        except Exception:
            logging.exception("Fallo leyendo la partida guardada")
        time.sleep(cada_s)


def guardar_leer_partidas(valor: bool) -> None:
    settings = win_integration.load_settings()
    settings[partida_gps.CLAVE_AJUSTE] = bool(valor)
    win_integration.save_settings(settings)
    state.leer_partidas = bool(valor)
    if not valor:
        state.gps_partida = None
    logging.info("Leer la partida guardada para el GPS: %s", "si" if valor else "no")


def preguntar_leer_partidas() -> None:
    """El aviso de la primera vez (Discord 15-11): leer la partida para
    seguir el GPS del juego, si o no. Espera a que se pueda mostrar
    (partida_gps.hay_que_preguntar). Cerrarlo sin contestar no guarda nada y
    vuelve a preguntar en el proximo arranque. Despues se cambia en Setup."""
    while True:
        settings = win_integration.load_settings()
        if partida_gps.CLAVE_AJUSTE in settings:
            return
        if partida_gps.hay_que_preguntar(settings, _setup_window_open, state.autostart_mode, state.vio_el_juego):
            break
        time.sleep(5)
    root = tk.Tk()
    root.title(T("read_saves_title"))
    root.attributes("-topmost", True)
    root.resizable(False, False)
    root.configure(bg=BG)
    tk.Label(root, text=T("read_saves_title"), bg=BG, fg=FG, font=("Segoe UI", 12, "bold"),
             padx=16).pack(anchor="w", pady=(14, 4))
    tk.Label(root, text=T("read_saves_question"), bg=BG, fg=FG, wraplength=460, justify="left",
             padx=16).pack(anchor="w", pady=(0, 10))
    botones = tk.Frame(root, bg=BG, padx=16, pady=12)
    botones.pack(fill="x")

    def contestar(valor):
        guardar_leer_partidas(valor)
        root.destroy()

    tk.Button(botones, text=T("read_saves_yes"), command=lambda: contestar(True), bg=BLUE, fg="white",
              relief="flat", padx=14, pady=4).pack(side="right")
    tk.Button(botones, text=T("read_saves_no"), command=lambda: contestar(False), relief="flat",
              padx=14, pady=4).pack(side="right", padx=8)

    # Contestada en Setup mientras esta abierta (Setup la muestra tambien):
    # se cierra sola, sin volver a guardar.
    def mirar():
        if partida_gps.CLAVE_AJUSTE in win_integration.load_settings():
            root.destroy()
        else:
            root.after(2000, mirar)

    root.after(2000, mirar)
    root.mainloop()


def anunciar_cuentas(icon) -> bool:
    """Una sola vez, a quien ya usaba el cliente antes de las cuentas: un
    aviso de Windows de que existen y donde se vinculan. Quien recien
    instala ve la explicacion en Setup, que se abre sola la primera vez.
    Devuelve si aviso."""
    settings = win_integration.load_settings()
    if (not cuentas_visibles() or settings.get("accounts_announced")
            or account.token_guardado(settings) or not settings.get("first_run_done")):
        return False
    settings["accounts_announced"] = True
    win_integration.save_settings(settings)
    try:
        icon.notify(T("notify_accounts"), "Truck Dash")
    except Exception as exc:  # bajo Wine o sin soporte de avisos: no pasa nada
        logging.info("No se pudo mostrar el aviso de cuentas: %s", exc)
    return True


def texto_menu(clave: str):
    """Texto de un item de la bandeja que se traduce al abrir el menu, no al
    arrancar: asi el idioma elegido en Setup vale enseguida."""
    return lambda item: T(clave)


def vtc_en_el_menu(item=None) -> str:
    """El item de la bandeja: para quien cuentan los trabajos ahora."""
    empresa = state.vtc.actual
    quien = f"[{empresa['tag']}]" if empresa and empresa["mode"] == "vtc" else T("vtc_personal")
    return T("menu_vtc", who=quien)


def poner_modo_vtc_desde_el_menu(modo: str) -> None:
    """En un hilo: la API puede tardar, y el de la bandeja es el del menu."""
    def cambiar():
        if not state.vtc.poner_modo(modo) and state.icon is not None:
            try:
                state.icon.notify(T("vtc_failed"), "Truck Dash")
            except Exception as exc:
                logging.info("No se pudo mostrar el aviso de la VTC: %s", exc)
    threading.Thread(target=cambiar, daemon=True).start()


def menu_vtc():
    """Solo con una empresa virtual en la cuenta."""
    def opcion(texto, modo):
        return pystray.MenuItem(texto, lambda icon, item: poner_modo_vtc_desde_el_menu(modo), radio=True,
                                checked=lambda item: bool(state.vtc.actual) and state.vtc.actual["mode"] == modo)

    def nombre(item):
        empresa = state.vtc.actual
        return f"[{empresa['tag']}] {empresa['name']}".strip() if empresa else ""
    return pystray.MenuItem(vtc_en_el_menu, pystray.Menu(opcion(nombre, "vtc"), opcion(texto_menu("vtc_personal"), "personal")),
                            visible=lambda item: state.vtc.actual is not None)


def set_client_language(codigo: str) -> None:
    """Idioma del cliente elegido en Setup ("auto" = el de Windows)."""
    settings = win_integration.load_settings()
    settings["language"] = codigo
    win_integration.save_settings(settings)
    i18n.set_language(codigo)
    logging.info("Idioma del cliente: %s (%s)", codigo, i18n.LANG)
    state.refresh_title()
    state.refresh_menu()


def open_setup_window(icon=None, item=None):
    global _setup_window_open
    with _setup_window_lock:
        if _setup_window_open:
            return
        _setup_window_open = True
    threading.Thread(target=_setup_window_main, daemon=True).start()


def _setup_window_main():
    global _setup_window_open
    try:
        # Al cambiar el idioma la ventana se cierra y se vuelve a abrir, ya
        # escrita en el idioma nuevo.
        while True:
            ventana = SetupWindow()
            ventana.run()
            if not ventana.reabrir:
                break
    except Exception:
        logging.exception("Setup window crashed")
    finally:
        with _setup_window_lock:
            _setup_window_open = False


class SetupWindow:
    def __init__(self):
        self.root = tk.Tk()
        self.reabrir = False
        self.root.title(T("win_title", v=client_lib.CLIENT_VERSION))
        self.root.configure(bg=BG)
        self.root.resizable(False, False)
        self.root.attributes("-topmost", True)
        self.root.after(300, lambda: self.root.attributes("-topmost", False))
        self.install_rows = []
        # Los hilos no tocan Tk: dejan una funcion aca y la corre el hilo
        # principal. root.after() desde otro hilo no es seguro, y falla de
        # una forma que en un build sin consola no se ve nunca.
        self._cola = queue.Queue()
        self._armar_scroll()
        self.build()
        self._bombear_cola()

    # --- scroll ---
    # Con la seccion de cuenta la ventana pasa los 1000 px, y en una laptop
    # de 768 se cortaba abajo, justo los botones de actualizar y cerrar. Las
    # secciones van en un marco con scroll; la barra de actualizacion y el pie
    # quedan fijos abajo, siempre a la vista. Sin pantalla chica no hay barra.

    def _armar_scroll(self):
        self.abajo = tk.Frame(self.root, bg=BG)
        self.abajo.pack(side="bottom", fill="x")
        marco = tk.Frame(self.root, bg=BG)
        marco.pack(side="top", fill="both", expand=True)
        self._canvas = tk.Canvas(marco, bg=BG, highlightthickness=0, bd=0)
        self._barra = tk.Scrollbar(marco, orient="vertical", command=self._canvas.yview)
        self._canvas.configure(yscrollcommand=self._barra.set)
        self._canvas.pack(side="left", fill="both", expand=True)
        self.body = tk.Frame(self._canvas, bg=BG)
        self._ventana_body = self._canvas.create_window((0, 0), window=self.body, anchor="nw")
        # El contenido toma el ancho del canvas: el pie (fuera del scroll)
        # puede ser mas ancho que las secciones, y quedaba una franja vacia.
        self._canvas.bind("<Configure>", lambda e: self._canvas.itemconfigure(
            self._ventana_body, width=e.width))
        self.body.bind("<Configure>", self._ajustar_alto)
        self.abajo.bind("<Configure>", self._ajustar_alto)
        # La toplevel esta en los bindtags de todos sus widgets: la rueda
        # funciona sobre cualquiera. Button-4/5 es la rueda en Linux.
        self.root.bind("<MouseWheel>", lambda e: self._rueda(-1 if e.delta > 0 else 1))
        self.root.bind("<Button-4>", lambda e: self._rueda(-1))
        self.root.bind("<Button-5>", lambda e: self._rueda(1))

    def _alto_disponible(self) -> int:
        """Lo que entra en la pantalla, descontando barra de tareas y titulo."""
        return self.root.winfo_screenheight() - 120

    def con_scroll(self) -> bool:
        return bool(self._barra.winfo_manager())

    def _ajustar_alto(self, _evento=None):
        ancho, alto = self.body.winfo_reqwidth(), self.body.winfo_reqheight()
        tope = max(300, self._alto_disponible() - self.abajo.winfo_reqheight())
        self._canvas.configure(width=ancho, height=min(alto, tope),
                               scrollregion=(0, 0, ancho, alto))
        if alto > tope:
            if not self.con_scroll():
                self._barra.pack(side="right", fill="y")
        elif self.con_scroll():
            self._barra.pack_forget()
            self._canvas.yview_moveto(0)

    def _rueda(self, pasos):
        if self.con_scroll():
            self._canvas.yview_scroll(pasos * 3, "units")

    def label(self, parent, text, **kw):
        opts = dict(bg=BG, fg=FG, anchor="w", justify="left")
        opts.update(kw)
        return tk.Label(parent, text=text, **opts)

    def button(self, parent, text, command, primary=False, **kw):
        opts = dict(command=command, padx=12, pady=3, relief="flat", cursor="hand2",
                    bg=BLUE if primary else "#262b33", fg="#fff", activebackground="#2b8ef0" if primary else "#333940", activeforeground="#fff")
        opts.update(kw)
        return tk.Button(parent, text=text, **opts)

    def section(self, title):
        frame = tk.Frame(self.body, bg=BG, padx=16, pady=8)
        frame.pack(fill="x")
        self.label(frame, title, fg=ORANGE, font=("Segoe UI", 10, "bold")).pack(anchor="w")
        return frame

    def build(self):
        header = tk.Frame(self.body, bg=BG, padx=16, pady=12)
        header.pack(fill="x")
        self.label(header, "Truck Dash", font=("Segoe UI", 16, "bold")).pack(side="left")
        self.label(header, T("tagline"), fg=MUTED).pack(side="left")

        # --- Estado de conexion ---
        status_frame = self.section(T("sec_status"))
        self.status_label = self.label(status_frame, "", wraplength=520)
        self.status_label.pack(anchor="w", pady=(4, 2))
        code_row = tk.Frame(status_frame, bg=BG)
        code_row.pack(anchor="w", pady=(2, 4))
        self.label(code_row, T("pairing_code"), fg=MUTED).pack(side="left")
        self.code_label = self.label(code_row, "-", font=("Consolas", 14, "bold"), fg=BLUE)
        self.code_label.pack(side="left")
        self.button(code_row, T("copy"), self.copy_code).pack(side="left", padx=(10, 4))
        self.button(code_row, T("new_code"), self.new_code).pack(side="left", padx=4)
        self.button(code_row, T("open_dashboard"), self.open_dashboard, primary=True).pack(side="left", padx=4)
        # QR del link con el codigo: la camara del celular abre el tablero ya
        # conectado, sin tipear ocho letras (auditoria del 12-10). Anda por
        # internet; el de la misma WiFi esta abajo, en Modo LAN.
        phone_row = tk.Frame(status_frame, bg=BG)
        phone_row.pack(anchor="w", pady=(4, 0), fill="x")
        self.phone_qr_label = tk.Label(phone_row, bg=BG)
        self.phone_qr_label.pack(side="left", padx=(0, 12))
        self.label(phone_row, T("phone_hint"), fg=MUTED, wraplength=400).pack(side="left", anchor="n")
        self._phone_qr_url = None
        self.render_phone_qr()

        # Seguir el GPS del juego, si nadie contesto: preguntar_leer_partidas
        # espera a que Setup se cierre, y quien arma el mapa lo deja abierto
        # toda la sesion (log del 20-12: la pregunta salio media hora despues
        # de cerrar el juego, y mientras tanto la web no seguia el pin).
        self.saves_box = None
        if partida_gps.CLAVE_AJUSTE not in win_integration.load_settings():
            self.saves_box = self.build_read_saves_question()

        # --- Cuenta ---
        # Opcional a proposito: todo el cliente funciona sin vincular nada, y
        # esto solo agrega que los viajes queden guardados. Va arriba, despues
        # del estado: es lo nuevo, y abajo de las opciones nadie la veia.
        if cuentas_visibles():
            self.build_account_section()

        # --- Modo LAN ---
        lan_frame = self.section(T("sec_lan"))
        lan_row = tk.Frame(lan_frame, bg=BG)
        lan_row.pack(anchor="w", pady=(4, 0), fill="x")
        self.qr_label = tk.Label(lan_row, bg=BG)
        self.qr_label.pack(side="left", padx=(0, 12))
        lan_text = tk.Frame(lan_row, bg=BG)
        lan_text.pack(side="left", fill="x", expand=True)
        self.lan_url_label = self.label(lan_text, "", fg=BLUE, font=("Consolas", 11, "bold"), wraplength=380)
        self.lan_url_label.pack(anchor="w")
        self.lan_hint_label = self.label(lan_text, T("lan_hint"), fg=MUTED, wraplength=380)
        self.lan_hint_label.pack(anchor="w", pady=(4, 0))
        lan_btns = tk.Frame(lan_text, bg=BG)
        lan_btns.pack(anchor="w", pady=(6, 0))
        # Hasta que se prende, el modo LAN solo atiende a esta PC: este boton
        # lo abre a la red (abrir_modo_lan) y ahi Windows pregunta por el
        # firewall. Copiar la direccion recien sirve despues.
        self.lan_on_btn = self.button(lan_btns, T("lan_turn_on"), self.turn_on_lan, primary=True)
        self.copy_lan_btn = self.button(lan_btns, T("copy_address"), self.copy_lan_url)
        self.copy_lan_btn.pack(side="left")
        # Los dos puertos, aca y no solo en el README: es donde esta la
        # persona cuando el tablero carga y se queda vacio, que parece un
        # cliente roto y no un puerto cerrado.
        self.label(lan_frame, T("lan_ports"), fg=MUTED, wraplength=520).pack(
            anchor="w", pady=(6, 0))
        # Red en Publica: casi siempre es por eso que el celular no conecta.
        self.lan_public_frame = tk.Frame(lan_frame, bg=BG)
        self.label(self.lan_public_frame, T("lan_public_network"), fg=ORANGE, wraplength=520,
                   justify="left").pack(anchor="w")
        self.button(self.lan_public_frame, T("lan_network_settings"),
                    abrir_ajustes_de_red).pack(anchor="w", pady=(4, 0))
        # La copia de la web que se sirve no se pudo actualizar (local_server.copia_vieja,
        # Discord 21-11): el celular la abre igual, pero vieja, y sin esto nada lo decia.
        self.lan_copy_label = self.label(lan_frame, "", fg=ORANGE, wraplength=520, justify="left")
        self.open_here_btn = self.button(lan_btns, T("open_here"), self.open_lan_here)
        self.open_here_btn.pack(side="left", padx=6)
        # Y para volver atras: el celular deja de llegar y Windows no pregunta mas.
        self.lan_off_btn = self.button(lan_btns, T("lan_turn_off"), self.turn_off_lan)
        self.render_lan()

        # --- Juegos / plugin ---
        self.games_frame = self.section(T("sec_games"))
        self.games_body = tk.Frame(self.games_frame, bg=BG)
        self.games_body.pack(fill="x", pady=(4, 0))
        self.render_installs()
        row = tk.Frame(self.games_frame, bg=BG)
        row.pack(anchor="w", pady=(6, 0))
        self.button(row, T("add_game_folder"), self.add_game_folder).pack(side="left")
        self.button(row, T("rescan"), self.rescan).pack(side="left", padx=6)
        self.label(self.games_frame, T("plugin_note", v=plugin_installer.PLUGIN_DLL_VERSION), fg=MUTED, wraplength=520).pack(anchor="w", pady=(6, 0))

        # --- Mapa armado en la PC ---
        # Con cada juego instalado, aunque no haya mods: sin ellos dice donde
        # los busco y deja volver a leerlos (Discord 12-11: un usuario con el
        # juego instalado no veia la seccion y no habia forma de saber por que).
        self.local_map_frame = self.section(T("sec_local_map"))
        self.local_map_body = tk.Frame(self.local_map_frame, bg=BG)
        self.local_map_body.pack(fill="x", pady=(4, 0))
        self._local_map_sig = None
        self.render_local_map()

        # --- Opciones ---
        options = self.section(T("sec_options"))
        fila = tk.Frame(options, bg=BG)
        fila.pack(anchor="w", pady=(4, 2))
        # "Language" entre parentesis si el cliente esta en otro idioma: quien
        # lo ve en uno que no entiende igual encuentra donde cambiarlo.
        etiqueta = T("language") + ("" if i18n.LANG == "en" else " (Language)")
        self.label(fila, etiqueta, fg=MUTED).pack(side="left", padx=(0, 8))
        opciones = [("auto", T("language_auto"))] + list(i18n.LANGUAGE_NAMES.items())
        elegido = win_integration.load_settings().get("language")
        elegido = elegido if elegido in i18n.LANGUAGE_NAMES else "auto"
        por_texto = {texto: clave for clave, texto in opciones}
        self.language_var = tk.StringVar(master=self.root, value=dict(opciones)[elegido])
        menu = tk.OptionMenu(fila, self.language_var, *por_texto,
                             command=lambda texto: self.change_language(por_texto[texto]))
        menu.configure(bg="#262b33", fg=FG, activebackground="#2f3540", activeforeground=FG,
                       highlightthickness=0, bd=0)
        menu["menu"].configure(bg="#262b33", fg=FG)
        menu.pack(side="left")
        self.autostart_var = tk.BooleanVar(value=win_integration.is_autostart_enabled())
        chk = tk.Checkbutton(options, text=T("autostart"), variable=self.autostart_var,
                             command=self.toggle_autostart, bg=BG, fg=FG, selectcolor="#262b33", activebackground=BG, activeforeground=FG)
        chk.pack(anchor="w", pady=(4, 0))
        if not win_integration.exe_path():
            chk.configure(state="disabled")
            self.label(options, T("autostart_packaged_only"), fg=MUTED).pack(anchor="w")

        # Rich Presence: apagado por defecto, lo que se publica lo ve cualquiera
        # que mire el perfil (ver discord_presence.py).
        self.discord_var = tk.BooleanVar(value=bool(win_integration.load_settings().get("discord_presence")))
        dchk = tk.Checkbutton(options, text=T("discord_presence"), variable=self.discord_var,
                              command=self.toggle_discord, bg=BG, fg=FG, selectcolor="#262b33",
                              activebackground=BG, activeforeground=FG, wraplength=520, justify="left")
        dchk.pack(anchor="w", pady=(2, 0))
        if not discord_presence.APPLICATION_ID:
            dchk.configure(state="disabled")

        # Leer la partida guardada para seguir el GPS del juego (partida_gps.py):
        # se pregunta la primera vez (preguntar_leer_partidas) y se cambia aca.
        self.saves_var = tk.BooleanVar(value=leer_partidas_prendido())
        schk = tk.Checkbutton(options, text=T("read_saves_option"), variable=self.saves_var,
                              command=self.toggle_read_saves, bg=BG, fg=FG, selectcolor="#262b33",
                              activebackground=BG, activeforeground=FG, wraplength=520, justify="left")
        schk.pack(anchor="w", pady=(2, 0))

        # Bajo Proton el cliente retiene el wineserver del prefijo y Steam
        # sigue viendo el juego como "Running". Por eso viene activado ahi y
        # apagado en Windows, donde quedarse en la bandeja es lo mejor.
        self.quit_var = tk.BooleanVar(value=win_integration.quit_on_game_close_enabled())
        qchk = tk.Checkbutton(options, text=T("quit_on_game_close"), variable=self.quit_var,
                              command=self.toggle_quit_on_game_close, bg=BG, fg=FG,
                              selectcolor="#262b33", activebackground=BG, activeforeground=FG,
                              wraplength=520, justify="left")
        qchk.pack(anchor="w", pady=(2, 0))

        # Prendido por defecto. Se apaga para quien abre el tablero en el
        # celular o en otra PC: ahi la ventana en la maquina donde juega no
        # aporta nada, y bajo gamescope ademas le roba el foco al juego, que
        # deja de recibir teclas hasta que hace clic de vuelta (issue #6).
        self.dashboard_var = tk.BooleanVar(value=win_integration.open_dashboard_enabled())
        bchk = tk.Checkbutton(options, text=T("open_dashboard_on_start"), variable=self.dashboard_var,
                              command=self.toggle_open_dashboard, bg=BG, fg=FG,
                              selectcolor="#262b33", activebackground=BG, activeforeground=FG,
                              wraplength=520, justify="left")
        bchk.pack(anchor="w", pady=(2, 0))

        # --- Overlay en el juego (overlay.py) ---
        # Seccion propia. Solo Windows: bajo Wine las ventanas transparentes
        # que dejan pasar el clic no andan.
        if win_integration.overlay_supported():
            self.build_overlay_section()
        elif win_integration.is_wine():
            # Bajo Proton la seccion no aparecia y no se sabia por que ("the
            # overlay options aren't in here", Discord 10-10): se dice.
            sec = self.section(T("sec_overlay"))
            self.label(sec, T("overlay_wine"), fg=MUTED, wraplength=540,
                       justify="left").pack(anchor="w", pady=(4, 6))

        # --- Update ---
        self._update_mostrada = None  # la version que dice la barra
        self._actualizando = False
        self.update_frame = tk.Frame(self.abajo, bg="#1f2a3a", padx=16, pady=8)
        self.update_label = self.label(self.update_frame, "", bg="#1f2a3a", wraplength=400)
        self.update_label.pack(side="left")
        # Con winget el .exe no se pisa solo (ver installed_by_winget): el
        # boton copia el comando para actualizar desde una terminal.
        self.via_winget = win_integration.installed_by_winget()
        if self.via_winget:
            self.update_button = self.button(self.update_frame, T("copy"), self.copy_winget_command, primary=True)
        else:
            self.update_button = self.button(self.update_frame, T("update_now"), self.do_update, primary=True)
        self.update_button.pack(side="right")

        footer = self.footer = tk.Frame(self.abajo, bg=BG, padx=16, pady=12)
        footer.pack(fill="x")
        self.button(footer, T("check_updates"), self.check_updates).pack(side="left")
        self.button(footer, T("show_log"), lambda: show_log_location(None, None)).pack(side="left", padx=6)
        self.button(footer, T("report_problem"), lambda: report_problem(None, None)).pack(side="left", padx=6)
        self.button(footer, T("close"), self.root.destroy).pack(side="right")

        self.refresh_status()

    def render_installs(self):
        for child in self.games_body.winfo_children():
            child.destroy()
        installs = state.refresh_installs()
        if not installs:
            self.label(self.games_body, T("no_steam_install"), fg=MUTED, wraplength=520).pack(anchor="w")
            return
        # Mas de una copia del mismo juego es normal (dos bibliotecas de
        # Steam, una carpeta movida, la version de 32 bits). Cuando pasa, dos
        # filas con el mismo nombre no se pueden distinguir, asi que en ese
        # caso se muestra la carpeta de cada una.
        repetidos = {n for n in (i["name"] for i in installs)
                     if [x["name"] for x in installs].count(n) > 1}
        for install in installs:
            row = tk.Frame(self.games_body, bg=BG)
            row.pack(fill="x", pady=2)
            self.label(row, install["name"], width=26).pack(side="left")
            if install["state"] == "installed":
                self.label(row, T("plugin_installed"), fg=GREEN).pack(side="left")
            elif install["state"] == "outdated":
                self.label(row, T("plugin_other_version"), fg=ORANGE).pack(side="left")
                self.button(row, T("replace"), lambda i=install: self.install_for(i)).pack(side="left", padx=8)
            elif install.get("other_plugin"):
                # Solo un scs-telemetry.dll (de otra app o de un cliente
                # viejo): hay telemetria, sin los trabajos con auto. El
                # nuestro se suma al lado; ese no se toca.
                self.label(row, T("plugin_other_version"), fg=ORANGE).pack(side="left")
                self.button(row, T("install_plugin"), lambda i=install: self.install_for(i)).pack(side="left", padx=8)
            else:
                self.label(row, T("plugin_not_installed"), fg=RED).pack(side="left")
                self.button(row, T("install_plugin"), lambda i=install: self.install_for(i), primary=True).pack(side="left", padx=8)
            # Quitar solo las agregadas a mano: una de Steam volveria a
            # aparecer en el proximo re-scan y el boton mentiria.
            if install.get("origen") == "manual":
                self.button(row, T("remove_folder"),
                            lambda i=install: self.remove_game_folder(i)).pack(side="left", padx=4)
            if install["name"] in repetidos:
                self.label(self.games_body, install["bin_dir"], fg=MUTED,
                           wraplength=520, font=("Segoe UI", 8)).pack(anchor="w", padx=(8, 0))

    def install_for(self, install):
        try:
            path = plugin_installer.install_plugin(install["bin_dir"])
            logging.info("Installed telemetry plugin at %s", path)
            self.flash(T("installed_ok", name=install['name']), GREEN)
        except PermissionError:
            self.flash(T("install_perm_error", dir=install['bin_dir']), RED)
        except Exception as exc:
            logging.exception("Plugin install failed")
            self.flash(T("install_error", err=exc), RED)
        self.render_installs()

    def remove_game_folder(self, install):
        """Saca una carpeta agregada a mano. Es la salida cuando queda una
        entrada de una copia del juego que ya no esta o que nunca sirvio."""
        settings = win_integration.load_settings()
        extra = settings.get("extra_game_dirs", [])
        quedan = [x for x in extra
                  if not plugin_installer.same_dir(x, install["bin_dir"])]
        if len(quedan) != len(extra):
            settings["extra_game_dirs"] = quedan
            win_integration.save_settings(settings)
            logging.info("Removed game folder %s from Setup", install["bin_dir"])
            self.flash(T("folder_removed"), MUTED)
        self.render_installs()

    def build_account_section(self):
        cuenta = self.section(T("sec_account"))
        # Recuadro con borde azul: sin vincular, explica en dos lineas que
        # gana uno; vinculado, queda solo el estado y el boton a la cuenta.
        caja = tk.Frame(cuenta, bg=CARD, padx=12, pady=10,
                        highlightbackground=BLUE, highlightthickness=1)
        caja.pack(fill="x", pady=(4, 0))
        self.account_pitch_title = self.label(caja, T("account_pitch_title"), bg=CARD,
                                              font=("Segoe UI", 10, "bold"))
        self.account_pitch = self.label(caja, T("account_pitch"), bg=CARD, fg=MUTED,
                                        wraplength=500)
        self.account_label = self.label(caja, "", bg=CARD, wraplength=500)
        self.account_label.pack(anchor="w")
        fila = tk.Frame(caja, bg=CARD)
        fila.pack(anchor="w", pady=(6, 0))
        self.account_button = self.button(fila, T("account_link"),
                                          self.link_account, primary=True)
        self.account_button.pack(side="left")
        # Vinculado: a la cuenta en la web, que es donde estan los viajes.
        self.account_open = self.button(fila, T("account_open"), self.open_account, primary=True)
        self.account_code = self.label(fila, "", bg=CARD, font=("Consolas", 16, "bold"), fg=BLUE)
        self.account_code.pack(side="left", padx=12)
        # Aparece solo con un codigo a la vista: el que se escribe en la web.
        self.account_copy = self.button(fila, T("copy"), self.copy_account_code)
        # Con una empresa virtual (VTC): para quien cuentan los trabajos. La
        # pinta render_vtc, en cada refresh_status.
        self.vtc_frame = tk.Frame(caja, bg=CARD)
        self.vtc_var = tk.StringVar(master=self.root, value="")
        self._vtc_cambiando = self._vtc_fallo = False
        self._vtc_pintado = ()
        self.refresh_account()
        state.vtc.despertar()

    def render_vtc(self):
        if not hasattr(self, "vtc_frame"):
            return  # cuentas apagadas
        empresa = state.vtc.actual
        clave = (empresa, self._vtc_cambiando, self._vtc_fallo)
        if clave == self._vtc_pintado:
            return
        self._vtc_pintado = clave
        for hijo in self.vtc_frame.winfo_children():
            hijo.destroy()
        if not empresa:
            self.vtc_frame.pack_forget()
            return
        self.vtc_var.set(empresa["mode"])
        self.label(self.vtc_frame, T("vtc_label"), bg=CARD, fg=MUTED).pack(anchor="w")
        for modo, texto in (("vtc", f"[{empresa['tag']}] {empresa['name']}".strip()), ("personal", T("vtc_personal"))):
            tk.Radiobutton(self.vtc_frame, text=texto, value=modo, variable=self.vtc_var,
                           command=self.change_vtc_mode, bg=CARD, fg=FG, selectcolor="#262b33",
                           activebackground=CARD, activeforeground=FG,
                           state="disabled" if self._vtc_cambiando else "normal").pack(anchor="w")
        self.label(self.vtc_frame, T("vtc_failed" if self._vtc_fallo else "vtc_hint"), bg=CARD,
                   fg=RED if self._vtc_fallo else MUTED, wraplength=500).pack(anchor="w", pady=(2, 0))
        if not self.vtc_frame.winfo_manager():
            self.vtc_frame.pack(anchor="w", pady=(8, 0), fill="x")

    def change_vtc_mode(self):
        modo = self.vtc_var.get()
        if not state.vtc.actual or modo == state.vtc.actual["mode"]:
            return
        self._vtc_cambiando, self._vtc_fallo = True, False
        self.render_vtc()

        def cambiar():
            ok = state.vtc.poner_modo(modo)

            def pintar():
                self._vtc_cambiando, self._vtc_fallo = False, not ok
                self.render_vtc()
            self.en_ventana(pintar)

        threading.Thread(target=cambiar, daemon=True).start()

    def _mostrar_pitch(self, ver: bool):
        """La explicacion solo sin cuenta; vinculado ya no hace falta venderla."""
        for w in (self.account_pitch_title, self.account_pitch):
            w.pack_forget()
        if ver:
            self.account_pitch_title.pack(anchor="w", before=self.account_label)
            self.account_pitch.pack(anchor="w", pady=(2, 6), before=self.account_label)
        # El de ir a la cuenta va primero cuando hay cuenta; desvincular queda
        # al lado, gris.
        self.account_open.pack_forget()
        if not ver:
            self.account_open.pack(side="left", padx=(0, 6), before=self.account_button)
        self.account_button.configure(bg="#262b33" if not ver else BLUE,
                                      activebackground="#333940" if not ver else "#2b8ef0")

    def open_account(self):
        abrir_navegador(URL_CUENTA)

    def set_account_code(self, codigo: str):
        self.account_code.configure(text=codigo)
        if codigo:
            self.account_copy.pack(side="left")
        else:
            self.account_copy.pack_forget()

    def copy_account_code(self):
        codigo = self.account_code.cget("text")
        if codigo:
            self.root.clipboard_clear()
            self.root.clipboard_append(codigo)
            self.flash(T("copied"), MUTED)

    def _bombear_cola(self):
        """Corre en el hilo principal lo que dejaron los hilos de fondo."""
        try:
            while True:
                try:
                    tarea = self._cola.get_nowait()
                except queue.Empty:
                    break
                try:
                    tarea()
                except Exception:
                    logging.exception("Fallo una tarea de la cola de la ventana")
        finally:
            try:
                self.root.after(100, self._bombear_cola)
            except tk.TclError:
                pass  # la ventana se cerro

    def en_ventana(self, funcion):
        """Lo que quiera tocar la ventana desde un hilo pasa por aca."""
        self._cola.put(funcion)

    def refresh_account(self):
        """Muestra con que cuenta esta vinculado, si lo esta.

        Se consulta en un hilo: la API puede tardar o no estar, y la ventana
        no puede quedarse colgada por eso.
        """
        token = account.token_guardado(win_integration.load_settings())
        self._mostrar_pitch(not token)
        if not token:
            self.account_label.configure(text=T("account_none"))
            self.account_button.configure(text=T("account_link"), state="normal")
            return
        self.account_label.configure(text=T("account_checking"))

        def consultar():
            usuario = account.quien_soy(token, win_integration.load_settings())
            def pintar():
                if usuario:
                    nombre = usuario.get("username") or T("account_no_name")
                    self.account_label.configure(text=T("account_linked", name=nombre))
                    self.account_button.configure(text=T("account_unlink"), state="normal")
                else:
                    # Puede ser que el token ya no valga o que no haya
                    # internet. No se borra nada: borrarlo por un corte de
                    # wifi obligaria a vincular de nuevo cada vez.
                    self.account_label.configure(text=T("account_unreachable"))
                    self.account_button.configure(text=T("account_unlink"), state="normal")
            self.en_ventana(pintar)

        threading.Thread(target=consultar, daemon=True).start()

    def link_account(self):
        """Pide un codigo y espera a que lo aprueben desde la web."""
        settings = win_integration.load_settings()
        if account.token_guardado(settings):
            # El boton dice "desvincular" cuando ya hay cuenta. Solo borra el
            # token de esta PC; la sesion se corta del todo desde la web.
            settings.pop(account.CLAVE_TOKEN, None)
            win_integration.save_settings(settings)
            state.vtc.despertar(forzar=True)
            self.set_account_code("")
            self.flash(T("account_unlinked"), MUTED)
            self.refresh_account()
            return

        self.account_button.configure(state="disabled")
        self.account_label.configure(text=T("account_asking"))

        def pedir():
            import socket
            pedido = account.pedir_codigo(socket.gethostname() or "Truck Dash",
                                          win_integration.load_settings())
            if not pedido:
                self.en_ventana(lambda: (
                    self.account_label.configure(text=T("account_unreachable")),
                    self.account_button.configure(state="normal")))
                return

            def mostrar():
                self.set_account_code(pedido["code"])
                self.account_label.configure(text=T("account_enter_code", url=pedido["url"]))
                abrir_navegador(pedido["url"])
            self.en_ventana(mostrar)
            self.esperar_aprobacion(pedido)

        threading.Thread(target=pedir, daemon=True).start()

    def esperar_aprobacion(self, pedido):
        """Pregunta cada tres segundos hasta que lo aprueben o se venza.

        Corre en el hilo que ya venia del boton, y todo lo que toca la
        ventana pasa por root.after: Tk no es seguro desde otro hilo.
        """
        import time
        limite = time.time() + pedido.get("expires_in", 600)
        while time.time() < limite:
            time.sleep(PAUSA_APROBACION)
            estado, token = account.consultar_codigo(
                pedido["secret"], win_integration.load_settings())
            if estado == "sin_red":
                continue  # un corte no es un rechazo: se sigue esperando
            if estado == "listo":
                settings = win_integration.load_settings()
                settings[account.CLAVE_TOKEN] = token
                win_integration.save_settings(settings)
                logging.info("Cuenta vinculada")
                state.vtc.despertar(forzar=True)
                self.en_ventana(lambda: (
                    self.set_account_code(""),
                    self.flash(T("account_ok"), GREEN),
                    self.refresh_account()))
                return
            if estado == "vencido":
                break
        self.en_ventana(lambda: (
            self.set_account_code(""),
            self.account_label.configure(text=T("account_expired")),
            self.account_button.configure(state="normal")))

    def toggle_quit_on_game_close(self):
        win_integration.set_quit_on_game_close(self.quit_var.get())

    def toggle_open_dashboard(self):
        win_integration.set_open_dashboard(self.dashboard_var.get())

    def build_overlay_section(self):
        sec = self.section(T("sec_overlay"))
        self.overlay_var = tk.BooleanVar(value=state.overlay.enabled)
        tk.Checkbutton(sec, text=T("overlay_option"), variable=self.overlay_var,
                       command=self.toggle_overlay, bg=BG, fg=FG, selectcolor="#262b33",
                       activebackground=BG, activeforeground=FG).pack(anchor="w", pady=(4, 0))
        self.label(sec, T("overlay_hint"), fg=MUTED, wraplength=540, justify="left").pack(anchor="w", pady=(0, 6))
        grilla = tk.Frame(sec, bg=BG)
        grilla.pack(anchor="w", padx=(4, 0))
        layout = state.overlay_layout
        items = layout["items"]
        self.overlay_corner_var = tk.StringVar(value=T(f"pos_{layout['corner']}"))
        self.label(grilla, T("overlay_position"), fg=MUTED).grid(row=0, column=0, sticky="w", padx=(0, 8), pady=2)
        por_texto = {T(f"pos_{c}"): c for c in overlay.CORNERS}
        menu = tk.OptionMenu(grilla, self.overlay_corner_var, *por_texto,
                             command=lambda texto: set_overlay_layout(corner=por_texto[texto]))
        menu.configure(bg="#262b33", fg=FG, activebackground="#2f3540", activeforeground=FG,
                       highlightthickness=0, bd=0, width=18, anchor="w")
        menu["menu"].configure(bg="#262b33", fg=FG)
        menu.grid(row=0, column=1, sticky="w", pady=2)
        # Atajo: se toca y se aprieta la tecla o la combinacion (Discord 17-12:
        # una tecla F sola en vez de tres juntas). Antes era una lista fija.
        self.label(grilla, T("overlay_hotkey"), fg=MUTED).grid(row=3, column=0, sticky="w", padx=(0, 8), pady=2)
        self.capturando_tecla = False
        self.overlay_hotkey_button = tk.Button(
            grilla, text=self.nombre_atajo(), command=self.start_hotkey_capture, width=18, anchor="w",
            relief="flat", bd=0, highlightthickness=0, cursor="hand2", padx=6, pady=2,
            bg="#262b33", fg=FG, activebackground="#2f3540", activeforeground=FG)
        self.overlay_hotkey_button.grid(row=3, column=1, sticky="w", pady=2)
        self.overlay_hotkey_button.bind("<KeyPress>", self.capture_hotkey)
        self.overlay_hotkey_button.bind("<FocusOut>", lambda _e: self.end_hotkey_capture())
        # La pista va en su propia fila, solo mientras se espera la tecla: al
        # costado ensanchaba la columna y el boton Mover saltaba.
        self.overlay_hotkey_hint = self.label(grilla, "", fg=MUTED, wraplength=420, justify="left")
        self.overlay_hotkey_hint.grid(row=4, column=1, columnspan=2, sticky="w", pady=(0, 2))
        self.overlay_hotkey_hint.grid_remove()
        # Tamano y opacidad: deslizadores que se ven en vivo en el overlay y
        # se guardan al soltarlos (no en cada paso).
        self.overlay_size_var = tk.IntVar(value=layout["size"])
        self.overlay_opacity_var = tk.IntVar(value=layout["opacity"])
        deslizadores = (
            (1, T("overlay_size"), self.overlay_size_var, overlay.SIZE_MIN, overlay.SIZE_MAX, "size"),
            (2, T("overlay_opacity"), self.overlay_opacity_var, overlay.OPACITY_MIN, overlay.OPACITY_MAX, "opacity"),
        )
        for fila, etiqueta, var, desde, hasta, clave in deslizadores:
            self.label(grilla, etiqueta, fg=MUTED).grid(row=fila, column=0, sticky="w", padx=(0, 8), pady=2)
            caja = tk.Frame(grilla, bg=BG)
            caja.grid(row=fila, column=1, columnspan=2, sticky="w", pady=2)
            valor = self.label(caja, f"{var.get()} %", fg=FG)
            # En un Scale de Tk el tirador se pinta con bg: con el fondo de la
            # ventana quedaba como un hueco en la barra.
            barra = tk.Scale(caja, from_=desde, to=hasta, resolution=overlay.SIZE_STEP, orient="horizontal",
                             variable=var, showvalue=False, length=180, width=12, sliderlength=22,
                             bg=MUTED, troughcolor="#262b33", activebackground=FG,
                             highlightthickness=0, bd=0, sliderrelief="flat",
                             command=lambda v, c=clave: set_overlay_layout(guardar=False, **{c: int(float(v))}))
            barra.pack(side="left")
            valor.pack(side="left", padx=(8, 0))
            var.trace_add("write", lambda *_, v=var, e=valor: e.configure(text=f"{v.get()} %"))
            guardar = lambda _e, c=clave, v=var: set_overlay_layout(**{c: v.get()})
            barra.bind("<ButtonRelease-1>", guardar)
            barra.bind("<KeyRelease>", guardar)
        # Mover: el overlay se arrastra con el mouse hasta tocar Listo.
        self.overlay_move_button = self.button(grilla, T("overlay_move"), self.toggle_overlay_move)
        self.overlay_move_button.grid(row=0, column=2, sticky="w", padx=(8, 0))
        self.overlay_move_hint = self.label(sec, T("overlay_move_hint"), fg=BLUE, wraplength=540, justify="left")
        # Que se muestra: cada parte se prende o apaga por separado.
        self.label(grilla, T("overlay_show"), fg=MUTED).grid(row=5, column=0, sticky="nw", padx=(0, 8), pady=(4, 0))
        casillas = tk.Frame(grilla, bg=BG)
        casillas.grid(row=5, column=1, columnspan=2, sticky="w", pady=(2, 0))
        self.overlay_item_vars = {}
        for i, clave in enumerate(overlay.ITEMS):
            var = tk.BooleanVar(value=clave in items)
            self.overlay_item_vars[clave] = var
            tk.Checkbutton(casillas, text=T(f"item_{clave}"), variable=var, command=self.change_overlay_items,
                           bg=BG, fg=FG, selectcolor="#262b33", activebackground=BG,
                           activeforeground=FG).grid(row=i // 3, column=i % 3, sticky="w", padx=(0, 6))

    @staticmethod
    def nombre_atajo() -> str:
        actual = state.overlay_tecla.actual
        return overlay.nombre_tecla(actual) if actual else T("hotkey_none")

    def start_hotkey_capture(self):
        """El boton del atajo: espera la tecla. Tocarlo otra vez cancela."""
        if self.capturando_tecla:
            self.end_hotkey_capture()
            return
        self.capturando_tecla = True
        self.overlay_hotkey_button.configure(text="...")
        self.overlay_hotkey_hint.configure(text=T("hotkey_press"), fg=BLUE)
        self.overlay_hotkey_hint.grid()
        self.overlay_hotkey_button.focus_set()

    def capture_hotkey(self, evento):
        """La tecla apretada con el boton esperando. En Windows el keycode de
        Tk es la tecla virtual, la misma que mira TeclaRapida; los
        modificadores se miran como alla (GetAsyncKeyState)."""
        if not self.capturando_tecla:
            return None  # Espacio y Enter siguen tocando el boton
        vk = evento.keycode
        if vk in overlay.VK_SOLO_MODIFICADOR:
            return "break"  # Ctrl, Alt o Shift solos: falta la tecla
        mods = overlay.modificadores_apretados()
        if vk == overlay.VK_ESCAPE and not mods:
            self.end_hotkey_capture()
        elif vk == overlay.VK_BACK and not mods:
            set_overlay_hotkey("")
            self.end_hotkey_capture()
        elif combinacion := overlay.combinacion_de(vk, mods):
            set_overlay_hotkey(combinacion)
            self.end_hotkey_capture()
        else:
            # Una letra sola anda con Ctrl; si ni asi, la tecla no sirve.
            motivo = "hotkey_needs_mod" if overlay.combinacion_de(vk, overlay.MOD_CONTROL) else "hotkey_unsupported"
            self.overlay_hotkey_hint.configure(text=T(motivo), fg=ORANGE)
        return "break"

    def end_hotkey_capture(self):
        if not self.capturando_tecla:
            return
        self.capturando_tecla = False
        self.overlay_hotkey_button.configure(text=self.nombre_atajo())
        self.overlay_hotkey_hint.configure(text="")
        self.overlay_hotkey_hint.grid_remove()

    def toggle_overlay_move(self):
        mover = not state.overlay.mover
        if mover and not state.overlay.enabled:
            # Para moverlo tiene que estar prendido.
            self.overlay_var.set(True)
            set_overlay(True)
        state.overlay.mover = mover
        self.overlay_move_button.configure(text=T("overlay_move_done" if mover else "overlay_move"))
        if mover:
            self.overlay_move_hint.pack(anchor="w", pady=(4, 0))
        else:
            self.overlay_move_hint.pack_forget()

    def change_language(self, codigo: str):
        set_client_language(codigo)
        self.reabrir = True
        self.root.destroy()

    def toggle_overlay(self):
        set_overlay(self.overlay_var.get())

    def change_overlay_items(self):
        set_overlay_layout(items=[k for k in overlay.ITEMS if self.overlay_item_vars[k].get()])

    def add_game_folder(self):
        chosen = filedialog.askdirectory(title=T("pick_folder_title"))
        if not chosen:
            return
        bin_dir = plugin_installer.resolve_bin_dir(os.path.normpath(chosen))
        if not bin_dir:
            self.flash(T("not_game_folder"), RED)
            return
        settings = win_integration.load_settings()
        extra = settings.setdefault("extra_game_dirs", [])
        # Ni repetida dentro de la lista, ni una que la deteccion automatica
        # ya encuentra sola: en los dos casos terminaba duplicando la entrada.
        # state.installs y no self.installs: la lista vive en AppState. Con
        # self.installs esto tiraba AttributeError, que en un build sin
        # consola no se ve, asi que el boton parecia no hacer nada.
        ya_esta = any(plugin_installer.same_dir(x, bin_dir) for x in extra) \
            or any(plugin_installer.same_dir(i["bin_dir"], bin_dir) for i in state.installs)
        if not ya_esta:
            extra.append(bin_dir)
            win_integration.save_settings(settings)
        self.render_installs()

    def rescan(self):
        self.render_installs()

    def _local_map_signature(self):
        build = state.map_build or {}
        return (tuple(sorted((g, m.get("fingerprint"), str(m.get("built")), bool(m.get("otherMods")))
                             for g, m in state.local_maps.items())),
                tuple(sorted(state.offmap_places.items())), tuple(sorted(state.offmap_games)),
                tuple(g for g in ("ats", "ets2") if needs_map_build(g)),
                tuple(g for g in ("ats", "ets2") if can_build_map(g)),
                build.get("game"), build.get("step"), build.get("error"), build.get("running"),
                tuple(local_map_row(g) for g in ("ats", "ets2")),
                tuple(game_log_path(g) for g in ("ats", "ets2")))

    def render_local_map(self):
        sig = self._local_map_signature()
        if sig == self._local_map_sig:
            return
        self._local_map_sig = sig
        for child in self.local_map_body.winfo_children():
            child.destroy()
        build = state.map_build or {}
        filas = 0
        for game in ("ats", "ets2"):
            nombre = GAME_LABELS.get(game, game)
            if build.get("game") == game and build.get("running"):
                fila = tk.Frame(self.local_map_body, bg=BG)
                fila.pack(fill="x", pady=2)
                self.label(fila, T(f"local_map_step_{build.get('step')}"), fg=BLUE).pack(side="left")
                self.button(fila, T("local_map_cancel"), state.map_build_cancel.set).pack(side="left", padx=8)
            elif game in state.local_maps:
                man = state.local_maps[game]
                self.label(self.local_map_body, T("local_map_ready", game=nombre, cities=man.get("cities", "?"),
                                                  date=str(man.get("built", ""))[:10]),
                           fg=GREEN, wraplength=520).pack(anchor="w", pady=2)
                if man.get("otherMods"):
                    # El ultimo armado, que se sigue usando con otros mods
                    # (keep_local_map). Si la web vio el camion fuera, en naranja.
                    self.label(self.local_map_body, T("local_map_other_mods"),
                               fg=ORANGE if needs_map_build(game) else MUTED,
                               wraplength=520).pack(anchor="w", pady=(2, 4))
                # Con los mismos mods el mapa queda para siempre: sin el boton,
                # quien lo armo con una version que no leia uno de sus mods no
                # tenia como volver a armarlo (Discord, 24-11).
                version = man.get("clientVersion")
                if version and version != client_lib.CLIENT_VERSION:
                    self.label(self.local_map_body, T("local_map_rebuild_hint", version=version), fg=MUTED,
                               wraplength=520).pack(anchor="w", pady=(2, 4))
                if can_rebuild_map(game):
                    self.button(self.local_map_body, T("local_map_rebuild"),
                                lambda g=game: self.build_my_map(g),
                                primary=needs_map_build(game)).pack(anchor="w")
            elif needs_map_build(game):
                self.label(self.local_map_body, local_map_needed_text(game, nombre), wraplength=520).pack(anchor="w", pady=(2, 0))
                self.label(self.local_map_body, T("local_map_requirements"), fg=MUTED, wraplength=520).pack(anchor="w", pady=(2, 4))
                self.button(self.local_map_body, T("local_map_build"), lambda g=game: self.build_my_map(g),
                            primary=True).pack(anchor="w")
            elif can_build_map(game):
                # Sin el aviso de la web, a mano: el mod tiene una version mas
                # nueva que la nuestra, o el tablero no estuvo abierto cuando
                # el camion salio del mapa (el aviso no sobrevive a reiniciar).
                self.label(self.local_map_body, T("local_map_manual", game=nombre), fg=MUTED,
                           wraplength=520).pack(anchor="w", pady=(2, 0))
                self.label(self.local_map_body, T("local_map_requirements"), fg=MUTED, wraplength=520).pack(anchor="w", pady=(2, 4))
                self.button(self.local_map_body, T("local_map_build"), lambda g=game: self.build_my_map(g)).pack(anchor="w")
            elif local_map_row(game) == "no_game_dir":
                self.label(self.local_map_body, T("local_map_no_game_dir", game=nombre), fg=ORANGE,
                           wraplength=520).pack(anchor="w", pady=2)
            elif local_map_row(game) in ("no_mods", "no_log"):
                self.label(self.local_map_body,
                           T(f"local_map_{local_map_row(game)}", game=nombre, path=game_log_path(game)),
                           fg=MUTED, wraplength=520).pack(anchor="w", pady=2)
            else:
                continue
            filas += 1
            if build.get("game") == game and build.get("step") == "error":
                texto = (T("local_map_out_of_memory") if build.get("out_of_memory")
                         else T("local_map_error", err=build.get("error")))
                self.label(self.local_map_body, texto, fg=RED,
                           wraplength=520).pack(anchor="w", pady=(4, 0))
            elif build.get("game") == game and build.get("step") == "cancelled":
                self.label(self.local_map_body, T("local_map_cancelled"), fg=MUTED).pack(anchor="w", pady=(4, 0))
            elif build.get("game") == game and build.get("step") == "game_opened":
                self.label(self.local_map_body, T("local_map_game_opened"), fg=ORANGE,
                           wraplength=520).pack(anchor="w", pady=(4, 0))
        if filas and not build.get("running"):
            # Los mods se releen solos cada 10 s; esto es para no esperar y
            # para ver que se leyo (sin cambios, la seccion queda igual).
            fila = tk.Frame(self.local_map_body, bg=BG)
            fila.pack(fill="x", pady=(8, 0))
            self.button(fila, T("local_map_reread"), self.reread_mods).pack(side="left")
            # Tambien con el log encontrado: el de Documentos puede ser de antes
            # de mudar la carpeta con -homedir.
            self.button(fila, T("data_dir_choose"), self.choose_data_dir).pack(side="left", padx=8)
        if filas:
            # Sin esto, cambiar un mod (aunque no toque el mapa) deja el mapa
            # armado sin usar hasta armarlo de nuevo (Discord 15-12).
            self.keep_map_var = tk.BooleanVar(master=self.root, value=keep_local_map_enabled())
            tk.Checkbutton(self.local_map_body, text=T("local_map_keep"), variable=self.keep_map_var,
                           command=self.toggle_keep_map, bg=BG, fg=FG, selectcolor="#262b33",
                           activebackground=BG, activeforeground=FG, wraplength=520,
                           justify="left").pack(anchor="w", pady=(6, 0))
            if not self.local_map_frame.winfo_ismapped():
                self.local_map_frame.pack(fill="x", after=self.games_frame)
        else:
            self.local_map_frame.pack_forget()

    def toggle_keep_map(self):
        save_keep_local_map(bool(self.keep_map_var.get()))
        try:
            refresh_local_maps()
        except Exception:
            logging.exception("Refreshing the local maps failed")
        # Despues de la casilla: rehacer la seccion la destruye
        self.root.after_idle(self.render_local_map)

    def reread_mods(self):
        try:
            refresh_map_mods(force=True)
        except Exception:
            logging.exception("Re-reading the mods failed")
        logging.info("Mods re-read from Setup: %s", {g: len(r) if r is not None else None
                                                      for g, r in (state.mounted_mods or {}).items()})
        self._local_map_sig = None
        self.render_local_map()
        self.flash_local_map(T("local_map_reread_done", time=time.strftime("%H:%M:%S")), MUTED)

    def choose_data_dir(self):
        """La carpeta donde el juego guarda el log, los perfiles y los
        controles, si no esta en Documentos (-homedir)."""
        elegida = filedialog.askdirectory(title=T("data_dir_title"))
        if not elegida:
            return
        nuevas = client_lib.carpetas_de_datos_en(elegida)
        if not nuevas:
            self.flash_local_map(T("data_dir_invalid"), RED)
            return
        guardar_carpetas_de_datos(nuevas)
        logging.info("Game data folders chosen in Setup: %s", nuevas)
        self.reread_mods()
        for game in nuevas:
            self.flash_local_map(T("data_dir_done", game=GAME_LABELS.get(game, game), path=game_log_path(game)), MUTED)

    def build_my_map(self, game):
        if map_builder.game_running():
            self.flash_local_map(T("local_map_game_running"), RED)
            return
        libre = map_builder.free_memory_gb()
        if libre is not None and libre < map_builder.MIN_FREE_GB:
            from tkinter import messagebox
            if not messagebox.askyesno("Truck Dash", T("local_map_low_memory", free=f"{libre:.1f}"), parent=self.root):
                return
        if not game_dir_for(game):
            self.flash_local_map(T("local_map_no_game_dir", game=GAME_LABELS.get(game, game)), RED)
            return
        start_map_build(game)
        self.render_local_map()

    def flash_local_map(self, text, color):
        self.label(self.local_map_body, text, fg=color, wraplength=520).pack(anchor="w", pady=(4, 0))

    def flash(self, text, color):
        if not hasattr(self, "flash_label"):
            self.flash_label = self.label(self.games_frame, "", wraplength=520)
            self.flash_label.pack(anchor="w", pady=(4, 0))
        self.flash_label.configure(text=text, fg=color)

    def toggle_discord(self):
        enabled = bool(self.discord_var.get())
        settings = win_integration.load_settings()
        settings["discord_presence"] = enabled
        win_integration.save_settings(settings)
        state.discord.set_enabled(enabled)

    def toggle_read_saves(self):
        guardar_leer_partidas(bool(self.saves_var.get()))
        self.drop_read_saves_question()

    def build_read_saves_question(self):
        """La misma pregunta que preguntar_leer_partidas, en un recuadro arriba
        de todo. Contestarla (o tocar la casilla de Opciones) la saca."""
        fondo = "#262b33"
        caja = tk.Frame(self.body, bg=fondo, padx=12, pady=10,
                        highlightthickness=1, highlightbackground=ORANGE)
        caja.pack(fill="x", padx=16, pady=(4, 8))
        self.label(caja, T("read_saves_title"), bg=fondo,
                   font=("Segoe UI", 10, "bold")).pack(anchor="w")
        self.label(caja, T("read_saves_question"), bg=fondo, wraplength=500).pack(anchor="w", pady=(2, 8))
        botones = tk.Frame(caja, bg=fondo)
        botones.pack(fill="x")
        self.saves_yes_btn = self.button(botones, T("read_saves_yes"), lambda: self.answer_read_saves(True),
                                         primary=True)
        self.saves_yes_btn.pack(side="right")
        self.saves_no_btn = self.button(botones, T("read_saves_no"), lambda: self.answer_read_saves(False))
        self.saves_no_btn.pack(side="right", padx=8)
        return caja

    def answer_read_saves(self, valor: bool):
        guardar_leer_partidas(valor)
        self.saves_var.set(valor)
        self.drop_read_saves_question()

    def drop_read_saves_question(self):
        if self.saves_box is not None:
            self.saves_box.destroy()
            self.saves_box = None

    def toggle_autostart(self):
        if self.autostart_var.get() and win_integration.in_temp_location():
            # Ver in_temp_location(): desde el zip no sirve y Defender lo marca.
            self.autostart_var.set(False)
            self.flash(T("autostart_temp_folder"), ORANGE)
            return
        ok = win_integration.set_autostart(self.autostart_var.get())
        if not ok:
            self.autostart_var.set(win_integration.is_autostart_enabled())

    def new_code(self):
        """Pide un codigo nuevo: los links guardados con el anterior dejan de
        funcionar. Para cuando el codigo se filtro (stream, captura) o se
        quiere cortar el acceso de un dispositivo."""
        if rotate_pairing_code():
            self.flash(T("new_code_done"), ORANGE)

    def copy_code(self):
        if state.code:
            self.root.clipboard_clear()
            self.root.clipboard_append(state.code)

    def render_phone_qr(self):
        url = build_phone_url()
        if url == self._phone_qr_url:
            return
        self._phone_qr_url = url
        if not url:
            self.phone_qr_label.configure(image="")
            return
        try:
            from PIL import ImageTk
            img = local_server.qr_image(url)
            self._phone_qr_photo = ImageTk.PhotoImage(img, master=self.root)
            self.phone_qr_label.configure(image=self._phone_qr_photo)
        except Exception:
            logging.exception("QR del celular")
            self.phone_qr_label.configure(image="")

    def render_lan(self):
        srv = state.local
        # El estado pedido, no el del servidor: al tocar Prender cambia ya,
        # aunque el loop tarde un momento en volver a escuchar.
        cerrado = not state.lan_en_la_red
        # La red Publica solo importa si el celular tiene que llegar.
        if win_integration.red_publica() and not cerrado:
            self.lan_public_frame.pack(anchor="w", pady=(6, 0), fill="x")
        else:
            self.lan_public_frame.pack_forget()
        vieja = local_server.copia_vieja
        if vieja and not cerrado and srv and srv.web_ready:
            self.lan_copy_label.configure(text=T("lan_copy_old", err=vieja["error"], date=vieja["fecha"]))
            self.lan_copy_label.pack(anchor="w", pady=(6, 0), fill="x")
        else:
            self.lan_copy_label.pack_forget()
        if cerrado:
            # Si ni siquiera pudo escuchar en esta PC (puerto tomado, issue #4),
            # eso es lo que hay que decir, no "apagado".
            texto = T("lan_unavailable", reason=lan_motivo(srv)) if srv and srv.error else T("lan_off")
            self.lan_url_label.configure(text=texto, fg=MUTED)
            self.lan_hint_label.configure(text=T("lan_off_hint"))
            self.qr_label.configure(image="", text="")
            self.copy_lan_btn.pack_forget()
            self.lan_off_btn.pack_forget()
            if not self.lan_on_btn.winfo_manager():
                self.lan_on_btn.pack(side="left", before=self.open_here_btn)
            return
        self.lan_hint_label.configure(text=T("lan_hint"))
        self.lan_on_btn.pack_forget()
        if not self.copy_lan_btn.winfo_manager():
            self.copy_lan_btn.pack(side="left", before=self.open_here_btn)
        if not self.lan_off_btn.winfo_manager():
            self.lan_off_btn.pack(side="left", after=self.open_here_btn)
        url = srv.url if srv else None
        if not srv or srv.error or not srv.web_ready or not url:
            self.lan_url_label.configure(text=T("lan_unavailable", reason=lan_motivo(srv)), fg=MUTED)
            self.qr_label.configure(image="", text="")
            return
        self.lan_url_label.configure(text=url, fg=BLUE)
        try:
            from PIL import ImageTk
            img = local_server.qr_image(url)
            self._qr_photo = ImageTk.PhotoImage(img, master=self.root)
            self.qr_label.configure(image=self._qr_photo)
        except Exception:
            logging.exception("QR render failed")
            self.qr_label.configure(image="", text="")

    def turn_on_lan(self):
        abrir_modo_lan()
        self.render_lan()

    def turn_off_lan(self):
        poner_modo_lan(False)
        self.render_lan()

    def copy_lan_url(self):
        url = state.local.url if state.local else None
        if url:
            self.root.clipboard_clear()
            self.root.clipboard_append(url)

    def open_lan_here(self):
        if state.local and state.local.web_ready:
            abrir_navegador(f"http://127.0.0.1:{local_server.HTTP_PORT}/app/?local=1")

    def open_dashboard(self):
        url = build_web_url()
        if url:
            abrir_navegador(url)

    def check_updates(self):
        def _run():
            latest, _url, _sha = anotar_actualizacion(state.backend_url or "")
            # Con la barra de la actualizacion ya a la vista, el boton no mostraba nada.
            if latest:
                texto = T("update_available", new=latest, cur=client_lib.CLIENT_VERSION)
                self.en_ventana(lambda: self.flash(texto, BLUE))
            else:
                self.en_ventana(lambda: self.flash(T("up_to_date", v=client_lib.CLIENT_VERSION), GREEN))
        threading.Thread(target=_run, daemon=True).start()

    def copy_winget_command(self):
        self.root.clipboard_clear()
        self.root.clipboard_append(win_integration.winget_upgrade_command())
        self.flash(T("copied"), GREEN)

    def do_update(self):
        if not state.update_available:
            return
        self.update_button.configure(state="disabled")
        self._actualizando = True

        def progress(key):
            self.en_ventana(lambda: self.update_label.configure(text=T(key)))

        def fallo(texto):
            def pintar():
                self._actualizando = False
                # Lo que vino al consultar recien no tapa el error en refresh_status.
                self._update_mostrada = state.update_available[0] if state.update_available else None
                self.update_label.configure(text=T("update_failed", err=texto))
                self.update_button.configure(state="normal")
            self.en_ventana(pintar)

        def _run():
            try:
                progress("downloading")
                # El link y el hash de ahora, no los de cuando arranco el cliente: abierto
                # desde antes de una release, con el link de latest del relay de antes bajaba
                # el zip nuevo con el hash viejo (Discord 25-11). Sin respuesta, lo de antes.
                anotar_actualizacion(state.backend_url or "")
                _version, url, sha = state.update_available
                staged = win_integration.stage_update(url, sha, progress)
                progress("restarting")
                time.sleep(0.4)
                # El reemplazo lo hace el .exe nuevo desde afuera: este
                # proceso solo se va, que es la condicion para que el
                # archivo se pueda pisar.
                win_integration.start_updater(staged, [win_integration.AUTOSTART_FLAG] if state.autostart_mode else None)
                state.cuenta.cerrar_sesion()
                win_integration.stop_and_exit(stop_callback=lambda: state.icon and state.icon.stop())
            except Exception as exc:
                logging.exception("Update failed")
                # El texto ya, no exc dentro de un lambda: Python borra exc al salir del
                # except, el lambda tiraba NameError al correr y la barra quedaba en
                # "Downloading update..." con el boton apagado, sin decir el error.
                fallo(str(exc))
        threading.Thread(target=_run, daemon=True).start()

    def refresh_status(self):
        color = {"live": GREEN, "waiting_truck": BLUE, "waiting_game": FG, "plugin_missing": ORANGE, "plugin_not_installed": ORANGE}.get(state.status, FG)
        if state.cloud in ("offline", "reconnecting") and state.status != "live":
            color = RED if state.cloud == "offline" else ORANGE
        text = state.status_text()
        if state.status == "plugin_missing" and state.status_detail:
            text += "\n" + state.status_detail
        self.status_label.configure(text=text, fg=color)
        self.code_label.configure(text=state.code or "-")
        self.render_vtc()
        self.render_phone_qr()  # el codigo cambia con "Codigo nuevo"
        if hasattr(self, "overlay_var") and self.overlay_var.get() != state.overlay.enabled:
            self.overlay_var.set(state.overlay.enabled)  # se toco desde la bandeja o con la tecla
        if hasattr(self, "overlay_corner_var"):
            # Arrastrado en el modo Mover: pasa a "Personalizada" o "Fuera del juego".
            texto = T(f"pos_{state.overlay_layout['corner']}")
            if self.overlay_corner_var.get() != texto:
                self.overlay_corner_var.set(texto)
            # Estirado en el modo Mover (esquina o rueda): el deslizador lo sigue.
            if self.overlay_size_var.get() != state.overlay_layout["size"]:
                self.overlay_size_var.set(state.overlay_layout["size"])
        self.render_local_map()
        lan_url = state.local.url if (state.local and state.local.web_ready and not state.local.error) else None
        # La deteccion de la red Publica llega despues (PowerShell, en un hilo).
        # La copia vieja tambien: se anota al arrancar y al pedir la pagina.
        vieja = local_server.copia_vieja
        clave_lan = (lan_url, win_integration.red_publica(), state.lan_en_la_red,
                     state.local.error if state.local else None,
                     (vieja["error"], vieja["fecha"]) if vieja else None)
        if getattr(self, "_last_lan_url", "?") != clave_lan:
            self._last_lan_url = clave_lan
            self.render_lan()
        # Se rehace si cambia la version (la consulta de cada 30 minutos o "Check for
        # updates"), salvo mientras se actualiza: ahi la barra dice como va.
        if state.update_available and not self._actualizando:
            version = state.update_available[0]
            if version != self._update_mostrada:
                self._update_mostrada = version
                if self.via_winget:
                    self.update_label.configure(text=T("update_available_winget", new=version, cur=client_lib.CLIENT_VERSION,
                                                       cmd=win_integration.winget_upgrade_command()))
                else:
                    self.update_label.configure(text=T("update_available", new=version, cur=client_lib.CLIENT_VERSION))
                if not self.update_frame.winfo_manager():
                    self.update_frame.pack(fill="x", before=self.footer)
        try:
            self.root.after(500, self.refresh_status)
        except tk.TclError:
            pass

    def run(self):
        self.root.mainloop()
        # Cerrar Setup a mitad de mover el overlay no lo deja agarrable.
        state.overlay.mover = False


# ---------------------------------------------------------------------------
# Menu de bandeja
# ---------------------------------------------------------------------------

def show_code_notification(icon, item):
    if state.code:
        show_text_dialog("Truck Dash", T("dlg_pairing_code"), copy_value=state.code)
    else:
        show_text_dialog("Truck Dash", T("dlg_no_code"))


def show_log_location(icon, item):
    show_text_dialog("Truck Dash", T("dlg_log"), copy_value=LOG_PATH)
    try:
        os.startfile(os.path.dirname(LOG_PATH))
    except Exception:
        pass


def apagar(icono=None) -> None:
    """Cierra la aplicacion desde cualquier hilo.

    Lo llaman "Salir" de la bandeja (quit_app, con su icono) y el loop de
    telemetria, que corre en el hilo de asyncio; tiene que funcionar igual
    sin bandeja (Linux sin GTK).
    """
    # El overlay del juego es un hilo de este proceso: se esconde ya (sin
    # tocar el ajuste guardado). Mientras el proceso terminaba seguia en el
    # juego con datos en vivo, y sin el icono de la bandeja no habia como
    # sacarlo (Discord, 21-10: "I can't get rid of the old overlay").
    state.overlay.set_enabled(False)
    # Antes de irse: la sesion de manejo se cierra y queda en la cola.
    # Lo que no se llegue a mandar sale en el proximo arranque.
    state.cuenta.cerrar_sesion()
    # Sin esto Discord deja colgado el "jugando a Truck Dash" hasta que nota
    # que el proceso murio.
    state.discord.close()
    parar_armado_al_salir()
    icono = icono if icono is not None else state.icon
    win_integration.stop_and_exit(icono.stop if icono is not None else None)


def quit_app(icon, item):
    # Lo mismo que apagar(), con el cierre forzado a los 5 s de
    # stop_and_exit. Antes solo paraba el icono y sys.exit esperaba a los
    # hilos del cliente: el icono se iba y el proceso, con el overlay, seguia.
    apagar(icon)


_browser_opened = False


def build_phone_url() -> str | None:
    """El link del QR de Setup: el tablero en otro dispositivo, ya conectado
    con el codigo (la web lo toma de ?code= y lo recuerda)."""
    if not state.code:
        return None
    params = {"code": state.code}
    if state.backend_url and state.backend_url != DEFAULT_BACKEND:
        params["backend"] = state.backend_url
    return f"{state.web_url}?{urllib.parse.urlencode(params)}"


def build_web_url() -> str | None:
    if not state.code or not state.backend_url:
        return None
    query = urllib.parse.urlencode({"backend": state.backend_url, "code": state.code})
    return f"{state.web_url}?{query}"


def open_web_ui():
    global _browser_opened
    # Quien lo abre en el celular o en otra PC no necesita ninguna ventana en
    # la maquina donde juega, y bajo gamescope esa ventana le roba el foco al
    # juego, que deja de recibir teclas hasta que hace clic de vuelta
    # (issue #6). Se consulta cada vez y no una sola: la casilla se puede
    # apagar con el cliente ya abierto.
    if not win_integration.open_dashboard_enabled():
        return
    if _browser_opened:
        return
    _browser_opened = True
    # Si ya hay un tablero conectado (la pestana de la vez anterior, el
    # celular) no se abre otro: se abria uno en cada arranque, quedaban
    # varios con el mismo codigo y el overlay saltaba entre ellos
    # (auditoria del 10-10).
    lan = len(state.local.viewers) if state.local else 0
    if (state.cloud_viewers or 0) > 0 or lan > 0:
        logging.info("Ya hay un tablero abierto (%s por internet, %d por LAN): no se abre otro",
                     state.cloud_viewers, lan)
        return
    url = build_web_url()
    if url:
        abrir_navegador(url)


async def abrir_tablero_al_arrancar():
    """Abre el tablero al arrancar, despues de saber (o de esperar un poco a
    saber) cuantos hay conectados. Un relay viejo no lo dice: se abre igual."""
    for _ in range(16):
        if state.cloud_viewers is not None:
            break
        await asyncio.sleep(0.5)
    open_web_ui()


def open_web_menu_item(icon, item):
    url = build_web_url()
    if url:
        abrir_navegador(url)
    else:
        show_text_dialog("Truck Dash", T("dlg_no_code"))


def lan_motivo(srv) -> str:
    """Por que el modo LAN no esta disponible, para Setup."""
    if not srv:
        return T("lan_starting")
    if getattr(srv, "port_in_use", False):
        return T("lan_port_busy", port=local_server.HTTP_PORT)
    return srv.error or T("lan_no_web")


def _avisar_si_fallo(futuro) -> None:
    # Lo que _escuchar no atrapa (no es OSError) se perdia con el futuro.
    if not futuro.cancelled() and futuro.exception() is not None:
        logging.error("No se pudo cambiar el modo LAN", exc_info=futuro.exception())


def poner_modo_lan(en_la_red: bool) -> None:
    """Prende o apaga el modo LAN desde Setup (o lo prende el menu de la
    bandeja). Prenderlo es cuando Windows pregunta por el firewall. Queda
    guardado para los proximos arranques (local_server.lan_al_arrancar), tambien
    para quien ya lo tenia prendido desde antes de este cambio."""
    state.lan_en_la_red = en_la_red
    settings = win_integration.load_settings()
    if settings.get("lan_open") is not en_la_red:
        settings["lan_open"] = en_la_red
        win_integration.save_settings(settings)
        logging.info("Modo LAN %s desde Setup o el menu", "abierto a la red" if en_la_red else "solo para esta PC")
    if state.local is not None and _loop is not None:
        cambio = state.local.abrir_a_la_red() if en_la_red else state.local.cerrar_a_la_red()
        asyncio.run_coroutine_threadsafe(cambio, _loop).add_done_callback(_avisar_si_fallo)


def abrir_modo_lan() -> None:
    poner_modo_lan(True)


def show_lan_menu_item(icon, item):
    srv = state.local
    # Pedir la direccion es pedir el modo LAN: se abre a la red.
    if not state.lan_en_la_red:
        abrir_modo_lan()
    if srv and srv.web_ready and not srv.error and srv.url:
        show_text_dialog("Truck Dash", T("dlg_lan"), copy_value=srv.url)
    else:
        show_text_dialog("Truck Dash", T("dlg_lan_unavailable"))


def check_for_update(backend_url: str):
    """(latest_version, download_url, sha256) si hay una version mas nueva,
    o (None, None, None) si esta al dia o fallo la consulta (no es critico)."""
    try:
        url = client_lib.http_base_url(backend_url) + "/version"
        with red.abrir(url, timeout=10) as resp:
            data = json.loads(resp.read())
        aplicar_interruptor(data)
        latest = data.get("latest_client_version")
        if latest and client_lib.is_newer_version(latest, client_lib.CLIENT_VERSION):
            return latest, data.get("download_url"), data.get("sha256")
    except Exception:
        logging.exception("Failed to check for updates")
    return None, None, None


def anotar_actualizacion(backend_url: str):
    """check_for_update, y si hay una version mas nueva la deja en
    state.update_available (version, link y hash de esa consulta). Si la consulta
    falla queda lo de antes."""
    latest, download_url, sha = check_for_update(backend_url)
    if latest:
        if not state.update_available or state.update_available[0] != latest:
            logging.info("Update available: v%s (running v%s)", latest, client_lib.CLIENT_VERSION)
        state.update_available = (latest, download_url, sha)
    return latest, download_url, sha


async def vigilar_interruptor(backend_url: str, cada_s: float = 1800) -> None:
    """Vuelve a mirar /version cada 30 minutos: apagar las cuentas desde el
    relay tiene que llegar tambien a quien deja el cliente abierto dias. Y la
    version que ofrece Setup se pone al dia (sin abrir la ventana)."""
    while True:
        await asyncio.sleep(cada_s)
        await asyncio.to_thread(anotar_actualizacion, backend_url)


def check_for_update_silent(backend_url: str):
    latest, _url, _sha = anotar_actualizacion(backend_url)
    if latest and not state.autostart_mode:
        open_setup_window()


def check_for_update_menu_item(icon, item):
    if not state.backend_url:
        show_text_dialog("Truck Dash", T("dlg_not_connected"))
        return
    latest, _url, _sha = anotar_actualizacion(state.backend_url)
    if latest:
        open_setup_window()
    else:
        show_text_dialog("Truck Dash", T("up_to_date", v=client_lib.CLIENT_VERSION))


ISSUE_URL = "https://github.com/Nethercap/truck-companion/issues/new"
# GitHub no abre un issue prellenado con la URL mucho mas larga que 8 KB
ISSUE_URL_MAX = 8000
# Lo que queda del truckdash.log antes de recortar el build.log: la pila de
# "Map build failed" son 6 lineas
ISSUE_LOG_MIN_LINEAS = 6


def issue_url(diagnostico: list, log_tail: str, build_tail: str = "", maximo: int = ISSUE_URL_MAX) -> str:
    """La URL del issue con el diagnostico, las ultimas lineas del
    truckdash.log y, si el ultimo armado del mapa fallo, las del build.log
    ("Map builder log"). Si pasa de maximo (medido ya codificada), se sacan
    lineas de arriba: primero del truckdash.log hasta ISSUE_LOG_MIN_LINEAS,
    despues del build.log (abajo queda el error) y por ultimo el resto."""
    log = log_tail.strip().splitlines()
    build = build_tail.strip().splitlines()
    con_build = bool(build)
    while True:
        cuerpo = diagnostico + ["", "Last log lines:", "```", *log, "```"]
        if con_build:
            cuerpo += ["", "Map builder log (end of build.log):", "```", *build, "```"]
        cuerpo.append("</details>")
        url = ISSUE_URL + "?" + urllib.parse.urlencode({"title": "[client] ", "body": "\n".join(cuerpo), "labels": "bug"})
        if len(url) <= maximo or not (log or build):
            return url
        if build and len(log) <= ISSUE_LOG_MIN_LINEAS:
            build.pop(0)
        else:
            log.pop(0)


def report_problem(icon, item):
    """Abre un issue de GitHub con el diagnostico ya cargado (version, estado,
    juegos detectados, LAN, Windows, las ultimas lineas del log y el final del
    build.log si fallo "Build my map"). El usuario ve y edita todo antes de
    publicar - no se manda nada solo."""
    import platform

    try:
        with open(LOG_PATH, encoding="utf-8", errors="ignore") as f:
            tail = "".join(f.readlines()[-25:])[-2500:]
    except OSError:
        tail = "(no log)"
    build_log = map_builder.failed_build_log(state.map_build)
    build_tail = map_builder.build_log_tail(build_log) if build_log else ""
    installs = ", ".join(f"{i['game']}={i['state']}" for i in state.installs) or "none detected"
    lan = state.local
    lan_text = ("unavailable" if not lan or lan.error or not lan.web_ready
                else "ok" if lan.en_la_red else "this PC only (not turned on)")
    diagnostico = [
        "**What happened?**", "", "(describe the problem here)", "", "**Steps to reproduce**", "", "1. ", "",
        "---", "<details><summary>Diagnostics (auto-filled)</summary>", "",
        f"- Client version: {client_lib.CLIENT_VERSION}",
        f"- Telemetry state: {state.status} (game: {state.game or '-'})",
        f"- Server link: {state.cloud}",
        f"- Games / plugin: {installs}",
        f"- LAN mode: {lan_text}",
        f"- Autostart: {win_integration.is_autostart_enabled()}",
        f"- Windows: {platform.platform()}",
    ]
    abrir_navegador(issue_url(diagnostico, tail, build_tail))


def set_overlay(enabled: bool) -> None:
    """Prende o apaga el overlay en el juego y lo guarda. El cambio llega a la
    web con el proximo client_status (publish_status lo mira en cada vuelta)."""
    win_integration.save_overlay_settings(enabled=bool(enabled))
    state.overlay.set_enabled(bool(enabled))


def set_overlay_layout(guardar: bool = True, **cambios) -> None:
    """Cambia como se ve el overlay: corner, size, items, pos, screen u
    opacity (None deja lo que habia). La ventana lo lee de state en el
    proximo cuadro. guardar=False no va al disco: los deslizadores de Setup
    guardan al quedarse quietos, no en cada paso."""
    nuevo = dict(state.overlay_layout)
    for clave, valor in cambios.items():
        if valor is not None:
            nuevo[clave] = tuple(valor) if clave in ("items", "pos", "screen") else valor
    state.overlay_layout = nuevo
    if guardar:
        win_integration.save_overlay_settings(**{k: nuevo[k] for k in cambios if cambios[k] is not None})


def set_overlay_hotkey(combinacion: str) -> None:
    win_integration.save_overlay_settings(hotkey=combinacion)
    state.overlay_tecla.poner(combinacion)


def tecla_del_overlay() -> None:
    """La tecla rapida, solo con el juego al frente: Ctrl+Shift+O es tambien
    abrir los favoritos en Chrome y Edge, y prendia o apagaba el overlay (y
    quedaba guardado) sin que nadie se enterara."""
    import window_compat
    if window_compat.game_window_in_front():
        set_overlay(not state.overlay.enabled)


def toggle_overlay_menu_item(icon, item):
    set_overlay(not state.overlay.enabled)


def toggle_autostart_menu_item(icon, item):
    if not win_integration.is_autostart_enabled() and win_integration.in_temp_location():
        show_text_dialog("Truck Dash", T("autostart_temp_folder"))
        return
    win_integration.set_autostart(not win_integration.is_autostart_enabled())


def open_donate(icon, item):
    abrir_navegador(DONATE_URL)


# ---------------------------------------------------------------------------
# Loop principal: backend + telemetria
# ---------------------------------------------------------------------------

def actualizar_plugins_viejos(ahora: float | None = None) -> None:
    """Pone nuestro plugin en los juegos que tengan uno de una version
    anterior, o solo el scs-telemetry.dll de otra app o de un cliente viejo
    (ver plugin_installer.update_own_plugin). Corre al arrancar y mientras se
    espera el juego, como mucho una vez por minuto: con el juego abierto la
    DLL esta en uso y el reemplazo falla, asi que el momento es con el juego
    cerrado, y la proxima vez que se abra ya carga el nuevo."""
    ahora = time.time() if ahora is None else ahora
    if ahora - state.plugins_revisados_at < 60:
        return
    state.plugins_revisados_at = ahora
    for bin_dir in plugin_installer.update_own_plugin(state.installs):
        logging.info("Telemetry plugin updated to v%s in %s",
                     plugin_installer.PLUGIN_DLL_VERSION, bin_dir)


GAME_LOADING_GRACE_S = 90
FROZEN_FRAME_SECONDS = 10
_juego_visto_desde = None


def telemetry_status_when_unavailable() -> str:
    """Por que no hay telemetria: el juego no esta abierto, o esta abierto
    pero el plugin no carga. En ese caso se mira el proceso que corre para
    decir CUAL es el problema (state.status_detail, que viaja a la web):
    plugin ausente en esa copia del juego, juego elevado, o plugin presente
    pero no cargado (falta reiniciar / aceptar el dialogo del SDK)."""
    global _juego_visto_desde
    hwnd = client_lib.find_game_window()
    if hwnd:
        if _juego_visto_desde is None:
            _juego_visto_desde = time.time()
        detalle = diagnose_running_game(hwnd)
        # La ventana aparece antes de que el plugin cree la memoria: en cada
        # arranque del juego se decia "falta el plugin, reinicia el juego"
        # durante 15 a 60 s (log del 10-10). Mientras carga se sigue en
        # "esperando el juego"; plugin ausente o juego elevado se dicen ya.
        if detalle in (None, DETAIL_NOT_LOADED, DETAIL_SMART_APP_CONTROL) and time.time() - _juego_visto_desde < GAME_LOADING_GRACE_S:
            state.status_detail = None
            return "waiting_game"
        state.status_detail = detalle
        return "plugin_missing"
    _juego_visto_desde = None
    state.status_detail = None
    if state.installs and not state.any_plugin_installed():
        return "plugin_not_installed"
    return "waiting_game"


_diagnosed_dirs = set()

DETAIL_PLUGIN_ABSENT = "The running game ({bin_dir}) has no telemetry plugin. Open Setup & status and click Install plugin for that folder, then restart the game."
DETAIL_ELEVATED = "The game is running as administrator, so Truck Dash can't read its telemetry. Run the game normally (not as admin), or run TruckDash as administrator too."
DETAIL_NOT_LOADED = "The plugin file is in place but the game hasn't loaded it: restart the game, and click OK on the in-game 'Advanced SDK features' dialog the first time."
DETAIL_SMART_APP_CONTROL = ("Windows Smart App Control is on and is probably blocking the telemetry plugin: Truck Dash's "
                            "isn't digitally signed yet, and Smart App Control has no per-app exceptions. Until it is, "
                            "turn Smart App Control off (Windows Security > App & browser control; recent Windows 11 "
                            "lets you turn it back on) and restart the game.")
_sac_anotado = False


def diagnose_running_game(hwnd) -> str | None:
    try:
        info = client_lib.running_game_info(hwnd)
    except Exception:
        logging.exception("running_game_info failed")
        return None
    if not info or not info.get("exe_path"):
        return None
    # Solo el juego de verdad: con la busqueda por titulo, Chrome o el
    # Explorador terminaban en extra_game_dirs como "carpeta del juego sin
    # plugin" (log del 10-10). Con ventana de otro .exe no hay diagnostico.
    import window_compat
    if sys.platform == "win32" and os.path.basename(info["exe_path"]).lower() not in window_compat.GAME_EXES:
        return None
    bin_dir = os.path.normpath(os.path.dirname(info["exe_path"]))
    if (plugin_installer.plugin_state(bin_dir) == "missing"
            and not plugin_installer.has_other_plugin(bin_dir)):
        # Copia del juego distinta a las detectadas por Steam (Epic, otra
        # biblioteca, carpeta movida): se suma a la lista de Setup para que el
        # boton "Install plugin" apunte a ESTA.
        if bin_dir not in _diagnosed_dirs:
            _diagnosed_dirs.add(bin_dir)
            settings = win_integration.load_settings()
            extra = settings.setdefault("extra_game_dirs", [])
            # same_dir y no comparacion de texto: la misma carpeta llega
            # escrita distinto segun de donde salga (ruta del proceso, Steam,
            # una junction), y comparando cadenas se agregaba igual y
            # aparecia una segunda vez en Setup.
            ya_esta = any(plugin_installer.same_dir(x, bin_dir) for x in extra) \
                or any(plugin_installer.same_dir(i["bin_dir"], bin_dir) for i in state.installs)
            if not ya_esta:
                extra.append(bin_dir)
                win_integration.save_settings(settings)
                state.refresh_installs()
            logging.info("Game running from %s without the plugin", bin_dir)
        return DETAIL_PLUGIN_ABSENT.format(bin_dir=bin_dir)
    if info.get("elevated_guess"):
        return DETAIL_ELEVATED
    # El plugin esta y el juego no lo cargo. Con Smart App Control prendido
    # lo mas probable es que lo bloquee (la DLL va sin firma), y "reinicia el
    # juego" no sirve de nada. En evaluacion no bloquea.
    if win_integration.smart_app_control() == "on":
        global _sac_anotado
        if not _sac_anotado:
            _sac_anotado = True
            logging.warning("Smart App Control is on and the game in %s didn't load the plugin", bin_dir)
        return DETAIL_SMART_APP_CONTROL
    return DETAIL_NOT_LOADED


def status_message() -> str:
    return json.dumps({
        "type": "client_status",
        "status": state.status,
        "game": state.game,
        "clientVersion": client_lib.CLIENT_VERSION,
        "detail": state.status_detail,
        "mapMods": state.map_mods,
        "activeMods": state.active_mods,
        "mapDlcs": state.map_dlcs,
        # Mapas armados en esta PC que coinciden con los mods activos. La web
        # los lee de /localmap/ del servidor local: en modo LAN del mismo
        # origen, y con el codigo de emparejamiento desde 127.0.0.1 (solo
        # sirve en esta misma PC; en otro dispositivo sigue con el de R2).
        "localMaps": local_maps_summary(),
        "localMapPort": local_server.HTTP_PORT if (state.local and not state.local.error) else None,
        # Con el overlay prendido la web manda el giro y lo que falta
        # ({"type": "nav_hud"}); apagado no manda nada.
        "overlay": state.overlay.enabled,
        # La empresa virtual de la cuenta y en que modo esta, para el chip del
        # tablero; None sin empresa. El cambio vuelve por set_vtc_mode.
        "vtc": state.vtc.actual,
        # Si lee la partida para seguir el GPS del juego (read_saves): None si
        # nadie contesto. La web avisa con una ruta en el GPS del juego, sin
        # trabajo y sin gameGps.
        "readSaves": state.leer_partidas,
    })


def local_maps_summary() -> dict:
    """Para la web, "fingerprint" es la version de los archivos (va en su ?v=):
    armado de nuevo con los mismos mods la huella no cambia y los archivos si.
    Los mapas de antes de la 1.5.47 no traen "build"."""
    return {g: {**{k: m.get(k) for k in ("variant", "fingerprint", "built", "cities", "mods", "companyIcons")},
                **({"fingerprint": m["build"]} if m.get("build") else {})}
            for g, m in state.local_maps.items()}


def refresh_map_mods(force: bool = False) -> bool:
    """Relee game.log.txt (cada 10 s como mucho: es chico) para saber que
    mods de mapa tiene activos el perfil cargado. Devuelve True si cambio."""
    now = time.time()
    if not force and now - state.map_mods_read_at < 10:
        return False
    state.map_mods_read_at = now
    try:
        mods = client_lib.read_map_mods()
    except Exception:
        logging.exception("read_map_mods failed")
        return False
    try:
        nombres = client_lib.read_active_mod_names()
    except Exception:
        logging.exception("read_active_mod_names failed")
        nombres = state.active_mods
    cambio_nombres = nombres != state.active_mods
    state.active_mods = nombres
    try:
        state.mounted_mods = client_lib.read_mounted_mods()
    except Exception:
        logging.exception("read_mounted_mods failed")
    cambio_nombres = refresh_local_maps() or cambio_nombres
    if mods != state.map_mods:
        state.map_mods = mods
        logging.info("Map mods detected: %s", mods)
        # Si cambiaron los mods de un juego (no el None de mientras carga), el
        # "fuera del mapa" que habia dicho la web era de otro mapa: Setup
        # seguia ofreciendo "Build my map" toda la sesion (usuario del 10-10,
        # con un aviso que ademas era falso).
        for game, valor in (mods or {}).items():
            if valor is not None and valor != state.last_known_mods.get(game):
                if game in state.last_known_mods:
                    state.offmap_games.discard(game)
                    state.offmap_places.pop(game, None)
                state.last_known_mods[game] = valor
        # Para etiquetar la sesion y el viaje de la cuenta con los mods. Con
        # el None de mientras carga el juego se mantienen los ultimos: la
        # sesion salia sin mapa (auditoria del 10-10).
        if getattr(state, "cuenta", None) is not None:
            sostenidos = {g: (v if v is not None else state.last_known_mods.get(g)) for g, v in (mods or {}).items()}
            state.cuenta.poner_mods(sostenidos if mods is not None else mods)
        return True
    return cambio_nombres


# ---------------------------------------------------------------------------
# Mapa armado en la PC ("Build my map", ver map_builder.py)
# ---------------------------------------------------------------------------

def game_dir_for(game: str) -> str | None:
    """Carpeta del juego (la de los .scs) a partir de bin/win_x64."""
    for install in state.installs:
        if install.get("game") == game:
            return os.path.dirname(os.path.dirname(install["bin_dir"]))
    return None


def keep_local_map_enabled() -> bool:
    """Seguir con el ultimo mapa armado aunque cambien los mods (Setup)."""
    return bool(win_integration.load_settings().get(map_builder.KEEP_SETTING))


def save_keep_local_map(valor: bool):
    settings = win_integration.load_settings()
    settings[map_builder.KEEP_SETTING] = bool(valor)
    win_integration.save_settings(settings)


def refresh_local_maps() -> bool:
    """Que mapa armado sirve para los mods activos ahora (huella igual, o el
    ultimo armado con keep_local_map). Le dice al servidor local que carpeta
    servir. Devuelve True si cambio."""
    nuevos = {}
    keep = keep_local_map_enabled()
    for game, rutas in (state.mounted_mods or {}).items():
        carpeta = game_dir_for(game)
        if not rutas or not carpeta:
            continue
        try:
            man = map_builder.map_in_use(game, map_builder.fingerprint(game, carpeta, rutas), keep)
        except Exception:
            logging.exception("built_map failed")
            man = None
        if man:
            nuevos[game] = man
    cambio = {g: (m.get("fingerprint"), m.get("built"), m.get("otherMods")) for g, m in nuevos.items()} != \
        {g: (m.get("fingerprint"), m.get("built"), m.get("otherMods")) for g, m in state.local_maps.items()}
    state.local_maps = nuevos
    local_server.local_map_dirs.clear()
    local_server.local_map_dirs.update({g: m["dir"] for g, m in nuevos.items()})
    if cambio:
        logging.info("Local maps in use: %s", {g: m.get("fingerprint") + (" (built for other mods)" if m.get("otherMods") else "")
                                               for g, m in nuevos.items()} or "none")
    return cambio


def can_build_map(game: str) -> bool:
    """Hay mods activos (los del game.log.txt de la ultima partida, asi que
    vale con el juego cerrado), se sabe donde esta el juego y no hay ya un
    mapa armado para esos mods. Setup ofrece armarlo a mano."""
    return (game not in state.local_maps and bool((state.mounted_mods or {}).get(game))
            and game_dir_for(game) is not None)


def can_rebuild_map(game: str) -> bool:
    """Ya hay un mapa armado para los mods activos y se puede armar otra vez."""
    return (game in state.local_maps and bool((state.mounted_mods or {}).get(game))
            and game_dir_for(game) is not None)


def game_log_path(game: str) -> str:
    """El game.log.txt de donde salen los mods de ese juego."""
    return client_lib.game_log_paths().get(game, "")


def local_map_row(game: str) -> str | None:
    """Lo que dice Setup de un juego que no tiene mapa armado ni se puede armar:
    'no_game_dir' (hay mods y no se sabe donde esta el juego), 'no_log' (el juego
    esta y su game.log.txt no), 'no_mods' (esta el log y no hay mods, o el juego
    se cerro sin cargar un perfil) o None (no se muestra: ni juego ni mods)."""
    if game in state.local_maps or can_build_map(game):
        return None
    if (state.mounted_mods or {}).get(game):
        return "no_game_dir"
    if game_dir_for(game) is None:
        return None
    return "no_mods" if os.path.isfile(game_log_path(game)) else "no_log"


def map_for_other_mods(game: str) -> bool:
    """El mapa en uso es el ultimo armado y no el de estos mods (keep_local_map)."""
    return bool((state.local_maps.get(game) or {}).get("otherMods"))


def needs_map_build(game: str) -> bool:
    """Ademas la web vio el camion, o el destino del trabajo, fuera del mapa:
    Setup lo ofrece primero, con el aviso de la bandeja. Tambien con el mapa de
    otros mods que se sigue usando: la web dice fuera de ese."""
    return (game in state.offmap_games or game in state.offmap_places) and (
        can_build_map(game) or (map_for_other_mods(game) and can_rebuild_map(game)))


def local_map_needed_text(game: str, nombre: str) -> str:
    """Con el camion adentro del mapa, "salio del mapa" no seria cierto."""
    place = state.offmap_places.get(game)
    if place and game not in state.offmap_games:
        return T("local_map_needed_place", game=nombre, place=place)
    return T("local_map_needed", game=nombre)


def on_offmap_place(game: str, place: str):
    """La web avisa que el destino del trabajo no esta en ningun mapa que le
    sirva a esos mods. Puede ser un evento y no un mod (Brackenreach): los
    textos dicen "si lo agrega uno de tus mods"."""
    if state.offmap_places.get(game) == place:
        return
    state.offmap_places[game] = place
    logging.info("Dashboard reports the job destination %s off the known %s map", place, game)
    if needs_map_build(game) and game not in state.offmap_notified and state.icon:
        state.offmap_notified.add(game)
        try:
            state.icon.notify(T("notify_local_map_place", place=place), "Truck Dash")
        except Exception as exc:
            logging.info("No se pudo mostrar el aviso del mapa: %s", exc)


def avisar_evento_vtc(empresa: dict, evento: dict, momento) -> None:
    """El aviso de Windows de un evento de la empresa (vtc.para_avisar)."""
    logging.info("VTC: aviso del evento %s de [%s]", evento["id"], empresa["tag"])
    if not state.icon:
        return
    try:
        state.icon.notify(vtc.texto_del_aviso(empresa, evento, momento, T), "Truck Dash")
    except Exception as exc:  # bajo Wine o sin soporte de avisos: no pasa nada
        logging.info("No se pudo mostrar el aviso del evento: %s", exc)


def on_offmap(game: str):
    """La web avisa que el camion quedo fuera del mapa que conoce."""
    if game in state.offmap_games:
        return
    state.offmap_games.add(game)
    logging.info("Dashboard reports the truck off the known %s map", game)
    if needs_map_build(game) and game not in state.offmap_notified and state.icon:
        state.offmap_notified.add(game)
        try:
            state.icon.notify(T("notify_local_map"), "Truck Dash")
        except Exception as exc:
            logging.info("No se pudo mostrar el aviso del mapa: %s", exc)


def frenar_armado_si_se_abre_el_juego(juego_abierto: threading.Event, termino: threading.Event):
    """El boton mira si el juego esta abierto solo al apretarlo, y el armado
    tarda minutos: si despues se abria el juego, el armador seguia con sus
    ~7 GB de memoria y el juego andando al lado. Se corta como con Cancelar."""
    while not termino.wait(map_builder.GAME_WATCH_SECONDS):
        if map_builder.game_running():
            juego_abierto.set()  # antes que cancelar: correr() lo mira al cortarse
            state.map_build_cancel.set()
            return


def avisar_armado_frenado():
    """Por la bandeja: con el juego abriendose, Setup no esta a la vista."""
    if not state.icon:
        return
    try:
        state.icon.notify(T("local_map_game_opened"), "Truck Dash")
    except Exception as exc:
        logging.info("No se pudo mostrar el aviso del armado: %s", exc)


# Menos que los 5 s en que stop_and_exit fuerza la salida
ARMADO_ESPERA_AL_SALIR_S = 3.0


def parar_armado_al_salir():
    """El armador es otro proceso: sin esto seguia solo despues de salir del
    cliente, sin nadie que lo frenara si se abria el juego. El hilo del armado
    lo corta en medio segundo; no se espera mas que ARMADO_ESPERA_AL_SALIR_S
    (un paso del grafo corre en este proceso y no se corta a mitad)."""
    hilo = state.map_build_thread
    if hilo is None or not hilo.is_alive():
        return
    state.map_build_cancel.set()
    hilo.join(ARMADO_ESPERA_AL_SALIR_S)


def start_map_build(game: str) -> bool:
    """Arma el mapa en un hilo. False si ya hay uno en curso."""
    if state.map_build and state.map_build.get("running"):
        return False
    rutas = list((state.mounted_mods or {}).get(game) or [])
    carpeta = game_dir_for(game)
    nombres = list((state.active_mods or {}).get(game) or [])
    state.map_build_cancel.clear()
    inicio = time.time()
    state.map_build = {"game": game, "step": "download", "error": None, "running": True, "started": inicio}
    juego_abierto = threading.Event()
    termino = threading.Event()

    def paso(nombre):
        state.map_build["step"] = nombre

    def correr():
        try:
            map_builder.build_map(game, carpeta, rutas, client_lib.CLIENT_VERSION, progress=paso,
                                  cancel=state.map_build_cancel, mod_names=nombres)
            refresh_local_maps()
            state.map_build = {"game": game, "step": "done", "error": None, "running": False}
        except map_builder.BuildCancelled:
            if juego_abierto.is_set():
                logging.info("Map build stopped: the game was opened")
                state.map_build = {"game": game, "step": "game_opened", "error": None, "running": False}
                avisar_armado_frenado()
            else:
                logging.info("Map build cancelled")
                state.map_build = {"game": game, "step": "cancelled", "error": None, "running": False}
        except Exception as exc:
            logging.exception("Map build failed")
            map_builder.limpiar_armados_fallidos(game)
            state.map_build = {"game": game, "step": "error", "error": str(exc), "running": False,
                               # MemoryError: el paso del grafo corre en este proceso, no en node
                               "out_of_memory": isinstance(exc, (map_builder.BuildOutOfMemory, MemoryError)),
                               "started": inicio}
        finally:
            termino.set()

    state.map_build_thread = threading.Thread(target=vigilar_hilo(correr, "map build"), daemon=True)
    state.map_build_thread.start()
    threading.Thread(target=vigilar_hilo(lambda: frenar_armado_si_se_abre_el_juego(juego_abierto, termino),
                                         "map build game watch"), daemon=True).start()
    return True


def vigilar_hilo(funcion, nombre):
    """Que una excepcion en un hilo deje rastro en el log."""
    def envuelta():
        try:
            funcion()
        except Exception:
            logging.exception("Thread %s died", nombre)
    return envuelta


class CloudLink:
    """Conexion al backend (relay). Reconecta sola; expone send() que
    descarta en silencio si no hay conexion en ese momento."""

    def __init__(self, backend_url: str, code: str, keybinds: dict):
        self.url = f"{backend_url}/ws/client/{code}"
        self.keybinds = keybinds
        self.ws = None
        # El ultimo pase de la VTC que se le mando al relay (ver mandar_pase_vtc).
        self.pase_vtc = None

    async def send(self, text: str):
        ws = self.ws
        if ws is None:
            return
        try:
            await ws.send(text)
        except Exception:
            pass

    async def run(self):
        import websockets

        # Una sola ruta por link: lo que aprendio (proxy o directo) sirve
        # para los reintentos siguientes.
        ruta = red.Ruta(self.url)
        while True:
            conecto = False
            try:
                async with websockets.connect(self.url, **ruta.opciones()) as ws:
                    conecto = True
                    self.ws = ws
                    state.set_cloud("connected")
                    logging.info("Connected to backend")
                    await ws.send(status_message())
                    await mandar_pase_vtc(self, forzar=True)
                    await client_lib.receive_commands(ws, self.keybinds)
            except (websockets.ConnectionClosed, OSError) as exc:
                logging.warning("Backend connection lost: %s", exc)
            except Exception:
                logging.exception("Unexpected error in backend link")
            finally:
                self.ws = None
                if not conecto:
                    ruta.fallo_al_conectar()
            state.set_cloud("reconnecting")
            await asyncio.sleep(client_lib.RECONNECT_DELAY_SECONDS)


async def mandar_pase_vtc(cloud, forzar: bool = False):
    """El pase del mapa en vivo de la empresa al relay, si cambio o al
    conectar (un relay redesplegado no se acuerda de nada). Solo al relay: el
    servidor LAN no tiene mapa de empresas."""
    pase = state.vtc.pase_para_relay()
    if forzar or pase != getattr(cloud, "pase_vtc", None):
        cloud.pase_vtc = pase
        await cloud.send(json.dumps({"type": "vtc_pass", "pass": pase}))


async def telemetry_loop(cloud: CloudLink, local: local_server.LocalServer):
    """Lee el SDK a 1 Hz y publica cada payload por los dos caminos (cloud y
    LAN). Independiente de si el backend esta accesible: sin internet, el
    modo LAN sigue andando."""
    import telemetry_compat

    telemetry_ready = False
    inactive_since = None
    last_status_sent = None
    last_cloud_send = 0.0
    lector_tmp = tmp_players.Lector()
    ultimo_tmp = 0.0

    async def publish_status():
        nonlocal last_status_sent
        refresh_map_mods()
        key = (state.status, state.status_detail, json.dumps(state.map_mods, sort_keys=True),
               json.dumps(state.active_mods, sort_keys=True), json.dumps(state.map_dlcs, sort_keys=True),
               json.dumps(local_maps_summary(), sort_keys=True), state.overlay.enabled,
               json.dumps(state.vtc.actual, sort_keys=True), state.leer_partidas)
        if key != last_status_sent:
            last_status_sent = key
            msg = status_message()
            await cloud.send(msg)
            await local.broadcast(msg, is_status=True)
        await mandar_pase_vtc(cloud)

    sin_memoria_desde = None
    ultimo_render, render_cambio_en, avisado_congelado = None, time.time(), False
    en_trabajo = False

    while True:
        if not telemetry_ready:
            try:
                telemetry_compat.init()
                client_lib.reset_event_state()
                telemetry_ready = True
                logging.info("Telemetry opened: %s", telemetry_compat.opened_block())
            except Exception:
                new_status = telemetry_status_when_unavailable()
                if new_status != state.status:
                    logging.info("Telemetry unavailable: %s", new_status)
                state.set_status(new_status)
                # Con el juego cerrado: al arrancar sin juego y cada vez que
                # se cierra (la memoria compartida se va y se cae aca).
                if new_status == "waiting_game":
                    actualizar_plugins_viejos()
                await publish_status()

                # El juego se fue de verdad: cuando se cierra, el plugin
                # desmapea la memoria compartida y init() deja de funcionar.
                # Mientras init() ande, el juego esta ahi aunque estemos en un
                # menu y aunque la ventana no se encuentre.
                if sin_memoria_desde is None:
                    sin_memoria_desde = time.time()
                if debe_cerrarse(state.vio_el_juego,
                                 win_integration.quit_on_game_close_enabled(),
                                 sin_memoria_desde, time.time()):
                    logging.info("El juego se cerro (la memoria compartida no esta "
                                 "hace %ss) y esta activo el cierre automatico: "
                                 "saliendo para soltar el prefijo", GRACIA_CIERRE)
                    apagar()
                    return
                await asyncio.sleep(client_lib.RECONNECT_DELAY_SECONDS)
                continue
            sin_memoria_desde = None
            state.vio_el_juego = True

        try:
            raw = telemetry_compat.get_data()
        except Exception:
            logging.exception("get_data() failed, re-initializing telemetry")
            telemetry_ready = False
            await asyncio.sleep(client_lib.RECONNECT_DELAY_SECONDS)
            continue

        # El plugin solo pone sdkActive en false cuando el juego se cierra
        # bien: si crashea o se cuelga, el ultimo cuadro queda en la memoria
        # con el camion andando y se seguian sumando horas de manejo a la
        # cuenta (log del 09-10: viaje clavado en 727 km con las horas
        # subiendo). renderTime avanza en cada frame, incluso en pausa: si no
        # cambia en FROZEN_FRAME_SECONDS, el cuadro es viejo. Sin el campo
        # (otra version del plugin) no se aplica.
        render = raw.get("renderTime")
        if render is None or render != ultimo_render:
            ultimo_render, render_cambio_en = render, time.time()
        congelado = render is not None and time.time() - render_cambio_en > FROZEN_FRAME_SECONDS
        if congelado and not avisado_congelado:
            logging.info("El juego no manda frames hace %d s: se toma como cerrado o colgado", FROZEN_FRAME_SECONDS)
        avisado_congelado = congelado

        if raw.get("sdkActive") and not congelado:
            inactive_since = None
            client_lib.update_job_snapshot(raw)
            if bool(raw.get("onJob")) != en_trabajo:
                en_trabajo = not en_trabajo
                if en_trabajo:
                    # Al tomar un trabajo el tablero dice para quien cuenta: con
                    # el modo de ahora, que se pudo cambiar en la web.
                    state.vtc.despertar()
            payload = client_lib.build_payload(raw)
            client_lib.attach_job_snapshot_if_finished(payload, raw)
            state.overlay_data.telemetria(payload)
            game = payload.get("game")
            vehiculo = " ".join(p for p in (payload.get("truckBrand"), payload.get("truckName")) if p) or None
            if state.set_status("live", game, vehiculo):
                open_web_ui()  # en modo autostart, recien aca (juego detectado) se abre el navegador
            state.discord.update(payload)
            # La cuenta se alimenta del MISMO payload que va al tablero, no
            # del bloque crudo: si se calcularan de fuentes distintas,
            # terminarian mostrando dos numeros para el mismo viaje.
            state.cuenta.tick(payload, raw)
            now_send = time.time()
            # Los jugadores de TruckersMP (tmp_players.py) van una vez por
            # segundo, despues del overlay, Discord y la cuenta, que no los
            # usan. Ese payload va al relay aunque no le toque: es el unico
            # del segundo que los lleva.
            con_tmp = False
            if now_send - ultimo_tmp >= tmp_players.CADA_S:
                ultimo_tmp = now_send
                jugadores = lector_tmp.leer()
                if jugadores is not None:
                    payload["tmpPlayers"] = client_lib.sin_no_finitos(jugadores)
                    con_tmp = True
            gps_partida = partida_gps.para_el_payload(state.gps_partida, game)
            if gps_partida:
                payload["gameGps"] = gps_partida
            text = json.dumps(payload)
            if (now_send - last_cloud_send >= client_lib.CLOUD_SEND_INTERVAL_SECONDS
                    or client_lib.payload_has_event(payload) or con_tmp):
                last_cloud_send = now_send
                await cloud.send(text)
            await local.broadcast(text)
        else:
            # Sin frame real del juego: en el menu, o el juego se cerro (la
            # memoria compartida sobrevive mientras tengamos el handle). Si la
            # ventana del juego ya no existe, se cierra el handle para volver
            # a "esperando el juego".
            if inactive_since is None:
                inactive_since = time.time()
            if time.time() - inactive_since > 5 and not client_lib.find_game_window():
                telemetry_compat.deinit()
                telemetry_ready = False
                inactive_since = None
                state.set_status("waiting_game")
                state.discord.update(None)
                # Se cerro el juego: la sesion de manejo termino. El viaje
                # no se cierra, porque cerrar el juego no entrega nada: el
                # servidor lo dara por abandonado si nunca vuelve.
                state.cuenta.cerrar_sesion()
                # OJO: aca NO se cierra la aplicacion. Que sdkActive este en
                # falso y que no se encuentre la ventana significa "no hay
                # frame del juego ahora mismo", que pasa en un menu, en pausa
                # o con el camion parado en una estacion. Bajo gamescope la
                # ventana ademas no se encuentra nunca. Cerrarse aca dejaba
                # sin cliente a alguien que estaba jugando.
                # El cierre real se decide mas abajo, cuando la memoria
                # compartida desaparece: eso solo pasa si el juego se fue.
            else:
                state.set_status("waiting_truck")
        await publish_status()
        await asyncio.sleep(client_lib.SEND_INTERVAL_SECONDS)


async def run_client(backend_url: str, fixed_code: str | None):
    logging.info("Starting client v%s, backend=%s", client_lib.CLIENT_VERSION, backend_url)
    # Para soporte: con Smart App Control prendido el plugin sin firma no carga.
    sac = win_integration.smart_app_control()
    if sac:
        logging.info("Smart App Control: %s", sac)
    state.cloud_viewers = None  # codigo nuevo = sesion nueva del relay
    state.refresh_installs()
    keybinds = client_lib.load_keybinds()

    # El servidor LAN arranca primero y no depende del backend: sin internet
    # el dashboard sigue disponible en la red local. Una sola instancia: si
    # run_client se relanza (Disconnect -> codigo nuevo) se reusa la que ya
    # tiene los puertos tomados.
    if state.local is None:
        state.local = local_server.LocalServer(keybinds, en_la_red=state.lan_en_la_red)
        asyncio.create_task(state.local.start())
        threading.Thread(target=win_integration.detectar_red_publica,
                         args=(local_server.lan_ip(),), daemon=True).start()
    local = state.local
    local.keybinds = keybinds

    # Placeholder sin conexion hasta tener codigo: telemetry_loop publica por
    # LAN igual y descarta el envio cloud mientras tanto.
    cloud = CloudLink(backend_url, "", keybinds)
    # El tilde de "compartir mi posicion" del tablero por LAN va al relay por
    # esta conexion, y lo que diga el relay vuelve a ese tablero.
    local.al_relay = cloud.send
    client_lib.on_live_share = local.avisar_live_share
    # Con eso el tablero por LAN comparte el plan de ruta con los demas
    local.plan_relay = lambda: ({"backend": state.backend_url, "code": state.code}
                                if state.backend_url and state.code else None)
    telemetry_task = vigilar(asyncio.create_task(telemetry_loop(cloud, local)), "telemetria")
    # Vacia la cola de la cuenta cada tanto. Aparte del bucle de
    # telemetria a proposito: que la API este caida no puede frenar
    # el tablero.
    cuenta_task = vigilar(asyncio.create_task(account_sync.bucle(state.cuenta)), "cuenta")

    # El mismo codigo de siempre si ya hay uno guardado: el link del celular
    # sigue funcionando entre arranques (ver win_integration.saved_pairing_code).
    code = fixed_code or win_integration.saved_pairing_code()
    while code is None:
        state.set_cloud("connecting")
        try:
            code = await asyncio.to_thread(client_lib.request_pairing_code, backend_url)
            win_integration.save_pairing_code(code)
        except Exception:
            logging.exception("Failed to get pairing code")
            state.set_cloud("offline")
            await asyncio.sleep(10)
    state.set_code(code)
    logging.info("Got pairing code %s", code)
    if not state.autostart_mode:
        # Un momento, para que el relay diga si ya hay un tablero conectado.
        asyncio.create_task(abrir_tablero_al_arrancar())
    asyncio.create_task(asyncio.to_thread(check_for_update_silent, backend_url))
    vigilar(asyncio.create_task(vigilar_interruptor(backend_url)), "interruptor de cuentas")

    cloud.url = f"{backend_url}/ws/client/{code}"
    try:
        await cloud.run()
    finally:
        telemetry_task.cancel()
        cuenta_task.cancel()


_loop: asyncio.AbstractEventLoop | None = None
_client_task: asyncio.Task | None = None


def _start_client_task(backend_url: str, fixed_code: str | None):
    global _client_task
    _client_task = _loop.create_task(run_client(backend_url, fixed_code))


def start_asyncio_thread(backend_url: str, fixed_code: str | None):
    def runner():
        global _loop
        _loop = asyncio.new_event_loop()
        asyncio.set_event_loop(_loop)
        _start_client_task(backend_url, fixed_code)
        _loop.run_forever()

    thread = threading.Thread(target=runner, daemon=True)
    thread.start()


def rotate_pairing_code() -> bool:
    """Tira el codigo actual y pide uno nuevo sin reiniciar el programa. Desde
    1.5.9 el codigo se guarda y se reusa, asi que hay que olvidarlo primero:
    si no, "pedir codigo nuevo" devolvia el mismo de siempre y los links
    viejos seguian funcionando."""
    global _browser_opened
    if _loop is None:
        return False
    logging.info("Rotando el codigo de pairing")
    win_integration.forget_pairing_code()

    def _do():
        global _browser_opened
        if _client_task:
            _client_task.cancel()
        state.set_code(None)
        state.set_cloud("connecting")
        _browser_opened = False
        _start_client_task(state.backend_url, None)

    _loop.call_soon_threadsafe(_do)
    return True


def disconnect_session(icon, item):
    rotate_pairing_code()


def _focus_running_instance() -> bool:
    """Le pide a la instancia que ya esta corriendo que muestre su ventana de
    Setup (ver /__show-setup en local_server). Si no contesta -version vieja,
    modo LAN caido- devuelve False y se avisa con un cartel."""
    try:
        pedido = Request(f"http://127.0.0.1:{local_server.HTTP_PORT}/__show-setup",
                         headers={local_server.SHOW_SETUP_HEADER: local_server.SHOW_SETUP_VALUE})
        with urlopen(pedido, timeout=3) as resp:
            return resp.status in (200, 204)
    except Exception:
        return False


def _message_box(text: str) -> None:
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, "Truck Dash", 0x40)  # MB_ICONINFORMATION
    except Exception:
        logging.info(text)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--backend", default=DEFAULT_BACKEND)
    parser.add_argument("--code", default=None)
    parser.add_argument("--web-url", default=DEFAULT_WEB_URL, help="Web URL to open (for local development)")
    parser.add_argument("--autostart", action="store_true", help="Launched by Windows startup: no setup window, browser opens when the game starts")
    parser.add_argument("--apply-update", default=None, help=argparse.SUPPRESS)
    parser.add_argument("--finish-update", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--target", default=None, help=argparse.SUPPRESS)
    parser.add_argument("--wait-pid", type=int, default=None, help=argparse.SUPPRESS)
    parser.add_argument("--relaunch", action="store_true", help=argparse.SUPPRESS)  # relanzado por la instancia anterior: esperar a que suelte el mutex  # URL de un zip: aplica la actualizacion y relanza (para probar el flujo real)
    args = parser.parse_args()
    # El idioma elegido en Setup, antes de escribir cualquier texto.
    i18n.set_language(win_integration.load_settings().get("language"))
    cargar_carpetas_de_datos()

    # Modo ayudante: lo lanza la version vieja y lo unico que hace es esperar
    # a que muera, pisarla y arrancar la nueva. Va antes que todo lo demas, y
    # sobre todo antes del mutex de instancia unica: no es una instancia.
    if args.finish_update:
        relaunch = [win_integration.AUTOSTART_FLAG] if args.autostart else None
        return win_integration.finish_update(args.target, args.wait_pid, relaunch)

    if args.apply_update:
        logging.info("Applying update from %s (test flag)", args.apply_update)
        staged = win_integration.stage_update(args.apply_update, None, progress=lambda k: logging.info("update: %s", k))
        win_integration.start_updater(staged)
        win_integration.stop_and_exit()
        return

    # El inicio con Windows apuntando a otra copia (la version nueva bajada a
    # otra carpeta): desde ahora arranca esta.
    otra_copia = win_integration.refresh_autostart_path()

    # Issue #4: una sola instancia. Un segundo doble clic trae al frente la
    # ventana de la que ya esta corriendo, que es lo que espera cualquiera.
    # Si la que corre es esa otra copia, abrir su ventana confundia (se
    # cambiaban los ajustes de la vieja): se dice cual cerrar.
    if not win_integration.acquire_single_instance(wait_seconds=12.0 if args.relaunch else 0.0):
        logging.info("Ya hay una instancia corriendo%s", f" (el inicio con Windows era {otra_copia})" if otra_copia else ", se le pide que muestre la ventana")
        if otra_copia:
            _message_box(T("other_copy_running", path=otra_copia))
        elif not _focus_running_instance():
            _message_box(T("already_running"))
        return

    local_server.on_show_setup = open_setup_window
    client_lib.on_offmap = on_offmap
    client_lib.on_offmap_place = on_offmap_place
    client_lib.on_nav_hud = state.overlay_data.navegacion
    client_lib.on_viewers = lambda n: setattr(state, "cloud_viewers", n)
    client_lib.on_vtc_mode = state.vtc.poner_modo
    ajustes_overlay = win_integration.overlay_settings()
    state.overlay_layout = {k: ajustes_overlay[k] for k in ("corner", "size", "items", "pos", "screen", "opacity")}
    if ajustes_overlay["enabled"]:
        state.overlay.set_enabled(True)
    if win_integration.overlay_supported():
        state.overlay_tecla.poner(ajustes_overlay["hotkey"])
    state.discord.set_enabled(bool(win_integration.load_settings().get("discord_presence")))
    win_integration.cleanup_old_exe()
    state.web_url = args.web_url
    state.backend_url = args.backend
    state.autostart_mode = args.autostart

    # Antes de arrancar el hilo: first_run_done se guarda mas abajo.
    state.lan_en_la_red = local_server.lan_al_arrancar(win_integration.load_settings())
    state.leer_partidas = partida_gps.estado_del_ajuste(win_integration.load_settings())
    start_asyncio_thread(args.backend, args.code)
    threading.Thread(target=vigilar_partidas, daemon=True).start()
    threading.Thread(target=state.vtc.vigilar, args=(lambda: state.status == "live",), daemon=True).start()
    threading.Thread(target=state.vtc.vigilar_avisos, args=(avisar_evento_vtc,), daemon=True).start()
    # Unos segundos despues, para no salir encima del arranque. Daemon: puede
    # quedarse esperando el juego, y no tiene que trabar la salida.
    aviso = threading.Timer(10, preguntar_leer_partidas)
    aviso.daemon = True
    aviso.start()

    settings = win_integration.load_settings()
    if not settings.get("first_run_done") and not args.autostart:
        settings["first_run_done"] = True
        win_integration.save_settings(settings)
        open_setup_window()

    if pystray is None:
        # Sin bandeja se sigue igual: la ventana de Setup pasa a ser la
        # interfaz principal y el codigo de pairing se ve ahi. En modo
        # autostart no hay ventana que mostrar, asi que solo se espera.
        logging.warning(f"Sin bandeja del sistema ({PYSTRAY_ERROR}); se sigue sin icono.")
        if args.autostart:
            threading.Event().wait()
        else:
            SetupWindow().run()
        sys.exit(0)

    menu_items = [
        pystray.MenuItem(texto_menu("menu_setup"), open_setup_window, default=True),
        pystray.MenuItem(texto_menu("menu_open_dashboard"), open_web_menu_item),
        pystray.MenuItem(texto_menu("menu_account"), open_account_menu_item,
                         visible=lambda item: cuentas_visibles()),
        menu_vtc(),
        pystray.MenuItem(texto_menu("menu_show_code"), show_code_notification),
        pystray.MenuItem(texto_menu("menu_lan"), show_lan_menu_item),
        pystray.MenuItem(texto_menu("menu_overlay"), toggle_overlay_menu_item,
                         checked=lambda item: state.overlay.enabled,
                         visible=win_integration.overlay_supported()),
        pystray.MenuItem(texto_menu("menu_disconnect"), disconnect_session),
        pystray.MenuItem(texto_menu("menu_autostart"), toggle_autostart_menu_item, checked=lambda item: win_integration.is_autostart_enabled(), enabled=lambda item: win_integration.exe_path() is not None),
        pystray.MenuItem(texto_menu("menu_check_updates"), check_for_update_menu_item),
        pystray.MenuItem(texto_menu("menu_show_log"), show_log_location),
        pystray.MenuItem(texto_menu("menu_report"), report_problem),
    ]
    if DONATE_URL:
        menu_items.append(pystray.MenuItem(texto_menu("menu_support"), open_donate))
    menu_items.append(pystray.MenuItem(texto_menu("menu_quit"), quit_app))
    icon = pystray.Icon("truck-dash", make_icon_image(), "Truck Dash", pystray.Menu(*menu_items))
    state.icon = icon

    def _al_mostrar_el_icono(ic):
        # pystray pide hacerlo visible a mano cuando se le pasa setup.
        ic.visible = True
        # El aviso espera unos segundos: recien arrancado Windows lo pierde.
        threading.Timer(8, lambda: anunciar_cuentas(ic)).start()

    icon.run(setup=_al_mostrar_el_icono)
    sys.exit(0)


if __name__ == "__main__":
    main()
