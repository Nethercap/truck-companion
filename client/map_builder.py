"""
"Build my map": arma en esta PC el mapa del juego con los mods activos, para
mapas que no estan en los servidores de Truck Dash (un mod de Sudamerica,
Alaska, una combinacion que no publicamos).

Usa el armador (builder/ del repo, GPL): parser, generator y tiles de
truckermudgeon/maps con nuestros parches, empaquetados con node.exe. Se baja
aparte la primera vez, de la misma release del cliente, y se verifica contra
SHA256SUMS. El grafo de rutas, las ciudades, los nombres de ruta y los POIs
salen de mapbuild/, el mismo codigo que arma las variantes de R2.

El resultado queda en %LOCALAPPDATA%\\TruckDash\\maps\\<juego>-<huella>\\ con
los nombres de archivo que la web espera de una variante ("local_ats",
"local_ets2"), y el servidor local lo sirve en /localmap/. Solo se usa si la
huella coincide con los mods activos ahora: cambiar de mods lo deja de lado.

Pide el juego cerrado (el parser llega a ~6-7 GB de memoria) y corre con
prioridad baja. Si el juego se abre a mitad de camino, el cliente lo corta
(start_map_build, en tray_client).
"""

import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import zipfile

import red

# Sube cuando cambia lo que se arma (formato, archivos): un mapa armado con
# otro formato no se usa y se ofrece armarlo de nuevo. Va por juego, para no
# pedir que se rearme un mapa al que no le cambia nada (el de ATS sigue en 2:
# su huella no cambia).
# 2: el armador lee los sectores de formatos viejos, antes se perdian.
# 3 (ETS2): las terminales de bus del DLC Coaches (BusStop) en los POIs, y los
# prefabs .ppd de la version 22 (mods viejos: Mapa BR Brasil 6.2 perdia unos 1.600,
# entre ellos puentes y cruces). Los dos despues de la 1.5.40, con el mismo numero.
# ATS sigue en 2: de la 22 solo se vio un .ppd de Reforma, y un mapa de ATS armado
# antes se rearma igual cuando cambian sus mods.
# 4 (ETS2): la textura de un icono .mat desde la raiz ("/material/..."): Mapa BR
# Brasil 6.2 perdia asi sus 75 empresas, todas las de destino (Discord 14-11). ATS
# sigue en 2: ningun mod de ATS visto escribe asi sus iconos, y con otro numero su
# mapa armado dejaria de usarse hasta rearmarlo.
MAP_FORMATS = {"ats": 2, "ets2": 4}


def map_format(game: str) -> int:
    return MAP_FORMATS.get(game, 2)
NODE_MEMORY_MB = 8192
# El limite de node sale de la RAM de la PC (node_memory_mb): lo de arriba como
# piso, NODE_RESERVA_GB para el sistema y un tope. Lo publicado se arma con 12 GB,
# que es lo que da una PC de 16. El tope es a ojo, 3 veces el limite de antes: no
# hay medido cuanto pide un perfil grande (uno de 273 mods no entro en 8 GB).
NODE_RESERVA_GB = 4
NODE_MEMORY_MAX_MB = 24576
# Memoria libre por debajo de la cual se avisa antes de arrancar: lo que pide un
# armado comun (el parser llega a ~7 GB con mapas grandes). Un perfil con muchos
# mods de mapa pide mas, pero no hay como saber cuanto antes de armarlo.
MIN_FREE_GB = 7.0
# Cada cuanto se mira, durante el armado, si se abrio el juego (es un tasklist).
GAME_WATCH_SECONDS = 5.0
BUILDER_ZIP = "TruckDash-MapBuilder-{version}.zip"
RELEASE_URL = "https://github.com/Nethercap/truck-companion/releases/download/v{version}/{name}"

PREFIX = {"ats": "usa", "ets2": "europe"}
LAYER = {"ats": "ats", "ets2": "ets2"}

_MODS_HEADER_RE = re.compile(r"\[mods\] Active (\d+) mods")
# Los juegos de hoy escriben "mounted to mod pool." (y "to base pool." los DLC).
# Los de antes (visto en ETS2 1.53.3, Discord 12-11: con 97 mods activos, entre
# ellos varios mapas, Setup no ofrecia armar nada) escriben "mounted." para todo,
# y en la linea siguiente el mod_package_manager dice que lo montado es un mod.
_MOUNT_RE = re.compile(r"\[fs\] device (?P<path>.+?) mounted"
                       r"(?: to mod pool\.|\.\r?\n[^\n]*\[mod_package_manager\] Mod )")


# ---------------------------------------------------------------- mods activos


def mounted_mod_paths(log_text: str) -> list | None:
    """Rutas de los mods del ULTIMO perfil cargado, en el orden en que el juego
    los monta (el ultimo pisa a los anteriores, igual que en el parser), o
    None si el log no tiene lista de mods. El juego escribe la ruta completa:
    no hace falta buscar en Workshop ni en la carpeta mod."""
    ultimo = None
    for m in _MODS_HEADER_RE.finditer(log_text):
        ultimo = m
    if ultimo is None:
        return None
    rutas = []
    for m in _MOUNT_RE.finditer(log_text, ultimo.end()):
        ruta = os.path.normpath(m.group("path").strip())
        if ruta not in rutas:
            rutas.append(ruta)
    return rutas


def _huella_de(ruta: str) -> str:
    """Tamano y fecha de un mod: si se actualiza, cambia. Una carpeta (mod de
    Workshop sin empaquetar) se mira por sus archivos de primer nivel y los de
    def/ y map/, que es lo que cambia cuando cambia el mapa."""
    try:
        if os.path.isfile(ruta):
            st = os.stat(ruta)
            return f"{st.st_size}:{int(st.st_mtime)}"
        partes = []
        for sub in ("", "def", "map"):
            carpeta = os.path.join(ruta, sub)
            if not os.path.isdir(carpeta):
                continue
            for nombre in sorted(os.listdir(carpeta)):
                p = os.path.join(carpeta, nombre)
                if os.path.isfile(p):
                    st = os.stat(p)
                    partes.append(f"{sub}/{nombre}:{st.st_size}:{int(st.st_mtime)}")
        return "|".join(partes)
    except OSError:
        return "?"


def fingerprint(game: str, game_dir: str, mod_paths: list) -> str:
    """Huella de juego + version + mods (en orden). Doce hex alcanzan para
    distinguir las combinaciones de una misma PC."""
    h = hashlib.sha1()
    h.update(f"{map_format(game)}|{game}|".encode())
    h.update(_huella_de(os.path.join(game_dir, "version.scs")).encode())
    for ruta in mod_paths:
        h.update(f"|{ruta.lower()}={_huella_de(ruta)}".encode())
    return h.hexdigest()[:12]


# ---------------------------------------------------------------- lugares


def data_dir() -> str:
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return os.path.join(base, "TruckDash")


def maps_dir() -> str:
    return os.path.join(data_dir(), "maps")


def variant_id(game: str) -> str:
    return f"local_{game}"


def built_map(game: str, fp: str) -> dict | None:
    """El manifest del mapa armado para esa huella, o None si no esta (o
    quedo a medias: el manifest se escribe al final)."""
    path = os.path.join(maps_dir(), f"{game}-{fp}", "manifest.json")
    try:
        with open(path, encoding="utf-8") as f:
            man = json.load(f)
    except (OSError, ValueError):
        return None
    if man.get("format") != map_format(game) or man.get("fingerprint") != fp:
        return None
    man["dir"] = os.path.dirname(path)
    return man


# Ajuste de Setup (settings.json): seguir con el ultimo mapa armado aunque cambien
# los mods, hasta armarlo otra vez. La huella cambia con cualquier mod (tamano y
# fecha de cada uno), y actualizar uno que no toca el mapa dejaba sin el mapa que
# tardo minutos en armarse (Discord 15-12, "Build my map fails").
KEEP_SETTING = "keep_local_map"


def latest_built_map(game: str) -> dict | None:
    """El ultimo mapa armado de ese juego (por "built"), para cualquier huella.
    Ni un armado a medias ni el resto de un rearmado (.part, .old), ni uno de
    otro formato (built_map)."""
    try:
        nombres = os.listdir(maps_dir())
    except OSError:
        return None
    ultimo = None
    for nombre in nombres:
        if not nombre.startswith(f"{game}-") or nombre.endswith((".part", ".old")):
            continue
        man = built_map(game, nombre[len(game) + 1:])
        if man and (ultimo is None or str(man.get("built", "")) > str(ultimo.get("built", ""))):
            ultimo = man
    return ultimo


def map_in_use(game: str, fp: str, keep: bool) -> dict | None:
    """El mapa armado para esa huella. Si no hay y la persona eligio seguir con
    el suyo (KEEP_SETTING), el ultimo que armo, con "otherMods" para que Setup
    diga que es de otros mods."""
    man = built_map(game, fp)
    if man or not keep:
        return man
    man = latest_built_map(game)
    if man:
        man["otherMods"] = True
    return man


def prune_old_maps(game: str, keep: str, max_keep: int = 2):
    """Cada mapa armado pesa ~100 MB: se quedan los ultimos de cada juego."""
    try:
        nombres = [n for n in os.listdir(maps_dir()) if n.startswith(f"{game}-")]
    except OSError:
        return
    # El mapa anterior de un rearmado que no se pudo borrar (_poner_en_su_lugar)
    # no cuenta: si no, dejaba afuera al mapa de otro perfil.
    for n in [n for n in nombres if n.endswith(".old")]:
        shutil.rmtree(os.path.join(maps_dir(), n), ignore_errors=True)
        nombres.remove(n)
    nombres.sort(key=lambda n: os.path.getmtime(os.path.join(maps_dir(), n)), reverse=True)
    for n in nombres[max_keep:]:
        if n != f"{game}-{keep}":
            shutil.rmtree(os.path.join(maps_dir(), n), ignore_errors=True)


def limpiar_armados_fallidos(game: str):
    """Lo de un armado que fallo tampoco se vuelve a usar, y sin esto queda en
    disco hasta el proximo armado bueno, o para siempre si la persona se rinde. Lo
    que necesita "Report a problem" es el build.log (failed_build_log), y queda."""
    try:
        nombres = os.listdir(maps_dir())
    except OSError:
        return
    for nombre in nombres:
        if nombre.startswith(f"{game}-") and nombre.endswith(".part"):
            try:
                _dejar_solo_el_log(os.path.join(maps_dir(), nombre))
            except OSError:
                pass


# ---------------------------------------------------------------- chequeos


def _estado_de_la_memoria():
    """GlobalMemoryStatusEx, o None fuera de Windows o si falla."""
    if sys.platform != "win32":
        return None
    import ctypes

    class MEMORYSTATUSEX(ctypes.Structure):
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]

    st = MEMORYSTATUSEX()
    st.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(st)):
        return None
    return st


def free_memory_gb() -> float | None:
    st = _estado_de_la_memoria()
    return st.ullAvailPhys / 1024 ** 3 if st else None


def total_memory_gb() -> float | None:
    st = _estado_de_la_memoria()
    return st.ullTotalPhys / 1024 ** 3 if st else None


def node_memory_mb(total_gb: float | None) -> int:
    """El limite de heap de node para el armador con esa RAM total, en MB. Con
    12 GB o menos, el de siempre: el juego cerrado deja lugar y si no hay, lo pone
    el archivo de paginacion. round porque Windows da 15,9 GB en una PC de 16."""
    if total_gb is None:
        return NODE_MEMORY_MB
    return max(NODE_MEMORY_MB, min(NODE_MEMORY_MAX_MB, (round(total_gb) - NODE_RESERVA_GB) * 1024))


def game_running() -> bool:
    """Si alguno de los dos juegos esta abierto (por el nombre del proceso)."""
    if sys.platform != "win32":
        return False
    try:
        salida = subprocess.run(["tasklist", "/FO", "CSV", "/NH"], capture_output=True, text=True,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=15).stdout.lower()
    except Exception:
        return False
    return '"eurotrucks2.exe"' in salida or '"amtrucks.exe"' in salida


# ---------------------------------------------------------------- armador


class BuildCancelled(Exception):
    pass


class BuildOutOfMemory(RuntimeError):
    """Un paso del armador se quedo sin memoria (LogCompacto.sin_memoria)."""


def builder_dir(version: str) -> str:
    return os.path.join(data_dir(), "map-builder", version)


def _builder_ok(carpeta: str) -> bool:
    return all(os.path.isfile(os.path.join(carpeta, "bin", f)) for f in ("parser.mjs", "generator.mjs", "tiles.mjs"))


def ensure_builder(version: str, progress=lambda texto: None) -> str:
    """Carpeta del armador, bajandolo si hace falta. TRUCKDASH_MAP_BUILDER
    apunta a uno ya armado (desarrollo: builder/build.sh)."""
    propio = os.environ.get("TRUCKDASH_MAP_BUILDER")
    if propio:
        if not _builder_ok(propio):
            raise RuntimeError(f"TRUCKDASH_MAP_BUILDER={propio} is not a map builder folder")
        return propio
    destino = builder_dir(version)
    if _builder_ok(destino) and os.path.isfile(os.path.join(destino, "node.exe")):
        return destino
    nombre = BUILDER_ZIP.format(version=version)
    progress("download")
    with red.abrir(RELEASE_URL.format(version=version, name="SHA256SUMS.txt"), timeout=30) as resp:
        sumas = resp.read().decode("utf-8", "replace")
    esperado = None
    for linea in sumas.splitlines():
        partes = linea.split()
        if len(partes) == 2 and partes[1].lstrip("*") == nombre:
            esperado = partes[0].lower()
    if not esperado:
        raise RuntimeError(f"{nombre} is not in this release's SHA256SUMS.txt")
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    zip_path = destino + ".zip.part"
    h = hashlib.sha256()
    with red.abrir(RELEASE_URL.format(version=version, name=nombre), timeout=60) as resp, open(zip_path, "wb") as f:
        while True:
            bloque = resp.read(1 << 20)
            if not bloque:
                break
            h.update(bloque)
            f.write(bloque)
    if h.hexdigest() != esperado:
        os.remove(zip_path)
        raise RuntimeError("The map builder download did not match its checksum")
    tmp = destino + ".part"
    shutil.rmtree(tmp, ignore_errors=True)
    with zipfile.ZipFile(zip_path) as z:
        z.extractall(tmp)
    os.remove(zip_path)
    # El zip trae una carpeta truckdash-map-builder/ adentro
    raiz = os.path.join(tmp, "truckdash-map-builder")
    shutil.rmtree(destino, ignore_errors=True)
    os.replace(raiz if os.path.isdir(raiz) else tmp, destino)
    shutil.rmtree(tmp, ignore_errors=True)
    if not _builder_ok(destino):
        raise RuntimeError("The map builder download is incomplete")
    return destino


def _node(builder: str) -> str:
    propio = os.path.join(builder, "node.exe")
    return propio if os.path.isfile(propio) else (shutil.which("node") or "node")


_ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
# Los simbolos de consola (el logger del parser), con los de reemplazo de una
# consola sin unicode
_VALIDANDO_RE = re.compile(r"[✖×] error validating (.+)")
_PARSEANDO_RE = re.compile(r"[✖×] error parsing (.+)")
# El arreglo de errores de chevrotain ("[ { NotAllInputParsedException: ...")
_EXCEPCION_RE = re.compile(r"[✖×] \[ \{ (.*)")
_SALTEA_RE = re.compile(r"[⚠‼] skipping (.*)")
_AVISO_RE = re.compile(r"[⚠‼] ")
_ERROR_RE = re.compile(r"[✖×] ")
# Lo que dice node al chocar con un tope fijo de V8, que no depende de la memoria:
# un string de 512 MB ("Invalid string length" al armarlo, ERR_STRING_TOO_LONG al
# leerlo de un archivo) o 16,7 millones de entradas en un Map o un Set.
_TOPE_DE_V8_RE = re.compile(r"Invalid string length|ERR_STRING_TOO_LONG|(?:Map|Set) maximum size exceeded")
_PILA_RE = re.compile(r"\s+at \S")
# Lo que dice node al quedarse sin memoria, con el heap al limite ("FATAL ERROR:
# Reached heap limit Allocation failed - JavaScript heap out of memory") o porque
# Windows no le da mas ("process out of memory", una ArrayBuffer que no entra)
_SIN_MEMORIA_RE = re.compile(r"heap out of memory|process out of memory|Fatal JavaScript out of memory"
                             r"|Array buffer allocation failed|ERR_MEMORY_ALLOCATION_FAILED|ENOMEM")
LOG_JSON_LINEAS = 20
LOG_BLOQUE_LINEAS = 200
# Las dos lineas del .sii que muestra el parser, mas las vacias de un CRLF
LOG_EXTRACTO_LINEAS = 4
LOG_EXTRACTO_CHARS = 100
# La ultima linea del build.log de un armado cancelado: despues de reiniciar
# el cliente, su .part no es un armado que fallo (failed_build_log)
LOG_CANCELADO = "Build cancelled."
# Con esto empieza la primera linea del build.log: la RAM y el limite usado
LOG_MEMORIA = "Memory: "


def _aviso_de(texto: str, ruta: str) -> bool:
    """Si la linea es el aviso de que se saltea ese archivo. Los de ferry lo
    nombran sin la carpeta ("skipping ferry connection calais_kobe.sii")."""
    m = _SALTEA_RE.match(texto)
    if not m:
        return False
    archivo = ruta.rsplit("/", 1)[-1]
    return any(t.rsplit("/", 1)[-1] == archivo for t in m.group(1).split(" - ", 1)[0].split())


class LogCompacto:
    """La salida del armador para el build.log. Por cada .sii que no valida,
    el parser escribe el archivo entero en JSON, los errores de AJV dos veces
    y, al saltearlo, la pila del aviso: unas 27 lineas. Con 922 en un perfil
    de 292 mods (#135, 28-10) el log pasaba las 25.000 lineas que guarda
    mclo.gs y el error que corto el armado quedaba afuera. Asi va sin colores,
    cada archivo salteado en una linea con el motivo y los avisos sin su pila.
    Un archivo que no valida y no se saltea (el que corta el armado) queda
    como antes, con el JSON recortado a LOG_JSON_LINEAS.

    Lo mismo con los que no se pueden parsear ("error parsing": las lineas
    del .sii y el error de chevrotain con su pila, unas 37 lineas). El
    build.log de #135 del 29-10 tenia 6.072 asi (archivos de ferry vacios de
    un mod, con una llave de mas): 205 mil lineas aun sin los de validar."""

    def __init__(self, escribir):
        self._escribir = escribir
        self._ruta = None
        self._bloque = []
        self._cierre = None
        self._lineas_json = 0
        self._json_de_mas = 0
        self._tras_aviso = False
        self._parseo = None
        self._excepcion = False
        self.sin_memoria = False

    def linea(self, texto: str):
        texto = _ANSI_RE.sub("", texto).rstrip("\r\n")
        if _SIN_MEMORIA_RE.search(texto):
            # Antes de mirar los bloques: adentro del JSON de un archivo que no
            # valida, esta linea se contaria entre las que se recortan
            self.sin_memoria = True
            if self._ruta is not None or self._parseo is not None:
                self._soltar()
            self._tras_aviso = False
            self._escribir(texto)
            return
        if self._ruta is not None and self._en_bloque(texto):
            return
        if self._parseo is not None and self._en_parseo(texto):
            return
        if self._tras_aviso:
            if not texto.strip() or _PILA_RE.match(texto):
                return
            self._tras_aviso = False
        m = _VALIDANDO_RE.match(texto)
        if m:
            self._ruta, self._bloque, self._cierre = m.group(1), [texto], None
            self._lineas_json = self._json_de_mas = 0
            return
        m = _PARSEANDO_RE.match(texto)
        if m:
            self._parseo, self._bloque, self._excepcion = m.group(1), [texto], False
            return
        self._escribir(texto)
        self._tras_aviso = bool(_AVISO_RE.match(texto))

    def cerrar(self):
        if self._ruta is not None or self._parseo is not None:
            self._soltar()

    def _en_parseo(self, texto: str) -> bool:
        """True si la linea es del bloque de "error parsing" abierto: primero
        las lineas del .sii (la primera con el simbolo, las otras sin nada),
        despues el error de chevrotain con sangria y al final el aviso de que
        se saltea. Lo que no encaja (la pila del throw que corta el armado)
        suelta el bloque entero."""
        if not self._excepcion:
            if _EXCEPCION_RE.match(texto):
                self._excepcion = True
                self._bloque.append(texto)
                return True
            if (len(self._bloque) <= LOG_EXTRACTO_LINEAS and not _VALIDANDO_RE.match(texto)
                    and not _PARSEANDO_RE.match(texto) and not _AVISO_RE.match(texto)):
                self._bloque.append(texto)
                return True
        elif texto[:1].isspace() and len(self._bloque) < LOG_BLOQUE_LINEAS:
            self._bloque.append(texto)
            return True
        elif _aviso_de(texto, self._parseo):
            self._escribir(self._aviso_parseo(texto.rstrip()))
            self._parseo = None
            self._bloque = []
            self._tras_aviso = True
            return True
        self._soltar()
        return False

    def _aviso_parseo(self, aviso: str) -> str:
        """El aviso con el motivo, la linea y como empieza en el .sii."""
        i = next(i for i, l in enumerate(self._bloque) if _EXCEPCION_RE.match(l))
        excepcion = self._bloque[i:]
        motivo = _EXCEPCION_RE.match(excepcion[0]).group(1).strip()
        # Los del lexer van en un objeto: { offset: .., message: '...' }
        mensaje = re.search(r"message: '(.*?)'", " ".join(excepcion))
        if mensaje and not re.match(r"\w+Exception:", motivo):
            motivo = mensaje.group(1)
        else:
            encontro = next((l.strip() for l in excepcion[1:] if l.strip().startswith("but found:")), None)
            if encontro and "but found" not in motivo:
                motivo += " ... " + encontro
        n = next((m.group(1) for m in map(re.compile(r"startLine: (\d+)").search, excepcion) if m), None)
        extracto = self._bloque[1][2:].strip() if i > 1 and _ERROR_RE.match(self._bloque[1]) else ""
        if len(extracto) > LOG_EXTRACTO_CHARS:
            extracto = extracto[:LOG_EXTRACTO_CHARS] + "..."
        donde = f"line {n}: {extracto}" if n and extracto else (f"line {n}" if n else extracto)
        return aviso + (" " if aviso.endswith(":") else "; ") + motivo + (f" ({donde})" if donde else "")

    def _en_bloque(self, texto: str) -> bool:
        """True si la linea es del bloque de "error validating" abierto."""
        if len(self._bloque) == 1 and self._lineas_json == 0 and texto in ("{", "["):
            self._cierre = "}" if texto == "{" else "]"
            self._bloque.append(texto)
            self._lineas_json = 1
            return True
        # Un archivo sin nada (los de ferry de #135): el JSON en una linea
        if len(self._bloque) == 1 and self._lineas_json == 0 and texto in ("{}", "[]"):
            self._bloque.append(texto)
            self._lineas_json = 1
            return True
        if self._cierre is not None:
            if texto == self._cierre:
                if self._json_de_mas:
                    self._bloque.append(f"  ... ({self._json_de_mas} more lines)")
                self._bloque.append(texto)
                self._cierre = None
            elif self._lineas_json < LOG_JSON_LINEAS:
                self._bloque.append(texto)
                self._lineas_json += 1
            else:
                self._json_de_mas += 1
            return True
        if _aviso_de(texto, self._ruta):
            motivo = next((l[2:] for l in self._bloque[1:] if _ERROR_RE.match(l)), "")
            compacta = texto.rstrip()
            if motivo:
                compacta += (" " if compacta.endswith(":") else "; ") + motivo
            self._escribir(compacta)
            self._ruta = None
            self._tras_aviso = True
            return True
        # Los errores de AJV: el texto y el objeto, de varias lineas con sangria
        de_ajv = _ERROR_RE.match(texto) or texto[:1].isspace()
        nuevo = _VALIDANDO_RE.match(texto) or _PARSEANDO_RE.match(texto)
        if de_ajv and not nuevo and len(self._bloque) < LOG_BLOQUE_LINEAS:
            self._bloque.append(texto)
            return True
        self._soltar()
        return False

    def _soltar(self):
        if self._cierre is not None and self._json_de_mas:
            self._bloque.append(f"  ... ({self._json_de_mas} more lines)")
        for l in self._bloque:
            self._escribir(l)
        self._ruta = None
        self._parseo = None
        self._bloque = []
        self._cierre = None


def _copiar_salida(salida, log, filtro: LogCompacto):
    for crudo in salida:
        texto = crudo.decode("utf-8", "replace")
        try:
            filtro.linea(texto)
        except Exception:
            # El filtro no puede frenar al armador: con el pipe lleno se cuelga
            log.write(texto)
    salida.close()


def _correr(cmd: list, log_path: str, cancel: threading.Event, env: dict):
    """Un paso del armador, con prioridad baja y sin ventana. Corta si se
    cancela. La salida va al log (el parser escribe mucho) por LogCompacto. Tira
    BuildOutOfMemory si fallo sin memoria y RuntimeError si fallo por otra cosa."""
    flags = 0
    if sys.platform == "win32":
        flags = subprocess.BELOW_NORMAL_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW
    with open(log_path, "a", encoding="utf-8", errors="replace") as log:
        log.write(f"\n$ {' '.join(cmd)}\n")
        log.flush()
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, creationflags=flags)
        filtro = LogCompacto(lambda linea: log.write(linea + "\n"))
        lector = threading.Thread(target=_copiar_salida, args=(proc.stdout, log, filtro), daemon=True)
        lector.start()
        while proc.poll() is None:
            if cancel.is_set():
                proc.kill()
                proc.wait()
                lector.join(5)
                log.write(f"{LOG_CANCELADO}\n")
                raise BuildCancelled()
            time.sleep(0.5)
        lector.join()
        filtro.cerrar()
    if proc.returncode != 0:
        detalle = f"(exit {proc.returncode}), see {log_path}"
        if filtro.sin_memoria:
            raise BuildOutOfMemory(f"{os.path.basename(cmd[1])} ran out of memory {detalle}")
        if any(_TOPE_DE_V8_RE.search(linea) for linea in _final_del_archivo(log_path, BUILD_LOG_LINEAS)):
            raise RuntimeError(f"{os.path.basename(cmd[1])}: this map is too big for the map builder, and more "
                               f"memory won't help. Try a profile with fewer map mods {detalle}")
        raise RuntimeError(f"{os.path.basename(cmd[1])} failed {detalle}")


def _linea_de_memoria(total_gb: float | None, libre_gb: float | None, limite_mb: int) -> str:
    def gb(valor):
        return "?" if valor is None else f"{valor:.1f}"
    return f"{LOG_MEMORIA}{gb(total_gb)} GB total, {gb(libre_gb)} GB free, builder limit {limite_mb} MB"


def write_mod_list(mod_paths: list, lista: str, log_path: str) -> str:
    """Los mods para el parser, uno por linea ("@lista" en su linea de
    comandos). Separados por coma se partia un mod con coma en el nombre
    ("FREE-TM DAF 2021 XF, XG & XG+ ...", #142), y con muchos la linea pasaria
    los 32 mil caracteres de Windows. Van tambien al log: es lo que manda la
    persona cuando falla."""
    with open(lista, "w", encoding="utf-8", newline="\n") as f:
        f.write("".join(f"{ruta}\n" for ruta in mod_paths))
    with open(log_path, "a", encoding="utf-8", errors="replace") as log:
        log.write(f"Mods ({len(mod_paths)}):\n" + "".join(f"  {ruta}\n" for ruta in mod_paths))
    return lista


STEPS = ("download", "parser", "generator", "tiles", "graph", "finish")

# Lo que la web acepta como token de logo (companyIconToken en pure.js).
_TOKEN_RE = re.compile(r"[a-z0-9_]{1,64}")


def copy_company_icons(parser_dir: str, prefijo: str, destino: str) -> int:
    """Los logos de las empresas del mapa, para que la web los muestre
    tambien con mods que no estan en R2 (alli solo estan los de las variantes
    publicadas). El parser los deja en icons/, entre cientos de iconos que no
    son empresas: se copian los "icon" de los POIs de empresa, que es el
    sprite de los tiles y el token del buscador (pois.py). Devuelve cuantos
    copio."""
    try:
        with open(os.path.join(parser_dir, f"{prefijo}-pois.json"), encoding="utf-8") as f:
            tokens = {p.get("icon") for p in json.load(f) if isinstance(p, dict) and p.get("type") == "company"}
    except (OSError, ValueError):
        return 0
    copiados = 0
    for token in sorted(t for t in tokens if isinstance(t, str) and _TOKEN_RE.fullmatch(t)):
        origen = os.path.join(parser_dir, "icons", f"{token}.png")
        if os.path.isfile(origen):
            os.makedirs(destino, exist_ok=True)
            shutil.copyfile(origen, os.path.join(destino, f"{token}.png"))
            copiados += 1
    return copiados


def _dejar_solo_el_log(carpeta: str):
    """De un armado cancelado quedan build.log (failed_build_log lo lee para
    saber que no fallo) y la lista de mods. Lo demas pesa GB y el proximo
    armado empieza de cero."""
    for nombre in os.listdir(carpeta):
        if nombre in ("build.log", "mods.txt"):
            continue
        ruta = os.path.join(carpeta, nombre)
        if os.path.isdir(ruta):
            shutil.rmtree(ruta, ignore_errors=True)
        else:
            try:
                os.remove(ruta)
            except OSError:
                pass


# Cuanto se insiste en cambiar el mapa por el nuevo: el servidor local abre los
# archivos del que esta en uso para cada pedido del tablero, y con uno abierto
# Windows no deja mover la carpeta.
REEMPLAZO_INTENTOS = 40
REEMPLAZO_ESPERA_S = 0.5


def _poner_en_su_lugar(tmp: str, final: str):
    """El armado terminado (tmp) pasa a ser el mapa (final). Si ya habia uno (se
    armo de nuevo con los mismos mods), se lo aparta entero y se borra recien con
    el nuevo en su lugar: borrarlo antes lo dejaba por la mitad si el tablero
    estaba leyendo un archivo, y el nuevo no entraba. Si no hay caso, vuelve el
    de antes y tira el error."""
    viejo = f"{final}.{time.time_ns()}.old"
    for intento in range(REEMPLAZO_INTENTOS):
        try:
            if os.path.isdir(final):
                os.replace(final, viejo)
            os.replace(tmp, final)
            break
        except OSError:
            if intento == REEMPLAZO_INTENTOS - 1:
                if os.path.isdir(viejo) and not os.path.isdir(final):
                    os.replace(viejo, final)
                raise
            time.sleep(REEMPLAZO_ESPERA_S)
    shutil.rmtree(viejo, ignore_errors=True)


def build_map(game: str, game_dir: str, mod_paths: list, client_version: str,
              progress=lambda paso: None, cancel: threading.Event | None = None,
              mod_names: list | None = None) -> dict:
    """Arma el mapa y devuelve su manifest. progress(paso) con un nombre de
    STEPS. Tira BuildCancelled si se cancela y RuntimeError si algo falla (el
    detalle queda en build.log de la carpeta a medias)."""
    from mapbuild import build_cities_json, build_route_graph, extract_road_names
    from mapbuild import pois as mapbuild_pois

    cancel = cancel or threading.Event()
    fp = fingerprint(game, game_dir, mod_paths)
    variante = variant_id(game)
    prefijo = PREFIX[game]
    final = os.path.join(maps_dir(), f"{game}-{fp}")
    tmp = final + ".part"
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(os.path.join(tmp, "parser"))
    os.makedirs(os.path.join(tmp, "vec"))
    os.makedirs(os.path.join(tmp, variante))
    os.makedirs(os.path.join(tmp, "vector"))
    log_path = os.path.join(tmp, "build.log")
    t0 = time.time()

    builder = ensure_builder(client_version, progress)
    node = _node(builder)
    total_gb = total_memory_gb()
    limite_mb = node_memory_mb(total_gb)
    with open(log_path, "a", encoding="utf-8") as log:
        log.write(_linea_de_memoria(total_gb, free_memory_gb(), limite_mb) + "\n")
    env = dict(os.environ)
    env["NODE_OPTIONS"] = f"--max-old-space-size={limite_mb}"
    env["TM_SECTORS_ONLY_MOD"] = "0"
    env["TM_NO_UK_HACK"] = "0"
    bin_ = os.path.join(builder, "bin")

    try:
        progress("parser")
        lista = write_mod_list(mod_paths, os.path.join(tmp, "mods.txt"), log_path)
        _correr([node, os.path.join(bin_, "parser.mjs"), game_dir, "@" + lista, os.path.join(tmp, "parser")],
                log_path, cancel, env)
        progress("generator")
        _correr([node, os.path.join(bin_, "generator.mjs"), "map", "-m", prefijo, "-i", os.path.join(tmp, "parser"),
                 "-o", os.path.join(tmp, "vec"), "-t", "geojson"], log_path, cancel, env)
        progress("tiles")
        _correr([node, os.path.join(bin_, "tiles.mjs"), os.path.join(tmp, "vec", f"{LAYER[game]}.geojson"), LAYER[game],
                 os.path.join(tmp, "vector", f"{variante}.pmtiles")], log_path, cancel, env)

        progress("graph")
        parser_dir = os.path.join(tmp, "parser")
        salida = os.path.join(tmp, variante)
        grafo_json = os.path.join(tmp, f"route-graph-{variante}.json")
        build_route_graph.main(["", parser_dir, prefijo, grafo_json])
        # -lanes.bin, -times.bin y -prefabs.bin: las flechas de carril, las
        # decimas de segundo y de que prefab es cada arista, por aristas de este v3
        for sufijo in (".bin", "-v3.bin", "-lanes.bin", "-times.bin", "-prefabs.bin"):
            os.replace(grafo_json[:-5] + sufijo, os.path.join(salida, f"route-graph-{variante}{sufijo}"))
        if cancel.is_set():
            with open(log_path, "a", encoding="utf-8") as log:
                log.write(f"{LOG_CANCELADO}\n")
            raise BuildCancelled()
    except BuildCancelled:
        _dejar_solo_el_log(tmp)
        raise
    build_cities_json.main(["", os.path.join(parser_dir, f"{prefijo}-cities.json"), os.path.join(salida, "Cities.json")])
    extract_road_names.main(["", os.path.join(parser_dir, f"{prefijo}-signs.json"), os.path.join(salida, "road-names.json")])
    pois = mapbuild_pois.build(parser_dir, prefijo)
    if pois is not None:
        mapbuild_pois.write(pois, os.path.join(tmp, f"pois-{variante}.json"))
    # Antes de borrar parser/: la web los pide a /localmap/<juego>/company-icons/
    logos = copy_company_icons(parser_dir, prefijo, os.path.join(tmp, "company-icons"))

    progress("finish")
    # Lo intermedio pesa GB: solo se quedan los archivos que sirve la web
    with open(os.path.join(parser_dir, f"{prefijo}-cities.json"), encoding="utf-8") as f:
        ciudades = len(json.load(f))
    for sobra in ("parser", "vec"):
        shutil.rmtree(os.path.join(tmp, sobra), ignore_errors=True)
    for sobra in (grafo_json,):
        if os.path.exists(sobra):
            os.remove(sobra)
    manifest = {
        "format": map_format(game), "game": game, "variant": variante, "fingerprint": fp,
        # Distinto en cada armado, aunque la huella (los mods) sea la misma: es
        # la version con que la web pide los archivos (local_maps_summary).
        "build": hashlib.sha1(f"{fp}|{time.time_ns()}".encode()).hexdigest()[:12],
        "built": time.strftime("%Y-%m-%dT%H:%M:%S"), "seconds": round(time.time() - t0),
        "cities": ciudades, "mods": mod_names or [os.path.basename(p) for p in mod_paths],
        # Sin el campo (mapas armados antes de la 1.5.32), la web usa los de R2.
        "companyIcons": logos,
        "clientVersion": client_version,
    }
    with open(os.path.join(tmp, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    _poner_en_su_lugar(tmp, final)
    prune_old_maps(game, fp)
    logging.info("Map built for %s (%s): %d cities in %d s", game, fp, ciudades, manifest["seconds"])
    manifest["dir"] = final
    return manifest


# ---------------------------------------------------------------- reportes

# Lo que "Report a problem" suma del build.log: las ultimas lineas, donde
# LogCompacto deja el error que corto el armado con su pila (21 en el de
# #142), cada una hasta BUILD_LOG_ANCHO caracteres.
BUILD_LOG_LINEAS = 40
BUILD_LOG_ANCHO = 300
# Un .part queda hasta el proximo armado bueno de ese juego: si es mas viejo,
# lo que se reporta ya es otra cosa.
BUILD_LOG_MAX_EDAD_S = 7 * 24 * 3600


def _final_del_archivo(ruta: str, n: int, max_bytes: int = 64 * 1024) -> list:
    """Las ultimas n lineas, sin las vacias del final. Lee solo el final: el
    build.log de un perfil con muchos mods pesa MB."""
    with open(ruta, "rb") as f:
        tam = f.seek(0, os.SEEK_END)
        f.seek(max(0, tam - max_bytes))
        lineas = f.read().decode("utf-8", "replace").splitlines()
    if tam > max_bytes:
        lineas = lineas[1:]  # la primera quedo cortada
    while lineas and not lineas[-1].strip():
        lineas.pop()
    return lineas[-n:]


def failed_build_log(armado: dict | None, ahora: float | None = None) -> str | None:
    """El build.log del ultimo "Build my map" si fallo, o None. "Report a
    problem" lo suma al issue: el truckdash.log solo dice "parser.mjs failed
    (exit 1)" y el motivo esta en el build.log (#142 y #157 pidieron una
    segunda vuelta para tenerlo).

    armado es state.map_build. Si hubo un armado en esta sesion, vale solo si
    termino con error, y es el de su .part escrito desde que arranco (si fallo
    la descarga del armador no hay: el error esta en el truckdash.log). Sin
    armado en esta sesion (se reinicio el cliente), el build.log mas nuevo de
    maps_dir() si es de un .part (el ultimo armado no termino), no se cancelo
    y tiene menos de BUILD_LOG_MAX_EDAD_S. Los mapas terminados guardan su
    build.log: uno bueno despues del .part gana."""
    carpeta = maps_dir()
    try:
        nombres = os.listdir(carpeta)
    except OSError:
        return None
    logs = []
    for nombre in nombres:
        ruta = os.path.join(carpeta, nombre, "build.log")
        try:
            logs.append((os.path.getmtime(ruta), nombre, ruta))
        except OSError:
            pass
    if armado is not None:
        if armado.get("step") != "error":
            return None
        desde = armado.get("started", 0) - 2  # la hora de un archivo en FAT va de a 2 s
        propios = [log for log in logs if log[1].startswith(f"{armado.get('game')}-")
                   and log[1].endswith(".part") and log[0] >= desde]
        return max(propios)[2] if propios else None
    if not logs:
        return None
    hora, nombre, ruta = max(logs)
    ahora = time.time() if ahora is None else ahora
    if not nombre.endswith(".part") or ahora - hora > BUILD_LOG_MAX_EDAD_S:
        return None
    try:
        if _final_del_archivo(ruta, 1) == [LOG_CANCELADO]:
            return None
    except OSError:
        return None
    return ruta


def build_log_tail(ruta: str, lineas: int = BUILD_LOG_LINEAS, ancho: int = BUILD_LOG_ANCHO) -> str:
    """Las ultimas lineas del build.log para el reporte, cada una hasta ancho
    caracteres (la del comando o el aviso de un mod pueden ser largas). Vacio
    si no se puede leer. Al final la linea de la memoria, que es la primera del
    log: arriba la sacaria issue_url, que recorta de arriba."""
    try:
        final = _final_del_archivo(ruta, lineas)
        with open(ruta, encoding="utf-8", errors="replace") as f:
            primera = f.readline(ancho).strip()
    except OSError:
        return ""
    if primera.startswith(LOG_MEMORIA) and primera not in final:
        final.append(primera)
    return "\n".join(linea if len(linea) <= ancho else linea[:ancho] + "..." for linea in final)
