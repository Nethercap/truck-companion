"""Semaforos y pasos a nivel de los prefabs, para avisarlos en la ruta
(16-12-2026; TruckSim GPS 1.5.0 los avisa).

Cada prefab trae sus semaforos en prefabDescriptions (`semaphores`, en las
coordenadas del prefab, como los nodos y las navCurves): posicion, rumbo
(`rotation`, el del trafico que controla), `type` y `profile`. Un `type` de 2,
3 o 4 es un semaforo; 0 dice que mande el perfil (`def/world/
semaphore_profile*.sii`), que puede ser un semaforo, una barrera que baja
cuando algo se acerca (un tren, un tranvia, un barco que pasa por un puente
movil), la de un peaje, un surtidor o una frontera, o un modelo que no hace
nada. Los otros tipos (1, solo el modelo; 6 y 9, sin uso conocido) no avisan.

Los perfiles se reconocen por el nombre (`clase_por_nombre`) y la tabla
`semaforos_perfiles.PERFILES` guarda solo los que el nombre confunde. Un perfil
que no esta en ninguna (un mod nuevo) va por el nombre.

Donde se avisa:
- Semaforo: en la entrada del prefab. Una entrada (nodo con `inputLanes`) tiene
  semaforo si hay uno de rumbo parecido al de la entrada (`rotation` del nodo
  apunta hacia adentro del prefab), adelante y no muy al costado. En ATS el
  semaforo es el poste del otro lado del cruce (15 a 18 m al costado y unos
  40 m adelante); en ETS2 queda antes de cruzar. Con la distancia al carril no
  alcanzaba: el poste queda a 4 m o mas de toda navCurve.
- Paso a nivel: donde la ruta pasa junto a la barrera. La barrera esta
  atravesada a la calle (su rumbo no sirve) y al costado del carril.
"""
import math
import re

try:
    from .semaforos_perfiles import PERFILES
except ImportError:
    from semaforos_perfiles import PERFILES

# Lo que se avisa, como va en el -prefabs.bin (seccion TDSG).
SEMAFORO = 1
PASO_A_NIVEL = 2

TIPOS_DE_SEMAFORO = (2, 3, 4)
# Regla de la entrada: rumbo, cuanto adelante y cuanto al costado. Con esto, en
# los prefabs de ATS 1.62 y ETS2 1.62 tienen semaforo 1.353 y 1.542 entradas y
# quedan sin semaforo 48 y 71 de las de prefabs con semaforos (la entrada que
# dobla libre a la derecha, la calle que tiene prioridad en una T).
ENTRADA_RUMBO_GRADOS = 30.0
ENTRADA_ATRAS_M = 5.0
ENTRADA_ADELANTE_M = 90.0
ENTRADA_COSTADO_M = 22.0
# La barrera de un paso a nivel queda al borde de la calzada.
PASO_A_NIVEL_M = 9.0

_PUENTE = re.compile(r"(_br\d*$|ship|bridge)")
_TREN = re.compile(r"(crossing|cross_tram|lvl_cr|rail)")
_BARRERA = re.compile(r"(toll|gas|border|bar_|bd_|gate|weigh|park|br_g|barrier|train|customs|^bd)")


def clase_por_nombre(nombre: str) -> str:
    """Lo que dice el nombre de un perfil: "puente", "tren", "otro" o "luz"."""
    n = (nombre or "").lower()
    if _PUENTE.search(n):
        return "puente"
    if _TREN.search(n):
        return "tren"
    if _BARRERA.search(n):
        return "otro"
    return "luz"


def clase_de_perfil(nombre: str, juego: str) -> str:
    return PERFILES.get(juego, {}).get(nombre) or clase_por_nombre(nombre)


def clase_de_semaforo(sem, juego: str):
    """SEMAFORO, PASO_A_NIVEL o None."""
    tipo = sem.get("type") or 0
    if tipo:
        return SEMAFORO if tipo in TIPOS_DE_SEMAFORO else None
    perfil = sem.get("profile") or ""
    if not perfil:
        return None
    c = clase_de_perfil(perfil, juego)
    return SEMAFORO if c == "luz" else PASO_A_NIVEL if c == "tren" else None


def _angulo(a: float) -> float:
    return (a + math.pi) % (2 * math.pi) - math.pi


def senales_del_prefab(desc, juego: str):
    """(entradas con semaforo: set de indices de `nodes`, barreras de paso a
    nivel: [(x, y)]), en las coordenadas del prefab."""
    luces, barreras = [], []
    for s in desc.get("semaphores") or []:
        if "x" not in s or "y" not in s:
            continue
        c = clase_de_semaforo(s, juego)
        if c == SEMAFORO:
            luces.append(s)
        elif c == PASO_A_NIVEL:
            barreras.append((s["x"], s["y"]))
    entradas = set()
    if luces:
        tope = math.radians(ENTRADA_RUMBO_GRADOS)
        for i, n in enumerate(desc.get("nodes") or []):
            if not n.get("inputLanes"):
                continue
            h = n.get("rotation", 0.0)
            ch, sh = math.cos(h), math.sin(h)
            for s in luces:
                if abs(_angulo(s.get("rotation", 0.0) - h)) > tope:
                    continue
                dx, dy = s["x"] - n["x"], s["y"] - n["y"]
                u = dx * ch + dy * sh
                w = -dx * sh + dy * ch
                if -ENTRADA_ATRAS_M <= u <= ENTRADA_ADELANTE_M and abs(w) <= ENTRADA_COSTADO_M:
                    entradas.add(i)
                    break
    return entradas, barreras


def paso_a_nivel_en(puntos, barreras, tope_m: float = PASO_A_NIVEL_M):
    """Fraccion (0 a 1) del camino `puntos` donde pasa por la primera barrera a
    menos de `tope_m`, o None. Cada barrera mira el tramo mas cercano."""
    if len(puntos) < 2 or not barreras:
        return None
    largos = [math.dist(puntos[i], puntos[i + 1]) for i in range(len(puntos) - 1)]
    total = sum(largos)
    if total <= 0:
        return None
    mejor = None
    for bx, by in barreras:
        cerca, recorrido, acum = None, None, 0.0
        for i, largo in enumerate(largos):
            (ax, ay), (cx, cy) = puntos[i], puntos[i + 1]
            dx, dy = cx - ax, cy - ay
            t = 0.0 if largo == 0 else max(0.0, min(1.0, ((bx - ax) * dx + (by - ay) * dy) / (largo * largo)))
            d = math.hypot(bx - (ax + t * dx), by - (ay + t * dy))
            if cerca is None or d < cerca:
                cerca, recorrido = d, acum + t * largo
            acum += largo
        if cerca is not None and cerca <= tope_m and (mejor is None or recorrido < mejor):
            mejor = recorrido
    return None if mejor is None else mejor / total
