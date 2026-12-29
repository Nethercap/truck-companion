"""
Tests automatizados del backend. Usan TestClient (sin levantar un server real)
y mockean `_r2_client` para que `_load_stats`/`_save_stats` nunca toquen R2 de
verdad: cada test arranca con `main._stats_cache = None` y un dict en memoria.
"""

import importlib

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def main(monkeypatch):
    """Reimporta main.py con ADMIN_KEY fijo y R2 deshabilitado (sin credenciales)."""
    monkeypatch.setenv("ADMIN_KEY", "test-admin-key")
    monkeypatch.delenv("R2_ENDPOINT", raising=False)
    monkeypatch.delenv("R2_ACCESS_KEY_ID", raising=False)
    monkeypatch.delenv("R2_SECRET_ACCESS_KEY", raising=False)
    import main as main_module

    importlib.reload(main_module)
    return main_module


@pytest.fixture
def client(main):
    """Todas las conexiones del test en el mismo event loop, como en
    produccion (uvicorn). Sin portal compartido, TestClient corre cada
    websocket_connect en un loop y un thread propios, y el relay manda de una
    conexion a otra (web -> cliente, cliente -> web): cruzar threads sobre los
    streams de anyio a veces perdia el mensaje y el test se colgaba (CI del
    10-10, test_el_aviso_de_fuera_del_mapa_llega_al_cliente). Sin entrar al
    TestClient con "with", que ademas correria los startup del relay."""
    from anyio.from_thread import start_blocking_portal
    c = TestClient(main.app)
    with start_blocking_portal(**c.async_backend) as portal:
        c.portal = portal
        yield c
        c.portal = None


def test_health(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_health_connected_clients_only_counts_sessions_with_client_ws(client, main):
    main.sessions["AAAAAAAA"] = main.Session("AAAAAAAA")  # sin client_ws (solo pairing code emitido)
    connected = main.Session("BBBBBBBB")
    connected.client_ws = object()
    main.sessions["BBBBBBBB"] = connected
    resp = client.get("/health")
    body = resp.json()
    assert body["active_sessions"] == 2
    assert body["connected_clients"] == 1


def test_pair_new_returns_unique_code(client, main):
    resp = client.post("/pair/new")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["code"]) == main.PAIRING_CODE_LENGTH
    assert body["code"] in main.sessions


def test_generate_code_avoids_collisions(main):
    main.sessions["AAAAAAAA"] = main.Session("AAAAAAAA")
    codes = {main.generate_code() for _ in range(50)}
    assert "AAAAAAAA" not in codes


def test_rate_limit_blocks_after_max_attempts(main):
    ip = "1.2.3.4"
    for _ in range(main.RATE_LIMIT_MAX_ATTEMPTS):
        assert main.check_rate_limit(ip) is True
    assert main.check_rate_limit(ip) is False


def test_rate_limit_is_per_ip(main):
    for _ in range(main.RATE_LIMIT_MAX_ATTEMPTS):
        main.check_rate_limit("1.1.1.1")
    assert main.check_rate_limit("2.2.2.2") is True


def test_cleanup_expired_sessions_removes_only_unconnected_and_old(main):
    import time

    fresh = main.Session("FRESH000")
    stale = main.Session("STALE000")
    stale.created_at = time.time() - main.PAIRING_CODE_TTL_SECONDS - 1
    connected_stale = main.Session("CONN0000")
    connected_stale.created_at = time.time() - main.PAIRING_CODE_TTL_SECONDS - 1
    connected_stale.client_ws = object()

    main.sessions.update(
        {"FRESH000": fresh, "STALE000": stale, "CONN0000": connected_stale}
    )
    main.cleanup_expired_sessions()

    assert "FRESH000" in main.sessions
    assert "STALE000" not in main.sessions
    assert "CONN0000" in main.sessions  # tiene client_ws, no se limpia aunque sea vieja


def test_admin_stats_requires_correct_key(client):
    assert client.get("/admin/stats").status_code == 403
    assert client.get("/admin/stats", headers={"X-Admin-Key": "wrong"}).status_code == 403
    resp = client.get("/admin/stats", headers={"X-Admin-Key": "test-admin-key"})
    assert resp.status_code == 200


def test_admin_stats_includes_live_active_sessions(client, main):
    main.sessions["AAAAAAAA"] = main.Session("AAAAAAAA")
    main.sessions["BBBBBBBB"] = main.Session("BBBBBBBB")
    resp = client.get("/admin/stats", headers={"X-Admin-Key": "test-admin-key"})
    assert resp.json()["active_sessions"] == 2


def test_admin_stats_403_when_admin_key_not_configured(client, main, monkeypatch):
    monkeypatch.setattr(main, "ADMIN_KEY", None)
    resp = client.get("/admin/stats", headers={"X-Admin-Key": "anything"})
    assert resp.status_code == 403


def test_stats_seed_updates_numeric_and_list_fields(client, main):
    headers = {"X-Admin-Key": "test-admin-key"}
    resp = client.post(
        "/admin/stats/seed",
        json={
            "total_sessions": 42,
            "latest_client_version": "1.0.1",
            "latest_jobs": [{"revenue": 100}] * 10,
        },
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_sessions"] == 42
    assert body["latest_client_version"] == "1.0.1"
    # se trunca a LATEST_JOBS_MAX aunque se manden mas
    assert len(body["latest_jobs"]) == main.LATEST_JOBS_MAX


def test_stats_seed_ignores_unknown_and_wrong_typed_fields(client, main):
    headers = {"X-Admin-Key": "test-admin-key"}
    resp = client.post(
        "/admin/stats/seed",
        json={"total_sessions": "not-a-number", "some_random_field": 123},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "some_random_field" not in body
    assert body.get("total_sessions", 0) != "not-a-number"


def test_stats_public_defaults_to_zero(client):
    resp = client.get("/stats/public")
    assert resp.status_code == 200
    body = resp.json()
    assert body == {
        "total_sessions": 0,
        "jobs_delivered": 0,
        "total_revenue": 0,
        "latest_jobs": [],
    }


def test_record_session_started_increments_totals(main):
    main.record_session_started()
    main.record_session_started()
    stats = main._load_stats()
    assert stats["total_sessions"] == 2
    assert sum(stats["daily"].values()) == 2


def test_record_job_delivered_tracks_revenue_and_latest(main):
    main.record_job_delivered({"revenue": 1500, "cargo": "Steel"})
    main.record_job_delivered({"revenue": 500, "cargo": "Wood"})
    stats = main._load_stats()
    assert stats["jobs_delivered"] == 2
    assert stats["total_revenue"] == 2000
    assert stats["latest_jobs"][0]["cargo"] == "Wood"  # el mas reciente va primero


def test_record_job_delivered_ignores_duplicate_within_window(main):
    # Dos procesos del cliente (dos pairing codes) reportando la misma
    # entrega real - mismo route/cargo/pay/distancia, sin pasar por la misma
    # Session (ese guard no alcanza aca), pero el fingerprint global si lo
    # detecta y lo descarta.
    job = {
        "citySrc": "Bakersfield",
        "cityDst": "Santa Cruz",
        "cargo": "Scaffolding",
        "revenue": 11295,
        "distanceKm": 525,
    }
    main.record_job_delivered(job)
    main.record_job_delivered(dict(job))  # duplicado exacto
    stats = main._load_stats()
    assert stats["jobs_delivered"] == 1
    assert stats["total_revenue"] == 11295
    assert len(stats["latest_jobs"]) == 1


def test_record_job_delivered_allows_same_route_after_window(main, monkeypatch):
    job = {
        "citySrc": "Bakersfield",
        "cityDst": "Santa Cruz",
        "cargo": "Scaffolding",
        "revenue": 11295,
        "distanceKm": 525,
    }
    main.record_job_delivered(job)
    # simula que paso mas tiempo que la ventana de dedupe
    stats = main._load_stats()
    stats["_last_job_time"] -= main.JOB_DEDUPE_WINDOW_SECONDS + 1
    main.record_job_delivered(dict(job))
    stats = main._load_stats()
    assert stats["jobs_delivered"] == 2


def test_notify_discord_job_delivered_noop_without_webhook_url(main, monkeypatch):
    monkeypatch.setattr(main, "DISCORD_WEBHOOK_URL", None)
    called = []
    monkeypatch.setattr(main.urllib.request, "urlopen", lambda *a, **k: called.append(1))
    main.notify_discord_job_delivered({"citySrc": "A", "cityDst": "B"})
    assert called == []


def test_notify_discord_job_delivered_posts_embed_with_job_fields(main, monkeypatch):
    monkeypatch.setattr(main, "DISCORD_WEBHOOK_URL", "https://discord.com/api/webhooks/fake")
    captured = {}

    class FakeResponse:
        def close(self):
            pass

    def fake_urlopen(req, timeout=10):
        captured["url"] = req.full_url
        captured["body"] = main.json.loads(req.data)
        return FakeResponse()

    monkeypatch.setattr(main.urllib.request, "urlopen", fake_urlopen)
    main.notify_discord_job_delivered({
        "citySrc": "Bakersfield", "cityDst": "Santa Cruz",
        "truckBrand": "Kenworth", "truckName": "T680",
        "cargo": "Scaffolding", "revenue": 11295, "distanceKm": 525, "game": "ats",
    })
    embed = captured["body"]["embeds"][0]
    assert embed["title"] == "Bakersfield -> Santa Cruz"
    fields = {f["name"]: f["value"] for f in embed["fields"]}
    assert fields["Truck"] == "Kenworth T680"
    assert fields["Cargo"] == "Scaffolding"
    assert fields["Game"] == "ATS"
    assert fields["Distance"] == "525 km"
    assert fields["Pay"] == "$11,295"


def test_notify_discord_job_delivered_swallows_network_errors(main, monkeypatch):
    monkeypatch.setattr(main, "DISCORD_WEBHOOK_URL", "https://discord.com/api/webhooks/fake")

    def raise_error(*a, **k):
        raise OSError("network down")

    monkeypatch.setattr(main.urllib.request, "urlopen", raise_error)
    # no debe lanzar - solo loguear
    main.notify_discord_job_delivered({"citySrc": "A", "cityDst": "B"})


def test_record_job_delivered_calls_discord_notify(main, monkeypatch):
    called = []
    monkeypatch.setattr(main, "notify_discord_job_delivered", lambda job_info: called.append(job_info))
    job = {"citySrc": "A", "cityDst": "B", "cargo": "X", "revenue": 100, "distanceKm": 10}
    main.record_job_delivered(job)
    assert len(called) == 1
    assert called[0]["cityDst"] == "B"


def test_broadcast_live_positions_filters_by_variant_and_excludes_self(main):
    import asyncio

    class FakeWs:
        def __init__(self):
            self.sent = []

        async def send_text(self, text):
            self.sent.append(text)

    async def run():
        s1 = main.Session("AAAAAAAA")
        s1.share_position = True
        s1.map_variant = "ats_promods"
        s1.last_position = {"x": 1.0, "z": 2.0, "ts": main.time.time()}
        ws1 = FakeWs()
        s1.viewer_ws_list = [ws1]

        s2 = main.Session("BBBBBBBB")
        s2.share_position = True
        s2.map_variant = "ats_promods"
        s2.last_position = {"x": 3.0, "z": 4.0, "ts": main.time.time()}

        s3 = main.Session("CCCCCCCC")  # otra variante de mapa, no deberia verse
        s3.share_position = True
        s3.map_variant = "ets2"
        s3.last_position = {"x": 9.0, "z": 9.0, "ts": main.time.time()}

        main.sessions.update({s1.code: s1, s2.code: s2, s3.code: s3})
        main.broadcast_live_positions()
        await asyncio.sleep(0)  # deja correr los create_task del broadcast

        assert len(ws1.sent) == 1
        body = main.json.loads(ws1.sent[0])
        assert body["type"] == "live_players"
        # id publico, nunca el codigo de pairing (con el codigo se le mandan comandos al camion)
        assert [p["id"] for p in body["players"]] == [s2.public_id]
        assert "BBBBBBBB" not in ws1.sent[0]

    asyncio.run(run())


def test_broadcast_live_positions_recorta_a_cada_uno_sin_romper_el_json(main):
    """El mensaje de cada sesion se arma recortando la lista compartida:
    tiene que salir JSON valido con todos menos uno mismo, sea el primero,
    uno del medio, el ultimo o el unico del mapa."""
    import asyncio

    class FakeWs:
        def __init__(self):
            self.sent = []

        async def send_text(self, text):
            self.sent.append(text)

    async def run():
        ahora = main.time.time()
        grupo = []
        for i, codigo in enumerate(["AAAAAAAA", "BBBBBBBB", "CCCCCCCC"]):
            s = main.Session(codigo)
            s.share_position = True
            s.map_variant = "ets2"
            s.last_position = {"x": 1000.123456789 * (i + 1), "z": -2.0 * i, "ts": ahora}
            s.viewer_ws_list = [FakeWs()]
            grupo.append(s)
        solo = main.Session("DDDDDDDD")
        solo.share_position = True
        solo.map_variant = "ats"
        solo.last_position = {"x": 5.0, "z": 5.0, "ts": ahora}
        solo.viewer_ws_list = [FakeWs()]

        main.sessions.update({s.code: s for s in grupo + [solo]})
        main.broadcast_live_positions()
        await asyncio.sleep(0)

        for s in grupo:
            (texto,) = s.viewer_ws_list[0].sent
            body = main.json.loads(texto)
            assert body["type"] == "live_players"
            assert [p["id"] for p in body["players"]] == [
                o.public_id for o in grupo if o is not s]
        primero = main.json.loads(grupo[1].viewer_ws_list[0].sent[0])["players"][0]
        assert primero == {"id": grupo[0].public_id, "x": 1000.1, "z": 0.0}
        assert main.json.loads(solo.viewer_ws_list[0].sent[0])["players"] == []

    asyncio.run(run())


def test_broadcast_live_positions_excludes_not_sharing_and_stale(main):
    import asyncio

    class FakeWs:
        def __init__(self):
            self.sent = []

        async def send_text(self, text):
            self.sent.append(text)

    async def run():
        viewer = main.Session("AAAAAAAA")
        viewer.share_position = True
        viewer.map_variant = "ats"
        viewer.last_position = {"x": 0.0, "z": 0.0, "ts": main.time.time()}
        ws = FakeWs()
        viewer.viewer_ws_list = [ws]

        not_sharing = main.Session("BBBBBBBB")
        not_sharing.share_position = False
        not_sharing.map_variant = "ats"
        not_sharing.last_position = {"x": 1.0, "z": 1.0, "ts": main.time.time()}

        stale = main.Session("CCCCCCCC")
        stale.share_position = True
        stale.map_variant = "ats"
        stale.last_position = {"x": 2.0, "z": 2.0, "ts": main.time.time() - main.LIVE_POSITION_STALE_SECONDS - 1}

        main.sessions.update({viewer.code: viewer, not_sharing.code: not_sharing, stale.code: stale})
        main.broadcast_live_positions()
        await asyncio.sleep(0)

        assert len(ws.sent) == 1
        body = main.json.loads(ws.sent[0])
        assert body["players"] == []

    asyncio.run(run())


def test_set_live_share_via_websocket_updates_session(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as ws:
        ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": True, "mapVariant": "ats_promods"}))
        # No hay nada que leer de vuelta - se confirma via el estado de la sesion.
        import time as _time
        _time.sleep(0.05)
        session = main.sessions[code]
        assert session.share_position is True
        assert session.map_variant == "ats_promods"

        ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": False}))
        _time.sleep(0.05)
        assert session.share_position is False
        assert session.map_variant is None


def test_version_endpoint_defaults(client, main):
    resp = client.get("/version")
    assert resp.status_code == 200
    body = resp.json()
    assert body["latest_client_version"] == main.DEFAULT_CLIENT_VERSION
    assert body["download_url"] == main.CLIENT_DOWNLOAD_URL


def test_viewer_receives_session_state_on_connect_and_when_client_connects(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        first = main.json.loads(viewer.receive_text())
        assert first == {"type": "session_state", "client_connected": False, "client_status": None, "obs_overlay": False}
        # Y enseguida el estado real de "compartir posicion"
        assert main.json.loads(viewer.receive_text()) == {"type": "live_share_state", "enabled": False}

        with client.websocket_connect(f"/ws/client/{code}") as local_client:
            connected = main.json.loads(viewer.receive_text())
            assert connected["type"] == "session_state"
            assert connected["client_connected"] is True

            local_client.send_text(main.json.dumps({"type": "client_status", "status": "waiting_game", "game": None, "clientVersion": "1.3.0"}))
            relayed = main.json.loads(viewer.receive_text())
            assert relayed["type"] == "client_status"
            assert relayed["status"] == "waiting_game"
            assert main.sessions[code].last_client_status["status"] == "waiting_game"

        disconnected = main.json.loads(viewer.receive_text())
        assert disconnected["client_connected"] is False
        # El ultimo estado se conserva para un viewer que llegue despues
        assert disconnected["client_status"]["status"] == "waiting_game"


def test_el_aviso_de_fuera_del_mapa_llega_al_cliente(client, main):
    """La web avisa "offmap" y el cliente ofrece armar el mapa en la PC."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        viewer.receive_text()
        viewer.receive_text()  # live_share_state
        with client.websocket_connect(f"/ws/client/{code}") as local_client:
            viewer.receive_text()
            assert main.json.loads(local_client.receive_text()) == {"type": "live_share_state", "enabled": False}
            assert main.json.loads(local_client.receive_text()) == {"type": "viewers", "count": 1}
            aviso = {"type": "offmap", "game": "ats"}
            viewer.send_text(main.json.dumps(aviso))
            assert main.json.loads(local_client.receive_text()) == aviso
            # Lo mismo con el destino del trabajo, con el camion dentro del mapa
            aviso = {"type": "offmap_place", "game": "ets2", "place": "Kherson"}
            viewer.send_text(main.json.dumps(aviso))
            assert main.json.loads(local_client.receive_text()) == aviso


def test_el_overlay_de_obs_recibe_el_giro_del_tablero(client, main):
    """El overlay de OBS (?role=obs) avisa que esta mirando: las pestanas se
    enteran por session_state y el nav_hud del tablero le llega al overlay,
    no a las otras pestanas. Cuando se va, vuelve a obs_overlay false."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as tablero:
        estado = main.json.loads(tablero.receive_text())
        assert estado["type"] == "session_state" and estado["obs_overlay"] is False
        tablero.receive_text()  # live_share_state
        with client.websocket_connect(f"/ws/live/{code}") as otra:
            otra.receive_text()
            otra.receive_text()
            with client.websocket_connect(f"/ws/live/{code}?role=obs") as obs:
                assert main.json.loads(tablero.receive_text())["obs_overlay"] is True
                assert main.json.loads(otra.receive_text())["obs_overlay"] is True
                assert main.json.loads(obs.receive_text())["obs_overlay"] is True
                obs.receive_text()  # live_share_state
                giro = {"type": "nav_hud", "turn": "x", "turnInfo": {"kind": "turn", "direction": "left", "meters": 400}}
                tablero.send_text(main.json.dumps(giro))
                assert main.json.loads(obs.receive_text()) == giro
                # A la otra pestana no: lo proximo que recibe es el tilde de
                # compartir, que va a todas despues del giro.
                tablero.send_text(main.json.dumps({"type": "set_live_share", "enabled": False, "explicit": True}))
                assert main.json.loads(otra.receive_text())["type"] == "live_share_state"
                assert main.json.loads(obs.receive_text())["type"] == "live_share_state"
                # Un nav_hud de mas de 2 KB no pasa (tampoco al cliente)
                tablero.send_text(main.json.dumps({"type": "nav_hud", "turn": "y" * main.NAV_HUD_MAX_BYTES}))
                tablero.send_text(main.json.dumps({"type": "set_live_share", "enabled": False, "explicit": True}))
                assert main.json.loads(obs.receive_text())["type"] == "live_share_state"
            for _ in range(2):
                assert main.json.loads(tablero.receive_text())["type"] == "live_share_state"
            assert main.json.loads(tablero.receive_text()) == {"type": "session_state", "client_connected": False,
                                                                 "client_status": None, "obs_overlay": False}


def test_cleanup_removes_idle_used_sessions_but_keeps_watched_ones(main):
    import time

    idle = main.Session("IDLE0000")
    idle.counted = True
    idle.last_seen = time.time() - main.IDLE_SESSION_TTL_SECONDS - 1
    watched = main.Session("WATCH000")
    watched.counted = True
    watched.last_seen = time.time() - main.IDLE_SESSION_TTL_SECONDS - 1
    watched.viewer_ws_list.append(object())
    recent = main.Session("RECENT00")
    recent.counted = True
    recent.last_seen = time.time() - 60

    main.sessions.update({"IDLE0000": idle, "WATCH000": watched, "RECENT00": recent})
    main.cleanup_expired_sessions()

    assert "IDLE0000" not in main.sessions
    assert "WATCH000" in main.sessions
    assert "RECENT00" in main.sessions


def test_version_endpoint_exposes_seeded_sha256(client, main):
    client.post("/admin/stats/seed", json={"latest_client_version": "1.3.0", "latest_client_sha256": "abc123"}, headers={"X-Admin-Key": "test-admin-key"})
    body = client.get("/version").json()
    assert body["latest_client_version"] == "1.3.0"
    assert body["sha256"] == "abc123"


def test_version_download_url_es_la_release_de_esa_version(client, main):
    """El hash es el del zip de esa version: con el link de latest, un cliente
    abierto desde antes de una release nueva bajaba el zip nuevo con el hash
    viejo y no podia actualizar (Discord 25-11)."""
    client.post("/admin/stats/seed", json={"latest_client_version": "1.5.47", "latest_client_sha256": "abc123"},
                headers={"X-Admin-Key": "test-admin-key"})
    body = client.get("/version").json()
    assert body["download_url"] == "https://github.com/Nethercap/truck-companion/releases/download/v1.5.47/TruckDash-windows.zip"


def test_version_download_url_sin_version_valida_va_a_latest(main):
    assert main.client_download_url(None) == main.CLIENT_DOWNLOAD_URL
    assert main.client_download_url("1.5.47/../../x") == main.CLIENT_DOWNLOAD_URL
    assert main.client_download_url("v1.5.47") == main.CLIENT_DOWNLOAD_URL
    assert main.client_download_url(1.5) == main.CLIENT_DOWNLOAD_URL


def test_client_reconnect_with_unknown_code_recreates_session_without_counting(client, main):
    # Simula un redeploy: el cliente tiene un codigo valido que ya no esta en memoria.
    assert "ABCD1234" not in main.sessions
    with client.websocket_connect("/ws/client/ABCD1234"):
        session = main.sessions["ABCD1234"]
        assert session.client_ws is not None
        assert session.counted is True  # no infla total_sessions
        with client.websocket_connect("/ws/live/ABCD1234") as viewer:
            first = main.json.loads(viewer.receive_text())
            assert first["client_connected"] is True


def test_client_with_malformed_code_is_rejected(client, main):
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws/client/short"):
            pass
    assert exc.value.code == 4404
    assert "short" not in main.sessions


def test_viewer_with_unknown_code_is_still_rejected(client, main):
    """Se acepta y recien ahi se cierra con 4404. Cerrando antes del accept el
    handshake queda rechazado y el WebSocket del navegador reporta 1006 sin el
    codigo, asi que la web no podia distinguir "codigo invalido" de "se corto"
    (ni saber que al link guardado del celular solo le falta que abran el
    cliente en la PC)."""
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws/live/ZZZZ9999") as ws:
            ws.receive_text()
    assert exc.value.code == 4404
    assert "ZZZZ9999" not in main.sessions


def test_cliente_nuevo_reemplaza_al_viejo_sin_que_el_viejo_lo_borre(client, main):
    """Dos conexiones del cliente con el mismo codigo (corte que el servidor
    no detecto, o el .exe abierto dos veces): la vieja se cierra con 4409 y,
    cuando termina, no deja la sesion sin cliente ni le avisa a la web que
    se desconecto (auditoria del 10-10)."""
    import time as _time
    from starlette.websockets import WebSocketDisconnect
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        viewer.receive_text()  # session_state
        viewer.receive_text()  # live_share_state
        with client.websocket_connect(f"/ws/client/{code}") as viejo:
            viewer.receive_text()  # session_state (conectado)
            viejo.receive_text()  # live_share_state
            viejo.receive_text()  # viewers
            with client.websocket_connect(f"/ws/client/{code}") as nuevo:
                assert main.json.loads(viewer.receive_text())["client_connected"] is True
                with pytest.raises(WebSocketDisconnect) as exc:
                    viejo.receive_text()
                assert exc.value.code == 4409
                viejo.close()  # termina el handler viejo: corre su finally
                _time.sleep(0.1)
                assert main.sessions[code].client_ws is not None
                nuevo.send_text(main.json.dumps({"type": "client_status", "status": "live"}))
                # Lo proximo que ve la web es el cliente nuevo, no un "desconectado"
                assert main.json.loads(viewer.receive_text())["type"] == "client_status"


def test_job_delivered_true_on_first_tick_of_a_session_is_not_counted(client, main, monkeypatch):
    # El flag del SDK queda en true un buen rato despues de entregar: un
    # cliente que (re)conecta con el flag ya en true no debe generar una
    # entrega nueva. Solo cuenta la transicion false -> true vista en la sesion.
    recorded = []
    monkeypatch.setattr(main, "record_job_delivered", lambda info: recorded.append(info))
    code = client.post("/pair/new").json()["code"]
    tick = lambda delivered: main.json.dumps({"citySrc": "A", "cityDst": "B", "cargo": "C", "event": {"jobDelivered": delivered, "jobDeliveredRevenue": 100, "jobDeliveredDistanceKm": 10}})
    with client.websocket_connect(f"/ws/client/{code}") as ws:
        ws.send_text(tick(True))   # estado heredado: no cuenta
        ws.send_text(tick(True))
        ws.send_text(tick(False))
        ws.send_text(tick(True))   # transicion real: cuenta
        import time as _time
        _time.sleep(0.1)
    assert len(recorded) == 1


def test_client_status_message_does_not_seed_the_delivery_edge(client, main, monkeypatch):
    # Secuencia real de una reconexion: client_status primero, despues
    # telemetria con el flag heredado en true. No debe contar.
    recorded = []
    monkeypatch.setattr(main, "record_job_delivered", lambda info: recorded.append(info))
    code = client.post("/pair/new").json()["code"]
    tick = lambda delivered: main.json.dumps({"citySrc": "A", "cityDst": "B", "cargo": "C", "event": {"jobDelivered": delivered, "jobDeliveredRevenue": 100, "jobDeliveredDistanceKm": 10}})
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        viewer.receive_text()  # session_state
        viewer.receive_text()  # live_share_state
        with client.websocket_connect(f"/ws/client/{code}") as ws:
            viewer.receive_text()  # session_state (cliente conectado)
            ws.send_text(main.json.dumps({"type": "client_status", "status": "live", "game": "ets2", "clientVersion": "1.4.2"}))
            relayed = main.json.loads(viewer.receive_text())
            assert relayed["type"] == "client_status"  # se sigue reenviando a los viewers
            ws.send_text(tick(True))
            viewer.receive_text()
            ws.send_text(tick(True))
            viewer.receive_text()
            import time as _time
            _time.sleep(0.1)
    assert recorded == []


def test_modded_economy_jobs_are_flagged_and_excluded_from_revenue(main, monkeypatch):
    monkeypatch.setattr(main, "notify_discord_job_delivered", lambda info: None)
    main._stats_cache = None
    main.record_job_delivered({"citySrc": "Krakow", "cityDst": "Katowice", "cargo": "Wool", "revenue": 2168054, "distanceKm": 119})
    main.record_job_delivered({"citySrc": "A", "cityDst": "B", "cargo": "Steel", "revenue": 12000, "distanceKm": 400})
    stats = main._load_stats()
    assert stats["jobs_delivered"] == 2
    assert stats["total_revenue"] == 12000
    assert stats["latest_jobs"][1]["modded"] is True
    assert stats["latest_jobs"][0]["modded"] is False


def test_format_money_symbols_prefix_suffix_and_unknown(main):
    assert main.format_money(11295, "USD") == "$11,295"
    assert main.format_money(12345.4, "EUR") == "€12,345"
    assert main.format_money(53000, "PLN") == "53,000 zł"
    assert main.format_money(500, "XXX") == "500 XXX"
    assert main.format_money(500, None) == "500"


def test_convert_money_uses_eur_base_table(main, monkeypatch):
    monkeypatch.setattr(main, "get_rates", lambda: {"base": "EUR", "rates": {"EUR": 1.0, "USD": 1.1, "GBP": 0.85}})
    assert round(main.convert_money(1100, "USD", "GBP")) == 850
    assert round(main.convert_money(100, "EUR", "USD")) == 110
    assert main.convert_money(100, "EUR", "ARS") is None  # no esta en la tabla


def test_convert_money_without_rates_is_none(main, monkeypatch):
    monkeypatch.setattr(main, "get_rates", lambda: None)
    assert main.convert_money(100, "EUR", "USD") is None


def test_notify_discord_pay_uses_game_currency_and_local_equivalent(main, monkeypatch):
    monkeypatch.setattr(main, "DISCORD_WEBHOOK_URL", "https://discord.com/api/webhooks/fake")
    captured = {}

    class FakeResponse:
        def close(self):
            pass

    def fake_urlopen(req, timeout=10):
        captured["body"] = main.json.loads(req.data)
        return FakeResponse()

    monkeypatch.setattr(main.urllib.request, "urlopen", fake_urlopen)
    main.notify_discord_job_delivered({
        "citySrc": "Verona", "cityDst": "Kiel", "cargo": "Beans", "revenue": 12345, "distanceKm": 1400,
        "game": "ets2", "currency": "EUR", "localCurrency": "GBP", "localRevenue": 10604,
    })
    fields = {f["name"]: f["value"] for f in captured["body"]["embeds"][0]["fields"]}
    assert fields["Pay"] == "€12,345 · ≈ £10,604"

    # ETS2 sin moneda local: solo euros (antes salia con "$")
    main.notify_discord_job_delivered({"citySrc": "A", "cityDst": "B", "revenue": 500, "game": "ets2"})
    fields = {f["name"]: f["value"] for f in captured["body"]["embeds"][0]["fields"]}
    assert fields["Pay"] == "€500"


def test_record_job_delivered_converts_to_local_currency(main, monkeypatch, tmp_path):
    monkeypatch.setattr(main, "_r2_client", lambda: None)
    monkeypatch.setattr(main, "_stats_cache", {"total_sessions": 0, "daily": {}})
    monkeypatch.setattr(main, "notify_discord_job_delivered", lambda job: None)
    monkeypatch.setattr(main, "get_rates", lambda: {"base": "EUR", "rates": {"EUR": 1.0, "USD": 1.1, "GBP": 0.85}})
    job = {"game": "ets2", "citySrc": "A", "cityDst": "B", "cargo": "C", "revenue": 1000, "distanceKm": 100,
           "currency": "EUR", "localCurrency": "GBP"}
    main.record_job_delivered(job)
    assert job["localRevenue"] == 850
    # misma moneda que el juego: no hay nada que convertir
    job2 = {"game": "ets2", "citySrc": "A", "cityDst": "C", "cargo": "C", "revenue": 1000, "distanceKm": 100,
            "currency": "EUR", "localCurrency": "EUR"}
    main.record_job_delivered(job2)
    assert job2["localCurrency"] is None and "localRevenue" not in job2


def test_is_valid_currency(main):
    assert main.is_valid_currency("GBP")
    assert main.is_valid_currency("ars")
    assert not main.is_valid_currency("EURO")
    assert not main.is_valid_currency("12$")
    assert not main.is_valid_currency(None)


def test_viewer_outbox_coalesces_telemetry_but_keeps_control_in_order(main):
    import asyncio

    class SlowWs:
        def __init__(self):
            self.sent = []

        async def send_text(self, text):
            self.sent.append(text)
            await asyncio.sleep(0.05)  # viewer lento

    async def scenario():
        ws = SlowWs()
        ob = main.ViewerOutbox(ws)
        for i in range(6):
            ob.push_telemetry(f"t{i}")
            await asyncio.sleep(0.005)  # llegan mucho mas rapido de lo que el viewer consume
        ob.push_control("c1")
        ob.push_control("c2")
        ob.push_telemetry("t6")
        await asyncio.sleep(0.4)
        ob.close()
        return ws.sent, ob.dropped

    sent, dropped = asyncio.run(scenario())
    assert sent[0] == "t0"                      # el primero sale enseguida
    assert "t6" in sent and sent[-1] == "t6"    # el ultimo siempre llega
    assert dropped >= 3                          # los del medio se pisaron
    assert [m for m in sent if m.startswith("c")] == ["c1", "c2"]  # control: todos y en orden
    assert len(sent) < 9



# ---- convoy (beta) --------------------------------------------------------

class _ConvoyWs:
    def __init__(self):
        self.sent = []

    async def send_text(self, text):
        import json as _json
        self.sent.append(_json.loads(text))


def _convoy_session(main, code, nick_ws=True):
    s = main.Session(code)
    s.client_ws = object()  # "conectado"
    ws = _ConvoyWs()
    s.viewer_ws_list = [ws]
    s.viewer_outboxes[ws] = main.ViewerOutbox(ws)
    main.sessions[code] = s
    return s, ws


def _drain(main):
    import asyncio
    async def run():
        for _ in range(5):
            await asyncio.sleep(0.01)
    asyncio.run(run())


def test_convoy_create_join_state_and_leave(main):
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "AAAAAAAA")
        b, wb = _convoy_session(main, "BBBBBBBB")
        a.last_summary = main.summarize_for_convoy({"position": {"x": 0, "z": 0}, "game": "ats", "speedKmh": 80, "cargo": "Beans"}, None, main.time.time())
        r = main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Netherman", "mapVariant": "ats", "postSummary": False})
        assert r is None
        code = a.convoy_code
        assert code and len(code) == 6 and code in main.convoys
        r = main.handle_convoy_message(b, wb, "convoy_join", {"nickname": "Cobra", "code": code.lower(), "mapVariant": "ats_c2c"})
        assert r is None and b.convoy_code == code
        await asyncio.sleep(0.05)
        states = [m for m in wb.sent if m.get("type") == "convoy_state"]
        assert states, wb.sent
        st = states[-1]
        assert st["code"] == code and st["you"] and len(st["members"]) == 2
        me = next(m for m in st["members"] if m["id"] == st["you"])
        other = next(m for m in st["members"] if m["id"] != st["you"])
        assert me["nickname"] == "Cobra" and me["variant"] == "ats_c2c" and not me["creator"]
        assert other["creator"] and other["online"] and other["speedKmh"] == 80 and other["cargo"] == "Beans"
        assert "jobIncome" not in other            # pago oculto por defecto
        assert "AAAAAAAA" not in main.json.dumps(st)  # el codigo de pairing nunca viaja
        # mensaje rapido + rate limit
        main.handle_convoy_message(b, wb, "convoy_msg", {"key": "fuel"})
        main.handle_convoy_message(b, wb, "convoy_msg", {"key": "go"})
        await asyncio.sleep(0.05)
        msgs = [m for m in wa.sent if m.get("type") == "convoy_msg"]
        assert [m["key"] for m in msgs] == ["fuel"]
        # ruta del lider llega al otro
        main.handle_convoy_message(a, wa, "convoy_route", {"points": [[0, 0], [10, 10], [20, 25]]})
        await asyncio.sleep(0.05)
        routes = [m for m in wb.sent if m.get("type") == "convoy_route"]
        assert routes and routes[-1]["points"] == [[0, 0], [10, 10], [20, 25]]
        # expulsar: solo el creador; el expulsado no puede volver
        main.handle_convoy_message(b, wb, "convoy_kick", {"id": me["id"]})
        assert b.convoy_code == code
        main.handle_convoy_message(a, wa, "convoy_kick", {"id": me["id"]})
        assert b.convoy_code is None
        r = main.handle_convoy_message(b, wb, "convoy_join", {"nickname": "Cobra", "code": code})
        assert r == {"type": "convoy_error", "reason": "banned"}
        await asyncio.sleep(0.05)
        kicked = [m for m in wb.sent if m.get("type") == "convoy_state" and m.get("kicked")]
        assert kicked
        # apodo invalido / codigo inexistente
        assert main.handle_convoy_message(b, wb, "convoy_join", {"nickname": "<x>", "code": code})["reason"] == "bad_nickname"
        assert main.handle_convoy_message(b, wb, "convoy_join", {"nickname": "Zed", "code": "ZZZZZZ"})["reason"] == "not_found"
        # el creador se va: sala vacia, expira
        main.handle_convoy_message(a, wa, "convoy_leave", {})
        assert a.convoy_code is None and not main.convoys[code].members
        main.convoys[code].empty_since = main.time.time() - 10_000
        main.convoy_tick()
        assert code not in main.convoys

    asyncio.run(scenario())


def test_convoy_una_sola_pestana_maneja_y_otra_la_reclama_si_se_va(main):
    """Con la PC y el celular abiertos, solo la pestana que maneja manda la
    ruta del miembro (la otra mandaba la suya, vacia, y los demas la veian
    aparecer y desaparecer). Si esa pestana se cierra o se recarga, el estado
    dice driverless y la que queda la reclama (antes nadie volvia a mandar
    la ruta despues de recargar)."""
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "AAAAAAAA")
        wa2 = _ConvoyWs()  # segunda pestana de la misma sesion
        a.viewer_ws_list.append(wa2)
        a.viewer_outboxes[wa2] = main.ViewerOutbox(wa2)
        b, wb = _convoy_session(main, "BBBBBBBB")
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Netherman", "mapVariant": "ats"})
        code = a.convoy_code
        main.handle_convoy_message(b, wb, "convoy_join", {"nickname": "Cobra", "code": code})
        member = main.convoys[code].member_of(a)
        assert member.driver_ws is wa
        await asyncio.sleep(0.05)
        ultimo = lambda w: [m for m in w.sent if m.get("type") == "convoy_state"][-1]
        assert ultimo(wa)["driver"] is True and ultimo(wa2)["driver"] is False
        assert ultimo(wa)["driverless"] is False
        # la otra pestana no pisa la ruta ni la variante, ni la reclama sin force
        main.handle_convoy_message(a, wa, "convoy_route", {"points": [[0, 0], [10, 10]]})
        main.handle_convoy_message(a, wa2, "convoy_route", {"points": []})
        main.handle_convoy_message(a, wa2, "convoy_variant", {"mapVariant": "ets2"})
        main.handle_convoy_message(a, wa2, "convoy_claim", {})
        assert member.route == [[0, 0], [10, 10]] and member.variant == "ats" and member.driver_ws is wa
        # se cierra la que manejaba: driverless, y la que queda la reclama
        del a.viewer_outboxes[wa]
        a.viewer_ws_list.remove(wa)
        main.convoy_tick()
        await asyncio.sleep(0.05)
        assert ultimo(wa2)["driverless"] is True
        main.handle_convoy_message(a, wa2, "convoy_claim", {})
        assert member.driver_ws is wa2
        await asyncio.sleep(0.05)
        assert ultimo(wa2)["driver"] is True and ultimo(wa2)["driverless"] is False
        main.handle_convoy_message(a, wa2, "convoy_route", {"points": [[5, 5], [6, 6]]})
        assert member.route == [[5, 5], [6, 6]]
        # tocar algo en otra pestana (force) la pasa a manejar aunque la otra siga viva
        wa3 = _ConvoyWs()
        a.viewer_ws_list.append(wa3)
        a.viewer_outboxes[wa3] = main.ViewerOutbox(wa3)
        main.handle_convoy_message(a, wa3, "convoy_claim", {"force": True})
        assert member.driver_ws is wa3

    asyncio.run(scenario())


def test_convoy_web_vieja_sin_claim_maneja_si_no_hay_nadie(main):
    """Una pestana con la web de antes no manda convoy_claim: si no hay
    pestana viva manejando, la que manda la ruta se queda con el lugar."""
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "AAAAAAAA")
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Netherman"})
        member = main.convoys[a.convoy_code].member_of(a)
        member.driver_ws = None  # p. ej. la pestana que entro se recargo
        main.handle_convoy_message(a, wa, "convoy_route", {"points": [[1, 1], [2, 2]]})
        assert member.driver_ws is wa and member.route == [[1, 1], [2, 2]]

    asyncio.run(scenario())


def test_convoy_summary_heading_and_km(main):
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "DDDDDDDD")
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Solo", "mapVariant": "ets2"})
        t = main.time.time()
        a.last_summary = main.summarize_for_convoy({"position": {"x": 0, "z": 0}, "game": "ets2"}, None, t)
        main.convoy_tick()
        a.last_summary = main.summarize_for_convoy({"position": {"x": 0, "z": -100}, "game": "ets2"}, a.last_summary, t + 1)
        assert round(a.last_summary["heading"]) == 0  # hacia el norte (z decrece)
        main.convoy_tick()
        m = main.convoys[a.convoy_code].members[a.code]
        assert abs(m.km - 100 * 19 / 1000) < 1e-6  # 100 m crudos = 1.9 km mostrados en ETS2

    asyncio.run(scenario())


def test_convoy_summary_sin_trabajo_no_muestra_el_viaje_anterior(main):
    # Una carga externa cancelada (la grua) deja el origen, el destino, la
    # carga y la paga en el plugin: con onJob false no van al convoy ni al
    # mapa en vivo. Un cliente viejo (sin onJob) se muestra como antes.
    viaje = {"position": {"x": 0, "z": 0}, "game": "ats", "cargo": "Beans", "cargoMassKg": 18000,
             "citySrc": "Reno", "cityDst": "Elko", "jobIncome": 9000, "routeDistanceKm": 12}
    t = main.time.time()
    sin = main.summarize_for_convoy(dict(viaje, onJob=False), None, t)
    for campo in ("cargo", "cargoMassKg", "citySrc", "cityDst", "jobIncome"):
        assert sin[campo] is None, campo
    assert sin["distanceKm"] == 12  # el GPS del juego puede tener una ruta sin trabajo
    # Sin ruta en el GPS el SDK manda 0 segundos: la tarjeta decia "0h 0m"
    assert main.summarize_for_convoy(dict(viaje, routeTimeSeconds=0), None, t)["etaSeconds"] is None
    assert main.summarize_for_convoy(dict(viaje, routeTimeSeconds=600), None, t)["etaSeconds"] == 600
    con = main.summarize_for_convoy(dict(viaje, onJob=True), None, t)
    viejo = main.summarize_for_convoy(viaje, None, t)
    for s in (con, viejo):
        assert (s["cargo"], s["citySrc"], s["cityDst"], s["jobIncome"]) == ("Beans", "Reno", "Elko", 9000)


def test_convoy_create_again_with_own_code_is_a_rejoin(main):
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "EEEEEEEE")
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Netherman", "mapVariant": "ats"})
        code = a.convoy_code
        # la pestana se reconecta y vuelve a mandar create con el mismo codigo
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Netherman", "mapVariant": "ats", "code": code})
        assert a.convoy_code == code and len(main.convoys) == 1
        assert main.convoys[code].members[a.code].nickname == "Netherman"

    asyncio.run(scenario())


def test_convoy_de_un_evento_lo_crea_el_primero_y_los_demas_entran(main):
    """El codigo de un evento de empresa lo reserva la API: el primero que pide crear
    lo crea con ese codigo y otro que tambien pide crear (los dos recibieron not_found)
    entra al mismo, en vez de abrir otro con otro codigo."""
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "HHHHHHHH")
        b, wb = _convoy_session(main, "JJJJJJJJ")
        c, wc = _convoy_session(main, "KKKKKKKK")
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Ana", "code": "EVTQWE", "event": True})
        assert a.convoy_code == "EVTQWE"
        main.handle_convoy_message(b, wb, "convoy_create", {"nickname": "Juan", "code": "EVTQWE", "event": True})
        assert b.convoy_code == "EVTQWE" and len(main.convoys) == 1
        assert set(main.convoys["EVTQWE"].members) == {a.code, b.code}
        assert main.convoys["EVTQWE"].is_creator(a) and not main.convoys["EVTQWE"].is_creator(b)
        # Sin la marca de evento, un codigo ocupado sigue dando otro convoy (como siempre)
        main.handle_convoy_message(c, wc, "convoy_create", {"nickname": "Eva", "code": "EVTQWE"})
        assert c.convoy_code != "EVTQWE" and len(main.convoys) == 2

    asyncio.run(scenario())


def test_convoy_resumen_suma_los_km_de_los_que_se_fueron(main, monkeypatch):
    """convoy_close saca a todos antes de armar el resumen: los km tienen que
    quedar en el convoy al salir cada uno, y una sola vez aunque el que se va
    sea una sesion muerta que limpia convoy_tick (auditoria del 10-10)."""
    import asyncio

    async def scenario():
        main.convoys.clear()
        a, wa = _convoy_session(main, "FFFFFFFF")
        b, wb = _convoy_session(main, "GGGGGGGG")
        c, wc = _convoy_session(main, "HHHHHHHH")
        main.handle_convoy_message(a, wa, "convoy_create", {"nickname": "Lider", "mapVariant": "ets2"})
        code = a.convoy_code
        convoy = main.convoys[code]
        main.handle_convoy_message(b, wb, "convoy_join", {"nickname": "Dos", "code": code})
        main.handle_convoy_message(c, wc, "convoy_join", {"nickname": "Tres", "code": code})
        convoy.members[a.code].km = 100.0
        convoy.members[b.code].km = 40.0
        convoy.members[c.code].km = 7.0
        main.handle_convoy_message(b, wb, "convoy_leave", {})  # se va a mano
        del main.sessions[c.code]                               # su sesion murio
        main.convoy_tick()
        main.convoy_tick()                                      # no se cuenta dos veces
        assert c.convoy_code is None
        assert abs(convoy.km_left - 47.0) < 1e-6
        main.handle_convoy_message(a, wa, "convoy_close", {})  # saca a todos y termina
        assert code not in main.convoys and not convoy.members

        captured = {}

        class FakeResponse:
            def close(self):
                pass

        def fake_urlopen(req, timeout=10):
            captured["body"] = main.json.loads(req.data)
            return FakeResponse()

        monkeypatch.setattr(main, "DISCORD_CONVOY_WEBHOOK_URL", "https://discord.com/api/webhooks/fake")
        monkeypatch.setattr(main.urllib.request, "urlopen", fake_urlopen)
        main.post_convoy_summary(convoy)
        fields = {f["name"]: f["value"] for f in captured["body"]["embeds"][0]["fields"]}
        assert fields["Distance"] == "147 km"

    asyncio.run(scenario())


def test_convoy_y_mapa_en_vivo_cierran_despues_del_accept(client, main):
    """Cerrando antes del accept el navegador ve 1006 sin el codigo y
    reintenta para siempre un convoy terminado o un mapa lleno. El handshake
    se tiene que completar y recien ahi llega el cierre con su codigo."""
    from starlette.websockets import WebSocketDisconnect
    main.convoys.clear()
    with client.websocket_connect("/ws/convoy/ZZZZZZ") as ws:
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_text()
    assert exc.value.code == 4404
    for i in range(main.LIVE_MAP_MAX_SPECTATORS_PER_VARIANT):
        main.live_map_spectators["ats"][f"lleno{i}"] = None
    with client.websocket_connect("/ws/livemap/ats") as ws:
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_text()
    assert exc.value.code == 4403


# ---------------------------------------------------------------- mapa en vivo publico (/live/)

def _sharing_session(main, code, variant, nick=None, summary=None):
    s = main.Session(code)
    s.share_position = True
    s.map_variant = variant
    s.live_nick = nick
    s.last_position = {"x": 10.0, "z": 20.0, "ts": main.time.time()}
    s.last_summary = summary
    main.sessions[code] = s
    return s


def test_coerce_map_variant_follows_the_telemetry_game(main):
    # la web puede mandar "ats" antes de saber el juego: la telemetria manda
    assert main.coerce_map_variant("ats", "ets2") == "ets2"
    assert main.coerce_map_variant("ats_promods", "ets2") == "ets2"
    assert main.coerce_map_variant("ets2_promods_rusmap", "ats") == "ats"
    # coincide o no hay datos: se respeta lo que eligio la web
    assert main.coerce_map_variant("ets2_promods_rusmap", "ets2") == "ets2_promods_rusmap"
    assert main.coerce_map_variant("ats_c2c", None) == "ats_c2c"
    assert main.coerce_map_variant(None, "ets2") is None


def test_live_summary_counts_sharing_sessions_per_variant(client, main):
    _sharing_session(main, "AAAAAAAA", "ats_promods")
    _sharing_session(main, "BBBBBBBB", "ats_promods")
    _sharing_session(main, "CCCCCCCC", "ets2")
    hidden = _sharing_session(main, "DDDDDDDD", "ets2")
    hidden.share_position = False  # no comparte: no cuenta
    stale = _sharing_session(main, "EEEEEEEE", "ets2")
    stale.last_position["ts"] -= main.LIVE_POSITION_STALE_SECONDS + 1

    body = client.get("/live/summary").json()
    assert body["variants"] == {"ats_promods": 2, "ets2": 1}
    assert body["total"] == 3


def test_live_map_spectator_gets_players_of_its_variant_without_pairing_codes(client, main):
    _sharing_session(main, "AAAAAAAA", "ats_promods", nick="Cobra",
                     summary={"heading": 90.0, "speedKmh": 80, "paused": False, "truck": "Kenworth W900",
                              "cargo": "Logs", "citySrc": "Boise", "cityDst": "Reno"})
    _sharing_session(main, "BBBBBBBB", "ets2")  # otra variante: no aparece
    with client.websocket_connect("/ws/livemap/ats_promods") as ws:
        first = main.json.loads(ws.receive_text())
        assert first["type"] == "live_players"
        assert first["variant"] == "ats_promods"
        assert len(first["players"]) == 1
        p = first["players"][0]
        assert p["id"] == main.sessions["AAAAAAAA"].public_id
        assert p["nick"] == "Cobra" and p["truck"] == "Kenworth W900" and p["cityDst"] == "Reno"
        assert p["heading"] == 90.0
        raw = main.json.dumps(first)
        assert "AAAAAAAA" not in raw and "BBBBBBBB" not in raw


def test_live_map_rejects_bad_variant(client, main):
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws/livemap/Bad Variant!") as ws:
            ws.receive_text()
    assert exc.value.code == 4404


def test_set_live_share_stores_trimmed_nick_and_clears_when_disabled(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as ws:
        ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": True, "mapVariant": "ets2",
                                      "nick": "  Tomás   Nether " + "x" * 40}))
        import time as _time
        _time.sleep(0.05)
        session = main.sessions[code]
        assert session.live_nick == ("Tomás Nether " + "x" * 40)[:main.LIVE_NICK_MAX_LEN]
        ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": False}))
        _time.sleep(0.05)
        assert session.live_nick is None


def test_set_live_share_descarta_una_variante_que_no_es_un_nombre(client, main):
    """Una lista o un dict como mapVariant rompia broadcast_live_positions y
    /live/summary para todos (auditoria del 10-10)."""
    import time as _time
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as ws:
        session = main.sessions[code]
        for malo in (["ats"], {"a": 1}, "Bad Variant!"):
            ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": True, "mapVariant": malo}))
            _time.sleep(0.05)
            assert session.share_position is True and session.map_variant is None
        session.last_position = {"x": 1.0, "z": 2.0, "ts": main.time.time()}
        main.broadcast_live_positions()  # no revienta
        assert client.get("/live/summary").json()["total"] == 0


def test_la_limpieza_de_sesiones_corre_aunque_el_broadcast_falle(main, monkeypatch):
    import asyncio
    limpiezas = []

    def roto():
        raise TypeError("variante rara")

    monkeypatch.setattr(main, "LIVE_POSITIONS_BROADCAST_INTERVAL_SECONDS", 0.001)
    monkeypatch.setattr(main, "broadcast_live_positions", roto)
    monkeypatch.setattr(main, "cleanup_expired_sessions", lambda: limpiezas.append(1))
    monkeypatch.setattr(main.logging, "exception", lambda *a, **k: None)

    async def run():
        task = asyncio.create_task(main.broadcast_live_positions_loop())
        for _ in range(200):
            if limpiezas:
                break
            await asyncio.sleep(0.01)
        task.cancel()

    asyncio.run(run())
    assert limpiezas


def test_el_reenvio_automatico_no_vuelve_a_prender_lo_que_el_usuario_apago(client, main):
    """share_position es uno por sesion y cada pestana lo reenvia al
    (re)conectar con su default (prendido): un segundo dispositivo o una
    reconexion volvia a publicar la posicion despues de que el usuario la
    apago a mano (auditoria del 10-10). explicit=True es el tilde tocado,
    explicit=False el reenvio automatico; sin la clave, una web vieja."""
    import time as _time
    code = client.post("/pair/new").json()["code"]

    def enviar(ws, enabled, **extra):
        ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": enabled, "mapVariant": "ats", **extra}))

    def estado(ws):
        msg = main.json.loads(ws.receive_text())
        assert msg["type"] == "live_share_state"
        return msg["enabled"]

    with client.websocket_connect(f"/ws/live/{code}") as tab1:
        tab1.receive_text()  # session_state
        assert estado(tab1) is False
        session = main.sessions[code]
        enviar(tab1, True, explicit=False)   # primera vez: el default prendido aplica
        assert estado(tab1) is True
        enviar(tab1, False, explicit=True)   # el usuario lo apaga
        assert estado(tab1) is False
        assert session.share_off_by_user is True

        with client.websocket_connect(f"/ws/live/{code}") as tab2:
            tab2.receive_text()  # session_state
            assert estado(tab2) is False     # el dispositivo nuevo se entera del estado real
            enviar(tab2, True, explicit=False)  # su reenvio automatico se ignora
            assert estado(tab2) is False
            assert estado(tab1) is False     # le llega a todas las pestanas
            assert session.share_position is False and session.map_variant is None

            enviar(tab2, True, explicit=True)   # prender a mano si
            assert estado(tab2) is True and estado(tab1) is True
            assert session.share_off_by_user is False and session.map_variant == "ats"

            enviar(tab1, False, explicit=False)  # apagar siempre se puede
            assert estado(tab1) is False and estado(tab2) is False
            assert session.share_position is False and session.share_off_by_user is True

            enviar(tab2, True)  # web vieja (sin explicit): se aplica como antes
            assert estado(tab2) is True
            _time.sleep(0.05)
            assert session.share_position is True


def test_el_tablero_por_lan_cambia_compartir_a_traves_del_cliente(client, main):
    """El tablero por LAN no habla con el relay: su tilde lo reenvia el
    cliente y el estado real vuelve por el mismo camino. Antes la casilla
    estaba gris en LAN y no habia como apagarlo desde ahi (Discord, 20-10).
    Por LAN solo prende el tilde tocado: el reenvio automatico de esa pagina
    no publica a quien nunca lo prendio."""
    code = client.post("/pair/new").json()["code"]

    def enviar(ws, enabled, **extra):
        ws.send_text(main.json.dumps({"type": "set_live_share", "enabled": enabled, "mapVariant": "ats", **extra}))

    def estado(ws):
        msg = main.json.loads(ws.receive_text())
        assert msg["type"] == "live_share_state"
        return msg["enabled"]

    with client.websocket_connect(f"/ws/client/{code}") as cliente:
        assert estado(cliente) is False  # al conectar, para el tablero por LAN
        assert main.json.loads(cliente.receive_text())["type"] == "viewers"
        session = main.sessions[code]
        enviar(cliente, True, explicit=False)  # el reenvio de la pagina LAN al conectar
        assert estado(cliente) is False
        assert session.share_position is False
        enviar(cliente, True)  # sin la clave tampoco
        assert estado(cliente) is False

        with client.websocket_connect(f"/ws/live/{code}") as tab:
            tab.receive_text()  # session_state
            assert estado(tab) is False
            cliente.receive_text()  # viewers
            enviar(tab, True, explicit=False)  # la pestana con el codigo lo prende (default)
            assert estado(tab) is True and estado(cliente) is True
            # Ya compartiendo, el reenvio automatico de la pagina LAN pasa (variante, apodo)
            cliente.send_text(main.json.dumps({"type": "set_live_share", "enabled": True, "mapVariant": "ats_promods", "explicit": False}))
            assert estado(cliente) is True and estado(tab) is True
            assert session.map_variant == "ats_promods"
            # El usuario lo apaga en el tablero por LAN: le llega a la pestana,
            # y su reenvio automatico ya no lo vuelve a prender
            enviar(cliente, False, explicit=True)
            assert estado(cliente) is False and estado(tab) is False
            assert session.share_position is False and session.share_off_by_user is True
            assert session.map_variant is None and session.last_position is None
            enviar(tab, True, explicit=False)
            assert estado(tab) is False and estado(cliente) is False
            # Prenderlo a mano desde LAN si
            enviar(cliente, True, explicit=True)
            assert estado(cliente) is True and estado(tab) is True
            assert session.share_position is True and session.map_variant == "ats"


# --------------------------------------------------------- eventos TruckersMP

def test_evento_tmp_se_recorta_y_marca_la_hora_como_utc(main):
    """Las horas de TruckersMP vienen sin zona y SON UTC (lo dice la pagina
    de cada evento, no la documentacion). Sin la Z el navegador las lee como
    hora local y el convoy aparece una o dos horas corrido."""
    crudo = {
        "id": 1, "name": "Convoy", "game": "ETS2",
        "event_type": {"key": "convoy", "name": "Convoy"},
        "server": {"id": 37, "name": "Event Server"},
        "departure": {"location": "Container Port", "city": "Mannheim"},
        "arrive": {"location": "Slots", "city": "Liege"},
        "meetup_at": "2026-10-03 16:00:00", "start_at": "2026-10-03 17:00:00",
        "attendances": {"confirmed": 100}, "dlcs": [], "language": "English",
        "url": "/events/1-convoy", "description": "x" * 5000, "rule": "y" * 5000,
    }
    e = main._tmp_evento(crudo)
    assert e["start_at"] == "2026-10-03T17:00:00Z"
    assert e["meetup_at"] == "2026-10-03T16:00:00Z"
    assert e["from_city"] == "Mannheim"
    assert e["url"] == "https://truckersmp.com/events/1-convoy"
    # Lo pesado no se reenvia: son la mayor parte de los 70 KB del original.
    assert "description" not in e and "rule" not in e


def test_los_eventos_de_promods_cuentan_como_ets2(main):
    """El campo game trae "ETS2 - ProMods". Filtrar por igualdad exacta los
    descartaba en silencio, justo una variante que soportamos."""
    base = {"id": 2, "departure": {}, "arrive": {}, "server": {}, "attendances": {}}
    assert main._tmp_evento({**base, "game": "ETS2 - ProMods"})["game"] == "ets2"
    assert main._tmp_evento({**base, "game": "ETS2 - ProMods"})["game_label"] == "ETS2 - ProMods"
    assert main._tmp_evento({**base, "game": "ETS2"})["game"] == "ets2"
    assert main._tmp_evento({**base, "game": "ATS"})["game"] == "ats"


def test_el_punto_de_encuentro_es_texto_libre_y_no_un_tipo(main):
    """departure.location describe donde juntarse dentro de la ciudad
    ("Slots", "Container Port"); NO dice si es una ciudad. La ciudad viene
    aparte y viene siempre."""
    e = main._tmp_evento({"id": 3, "game": "ETS2", "server": {}, "attendances": {},
                          "departure": {"location": "Slots", "city": "Calais"},
                          "arrive": {"location": "City", "city": "Duisburg"}})
    assert e["from_city"] == "Calais"
    assert e["from_spot"] == "Slots"


def test_si_la_api_de_tmp_falla_no_se_pierde_lo_ultimo_bueno(main, monkeypatch):
    """Que se caiga su API no tiene por que vaciarnos la lista."""
    main._tmp_events_cache = {"events": {"today": []}, "fetched_at": 0}
    monkeypatch.setattr(main, "_fetch_tmp_events", lambda: None)
    main._refresh_tmp_events_blocking()
    assert main._tmp_events_cache is not None


def test_tmp_events_filtra_por_juego(main, client, monkeypatch):
    def falso():
        return {"events": {"today": [
            {"id": 1, "game": "ets2", "name": "A"},
            {"id": 2, "game": "ats", "name": "B"},
        ]}, "fetched_at": 9e9}
    monkeypatch.setattr(main, "get_tmp_events", falso)
    r = client.get("/tmp/events?game=ats")
    assert r.status_code == 200
    assert [e["id"] for e in r.json()["events"]["today"]] == [2]
    assert client.get("/tmp/events").json()["events"]["today"][0]["id"] == 1


def test_version_dice_si_las_cuentas_estan_prendidas(client, main):
    """El interruptor de las cuentas: prendido por defecto, se apaga con la
    admin key y llega a todos los clientes en su proxima consulta."""
    assert client.get("/version").json()["accounts"] is True
    client.post("/admin/stats/seed", json={"accounts_enabled": False},
                headers={"X-Admin-Key": "test-admin-key"})
    assert client.get("/version").json()["accounts"] is False
    # Solo un booleano: un texto no lo apaga ni lo prende por error.
    client.post("/admin/stats/seed", json={"accounts_enabled": "si"},
                headers={"X-Admin-Key": "test-admin-key"})
    assert client.get("/version").json()["accounts"] is False
    client.post("/admin/stats/seed", json={"accounts_enabled": True},
                headers={"X-Admin-Key": "test-admin-key"})
    assert client.get("/version").json()["accounts"] is True



# --------------------------------------------------------- rutas en el mapa en vivo

def test_clean_live_route_valida_y_recorta(main):
    assert main.clean_live_route([[1.4, 2.6], [3, 4]]) == [[1, 3], [3, 4]]
    assert main.clean_live_route([[1, 2]]) is None                 # un punto no es ruta
    assert main.clean_live_route("nada") is None
    assert main.clean_live_route([[1, 2], ["x", 3]]) is None
    assert main.clean_live_route([[1, 2], [float("nan"), 3]]) is None
    largo = [[i, i] for i in range(main.LIVE_ROUTE_MAX_POINTS + 50)]
    assert len(main.clean_live_route(largo)) == main.LIVE_ROUTE_MAX_POINTS


def test_live_route_llega_al_espectador_y_se_borra_al_dejar_de_compartir(client, main):
    import time as _time
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        viewer.send_text(main.json.dumps({"type": "set_live_share", "enabled": True, "mapVariant": "ats"}))
        _time.sleep(0.05)
        session = main.sessions[code]
        session.last_position = {"x": 10.0, "z": 20.0, "ts": main.time.time()}
        viewer.send_text(main.json.dumps({"type": "live_route", "points": [[0, 0], [100.4, 50.6], [200, 80]]}))
        _time.sleep(0.05)
        assert session.live_route == [[0, 0], [100, 51], [200, 80]] and session.live_route_rev == 1
        # Un espectador que entra despues recibe las posiciones y la ruta vigente
        with client.websocket_connect("/ws/livemap/ats") as spec:
            players = main.json.loads(spec.receive_text())
            assert players["players"][0]["routeRev"] == 1
            ruta = main.json.loads(spec.receive_text())
            assert ruta["type"] == "live_route" and ruta["id"] == session.public_id
            assert ruta["points"][1] == [100, 51]
            assert code not in main.json.dumps(ruta)
        # La misma ruta otra vez no suma revision
        viewer.send_text(main.json.dumps({"type": "live_route", "points": [[0, 0], [100.4, 50.6], [200, 80]]}))
        _time.sleep(0.05)
        assert session.live_route_rev == 1
        viewer.send_text(main.json.dumps({"type": "set_live_share", "enabled": False}))
        _time.sleep(0.05)
        assert session.live_route is None
        # Sin compartir, una ruta nueva no se guarda
        viewer.send_text(main.json.dumps({"type": "live_route", "points": [[0, 0], [9, 9]]}))
        _time.sleep(0.05)
        assert session.live_route is None



# --------------------------------------------------------- mapas que no conocemos

def test_clean_offmap_report_valida_y_limpia(main):
    r = main.clean_offmap_report({"variant": "ets2", "x": -659907.4, "z": 131729.6,
                                  "mods": ["Mapa  Sudamerica", "Mapa Sudamerica", 7, "x" * 200]})
    assert r == {"variant": "ets2", "x": -659907, "z": 131730,
                 "mods": ["Mapa Sudamerica", "x" * main.OFFMAP_MOD_NAME_LEN]}
    assert main.clean_offmap_report({"variant": "Bad!", "x": 1, "z": 1}) is None
    assert main.clean_offmap_report({"variant": "ets2", "x": "nan", "z": 1}) is None
    assert main.clean_offmap_report({"variant": "ets2", "x": 1, "z": 2})["mods"] is None


def test_offmap_report_se_acumula_una_vez_por_sesion_y_variante(client, main, monkeypatch):
    import time as _time
    monkeypatch.setattr(main, "_stats_cache", {"total_sessions": 0, "daily": {}})
    monkeypatch.setattr(main, "_save_stats", lambda: None)
    code = client.post("/pair/new").json()["code"]
    msg = {"type": "offmap_report", "variant": "ets2", "x": -660000, "z": 131000,
           "mods": ["Mapa Sudamerica", "Scania sounds"]}
    with client.websocket_connect(f"/ws/live/{code}") as ws:
        ws.send_text(main.json.dumps(msg))
        ws.send_text(main.json.dumps({**msg, "x": -650000}))  # repetido: no cuenta
        _time.sleep(0.2)
    code2 = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code2}") as ws:
        ws.send_text(main.json.dumps({**msg, "x": -670000, "z": 132000, "mods": ["Mapa Sudamerica"]}))
        ws.send_text(main.json.dumps({"type": "offmap_report", "variant": "ats", "x": 1, "z": 2}))
        _time.sleep(0.2)
    off = main._stats_cache["offmap"]
    assert off["ets2"]["reports"] == 2
    assert off["ets2"]["mods"] == {"Mapa Sudamerica": 2, "Scania sounds": 1}
    assert off["ets2"]["box"] == [-670000, -660000, 131000, 132000]
    assert off["ats"]["reports"] == 1 and off["ats"]["noMods"] == 1
    assert code not in main.json.dumps(off) and code2 not in main.json.dumps(off)


def test_dlc_de_mapa_del_cliente_saneados(main):
    assert main.clean_map_dlcs({"ats": ["co", "sd", "co"], "ets2": ["east"]}) == {"ats": ["co", "sd"], "ets2": ["east"]}
    assert main.clean_map_dlcs({"ats": ["co", "<script>", 3, "x" * 40], "otro": ["a"]}) == {"ats": ["co"]}
    assert main.clean_map_dlcs({"ats": "co"}) is None
    assert main.clean_map_dlcs(None) is None


def test_mods_de_mapa_del_cliente_saneados(main):
    assert main.clean_map_mods({"ats": {"c2c": True, "canada_expansion": 1}, "ets2": None}) == {
        "ats": {"c2c": True, "canada_expansion": True}, "ets2": None}
    sucio = {"ats": {"c2c": "si", "Bad Key": True, "x" * 40: True, "<script>": True, 3: True},
             "ets2": ["promods"], "otro": {"a": True}}
    assert main.clean_map_mods(sucio) == {"ats": {"c2c": True}, "ets2": None}
    largo = {"ats": {f"m{i}": True for i in range(100)}}
    assert len(main.clean_map_mods(largo)["ats"]) == main.MAP_MOD_FLAGS_MAX
    assert main.clean_map_mods(None) is None
    assert main.clean_map_mods("c2c") is None


def test_mods_de_mapa_promods_falso_por_los_nombres(main):
    """Reportes #56 y #58 (16-11): el cliente hasta la 1.5.44 marcaba ProMods
    con "Real life currency exchange ratio - ProMods version". Con los
    nombres se apaga; sin ellos, o con la lista posiblemente cortada, queda."""
    flags = {"ets2": {"promods": True, "rusmap": False}, "ats": {"promods_canada": True, "c2c": True}}
    falso = {"ets2": ["Real life currency exchange ratio - ProMods version", "YARA - Yet Another Route Advisor"],
             "ats": ["Coast to Coast v2.24.62.1", "Currency for ProMods Canada"]}
    assert main.clean_map_mods(flags, falso) == {
        "ets2": {"promods": False, "rusmap": False}, "ats": {"promods_canada": False, "c2c": True}}
    real = {"ets2": ["ProMods Map Package", "ProMods Definition Package"],
            "ats": ["ProMods Canada Map Package", "Coast to Coast v2.24.62.1"]}
    assert main.clean_map_mods(flags, real) == {
        "ets2": {"promods": True, "rusmap": False}, "ats": {"promods_canada": True, "c2c": True}}
    # ProMods Canada no es ProMods Europa, ni al reves
    assert main.clean_map_mods({"ets2": {"promods": True}}, {"ets2": ["ProMods Canada Map Package"]})["ets2"] == {"promods": False}
    assert main.clean_map_mods(flags, None) == main.clean_map_mods(flags)
    assert main.clean_map_mods(flags, {"ets2": None, "ats": "x"}) == main.clean_map_mods(flags)
    cortada = {"ets2": [f"mod {i}" for i in range(main.ACTIVE_MOD_NAMES_MAX)]}
    assert main.clean_map_mods(flags, cortada)["ets2"]["promods"] is True
    # nunca prende
    assert main.clean_map_mods({"ets2": {"promods": False}}, {"ets2": ["ProMods Map Package"]})["ets2"] == {"promods": False}


def test_pestana_que_abre_despues_no_ve_promods_falso(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as local_client:
        local_client.send_text(main.json.dumps({
            "type": "client_status", "status": "live", "game": "ets2", "clientVersion": "1.5.43",
            "mapMods": {"ets2": {"promods": True}, "ats": None},
            "activeMods": {"ets2": ["Real life currency exchange ratio - ProMods version"], "ats": None},
        }))
        import time as _time
        _time.sleep(0.1)
        with client.websocket_connect(f"/ws/live/{code}") as viewer:
            guardado = main.json.loads(viewer.receive_text())["client_status"]
            assert guardado["mapMods"] == {"ets2": {"promods": False}, "ats": None}
            assert "activeMods" not in guardado


def test_viewer_que_entra_despues_recibe_los_mods_de_mapa(client, main):
    """El cliente solo reenvia client_status cuando algo cambia: una pestana
    que abre o recarga despues tiene que recibir los mods de mapa en el
    session_state, o carga el mapa base y la ciudad "no existe" (auditoria
    del 10-10). Los nombres de los mods (activeMods) no se guardan."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as local_client:
        local_client.send_text(main.json.dumps({
            "type": "client_status", "status": "live", "game": "ats",
            "mapMods": {"ats": {"c2c": True, "canada_expansion": True, "Basura!": True}, "ets2": None},
            "activeMods": ["Coast to Coast", "Canada Expansion"],
        }))
        import time as _time
        _time.sleep(0.1)
        with client.websocket_connect(f"/ws/live/{code}") as viewer:
            estado = main.json.loads(viewer.receive_text())
            assert estado["type"] == "session_state"
            status = estado["client_status"]
            assert status["mapMods"] == {"ats": {"c2c": True, "canada_expansion": True}, "ets2": None}
            assert "activeMods" not in status
            assert "Coast to Coast" not in main.json.dumps(estado)


def test_mapas_armados_del_cliente_saneados(main):
    bueno = {"ats": {"variant": "local_ats", "fingerprint": "17445ca6a572", "built": "2026-10-09T00:08:24",
                     "cities": 563, "mods": ["Western Canada Expansion"]}}
    assert main.clean_local_maps(bueno) == bueno
    # Los logos de empresa del mapa armado (1.5.32): pasan si son un numero.
    con_logos = {"ats": dict(bueno["ats"], companyIcons=231)}
    assert main.clean_local_maps(con_logos) == con_logos
    for raro in (True, -1, "231", 10 ** 6):
        assert "companyIcons" not in main.clean_local_maps({"ats": dict(bueno["ats"], companyIcons=raro)})["ats"]
    assert main.clean_local_maps({"ats": {"variant": "ets2", "fingerprint": "abcdef"}}) is None
    assert main.clean_local_maps({"ats": {"variant": "local_ats", "fingerprint": "<script>"}}) is None
    assert main.clean_local_maps({"nope": bueno["ats"]}) is None
    assert main.clean_local_maps("x") is None
    assert main.clean_port(27765) == 27765
    assert main.clean_port("27765") is None and main.clean_port(80) is None


def test_el_cliente_sabe_cuantos_tableros_hay(client, main):
    """Para no abrir otra pestana en cada arranque si ya hay un tablero
    conectado (auditoria del 10-10)."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        viewer.receive_text()
        viewer.receive_text()
        with client.websocket_connect(f"/ws/client/{code}") as local_client:
            local_client.receive_text()  # live_share_state
            assert main.json.loads(local_client.receive_text()) == {"type": "viewers", "count": 1}
            with client.websocket_connect(f"/ws/live/{code}") as otro:
                otro.receive_text()
                assert main.json.loads(local_client.receive_text()) == {"type": "viewers", "count": 2}
            assert main.json.loads(local_client.receive_text()) == {"type": "viewers", "count": 1}


# Campos del client_status que el relay NO guarda para las pestanas que abren
# despues, y por que. Cualquier otro campo que el cliente mande tiene que
# llegar en el session_state: si no, un tablero abierto despues anda distinto
# que uno abierto antes (mods de mapa y "detail" se perdian asi, 10-10).
CLIENT_STATUS_NO_GUARDADO = {
    "type": "es el tipo del mensaje",
    "activeMods": "nombres de mods del usuario: privacidad, solo viajan en vivo",
}


def _campos_de_status_message():
    """Las claves del dict que arma status_message() en el cliente."""
    import ast
    import pathlib
    src = pathlib.Path(__file__).resolve().parent.parent / "client" / "tray_client.py"
    arbol = ast.parse(src.read_text(encoding="utf-8"))
    func = next(n for n in ast.walk(arbol) if isinstance(n, ast.FunctionDef) and n.name == "status_message")
    dic = next(n for n in ast.walk(func) if isinstance(n, ast.Dict))
    return {k.value for k in dic.keys if isinstance(k, ast.Constant)}


def test_contrato_client_status(client, main):
    campos = _campos_de_status_message()
    assert {"status", "game", "mapMods", "detail"} <= campos  # el parseo encontro el dict correcto
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as local_client:
        local_client.send_text(main.json.dumps({
            "type": "client_status", "status": "plugin_missing", "game": "ats", "clientVersion": "1.5.30",
            "detail": "The running game (D:\\ATS\\bin\\win_x64) has no telemetry plugin.",
            "mapMods": {"ats": {"c2c": True}, "ets2": None}, "activeMods": ["Coast to Coast"],
            "mapDlcs": None, "localMaps": None, "localMapPort": 27765, "overlay": True,
            "vtc": {"tag": "KL", "name": "Kappa Logistics", "color": "#3b9eff", "mode": "personal"},
            "readSaves": False,
        }))
        import time as _time
        _time.sleep(0.1)
        with client.websocket_connect(f"/ws/live/{code}") as viewer:
            estado = main.json.loads(viewer.receive_text())
            assert estado["type"] == "session_state"
            guardado = estado["client_status"]
            faltan = campos - set(CLIENT_STATUS_NO_GUARDADO) - set(guardado)
            assert not faltan, f"el relay no guarda {sorted(faltan)}: agregarlos o explicar en CLIENT_STATUS_NO_GUARDADO"
            assert guardado["detail"].startswith("The running game")
            assert "activeMods" not in guardado
            assert guardado["vtc"] == {"tag": "KL", "name": "Kappa Logistics", "color": "#3b9eff", "mode": "personal"}


def test_read_saves_de_un_cliente_viejo_no_va(client, main):
    """Sin la clave la web no sabe si el cliente lee la partida y no avisa;
    con null (nadie contesto) si. Lo que no es True ni False va como null."""
    import time as _time
    for mandado, esperado in (("falta", "falta"), (None, None), (True, True), ("si", None)):
        code = client.post("/pair/new").json()["code"]
        status = {"type": "client_status", "status": "live", "game": "ats", "clientVersion": "1.5.54"}
        if mandado != "falta":
            status["readSaves"] = mandado
        with client.websocket_connect(f"/ws/client/{code}") as cliente:
            cliente.send_text(main.json.dumps(status))
            _time.sleep(0.1)
            with client.websocket_connect(f"/ws/live/{code}") as tablero:
                guardado = main.json.loads(tablero.receive_text())["client_status"]
        if esperado == "falta":
            assert "readSaves" not in guardado
        else:
            assert guardado["readSaves"] is esperado, mandado


def test_clean_vtc_acota_lo_que_dice_el_cliente(main):
    bueno = {"tag": "KL", "name": " Kappa  Logistics ", "color": "#3B9EFF", "mode": "vtc", "secreto": "x"}
    assert main.clean_vtc(bueno) == {"tag": "KL", "name": "Kappa Logistics", "color": "#3B9EFF", "mode": "vtc"}
    assert main.clean_vtc({**bueno, "color": "red"})["color"] is None
    assert main.clean_vtc({**bueno, "color": "#3b9eff;x"})["color"] is None
    assert main.clean_vtc({**bueno, "name": None})["name"] == ""
    assert len(main.clean_vtc({**bueno, "name": "x" * 500})["name"]) == main.VTC_NAME_MAX
    for malo in (None, "KL", [], {}, {**bueno, "tag": "<b>"}, {**bueno, "tag": "KL\n"}, {**bueno, "tag": "123456789"},
                 {**bueno, "tag": 1}, {**bueno, "mode": "otro"}, {**bueno, "mode": None}, {"tag": "KL"}):
        assert main.clean_vtc(malo) is None, malo


def test_el_chip_de_la_vtc_le_llega_al_cliente(client, main):
    """El tablero pide el modo y el cliente lo cambia en la API. Un cliente
    viejo no manda la empresa: el tablero no muestra nada."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as cliente, \
            client.websocket_connect(f"/ws/live/{code}") as tablero, \
            client.websocket_connect(f"/ws/live/{code}?role=plan") as lan:
        lan.send_text(main.json.dumps({"type": "set_vtc_mode", "mode": "vtc"}))  # la de plan no
        tablero.send_text(main.json.dumps({"type": "set_vtc_mode", "mode": "personal"}))
        assert _hasta_tipo(cliente, main, "set_vtc_mode") == {"type": "set_vtc_mode", "mode": "personal"}
        cliente.send_text(main.json.dumps({"type": "client_status", "status": "live", "game": "ets2"}))
        assert _hasta_tipo(tablero, main, "client_status")["status"] == "live"
        assert main.sessions[code].last_client_status["vtc"] is None


def test_client_status_detail_acotado(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as local_client:
        local_client.send_text(main.json.dumps({"type": "client_status", "status": "live", "detail": "x" * 5000}))
        import time as _time
        _time.sleep(0.1)
        with client.websocket_connect(f"/ws/live/{code}") as viewer:
            assert len(main.json.loads(viewer.receive_text())["client_status"]["detail"]) == 400


# --------------------------------------------------------- empresas que faltan

def test_clean_missing_company_valida_y_limpia(main):
    bueno = {"variant": "ats_c2c", "company": "homburg_frt", "city": "gulfport", "kind": "pickup",
             "companyName": "  Homburg   Freight ", "cityName": "Gulfport", "x": -12345.6, "z": 6789.4}
    assert main.clean_missing_company(bueno) == {
        "variant": "ats_c2c", "company": "homburg_frt", "city": "gulfport", "kind": "pickup",
        "companyName": "Homburg Freight", "cityName": "Gulfport", "x": -12346, "z": 6789}
    assert main.clean_missing_company({**bueno, "company": "<script>"}) is None
    assert main.clean_missing_company({**bueno, "city": None}) is None
    assert main.clean_missing_company({**bueno, "variant": "local_ats"}) is None
    assert main.clean_missing_company({**bueno, "kind": "otro"}) is None
    assert main.clean_missing_company({**bueno, "x": "nan"}) is None
    assert main.clean_missing_company({**bueno, "companyName": 7})["companyName"] is None
    assert len(main.clean_missing_company({**bueno, "companyName": "x" * 500})["companyName"]) == 60


def test_missing_company_se_acumula_una_vez_por_sesion(client, main, monkeypatch):
    import time as _time
    monkeypatch.setattr(main, "_stats_cache", {"total_sessions": 0, "daily": {}})
    monkeypatch.setattr(main, "_save_stats", lambda: None)
    msg = {"type": "missing_company", "variant": "ats_c2c", "company": "homburg_frt", "city": "gulfport",
           "kind": "pickup", "companyName": "Homburg Freight", "x": 100, "z": 200}
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as ws:
        ws.send_text(main.json.dumps(msg))
        ws.send_text(main.json.dumps({**msg, "kind": "dest", "x": 101}))  # repetida en la sesion: no cuenta
        _time.sleep(0.2)
    code2 = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code2}") as ws:
        ws.send_text(main.json.dumps({**msg, "kind": "dest", "x": 102, "z": 202}))
        _time.sleep(0.2)
    todo = main._stats_cache["missing_companies"]
    e = todo["ats_c2c|homburg_frt|gulfport"]
    assert e["reports"] == 2 and e["companyName"] == "Homburg Freight"
    assert e["points"] == [[100, 200, "pickup"], [102, 202, "dest"]]
    assert code not in main.json.dumps(todo)
    # se ve en el panel de admin y no en las stats publicas
    assert "missing_companies" in client.get("/admin/stats", headers={"X-Admin-Key": "test-admin-key"}).json()
    assert "missing_companies" not in client.get("/stats/public").json()


def test_missing_company_lista_acotada(main, monkeypatch):
    monkeypatch.setattr(main, "_stats_cache", {"total_sessions": 0, "daily": {}})
    monkeypatch.setattr(main, "_save_stats", lambda: None)
    monkeypatch.setattr(main, "MISSING_COMPANIES_KEPT", 3)
    for i in range(5):
        main.record_missing_company({"variant": "ets2", "company": f"c{i}", "city": "x", "kind": "dest", "x": 0, "z": 0})
    assert len(main._stats_cache["missing_companies"]) == 3


def test_ningun_except_exception_mudo_fuera_de_los_envios():
    """Un `except Exception: pass` se trago 4 Hz de errores del bucle del
    cliente sin rastro (auditoria del 10-10). Solo _safe_send y _safe_close
    pueden callarse: el socket del otro lado ya se fue y no hay nada que hacer."""
    import ast
    import pathlib
    arbol = ast.parse(pathlib.Path(__file__).with_name("main.py").read_text(encoding="utf-8"))
    permitidos = {"_safe_send", "_safe_close"}
    mudos = []
    for func in ast.walk(arbol):
        if not isinstance(func, (ast.FunctionDef, ast.AsyncFunctionDef)) or func.name in permitidos:
            continue
        for nodo in ast.walk(func):
            if (isinstance(nodo, ast.ExceptHandler) and isinstance(nodo.type, ast.Name)
                    and nodo.type.id == "Exception" and len(nodo.body) == 1 and isinstance(nodo.body[0], ast.Pass)):
                mudos.append(f"{func.name}:{nodo.lineno}")
    assert not mudos, f"except Exception: pass sin loguear en {mudos}"


def test_codigos_nuevos_sin_letras_que_se_confunden_y_viejos_validos(main):
    # Se tipean mirando la bandeja: sin O/0 ni I/1 (auditoria del 12-10)
    codes = [main.generate_code() for _ in range(300)]
    assert all(len(c) == main.PAIRING_CODE_LENGTH for c in codes)
    assert not any(ch in c for c in codes for ch in "O0I1")
    assert all(main.is_well_formed_code(c) for c in codes)
    # Los ya emitidos con esas letras siguen entrando: el cliente guarda el suyo
    assert main.is_well_formed_code("O0I1ABCD")


def test_solo_la_web_propia_y_la_red_local_usan_el_relay(client):
    """El repo es publico: una copia de la web en otro dominio funcionaba
    contra este relay (17-10). Sin Origin (cliente de Python, servidor LAN)
    no se mira nada."""
    assert client.get("/health").status_code == 200
    for propio in ("https://trucksim-dash.com", "https://www.trucksim-dash.com",
                   "http://192.168.1.20:27765", "http://localhost:27765", "http://127.0.0.1:27765",
                   "http://10.0.0.5:27765", "http://172.20.1.2:27765", "http://100.101.102.103:27765",
                   "http://escritorio-juan:27765", "http://pc-de-juan.local:27765"):
        assert client.get("/health", headers={"Origin": propio}).status_code == 200, propio
    for ajeno in ("https://copia.github.io", "https://trucksim-dash.com.otro.com", "http://172.32.0.1:27765",
                  "https://otro.example", "null"):
        assert client.get("/health", headers={"Origin": ajeno}).status_code == 403, ajeno


def test_websocket_desde_otro_dominio_no_entra(client, main):
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws/client/ABCDEFGH", headers={"Origin": "https://copia.github.io"}):
            pass
    assert exc.value.code == 1008
    assert "ABCDEFGH" not in main.sessions
    with client.websocket_connect("/ws/client/ABCDEFGH", headers={"Origin": "https://trucksim-dash.com"}):
        pass
    assert "ABCDEFGH" in main.sessions


def test_modo_avisar_deja_pasar_otros_origenes(client, monkeypatch):
    monkeypatch.setenv("TRUCKDASH_ORIGENES", "avisar")
    assert client.get("/health", headers={"Origin": "https://copia.github.io"}).status_code == 200


# --- Plan de ruta compartido y voz por sesion (Discord 22-10, Gargamosch) ---

def _hasta_tipo(ws, main, tipo, maximo=20):
    """El proximo mensaje de ese tipo (salteando session_state y demas)."""
    for _ in range(maximo):
        msg = main.json.loads(ws.receive_text())
        if msg.get("type") == tipo:
            return msg
    raise AssertionError(f"no llego {tipo}")


PLAN = [{"pos": [100.5, -200.25], "inGame": True, "label": "Fuel", "kind": "g"},
        {"pos": [300, 400], "inGame": False, "label": None}]


def test_el_plan_de_ruta_llega_a_las_otras_pestanas_y_a_las_que_abren_despues(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as tablet, \
            client.websocket_connect(f"/ws/live/{code}") as celular, \
            client.websocket_connect(f"/ws/live/{code}") as vieja:
        for ws, device in ((tablet, "tablet01"), (celular, "celular1")):
            ws.send_text(main.json.dumps({"type": "route_plan_hello", "device": device, "plans": {}}))
            assert _hasta_tipo(ws, main, "voice_device")["device"] is None
        tablet.send_text(main.json.dumps({"type": "set_route_plan", "variant": "ats", "list": PLAN, "nonce": "abc123"}))
        msg = _hasta_tipo(celular, main, "route_plan")
        assert msg["nonce"] == "abc123"
        assert msg["variant"] == "ats" and msg["rev"] > 0
        assert msg["list"] == [{"pos": [100.5, -200.25], "inGame": True, "label": "Fuel", "kind": "g"},
                               {"pos": [300.0, 400.0], "inGame": False, "label": None}]
        # El que lo mando tambien lo recibe (asi sabe el rev)
        assert _hasta_tipo(tablet, main, "route_plan")["rev"] == msg["rev"]
        # Una pestana que no saludo (web vieja) no lo recibe: lo tomaria por telemetria
        tablet.send_text(main.json.dumps({"type": "set_live_share", "enabled": False, "explicit": True}))
        siguientes = [main.json.loads(vieja.receive_text())["type"] for _ in range(3)]
        assert "route_plan" not in siguientes and siguientes[-1] == "live_share_state"
        # La que abre despues lo recibe al saludar
        with client.websocket_connect(f"/ws/live/{code}") as pc:
            pc.send_text(main.json.dumps({"type": "route_plan_hello", "device": "pcdelcasa", "plans": {}}))
            assert _hasta_tipo(pc, main, "route_plan")["rev"] == msg["rev"]


def test_lo_que_trae_una_pestana_al_conectar_no_pisa_un_plan_mas_nuevo(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as a:
        a.send_text(main.json.dumps({"type": "route_plan_hello", "device": "aaaaaaaa", "plans": {}}))
        a.send_text(main.json.dumps({"type": "set_route_plan", "variant": "ets2", "list": PLAN[:1]}))
        rev = _hasta_tipo(a, main, "route_plan")["rev"]
        with client.websocket_connect(f"/ws/live/{code}") as b:
            # Trae uno mas viejo: no cuenta, y le llega el del relay
            b.send_text(main.json.dumps({"type": "route_plan_hello", "device": "bbbbbbbb",
                                         "plans": {"ets2": {"list": PLAN, "rev": rev - 1}}}))
            msg = _hasta_tipo(b, main, "route_plan")
            assert msg["rev"] == rev and len(msg["list"]) == 1
    # El relay se reinicio y perdio la sesion: la pestana con el rev mas alto lo vuelve a dejar
    session = main.sessions[code]
    session.route_plans.clear()
    with client.websocket_connect(f"/ws/live/{code}") as b, client.websocket_connect(f"/ws/live/{code}") as a:
        b.send_text(main.json.dumps({"type": "route_plan_hello", "device": "bbbbbbbb",
                                     "plans": {"ets2": {"list": PLAN, "rev": rev - 1}}}))
        assert _hasta_tipo(b, main, "route_plan")["rev"] == rev - 1
        a.send_text(main.json.dumps({"type": "route_plan_hello", "device": "aaaaaaaa",
                                     "plans": {"ets2": {"list": PLAN[:1], "rev": rev}}}))
        assert len(_hasta_tipo(b, main, "route_plan")["list"]) == 1
        assert session.route_plans["ets2"]["rev"] == rev


def test_un_plan_que_no_tiene_forma_de_waypoints_no_se_guarda(main):
    session = main.Session("PLANMALO")
    assert main.apply_set_route_plan(session, {"variant": "ats", "list": [{"pos": [1]}]}) is None
    assert main.apply_set_route_plan(session, {"variant": "ats", "list": [{"pos": [1, 2]}] * 10}) is None
    assert main.apply_set_route_plan(session, {"variant": "../x", "list": []}) is None
    assert main.apply_set_route_plan(session, {"variant": "ats", "list": [{"pos": [float("nan"), 2]}]}) is None
    # Una lista vacia si: es haberlos sacado todos
    assert main.apply_set_route_plan(session, {"variant": "ats", "list": []}) == "ats"
    assert session.route_plans["ats"]["list"] == []
    assert main.clean_route_plan([{"pos": [1, 2], "label": "x" * 200, "kind": "gas"}]) == \
        [{"pos": [1.0, 2.0], "inGame": False, "label": "x" * 80, "kind": "ga"}]


def test_la_voz_la_toma_un_dispositivo_y_la_suelta_solo_el(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as pc, client.websocket_connect(f"/ws/live/{code}") as celular:
        for ws, device in ((pc, "pcdelcasa"), (celular, "celular1")):
            ws.send_text(main.json.dumps({"type": "route_plan_hello", "device": device, "plans": {}}))
            _hasta_tipo(ws, main, "voice_device")
        celular.send_text(main.json.dumps({"type": "set_voice_device", "device": "pcdelcasa", "kind": "computer",
                                           "os": "Windows", "browser": "Chrome"}))
        msg = _hasta_tipo(pc, main, "voice_device")
        assert msg == {"type": "voice_device", "device": "pcdelcasa", "kind": "computer", "os": "Windows", "browser": "Chrome"}
        # Soltarla solo puede el que la tiene
        celular.send_text(main.json.dumps({"type": "set_voice_device", "device": None, "from": "celular1"}))
        celular.send_text(main.json.dumps({"type": "set_voice_device", "device": None, "from": "pcdelcasa"}))
        assert _hasta_tipo(pc, main, "voice_device")["device"] is None


def test_la_voz_vuelve_al_reconectar_y_se_suelta_si_su_dispositivo_no_vuelve(client, main, monkeypatch):
    monkeypatch.setattr(main, "VOICE_DEVICE_GRACE_S", 0.05)
    code = client.post("/pair/new").json()["code"]
    voz = {"device": "celular1", "kind": "phone", "os": "Android", "browser": "Chrome"}
    with client.websocket_connect(f"/ws/live/{code}") as pc:
        pc.send_text(main.json.dumps({"type": "route_plan_hello", "device": "pcdelcasa", "plans": {}}))
        _hasta_tipo(pc, main, "voice_device")
        # El celular que la tenia antes de que el relay se reiniciara la recupera
        with client.websocket_connect(f"/ws/live/{code}") as celular:
            celular.send_text(main.json.dumps({"type": "route_plan_hello", "device": "celular1", "plans": {}, "voice": voz}))
            assert _hasta_tipo(pc, main, "voice_device")["device"] == "celular1"
        # Se fue y no volvio: la voz queda libre
        assert _hasta_tipo(pc, main, "voice_device")["device"] is None


def test_la_conexion_solo_de_plan_no_recibe_telemetria_ni_cuenta_como_tablero(client, main):
    """La pestana por LAN (?role=plan): la telemetria le llega por la red de la
    casa; del relay solo el plan, la voz y los ajustes de ruta."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as cliente, \
            client.websocket_connect(f"/ws/live/{code}") as tablero, \
            client.websocket_connect(f"/ws/live/{code}?role=plan") as lan:
        session = main.sessions[code]
        assert session.viewer_ws_list and len(session.viewer_ws_list) == 1
        lan.send_text(main.json.dumps({"type": "route_plan_hello", "device": "tabletlan", "plans": {}}))
        assert _hasta_tipo(lan, main, "voice_device")["device"] is None
        tablero.send_text(main.json.dumps({"type": "route_plan_hello", "device": "celular1", "plans": {}}))
        _hasta_tipo(tablero, main, "voice_device")
        cliente.send_text(main.json.dumps({"game": "ats", "speedKmh": 50, "position": {"x": 1, "z": 2}}))
        assert main.json.loads(tablero.receive_text())["speedKmh"] == 50
        # Un comando por la conexion de plan no llega al cliente: solo plan
        lan.send_text(main.json.dumps({"type": "command", "action": "lights"}))
        lan.send_text(main.json.dumps({"type": "set_route_plan", "variant": "ats", "list": PLAN[:1], "nonce": "lan1"}))
        # Lo primero que le llega es su plan, no la telemetria ni el comando
        msg = main.json.loads(lan.receive_text())
        assert msg["type"] == "route_plan" and msg["nonce"] == "lan1"
        assert _hasta_tipo(tablero, main, "route_plan")["rev"] == msg["rev"]


def test_los_ajustes_de_ruta_son_de_la_sesion(client, main):
    code = client.post("/pair/new").json()["code"]
    prefs = {"profile": "shortest", "dlcAuto": False, "dlcOff": {"ats": ["co", "ut"], "ets2": []}}
    with client.websocket_connect(f"/ws/live/{code}") as pc, client.websocket_connect(f"/ws/live/{code}") as celular:
        # El primero en llegar con lo suyo (nunca sincronizado) lo deja, con rev 1
        pc.send_text(main.json.dumps({"type": "route_plan_hello", "device": "pcdelcasa", "plans": {},
                                      "prefs": {**prefs, "rev": 0}}))
        assert _hasta_tipo(pc, main, "route_prefs")["rev"] == 1
        celular.send_text(main.json.dumps({"type": "route_plan_hello", "device": "celular1", "plans": {},
                                           "prefs": {"profile": "fastest", "dlcAuto": True, "dlcOff": {"ats": [], "ets2": []}, "rev": 0}}))
        msg = _hasta_tipo(celular, main, "route_prefs")
        assert msg["profile"] == "shortest" and msg["dlcOff"]["ats"] == ["co", "ut"] and msg["rev"] == 1
        # Un cambio en el celular llega a la PC con rev de verdad
        celular.send_text(main.json.dumps({"type": "set_route_prefs", **prefs, "profile": "fastest", "nonce": "cel1"}))
        msg = _hasta_tipo(pc, main, "route_prefs")
        assert msg["profile"] == "fastest" and msg["nonce"] == "cel1" and msg["rev"] > 1
    session = main.Session("PREFSMAL")
    assert main.apply_set_route_prefs(session, {"profile": "rapida", "dlcOff": {}}) is False
    assert main.apply_set_route_prefs(session, {"profile": "fastest", "dlcOff": {"ats": "co"}}) is False
    assert main.clean_route_prefs({"profile": "fastest", "dlcOff": {"ats": ["co", "../x", 3]}}) == \
        {"profile": "fastest", "dlcAuto": False, "dlcOff": {"ats": ["co"], "ets2": []}}


def test_dos_listas_sin_sincronizar_quedan_la_del_primero_en_los_dos(client, main):
    """Waypoints de antes del plan compartido (rev 0) en dos dispositivos: el
    segundo adopta el del primero, que entra con rev 1."""
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as a, client.websocket_connect(f"/ws/live/{code}") as b:
        a.send_text(main.json.dumps({"type": "route_plan_hello", "device": "aaaaaaaa", "plans": {"ats": {"list": PLAN, "rev": 0}}}))
        assert _hasta_tipo(a, main, "route_plan")["rev"] == 1
        b.send_text(main.json.dumps({"type": "route_plan_hello", "device": "bbbbbbbb", "plans": {"ats": {"list": PLAN[:1], "rev": 0}}}))
        msg = _hasta_tipo(b, main, "route_plan")
        assert msg["rev"] == 1 and len(msg["list"]) == 2


# ---------------------------------------------------------------------------
# Conductores de las ultimas 24 h (HyperLogLog por hora, record_driver_seen)

# Un dia UTC cualquiera a las 10:00, para los tests con hora fija.
DIA_FIJO = 20409
DIEZ_UTC = DIA_FIJO * 86400 + 10 * 3600


def test_el_sketch_cuenta_casi_exacto_y_no_repite(main):
    import random
    rnd = random.Random(7)
    regs = bytearray(main.DRIVERS_HLL_M)
    hashes = [rnd.getrandbits(64) for _ in range(3000)]
    for h in hashes:
        main.hll_add(regs, h)
    for h in hashes[:500]:  # la misma PC otra vez no suma
        assert main.hll_add(regs, h) is False
    assert abs(main.hll_count(regs) - 3000) <= 60
    pocos = bytearray(main.DRIVERS_HLL_M)
    for i in range(10):
        main.hll_add(pocos, main.driver_hash(f"PC{i:06d}"))
    assert main.hll_count(pocos) == 10
    assert main.hll_count(bytearray(main.DRIVERS_HLL_M)) == 0


def test_la_telemetria_cuenta_la_pc_y_el_client_status_solo_no(client, main):
    jugando = client.post("/pair/new").json()["code"]
    en_el_menu = client.post("/pair/new").json()["code"]
    tick = main.json.dumps({"position": {"x": 1, "z": 2}, "event": {"jobDelivered": False}})
    with client.websocket_connect(f"/ws/client/{jugando}") as ws, \
            client.websocket_connect(f"/ws/client/{en_el_menu}") as menu:
        menu.send_text(main.json.dumps({"type": "client_status", "status": "waiting_game"}))
        for _ in range(5):
            ws.send_text(tick)
        import time as _time
        _time.sleep(0.2)
    assert main.drivers_counts(main.time.time())["last_24h"] == 1
    # Recien desplegado no se publica: el numero de 24 h se quedaria corto
    assert client.get("/health").json()["drivers_24h"] is None
    main._drivers_since = main.time.time() - 25 * 3600
    main._drivers_cache.clear()
    assert client.get("/health").json()["drivers_24h"] == 1


def test_la_ventana_es_de_24_horas_y_cada_dia_guarda_su_total(main):
    a, b = main.Session("AAAAAAAA"), main.Session("BBBBBBBB")
    main.record_driver_seen(a, DIEZ_UTC)
    main.record_driver_seen(b, DIEZ_UTC + 3600)
    main.record_driver_seen(a, DIEZ_UTC + 3700)  # otra hora, la misma PC
    conteos = main.drivers_counts(DIEZ_UTC + 2 * 3600)
    assert conteos["last_24h"] == 2 and conteos["today"] == 2
    # Al dia siguiente a las 9:30 las dos siguen en la ventana; hoy, ninguna
    conteos = main.drivers_counts(DIEZ_UTC + 23 * 3600 + 1800)
    assert conteos["last_24h"] == 2 and conteos["today"] == 0
    assert main._drivers_days == {main._dia_utc(DIA_FIJO): 2}
    # A las 10:30 del dia siguiente la hora de las 10 de ayer salio de la
    # ventana, pero en la de las 11 estan las dos (b y la segunda de a)
    assert main.drivers_counts(DIEZ_UTC + 24 * 3600 + 1800)["last_24h"] == 2
    assert main.drivers_counts(DIEZ_UTC + 25 * 3600 + 1800)["last_24h"] == 0
    assert all(h > (DIEZ_UTC + 25 * 3600) // 3600 - 24 for h in main._drivers_hours)
    assert main._drivers_days == {main._dia_utc(DIA_FIJO): 2}


def test_lo_guardado_vuelve_sin_codigos_y_sin_contar_dos_veces(main):
    # Codigos que no pueden aparecer por casualidad en el base64 de los registros
    a, b, c = main.Session("KQ7ZX2PM"), main.Session("WJ4RT9HN"), main.Session("CX3VB8LD")
    main.record_driver_seen(a, DIEZ_UTC)
    main.record_driver_seen(b, DIEZ_UTC)
    guardado = main.drivers_snapshot()
    for codigo in ("KQ7ZX2PM", "WJ4RT9HN", str(a.driver_hash), format(a.driver_hash, "x")):
        assert codigo not in guardado
    # Un redeploy: la memoria vacia, llega c antes de leer R2, y despues a otra vez
    main._drivers_hours.clear()
    main._drivers_days.clear()
    main._drivers_since = None
    main.record_driver_seen(c, DIEZ_UTC + 60)
    main.apply_drivers_snapshot(main.json.loads(guardado))
    main.record_driver_seen(main.Session("KQ7ZX2PM"), DIEZ_UTC + 120)
    assert main.drivers_counts(DIEZ_UTC + 180)["last_24h"] == 3
    assert main._drivers_since == DIEZ_UTC
    # Basura en el archivo no rompe nada
    main.apply_drivers_snapshot({"v": 1, "hours": {"x": "!!", "5": "AAAA"}, "days": {"d": "no"}, "since": True})
    main.apply_drivers_snapshot(["no", "es", "un", "dict"])


def test_admin_stats_trae_los_conductores(client, main):
    main.record_driver_seen(main.Session("AAAAAAAA"), main.time.time())
    body = client.get("/admin/stats", headers={"X-Admin-Key": "test-admin-key"}).json()
    assert body["drivers"]["last_24h"] == 1 and body["drivers"]["today"] == 1
    assert body["drivers"]["full_window"] is False and isinstance(body["drivers"]["daily"], dict)


# ------------------------------------------------------------ mapa de las VTC

VTC_CLAVE = "clave-de-prueba"
VTC_ID = "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b"
# El mismo ejemplo que tests/test_vtc_pase.py de truckdash-loginapp: firmado
# alla con esta clave, vence en 1795810320.
VTC_EJEMPLO = ("eyJjIjoiI2ZmOGEzZCIsImV4cCI6MTc5NTgxMDMyMCwiaG4iOmZhbHNlLCJtb2RlIjoidnRjIiwibiI6ImFuYSIsIm91dCI6ZmFsc2Us"
               "InB1YiI6Im5hbWVzIiwicmMiOm51bGwsInJuIjpudWxsLCJ0YWciOiJLTCIsInUiOiJ1MSIsInYiOjEsInZ0YyI6InYxIn0"
               ".14oxB99wKRitQvO--qe5Fw9pyMlmId97Q8_F5IJkgo4")


def _pase(main, **contenido):
    """Un pase como los de la API (vtc_pase.firmar), vigente 12 minutos."""
    import base64, hashlib, hmac
    datos = {"u": "u1", "n": "ana", "vtc": VTC_ID, "tag": "KL", "c": "#ff8a3d", "rn": "Driver", "rc": "#88aaff",
             "mode": "vtc", "pub": "off", "out": False, "hn": False, "v": 1, "exp": int(main.time.time()) + 720}
    datos.update(contenido)
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")
    cuerpo = b64(main.json.dumps(datos, separators=(",", ":"), sort_keys=True).encode())
    return cuerpo + "." + b64(hmac.new(VTC_CLAVE.encode(), cuerpo.encode(), hashlib.sha256).digest())


def _chofer(main, code, **contenido):
    s = main.Session(code)
    s.vtc_pass = main.vtc_pass_valido(_pase(main, **contenido), main.time.time())
    s.last_game = "ets2"
    s.last_position = {"x": 12345.678, "z": -6789.12, "ts": main.time.time()}
    s.last_summary = {"heading": 1.5, "speedKmh": 80, "cargo": "Cement", "citySrc": "Berlin", "cityDst": "Praha"}
    main.sessions[code] = s
    return s


@pytest.fixture
def con_clave_vtc(main, monkeypatch):
    monkeypatch.setattr(main, "VTC_PASS_KEY", VTC_CLAVE)


def test_el_pase_de_la_api_verifica_aca(main, con_clave_vtc):
    datos = main.vtc_pass_valido(VTC_EJEMPLO, 1795810320 - 60)
    assert (datos["n"], datos["vtc"], datos["pub"], datos["mode"]) == ("ana", "v1", "names", "vtc")
    assert main.vtc_pass_valido(VTC_EJEMPLO, 1795810320) is None  # vencido
    cuerpo, firma = VTC_EJEMPLO.split(".")
    for roto in (cuerpo + "." + firma[:-2] + "AA", cuerpo + "x." + firma, "nada", None, 7):
        assert main.vtc_pass_valido(roto, 1795810320 - 60) is None
    main.VTC_PASS_KEY = "otra"
    assert main.vtc_pass_valido(VTC_EJEMPLO, 1795810320 - 60) is None


def test_el_pase_lo_manda_el_cliente_y_no_le_llega_al_tablero(client, main, con_clave_vtc):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/live/{code}") as viewer:
        viewer.receive_text(); viewer.receive_text()
        with client.websocket_connect(f"/ws/client/{code}") as cliente:
            viewer.receive_text()
            cliente.receive_text(); cliente.receive_text()
            cliente.send_text(main.json.dumps({"type": "vtc_pass", "pass": _pase(main)}))
            cliente.send_text(main.json.dumps({"type": "probe"}))
            # Lo siguiente que ve el tablero es lo que vino despues, no el pase
            assert main.json.loads(viewer.receive_text())["type"] == "probe"
            assert main.sessions[code].vtc_pass["n"] == "ana"
            cliente.send_text(main.json.dumps({"type": "vtc_pass", "pass": None}))
            cliente.send_text(main.json.dumps({"type": "probe"}))
            assert main.json.loads(viewer.receive_text())["type"] == "probe"
            assert main.sessions[code].vtc_pass is None


def _espectador(client, main, saludo):
    ws = client.websocket_connect(f"/ws/vtcmap/{VTC_ID}")
    conexion = ws.__enter__()
    conexion.send_text(main.json.dumps(saludo))
    return ws, conexion


def test_los_miembros_ven_a_todos_con_nombre(client, main, con_clave_vtc):
    _chofer(main, "AAAA1111", hn=True, out=True)
    _chofer(main, "BBBB2222", n="juan", mode="personal")      # personal: nadie lo ve
    _chofer(main, "CCCC3333", n="otro", vtc="9" * 36)          # de otra empresa
    with client.websocket_connect(f"/ws/vtcmap/{VTC_ID}") as ws:
        ws.send_text(main.json.dumps({"type": "hello", "pass": _pase(main, n="eva")}))
        msg = main.json.loads(ws.receive_text())
    assert msg["type"] == "vtc_players" and msg["view"] == "members"
    assert len(msg["players"]) == 1
    p = msg["players"][0]
    assert (p["name"], p["rank"], p["game"], p["x"], p["cargo"], p["cityDst"]) == ("ana", "Driver", "ets2", 12345.7, "Cement", "Praha")
    assert p["id"] != main.sessions["AAAA1111"].public_id


def test_lo_publico_segun_la_empresa(client, main, con_clave_vtc):
    def publico():
        with client.websocket_connect(f"/ws/vtcmap/{VTC_ID}") as ws:
            ws.send_text(main.json.dumps({"type": "hello"}))
            msg = main.json.loads(ws.receive_text())
        assert msg["view"] == "public"
        return msg["players"]

    s = _chofer(main, "AAAA1111", pub="off")
    assert publico() == []
    s.vtc_pass["pub"] = "anonymous"
    assert publico() == [{"game": "ets2", "x": 12250, "z": -6750}]
    s.vtc_pass["pub"] = "names"
    assert publico()[0]["name"] == "ana"
    s.vtc_pass["hn"] = True
    assert publico()[0]["name"] is None
    s.vtc_pass["out"] = True
    assert publico() == []


def test_el_mapa_de_la_empresa_sigue_en_cada_tick(client, main, con_clave_vtc):
    with client.websocket_connect(f"/ws/vtcmap/{VTC_ID}") as ws:
        ws.send_text(main.json.dumps({"type": "hello", "pass": _pase(main)}))
        assert main.json.loads(ws.receive_text())["players"] == []
        _chofer(main, "AAAA1111")
        main.broadcast_vtc_maps()
        assert [p["name"] for p in main.json.loads(ws.receive_text())["players"]] == ["ana"]
        # Sin datos hace rato (cerro el juego): sale
        main.sessions["AAAA1111"].last_position["ts"] -= main.LIVE_POSITION_STALE_SECONDS + 1
        main.broadcast_vtc_maps()
        assert main.json.loads(ws.receive_text())["players"] == []


def test_un_pase_ajeno_o_sin_clave_no_entra(client, main, con_clave_vtc):
    import starlette.websockets
    for saludo in ({"type": "hello", "pass": _pase(main, vtc="9" * 36)}, {"type": "hello", "pass": "basura"},
                   {"type": "otra cosa"}):
        with client.websocket_connect(f"/ws/vtcmap/{VTC_ID}") as ws:
            ws.send_text(main.json.dumps(saludo))
            with pytest.raises(starlette.websockets.WebSocketDisconnect) as fin:
                ws.receive_text()
        assert fin.value.code == 4401, saludo
    with client.websocket_connect("/ws/vtcmap/no-es-un-id") as ws:
        with pytest.raises(starlette.websockets.WebSocketDisconnect) as fin:
            ws.receive_text()
    assert fin.value.code == 4404
    main.VTC_PASS_KEY = ""
    with client.websocket_connect(f"/ws/vtcmap/{VTC_ID}") as ws:
        with pytest.raises(starlette.websockets.WebSocketDisconnect) as fin:
            ws.receive_text()
    assert fin.value.code == 4503
    # Y sin clave el pase del cliente no vale
    assert main.vtc_pass_valido(_pase(main), main.time.time()) is None


def test_un_miembro_con_el_pase_vencido_ve_lo_publico(client, main, con_clave_vtc):
    s = _chofer(main, "AAAA1111", pub="anonymous")
    with client.websocket_connect(f"/ws/vtcmap/{VTC_ID}") as ws:
        ws.send_text(main.json.dumps({"type": "hello", "pass": _pase(main)}))
        assert main.json.loads(ws.receive_text())["view"] == "members"
        espectador = next(iter(main.vtc_map_spectators[VTC_ID].values()))
        espectador["exp"] = int(main.time.time()) - 1
        main.broadcast_vtc_maps()
        msg = main.json.loads(ws.receive_text())
        assert msg["view"] == "public" and "name" not in msg["players"][0]
        # Renovado, otra vez de miembro
        ws.send_text(main.json.dumps({"type": "hello", "pass": _pase(main)}))
        ws.send_text("{}")  # otro mensaje para saber que el saludo ya se proceso
        for _ in range(50):
            if espectador["exp"] > main.time.time():
                break
            main.time.sleep(0.02)
        main.broadcast_vtc_maps()
        assert main.json.loads(ws.receive_text())["view"] == "members"
    assert s.vtc_pass["pub"] == "anonymous"


def test_el_juego_se_guarda_de_la_telemetria(client, main):
    code = client.post("/pair/new").json()["code"]
    with client.websocket_connect(f"/ws/client/{code}") as cliente:
        cliente.receive_text()
        cliente.send_text(main.json.dumps({"event": {}, "game": "ats", "position": {"x": 1.0, "z": 2.0}}))
        cliente.send_text(main.json.dumps({"type": "probe"}))
        for _ in range(50):
            if main.sessions[code].last_game:
                break
            main.time.sleep(0.02)
    assert main.sessions[code].last_game == "ats" and main.sessions[code].map_variant is None


# --------------------------------------------------------- jugadores HaulMP

def _haulmp_falso(main, monkeypatch):
    pedidos = []

    def falso(path):
        pedidos.append(path)
        if path == "/api/servers":
            return [{"id": "europe1", "name": "Europe 1", "online": True},
                    {"id": "events", "name": "Events", "online": False},
                    {"id": "../x?y", "name": "raro", "online": True}], main.time.time()
        return {"online": True, "players": [
            {"id": 7, "name": "Ana", "x": 100.04, "z": 200, "h": 1.5707963, "speed": 74.3, "age": 80, "tr": [[1, 2, 3]]},
            {"id": 8, "name": "Lejos", "x": 90000, "z": 0, "h": 0, "speed": 0, "age": 80},
            {"id": 9, "name": "Rota", "x": float("nan"), "z": 0}, None]}, main.time.time() - 2
    monkeypatch.setattr(main, "_haulmp_get", falso)

    def en_el_acto():
        main._refresh_haulmp_blocking()
        main._haulmp_lock.release()
    monkeypatch.setattr(main, "_haulmp_lanzar", en_el_acto)
    return pedidos


def test_haulmp_la_hora_es_la_de_ellos_con_el_menor_desfase(main):
    # Nuestro reloj adelanta 100 s; la segunda respuesta tardo 3 s de mas.
    assert main._haulmp_hora(1_000_000, 1100.0) == 1100.0
    assert main._haulmp_hora(1_010_000, 1113.0) == 1110.0
    assert main._haulmp_hora(None, 5.0) == 5.0


def test_haulmp_contesta_sin_esperarlos(main, client, monkeypatch):
    seguir = main.threading.Event()
    monkeypatch.setattr(main, "_haulmp_get", lambda path: seguir.wait(10) and ([], 0))
    assert client.get("/haulmp/near?x=0&z=0").json()["servers"] == []
    assert main._haulmp_lock.locked()
    seguir.set()
    for _ in range(100):
        if not main._haulmp_lock.locked():
            break
        main.time.sleep(0.02)
    assert not main._haulmp_lock.locked()


def test_haulmp_da_los_de_cerca_en_grados_de_brujula(main, client, monkeypatch):
    _haulmp_falso(main, monkeypatch)
    r = client.get("/haulmp/near?x=0&z=0").json()
    assert [s["id"] for s in r["servers"]] == ["europe1"]
    [ana] = r["servers"][0]["players"]
    # h = +90 grados antihorario: mira al oeste.
    assert (ana["id"], ana["x"], ana["heading"], ana["speedKmh"]) == ("7", 100.0, 270, 74)
    # Los 80 ms de ellos mas los 2 s que tardo en bajar.
    assert 2080 <= ana["age"] < 4000 and "tr" not in ana


def test_haulmp_se_pide_una_vez_para_todos(main, client, monkeypatch):
    """Lo acordado con ellos: una consulta por servidor cada 5 s."""
    pedidos = _haulmp_falso(main, monkeypatch)
    for i in range(10):
        client.get(f"/haulmp/near?x={i}&z=0")
    assert pedidos == ["/api/servers", "/api/live?server=europe1"]
    main._haulmp_cache["next_at"] = 0
    client.get("/haulmp/near?x=0&z=0")
    assert pedidos[2:] == ["/api/live?server=europe1"]


def test_haulmp_caido_espera_y_lo_viejo_vence(main, client, monkeypatch):
    _haulmp_falso(main, monkeypatch)
    assert client.get("/haulmp/near?x=0&z=0").json()["servers"]
    intentos = []

    def roto(path):
        intentos.append(path)
        raise OSError("caido")
    monkeypatch.setattr(main, "_haulmp_get", roto)
    main._haulmp_cache["next_at"] = 0
    # Falla: sigue lo ultimo bueno y no se insiste.
    assert client.get("/haulmp/near?x=0&z=0").json()["servers"]
    client.get("/haulmp/near?x=0&z=0")
    assert len(intentos) == 1
    main._haulmp_cache["feeds"]["europe1"]["at"] -= main.HAULMP_MAX_AGE_SECONDS + 1
    assert client.get("/haulmp/near?x=0&z=0").json()["servers"] == []


def test_haulmp_se_apaga_y_valida(main, client, monkeypatch):
    pedidos = _haulmp_falso(main, monkeypatch)
    assert client.get("/haulmp/near?x=nan&z=0").status_code == 422
    monkeypatch.setattr(main, "HAULMP_ENABLED", False)
    assert client.get("/haulmp/near?x=0&z=0").json() == {"enabled": False, "servers": []}
    assert pedidos == []
