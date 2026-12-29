"""Caminos entre los nodos de un prefab (prefab_nav_paths en mapbuild) y de
que prefab es cada arista (write_prefabs): por el grafo de navNodes del
juego, sin pasar por un tercer nodo del prefab."""
import json
import math
import struct

from mapbuild import build_route_graph
from mapbuild.build_route_graph import abrir_muelles, prefab_nav_paths
from mapbuild.route_graph_bin import write_prefabs


def curva(x0, y0, x1, y1, rot=0):
    return {"start": {"x": x0, "y": y0, "rotation": rot}, "end": {"x": x1, "y": y1, "rotation": rot}, "nextLines": []}


def fisico(nodo, *conexiones):
    return {"type": "physical", "endIndex": nodo,
            "connections": [{"targetNavNodeIndex": t, "curveIndices": c} for t, c in conexiones]}


def test_no_se_pasa_por_otro_nodo_del_prefab():
    # Donde una autovia pasa a ser de doble mano (Kiel, ProMods, 22-10): la
    # calzada que llega (nodo 0) va a la calle de doble mano (nodo 1), y de
    # ahi sale la calzada que vuelve (nodo 2). De 0 a 2 seria entrar a la
    # calle del nodo 1 y darse vuelta.
    desc = {
        "navCurves": [curva(-2, 0, 0, 20), curva(0, 20, 2, 0)],
        "navNodes": [fisico(0, (1, [0])), fisico(1, (2, [1])), fisico(2)],
    }
    caminos = prefab_nav_paths(desc)
    assert set(caminos) == {(0, 1), (1, 2)}
    assert caminos[(0, 1)][0] == [0]


def test_los_nodos_de_adentro_si():
    # Un nodo "ai" (adentro del prefab) es parte del camino
    desc = {
        "navCurves": [curva(0, 0, 0, 10), curva(0, 10, 10, 10)],
        "navNodes": [fisico(0, (2, [0])), fisico(1),
                     {"type": "ai", "connections": [{"targetNavNodeIndex": 1, "curveIndices": [1]}]}],
    }
    caminos = prefab_nav_paths(desc)
    assert caminos[(0, 1)] == ([0, 1], 20.0)


def test_prefabs_un_color_por_prefab_distinto_de_los_vecinos(tmp_path):
    # Prefab 7 con los nodos 0, 1, 2; prefab 9 con 2 y 3 (comparte el 2);
    # prefab 4 con 5 y 6 (suelto); una calle 3 - 5 y un ferry 6 - 0.
    nodos = [[0, 0]] * 7
    aristas = [[0, 1, 10, 2, 1], [1, 2, 10, 2, 1], [2, 0, 10, 0, 1], [2, 3, 10, 0, 1],
               [3, 5, 100, 0, 6], [5, 6, 10, 0, 1], [6, 0, 900, 1, 80]]
    prefab = [7, 7, 7, 9, 0, 4, 0]
    ruta = tmp_path / "g-prefabs.bin"
    stats = write_prefabs(nodos, aristas, prefab, str(ruta))
    assert stats == {"aristas": 7, "de_prefab": 5, "prefabs": 3, "colores": 2, "de_rotonda": 0,
                     "semaforos": 0, "pasos_a_nivel": 0}
    buf = ruta.read_bytes()
    assert buf[:4] == b"TDPF"
    assert struct.unpack_from("<III", buf, 4) == (1, 7, 7)
    color = struct.unpack_from("<7B", buf, 16)
    assert color[0] == color[1] == color[2] != 0
    assert color[3] not in (0, color[0])  # comparte el nodo 2
    assert color[4] == color[6] == 0
    assert color[5] != 0
    assert len(buf) % 4 == 0
    # sin rotondas no hay seccion de marcas: el archivo es el de siempre
    assert len(buf) == 16 + 8


def test_prefabs_marca_las_rotondas_al_final(tmp_path):
    # El prefab 9 es una rotonda (por su nombre). La marca va en una seccion
    # despues del color: lo de antes queda igual, y la web vieja lee solo eso.
    nodos = [[0, 0]] * 7
    aristas = [[0, 1, 10, 2, 1], [1, 2, 10, 2, 1], [2, 0, 10, 0, 1], [2, 3, 10, 0, 1],
               [3, 5, 100, 0, 6], [5, 6, 10, 0, 1], [6, 0, 900, 1, 80]]
    prefab = [7, 7, 7, 9, 0, 4, 0]
    sin, con = tmp_path / "sin.bin", tmp_path / "con.bin"
    write_prefabs(nodos, aristas, prefab, str(sin))
    stats = write_prefabs(nodos, aristas, prefab, str(con), rotondas={9})
    assert stats["de_rotonda"] == 1
    viejo, buf = sin.read_bytes(), con.read_bytes()
    assert buf[:len(viejo)] == viejo
    assert buf[len(viejo):len(viejo) + 4] == b"TDRB"
    assert struct.unpack_from("<I", buf, len(viejo) + 4)[0] == 7
    assert struct.unpack_from("<7B", buf, len(viejo) + 8) == (0, 0, 0, 1, 0, 0, 0)
    assert len(buf) % 4 == 0


def test_es_rotonda_por_el_nombre_del_prefab():
    es = build_route_graph.es_rotonda
    assert es("prefab2/round_temp/un/un_round_1-1_x_1-1_40m.ppd")
    assert es("prefab2/cross_temp/ger/ger_r1_x_r1_y_sw_round_narrow_tmpl.ppd")  # Zurich, reporte #63
    assert es("prefab2/cross_temp/balt/roundabout/balt_r2_x_r1_t_round_narrow_tmpl.ppd")
    assert es("prefab/fork_temp/us_divide_roundabout_0-2_0-2_tmpl.ppd")
    assert es("prefab/x/round2_entry.ppd")
    assert not es("prefab2/depot/underground_parking_01.ppd")
    assert not es("prefab2/x/ground_level_cross.ppd")
    assert not es("prefab2/cross_temp/ger/ger_r1_x_r1.ppd")
    assert not es(None)


def armar(tmp_path, nodos, calles, prefabs, descripciones=(), empresas=()):
    """Corre el constructor con un mapa chico. nodos: {uid: (x, y)}; calles:
    (desde, hasta, doble) con doble=False de un solo sentido de desde a hasta.
    Devuelve las aristas por coordenadas: {((xa, ya), (xb, yb)): (metros,
    flags, segundos)}."""
    looks = [{"token": "doble", "lanesLeft": ["traffic_lane.road.local"],
              "lanesRight": ["traffic_lane.road.local"], "offset": 0},
             {"token": "una", "lanesLeft": [], "lanesRight": ["traffic_lane.road.local"], "offset": 0}]
    roads = []
    for i, (a, b, doble) in enumerate(calles):
        (xa, ya), (xb, yb) = nodos[a], nodos[b]
        roads.append({"uid": f"r{i}", "startNodeUid": a, "endNodeUid": b, "length": math.dist((xa, ya), (xb, yb)),
                      "roadLookToken": "doble" if doble else "una", "x": (xa + xb) / 2, "y": (ya + yb) / 2})
    archivos = {
        "nodes": [{"uid": u, "x": x, "y": y, "z": 0, "rotation": 0} for u, (x, y) in nodos.items()],
        "roads": roads, "prefabs": prefabs, "prefabDescriptions": list(descripciones),
        "roadLooks": looks, "cities": [], "companies": list(empresas), "ferries": [],
    }
    for nombre, datos in archivos.items():
        (tmp_path / f"usa-{nombre}.json").write_text(json.dumps(datos), encoding="utf-8")
    salida = tmp_path / "g.json"
    build_route_graph.main(["", str(tmp_path), "usa", str(salida)])
    g = json.loads(salida.read_text(encoding="utf-8"))
    xy = [tuple(n) for n in g["nodes"]]
    return {(xy[e[0]], xy[e[1]]): (e[2], e[3], e[4]) for e in g["edges"]}


def test_sin_navcurves_no_se_va_de_contramano(tmp_path):
    # Un prefab sin descripcion con tres nodos: A con una calle de doble mano,
    # B con una de un solo sentido que sale del prefab y C con una que llega.
    # Antes eran todos contra todos de doble sentido: se podia entrar por B o
    # salir por C, de contramano. Las calles cierran la vuelta B -> C.
    nodos = {"n1": (0, 0), "A": (100, 0), "B": (200, 0), "C": (150, 80), "n5": (300, 0), "n6": (150, 200)}
    calles = [("n1", "A", True), ("B", "n5", False), ("n6", "C", False), ("n5", "n6", True)]
    prefab = {"uid": "p1", "token": "sin_desc", "nodeUids": ["A", "B", "C"], "originNodeIndex": 0, "x": 150, "y": 30}
    aristas = armar(tmp_path, nodos, calles, [prefab])
    A, B, C = (100, 0), (200, 0), (150, 80)
    de_prefab = {k: v for k, v in aristas.items() if set(k) <= {A, B, C}}
    assert set(de_prefab) == {(A, B), (C, A), (C, B)}
    assert all(flags & 2 for _m, flags, _s in de_prefab.values())


def test_sin_navcurves_con_calles_de_doble_mano_sigue_igual(tmp_path):
    nodos = {"n1": (0, 0), "A": (100, 0), "B": (200, 0), "C": (150, 80), "n5": (300, 0), "n6": (150, 200)}
    calles = [("n1", "A", True), ("B", "n5", True), ("n6", "C", True)]
    prefab = {"uid": "p1", "token": "sin_desc", "nodeUids": ["A", "B", "C"], "originNodeIndex": 0, "x": 150, "y": 30}
    aristas = armar(tmp_path, nodos, calles, [prefab])
    A, B, C = (100, 0), (200, 0), (150, 80)
    de_prefab = {k: v for k, v in aristas.items() if set(k) <= {A, B, C}}
    assert len(de_prefab) == 3
    assert not any(flags & 2 for _m, flags, _s in de_prefab.values())


def test_el_largo_es_el_de_nodo_a_nodo(tmp_path):
    # Los carriles (navCurves) van de x=102 a x=138, al costado del eje, y
    # los nodos estan en x=100 y x=140: el paso mide 40 m, no los 36 de la
    # curva.
    nodos = {"n1": (0, 0), "A": (100, 0), "B": (140, 0), "n4": (240, 0)}
    calles = [("n1", "A", True), ("B", "n4", True)]
    desc = {
        "token": "recto",
        "nodes": [{"x": 100, "y": 0, "rotation": 0}, {"x": 140, "y": 0, "rotation": math.pi}],
        "navCurves": [curva(102, 2, 138, 2), curva(138, -2, 102, -2, math.pi)],
        "navNodes": [fisico(0, (1, [0])), fisico(1, (0, [1]))],
    }
    prefab = {"uid": "p1", "token": "recto", "nodeUids": ["A", "B"], "originNodeIndex": 0, "x": 120, "y": 0}
    aristas = armar(tmp_path, nodos, calles, [prefab], [desc])
    largo, flags, segundos = aristas.get(((100, 0), (140, 0))) or aristas[((140, 0), (100, 0))]
    assert flags & 2 == 0
    assert largo == 40.0
    assert segundos == 3.6


def test_cruce_de_rotonda_cada_sentido_por_su_lado(tmp_path):
    # El cruce derecho de una rotonda de un solo prefab (reporte #38, Vaxjo):
    # de A a B por el norte del anillo y de B a A por el sur, los dos de 84 m.
    # Con el mismo largo quedaban en una arista de doble mano con el dibujo
    # del norte, y de B a A la ruta daba la vuelta al reves.
    nodos = {"n1": (0, 0), "A": (100, 0), "B": (180, 0), "n4": (280, 0)}
    calles = [("n1", "A", True), ("B", "n4", True)]
    desc = {
        "token": "rotonda",
        "nodes": [{"x": 100, "y": 0, "rotation": 0}, {"x": 180, "y": 0, "rotation": math.pi}],
        "navCurves": [curva(102, -2, 140, -20, -0.4), curva(140, -20, 178, -2, 0.4),
                      curva(178, 2, 140, 20, math.pi - 0.4), curva(140, 20, 102, 2, math.pi + 0.4)],
        "navNodes": [fisico(0, (1, [0, 1])), fisico(1, (0, [2, 3]))],
    }
    prefab = {"uid": "p1", "token": "rotonda", "nodeUids": ["A", "B"], "originNodeIndex": 0, "x": 140, "y": 0}
    aristas = armar(tmp_path, nodos, calles, [prefab], [desc])
    A, B = (100, 0), (180, 0)
    assert aristas[(A, B)][1] & 2 and aristas[(B, A)][1] & 2
    g = json.loads((tmp_path / "g.json").read_text(encoding="utf-8"))
    xy = [tuple(n) for n in g["nodes"]]
    puntos = {(xy[e[0]], xy[e[1]]): e[5] for e in g["edges"] if len(e) > 5}
    assert min(y for _x, y in puntos[(A, B)]) < -15
    assert max(y for _x, y in puntos[(B, A)]) > 15


def test_por_otro_lado_solo_si_los_caminos_se_apartan():
    from mapbuild.build_route_graph import por_otro_lado
    a, b = (0, 0), (80, 0)
    # los dos por el norte (una calle que dobla): juntos
    assert not por_otro_lado(a, b, [(40, -20)], [(42, -18)])
    # cada uno por su lado del anillo: separados
    assert por_otro_lado(a, b, [(40, -20)], [(40, 20)])
    # recto a la ida, una curva de 6 m a la vuelta: juntos
    assert not por_otro_lado(a, b, None, [(40, 6)])
    # separados 12 m pero del mismo costado (el carril de giro de una T con
    # isleta, Wroclaw): juntos, o el giro se anunciaba como "keep"
    assert not por_otro_lado(a, b, [(40, -20)], [(40, -8)])


def recta(x0, y0, x1, y1):
    """Una navCurve recta de (x0, y0) a (x1, y1)."""
    rot = math.atan2(y1 - y0, x1 - x0)
    return curva(x0, y0, x1, y1, rot)


def test_trebol_cada_sentido_por_su_camino(tmp_path):
    # El trebol del D1 en Ostrava (reporte #60, 21-11): de la calle del este
    # (E) a la autopista hacia Brno (S) se dobla a la izquierda, y de S a E se
    # vuelve por el rulo. Los dos miden casi lo mismo y van del mismo costado
    # de la recta entre los nodos: quedaban en una arista de doble mano con el
    # dibujo del rulo, la ruta a Brno se dibujaba por el rulo (a la derecha,
    # de contramano) y no se avisaba la bifurcacion con la rampa al norte.
    nodos = {"n1": (400, 0), "E": (300, 0), "S": (0, 200), "n4": (0, 300)}
    calles = [("n1", "E", True), ("S", "n4", True)]
    ida = [recta(300, 0, 20, 0), recta(20, 0, 0, 20), recta(0, 20, 0, 200)]
    rulo = [recta(0, 200, 20, 60), recta(20, 60, 60, -60), recta(60, -60, 140, -80),
            recta(140, -80, 200, -40), recta(200, -40, 300, 0)]
    desc = {
        "token": "trebol",
        "nodes": [{"x": 300, "y": 0, "rotation": 0}, {"x": 0, "y": 200, "rotation": 0}],
        "navCurves": ida + rulo,
        "navNodes": [fisico(0, (1, [0, 1, 2])), fisico(1, (0, [3, 4, 5, 6, 7]))],
    }
    prefab = {"uid": "p1", "token": "trebol", "nodeUids": ["E", "S"], "originNodeIndex": 0, "x": 150, "y": 50}
    aristas = armar(tmp_path, nodos, calles, [prefab], [desc])
    E, S = (300, 0), (0, 200)
    assert aristas[(E, S)][1] & 2 and aristas[(S, E)][1] & 2
    g = json.loads((tmp_path / "g.json").read_text(encoding="utf-8"))
    xy = [tuple(n) for n in g["nodes"]]
    puntos = {(xy[e[0]], xy[e[1]]): e[5] for e in g["edges"] if len(e) > 5}
    # cada uno con su dibujo: la ida no sube al norte, la vuelta si
    assert min(y for _x, y in puntos[(E, S)]) > -5
    assert min(y for _x, y in puntos[(S, E)]) < -50


def test_por_otro_camino_solo_lejos():
    from mapbuild.build_route_graph import por_otro_camino
    a, b = (300, 0), (0, 200)
    # la izquierda y el rulo del trebol: a mas de 60 m
    assert por_otro_camino(a, b, [(20, 0), (0, 20)], [(200, -40), (140, -80), (60, -60), (20, 60)])
    # el carril de giro de una T con isleta (Wroclaw), a 12 m: juntos
    assert not por_otro_camino((0, 0), (80, 0), [(40, -20)], [(40, -8)])
    # sin puntos es la recta entre los nodos
    assert not por_otro_camino(a, b, None, None)


def test_separar_sentidos_dice_por_que():
    from mapbuild.build_route_graph import separar_sentidos
    a, b = (0, 0), (80, 0)
    # una calle que atraviesa el prefab: juntos
    assert separar_sentidos(a, b, (80, None), (81, None)) is None
    # el lazo contra la rampa al reves (Budapest): miden distinto
    assert separar_sentidos(a, b, (450, None), (800, [(40, -200)])) == "largo"
    # el cruce derecho de una rotonda (reporte #38)
    assert separar_sentidos(a, b, (84, [(40, -20)]), (84, [(40, 20)])) == "otro_lado"
    # la izquierda y el rulo del trebol de Ostrava (reporte #60)
    assert separar_sentidos((300, 0), (0, 200), (488, [(20, 0), (0, 20)]),
                            (530, [(200, -40), (140, -80), (60, -60), (20, 60)])) == "otro_camino"
    # el carril de giro de Wroclaw: juntos
    assert separar_sentidos(a, b, (84, [(40, -20)]), (84, [(40, -8)])) is None


# Una calle de doble mano que cruza una via de tranvia (reporte #81, `ch_14111`
# en Nuremberg): A y B llevan a calles, T y U solo a la via, que no se maneja.
CRUCE = {"n1": (-1000, 0), "A": (0, 0), "B": (40, 0), "n4": (1040, 0), "T": (20, 20), "U": (20, -20)}
CALLES_CRUCE = [("n1", "A", True), ("B", "n4", True)]


def cruce(nodos=("A", "B", "T", "U"), pasos=((0, 1), (1, 0)), token="cruce", xy=CRUCE, uid="p1"):
    """(prefab, descripcion) con esos nodos y un carril recto por cada paso."""
    p = [xy[n] for n in nodos]
    curvas = [curva(*p[a], *p[b], math.atan2(p[b][1] - p[a][1], p[b][0] - p[a][0])) for a, b in pasos]
    navs = [fisico(i, *[(b, [k]) for k, (a, b) in enumerate(pasos) if a == i]) for i in range(len(p))]
    desc = {"token": token, "nodes": [{"x": x, "y": y, "rotation": 0} for x, y in p], "navCurves": curvas, "navNodes": navs}
    return {"uid": uid, "token": token, "nodeUids": list(nodos), "originNodeIndex": 0,
            "x": p[0][0], "y": p[0][1]}, desc


def pasos_entre(aristas, puntos):
    return {par for (a, b), (_m, flags, _s) in aristas.items() if a in puntos and b in puntos
            for par in ([(a, b)] if flags & 2 else [(a, b), (b, a)])}


def test_la_via_del_tranvia_no_devuelve_giros(tmp_path):
    prefab, desc = cruce()
    aristas = armar(tmp_path, CRUCE, CALLES_CRUCE, [prefab], [desc])
    A, B = CRUCE["A"], CRUCE["B"]
    assert pasos_entre(aristas, {A, B, CRUCE["T"], CRUCE["U"]}) == {(A, B), (B, A)}


def test_el_brazo_de_una_calle_oculta_queda_de_un_solo_sentido(tmp_path):
    # Por T se entra al cruce desde una calle que el mapa del juego esconde (no
    # llega al constructor): el paso sigue, sin la vuelta de contramano.
    prefab, desc = cruce(pasos=((0, 1), (1, 0), (2, 1)))
    aristas = armar(tmp_path, CRUCE, CALLES_CRUCE, [prefab], [desc])
    A, B, T = CRUCE["A"], CRUCE["B"], CRUCE["T"]
    assert pasos_entre(aristas, {A, B, T, CRUCE["U"]}) == {(A, B), (B, A), (T, B)}


def test_un_prefab_que_no_lleva_a_ninguna_calle_tampoco(tmp_path):
    # T esta pegado a otro prefab, que sigue hasta una punta: los dos sobran.
    nodos = {**CRUCE, "V": (20, 60)}
    p1, d1 = cruce(pasos=((0, 1), (1, 0), (2, 1)))
    p2, d2 = cruce(("T", "V"), ((1, 0),), "tramo", nodos, "p2")
    aristas = armar(tmp_path, nodos, CALLES_CRUCE, [p1, p2], [d1, d2])
    A, B, T, V = nodos["A"], nodos["B"], nodos["T"], nodos["V"]
    assert pasos_entre(aristas, {A, B, T, V}) == {(A, B), (B, A), (T, B), (V, T)}


def test_una_calle_de_verdad_sin_llegada_si_devuelve_el_giro(tmp_path):
    # Desde T sale una calle de doble mano sin otro acceso: hay que llegar.
    nodos = {**CRUCE, "n7": (20, 1000)}
    prefab, desc = cruce()
    aristas = armar(tmp_path, nodos, [*CALLES_CRUCE, ("T", "n7", True)], [prefab], [desc])
    A, B, T, U = nodos["A"], nodos["B"], nodos["T"], nodos["U"]
    pasos = pasos_entre(aristas, {A, B, T, U})
    assert (A, T) in pasos and (T, B) in pasos
    assert not any(U in par for par in pasos)


def test_el_nodo_de_una_empresa_se_alcanza_aunque_no_de_a_una_calle(tmp_path):
    prefab, desc = cruce()
    aristas = armar(tmp_path, CRUCE, CALLES_CRUCE, [prefab], [desc], empresas=[{"prefabUid": "p1"}])
    assert (CRUCE["A"], CRUCE["T"]) in pasos_entre(aristas, {CRUCE["A"], CRUCE["B"], CRUCE["T"], CRUCE["U"]})


def test_por_la_punta_si_es_el_unico_camino(tmp_path):
    # Dos zonas unidas nada mas que por un nodo sin pasos (T): se devuelve
    # igual, mejor un giro de mas que una zona sin llegada.
    nodos = {**CRUCE, "C": (0, 60), "D": (40, 60), "n8": (-1000, 60), "n9": (1040, 60)}
    p1, d1 = cruce(("A", "B", "T"))
    p2, d2 = cruce(("C", "D", "T"), token="otro", xy=nodos, uid="p2")
    aristas = armar(tmp_path, nodos, [*CALLES_CRUCE, ("n8", "C", True), ("D", "n9", True)], [p1, p2], [d1, d2])
    pasos = pasos_entre(aristas, {nodos[n] for n in ("A", "B", "C", "D", "T")})
    T = nodos["T"]
    assert any(b == T for _a, b in pasos) and any(a == T for a, _b in pasos)


def test_write_prefabs_marca_los_giros_exactos_al_final(tmp_path):
    nodos, aristas = [(0, 0), (1, 0), (2, 0)], [[0, 1, 1, 0], [1, 2, 1, 0]]
    sin, con = tmp_path / "sin.bin", tmp_path / "con.bin"
    write_prefabs(nodos, aristas, [9, 0], str(sin), rotondas={9})
    write_prefabs(nodos, aristas, [9, 0], str(con), rotondas={9}, giros_exactos=True)
    # lo demas queda igual: la web de antes lee lo mismo
    assert con.read_bytes() == sin.read_bytes() + b"TDEX" + struct.pack("<I", 2)


def muelle_con_giros(borrados, con_barco=True):
    """Dos orillas (calles 0-1-2 y 5-6-7) unidas por un ferry 3 - 4. En la
    primera, de la calle (2) al muelle (3) se pasa por un cruce."""
    aristas = [[0, 1, 10, 0], [1, 2, 10, 0], [4, 5, 10, 0], [5, 6, 10, 0], [6, 7, 10, 0]]
    if con_barco:
        aristas.append([3, 4, 900, 1])
    return aristas, list(borrados)


def test_a_un_muelle_se_entra_por_tierra_aunque_se_llegue_en_el_ferry():
    # Villa San Giovanni (29-12): el giro que sube al muelle estaba borrado, y
    # relax_turns lo daba por bueno porque se llega en barco de la otra orilla.
    aristas, borrados = muelle_con_giros([(2, 3, 5.0), (7, 0, 5.0)])
    abiertos = abrir_muelles(8, aristas, [], borrados, lambda a, b, d: [a, b, d, 0], [3, 4])
    assert abiertos == [3]
    assert [2, 3, 5.0, 0] in aristas
    assert borrados == [(7, 0, 5.0)]  # los demas siguen borrados


def test_un_muelle_abierto_no_devuelve_giros():
    aristas, borrados = muelle_con_giros([(1, 3, 5.0)])
    aristas.append([2, 3, 5, 0])
    antes = [list(e) for e in aristas]
    assert abrir_muelles(8, aristas, [], borrados, lambda a, b, d: [a, b, d, 0], [3, 4]) == []
    assert aristas == antes and borrados == [(1, 3, 5.0)]


def test_el_muelle_al_que_no_se_puede_volver_recupera_los_dos_sentidos():
    # Se entra (2 -> 3) y no se sale por tierra: el sentido lo pusimos nosotros
    aristas, _ = muelle_con_giros([])
    giro = [2, 3, 5, 2]
    aristas.append(giro)
    assert abrir_muelles(8, aristas, [giro], [], lambda a, b, d: [a, b, d, 0], [3, 4]) == [3]
    assert giro[3] == 0
