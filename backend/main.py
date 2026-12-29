"""
Backend minimo del companion de ETS2/ATS. (rebuild cache-bust)

Actua como relay en tiempo real entre:
  - el cliente local (lee la telemetria del juego y la manda por WebSocket)
  - la web (se conecta con el mismo codigo de pairing y recibe los datos)

No hay cuentas de usuario en esta primera etapa: el pairing es por codigo
corto generado en el momento (igual que vincular un Chromecast), valido
mientras dure la sesion del proceso. No se persiste nada en DB todavia.
"""

import asyncio
import base64
import gzip
import hashlib
import hmac
import json
import logging
import math
import os
import re
import secrets
import string
import threading
import time
import urllib.request
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

import boto3
from fastapi import FastAPI, Header, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

# Monitoreo de errores: se activa solo si esta seteada la env var SENTRY_DSN
# en Railway. Si no esta, no hace nada y no rompe el arranque (mismo patron
# que en el backend de Playloggr).
_sentry_dsn = os.environ.get("SENTRY_DSN", "")
if _sentry_dsn:
    import sentry_sdk

    sentry_sdk.init(
        dsn=_sentry_dsn,
        traces_sample_rate=0.1,
        environment=os.environ.get("RAILWAY_ENVIRONMENT_NAME", "production"),
        send_default_pii=True,
    )

app = FastAPI(title="Truck Companion Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Desde un navegador, el relay solo atiende a la web propia y a la copia que
# sirve el cliente en la red local (modo LAN, http://<ip de la PC>:27765). El
# repo es publico: una copia de la web alojada en otro dominio funcionaba
# tal cual contra este relay (17-10). Sin header Origin (el cliente de
# Python, el servidor LAN, curl) no se mira nada: no son navegadores.
# TRUCKDASH_ORIGENES=avisar deja pasar todo y solo anota en el log los
# origenes que se rechazarian (por si uno legitimo quedo afuera).
ORIGENES_WEB = {"https://trucksim-dash.com", "https://www.trucksim-dash.com"}
_ORIGEN_LOCAL = re.compile(
    r"^https?://("
    r"localhost|\[::1\]|127\.\d+\.\d+\.\d+"
    r"|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+"
    r"|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+"  # VPN de malla (Tailscale, CGNAT)
    r"|[a-z0-9-]+|[a-z0-9-]+\.local"  # el nombre de la PC en la red local
    r")(:\d+)?$",
    re.IGNORECASE,
)
_origenes_avisados: dict[str, float] = {}


def origen_permitido(origin: Optional[str]) -> bool:
    if not origin:
        return True
    return origin in ORIGENES_WEB or bool(_ORIGEN_LOCAL.match(origin))


class SoloOrigenesPropios:
    """Rechaza (403, o el handshake del WebSocket) lo que llega desde un
    navegador en otro dominio."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            origin = next((v.decode("latin-1") for k, v in scope.get("headers", []) if k == b"origin"), None)
            if not origen_permitido(origin):
                ahora = time.time()
                if ahora - _origenes_avisados.get(origin, 0) > 3600:
                    _origenes_avisados[origin] = ahora
                    logging.warning("Origen ajeno %s en %s", origin, scope.get("path"))
                if os.environ.get("TRUCKDASH_ORIGENES", "aplicar") != "avisar":
                    if scope["type"] == "websocket":
                        await receive()  # websocket.connect
                        await send({"type": "websocket.close", "code": 1008})
                    else:
                        await send({"type": "http.response.start", "status": 403,
                                    "headers": [(b"content-type", b"text/plain; charset=utf-8")]})
                        await send({"type": "http.response.body", "body": b"origin not allowed"})
                    return
        await self.app(scope, receive, send)


app.add_middleware(SoloOrigenesPropios)

# 8 caracteres alfanumericos (36^8 ~= 2.8 billones de combinaciones) en vez de
# 6 (36^6 ~= 2.200 millones) para que adivinar un codigo ajeno sea muchisimo
# mas caro, sumado al limite de intentos de abajo.
PAIRING_CODE_LENGTH = 8
PAIRING_CODE_TTL_SECONDS = 10 * 60

# Limite basico de intentos por IP para las conexiones que requieren un codigo
# valido (/ws/live y /ws/client), asi no se puede probar codigos al voleo en
# rafaga. No es un rate limiter robusto (no sobrevive un restart, no distingue
# proxies), pero alcanza para esta escala y sube mucho el costo de adivinar.
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_ATTEMPTS = 20
_attempt_log: dict[str, deque] = defaultdict(deque)


def check_rate_limit(client_ip: str) -> bool:
    now = time.time()
    log = _attempt_log[client_ip]
    while log and now - log[0] > RATE_LIMIT_WINDOW_SECONDS:
        log.popleft()
    if len(log) >= RATE_LIMIT_MAX_ATTEMPTS:
        return False
    log.append(now)
    return True


# Contador historico de "choferes que trackearon un viaje" (una sesion se
# cuenta la primera vez que un cliente local se conecta con un codigo, no por
# cada reconexion) + sesiones por dia. Se persiste en R2 (mismo bucket que los
# tiles del mapa, bajo otro prefijo) porque el filesystem de Railway es
# efimero - se pierde en cada redeploy, y esto es justamente el dato que
# queremos que sobreviva a los redeploys.
ADMIN_KEY = os.environ.get("ADMIN_KEY")
# Webhook global de Discord (uno solo, compartido por todos los usuarios) que
# postea cada trabajo entregado - se activa solo si esta seteada la env var en
# Railway, igual patron que SENTRY_DSN. Se crea en el canal de Discord via
# Integraciones -> Webhooks -> Copiar URL.
DISCORD_WEBHOOK_URL = os.environ.get("DISCORD_WEBHOOK_URL")
# Webhook aparte para los resumenes de convoy (opt-in del creador). Sin la env var no se postea nada.
DISCORD_CONVOY_WEBHOOK_URL = os.environ.get("DISCORD_CONVOY_WEBHOOK_URL")
R2_ENDPOINT = os.environ.get("R2_ENDPOINT")
R2_ACCESS_KEY_ID = os.environ.get("R2_ACCESS_KEY_ID")
R2_SECRET_ACCESS_KEY = os.environ.get("R2_SECRET_ACCESS_KEY")
R2_STATS_BUCKET = os.environ.get("R2_STATS_BUCKET", "trucksim-dash-maps")
STATS_KEY = "stats/session-stats.json"

_stats_lock = threading.Lock()
_stats_cache: Optional[dict] = None


def _r2_client():
    if not (R2_ENDPOINT and R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY):
        return None
    return boto3.client(
        "s3",
        endpoint_url=R2_ENDPOINT,
        aws_access_key_id=R2_ACCESS_KEY_ID,
        aws_secret_access_key=R2_SECRET_ACCESS_KEY,
    )


def _load_stats() -> dict:
    global _stats_cache
    if _stats_cache is not None:
        return _stats_cache
    client = _r2_client()
    if client is not None:
        try:
            obj = client.get_object(Bucket=R2_STATS_BUCKET, Key=STATS_KEY)
            _stats_cache = json.loads(obj["Body"].read())
            return _stats_cache
        except Exception:
            logging.info("No previous stats file in R2 yet (or R2 unreachable), starting from zero")
    _stats_cache = {"total_sessions": 0, "daily": {}}
    return _stats_cache


def _save_stats():
    client = _r2_client()
    if client is None or _stats_cache is None:
        return
    try:
        client.put_object(
            Bucket=R2_STATS_BUCKET,
            Key=STATS_KEY,
            Body=json.dumps(_stats_cache).encode("utf-8"),
            ContentType="application/json",
        )
    except Exception:
        logging.exception("Failed to persist session stats to R2")


# ---------------------------------------------------------------------------
# Conductores de las ultimas 24 h: cuantas PCs distintas mandaron telemetria
# (el cliente la manda solo con el juego abierto: sdkActive y frames que
# avanzan, ver tray_client). Para tener un numero comparable con los
# "conductores en 24 h" de otras apps (17-11); hasta aca solo habia
# conectados en el momento y sesiones por dia.
# La PC se reconoce por su codigo de pairing (el cliente lo guarda entre
# arranques), pero no se guarda el codigo ni una lista de PCs: cada hora UTC
# tiene un HyperLogLog (4096 registros de un byte) y cada PC sube a lo sumo un
# registro. Del sketch sale cuantas hubo (error ~1,6 %, casi exacto con pocos
# miles por el linear counting), pero no se puede sacar ni reconocer a
# ninguna. Va a R2 al lado de las stats, y ese prefijo se lee desde afuera
# (maps.trucksim-dash.com/stats/... con el Referer del sitio): por eso un
# sketch y no hashes con su hora. Un codigo rotado a mano cuenta como otra PC.
DRIVERS_KEY = "stats/drivers-hll.json"
DRIVERS_HLL_P = 12
DRIVERS_HLL_M = 1 << DRIVERS_HLL_P
DRIVERS_WINDOW_HOURS = 24
DRIVERS_DAYS_KEPT = 400
DRIVERS_SAVE_INTERVAL_SECONDS = 300
DRIVERS_COUNT_CACHE_SECONDS = 60
_DRIVERS_HASH_KEY = ("truckdash-drivers:" + (ADMIN_KEY or "")).encode("utf-8")
_HLL_POTENCIAS = [2.0 ** -r for r in range(66)]

_drivers_hours: dict[int, bytearray] = {}  # hora UTC (epoch // 3600) -> registros
_drivers_days: dict[str, int] = {}  # "YYYY-MM-DD" -> PCs distintas ese dia UTC
_drivers_since: Optional[float] = None  # desde cuando se cuenta
_drivers_dirty = False
_drivers_cache: dict = {}


def driver_hash(code: str) -> int:
    """64 bits del HMAC del codigo: el mismo numero para la misma PC, y sin la
    clave no se puede ir del codigo al numero."""
    return int.from_bytes(hmac.new(_DRIVERS_HASH_KEY, code.encode("utf-8"), hashlib.sha256).digest()[:8], "big")


def hll_add(regs: bytearray, h: int) -> bool:
    """Suma un hash de 64 bits al sketch; True si cambio algun registro."""
    idx = h >> (64 - DRIVERS_HLL_P)
    resto = h & ((1 << (64 - DRIVERS_HLL_P)) - 1)
    rango = (64 - DRIVERS_HLL_P) - resto.bit_length() + 1
    if rango > regs[idx]:
        regs[idx] = rango
        return True
    return False


def hll_merge(sketches) -> bytearray:
    out = bytearray(DRIVERS_HLL_M)
    for regs in sketches:
        out = bytearray(map(max, out, regs))
    return out


def hll_count(regs) -> int:
    m = len(regs)
    alpha = 0.7213 / (1 + 1.079 / m)
    estimado = alpha * m * m / sum(_HLL_POTENCIAS[r] for r in regs)
    ceros = regs.count(0)
    if estimado <= 2.5 * m and ceros:
        estimado = m * math.log(m / ceros)
    return int(round(estimado))


def _dia_utc(dia: int) -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(dia * 86400))


def drivers_roll(now: float):
    """Cierra los dias UTC terminados (su total va a _drivers_days) y despues
    borra las horas que salieron de la ventana. En ese orden: una hora de un
    dia sin cerrar nunca se borra antes de sumarla."""
    global _drivers_dirty
    hora = int(now // 3600)
    hoy = hora // 24
    for dia in sorted({h // 24 for h in _drivers_hours if h // 24 < hoy}):
        clave = _dia_utc(dia)
        if clave not in _drivers_days:
            _drivers_days[clave] = hll_count(hll_merge(r for h, r in _drivers_hours.items() if h // 24 == dia))
            _drivers_dirty = True
    for h in [h for h in _drivers_hours if h <= hora - DRIVERS_WINDOW_HOURS]:
        del _drivers_hours[h]
        _drivers_dirty = True
    for clave in sorted(_drivers_days)[:-DRIVERS_DAYS_KEPT]:
        del _drivers_days[clave]


def record_driver_seen(session: "Session", now: float):
    """Una vez por hora UTC y por sesion (el sketch no cuenta dos veces la
    misma PC, pero asi no se calcula nada en cada dato)."""
    global _drivers_dirty, _drivers_since
    hora = int(now // 3600)
    if session.driver_hour == hora:
        return
    session.driver_hour = hora
    if _drivers_since is None:
        _drivers_since = now
        _drivers_dirty = True
    regs = _drivers_hours.get(hora)
    if regs is None:
        regs = _drivers_hours[hora] = bytearray(DRIVERS_HLL_M)
    if hll_add(regs, session.driver_hash):
        _drivers_dirty = True
        _drivers_cache.clear()


def drivers_counts(now: float) -> dict:
    """PCs distintas en las ultimas 24 horas (la hora en curso y las 23
    anteriores) y en el dia UTC de hoy. full_window: ya se conto un dia
    entero; antes, el numero de 24 h se queda corto."""
    minuto = int(now // DRIVERS_COUNT_CACHE_SECONDS)
    if _drivers_cache.get("minuto") == minuto:
        return _drivers_cache["conteos"]
    drivers_roll(now)
    hora = int(now // 3600)
    ventana = [r for h, r in _drivers_hours.items() if h > hora - DRIVERS_WINDOW_HOURS]
    hoy = [r for h, r in _drivers_hours.items() if h // 24 == hora // 24]
    conteos = {
        "last_24h": hll_count(hll_merge(ventana)),
        "today": hll_count(hll_merge(hoy)),
        "full_window": _drivers_since is not None and now - _drivers_since >= DRIVERS_WINDOW_HOURS * 3600,
    }
    _drivers_cache.clear()
    _drivers_cache.update({"minuto": minuto, "conteos": conteos})
    return conteos


def drivers_snapshot() -> str:
    return json.dumps({
        "v": 1,
        "since": _drivers_since,
        "hours": {str(h): base64.b64encode(bytes(r)).decode("ascii") for h, r in _drivers_hours.items()},
        "days": _drivers_days,
    })


def apply_drivers_snapshot(data) -> None:
    """Junta lo guardado con lo que haya en memoria (maximo por registro)."""
    global _drivers_since
    if not isinstance(data, dict) or data.get("v") != 1:
        return
    horas = data.get("hours")
    for h, b64 in (horas.items() if isinstance(horas, dict) else []):
        try:
            hora = int(h)
            regs = bytearray(base64.b64decode(b64))
        except Exception:
            continue
        if len(regs) != DRIVERS_HLL_M:
            continue
        actual = _drivers_hours.get(hora)
        _drivers_hours[hora] = hll_merge([actual, regs]) if actual is not None else regs
    dias = data.get("days")
    for clave, n in (dias.items() if isinstance(dias, dict) else []):
        if isinstance(clave, str) and isinstance(n, int) and not isinstance(n, bool):
            _drivers_days.setdefault(clave, n)
    since = data.get("since")
    if isinstance(since, (int, float)) and not isinstance(since, bool) and (_drivers_since is None or since < _drivers_since):
        _drivers_since = float(since)
    _drivers_cache.clear()


def load_drivers():
    client = _r2_client()
    if client is None:
        return
    try:
        obj = client.get_object(Bucket=R2_STATS_BUCKET, Key=DRIVERS_KEY)
        data = json.loads(obj["Body"].read())
    except Exception:
        logging.info("Sin conteo de conductores en R2 todavia (o R2 no responde): arranca de cero")
        return
    apply_drivers_snapshot(data)


def _put_drivers(body: str) -> bool:
    client = _r2_client()
    if client is None:
        return True
    try:
        client.put_object(Bucket=R2_STATS_BUCKET, Key=DRIVERS_KEY, Body=body.encode("utf-8"), ContentType="application/json")
        return True
    except Exception:
        logging.exception("No se pudo guardar el conteo de conductores en R2")
        return False


async def save_drivers():
    global _drivers_dirty
    drivers_roll(time.time())
    if not _drivers_dirty:
        return
    _drivers_dirty = False
    if not await asyncio.to_thread(_put_drivers, drivers_snapshot()):
        _drivers_dirty = True


async def drivers_save_loop():
    while True:
        await asyncio.sleep(DRIVERS_SAVE_INTERVAL_SECONDS)
        try:
            await save_drivers()
        except Exception:
            logging.exception("Fallo el guardado periodico del conteo de conductores")


# Mapas que no conocemos: la web reporta cuando el camion queda fuera de la
# caja del mapa de su variante (un mod de mapa sin variante, como los de
# Sudamerica para ETS2), con los nombres de los mods activos. Se acumula por
# variante: cuantos reportes, la zona (caja de las posiciones) y cuantas
# veces aparece cada mod. El mod de mapa sale arriba solo. Sin codigo de
# emparejamiento ni nada que identifique a la persona.
OFFMAP_MODS_PER_REPORT = 150
OFFMAP_MOD_NAME_LEN = 80
OFFMAP_MODS_KEPT = 300


def clean_map_dlcs(valor) -> Optional[dict]:
    """Los DLC de mapa que el cliente encontro en la carpeta del juego
    ({'ats': ['co', ...], 'ets2': [...]}). Se guardan con el estado de la
    sesion para que una pestana que abre despues tambien los reciba (si no,
    hasta el proximo cambio del cliente no se enteraba). Solo ids cortos y
    pocos: el relay no confia en lo que llega."""
    if not isinstance(valor, dict):
        return None
    limpio = {}
    for game in ("ats", "ets2"):
        lista = valor.get(game)
        if isinstance(lista, list):
            limpio[game] = sorted({x for x in lista if isinstance(x, str) and re.fullmatch(r"[a-z]{2,12}", x)})[:40]
    return limpio or None


MAP_MOD_FLAG_RE = re.compile(r"^[a-z0-9_]{1,32}$")
MAP_MOD_FLAGS_MAX = 32
# Tope de nombres que manda el cliente (ACTIVE_MOD_NAMES_MAX de client.py):
# una lista de ese largo puede estar cortada y no prueba que falte ProMods.
ACTIVE_MOD_NAMES_MAX = 150


def sin_promods_falso(flags: dict, nombres) -> dict:
    """Hasta la 1.5.44 el cliente marcaba ProMods con cualquier mod que lo
    nombrara ("Real life currency exchange ratio - ProMods version",
    reportes #56 y #58, 16-11) y la web cargaba el mapa de ProMods a quien
    jugaba sin el. Con la lista de nombres (los paquetes de verdad empiezan
    con "ProMods": "ProMods Map Package", "ProMods Canada Map Package"), se
    apaga la bandera si ninguno lo es. Solo apaga: el cliente tambien mira
    los archivos, que no llegan. Lo mismo hace la web (correctProModsFlags
    en pure.js) con el client_status en vivo; esto es para la pestana que
    abre despues, que solo ve lo guardado aca."""
    if not isinstance(nombres, list) or len(nombres) >= ACTIVE_MOD_NAMES_MAX:
        return flags
    de_pm = [n.strip().lower() for n in nombres if isinstance(n, str) and n.strip().lower().startswith("promods")]
    salida = dict(flags)
    if salida.get("promods") and not any("canada" not in n for n in de_pm):
        salida["promods"] = False
    if salida.get("promods_canada") and not any("canada" in n for n in de_pm):
        salida["promods_canada"] = False
    return salida


def clean_map_mods(valor, nombres=None) -> Optional[dict]:
    """Los mods de mapa que el cliente detecto, por juego ({'ats': {'c2c':
    True, ...} o None, 'ets2': ...}). Se guardan con el estado de la sesion
    como los DLC: el cliente solo reenvia client_status cuando algo cambia,
    asi que una pestana que abria o recargaba despues cargaba el mapa base
    y el que jugaba con Coast to Coast veia "ciudad no encontrada"
    (auditoria del 10-10). Solo banderas cortas y booleanas, nunca nombres
    de mods: los de `nombres` (el activeMods del cliente) solo sirven para
    corregir la bandera de ProMods (sin_promods_falso) y no se guardan."""
    if not isinstance(valor, dict):
        return None
    limpio = {}
    for game in ("ats", "ets2"):
        flags = valor.get(game)
        if isinstance(flags, dict):
            limpio[game] = {k: bool(v) for k, v in list(flags.items())[:MAP_MOD_FLAGS_MAX]
                            if isinstance(k, str) and MAP_MOD_FLAG_RE.fullmatch(k)}
            if isinstance(nombres, dict):
                limpio[game] = sin_promods_falso(limpio[game], nombres.get(game))
        else:
            limpio[game] = None
    return limpio


def clean_local_maps(valor) -> Optional[dict]:
    """Mapas armados en la PC del cliente ("Build my map"): por juego, la
    variante, la huella, cuando y cuantas ciudades. La web los lee del
    servidor local del cliente; aca solo se guardan para la pestana que abre
    despues. Igual que con los DLC, no se confia en lo que llega."""
    if not isinstance(valor, dict):
        return None
    limpio = {}
    for game in ("ats", "ets2"):
        m = valor.get(game)
        if not isinstance(m, dict) or m.get("variant") != f"local_{game}":
            continue
        huella = m.get("fingerprint")
        if not isinstance(huella, str) or not re.fullmatch(r"[0-9a-f]{6,16}", huella):
            continue
        mods = m.get("mods") if isinstance(m.get("mods"), list) else []
        limpio[game] = {
            "variant": f"local_{game}",
            "fingerprint": huella,
            "built": str(m.get("built") or "")[:20],
            "cities": m.get("cities") if isinstance(m.get("cities"), int) else None,
            "mods": [x[:80] for x in mods if isinstance(x, str)][:40],
        }
        # Cuantos logos de empresa trae (clientes 1.5.32+): la web los busca
        # ahi antes que en R2. Sin el campo, como antes.
        logos = m.get("companyIcons")
        if isinstance(logos, int) and not isinstance(logos, bool) and 0 <= logos <= 5000:
            limpio[game]["companyIcons"] = logos
    return limpio or None


def clean_port(valor) -> Optional[int]:
    return valor if isinstance(valor, int) and 1024 <= valor <= 65535 else None


VTC_TAG_RE = re.compile(r"[A-Za-z0-9]{1,8}")
VTC_COLOR_RE = re.compile(r"#[0-9a-fA-F]{6}")
VTC_NAME_MAX = 40


def clean_vtc(valor) -> Optional[dict]:
    """La empresa virtual del cliente y en que modo esta, para el chip del
    tablero de una pestana que abre despues. El relay no sabe de cuentas: es
    lo que dice el cliente, acotado."""
    if not isinstance(valor, dict):
        return None
    tag, mode, name, color = (valor.get(k) for k in ("tag", "mode", "name", "color"))
    if not isinstance(tag, str) or not VTC_TAG_RE.fullmatch(tag) or mode not in ("vtc", "personal"):
        return None
    return {"tag": tag, "mode": mode,
            "name": " ".join(name.split())[:VTC_NAME_MAX] if isinstance(name, str) else "",
            "color": color if isinstance(color, str) and VTC_COLOR_RE.fullmatch(color) else None}


def clean_offmap_report(payload: dict) -> Optional[dict]:
    variant = payload.get("variant")
    if not isinstance(variant, str) or not LIVE_MAP_VARIANT_RE.match(variant):
        return None
    try:
        x, z = float(payload.get("x")), float(payload.get("z"))
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(x) and math.isfinite(z)):
        return None
    mods = payload.get("mods")
    nombres = None
    if isinstance(mods, list):
        nombres = []
        for m in mods[:OFFMAP_MODS_PER_REPORT]:
            if isinstance(m, str):
                n = " ".join(m.split())[:OFFMAP_MOD_NAME_LEN]
                if n and n not in nombres:
                    nombres.append(n)
    return {"variant": variant, "x": round(x), "z": round(z), "mods": nombres}


def record_offmap_report(report: dict):
    with _stats_lock:
        stats = _load_stats()
        todo = stats.setdefault("offmap", {})
        v = todo.setdefault(report["variant"], {"reports": 0, "noMods": 0, "box": None, "mods": {}})
        v["reports"] += 1
        v["last"] = time.strftime("%Y-%m-%d", time.gmtime())
        x, z = report["x"], report["z"]
        b = v.get("box")
        v["box"] = [x, x, z, z] if not b else [min(b[0], x), max(b[1], x), min(b[2], z), max(b[3], z)]
        if report["mods"] is None:
            v["noMods"] += 1
        else:
            for n in report["mods"]:
                v["mods"][n] = v["mods"].get(n, 0) + 1
            if len(v["mods"]) > OFFMAP_MODS_KEPT:
                # los que aparecen una vez y nada mas son ruido (camiones, sonidos)
                v["mods"] = dict(sorted(v["mods"].items(), key=lambda kv: -kv[1])[:OFFMAP_MODS_KEPT])
        _save_stats()


# Empresas de trabajos que no estan en los POIs de la variante (la web las
# detecta, ver createMissingCompanyWatch en docs/app/pure.js), con la posicion
# donde se cargo o se entrego: es el lugar real de la empresa. Una vez por
# empresa y sesion; se guardan con las stats y se ven en admin.html.
GAME_TOKEN_RE = re.compile(r"^[a-z0-9_]{1,32}$")
MISSING_COMPANIES_KEPT = 500
MISSING_COMPANY_POINTS = 5
MISSING_COMPANY_PER_SESSION = 20


def _nombre_corto(valor) -> Optional[str]:
    if not isinstance(valor, str):
        return None
    n = " ".join(valor.split())[:60]
    return n or None


def clean_missing_company(payload: dict) -> Optional[dict]:
    variant, company, city = payload.get("variant"), payload.get("company"), payload.get("city")
    if not isinstance(variant, str) or not LIVE_MAP_VARIANT_RE.match(variant) or variant.startswith("local"):
        return None
    if not all(isinstance(v, str) and GAME_TOKEN_RE.match(v) for v in (company, city)):
        return None
    if payload.get("kind") not in ("pickup", "dest"):
        return None
    try:
        x, z = float(payload.get("x")), float(payload.get("z"))
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(x) and math.isfinite(z) and abs(x) < 1e7 and abs(z) < 1e7):
        return None
    return {"variant": variant, "company": company, "city": city, "kind": payload["kind"],
            "companyName": _nombre_corto(payload.get("companyName")), "cityName": _nombre_corto(payload.get("cityName")),
            "x": round(x), "z": round(z)}


def record_missing_company(report: dict):
    with _stats_lock:
        stats = _load_stats()
        todo = stats.setdefault("missing_companies", {})
        clave = f'{report["variant"]}|{report["company"]}|{report["city"]}'
        e = todo.get(clave)
        if e is None:
            e = todo[clave] = {"variant": report["variant"], "company": report["company"], "city": report["city"],
                               "reports": 0, "points": []}
        e["reports"] += 1
        e["last"] = time.strftime("%Y-%m-%d", time.gmtime())
        for k in ("companyName", "cityName"):
            if report.get(k):
                e[k] = report[k]
        e["points"] = (e["points"] + [[report["x"], report["z"], report["kind"]]])[-MISSING_COMPANY_POINTS:]
        if len(todo) > MISSING_COMPANIES_KEPT:
            # se van las que hace mas que no aparecen
            for vieja in sorted(todo, key=lambda k: (todo[k].get("last", ""), todo[k]["reports"]))[:len(todo) - MISSING_COMPANIES_KEPT]:
                del todo[vieja]
        _save_stats()


def record_session_started():
    with _stats_lock:
        stats = _load_stats()
        today = time.strftime("%Y-%m-%d", time.gmtime())
        stats["total_sessions"] = stats.get("total_sessions", 0) + 1
        stats.setdefault("daily", {})
        stats["daily"][today] = stats["daily"].get(today, 0) + 1
        _save_stats()


# ---------------------------------------------------------------------------
# Tipos de cambio. El SDK paga en la moneda interna del juego (EUR en ETS2,
# USD en ATS, sin importar la moneda que el usuario eligio ver en las
# opciones del juego). La web manda la moneda "de la vida real" del usuario
# (deducida del idioma del navegador, o elegida a mano) y con estas tasas se
# muestra el pago tambien en esa moneda - en el /app y en el post de Discord.
# Fuente: open.er-api.com (gratis, sin key, 160+ monedas incl. ARS, se
# actualiza una vez por dia) con frankfurter.app (BCE, ~30 monedas) de
# respaldo. Se refresca cada 24 h y la ultima tabla buena se guarda en R2,
# asi un redeploy con la API caida sigue teniendo tasas (viejas, pero sirven).
GAME_CURRENCY = {"ats": "USD", "ets2": "EUR"}
RATES_KEY = "rates.json"
RATES_TTL_SECONDS = 24 * 60 * 60
RATES_SOURCES = (
    ("https://open.er-api.com/v6/latest/EUR", lambda d: d.get("rates") if d.get("result") == "success" else None),
    ("https://api.frankfurter.app/latest?from=EUR", lambda d: d.get("rates")),
)
_rates_lock = threading.Lock()
_rates_cache: Optional[dict] = None  # {"base": "EUR", "rates": {...}, "fetched_at": ts}
_rates_refreshing = False


def _fetch_rates() -> Optional[dict]:
    for url, pick in RATES_SOURCES:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "TruckDash/1.0 (+https://trucksim-dash.com)"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                rates = pick(json.loads(resp.read()))
            if rates and isinstance(rates, dict) and rates.get("USD"):
                rates = {k.upper(): float(v) for k, v in rates.items() if isinstance(v, (int, float)) and v > 0}
                rates["EUR"] = 1.0
                return {"base": "EUR", "rates": rates, "fetched_at": time.time(), "source": url.split("/")[2]}
        except Exception as exc:
            logging.warning(f"rates: {url} failed: {exc}")
    return None


def _refresh_rates_blocking():
    global _rates_cache, _rates_refreshing
    fresh = _fetch_rates()
    with _rates_lock:
        _rates_refreshing = False
        if fresh is None:
            return
        _rates_cache = fresh
    client = _r2_client()
    if client is not None:
        try:
            client.put_object(Bucket=R2_STATS_BUCKET, Key=RATES_KEY, Body=json.dumps(fresh).encode("utf-8"), ContentType="application/json")
        except Exception:
            logging.exception("Failed to persist rates to R2")


def get_rates() -> Optional[dict]:
    """Tabla de tasas (base EUR). Si esta vencida se devuelve igual y se
    refresca en un thread aparte, para no colgar un request en la API
    externa; solo el primer pedido despues de un arranque en frio y sin
    copia en R2 espera al fetch."""
    global _rates_cache, _rates_refreshing
    with _rates_lock:
        if _rates_cache is None:
            client = _r2_client()
            if client is not None:
                try:
                    obj = client.get_object(Bucket=R2_STATS_BUCKET, Key=RATES_KEY)
                    _rates_cache = json.loads(obj["Body"].read())
                except Exception:
                    logging.info("No rates file in R2 yet")
        cached = _rates_cache
        stale = cached is None or time.time() - (cached.get("fetched_at") or 0) > RATES_TTL_SECONDS
        if stale and not _rates_refreshing:
            _rates_refreshing = True
            if cached is None:
                pass  # se hace abajo, sincrono
            else:
                threading.Thread(target=_refresh_rates_blocking, daemon=True).start()
    if cached is None:
        _refresh_rates_blocking()
        with _rates_lock:
            cached = _rates_cache
    return cached


def convert_money(amount: float, from_currency: str, to_currency: str) -> Optional[float]:
    rates = get_rates()
    if not rates:
        return None
    table = rates.get("rates") or {}
    src, dst = table.get(from_currency), table.get(to_currency)
    if not src or not dst:
        return None
    return amount / src * dst


# Simbolos para el embed de Discord (ahi no hay Intl como en el navegador).
# Prefijo salvo las de la lista de sufijo; el resto sale "1,234 XXX".
CURRENCY_SYMBOLS = {
    "USD": "$", "EUR": "€", "GBP": "£", "PLN": "zł", "BRL": "R$", "TRY": "₺", "JPY": "¥", "CNY": "¥",
    "INR": "₹", "RUB": "₽", "UAH": "₴", "KRW": "₩", "CZK": "Kč", "HUF": "Ft", "SEK": "kr", "NOK": "kr",
    "DKK": "kr", "ISK": "kr", "CHF": "CHF", "CAD": "CA$", "AUD": "A$", "NZD": "NZ$", "MXN": "MX$",
    "ARS": "AR$", "CLP": "CLP$", "COP": "COL$", "PEN": "S/", "UYU": "$U", "ZAR": "R", "ILS": "₪",
    "RON": "lei", "BGN": "лв", "PHP": "₱", "THB": "฿", "IDR": "Rp", "MYR": "RM", "SGD": "S$",
    "HKD": "HK$", "TWD": "NT$", "VND": "₫", "EGP": "E£", "SAR": "SAR", "AED": "AED", "KZT": "₸",
    "GEL": "₾", "RSD": "din", "BAM": "KM", "MKD": "den", "ALL": "L", "MDL": "lei", "BYN": "Br",
}
CURRENCY_SUFFIX = {"PLN", "CZK", "HUF", "SEK", "NOK", "DKK", "ISK", "CHF", "RON", "BGN", "RSD", "BAM", "MKD", "ALL", "MDL", "BYN", "SAR", "AED", "KZT", "GEL"}


def format_money(amount: float, currency: Optional[str]) -> str:
    number = f"{round(amount):,}"
    if not currency:
        return number
    symbol = CURRENCY_SYMBOLS.get(currency)
    if symbol is None:
        return f"{number} {currency}"
    return f"{number} {symbol}" if currency in CURRENCY_SUFFIX else f"{symbol}{number}"


def is_valid_currency(value) -> bool:
    return isinstance(value, str) and len(value) == 3 and value.isalpha()


LATEST_JOBS_MAX = 5
JOB_DELIVERED_COOLDOWN_SECONDS = 20
# El anti-duplicado de arriba vive dentro de una Session (un pairing code) y
# no alcanza si dos procesos del cliente (dos codigos distintos) reportan la
# MISMA entrega real - ej. el usuario abrio el .exe dos veces sin querer, o
# lo dejo en el inicio automatico y tambien lo abrio a mano. Esta segunda
# capa compara contra el ultimo trabajo ya guardado en las stats globales
# (sobrevive un redeploy, a diferencia del estado en memoria de Session) y
# lo descarta si es identico y llego dentro de esta ventana.
# Seis horas: el flag jobDelivered del SDK queda en true durante minutos (hasta
# el proximo trabajo), asi que un cliente o backend reiniciado en ese rato
# vuelve a ver el mismo evento. Dos entregas reales identicas (misma ruta,
# carga, pago exacto y distancia) en seis horas no existen en la practica.
JOB_DEDUPE_WINDOW_SECONDS = 6 * 60 * 60


GAME_LABELS = {"ats": "ATS", "ets2": "ETS2"}
# Colores de marca de cada juego (decimal, formato que espera el campo "color"
# de un embed de Discord) para diferenciar el post de un vistazo.
GAME_EMBED_COLORS = {"ats": 0xB33A3A, "ets2": 0x3B6EA5}


def notify_discord_job_delivered(job_info: dict):
    """Postea la entrega en el webhook global de Discord. No hace nada si no
    esta configurado el webhook, y nunca debe poder romper el guardado de
    stats - cualquier error de red/formato se descarta en silencio (se
    retorna igual el error, solo para uso del endpoint de diagnostico)."""
    if not DISCORD_WEBHOOK_URL:
        return "not_configured"
    try:
        game = job_info.get("game")
        truck = " ".join(filter(None, [job_info.get("truckBrand"), job_info.get("truckName")])) or "?"
        # Moneda del juego (EUR/USD) y, si la web del conductor nos dijo la
        # suya y es distinta, el equivalente en esa - pedido de la comunidad.
        pay_text = format_money(job_info.get("revenue") or 0, job_info.get("currency") or GAME_CURRENCY.get(game))
        if job_info.get("localRevenue") is not None and job_info.get("localCurrency"):
            pay_text += f" · ≈ {format_money(job_info['localRevenue'], job_info['localCurrency'])}"
        if job_info.get("modded"):
            pay_text += " ⚠ modded economy"
        embed = {
            "title": f"{job_info.get('citySrc') or '?'} -> {job_info.get('cityDst') or '?'}",
            "color": GAME_EMBED_COLORS.get(game, 0x808080),
            "fields": [
                {"name": "Truck", "value": truck, "inline": True},
                {"name": "Cargo", "value": job_info.get("cargo") or "-", "inline": True},
                {"name": "Game", "value": GAME_LABELS.get(game, game or "?"), "inline": True},
                {"name": "Distance", "value": f"{round(job_info.get('distanceKm') or 0)} km", "inline": True},
                {"name": "Pay", "value": pay_text, "inline": True},
            ],
        }
        body = json.dumps({"embeds": [embed]}).encode("utf-8")
        req = urllib.request.Request(
            DISCORD_WEBHOOK_URL, data=body, method="POST",
            # Discord/Cloudflare devuelve 403 con el User-Agent por defecto de
            # urllib ("Python-urllib/x.y") - un UA de navegador comun lo evita.
            headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
        )
        urllib.request.urlopen(req, timeout=10).close()
        return None
    except Exception as exc:
        logging.warning(f"No se pudo postear la entrega en Discord: {exc}")
        return str(exc)


# Mods de economia/dinero (muy comunes) hacen que una entrega "pague"
# millones. El valor viene tal cual del SDK, asi que se publica igual pero
# marcado, y NO suma al total publico de ingresos (una sola entrega asi
# duplicaba el contador de la landing).
MAX_PLAUSIBLE_REVENUE = 500_000
MAX_PLAUSIBLE_REVENUE_PER_KM = 1_000


def is_modded_economy(job_info: dict) -> bool:
    revenue = job_info.get("revenue") or 0
    distance = job_info.get("distanceKm") or 0
    if revenue > MAX_PLAUSIBLE_REVENUE:
        return True
    return distance > 0 and revenue / distance > MAX_PLAUSIBLE_REVENUE_PER_KM


def record_job_delivered(job_info: dict):
    job_info["modded"] = is_modded_economy(job_info)
    local = job_info.get("localCurrency")
    if local and job_info.get("currency") and local != job_info["currency"]:
        converted = convert_money(job_info.get("revenue") or 0, job_info["currency"], local)
        job_info["localRevenue"] = round(converted) if converted is not None else None
    else:
        job_info["localCurrency"] = None
    with _stats_lock:
        stats = _load_stats()
        fingerprint = (
            job_info.get("citySrc"),
            job_info.get("cityDst"),
            job_info.get("cargo"),
            job_info.get("revenue"),
            job_info.get("distanceKm"),
        )
        now = time.time()
        last_fp = stats.get("_last_job_fingerprint")
        last_t = stats.get("_last_job_time") or 0
        if last_fp == list(fingerprint) and now - last_t < JOB_DEDUPE_WINDOW_SECONDS:
            logging.info("ignoring duplicate job_delivered (matches last recorded job)")
            return
        stats["_last_job_fingerprint"] = list(fingerprint)
        stats["_last_job_time"] = now

        stats["jobs_delivered"] = stats.get("jobs_delivered", 0) + 1
        if not job_info["modded"]:
            stats["total_revenue"] = stats.get("total_revenue", 0) + (job_info.get("revenue") or 0)
        today = time.strftime("%Y-%m-%d", time.gmtime())
        stats.setdefault("daily_jobs", {})
        stats["daily_jobs"][today] = stats["daily_jobs"].get(today, 0) + 1
        latest = stats.setdefault("latest_jobs", [])
        latest.insert(0, job_info)
        del latest[LATEST_JOBS_MAX:]
        _save_stats()

    notify_discord_job_delivered(job_info)


class ViewerOutbox:
    """Cola de salida de UN viewer (una pestana de la web), con su propia
    task que hace los send. La telemetria NO se encola: se guarda solo el
    ultimo tick y se pisa si llega otro antes de que el send anterior
    termine - un viewer lento (celular con wifi flojo) recibe menos ticks,
    no ticks viejos. Antes el relay hacia `await viewer.send_text()` dentro
    del loop que lee al cliente: un solo viewer lento frenaba la lectura,
    el buffer del servidor crecia y TODOS los viewers de esa sesion veian
    datos cada vez mas atrasados (minutos, reporte de Discord). Los
    mensajes de control (keybinds, command_result, client_status) si van
    en orden y sin perderse."""

    def __init__(self, ws: WebSocket, solo_plan: bool = False):
        self.ws = ws
        # Conexion solo de plan (?role=plan, la pestana por LAN): ni la
        # telemetria ni los demas mensajes, que ya le llegan por la LAN.
        self.solo_plan = solo_plan
        self.latest: Optional[str] = None
        self.control: deque = deque()
        self.wake = asyncio.Event()
        self.dropped = 0
        self.task = asyncio.create_task(self._run())

    def push_telemetry(self, text: str):
        if self.solo_plan:
            return
        if self.latest is not None:
            self.dropped += 1
        self.latest = text
        self.wake.set()

    def push_control(self, text: str, plan: bool = False):
        if self.solo_plan and not plan:
            return
        self.control.append(text)
        self.wake.set()

    async def _run(self):
        try:
            while True:
                await self.wake.wait()
                self.wake.clear()
                while self.control:
                    await self.ws.send_text(self.control.popleft())
                if self.latest is not None:
                    text, self.latest = self.latest, None
                    await self.ws.send_text(text)
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            # Normalmente el viewer se desconecto (ws_viewer lo saca de la
            # sesion); se loguea en debug por si es otra cosa.
            logging.debug("viewer outbox ended: %r", exc)

    def close(self):
        self.task.cancel()


class Session:
    def __init__(self, code: str):
        self.code = code
        self.created_at = time.time()
        self.client_ws: Optional[WebSocket] = None
        self.viewer_ws_list: list[WebSocket] = []
        self.viewer_outboxes: dict[WebSocket, ViewerOutbox] = {}
        self.last_tick_error_logged_at = 0.0  # ver el except del bucle de ws_client
        self.counted = False  # ya se sumo al contador historico (una vez por sesion, no por reconexion)
        # Flanco para no contar el mismo evento en cada tick que el flag siga
        # en true. None = todavia no vimos ningun tick de este cliente: el
        # primer payload solo fija el estado, NO cuenta - si el flag ya viene
        # en true es una entrega anterior a esta sesion (backend o cliente
        # reiniciado, codigo nuevo), no una nueva.
        self.last_job_delivered: Optional[bool] = None
        self.last_job_delivered_at = 0.0  # cooldown extra: el SDK a veces re-pulsa el mismo evento (ver JOB_DELIVERED_COOLDOWN_SECONDS)
        # Mismo snapshot que ya cachea client.py (citySrc/cityDst/cargo se
        # limpian en el mismo tick que jobDelivered pulsa), pero duplicado
        # server-side: si el cliente local se reinicia (update, crash) justo
        # antes de entregar, pierde su snapshot en memoria pero la sesion del
        # backend sigue viva mientras dure el pairing, asi que ya tiene ticks
        # validos acumulados de antes del reinicio.
        self.last_job_snapshot = {"citySrc": None, "cityDst": None, "truckBrand": None, "truckName": None, "cargo": None}
        # Posiciones en vivo de "otros jugadores" (opt-in): map_variant es el
        # mapa+mod que el usuario tiene elegido en la web (ats, ats_promods,
        # etc.) - no viene del SDK, el juego no sabe de mods, lo manda la web.
        # share_position en False (default) significa que esta sesion no
        # aparece para nadie ni ve a nadie - reciprocidad simple, sin
        # cuentas ni consentimiento granular por usuario.
        self.map_variant: Optional[str] = None
        self.share_position = False
        # El usuario apago "compartir" a mano (set_live_share con explicit).
        # share_position es uno por sesion y cada pestana lo reenvia al
        # (re)conectar con su default local (prendido): sin esto un segundo
        # dispositivo o una reconexion volvia a publicar la posicion sin que
        # nadie lo pidiera (auditoria del 10-10).
        self.share_off_by_user = False
        self.last_position: Optional[dict] = None  # {"x":, "z":, "game":, "ts":}
        # Apodo opcional (el de convoy) que se muestra en el mapa en vivo
        # publico; sin apodo el marcador sale anonimo.
        self.live_nick: Optional[str] = None
        # Ruta que calculo SU web (opt-in aparte, "compartir tambien mi ruta"),
        # para dibujarla en el mapa en vivo publico. Viaja aparte de las
        # posiciones, solo cuando cambia (rev), como la del convoy.
        self.live_route: Optional[list] = None
        self.live_route_rev = 0
        # Variantes para las que esta sesion ya reporto "fuera del mapa":
        # un reporte por variante y por sesion.
        self.offmap_reported: set = set()
        self.missing_companies_reported: set = set()
        # Ultimo estado de diagnostico reportado por el cliente local (mensaje
        # "client_status": waiting_game / plugin_missing / live / ...). Se
        # guarda para poder darselo a un viewer que se conecta despues, en vez
        # de que tenga que esperar al proximo cambio de estado.
        self.last_client_status: Optional[dict] = None
        # Moneda "real" del usuario, la manda la web (set_currency) para que
        # el post de entrega en Discord muestre el pago tambien en esa. None
        # = no la mando / la apago en Ajustes.
        self.viewer_currency: Optional[str] = None
        # Id publico (para "otros jugadores" y convoy): NUNCA se manda el
        # codigo de pairing a otros viewers - con el codigo se puede conectar
        # a la sesion y mandarle comandos al camion.
        self.public_id = secrets.token_hex(4)
        # El pase del mapa en vivo de su empresa virtual (VTC), ya verificado:
        # lo manda el cliente ({"type": "vtc_pass"}, ver vtc_pass_valido). Y
        # el juego de la telemetria: map_variant solo existe compartiendo en
        # el mapa publico, y el de la empresa no depende de eso.
        self.vtc_pass: Optional[dict] = None
        self.last_game: Optional[str] = None
        # Ultimo resumen de telemetria (subconjunto chico) para el convoy.
        self.last_summary: Optional[dict] = None
        self.convoy_code: Optional[str] = None
        # Overlays de OBS mirando esta sesion (/ws/live/<codigo>?role=obs):
        # reciben el nav_hud del tablero, y el tablero lo manda mientras haya
        # alguno (obs_overlay en session_state).
        self.obs_viewers: set = set()
        # Plan de ruta de la sesion (los waypoints de la web), uno por variante
        # de mapa: {variante: {"list": [...], "rev": ms}}. Lo ve igual cada
        # dispositivo: se arma en la tablet y navega el celular (Discord,
        # 22-10). rev es la hora del relay al aceptar un cambio; las pestanas la
        # guardan y, si el relay se reinicia, la del rev mas alto lo vuelve a
        # dejar (route_plan_hello).
        self.route_plans: dict = {}
        # El dispositivo que dice la guia por voz: {"device", "kind", "os",
        # "browser"} o None (habla cada uno que la tenga prendida).
        self.voice_device: Optional[dict] = None
        # Los ajustes que cambian la ruta, iguales en todos los dispositivos:
        # {"profile", "dlcAuto", "dlcOff", "rev"} o None.
        self.route_prefs: Optional[dict] = None
        # Pestanas que entienden route_plan y voice_device, con el id de su
        # dispositivo. A las de antes no se les manda: toman por telemetria un
        # mensaje con un type que no conocen.
        self.plan_viewers: dict = {}
        self.last_seen = time.time()
        # Conductores de las ultimas 24 h (record_driver_seen): el hash del
        # codigo, calculado una vez, y la ultima hora UTC en que se sumo.
        self.driver_hash = driver_hash(code)
        self.driver_hour: Optional[int] = None


sessions: dict[str, Session] = {}

# Cuanto puede tener una posicion compartida antes de dejar de mostrarse a
# los demas (cliente desconectado/cerrado sin que la sesion expire todavia).
LIVE_POSITION_STALE_SECONDS = 15
LIVE_POSITIONS_BROADCAST_INTERVAL_SECONDS = 2


async def broadcast_live_positions_loop():
    ticks = 0
    while True:
        await asyncio.sleep(LIVE_POSITIONS_BROADCAST_INTERVAL_SECONDS)
        ticks += 1
        # Cada uno con su try: si el broadcast fallaba en todos los ticks (una
        # sesion con datos raros) la limpieza de sesiones no corria nunca
        # (auditoria del 10-10).
        try:
            broadcast_live_positions()
        except Exception:
            logging.exception("Error en broadcast_live_positions_loop")
        try:
            broadcast_vtc_maps()
        except Exception:
            logging.exception("Error en broadcast_vtc_maps")
        if ticks % 30 == 0:  # cada ~1 min
            try:
                cleanup_expired_sessions()
            except Exception:
                logging.exception("Error limpiando sesiones vencidas")


def coerce_map_variant(variant: Optional[str], game) -> Optional[str]:
    """La variante de mapa la elige la web, pero el juego real lo dice la
    telemetria: si no coinciden (la web mando "ats" antes del primer tick, o
    el jugador cambio de juego) se cae a la variante base del juego para no
    mezclar conductores de ETS2 en el mapa de ATS."""
    if variant and game in ("ats", "ets2") and not variant.startswith(game):
        return game
    return variant


def sharing_sessions(now: float) -> list["Session"]:
    """Sesiones que aparecen en el mapa (opt-in + posicion fresca)."""
    return [
        s for s in sessions.values()
        if s.share_position and s.map_variant and s.last_position
        and now - s.last_position["ts"] <= LIVE_POSITION_STALE_SECONDS
    ]


def _decimetro(valor):
    return round(valor, 1) if isinstance(valor, float) else valor


def broadcast_live_positions():
    now = time.time()
    sharing = sharing_sessions(now)
    live_map_broadcast(sharing, now)
    if not sharing:
        return
    by_variant: dict[str, list[Session]] = defaultdict(list)
    for s in sharing:
        by_variant[s.map_variant].append(s)

    # Cada jugador se serializa UNA vez por tick y por variante, se arma la
    # lista entera una vez, y el mensaje de cada sesion es esa lista con su
    # propio pedazo recortado (por posicion: es copiar memoria, no recorrer
    # la lista en Python). Antes se armaban N listas de N dicts y N
    # json.dumps por tick: con 1000 conductores en el mismo mapa el tick
    # tardaba ~2 s, cada 2 s, con el event loop tomado (el relay entero
    # dejaba de reenviar telemetria). La forma del mensaje es la misma: la
    # web no se entera.
    por_variante: dict[str, tuple[str, dict[str, tuple[int, int]]]] = {}
    for variant, group in by_variant.items():
        lista, lugares, largo = [], {}, 0
        for s in group:
            # Al decimetro: la telemetria trae doubles con 15 cifras y cada
            # mensaje lleva a TODOS los demas, asi que cada digito de mas se
            # paga N veces por tick. En el mapa no se ve la diferencia.
            pedazo = json.dumps({"id": s.public_id, "x": _decimetro(s.last_position["x"]),
                                 "z": _decimetro(s.last_position["z"])})
            if lista:
                largo += 2  # el ", " que lo separa del anterior
            lugares[s.code] = (largo, largo + len(pedazo))
            largo += len(pedazo)
            lista.append(pedazo)
        por_variante[variant] = (", ".join(lista), lugares)

    for session in sharing:
        if not session.viewer_ws_list:
            continue
        todos, lugares = por_variante[session.map_variant]
        desde, hasta = lugares[session.code]
        if desde == 0:
            peers = todos[hasta + 2:]          # el primero: se va con el ", " que lo sigue
        else:
            peers = todos[:desde - 2] + todos[hasta:]  # los demas: con el ", " que los precede
        message = '{"type": "live_players", "players": [' + peers + ']}'
        for viewer in list(session.viewer_ws_list):
            asyncio.create_task(_safe_send(viewer, message))


async def _safe_send(ws: WebSocket, message: str):
    try:
        await ws.send_text(message)
    except Exception:
        pass


async def notify_client_viewers(session: "Session"):
    """Cuantos tableros tiene la sesion, al cliente: con eso no abre otra
    pestana en cada arranque si ya hay una (o el celular) conectada. Antes
    abria una por arranque y quedaban varias mandando a la vez (auditoria
    del 10-10). Un cliente viejo ignora el mensaje."""
    if session.client_ws is not None:
        await _safe_send(session.client_ws, json.dumps({"type": "viewers", "count": len(session.viewer_ws_list)}))


async def _safe_close(ws: WebSocket, code: int, reason: str):
    try:
        await ws.close(code=code, reason=reason)
    except Exception:
        pass


# ---------------------------------------------------------------- mapa en vivo publico (/live/)
# Espectadores sin juego ni codigo que miran una variante de mapa entera:
# reciben, cada LIVE_POSITIONS_BROADCAST_INTERVAL_SECONDS, todos los
# conductores que comparten posicion en esa variante. Mismo opt-in que "otros
# jugadores" (un solo toggle en Ajustes, default apagado) y los mismos datos
# que ya ven los companeros de convoy, sin nada que identifique a la persona
# salvo el apodo si lo puso.
LIVE_MAP_MAX_SPECTATORS_PER_VARIANT = 60
LIVE_MAP_VARIANT_RE = re.compile(r"^[a-z0-9_]{2,40}$")
LIVE_NICK_MAX_LEN = 24

live_map_spectators: dict[str, dict[WebSocket, ViewerOutbox]] = defaultdict(dict)


def clean_live_nick(value) -> Optional[str]:
    if not isinstance(value, str):
        return None
    nick = " ".join(value.split())[:LIVE_NICK_MAX_LEN]
    return nick or None


def live_map_player(s: "Session") -> dict:
    sm = s.last_summary or {}
    return {
        "id": s.public_id, "x": s.last_position["x"], "z": s.last_position["z"],
        "heading": sm.get("heading"), "speedKmh": sm.get("speedKmh"), "paused": sm.get("paused", False),
        "truck": sm.get("truck"), "cargo": sm.get("cargo"),
        "citySrc": sm.get("citySrc"), "cityDst": sm.get("cityDst"),
        "distanceKm": sm.get("distanceKm"), "etaSeconds": sm.get("etaSeconds"),
        "nick": s.live_nick,
        # 0 = sin ruta compartida; el espectador borra la que tenga.
        "routeRev": s.live_route_rev if s.live_route else 0,
    }


LIVE_ROUTE_MAX_POINTS = 400
# El mensaje del overlay en el juego (web -> cliente): cuatro textos cortos.
NAV_HUD_MAX_BYTES = 2048


def clean_live_route(points) -> Optional[list]:
    """[[x, z], ...] redondeado a metros, hasta LIVE_ROUTE_MAX_POINTS; None
    si no es una lista de pares numericos con al menos dos puntos."""
    if not isinstance(points, list):
        return None
    out = []
    for q in points[:LIVE_ROUTE_MAX_POINTS]:
        if not (isinstance(q, (list, tuple)) and len(q) >= 2):
            return None
        try:
            x, z = float(q[0]), float(q[1])
        except (TypeError, ValueError):
            return None
        if not (math.isfinite(x) and math.isfinite(z)):
            return None
        out.append([round(x), round(z)])
    return out if len(out) >= 2 else None


def live_route_message(s: "Session") -> str:
    return json.dumps({"type": "live_route", "id": s.public_id, "rev": s.live_route_rev,
                       "points": s.live_route or []})


def live_route_push(s: "Session"):
    """La ruta nueva a los espectadores de su mapa, sin esperar al tick."""
    if not s.map_variant:
        return
    message = live_route_message(s)
    for outbox in list(live_map_spectators.get(s.map_variant, {}).values()):
        outbox.push_control(message)


def live_map_message(variant: str, sharing: list["Session"]) -> str:
    players = [live_map_player(s) for s in sharing if s.map_variant == variant]
    return json.dumps({"type": "live_players", "variant": variant, "players": players})


def live_map_broadcast(sharing: list["Session"], now: float):
    for variant, outboxes in list(live_map_spectators.items()):
        if not outboxes:
            live_map_spectators.pop(variant, None)
            continue
        message = live_map_message(variant, sharing)
        for outbox in list(outboxes.values()):
            outbox.push_telemetry(message)


@app.get("/live/summary")
def live_summary():
    """Conductores en vivo por variante de mapa (para las tarjetas de /live/)."""
    now = time.time()
    counts: dict[str, int] = defaultdict(int)
    for s in sharing_sessions(now):
        counts[s.map_variant] += 1
    return {"variants": dict(counts), "total": sum(counts.values()), "ts": now}


@app.websocket("/ws/livemap/{variant}")
async def ws_live_map(websocket: WebSocket, variant: str):
    """Espectador del mapa en vivo de una variante. Solo recibe."""
    client_ip = websocket.client.host if websocket.client else "unknown"
    if not check_rate_limit(client_ip):
        await websocket.close(code=4429, reason="demasiados intentos, esperá un minuto")
        return
    # Se acepta antes de cerrar, como en ws_viewer: cerrando antes del accept
    # el navegador ve 1006 sin el codigo y reintenta para siempre en vez de
    # avisar que el mapa esta lleno (auditoria del 10-10).
    if not LIVE_MAP_VARIANT_RE.match(variant):
        await websocket.accept()
        await websocket.close(code=4404, reason="variante invalida")
        return
    if len(live_map_spectators[variant]) >= LIVE_MAP_MAX_SPECTATORS_PER_VARIANT:
        await websocket.accept()
        await websocket.close(code=4403, reason="mapa lleno de espectadores")
        return
    await websocket.accept()
    outbox = ViewerOutbox(websocket)
    live_map_spectators[variant][websocket] = outbox
    sharing = sharing_sessions(time.time())
    outbox.push_control(live_map_message(variant, sharing))
    # Las rutas vigentes de ese mapa: despues solo llegan cuando cambian.
    for s in sharing:
        if s.map_variant == variant and s.live_route:
            outbox.push_control(live_route_message(s))
    try:
        while True:
            await websocket.receive_text()  # no se espera nada del espectador
    except WebSocketDisconnect:
        pass
    finally:
        live_map_spectators[variant].pop(websocket, None)
        outbox.close()


# ------------------------------------------------------------ mapa de las VTC

# El mapa en vivo de cada empresa virtual (plan de la VTC, 3.5). El relay no
# sabe de cuentas: la API de cuentas le firma a cada miembro un pase corto
# (vtc_pase.py de truckdash-loginapp) y el cliente lo manda por su conexion.
# Con la misma clave, aca se verifica. Sin la clave, no hay mapa de empresas.
VTC_PASS_KEY = os.environ.get("VTC_PASS_KEY", "")
VTC_PASS_VERSION = 1
VTC_ID_RE = re.compile(r"^[0-9a-f-]{36}$")
VTC_MAP_MAX_SPECTATORS = 40  # por empresa
# El publico anonimo va redondeado a ~5 km como los mide el juego (las
# distancias del mundo se ven por 20 en el GPS): 250 unidades del mundo.
VTC_MAP_ANON_GRID = 250
# Cuanto espera el primer mensaje (el saludo, con o sin pase) del espectador.
VTC_MAP_HELLO_TIMEOUT_S = 10
vtc_map_spectators: dict[str, dict[WebSocket, dict]] = defaultdict(dict)


def _b64_a_bytes(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def vtc_pass_valido(pase, now: float) -> Optional[dict]:
    """Lo que dice el pase si la firma es buena y no vencio (la misma regla
    que vtc_pase.verificar de la API); si no, None."""
    if not VTC_PASS_KEY or not isinstance(pase, str) or pase.count(".") != 1 or len(pase) > 4096:
        return None
    cuerpo, firma = pase.split(".")
    esperada = base64.urlsafe_b64encode(
        hmac.new(VTC_PASS_KEY.encode("utf-8"), cuerpo.encode("ascii", "replace"), hashlib.sha256).digest()
    ).rstrip(b"=").decode("ascii")
    if not hmac.compare_digest(esperada, firma):
        return None
    try:
        datos = json.loads(_b64_a_bytes(cuerpo))
    except ValueError:
        return None
    if (not isinstance(datos, dict) or datos.get("v") != VTC_PASS_VERSION or not isinstance(datos.get("exp"), int)
            or not isinstance(datos.get("vtc"), str) or datos["exp"] <= now):
        return None
    return datos


def vtc_drivers(now: float) -> dict[str, list["Session"]]:
    """Por empresa, quienes salen en su mapa: pase vigente, manejando para la
    empresa (de un viaje personal la empresa no ve nada, ni que se esta
    manejando) y con posicion fresca."""
    salida: dict[str, list[Session]] = defaultdict(list)
    for s in sessions.values():
        p = s.vtc_pass
        if (p and p["exp"] > now and p.get("mode") == "vtc" and s.last_game and s.last_position
                and now - s.last_position["ts"] <= LIVE_POSITION_STALE_SECONDS):
            salida[p["vtc"]].append(s)
    return salida


def _vtc_driver_id(s: "Session", vtc_id: str) -> str:
    """Un id propio de este mapa: el public_id tambien sale en el mapa publico
    y en el convoy, y juntos dirian quien es el de nombre escondido."""
    return hashlib.sha256((s.public_id + ":" + vtc_id).encode()).hexdigest()[:10]


def vtc_map_player(s: "Session", vtc_id: str, vista: str) -> Optional[dict]:
    """Como sale en el mapa de su empresa. En el de los miembros, todo; en el
    publico, segun lo que eligio la empresa (en el pase): nada, una posicion
    redondeada sin nombre, o con nombre salvo que el chofer haya salido del
    publico (sin el no sale) o esconda el nombre en los rankings."""
    p, sm = s.vtc_pass, s.last_summary or {}
    x, z = s.last_position["x"], s.last_position["z"]
    if vista == "public":
        modo = p.get("pub")
        if modo == "anonymous":
            return {"game": s.last_game, "x": round(x / VTC_MAP_ANON_GRID) * VTC_MAP_ANON_GRID,
                    "z": round(z / VTC_MAP_ANON_GRID) * VTC_MAP_ANON_GRID}
        if modo != "names" or p.get("out"):
            return None
    nombre = p.get("n") if vista == "members" or not p.get("hn") else None
    return {
        "id": _vtc_driver_id(s, vtc_id), "game": s.last_game, "name": nombre,
        "rank": p.get("rn"), "rankColor": p.get("rc"),
        "x": _decimetro(x), "z": _decimetro(z),
        "heading": sm.get("heading"), "speedKmh": sm.get("speedKmh"), "paused": sm.get("paused", False),
        "truck": sm.get("truck"), "cargo": sm.get("cargo"), "citySrc": sm.get("citySrc"), "cityDst": sm.get("cityDst"),
        "distanceKm": sm.get("distanceKm"), "etaSeconds": sm.get("etaSeconds"),
    }


def vtc_map_message(vtc_id: str, vista: str, choferes: list["Session"]) -> str:
    jugadores = [j for j in (vtc_map_player(s, vtc_id, vista) for s in choferes) if j]
    return json.dumps({"type": "vtc_players", "vtc": vtc_id, "view": vista, "players": jugadores})


def _vista_de(espectador: dict, now: float) -> str:
    # Un miembro cuyo pase vencio sin renovarse pasa a ver lo publico.
    return "members" if espectador.get("exp", 0) > now else "public"


def broadcast_vtc_maps():
    if not vtc_map_spectators:
        return
    now = time.time()
    por_empresa = vtc_drivers(now)
    for vtc_id, espectadores in list(vtc_map_spectators.items()):
        if not espectadores:
            vtc_map_spectators.pop(vtc_id, None)
            continue
        mensajes: dict[str, str] = {}
        for e in list(espectadores.values()):
            vista = _vista_de(e, now)
            if vista not in mensajes:
                mensajes[vista] = vtc_map_message(vtc_id, vista, por_empresa.get(vtc_id, []))
            e["outbox"].push_telemetry(mensajes[vista])


def _saludo_vtc(texto: str, vtc_id: str) -> Optional[dict]:
    """El espectador que saluda ({"exp": vencimiento de su pase, 0 sin pase}),
    o None si el mensaje no es un saludo o el pase no es de esta empresa."""
    try:
        msg = json.loads(texto)
    except ValueError:
        return None
    if not isinstance(msg, dict) or msg.get("type") != "hello":
        return None
    if msg.get("pass") is None:
        return {"exp": 0}
    p = vtc_pass_valido(msg.get("pass"), time.time())
    return {"exp": p["exp"]} if p and p["vtc"] == vtc_id else None


@app.websocket("/ws/vtcmap/{vtc_id}")
async def ws_vtc_map(websocket: WebSocket, vtc_id: str):
    """Espectador del mapa en vivo de una empresa. Saluda con
    {"type": "hello", "pass": "..."} (miembro: el pase de /vtc/me?live_pass=1
    de la API, de esa empresa) o sin pase (lo publico), y puede volver a
    saludar con un pase nuevo antes de que venza el anterior."""
    client_ip = websocket.client.host if websocket.client else "unknown"
    if not check_rate_limit(client_ip):
        await websocket.close(code=4429, reason="demasiados intentos, esperá un minuto")
        return
    # Se acepta antes de cerrar, como en ws_live_map: si no el navegador ve
    # 1006 sin el codigo.
    await websocket.accept()
    if not VTC_PASS_KEY:
        await websocket.close(code=4503, reason="mapa de empresas apagado")
        return
    if not VTC_ID_RE.match(vtc_id):
        await websocket.close(code=4404, reason="empresa invalida")
        return
    if len(vtc_map_spectators[vtc_id]) >= VTC_MAP_MAX_SPECTATORS:
        await websocket.close(code=4403, reason="mapa lleno de espectadores")
        return
    try:
        primero = await asyncio.wait_for(websocket.receive_text(), VTC_MAP_HELLO_TIMEOUT_S)
    except (asyncio.TimeoutError, WebSocketDisconnect):
        await websocket.close(code=4400, reason="falta el saludo")
        return
    espectador = _saludo_vtc(primero, vtc_id)
    if espectador is None:
        await websocket.close(code=4401, reason="pase invalido")
        return
    outbox = ViewerOutbox(websocket)
    espectador["outbox"] = outbox
    vtc_map_spectators[vtc_id][websocket] = espectador
    now = time.time()
    outbox.push_control(vtc_map_message(vtc_id, _vista_de(espectador, now), vtc_drivers(now).get(vtc_id, [])))
    try:
        while True:
            otro = _saludo_vtc(await websocket.receive_text(), vtc_id)
            if otro is not None:
                espectador["exp"] = otro["exp"]
    except WebSocketDisconnect:
        pass
    finally:
        vtc_map_spectators[vtc_id].pop(websocket, None)
        outbox.close()


# --------------------------------------------------------------- eventos TMP

# Convoyes y eventos de TruckersMP. Se piden desde ACA y no desde el
# navegador por dos razones, y la segunda importa aunque la primera se
# arregle: su API no manda cabeceras CORS, y asi hacemos una consulta cada
# diez minutos para todos en vez de una por cada persona que abre la web.
#
# Ellos publican "Cache-Control: max-age=60", o sea que cachear esta bien
# visto; diez minutos es holgado para algo que cambia por hora. La respuesta
# cruda son 70 KB con veintidos eventos: se recorta a lo que se muestra.
#
# **Las horas vienen sin zona y son UTC.** No lo dice la documentacion; lo
# dice la pagina de cada evento, que rotula "UTC" al lado de la hora
# (verificado el 27-09-2026). Se marcan explicitamente con Z al reenviarlas
# para que el navegador no las interprete como hora local, que correria un
# convoy una o dos horas segun donde este cada uno.
TMP_EVENTS_URL = "https://api.truckersmp.com/v2/events"
TMP_EVENTS_TTL_SECONDS = 600
TMP_EVENTS_TIMEOUT = 10
# Lo que se muestra de cada evento. Todo lo demas (descripcion, reglas,
# banners, mapas) se descarta: son la mayor parte de los 70 KB.
_tmp_events_cache: Optional[dict] = None
_tmp_events_lock = threading.Lock()
_tmp_events_refreshing = False


def _tmp_hora(valor) -> Optional[str]:
    """'2026-10-03 17:00:00' -> '2026-10-03T17:00:00Z'."""
    if not isinstance(valor, str) or len(valor) < 19:
        return None
    return valor[:10] + "T" + valor[11:19] + "Z"


def _tmp_evento(crudo: dict) -> Optional[dict]:
    if not isinstance(crudo, dict) or not crudo.get("id"):
        return None
    salida = crudo.get("departure") or {}
    llegada = crudo.get("arrive") or {}
    servidor = crudo.get("server") or {}
    asistencia = crudo.get("attendances") or {}
    return {
        "id": crudo.get("id"),
        "name": crudo.get("name"),
        # Viene "ETS2", "ATS" o "ETS2 - ProMods". Se guarda el juego base
        # para filtrar y la etiqueta completa para mostrar: filtrar por
        # igualdad exacta descartaba en silencio los eventos de ProMods.
        "game": "ats" if (crudo.get("game") or "").upper().startswith("ATS") else "ets2",
        "game_label": crudo.get("game"),
        "type": ((crudo.get("event_type") or {}).get("name")),
        "start_at": _tmp_hora(crudo.get("start_at")),
        "meetup_at": _tmp_hora(crudo.get("meetup_at")),
        # La ciudad viene siempre (22 de 22 al probarlo). "location" NO es
        # un tipo sino el punto de encuentro adentro de la ciudad, en texto
        # libre: "Slots", "Container Port", "BOZEMAN descanso". Sirve para
        # mostrarlo, no para decidir nada. Si se puede rutear o no lo decide
        # la web, que es la que sabe que ciudades tiene en su mapa.
        "from_city": salida.get("city"),
        "from_spot": salida.get("location"),
        "to_city": llegada.get("city"),
        "to_spot": llegada.get("location"),
        "server": servidor.get("name"),
        "language": crudo.get("language"),
        "dlcs": list((crudo.get("dlcs") or {}).values()) if isinstance(crudo.get("dlcs"), dict) else (crudo.get("dlcs") or []),
        "confirmed": asistencia.get("confirmed"),
        "url": "https://truckersmp.com" + (crudo.get("url") or ""),
    }


def _fetch_tmp_events() -> Optional[dict]:
    try:
        req = urllib.request.Request(
            TMP_EVENTS_URL,
            headers={"User-Agent": "TruckDash/1.0 (+https://trucksim-dash.com)"})
        with urllib.request.urlopen(req, timeout=TMP_EVENTS_TIMEOUT) as resp:
            datos = json.loads(resp.read())
    except Exception as exc:
        logging.warning(f"tmp events: {exc}")
        return None
    if datos.get("error"):
        logging.warning(f"tmp events: la API respondio error: {datos.get('descriptor')}")
        return None
    respuesta = datos.get("response") or {}
    secciones = {}
    for clave in ("now", "today", "upcoming", "featured"):
        lista = respuesta.get(clave)
        if not isinstance(lista, list):
            continue
        secciones[clave] = [e for e in (_tmp_evento(x) for x in lista) if e]
    if not secciones:
        return None
    return {"events": secciones, "fetched_at": time.time()}


def _refresh_tmp_events_blocking():
    global _tmp_events_cache, _tmp_events_refreshing
    fresh = _fetch_tmp_events()
    with _tmp_events_lock:
        _tmp_events_refreshing = False
        # Si fallo, se conserva lo ultimo bueno: que su API se caiga no tiene
        # por que vaciarnos la lista.
        if fresh is not None:
            _tmp_events_cache = fresh


def get_tmp_events() -> Optional[dict]:
    """Lo cacheado. Si esta vencido se devuelve igual y se refresca aparte,
    para no colgar el request en una API de terceros."""
    global _tmp_events_refreshing
    with _tmp_events_lock:
        cached = _tmp_events_cache
        vencido = cached is None or time.time() - cached["fetched_at"] > TMP_EVENTS_TTL_SECONDS
        if vencido and not _tmp_events_refreshing:
            _tmp_events_refreshing = True
            if cached is not None:
                threading.Thread(target=_refresh_tmp_events_blocking, daemon=True).start()
    if cached is None:
        _refresh_tmp_events_blocking()
        with _tmp_events_lock:
            cached = _tmp_events_cache
    return cached


@app.get("/tmp/events")
def tmp_events(response: Response, game: Optional[str] = None):
    """Eventos de TruckersMP, recortados y cacheados.

    Fuente: https://truckersmp.com — datos publicos de su API, sin
    autenticacion. Las horas salen en UTC con Z explicita.
    """
    # La mitad del TTL: el navegador no vuelve a preguntar todo el tiempo y
    # aun asi ve un refresco nuevo con poco retraso.
    response.headers["Cache-Control"] = "public, max-age=300"
    datos = get_tmp_events()
    if datos is None:
        raise HTTPException(status_code=503, detail="tmp events unavailable")
    secciones = datos["events"]
    if game:
        g = game.lower()
        secciones = {k: [e for e in v if e["game"] == g] for k, v in secciones.items()}
    return {"events": secciones, "fetched_at": datos["fetched_at"],
            "source": "https://truckersmp.com"}


# ------------------------------------------------------------ jugadores HaulMP

# Los jugadores de HaulMP cerca del camion, para el mapa de la app. HaulMP no
# tiene API publicada: es el feed de su mapa en vivo (map.haulmp.com), usado
# con el OK de su equipo (Discord, 29-12-2026). Se pide desde ACA porque no
# manda CORS y porque es lo acordado: una consulta por servidor cada
# HAULMP_TTL_SECONDS para todos, y ninguna si nadie lo tiene prendido.
# HAULMP_ENABLED=0 en Railway lo apaga sin tocar codigo, si nos piden parar.
HAULMP_URL = "https://map.haulmp.com"
HAULMP_TTL_SECONDS = 5
HAULMP_SERVERS_TTL_SECONDS = 60
HAULMP_TIMEOUT = 5
# Tras un error se espera esto antes de volver a pedirles.
HAULMP_BACKOFF_SECONDS = 30
# Mas viejo que esto no se muestra: estarian en cualquier otro lado.
HAULMP_MAX_AGE_SECONDS = 20
HAULMP_RADIUS_M = 3000
HAULMP_NEAR_MAX = 40
HAULMP_ENABLED = os.environ.get("HAULMP_ENABLED", "1") != "0"
_HAULMP_SERVER_RE = re.compile(r"^[a-z0-9_-]{1,32}$")
_haulmp_lock = threading.Lock()
_haulmp_cache: dict = {"servers": [], "servers_at": 0.0, "feeds": {}, "next_at": 0.0}


def _haulmp_get(path: str) -> tuple:
    """(datos, cuando). La hora es la de la cabecera: son 270 KB, y contar
    desde el final de la bajada corria a cada camion lo que tardo en llegar."""
    req = urllib.request.Request(
        HAULMP_URL + path,
        headers={"User-Agent": "TruckDash/1.0 (+https://trucksim-dash.com)",
                 "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=HAULMP_TIMEOUT) as resp:
        cuando = time.time()
        crudo = resp.read()
        if resp.headers.get("Content-Encoding") == "gzip":
            crudo = gzip.decompress(crudo)
    return json.loads(crudo), cuando


def _haulmp_num(valor) -> Optional[float]:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor):
        return None
    return float(valor)


def _haulmp_jugador(crudo) -> Optional[dict]:
    if not isinstance(crudo, dict):
        return None
    ident, x, z = crudo.get("id"), _haulmp_num(crudo.get("x")), _haulmp_num(crudo.get("z"))
    if isinstance(ident, bool) or not isinstance(ident, (int, str)) or x is None or z is None:
        return None
    nombre = crudo.get("name")
    return {
        "id": str(ident)[:32],
        "name": nombre[:64] if isinstance(nombre, str) else "",
        "x": round(x, 1),
        "z": round(z, 1),
        # Ellos: radianes antihorario desde el norte (medido con dos muestras,
        # 29-12). La web espera grados de brujula, como con TruckersMP.
        "heading": round((360.0 - math.degrees(_haulmp_num(crudo.get("h")) or 0.0)) % 360.0) % 360,
        "speedKmh": max(0, round(_haulmp_num(crudo.get("speed")) or 0.0)),
        "age": max(0, round(_haulmp_num(crudo.get("age")) or 0.0)),
    }


# Cuanto adelanta nuestro reloj al de ellos, segun cada respuesta: incluye lo
# que tardo en llegar, asi que el menor es el bueno. Con la hora de llegada
# sola, los camiones quedaban corridos 29 m de mediana y mas de 100 en el peor
# caso (medido el 29-12), y la web no se reconocia.
_haulmp_desfases: deque = deque(maxlen=60)


def _haulmp_hora(server_time, cuando: float) -> float:
    ms = _haulmp_num(server_time)
    if ms is None:
        return cuando
    _haulmp_desfases.append(cuando - ms / 1000)
    return ms / 1000 + min(_haulmp_desfases)


def _haulmp_lanzar():
    """Aparte, para no colgar el request: a veces tardan 10 s. Suelta el lock."""
    def correr():
        try:
            _refresh_haulmp_blocking()
        finally:
            _haulmp_lock.release()
    threading.Thread(target=correr, daemon=True).start()


def _refresh_haulmp_blocking():
    """Se llama con _haulmp_lock tomado: de a un pedido por vez."""
    now = time.time()
    c = _haulmp_cache
    try:
        if now - c["servers_at"] > HAULMP_SERVERS_TTL_SECONDS:
            c["servers"] = [
                {"id": s["id"], "name": str(s.get("name") or s["id"])[:40]}
                for s in _haulmp_get("/api/servers")[0]
                if isinstance(s, dict) and s.get("online") and isinstance(s.get("id"), str)
                and _HAULMP_SERVER_RE.match(s["id"])][:8]
            c["servers_at"] = now
        feeds = {}
        with ThreadPoolExecutor(max_workers=4) as pool:
            respuestas = list(pool.map(lambda s: _haulmp_get("/api/live?server=" + s["id"]), c["servers"]))
        for s, (datos, cuando) in zip(c["servers"], respuestas):
            if datos.get("online") is not True:
                continue
            feeds[s["id"]] = {
                "name": s["name"], "at": _haulmp_hora(datos.get("serverTime"), cuando),
                "players": [p for p in map(_haulmp_jugador, datos.get("players") or []) if p]}
        c["feeds"] = feeds
        # Desde que termino: si ellos tardan, se les pide menos, no mas.
        c["next_at"] = time.time() + HAULMP_TTL_SECONDS
    except Exception as exc:
        logging.warning(f"haulmp: {exc}")
        c["next_at"] = time.time() + HAULMP_BACKOFF_SECONDS


def _haulmp_cerca(feeds: dict, x: float, z: float, now: float) -> list:
    salida = []
    for ident, feed in feeds.items():
        if now - feed["at"] > HAULMP_MAX_AGE_SECONDS:
            continue
        cerca = []
        for p in feed["players"]:
            d = math.hypot(p["x"] - x, p["z"] - z)
            if d <= HAULMP_RADIUS_M:
                cerca.append((d, p))
        cerca.sort(key=lambda par: par[0])
        extra = round((now - feed["at"]) * 1000)
        if cerca:
            salida.append({"id": ident, "name": feed["name"], "players": [
                {**p, "age": p["age"] + extra} for _, p in cerca[:HAULMP_NEAR_MAX]]})
    return salida


@app.get("/haulmp/near")
def haulmp_near(x: float, z: float, response: Response):
    """Los jugadores de cada servidor de HaulMP a HAULMP_RADIUS_M del punto.
    Quien de ellos es el que pregunta lo decide la web (haulmpTrack)."""
    response.headers["Cache-Control"] = "no-store"
    if not (math.isfinite(x) and math.isfinite(z)):
        raise HTTPException(status_code=422, detail="bad position")
    if not HAULMP_ENABLED:
        return {"enabled": False, "servers": []}
    # Si otro ya esta pidiendo, se contesta con lo que hay.
    if time.time() >= _haulmp_cache["next_at"] and _haulmp_lock.acquire(blocking=False):
        if time.time() >= _haulmp_cache["next_at"]:
            _haulmp_lanzar()
        else:
            _haulmp_lock.release()
    return {"enabled": True, "servers": _haulmp_cerca(_haulmp_cache["feeds"], x, z, time.time())}


@app.on_event("startup")
async def start_background_tasks():
    # Antes de atender a nadie: lo que llegue despues se suma a lo guardado.
    await asyncio.to_thread(load_drivers)
    asyncio.create_task(drivers_save_loop())
    asyncio.create_task(broadcast_live_positions_loop())
    asyncio.create_task(convoy_tick_loop())
    # Se precarga para que el primero que abra el mapa en vivo no espere el
    # ida y vuelta a la API de TruckersMP.
    asyncio.create_task(asyncio.to_thread(_refresh_tmp_events_blocking))


@app.on_event("shutdown")
async def save_drivers_on_shutdown():
    # Railway manda SIGTERM en cada deploy: sin esto se perdian hasta 5
    # minutos de conductores (los que cerraron el juego en ese rato).
    await save_drivers()


CODE_ALPHABET = string.ascii_uppercase + string.digits
# Los codigos nuevos van sin O/0 ni I/1: se tipean en el celular mirando la
# bandeja o Setup, y esos pares se confunden. Con secrets y no random: con el
# codigo se ve la telemetria y se aprietan teclas en la PC, y random
# (Mersenne Twister) se puede predecir mirando suficientes codigos
# (auditoria del 12-10). Los codigos ya emitidos, con cualquier letra de
# CODE_ALPHABET, siguen valiendo: el cliente guarda el suyo.
NEW_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_code() -> str:
    while True:
        code = "".join(secrets.choice(NEW_CODE_ALPHABET) for _ in range(PAIRING_CODE_LENGTH))
        if code not in sessions:
            return code


def is_well_formed_code(code: str) -> bool:
    return len(code) == PAIRING_CODE_LENGTH and all(c in CODE_ALPHABET for c in code)


# Una sesion sin cliente local ni viewers durante este tiempo se da por
# abandonada (el usuario cerro el .exe y la pestana) y se libera - antes solo
# se limpiaban los codigos que nunca llegaron a conectar, y las sesiones ya
# usadas quedaban en memoria para siempre (inflando active_sessions).
IDLE_SESSION_TTL_SECONDS = 30 * 60


def cleanup_expired_sessions():
    now = time.time()
    expired = [
        code
        for code, session in sessions.items()
        if session.client_ws is None
        and (
            (not session.counted and now - session.created_at > PAIRING_CODE_TTL_SECONDS)
            or (not session.viewer_ws_list and now - session.last_seen > IDLE_SESSION_TTL_SECONDS)
        )
    ]
    for code in expired:
        del sessions[code]


def session_state_message(session: "Session") -> str:
    return json.dumps({
        "type": "session_state",
        "client_connected": session.client_ws is not None,
        "client_status": session.last_client_status,
        "obs_overlay": bool(session.obs_viewers),
    })


def live_share_state_message(session: "Session") -> str:
    """El estado real de "compartir posicion", para que todas las pestanas
    de la sesion muestren el mismo tilde (es uno solo por sesion)."""
    return json.dumps({"type": "live_share_state", "enabled": session.share_position})


def apply_set_live_share(session: "Session", payload: dict, from_client: bool = False) -> None:
    """set_live_share de una pestana, o del tablero por LAN que reenvia el
    cliente (from_client). Opt-in de "ver/mostrar otros jugadores" -
    reciprocidad simple: si no compartis tu posicion, tampoco ves la de nadie
    (se resuelve solo via el filtro en broadcast_live_positions)."""
    enabled = bool(payload.get("enabled"))
    explicit = payload.get("explicit")
    # Por LAN solo prende el tilde tocado: el reenvio automatico de esa
    # pagina, con su default local, publicaba la posicion de quien usa solo
    # el modo LAN y nunca lo habia prendido. Con la sesion ya compartiendo
    # pasa igual (cambia la variante o el apodo); apagar, siempre (Discord, 20-10).
    if from_client and enabled and explicit is not True and not session.share_position:
        return
    # explicit True = el usuario toco el tilde; False = el reenvio automatico
    # de una pestana al (re)conectar, con su default local. Ese reenvio no
    # puede volver a prender lo que el usuario apago a mano (apagar si,
    # siempre). Sin la clave es una pestana vieja: se aplica como antes
    # (auditoria del 10-10).
    if explicit is False and enabled and session.share_off_by_user:
        return
    if isinstance(explicit, bool):
        session.share_off_by_user = not enabled
    session.share_position = enabled
    # Solo un nombre de variante valido: una lista o un dict rompia
    # broadcast_live_positions y /live/summary para todos (mismo chequeo que
    # clean_offmap_report).
    variant = payload.get("mapVariant")
    if not isinstance(variant, str) or not LIVE_MAP_VARIANT_RE.match(variant):
        variant = None
    session.map_variant = variant if session.share_position else None
    # mismo chequeo contra el juego que reporta la telemetria
    session.map_variant = coerce_map_variant(session.map_variant, (session.last_summary or {}).get("game"))
    session.live_nick = clean_live_nick(payload.get("nick")) if session.share_position else None
    if not session.share_position:
        session.last_position = None
        session.live_route = None


async def notify_live_share_state(session: "Session"):
    """A todas las pestanas, para que sincronicen el tilde (tambien a la que
    mando un reenvio que se ignoro), y al cliente, que se lo pasa al tablero
    por LAN. Un cliente viejo ignora el mensaje."""
    estado = live_share_state_message(session)
    for outbox in list(session.viewer_outboxes.values()):
        outbox.push_control(estado)
    if session.client_ws is not None:
        await _safe_send(session.client_ws, estado)


# Plan de ruta compartido y voz por sesion (ver Session.route_plans y
# voice_device).
ROUTE_PLAN_MAX_POINTS = 9  # MAX_WAYPOINTS de la web
ROUTE_PLAN_MAX_VARIANTS = 8
ROUTE_PLAN_LABEL_MAX = 80
DEVICE_ID_RE = re.compile(r"^[a-z0-9]{6,32}$")
DEVICE_KINDS = ("phone", "tablet", "computer", "other")
DEVICE_NAME_RE = re.compile(r"^[A-Za-z0-9 ._-]{1,24}$")
# Si se va el dispositivo de la voz, se libera a los VOICE_DEVICE_GRACE_S
# (un corte de WiFi o el celular bloqueado no le pasa la voz a otro).
VOICE_DEVICE_GRACE_S = 20.0


def clean_route_plan(lista) -> Optional[list]:
    """La lista de waypoints de un plan, o None si no tiene esa forma: [{pos:
    [x, z], inGame, label, kind?}], como la guarda la web (plainWaypoints)."""
    if not isinstance(lista, list) or len(lista) > ROUTE_PLAN_MAX_POINTS:
        return None
    out = []
    for w in lista:
        if not isinstance(w, dict):
            return None
        pos = w.get("pos")
        if not (isinstance(pos, list) and len(pos) == 2 and all(
                isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and abs(v) < 1e7
                for v in pos)):
            return None
        label = w.get("label")
        item = {"pos": [float(pos[0]), float(pos[1])], "inGame": bool(w.get("inGame")),
                "label": label[:ROUTE_PLAN_LABEL_MAX] if isinstance(label, str) else None}
        kind = w.get("kind")
        if isinstance(kind, str) and kind:
            item["kind"] = kind[:2]
        out.append(item)
    return out


ROUTE_PREFS_PROFILES = ("fastest", "shortest")
DLC_ID_RE = re.compile(r"^[a-z0-9_]{1,32}$")
DLC_OFF_MAX = 60


def clean_route_prefs(payload) -> Optional[dict]:
    """{profile, dlcAuto, dlcOff: {ats: [...], ets2: [...]}} de la web, o None
    si no tiene esa forma."""
    if not isinstance(payload, dict) or payload.get("profile") not in ROUTE_PREFS_PROFILES:
        return None
    dlc_off = payload.get("dlcOff")
    if not isinstance(dlc_off, dict):
        return None
    limpio = {}
    for juego in ("ats", "ets2"):
        lista = dlc_off.get(juego, [])
        if not isinstance(lista, list) or len(lista) > DLC_OFF_MAX:
            return None
        limpio[juego] = [d for d in lista if isinstance(d, str) and DLC_ID_RE.match(d)]
    return {"profile": payload["profile"], "dlcAuto": bool(payload.get("dlcAuto")), "dlcOff": limpio}


def route_prefs_message(session: "Session", nonce: Optional[str] = None) -> str:
    msg = {"type": "route_prefs", **session.route_prefs}
    if nonce is not None:
        msg["nonce"] = nonce
    return json.dumps(msg)


def _plan_variant(variante) -> Optional[str]:
    return variante if isinstance(variante, str) and LIVE_MAP_VARIANT_RE.match(variante) else None


def _store_route_plan(session: "Session", variante: str, lista: list, rev: int) -> None:
    if variante not in session.route_plans and len(session.route_plans) >= ROUTE_PLAN_MAX_VARIANTS:
        # La variante mas vieja deja lugar
        mas_vieja = min(session.route_plans, key=lambda v: session.route_plans[v]["rev"])
        del session.route_plans[mas_vieja]
    session.route_plans[variante] = {"list": lista, "rev": rev}


def apply_set_route_plan(session: "Session", payload: dict) -> Optional[str]:
    """Un cambio de waypoints en una pestana (agregar, sacar, llegar a uno):
    pasa a ser el plan de esa variante con un rev nuevo. Devuelve la variante,
    o None si el mensaje no sirve."""
    variante = _plan_variant(payload.get("variant"))
    lista = clean_route_plan(payload.get("list"))
    if variante is None or lista is None:
        return None
    anterior = session.route_plans.get(variante)
    rev = int(time.time() * 1000)
    if anterior is not None and rev <= anterior["rev"]:
        rev = anterior["rev"] + 1
    _store_route_plan(session, variante, lista, rev)
    return variante


def offer_route_plans(session: "Session", planes) -> list:
    """Los planes que una pestana trae al conectar ({variante: {list, rev}}):
    quedan solo si el relay no tiene ese o tiene uno mas viejo (se reinicio y
    perdio las sesiones). Nunca pisan un cambio mas nuevo. Devuelve las
    variantes que cambiaron."""
    cambiadas = []
    if not isinstance(planes, dict):
        return cambiadas
    for variante, plan in list(planes.items())[:ROUTE_PLAN_MAX_VARIANTS]:
        variante = _plan_variant(variante)
        if variante is None or not isinstance(plan, dict):
            continue
        lista = clean_route_plan(plan.get("list"))
        rev = plan.get("rev")
        if lista is None or not isinstance(rev, int) or isinstance(rev, bool) or rev < 0:
            continue
        # Sin rev (nunca se sincronizo) entra con 1: asi el que llega despues
        # con lo suyo sin sincronizar lo adopta (1 > 0), y cualquier cambio
        # de verdad (rev = hora del relay) le gana
        rev = max(rev, 1)
        actual = session.route_plans.get(variante)
        if actual is not None and actual["rev"] >= rev:
            continue
        _store_route_plan(session, variante, lista, rev)
        cambiadas.append(variante)
    return cambiadas


NONCE_RE = re.compile(r"^[a-z0-9]{4,16}$")


def offer_route_prefs(session: "Session", ofrecidos) -> bool:
    """Los ajustes que trae una pestana al conectar: quedan si el relay no
    tiene o tiene unos mas viejos, como los planes. Devuelve si cambiaron."""
    if not isinstance(ofrecidos, dict):
        return False
    limpio = clean_route_prefs(ofrecidos)
    rev = ofrecidos.get("rev")
    if limpio is None or not isinstance(rev, int) or isinstance(rev, bool) or rev < 0:
        return False
    rev = max(rev, 1)
    if session.route_prefs is not None and session.route_prefs["rev"] >= rev:
        return False
    session.route_prefs = {**limpio, "rev": rev}
    return True


def apply_set_route_prefs(session: "Session", payload: dict) -> bool:
    """Un cambio de ajustes de ruta en una pestana, con rev nuevo."""
    limpio = clean_route_prefs(payload)
    if limpio is None:
        return False
    rev = int(time.time() * 1000)
    if session.route_prefs is not None and rev <= session.route_prefs["rev"]:
        rev = session.route_prefs["rev"] + 1
    session.route_prefs = {**limpio, "rev": rev}
    return True


def route_plan_message(session: "Session", variante: str, nonce: Optional[str] = None) -> str:
    """El plan de una variante. nonce: el del set_route_plan que lo cambio,
    para que la pestana que lo mando lo reconozca como su respuesta."""
    plan = session.route_plans[variante]
    msg = {"type": "route_plan", "variant": variante, "list": plan["list"], "rev": plan["rev"]}
    if nonce is not None:
        msg["nonce"] = nonce
    return json.dumps(msg)


def clean_voice_device(payload: dict) -> Optional[dict]:
    """{device, kind, os, browser} de set_voice_device, o None (liberar)."""
    device = payload.get("device")
    if not isinstance(device, str) or not DEVICE_ID_RE.match(device):
        return None
    kind = payload.get("kind") if payload.get("kind") in DEVICE_KINDS else "other"
    out = {"device": device, "kind": kind}
    for clave in ("os", "browser"):
        valor = payload.get(clave)
        out[clave] = valor if isinstance(valor, str) and DEVICE_NAME_RE.match(valor) else None
    return out


def voice_device_message(session: "Session") -> str:
    return json.dumps({"type": "voice_device", **(session.voice_device or {"device": None})})


def push_to_plan_viewers(session: "Session", mensaje: str) -> None:
    """A las pestanas que pidieron el plan (route_plan_hello), en orden con
    la telemetria."""
    for ws in list(session.plan_viewers):
        outbox = session.viewer_outboxes.get(ws)
        if outbox is not None:
            outbox.push_control(mensaje, plan=True)


async def release_voice_device_later(session: "Session", device: str) -> None:
    """Si el dispositivo de la voz no vuelve en VOICE_DEVICE_GRACE_S, la voz
    queda libre: si no, los demas se quedaban callados para siempre."""
    await asyncio.sleep(VOICE_DEVICE_GRACE_S)
    if session.voice_device and session.voice_device.get("device") == device \
            and device not in session.plan_viewers.values():
        session.voice_device = None
        push_to_plan_viewers(session, voice_device_message(session))


async def broadcast_session_state(session: "Session"):
    message = session_state_message(session)
    for viewer in list(session.viewer_ws_list):
        await _safe_send(viewer, message)


# ===========================================================================
# Modo convoy (beta): varios jugadores (cada uno con su cliente y su juego)
# comparten un codigo y se ven entre si en el mapa + carrusel; cualquiera con
# el link mira de espectador sin juego. Salas en memoria como las sesiones:
# nada se persiste, la sala muere a los CONVOY_EMPTY_TTL_SECONDS vacia.
# Identidad: el miembro es la SESION de pairing (asi sobrevive a que la
# pestana se reconecte); hacia afuera solo viaja un id publico.
# ===========================================================================
CONVOY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # sin I ni O (se confunden con 1 y 0)
CONVOY_CODE_LEN = 6
CONVOY_MAX_DRIVERS = 16
CONVOY_MAX_SPECTATORS = 20
CONVOY_EMPTY_TTL_SECONDS = 10 * 60
CONVOY_TICK_SECONDS = 1.0
CONVOY_MEMBER_STALE_SECONDS = 20
CONVOY_ROUTE_MAX_POINTS = 600
CONVOY_MSG_MIN_INTERVAL = 5.0
CONVOY_QUICK_MESSAGES = ("ok", "stop_next", "fuel", "behind", "wait", "go")
CONVOY_COLORS = 12
NICKNAME_RE = re.compile(r"^[\w \-]{2,16}$", re.UNICODE)
GAME_DISTANCE_SCALE = {"ats": 20.0, "ets2": 19.0}


def summarize_for_convoy(payload: dict, prev: Optional[dict], now: float) -> dict:
    """Subconjunto chico de la telemetria que ven los companeros (1 Hz, no
    los 4 Hz completos). El rumbo se calcula aca por diferencia de posicion
    (>= 4 m) porque el cliente no lo manda."""
    pos = payload.get("position") or {}
    x, z = pos.get("x"), pos.get("z")
    heading = prev.get("heading") if prev else None
    if prev and x is not None and prev.get("x") is not None:
        dx, dz = x - prev["x"], z - prev["z"]
        if dx * dx + dz * dz >= 16:
            heading = (math.degrees(math.atan2(dx, -dz)) + 360) % 360
    fuel_pct = None
    if payload.get("fuel") is not None and payload.get("fuelCapacity"):
        fuel_pct = max(0, min(100, round(100 * payload["fuel"] / payload["fuelCapacity"])))
    # Sin trabajo el plugin puede dejar el origen, el destino y la carga del
    # trabajo de antes (una carga externa cancelada al pedir la grua): los
    # companeros del convoy y el mapa en vivo seguian viendo "A -> B" y la
    # paga, como el panel de la web antes de e02201f. Los clientes < 1.3.1 no
    # mandan onJob y se muestran como antes (hasJobDestination en pure.js).
    en_viaje = payload.get("onJob") is not False
    del_viaje = (lambda k: payload.get(k)) if en_viaje else (lambda k: None)
    return {
        "x": x, "z": z, "heading": heading, "ts": now,
        "game": payload.get("game"), "paused": bool(payload.get("paused")),
        "speedKmh": payload.get("speedKmh"),
        "cargo": del_viaje("cargo"), "cargoMassKg": del_viaje("cargoMassKg"),
        "citySrc": del_viaje("citySrc"), "cityDst": del_viaje("cityDst"),
        # Sin ruta en el GPS del juego el SDK manda 0: la tarjeta del convoy
        # decia "0h 0m" (convoy.js solo mira null).
        "etaSeconds": payload.get("routeTimeSeconds") or None, "distanceKm": payload.get("routeDistanceKm"),
        "fuelPct": fuel_pct,
        "restMin": payload.get("restStopMinutes") if payload.get("restStopMinutes") is not None else payload.get("restStopSeconds"),
        "truck": " ".join(filter(None, [payload.get("truckBrand"), payload.get("truckName")])) or None,
        "jobIncome": del_viaje("jobIncome"),
    }


class ConvoyMember:
    def __init__(self, session: "Session", nickname: str, color: int):
        self.session = session
        self.id = secrets.token_hex(3)
        self.nickname = nickname
        self.color = color
        self.joined_at = time.time()
        self.variant: Optional[str] = None      # ats, ats_promods, ets2... (lo manda la web)
        self.route: Optional[list] = None       # [[x, z], ...] ruta calculada por SU web
        self.route_rev = 0
        self.msg: Optional[dict] = None         # {"key", "ts"}
        self.last_msg_at = 0.0
        self.share_income = False
        self.km = 0.0                           # km "mostrados" recorridos dentro del convoy
        self._last_pos: Optional[tuple] = None
        # La pestana que manda la ruta y la variante de este miembro (la sesion
        # puede tener la PC y el celular abiertos). Las demas solo muestran; si
        # esta se cierra o se recarga, la que quede la reclama (convoy_claim).
        self.driver_ws: Optional[WebSocket] = None

    def driver_alive(self) -> bool:
        return self.driver_ws is not None and self.driver_ws in self.session.viewer_outboxes


class Convoy:
    def __init__(self, code: str, creator: "Session", post_summary: bool):
        self.code = code
        self.created_at = time.time()
        self.creator_session = creator.code
        self.post_summary = post_summary
        self.members: dict[str, ConvoyMember] = {}   # session code -> miembro
        self.spectators: dict[WebSocket, ViewerOutbox] = {}
        self.banned: set = set()                     # session codes expulsados
        self.empty_since: Optional[float] = None
        self.deliveries = 0
        self.nicknames_seen: list = []
        # km de los que ya se fueron (convoy_leave los suma al sacarlos): el
        # resumen de Discord se arma despues de que convoy_close saco a todos,
        # y sin esto salia con 0 km (auditoria del 10-10).
        self.km_left = 0.0

    def member_of(self, session: "Session") -> Optional[ConvoyMember]:
        return self.members.get(session.code)

    def is_creator(self, session: "Session") -> bool:
        return session.code == self.creator_session

    def public_members(self, now: float) -> list:
        out = []
        for m in self.members.values():
            s = m.session.last_summary or {}
            online = m.session.client_ws is not None and s.get("ts") is not None and now - s["ts"] <= CONVOY_MEMBER_STALE_SECONDS
            item = {
                "id": m.id, "nickname": m.nickname, "color": m.color,
                "creator": m.session.code == self.creator_session,
                "online": online, "variant": m.variant, "routeRev": m.route_rev,
                "msg": m.msg if m.msg and now - m.msg["ts"] < 60 else None,
            }
            if online:
                item.update({k: s.get(k) for k in ("x", "z", "heading", "game", "paused", "speedKmh", "cargo", "cargoMassKg",
                                                   "citySrc", "cityDst", "etaSeconds", "distanceKm", "fuelPct", "restMin", "truck")})
                if m.share_income:
                    item["jobIncome"] = s.get("jobIncome")
            out.append(item)
        return out

    def state_message(self, for_member: Optional[ConvoyMember], kicked: bool = False) -> dict:
        now = time.time()
        return {
            "type": "convoy_state", "code": self.code,
            "you": for_member.id if for_member else None, "kicked": kicked,
            "creatorId": next((m.id for m in self.members.values() if m.session.code == self.creator_session), None),
            "members": self.public_members(now), "spectators": len(self.spectators),
            "postSummary": self.post_summary,
        }


convoys: dict[str, Convoy] = {}


def new_convoy_code() -> str:
    for _ in range(50):
        code = "".join(secrets.choice(CONVOY_CODE_ALPHABET) for _ in range(CONVOY_CODE_LEN))
        if code not in convoys:
            return code
    raise RuntimeError("no free convoy code")


def valid_convoy_code(code) -> Optional[str]:
    if not isinstance(code, str):
        return None
    code = code.strip().upper()
    return code if len(code) == CONVOY_CODE_LEN and all(c in CONVOY_CODE_ALPHABET for c in code) else None


def clean_nickname(value) -> Optional[str]:
    if not isinstance(value, str):
        return None
    value = " ".join(value.strip().split())
    return value if NICKNAME_RE.match(value) else None


def convoy_broadcast(convoy: Convoy, message: Optional[dict] = None):
    """Manda el estado (o un mensaje puntual) a todos los viewers de todos
    los miembros y a los espectadores. Va por la cola de control de cada
    ViewerOutbox: en orden, sin pisarse. El estado le dice a cada pestana si
    es la que maneja el convoy (driver) y si no hay ninguna (driverless)."""
    for m in convoy.members.values():
        if message is not None:
            text = json.dumps(message)
            for outbox in list(m.session.viewer_outboxes.values()):
                outbox.push_control(text)
            continue
        state = convoy.state_message(m)
        state["driverless"] = not m.driver_alive()
        for ws, outbox in list(m.session.viewer_outboxes.items()):
            outbox.push_control(json.dumps({**state, "driver": ws is m.driver_ws}))
    if convoy.spectators:
        text = json.dumps(message if message is not None else convoy.state_message(None))
        for outbox in list(convoy.spectators.values()):
            outbox.push_control(text)


def convoy_route_message(m: ConvoyMember) -> dict:
    return {"type": "convoy_route", "id": m.id, "rev": m.route_rev, "points": m.route or []}


def convoy_leave(session: "Session", kicked: bool = False):
    code = session.convoy_code
    if not code:
        return
    convoy = convoys.get(code)
    session.convoy_code = None
    if not convoy:
        return
    member = convoy.members.pop(session.code, None)
    if member is not None:
        convoy.km_left += member.km
        # avisar al que se va (con kicked si corresponde) y al resto
        text = json.dumps({**convoy.state_message(None, kicked=kicked), "left": True})
        for outbox in list(session.viewer_outboxes.values()):
            outbox.push_control(text)
        convoy_broadcast(convoy, {"type": "convoy_event", "event": "left", "nickname": member.nickname, "id": member.id})
    if not convoy.members:
        convoy.empty_since = time.time()
    convoy_broadcast(convoy)


def handle_convoy_message(session: "Session", websocket: WebSocket, msg_type: str, payload: dict) -> Optional[dict]:
    now = time.time()
    if msg_type in ("convoy_create", "convoy_join"):
        nickname = clean_nickname(payload.get("nickname"))
        if not nickname:
            return {"type": "convoy_error", "reason": "bad_nickname"}
        if msg_type == "convoy_create" and payload.get("event") and valid_convoy_code(payload.get("code")) in convoys:
            # El codigo de un evento de empresa (lo reserva la API de cuentas): el que
            # llega primero lo crea; si otro lo creo entre el not_found y este pedido,
            # se entra a ese en vez de abrir otro convoy con otro codigo.
            msg_type = "convoy_join"
        if msg_type == "convoy_create":
            wanted = valid_convoy_code(payload.get("code"))
            existing = convoys.get(wanted) if wanted else None
            if existing is not None and (existing.member_of(session) or existing.is_creator(session)):
                # La pestana se reconecto y pide "crear" con su codigo de
                # siempre: la sesion sigue siendo miembro/creadora, es un
                # re-ingreso, no un convoy nuevo (antes se iba del suyo y se
                # creaba otro con codigo distinto).
                code, convoy = wanted, existing
            else:
                if session.convoy_code and session.convoy_code in convoys:
                    convoy_leave(session)
                # El creador puede pedir el mismo codigo de antes (tras un redeploy) si esta libre.
                code = wanted if wanted and wanted not in convoys else new_convoy_code()
                convoy = Convoy(code, session, bool(payload.get("postSummary")))
                convoys[code] = convoy
        else:
            code = valid_convoy_code(payload.get("code"))
            convoy = convoys.get(code) if code else None
            if convoy is None:
                return {"type": "convoy_error", "reason": "not_found"}
            if session.code in convoy.banned:
                return {"type": "convoy_error", "reason": "banned"}
            if session.convoy_code and session.convoy_code != code:
                convoy_leave(session)
        member = convoy.member_of(session)
        if member is None:
            if len(convoy.members) >= CONVOY_MAX_DRIVERS:
                return {"type": "convoy_error", "reason": "full"}
            if any(m.nickname.lower() == nickname.lower() for m in convoy.members.values()):
                return {"type": "convoy_error", "reason": "nickname_taken"}
            used = {m.color for m in convoy.members.values()}
            color = next((c for c in range(CONVOY_COLORS) if c not in used), len(convoy.members) % CONVOY_COLORS)
            member = ConvoyMember(session, nickname, color)
            convoy.members[session.code] = member
            convoy.nicknames_seen.append(nickname)
            convoy.empty_since = None
            session.convoy_code = code
            convoy_broadcast(convoy, {"type": "convoy_event", "event": "joined", "nickname": nickname, "id": member.id})
        else:
            member.nickname = nickname  # reconexion de la misma sesion
        member.driver_ws = websocket  # entrar (o volver a entrar) desde una pestana la hace la que maneja
        member.variant = payload.get("mapVariant") or member.variant
        member.share_income = bool(payload.get("shareIncome"))
        convoy_broadcast(convoy)
        # rutas de los demas para el que entra
        for m in convoy.members.values():
            if m.route:
                for outbox in list(session.viewer_outboxes.values()):
                    outbox.push_control(json.dumps(convoy_route_message(m)))
        return None
    convoy = convoys.get(session.convoy_code) if session.convoy_code else None
    if convoy is None:
        return {"type": "convoy_error", "reason": "not_in_convoy"} if msg_type != "convoy_leave" else None
    member = convoy.member_of(session)
    if msg_type == "convoy_leave":
        convoy_leave(session)
    elif msg_type == "convoy_close":
        if convoy.is_creator(session):
            for m in list(convoy.members.values()):
                convoy_leave(m.session)
            finish_convoy(convoy)
    elif msg_type == "convoy_kick":
        if convoy.is_creator(session):
            target = next((m for m in convoy.members.values() if m.id == payload.get("id")), None)
            if target and target.session.code != session.code:
                convoy.banned.add(target.session.code)
                convoy_leave(target.session, kicked=True)
    elif msg_type == "convoy_claim":
        # force: la persona toco algo del convoy en esta pestana. Sin force:
        # la pestana vio driverless y lo pide; si dos lo piden a la vez (la PC y
        # el celular), gana la primera.
        if member and (payload.get("force") or not member.driver_alive()):
            member.driver_ws = websocket
            convoy_broadcast(convoy)
    elif msg_type in ("convoy_variant", "convoy_route") and member and member.driver_alive() and member.driver_ws is not websocket:
        # Otra pestana de la misma sesion: su ruta (vacia si no tenia) pisaba
        # la de la que maneja y los demas la veian aparecer y desaparecer.
        pass
    elif msg_type in ("convoy_variant", "convoy_route") and member and not member.driver_alive():
        # Sin pestana que maneje (web vieja, sin convoy_claim): la que manda se queda.
        member.driver_ws = websocket
        return handle_convoy_message(session, websocket, msg_type, payload)
    elif msg_type == "convoy_variant":
        if member:
            member.variant = payload.get("mapVariant") or member.variant
            member.share_income = bool(payload.get("shareIncome", member.share_income))
    elif msg_type == "convoy_route":
        if member:
            pts = payload.get("points")
            if isinstance(pts, list) and all(isinstance(q, list) and len(q) == 2 for q in pts[:CONVOY_ROUTE_MAX_POINTS]):
                member.route = [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in pts[:CONVOY_ROUTE_MAX_POINTS]] or None
            else:
                member.route = None
            member.route_rev += 1
            convoy_broadcast(convoy, convoy_route_message(member))
    elif msg_type == "convoy_msg":
        key = payload.get("key")
        if member and key in CONVOY_QUICK_MESSAGES and now - member.last_msg_at >= CONVOY_MSG_MIN_INTERVAL:
            member.last_msg_at = now
            member.msg = {"key": key, "ts": now}
            convoy_broadcast(convoy, {"type": "convoy_msg", "id": member.id, "nickname": member.nickname, "key": key})
    return None


def finish_convoy(convoy: Convoy):
    convoys.pop(convoy.code, None)
    for outbox in list(convoy.spectators.values()):
        outbox.push_control(json.dumps({"type": "convoy_state", "code": convoy.code, "you": None, "members": [], "spectators": 0, "ended": True}))
    if convoy.post_summary:
        asyncio.create_task(asyncio.to_thread(post_convoy_summary, convoy))


def post_convoy_summary(convoy: Convoy):
    if not DISCORD_CONVOY_WEBHOOK_URL:
        return
    try:
        duration = max(0, time.time() - convoy.created_at)
        km = sum(m.km for m in convoy.members.values()) + convoy.km_left
        names = ", ".join(dict.fromkeys(convoy.nicknames_seen)) or "-"
        embed = {
            "title": f"Convoy {convoy.code}",
            "color": 0x3B9EFF,
            "fields": [
                {"name": "Drivers", "value": names, "inline": False},
                {"name": "Duration", "value": f"{int(duration // 3600)}h {int(duration % 3600 // 60)}m", "inline": True},
                {"name": "Distance", "value": f"{round(km):,} km", "inline": True},
                {"name": "Deliveries", "value": str(convoy.deliveries), "inline": True},
            ],
        }
        req = urllib.request.Request(DISCORD_CONVOY_WEBHOOK_URL, data=json.dumps({"embeds": [embed]}).encode("utf-8"), method="POST",
                                     headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
        urllib.request.urlopen(req, timeout=10).close()
    except Exception as exc:
        logging.warning(f"convoy summary post failed: {exc}")


def convoy_tick():
    now = time.time()
    for convoy in list(convoys.values()):
        # km recorridos (sumados por miembro, escala de distancia del juego)
        for m in convoy.members.values():
            s = m.session.last_summary
            if s and s.get("x") is not None:
                if m._last_pos is not None:
                    d = math.hypot(s["x"] - m._last_pos[0], s["z"] - m._last_pos[1])
                    if d < 2000:  # teletransporte / carga de partida: no cuenta
                        m.km += d * GAME_DISTANCE_SCALE.get(s.get("game"), 20.0) / 1000
                m._last_pos = (s["x"], s["z"])
        # miembros cuya sesion murio (cliente cerrado hace mucho) se van solos
        # (sus km los suma convoy_leave, una sola vez)
        for code, m in list(convoy.members.items()):
            if code not in sessions:
                convoy_leave(m.session)
        if not convoy.members:
            if convoy.empty_since is None:
                convoy.empty_since = now
            if now - convoy.empty_since > CONVOY_EMPTY_TTL_SECONDS or not convoy.spectators and now - convoy.empty_since > 60:
                finish_convoy(convoy)
            continue
        convoy_broadcast(convoy)


async def convoy_tick_loop():
    while True:
        await asyncio.sleep(CONVOY_TICK_SECONDS)
        try:
            convoy_tick()
        except Exception:
            logging.exception("Error en convoy_tick_loop")


@app.websocket("/ws/convoy/{code}")
async def ws_convoy_spectator(websocket: WebSocket, code: str):
    """Espectador: mira el convoy sin juego ni codigo de pairing. Solo recibe."""
    client_ip = websocket.client.host if websocket.client else "unknown"
    if not check_rate_limit(client_ip):
        await websocket.close(code=4429, reason="demasiados intentos, esperá un minuto")
        return
    code = valid_convoy_code(code)
    convoy = convoys.get(code) if code else None
    # Accept y despues close, como en ws_viewer: sin el accept el navegador
    # ve 1006 sin el codigo y reintenta para siempre un convoy que ya
    # termino (auditoria del 10-10).
    if convoy is None:
        await websocket.accept()
        await websocket.close(code=4404, reason="convoy inexistente o terminado")
        return
    if len(convoy.spectators) >= CONVOY_MAX_SPECTATORS:
        await websocket.accept()
        await websocket.close(code=4403, reason="convoy lleno de espectadores")
        return
    await websocket.accept()
    outbox = ViewerOutbox(websocket)
    convoy.spectators[websocket] = outbox
    outbox.push_control(json.dumps(convoy.state_message(None)))
    for m in convoy.members.values():
        if m.route:
            outbox.push_control(json.dumps(convoy_route_message(m)))
    try:
        while True:
            await websocket.receive_text()  # no se espera nada del espectador
    except WebSocketDisconnect:
        pass
    finally:
        convoy.spectators.pop(websocket, None)
        outbox.close()


@app.post("/pair/new")
def create_pairing_code(request: Request):
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(client_ip):
        raise HTTPException(status_code=429, detail="demasiados intentos, esperá un minuto")
    cleanup_expired_sessions()
    code = generate_code()
    sessions[code] = Session(code)
    return {"code": code, "ttl_seconds": PAIRING_CODE_TTL_SECONDS}


@app.get("/health")
def health():
    conductores = drivers_counts(time.time())
    return {
        "status": "ok",
        "active_sessions": len(sessions),
        # A diferencia de active_sessions (cuenta codigos de pairing emitidos,
        # incluso sin cliente conectado todavia), esto es gente con el cliente
        # local realmente corriendo y mandando telemetria en este momento -
        # lo que la web muestra como "X jugadores activos ahora".
        "connected_clients": sum(1 for s in sessions.values() if s.client_ws is not None),
        # PCs distintas con el juego abierto en las ultimas 24 horas (ver
        # record_driver_seen). null hasta tener un dia entero contado: recien
        # desplegado daria un numero corto. La landing usa connected_clients
        # mientras tanto.
        "drivers_24h": conductores["last_24h"] if conductores["full_window"] else None,
        # Railway setea esta env var sola con el commit deployado - sirve para
        # confirmar desde afuera que un push realmente se reflejo en produccion.
        "commit": os.environ.get("RAILWAY_GIT_COMMIT_SHA", "")[:7],
    }


# Version mas nueva del cliente disponible - la carga build-client.yml (via
# /admin/stats/seed) despues de publicar la release de GitHub.
DEFAULT_CLIENT_VERSION = "1.0.0"
# Sin version cargada, el link de la ultima release.
CLIENT_DOWNLOAD_URL = "https://github.com/Nethercap/truck-companion/releases/latest/download/TruckDash-windows.zip"
# Con version, el zip de ESA release (el tag es "v" + la version): el sha256 es el
# de ese zip. Con el de latest, un cliente abierto desde antes de una release nueva
# bajaba el zip nuevo con el hash que guardo al arrancar, y "Update now" fallaba
# siempre con "does not match the published SHA-256" hasta reiniciarlo (Discord 25-11,
# Lightningroc771: abierto desde antes de la 1.5.47, tres veces la 1.5.46).
CLIENT_RELEASE_DOWNLOAD_URL = "https://github.com/Nethercap/truck-companion/releases/download/v{version}/TruckDash-windows.zip"
_CLIENT_VERSION_RE = re.compile(r"\d+(?:\.\d+){1,3}")


def client_download_url(version) -> str:
    """El zip de esa version, o el de la ultima release si no es una version."""
    if isinstance(version, str) and _CLIENT_VERSION_RE.fullmatch(version):
        return CLIENT_RELEASE_DOWNLOAD_URL.format(version=version)
    return CLIENT_DOWNLOAD_URL


@app.get("/version")
def version():
    """Ultima version del cliente disponible - consultado por el .exe y por /app (no requiere auth)."""
    stats = _load_stats()
    return {
        "latest_client_version": stats.get("latest_client_version", DEFAULT_CLIENT_VERSION),
        "download_url": client_download_url(stats.get("latest_client_version")),
        # SHA-256 del zip del release (publicado junto al release). El cliente
        # lo verifica antes de auto-actualizarse; si no esta, actualiza igual.
        "sha256": stats.get("latest_client_sha256"),
        # Interruptor de las cuentas en los clientes (1.5.27+). Prendido salvo
        # que se apague con /admin/stats/seed {"accounts_enabled": false}:
        # asi un problema con las cuentas se corta en todas las PCs sin sacar
        # otra version. El cliente lo consulta al arrancar y cada 30 minutos.
        "accounts": stats.get("accounts_enabled", True) is not False,
    }


@app.get("/rates")
def rates(response: Response):
    """Tasas de cambio (base EUR) para que el /app muestre el pago en la
    moneda del usuario. Sin auth; cacheable una hora."""
    response.headers["Cache-Control"] = "public, max-age=3600"
    data = get_rates()
    if not data:
        raise HTTPException(status_code=503, detail="rates unavailable")
    return {"base": data["base"], "rates": data["rates"], "fetched_at": data["fetched_at"]}


@app.get("/stats/public")
def stats_public():
    """Contadores historicos totales, para mostrar en la landing (no requiere auth)."""
    stats = _load_stats()
    return {
        "total_sessions": stats.get("total_sessions", 0),
        "jobs_delivered": stats.get("jobs_delivered", 0),
        "total_revenue": stats.get("total_revenue", 0),
        "latest_jobs": stats.get("latest_jobs", []),
    }


@app.get("/admin/stats")
def stats_admin(x_admin_key: Optional[str] = Header(default=None)):
    if not ADMIN_KEY or x_admin_key != ADMIN_KEY:
        raise HTTPException(status_code=403)
    # active_sessions es en vivo (cuenta sessions en memoria de este proceso,
    # como /health) - no se persiste en R2 como el resto de las stats.
    conductores = drivers_counts(time.time())
    return {**_load_stats(), "active_sessions": len(sessions),
            "drivers": {"last_24h": conductores["last_24h"], "today": conductores["today"],
                        "full_window": conductores["full_window"], "since": _drivers_since,
                        "daily": dict(_drivers_days)}}


# Permite sembrar una base real conocida manualmente (ej. gente que probo el
# cliente o trabajos completados antes de tener este tracking automatico), o
# limpiar latest_jobs si quedo con datos malos (ej. duplicados de un bug ya
# arreglado).
_SEEDABLE_NUMERIC_KEYS = {"total_sessions", "jobs_delivered", "total_revenue"}


@app.post("/admin/stats/seed")
def stats_seed(payload: dict, x_admin_key: Optional[str] = Header(default=None)):
    if not ADMIN_KEY or x_admin_key != ADMIN_KEY:
        raise HTTPException(status_code=403)
    with _stats_lock:
        stats = _load_stats()
        for key, value in payload.items():
            if key in _SEEDABLE_NUMERIC_KEYS and isinstance(value, (int, float)):
                stats[key] = value
            elif key == "latest_jobs" and isinstance(value, list):
                stats[key] = value[:LATEST_JOBS_MAX]
            elif key in ("latest_client_version", "latest_client_sha256") and isinstance(value, str):
                stats[key] = value
            elif key == "accounts_enabled" and isinstance(value, bool):
                stats[key] = value
            elif key == "missing_companies" and isinstance(value, dict):
                # {} borra la lista (despues de actualizar los datos del mapa)
                stats[key] = value
        _save_stats()
        return stats


@app.websocket("/ws/client/{code}")
async def ws_client(websocket: WebSocket, code: str):
    """Conexion del cliente local (envia telemetria)."""
    client_ip = websocket.client.host if websocket.client else "unknown"
    if not check_rate_limit(client_ip):
        await websocket.close(code=4429, reason="demasiados intentos, esperá un minuto")
        return

    session = sessions.get(code)
    if session is None:
        # Las sesiones viven en memoria: tras un redeploy (o si la sesion se
        # limpio por inactividad, ej. PC suspendida) el cliente reconecta con
        # el codigo que YA tenia y antes recibia "invalido" para siempre. El
        # codigo es suyo (lo genero este backend y solo el lo conoce), asi
        # que se le recrea la sesion en vez de rechazarlo. Los viewers que
        # tengan la pestana abierta reintentan solos y la encuentran. No se
        # cuenta como sesion nueva en las stats (es la misma persona).
        if not is_well_formed_code(code):
            await websocket.close(code=4404, reason="codigo de pairing invalido")
            return
        session = Session(code)
        session.counted = True
        sessions[code] = session
        logging.info("Sesion %s recreada por reconexion del cliente", code)

    await websocket.accept()
    # Si quedo una conexion anterior del cliente (corte que el servidor
    # todavia no detecto, o el .exe abierto dos veces) se cierra: antes se
    # pisaba sin cerrar y, cuando esa vieja moria, su finally dejaba la
    # sesion sin cliente aunque el nuevo siguiera conectado (auditoria del
    # 10-10). En una task aparte: un close a una conexion medio muerta
    # puede esperar el handshake de cierre varios segundos.
    anterior = session.client_ws
    session.client_ws = websocket
    if anterior is not None and anterior is not websocket:
        asyncio.create_task(_safe_close(anterior, 4409, "replaced"))
    session.last_seen = time.time()
    if not session.counted:
        session.counted = True
        # PUT a R2 es I/O bloqueante - correrlo en un thread para no trabar el
        # event loop (que en paralelo esta reenviando telemetria a viewers).
        asyncio.create_task(asyncio.to_thread(record_session_started))
    # Si la sesion comparte la posicion: el cliente se lo dice al tablero por
    # LAN, que no habla con el relay (ver notify_live_share_state).
    await _safe_send(websocket, live_share_state_message(session))
    await broadcast_session_state(session)
    await notify_client_viewers(session)
    try:
        while True:
            data = await websocket.receive_text()
            session.last_seen = time.time()
            # jobDelivered llega como pulso (True por un solo frame) - se
            # detecta el flanco de subida aca (server-side, una vez por
            # entrega real) en vez de contar en el cliente web, que podria
            # tener varios viewers mirando la misma sesion.
            try:
                payload = json.loads(data)
                if payload.get("type") == "client_status":
                    # Todo lo que la web lee del client_status tiene que estar
                    # aca: una pestana que abre despues solo ve esto (el
                    # cliente no lo reenvia si nada cambia). "detail" faltaba
                    # y el tablero abierto despues no decia en que carpeta
                    # faltaba el plugin. test_contrato_client_status lo cuida.
                    detail = payload.get("detail")
                    session.last_client_status = {"status": payload.get("status"), "game": payload.get("game"), "clientVersion": payload.get("clientVersion"),
                                                  "detail": detail[:400] if isinstance(detail, str) and detail else None,
                                                  "mapDlcs": clean_map_dlcs(payload.get("mapDlcs")),
                                                  "mapMods": clean_map_mods(payload.get("mapMods"), payload.get("activeMods")),
                                                  "localMaps": clean_local_maps(payload.get("localMaps")),
                                                  "localMapPort": clean_port(payload.get("localMapPort")),
                                                  "overlay": payload.get("overlay") is True,
                                                  "vtc": clean_vtc(payload.get("vtc"))}
                    # Si lee la partida para seguir el GPS del juego: True,
                    # False o None (sin contestar). Un cliente viejo no lo
                    # manda y la clave no va: sin ella la web no avisa nada.
                    if "readSaves" in payload:
                        lee = payload.get("readSaves")
                        session.last_client_status["readSaves"] = lee if isinstance(lee, bool) else None
                # Mensajes de control (client_status, etc.) no son telemetria:
                # no deben tocar el flanco de jobDelivered. Antes el primer
                # client_status de cada conexion dejaba el estado en False y el
                # primer tick real (con el flag todavia en true desde antes)
                # parecia una entrega nueva - una por cada redeploy/reconexion.
                if payload.get("type") == "vtc_pass":
                    # El pase de la VTC no se reenvia a las pestanas: es del
                    # relay. Uno que no verifica (o null: dejo la empresa o la
                    # cuenta) lo saca del mapa de la empresa.
                    session.vtc_pass = vtc_pass_valido(payload.get("pass"), time.time())
                    continue
                if payload.get("type") == "set_live_share":
                    # El tilde del tablero por LAN, que no habla con el relay:
                    # se lo pasa el cliente. Antes la casilla estaba gris en
                    # LAN y no habia como apagarlo desde ahi (Discord, 20-10).
                    apply_set_live_share(session, payload, from_client=True)
                    await notify_live_share_state(session)
                    continue
                if payload.get("type") or "event" not in payload:
                    for outbox in list(session.viewer_outboxes.values()):
                        outbox.push_control(data)
                    continue
                event = payload.get("event") or {}
                job_delivered = bool(event.get("jobDelivered"))
                now = time.time()
                # Un dato de telemetria es el juego abierto: cuenta para los
                # conductores de las ultimas 24 h (el client_status solo no).
                record_driver_seen(session, now)
                # Se guarda siempre (barato, solo en memoria) - el filtro de
                # privacidad pasa por share_position/map_variant a la hora de
                # armar el broadcast, no aca.
                pos = payload.get("position") or {}
                if pos.get("x") is not None and pos.get("z") is not None:
                    session.last_position = {"x": pos["x"], "z": pos["z"], "ts": now}
                session.last_summary = summarize_for_convoy(payload, session.last_summary, now)
                if payload.get("game") in ("ats", "ets2"):
                    session.last_game = payload["game"]
                # La variante de mapa la elige la web (set_live_share), pero la
                # telemetria es la que sabe de verdad en que juego esta el
                # camion: si no coinciden (la web mando "ats" antes de recibir
                # el primer tick, o el juego cambio), se corrige a la variante
                # base del juego real para no mezclar conductores de ETS2 en
                # el mapa de ATS.
                session.map_variant = coerce_map_variant(session.map_variant, payload.get("game"))
                if session.convoy_code and job_delivered and session.last_job_delivered is False:
                    convoy = convoys.get(session.convoy_code)
                    if convoy:
                        convoy.deliveries += 1
                # Ver comentario en Session.last_job_snapshot - se actualiza en
                # cada tick que venga con datos validos, sin importar si el
                # cliente se reinicio en el medio.
                if payload.get("citySrc") and payload.get("cityDst"):
                    session.last_job_snapshot = {
                        "citySrc": payload.get("citySrc"),
                        "cityDst": payload.get("cityDst"),
                        "truckBrand": payload.get("truckBrand"),
                        "truckName": payload.get("truckName"),
                        "cargo": payload.get("cargo"),
                    }
                # El SDK a veces re-pulsa jobDelivered para el mismo evento
                # real (bug conocido del plugin en ciertas condiciones, ver
                # changelog de scs-sdk-plugin) - un cooldown ademas del flanco
                # de subida evita contarlo dos veces.
                if (
                    job_delivered
                    and session.last_job_delivered is False
                    and now - session.last_job_delivered_at > JOB_DELIVERED_COOLDOWN_SECONDS
                ):
                    session.last_job_delivered_at = now
                    # citySrc/cityDst/cargo ya vienen vacios en el mismo tick
                    # del pulso (el juego los limpia antes o al mismo tiempo,
                    # no despues) - el cliente cachea el ultimo snapshot valido
                    # y lo manda aparte en jobSrc/jobDst/etc, con fallback a
                    # los campos top-level por si el cliente no los mando.
                    snap = session.last_job_snapshot
                    job_info = {
                        "game": payload.get("game"),
                        "citySrc": event.get("jobSrc") or payload.get("citySrc") or snap["citySrc"],
                        "cityDst": event.get("jobDst") or payload.get("cityDst") or snap["cityDst"],
                        "truckBrand": event.get("jobTruckBrand") or payload.get("truckBrand") or snap["truckBrand"],
                        "truckName": event.get("jobTruckName") or payload.get("truckName") or snap["truckName"],
                        "cargo": event.get("jobCargo") or payload.get("cargo") or snap["cargo"],
                        "revenue": event.get("jobDeliveredRevenue") or 0,
                        "currency": GAME_CURRENCY.get(payload.get("game")),
                        "localCurrency": session.viewer_currency,
                        "distanceKm": event.get("jobDeliveredDistanceKm") or 0,
                        "deliveredAt": now,  # para poder distinguir a simple vista una entrega real repetida de un duplicado real
                    }
                    asyncio.create_task(asyncio.to_thread(record_job_delivered, job_info))
                session.last_job_delivered = job_delivered
            except Exception:
                # Antes era un pass: un error aca (resumen, convoy, conteo de
                # entregas) se perdia en cada tick sin rastro. Como mucho una
                # vez por minuto por sesion, para no llenar el log a 4 Hz.
                ahora = time.time()  # now puede no existir: el error pudo ser antes
                if ahora - session.last_tick_error_logged_at > 60:
                    session.last_tick_error_logged_at = ahora
                    logging.exception("Error procesando la telemetria de %s", code)
            for outbox in list(session.viewer_outboxes.values()):
                outbox.push_telemetry(data)
    except WebSocketDisconnect:
        pass
    finally:
        session.last_seen = time.time()
        # Solo si sigue siendo la conexion vigente: una vieja reemplazada no
        # tiene que borrar ni anunciar como desconectado al cliente nuevo.
        if session.client_ws is websocket:
            session.client_ws = None
            await broadcast_session_state(session)


@app.websocket("/ws/live/{code}")
async def ws_viewer(websocket: WebSocket, code: str):
    """Conexion de la web (recibe telemetria en vivo)."""
    client_ip = websocket.client.host if websocket.client else "unknown"
    if not check_rate_limit(client_ip):
        await websocket.close(code=4429, reason="demasiados intentos, esperá un minuto")
        return

    session = sessions.get(code)
    if session is None:
        # Se acepta y recien despues se cierra: si se cierra antes del accept,
        # el handshake se rechaza y el WebSocket del navegador reporta 1006
        # sin el codigo, asi que la web no podia distinguir "codigo invalido"
        # de "se corto la conexion" (y el link guardado del celular no sabia
        # que solo faltaba abrir el cliente en la PC).
        await websocket.accept()
        await websocket.close(code=4404, reason="codigo de pairing invalido o expirado")
        return

    await websocket.accept()
    # ?role=plan: la pestana por LAN, que recibe la telemetria por la red de
    # la casa y solo usa el relay para el plan de ruta, la voz y los ajustes
    # de ruta de la sesion. No cuenta como tablero ni recibe nada mas.
    solo_plan = websocket.query_params.get("role") == "plan"
    if not solo_plan:
        session.viewer_ws_list.append(websocket)
    session.viewer_outboxes[websocket] = ViewerOutbox(websocket, solo_plan=solo_plan)
    session.last_seen = time.time()
    # El overlay de OBS se presenta en la URL. Las pestanas del tablero se
    # enteran por session_state y empiezan a mandar el nav_hud.
    is_obs = websocket.query_params.get("role") == "obs"
    if is_obs:
        session.obs_viewers.add(websocket)
        await broadcast_session_state(session)
    elif not solo_plan:
        await _safe_send(websocket, session_state_message(session))
    if not solo_plan:
        # El estado real de "compartir": un dispositivo recien abierto arranca
        # con su default local y si no se lo decimos muestra otra cosa.
        await _safe_send(websocket, live_share_state_message(session))
        await notify_client_viewers(session)
    try:
        while True:
            # Normalmente no esperamos nada del viewer (solo mantiene viva la
            # conexion), salvo los mensajes de la botonera del /app: comandos
            # (on/off balizas, motor, etc.) y get/set de keybinds para el
            # modal de remapeo - se reenvian tal cual al cliente local, que es
            # el que realmente simula la tecla / guarda keybinds.json. Si el
            # cliente no esta conectado en este momento, se descarta. La
            # respuesta del cliente (tipo "keybinds") no necesita relay
            # aparte: ya le llega a todos los viewers por el loop de
            # ws_client de mas abajo, que reenvia cualquier mensaje del
            # cliente tal cual.
            data = await websocket.receive_text()
            try:
                payload = json.loads(data)
                msg_type = payload.get("type")
                if solo_plan and msg_type not in ("route_plan_hello", "set_route_plan", "set_voice_device", "set_route_prefs"):
                    continue
                # "offmap": la web vio el camion fuera del mapa que conoce; el
                # cliente ofrece armar el mapa en la PC (map_builder.py).
                # "offmap_place": lo mismo con el destino del trabajo.
                # "nav_hud": el giro y lo que falta para el overlay en el
                # juego; texto corto, se descarta si viene grande.
                # "set_vtc_mode": el chip de la empresa virtual; el cliente lo
                # cambia en la API con el token de su cuenta.
                if msg_type == "nav_hud" and len(data) > NAV_HUD_MAX_BYTES:
                    continue
                if msg_type == "nav_hud":
                    # Tambien al overlay de OBS, antes que al cliente: si el
                    # envio al cliente falla, el stream igual tiene el giro.
                    for obs in list(session.obs_viewers):
                        outbox = session.viewer_outboxes.get(obs)
                        if outbox is not None and obs is not websocket:
                            outbox.push_control(data)
                if msg_type in ("command", "get_keybinds", "set_keybinds", "offmap", "offmap_place", "nav_hud",
                                "set_vtc_mode"):
                    if session.client_ws is not None:
                        await session.client_ws.send_text(data)
                elif msg_type == "set_live_share":
                    apply_set_live_share(session, payload)
                    await notify_live_share_state(session)
                elif msg_type == "live_route":
                    # Sin compartir la posicion no hay mapa donde dibujarla.
                    nueva = clean_live_route(payload.get("points")) if session.share_position else None
                    if nueva != session.live_route:
                        session.live_route = nueva
                        session.live_route_rev += 1
                        live_route_push(session)
                elif msg_type == "offmap_report":
                    report = clean_offmap_report(payload)
                    if report and report["variant"] not in session.offmap_reported:
                        session.offmap_reported.add(report["variant"])
                        # PUT a R2 bloqueante: en un thread, como las demas stats.
                        asyncio.create_task(asyncio.to_thread(record_offmap_report, report))
                elif msg_type == "missing_company":
                    report = clean_missing_company(payload)
                    if report:
                        clave = (report["variant"], report["company"], report["city"])
                        if clave not in session.missing_companies_reported and len(session.missing_companies_reported) < MISSING_COMPANY_PER_SESSION:
                            session.missing_companies_reported.add(clave)
                            asyncio.create_task(asyncio.to_thread(record_missing_company, report))
                elif msg_type == "route_plan_hello":
                    # La pestana entiende el plan y la voz: se los manda desde
                    # ahora, con lo que ya hay; lo que trae solo queda si el
                    # relay no tenia algo mas nuevo.
                    device = payload.get("device")
                    session.plan_viewers[websocket] = device if isinstance(device, str) and DEVICE_ID_RE.match(device) else None
                    cambiadas = offer_route_plans(session, payload.get("plans"))
                    for variante in cambiadas:
                        push_to_plan_viewers(session, route_plan_message(session, variante))
                    outbox = session.viewer_outboxes.get(websocket)
                    if outbox is not None:
                        for variante in session.route_plans:
                            if variante not in cambiadas:
                                outbox.push_control(route_plan_message(session, variante), plan=True)
                    if offer_route_prefs(session, payload.get("prefs")):
                        push_to_plan_viewers(session, route_prefs_message(session))
                    elif outbox is not None and session.route_prefs is not None:
                        outbox.push_control(route_prefs_message(session), plan=True)
                    # La que tenia la voz antes de un corte (o de un reinicio
                    # del relay) la recupera, si nadie la tomo mientras tanto
                    voz = clean_voice_device(payload["voice"]) if isinstance(payload.get("voice"), dict) else None
                    if voz is not None and session.voice_device is None:
                        session.voice_device = voz
                        push_to_plan_viewers(session, voice_device_message(session))
                    elif outbox is not None:
                        outbox.push_control(voice_device_message(session), plan=True)
                elif msg_type == "set_route_plan":
                    session.plan_viewers.setdefault(websocket, None)
                    variante = apply_set_route_plan(session, payload)
                    if variante is not None:
                        nonce = payload.get("nonce")
                        nonce = nonce if isinstance(nonce, str) and NONCE_RE.match(nonce) else None
                        push_to_plan_viewers(session, route_plan_message(session, variante, nonce))
                elif msg_type == "set_route_prefs":
                    session.plan_viewers.setdefault(websocket, None)
                    if apply_set_route_prefs(session, payload):
                        nonce = payload.get("nonce")
                        nonce = nonce if isinstance(nonce, str) and NONCE_RE.match(nonce) else None
                        push_to_plan_viewers(session, route_prefs_message(session, nonce))
                elif msg_type == "set_voice_device":
                    session.plan_viewers.setdefault(websocket, None)
                    voz = clean_voice_device(payload)
                    # Liberarla (sin device) solo la libera quien la tiene
                    if voz is None and session.voice_device is not None \
                            and session.voice_device.get("device") != payload.get("from"):
                        continue
                    session.voice_device = voz
                    push_to_plan_viewers(session, voice_device_message(session))
                elif msg_type == "set_currency":
                    cur = payload.get("currency")
                    session.viewer_currency = cur.upper() if is_valid_currency(cur) else None
                elif msg_type and msg_type.startswith("convoy_"):
                    reply = handle_convoy_message(session, websocket, msg_type, payload)
                    if reply is not None:
                        await _safe_send(websocket, json.dumps(reply))
            except Exception:
                logging.exception("viewer message failed")
    except WebSocketDisconnect:
        pass
    finally:
        if websocket in session.viewer_ws_list:
            session.viewer_ws_list.remove(websocket)
        device = session.plan_viewers.pop(websocket, None)
        if device is not None and session.voice_device and session.voice_device.get("device") == device \
                and device not in session.plan_viewers.values():
            asyncio.create_task(release_voice_device_later(session, device))
        outbox = session.viewer_outboxes.pop(websocket, None)
        if outbox is not None:
            outbox.close()
        session.last_seen = time.time()
        if websocket in session.obs_viewers:
            session.obs_viewers.discard(websocket)
            await broadcast_session_state(session)
        await notify_client_viewers(session)
