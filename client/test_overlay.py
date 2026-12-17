"""Overlay en el juego: que se dibuja y donde. La ventana en si (Win32) no se
prueba aca; esto es lo que decide su contenido."""

import pytest

import overlay


def tele(**kw):
    base = {"game": "ets2", "speedKmh": 87.6, "speedLimitKmh": 80.0, "paused": False,
            "routeDistanceKm": 0}
    base.update(kw)
    return base


def nav(**kw):
    base = {"turn": "↱ Turn right in 400 m", "next": "Next city: Calais", "remaining": "123 km",
            "arrival": "14:32", "remainingLabel": "Remaining", "arrivalLabel": "Arrival", "imperial": False}
    base.update(kw)
    return overlay.limpiar_nav(base)


def test_sin_telemetria_o_en_pausa_no_se_ve():
    assert overlay.contenido(None, 0, None, 0, 100) is None
    assert overlay.contenido(tele(), 90, None, 0, 100) is None  # vieja
    assert overlay.contenido(tele(paused=True), 100, None, 0, 100) is None


def test_velocidad_limite_y_exceso():
    d = overlay.contenido(tele(), 100, None, 0, 100)
    assert (d["speed"], d["unit"], d["limit"]) == ("88", "km/h", "80")
    assert d["over"] is True  # 88 > 80 + 2
    d = overlay.contenido(tele(speedKmh=81.9), 100, None, 0, 100)
    assert d["over"] is False
    d = overlay.contenido(tele(speedLimitKmh=0), 100, None, 0, 100)
    assert d["limit"] == "" and d["over"] is False


def test_marcha_atras_no_da_negativo():
    assert overlay.contenido(tele(speedKmh=-12.0), 100, None, 0, 100)["speed"] == "12"


def test_ats_va_en_millas_salvo_que_la_web_diga_otra_cosa():
    d = overlay.contenido(tele(game="ats", speedKmh=104.6, speedLimitKmh=104.6), 100, None, 0, 100)
    assert (d["speed"], d["unit"], d["limit"]) == ("65", "mph", "65")
    d = overlay.contenido(tele(game="ats"), 100, nav(imperial=False), 99, 100)
    assert d["unit"] == "km/h"
    # La eleccion de la web vale aunque el giro ya este viejo.
    d = overlay.contenido(tele(game="ets2"), 100, nav(imperial=True), 0, 100)
    assert d["unit"] == "mph" and d["turn"] == ""


def test_giro_de_la_web_mientras_esta_fresco():
    d = overlay.contenido(tele(), 100, nav(), 97, 100)
    assert d["turn"].startswith("↱") and d["next"] == "Next city: Calais"
    assert (d["remaining"], d["arrival"]) == ("123 km", "14:32")
    viejo = overlay.contenido(tele(), 100, nav(), 100 - overlay.NAV_FRESH_SECONDS - 1, 100)
    assert viejo["turn"] == "" and viejo["arrival"] == ""


def test_sin_web_lo_que_falta_sale_del_gps_del_juego():
    d = overlay.contenido(tele(routeDistanceKm=152.4), 100, None, 0, 100, etiqueta_falta="Falta")
    assert (d["remaining"], d["arrival"], d["remainingLabel"]) == ("152 km", "", "Falta")
    d = overlay.contenido(tele(routeDistanceKm=8.04, game="ats"), 100, None, 0, 100)
    assert d["remaining"] == "5.0 mi"


def test_solo_se_muestra_lo_elegido():
    d = overlay.contenido(tele(), 100, nav(), 99, 100, items=("speed",))
    assert d["speed"] == "88" and d["limit"] == "80"
    assert d["turn"] == d["next"] == d["remaining"] == d["arrival"] == d["game_arrival"] == ""
    d = overlay.contenido(tele(), 100, nav(), 99, 100, items=("turn", "arrival"))
    assert d["speed"] == d["limit"] == "" and d["over"] is False and d["turn"] and d["arrival"] == "14:32"
    # Solo el giro y la web no manda: no queda un recuadro vacio.
    assert overlay.contenido(tele(), 100, None, 0, 100, items=("turn",)) is None
    assert overlay.contenido(tele(), 100, nav(), 99, 100, items=()) is None


def test_llegada_en_el_reloj_del_juego():
    # Miercoles 21:30 de juego y faltan 2 h 15 de juego por el GPS del juego.
    ahora = 2 * 1440 + 21 * 60 + 30
    d = overlay.contenido(tele(gameTimeMinutes=ahora, routeTimeSeconds=135 * 60), 100, None, 0, 100,
                          etiqueta_juego="Llegada (juego)")
    assert (d["game_arrival"], d["gameArrivalLabel"]) == ("23:45", "Llegada (juego)")
    d = overlay.contenido(tele(gameTimeMinutes=ahora, routeTimeSeconds=4 * 3600), 100, None, 0, 100)
    assert d["game_arrival"] == "01:30 +1d"
    assert overlay.contenido(tele(gameTimeMinutes=ahora, routeTimeSeconds=0), 100, None, 0, 100)["game_arrival"] == ""
    # En 12 h si el tablero lo eligio (como su llegada real), aunque ya no mande
    for nav_ts in (99, 0):
        d = overlay.contenido(tele(gameTimeMinutes=ahora, routeTimeSeconds=4 * 3600), 100,
                              nav(clock12=True), nav_ts, 100)
        assert d["game_arrival"] == "1:30 AM +1d"
    d = overlay.contenido(tele(gameTimeMinutes=ahora, routeTimeSeconds=135 * 60), 100, nav(clock12=True), 99, 100)
    assert d["game_arrival"] == "11:45 PM"
    # Un tablero viejo no lo manda: 24 h; y un valor raro no cuenta
    assert overlay.limpiar_nav({})["clock12"] is False
    assert overlay.limpiar_nav({"clock12": "si"})["clock12"] is False
    assert overlay.formato_hora(0, 5, True) == "12:05 AM" and overlay.formato_hora(12, 0, True) == "12:00 PM"
    # Las etiquetas van en el idioma del tablero, aunque ya no mande; las del
    # cliente (idioma de Windows) solo si nunca hubo tablero.
    web = nav(arrivalLabel="Arrival (real)", gameArrivalLabel="Arrival (game)", remainingLabel="Left")
    for nav_ts in (99, 0):
        d = overlay.contenido(tele(), 100, web, nav_ts, 100, etiqueta_llega="Llegada (real)",
                              etiqueta_juego="Llegada (juego)", etiqueta_falta="Falta")
        assert (d["arrivalLabel"], d["gameArrivalLabel"], d["remainingLabel"]) == (
            "Arrival (real)", "Arrival (game)", "Left")
    d = overlay.contenido(tele(), 100, None, 0, 100, etiqueta_llega="Llegada (real)", etiqueta_juego="Llegada (juego)")
    assert (d["arrivalLabel"], d["gameArrivalLabel"]) == ("Llegada (real)", "Llegada (juego)")


def test_lo_que_llega_de_la_web_se_limpia():
    n = overlay.limpiar_nav({"turn": 5, "next": "x" * 500, "imperial": "si", "remaining": None})
    assert n["turn"] == "" and len(n["next"]) == 160 and n["imperial"] is None and n["remaining"] == ""


def test_posicion_en_cada_esquina():
    rect = (0, 0, 1920, 1080)
    assert overlay.posicion(rect, 400, 100, "top_left", 24) == (24, 24)
    assert overlay.posicion(rect, 400, 100, "top_center", 24) == (760, 24)
    assert overlay.posicion(rect, 400, 100, "top_right", 24) == (1496, 24)
    assert overlay.posicion(rect, 400, 100, "bottom_left", 24) == (24, 956)
    assert overlay.posicion(rect, 400, 100, "bottom_right", 24) == (1496, 956)
    # Juego en ventana en un segundo monitor.
    assert overlay.posicion((1920, 100, 3200, 820), 400, 100, "top_right", 24) == (2776, 124)


def test_ajustes_por_defecto_y_validados(monkeypatch):
    import win_integration
    monkeypatch.setattr(win_integration, "overlay_supported", lambda: True)
    monkeypatch.setattr(win_integration, "load_settings", lambda: {})
    assert win_integration.overlay_settings() == {"enabled": False, "corner": "top_center", "size": 100,
                                                  "opacity": 90, "items": overlay.ITEMS_POR_DEFECTO,
                                                  "hotkey": "ctrl+shift+o", "pos": None, "screen": None}
    # El tamano de antes era una letra: se pasa a su por ciento.
    monkeypatch.setattr(win_integration, "load_settings",
                        lambda: {"overlay": True, "overlay_corner": "middle", "overlay_size": "l",
                                 "overlay_items": ["arrival", "inventado", "speed"], "overlay_hotkey": ""})
    assert win_integration.overlay_settings() == {"enabled": True, "corner": "top_center", "size": 130,
                                                  "opacity": 90, "items": ("speed", "arrival"),
                                                  "hotkey": "", "pos": None, "screen": None}
    monkeypatch.setattr(win_integration, "load_settings",
                        lambda: {"overlay_size": 155, "overlay_opacity": 45})
    ajustes = win_integration.overlay_settings()
    assert (ajustes["size"], ajustes["opacity"]) == (155, 45)
    monkeypatch.setattr(win_integration, "load_settings", lambda: {"overlay_hotkey": "ctrl+del"})
    assert win_integration.overlay_settings()["hotkey"] == "ctrl+shift+o"
    # Cualquier tecla que se pueda usar queda; una letra sola no.
    for guardada, queda in (("f11", "f11"), ("ctrl+delete", "ctrl+delete"), ("o", "ctrl+shift+o"), (7, "ctrl+shift+o")):
        monkeypatch.setattr(win_integration, "load_settings", lambda g=guardada: {"overlay_hotkey": g})
        assert win_integration.overlay_settings()["hotkey"] == queda
    # Arrastrado a mano: "custom" con su proporcion; sin una proporcion que
    # sirva, vuelve a la de siempre.
    monkeypatch.setattr(win_integration, "load_settings",
                        lambda: {"overlay_corner": "custom", "overlay_pos": [0.7, 0.05]})
    ajustes = win_integration.overlay_settings()
    assert (ajustes["corner"], ajustes["pos"]) == ("custom", (0.7, 0.05))
    monkeypatch.setattr(win_integration, "load_settings",
                        lambda: {"overlay_corner": "custom", "overlay_pos": [3, "x"]})
    ajustes = win_integration.overlay_settings()
    assert (ajustes["corner"], ajustes["pos"]) == ("top_center", None)
    # Fuera del juego: pixeles de la pantalla, enteros (a la izquierda del
    # monitor principal son negativos). La proporcion de antes queda guardada.
    monkeypatch.setattr(win_integration, "load_settings",
                        lambda: {"overlay_corner": "screen", "overlay_screen": [-1500, 40],
                                 "overlay_pos": [0.7, 0.05]})
    ajustes = win_integration.overlay_settings()
    assert (ajustes["corner"], ajustes["screen"], ajustes["pos"]) == ("screen", (-1500, 40), (0.7, 0.05))
    for malo in ([2400.5, 100], [2400], ["x", 1], [True, 3], [10 ** 6, 0], None):
        monkeypatch.setattr(win_integration, "load_settings",
                            lambda m=malo: {"overlay_corner": "screen", "overlay_screen": m})
        ajustes = win_integration.overlay_settings()
        assert (ajustes["corner"], ajustes["screen"]) == ("top_center", None), malo
    monkeypatch.setattr(win_integration, "overlay_supported", lambda: False)
    assert win_integration.overlay_settings()["enabled"] is False


def test_textos_en_los_ocho_idiomas():
    import i18n
    claves = ["overlay_option", "overlay_position", "overlay_size", "overlay_opacity", "menu_overlay",
              "overlay_remaining", "overlay_arrival", "overlay_arrival_game", "overlay_show",
              "overlay_hotkey", "hotkey_none", "sec_overlay", "overlay_hint", "pos_custom",
              "overlay_move", "overlay_move_done", "overlay_move_hint", "overlay_compass", "pos_screen",
              "hotkey_press", "hotkey_needs_mod", "hotkey_unsupported"]
    claves += [f"pos_{c}" for c in overlay.CORNERS]
    claves += [f"item_{k}" for k in overlay.ITEMS]
    for lang, textos in i18n._STRINGS.items():
        faltan = [k for k in claves if not textos.get(k)]
        assert not faltan, (lang, faltan)


def test_nav_hud_llega_al_overlay():
    import asyncio
    import client
    recibido = []
    client.on_nav_hud = recibido.append
    try:
        asyncio.run(client.handle_control_message('{"type": "nav_hud", "turn": "x"}', {}, None))
    finally:
        client.on_nav_hud = None
    assert recibido == [{"type": "nav_hud", "turn": "x"}]


def test_las_teclas_rapidas():
    assert overlay.tecla("ctrl+shift+o") == (overlay.MOD_CONTROL | overlay.MOD_SHIFT, ord("O"))
    assert overlay.tecla("alt+shift+o") == (overlay.MOD_ALT | overlay.MOD_SHIFT, ord("O"))
    assert overlay.tecla(overlay.DEFAULT_HOTKEY)
    assert overlay.tecla("") is None and overlay.tecla("ctrl+") is None and overlay.tecla(None) is None
    assert overlay.tecla("win+o") is None and overlay.tecla("ctrl+ctrl+o") is None
    assert overlay.tecla("ctrl+ñ") is None and overlay.tecla("f25") is None
    # Discord 17-12: una tecla F sola. Las F, Pausa y Bloq Despl van solas;
    # las que escriben o mueven el cursor del chat, con un modificador.
    assert overlay.tecla("f11") == (0, 0x7A)
    assert overlay.tecla("ctrl+f10") == (overlay.MOD_CONTROL, 0x79)
    assert overlay.tecla("F24") == (0, 0x87) and overlay.tecla("pause") == (0, 0x13)
    assert overlay.tecla("o") is None and overlay.tecla("5") is None
    assert overlay.tecla("num5") is None and overlay.tecla("pageup") is None
    assert overlay.tecla("alt+num5") == (overlay.MOD_ALT, 0x65)
    assert overlay.tecla("shift+pageup") == (overlay.MOD_SHIFT, 0x21)
    assert overlay.nombre_tecla("ctrl+shift+o") == "Ctrl+Shift+O"
    assert overlay.nombre_tecla("f11") == "F11"
    assert overlay.nombre_tecla("ctrl+pageup") == "Ctrl+Page Up"
    assert overlay.nombre_tecla("alt+num5") == "Alt+Num 5"


def test_la_tecla_apretada_en_setup():
    """De la tecla virtual y los modificadores que ve Setup a lo que se
    guarda, y de vuelta a lo que mira TeclaRapida."""
    C, A, S = overlay.MOD_CONTROL, overlay.MOD_ALT, overlay.MOD_SHIFT
    assert overlay.combinacion_de(0x7A, 0) == "f11"
    assert overlay.combinacion_de(ord("O"), C | S) == "ctrl+shift+o"
    assert overlay.combinacion_de(ord("O"), S | C | A) == "ctrl+alt+shift+o"
    assert overlay.combinacion_de(ord("O"), 0) is None       # letra sola
    assert overlay.combinacion_de(ord("7"), A) == "alt+7"
    assert overlay.combinacion_de(0x65, C) == "ctrl+num5"
    assert overlay.combinacion_de(0x09, C) is None            # Tab
    assert overlay.combinacion_de(0xBA, C) is None            # una tecla de signo
    for vk in list(range(0x70, 0x88)) + [0x13, 0x91]:
        for mods in (0, C, A | S):
            combinacion = overlay.combinacion_de(vk, mods)
            assert overlay.tecla(combinacion) == (mods, vk)
    for vk in list(range(0x30, 0x3A)) + list(range(0x41, 0x5B)) + list(range(0x60, 0x6A)) + [0x21, 0x22, 0x23, 0x24, 0x2D, 0x2E]:
        assert overlay.combinacion_de(vk, 0) is None
        assert overlay.tecla(overlay.combinacion_de(vk, A)) == (A, vk)
    # Lo que se ignora mientras se espera no es una tecla que se pueda usar.
    assert all(overlay.combinacion_de(vk, C) is None for vk in overlay.VK_SOLO_MODIFICADOR)


def test_apagar_no_destruye_la_ventana():
    """Prender de nuevo (con la tecla, con el juego al frente) no puede crear
    otra ventana: crearla le saca el foco al juego."""
    ov = overlay.Overlay(overlay.OverlayData(), lambda: None, lambda: None)
    arrancados = []
    ov._correr = lambda: arrancados.append(1)
    ov.set_enabled(True)
    ov._hilo.join(1)
    ov._hilo = type("Vivo", (), {"is_alive": lambda self: True})()
    ov.set_enabled(False)
    assert ov.enabled is False
    ov.set_enabled(True)
    assert ov.enabled is True and arrancados == [1]


def test_la_combinacion_tiene_que_ser_exacta():
    mods, vk = overlay.tecla("ctrl+shift+o")
    CTRL, ALT, SHIFT = 0x11, 0x12, 0x10
    def con(*teclas):
        return lambda v: v in teclas
    assert overlay.combinacion_apretada(mods, vk, con(CTRL, SHIFT, vk))
    assert not overlay.combinacion_apretada(mods, vk, con(CTRL, vk))            # falta Shift
    assert not overlay.combinacion_apretada(mods, vk, con(CTRL, SHIFT, ALT, vk))  # Alt de mas
    assert not overlay.combinacion_apretada(mods, vk, con(CTRL, SHIFT))         # falta la O


def test_posicion_arrastrada():
    rect = (100, 50, 2020, 1130)   # juego de 1920 x 1080 corrido
    fx, fy = overlay.relativa_de(rect, 1300, 80)
    assert overlay.posicion(rect, 400, 100, overlay.CUSTOM, 24, (fx, fy)) == (1300, 80)
    # Con otra resolucion queda en el mismo lugar relativo.
    x, y = overlay.posicion((0, 0, 1280, 720), 300, 80, overlay.CUSTOM, 16, (fx, fy))
    assert abs(x - 1200 / 1920 * 1280) <= 1 and abs(y - 30 / 1080 * 720) <= 1
    # Nunca afuera del juego, aunque el recuadro haya crecido.
    assert overlay.posicion(rect, 400, 100, overlay.CUSTOM, 24, (0.99, 0.99)) == (1620, 1030)
    # Arrastrado afuera: se guarda pegado al borde.
    assert overlay.relativa_de(rect, -500, 5000) == (0.0, 1.0)


# El juego a pantalla completa en el monitor principal y otro a la derecha,
# un poco mas arriba (como en la PC del maintainer).
MONITORES = [(0, 0, 1920, 1080), (1920, -139, 3840, 1141)]


def test_soltado_fuera_del_juego_queda_en_el_otro_monitor():
    """Discord 17-12: "if you drag it onto the second screen it just snaps
    back to the game screen"."""
    juego = MONITORES[0]
    # Con el centro en el juego, la proporcion de siempre.
    assert overlay.lugar_al_soltar(juego, (1300, 80, 1700, 180), MONITORES) == {
        "corner": overlay.CUSTOM, "pos": overlay.relativa_de(juego, 1300, 80)}
    # Medio afuera, con el centro adentro: sigue siendo del juego.
    assert overlay.lugar_al_soltar(juego, (1700, 80, 2100, 180), MONITORES)["corner"] == overlay.CUSTOM
    # En el otro monitor: su lugar en la pantalla.
    assert overlay.lugar_al_soltar(juego, (2400, 100, 2800, 200), MONITORES) == {
        "corner": overlay.SCREEN, "screen": (2400, 100)}
    # Con el centro en el otro monitor y un pedazo afuera: entero adentro.
    assert overlay.lugar_al_soltar(juego, (1800, -100, 2200, 100), MONITORES) == {
        "corner": overlay.SCREEN, "screen": (1920, -100)}
    assert overlay.lugar_al_soltar(juego, (3600, 1000, 4000, 1100), MONITORES) == {
        "corner": overlay.SCREEN, "screen": (3440, 1000)}
    # El juego en ventana: al lado de la ventana, en el mismo monitor, tambien.
    ventana_juego = (400, 200, 1680, 920)
    assert overlay.lugar_al_soltar(ventana_juego, (20, 500, 320, 560), MONITORES) == {
        "corner": overlay.SCREEN, "screen": (20, 500)}
    # Con el centro fuera de todo monitor (arriba del principal, donde el
    # otro empieza mas alto), al juego como antes.
    assert overlay.lugar_al_soltar(juego, (1800, -300, 2200, -100), MONITORES)["corner"] == overlay.CUSTOM


def test_en_el_otro_monitor_se_queda_adentro():
    assert overlay.monitor_de((2400, 100), MONITORES) == MONITORES[1]
    assert overlay.monitor_de((-10, 100), MONITORES) is None      # ese monitor ya no esta
    assert overlay.monitor_de(None, MONITORES) is None
    # Crecio (mas cosas, mas grande): se corre para seguir entero adentro.
    assert overlay.en_monitor(MONITORES[1], (3600, 1000), 400, 200) == (3440, 941)
    assert overlay.en_monitor(MONITORES[1], (2400, 100), 400, 200) == (2400, 100)
    # Mas grande que el monitor: pegado arriba a la izquierda.
    assert overlay.en_monitor(MONITORES[1], (2400, 100), 2500, 2000) == (1920, -139)


def test_el_ejemplo_del_modo_mover_respeta_lo_elegido():
    d = overlay.ejemplo(("speed", "game_arrival"), ("F", "R", "J"))
    assert d["speed"] and d["game_arrival"] and not d["turn"] and not d["remaining"] and not d["arrival"]
    assert not d["cruise"] and not d["gear"]
    assert d["gameArrivalLabel"] == "J"
    d = overlay.ejemplo(("cruise", "gear"), ("F", "R", "J"))
    assert d["cruise"] and d["gear"] and not d["speed"]
    # Con nada elegido igual se ve algo para poder ubicarlo.
    assert overlay.ejemplo((), ("F", "R", "J"))["speed"]


def test_el_idioma_del_cliente_se_elige():
    import i18n
    antes = i18n.LANG
    try:
        assert i18n.set_language("de") == "de" and i18n.T("overlay_move") == "Verschieben"
        assert i18n.set_language("auto") == i18n.detect_language()
        assert i18n.set_language("xx") == i18n.detect_language()
        assert set(i18n.LANGUAGE_NAMES) == set(i18n._STRINGS)
        for lang, textos in i18n._STRINGS.items():
            assert textos.get("language") and textos.get("language_auto"), lang
    finally:
        i18n.LANG = antes


def test_la_tecla_solo_cuenta_con_el_juego_al_frente(monkeypatch):
    """Ctrl+Shift+O tambien abre los favoritos de Chrome y Edge."""
    import tray_client
    import window_compat
    llamadas = []
    monkeypatch.setattr(tray_client, "set_overlay", llamadas.append)
    monkeypatch.setattr(window_compat, "game_window_in_front", lambda: None)
    tray_client.tecla_del_overlay()
    assert llamadas == []
    monkeypatch.setattr(window_compat, "game_window_in_front", lambda: 1234)
    tray_client.tecla_del_overlay()
    assert llamadas == [not tray_client.state.overlay.enabled]


def test_sin_tablero_con_ruta_avisa_de_donde_sale_el_giro():
    # Discord: "do I need to have the browser open to display the in game HUD?"
    aviso = "Turns come from the dashboard"
    d = overlay.contenido(tele(routeDistanceKm=42), 100, None, 0, 100, aviso_giro=aviso)
    assert (d["turn"], d["hint"]) == ("", aviso)
    # con el tablero mandando, el giro de verdad y sin aviso
    d = overlay.contenido(tele(routeDistanceKm=42), 100, nav(), 99, 100, aviso_giro=aviso)
    assert d["turn"] and d["hint"] == ""
    # sin ruta en el juego no hay giro que extranar
    assert overlay.contenido(tele(), 100, None, 0, 100, aviso_giro=aviso)["hint"] == ""
    # con el giro destildado tampoco
    d = overlay.contenido(tele(routeDistanceKm=42), 100, None, 0, 100, aviso_giro=aviso,
                          items=("speed",))
    assert d["hint"] == ""
    # solo el giro elegido y sin tablero: se ve el aviso en vez de nada
    d = overlay.contenido(tele(routeDistanceKm=42), 100, None, 0, 100, aviso_giro=aviso,
                          items=("turn",))
    assert d is not None and d["hint"] == aviso


def test_con_dos_tableros_se_queda_con_uno(monkeypatch):
    # Discord: "the in game overlay kept bouncing the distance remaining around"
    ahora = [1000.0]
    monkeypatch.setattr(overlay.time, "time", lambda: ahora[0])
    data = overlay.OverlayData()
    data.navegacion({"remaining": "1,234 mi", "src": "pc"})
    ahora[0] += 1
    data.navegacion({"remaining": "1,986 km", "src": "celu"})
    assert data.foto()[2]["remaining"] == "1,234 mi"
    ahora[0] += 1
    data.navegacion({"remaining": "1,233 mi", "src": "pc"})
    assert data.foto()[2]["remaining"] == "1,233 mi"
    # la PC deja de mandar: pasado el tiempo de frescura, toma el otro
    ahora[0] += overlay.NAV_FRESH_SECONDS + 1
    data.navegacion({"remaining": "1,980 km", "src": "celu"})
    assert data.foto()[2]["remaining"] == "1,980 km"
    # una pestana de antes del deploy (sin src) no le saca el lugar
    ahora[0] += 1
    data.navegacion({"remaining": "5 km"})
    assert data.foto()[2]["remaining"] == "1,980 km"
    # el que manda se queda sin ruta y el otro tiene: se pasa al que tiene
    ahora[0] += 1
    data.navegacion({"remaining": "", "turn": "", "src": "celu"})
    ahora[0] += 1
    data.navegacion({"remaining": "1,230 mi", "src": "pc"})
    assert data.foto()[2]["remaining"] == "1,230 mi"
    # pero uno sin ruta no le saca el lugar al que tiene
    ahora[0] += 1
    data.navegacion({"remaining": "", "src": "celu"})
    assert data.foto()[2]["remaining"] == "1,230 mi"


def test_solo_webs_viejas_sin_src_se_aceptan_como_antes(monkeypatch):
    ahora = [1000.0]
    monkeypatch.setattr(overlay.time, "time", lambda: ahora[0])
    data = overlay.OverlayData()
    data.navegacion({"remaining": "10 km"})
    ahora[0] += 1
    data.navegacion({"remaining": "9 km"})
    assert data.foto()[2]["remaining"] == "9 km"


def test_crucero_solo_puesto_y_elegido():
    # Discord (13-10): "Cruise Control Speed (like the obs overlay)".
    puesto = tele(cruiseControl=True, cruiseControlSpeedKmh=80.0)
    assert overlay.contenido(puesto, 100, None, 0, 100)["cruise"] == "80"
    # en millas como la velocidad
    ats = tele(game="ats", cruiseControl=True, cruiseControlSpeedKmh=104.6)
    assert overlay.contenido(ats, 100, None, 0, 100)["cruise"] == "65"
    # sacado, o con la velocidad fijada en 0, no se muestra
    assert overlay.contenido(tele(cruiseControl=False, cruiseControlSpeedKmh=80.0), 100, None, 0, 100)["cruise"] == ""
    assert overlay.contenido(tele(cruiseControl=True, cruiseControlSpeedKmh=0), 100, None, 0, 100)["cruise"] == ""
    # destildado tampoco
    d = overlay.contenido(puesto, 100, None, 0, 100, items=("speed",))
    assert d["cruise"] == "" and d["speed"] == "88"
    # solo el crucero elegido y sin crucero puesto: no queda un recuadro vacio
    assert overlay.contenido(tele(), 100, None, 0, 100, items=("cruise",)) is None
    assert overlay.contenido(puesto, 100, None, 0, 100, items=("cruise",))["cruise"] == "80"


def test_marcha_como_el_tablero():
    # Discord (13-10, Tarah): "Gear Indicator".
    assert [overlay.formato_marcha(g) for g in (0, None, 1, 12, -1, -2, 3.0)] == ["N", "N", "1", "12", "R", "R2", "3"]
    assert overlay.formato_marcha(True) == overlay.formato_marcha(float("nan")) == overlay.formato_marcha("5") == "N"
    assert overlay.contenido(tele(gear=7), 100, None, 0, 100)["gear"] == "7"
    assert overlay.contenido(tele(gear=7), 100, None, 0, 100, items=("speed",))["gear"] == ""
    # la marcha sola alcanza para que se vea
    assert overlay.contenido(tele(gear=0), 100, None, 0, 100, items=("gear",))["gear"] == "N"


def test_tamano_y_opacidad_validados():
    # Discord (13-10): "Opacity slider" y "Resizable windows".
    assert [overlay.tamano_valido(v) for v in ("s", "m", "l", "xl")] == [80, 100, 130, 100]
    assert [overlay.tamano_valido(v) for v in (10, 500, 137, 152.4)] == [50, 200, 135, 150]
    for malo in (None, True, float("nan"), float("inf"), [100]):
        assert overlay.tamano_valido(malo) == overlay.DEFAULT_SIZE
        assert overlay.opacidad_valida(malo) == overlay.DEFAULT_OPACITY
    assert [overlay.opacidad_valida(v) for v in (0, 101, 47, 100)] == [30, 100, 45, 100]
    # los valores por defecto caen justo en un paso del deslizador
    assert overlay.tamano_valido(overlay.DEFAULT_SIZE) == overlay.DEFAULT_SIZE
    assert overlay.opacidad_valida(overlay.DEFAULT_OPACITY) == overlay.DEFAULT_OPACITY


def test_cambiar_el_overlay_guarda_solo_lo_tocado(monkeypatch):
    import tray_client
    import win_integration
    guardado = []
    monkeypatch.setattr(win_integration, "save_overlay_settings", lambda **kw: guardado.append(kw))
    monkeypatch.setattr(tray_client.state, "overlay_layout",
                        {"corner": "top_center", "size": 100, "items": overlay.ITEMS, "pos": None, "opacity": 90})
    # el deslizador en movimiento: se aplica y no va al disco
    tray_client.set_overlay_layout(guardar=False, size=150)
    assert tray_client.state.overlay_layout["size"] == 150 and guardado == []
    # al soltarlo se guarda solo eso
    tray_client.set_overlay_layout(opacity=60)
    assert guardado == [{"opacity": 60}]
    assert tray_client.state.overlay_layout["size"] == 150
    # arrastrado en el modo Mover
    tray_client.set_overlay_layout(corner=overlay.CUSTOM, pos=[0.1, 0.2])
    assert tray_client.state.overlay_layout["pos"] == (0.1, 0.2)
    assert guardado[-1] == {"corner": "custom", "pos": (0.1, 0.2)}
    # soltado en otro monitor: lo que manda la ventana al soltar
    tray_client.state.overlay.al_mover({"corner": overlay.SCREEN, "screen": [2400, 100]})
    assert tray_client.state.overlay_layout["screen"] == (2400, 100)
    assert tray_client.state.overlay_layout["pos"] == (0.1, 0.2)
    assert guardado[-1] == {"corner": "screen", "screen": (2400, 100)}
    # None deja lo que habia y no se guarda
    tray_client.set_overlay_layout(size=None, items=["gear"])
    assert tray_client.state.overlay_layout["size"] == 150 and guardado[-1] == {"items": ("gear",)}


def test_carriles_del_giro_solo_validos_y_con_el_giro():
    B = overlay.CARRIL_BITS
    rec = {"count": 3, "mask": 0b110, "turn": B["right"], "arrows": [B["straight"], B["straight"] | B["right"], B["right"], 0]}
    n = nav(lanes=rec)
    assert n["lanes"] == {"count": 3, "mask": 6, "turn": B["right"], "arrows": [4, 20, 16]}
    # Llega por el relay: cualquier cosa rara es "sin carriles"
    for malo in (None, "x", [1, 2], {**rec, "count": 1}, {**rec, "count": 9}, {**rec, "mask": "6"},
                 {**rec, "arrows": [1, 2]}, {**rec, "arrows": [1, 2, "<b>"]}, {**rec, "turn": True}, {**rec, "count": 2.0}):
        assert nav(lanes=malo)["lanes"] is None, malo
    d = overlay.contenido(tele(), 100, n, 99, 100)
    assert d["lanes"] == [
        {"dirs": ["straight"], "on": False, "giro": "right"},
        {"dirs": ["straight", "right"], "on": True, "giro": "right"},
        {"dirs": ["right"], "on": True, "giro": "right"},
    ]
    # Van con el giro: sin el giro elegido, o con el tablero callado, no
    assert overlay.contenido(tele(), 100, n, 99, 100, items=("speed",))["lanes"] is None
    assert overlay.contenido(tele(), 100, n, 100 - overlay.NAV_FRESH_SECONDS - 1, 100)["lanes"] is None
    # Un tablero viejo no los manda
    assert overlay.contenido(tele(), 100, nav(), 99, 100)["lanes"] is None
    # Todas las direcciones tienen su dibujo
    assert set(overlay.CARRIL_FORMAS) == set(overlay.CARRIL_ORDEN)
    # En el ejemplo del modo Mover estan, salvo sin el giro
    assert overlay.ejemplo(overlay.ITEMS, ("F", "R", "J"))["lanes"]
    assert overlay.ejemplo(("speed",), ("F", "R", "J"))["lanes"] is None


def test_semaforos_y_pasos_a_nivel_con_el_giro():
    # navHudSignals de la web: la clase y el texto ya en el idioma del tablero
    lista = [{"kind": "light", "meters": 180, "text": "Traffic light in 200 m"},
             {"kind": "rail", "meters": 2400, "text": "Level crossing in 2.5 km"}]
    n = nav(signals=lista)
    assert n["signals"] == [{"kind": "light", "text": "Traffic light in 200 m"},
                            {"kind": "rail", "text": "Level crossing in 2.5 km"}]
    # Llega por el relay: una clase que no se sabe dibujar, sin texto o de mas, no
    raros = [{"kind": "stop", "text": "x"}, {"kind": "light", "text": 5}, {"kind": "light", "text": "  "}, "light",
             {"kind": "light", "text": "a"}, {"kind": "rail", "text": "b"}, {"kind": "light", "text": "c"}]
    assert [s["text"] for s in nav(signals=raros)["signals"]] == ["a", "b"]
    for malo in (None, "x", {"kind": "light", "text": "a"}, [], [{"kind": "x", "text": "a"}]):
        assert nav(signals=malo)["signals"] is None, malo
    assert len(nav(signals=[{"kind": "light", "text": "x" * 200}])["signals"][0]["text"]) == 40
    d = overlay.contenido(tele(), 100, n, 99, 100)
    assert d["signals"] == n["signals"]
    # Van con el giro, como los carriles
    assert overlay.contenido(tele(), 100, n, 99, 100, items=("speed",))["signals"] is None
    assert overlay.contenido(tele(), 100, n, 100 - overlay.NAV_FRESH_SECONDS - 1, 100)["signals"] is None
    assert overlay.contenido(tele(), 100, nav(signals=lista, turn=""), 99, 100)["signals"] is None
    # Un tablero viejo no los manda
    assert overlay.contenido(tele(), 100, nav(), 99, 100)["signals"] is None
    assert overlay.ejemplo(overlay.ITEMS, ("F", "R", "J"))["signals"]
    assert overlay.ejemplo(("speed",), ("F", "R", "J"))["signals"] is None


def test_el_overlay_dibuja_los_semaforos_abajo_del_giro():
    """Con Tk de verdad (en CI, Windows y Linux con xvfb): el texto y los iconos
    estan, y el recuadro se agranda para que entren."""
    tk = pytest.importorskip("tkinter")
    try:
        root = tk.Tk()
    except tk.TclError:
        pytest.skip("sin pantalla")
    try:
        # La ventana sin su __init__ (Win32): dibujar solo usa el canvas
        ov = object.__new__(overlay._Ventana)
        ov.root, ov.canvas, ov.parpadeo, ov.clics = root, tk.Canvas(root), False, False
        lista = [{"kind": "light", "meters": 180, "text": "Traffic light in 200 m"},
                 {"kind": "rail", "meters": 2400, "text": "Level crossing in 2.5 km"}]
        sin = overlay.contenido(tele(), 100, nav(), 99, 100)
        con = overlay.contenido(tele(), 100, nav(signals=lista), 99, 100)
        ancho_sin, alto_sin = ov.dibujar(sin, 1.0)
        ancho, alto = ov.dibujar(con, 1.0)
        textos = [ov.canvas.itemcget(i, "text") for i in ov.canvas.find_all() if ov.canvas.type(i) == "text"]
        assert "Traffic light in 200 m" in textos and "Level crossing in 2.5 km" in textos
        assert alto > alto_sin and ancho >= ancho_sin
        # Las tres luces del semaforo
        luces = {ov.canvas.itemcget(i, "fill") for i in ov.canvas.find_all() if ov.canvas.type(i) == "oval"}
        assert {"#ef4444", "#f59e0b", "#22c55e"} <= luces
        # Todo adentro del recuadro
        assert all(ov.canvas.bbox(i)[2] <= ancho for i in ov.canvas.find_all())
    finally:
        root.destroy()


def test_barra_de_paradas_combustible_y_descanso():
    # Idea del usuario (09-10): donde conviene cargar y donde dormir, en la ruta.
    # 500 km de ruta del juego a 80 km/h; combustible para 300 km; 4 h de juego hasta descansar.
    t = tele(routeDistanceKm=500, routeTimeSeconds=500 / 80 * 3600, fuelRangeKm=300, restStopMinutes=240)
    barra = overlay.barra_paradas(t, 500)
    # El ultimo cuarto antes de cada punto: 225-300 km y 240-320 km
    assert barra == {"fuel": (0.45, 0.6), "rest": (0.48, 0.64)}
    # Si se llega sin parar, sin tramo
    assert overlay.barra_paradas(tele(fuelRangeKm=800, restStopMinutes=900), 500) == {"fuel": None, "rest": None}
    # Hay que parar ya: un tramo chiquito al principio, que se vea
    assert overlay.barra_paradas(tele(fuelRangeKm=0, restStopMinutes=1), 500) == {"fuel": (0.0, 0.02), "rest": (0.0, 0.02)}
    # Con la fatiga apagada el juego manda 0 o mas de un dia: sin descanso en
    # la barra, como en la web y el panel (decia "parar ya")
    assert overlay.barra_paradas(tele(restStopMinutes=0), 500)["rest"] is None
    assert overlay.barra_paradas(tele(restStopMinutes=24 * 60 * 3), 500)["rest"] is None
    # Tramo corto: al menos 20 km antes
    assert overlay.barra_paradas(tele(fuelRangeKm=40, restStopMinutes=None), 500)["fuel"] == (0.04, 0.08)
    # Sin ruta del juego, 70 km/h; y la velocidad media entre 40 y 100
    assert overlay.barra_paradas(tele(restStopMinutes=60), 500)["rest"] == (0.1, 0.14)
    assert overlay.barra_paradas(tele(restStopMinutes=60, routeDistanceKm=500, routeTimeSeconds=60), 500)["rest"] == (0.15, 0.2)
    # Sin ruta, sin barra; datos raros no rompen
    assert overlay.barra_paradas(t, 0) is None and overlay.barra_paradas(t, None) is None
    assert overlay.barra_paradas(tele(fuelRangeKm="x", restStopMinutes=float("nan")), 500) == {"fuel": None, "rest": None}


def test_barra_de_paradas_en_el_overlay():
    t = tele(routeDistanceKm=500, routeTimeSeconds=500 / 80 * 3600, fuelRangeKm=300, restStopMinutes=240)
    # Solo si se elige
    assert overlay.contenido(t, 100, None, 0, 100, items=("speed",))["stops"] is None
    d = overlay.contenido(t, 100, None, 0, 100)
    assert d["stops"]["fuel"] == (0.45, 0.6)
    # Sola alcanza para que se vea
    assert overlay.contenido(t, 100, None, 0, 100, items=("stops",))["stops"]
    # Con el tablero mandando, lo que falta es el de su ruta (con waypoints)
    n = overlay.limpiar_nav({"remainingKm": 1000, "turn": "x"})
    assert overlay.contenido(t, 100, n, 99, 100)["stops"]["fuel"] == (0.225, 0.3)
    # Un tablero callado ya no cuenta
    assert overlay.contenido(t, 100, n, 0, 100)["stops"]["fuel"] == (0.45, 0.6)
    for malo in ("12", -1, float("nan"), True):
        assert overlay.limpiar_nav({"remainingKm": malo})["remainingKm"] is None
    assert overlay.ejemplo(overlay.ITEMS, ("F", "R", "J"))["stops"]
    assert overlay.ejemplo(("speed",), ("F", "R", "J"))["stops"] is None


CERCANAS = [{"kind": "g", "label": "Fuel station", "dist": "12 km"}, {"kind": "p", "label": "Rest area", "dist": "34 km"}]


def test_paradas_cercanas_en_el_overlay():
    t = tele()
    n = overlay.limpiar_nav({"turn": "x", "near": CERCANAS})
    # La que el tablero manda, tal cual
    assert overlay.contenido(t, 100, n, 99, 100)["near_stops"] == CERCANAS
    # Solo si se elige
    assert overlay.contenido(t, 100, n, 99, 100, items=("speed",))["near_stops"] is None
    # Sola alcanza para que se vea, aunque no haya ruta ni giro
    solo = overlay.limpiar_nav({"near": CERCANAS})
    assert overlay.contenido(t, 100, solo, 99, 100, items=("near_stops",))["near_stops"] == CERCANAS
    # Un tablero callado ya no cuenta: el numero cambia 0,5 km por segundo
    assert overlay.contenido(t, 100, n, 90, 100)["near_stops"] is None
    assert overlay.contenido(t, 100, solo, 90, 100, items=("near_stops",)) is None
    # Una web de antes no la manda
    assert overlay.contenido(t, 100, overlay.limpiar_nav({"turn": "x"}), 99, 100)["near_stops"] is None
    assert overlay.contenido(t, 100, None, 0, 100)["near_stops"] is None


def test_paradas_cercanas_se_limpian():
    assert overlay.paradas_cercanas(CERCANAS) == CERCANAS
    for malo in (None, "12 km", 3, {"kind": "g"}, []):
        assert overlay.paradas_cercanas(malo) is None
    # Sin distancia o de un tipo que no se conoce, esa no va
    assert overlay.paradas_cercanas([{"kind": "x", "dist": "1 km"}, {"kind": "p", "dist": 5}, "z"]) is None
    assert overlay.paradas_cercanas([{"kind": "x", "dist": "1 km"}, CERCANAS[1]]) == [CERCANAS[1]]
    # Sin nombre sigue sirviendo y los textos se recortan
    largo = overlay.paradas_cercanas([{"kind": "g", "label": "x" * 99, "dist": "1" * 99}])[0]
    assert len(largo["label"]) == 32 and len(largo["dist"]) == 16
    assert overlay.paradas_cercanas([{"kind": "g", "dist": "1 km"}]) == [{"kind": "g", "label": "", "dist": "1 km"}]
    # Nunca mas que una por tipo
    assert len(overlay.paradas_cercanas(CERCANAS * 3)) == 2


def test_el_ejemplo_del_modo_mover_trae_las_paradas_cercanas():
    assert len(overlay.ejemplo(overlay.ITEMS, ("F", "R", "J"))["near_stops"]) == 2
    assert overlay.ejemplo(("speed",), ("F", "R", "J"))["near_stops"] is None


# Rumbo y numero de ruta (Discord, 12-11)

# Sobre el meridiano central de ATS la grilla del juego apunta al norte real
EN_IOWA = {"x": 7245, "z": -14697}


def test_rumbo_sin_tablero_y_ruta_del_tablero():
    t = tele(game="ats", heading=316.0, position=EN_IOWA)
    items = overlay.ITEMS
    d = overlay.contenido(t, 100.0, None, 0.0, 100.5, items=items)
    # El rumbo sale de la telemetria aunque no haya tablero; la ruta no
    assert d["heading"] == "NW" and d["road"] == ""
    n = nav(road="I-80", headingNames=["N", "NE", "E", "SE", "S", "SO", "O", "NO"])
    d = overlay.contenido(t, 100.0, n, 100.0, 100.5, items=items)
    assert d["heading"] == "NO" and d["road"] == "I-80"
    # El tablero se callo: la ruta se va (puede ser vieja), el rumbo queda y
    # con los nombres del tablero
    d = overlay.contenido(t, 119.5, n, 100.0, 120.0, items=items)
    assert d["heading"] == "NO" and d["road"] == ""
    # Sin tablero nunca, los del idioma del cliente
    d = overlay.contenido(t, 100.0, None, 0.0, 100.5, items=items, rumbos="K,KD,D,GD,G,GB,B,KB")
    assert d["heading"] == "KB"


def test_rumbo_y_ruta_solo_si_se_eligen_y_apagados_por_defecto():
    t = tele(game="ats", heading=90.0, position=EN_IOWA)
    n = nav(road="I-80")
    d = overlay.contenido(t, 100.0, n, 100.0, 100.5, items=overlay.ITEMS_POR_DEFECTO)
    assert d["heading"] == "" and d["road"] == ""
    assert "heading" not in overlay.ITEMS_POR_DEFECTO and "road" not in overlay.ITEMS_POR_DEFECTO
    assert set(overlay.ITEMS_POR_DEFECTO) | {"heading", "road"} == set(overlay.ITEMS)
    # Solo el rumbo elegido alcanza para que se vea el overlay
    d = overlay.contenido(t, 100.0, None, 0.0, 100.5, items=("heading",))
    assert d is not None and d["heading"] == "E" and not d["speed"]
    # Sin rumbo en la telemetria (cliente sin rotationX) y nada mas: no se ve
    assert overlay.contenido(tele(game="ats", heading=None, position=EN_IOWA), 100.0, None, 0.0, 100.5,
                             items=("heading",)) is None


def test_ruta_y_puntos_del_tablero_se_limpian():
    n = overlay.limpiar_nav({"road": "  I-80 Bus extra largo de mas  ", "headingNames": ["N"] * 7})
    assert n["road"] == "I-80 Bus extra l" and n["headingNames"] is None
    assert overlay.limpiar_nav({"road": 80, "headingNames": "N,NE,E,SE,S,SW,W,NW"})["road"] == ""
    assert overlay.limpiar_nav({"headingNames": ["N", "", "E", "SE", "S", "SW", "W", "NW"]})["headingNames"] is None
    assert overlay.limpiar_nav({"headingNames": ["N", 1, "E", "SE", "S", "SW", "W", "NW"]})["headingNames"] is None
    assert overlay.limpiar_nav({})["road"] == "" and overlay.limpiar_nav({})["headingNames"] is None
    # Un texto que no son 8 puntos (otra traduccion rota): los de siempre
    t = tele(game="ats", heading=180.0, position=EN_IOWA)
    assert overlay.contenido(t, 100.0, None, 0.0, 100.5, items=("heading",), rumbos="S,N")["heading"] == "S"


def test_el_ejemplo_del_modo_mover_trae_rumbo_y_ruta_si_se_eligen():
    d = overlay.ejemplo(("speed", "heading", "road"), ("F", "R", "J"))
    assert d["heading"] and d["road"]
    d = overlay.ejemplo(("speed",), ("F", "R", "J"))
    assert d["heading"] == "" and d["road"] == ""

