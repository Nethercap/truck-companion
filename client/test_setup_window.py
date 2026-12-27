"""Tests de la ventana de Setup.

Existen por un bug concreto: `add_game_folder` usaba `self.installs`, que no
existe en SetupWindow, asi que agregar una carpeta tiraba AttributeError. En
un build empaquetado no hay consola, Tk se come la excepcion del callback y el
boton simplemente no hacia nada, sin ningun sintoma. Un test que aprieta los
botones es lo unico que lo agarra.

Necesitan una pantalla: se saltean solos donde no la hay (CI en Linux).
"""

import gc
import os
import threading
import types

import pytest

import client as client_lib
import i18n
import plugin_installer
import tray_client

tk = pytest.importorskip("tkinter")


@pytest.fixture(scope="module")
def raiz():
    """Un unico root de Tk para todo el modulo.

    Crear y destruir un Tk por test termina rompiendo Tcl a la septima
    ventana ("Tcl wasn't installed properly"), y el fallo se disfraza de
    skip. Con un root compartido, cada test usa un Toplevel.
    """
    try:
        r = tk.Tk()
    except tk.TclError:
        pytest.skip("sin pantalla")
    r.withdraw()
    yield r
    r.destroy()


@pytest.fixture(autouse=True)
def _basura_de_tk_en_este_hilo():
    """La basura de Tk de cada test (las variables de una ventana cerrada) se
    junta aca, en el hilo principal. Si la junta el hilo de otro test (bajar
    una actualizacion, armar el mapa), cada Variable.__del__ espera 1 s al
    loop de Tk, tira "main thread is not in main loop" y el test se queda
    sin tiempo (en el Windows de CI, 27-11, con la variable de la VTC)."""
    yield
    gc.collect()


@pytest.fixture
def ventana(monkeypatch, tmp_path, raiz):
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    # Sin esto cada consulta de vinculacion tarda tres segundos de verdad.
    monkeypatch.setattr(tray_client, "PAUSA_APROBACION", 0.05)

    # Los settings van a un archivo temporal, no a los del usuario.
    guardados = {}
    monkeypatch.setattr(tray_client.win_integration, "load_settings",
                        lambda: dict(guardados))
    monkeypatch.setattr(tray_client.win_integration, "save_settings",
                        lambda s: guardados.update(s) or guardados.clear() or guardados.update(s))

    def _save(s):
        guardados.clear()
        guardados.update(s)
    monkeypatch.setattr(tray_client.win_integration, "save_settings", _save)

    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    v = tray_client.SetupWindow()
    # Desde la 1.5.27 la seccion de cuenta se arma sola; si alguien corre
    # las pruebas con TRUCKDASH_CUENTAS=0, se arma a mano igual.
    if not tray_client.CUENTAS_VISIBLES:
        v.build_account_section()
    # Cada test arranca con la lista compartida vacia.
    tray_client.state.installs = []
    yield v, guardados
    try:
        v.root.destroy()
    except Exception:
        pass


def _install(tmp_path, nombre, carpeta, exe="amtrucks.exe"):
    bin_dir = tmp_path / carpeta / "bin" / "win_x64"
    bin_dir.mkdir(parents=True)
    (bin_dir / exe).write_bytes(b"MZ")
    return str(bin_dir)


def test_agregar_una_carpeta_la_guarda(ventana, monkeypatch, tmp_path):
    """El bug original: esto tiraba AttributeError y el boton no hacia nada."""
    v, guardados = ventana
    carpeta = _install(tmp_path, "ATS", "American Truck Simulator")
    monkeypatch.setattr(tray_client.filedialog, "askdirectory", lambda **kw: carpeta)

    v.add_game_folder()

    assert guardados.get("extra_game_dirs") == [os.path.normpath(carpeta)]
    assert any(i["bin_dir"] == os.path.normpath(carpeta) for i in tray_client.state.installs)


def test_agregar_la_misma_carpeta_dos_veces_no_la_duplica(ventana, monkeypatch, tmp_path):
    v, guardados = ventana
    carpeta = _install(tmp_path, "ATS", "American Truck Simulator")
    monkeypatch.setattr(tray_client.filedialog, "askdirectory", lambda **kw: carpeta)
    v.add_game_folder()
    # La segunda vez, elegida desde la carpeta del juego en vez de bin/win_x64.
    padre = os.path.dirname(os.path.dirname(carpeta))
    monkeypatch.setattr(tray_client.filedialog, "askdirectory", lambda **kw: padre)
    v.add_game_folder()
    assert len(guardados.get("extra_game_dirs", [])) == 1
    assert len(tray_client.state.installs) == 1


def test_no_se_agrega_una_que_steam_ya_encuentra(ventana, monkeypatch, tmp_path):
    v, guardados = ventana
    carpeta = _install(tmp_path, "ATS", "American Truck Simulator")
    monkeypatch.setattr(plugin_installer, "find_game_installs",
                        lambda: [plugin_installer.describe_install("ats", carpeta)])
    v.render_installs()
    monkeypatch.setattr(tray_client.filedialog, "askdirectory", lambda **kw: carpeta)
    v.add_game_folder()
    assert guardados.get("extra_game_dirs", []) == []
    assert len(tray_client.state.installs) == 1


def test_quitar_una_carpeta_agregada_a_mano(ventana, monkeypatch, tmp_path):
    """La salida para una entrada que sobra: sin esto no habia forma de
    sacarla desde la aplicacion."""
    v, guardados = ventana
    carpeta = _install(tmp_path, "ATS", "American Truck Simulator")
    monkeypatch.setattr(tray_client.filedialog, "askdirectory", lambda **kw: carpeta)
    v.add_game_folder()
    assert len(tray_client.state.installs) == 1

    entrada = [i for i in tray_client.state.installs if i["origen"] == "manual"][0]
    v.remove_game_folder(entrada)
    assert guardados.get("extra_game_dirs") == []
    assert tray_client.state.installs == []


def test_una_de_steam_no_ofrece_quitarla(ventana, monkeypatch, tmp_path):
    """Quitarla no serviria de nada: el proximo re-scan la vuelve a traer."""
    v, guardados = ventana
    carpeta = _install(tmp_path, "ATS", "American Truck Simulator")
    monkeypatch.setattr(plugin_installer, "find_game_installs",
                        lambda: [plugin_installer.describe_install("ats", carpeta)])
    v.render_installs()
    assert tray_client.state.installs[0]["origen"] == "steam"
    textos = _textos(v.games_body)
    assert tray_client.T("remove_folder") not in textos


def test_con_dos_copias_del_mismo_juego_se_muestra_la_carpeta(ventana, monkeypatch, tmp_path):
    """Es el reporte: varias filas identicas que no se pueden distinguir."""
    v, _ = ventana
    a = _install(tmp_path, "ATS", "A/American Truck Simulator")
    b = _install(tmp_path, "ATS", "B/American Truck Simulator")
    monkeypatch.setattr(plugin_installer, "find_game_installs",
                        lambda: [plugin_installer.describe_install("ats", a),
                                 plugin_installer.describe_install("ats", b)])
    v.render_installs()
    textos = _textos(v.games_body)
    assert a in textos and b in textos


def test_con_el_plugin_de_otra_app_no_dice_sin_plugin(ventana, monkeypatch, tmp_path):
    """Solo el scs-telemetry.dll (de Trucky, de un cliente viejo): hay
    telemetria, asi que ni "sin plugin" ni el aviso de la bandeja. Se ofrece
    sumar el nuestro al lado."""
    v, _ = ventana
    a = _install(tmp_path, "ATS", "American Truck Simulator")
    os.makedirs(os.path.join(a, "plugins"))
    with open(os.path.join(a, "plugins", "scs-telemetry.dll"), "wb") as f:
        f.write(b"MZ de otra app")
    monkeypatch.setattr(plugin_installer, "find_game_installs",
                        lambda: [plugin_installer.describe_install("ats", a)])
    v.render_installs()
    textos = _textos(v.games_body)
    assert tray_client.T("plugin_not_installed") not in textos
    assert tray_client.T("plugin_other_version") in textos
    assert tray_client.T("install_plugin") in textos
    assert tray_client.state.any_plugin_installed()


def test_con_un_solo_juego_no_se_ensucia_con_la_ruta(ventana, monkeypatch, tmp_path):
    """La carpeta solo aporta cuando hay ambiguedad; si no, es ruido."""
    v, _ = ventana
    a = _install(tmp_path, "ATS", "American Truck Simulator")
    monkeypatch.setattr(plugin_installer, "find_game_installs",
                        lambda: [plugin_installer.describe_install("ats", a)])
    v.render_installs()
    textos = _textos(v.games_body)
    assert a not in textos


def _todos_los_hijos(widget):
    for hijo in widget.winfo_children():
        yield hijo
        yield from _todos_los_hijos(hijo)


def _textos(widget):
    """El texto de cada widget que tenga. Los Frame no tienen -text."""
    salida = []
    for w in _todos_los_hijos(widget):
        try:
            salida.append(w.cget("text"))
        except tk.TclError:
            pass
    return salida


def test_la_opcion_de_cerrar_con_el_juego_se_guarda(ventana, monkeypatch):
    """El default depende de si corre bajo Proton, pero destildarla tiene que
    quedar guardado igual."""
    v, guardados = ventana
    v.quit_var.set(False)
    v.toggle_quit_on_game_close()
    assert guardados.get("quit_on_game_close") is False
    v.quit_var.set(True)
    v.toggle_quit_on_game_close()
    assert guardados.get("quit_on_game_close") is True


def test_apagar_cierra_discord_y_el_icono(monkeypatch):
    """Se llama desde el hilo de asyncio cuando se cierra el juego, y tiene
    que funcionar igual sin bandeja (Linux sin GTK)."""
    llamadas = []
    monkeypatch.setattr(tray_client.state.discord, "close",
                        lambda: llamadas.append("discord"))
    monkeypatch.setattr(tray_client.win_integration, "stop_and_exit",
                        lambda cb=None: llamadas.append(("salir", cb is not None)))

    class Icono:
        def stop(self):
            llamadas.append("icono")

    monkeypatch.setattr(tray_client.state, "icon", Icono())
    tray_client.apagar()
    assert llamadas == ["discord", ("salir", True)]

    # Sin bandeja tambien tiene que salir.
    llamadas.clear()
    monkeypatch.setattr(tray_client.state, "icon", None)
    tray_client.apagar()
    assert llamadas == ["discord", ("salir", False)]


def _armado_de_prueba(monkeypatch, armar, juego_abierto=False):
    """start_map_build con un armado de mentira y el juego abierto o no.
    Devuelve los avisos que salieron por la bandeja."""
    avisos = []
    monkeypatch.setattr(tray_client.state, "map_build", None)
    monkeypatch.setattr(tray_client.state, "map_build_cancel", threading.Event())
    monkeypatch.setattr(tray_client.state, "map_build_thread", None)
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": ["mod.scs"], "ets2": None})
    monkeypatch.setattr(tray_client.state, "icon",
                        types.SimpleNamespace(notify=lambda texto, titulo: avisos.append(texto), stop=lambda: None))
    monkeypatch.setattr(tray_client, "game_dir_for", lambda game: "juego")
    monkeypatch.setattr(tray_client, "refresh_local_maps", lambda: False)
    monkeypatch.setattr(tray_client.map_builder, "GAME_WATCH_SECONDS", 0.01)
    monkeypatch.setattr(tray_client.map_builder, "game_running", lambda: juego_abierto)
    monkeypatch.setattr(tray_client.map_builder, "build_map", armar)
    return avisos


def _armar_hasta_que_lo_corten(*args, cancel, **kwargs):
    assert cancel.wait(10)
    raise tray_client.map_builder.BuildCancelled()


def test_el_armado_se_frena_y_avisa_si_se_abre_el_juego(monkeypatch):
    """El boton mira si el juego esta abierto solo al apretarlo: si se abria
    despues, el armador seguia con sus ~7 GB de memoria y el juego andando."""
    avisos = _armado_de_prueba(monkeypatch, _armar_hasta_que_lo_corten, juego_abierto=True)
    assert tray_client.start_map_build("ats")
    tray_client.state.map_build_thread.join(10)
    assert tray_client.state.map_build["step"] == "game_opened"
    assert tray_client.state.map_build["running"] is False
    assert avisos == [tray_client.T("local_map_game_opened")]


def test_cancelar_a_mano_no_dice_que_se_abrio_el_juego(monkeypatch):
    avisos = _armado_de_prueba(monkeypatch, _armar_hasta_que_lo_corten)
    assert tray_client.start_map_build("ats")
    tray_client.state.map_build_cancel.set()
    tray_client.state.map_build_thread.join(10)
    assert tray_client.state.map_build["step"] == "cancelled"
    assert avisos == []


def test_sin_juego_el_armado_no_se_corta(monkeypatch):
    mirados = threading.Event()
    corte = []

    def armar(*args, cancel, **kwargs):
        # Espera a que la vigilancia haya mirado al menos una vez
        assert mirados.wait(10)
        corte.append(cancel.is_set())

    avisos = _armado_de_prueba(monkeypatch, armar)

    def mirar():
        mirados.set()
        return False

    monkeypatch.setattr(tray_client.map_builder, "game_running", mirar)
    assert tray_client.start_map_build("ats")
    tray_client.state.map_build_thread.join(10)
    assert corte == [False]
    assert tray_client.state.map_build["step"] == "done"
    assert avisos == []


def test_salir_frena_el_armado(monkeypatch):
    """El armador es otro proceso: al salir del cliente seguia solo, y ya no
    quedaba nadie que lo frenara si se abria el juego."""
    _armado_de_prueba(monkeypatch, _armar_hasta_que_lo_corten)
    monkeypatch.setattr(tray_client.state.discord, "close", lambda: None)
    monkeypatch.setattr(tray_client.win_integration, "stop_and_exit", lambda cb=None: None)
    assert tray_client.start_map_build("ats")
    tray_client.apagar()
    assert tray_client.state.map_build_cancel.is_set()
    assert not tray_client.state.map_build_thread.is_alive()
    assert tray_client.state.map_build["step"] == "cancelled"


def test_setup_dice_que_el_armado_se_freno_y_deja_armarlo_de_nuevo(ventana, monkeypatch, tmp_path):
    v, _ = ventana
    bin_dir = _install(tmp_path, "ATS", "ats")
    tray_client.state.installs = [plugin_installer.describe_install("ats", bin_dir)]
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": [str(tmp_path / "mod.scs")], "ets2": None})
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    monkeypatch.setattr(tray_client.state, "map_build",
                        {"game": "ats", "step": "game_opened", "error": None, "running": False})
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_game_opened") in textos
    assert tray_client.T("local_map_build") in textos


def test_el_aviso_del_armado_frenado_esta_en_todas_las_lenguas():
    for lang, textos in i18n._STRINGS.items():
        aviso = textos.get("local_map_game_opened")
        assert aviso, lang
        # Lo que entra en un globo de la bandeja de Windows
        assert len(aviso) < 256, lang


def test_salir_de_la_bandeja_esconde_el_overlay_y_cierra(monkeypatch):
    # Visto en la prueba de manejo: "Salir" no pasaba por apagar() y la
    # sesion quedaba sin ended_at en el servidor. Y solo paraba el icono:
    # el proceso seguia con el overlay en el juego (Discord, 21-10).
    llamadas = []
    monkeypatch.setattr(tray_client.state.overlay, "set_enabled",
                        lambda prender: llamadas.append(("overlay", prender)))
    monkeypatch.setattr(tray_client.state.cuenta, "cerrar_sesion",
                        lambda: llamadas.append("sesion"))
    monkeypatch.setattr(tray_client.state.discord, "close",
                        lambda: llamadas.append("discord"))
    monkeypatch.setattr(tray_client.win_integration, "stop_and_exit",
                        lambda cb=None: (llamadas.append("salir"), cb and cb()))
    monkeypatch.setattr(tray_client.state, "icon", None)

    class Icono:
        def stop(self):
            llamadas.append("icono")

    tray_client.quit_app(Icono(), None)
    assert llamadas == [("overlay", False), "sesion", "discord", "salir", "icono"]


def test_la_pista_del_overlay_dice_la_tecla(monkeypatch):
    """Sin tablero, el overlay dice de donde salen los giros y con que tecla
    se esconde: prendido, quedaba en el juego y no se sabia como sacarlo."""
    monkeypatch.setattr(tray_client.state.overlay_tecla, "actual", "ctrl+shift+o")
    assert tray_client.state.aviso_giro() == (
        tray_client.T("overlay_turn_hint") + " "
        + tray_client.T("overlay_hide_hint", combo="Ctrl+Shift+O"))
    assert "Ctrl+Shift+O" in tray_client.state.overlay.etiquetas()[3]
    # Sin tecla (no se pudo registrar), solo la pista de siempre.
    monkeypatch.setattr(tray_client.state.overlay_tecla, "actual", "")
    assert tray_client.state.aviso_giro() == tray_client.T("overlay_turn_hint")


# ------------------------------------------------------------------ cuenta
# La API no se toca nunca en las pruebas: se reemplaza account entero. Lo que
# se prueba es la ventana, no que urllib sepa hablar.

def test_sin_cuenta_la_ventana_invita_a_vincular(ventana, monkeypatch):
    v, _ = ventana
    v.refresh_account()
    assert v.account_label.cget("text") == tray_client.T("account_none")
    assert v.account_button.cget("text") == tray_client.T("account_link")


def test_vincular_muestra_el_codigo_y_lo_guarda_cuando_lo_aprueban(ventana, monkeypatch):
    """El codigo tiene que verse: es lo unico que la persona tiene que
    copiar a la web."""
    v, guardados = ventana
    monkeypatch.setattr(tray_client.account, "pedir_codigo",
                        lambda nombre, s=None: {"code": "ACDE-3456", "secret": "s3cr3t",
                                                "expires_in": 600,
                                                "url": "https://trucksim-dash.com/account/"})
    # Que no abra el navegador de verdad en medio de la prueba.
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda *a, **k: True)
    monkeypatch.setattr(tray_client.account, "consultar_codigo",
                        lambda secret, s=None: ("listo", "token-de-prueba"))

    v.link_account()
    _esperar(v, lambda: guardados.get("account_token"))
    assert guardados["account_token"] == "token-de-prueba"
    assert v.account_code.cget("text") == ""  # se limpia al terminar


def test_el_codigo_de_cuenta_se_puede_copiar_mientras_se_ve(ventana, monkeypatch):
    v, guardados = ventana
    monkeypatch.setattr(tray_client.account, "pedir_codigo",
                        lambda nombre, s=None: {"code": "ACDE-3456", "secret": "s",
                                                "expires_in": 600, "url": "http://x/"})
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda *a, **k: True)
    respuestas = [("pendiente", None)] * 40 + [("listo", "tok")]
    monkeypatch.setattr(tray_client.account, "consultar_codigo",
                        lambda secret, s=None: respuestas.pop(0) if respuestas else ("vencido", None))
    assert not v.account_copy.winfo_manager()  # sin codigo no hay que copiar

    v.link_account()
    _esperar(v, lambda: v.account_code.cget("text") == "ACDE-3456")
    assert v.account_copy.winfo_manager()
    v.copy_account_code()
    assert v.root.clipboard_get() == "ACDE-3456"

    _esperar(v, lambda: guardados.get("account_token"), segundos=20)
    _esperar(v, lambda: not v.account_copy.winfo_manager())


def test_un_corte_de_internet_no_cancela_la_espera(ventana, monkeypatch):
    """Sin esto, un parpadeo del wifi haria abandonar la vinculacion justo
    cuando la persona esta yendo al navegador."""
    v, guardados = ventana
    monkeypatch.setattr(tray_client.account, "pedir_codigo",
                        lambda nombre, s=None: {"code": "ACDE-3456", "secret": "s",
                                                "expires_in": 600, "url": "http://x/"})
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda *a, **k: True)

    respuestas = [("sin_red", None), ("pendiente", None), ("listo", "tok")]
    monkeypatch.setattr(tray_client.account, "consultar_codigo",
                        lambda secret, s=None: respuestas.pop(0) if respuestas else ("vencido", None))
    v.link_account()
    _esperar(v, lambda: guardados.get("account_token"), segundos=20)
    assert guardados["account_token"] == "tok"


def test_con_cuenta_muestra_el_nombre_y_ofrece_desvincular(ventana, monkeypatch):
    v, guardados = ventana
    guardados["account_token"] = "tok"
    monkeypatch.setattr(tray_client.account, "quien_soy",
                        lambda token, s=None: {"username": "Netherman"})
    v.refresh_account()
    _esperar(v, lambda: "Netherman" in v.account_label.cget("text"))
    assert v.account_button.cget("text") == tray_client.T("account_unlink")
    # Vinculado: ya no se explica que es, y aparece el boton a la cuenta.
    assert not v.account_pitch.winfo_manager()
    assert v.account_open.winfo_manager()


def test_sin_cuenta_explica_que_gana_uno(ventana):
    v, _ = ventana
    v.refresh_account()
    assert v.account_pitch.winfo_manager() and v.account_pitch_title.winfo_manager()
    assert "trucksim-dash.com/account" in v.account_pitch.cget("text")
    assert not v.account_open.winfo_manager()


def test_las_cuentas_vienen_encendidas():
    assert tray_client.CUENTAS_VISIBLES


class _IconoFalso:
    def __init__(self):
        self.avisos = []

    def notify(self, texto, titulo):
        self.avisos.append(texto)


def test_el_aviso_de_cuentas_sale_una_sola_vez_y_solo_a_quien_ya_usaba_el_cliente(monkeypatch):
    guardados = {"first_run_done": True}
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: dict(guardados))
    monkeypatch.setattr(tray_client.win_integration, "save_settings",
                        lambda s: (guardados.clear(), guardados.update(s)))
    icono = _IconoFalso()
    assert tray_client.anunciar_cuentas(icono) is True
    assert tray_client.anunciar_cuentas(icono) is False
    assert len(icono.avisos) == 1
    # Quien recien instala no: Setup se le abre solo y ahi esta la explicacion.
    guardados.clear()
    assert tray_client.anunciar_cuentas(_IconoFalso()) is False
    # Ni quien ya vinculo.
    guardados.update({"first_run_done": True, "account_token": "tok"})
    assert tray_client.anunciar_cuentas(_IconoFalso()) is False


def test_si_la_api_no_responde_no_se_borra_el_token(ventana, monkeypatch):
    """Un corte de internet no es una sesion cerrada. Borrarlo obligaria a
    vincular de nuevo cada vez que se cae el wifi."""
    v, guardados = ventana
    guardados["account_token"] = "tok"
    monkeypatch.setattr(tray_client.account, "quien_soy", lambda token, s=None: None)
    v.refresh_account()
    _esperar(v, lambda: v.account_label.cget("text") == tray_client.T("account_unreachable"))
    assert guardados["account_token"] == "tok"


def test_desvincular_saca_el_token_de_esta_pc(ventana, monkeypatch):
    v, guardados = ventana
    guardados["account_token"] = "tok"
    monkeypatch.setattr(tray_client.account, "quien_soy",
                        lambda token, s=None: {"username": "Netherman"})
    v.link_account()  # con token guardado, el boton desvincula
    assert "account_token" not in guardados


def _esperar(v, condicion, segundos=10):
    """Deja correr el loop de Tk hasta que se cumpla algo. Los callbacks de
    los hilos entran por root.after, asi que sin esto no llegan nunca."""
    import time
    limite = time.time() + segundos
    while time.time() < limite:
        v.root.update()
        if condicion():
            return
        time.sleep(0.05)
    raise AssertionError("no se cumplio a tiempo")


# ---------------------------------------- para quien cuentan los trabajos

EMPRESA = {"tag": "KL", "name": "Kappa Logistics", "color": None, "mode": "vtc"}


def _radios(v):
    return [w for w in v.vtc_frame.winfo_children() if isinstance(w, tk.Radiobutton)]


def _textos_vtc(v):
    return [w.cget("text") for w in v.vtc_frame.winfo_children()]


def test_sin_empresa_virtual_setup_no_muestra_nada(ventana, monkeypatch):
    v, _ = ventana
    monkeypatch.setattr(tray_client.state.vtc, "actual", None)
    v.render_vtc()
    assert not v.vtc_frame.winfo_manager() and not v.vtc_frame.winfo_children()


def test_setup_muestra_el_modo_y_sigue_al_que_se_cambia_en_otro_lado(ventana, monkeypatch):
    v, _ = ventana
    monkeypatch.setattr(tray_client.state.vtc, "actual", EMPRESA)
    v.refresh_status()
    assert v.vtc_frame.winfo_manager() and v.vtc_var.get() == "vtc"
    assert [r.cget("text") for r in _radios(v)] == ["[KL] Kappa Logistics", tray_client.T("vtc_personal")]
    assert _textos_vtc(v)[-1] == tray_client.T("vtc_hint")
    monkeypatch.setattr(tray_client.state.vtc, "actual", {**EMPRESA, "mode": "personal"})
    v.refresh_status()
    assert v.vtc_var.get() == "personal"
    monkeypatch.setattr(tray_client.state.vtc, "actual", None)  # se fue de la empresa
    v.refresh_status()
    assert not v.vtc_frame.winfo_manager()


def test_elegir_el_modo_en_setup_no_traba_la_ventana(ventana, monkeypatch):
    v, _ = ventana
    soltar, modos = threading.Event(), []
    monkeypatch.setattr(tray_client.state.vtc, "actual", EMPRESA)

    def poner(modo):
        modos.append(modo)
        soltar.wait(5)
        tray_client.state.vtc.actual = {**EMPRESA, "mode": modo}
        return True
    monkeypatch.setattr(tray_client.state.vtc, "poner_modo", poner)
    v.render_vtc()
    import time
    t0 = time.monotonic()
    _radios(v)[1].invoke()
    assert time.monotonic() - t0 < 2  # la API todavia no contesto
    assert all(r.cget("state") == "disabled" for r in _radios(v))
    soltar.set()
    _esperar(v, lambda: not v._vtc_cambiando)
    assert modos == ["personal"] and v.vtc_var.get() == "personal"
    assert all(r.cget("state") == "normal" for r in _radios(v))
    _radios(v)[1].invoke()  # el que ya esta elegido no pide nada
    assert modos == ["personal"]


def test_si_no_se_pudo_setup_vuelve_al_modo_de_antes_y_lo_dice(ventana, monkeypatch):
    v, _ = ventana
    monkeypatch.setattr(tray_client.state.vtc, "actual", EMPRESA)
    monkeypatch.setattr(tray_client.state.vtc, "poner_modo", lambda modo: False)
    v.render_vtc()
    _radios(v)[1].invoke()
    _esperar(v, lambda: not v._vtc_cambiando)
    assert v.vtc_var.get() == "vtc"
    assert _textos_vtc(v)[-1] == tray_client.T("vtc_failed")
    # Al volver a probar, el aviso se va.
    monkeypatch.setattr(tray_client.state.vtc, "poner_modo", lambda modo: True)
    _radios(v)[1].invoke()
    _esperar(v, lambda: not v._vtc_cambiando)
    assert _textos_vtc(v)[-1] == tray_client.T("vtc_hint")


def test_vincular_y_desvincular_vuelven_a_mirar_la_empresa(ventana, monkeypatch):
    v, guardados = ventana
    veces = []
    monkeypatch.setattr(tray_client.state.vtc, "despertar", lambda forzar=False: veces.append(forzar))
    monkeypatch.setattr(tray_client.account, "pedir_codigo", lambda n, s=None: {
        "code": "ABCD2345", "secret": "s", "expires_in": 600, "url": "https://x"})
    monkeypatch.setattr(tray_client.account, "consultar_codigo", lambda secret, s=None: ("listo", "tok"))
    monkeypatch.setattr(tray_client.account, "quien_soy", lambda token, s=None: {"username": "ana"})
    monkeypatch.setattr(tray_client, "abrir_navegador", lambda url: None)
    v.link_account()
    _esperar(v, lambda: guardados.get("account_token") == "tok" and veces)
    assert veces == [True]
    _esperar(v, lambda: v.account_button.cget("state") == "normal")
    v.link_account()  # con cuenta, desvincula
    assert "account_token" not in guardados and veces == [True, True]


# --------------------------------------------- cierre automatico (Proton)
# Regresion de 1.5.15: el cliente se cerraba con el juego abierto. Reportado
# en Linux, donde pegaba siempre bajo gamescope.

def test_no_se_cierra_si_el_juego_nunca_estuvo_abierto():
    """Quien lo deja en el inicio de Windows lo tiene corriendo antes que el
    juego. Cerrarse al minuto seria apagarse antes de que nadie juegue."""
    assert tray_client.debe_cerrarse(False, True, 0, 10_000) is False


def test_no_se_cierra_si_la_opcion_esta_apagada():
    assert tray_client.debe_cerrarse(True, False, 0, 10_000) is False


def test_no_se_cierra_mientras_la_memoria_compartida_esta():
    """Es el bug reportado. Mientras el plugin siga publicando, el juego
    esta abierto, aunque sdkActive este en falso por estar en un menu o en
    una estacion de servicio, y aunque no se encuentre la ventana."""
    assert tray_client.debe_cerrarse(True, True, None, 10_000) is False


def test_no_se_cierra_por_una_ausencia_corta():
    """La memoria aparece y desaparece entre cargas de partida."""
    ahora = 10_000
    assert tray_client.debe_cerrarse(True, True, ahora - 5, ahora) is False
    assert tray_client.debe_cerrarse(True, True, ahora - tray_client.GRACIA_CIERRE + 1,
                                     ahora) is False


def test_se_cierra_cuando_la_memoria_falta_hace_rato():
    ahora = 10_000
    assert tray_client.debe_cerrarse(True, True, ahora - tray_client.GRACIA_CIERRE - 1,
                                     ahora) is True


def test_el_cierre_se_decide_donde_la_evidencia_es_buena():
    """La regresion no fue la regla sino DONDE estaba: colgada de sdkActive y
    de encontrar la ventana, que solo dicen "no hay frame ahora mismo". Esta
    prueba fija que la decision viva en la rama donde init() fallo, o sea
    donde la memoria compartida no esta."""
    import inspect
    fuente = inspect.getsource(tray_client.telemetry_loop)
    antes_de_sdkactive = fuente.split('if raw.get("sdkActive")')[0]
    despues = fuente.split('if raw.get("sdkActive")')[1]
    assert "apagar()" in antes_de_sdkactive, "el cierre salio de la rama de init()"
    assert "apagar()" not in despues, "el cierre volvio a la rama de sdkActive"


def test_el_tablero_no_se_abre_solo_si_la_opcion_esta_apagada(monkeypatch):
    """Quien abre el tablero en el celular no quiere una ventana abriendose
    en la maquina donde juega. En Linux con gamescope ademas le roba el foco
    al juego, que deja de recibir teclas hasta que hace clic de vuelta
    (issue #6)."""
    abiertos = []
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda url: abiertos.append(url) or True)
    monkeypatch.setattr(tray_client.state, "code", "ABCD-1234")
    monkeypatch.setattr(tray_client.state, "backend_url", "https://ejemplo")
    monkeypatch.setattr(tray_client, "_browser_opened", False)

    ajustes = {"open_dashboard": False}
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: dict(ajustes))
    tray_client.open_web_ui()
    assert abiertos == []

    # Sin la clave, el default sigue siendo abrirlo: la opcion es para
    # apagarlo, no para que haya que prenderlo.
    ajustes.clear()
    tray_client.open_web_ui()
    assert len(abiertos) == 1


# ------------------------------------------------------ instalado con winget

def test_con_winget_el_aviso_da_el_comando_en_vez_de_actualizar(monkeypatch, tmp_path, raiz):
    """El boton de siempre pisaria el .exe y winget despues no deja ni
    actualizar ni desinstalar. Con winget, el boton copia el comando."""
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    monkeypatch.setattr(tray_client.win_integration, "installed_by_winget", lambda path=None: True)
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: {})
    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    monkeypatch.setattr(tray_client.state, "update_available", ("9.9.9", "https://x/y.zip", None))
    v = tray_client.SetupWindow()
    try:
        v.root.update()
        assert "winget upgrade Nethercap.TruckDash" in v.update_label.cget("text")
        assert v.update_button.cget("text") == tray_client.T("copy")
        monkeypatch.setattr(v, "do_update", lambda: pytest.fail("no deberia actualizar"))
        v.update_button.invoke()
        assert v.root.clipboard_get() == "winget upgrade Nethercap.TruckDash"
    finally:
        v.root.destroy()


# ------------------------------------------------------------- actualizar
# Discord 25-11 (Lightningroc771): el cliente abierto desde antes de la 1.5.47 tenia
# el hash de la 1.5.46, y el link de latest del relay ya daba el zip de la 1.5.47.
# "Update now" fallaba con el hash, y el error no se veia: la barra quedaba en
# "Downloading update..." con el boton apagado.

def _ventana_con_actualizacion(monkeypatch, raiz, version="9.9.9"):
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    monkeypatch.setattr(tray_client.win_integration, "installed_by_winget", lambda path=None: False)
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: {})
    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    monkeypatch.setattr(tray_client.state, "backend_url", "wss://relay.example")
    monkeypatch.setattr(tray_client.state, "update_available",
                        (version, f"https://x/v{version}.zip", "hash-" + version))
    return tray_client.SetupWindow()


def test_si_la_actualizacion_falla_lo_dice_y_se_puede_reintentar(monkeypatch, raiz):
    pedidos = []

    def bajar(url, sha, progress=None):
        pedidos.append((url, sha))
        progress("downloading")
        raise RuntimeError("Downloaded file does not match the published SHA-256, update aborted")

    monkeypatch.setattr(tray_client.win_integration, "stage_update", bajar)
    monkeypatch.setattr(tray_client, "check_for_update", lambda url: (None, None, None))
    v = _ventana_con_actualizacion(monkeypatch, raiz)
    try:
        _esperar(v, lambda: "9.9.9" in v.update_label.cget("text"))
        v.update_button.invoke()
        _esperar(v, lambda: str(v.update_button.cget("state")) == "normal")
        assert "does not match the published SHA-256" in v.update_label.cget("text")
        # Sin respuesta de /version, lo que ya tenia.
        assert pedidos == [("https://x/v9.9.9.zip", "hash-9.9.9")]
        # refresh_status (cada 500 ms) no lo tapa con "New version available".
        import time
        hasta = time.time() + 0.8
        while time.time() < hasta:
            v.root.update()
            time.sleep(0.05)
        assert "does not match" in v.update_label.cget("text")
    finally:
        v.root.destroy()


def test_actualizar_baja_lo_que_dice_el_relay_ahora(monkeypatch, raiz):
    """Ni el link ni el hash de cuando arranco: los de una consulta al apretar."""
    pedidos = []

    def bajar(url, sha, progress=None):
        pedidos.append((url, sha))
        raise RuntimeError("corte")

    monkeypatch.setattr(tray_client.win_integration, "stage_update", bajar)
    monkeypatch.setattr(tray_client, "check_for_update",
                        lambda url: ("9.9.10", "https://x/v9.9.10.zip", "hash-9.9.10"))
    v = _ventana_con_actualizacion(monkeypatch, raiz)
    try:
        v.root.update()
        v.update_button.invoke()
        _esperar(v, lambda: str(v.update_button.cget("state")) == "normal")
        assert pedidos == [("https://x/v9.9.10.zip", "hash-9.9.10")]
        assert tray_client.state.update_available == ("9.9.10", "https://x/v9.9.10.zip", "hash-9.9.10")
        assert "corte" in v.update_label.cget("text")
    finally:
        v.root.destroy()


def test_la_barra_sigue_a_la_version_nueva(monkeypatch, raiz):
    v = _ventana_con_actualizacion(monkeypatch, raiz)
    try:
        _esperar(v, lambda: "9.9.9" in v.update_label.cget("text"))
        monkeypatch.setattr(tray_client.state, "update_available", ("9.9.10", "https://x/v9.9.10.zip", "h"))
        _esperar(v, lambda: "9.9.10" in v.update_label.cget("text"))
    finally:
        v.root.destroy()


def test_buscar_actualizaciones_dice_algo_aunque_la_barra_ya_este(monkeypatch, raiz):
    monkeypatch.setattr(tray_client, "check_for_update",
                        lambda url: ("9.9.10", "https://x/v9.9.10.zip", "hash-9.9.10"))
    v = _ventana_con_actualizacion(monkeypatch, raiz)
    try:
        v.root.update()
        v.check_updates()
        _esperar(v, lambda: hasattr(v, "flash_label") and "9.9.10" in v.flash_label.cget("text"))
        _esperar(v, lambda: "9.9.10" in v.update_label.cget("text"))
    finally:
        v.root.destroy()


def test_la_consulta_de_cada_30_minutos_pone_al_dia_la_version(monkeypatch, caplog):
    import asyncio
    import logging
    monkeypatch.setattr(tray_client.state, "update_available", ("9.9.9", "https://x/v9.9.9.zip", "h9"))
    monkeypatch.setattr(tray_client, "check_for_update",
                        lambda url: ("9.9.10", "https://x/v9.9.10.zip", "h10"))

    async def correr():
        tarea = asyncio.create_task(tray_client.vigilar_interruptor("wss://relay.example", cada_s=0))
        for _ in range(200):
            await asyncio.sleep(0.01)
            if tray_client.state.update_available[0] == "9.9.10":
                break
        tarea.cancel()

    with caplog.at_level(logging.INFO):
        asyncio.run(correr())
    assert tray_client.state.update_available == ("9.9.10", "https://x/v9.9.10.zip", "h10")
    # Una linea por version nueva, no una cada 30 minutos.
    assert sum("Update available: v9.9.10" in r.getMessage() for r in caplog.records) == 1


def test_si_no_se_pudo_consultar_queda_la_version_de_antes(monkeypatch):
    monkeypatch.setattr(tray_client.state, "update_available", ("9.9.9", "https://x/v9.9.9.zip", "h9"))
    monkeypatch.setattr(tray_client, "check_for_update", lambda url: (None, None, None))
    assert tray_client.anotar_actualizacion("wss://relay.example") == (None, None, None)
    assert tray_client.state.update_available == ("9.9.9", "https://x/v9.9.9.zip", "h9")


# ------------------------------------------------------- estado en el log
# Un log de usuario no decia si el tablero llego a estar en vivo ni con que
# vehiculo, justo cuando ATS 1.61 agrego autos manejables.

def test_el_log_anota_cada_cambio_de_estado_y_de_vehiculo(caplog):
    import logging
    s = tray_client.AppState()
    with caplog.at_level(logging.INFO):
        s.set_status("live", "ats", "Peterbilt 389")
        s.set_status("live", "ats", "Peterbilt 389")  # mismo frame: nada
        s.set_status("live", "ats", "Ford Bronco")    # cambio de vehiculo
        s.set_status("waiting_truck")
    lineas = [r.getMessage() for r in caplog.records if r.getMessage().startswith("Status:")]
    assert lineas == [
        "Status: live (ats, Peterbilt 389)",
        "Status: live (ats, Ford Bronco)",
        "Status: waiting_truck",
    ]


def test_cambiar_de_vehiculo_no_cuenta_como_cambio_de_estado():
    """El valor que devuelve decide abrir el navegador al entrar en vivo:
    pasar del camion al auto no lo tiene que abrir otra vez."""
    s = tray_client.AppState()
    assert s.set_status("live", "ats", "Peterbilt 389") is True
    assert s.set_status("live", "ats", "Ford Bronco") is False


# ------------------------------------------- texto del icono de la bandeja
# Regresion de 1.5.20: en castellano "plugin_missing" + "Conectado" medía 129
# caracteres, pystray tiraba ValueError y el bucle de telemetria moria sin
# dejar rastro. El cliente abierto antes que el juego no lo leia nunca.

class _IconoDeWindows:
    """Hace lo mismo que pystray en Windows: el titulo va a un WCHAR[128]."""
    def __init__(self):
        self._title = ""

    @property
    def title(self):
        return self._title

    @title.setter
    def title(self, valor):
        try:
            from pystray._util import win32
        except Exception:
            win32 = None
        if win32 is not None:
            win32.NOTIFYICONDATAW(szTip=valor)  # ValueError si no entra
        elif len(valor) > 128:
            raise ValueError(f"string too long ({len(valor)}, maximum length 128)")
        self._title = valor


def test_el_texto_del_icono_entra_en_todos_los_idiomas_y_estados(monkeypatch):
    import i18n
    s = tray_client.AppState()
    s.icon = _IconoDeWindows()
    s.code = "FIBR765O"
    for lang in i18n._STRINGS:
        monkeypatch.setattr(i18n, "LANG", lang)
        for cloud in tray_client.CLOUD_KEYS:
            s.set_cloud(cloud)
            for status in tray_client.STATUS_KEYS:
                s.set_status(status, "ets2")
                assert len(s.icon.title) <= tray_client.TITULO_MAX


def test_el_texto_recortado_lo_dice():
    largo = "x" * 200
    recortado = tray_client.recortar_titulo(largo)
    assert len(recortado) == tray_client.TITULO_MAX and recortado.endswith("...")
    assert tray_client.recortar_titulo("corto") == "corto"


def test_una_tarea_de_fondo_que_muere_queda_en_el_log(caplog):
    import asyncio
    import logging

    async def revienta():
        raise ValueError("string too long")

    async def principal():
        t = tray_client.vigilar(asyncio.create_task(revienta()), "telemetria")
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        return t

    with caplog.at_level(logging.ERROR):
        asyncio.run(principal())
    errores = [r for r in caplog.records if r.levelno == logging.ERROR]
    assert errores and "telemetria" in errores[0].getMessage()
    assert "string too long" in str(errores[0].exc_info[1])


def test_una_tarea_cancelada_no_es_un_error(caplog):
    """Al cerrar el cliente las tareas se cancelan: eso no es morir."""
    import asyncio
    import logging

    async def principal():
        t = tray_client.vigilar(asyncio.create_task(asyncio.sleep(10)), "cuenta")
        await asyncio.sleep(0)
        t.cancel()
        await asyncio.sleep(0)

    with caplog.at_level(logging.ERROR):
        asyncio.run(principal())
    assert not [r for r in caplog.records if r.levelno == logging.ERROR]


# ------------------------------------------- plugin de una version anterior

def test_el_plugin_viejo_se_revisa_como_mucho_una_vez_por_minuto(monkeypatch):
    """Se llama en cada vuelta del bucle mientras se espera el juego: sin
    tope, hasheria las DLLs cada pocos segundos."""
    llamadas = []
    monkeypatch.setattr(tray_client.plugin_installer, "update_own_plugin",
                        lambda installs: llamadas.append(1) or [])
    monkeypatch.setattr(tray_client.state, "plugins_revisados_at", 0.0)
    tray_client.actualizar_plugins_viejos(ahora=1000.0)
    tray_client.actualizar_plugins_viejos(ahora=1030.0)
    tray_client.actualizar_plugins_viejos(ahora=1061.0)
    assert len(llamadas) == 2


def test_si_no_se_abre_el_navegador_la_direccion_queda_a_mano(monkeypatch):
    """Sin navegador (winebrowser que no arranca) el boton no puede quedar
    mudo: la direccion se muestra y se copia."""
    dialogos = []
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda url: False)
    monkeypatch.setattr(tray_client, "show_text_dialog",
                        lambda titulo, mensaje, copy_value=None: dialogos.append(copy_value))
    tray_client.abrir_navegador("https://trucksim-dash.com/app/?code=X")
    assert dialogos == ["https://trucksim-dash.com/app/?code=X"]

    dialogos.clear()
    monkeypatch.setattr(tray_client.win_integration, "is_wine", lambda: False)
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda url: True)
    tray_client.abrir_navegador("https://trucksim-dash.com/app/?code=X")
    assert dialogos == []


def test_bajo_wine_la_direccion_se_muestra_aunque_arranque_winebrowser(monkeypatch):
    """winebrowser lanza el navegador de Linux sin esperarlo: que arranque no
    prueba que se haya abierto nada (Proton con el navegador fuera del
    contenedor). La direccion tiene que quedar a mano igual."""
    dialogos = []
    monkeypatch.setattr(tray_client.win_integration, "is_wine", lambda: True)
    monkeypatch.setattr(tray_client.win_integration, "open_in_browser", lambda url: True)
    monkeypatch.setattr(tray_client, "show_text_dialog",
                        lambda titulo, mensaje, copy_value=None: dialogos.append((mensaje, copy_value)))
    tray_client.abrir_navegador("https://trucksim-dash.com/app/?code=X")
    assert dialogos == [(tray_client.T("dlg_open_if_not_opened"), "https://trucksim-dash.com/app/?code=X")]


def test_el_interruptor_del_relay_se_guarda_solo_si_cambia(monkeypatch):
    guardados = {}
    escrituras = []
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: dict(guardados))

    def _save(s):
        escrituras.append(dict(s))
        guardados.clear()
        guardados.update(s)
    monkeypatch.setattr(tray_client.win_integration, "save_settings", _save)

    tray_client.aplicar_interruptor({"latest_client_version": "1.5.27"})   # relay viejo
    tray_client.aplicar_interruptor({"accounts": True})                    # ya estaban
    assert escrituras == [] and tray_client.cuentas_visibles()
    tray_client.aplicar_interruptor({"accounts": False})
    assert guardados["accounts_remote"] is False and not tray_client.cuentas_visibles()
    tray_client.aplicar_interruptor({"accounts": "no"})                    # basura: nada
    assert len(escrituras) == 1
    tray_client.aplicar_interruptor({"accounts": True})
    assert tray_client.cuentas_visibles()


def test_apagadas_desde_el_relay_setup_no_muestra_la_cuenta(monkeypatch, raiz):
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    monkeypatch.setattr(tray_client.win_integration, "load_settings",
                        lambda: {"accounts_remote": False})
    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    v = tray_client.SetupWindow()
    try:
        assert not hasattr(v, "account_label")
        assert tray_client.anunciar_cuentas(type("I", (), {"notify": lambda *a: None})()) is False
    finally:
        v.root.destroy()


def test_en_una_pantalla_chica_hay_scroll_y_el_pie_queda_a_la_vista(monkeypatch, raiz):
    """Con la cuenta, la ventana pasa los 1000 px: en una laptop de 768 se
    cortaban justo los botones de abajo."""
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: {})
    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    monkeypatch.setattr(tray_client.SetupWindow, "_alto_disponible", lambda self: 600)
    v = tray_client.SetupWindow()
    try:
        v.root.update()
        assert v.con_scroll()
        assert int(v._canvas.cget("height")) <= 600
        # El pie no esta adentro de lo que se scrollea.
        assert v.footer.master is v.abajo
    finally:
        v.root.destroy()


def test_en_una_pantalla_grande_no_hay_barra(monkeypatch, raiz):
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: {})
    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    monkeypatch.setattr(tray_client.SetupWindow, "_alto_disponible", lambda self: 3000)
    v = tray_client.SetupWindow()
    try:
        v.root.update()
        assert not v.con_scroll()
    finally:
        v.root.destroy()


def _textos(widget):
    out = []
    for w in widget.winfo_children():
        try:
            out.append(w.cget("text"))
        except tk.TclError:
            pass
        out.extend(_textos(w))
    return out


def _logs(monkeypatch, tmp_path, **existen):
    """Los game.log.txt van a tmp_path; los juegos en `existen` lo tienen."""
    rutas = {g: str(tmp_path / f"{g}-game.log.txt") for g in ("ats", "ets2")}
    for g, si in existen.items():
        if si:
            open(rutas[g], "w").close()
    monkeypatch.setattr(tray_client.client_lib, "game_log_paths", lambda: dict(rutas))
    return rutas


def test_armar_mi_mapa_con_mods_y_primero_si_salio_del_mapa(ventana, monkeypatch, tmp_path):
    """Sin mods la seccion dice que no los encontro (ver el test de abajo). Con
    mods se puede armar a mano, sin esperar a que la web vea el camion fuera
    del mapa (la opcion "desaparecia" si el tablero no lo veia, o al reiniciar
    el cliente); con ese aviso se ofrece primero. Con el juego abierto el boton
    no arranca nada."""
    v, _ = ventana
    _logs(monkeypatch, tmp_path, ats=True)
    bin_dir = _install(tmp_path, "ATS", "ats")
    tray_client.state.installs = [plugin_installer.describe_install("ats", bin_dir)]
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": [], "ets2": None})
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    monkeypatch.setattr(tray_client.state, "map_build", None)
    v.render_local_map()
    v.root.update()
    assert v.local_map_frame.winfo_ismapped()
    assert tray_client.T("local_map_build") not in _textos(v.local_map_body)

    tray_client.state.mounted_mods = {"ats": [str(tmp_path / "mod.scs")], "ets2": None}
    v.render_local_map()
    v.root.update()
    assert v.local_map_frame.winfo_ismapped()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_manual", game=tray_client.GAME_LABELS["ats"]) in textos
    assert tray_client.T("local_map_needed", game=tray_client.GAME_LABELS["ats"]) not in textos
    assert tray_client.T("local_map_build") in textos

    tray_client.state.offmap_games.add("ats")
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_needed", game=tray_client.GAME_LABELS["ats"]) in textos
    assert tray_client.T("local_map_manual", game=tray_client.GAME_LABELS["ats"]) not in textos
    assert tray_client.T("local_map_build") in textos

    arrancados = []
    monkeypatch.setattr(tray_client, "start_map_build", lambda g: arrancados.append(g))
    monkeypatch.setattr(tray_client.map_builder, "game_running", lambda: True)
    v.build_my_map("ats")
    assert arrancados == []
    assert tray_client.T("local_map_game_running") in _textos(v.local_map_body)

    monkeypatch.setattr(tray_client.map_builder, "game_running", lambda: False)
    monkeypatch.setattr(tray_client.map_builder, "free_memory_gb", lambda: 16.0)
    v.build_my_map("ats")
    assert arrancados == ["ats"]

    # Ya armado para esos mods: dice que esta listo y se puede armar de nuevo.
    tray_client.state.offmap_games.clear()
    tray_client.state.local_maps = {"ats": {"fingerprint": "f", "cities": 12, "built": "2026-10-21"}}
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_build") not in textos
    assert tray_client.T("local_map_rebuild") in textos
    assert any("12" in t for t in textos)


def test_un_mapa_armado_se_puede_armar_de_nuevo(ventana, monkeypatch, tmp_path):
    """Con los mismos mods el mapa queda para siempre y Setup no tenia boton: quien
    lo armo con una version que no leia uno de sus mods tocaba "Re-read mods" y no
    pasaba nada (Discord, 24-11). La pista va solo si es de otra version."""
    v, _ = ventana
    _logs(monkeypatch, tmp_path, ats=True)
    bin_dir = _install(tmp_path, "ATS", "ats")
    tray_client.state.installs = [plugin_installer.describe_install("ats", bin_dir)]
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": [str(tmp_path / "mod.scs")], "ets2": None})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    monkeypatch.setattr(tray_client.state, "map_build", None)
    pista = tray_client.T("local_map_rebuild_hint", version="1.5.45")
    mapa = {"fingerprint": "f", "cities": 12, "built": "2026-11-23T18:55:46", "clientVersion": "1.5.45"}
    monkeypatch.setattr(tray_client.state, "local_maps", {"ats": mapa})
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert pista in textos
    assert tray_client.T("local_map_rebuild") in textos

    arrancados = []
    monkeypatch.setattr(tray_client, "start_map_build", lambda g: arrancados.append(g))
    monkeypatch.setattr(tray_client.map_builder, "game_running", lambda: False)
    monkeypatch.setattr(tray_client.map_builder, "free_memory_gb", lambda: 16.0)
    boton = next(w for w in v.local_map_body.winfo_children()
                 if w.winfo_class() == "Button" and w.cget("text") == tray_client.T("local_map_rebuild"))
    boton.invoke()
    assert arrancados == ["ats"]

    # Armado otra vez, con esta version: la seccion se rehace aunque los mods (la
    # huella) sean los mismos, y ya no dice nada de la version.
    tray_client.state.local_maps = {"ats": {**mapa, "cities": 1300, "built": "2026-11-24T20:00:00",
                                            "clientVersion": tray_client.client_lib.CLIENT_VERSION}}
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert any("1300" in t for t in textos)
    assert not any("1.5.45" in t for t in textos)
    assert tray_client.T("local_map_rebuild") in textos

    # Mientras se arma, el paso y el boton de cancelar, no el de armar.
    monkeypatch.setattr(tray_client.state, "map_build", {"game": "ats", "step": "parser", "running": True})
    v.render_local_map()
    v.root.update()
    assert tray_client.T("local_map_rebuild") not in _textos(v.local_map_body)


def test_seguir_con_el_mapa_armado_aunque_cambien_los_mods(ventana, monkeypatch, tmp_path):
    """Discord 15-12 ("Build my map fails"): actualizar un mod que no toca el mapa
    cambiaba la huella y el mapa armado dejaba de usarse hasta armarlo de nuevo.
    Con la casilla de Setup se sigue con el ultimo, y Setup dice que es de otros
    mods; si la web ve el camion fuera de ese mapa, se ofrece armarlo de nuevo."""
    import json
    import local_server
    import map_builder
    v, guardados = ventana
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    _logs(monkeypatch, tmp_path, ats=True)
    bin_dir = _install(tmp_path, "ATS", "ats")
    tray_client.state.installs = [plugin_installer.describe_install("ats", bin_dir)]
    mod = tmp_path / "mod.scs"
    mod.write_bytes(b"uno")
    antes = os.stat(mod).st_mtime
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": [str(mod)], "ets2": None})
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    monkeypatch.setattr(tray_client.state, "map_build", None)
    monkeypatch.setattr(local_server, "local_map_dirs", {})
    fp = map_builder.fingerprint("ats", tray_client.game_dir_for("ats"), [str(mod)])
    mapa = tmp_path / "TruckDash" / "maps" / f"ats-{fp}"
    mapa.mkdir(parents=True)
    (mapa / "manifest.json").write_text(json.dumps({
        "format": map_builder.map_format("ats"), "fingerprint": fp, "cities": 12,
        "built": "2026-12-10T10:00:00"}))
    assert tray_client.refresh_local_maps()
    assert not tray_client.map_for_other_mods("ats")

    # El mod cambio: sin la casilla no hay mapa y se ofrece armarlo
    mod.write_bytes(b"dos, otra version")
    assert tray_client.refresh_local_maps()
    assert "ats" not in tray_client.state.local_maps
    v.render_local_map()
    v.root.update()
    assert tray_client.T("local_map_build") in _textos(v.local_map_body)
    casilla = next(w for w in _todos_los_hijos(v.local_map_body) if w.winfo_class() == "Checkbutton")
    assert casilla.cget("text") == tray_client.T("local_map_keep")
    casilla.invoke()
    v.root.update()
    assert guardados[map_builder.KEEP_SETTING] is True
    assert tray_client.map_for_other_mods("ats")
    assert local_server.local_map_dirs == {"ats": str(mapa)}
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_other_mods") in textos
    assert tray_client.T("local_map_rebuild") in textos
    assert tray_client.T("local_map_build") not in textos

    # La web ve el camion fuera de ese mapa: armarlo de nuevo, con el aviso
    assert not tray_client.needs_map_build("ats")
    tray_client.state.offmap_games.add("ats")
    assert tray_client.needs_map_build("ats")
    tray_client.state.offmap_games.clear()

    # Con los mods de antes vuelve a ser el suyo
    mod.write_bytes(b"uno")
    os.utime(mod, (antes, antes))
    assert tray_client.refresh_local_maps()
    assert not tray_client.map_for_other_mods("ats")
    mod.write_bytes(b"dos, otra version")

    # Sin la casilla, como antes
    tray_client.refresh_local_maps()
    v.render_local_map()
    v.root.update()
    casilla = next(w for w in _todos_los_hijos(v.local_map_body) if w.winfo_class() == "Checkbutton")
    casilla.invoke()
    v.root.update()
    assert guardados[map_builder.KEEP_SETTING] is False
    assert "ats" not in tray_client.state.local_maps
    assert tray_client.T("local_map_build") in _textos(v.local_map_body)


def test_seguir_con_el_mapa_esta_en_las_ocho_lenguas():
    import i18n
    ingles = i18n._STRINGS["en"]
    for lang, textos in i18n._STRINGS.items():
        for clave in ("local_map_keep", "local_map_other_mods"):
            assert textos.get(clave), (lang, clave)
            assert lang == "en" or textos[clave] != ingles[clave], (lang, clave)


def test_armar_de_nuevo_esta_en_las_ocho_lenguas():
    import i18n
    ingles = i18n._STRINGS["en"]
    for lang, textos in i18n._STRINGS.items():
        assert "{version}" in textos["local_map_rebuild_hint"], lang
        for clave in ("local_map_rebuild", "local_map_rebuild_hint"):
            assert textos.get(clave), (lang, clave)
            assert lang == "en" or textos[clave] != ingles[clave], (lang, clave)


def test_sin_mods_dice_donde_los_busco_y_se_pueden_releer(ventana, monkeypatch, tmp_path):
    """Discord 12-11 (jalihaag, 1.5.38): con ETS2 instalado y sin mods en el log
    la seccion no salia, y no habia como saber por que ni como hacer que el
    cliente volviera a leerlos. Sin juego ni mods sigue sin salir."""
    v, _ = ventana
    rutas = _logs(monkeypatch, tmp_path, ets2=True)
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ets2": [], "ats": None})
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    monkeypatch.setattr(tray_client.state, "offmap_places", {})
    monkeypatch.setattr(tray_client.state, "map_build", None)
    nombre = tray_client.GAME_LABELS["ets2"]

    tray_client.state.installs = []
    v.render_local_map()
    v.root.update()
    assert not v.local_map_frame.winfo_ismapped()

    bin_dir = _install(tmp_path, "ETS2", "ets2", exe="eurotrucks2.exe")
    tray_client.state.installs = [plugin_installer.describe_install("ets2", bin_dir)]
    v.render_local_map()
    v.root.update()
    assert v.local_map_frame.winfo_ismapped()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_no_mods", game=nombre, path=rutas["ets2"]) in textos
    assert tray_client.T("local_map_reread") in textos
    assert tray_client.T("local_map_build") not in textos
    # El de ATS no: no esta instalado ni tiene mods.
    assert not any(tray_client.GAME_LABELS["ats"] in t for t in textos)

    # Sin el game.log.txt lo dice distinto: puede estar en otra carpeta.
    os.remove(rutas["ets2"])
    tray_client.state.mounted_mods = {"ets2": None, "ats": None}
    v.render_local_map()
    v.root.update()
    assert tray_client.T("local_map_no_log", game=nombre, path=rutas["ets2"]) in _textos(v.local_map_body)

    # Volver a leer: va al log en el momento (sin los 10 s) y, con mods, ofrece armar.
    leidas = []
    def releer(force=False):
        leidas.append(force)
        tray_client.state.mounted_mods = {"ets2": [str(tmp_path / "mod.scs")], "ats": None}
        return True
    monkeypatch.setattr(tray_client, "refresh_map_mods", releer)
    v.reread_mods()
    v.root.update()
    assert leidas == [True]
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_build") in textos
    assert any(t.startswith(tray_client.T("local_map_reread_done", time="")[:6]) for t in textos)

    # Con mods y sin saber donde esta el juego: que lo agregue.
    tray_client.state.installs = []
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_no_game_dir", game=nombre) in textos
    assert tray_client.T("local_map_build") not in textos

    # Armando, no se ofrece releer (el armado ya tomo sus mods).
    tray_client.state.installs = [plugin_installer.describe_install("ets2", bin_dir)]
    tray_client.state.map_build = {"game": "ets2", "step": "parser", "error": None, "running": True}
    v.render_local_map()
    v.root.update()
    assert tray_client.T("local_map_reread") not in _textos(v.local_map_body)


def test_los_avisos_sin_mods_estan_en_todas_las_lenguas():
    for lang, textos in i18n._STRINGS.items():
        for clave in ("local_map_no_mods", "local_map_no_log"):
            assert "{game}" in textos[clave] and "{path}" in textos[clave], (lang, clave)
            # El texto nombra el boton tal como se ve.
            assert textos["local_map_reread"] in textos[clave], (lang, clave)
        assert "{time}" in textos["local_map_reread_done"], lang


def test_el_destino_fuera_del_mapa_ofrece_armarlo(ventana, monkeypatch, tmp_path):
    """Con el camion adentro del mapa la web solo ve que falta el destino
    (Kherson con el mapa de Grand Utopia, 07-11): el aviso de la bandeja y Setup
    lo dicen con el lugar, no con "tu camion salio del mapa"."""
    v, _ = ventana
    bin_dir = _install(tmp_path, "ETS2", "ets2")
    tray_client.state.installs = [plugin_installer.describe_install("ets2", bin_dir)]
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ets2": [str(tmp_path / "mod.scs")], "ats": None})
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    monkeypatch.setattr(tray_client.state, "offmap_places", {})
    monkeypatch.setattr(tray_client.state, "offmap_notified", set())
    monkeypatch.setattr(tray_client.state, "map_build", None)
    avisos = []
    monkeypatch.setattr(tray_client.state, "icon",
                        types.SimpleNamespace(notify=lambda texto, titulo: avisos.append(texto)))
    nombre = tray_client.GAME_LABELS["ets2"]

    tray_client.on_offmap_place("ets2", "Kherson")
    tray_client.on_offmap_place("ets2", "Kherson")  # el mismo destino no avisa de nuevo
    assert avisos == [tray_client.T("notify_local_map_place", place="Kherson")]
    assert tray_client.needs_map_build("ets2")
    v.render_local_map()
    v.root.update()
    textos = _textos(v.local_map_body)
    assert tray_client.T("local_map_needed_place", game=nombre, place="Kherson") in textos
    assert tray_client.T("local_map_build") in textos

    # Si ademas el camion salio del mapa, eso es lo que hay que decir
    tray_client.state.offmap_games.add("ets2")
    v.render_local_map()
    v.root.update()
    assert tray_client.T("local_map_needed", game=nombre) in _textos(v.local_map_body)


def test_el_destino_fuera_del_mapa_en_todas_las_lenguas():
    for lang, textos in i18n._STRINGS.items():
        assert "{place}" in textos["local_map_needed_place"] and "{game}" in textos["local_map_needed_place"], lang
        aviso = textos["notify_local_map_place"]
        assert "{place}" in aviso, lang
        # Lo que entra en un globo de la bandeja de Windows, con el lugar mas largo
        assert len(aviso.format(place="x" * client_lib.OFFMAP_PLACE_MAX)) < 256, lang


def _armado_que_falla(monkeypatch, tmp_path, armar):
    """start_map_build con build_map de mentira y los mapas en una carpeta
    temporal. Espera a que termine y devuelve state.map_build."""
    # Que la basura de Tk de otros tests no se junte en el hilo del armado, donde
    # tira "main thread is not in main loop"
    gc.collect()
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(tray_client.state, "map_build", None)
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": [str(tmp_path / "mod.scs")], "ets2": None})
    monkeypatch.setattr(tray_client, "game_dir_for", lambda game: str(tmp_path / "juego"))
    monkeypatch.setattr(tray_client, "refresh_local_maps", lambda: False)
    if armar:
        monkeypatch.setattr(tray_client.map_builder, "build_map", armar)
    assert tray_client.start_map_build("ats")
    limite = tray_client.time.monotonic() + 60
    while tray_client.state.map_build.get("running"):
        assert tray_client.time.monotonic() < limite
        tray_client.time.sleep(0.02)
    return tray_client.state.map_build


def _setup_con_el_error(v, monkeypatch, tmp_path):
    bin_dir = _install(tmp_path, "ATS", "ats")
    tray_client.state.installs = [plugin_installer.describe_install("ats", bin_dir)]
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client.state, "offmap_games", set())
    v.render_local_map()
    v.root.update()
    return _textos(v.local_map_body)


def test_setup_dice_que_el_armado_se_quedo_sin_memoria_con_node_de_verdad(ventana, monkeypatch, tmp_path):
    """De punta a punta: el boton de Setup no, pero si lo que arranca, un node
    que se queda sin heap, lo que queda en disco, el reporte y el texto."""
    node = tray_client.map_builder.shutil.which("node")
    if not node:
        pytest.skip("sin node")
    v, _ = ventana
    bin_ = tmp_path / "armador" / "bin"
    bin_.mkdir(parents=True)
    (bin_ / "parser.mjs").write_text("const a = [];\nfor (;;) a.push({ n: a.length, s: 'x'.repeat(8) + a.length });\n",
                                     encoding="utf-8")
    (bin_ / "generator.mjs").write_text("", encoding="utf-8")
    (bin_ / "tiles.mjs").write_text("", encoding="utf-8")
    monkeypatch.setenv("TRUCKDASH_MAP_BUILDER", str(tmp_path / "armador"))
    monkeypatch.setattr(tray_client.map_builder, "node_memory_mb", lambda total_gb: 32)
    armado = _armado_que_falla(monkeypatch, tmp_path, None)

    assert armado["step"] == "error" and armado["out_of_memory"] is True
    textos = _setup_con_el_error(v, monkeypatch, tmp_path)
    assert tray_client.T("local_map_out_of_memory") in textos
    assert tray_client.T("local_map_error", err=armado["error"]) not in textos
    # Se puede volver a armar
    assert tray_client.T("local_map_build") in textos
    # Lo intermedio no queda, y "Report a problem" tiene el error
    log = tray_client.map_builder.failed_build_log(armado)
    assert sorted(os.listdir(os.path.dirname(log))) == ["build.log", "mods.txt"]
    final = tray_client.map_builder.build_log_tail(log)
    assert "JavaScript heap out of memory" in final
    assert "builder limit 32 MB" in final


def test_el_grafo_sin_memoria_dice_lo_mismo(ventana, monkeypatch, tmp_path):
    """El paso del grafo corre en el cliente: ahi no es node el que avisa."""
    v, _ = ventana

    def armar(*args, **kwargs):
        raise MemoryError()

    armado = _armado_que_falla(monkeypatch, tmp_path, armar)
    assert armado["out_of_memory"] is True
    assert tray_client.T("local_map_out_of_memory") in _setup_con_el_error(v, monkeypatch, tmp_path)


def test_otro_error_del_armado_sigue_con_su_texto_y_limpia_lo_intermedio(ventana, monkeypatch, tmp_path):
    v, _ = ventana
    part = tmp_path / "TruckDash" / "maps" / "ats-abc.part"

    def armar(*args, **kwargs):
        (part / "parser").mkdir(parents=True)
        (part / "build.log").write_text("✖ Error: se corto\n", encoding="utf-8")
        raise RuntimeError("parser.mjs failed (exit 1)")

    armado = _armado_que_falla(monkeypatch, tmp_path, armar)
    assert armado["step"] == "error" and armado["out_of_memory"] is False
    textos = _setup_con_el_error(v, monkeypatch, tmp_path)
    assert tray_client.T("local_map_error", err="parser.mjs failed (exit 1)") in textos
    assert tray_client.T("local_map_out_of_memory") not in textos
    assert os.listdir(part) == ["build.log"]


def test_qr_del_celular_con_el_codigo_y_se_rehace_al_cambiarlo(ventana, monkeypatch):
    ventana, _ = ventana
    # El QR de Setup abre el tablero ya conectado (auditoria del 12-10). Con
    # el relay de siempre el link va sin ?backend=: mas corto, QR mas legible.
    monkeypatch.setattr(tray_client.state, "web_url", tray_client.DEFAULT_WEB_URL)
    monkeypatch.setattr(tray_client.state, "backend_url", tray_client.DEFAULT_BACKEND)
    monkeypatch.setattr(tray_client.state, "code", "ABCD2345")
    ventana.refresh_status()
    assert ventana._phone_qr_url == "https://trucksim-dash.com/app/?code=ABCD2345"
    assert ventana.phone_qr_label.cget("image")
    # "Codigo nuevo": el QR viejo ya no sirve
    monkeypatch.setattr(tray_client.state, "code", "WXYZ6789")
    ventana.refresh_status()
    assert ventana._phone_qr_url.endswith("?code=WXYZ6789")
    # Otro relay (desarrollo): el link lo lleva, si no la web se conectaria al de produccion
    monkeypatch.setattr(tray_client.state, "backend_url", "ws://localhost:8100")
    assert "backend=ws%3A%2F%2Flocalhost%3A8100" in tray_client.build_phone_url()
    monkeypatch.setattr(tray_client.state, "code", None)
    ventana.refresh_status()
    assert ventana._phone_qr_url is None and not ventana.phone_qr_label.cget("image")


def test_el_deslizador_de_tamano_sigue_al_overlay_estirado(ventana, monkeypatch):
    """Estirado en el modo Mover (esquina o rueda, Discord 13-10): se guarda
    y el deslizador de Setup lo sigue."""
    v, guardados = ventana
    if not hasattr(v, "overlay_size_var"):
        pytest.skip("el overlay solo se ofrece en Windows")
    monkeypatch.setattr(tray_client.state, "overlay_layout",
                        dict(tray_client.state.overlay_layout, size=100, opacity=90))
    v.refresh_status()
    assert v.overlay_size_var.get() == 100
    tray_client.state.overlay.al_redimensionar(145)
    v.refresh_status()
    assert v.overlay_size_var.get() == 145
    assert guardados.get("overlay_size") == 145


def test_el_atajo_se_elige_apretando_la_tecla(ventana, monkeypatch):
    """Discord 17-12: "bind it to one of the F keys like F11 rather than
    having to hold multiple keys". Se toca el boton y se aprieta la tecla."""
    v, guardados = ventana
    if not hasattr(v, "overlay_hotkey_button"):
        pytest.skip("el overlay solo se ofrece en Windows")
    ov = tray_client.overlay
    tecla_rapida = tray_client.state.overlay_tecla
    monkeypatch.setattr(tecla_rapida, "actual", "ctrl+shift+o")
    puestas = []
    monkeypatch.setattr(tecla_rapida, "poner", lambda c: puestas.append(c) or setattr(tecla_rapida, "actual", c))
    mods = {"ahora": 0}
    monkeypatch.setattr(ov, "modificadores_apretados", lambda: mods["ahora"])
    apretar = lambda vk: v.capture_hotkey(types.SimpleNamespace(keycode=vk))
    boton = lambda: v.overlay_hotkey_button.cget("text")
    pista = lambda: v.overlay_hotkey_hint.cget("text")
    # Sin tocar el boton las teclas siguen al boton (Espacio lo toca).
    assert apretar(0x7A) is None and puestas == []
    v.start_hotkey_capture()
    assert boton() == "..." and pista() == tray_client.T("hotkey_press")
    # Shift solo (o el de la derecha): falta la tecla, sin aviso de error.
    for vk in (0x10, 0xA1):
        assert apretar(vk) == "break" and v.capturando_tecla and pista() == tray_client.T("hotkey_press")
    # Una letra sola no (el chat de TruckersMP), y Tab no se puede usar.
    apretar(ord("O"))
    assert v.capturando_tecla and pista() == tray_client.T("hotkey_needs_mod")
    apretar(0x09)
    assert v.capturando_tecla and pista() == tray_client.T("hotkey_unsupported")
    apretar(0x7A)
    assert puestas == ["f11"] and guardados.get("overlay_hotkey") == "f11"
    assert not v.capturando_tecla and boton() == "F11" and pista() == ""
    # Con Ctrl y Shift abajo.
    v.start_hotkey_capture()
    mods["ahora"] = ov.MOD_CONTROL | ov.MOD_SHIFT
    apretar(ord("H"))
    assert puestas[-1] == "ctrl+shift+h" and boton() == "Ctrl+Shift+H"
    # Esc cancela sin cambiar nada; tocar el boton otra vez tambien.
    mods["ahora"] = 0
    v.start_hotkey_capture()
    apretar(0x1B)
    v.start_hotkey_capture()
    v.start_hotkey_capture()
    assert puestas[-1] == "ctrl+shift+h" and boton() == "Ctrl+Shift+H" and not v.capturando_tecla
    # Retroceso: ninguna.
    v.start_hotkey_capture()
    apretar(0x08)
    assert puestas[-1] == "" and guardados.get("overlay_hotkey") == ""
    assert boton() == tray_client.T("hotkey_none")

class _LanFalso:
    url = "http://192.168.1.50:27765/app/?local=1"
    error = None
    web_ready = True
    port_in_use = False
    en_la_red = False


def test_modo_lan_apagado_hasta_prenderlo_y_queda_guardado(ventana, monkeypatch):
    """Instalacion nueva: el modo LAN solo atiende a esta PC hasta tocar
    Prender, asi Windows no pregunta por el firewall a quien no usa el
    celular por WiFi (FioJon, 18-10)."""
    import i18n
    v, guardados = ventana
    monkeypatch.setattr(tray_client.state, "local", _LanFalso())
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", False)
    v.render_lan()
    assert v.lan_url_label.cget("text") == i18n.T("lan_off")
    assert v.lan_hint_label.cget("text") == i18n.T("lan_off_hint")
    assert v.lan_on_btn.winfo_manager() == "pack" and not v.copy_lan_btn.winfo_manager()
    assert not v.qr_label.cget("image")

    v.turn_on_lan()
    assert tray_client.state.lan_en_la_red is True
    assert guardados.get("lan_open") is True
    assert v.lan_url_label.cget("text") == _LanFalso.url
    assert v.lan_hint_label.cget("text") == i18n.T("lan_hint")
    assert v.copy_lan_btn.winfo_manager() == "pack" and not v.lan_on_btn.winfo_manager()
    assert v.qr_label.cget("image")
    assert v.lan_off_btn.winfo_manager() == "pack"

    # Y se puede volver atras, tambien quien lo tenia prendido de antes.
    v.turn_off_lan()
    assert tray_client.state.lan_en_la_red is False
    assert guardados.get("lan_open") is False
    assert v.lan_url_label.cget("text") == i18n.T("lan_off")
    assert v.lan_on_btn.winfo_manager() == "pack"
    assert not v.lan_off_btn.winfo_manager() and not v.copy_lan_btn.winfo_manager()


def test_modo_lan_con_la_copia_vieja_lo_dice(ventana, monkeypatch):
    """Discord 21-11: la PC no podia bajar la web desde el 16-11 y el celular
    seguia con esa copia sin que nada lo dijera. Con el modo LAN prendido,
    Setup dice por que y de cuando es la copia; se va cuando vuelve la red."""
    import i18n
    import local_server
    v, _ = ventana
    monkeypatch.setattr(tray_client.state, "local", _LanFalso())
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", True)
    vieja = {"error": "[SSL: WRONG_VERSION_NUMBER] wrong version number", "version": "20261116b",
             "fecha": "2026-11-16"}
    monkeypatch.setattr(local_server, "copia_vieja", vieja)
    v.render_lan()
    assert v.lan_copy_label.winfo_manager() == "pack"
    assert v.lan_copy_label.cget("text") == i18n.T("lan_copy_old", err=vieja["error"], date="2026-11-16")
    # Apagado no hace falta: ningun celular la esta abriendo
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", False)
    v.render_lan()
    assert not v.lan_copy_label.winfo_manager()
    # Vuelve la red (refresh_status lo nota solo, sin otro cambio)
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", True)
    v.render_lan()
    assert v.lan_copy_label.winfo_manager() == "pack"
    monkeypatch.setattr(local_server, "copia_vieja", None)
    v.refresh_status()
    assert not v.lan_copy_label.winfo_manager()


def test_modo_lan_apagado_con_el_puerto_tomado_lo_dice(ventana, monkeypatch):
    """Issue #4: si ni en esta PC pudo escuchar, Setup dice el puerto ocupado
    y no solo "apagado"."""
    import i18n
    import local_server
    v, _ = ventana

    class Ocupado(_LanFalso):
        error = "[WinError 10048] puerto en uso"
        port_in_use = True
    monkeypatch.setattr(tray_client.state, "local", Ocupado())
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", False)
    v.render_lan()
    esperado = i18n.T("lan_unavailable", reason=i18n.T("lan_port_busy", port=local_server.HTTP_PORT))
    assert v.lan_url_label.cget("text") == esperado


def test_sin_contestar_setup_pregunta_si_seguir_el_gps_del_juego(ventana, monkeypatch):
    """Con Setup abierto la pregunta suelta espera (hay_que_preguntar), y quien
    arma el mapa lo deja abierto toda la sesion (log del 20-12): Setup la
    muestra arriba, y contestarla la guarda y la saca."""
    v, guardados = ventana
    monkeypatch.setattr(tray_client.state, "leer_partidas", None)
    assert v.saves_box is not None and v.saves_box.winfo_exists()
    v.saves_yes_btn.invoke()
    assert guardados.get("read_saves") is True
    assert tray_client.state.leer_partidas is True
    assert v.saves_var.get() is True
    assert v.saves_box is None


def test_la_casilla_de_opciones_tambien_contesta_la_pregunta(ventana, monkeypatch):
    v, guardados = ventana
    monkeypatch.setattr(tray_client.state, "leer_partidas", None)
    assert v.saves_box is not None
    v.saves_var.set(False)
    v.toggle_read_saves()
    assert guardados.get("read_saves") is False
    assert v.saves_box is None


def test_contestada_setup_no_pregunta(monkeypatch, raiz):
    monkeypatch.setattr(tk, "Tk", lambda: tk.Toplevel(raiz))
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: {"read_saves": False})
    monkeypatch.setattr(plugin_installer, "find_game_installs", lambda: [])
    v = tray_client.SetupWindow()
    try:
        assert v.saves_box is None
        assert v.saves_var.get() is False
    finally:
        v.root.destroy()


def test_elegir_la_carpeta_de_datos_del_juego(ventana, monkeypatch, tmp_path):
    """Discord 26-12: con la carpeta del juego en otro disco Setup decia que no
    encontraba el log y no habia donde cambiarlo."""
    v, guardados = ventana
    cl = tray_client.client_lib
    docs, otra = tmp_path / "Docs", tmp_path / "D"
    monkeypatch.setattr(cl, "documents_folder", lambda: str(docs))
    monkeypatch.setattr(cl, "carpetas_elegidas", {})
    monkeypatch.setattr(tray_client, "refresh_map_mods", lambda force=False: True)
    for clave, valor in (("mounted_mods", {"ets2": None, "ats": None}), ("local_maps", {}), ("offmap_games", set()),
                         ("offmap_places", {}), ("map_build", None)):
        monkeypatch.setattr(tray_client.state, clave, valor)
    bin_dir = _install(tmp_path, "ETS2", "ets2", exe="eurotrucks2.exe")
    tray_client.state.installs = [plugin_installer.describe_install("ets2", bin_dir)]
    v.render_local_map()
    assert tray_client.local_map_row("ets2") == "no_log"
    assert tray_client.T("data_dir_choose") in _textos(v.local_map_body)

    elegir = lambda ruta: monkeypatch.setattr(tray_client.filedialog, "askdirectory", lambda **kw: str(ruta))
    elegir(tmp_path / "ets2")
    v.choose_data_dir()
    assert tray_client.CLAVE_CARPETAS_DE_DATOS not in guardados
    assert tray_client.T("data_dir_invalid") in _textos(v.local_map_body)

    log = otra / "Euro Truck Simulator 2" / "game.log.txt"
    log.parent.mkdir(parents=True)
    log.write_text("")
    elegir(log.parent)
    v.choose_data_dir()
    assert guardados[tray_client.CLAVE_CARPETAS_DE_DATOS] == {"ets2": str(otra)}
    assert tray_client.game_log_path("ets2") == str(log)
    assert tray_client.local_map_row("ets2") == "no_mods"
    assert any(str(log) in t for t in _textos(v.local_map_body))

    # Al arrancar se lee de los ajustes; uno roto no rompe nada.
    cl.carpetas_elegidas.clear()
    tray_client.cargar_carpetas_de_datos()
    assert cl.carpetas_elegidas == {"ets2": str(otra)}
    tray_client.guardar_carpetas_de_datos({"ets2": str(docs)})
    assert cl.carpetas_elegidas == {}
    guardados[tray_client.CLAVE_CARPETAS_DE_DATOS] = ["x"]
    tray_client.cargar_carpetas_de_datos()
    assert cl.carpetas_elegidas == {}


def test_los_textos_de_la_carpeta_de_datos_en_todas_las_lenguas():
    for lang, textos in i18n._STRINGS.items():
        assert textos["data_dir_choose"].rstrip("…") in textos["local_map_no_log"], lang
        assert "{game}" in textos["data_dir_done"] and "{path}" in textos["data_dir_done"], lang
        assert textos["data_dir_title"] and textos["data_dir_invalid"], lang
