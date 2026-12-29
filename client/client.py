"""
Cliente local del companion de ETS2/ATS.

Lee la telemetria del juego (via truck_telemetry) y la manda por WebSocket
al backend, que la reenvia a la web conectada con el mismo codigo de pairing.

Uso:
  python client.py                          # local, contra backend en localhost:8123
  python client.py --backend wss://tu-backend.up.railway.app

Al arrancar, si no se paso --code, pide uno nuevo al backend (POST /pair/new)
y lo muestra en consola para que el usuario lo tipee en la web.
"""

import argparse
import asyncio
import ctypes
import glob
import json
import logging
import math
import os
import re
import sys
import time

IS_WINDOWS = sys.platform == "win32"
import entrada_sdk
import keys_compat
import telemetry_compat
import trabajo_bus
import window_compat
import websockets
from urllib.request import Request

import red

# Usa el almacen de certificados nativo de Windows/macOS/Linux para validar
# TLS, en vez del bundle de certificados que trae empaquetado Python (via
# certifi) - asi valida exactamente igual que el navegador del usuario. Sin
# esto, algunas PCs ven "certificate has expired" en el cliente (bundle
# desactualizado, ej. la cadena vieja de Let's Encrypt via DST Root CA X3,
# que expiro en 2021) mientras Chrome/Edge, que si usan el almacen del SO,
# ven el mismo certificado como valido.
import truststore
truststore.inject_into_ssl()

# Tasa de envio. La web interpola entre ticks: a 1 Hz el camion "salta" y
# los giros llegan tarde; a 4 Hz por el relay (unos 5 KB/s por sesion) se ve
# fluido, y en LAN (sin costo de red) va a 10 Hz. El loop corre a la tasa
# LAN y manda al relay solo cada CLOUD_SEND_INTERVAL - salvo que el tick
# traiga un evento (entrega, peaje, multa...), que se manda siempre.
SEND_INTERVAL_SECONDS = 0.1
CLOUD_SEND_INTERVAL_SECONDS = 0.25
RECONNECT_DELAY_SECONDS = 3.0

# Se bumpea a mano en cada release nueva del .exe (junto con /admin/stats/seed
# {"latest_client_version": "..."} en el backend) - se manda en cada payload
# para que /app pueda avisar si el cliente conectado quedo desactualizado.
CLIENT_VERSION = "1.5.54"
red.AGENTE = f"TruckDash/{CLIENT_VERSION}"

# Comandos que la web puede mandar para simular una tecla en el juego. Estos
# son solo el ultimo respaldo si no se pudo detectar nada real - ver
# detect_keybinds_from_controls_sii() mas abajo, que lee el controls.sii del
# perfil del juego y devuelve las teclas que el usuario tiene configuradas de
# verdad (mucho mas confiable que adivinar).
DEFAULT_KEYBINDS = {
    "toggle_hazards": "z",
    "toggle_beacon": "o",
    "toggle_differential_lock": None,
    "toggle_parking_brake": ".",
    "toggle_engine": "e",
    "toggle_trailer": None,
    "cycle_camera": "f1",
    "toggle_cruise_control": "c",
    "cycle_lights": "l",
    "toggle_high_beam": "k",
    "toggle_infotainment": None,
    "toggle_lift_axle": None,
    "toggle_wipers": "p",
}

GAME_WINDOW_TITLES = ("Euro Truck Simulator 2", "American Truck Simulator")

# En Linux no existen: las cuatro funciones que los usan (buscar la ventana
# del juego, traerla al frente, mandar teclas) tienen su propio camino y se
# resuelven aparte. Sin esto el modulo ni siquiera se puede importar.
if IS_WINDOWS:
    _user32 = ctypes.windll.user32
    _kernel32 = ctypes.windll.kernel32
    _shell32 = ctypes.windll.shell32
else:
    _user32 = _kernel32 = _shell32 = None

# Nombre de nuestra accion -> nombre interno que usa SCS en controls.sii
# (linea "mix <nombre_scs> `...`"). Se saco leyendo un controls.sii real -
# no esta documentado oficialmente, puede variar entre versiones del juego.
# Con ese mismo nombre lo aprieta el plugin (BOTONES de entrada_sdk.py).
ACTION_TO_SCS_ACTION = {
    "toggle_hazards": "flasher4way",
    "toggle_beacon": "beacon",
    "toggle_differential_lock": "diflock",
    "toggle_parking_brake": "parkingbrake",
    "toggle_engine": "engine",
    "toggle_trailer": "attach",
    "cycle_camera": "camcycle",
    "toggle_cruise_control": "cruiectrl",
    "cycle_lights": "light",
    "toggle_high_beam": "hblight",
    "toggle_infotainment": "infotainment",
    "toggle_lift_axle": "liftaxle",
    "toggle_wipers": "wipers",
}

# Nombres de tecla que usa SCS en controls.sii -> nombre que espera
# keys_compat. No hace falta que sea exhaustivo (solo lo que realmente
# puede terminar asignado a estos comandos), las teclas no listadas se pasan
# tal cual (funciona para la mayoria de las letras sueltas).
_SCS_KEY_TO_NOMBRE = {
    "space": "space", "esc": "esc", "tab": "tab", "backspace": "backspace",
    "enter": "enter", "numenter": "enter",
    "del": "delete", "ins": "insert", "home": "home", "end": "end",
    "pgup": "pageup", "pgdn": "pagedown",
    "uarrow": "up", "darrow": "down", "larrow": "left", "rarrow": "right",
    "lshift": "shiftleft", "rshift": "shiftright",
    "lctrl": "ctrlleft", "rctrl": "ctrlright",
    "lalt": "altleft", "ralt": "altright",
    "grave": "`", "minus": "-", "equals": "=",
    "lbracket": "[", "rbracket": "]", "backslash": "\\",
    "semicolon": ";", "apostrophe": "'", "comma": ",", "period": ".", "slash": "/",
    "numplus": "add", "numminus": "subtract", "nummultiply": "multiply", "numslash": "divide",
}
for _i in range(10):
    _SCS_KEY_TO_NOMBRE[f"key{_i}"] = str(_i)
for _i in range(1, 13):
    _SCS_KEY_TO_NOMBRE[f"f{_i}"] = f"f{_i}"

_MIX_LINE_RE = re.compile(r'"mix\s+([a-zA-Z0-9_]+)\s+`([^`]*)`"')
_KEYBOARD_BIND_RE = re.compile(r"keyboard\.([a-zA-Z0-9_]+)")


def documents_folder() -> str:
    """Carpeta donde el juego guarda perfiles y game.log.txt, un nivel
    arriba de "Euro Truck Simulator 2" / "American Truck Simulator"."""
    if not IS_WINDOWS:
        # En Linux nativo no hay "Documentos": el juego escribe en
        # ~/.local/share, con los mismos nombres de carpeta adentro.
        return window_compat.data_dir()
    # No asumir "~/Documents" - OneDrive puede redirigir la carpeta de
    # Documentos a otro lado (ej. "OneDrive/Documentos"), y ahi es donde el
    # juego realmente guarda los perfiles.
    class _Guid(ctypes.Structure):
        _fields_ = [
            ("Data1", ctypes.c_ulong), ("Data2", ctypes.c_ushort), ("Data3", ctypes.c_ushort),
            ("Data4", ctypes.c_ubyte * 8),
        ]
    folderid_documents = _Guid(0xFDD39AD0, 0x238F, 0x46AF, (ctypes.c_ubyte * 8)(0xAD, 0xB4, 0x6C, 0x85, 0x48, 0x03, 0x69, 0xC7))
    path_ptr = ctypes.c_wchar_p()
    try:
        if _shell32.SHGetKnownFolderPath(ctypes.byref(folderid_documents), 0, 0, ctypes.byref(path_ptr)) == 0:
            path = path_ptr.value
            ctypes.windll.ole32.CoTaskMemFree(path_ptr)
            return path
    except Exception:
        pass
    return os.path.expanduser("~/Documents")


# ---------------------------------------------------------------------------
# Deteccion de mods de mapa activos, leyendo game.log.txt (texto plano que el
# juego reescribe en cada arranque y donde lista los mods del perfil al
# cargarlo). Asi la web elige sola el mapa (ProMods, Coast to Coast, ProMods
# Canada) en vez de pedirle al usuario que marque que tiene instalado.
# ---------------------------------------------------------------------------
_MOD_LINE_RE = re.compile(r"\[mods\] Active (?:local|workshop) mod (?:ID )?(?P<file>\S+) \(name: (?P<name>.*?), version: (?P<version>.*?), author: (?P<author>.*?)\)")
_MODS_HEADER_RE = re.compile(r"\[mods\] Active (\d+) mods")


GAME_DATA_DIRS = {"ets2": "Euro Truck Simulator 2", "ats": "American Truck Simulator"}

# {juego: carpeta que contiene la del juego}, las elegidas en Setup: quien abre
# el juego con -homedir la tiene en otro disco (Discord 26-12). La llena
# tray_client desde los ajustes; vacia, todo sale de Documentos.
carpetas_elegidas: dict = {}


def _fecha_del_log(raiz: str, game: str) -> float:
    try:
        return os.path.getmtime(os.path.join(raiz, GAME_DATA_DIRS[game], "game.log.txt"))
    except OSError:
        return 0.0


def documents_for(game: str) -> str:
    """Como documents_folder, para un juego: la carpeta elegida en Setup o
    Documentos. Gana la del log mas nuevo, que es donde el juego escribe ahora:
    si se deja de usar -homedir, o el disco no esta, se vuelve solo a Documentos."""
    docs = documents_folder()
    elegida = carpetas_elegidas.get(game)
    if (elegida and os.path.isdir(os.path.join(elegida, GAME_DATA_DIRS[game]))
            and _fecha_del_log(elegida, game) >= _fecha_del_log(docs, game)):
        return elegida
    return docs


def carpetas_de_datos_en(ruta: str) -> dict:
    """{juego: carpeta que la contiene} segun lo que se eligio: la carpeta de
    datos de un juego, la que las contiene, o la "mod" de adentro. La de
    instalacion se llama igual en Steam, pero no tiene el log ni los perfiles."""
    ruta = os.path.normpath(ruta)
    padre = os.path.dirname(ruta)
    for raiz in (ruta, padre, os.path.dirname(padre)):
        # Subiendo, solo el juego de la carpeta elegida, no el de al lado.
        dentro = os.path.normcase(os.path.relpath(ruta, raiz)).split(os.sep)[0]
        out = {}
        for game, nombre in GAME_DATA_DIRS.items():
            if raiz != ruta and dentro != os.path.normcase(nombre):
                continue
            if any(os.path.exists(os.path.join(raiz, nombre, x)) for x in ("game.log.txt", "profiles", "steam_profiles")):
                out[game] = raiz
        if out:
            return out
    return {}


def game_log_paths() -> dict:
    return {g: os.path.join(documents_for(g), nombre, "game.log.txt") for g, nombre in GAME_DATA_DIRS.items()}


def parse_active_mods(log_text: str) -> list | None:
    """Lista de mods activos del ULTIMO perfil cargado segun el log, como
    [{file, name, version, author}], o None si el log no tiene ninguna lista
    de mods todavia (el juego no llego a cargar un perfil)."""
    last_header = None
    for m in _MODS_HEADER_RE.finditer(log_text):
        last_header = m
    if last_header is None:
        return None
    mods = []
    for m in _MOD_LINE_RE.finditer(log_text, last_header.end()):
        mods.append({"file": m.group("file"), "name": m.group("name"), "version": m.group("version"), "author": m.group("author")})
    return mods


def es_de_promods(mod: dict) -> bool:
    """Un paquete de ProMods o un conector suyo: el archivo empieza con
    "promods" o "cnx-pm" (promods-eu-map-v284, cnx-pm-eu-v284-v104) o el
    nombre con "ProMods" (los manifest dicen "ProMods Map Package", "ProMods
    Canada Definition Package"...). No un mod que solo lo nombra: con "Real
    life currency exchange ratio - ProMods version" la web cargaba el mapa de
    ProMods a quien jugaba sin el (reportes #56 y #58, 16-11: Valencia fuera
    de la ruta cada 200 m, y la Islandia de ProMods en vez de la del juego)."""
    archivo = str(mod.get("file") or "").strip().lower()
    nombre = str(mod.get("name") or "").strip().lower()
    return archivo.startswith(("promods", "cnx-pm")) or nombre.startswith("promods")


def detect_map_mods(mods: list) -> dict:
    """{promods, promods_canada, c2c} a partir de nombres/archivos de mods.
    ProMods Europa y sus addons (ME, Maghreb, TGS) cuentan como 'promods';
    'ProMods Canada' es el pack de ATS."""
    flags = {"promods": False, "promods_canada": False, "c2c": False, "rusmap": False, "reforma": False, "roextended": False, "grand_utopia": False, "eu_grand_utopia": False, "canada_expansion": False, "ats_expansion": False, "truckersmp": False}
    for mod in mods:
        text = f"{mod.get('file', '')} {mod.get('name', '')}".lower()
        if es_de_promods(mod):
            if "canada" in text or "promods-ats" in text or "pm-ats" in text:
                flags["promods_canada"] = True
            else:
                flags["promods"] = True
        if "coast to coast" in text or "coast2coast" in text or re.search(r"c2c", text):
            flags["c2c"] = True
        if "rusmap" in text:
            flags["rusmap"] = True
        # Reforma, Mega Resources, Sierra Nevada y el OtherMaps Patch llevan "reforma" en el nombre
        if "reforma" in text:
            flags["reforma"] = True
        # Roextended: los conectores se llaman ROEX53..., el mapa Hybrid "161Hybrid2v3"
        if "roex" in text or re.search(r"\d{3}hybrid\d", text):
            flags["roextended"] = True
        if "grand utopia" in text or "grandutopia" in text or "grand_utopia" in text:
            flags["grand_utopia"] = True
        # European Grand Utopia (Adyox) pega el archipielago al mapa de
        # Europa, y pide tener tambien el Grand Utopia original cargado. Sin
        # esta marca aparte la web elegia el Grand Utopia standalone, otro
        # mapa con otra proyeccion.
        if "european grand utopia" in text:
            flags["eu_grand_utopia"] = True
        # Western/Eastern Canada Expansion (JacobKazias) y sus conectores
        # ("Western Canada C2C Only Connections"...). No confundir con
        # ProMods Canada, que no dice "western" ni "eastern".
        if re.search(r"(western|eastern)[ _-]?canada", text):
            flags["canada_expansion"] = True
        # ATS Expansion (Sineptorro): "ATS_Expansion_v23.0_1.61.scs", "ATS
        # Expansion v23.0". Otro mapa que los de Canada, que dicen "canada".
        if re.search(r"\bats[ _-]?expansion", text):
            flags["ats_expansion"] = True
    return flags


_TMP_MOUNT_RE = re.compile(r"\[fs\] device .*truckersmp.*\.mp mounted to mod pool", re.IGNORECASE)


def is_truckersmp_session(log_text: str) -> bool:
    """El launcher de TruckersMP monta sus paquetes .mp desde
    %APPDATA%/TruckersMP/installation/... y el juego lo escribe en el log
    ("[fs] device C:/.../TruckersMP/installation/data/ets2/mods/data1.mp
    mounted to mod pool."); en una sesion normal no aparece. Ojo: en esas
    sesiones el log NO trae la lista "[mods] Active N mods"."""
    return bool(_TMP_MOUNT_RE.search(log_text))


def truckersmp_mounted_mods(log_text: str) -> list:
    """Los mods del jugador en una sesion de TruckersMP, como parse_active_mods
    pero solo con el archivo. Ahi el log no trae la lista "[mods] Active", y sin
    ella no se veia ProMods en su servidor: la web cargaba el mapa de TruckersMP
    (reportes #82 y #83, 29-12). El juego monta en el mod pool solo los activos;
    los .mp de TruckersMP quedan afuera."""
    import map_builder
    mods = []
    for m in map_builder._MOUNT_RE.finditer(log_text):
        ruta = m.group("path").strip().replace("\\", "/")
        if "/truckersmp/" in ruta.lower():
            continue
        mods.append({"file": os.path.splitext(ruta.rstrip("/").rsplit("/", 1)[-1])[0], "name": ""})
    return mods


# DLC de mapa: archivo en la carpeta del juego -> id de la web (DLC_LIST en
# docs/app/pure.js). Steam baja el archivo de un DLC solo si lo tenes (y no
# lo desactivaste en Steam), asi que con mirar la carpeta alcanza para que
# las rutas eviten los que no tenes sin preguntar nada. Tabla de
# truckermudgeon/maps (libs/map/constants.ts) mas South Dakota.
MAP_DLC_FILES = {
    "ats": {
        "dlc_nevada.scs": "nv", "dlc_arizona.scs": "az", "dlc_nm.scs": "nm", "dlc_or.scs": "or",
        "dlc_wa.scs": "wa", "dlc_ut.scs": "ut", "dlc_id.scs": "id", "dlc_co.scs": "co",
        "dlc_wy.scs": "wy", "dlc_mt.scs": "mt", "dlc_tx.scs": "tx", "dlc_ok.scs": "ok",
        "dlc_ks.scs": "ks", "dlc_ne.scs": "ne", "dlc_ar.scs": "ar", "dlc_mo.scs": "mo",
        "dlc_ia.scs": "ia", "dlc_la.scs": "la", "dlc_il.scs": "il", "dlc_sd.scs": "sd",
    },
    "ets2": {
        "dlc_east.scs": "east", "dlc_north.scs": "north", "dlc_fr.scs": "fr", "dlc_it.scs": "it",
        "dlc_balt.scs": "balt", "dlc_balkan_e.scs": "blacksea", "dlc_iberia.scs": "iberia",
        "dlc_balkan_w.scs": "wbalkans", "dlc_greece.scs": "greece", "dlc_polar.scs": "nordic",
        "dlc_krone.scs": "krone", "dlc_feldbinder.scs": "feldbinder",
    },
}


def installed_map_dlcs(game_root: str, game: str) -> list | None:
    """Ids de los DLC de mapa instalados en esa carpeta del juego, ordenados.
    None si la carpeta no se puede leer (no es lo mismo que no tener ninguno)."""
    try:
        nombres = {n.lower() for n in os.listdir(game_root)}
    except OSError:
        return None
    return sorted(i for archivo, i in MAP_DLC_FILES.get(game, {}).items() if archivo in nombres)


def read_installed_dlcs(installs: list) -> dict:
    """{'ats': [ids], 'ets2': [ids]} de las instalaciones encontradas (las de
    plugin_installer: bin_dir es <juego>/bin/win_x64). Con dos instalaciones
    del mismo juego, la union. Un juego sin instalacion no aparece."""
    out = {}
    for inst in installs or []:
        game = inst.get("game")
        if game not in MAP_DLC_FILES or not inst.get("bin_dir"):
            continue
        raiz = os.path.dirname(os.path.dirname(os.path.normpath(inst["bin_dir"])))
        encontrados = installed_map_dlcs(raiz, game)
        if encontrados is None:
            continue
        out[game] = sorted(set(out.get(game, [])) | set(encontrados))
    return out


ACTIVE_MOD_NAMES_MAX = 150
ACTIVE_MOD_NAME_LEN = 80


def active_mod_names(mods: list | None) -> list | None:
    """Nombres de los mods activos, para reportar un mapa que no conocemos
    (el camion fuera del mapa de su variante): el mod de mapa sale arriba
    solo, porque esta en todos los reportes de esa zona. Sin autor ni
    version; sin repetidos; hasta ACTIVE_MOD_NAMES_MAX. None si el log no
    tiene la lista (por ejemplo en TruckersMP)."""
    if mods is None:
        return None
    out = []
    for m in mods:
        nombre = " ".join(str(m.get("name") or m.get("file") or "").split())[:ACTIVE_MOD_NAME_LEN]
        if nombre and nombre not in out:
            out.append(nombre)
        if len(out) >= ACTIVE_MOD_NAMES_MAX:
            break
    return out


def read_active_mod_names() -> dict:
    """{'ets2': [nombres] | None, 'ats': [...] | None}, del mismo
    game.log.txt que read_map_mods."""
    result = {}
    for game, path in game_log_paths().items():
        try:
            with open(path, encoding="utf-8", errors="ignore") as f:
                text = f.read()
        except OSError:
            result[game] = None
            continue
        result[game] = active_mod_names(parse_active_mods(text))
    return result


def read_mounted_mods() -> dict:
    """{'ets2': [rutas] | None, 'ats': [...] | None}: los archivos de los mods
    del perfil cargado, del mismo game.log.txt (ver map_builder)."""
    import map_builder
    result = {}
    for game, path in game_log_paths().items():
        try:
            with open(path, encoding="utf-8", errors="ignore") as f:
                result[game] = map_builder.mounted_mod_paths(f.read())
        except OSError:
            result[game] = None
    return result


def read_map_mods() -> dict:
    """{'ets2': {...flags} | None, 'ats': {...} | None} - None = sin datos
    (el log no existe o no tiene lista de mods)."""
    result = {}
    for game, path in game_log_paths().items():
        try:
            with open(path, encoding="utf-8", errors="ignore") as f:
                text = f.read()
        except OSError:
            result[game] = None
            continue
        mods = parse_active_mods(text)
        flags = detect_map_mods(mods) if mods is not None else None
        if is_truckersmp_session(text):
            flags = flags or detect_map_mods(truckersmp_mounted_mods(text))
            flags["truckersmp"] = True
        result[game] = flags
    return result


def find_controls_sii_files(game_dirs=("Euro Truck Simulator 2", "American Truck Simulator")) -> list:
    files = []
    for game_dir in game_dirs:
        docs = next((documents_for(g) for g, n in GAME_DATA_DIRS.items() if n == game_dir), None) or documents_folder()
        for pattern in ("steam_profiles/*/controls.sii", "profiles/*/controls.sii"):
            files.extend(glob.glob(os.path.join(glob.escape(docs), game_dir, pattern)))
    # Los backups de perfil tras un update de version (ej. "steam_profiles(1.61.x).bak")
    # no son el perfil activo, hay que descartarlos.
    return [f for f in files if ".bak" not in f.lower()]


def parse_controls_sii(text: str) -> dict:
    """{accion_scs: nombre_de_tecla o None} de cada linea 'mix' del
    controls.sii - solo mira el primer binding de teclado de cada una,
    ignora binds de joystick/mouse."""
    result = {}
    for match in _MIX_LINE_RE.finditer(text):
        action, expr = match.group(1), match.group(2)
        key_match = _KEYBOARD_BIND_RE.search(expr)
        if key_match:
            scs_key = key_match.group(1)
            result[action] = _SCS_KEY_TO_NOMBRE.get(scs_key, scs_key)
        else:
            result[action] = None
    return result


def detect_keybinds_from_controls_sii(game_dir: str | None = None) -> dict:
    """Lee el controls.sii real del juego (el perfil modificado mas
    recientemente, de `game_dir` o de cualquiera de los dos juegos) y devuelve
    nuestras acciones mapeadas a la tecla que el usuario tiene configurada de
    verdad, o a None si en el juego no tiene ninguna de teclado.
    Best-effort: cualquier error (no encontro el archivo, formato
    inesperado) devuelve {} sin romper nada - el llamador sigue teniendo los
    defaults hardcodeados como respaldo."""
    files = find_controls_sii_files((game_dir,)) if game_dir else find_controls_sii_files()
    if not files:
        return {}
    newest = max(files, key=os.path.getmtime)
    try:
        with open(newest, "r", encoding="utf-8", errors="ignore") as f:
            text = f.read()
        scs_binds = parse_controls_sii(text)
    except Exception as exc:
        logging.warning(f"No se pudo leer/parsear controls.sii ({exc})")
        return {}
    return {
        our_action: scs_binds.get(scs_action)
        for our_action, scs_action in ACTION_TO_SCS_ACTION.items()
        if scs_action in scs_binds
    }


def con_las_del_juego(keybinds: dict, detectadas: dict) -> dict:
    """`keybinds` con las teclas que el juego tiene de verdad, que pisan a las
    guardadas. Una accion sin tecla en el juego no se queda con la nuestra de
    fabrica, que ahi es de otra cosa: con la baliza solo en el volante, el
    boton mandaba la "o", que abria el infotainment (24-11). Si en Remap le
    pusieron otra, esa queda."""
    resultado = dict(keybinds)
    for accion, tecla in detectadas.items():
        if tecla:
            resultado[accion] = tecla
        elif resultado.get(accion) == DEFAULT_KEYBINDS.get(accion):
            resultado[accion] = None
    return resultado


def keybinds_path() -> str:
    # Al lado del .exe (o del script, corriendo desde fuente) - no en el
    # directorio de trabajo actual, que puede variar segun como se lance.
    exe = sys.executable
    if getattr(sys, "frozen", False) and os.path.islink(exe):
        exe = os.path.realpath(exe)  # winget: ver win_integration._executable
    base_dir = os.path.dirname(exe if getattr(sys, "frozen", False) else os.path.abspath(__file__))
    return os.path.join(base_dir, "keybinds.json")


def load_keybinds() -> dict:
    path = keybinds_path()
    keybinds = dict(DEFAULT_KEYBINDS)
    try:
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                keybinds.update(json.load(f))
    except Exception as exc:
        logging.warning(f"No se pudo leer keybinds.json ({exc}), se usan los binds detectados/por defecto.")
    # Lo detectado del controls.sii pisa tanto los defaults como lo guardado
    # - es la fuente mas confiable (la tecla que el juego tiene de verdad
    # asignada ahora mismo), mucho mejor que un valor viejo cacheado.
    keybinds = con_las_del_juego(keybinds, detect_keybinds_from_controls_sii())
    if not os.path.exists(path):
        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(keybinds, f, indent=2)
        except Exception as exc:
            logging.warning(f"No se pudo crear keybinds.json ({exc})")
    return keybinds


def save_keybinds(keybinds: dict) -> None:
    try:
        with open(keybinds_path(), "w", encoding="utf-8") as f:
            json.dump(keybinds, f, indent=2)
    except Exception as exc:
        logging.warning(f"No se pudo guardar keybinds.json ({exc})")


def find_game_window():
    return window_compat.find_game_window(GAME_WINDOW_TITLES)


_PROCESS_QUERY_INFORMATION = 0x0400
_PROCESS_QUERY_LIMITED_INFORMATION = 0x1000


def running_game_info(hwnd) -> dict | None:
    """Ruta del .exe del juego que esta corriendo y si parece estar elevado
    (como administrador). Sirve para diagnosticar "juego abierto pero sin
    telemetria": plugin instalado en OTRA copia del juego, o juego elevado
    (un proceso normal no puede abrir la memoria compartida de uno elevado).
    La heuristica de elevacion: si desde aca (no elevados) no podemos abrir
    el proceso con QUERY_INFORMATION pero si con QUERY_LIMITED, el juego
    corre con mayor integridad que nosotros."""
    if not IS_WINDOWS:
        return window_compat.process_info(hwnd)
    pid = ctypes.c_ulong(0)
    _user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return None
    handle = _kernel32.OpenProcess(_PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
    if not handle:
        return None
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = ctypes.c_ulong(1024)
        exe_path = buf.value if _kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)) else None
    finally:
        _kernel32.CloseHandle(handle)
    full = _kernel32.OpenProcess(_PROCESS_QUERY_INFORMATION, False, pid.value)
    elevated_guess = (not full) and not _shell32.IsUserAnAdmin()
    if full:
        _kernel32.CloseHandle(full)
    return {"pid": pid.value, "exe_path": exe_path, "elevated_guess": bool(elevated_guess)}


_CARPETA_DEL_EXE = {"eurotrucks2": "Euro Truck Simulator 2", "amtrucks": "American Truck Simulator"}


def carpeta_del_juego(hwnd) -> str | None:
    """La carpeta de Documentos del juego de esa ventana, o None si no se sabe."""
    try:
        exe = (running_game_info(hwnd) or {}).get("exe_path") or ""
    except Exception:
        logging.exception("running_game_info")
        return None
    return _CARPETA_DEL_EXE.get(os.path.splitext(os.path.basename(exe))[0].lower())


_VK_MENU = 0x12  # Alt
_KEYEVENTF_KEYUP = 0x0002
_SW_RESTORE = 9


def bring_window_to_foreground(hwnd) -> None:
    # Windows por default no deja que un proceso en segundo plano le robe el
    # foco a otro (para que no te pisen la ventana sin que lo pidas). Con el
    # dashboard abierto en el celular esto rara vez hace falta (el foco en la
    # PC ya suele estar en el juego, nada en el celular se lo puede robar),
    # pero abriendo el dashboard en la MISMA PC (navegador con foco) es
    # justo el caso donde Windows bloquea mas fuerte el robo de foco -
    # AttachThreadInput solo no siempre alcanza ahi. Un tap de Alt (invisible,
    # no llega a abrir ningun menu) resetea el lock de foreground justo antes
    # de pedirlo - truco bien conocido en automatizacion de Windows, se
    # combina con AttachThreadInput para maxima confiabilidad. Best-effort:
    # en casos raros Windows igual lo bloquea, no hay forma 100% garantizada
    # sin tocar politicas del sistema.
    #
    # En Linux no existe nada de esto: se le pide al gestor de ventanas y
    # listo (window_compat).
    if not IS_WINDOWS:
        window_compat.bring_to_foreground(hwnd)
        return
    foreground_hwnd = _user32.GetForegroundWindow()
    current_thread_id = _kernel32.GetCurrentThreadId()
    foreground_thread_id = _user32.GetWindowThreadProcessId(foreground_hwnd, None)
    target_thread_id = _user32.GetWindowThreadProcessId(hwnd, None)
    _user32.AttachThreadInput(current_thread_id, foreground_thread_id, True)
    _user32.AttachThreadInput(current_thread_id, target_thread_id, True)
    try:
        _user32.keybd_event(_VK_MENU, 0, 0, 0)
        _user32.keybd_event(_VK_MENU, 0, _KEYEVENTF_KEYUP, 0)
        if _user32.IsIconic(hwnd):
            _user32.ShowWindow(hwnd, _SW_RESTORE)
        _user32.SetForegroundWindow(hwnd)
    finally:
        _user32.AttachThreadInput(current_thread_id, foreground_thread_id, False)
        _user32.AttachThreadInput(current_thread_id, target_thread_id, False)


# Botones custom de la web: la tecla viaja con el comando ("ctrl+shift+f5"),
# se valida contra esta lista blanca (nada de Win, nada de Alt+F4) y se
# aprieta con los modificadores sostenidos.
CUSTOM_KEY_MODIFIERS = ("ctrl", "shift", "alt")
CUSTOM_KEY_ALLOWED = (
    set("abcdefghijklmnopqrstuvwxyz0123456789")
    | {f"f{i}" for i in range(1, 25)}
    | {f"num{i}" for i in range(10)}
    | {"space", "enter", "tab", "esc", "backspace", "delete", "insert", "home", "end", "pageup", "pagedown",
       "up", "down", "left", "right", "add", "subtract", "multiply", "divide", "decimal",
       ";", "'", ",", ".", "/", "\\", "[", "]", "-", "=", "`"}
)


def parse_custom_key(spec) -> list | None:
    """'ctrl+shift+f5' -> ['ctrl', 'shift', 'f5'] (modificadores primero,
    sin repetir), o None si algo no esta en la lista blanca."""
    if not isinstance(spec, str):
        return None
    parts = [p.strip().lower() for p in spec.split("+")]
    if not parts or any(not p for p in parts) or len(parts) > 4:
        return None
    mods, key = parts[:-1], parts[-1]
    if len(set(mods)) != len(mods) or any(m not in CUSTOM_KEY_MODIFIERS for m in mods):
        return None
    if key not in CUSTOM_KEY_ALLOWED or ("alt" in mods and key == "f4"):
        return None
    return mods + [key]


def send_custom_key(spec) -> str:
    combo = parse_custom_key(spec)
    if not combo:
        return "bad_key"
    hwnd = find_game_window()
    if not hwnd:
        return "no_window"
    try:
        bring_window_to_foreground(hwnd)
        mods, key = combo[:-1], combo[-1]
        for m in mods:
            keys_compat.key_down(m)
        try:
            keys_compat.press(key)
        finally:
            for m in reversed(mods):
                keys_compat.key_up(m)
        return "ok"
    except Exception as exc:
        logging.warning(f"No se pudo enviar la tecla custom '{spec}': {exc}")
        return str(exc)


# Los botones por el SDK de entrada del juego (entrada_sdk.py), que no necesita
# tecla ni foco. Las teclas quedan de respaldo.
botones_sdk = entrada_sdk.Botones()


def traer_juego_al_frente() -> bool:
    hwnd = find_game_window()
    if not hwnd:
        return False
    bring_window_to_foreground(hwnd)
    return True


def send_game_command(action: str, keybinds: dict) -> str:
    """Devuelve un codigo de resultado ("ok", "no_key", "no_window", o el
    texto de la excepcion) - la web lo usa para avisar cuando algo no
    funciono, en vez de fallar en silencio sin que nadie se de cuenta."""
    if botones_sdk.apretar(ACTION_TO_SCS_ACTION.get(action), traer_juego_al_frente):
        return "ok"
    hwnd = find_game_window()
    # Las teclas cargadas son las del controls.sii mas nuevo de los dos juegos:
    # la que vale es la del que esta abierto.
    carpeta = carpeta_del_juego(hwnd) if hwnd else None
    if carpeta:
        keybinds = con_las_del_juego(keybinds, detect_keybinds_from_controls_sii(carpeta))
    key = keybinds.get(action)
    if not key:
        logging.info(f"Comando '{action}' no tiene tecla asignada, se ignora.")
        return "no_key"
    if not hwnd:
        logging.info("No se encontro la ventana del juego, se ignora el comando.")
        return "no_window"
    try:
        bring_window_to_foreground(hwnd)
        keys_compat.press(key)
        return "ok"
    except Exception as exc:
        logging.warning(f"No se pudo enviar el comando '{action}' (tecla '{key}'): {exc}")
        return str(exc)


def http_base_url(ws_url: str) -> str:
    return ws_url.replace("wss://", "https://").replace("ws://", "http://")


def is_newer_version(a: str, b: str) -> bool:
    """True si la version a es mas nueva que b, comparando como tuplas de
    enteros (ej. "1.2.10" > "1.2.9", a diferencia de una comparacion de
    strings que fallaria en ese caso)."""
    def parts(v: str):
        return tuple(int(x) for x in v.split(".") if x.isdigit())
    return parts(a) > parts(b)


def request_pairing_code(backend_ws_url: str) -> str:
    url = http_base_url(backend_ws_url) + "/pair/new"
    req = Request(url, method="POST")
    with red.abrir(req, timeout=10) as resp:
        data = json.loads(resp.read())
    return data["code"]


def heading_deg(raw: dict):
    """Rumbo del camion en grados de brujula (0 = norte, sentido horario).

    El SDK lo da en rotationX, en rango <0,1) y ANTIHORARIO: 0 es norte,
    0.25 oeste, 0.5 sur y 0.75 este (ver scssdk_value.h, y el plugin lo
    guarda crudo en el offset 3 del bloque). Se convierte aca, que es el
    unico lugar que toca el SDK, y la web recibe algo que puede usar tal
    cual como bearing del mapa.

    Antes la web deducia el rumbo del desplazamiento entre dos posiciones.
    Eso anda bien en recta pero mide la CUERDA de la curva, no la tangente,
    y encima necesita que el camion se haya movido unos metros: en una
    rotonda o girando en una esquina la flecha quedaba atrasada.
    """
    valor = raw.get("rotationX")
    if valor is None:
        return None
    try:
        return round((360.0 - (float(valor) % 1.0) * 360.0) % 360.0, 1)
    except (TypeError, ValueError):
        return None


def trailers_enganchados(raw: dict) -> list:
    """Los remolques realmente enganchados, en orden. El SDK reserva diez
    ranuras (dobles y triples australianos); las vacias vienen llenas de
    ceros, que no es lo mismo que "sin dano"."""
    return [t for t in (raw.get("trailer") or []) if isinstance(t, dict) and t.get("attached")]


def trailer_wear(raw: dict):
    """Desgaste del remolque, del primero enganchado. None sin remolque:
    la web esconde la fila en vez de mostrar tres ceros que parecen un
    remolque impecable."""
    enganchados = trailers_enganchados(raw)
    if not enganchados:
        return None
    primero = enganchados[0]
    return {
        "chassis": primero.get("wearChassis"),
        "wheels": primero.get("wearWheels"),
        "body": primero.get("wearBody"),
    }


def cargo_damage(raw: dict):
    """El peor dano entre los remolques enganchados: con un doble, el pago
    lo castiga el que llego peor, no el primero."""
    valores = [t.get("cargoDamage") for t in trailers_enganchados(raw)
               if t.get("cargoDamage") is not None]
    return max(valores) if valores else None


# OJO con los nombres de las alertas: en el bloque del plugin
# airPressureWarning, oilPressureWarning, waterTemperatureWarning y
# batteryVoltageWarning aparecen DOS veces, primero como float (el umbral
# configurado del camion) y despues como bool (si esta sonando ahora). El
# parser arma un dict, asi que gana el ultimo y raw.get() devuelve el bool,
# que es el que queremos. Si algun dia el orden cambia, esto pasa a ser un
# numero y "hay alerta" queda en true para siempre.
def reloj_del_juego(raw: dict):
    """Minutos de juego del reloj que ve el jugador. En un convoy (ATS 1.45 y
    ETS2 1.45 en adelante) es el del servidor: el de la economia local
    (time_abs) mas multiplayerTimeOffset, que el SDK manda en 0 fuera del
    convoy. El de la economia local ademas se frena en el convoy mientras el
    del servidor sigue (pedido de Discord, 09-10: la hora del tablero no era
    la del convoy). El plugin escribe un s32 en un campo de 64 bits: valen los
    32 de abajo, con signo."""
    reloj = raw.get("time_abs")
    if reloj is None:
        return None
    offset = raw.get("multiplayerTimeOffset") or 0
    offset &= 0xFFFFFFFF
    if offset >= 0x80000000:
        offset -= 0x100000000
    return reloj + offset


def sin_no_finitos(valor):
    """El valor con NaN e infinito cambiados por None, tambien adentro de
    dicts y listas. json.dumps los escribe como NaN e Infinity, que no son
    JSON: el JSON.parse de la web tiraba el dato entero, en cada tick, y el
    tablero se quedaba en "In the menu" con el juego andando (Discord 07-11,
    warrensiks: el mapa no cargaba nunca en el celular ni en la tablet). Los
    floats salen crudos del juego, y un camion de mod puede mandar un consumo
    o un alcance asi. La web desde el 07-11 tambien los acepta (parseWsJson),
    pero la app nativa y otros lectores no."""
    if isinstance(valor, float):
        return valor if math.isfinite(valor) else None
    if isinstance(valor, dict):
        return {k: sin_no_finitos(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [sin_no_finitos(v) for v in valor]
    return valor


def build_payload(raw: dict) -> dict:
    payload = _payload_basico(raw)
    bus = trabajo_bus.del_raw(raw)
    if bus:
        con_trabajo_de_bus(payload, raw, bus)
    return payload


def con_trabajo_de_bus(payload: dict, raw: dict, bus: dict) -> None:
    """Un trabajo de bus (DLC Coaches) va con sus paradas en `bus` (ver
    trabajo_bus.del_raw), y la clave solo existe entonces: la tabla viaja en
    cada dato al relay, y sin bus el payload queda como siempre.

    El juego no manda ciudades de origen y destino para un bus, y los campos
    del trabajo de siempre se llenan con lo que sirve a quien todavia no
    conoce `bus`: el origen es la primera parada, y el destino la proxima,
    solo si es una ciudad (la web rutea al centro, como con un destino sin
    empresa). Un mirador no: la web tomaria su nombre por una ciudad que no
    esta en el mapa y lo diria. El plazo es la llegada planificada a la
    proxima parada, el horario de la linea."""
    payload["bus"] = bus
    if payload.get("cityDst") or payload.get("cityDstId"):
        return
    primera, proxima = bus["stops"][0], trabajo_bus.proxima_parada(bus)
    payload["citySrc"] = primera.get("name") or None
    if trabajo_bus.es_ciudad(primera):
        payload["citySrcId"] = primera["id"]
    if trabajo_bus.es_ciudad(proxima):
        payload["cityDst"] = proxima.get("name") or proxima["id"]
        payload["cityDstId"] = proxima["id"]
    llegada, ahora = proxima.get("arrivalPlanned"), raw.get("time_abs")
    if not raw.get("time_abs_delivery") and llegada and ahora is not None:
        payload["jobDeadlineSeconds"] = (llegada - ahora) * 60


def _payload_basico(raw: dict) -> dict:
    speed_kmh = (raw.get("speed") or 0) * 3.6
    # el SDK devuelve speedLimit en m/s igual que speed, hay que convertirlo
    # tambien - antes se mandaba crudo y quedaba ~3.6x mas bajo de lo real.
    speed_limit_kmh = (raw.get("speedLimit") or 0) * 3.6
    return sin_no_finitos({
        "ts": time.time(),
        "clientVersion": CLIENT_VERSION,
        "paused": raw.get("paused"),
        "game": {0: None, 1: "ets2", 2: "ats"}.get(raw.get("game")),
        "position": {
            "x": raw.get("coordinateX"),
            "y": raw.get("coordinateY"),
            "z": raw.get("coordinateZ"),
        },
        # Rumbo real del juego, que la web usa en vez de deducirlo.
        "heading": heading_deg(raw),
        "speedKmh": round(speed_kmh, 1),
        "speedLimitKmh": round(speed_limit_kmh, 1),
        "cargo": raw.get("cargo") or None,
        "cargoMassKg": raw.get("cargoMass"),
        "citySrc": raw.get("citySrc") or None,
        "cityDst": raw.get("cityDst") or None,
        # El SDK llama a estos campos compSrc/compDst (no companySrc) - el
        # nombre viejo hacia que siempre salieran vacios. Los *Id son los
        # tokens internos (ej. "wal_mkt", "kansas_city"): la web los cruza
        # con los POIs del mapa para rutear a la empresa exacta de
        # carga/descarga en vez de al centro de la ciudad.
        # De que mercado salio el trabajo ("quick_job", "cargo_market",
        # "external_contracts"...) y si es transporte especial. Importa
        # porque de eso depende que el SDK informe o no la empresa de
        # destino: sin empresa, la web cae al centro de la ciudad, que en
        # Longyearbyen son 908 m. Teniendo el mercado se puede explicar la
        # diferencia en vez de que parezca un destino equivocado.
        "jobMarket": raw.get("jobMarket") or None,
        "specialJob": bool(raw.get("specialJob")),
        "plannedDistanceKm": raw.get("plannedDistanceKm") or None,
        "companySrc": raw.get("compSrc") or None,
        "companySrcId": raw.get("compSrcId") or None,
        "citySrcId": raw.get("citySrcId") or None,
        "companyDst": raw.get("compDst") or None,
        "companyDstId": raw.get("compDstId") or None,
        "cityDstId": raw.get("cityDstId") or None,
        "onJob": bool(raw.get("onJob")),
        "isCargoLoaded": bool(raw.get("isCargoLoaded")),
        "engineRpm": raw.get("engineRpm"),
        "engineRpmMax": raw.get("engineRpmMax"),
        "gear": raw.get("gearDashboard"),
        "routeDistanceKm": (raw.get("routeDistance") or 0) / 1000,
        "routeTimeSeconds": raw.get("routeTime"),
        # restStop viene en MINUTOS de tiempo de juego (hasta el proximo descanso
        # obligatorio por fatiga). restStopSeconds es el nombre viejo, mal
        # puesto, que la web sigue aceptando; los dos traen minutos.
        "restStopSeconds": raw.get("restStop"),
        "restStopMinutes": raw.get("restStop"),
        # Reloj del juego en minutos: la web lo usa para medir la escala de
        # tiempo real (ETA real, descanso en tiempo real). En un convoy, el
        # del servidor (ver reloj_del_juego).
        "gameTimeMinutes": reloj_del_juego(raw),
        # time_abs/time_abs_delivery vienen en minutos de tiempo de juego (no
        # tiempo real) - la diferencia es cuanto falta para el deadline de
        # entrega del trabajo actual. Sin trabajo activo, time_abs_delivery
        # suele venir en 0, lo que daria un numero negativo enorme - se
        # descarta ese caso mandando None.
        "jobDeadlineSeconds": (
            (raw.get("time_abs_delivery") - raw.get("time_abs")) * 60
            if raw.get("time_abs_delivery") else None
        ),
        "truckBrand": raw.get("truckBrand") or None,
        # Id interno de la marca ("ford", "kenworth"): en ATS los autos del
        # Road Trip son de marcas que no hacen camiones, y la web usa eso para
        # mostrar los estacionamientos para auto en vez de los de camion.
        "truckBrandId": raw.get("truckBrandId") or None,
        "truckName": raw.get("truckName") or None,
        "odometerKm": raw.get("truckOdometer"),
        "fuel": raw.get("fuel"),
        "fuelCapacity": raw.get("fuelCapacity"),
        "fuelRangeKm": raw.get("fuelRange"),
        "wear": {
            "engine": raw.get("wearEngine"),
            "transmission": raw.get("wearTransmission"),
            "cabin": raw.get("wearCabin"),
            "chassis": raw.get("wearChassis"),
            "wheels": raw.get("wearWheels"),
        },
        "jobIncome": raw.get("jobIncome"),
        # el SDK reporta esto en litros/km, no litros/100km como se asumia -
        # por eso el mpg calculado en la web daba absurdamente alto (~600).
        "fuelAvgConsumption": (raw.get("fuelAvgConsumption") or 0) * 100 or None,
        "cruiseControl": raw.get("cruiseControl"),
        "cruiseControlSpeedKmh": (raw.get("cruiseControlSpeed") or 0) * 3.6,
        "lights": {
            "beamLow": raw.get("lightsBeamLow"),
            "beamHigh": raw.get("lightsBeamHigh"),
            "hazards": raw.get("lightsHazards"),
            "beacon": raw.get("lightsBeacon"),
            "blinkerLeft": raw.get("blinkerLeftOn"),
            "blinkerRight": raw.get("blinkerRightOn"),
            "parking": raw.get("lightsParking"),
            "brake": raw.get("lightsBrake"),
            "reverse": raw.get("lightsReverse"),
        },
        "wipers": raw.get("wipers"),
        # Estados usados para resaltar los botones de comandos como activos
        # en la web (no se piden por separado, ya vienen en el SDK).
        "engineEnabled": raw.get("engineEnabled"),
        "parkingBrake": raw.get("parkBrake"),
        "differentialLock": raw.get("differentialLock"),
        "liftAxle": raw.get("liftAxleIndicator"),
        "motorBrake": raw.get("motorBrake"),
        # El retarder va de 0 al total de pasos que tenga el camion: solo
        # "2" no dice nada, hace falta saber si es 2 de 3 o 2 de 5.
        "retarder": raw.get("retarderBrake"),
        "retarderSteps": raw.get("retarderStepCount"),
        "trailerAttached": bool((raw.get("trailer") or [{}])[0].get("attached")),
        "trailerWear": trailer_wear(raw),
        # Dano de la carga EN VIVO. Hasta ahora solo se sabia al entregar,
        # que es tarde: es lo unico que se puede corregir manejando.
        "cargoDamage": cargo_damage(raw),
        # el SDK no tiene alerta dedicada de temperatura de aceite, solo de
        # presion de aire/aceite/agua/bateria - la de aceite se infiere en
        # la web con un umbral simple sobre oilTemperature.
        "mechanicalWarnings": {
            "airPressure": raw.get("airPressureWarning"),
            "waterTemperature": raw.get("waterTemperatureWarning"),
            "batteryVoltage": raw.get("batteryVoltageWarning"),
            "oilPressure": raw.get("oilPressureWarning"),
            "fuel": raw.get("fuelWarning"),
            "adblue": raw.get("adblueWarning"),
        },
        "airPressure": raw.get("airPressure"),
        "oilPressure": raw.get("oilPressure"),
        "waterTemperature": raw.get("waterTemperature"),
        "oilTemperature": raw.get("oilTemperature"),
        "brakeTemperature": raw.get("brakeTemperature"),
        "batteryVoltage": raw.get("batteryVoltage"),
        "adblue": raw.get("adblue"),
        "adblueCapacity": raw.get("adblueCapacity"),
        "event": {
            "tollgate": raw.get("tollgate"),
            "tollgatePayAmount": raw.get("tollgatePayAmount"),
            "fined": raw.get("fined"),
            "fineAmount": raw.get("fineAmount"),
            "ferry": raw.get("ferry"),
            "ferryPayAmount": raw.get("ferryPayAmount"),
            "train": raw.get("train"),
            "trainPayAmount": raw.get("trainPayAmount"),
            # jobDelivered/jobCancelled son "pulso": el SDK los pone en True
            # por un solo frame en el momento exacto que termina el trabajo,
            # igual que tollgate/fined/ferry/train de arriba.
            "jobDelivered": raw.get("jobDelivered"),
            "jobDeliveredRevenue": raw.get("jobDeliveredRevenue"),
            "jobDeliveredDistanceKm": raw.get("jobDeliveredDistanceKm"),
            "jobCancelled": raw.get("jobCancelled"),
            "jobCancelledPenalty": raw.get("jobCancelledPenalty"),
        },
    })


# Al momento exacto en que el SDK pulsa jobDelivered/jobCancelled, los campos
# del trabajo (citySrc/cityDst/cargo/truckBrand/truckName) ya vienen vacios -
# el juego los limpia antes o al mismo tiempo que dispara el pulso, no
# despues como sugiere la doc del plugin. Por eso se cachea el ultimo snapshot
# valido mientras el trabajo esta activo (onJob=True) y se lo pega al evento
# recien en el momento de la entrega/cancelacion.
_last_job_snapshot = {"citySrc": None, "cityDst": None, "truckBrand": None, "truckName": None,
                      "cargo": None, "jobMarket": None, "specialJob": False}


# El trabajo como lo da el SDK, en el log y solo cuando cambia. El log que manda
# la gente no decia nada del trabajo: en el reporte del 06-11 (freight market,
# el GPS del juego yendo al remolque y la web sin trabajo) no se pudo saber si
# el SDK lo mandaba y en que momento. Va tambien si el GPS tiene ruta y el
# remolque: asi se ve que llega primero al tomarlo y al engancharlo.
_last_job_log = None


def log_job_change(raw: dict):
    global _last_job_log
    remolque = bool((raw.get("trailer") or [{}])[0].get("attached"))
    gps_m = raw.get("routeDistance") or 0
    origen = f"{raw.get('compSrcId') or raw.get('compSrc') or '?'}@{raw.get('citySrcId') or raw.get('citySrc') or '?'}"
    destino = f"{raw.get('compDstId') or raw.get('compDst') or '?'}@{raw.get('cityDstId') or raw.get('cityDst') or '?'}"
    en_viaje = bool(raw.get("onJob"))
    # Un trabajo de bus no trae origen ni destino ("?@? -> ?@?" en el log del
    # 12-11): van sus paradas y la etapa. Con `updates` sale una linea cada vez
    # que el juego manda la configuracion otra vez, y asi el log dice que
    # cambia al llegar a una parada, que todavia no se vio.
    bus = trabajo_bus.del_raw(raw)
    recorrido = f"bus {trabajo_bus.descripcion(bus)}" if bus else f"{origen} -> {destino}"
    cambios = bus["updates"] if bus else None
    clave = (en_viaje, raw.get("jobMarket") or None, recorrido, cambios, bool(raw.get("isCargoLoaded")), remolque, gps_m > 0)
    if clave == _last_job_log:
        return
    _last_job_log = clave
    viaje = f"{raw.get('jobMarket') or '?'}, {recorrido}" if en_viaje else "ninguno"
    logging.info("Trabajo: %s, carga %s, remolque %s, GPS del juego %.1f km", viaje,
                 "si" if raw.get("isCargoLoaded") else "no", "si" if remolque else "no", gps_m / 1000)


def update_job_snapshot(raw: dict):
    global _last_job_snapshot
    log_job_change(raw)
    # De un bus, la primera y la ultima parada: el aviso de entrega dice de
    # donde a donde fue el trabajo entero, no la ultima etapa.
    bus = trabajo_bus.del_raw(raw)
    if raw.get("onJob") and (raw.get("cityDst") or bus):
        _last_job_snapshot = {
            "citySrc": (bus["stops"][0].get("name") if bus else raw.get("citySrc")) or None,
            "cityDst": (trabajo_bus.ultima_parada(bus).get("name") if bus else raw.get("cityDst")) or None,
            "truckBrand": raw.get("truckBrand") or None,
            "truckName": raw.get("truckName") or None,
            "cargo": raw.get("cargo") or None,
            "jobMarket": raw.get("jobMarket") or None,
            "specialJob": bool(raw.get("specialJob")),
        }


# Las marcas de evento del plugin (entrega, cancelacion, multa, peaje,
# ferry, tren) NO son un pulso: el plugin las INVIERTE en cada evento
# (`special_b.jobDelivered ^= true`), asi que la primera entrega la pone en
# true y la segunda en false. Contar solo el paso a true perdia un evento de
# cada dos: en la prueba de ATS, la segunda entrega de la partida no cerro el
# viaje, y la web perdia la mitad de los peajes y multas.
# Se manda true durante un tick por cada CAMBIO visto por este proceso, y
# nada mas: asi la web y el acumulador, que esperan un pulso, reciben uno. El
# primer tick despues de abrir la telemetria solo fija el estado (None =
# desconocido): la marca puede venir invertida de antes, y al reiniciarse el
# juego la memoria vuelve a false sin que haya pasado nada.
PULSE_FLAGS = ("jobDelivered", "jobCancelled", "tollgate", "fined", "ferry", "train")
_last_event_state = {k: None for k in PULSE_FLAGS}


def reset_event_state() -> None:
    """Al abrir (o reabrir) la telemetria: el estado de las marcas vuelve a
    desconocido. Sin esto, el juego reiniciado (todo en false) se leeria
    como un cambio, y por lo tanto como una entrega."""
    for k in PULSE_FLAGS:
        _last_event_state[k] = None


def edge_filter_job_events(payload: dict) -> None:
    event = payload.get("event") or {}
    for key in PULSE_FLAGS:
        if key not in event:
            continue
        current = bool(event.get(key))
        previous = _last_event_state[key]
        _last_event_state[key] = current
        event[key] = previous is not None and current != previous


def attach_job_snapshot_if_finished(payload: dict, raw: dict | None = None):
    edge_filter_job_events(payload)
    event = payload.get("event") or {}
    if event.get("jobDelivered") or event.get("jobCancelled"):
        event["jobSrc"] = _last_job_snapshot["citySrc"]
        event["jobDst"] = _last_job_snapshot["cityDst"]
        event["jobTruckBrand"] = _last_job_snapshot["truckBrand"]
        event["jobTruckName"] = _last_job_snapshot["truckName"]
        event["jobCargo"] = _last_job_snapshot["cargo"]
        # .get y no [] a proposito: el snapshot puede venir de una version
        # anterior o estar incompleto, y esto corre en el evento de entrega,
        # que es justo el que no puede romperse.
        event["jobMarket"] = _last_job_snapshot.get("jobMarket")
        event["jobSpecial"] = _last_job_snapshot.get("specialJob", False)
        # Estos tres solo valen en el momento del pulso: el juego los llena
        # justo al entregar, antes vienen en cero.
        if raw:
            event["jobCargoDamage"] = raw.get("jobDeliveredCargoDamage")
            event["jobEarnedXp"] = raw.get("jobDeliveredEarnedXp")
            event["jobDeliveryTime"] = raw.get("jobDeliveredDeliveryTime")


EVENT_FLAGS = ("jobDelivered", "jobCancelled", "tollgate", "fined", "ferry", "train")


def payload_has_event(payload: dict) -> bool:
    event = payload.get("event") or {}
    return any(event.get(k) for k in EVENT_FLAGS)


# Lo define la bandeja: la web avisa que el camion esta fuera del mapa que
# conoce ({"type": "offmap", "game": "ats"}), y la bandeja ofrece armar el
# mapa en la PC (map_builder.py).
on_offmap = None
# Lo define la bandeja: el destino del trabajo no esta en el mapa que conoce la
# web ({"type": "offmap_place", "game": "ets2", "place": "Kherson"}). El largo
# se corta aca: el nombre termina en un aviso de la bandeja.
on_offmap_place = None
OFFMAP_PLACE_MAX = 60
# Lo define la bandeja: el giro, lo que falta y la llegada que calcula la web,
# como texto ya traducido, para el overlay en el juego (overlay.py). La web lo
# manda solo si client_status dice que el overlay esta prendido.
on_nav_hud = None

# Lo define la bandeja: cuantos tableros hay conectados por el relay
# ({"type": "viewers", "count": n}), para no abrir otra pestana si ya hay uno.
on_viewers = None

# Lo define la bandeja: si la sesion del relay comparte la posicion en el mapa
# en vivo ({"type": "live_share_state", "enabled": bool}), para el tilde del
# tablero por LAN, que no habla con el relay.
on_live_share = None


# Lo define la bandeja: pasar los trabajos de la persona a su empresa virtual o
# a personales, desde el chip del tablero ({"type": "set_vtc_mode", "mode":
# "vtc" | "personal"}; explicito, no un toggle: hay mas de un dispositivo).
# Habla con la API: se llama en un hilo, y dice si se pudo.
on_vtc_mode = None
_tareas_sueltas: set = set()  # sin una referencia, asyncio puede soltarlas a mitad


async def _cambiar_modo_vtc(modo: str, send) -> None:
    try:
        if not await asyncio.to_thread(on_vtc_mode, modo):
            await send(json.dumps({"type": "command_result", "action": "vtc_mode",
                                   "ok": False, "reason": "vtc_mode"}))
    except Exception as exc:  # el tablero se fue mientras la API contestaba
        logging.info("No se pudo avisar del modo de la VTC: %s", exc)


async def handle_control_message(message: str, keybinds: dict, send) -> None:
    """Procesa un mensaje de control de la web (comando de botonera, get/set
    de keybinds) y responde via `send` (coroutine que manda un str). Lo usan
    tanto la conexion al backend (cloud) como el servidor LAN local."""
    try:
        payload = json.loads(message)
        msg_type = payload.get("type")
        if msg_type == "command":
            action = payload.get("action", "")
            if action == "custom":
                result = await asyncio.to_thread(send_custom_key, payload.get("key"))
            else:
                result = await asyncio.to_thread(send_game_command, action, keybinds)
            if result != "ok":
                await send(json.dumps({"type": "command_result", "action": action, "ok": False, "reason": result}))
        elif msg_type == "get_keybinds":
            detected = await asyncio.to_thread(detect_keybinds_from_controls_sii)
            await send(json.dumps({"type": "keybinds", "data": con_las_del_juego(keybinds, detected)}))
        elif msg_type == "offmap":
            if on_offmap and payload.get("game") in ("ats", "ets2"):
                on_offmap(payload["game"])
        elif msg_type == "offmap_place":
            place = payload.get("place")
            if on_offmap_place and payload.get("game") in ("ats", "ets2") and isinstance(place, str) and place.strip():
                on_offmap_place(payload["game"], place.strip()[:OFFMAP_PLACE_MAX])
        elif msg_type == "viewers":
            if on_viewers and isinstance(payload.get("count"), int):
                on_viewers(payload["count"])
        elif msg_type == "live_share_state":
            if on_live_share and isinstance(payload.get("enabled"), bool):
                on_live_share(payload["enabled"])
        elif msg_type == "set_vtc_mode":
            if on_vtc_mode and payload.get("mode") in ("vtc", "personal"):
                # Aparte: por este mismo socket llegan los botones del camion,
                # y la API puede tardar segundos.
                tarea = asyncio.create_task(_cambiar_modo_vtc(payload["mode"], send))
                _tareas_sueltas.add(tarea)
                tarea.add_done_callback(_tareas_sueltas.discard)
        elif msg_type == "nav_hud":
            if on_nav_hud:
                on_nav_hud(payload)
        elif msg_type == "set_keybinds":
            incoming = payload.get("data") or {}
            keybinds.update({k: (v or None) for k, v in incoming.items() if k in DEFAULT_KEYBINDS})
            await asyncio.to_thread(save_keybinds, keybinds)
            await send(json.dumps({"type": "keybinds", "data": keybinds}))
    except Exception as exc:
        logging.warning(f"Comando invalido recibido ({exc}): {message!r}")


async def receive_commands(ws, keybinds: dict):
    """Escucha en paralelo al envio de telemetria - la web puede mandar
    comandos de botonera (on/off balizas, motor, etc.) por el mismo socket,
    en cualquier momento, no como respuesta a nada que mandemos nosotros.
    Tambien atiende get/set de keybinds, para el modal de remapeo de la web -
    keybinds se muta in-place (mismo dict que usa send_game_command) para que
    un cambio aplique de inmediato, sin reconectar.

    Todo lo que hace I/O bloqueante (leer controls.sii del disco, mandar la
    tecla) corre en un thread aparte (asyncio.to_thread) - si no, bloquea el
    event loop entero mientras dura, lo que puede llegar a atrasar el
    ping/pong del websocket lo suficiente como para que el servidor lo de
    por muerto y corte la conexion (notado con controls.sii en una carpeta
    de OneDrive, que puede tardar en resolver)."""
    async for message in ws:
        await handle_control_message(message, keybinds, ws.send)


async def run(backend_ws_url: str, code: str):
    telemetry_compat.init()
    reset_event_state()
    print("Conectado al SDK de telemetria del juego.")
    keybinds = load_keybinds()

    url = f"{backend_ws_url}/ws/client/{code}"
    ruta = red.Ruta(url)
    while True:
        conecto = False
        try:
            async with websockets.connect(url, **ruta.opciones()) as ws:
                conecto = True
                print(f"Conectado al backend. Codigo de pairing: {code}")
                recv_task = asyncio.create_task(receive_commands(ws, keybinds))
                try:
                    while True:
                        raw = telemetry_compat.get_data()
                        # sdkActive en False significa que el SDK todavia no
                        # sincronizo el primer frame real del juego (justo
                        # despues de init() puede devolver datos viejos/en cero,
                        # lo que se veia como el camion en una posicion rara
                        # hasta arrancar a manejar). Se descarta ese frame.
                        if raw.get("sdkActive"):
                            update_job_snapshot(raw)
                            payload = build_payload(raw)
                            attach_job_snapshot_if_finished(payload, raw)
                            await ws.send(json.dumps(payload))
                        await asyncio.sleep(CLOUD_SEND_INTERVAL_SECONDS)
                finally:
                    recv_task.cancel()
        except (websockets.ConnectionClosed, OSError) as exc:
            if not conecto:
                ruta.fallo_al_conectar()
            print(f"Conexion perdida ({exc}). Reintentando en {RECONNECT_DELAY_SECONDS}s...")
            await asyncio.sleep(RECONNECT_DELAY_SECONDS)
        except Exception as exc:
            if not conecto:
                ruta.fallo_al_conectar()
            print(f"Error leyendo telemetria (juego cerrado?): {exc}")
            await asyncio.sleep(RECONNECT_DELAY_SECONDS)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--backend", default="wss://truck-companion-production.up.railway.app", help="URL base del backend (ws:// o wss://)")
    parser.add_argument("--code", default=None, help="Codigo de pairing existente (si no se pasa, se pide uno nuevo)")
    args = parser.parse_args()

    code = args.code
    if code is None:
        try:
            code = request_pairing_code(args.backend)
        except Exception as exc:
            print(f"No se pudo obtener codigo de pairing del backend ({args.backend}): {exc}")
            sys.exit(1)
        print(f"\n>>> Codigo de pairing: {code}  (ingresalo en la web) <<<\n")

    asyncio.run(run(args.backend, code))


if __name__ == "__main__":
    main()
