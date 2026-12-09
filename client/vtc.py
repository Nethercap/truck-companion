"""La empresa virtual (VTC) de la cuenta, desde el cliente.

El modo (los trabajos cuentan para la empresa, o son personales) vive en la API:
vale en todas las PCs de la persona y se cambia tambien desde la web. Aca se lee
para mostrarlo en la bandeja, en Setup y en el tablero, y se cambia con el token
del cliente (`PATCH /vtc/me`, que alcanza al viaje que este abierto).

Como en account.py, nada de esto levanta ni bloquea: sin cuenta, sin empresa, con
las VTC apagadas o sin internet, el cliente anda igual y no muestra nada. Que la
API no conteste no es dejar la empresa: queda lo ultimo que se supo.

Con la misma lectura llega el pase del mapa en vivo de la empresa (vtc_pase.py de
la API, 12 minutos): el cliente se lo pasa al relay, que asi sabe de que empresa
es esta sesion. Solo manejando para la empresa (`pase_para_relay`): en personal no
sale en ningun mapa.

Y el proximo evento de la empresa (`next_event`, vtc_eventos.para_el_miembro de la
API): viaja al tablero adentro de la empresa (cuenta regresiva, "ir al punto de
encuentro") y el cliente avisa en Windows un rato antes (`para_avisar`).
"""

import datetime as dt
import logging
import math
import re
import threading
import time

import account

MODOS = ("vtc", "personal")
# Cada cuanto se vuelve a preguntar: el modo se pudo cambiar en la web o en otra
# PC. Con el juego en vivo mas seguido, que es cuando importa.
CADA_S_EN_VIVO = 300
CADA_S = 900
# Un pedido a mano (se abrio Setup, se tomo un trabajo) no repite uno recien hecho.
MINIMO_S = 20

_TAG = re.compile(r"[A-Za-z0-9]{1,8}")
_COLOR = re.compile(r"#[0-9a-fA-F]{6}")
NOMBRE_MAX = 40

SIN_DATO = object()  # la API no contesto, o contesto algo que no se entiende
PASE_MAX = 4096

# El evento: los mismos topes que la API (vtc_eventos.py).
_ID = re.compile(r"[0-9a-fA-F-]{8,40}")
_TOKEN = re.compile(r"[a-z0-9_]{1,40}")
_CODIGO = re.compile(r"[A-Z]{6}")
JUEGOS = ("ets2", "ats")
TITULO_MAX = 80
LUGAR_MAX = 60
SERVIDOR_MAX = 40
COORD_MAX = 10_000_000
# El aviso de Windows: cuanto antes del evento, y cada cuanto se mira la hora.
AVISO_ANTES_S = 30 * 60
AVISOS_CADA_S = 30
AVISO_MAX = 250  # el globo de Windows corta en 256


def de_la_api(datos) -> dict | None:
    """{"tag", "name", "color", "mode"} de la respuesta de /vtc/me, o None si
    no hay empresa (o las VTC estan apagadas para esta cuenta)."""
    if not isinstance(datos, dict) or datos.get("enabled") is not True:
        return None
    empresa, miembro = datos.get("vtc"), datos.get("member")
    if not isinstance(empresa, dict) or not isinstance(miembro, dict):
        return None
    tag, modo = empresa.get("tag"), miembro.get("mode")
    if not isinstance(tag, str) or not _TAG.fullmatch(tag) or modo not in MODOS:
        return None
    nombre, color = empresa.get("name"), empresa.get("color")
    d = {"tag": tag,
         "name": " ".join(nombre.split())[:NOMBRE_MAX] if isinstance(nombre, str) else "",
         "color": color if isinstance(color, str) and _COLOR.fullmatch(color) else None,
         "mode": modo}
    # Solo si hay: un tablero viejo no lo mira, y sin evento queda igual que antes.
    evento = evento_de_la_api(datos.get("next_event"))
    if evento:
        d["event"] = evento
    return d


def _texto(valor, largo: int) -> str:
    return " ".join(valor.split())[:largo] if isinstance(valor, str) else ""


def _fecha(valor) -> dt.datetime | None:
    """Una fecha ISO con zona, como las manda la API (iso_utc)."""
    if not isinstance(valor, str) or len(valor) > 40:
        return None
    try:
        fecha = dt.datetime.fromisoformat(valor.replace("Z", "+00:00"))
    except ValueError:
        return None
    return fecha if fecha.tzinfo else None


def _iso(fecha: dt.datetime) -> str:
    return fecha.astimezone(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _lugar(raw) -> dict | None:
    """El encuentro o el destino: el token de la ciudad, los nombres y, si
    vinieron, las coordenadas del mundo del juego (para la ruta del tablero)."""
    if not isinstance(raw, dict) or not isinstance(raw.get("city"), str) or not _TOKEN.fullmatch(raw["city"]):
        return None
    empresa = raw.get("company")
    empresa = empresa if isinstance(empresa, str) and _TOKEN.fullmatch(empresa) else None
    x, z = raw.get("x"), raw.get("z")
    hay = all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and abs(v) <= COORD_MAX
              for v in (x, z))
    return {"city": raw["city"], "city_name": _texto(raw.get("city_name"), LUGAR_MAX) or raw["city"],
            "company": empresa,
            "company_name": (_texto(raw.get("company_name"), LUGAR_MAX) or None) if empresa else None,
            "x": float(x) if hay else None, "z": float(z) if hay else None}


def evento_de_la_api(raw) -> dict | None:
    """El proximo evento de la empresa (`next_event` de /vtc/me), o None si no
    hay o no se entiende. Uno contestado con "no" no llega; si llegara, tampoco."""
    if not isinstance(raw, dict) or raw.get("answer") == "no":
        return None
    ident, juego, titulo = raw.get("id"), raw.get("game"), _texto(raw.get("title"), TITULO_MAX)
    inicio, fin = _fecha(raw.get("starts_at")), _fecha(raw.get("ends_at"))
    desde, hasta = _lugar(raw.get("meetup")), _lugar(raw.get("dest"))
    if (not isinstance(ident, str) or not _ID.fullmatch(ident) or juego not in JUEGOS or not titulo
            or not inicio or not fin or fin <= inicio or not desde or not hasta):
        return None
    variante, codigo = raw.get("map_variant"), raw.get("convoy_code")
    ventana = raw.get("attendance_window") if isinstance(raw.get("attendance_window"), dict) else {}

    def minutos(valor, si_no):
        return valor if isinstance(valor, int) and not isinstance(valor, bool) and 0 <= valor <= 600 else si_no
    return {
        "id": ident, "title": titulo, "game": juego,
        "map_variant": variante if isinstance(variante, str) and _TOKEN.fullmatch(variante) else None,
        "place": "tmp" if raw.get("place") == "tmp" else "convoy",
        "server": _texto(raw.get("server"), SERVIDOR_MAX) or None,
        "starts_at": _iso(inicio), "ends_at": _iso(fin),
        "meetup": desde, "dest": hasta,
        "convoy_code": codigo if isinstance(codigo, str) and _CODIGO.fullmatch(codigo) else None,
        "answer": raw.get("answer") if raw.get("answer") in ("going", "maybe") else None,
        "attendance_window": {"before_min": minutos(ventana.get("before_min"), 60),
                              "after_min": minutos(ventana.get("after_min"), 90)},
    }


def para_avisar(empresa, ahora: dt.datetime, avisados) -> dict | None:
    """El evento a avisar en Windows: uno por evento, cuando faltan
    AVISO_ANTES_S o menos (abierto el cliente a 10 minutos, avisa igual)."""
    evento = (empresa or {}).get("event")
    if not evento or evento["id"] in avisados:
        return None
    falta = (_fecha(evento["starts_at"]) - ahora).total_seconds()
    return evento if 0 < falta <= AVISO_ANTES_S else None


def texto_del_aviso(empresa: dict, evento: dict, ahora: dt.datetime, T) -> str:
    minutos = max(1, round((_fecha(evento["starts_at"]) - ahora).total_seconds() / 60))
    m = evento["meetup"]
    lugar = f'{m["city_name"]} ({m["company_name"]})' if m.get("company_name") else m["city_name"]
    texto = T("notify_vtc_event", vtc=f'[{empresa["tag"]}]', title=evento["title"], minutes=minutos, place=lugar)
    return texto if len(texto) <= AVISO_MAX else texto[:AVISO_MAX - 1] + "\u2026"


def pase_de_la_api(datos) -> str | None:
    """El pase del mapa en vivo de la respuesta de /vtc/me?live_pass=1, si vino."""
    vivo = datos.get("live_pass") if isinstance(datos, dict) else None
    pase = vivo.get("pass") if isinstance(vivo, dict) else None
    return pase if isinstance(pase, str) and 0 < len(pase) <= PASE_MAX and pase.count(".") == 1 else None


def traer_con_pase(token: str, settings: dict):
    """(la empresa de ese token o None si no tiene, el pase o None), o
    (SIN_DATO, None)."""
    codigo, datos = account._pedir(account.base_api(settings) + "/vtc/me?live_pass=1", token=token)
    if codigo == 200:
        empresa = de_la_api(datos)
        return empresa, pase_de_la_api(datos) if empresa else None
    # 401: el token ya no vale. 403 y 404: una API sin VTC, o apagada.
    return (None, None) if codigo in (401, 403, 404) else (SIN_DATO, None)


def traer(token: str, settings: dict):
    """La empresa de ese token, None si no tiene, o SIN_DATO."""
    return traer_con_pase(token, settings)[0]


def poner(token: str, modo: str, settings: dict) -> int:
    """El codigo de la API al cambiar el modo (0 sin red)."""
    codigo, datos = account._pedir(account.base_api(settings) + "/vtc/me", {"mode": modo},
                                   token=token, metodo="PATCH")
    # Un 200 que no dice el modo pedido no lo cambio.
    return codigo if codigo != 200 or datos.get("mode") == modo else 500


class Vtc:
    """Lo que se sabe de la empresa, para los hilos que lo miran (la bandeja,
    Setup y el bucle que le habla al tablero)."""

    def __init__(self, leer_settings, prendida=lambda: True, al_cambiar=None, ahora=time.monotonic):
        self._settings = leer_settings
        self._prendida = prendida
        self._al_cambiar = al_cambiar
        self._ahora = ahora
        self.actual: dict | None = None
        self.pase: str | None = None  # el del mapa en vivo, ver pase_para_relay
        self._rev = 0  # sube con cada cambio de modo hecho aca
        self._candado = threading.Lock()   # actual y _rev
        self._cambiando = threading.Lock()  # un cambio de modo por vez
        self._ya = threading.Event()
        self._pedida_at = None
        self._avisados: set[str] = set()  # eventos ya avisados en Windows

    def refrescar(self) -> None:
        settings = self._settings()
        token = account.token_guardado(settings)
        rev = self._rev
        self._pedida_at = self._ahora()
        nueva, pase = traer_con_pase(token, settings) if token and self._prendida() else (None, None)
        with self._candado:
            # Se cambio el modo mientras la respuesta viajaba: es la de antes.
            if nueva is SIN_DATO or rev != self._rev:
                return
            antes, self.actual, self.pase = self.actual, nueva, pase
        self._avisar(antes, nueva)

    def pase_para_relay(self) -> str | None:
        """El pase que va al relay: solo manejando para la empresa. En personal
        la empresa no ve nada, ni que se esta manejando (el relay tambien lo
        mira en el pase, pero asi pasar a personal vale en el acto)."""
        with self._candado:
            return self.pase if self.actual and self.actual["mode"] == "vtc" else None

    def poner_modo(self, modo: str) -> bool:
        """Cambia el modo en la API. Tarda lo que tarde la red: se llama desde
        un hilo. False si no se pudo."""
        if modo not in MODOS:
            return False
        with self._cambiando:
            antes = self.actual
            settings = self._settings()
            token = account.token_guardado(settings)
            if antes is None or not token or not self._prendida():
                return False
            codigo = poner(token, modo, settings)
            if codigo != 200:
                logging.warning("VTC: no se pudo pasar a %s (%s)", modo, codigo or "sin red")
                # Ya no es miembro, o el cambio llego y la respuesta no.
                self.despertar(forzar=True)
                return False
            with self._candado:
                self._rev += 1
                nueva = {**antes, "mode": modo}
                self.actual = nueva
        self._avisar(antes, nueva)
        # El pase dice el modo de antes: uno nuevo.
        self.despertar(forzar=True)
        return True

    def despertar(self, forzar: bool = False) -> None:
        """Que vigilar() pregunte ahora, salvo que lo haya hecho recien."""
        if forzar or self._pedida_at is None or self._ahora() - self._pedida_at >= MINIMO_S:
            self._ya.set()

    def vigilar(self, en_vivo=lambda: False) -> None:
        """El hilo que la mantiene al dia. No vuelve."""
        while True:
            try:
                self.refrescar()
            except Exception:
                logging.exception("Fallo mirando la VTC")
            self._ya.wait(CADA_S_EN_VIVO if en_vivo() else CADA_S)
            self._ya.clear()

    def revisar_avisos(self, avisar, ahora: dt.datetime) -> bool:
        """Avisa el evento que toca (para_avisar), una vez. True si aviso."""
        with self._candado:
            empresa = self.actual
        evento = para_avisar(empresa, ahora, self._avisados)
        if not evento:
            return False
        self._avisados.add(evento["id"])
        avisar(empresa, evento, ahora)
        return True

    def vigilar_avisos(self, avisar, ahora=lambda: dt.datetime.now(dt.timezone.utc)) -> None:
        """El hilo del aviso de Windows de los eventos: mira la hora cada
        AVISOS_CADA_S (la empresa se lee cada 5 o 15 minutos). No vuelve."""
        while True:
            try:
                self.revisar_avisos(avisar, ahora())
            except Exception:
                logging.exception("Fallo avisando un evento de la VTC")
            time.sleep(AVISOS_CADA_S)

    def _avisar(self, antes, nueva) -> None:
        if antes == nueva:
            return
        logging.info("VTC: %s", f"[{nueva['tag']}], modo {nueva['mode']}" if nueva else "ninguna")
        if self._al_cambiar:
            try:
                self._al_cambiar()
            except Exception:
                logging.exception("Fallo avisando el cambio de VTC")
