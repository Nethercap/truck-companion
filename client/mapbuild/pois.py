"""POIs de un mapa a partir de la salida del parser de truckermudgeon/maps:
estaciones de servicio, areas de descanso, talleres, garages, concesionarias,
basculas, estacionamientos para auto, el Atlas del Road Trip y las empresas
(con token + ciudad, para ubicar el punto exacto de carga/descarga de un
trabajo a partir de compSrcId/citySrcId de la telemetria).

Lo usan tools/build_pois.py (las variantes de R2) y el mapa armado en la PC.

Formato compacto (coordenadas de juego, redondeadas al metro):
  {
    "facilities": [[x, z, "g"], ...],          # g gas, p parking/rest, s service,
                                              # r garage, d dealer, w weigh station,
                                              # c estacionamiento para auto (ATS),
                                              # f surtidores solo para auto (ATS)
    "companies":  [[x, z, "token", "Label", "city_token"(, ix, iz)], ...],
                                              # x, z: centro de los muelles;
                                              # ix, iz: el icono (la entrada),
                                              # solo si es otro punto
    "cities":     {"city_token": "City Name", ...},
    "countries":  {"city_token": "country_token", ...},  # estado/pais del juego
                                              # ("wyoming"): la web lo muestra
                                              # en las ciudades repetidas
    "atlas":      [[x, z, "t", "Name"], ...],   # solo ATS: t tourist board,
                                              # o point of interest (Road Trip)
    "viewpoints": {"id": [x, z, "Name"], ...},  # solo ETS2: los miradores por
                                              # el id del album del juego, el
                                              # de las paradas de un trabajo
                                              # de turismo (DLC Coaches)
    "busStations": {"city_token": [x, z], ...},  # solo ETS2: la terminal de
                                              # las lineas de bus de cada
                                              # ciudad (DLC Coaches); una
                                              # parada armada sobre una calle
                                              # va [x, z, xc, zc], con el
                                              # punto de su calle al lado
    "busTouristStops": {"city_token": [x, z], ...},  # y donde suben los de
                                              # un viaje de turismo, si la
                                              # ciudad tiene uno aparte
    "ferries":    [[ax, az, bx, bz, km], ...],  # solo ETS2: cada ferry o tren
                                              # con sus dos terminales y su
                                              # largo en los datos del juego
    "areas":      [[x, z, ancho, alto], ...]  # areas de ciudad (esquina de
                                              # arriba a la izquierda): adentro
                                              # el juego va a escala 1:3
  }
"""

import json
import math
import os
import re

FACILITY_CODES = {
    "gas_ico": "g",
    "parking_ico": "p",
    "service_ico": "s",
    "garage_large_ico": "r",
    "dealer_ico": "d",
    # Dos tokens para lo mismo, y el juego les dibuja el MISMO icono: en ETS2
    # hay 17 weigh_station_ico y 34 weigh_ico, y solo 4 de los segundos estan
    # cerca de uno de los primeros. Con uno solo en la lista, dos tercios de
    # las basculas no aparecian ni en el mapa ni en la busqueda.
    "weigh_station_ico": "w",
    "weigh_ico": "w",
}

# Nombres del Atlas (clave del locale -> texto en ingles), sacados del
# locale.scs de ATS por build_atlas_names.py del taller. Viaja con el cliente
# para que el mapa armado en la PC tambien tenga los nombres.
ATLAS_NAMES_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "atlas-names-ats.json")
ATLAS_KEY = re.compile(r"(tb|poi)_[a-z]{2}\d+(_\d+)?")

# Miradores de ETS2: id del album del juego -> uid del cutscene y clave del
# nombre (tools/build_viewpoints_ets2.py, desde def.scs). Un trabajo de
# turismo del DLC Coaches manda sus paradas en miradores con ese id
# ("pocviitasaar"), sin posicion. Viaja con el cliente como el de arriba.
VIEWPOINTS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "viewpoints-ets2.json")
VIEWPOINT_NAME_KEY = re.compile(r"@@\w+@@")

# Surtidores solo para auto (ATS 1.61): los techos de surtidores para auto
# (prefab/gas/us_gas_<marca>_car_<N>rows...) tienen surtidor desde el Road
# Trip, y en camion no se entra. El juego no los muestra en su mapa yendo en
# camion; Truck Dash si, y en Spearfish mandaba a un camion a una estacion
# donde no podia cargar (Discord, 12-10). Las paradas de camiones tienen los
# dos techos, cada uno con su prefab: el de camion es "_truck_<N>rows".
# Solo en ATS: en ETS2 no se maneja auto.
CAR_FUEL_PREFAB = re.compile(r"_car_\d+rows")


def facility_code(p, prefix):
    """El codigo de un POI de servicio del parser (ver FACILITY_CODES), o None."""
    code = FACILITY_CODES.get(p.get("icon"))
    if code == "g" and prefix == "usa" and CAR_FUEL_PREFAB.search(p.get("prefabPath") or ""):
        return "f"
    return code


# Plazas para auto (ATS 1.61): triggers "parking_car", una por lugar de
# estacionar. Se agrupan en lugares (~150 m) y se guarda el centro de cada
# uno. Los "hud_parking" son los de camion, que ya vienen como parking_ico.
CAR_PARKING_RADIUS_M = 150

# Ciudades que tienen empresas pero no salen en <prefijo>-cities.json del
# parser (pasa con algunas de C2C, Rusia de ETS2 y ProMods/Roextended): sin
# nombre, buscar la ciudad no daba nada ("can't find the city", Discord
# 10-10). Las que no estan aca toman el token con mayusculas.
CITY_NAMES_EXTRA = {
    "gulfport": "Gulfport", "meridian": "Meridian",
    "kirishi": "Kirishi", "v_novgorod": "Veliky Novgorod", "volkhov": "Volkhov",
    "longyearbyem": "Longyearbyen", "strzelcekraj": "Strzelce Krajeńskie",
    "alakurtti_rm": "Alakurtti", "kandalrm": "Kandalaksha", "kola_rm": "Kola", "murmansk_rm": "Murmansk",
    "cernihiv": "Chernihiv", "rivnne": "Rivne", "ribnita": "Rîbnița",
    # ProMods 2.85: ciudades de def/city sin area en el mapa, con empresas
    # desde que se extraen sus iconos (03-12-2026); nombres de sus .sui
    "busko": "Busko-Zdrój", "czluchow": "Człuchów", "dziwnowek": "Dziwnówek", "ilza": "Iłża",
    "miedzyzdroje": "Międzyzdroje", "piatnica": "Piątnica",
    "svalsateast": "Svalbard Eastern Satellite station", "svalsatwest": "Svalbard Western Satellite station",
    # ProMods Canada 1.71: lo mismo desde sus iconos (05-12-2026), de def/city/bc/whistler.sui
    "whistler_bc": "Whistler",
    # ProMods 2.84 (combinaciones con RusMap y Roextended, 08-12-2026), de def/city/ilowa.sui
    "ilowa": "Iłowa",
}


def _cargar(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_atlas_names():
    try:
        return _cargar(ATLAS_NAMES_PATH)
    except OSError:
        return {}


def car_parking(parser_dir, prefix):
    path = os.path.join(parser_dir, f"{prefix}-triggers.json")
    if not os.path.exists(path):
        return []
    grupos = []  # [suma_x, suma_z, n]
    for t in _cargar(path):
        if not any(a and a[0] == "parking_car" for a in t.get("actions") or []):
            continue
        for g in grupos:
            if abs(g[0] / g[2] - t["x"]) < CAR_PARKING_RADIUS_M and abs(g[1] / g[2] - t["y"]) < CAR_PARKING_RADIUS_M:
                g[0] += t["x"]; g[1] += t["y"]; g[2] += 1
                break
        else:
            grupos.append([t["x"], t["y"], 1])
    return [[round(gx / n), round(gz / n), "c"] for gx, gz, n in grupos]


def atlas_items(parser_dir, prefix, names=None):
    """Tourist Boards y Points of Interest del Atlas (Road Trip de ATS). El
    parser los saca como cutscenes: la accion "rt_tb" o "rt_poi" dice que son
    y el ultimo tag es la clave del nombre ("tb_ca1", "poi_ca1_01")."""
    path = os.path.join(parser_dir, f"{prefix}-cutscenes.json")
    if not os.path.exists(path):
        return []
    names = load_atlas_names() if names is None else names
    out = []
    for c in _cargar(path):
        params = c.get("actionStringParams") or []
        kind = "t" if "rt_tb" in params else "o" if "rt_poi" in params else None
        if not kind or not c.get("tags"):
            continue
        key = c["tags"][-1]
        # Solo las claves del Atlas de SCS: un mod de ETS2 usa la misma accion
        # con otra clave ("poi_tag_sw01") y no es un lugar del Atlas.
        if not ATLAS_KEY.fullmatch(key):
            continue
        out.append([round(c["x"]), round(c["y"]), kind, names.get(key, key)])
    # Los tourist boards primero: son los destinos del Atlas
    out.sort(key=lambda a: (a[2] != "t", a[3]))
    return out


def load_viewpoint_table():
    try:
        return _cargar(VIEWPOINTS_PATH)
    except OSError:
        return {}


def viewpoints(parser_dir, prefix, labels=None, table=None):
    """{id: [x, z, "Nombre"]}: los miradores del album del juego que estan en
    este mapa, por el id con que el juego manda una parada de bus. El
    cutscene se busca por su uid y, si no esta (un mod rehizo el sector: 42 de
    137 en ProMods), por la clave del nombre en su accion (ui_value). El
    nombre es el del POI en ese lugar (labels: {(x, z): nombre}); la web
    muestra el que manda el juego, en el idioma de quien juega."""
    if prefix != "europe":
        return {}
    path = os.path.join(parser_dir, f"{prefix}-cutscenes.json")
    if not os.path.exists(path):
        return {}
    table = load_viewpoint_table() if table is None else table
    labels = labels or {}
    por_uid, por_clave = {}, {}
    for c in _cargar(path):
        if c.get("uid"):
            por_uid[c["uid"]] = c
        for param in c.get("actionStringParams") or []:
            for clave in VIEWPOINT_NAME_KEY.findall(param):
                por_clave.setdefault(clave, c)
    out = {}
    for ident, item in sorted(table.items()):
        c = next((por_uid[u] for u in item.get("uids") or [] if u in por_uid), None) \
            or por_clave.get(item.get("key"))
        if c:
            x, z = round(c["x"]), round(c["y"])
            out[ident] = [x, z, labels.get((x, z)) or ident]
    return out


# Una parada de bus armada a mano en el mapa (sin prefab de terminal) tiene al
# lado la escena donde suben los pasajeros: un cutscene con el tag "bus_stop"
# a 15-25 m del BusStop. Las terminales de prefab no tienen ninguno a menos
# de 100 m (la escena va adentro del prefab).
BUS_STOP_SCENE_M = 60


def _objetos_por_uid(path, uids):
    """{uid: objeto} de los objetos de una lista grande del parser (nodes,
    roads: objetos sin otros objetos adentro) cuyo uid esta en uids, sin
    cargarla entera: europe-nodes.json pesa 267 MB y json.load lo vuelve
    varios GB. Se busca cada "uid" en el texto y se lee solo su objeto (de la
    llave de antes a la de despues). {} si falta el archivo."""
    out = {}
    if not uids:
        return out
    try:
        with open(path, "rb") as f:
            texto = f.read()
    except OSError:
        return out
    for m in re.finditer(rb'"uid"\s*:\s*"([^"]+)"', texto):
        uid = m.group(1).decode("utf-8", "replace")
        if uid not in uids or uid in out:
            continue
        a, b = texto.rfind(b"{", 0, m.start()), texto.find(b"}", m.end())
        try:
            out[uid] = json.loads(texto[a:b + 1])
        except ValueError:
            continue
        if len(out) == len(uids):
            break
    return out


def _punto_de_la_calle(x, z, na, nb, pasos=24):
    """El punto de un road mas cerca de (x, z). El road es la curva Hermite
    entre sus dos nodos con la rotacion de cada uno como tangente, la misma
    que dibujan el juego y build_route_graph (hermite_mid_points)."""
    (x0, z0, ra), (x1, z1, rb) = na, nb
    dist = math.hypot(x1 - x0, z1 - z0)
    m0 = (math.cos(ra) * dist, math.sin(ra) * dist)
    m1 = (math.cos(rb) * dist, math.sin(rb) * dist)
    linea = []
    for i in range(pasos + 1):
        t = i / pasos
        t2, t3 = t * t, t * t * t
        h00, h10, h01, h11 = 2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2
        linea.append((x0 * h00 + m0[0] * h10 + x1 * h01 + m1[0] * h11,
                      z0 * h00 + m0[1] * h10 + z1 * h01 + m1[1] * h11))
    mejor, mejor_d = linea[0], math.inf
    for (ax, az), (bx, bz) in zip(linea, linea[1:]):
        dx, dz = bx - ax, bz - az
        largo2 = dx * dx + dz * dz
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / largo2)) if largo2 else 0.0
        px, pz = ax + t * dx, az + t * dz
        d = math.hypot(x - px, z - pz)
        if d < mejor_d:
            mejor, mejor_d = (px, pz), d
    return mejor


def bus_stop_roads(parser_dir, prefix, paradas):
    """{uid del BusStop: [x, z]} con el punto de su calle al lado del cartel,
    para los BusStop atados a un road visible (prefabUid es el uid de un road:
    188 de 322 en ETS2 1.62.3, las paradas armadas sobre una calle). El bus
    para en esa calle, y la web termina la ruta pasando por ahi
    (busStopArcs): por el nodo de patio mas cercano, la de Stuttgart
    terminaba en el retorno de 103 m mas alla, del otro lado de la calle, y la
    de Zaragoza en una T a 121 m. La arista del grafo mas cercana al cartel
    era la de su calle en 151 de 181 paradas (la de turismo de Atenas queda
    entre dos calles, a 22 m de la otra y a 48 de la suya); la mas cercana a
    este punto, en 180. Las de un prefab (una terminal, una rotonda) no van:
    a esas se entra como al patio de una empresa."""
    uids = {str(b.get("prefabUid")) for b in paradas if b.get("prefabUid")}
    roads = {u: r for u, r in _objetos_por_uid(os.path.join(parser_dir, f"{prefix}-roads.json"), uids).items()
             if not r.get("hidden") and r.get("startNodeUid") and r.get("endNodeUid")}
    nodos = _objetos_por_uid(os.path.join(parser_dir, f"{prefix}-nodes.json"),
                             {r[k] for r in roads.values() for k in ("startNodeUid", "endNodeUid")})

    def nodo(uid):
        n = nodos.get(uid)
        try:
            v = (float(n["x"]), float(n["y"]), float(n["rotation"]))
        except (TypeError, KeyError, ValueError):
            return None
        return v if all(math.isfinite(c) for c in v) else None

    out = {}
    for b in paradas:
        r = roads.get(str(b.get("prefabUid")))
        if not r:
            continue
        na, nb = nodo(r["startNodeUid"]), nodo(r["endNodeUid"])
        try:
            x, z = float(b["x"]), float(b["y"])
        except (KeyError, TypeError, ValueError):
            continue
        if na and nb and math.isfinite(x) and math.isfinite(z):
            px, pz = _punto_de_la_calle(x, z, na, nb)
            out[str(b.get("uid"))] = [round(px), round(pz)]
    return out


def bus_stations(parser_dir, prefix):
    """(lineas, turismo): {ciudad: [x, z]} con la terminal de bus de cada
    ciudad y, aparte, el punto de subida de los viajes de turismo.

    Salen de los BusStop del mapa (<prefijo>-busStops.json, que escribe el
    parser con el parche de truckdash): el juego ata cada uno a su ciudad, y
    un trabajo de bus manda sus paradas de ciudad con ese token ("tallinn").
    En ETS2 1.62.3 son 322: 114 terminales de prefab, 110 paradas armadas con
    escenas (las dos son de lineas; ninguna ciudad tiene de las dos) y 98 de
    turismo, cuya escena lleva ademas el tag "tj" (41 sin ciudad, que ningun
    trabajo nombra). Que los de turismo salen del "tj" es una deduccion: sus
    escenas son las bus_t_*, y en Oulu, sin "tj", un viaje de turismo arranco
    en la terminal. La posicion es la del BusStop: en Tallinn, a 13 m de donde
    el juego pone el bus al tomar una linea (game.log, 13-11). Dos de un mismo
    tipo en una ciudad (Valmiera, Lulea) estan a 30 m: queda el de uid menor.
    Las paradas armadas sobre una calle llevan el punto de esa calle al lado
    del cartel ([x, z, xc, zc], bus_stop_roads)."""
    path = os.path.join(parser_dir, f"{prefix}-busStops.json")
    if prefix != "europe" or not os.path.exists(path):
        return {}, {}
    escenas = []
    try:
        for c in _cargar(os.path.join(parser_dir, f"{prefix}-cutscenes.json")):
            if "bus_stop" in (c.get("tags") or []):
                escenas.append((c["x"], c["y"], "tj" in c["tags"]))
    except OSError:
        pass
    lineas, turismo = {}, {}
    paradas = _cargar(path)
    calles = bus_stop_roads(parser_dir, prefix, paradas)
    for b in sorted(paradas, key=lambda b: str(b.get("uid"))):
        ciudad = b.get("cityToken")
        try:
            x, z = float(b["x"]), float(b["y"])
        except (KeyError, TypeError, ValueError):
            continue
        if not ciudad or not (math.isfinite(x) and math.isfinite(z)):
            continue
        cerca = min(escenas, key=lambda e: (e[0] - x) ** 2 + (e[1] - z) ** 2, default=None)
        es_turismo = bool(cerca and cerca[2] and math.hypot(cerca[0] - x, cerca[1] - z) < BUS_STOP_SCENE_M)
        calle = calles.get(str(b.get("uid")))
        (turismo if es_turismo else lineas).setdefault(ciudad, [round(x), round(z)] + (calle or []))
    return lineas, turismo


def ferries(parser_dir, prefix):
    """[[ax, az, bx, bz, km], ...]: cada conexion de ferry o tren de
    <prefijo>-ferries.json con sus dos terminales y su largo en los datos del
    juego (distance, en km), una por par de terminales.

    El grafo tiene cada cruce en linea recta (build_route_graph.py), y el GPS
    del juego de un trabajo de bus (DLC Coaches) lo cuenta por este largo: en el
    reporte #67 (03-12, ProMods, Skopje -> Argostoli -> Heraklion) lo que falta
    del juego daba entre 0,6 y 1,9 % mas que lo nuestro por tierra con estos
    largos, en las 11 posiciones. La web empareja cada arista de ferry del grafo
    con su conexion por las puntas (ferryGameKm en pure.js): el grafo une el nodo
    mas cercano a cada terminal, a menos de 210 m en todas las variantes. Solo
    ETS2, que es donde hay trabajos de bus."""
    path = os.path.join(parser_dir, f"{prefix}-ferries.json")
    if prefix != "europe" or not os.path.exists(path):
        return []
    out, vistos = [], set()
    for t in _cargar(path):
        for c in t.get("connections") or []:
            try:
                ax, az, bx, bz = float(t["x"]), float(t["y"]), float(c["x"]), float(c["y"])
                km = c["distance"]
                float(km)
            except (KeyError, TypeError, ValueError):
                continue
            if isinstance(km, bool) or not all(math.isfinite(v) for v in (ax, az, bx, bz, float(km))) or km <= 0:
                continue
            par = tuple(sorted((str(t.get("token")), str(c.get("token")))))
            if par in vistos:
                continue
            vistos.add(par)
            out.append([round(ax), round(az), round(bx), round(bz), km])
    return out


def build(parser_dir, prefix, work_points=None, atlas_names=None):
    """El dict de POIs, o None si esa carpeta no tiene salida del parser.

    work_points: {"token|ciudad": [x, z]} con el centro de los puntos de
    trabajo de cada empresa (build_company_points.py del taller); sin eso, la
    posicion del icono."""
    path = os.path.join(parser_dir, f"{prefix}-pois.json")
    if not os.path.exists(path):
        return None
    work_points = work_points or {}
    facilities = []
    companies = []
    seen = set()
    del_parser = _cargar(path)
    # Los garajes del jugador traen un surtidor en el prefab (un spawn GasPos,
    # que el parser vuelve gas_ico), y cada garaje, comprado o no, salia como
    # estacion de servicio (Discord 23-10, Chillaxingone). En el juego ese
    # surtidor anda solo en los garajes propios agrandados a "large" (afuera,
    # a la izquierda del edificio; Gargamosch y Snaike Plyskin en el mismo
    # hilo), y la web no sabe cuales son del jugador ni de que tamano (esta en
    # la partida, que no se lee): mostrarlos todos mandaba a cargar a garajes
    # ajenos o chicos, y el boton de la estacion mas cercana podia elegirlos.
    # Es el surtidor del mismo prefab que el lugar de comprar el garaje
    # (BuyPos, garage_large_ico): asi tambien los garajes de los mods, que no
    # estan en prefab/garage_player ni en garage_scandinavia.
    garajes = {p["prefabUid"] for p in del_parser if p.get("icon") == "garage_large_ico" and p.get("prefabUid")}
    for p in del_parser:
        x, z = round(p["x"]), round(p["y"])
        if p.get("icon") == "gas_ico" and p.get("prefabUid") in garajes:
            continue
        # Se filtra por ICONO y no por tipo: weigh_ico viene como type="road"
        # (es el cartel de la bascula al costado de la ruta, no un prefab con
        # playa), y con el filtro por tipo se caian los 34 de ETS2.
        if p.get("type") != "company" and p.get("icon") in FACILITY_CODES:
            key = (x, z, p["icon"])
            if key in seen:
                continue
            seen.add(key)
            facilities.append([x, z, facility_code(p, prefix)])
        elif p.get("type") == "company" and p.get("icon"):
            # La posicion que se guarda NO es la del icono sino la del centro
            # de los puntos de trabajo del prefab (muelles de descarga y
            # lugares de trailer), que es adonde el juego te manda de verdad.
            # El icono se equivoca por 53 m de mediana y hasta 214 m; el
            # centro, por 29 m, y gana en el 99% de las empresas.
            # El icono (CompanyPos) va aparte, 6.o y 7.o elemento, si no es el
            # mismo punto: esta en la entrada del patio y es donde termina la
            # ruta del trabajo (companyRouteEnd en pure.js). El nodo mas cercano
            # a los muelles podia ser el de la calle de la empresa de al lado:
            # NBFC de Calais (reporte #52, 15-11) terminaba en la puerta de
            # LkwLog, a 0,1 km con el GPS del juego en 1,1.
            ciudad = p.get("cityToken") or ""
            punto = work_points.get(f'{p["icon"]}|{ciudad}')
            px, pz = (punto[0], punto[1]) if punto else (x, z)
            fila = [px, pz, p["icon"], p.get("label") or p["icon"], ciudad]
            if (px, pz) != (x, z):
                fila += [x, z]
            companies.append(fila)
    cities = {}
    # El estado de cada ciudad: hay tres Jackson en ATS + C2C, y en el
    # buscador no se sabia cual era cual (Discord, 11-10).
    countries = {}
    areas = []
    try:
        for c in _cargar(os.path.join(parser_dir, f"{prefix}-cities.json")):
            if c.get("token") and c.get("name"):
                cities[c["token"]] = c["name"]
                if c.get("countryToken"):
                    countries[c["token"]] = c["countryToken"]
            areas.extend(city_areas(c))
    except OSError:
        pass
    # Dos surtidores de la misma estacion (o dos plazas del mismo parking)
    # aparecen como POIs separados a pocos metros - se deja uno solo por
    # tipo dentro de un radio de ~120 m para que la lista no repita.
    grid = {}
    deduped = []
    for x, z, code in facilities:
        cell = (x // 120, z // 120, code)
        if any(abs(x - ox) < 120 and abs(z - oz) < 120 for ox, oz in grid.get(cell, [])):
            continue
        grid.setdefault(cell, []).append((x, z))
        deduped.append([x, z, code])
    out = {"facilities": deduped + car_parking(parser_dir, prefix), "companies": companies, "cities": cities}
    if countries:
        out["countries"] = countries
    atlas = atlas_items(parser_dir, prefix, atlas_names)
    if atlas:
        out["atlas"] = atlas
    miradores = viewpoints(parser_dir, prefix, {
        (round(p["x"]), round(p["y"])): p["label"]
        for p in del_parser if p.get("type") == "viewpoint" and p.get("label")})
    if miradores:
        out["viewpoints"] = miradores
    lineas, turismo = bus_stations(parser_dir, prefix)
    if lineas:
        out["busStations"] = lineas
    if turismo:
        out["busTouristStops"] = turismo
    cruces = ferries(parser_dir, prefix)
    if cruces:
        out["ferries"] = cruces
    if areas:
        out["areas"] = areas
    fill_missing_cities(out)
    return out


def city_areas(city):
    """Las areas de una ciudad del parser como [x, z, ancho, alto], en metros.

    Adentro de esas cajas el juego corre a escala 1:3 (reloj y distancias) en
    vez de la 1:19/1:20 de la ruta: la web media todo a 1:20 y en Rockford
    decia 25,5 mi (y "2h 21m") a un waypoint con el GPS del juego en 4,0 mi
    (Discord, 14-10). Van tambien las ocultas (hidden): no muestran el nombre
    pero son ciudad igual, y en ATS son casi todas (las de Rockford, todas).
    x, y es la esquina de arriba a la izquierda: con esa lectura el 93% de
    las empresas de ATS cae adentro de su ciudad; tomandola como centro, el
    28%.
    Se redondea para afuera: hay cajas de menos de un metro de ancho (ProMods)
    y redondeadas al metro quedaban en 0."""
    out = []
    for a in city.get("areas") or []:
        try:
            x, z, w, h = float(a["x"]), float(a["y"]), float(a["width"]), float(a["height"])
        except (KeyError, TypeError, ValueError):
            continue
        if w > 0 and h > 0:
            x0, z0 = math.floor(x), math.floor(z)
            out.append([x0, z0, math.ceil(x + w) - x0, math.ceil(z + h) - z0])
    return out


def city_name_from_token(token):
    return CITY_NAMES_EXTRA.get(token) or " ".join(w[:1].upper() + w[1:] for w in token.split("_"))


def fill_missing_cities(pois):
    """Agrega a "cities" las ciudades de las empresas que no tienen nombre.
    Devuelve los tokens agregados."""
    cities = pois.setdefault("cities", {})
    nuevos = sorted({c[4] for c in pois.get("companies", []) if c[4] and c[4] not in cities})
    for tok in nuevos:
        cities[tok] = city_name_from_token(tok)
    return nuevos


def write(pois, out_path):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(pois, f, ensure_ascii=False, separators=(",", ":"))
