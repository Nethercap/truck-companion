"""Tests de las funciones puras de client.py (sin tocar el SDK/websocket real)."""

import inspect
import os
import pathlib
import sys
import tempfile
import threading

import pytest

import client
import i18n
import keys_compat
import win_integration
import window_compat


def test_http_base_url_converts_ws_schemes():
    assert client.http_base_url("wss://foo.up.railway.app") == "https://foo.up.railway.app"
    assert client.http_base_url("ws://localhost:8123") == "http://localhost:8123"


def test_is_newer_version_numeric_not_lexicographic():
    assert client.is_newer_version("1.2.10", "1.2.9") is True
    assert client.is_newer_version("1.2.9", "1.2.10") is False
    assert client.is_newer_version("1.0.1", "1.0.1") is False
    assert client.is_newer_version("2.0.0", "1.9.9") is True


def test_build_payload_converts_speed_from_ms_to_kmh():
    raw = {"speed": 27.78, "speedLimit": 22.22, "game": 2}
    payload = client.build_payload(raw)
    assert payload["speedKmh"] == round(27.78 * 3.6, 1)
    assert payload["speedLimitKmh"] == round(22.22 * 3.6, 1)
    assert payload["game"] == "ats"


def test_build_payload_manda_la_marca_del_vehiculo():
    """La web distingue auto de camion por la marca (ver isDrivingCar)."""
    assert client.build_payload({"game": 2, "truckBrandId": "ford"})["truckBrandId"] == "ford"
    assert client.build_payload({"game": 2, "truckBrandId": ""})["truckBrandId"] is None


def test_build_payload_maps_game_enum():
    assert client.build_payload({"game": 0})["game"] is None
    assert client.build_payload({"game": 1})["game"] == "ets2"
    assert client.build_payload({"game": 2})["game"] == "ats"


def test_build_payload_fuel_avg_consumption_scaled_to_per_100km():
    # el SDK reporta litros/km; se multiplica por 100 para litros/100km.
    payload = client.build_payload({"fuelAvgConsumption": 0.35})
    assert payload["fuelAvgConsumption"] == 35.0


def test_build_payload_fuel_avg_consumption_none_when_zero():
    payload = client.build_payload({"fuelAvgConsumption": 0})
    assert payload["fuelAvgConsumption"] is None


def test_build_payload_handles_missing_fields_gracefully():
    payload = client.build_payload({})
    assert payload["speedKmh"] == 0
    assert payload["cargo"] is None
    assert payload["position"] == {"x": None, "y": None, "z": None}


def test_build_payload_job_deadline_seconds_from_game_minutes():
    payload = client.build_payload({"time_abs": 1000, "time_abs_delivery": 1090})
    assert payload["jobDeadlineSeconds"] == 90 * 60


def test_build_payload_reloj_del_convoy():
    # fuera del convoy el offset es 0
    assert client.build_payload({"time_abs": 1000})["gameTimeMinutes"] == 1000
    assert client.build_payload({"time_abs": 1000, "multiplayerTimeOffset": 0})["gameTimeMinutes"] == 1000
    # en el convoy, el reloj del servidor; el plugin escribe un s32 en un
    # campo de 64 bits, asi que un offset negativo llega como 2^32 - n
    assert client.build_payload({"time_abs": 1000, "multiplayerTimeOffset": 300})["gameTimeMinutes"] == 1300
    assert client.build_payload({"time_abs": 1000, "multiplayerTimeOffset": 2**32 - 120})["gameTimeMinutes"] == 880
    assert client.build_payload({"time_abs": 1000, "multiplayerTimeOffset": -120})["gameTimeMinutes"] == 880
    assert client.build_payload({})["gameTimeMinutes"] is None
    # el plazo del trabajo sigue en el reloj de la economia local, como sus dos puntas
    payload = client.build_payload({"time_abs": 1000, "time_abs_delivery": 1090, "multiplayerTimeOffset": 300})
    assert payload["jobDeadlineSeconds"] == 90 * 60


def test_build_payload_job_deadline_none_without_active_job():
    payload = client.build_payload({"time_abs": 1000, "time_abs_delivery": 0})
    assert payload["jobDeadlineSeconds"] is None
    payload = client.build_payload({})
    assert payload["jobDeadlineSeconds"] is None


def test_build_payload_includes_control_states_for_command_highlighting():
    payload = client.build_payload({
        "engineEnabled": True, "parkBrake": True, "differentialLock": False,
        "liftAxleIndicator": True, "trailer": [{"attached": True}],
    })
    assert payload["engineEnabled"] is True
    assert payload["parkingBrake"] is True
    assert payload["differentialLock"] is False
    assert payload["liftAxle"] is True
    assert payload["trailerAttached"] is True


def test_build_payload_trailer_attached_false_when_no_trailer_data():
    assert client.build_payload({})["trailerAttached"] is False
    assert client.build_payload({"trailer": []})["trailerAttached"] is False


@pytest.fixture(autouse=True)
def _sin_botones_por_el_sdk(monkeypatch):
    # Con el juego abierto en esta PC, un test de la botonera le apretaria los
    # botones de verdad. Los del SDK estan en test_entrada_sdk.py.
    monkeypatch.setattr(client.botones_sdk, "abrir", lambda: None)


def test_send_game_command_ignored_when_no_key_assigned(monkeypatch):
    called = []
    monkeypatch.setattr(client, "find_game_window", lambda: None)
    monkeypatch.setattr(client.keys_compat, "press", lambda key: called.append(key))
    assert client.send_game_command("toggle_differential_lock", client.DEFAULT_KEYBINDS) == "no_key"
    assert called == []


def test_send_game_command_ignored_when_game_window_not_found(monkeypatch):
    monkeypatch.setattr(client, "find_game_window", lambda: None)
    called = []
    monkeypatch.setattr(client.keys_compat, "press", lambda key: called.append(key))
    client.send_game_command("toggle_hazards", client.DEFAULT_KEYBINDS)
    assert called == []


def test_send_game_command_presses_key_and_focuses_window(monkeypatch):
    monkeypatch.setattr(client, "find_game_window", lambda: 12345)
    focused = []
    monkeypatch.setattr(client, "bring_window_to_foreground", lambda hwnd: focused.append(hwnd))
    pressed = []
    monkeypatch.setattr(client.keys_compat, "press", lambda key: pressed.append(key))
    client.send_game_command("toggle_hazards", client.DEFAULT_KEYBINDS)
    assert focused == [12345]
    assert pressed == ["z"]


def test_save_and_load_keybinds_roundtrip(tmp_path, monkeypatch):
    fake_path = str(tmp_path / "keybinds.json")
    monkeypatch.setattr(client, "keybinds_path", lambda: fake_path)
    # Sin esto, load_keybinds() detecta el controls.sii real de la maquina
    # que corre el test (si el juego esta instalado) y pisa lo que guardamos.
    monkeypatch.setattr(client, "detect_keybinds_from_controls_sii", lambda: {})
    client.save_keybinds({**client.DEFAULT_KEYBINDS, "toggle_hazards": "x"})
    loaded = client.load_keybinds()
    assert loaded["toggle_hazards"] == "x"
    assert loaded["toggle_engine"] == "e"  # el resto se mantiene


class _FakeWs:
    def __init__(self, messages):
        self._messages = list(messages)
        self.sent = []

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self._messages:
            raise StopAsyncIteration
        return self._messages.pop(0)

    async def send(self, text):
        self.sent.append(text)


def test_receive_commands_replies_to_get_keybinds(monkeypatch):
    import asyncio
    monkeypatch.setattr(client, "detect_keybinds_from_controls_sii", lambda: {})
    ws = _FakeWs([client.json.dumps({"type": "get_keybinds"})])
    keybinds = dict(client.DEFAULT_KEYBINDS)
    asyncio.run(client.receive_commands(ws, keybinds))
    assert len(ws.sent) == 1
    reply = client.json.loads(ws.sent[0])
    assert reply["type"] == "keybinds"
    assert reply["data"]["toggle_hazards"] == "z"


def test_receive_commands_applies_and_persists_set_keybinds(tmp_path, monkeypatch):
    import asyncio
    fake_path = str(tmp_path / "keybinds.json")
    monkeypatch.setattr(client, "keybinds_path", lambda: fake_path)
    monkeypatch.setattr(client, "detect_keybinds_from_controls_sii", lambda: {})
    ws = _FakeWs([client.json.dumps({"type": "set_keybinds", "data": {"toggle_hazards": "x", "unknown_action": "q"}})])
    keybinds = dict(client.DEFAULT_KEYBINDS)
    asyncio.run(client.receive_commands(ws, keybinds))
    assert keybinds["toggle_hazards"] == "x"
    assert "unknown_action" not in keybinds  # se ignoran acciones desconocidas
    assert client.load_keybinds()["toggle_hazards"] == "x"  # quedo persistido


_SAMPLE_CONTROLS_SII = r"""SiiNunit
{
input_config : _nameless.1 {
 config_lines[0]: "device keyboard `di8.keyboard`"
 config_lines[1]: "mix beacon `unbound?0 || long_press(joy.b3?0) | semantical.beacon?0`"
 config_lines[2]: "mix liftaxle `keyboard.u?0 || long_press(joy.b4?0) | semantical.liftaxle?0`"
 config_lines[3]: "mix parkingbrake `keyboard.space?0 || short_press(joy.b4?0) | semantical.parkingbrake?0`"
 config_lines[4]: "mix engine `keyboard.e?0 | joy.b24?0 | semantical.engine?0`"
 config_lines[5]: "mix attach `keyboard.t?0 || long_press(joy.pov1_left?0) | semantical.attach?0`"
 config_lines[6]: "mix camcycle `keyboard.key9?0 || long_press(joy.pov1_up?0) | semantical.camcycle?0`"
 config_lines[7]: "mix diflock `keyboard.v?0 | semantical.diflock?0`"
 config_lines[8]: "mix wipers `keyboard.p?0 || short_press(joy.b3?0) | semantical.wipers?0`"
 config_lines[9]: "mix cruiectrl `keyboard.c?0 || short_press(joy.b2?0) | semantical.cruiectrl?0`"
 config_lines[10]: "mix light `keyboard.l?0 || short_press(joy.pov1_down?0) | semantical.light?0`"
 config_lines[11]: "mix flasher4way `keyboard.f?0 || long_press(joy.b2?0) | semantical.flasher4way?0`"
 config_lines[12]: "mix infotainment `keyboard.o?0 | semantical.infotainment?0`"
}
}
"""


def test_parse_controls_sii_extracts_keyboard_binding_per_action():
    result = client.parse_controls_sii(_SAMPLE_CONTROLS_SII)
    assert result["engine"] == "e"
    assert result["parkingbrake"] == "space"
    assert result["camcycle"] == "9"  # "key9" -> "9"
    assert result["flasher4way"] == "f"
    assert result["beacon"] is None  # solo bind de joystick (unbound en teclado)


def test_detect_keybinds_from_controls_sii_maps_to_our_action_names(tmp_path, monkeypatch):
    sii_file = tmp_path / "controls.sii"
    sii_file.write_text(_SAMPLE_CONTROLS_SII, encoding="utf-8")
    monkeypatch.setattr(client, "find_controls_sii_files", lambda: [str(sii_file)])
    detected = client.detect_keybinds_from_controls_sii()
    assert detected["toggle_engine"] == "e"
    assert detected["toggle_parking_brake"] == "space"
    assert detected["cycle_camera"] == "9"
    assert detected["toggle_hazards"] == "f"
    assert detected["toggle_infotainment"] == "o"
    assert detected["toggle_wipers"] == "p"
    assert detected["toggle_beacon"] is None


def test_una_accion_sin_tecla_en_el_juego_no_usa_la_de_fabrica():
    """La de fabrica de Beacon es "o", que en un juego sin tecla para la baliza
    es el infotainment: el boton apretaba otra cosa."""
    del_juego = {"toggle_beacon": None, "toggle_hazards": "f", "toggle_lift_axle": None}
    fabrica = dict(client.DEFAULT_KEYBINDS)
    teclas = client.con_las_del_juego(fabrica, del_juego)
    assert teclas["toggle_beacon"] is None
    assert teclas["toggle_hazards"] == "f"
    assert teclas["toggle_lift_axle"] is None
    assert teclas["toggle_engine"] == "e"  # de esa el juego no dijo nada
    assert fabrica == client.DEFAULT_KEYBINDS  # no toca el que le pasan
    # La que pusieron en Remap si: puede ser de algo que no es el juego.
    assert client.con_las_del_juego({"toggle_beacon": "x"}, del_juego)["toggle_beacon"] == "x"
    # Sin controls.sii, las de fabrica.
    assert client.con_las_del_juego(fabrica, {}) == fabrica


def test_load_keybinds_saca_la_de_fabrica_que_quedo_guardada(tmp_path, monkeypatch):
    """keybinds.json se crea con las de fabrica la primera vez: los que ya lo
    tienen traen la "o" guardada."""
    fake_path = tmp_path / "keybinds.json"
    monkeypatch.setattr(client, "keybinds_path", lambda: str(fake_path))
    monkeypatch.setattr(client, "detect_keybinds_from_controls_sii", lambda: {"toggle_beacon": None, "toggle_wipers": "u"})
    client.save_keybinds(dict(client.DEFAULT_KEYBINDS))
    cargadas = client.load_keybinds()
    assert cargadas["toggle_beacon"] is None
    assert cargadas["toggle_wipers"] == "u"
    assert cargadas["toggle_engine"] == "e"


def test_get_keybinds_muestra_sin_tecla_la_que_no_tiene_en_el_juego(monkeypatch):
    import asyncio
    monkeypatch.setattr(client, "detect_keybinds_from_controls_sii", lambda: {"toggle_beacon": None, "toggle_engine": "r"})
    ws = _FakeWs([client.json.dumps({"type": "get_keybinds"})])
    asyncio.run(client.receive_commands(ws, dict(client.DEFAULT_KEYBINDS)))
    teclas = client.json.loads(ws.sent[0])["data"]
    assert teclas["toggle_beacon"] is None
    assert teclas["toggle_engine"] == "r"


@pytest.fixture
def dos_juegos(tmp_path, monkeypatch):
    """Los perfiles de los dos juegos, con ETS2 como el mas nuevo: ahi la baliza
    no tiene tecla y en ATS es la b. Devuelve (abrir un juego, lo apretado)."""
    ets2 = tmp_path / "Euro Truck Simulator 2" / "steam_profiles" / "A" / "controls.sii"
    ats = tmp_path / "American Truck Simulator" / "profiles" / "B" / "controls.sii"
    for archivo, texto, hora in ((ets2, _SAMPLE_CONTROLS_SII, 2_000_000),
                                 (ats, _SAMPLE_CONTROLS_SII.replace("unbound?0 || long_press(joy.b3?0) | semantical.beacon",
                                                                    "keyboard.b?0 | semantical.beacon")
                                  .replace("keyboard.f?0", "keyboard.h?0"), 1_000_000)):
        archivo.parent.mkdir(parents=True)
        archivo.write_text(texto, encoding="utf-8")
        os.utime(archivo, (hora, hora))
    monkeypatch.setattr(client, "documents_folder", lambda: str(tmp_path))
    monkeypatch.setattr(client, "find_game_window", lambda: 12345)
    monkeypatch.setattr(client, "bring_window_to_foreground", lambda hwnd: None)
    apretadas = []
    monkeypatch.setattr(client.keys_compat, "press", apretadas.append)

    def abrir(exe):
        ruta = os.path.join("D:", "juego", exe) if exe else None
        monkeypatch.setattr(client, "running_game_info", lambda hwnd: {"exe_path": ruta})

    return abrir, apretadas


def test_la_tecla_es_la_del_juego_que_esta_abierto(dos_juegos):
    abrir, apretadas = dos_juegos
    keybinds = client.con_las_del_juego(client.DEFAULT_KEYBINDS, client.detect_keybinds_from_controls_sii())
    assert keybinds["toggle_beacon"] is None and keybinds["toggle_hazards"] == "f"  # las de ETS2
    abrir("eurotrucks2.exe")
    assert client.send_game_command("toggle_beacon", keybinds) == "no_key"
    assert client.send_game_command("toggle_hazards", keybinds) == "ok"
    assert apretadas == ["f"]
    apretadas.clear()
    abrir("amtrucks.exe")
    assert client.send_game_command("toggle_beacon", keybinds) == "ok"
    assert client.send_game_command("toggle_hazards", keybinds) == "ok"
    assert apretadas == ["b", "h"]
    assert keybinds["toggle_beacon"] is None  # las cargadas no cambian


def test_si_no_se_sabe_que_juego_es_van_las_cargadas(dos_juegos, monkeypatch):
    abrir, apretadas = dos_juegos
    for exe in (None, "chrome.exe"):
        abrir(exe)
        assert client.send_game_command("toggle_beacon", {"toggle_beacon": "o"}) == "ok"
    monkeypatch.setattr(client, "running_game_info", lambda hwnd: 1 / 0)
    assert client.send_game_command("toggle_beacon", {"toggle_beacon": "o"}) == "ok"
    assert apretadas == ["o", "o", "o"]


@pytest.mark.parametrize("exe, carpeta", [
    ("eurotrucks2.exe", "Euro Truck Simulator 2"), ("AMTRUCKS.EXE", "American Truck Simulator"),
    ("eurotrucks2", "Euro Truck Simulator 2"), ("brave.exe", None), ("", None),
])
def test_carpeta_del_juego(monkeypatch, caplog, exe, carpeta):
    ruta = os.path.join("bin", "win_x64", exe) if exe else None
    monkeypatch.setattr(client, "running_game_info", lambda hwnd: {"exe_path": ruta})
    assert client.carpeta_del_juego(1) == carpeta
    monkeypatch.setattr(client, "running_game_info", lambda hwnd: None)
    assert client.carpeta_del_juego(1) is None
    assert not caplog.records  # no saber que juego es no es un error


def test_detect_keybinds_from_controls_sii_returns_empty_without_files(monkeypatch):
    monkeypatch.setattr(client, "find_controls_sii_files", lambda: [])
    assert client.detect_keybinds_from_controls_sii() == {}


def test_find_controls_sii_files_excludes_bak_folders(monkeypatch, tmp_path):
    good = tmp_path / "Euro Truck Simulator 2" / "steam_profiles" / "ABC" / "controls.sii"
    good.parent.mkdir(parents=True)
    good.write_text("x", encoding="utf-8")
    bak = tmp_path / "Euro Truck Simulator 2" / "steam_profiles(1.60.bak)" / "ABC" / "controls.sii"
    bak.parent.mkdir(parents=True)
    bak.write_text("x", encoding="utf-8")
    monkeypatch.setattr(client, "documents_folder", lambda: str(tmp_path))
    files = client.find_controls_sii_files()
    assert str(good) in files
    assert not any(".bak" in f.lower() for f in files)


def test_update_job_snapshot_only_updates_while_on_job_with_destination():
    client._last_job_snapshot = {
        "citySrc": None, "cityDst": None, "truckBrand": None,
        "truckName": None, "cargo": None,
    }
    client.update_job_snapshot({"onJob": True, "cityDst": "Denver", "citySrc": "Phoenix", "cargo": "Steel"})
    assert client._last_job_snapshot["cityDst"] == "Denver"
    assert client._last_job_snapshot["cargo"] == "Steel"

    # sin onJob o sin cityDst, no debe pisar el snapshot anterior
    client.update_job_snapshot({"onJob": False, "cityDst": "OtroLugar"})
    assert client._last_job_snapshot["cityDst"] == "Denver"
    client.update_job_snapshot({"onJob": True, "cityDst": None})
    assert client._last_job_snapshot["cityDst"] == "Denver"


def test_attach_job_snapshot_if_finished_attaches_on_delivered_or_cancelled():
    client._last_job_snapshot = {
        "citySrc": "Phoenix", "cityDst": "Denver",
        "truckBrand": "Kenworth", "truckName": "T680", "cargo": "Steel",
    }
    # Primero un tick sin evento (estado conocido = false), despues la entrega:
    # una entrega vista en el primer tick del proceso es un flag heredado, no
    # se adjunta nada (ver edge_filter_job_events).
    client.reset_event_state()
    client.attach_job_snapshot_if_finished({"event": {"jobDelivered": False, "jobCancelled": False}})
    payload = {"event": {"jobDelivered": True}}
    client.attach_job_snapshot_if_finished(payload)
    assert payload["event"]["jobSrc"] == "Phoenix"
    assert payload["event"]["jobDst"] == "Denver"
    assert payload["event"]["jobCargo"] == "Steel"


def test_attach_job_snapshot_if_finished_noop_when_no_event():
    # Sin heredar el estado del test anterior: con la marca que se invierte,
    # pasar de true a false SI es una entrega.
    client.reset_event_state()
    client.attach_job_snapshot_if_finished({"event": {"jobDelivered": False, "jobCancelled": False}})
    payload = {"event": {"jobDelivered": False, "jobCancelled": False}}
    client.attach_job_snapshot_if_finished(payload)
    assert "jobSrc" not in payload["event"]


def test_cada_cambio_de_la_marca_es_una_entrega_y_nunca_el_primer_tick():
    """El plugin INVIERTE la marca en cada entrega (^= true): la primera la
    pone en true, la segunda en false. Las dos son entregas."""
    client.reset_event_state()
    def tick(delivered):
        payload = {"event": {"jobDelivered": delivered, "jobCancelled": False}}
        client.attach_job_snapshot_if_finished(payload)
        return payload["event"]["jobDelivered"]
    assert tick(True) is False    # marca heredada de antes de arrancar: no es una entrega nueva
    assert tick(True) is False
    assert tick(False) is True    # segunda entrega de la partida: true -> false
    assert tick(False) is False   # un solo tick, es un pulso
    assert tick(True) is True     # tercera


def test_las_multas_y_los_peajes_tambien_se_invierten():
    client.reset_event_state()
    def tick(**marcas):
        payload = {"event": dict({"tollgate": False, "fined": False}, **marcas)}
        client.edge_filter_job_events(payload)
        return payload["event"]
    tick()
    assert tick(tollgate=True)["tollgate"] is True
    assert tick(tollgate=True)["tollgate"] is False
    assert tick(tollgate=False)["tollgate"] is True     # el segundo peaje
    assert tick(tollgate=False, fined=True)["fined"] is True


def test_reabrir_la_telemetria_no_inventa_una_entrega():
    """El juego reiniciado deja todo en false: si el estado anterior era true,
    eso no es un cambio de verdad."""
    client.reset_event_state()
    def tick(delivered):
        payload = {"event": {"jobDelivered": delivered}}
        client.edge_filter_job_events(payload)
        return payload["event"]["jobDelivered"]
    tick(False)
    assert tick(True) is True
    client.reset_event_state()           # se cerro y se abrio el juego
    assert tick(False) is False          # el primer tick solo fija el estado
    assert tick(False) is False          # y quieto no hay nada
    assert tick(True) is True            # la primera entrega de la partida nueva


SAMPLE_LOG = (
    "00:00:24.567 : [mods] Active 3 mods (local: 2, workshop: 1)\n"
    "00:00:24.567 : [mods] Active workshop mod ID 645553604 (name: SiSL's Mega Pack, version: 3.3, author: SiSL)\n"
    "00:00:24.567 : [mods] Active local mod promods-def-v284 (name: ProMods Definition Package, version: 2.84, author: ProMods Team)\n"
    "00:00:24.567 : [mods] Active local mod promods-me-defmap-v284 (name: ProMods Middle East Addon, version: 2.84, author: ProMods Team)\n"
)


def test_parse_active_mods_takes_last_profile_block():
    log = (
        "00:00:10.000 : [mods] Active 1 mods (local: 1, workshop: 0)\n"
        "00:00:10.000 : [mods] Active local mod coast2coast (name: Coast to Coast, version: 2.15, author: Mantrid)\n"
    ) + SAMPLE_LOG
    mods = client.parse_active_mods(log)
    assert [m["file"] for m in mods] == ["645553604", "promods-def-v284", "promods-me-defmap-v284"]
    assert mods[1]["name"] == "ProMods Definition Package"


def test_parse_active_mods_none_without_list():
    assert client.parse_active_mods("00:00:01 : [hashfs] base.scs: Created") is None


NO_MODS = {"promods": False, "promods_canada": False, "c2c": False, "rusmap": False, "reforma": False, "roextended": False, "grand_utopia": False, "eu_grand_utopia": False, "canada_expansion": False, "ats_expansion": False, "truckersmp": False}


def test_parse_custom_key():
    assert client.parse_custom_key("f5") == ["f5"]
    assert client.parse_custom_key("Ctrl+Shift+F5") == ["ctrl", "shift", "f5"]
    assert client.parse_custom_key("num7") == ["num7"]
    assert client.parse_custom_key("alt+f4") is None
    assert client.parse_custom_key("win+r") is None
    assert client.parse_custom_key("ctrl+ctrl+a") is None
    assert client.parse_custom_key("ctrl+") is None
    assert client.parse_custom_key("") is None
    assert client.parse_custom_key(None) is None
    # F24 no viene de fabrica en ninguno de los tres backends: si se acepta
    # en la lista blanca, los tres tienen que saber mandarla.
    assert client.parse_custom_key("f24") == ["f24"]
    assert "f24" in keys_compat.WINDOWS_EXTRA_SCANCODES
    assert "f24" in keys_compat.LINUX_KEYCODES
    assert keys_compat.x11_keysym_name("f24") == "F24"


def test_is_truckersmp_session():
    # linea real de un game.log.txt jugando por el launcher de TruckersMP (2026-09-21)
    real = r"00:00:01.855 : [fs] device C:\Users\x\AppData\Roaming\TruckersMP\installation/data/ets2/mods/data1.mp mounted to mod pool."
    assert client.is_truckersmp_session(real)
    assert not client.is_truckersmp_session(SAMPLE_LOG)
    # un mod cualquiera con "truckersmp" en el nombre no cuenta
    assert not client.is_truckersmp_session("[mods] Active local mod truckersmp_skin (name: TruckersMP skin, version: 1, author: x)")


def test_read_map_mods_ve_promods_en_truckersmp(tmp_path, monkeypatch):
    """Reportes #82 y #83 (29-12): en TruckersMP el log no trae la lista de
    mods, solo los montajes."""
    tmp = r"00:00:01.855 : [fs] device C:\Users\x\AppData\Roaming\TruckersMP\installation/data/ets2/mods/data1.mp mounted to mod pool."
    promods = r"00:00:02.100 : [fs] device C:/Users/x/Documents/Euro Truck Simulator 2/mod/promods-eu-map-v284.scs mounted to mod pool."
    otro = r"00:00:02.200 : [fs] device C:/Users/x/Documents/Euro Truck Simulator 2/mod/real_life_currency_promods.scs mounted to mod pool."
    log = tmp_path / "game.log.txt"
    monkeypatch.setattr(client, "game_log_paths", lambda: {"ets2": str(log)})
    log.write_text("\n".join([tmp, promods]), encoding="utf-8")
    assert client.read_map_mods()["ets2"] == {**NO_MODS, "promods": True, "truckersmp": True}
    log.write_text("\n".join([tmp, otro]), encoding="utf-8")
    assert client.read_map_mods()["ets2"] == {**NO_MODS, "truckersmp": True}
    # sin TruckersMP y sin lista sigue siendo "sin datos"
    log.write_text(promods, encoding="utf-8")
    assert client.read_map_mods()["ets2"] is None


def test_detect_map_mods_flags():
    assert client.detect_map_mods(client.parse_active_mods(SAMPLE_LOG)) == {**NO_MODS, "promods": True}
    mods = [
        {"file": "promods-ats-canada-v164", "name": "ProMods Canada", "version": "1.64", "author": "ProMods"},
        {"file": "coast2coast_v2.15", "name": "Coast to Coast", "version": "2.15", "author": "Mantrid"},
    ]
    assert client.detect_map_mods(mods) == {**NO_MODS, "promods_canada": True, "c2c": True}
    assert client.detect_map_mods([]) == NO_MODS


def test_detect_map_mods_un_mod_que_nombra_promods_no_es_promods():
    """Reportes #56 y #58 (16-11): "Real life currency exchange ratio -
    ProMods version" sin ProMods cargaba el mapa de ProMods; el camion andaba
    por calles del juego base (Valencia, la Islandia de la 1.62)."""
    otros = [
        {"file": "real_life_currency_promods", "name": "Real life currency exchange ratio - ProMods version"},
        {"file": "645553604", "name": "YARA - Yet Another Route Advisor"},
        {"file": "trafico_pm-compatible", "name": "Traffic Density"},
        {"file": "currency_canada_promods", "name": "Currency for ProMods Canada"},
    ]
    assert client.detect_map_mods(otros) == NO_MODS
    # los paquetes de verdad, por el nombre del manifest o por el archivo
    assert client.detect_map_mods(otros + [{"file": "promods-eu-map-v284", "name": "ProMods Map Package"}])["promods"]
    assert client.detect_map_mods(otros + [{"file": "123456", "name": "ProMods Definition Package"}])["promods"]
    assert client.detect_map_mods([{"file": "promods-eu-def-v284", "name": ""}])["promods"]
    pmc = client.detect_map_mods(otros + [{"file": "promods-ats-map-v171", "name": "ProMods Canada Map Package"}])
    assert pmc["promods_canada"] and not pmc["promods"]


def test_detect_map_mods_rusmap_with_promods():
    mods = [{"file": "promods-eu-map-v284.scs", "name": "ProMods Europe"}, {"file": "RusMap_Map.scs", "name": "RusMap 2.61"}, {"file": "cnx-pm-v284-rm-v261.scs", "name": "ProMods 2.84 - RusMap 2.61 Connector"}]
    assert client.detect_map_mods(mods) == {**NO_MODS, "promods": True, "rusmap": True}


def test_detect_map_mods_reforma_roex_gu():
    ats = [{"file": "Reforma_2_9_9_160.scs", "name": "Reforma 2.9.9.160"}, {"file": "Reforma_MegaResources_v2_9_9_160.scs", "name": "Reforma Mega Resources"}, {"file": "Coast_to_Coast_v2.23.61.0.scs", "name": "Coast to Coast v2.23.61.0"}]
    assert client.detect_map_mods(ats) == {**NO_MODS, "reforma": True, "c2c": True}
    roex = [{"file": "ROEX53PMME284.scs", "name": "ROEX53PMME284"}, {"file": "161Hybrid2v3.scs", "name": "161Hybrid2v3"}, {"file": "promods-eu-map-v284.scs", "name": "ProMods Europe"}]
    assert client.detect_map_mods(roex) == {**NO_MODS, "roextended": True, "promods": True}
    assert client.detect_map_mods([{"file": "161Hybrid2v3.scs", "name": "161Hybrid2v3"}]) == {**NO_MODS, "roextended": True}
    gu = [{"file": "GU - Grand Utopia (v1.20c).scs", "name": "Grand Utopia"}]
    assert client.detect_map_mods(gu) == {**NO_MODS, "grand_utopia": True}


def test_qr_image_is_dark_on_light_with_quiet_zone():
    """Issue #3: el QR salia invertido (claro sobre oscuro) y la camara de
    Samsung no lo leia. Esquina = zona silenciosa clara, centro del patron de
    posicion = oscuro."""
    import local_server

    img = local_server.qr_image("http://192.168.1.50:27765", box_size=4)
    assert img.getpixel((0, 0)) == (255, 255, 255)          # zona silenciosa
    assert img.getpixel((4 * 6, 4 * 6)) == (0, 0, 0)        # centro del ojo (modulo 6,6)
    assert img.size[0] >= 4 * (21 + 8)                      # borde de 4 modulos por lado


def test_in_temp_location_detects_zip_extraction(monkeypatch, tmp_path):
    """Issue #2: abierto desde adentro del zip, Windows lo extrae a %TEMP%\7zXXXX
    y registrar el arranque desde ahi es lo que Defender marca como persistencia.
    En Linux el equivalente es un AppImage corrido desde /tmp: la ruta que
    guarda el .desktop de autostart desaparece cuando se limpia el temporal."""
    import win_integration

    temp = tmp_path / "Temp"
    (temp / "7zOC649DA39").mkdir(parents=True)
    monkeypatch.setenv("TEMP", str(temp))
    monkeypatch.setenv("TMP", str(temp))
    monkeypatch.setenv("TMPDIR", str(temp))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert win_integration.in_temp_location(str(temp / "7zOC649DA39" / "TruckDash.exe")) is True
    assert win_integration.in_temp_location(None) is False

    if sys.platform == "win32":
        assert win_integration.in_temp_location(r"C:\Games\TruckDash\TruckDash.exe") is False
        assert win_integration.in_temp_location(r"D:\Temp\TruckDash.exe") is True  # cualquier carpeta "Temp"
    else:
        # Una ruta con barras invertidas en Linux no es una ruta, es UN nombre
        # de archivo, asi que las de arriba no probarian nada aca.
        assert win_integration.in_temp_location("/opt/truckdash/TruckDash") is False
        assert win_integration.in_temp_location("/tmp/.mount_abc123/TruckDash") is True


def test_exe_de_la_clave_run():
    assert win_integration.exe_from_command('"C:\\Truck Dash\\TruckDash.exe" --autostart') == "C:\\Truck Dash\\TruckDash.exe"
    assert win_integration.exe_from_command("C:\\TD\\TruckDash.exe --autostart") == "C:\\TD\\TruckDash.exe"
    assert win_integration.exe_from_command("") is None
    assert win_integration.exe_from_command(None) is None
    assert win_integration.exe_from_command('"') is None


def test_el_inicio_con_windows_pasa_a_la_copia_que_se_abrio(monkeypatch, tmp_path):
    """Discord, 21-10: la version nueva bajada a otra carpeta. La clave Run
    seguia con la vieja, que arrancaba con Windows con su overlay; la nueva
    solo le abria la ventana. Ahora la clave pasa a la nueva y se sabe cual
    era la otra."""
    nuevo = str(tmp_path / "nueva" / "TruckDash.exe")
    viejo = str(tmp_path / "vieja" / "TruckDash.exe")
    registrados = []
    monkeypatch.setattr(win_integration, "exe_path", lambda: nuevo)
    monkeypatch.setattr(win_integration, "in_temp_location", lambda path=None: False)
    monkeypatch.setattr(win_integration, "set_autostart", lambda on: registrados.append(on) or True)

    monkeypatch.setattr(win_integration, "autostart_exe", lambda: viejo)
    assert win_integration.refresh_autostart_path() == viejo
    assert registrados == [True]

    # La misma copia, sin inicio con Windows o desde el codigo: no se toca.
    registrados.clear()
    monkeypatch.setattr(win_integration, "autostart_exe", lambda: nuevo)
    assert win_integration.refresh_autostart_path() is None
    monkeypatch.setattr(win_integration, "autostart_exe", lambda: None)
    assert win_integration.refresh_autostart_path() is None
    monkeypatch.setattr(win_integration, "autostart_exe", lambda: viejo)
    monkeypatch.setattr(win_integration, "exe_path", lambda: None)
    assert win_integration.refresh_autostart_path() is None
    # Abierta desde adentro del zip no se registra (issue #2).
    monkeypatch.setattr(win_integration, "exe_path", lambda: nuevo)
    monkeypatch.setattr(win_integration, "in_temp_location", lambda path=None: True)
    assert win_integration.refresh_autostart_path() is None
    assert registrados == []

    # Si no se pudo escribir la clave, no se avisa de otra copia.
    monkeypatch.setattr(win_integration, "in_temp_location", lambda path=None: False)
    monkeypatch.setattr(win_integration, "set_autostart", lambda on: False)
    assert win_integration.refresh_autostart_path() is None


def test_pairing_code_is_reused_between_runs(monkeypatch, tmp_path):
    """Pedido de Discord: el link guardado en el celular tiene que seguir
    sirviendo, asi que el codigo se guarda y se reusa (solo si es valido)."""
    import win_integration

    monkeypatch.setattr(win_integration, "settings_path", lambda: str(tmp_path / "settings.json"))
    assert win_integration.saved_pairing_code() is None
    win_integration.save_pairing_code("AB12CD34")
    assert win_integration.saved_pairing_code() == "AB12CD34"
    win_integration.save_pairing_code("no-es-un-codigo")
    assert win_integration.saved_pairing_code() is None      # basura guardada = se pide uno nuevo
    win_integration.save_pairing_code("AB12CD34")
    win_integration.forget_pairing_code()
    assert win_integration.saved_pairing_code() is None


def test_single_instance_guard(monkeypatch):
    """Issue #4: la segunda instancia no arranca. Se usa un nombre de mutex
    propio del test para no chocar con un Truck Dash real abierto."""
    import uuid
    import win_integration

    monkeypatch.setattr(win_integration, "SINGLE_INSTANCE_MUTEX", rf"Local\TruckDashTest-{uuid.uuid4().hex}")
    monkeypatch.setattr(win_integration, "_single_instance_handle", None)
    assert win_integration.acquire_single_instance() is True
    assert win_integration.acquire_single_instance() is False          # ya tomado
    assert win_integration.acquire_single_instance(0.5) is False       # y esperar no lo libera


def test_relaunch_passes_the_wait_flag(monkeypatch):
    """El .exe nuevo tiene que esperar a que el viejo suelte el mutex, si no
    el auto-update y el boton 'Codigo nuevo' dejarian de arrancar."""
    import win_integration

    launched = {}
    monkeypatch.setattr(win_integration.subprocess, "Popen",
                        lambda cmd, **kw: launched.setdefault("cmd", cmd))
    monkeypatch.setattr(win_integration.os, "_exit", lambda code: None)
    win_integration.relaunch_and_exit(r"C:\TruckDash\TruckDash.exe", ["--autostart"])
    assert launched["cmd"][1:] == ["--autostart", win_integration.RELAUNCH_FLAG]


def test_discord_activity_from_telemetry():
    """Rich Presence: lo que ve la gente en el perfil. Sin juego no se publica
    nada, y en pausa no se muestra el viaje como si siguiera andando."""
    import discord_presence as dp

    act = dp.activity_from_telemetry(
        {"game": "ats", "citySrc": "Salt Lake City", "cityDst": "Las Vegas",
         "cargo": "Bulldozer", "routeDistanceKm": 712.4}, started_at=1000)
    assert act["details"] == "Salt Lake City \u2192 Las Vegas"
    assert "712" in act["state"] and "Bulldozer" in act["state"]
    assert act["assets"]["small_image"] == "ats"
    assert act["timestamps"] == {"start": 1000}

    assert dp.activity_from_telemetry({"game": None}) is None
    assert dp.activity_from_telemetry(None) is None
    pausada = dp.activity_from_telemetry({"game": "ets2", "cityDst": "Praha", "paused": True})
    assert "Praha" in pausada["details"] and "km" not in pausada["state"]

    # Sin trabajo (la carga externa cancelada deja los datos del viaje en el
    # plugin) no se muestra el viaje anterior; el GPS del juego si.
    libre = dp.activity_from_telemetry(
        {"game": "ats", "onJob": False, "citySrc": "Salt Lake City", "cityDst": "Las Vegas",
         "cargo": "Bulldozer", "routeDistanceKm": 30})
    assert libre["details"] == dp._t("rpc_on_road")
    assert "Bulldozer" not in libre["state"] and "30" in libre["state"]
    con = dp.activity_from_telemetry({"game": "ats", "onJob": True, "cityDst": "Las Vegas"})
    assert "Las Vegas" in con["details"]


def test_discord_frame_encoding():
    import struct
    import discord_presence as dp

    frame = dp.encode_frame(dp.OP_HANDSHAKE, {"v": 1, "client_id": "123"})
    op, length = struct.unpack("<II", frame[:8])
    assert op == dp.OP_HANDSHAKE and length == len(frame) - 8
    assert b'"client_id": "123"' in frame


def test_discord_borra_la_actividad_al_cerrar_el_juego(monkeypatch):
    """Al cerrar el juego va activity null, no un objeto vacio: con {} el
    perfil podia seguir diciendo que se jugaba a Truck Dash."""
    import json
    import struct
    import discord_presence as dp

    class Canal:
        def __init__(self):
            self.tramas = []

        def write(self, trama):
            self.tramas.append(trama)

        def close(self):
            pass

    monkeypatch.setattr(dp, "MIN_UPDATE_SECONDS", 0)
    presence = dp.DiscordPresence(application_id="123")
    canal = presence._pipe = Canal()
    vueltas = []

    def esperar(_segundos):
        # Primera vuelta con el juego; en la segunda ya se cerro.
        vueltas.append(1)
        presence.update(None)
        if len(vueltas) == 2:
            presence._stop.set()

    monkeypatch.setattr(presence._stop, "wait", esperar)
    presence.update({"game": "ats", "cityDst": "Las Vegas"})
    presence._run()

    enviadas = [json.loads(t[8:])["args"] for t in canal.tramas
                if struct.unpack("<II", t[:8])[0] == dp.OP_FRAME]
    assert len(enviadas) == 2
    assert "Las Vegas" in enviadas[0]["activity"]["details"]
    assert "activity" in enviadas[1] and enviadas[1]["activity"] is None


def test_discord_stays_quiet_without_application_id():
    """Sin ID configurado no se abre ningun hilo ni se toca el pipe."""
    import discord_presence as dp

    presence = dp.DiscordPresence(application_id="")
    presence.set_enabled(True)
    assert presence._thread is None
    presence.close()


def test_telemetry_compat_elige_el_bloque_segun_el_sistema(monkeypatch):
    """En Windows el bloque tiene nombre de objeto; en Linux es un archivo en
    /dev/shm. Y en Linux NO se usa multiprocessing.shared_memory, que al
    cerrar le hace unlink al bloque del plugin y deja al juego publicando en
    el vacio (comprobado en WSL)."""
    import telemetry_compat

    assert telemetry_compat.BLOCK_SIZE == 32 * 1024
    assert telemetry_compat.WINDOWS_NAME == r"Local\SCSTelemetry"
    assert telemetry_compat.LINUX_PATH == "/dev/shm/SCSTelemetry"

    fuente = inspect.getsource(telemetry_compat._open_named)
    rama_linux = fuente.split("if IS_WINDOWS:")[1].split("return _mem.buf")[1]
    assert "SharedMemory" not in rama_linux, "en Linux hay que mapear el archivo a mano"
    assert "mmap.mmap" in rama_linux


def test_telemetry_compat_prefiere_el_bloque_de_truck_dash(monkeypatch):
    """Nuestro plugin publica en TruckDashTelemetry, al lado del
    scs-telemetry.dll de otras apps (Trucky), que sigue en SCSTelemetry. Se
    lee el nuestro si esta, que trae los trabajos con auto; si no, el de
    siempre."""
    import telemetry_compat

    assert telemetry_compat.WINDOWS_NAMES == (r"Local\TruckDashTelemetry", r"Local\SCSTelemetry")
    assert telemetry_compat.LINUX_PATHS == ("/dev/shm/TruckDashTelemetry", "/dev/shm/SCSTelemetry")

    existen = set()
    abiertos = []

    def abrir(nombre):
        if nombre not in existen:
            raise FileNotFoundError(nombre)
        abiertos.append(nombre)
        return b""

    monkeypatch.setattr(telemetry_compat, "_open_named", abrir)
    nombres = telemetry_compat.WINDOWS_NAMES if telemetry_compat.IS_WINDOWS else telemetry_compat.LINUX_PATHS
    try:
        with pytest.raises(FileNotFoundError):
            telemetry_compat._open_buffer()
        existen.add(nombres[1])
        telemetry_compat._open_buffer()
        assert telemetry_compat.opened_block() == nombres[1]
        existen.add(nombres[0])
        telemetry_compat._open_buffer()
        assert telemetry_compat.opened_block() == nombres[0]
        assert abiertos == [nombres[1], nombres[0]]
    finally:
        telemetry_compat.deinit()
    assert telemetry_compat.opened_block() is None


def _bloque_v12(textos: dict) -> bytearray:
    """Un bloque de 32 KB de la revision 12 (la del plugin) con textos puestos
    en crudo en su lugar, como los deja el strncpy del plugin."""
    import struct
    from truck_telemetry.telemetry_version import v1_12

    bloque = bytearray(32 * 1024)
    struct.pack_into("<I", bloque, 40, 12)
    bloque[0] = 1  # sdkActive
    lugar = 0
    for nombre, tipo in v1_12.struct_telemetry._DictStruct__fields:
        if nombre in textos:
            crudo = textos[nombre]
            bloque[lugar:lugar + len(crudo)] = crudo
        lugar += tipo.size
    return bloque


def test_telemetry_compat_lee_textos_sin_cero_o_cortados(monkeypatch):
    """Un texto de 64 bytes o mas queda sin el 0 del final (strncpy del
    plugin), y cortado puede partir una letra con tilde. El paquete
    truck_telemetry levantaba con eso en cada lectura y el cliente no mandaba
    nada con ese camion (Discord 07-11: el tablero en "In the menu" jugando)."""
    import telemetry_compat

    largo = "Freightshaker Cascadia 125 Raised Roof Sleeper Personal Edition 2026".encode()
    assert len(largo) >= 64
    bloque = _bloque_v12({
        "truckName": largo[:64],
        "truckBrand": b"Cami\xc3\xb3n d\xc3",  # la o con tilde y una letra partida
        "cargo": b"Mobilier\x00",
    })
    monkeypatch.setattr(telemetry_compat, "_open_named", lambda nombre: bloque)
    try:
        telemetry_compat.init()
        datos = telemetry_compat.get_data()
    finally:
        telemetry_compat.deinit()
    assert datos["sdkActive"] is True
    assert datos["truckName"] == largo[:64].decode()
    assert datos["truckBrand"] == "Camión d"
    assert datos["cargo"] == "Mobilier"
    assert datos["citySrc"] == ""


def test_build_payload_sin_nan_ni_infinito():
    """json.dumps escribe NaN e Infinity, que el JSON.parse de la web no
    acepta: se perdia el dato entero en cada tick y el tablero quedaba en
    "In the menu" (Discord 07-11). Van como None, tambien en las listas."""
    import json
    import math

    raw = {"game": 1, "speed": 10.0, "fuelRange": math.inf, "fuelAvgConsumption": math.nan,
           "oilTemperature": -math.inf, "coordinateX": 100.5, "coordinateZ": -20.0,
           "trailer": [{"attached": True, "cargoDamage": math.nan, "wearChassis": 0.1}]}
    payload = client.build_payload(raw)
    texto = json.dumps(payload, allow_nan=False)  # levanta si queda alguno
    assert payload["fuelRangeKm"] is None
    assert payload["fuelAvgConsumption"] is None
    assert payload["oilTemperature"] is None
    assert payload["cargoDamage"] is None
    assert payload["trailerWear"] == {"chassis": 0.1, "wheels": None, "body": None}
    assert payload["speedKmh"] == 36.0
    assert payload["position"] == {"x": 100.5, "y": None, "z": -20.0}
    assert '"game": "ets2"' in texto
    assert client.sin_no_finitos([1, math.nan, {"a": [math.inf, "NaN", True]}]) == [1, None, {"a": [None, "NaN", True]}]


def test_todas_las_teclas_permitidas_existen_en_los_tres_backends():
    """La lista blanca de teclas custom es una sola, pero se manda por tres
    caminos distintos (pydirectinput, XTEST, uinput). Si alguien suma una
    tecla a la lista y se olvida de mapearla, en Linux fallaria recien
    cuando un usuario la apriete."""
    for key in sorted(client.CUSTOM_KEY_ALLOWED | set(client.CUSTOM_KEY_MODIFIERS)):
        assert key in keys_compat.LINUX_KEYCODES, f"{key} no tiene keycode de Linux"
        assert keys_compat.x11_keysym_name(key), f"{key} no tiene keysym de X11"


def test_los_keycodes_de_linux_no_se_repiten():
    codigos = list(keys_compat.LINUX_KEYCODES.values())
    repetidos = {c for c in codigos if codigos.count(c) > 1}
    assert not repetidos, f"dos teclas comparten codigo: {repetidos}"


def test_en_linux_no_se_manda_nada_por_pydirectinput(monkeypatch):
    """pydirectinput no existe fuera de Windows: el backend de Linux tiene
    que ser XTEST o uinput, nunca ese."""
    monkeypatch.setattr(keys_compat, "IS_WINDOWS", False)
    intentados = []

    class Falla:
        def __init__(self, *a, **k):
            intentados.append(self.name)
            raise RuntimeError("no disponible en el test")

    class XTestFalla(Falla):
        name = "xtest"

    class UinputFalla(Falla):
        name = "uinput"

    monkeypatch.setattr(keys_compat, "XTestBackend", XTestFalla)
    monkeypatch.setattr(keys_compat, "UinputBackend", UinputFalla)
    monkeypatch.setattr(keys_compat, "_backend", None)
    monkeypatch.setattr(keys_compat, "_tried", False)
    monkeypatch.setattr(keys_compat, "_reason", "")

    assert keys_compat.available() is False
    # XTEST primero (no pide permisos), uinput despues.
    assert intentados == ["xtest", "uinput"]
    # El motivo que ve el usuario nombra los dos caminos que fallaron.
    assert "xtest" in keys_compat.unavailable_reason()
    assert "uinput" in keys_compat.unavailable_reason()
    keys_compat._tried = False
    keys_compat._backend = None


# --------------------------------------------------------------------------
# Integracion con Linux: el inicio automatico es un .desktop y la instancia
# unica un flock. Se prueba la logica pura, que es igual en los dos sistemas.
# --------------------------------------------------------------------------

def test_autostart_desktop_respeta_xdg_config_home(monkeypatch, tmp_path):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "cfg"))
    ruta = win_integration.autostart_desktop_path()
    assert ruta == str(tmp_path / "cfg" / "autostart" / "truckdash.desktop")
    monkeypatch.delenv("XDG_CONFIG_HOME")
    assert win_integration.autostart_desktop_path().endswith(
        os.path.join(".config", "autostart", "truckdash.desktop"))


def test_autostart_desktop_entry_cita_la_ruta(monkeypatch):
    """Casi todas las instalaciones de Steam viven en rutas con espacios, y un
    Exec= sin comillas se parte en dos y no arranca nada."""
    monkeypatch.setattr(win_integration, "exe_path", lambda: "/home/x/mis apps/Truck Dash.AppImage")
    entry = win_integration.autostart_desktop_entry()
    exec_line = [l for l in entry.splitlines() if l.startswith("Exec=")][0]
    assert "'/home/x/mis apps/Truck Dash.AppImage'" in exec_line
    assert exec_line.endswith(win_integration.AUTOSTART_FLAG)
    assert entry.startswith("[Desktop Entry]")

    monkeypatch.setattr(win_integration, "exe_path", lambda: None)
    assert win_integration.autostart_desktop_entry() is None


def test_lock_de_instancia_unica_va_en_el_runtime_dir(monkeypatch, tmp_path):
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(tmp_path))
    assert win_integration.single_instance_lock_path() == str(
        tmp_path / win_integration.SINGLE_INSTANCE_LOCK)
    # Si la variable apunta a algo que no existe se cae al temporal, no se
    # revienta: sin lock es preferible dejar arrancar.
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(tmp_path / "no-existe"))
    assert win_integration.runtime_dir() == tempfile.gettempdir()


def test_exe_path_prefiere_el_appimage(monkeypatch):
    """Adentro de un AppImage sys.executable es el binario extraido en el
    montaje, que desaparece al cerrar; para el inicio automatico hay que
    guardar la ruta del .AppImage."""
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "executable", "/tmp/.mount_abc/truckdash")
    monkeypatch.setenv("APPIMAGE", "/home/x/TruckDash.AppImage")
    assert win_integration.exe_path() == "/home/x/TruckDash.AppImage"
    monkeypatch.delenv("APPIMAGE")
    assert win_integration.exe_path() == "/tmp/.mount_abc/truckdash"


def test_reconoce_la_carpeta_de_winget():
    """Alcance de usuario y de maquina. Una carpeta que solo se llama
    parecido no cuenta: ahi el autoupdate propio es el unico que hay."""
    assert win_integration.installed_by_winget(
        r"C:\Users\x\AppData\Local\Microsoft\WinGet\Packages"
        r"\Nethercap.TruckDash_Microsoft.Winget.Source_8wekyb3d8bbwe\TruckDash.exe")
    assert win_integration.installed_by_winget(
        r"C:\Program Files\WinGet\Packages\Nethercap.TruckDash_Microsoft.Winget.Source_8wekyb3d8bbwe\TruckDash.exe")
    assert not win_integration.installed_by_winget(r"C:\Users\x\Documents\TruckDash\TruckDash.exe")
    assert not win_integration.installed_by_winget(r"C:\Users\x\Downloads\winget-packages\TruckDash.exe")
    assert not win_integration.installed_by_winget(r"D:\Games\Packages\TruckDash.exe")


def test_con_winget_no_se_actualiza_solo(monkeypatch):
    """Si el .exe se pisa solo, winget ve el hash cambiado y despues no deja
    ni actualizar ni desinstalar sin --force. Tiene que fallar antes de
    bajar nada."""
    monkeypatch.setattr(win_integration, "exe_path", lambda: (
        r"C:\Users\x\AppData\Local\Microsoft\WinGet\Packages\Nethercap.TruckDash_x\TruckDash.exe"))
    monkeypatch.setattr(win_integration.red, "abrir",
                        lambda *a, **k: pytest.fail("no deberia bajar nada"))
    with pytest.raises(RuntimeError, match="winget upgrade Nethercap.TruckDash"):
        win_integration.stage_update("https://example.invalid/x.zip", None)


def test_los_archivos_van_al_lado_del_exe_real_no_del_symlink(monkeypatch, tmp_path):
    """winget arranca el portable desde un symlink en WinGet\\Links, que
    comparten todos los paquetes."""
    real = tmp_path / "Packages" / "TruckDash.exe"
    real.parent.mkdir()
    real.write_bytes(b"MZ")
    links = tmp_path / "Links"
    links.mkdir()
    link = links / "truckdash.exe"
    try:
        os.symlink(real, link)
    except (OSError, NotImplementedError):
        pytest.skip("sin permiso para crear symlinks")
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "executable", str(link))
    monkeypatch.delenv("APPIMAGE", raising=False)
    assert os.path.samefile(win_integration.base_dir(), real.parent)
    assert os.path.samefile(win_integration.exe_path(), real)
    assert os.path.samefile(os.path.dirname(client.keybinds_path()), real.parent)


def test_idioma_desde_el_entorno(monkeypatch):
    """En Linux el idioma sale del entorno. LANGUAGE puede traer una lista
    ('pt_BR:pt:en') y manda el primero."""
    monkeypatch.setattr(i18n.sys, "platform", "linux")
    for var in ("LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("LANGUAGE", "pt_BR:pt:en")
    assert i18n.detect_language() == "pt"
    monkeypatch.delenv("LANGUAGE")
    monkeypatch.setenv("LANG", "de_DE.UTF-8")
    assert i18n.detect_language() == "de"
    # "C" no es un idioma: hay que seguir buscando, no devolver 'c'.
    monkeypatch.setenv("LC_ALL", "C")
    assert i18n.detect_language() == "de"


def test_heading_deg_convierte_la_convencion_del_sdk():
    """El SDK da el rumbo en <0,1) y ANTIHORARIO (0 norte, 0.25 oeste, 0.5 sur,
    0.75 este; ver scssdk_value.h). El mapa lo quiere en grados de brujula,
    horario. Invertir el sentido sin querer deja la flecha espejada y es el
    tipo de error que no se nota hasta que alguien gira."""
    assert client.heading_deg({"rotationX": 0.0}) == 0.0      # norte
    assert client.heading_deg({"rotationX": 0.25}) == 270.0   # oeste
    assert client.heading_deg({"rotationX": 0.5}) == 180.0    # sur
    assert client.heading_deg({"rotationX": 0.75}) == 90.0    # este
    assert client.heading_deg({"rotationX": 0.125}) == 315.0  # noroeste
    # El juego puede mandar valores fuera de <0,1) al dar vueltas: se normaliza.
    assert client.heading_deg({"rotationX": 1.25}) == 270.0
    # Y si no viene, no se inventa: la web cae a deducirlo del desplazamiento.
    assert client.heading_deg({}) is None
    assert client.heading_deg({"rotationX": None}) is None
    assert client.heading_deg({"rotationX": "no es un numero"}) is None


def test_el_payload_lleva_el_rumbo():
    payload = client.build_payload({"rotationX": 0.25, "coordinateX": 1, "coordinateZ": 2})
    assert payload["heading"] == 270.0
    # Sin el campo el payload igual sale, con heading en None.
    assert client.build_payload({"coordinateX": 1})["heading"] is None


def test_el_payload_lleva_de_que_mercado_salio_el_trabajo():
    """De que mercado salio el trabajo decide si el SDK informa o no la
    empresa de destino, y sin empresa la web cae al centro de la ciudad.
    Teniendo el dato se puede explicar la diferencia en vez de que parezca
    un destino equivocado."""
    p = client.build_payload({"jobMarket": "cargo_market", "specialJob": True,
                              "plannedDistanceKm": 1557, "coordinateX": 0})
    assert p["jobMarket"] == "cargo_market"
    assert p["specialJob"] is True
    assert p["plannedDistanceKm"] == 1557
    vacio = client.build_payload({"coordinateX": 0})
    assert vacio["jobMarket"] is None and vacio["specialJob"] is False


def test_la_entrega_adjunta_los_detalles_del_tick():
    """jobDeliveredCargoDamage y compania solo tienen valor en el momento del
    pulso: el juego los llena justo al entregar."""
    client._last_event_state.update({"jobDelivered": False, "jobCancelled": False})
    client.update_job_snapshot({"onJob": True, "cityDst": "Pärnu", "citySrc": "Tromsø",
                                "cargo": "Luxury Yacht", "jobMarket": "cargo_market",
                                "specialJob": True})
    payload = {"event": {"jobDelivered": True}}
    client.attach_job_snapshot_if_finished(payload, {"jobDeliveredCargoDamage": 0.25,
                                                     "jobDeliveredEarnedXp": 340,
                                                     "jobDeliveredDeliveryTime": 90})
    e = payload["event"]
    assert e["jobDst"] == "Pärnu" and e["jobCargo"] == "Luxury Yacht"
    assert e["jobMarket"] == "cargo_market" and e["jobSpecial"] is True
    assert e["jobCargoDamage"] == 0.25 and e["jobEarnedXp"] == 340

    # Sin el raw no se inventan los detalles, pero el resto sigue saliendo.
    client._last_event_state.update({"jobDelivered": False, "jobCancelled": False})
    payload2 = {"event": {"jobDelivered": True}}
    client.attach_job_snapshot_if_finished(payload2)
    assert payload2["event"]["jobDst"] == "Pärnu"
    assert "jobCargoDamage" not in payload2["event"]


TITULOS = ("Euro Truck Simulator 2", "American Truck Simulator")


def test_la_ventana_del_juego_se_reconoce_por_el_ejecutable():
    """El titulo lo cambian Proton, TruckersMP, los mods y el idioma del
    juego; el nombre del .exe no. Por eso manda el ejecutable."""
    ventanas = [
        (1, "Discord", "discord.exe"),
        (2, "", "eurotrucks2.exe"),          # sin titulo y aun asi es el juego
        (3, "Euro Truck Simulator 2", "otracosa.exe"),
    ]
    assert window_compat.match_game_window(ventanas, TITULOS) == 2


def test_la_ventana_se_reconoce_aunque_el_titulo_tenga_cosas_alrededor():
    """TruckersMP y varios mods le agregan texto al titulo, y FindWindowW
    comparaba exacto: la ventana estaba ahi y deciamos que no."""
    for titulo in ("Euro Truck Simulator 2",
                   "Euro Truck Simulator 2 - TruckersMP",
                   "[MP] Euro Truck Simulator 2 1.61"):
        ventanas = [(1, "Firefox", "firefox.exe"), (7, titulo, "")]
        assert window_compat.match_game_window(ventanas, TITULOS) == 7, titulo


def test_no_se_confunde_con_otra_ventana_que_hable_de_camiones():
    ventanas = [
        (1, "Trucky Mods Manager", "trucky mods manager.exe"),
        (2, "ETS2 - YouTube - Firefox", "firefox.exe"),
    ]
    assert window_compat.match_game_window(ventanas, TITULOS) is None
    assert window_compat.match_game_window([], TITULOS) is None


def test_una_ventana_de_otro_programa_con_el_nombre_del_juego_no_es_el_juego():
    # Log del 10-10: Chrome, el Explorador (Documentos\American Truck
    # Simulator), Steam y opentrack se tomaban por el juego.
    for titulo, exe in (("American Truck Simulator - YouTube - Google Chrome", "chrome.exe"),
                        ("American Truck Simulator", "explorer.exe"),
                        ("American Truck Simulator", "steamwebhelper.exe"),
                        ("opentrack - Euro Truck Simulator 2", "opentrack.exe")):
        assert window_compat.match_game_window([(3, titulo, exe)], TITULOS) is None, exe


def test_trailer_wear_none_without_trailer():
    # Sin remolque el SDK devuelve las ranuras en cero, que no es lo mismo
    # que un remolque impecable: la web esconde la fila.
    assert client.trailer_wear({"trailer": [{"attached": False, "wearChassis": 0.0}]}) is None
    assert client.trailer_wear({}) is None
    assert client.cargo_damage({"trailer": [{"attached": False, "cargoDamage": 0.0}]}) is None


def test_trailer_wear_reads_the_first_attached_trailer():
    raw = {"trailer": [
        {"attached": True, "wearChassis": 0.12, "wearWheels": 0.03, "wearBody": 0.01},
        {"attached": False, "wearChassis": 0.99},
    ]}
    assert client.trailer_wear(raw) == {"chassis": 0.12, "wheels": 0.03, "body": 0.01}


def test_cargo_damage_takes_the_worst_of_a_double():
    # Con un doble el pago lo castiga el remolque que llego peor.
    raw = {"trailer": [
        {"attached": True, "cargoDamage": 0.04},
        {"attached": True, "cargoDamage": 0.31},
    ]}
    assert client.cargo_damage(raw) == 0.31


def test_build_payload_forwards_the_panel_fields():
    # Estaban en el bloque del plugin desde siempre; faltaba reenviarlos.
    raw = {
        "adblue": 42.0, "adblueCapacity": 80.0, "oilPressure": 54.0,
        "brakeTemperature": 31.0, "retarderBrake": 2, "retarderStepCount": 3,
        "motorBrake": True, "lightsParking": True, "lightsBrake": False,
        "lightsReverse": False, "adblueWarning": False, "oilPressureWarning": True,
        "fuelWarning": True,
        "trailer": [{"attached": True, "wearChassis": 0.2, "wearWheels": 0.1,
                     "wearBody": 0.05, "cargoDamage": 0.07}],
    }
    payload = client.build_payload(raw)
    assert payload["adblue"] == 42.0
    assert payload["oilPressure"] == 54.0
    assert payload["brakeTemperature"] == 31.0
    assert payload["retarder"] == 2 and payload["retarderSteps"] == 3
    assert payload["motorBrake"] is True
    assert payload["lights"]["parking"] is True
    assert payload["mechanicalWarnings"]["oilPressure"] is True
    assert payload["mechanicalWarnings"]["fuel"] is True
    assert payload["trailerWear"]["chassis"] == 0.2
    assert payload["cargoDamage"] == 0.07


def test_build_payload_panel_fields_absent_stay_none():
    # Un bloque sin esos campos (plugin viejo) no puede romper el payload ni
    # inventar ceros: la web esconde lo que no llega.
    payload = client.build_payload({})
    for campo in ("adblue", "oilPressure", "brakeTemperature", "retarder",
                  "trailerWear", "cargoDamage"):
        assert payload[campo] is None, campo


def test_lan_server_serves_every_file_the_pages_load():
    # El modo LAN sirve una lista fija de archivos. Agregar un .js a la web y
    # olvidarse de la lista deja el tablero roto SOLO en LAN, que es donde
    # nadie prueba: la pagina carga y el script falta. Paso con
    # i18n_en_es.js. Esto lo cruza contra lo que el HTML pide de verdad.
    import re
    import local_server

    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    servidos = set(local_server.WEB_FILES)
    faltan = []
    for pagina, carpeta in (("docs/app/index.html", "app"), ("docs/dash/index.html", "dash")):
        html = open(os.path.join(raiz, pagina.replace("/", os.sep)), encoding="utf-8").read()
        for ref in re.findall(r'(?:src|href)="([^"]+)"', html):
            if ref.startswith(("http", "//", "#", "data:")):
                continue
            rel = ref.split("?", 1)[0]
            # Los ../ se resuelven contra la carpeta de la pagina.
            partes = (carpeta + "/" + rel).split("/")
            limpio = []
            for p in partes:
                if p == "..":
                    limpio.pop()
                elif p not in ("", "."):
                    limpio.append(p)
            destino = "/".join(limpio)
            if not destino.endswith((".js", ".css", ".json", ".svg", ".png")):
                continue
            if destino not in servidos:
                faltan.append(pagina + " -> " + destino)
    assert not faltan, "no estan en WEB_FILES: " + ", ".join(faltan)


# ---------------------------------------------------------------- changelog

def _changelog_tool():
    import importlib.util
    ruta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "changelog.py")
    spec = importlib.util.spec_from_file_location("changelog", ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_la_version_del_cliente_tiene_su_changelog():
    """Cada release lleva su seccion en CHANGELOG.md: de ahi sale el cuerpo
    de la release en GitHub. Al subir CLIENT_VERSION sin escribirla, esto
    falla en CI y en el build de la release, antes de publicar nada."""
    cl = _changelog_tool()
    with open(cl.CHANGELOG, encoding="utf-8") as f:
        texto = f.read()
    cuerpo = cl.seccion(texto, client.CLIENT_VERSION)
    assert cuerpo, f"CHANGELOG.md no tiene seccion para {client.CLIENT_VERSION}"
    assert cuerpo.lstrip().startswith("- ")


def test_changelog_seccion_corta_en_la_siguiente():
    cl = _changelog_tool()
    texto = "# Changelog\n\n## Unreleased\n\n- nada\n\n## 1.2.30 (x)\n\n- treinta\n\n## 1.2.3 (2026-01-01)\n\n- tres\n- otra\n\n## 1.2.2\n\n- dos\n"
    assert cl.seccion(texto, "v1.2.3") == "- tres\n- otra"
    assert cl.seccion(texto, "1.2.2") == "- dos"
    assert cl.seccion(texto, "1.2.30") == "- treinta"
    assert cl.seccion(texto, "1.2.4") is None
    assert cl.seccion("## 1.0.0\n\n## 0.9.0\n- x\n", "1.0.0") is None


def test_avisos_de_terceros_del_zip():
    """THIRD-PARTY-NOTICES.txt sale de lo instalado: cada paquete que entra al
    exe con su licencia entera, y pyinstaller no (va su bootloader, aparte)."""
    import importlib.util
    ruta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "avisos_de_terceros.py")
    spec = importlib.util.spec_from_file_location("avisos_de_terceros", ruta)
    avisos = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(avisos)
    texto = avisos.armar()
    assert texto.startswith("Truck Dash\nCopyright (C) 2026 Nethercap")
    titulos = [b.split("\n", 1)[0] for b in texto.split(avisos.SEPARADOR + "\n")[1:]]
    nombres = {t.split(" ")[0].lower() for t in titulos}
    assert {"websockets", "pystray", "pillow", "qrcode", "truststore", "six"} <= nombres
    assert "PyInstaller bootloader" in titulos
    assert [t for t in titulos if t.lower().startswith("pyinstaller")] == ["PyInstaller bootloader"]
    # La LGPL de pystray pide sus dos textos; la MIT del plugin, el suyo.
    assert "--- COPYING.LGPL ---" in texto
    if sys.platform == "win32":
        assert "pydirectinput" in nombres
        assert "Copyright (c) 2014 Hans" in texto and "Copyright (C) 2016 SCS Software" in texto
        assert "Copyright (c) 2026 TruckersMP" in texto
    # Leer la metadata de todos los paquetes deja mucha basura: si se junta en
    # el medio de test_setup_window, borra variables de tkinter con la ventana
    # ya cerrada y pytest avisa. Se junta aca.
    import gc
    del texto
    gc.collect()


def test_european_grand_utopia_no_es_el_standalone():
    """Con European Grand Utopia se cargan el y el Grand Utopia original: la
    marca aparte es la que le dice a la web que es Europa, no el mapa de
    Grand Utopia solo."""
    eugu = [{"file": "European Grand Utopia v1.12 by Adyox.scs", "name": "European Grand Utopia"},
            {"file": "GU - Grand Utopia (v1.20d).scs", "name": "Grand Utopia"}]
    assert client.detect_map_mods(eugu) == {**NO_MODS, "grand_utopia": True, "eu_grand_utopia": True}
    con_promods = eugu + [
        {"file": "European Grand Utopia v1.12 for Promods by Adyox.scs",
         "name": "European Grand Utopia for Promods"},
        {"file": "promods-def-v284.scs", "name": "ProMods Definition"}]
    banderas = client.detect_map_mods(con_promods)
    assert banderas["eu_grand_utopia"] and banderas["promods"]
    solo = [{"file": "GU - Grand Utopia (v1.20d).scs", "name": "Grand Utopia"}]
    assert client.detect_map_mods(solo)["eu_grand_utopia"] is False


def test_canada_expansion_no_es_promods_canada():
    """Western/Eastern Canada Expansion es otro mapa que ProMods Canada: con
    la misma marca la web elegiria la variante equivocada."""
    canada = [{"file": "Western_Canada_Expansion_v1.7.3.scs", "name": "Western Canada Expansion v1.7.3"},
              {"file": "Eastern_Canada_Expansion_v1.2.1.scs", "name": "Eastern Canada Expansion v1.2.1"}]
    assert client.detect_map_mods(canada) == {**NO_MODS, "canada_expansion": True}
    # Desde el Workshop el archivo es un numero: alcanza con el nombre
    assert client.detect_map_mods([{"file": "3301234567", "name": "Eastern Canada Expansion v1.2.1"}])["canada_expansion"]
    con_c2c = canada + [{"file": "Western_Canada_C2C_Only_Connections_v1.7.3.scs", "name": "Western Canada C2C Only Connections v1.7.3"},
                        {"file": "Coast_to_Coast_v2.24.61.0.scs", "name": "Coast to Coast v2.24.61.0"}]
    assert client.detect_map_mods(con_c2c) == {**NO_MODS, "canada_expansion": True, "c2c": True}
    pm = [{"file": "promods-canada-def-v164.scs", "name": "ProMods Canada Definition"}]
    assert client.detect_map_mods(pm) == {**NO_MODS, "promods_canada": True}


def test_ats_expansion():
    """ATS Expansion (Sineptorro) tiene variante propia (ats_expansion, y con
    Coast to Coast ats_c2c_expansion): no es ninguna de las de Canada."""
    ae = [{"file": "ATS_Expansion_v23.0_1.61.scs", "name": "ATS Expansion v23.0"}]
    assert client.detect_map_mods(ae) == {**NO_MODS, "ats_expansion": True}
    # Desde el Workshop el archivo es un numero: alcanza con el nombre
    assert client.detect_map_mods([{"file": "3301234568", "name": "ATS Expansion v23.0"}])["ats_expansion"]
    con_c2c = ae + [{"file": "Coast_to_Coast_v2.24.61.2.scs", "name": "Coast to Coast v2.24.61.2"}]
    assert client.detect_map_mods(con_c2c) == {**NO_MODS, "ats_expansion": True, "c2c": True}
    canada = [{"file": "Western_Canada_Expansion_v1.7.3.scs", "name": "Western Canada Expansion v1.7.3"}]
    assert client.detect_map_mods(canada)["ats_expansion"] is False



def test_active_mod_names_sin_repetidos_recortados_y_con_tope():
    mods = [
        {"file": "mapa_sudamerica_v3", "name": "Mapa  Sudamérica", "version": "3.0", "author": "Alguien"},
        {"file": "otro", "name": "Mapa Sudamérica"},
        {"file": "solo_archivo", "name": None},
        {"file": "x", "name": "y" * 200},
    ]
    nombres = client.active_mod_names(mods)
    assert nombres == ["Mapa Sudamérica", "solo_archivo", "y" * client.ACTIVE_MOD_NAME_LEN]
    assert client.active_mod_names(None) is None
    muchos = [{"name": f"mod {i}"} for i in range(client.ACTIVE_MOD_NAMES_MAX + 20)]
    assert len(client.active_mod_names(muchos)) == client.ACTIVE_MOD_NAMES_MAX


def test_dlc_de_mapa_instalados_por_los_archivos_de_la_carpeta(tmp_path):
    raiz = tmp_path / "American Truck Simulator"
    (raiz / "bin" / "win_x64").mkdir(parents=True)
    for nombre in ("dlc_co.scs", "DLC_SD.scs", "dlc_kenworth_w900.scs", "base_map.scs"):
        (raiz / nombre).write_bytes(b"")
    assert client.installed_map_dlcs(str(raiz), "ats") == ["co", "sd"]   # sin camiones ni el base
    assert client.installed_map_dlcs(str(tmp_path / "no-existe"), "ats") is None
    instalaciones = [{"game": "ats", "bin_dir": str(raiz / "bin" / "win_x64")},
                     {"game": "ets2", "bin_dir": str(tmp_path / "no-existe" / "bin" / "win_x64")}]
    # ETS2 sin carpeta legible: no aparece, que no es lo mismo que "ninguno"
    assert client.read_installed_dlcs(instalaciones) == {"ats": ["co", "sd"]}


def test_dlc_de_mapa_los_mismos_ids_que_la_web():
    """Un id que la web no conoce se pierde en silencio: el DLC quedaria
    siempre como "no lo tenes"."""
    pure = (pathlib.Path(__file__).resolve().parent.parent / "docs" / "app" / "pure.js").read_text(encoding="utf-8")
    for game, archivos in client.MAP_DLC_FILES.items():
        for dlc_id in archivos.values():
            assert f"'{dlc_id}'" in pure, (game, dlc_id)


def test_perfil_de_red_publico():
    # "estoy en la misma WiFi y no conecta" (10-10): la red en Publica
    import win_integration
    assert win_integration.perfil_es_publico("Public\r\n") is True
    assert win_integration.perfil_es_publico("Private") is False
    assert win_integration.perfil_es_publico("DomainAuthenticated") is False
    assert win_integration.perfil_es_publico("") is None


def test_lan_anota_cada_ip_remota_una_vez(caplog):
    import logging
    import local_server
    local_server._remotos_vistos.clear()
    with caplog.at_level(logging.INFO):
        local_server.anotar_remoto("127.0.0.1", "pagina (27765)")
        local_server.anotar_remoto("192.168.1.40", "pagina (27765)")
        local_server.anotar_remoto("192.168.1.40", "pagina (27765)")
        local_server.anotar_remoto("192.168.1.40", "datos (27766)")
    lineas = [r.getMessage() for r in caplog.records if r.getMessage().startswith("LAN:")]
    assert lineas == ["LAN: pagina (27765) desde 192.168.1.40", "LAN: datos (27766) desde 192.168.1.40"]


def test_lan_el_tilde_de_compartir_va_al_relay_y_el_estado_vuelve(monkeypatch):
    """El tablero por LAN no habla con el relay: el cliente le pasa el tilde
    de "compartir mi posicion" y le devuelve lo que dice el relay. Antes la
    casilla estaba gris en LAN y no habia como apagarlo (Discord, 20-10)."""
    import asyncio
    import json
    import local_server
    assert local_server.pedido_live_share(json.dumps({"type": "command", "action": "x"})) is None
    assert local_server.pedido_live_share("no es json") is None
    assert local_server.pedido_live_share("[1]") is None
    pedido = {"type": "set_live_share", "enabled": False, "explicit": True, "mapVariant": "ats", "otra": "cosa"}
    assert json.loads(local_server.pedido_live_share(json.dumps(pedido))) == {
        "type": "set_live_share", "enabled": False, "explicit": True, "mapVariant": "ats"}
    assert json.loads(local_server.pedido_live_share('{"type": "set_live_share", "enabled": "si"}'))["enabled"] is False

    # Lo que dice el relay llega por la conexion al relay (handle_control_message)
    vistos = []
    monkeypatch.setattr(client, "on_live_share", vistos.append)
    asyncio.run(client.handle_control_message('{"type": "live_share_state", "enabled": true}', {}, None))
    asyncio.run(client.handle_control_message('{"type": "live_share_state", "enabled": "x"}', {}, None))
    assert vistos == [True]

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=False)
        al_relay = []

        async def mandar(texto):
            al_relay.append(json.loads(texto))
        srv.al_relay = mandar
        # Sin saber que dice el relay: la clave va igual (este cliente reenvia)
        ws = _FakeWs([json.dumps({"type": "set_live_share", "enabled": False, "explicit": True})])
        await srv._handle_viewer(ws)
        assert json.loads(ws.sent[0])["liveShare"] is None
        assert al_relay == [{"type": "set_live_share", "enabled": False, "explicit": True}]

        # El relay dice que comparte: a los tableros conectados y a los que llegan despues
        conectado = _FakeWs([])
        srv.viewers.add(conectado)
        srv.avisar_live_share(True)
        for _ in range(5):
            await asyncio.sleep(0)
        assert conectado.sent == ['{"type": "live_share_state", "enabled": true}']
        srv._drop_viewer(conectado)
        nuevo = _FakeWs([])
        await srv._handle_viewer(nuevo)
        assert json.loads(nuevo.sent[0])["liveShare"] is True
        assert "planRelay" not in json.loads(nuevo.sent[0])  # sin relay ni codigo
    asyncio.run(probar())


def test_lan_le_pasa_el_relay_y_el_codigo_para_el_plan_compartido():
    """El tablero por LAN comparte waypoints, voz y ajustes de ruta por una
    conexion solo de plan al relay: el session_state le dice a donde."""
    import asyncio
    import json
    import local_server

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=False)
        codigo = {"code": "ABCD2345"}
        srv.plan_relay = lambda: {"backend": "wss://relay.example", "code": codigo["code"]}
        ws = _FakeWs([])
        await srv._handle_viewer(ws)
        assert json.loads(ws.sent[0])["planRelay"] == {"backend": "wss://relay.example", "code": "ABCD2345"}
        # Con un codigo nuevo, la proxima conexion lleva ese
        codigo["code"] = "ZZZZ9999"
        otro = _FakeWs([])
        await srv._handle_viewer(otro)
        assert json.loads(otro.sent[0])["planRelay"]["code"] == "ZZZZ9999"
        # Sin codigo todavia (None): sin la clave
        srv.plan_relay = lambda: None
        sin = _FakeWs([])
        await srv._handle_viewer(sin)
        assert "planRelay" not in json.loads(sin.sent[0])
    asyncio.run(probar())


def test_lan_datos_solo_para_las_paginas_del_cliente():
    """El 27766 atiende a la app y a /dash/ servidas por el cliente en el
    27765 (por IP, localhost o el nombre de la PC), no a cualquier pagina."""
    import local_server
    p = local_server.HTTP_PORT
    for bueno in (None, f"http://127.0.0.1:{p}", f"http://localhost:{p}", f"http://[::1]:{p}",
                  f"http://192.168.1.50:{p}", f"http://10.0.0.7:{p}", f"http://172.20.1.2:{p}",
                  f"http://100.101.102.103:{p}", f"http://169.254.10.20:{p}",
                  f"http://DESKTOP-ABC1:{p}", f"http://mi-pc.local:{p}", f"http://mi-pc.lan:{p}"):
        assert local_server.origen_permitido(bueno), bueno
    for malo in ("https://trucksim-dash.com", "http://evil.example", f"http://evil.example:{p}",
                 f"http://8.8.8.8:{p}", f"https://192.168.1.50:{p}", "http://192.168.1.50:8080",
                 "http://127.0.0.1", f"http://casa.fritz.box:{p}", "null", "", "file://"):
        assert not local_server.origen_permitido(malo), malo


def test_pagina_cors_solo_para_los_origenes_que_la_usan():
    """El 27765 le contesta con CORS a trucksim-dash.com (los mapas armados
    en la PC), a las paginas del cliente y a localhost; antes, "*" (19-10)."""
    import local_server
    p = local_server.HTTP_PORT
    for bueno in ("https://trucksim-dash.com", "https://www.trucksim-dash.com", f"http://192.168.1.50:{p}",
                  f"http://127.0.0.1:{p}", "http://localhost:8791", "http://127.0.0.1:8080"):
        assert local_server.origen_cors(bueno) == bueno, bueno
    for malo in (None, "", "null", "https://evil.example", "http://trucksim-dash.com", "http://192.168.1.50:8080",
                 "https://localhost:8791", "http://localhost:abc"):
        assert local_server.origen_cors(malo) is None, malo


def _pagina_lan(monkeypatch, tmp_path):
    """El servidor de paginas de verdad, en 127.0.0.1 y un puerto libre."""
    import http.server
    import local_server
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(tmp_path))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), local_server._StaticHandler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _pedir_pagina(srv, path, headers=None, metodo="GET"):
    import http.client
    c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
    c.request(metodo, path, headers=headers or {})
    r = c.getresponse()
    r.read()
    return r


def test_pagina_preflight_solo_para_los_origenes_que_la_usan(monkeypatch, tmp_path):
    srv = _pagina_lan(monkeypatch, tmp_path)
    try:
        r = _pedir_pagina(srv, "/localmap/ats/vector/x.pmtiles", {"Origin": "https://trucksim-dash.com",
                          "Access-Control-Request-Private-Network": "true"}, "OPTIONS")
        assert r.status == 204
        assert r.getheader("Access-Control-Allow-Origin") == "https://trucksim-dash.com"
        assert r.getheader("Access-Control-Allow-Private-Network") == "true"
        r = _pedir_pagina(srv, "/localmap/ats/vector/x.pmtiles", {"Origin": "https://evil.example"}, "OPTIONS")
        assert r.getheader("Access-Control-Allow-Origin") is None
        assert r.getheader("Access-Control-Allow-Private-Network") is None
    finally:
        srv.shutdown()


def test_show_setup_solo_con_el_header_del_segundo_arranque(monkeypatch, tmp_path):
    """Un <img src=".../__show-setup"> de cualquier web abria Setup; ahora
    hace falta el header que manda _focus_running_instance (19-10)."""
    import local_server
    llamadas = []
    monkeypatch.setattr(local_server, "on_show_setup", lambda: llamadas.append(1))
    srv = _pagina_lan(monkeypatch, tmp_path)
    try:
        assert _pedir_pagina(srv, "/__show-setup").status == 403
        assert _pedir_pagina(srv, "/__show-setup", {"Origin": "https://evil.example"}).status == 403
        assert llamadas == []
        r = _pedir_pagina(srv, "/__show-setup", {local_server.SHOW_SETUP_HEADER: local_server.SHOW_SETUP_VALUE})
        assert r.status == 204 and llamadas == [1]
    finally:
        srv.shutdown()


def test_segundo_arranque_manda_el_header_de_show_setup(monkeypatch):
    import local_server
    import tray_client
    pedidos = []

    class Respuesta:
        status = 204
        def __enter__(self):
            return self
        def __exit__(self, *a):
            return False

    monkeypatch.setattr(tray_client, "urlopen", lambda pedido, timeout: (pedidos.append(pedido), Respuesta())[1])
    assert tray_client._focus_running_instance() is True
    assert pedidos[0].full_url.endswith("/__show-setup")
    assert pedidos[0].get_header(local_server.SHOW_SETUP_HEADER.capitalize()) == local_server.SHOW_SETUP_VALUE


def test_lan_datos_rechaza_el_handshake_de_otro_origen(caplog):
    """Con un servidor de verdad (solo 127.0.0.1, sin pedir el firewall)."""
    import asyncio
    import logging
    import pytest
    import websockets
    from websockets.asyncio.client import connect
    import local_server
    local_server._origenes_rechazados.clear()

    async def saluda(ws):
        await ws.send("hola")

    async def probar():
        async with websockets.serve(saluda, "127.0.0.1", 0,
                                    process_request=local_server._solo_paginas_del_cliente) as srv:
            uri = f"ws://127.0.0.1:{srv.sockets[0].getsockname()[1]}"
            async with connect(uri, origin=f"http://192.168.1.50:{local_server.HTTP_PORT}") as ws:
                assert await ws.recv() == "hola"
            async with connect(uri) as ws:  # sin Origin: no es un navegador
                assert await ws.recv() == "hola"
            for _ in range(2):
                with pytest.raises(websockets.exceptions.InvalidStatus) as err:
                    async with connect(uri, origin="https://evil.example"):
                        pass
                assert err.value.response.status_code == 403
    with caplog.at_level(logging.WARNING):
        asyncio.run(probar())
    avisos = [r.getMessage() for r in caplog.records if "rechazados" in r.getMessage()]
    assert avisos == ["LAN: datos (27766) rechazados a una pagina de https://evil.example"]


def test_lan_en_la_red_al_arrancar_solo_si_ya_se_usaba():
    """Escuchar en la red hace que Windows pida el firewall (y la clave de
    administrador a un usuario estandar, FioJon 18-10): quien recien instala
    no lo ve hasta que prende el modo LAN; quien ya usaba el cliente, sigue."""
    import local_server
    assert local_server.lan_al_arrancar({}) is False  # instalacion nueva
    assert local_server.lan_al_arrancar({"first_run_done": True}) is True  # ya lo usaba: como antes
    assert local_server.lan_al_arrancar({"lan_open": True}) is True
    assert local_server.lan_al_arrancar({"first_run_done": True, "lan_open": False}) is False


class _HttpFalso:
    def __init__(self, addr, handler, escuchas, ocupados=None):
        if ocupados and ocupados.get(addr[0], 0) > 0:
            ocupados[addr[0]] -= 1
            escuchas.append(("ocupado", addr[0]))
            import errno
            raise OSError(errno.EADDRINUSE, "Address already in use")
        self.server_address = addr
        self.cerrado = threading.Event()
        escuchas.append(("http", addr[0]))

    def serve_forever(self):
        self.cerrado.wait(5)

    def shutdown(self):
        self.cerrado.set()

    def server_close(self):
        pass


class _WsFalso:
    def close(self):
        pass

    async def wait_closed(self):
        pass


def _servidor_lan_falso(monkeypatch, escuchas, web=None, ocupados=None):
    """El LocalServer sin abrir puertos de verdad: con 0.0.0.0 Windows le
    pediria el firewall a python.exe al correr los tests. ocupados: host ->
    cuantas veces seguidas el puerto da "en uso" ahi."""
    import websockets
    import local_server
    monkeypatch.setattr(local_server, "refresh_web_cache", web or (lambda: True))
    monkeypatch.setattr(local_server, "ESPERA_REINTENTO_S", 0)
    monkeypatch.setattr(local_server.http.server, "ThreadingHTTPServer",
                        lambda addr, handler: _HttpFalso(addr, handler, escuchas, ocupados))

    async def serve(handler, host, port, process_request=None):
        # El filtro de origen (19-10) va en todos los arranques.
        assert process_request is local_server._solo_paginas_del_cliente
        escuchas.append(("ws", host))
        return _WsFalso()
    monkeypatch.setattr(websockets, "serve", serve)
    return local_server


def test_lan_sin_la_red_escucha_solo_en_esta_pc_y_se_abre_al_pedirlo(monkeypatch):
    import asyncio
    escuchas = []
    local_server = _servidor_lan_falso(monkeypatch, escuchas)

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=False)
        await srv.start()
        assert escuchas == [("http", "127.0.0.1"), ("ws", "127.0.0.1")]
        await srv.abrir_a_la_red()
        assert escuchas[2:] == [("http", "0.0.0.0"), ("ws", "0.0.0.0")]
        assert srv.en_la_red and srv.error is None
        await srv.abrir_a_la_red()  # ya abierto: no vuelve a escuchar
        assert len(escuchas) == 4
    asyncio.run(probar())


def test_lan_abierto_mientras_baja_la_web_escucha_una_sola_vez_en_la_red(monkeypatch):
    """Prender desde Setup en los primeros segundos (la web todavia se baja):
    sin cuidado escuchaba dos veces en el mismo puerto y la segunda fallaba."""
    import asyncio
    escuchas = []
    bajando = threading.Event()
    seguir = threading.Event()

    def web_lenta():
        bajando.set()
        seguir.wait(5)
        return True
    local_server = _servidor_lan_falso(monkeypatch, escuchas, web_lenta)

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=False)
        arranque = asyncio.create_task(srv.start())
        await asyncio.to_thread(bajando.wait, 5)
        await srv.abrir_a_la_red()
        seguir.set()
        await arranque
        assert escuchas == [("http", "0.0.0.0"), ("ws", "0.0.0.0")]
    asyncio.run(probar())


def test_lan_se_apaga_y_vuelve_a_escuchar_solo_en_esta_pc(monkeypatch):
    """Quien ya lo usaba (o lo prendio sin querer) lo puede apagar: deja de
    escuchar en la red y Windows no tiene mas nada que preguntar."""
    import asyncio
    escuchas = []
    local_server = _servidor_lan_falso(monkeypatch, escuchas)

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=True)
        await srv.start()
        await srv.cerrar_a_la_red()
        assert escuchas == [("http", "0.0.0.0"), ("ws", "0.0.0.0"), ("http", "127.0.0.1"), ("ws", "127.0.0.1")]
        assert not srv.en_la_red and srv.error is None
        await srv.cerrar_a_la_red()  # ya apagado: nada
        assert len(escuchas) == 4
    asyncio.run(probar())


def test_lan_al_abrir_reintenta_si_el_puerto_sigue_tomado(monkeypatch):
    """Las conexiones de 127.0.0.1 recien cerradas quedan en TIME_WAIT: el
    primer intento en 0.0.0.0 puede dar "en uso" y al rato no."""
    import asyncio
    escuchas = []
    local_server = _servidor_lan_falso(monkeypatch, escuchas, ocupados={"0.0.0.0": 1})

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=False)
        await srv.start()
        await srv.abrir_a_la_red()
        assert escuchas[2:] == [("ocupado", "0.0.0.0"), ("http", "0.0.0.0"), ("ws", "0.0.0.0")]
        assert srv.error is None and not srv.port_in_use
    asyncio.run(probar())


def test_lan_si_no_puede_abrir_vuelve_a_esta_pc_y_dice_por_que(monkeypatch):
    """Sin la red no se puede quedar sin nada: "Abrir aca", los mapas armados
    y /__show-setup necesitan 127.0.0.1. El error queda para Setup."""
    import asyncio
    escuchas = []
    local_server = _servidor_lan_falso(monkeypatch, escuchas, ocupados={"0.0.0.0": 99})

    async def probar():
        srv = local_server.LocalServer({}, en_la_red=False)
        await srv.start()
        await srv.abrir_a_la_red()
        intentos = 1 + local_server.REINTENTOS_EN_LA_RED
        assert escuchas[2:] == [("ocupado", "0.0.0.0")] * intentos + [("http", "127.0.0.1"), ("ws", "127.0.0.1")]
        assert srv.en_la_red and srv.port_in_use and srv.error
        assert srv.http_server is not None and srv.ws_server is not None
    asyncio.run(probar())


def test_lan_la_bandeja_lo_prende_y_main_decide_antes_de_guardar_first_run(monkeypatch):
    import inspect
    import tray_client
    abiertos = []
    monkeypatch.setattr(tray_client, "abrir_modo_lan", lambda: abiertos.append(1))
    monkeypatch.setattr(tray_client, "show_text_dialog", lambda *a, **k: None)
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", False)
    tray_client.show_lan_menu_item(None, None)
    assert abiertos == [1]
    monkeypatch.setattr(tray_client.state, "lan_en_la_red", True)
    tray_client.show_lan_menu_item(None, None)
    assert abiertos == [1]
    # Si se decide despues de guardar first_run_done (o en el hilo del loop,
    # que corre a la par), una instalacion nueva pasa por usuaria vieja y
    # vuelve el pedido del firewall.
    fuente = inspect.getsource(tray_client.main)
    decide = fuente.index("lan_al_arrancar(")
    assert decide < fuente.index("start_asyncio_thread(") < fuente.index('settings["first_run_done"] = True')


def test_las_partidas_se_buscan_en_documentos_y_en_steam(monkeypatch, tmp_path):
    """El cableado: sin la carpeta de Steam, con un perfil de Steam Cloud no
    se lee ninguna partida (hasta la 1.5.46 era asi)."""
    import inspect
    import tray_client
    monkeypatch.setattr(tray_client.client_lib, "documents_folder", lambda: str(tmp_path / "Documentos"))
    monkeypatch.setattr(tray_client.plugin_installer, "steam_roots", lambda: [str(tmp_path / "Steam")])
    vigia = tray_client.vigia_de_partidas()
    assert vigia.documentos == str(tmp_path / "Documentos") and vigia.raices_steam == [str(tmp_path / "Steam")]
    assert "vigia_de_partidas()" in inspect.getsource(tray_client.vigilar_partidas)


def test_el_estado_dice_si_lee_la_partida(monkeypatch):
    """readSaves del client_status: la web avisa con una ruta en el GPS del
    juego que no puede seguir si esta apagado o sin contestar. Contestar lo
    cambia enseguida y el estado se vuelve a mandar (publish_status lo tiene
    en la clave)."""
    import inspect
    import json
    import tray_client
    guardados = {}
    monkeypatch.setattr(tray_client.win_integration, "load_settings", lambda: dict(guardados))
    monkeypatch.setattr(tray_client.win_integration, "save_settings", lambda s: guardados.update(s))
    monkeypatch.setattr(tray_client.state, "leer_partidas", None)
    assert json.loads(tray_client.status_message())["readSaves"] is None
    tray_client.guardar_leer_partidas(False)
    assert json.loads(tray_client.status_message())["readSaves"] is False
    tray_client.guardar_leer_partidas(True)
    assert json.loads(tray_client.status_message())["readSaves"] is True
    assert "state.leer_partidas" in inspect.getsource(tray_client.telemetry_loop)
    # Al arrancar sale de lo guardado, antes de conectar
    fuente = inspect.getsource(tray_client.main)
    assert fuente.index("estado_del_ajuste(") < fuente.index("start_asyncio_thread(")


def _cuerpo_del_issue(url):
    import urllib.parse
    return urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["body"][0]


def test_issue_sin_armado_fallido_va_como_antes():
    import tray_client
    url = tray_client.issue_url(["- Client version: 1.5.36"], "linea 1\nlinea 2\n")
    assert _cuerpo_del_issue(url) == "\n".join([
        "- Client version: 1.5.36", "", "Last log lines:", "```", "linea 1", "linea 2", "```", "</details>"])


def test_issue_con_build_log_entra_en_la_url_recortando_primero_el_truckdash_log():
    """#142 y #157: el truckdash.log solo dice "parser.mjs failed" y el
    motivo esta en el build.log. Con los dos, la URL no pasa de ~8 KB: se
    recorta el truckdash.log desde arriba, despues el build.log."""
    import tray_client
    diagnostico = [f"- Linea de diagnostico {i}" for i in range(8)]
    log = [f"2026-10-31 18:{i:02d}:09,769 INFO Ventana del juego no encontrada: ['explorer.exe', 'simhub.exe']"
           for i in range(25)]
    log[-1] = "RuntimeError: parser.mjs failed (exit 1), see C:\\TruckDash\\maps\\ats-f6346e0ff771.part\\build.log"
    build = [f"⚠ skipping def/ferry/f{i}.sii - failed to parse: Expecting token of type --> RCurly <-- "
             f"but found --> '}}' <-- (line 3: ferry_connection : conn.f{i} {{)" for i in range(38)]
    build += ["Error: ENOENT: no such file or directory, stat 'C:\\mod\\FREE-TM DAF 2021 XF'", "Node.js v24.19.0"]
    entra = tray_client.issue_url(diagnostico, "\n".join(log[-5:]), "\n".join(build[-5:]))
    cuerpo = _cuerpo_del_issue(entra)
    assert "\n".join(["Map builder log (end of build.log):", "```", *build[-5:], "```", "</details>"]) in cuerpo
    assert "\n".join(log[-5:]) in cuerpo

    url = tray_client.issue_url(diagnostico, "\n".join(log), "\n".join(build))
    assert len(url) <= tray_client.ISSUE_URL_MAX
    cuerpo = _cuerpo_del_issue(url)
    assert cuerpo.startswith("\n".join(diagnostico))
    queda_log = cuerpo.split("Last log lines:\n```\n")[1].split("\n```")[0].splitlines()
    queda_build = cuerpo.split("Map builder log (end of build.log):\n```\n")[1].split("\n```")[0].splitlines()
    assert queda_log == log[-tray_client.ISSUE_LOG_MIN_LINEAS:]
    assert queda_build == build[-len(queda_build):] and len(queda_build) > 10
    # Con una linea mas del build.log ya no entraba
    sin_recortar = tray_client.issue_url(diagnostico, "\n".join(queda_log), "\n".join(build[-len(queda_build) - 1:]),
                                         maximo=10 ** 6)
    assert len(sin_recortar) > tray_client.ISSUE_URL_MAX


def test_reportar_un_problema_suma_el_build_log_del_armado_que_fallo(monkeypatch, tmp_path):
    import time
    import tray_client
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    part = tmp_path / "TruckDash" / "maps" / "ats-f6346e0ff771.part"
    part.mkdir(parents=True)
    (part / "build.log").write_text("$ node parser.mjs\nError: ENOENT: no such file or directory\n"
                                    "    at Object.statSync (node:fs:1795:25)\n\nNode.js v24.19.0\n", encoding="utf-8")
    truckdash_log = tmp_path / "truckdash.log"
    truckdash_log.write_text("ERROR Map build failed\nRuntimeError: parser.mjs failed (exit 1)\n", encoding="utf-8")
    monkeypatch.setattr(tray_client, "LOG_PATH", str(truckdash_log))
    monkeypatch.setattr(tray_client.win_integration, "is_autostart_enabled", lambda: False)
    abiertas = []
    monkeypatch.setattr(tray_client, "abrir_navegador", abiertas.append)
    monkeypatch.setattr(tray_client.state, "map_build", {"game": "ats", "step": "error", "error": "parser.mjs failed",
                                                         "running": False, "started": time.time() - 60})
    tray_client.report_problem(None, None)
    cuerpo = _cuerpo_del_issue(abiertas[0])
    assert "RuntimeError: parser.mjs failed (exit 1)\n```" in cuerpo
    assert "Map builder log (end of build.log):\n```\n$ node parser.mjs\nError: ENOENT" in cuerpo
    assert cuerpo.endswith("\n\nNode.js v24.19.0\n```\n</details>")
    # Si el armado salio bien despues, no va
    monkeypatch.setattr(tray_client.state, "map_build", {"game": "ats", "step": "done", "error": None, "running": False})
    tray_client.report_problem(None, None)
    assert "Map builder log" not in _cuerpo_del_issue(abiertas[1])


def test_web_cache_pisa_los_archivos_en_solo_lectura(monkeypatch, tmp_path, caplog):
    # Un mod (18-10) deja app.js y compania en solo lectura: al volver al
    # cliente oficial, la cache tiene que quedar con lo que se bajo.
    import io
    import logging
    import stat
    import local_server
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(tmp_path))
    monkeypatch.setattr(local_server, "WEB_FILES", ["app/index.html", "app/app.js"])
    monkeypatch.setattr(local_server.red, "abrir", lambda url, timeout: io.BytesIO(b"oficial"))
    (tmp_path / "app").mkdir()
    del_mod = tmp_path / "app" / "app.js"
    del_mod.write_bytes(b"del mod")
    os.chmod(del_mod, stat.S_IREAD)
    try:
        with caplog.at_level(logging.INFO):
            assert local_server.refresh_web_cache() is True
        assert del_mod.read_bytes() == b"oficial"
        assert (tmp_path / "app" / "index.html").read_bytes() == b"oficial"
        assert os.access(del_mod, os.W_OK)
        avisos = [r.getMessage() for r in caplog.records if "solo lectura" in r.getMessage()]
        assert avisos == ["Web cache: estaban en solo lectura y se pisaron igual: app/app.js"]
    finally:
        os.chmod(del_mod, stat.S_IREAD | stat.S_IWRITE)


def test_web_cache_que_no_se_puede_bajar_lo_dice(monkeypatch, tmp_path, caplog):
    """Discord 21-11: desde el 16-11 cada descarga de trucksim-dash.com le fallaba
    (SSL: WRONG_VERSION_NUMBER) y la tablet siguio con la web de ese dia sin que nada
    lo dijera. Queda anotado para Setup y para el session_state LAN."""
    import asyncio
    import io
    import json
    import logging
    import urllib.error
    import local_server
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(tmp_path))
    monkeypatch.setattr(local_server, "WEB_FILES", ["app/index.html", "app/app.js", "app/vendor/x-1.0.js"])
    (tmp_path / "app" / "vendor").mkdir(parents=True)
    (tmp_path / "app" / "index.html").write_bytes(b'<script src="app.js?v=20261116b"></script>')
    (tmp_path / "app" / "vendor" / "x-1.0.js").write_bytes(b"lib")

    def sin_tls(url, timeout):
        raise urllib.error.URLError("[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1010)")
    monkeypatch.setattr(local_server.red, "abrir", sin_tls)
    monkeypatch.setattr(local_server, "copia_vieja", None)
    with caplog.at_level(logging.INFO):
        assert local_server.refresh_web_cache() is True  # sirve la copia de antes
    assert local_server.copia_vieja == {"version": "20261116b", "fecha": "2026-11-16",
                                        "error": "[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1010)"}
    resumen = [r.getMessage() for r in caplog.records if "no se actualizo" in r.getMessage()]
    assert resumen == ["La copia de la web para el modo LAN no se actualizo: fallaron 2 archivos "
                       "([SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1010)); "
                       "los tableros por LAN siguen con la del 2026-11-16"]

    async def estado():
        ws = _FakeWs([])
        await local_server.LocalServer({}, en_la_red=False)._handle_viewer(ws)
        return json.loads(ws.sent[0])
    assert asyncio.run(estado())["webCopy"] == {
        "error": "[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1010)", "version": "20261116b"}

    # Vuelve la red: la pagina pide index.html al abrir y el aviso se va
    monkeypatch.setattr(local_server.red, "abrir",
                        lambda url, timeout: io.BytesIO(b'<script src="app.js?v=20261121a"></script>'))
    assert local_server._refresh_file("app/index.html", str(tmp_path / "app" / "index.html"))
    assert local_server.copia_vieja is None
    assert "webCopy" not in asyncio.run(estado())
    # Y si se vuelve a cortar, otra vez (con la copia nueva)
    monkeypatch.setattr(local_server.red, "abrir", sin_tls)
    assert not local_server._refresh_file("app/index.html", str(tmp_path / "app" / "index.html"))
    assert local_server.copia_vieja["version"] == "20261121a"


def test_web_cache_sin_copia_no_anota_copia_vieja(monkeypatch, tmp_path):
    """Sin ninguna copia, el modo LAN no esta disponible y Setup ya lo dice
    (lan_no_web): no hay "copia del dia tal" que avisar."""
    import local_server
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(tmp_path))
    monkeypatch.setattr(local_server, "WEB_FILES", ["app/index.html"])

    def sin_red(url, timeout):
        raise OSError("sin red")
    monkeypatch.setattr(local_server.red, "abrir", sin_red)
    monkeypatch.setattr(local_server, "copia_vieja", {"error": "de antes"})
    assert local_server.refresh_web_cache() is False
    assert local_server.copia_vieja is None


def _copia_del_exe(tmp_path, version, extra=()):
    """Una copia de la web como la que pone TruckDash.spec adentro del .exe."""
    exe = tmp_path / "exe" / "webcopy"
    (exe / "app" / "vendor").mkdir(parents=True)
    (exe / "data").mkdir()
    (exe / "app" / "index.html").write_bytes(f'<script src="app.js?v={version}"></script>'.encode())
    (exe / "app" / "app.js").write_bytes(f"app {version}".encode())
    (exe / "app" / "vendor" / "x-1.0.js").write_bytes(b"lib del exe")
    (exe / "data" / "pois-ats.json").write_bytes(b'{"del": "exe"}')
    for rel in extra:
        (exe / rel).write_bytes(b"extra")
    return exe


def test_lan_sin_sitio_y_sin_copia_usa_la_del_exe(monkeypatch, tmp_path, caplog):
    """Discord 21-12 (TarahDactleOP): la PC no llegaba a trucksim-dash.com y sin una copia
    de antes el modo LAN no andaba. Ahora sirve la que trae el .exe. Y no se intentan los
    otros 40 archivos: sin el sitio fallan igual, y con un bloqueo que deja la conexion
    colgada eran 15 s cada uno con el modo LAN sin arrancar."""
    import logging
    import urllib.error
    import local_server
    cache = tmp_path / "cache"
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(cache))
    monkeypatch.setattr(local_server, "WEB_FILES", ["app/index.html", "app/app.js", "app/vendor/x-1.0.js"])
    exe = _copia_del_exe(tmp_path, "20261221a")
    monkeypatch.setattr(local_server, "copia_del_exe", lambda: str(exe))
    pedidos = []

    def bloqueado(url, timeout):
        pedidos.append(url)
        raise urllib.error.URLError("[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1010)")
    monkeypatch.setattr(local_server.red, "abrir", bloqueado)
    monkeypatch.setattr(local_server, "copia_vieja", None)
    with caplog.at_level(logging.INFO):
        assert local_server.refresh_web_cache() is True
    assert pedidos == [local_server.WEB_ORIGIN + "/app/index.html"]
    assert (cache / "app" / "app.js").read_bytes() == b"app 20261221a"
    assert (cache / "app" / "vendor" / "x-1.0.js").read_bytes() == b"lib del exe"
    # Setup y el tablero dicen que la PC no llega al sitio y con que copia quedo
    assert local_server.copia_vieja == {"version": "20261221a", "fecha": "2026-12-21",
                                        "error": "[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1010)"}
    assert any("copia de la web que trae el .exe (20261221a)" in r.getMessage() for r in caplog.records)
    assert any("fallaron 3 archivos" in r.getMessage() for r in caplog.records)  # sin intentarlos


def test_un_404_del_sitio_no_corta_los_demas(monkeypatch, tmp_path):
    """Un 404 es que se llego al sitio: los demas archivos se bajan como siempre."""
    import io
    import urllib.error
    import local_server
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(tmp_path))
    monkeypatch.setattr(local_server, "WEB_FILES", ["app/index.html", "app/app.js"])
    monkeypatch.setattr(local_server, "copia_del_exe", lambda: None)

    def abrir(url, timeout):
        if url.endswith("index.html"):
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        return io.BytesIO(b"nuevo")
    monkeypatch.setattr(local_server.red, "abrir", abrir)
    local_server.refresh_web_cache()
    assert (tmp_path / "app" / "app.js").read_bytes() == b"nuevo"


@pytest.mark.parametrize("guardada, gana", [
    ("20261116b", "exe"),     # la guardada es de antes que el .exe
    ("20261221a", "cache"),   # la misma
    ("20261229a", "cache"),   # el sitio salio despues del .exe y se llego a bajar
    (None, "exe"),            # un index.html sin ?v= no se sabe de cuando es
])
def test_lan_sin_sitio_se_queda_con_la_copia_mas_nueva(monkeypatch, tmp_path, guardada, gana):
    import urllib.error
    import local_server
    cache = tmp_path / "cache"
    (cache / "app").mkdir(parents=True)
    script = f'app.js?v={guardada}' if guardada else "app.js"
    (cache / "app" / "index.html").write_bytes(f'<script src="{script}"></script>'.encode())
    (cache / "app" / "app.js").write_bytes(b"app guardada")
    monkeypatch.setattr(local_server, "cache_dir", lambda: str(cache))
    monkeypatch.setattr(local_server, "WEB_FILES", ["app/index.html", "app/app.js"])
    exe = _copia_del_exe(tmp_path, "20261221a")
    monkeypatch.setattr(local_server, "copia_del_exe", lambda: str(exe))

    def sin_red(url, timeout):
        raise urllib.error.URLError("timed out")
    monkeypatch.setattr(local_server.red, "abrir", sin_red)
    assert local_server.refresh_web_cache() is True
    app = (cache / "app" / "app.js").read_bytes()
    assert app == (b"app 20261221a" if gana == "exe" else b"app guardada")


def test_version_mas_nueva_de_la_copia():
    import local_server
    mas_nueva = local_server._version_mas_nueva
    assert mas_nueva("20261221a", "20261116b")
    assert mas_nueva("20261221b", "20261221a")
    assert mas_nueva("20261221aa", "20261221z")  # despues de la z
    assert mas_nueva("20261221a", None)
    assert not mas_nueva("20261221a", "20261221a")
    assert not mas_nueva(None, "20261221a")


def test_pagina_lan_sin_sitio_sirve_lo_que_falta_de_la_copia_del_exe(monkeypatch, tmp_path):
    """En LAN la app pide los POIs al sitio y, si no llega, al cliente: sin el sitio y sin
    tenerlos guardados, van los del .exe. Sin ellos no hay ruta a la empresa del trabajo."""
    import http.client
    import urllib.error
    import local_server
    exe = _copia_del_exe(tmp_path, "20261221a")
    monkeypatch.setattr(local_server, "copia_del_exe", lambda: str(exe))

    def sin_red(url, timeout):
        raise urllib.error.URLError("timed out")
    monkeypatch.setattr(local_server.red, "abrir", sin_red)
    cache = tmp_path / "cache"
    cache.mkdir()
    srv = _pagina_lan(monkeypatch, cache)

    def pedir(path):
        c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
        c.request("GET", path)
        r = c.getresponse()
        return r.status, r.read()
    try:
        assert pedir("/data/pois-ats.json") == (200, b'{"del": "exe"}')
        assert (cache / "data" / "pois-ats.json").exists()
        assert pedir("/data/pois-ets2.json")[0] == 404  # no esta ni en el .exe
        assert pedir("/data/../app/index.html")[0] in (400, 404)
    finally:
        srv.shutdown()


def test_la_copia_del_exe_lleva_la_web_y_los_pois_sin_las_voces():
    import local_server
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    docs = os.path.join(raiz, "docs")
    datos = local_server.datos_para_el_exe(docs)
    llevados = {destino + "/" + os.path.basename(origen) for origen, destino in datos}
    for origen, destino in datos:
        assert os.path.isfile(origen), origen
        assert destino.startswith("webcopy/")
    sin_voces = {r for r in local_server.WEB_FILES if not r.startswith("app/voice/") or r.endswith("voices.json")}
    assert {"webcopy/" + r for r in sin_voces} <= llevados
    assert not any(r.startswith("webcopy/app/voice/") and not r.endswith("voices.json") for r in llevados)
    pois = {r for r in llevados if r.startswith("webcopy/data/pois-")}
    assert "webcopy/data/pois-ats.json" in pois and "webcopy/data/pois-ets2.json" in pois
    assert len(pois) == len([n for n in os.listdir(os.path.join(docs, "data")) if n.startswith("pois-")])
    # Y el .exe la lleva de verdad
    spec = open(os.path.join(raiz, "client", "TruckDash.spec"), encoding="utf-8").read()
    assert "local_server.datos_para_el_exe('../docs')" in spec


def test_copia_del_exe_solo_en_el_exe(monkeypatch, tmp_path):
    import local_server
    monkeypatch.delattr(local_server.sys, "_MEIPASS", raising=False)
    assert local_server.copia_del_exe() is None  # desde el codigo
    monkeypatch.setattr(local_server.sys, "_MEIPASS", str(tmp_path), raising=False)
    assert local_server.copia_del_exe() is None  # un .exe sin la copia
    _copia_del_exe(tmp_path, "20261221a")
    monkeypatch.setattr(local_server.sys, "_MEIPASS", str(tmp_path / "exe"), raising=False)
    assert local_server.copia_del_exe() == os.path.join(str(tmp_path / "exe"), "webcopy")


def test_el_aviso_de_la_copia_vieja_esta_en_todas_las_lenguas():
    import i18n
    for lang, textos in i18n._STRINGS.items():
        aviso = textos.get("lan_copy_old")
        assert aviso and "{err}" in aviso and "{date}" in aviso, lang
        assert "trucksim-dash.com/app" in aviso, lang  # lo que se puede hacer mientras


def test_error_corto_de_la_copia():
    import urllib.error
    import local_server
    assert local_server._error_corto(urllib.error.URLError("timed out")) == "timed out"
    assert local_server._error_corto(OSError("x" * 200)).endswith("...")
    assert len(local_server._error_corto(OSError("x" * 200))) == 120
    assert local_server._error_corto(TimeoutError()) == "TimeoutError"


def test_estado_de_smart_app_control():
    import win_integration
    assert [win_integration.estado_sac(v) for v in (0, 1, 2, 7, None)] == ["off", "on", "evaluation", None, None]


def _juego_con_plugin_que_no_carga(monkeypatch, tmp_path):
    import tray_client
    bin_dir = tmp_path / "bin" / "win_x64"
    (bin_dir / "plugins").mkdir(parents=True)
    (bin_dir / "plugins" / tray_client.plugin_installer.PLUGIN_DLL_NAME).write_bytes(b"MZ")
    info = {"exe_path": str(bin_dir / "eurotrucks2.exe"), "elevated_guess": False}
    monkeypatch.setattr(tray_client.client_lib, "running_game_info", lambda hwnd: info)
    monkeypatch.setattr(tray_client.state, "status_detail", None)
    return tray_client


def test_smart_app_control_prendido_explica_el_plugin_que_no_carga(monkeypatch, tmp_path):
    # Prendido, la DLL sin firma no carga y "reinicia el juego" no servia de
    # nada (18-10). En evaluacion no bloquea: queda el diagnostico de siempre.
    tray_client = _juego_con_plugin_que_no_carga(monkeypatch, tmp_path)
    estados = iter(["on", "evaluation", "off", None])
    monkeypatch.setattr(tray_client.win_integration, "smart_app_control", lambda: next(estados))
    assert tray_client.diagnose_running_game(1) == tray_client.DETAIL_SMART_APP_CONTROL
    for _ in range(3):
        assert tray_client.diagnose_running_game(1) == tray_client.DETAIL_NOT_LOADED


def test_smart_app_control_espera_a_que_cargue_el_juego(monkeypatch, tmp_path):
    # Como "no cargo": mientras el juego arranca el plugin todavia no esta.
    import time
    tray_client = _juego_con_plugin_que_no_carga(monkeypatch, tmp_path)
    monkeypatch.setattr(tray_client.win_integration, "smart_app_control", lambda: "on")
    monkeypatch.setattr(tray_client.client_lib, "find_game_window", lambda: 1)
    monkeypatch.setattr(tray_client, "_juego_visto_desde", time.time())
    assert tray_client.telemetry_status_when_unavailable() == "waiting_game"
    monkeypatch.setattr(tray_client, "_juego_visto_desde", time.time() - tray_client.GAME_LOADING_GRACE_S - 1)
    assert tray_client.telemetry_status_when_unavailable() == "plugin_missing"
    assert tray_client.state.status_detail == tray_client.DETAIL_SMART_APP_CONTROL


def test_cambiar_los_mods_borra_el_fuera_del_mapa_viejo(monkeypatch):
    # Usuario del 10-10: un "fuera del mapa" (falso) dejaba "Build my map" en
    # Setup toda la sesion. Se olvida cuando cambian los mods de ese juego, no
    # con el None de mientras carga el juego.
    import tray_client
    st = tray_client.state
    monkeypatch.setattr(st, "offmap_games", set())
    monkeypatch.setattr(st, "last_known_mods", {})
    monkeypatch.setattr(st, "map_mods", None)
    monkeypatch.setattr(st, "map_mods_read_at", 0)
    lecturas = iter([{"ats": {"c2c": True}}, {"ats": None}, {"ats": {"c2c": True}},
                     {"ats": {"c2c": True, "canada_expansion": True}}])
    monkeypatch.setattr(tray_client.client_lib, "read_map_mods", lambda: next(lecturas))
    monkeypatch.setattr(tray_client.client_lib, "read_active_mod_names", lambda: None)
    monkeypatch.setattr(tray_client.client_lib, "read_mounted_mods", lambda: None)
    monkeypatch.setattr(tray_client, "refresh_local_maps", lambda: False)
    tray_client.refresh_map_mods(force=True)
    st.offmap_games.add("ats")
    tray_client.refresh_map_mods(force=True)   # el juego recarga: None
    tray_client.refresh_map_mods(force=True)   # vuelven los mismos
    assert "ats" in st.offmap_games
    tray_client.refresh_map_mods(force=True)   # cambiaron de verdad
    assert "ats" not in st.offmap_games


def test_lan_sirve_los_glifos_que_pide_la_app():
    # localGlyphs (app.js) pide estos rangos al propio sitio: en LAN sin
    # internet tienen que estar en la cache, y en docs/ para Pages.
    import re
    import local_server

    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    app = open(os.path.join(raiz, "docs", "app", "app.js"), encoding="utf-8").read()
    rangos = re.findall(r"'(\d+-\d+)'", re.search(r"LOCAL_GLYPH_RANGES = new Set\(\[([^\]]*)\]", app).group(1))
    carpeta = re.search(r"vendor/(glyphs-[a-z0-9-]+)/", app).group(1)
    assert len(rangos) >= 5
    for r in rangos:
        rel = f"app/vendor/{carpeta}/{r}.pbf"
        assert rel in local_server.WEB_FILES, rel
        assert os.path.exists(os.path.join(raiz, "docs", *rel.split("/"))), rel


def test_lan_sirve_los_paquetes_de_voz_del_catalogo():
    # El catalogo dice que paquete pide cada voz: sin el en WEB_FILES, en LAN sin
    # internet la guia queda muda. Los de antes no, que se bajarian para nada.
    import json
    import local_server

    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(raiz, "docs", "app", "voice", "voices.json"), encoding="utf-8") as f:
        pide = {f"app/voice/{v['file']}" for v in json.load(f)["voices"] if not v.get("system")}
    sirve = {rel for rel in local_server.WEB_FILES if rel.startswith("app/voice/")}
    assert sirve == pide | {"app/voice/voices.json"}
    for rel in pide:
        assert os.path.exists(os.path.join(raiz, "docs", *rel.split("/"))), rel


def test_log_job_change_solo_cuando_cambia(monkeypatch, caplog):
    """El log dice que manda el SDK al tomar el trabajo y al enganchar (06-11)."""
    import logging
    monkeypatch.setattr(client, "_last_job_log", None)
    trabajo = {"onJob": True, "jobMarket": "freight_market", "compSrcId": "ts_atlas", "citySrcId": "bilbao",
               "compDstId": "acc", "cityDstId": "santander", "isCargoLoaded": True,
               "routeDistance": 4000.0, "trailer": [{"attached": False}]}
    with caplog.at_level(logging.INFO):
        client.log_job_change({"onJob": False, "routeDistance": 4000.0})
        client.log_job_change({"onJob": False, "routeDistance": 3900.0})  # los km solos no cuentan
        client.log_job_change(trabajo)
        client.log_job_change({**trabajo, "routeDistance": 3000.0})
        client.log_job_change({**trabajo, "trailer": [{"attached": True}]})
    lineas = [r.getMessage() for r in caplog.records if r.getMessage().startswith("Trabajo:")]
    assert lineas == [
        "Trabajo: ninguno, carga no, remolque no, GPS del juego 4.0 km",
        "Trabajo: freight_market, ts_atlas@bilbao -> acc@santander, carga si, remolque no, GPS del juego 4.0 km",
        "Trabajo: freight_market, ts_atlas@bilbao -> acc@santander, carga si, remolque si, GPS del juego 4.0 km",
    ]


def test_el_destino_fuera_del_mapa_llega_a_la_bandeja(monkeypatch):
    """La web manda el nombre del lugar: lo que no sirva no llega al aviso."""
    import asyncio
    import json
    vistos = []
    monkeypatch.setattr(client, "on_offmap_place", lambda game, place: vistos.append((game, place)))

    def mandar(**campos):
        asyncio.run(client.handle_control_message(json.dumps({"type": "offmap_place", **campos}), {}, None))

    mandar(game="ets2", place=" Kherson ")
    mandar(game="ats", place="x" * 500)
    mandar(game="otro", place="Kherson")
    mandar(game="ets2", place="   ")
    mandar(game="ets2", place=5)
    mandar(game="ets2")
    assert vistos == [("ets2", "Kherson"), ("ats", "x" * client.OFFMAP_PLACE_MAX)]


def _datos_del_juego(raiz, nombre, fecha=None):
    carpeta = raiz / nombre
    (carpeta / "mod").mkdir(parents=True)
    (carpeta / "profiles" / "A").mkdir(parents=True)
    (carpeta / "profiles" / "A" / "controls.sii").write_text("", encoding="utf-8")
    if fecha:
        (carpeta / "game.log.txt").write_text("", encoding="utf-8")
        os.utime(carpeta / "game.log.txt", (fecha, fecha))
    return carpeta


def test_la_carpeta_de_datos_elegida_y_la_vuelta_a_documentos(monkeypatch, tmp_path):
    """Discord 26-12: con -homedir el log no esta en Documentos. Manda el log mas
    nuevo: un log viejo en Documentos no tapa la elegida, y al dejar -homedir se
    vuelve solo."""
    docs, otra = tmp_path / "Docs", tmp_path / "D [juegos]"
    nombre = "Euro Truck Simulator 2"
    monkeypatch.setattr(client, "documents_folder", lambda: str(docs))
    monkeypatch.setattr(client, "carpetas_elegidas", {"ets2": str(otra)})
    # El disco no esta: Documentos.
    assert client.documents_for("ets2") == str(docs)
    _datos_del_juego(otra, nombre, 2_000_000)
    _datos_del_juego(docs, nombre, 1_000_000)
    assert client.game_log_paths()["ets2"] == str(otra / nombre / "game.log.txt")
    assert client.game_log_paths()["ats"].startswith(str(docs))
    assert client.find_controls_sii_files() == [str(otra / nombre / "profiles" / "A" / "controls.sii")]
    os.utime(docs / nombre / "game.log.txt", (3_000_000, 3_000_000))
    assert client.documents_for("ets2") == str(docs)


def test_que_carpeta_de_datos_se_eligio(tmp_path):
    ets2 = _datos_del_juego(tmp_path, "Euro Truck Simulator 2", 1_000_000)
    _datos_del_juego(tmp_path, "American Truck Simulator")
    raiz = str(tmp_path)
    assert client.carpetas_de_datos_en(raiz) == {"ets2": raiz, "ats": raiz}
    assert client.carpetas_de_datos_en(str(ets2)) == {"ets2": raiz}
    assert client.carpetas_de_datos_en(str(ets2 / "mod")) == {"ets2": raiz}
    # La de instalacion de Steam se llama igual, y otra cualquiera al lado.
    steam = tmp_path / "common" / "Euro Truck Simulator 2"
    (steam / "bin").mkdir(parents=True)
    assert client.carpetas_de_datos_en(str(steam)) == {}
    assert client.carpetas_de_datos_en(str(tmp_path / "common")) == {}
