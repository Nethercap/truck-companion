"""Semaforos y pasos a nivel de los prefabs (mapbuild/semaforos.py) y la
seccion TDSG del -prefabs.bin (write_prefabs), que la web lee con
decodePrefabSignals."""
import math
import struct

from mapbuild.route_graph_bin import write_prefabs
from mapbuild.semaforos import (PASO_A_NIVEL, SEMAFORO, clase_de_semaforo, clase_por_nombre,
                                paso_a_nivel_en, senales_del_prefab)
from test_caminos_prefab import armar, curva, fisico


def test_clase_por_el_tipo_o_el_perfil():
    # el tipo manda: 2, 3 y 4 son semaforos; 1 es solo el modelo
    assert clase_de_semaforo({"type": 2}, "ats") == SEMAFORO
    assert clase_de_semaforo({"type": 4, "profile": "crossing"}, "ats") == SEMAFORO
    assert clase_de_semaforo({"type": 1, "profile": "2ph"}, "ets2") is None
    assert clase_de_semaforo({"type": 9}, "ats") is None
    # con tipo 0, el perfil
    assert clase_de_semaforo({"type": 0, "profile": "2ph"}, "ets2") == SEMAFORO
    assert clase_de_semaforo({"type": 0, "profile": "crossing"}, "ets2") == PASO_A_NIVEL
    assert clase_de_semaforo({"type": 0, "profile": "cross_tram"}, "ets2") == PASO_A_NIVEL
    # la barrera de un puente movil baja por un barco: no se avisa
    assert clase_de_semaforo({"type": 0, "profile": "wa_swing_br"}, "ats") is None
    assert clase_de_semaforo({"type": 0, "profile": "ste_br2"}, "ets2") is None
    # peaje, surtidor, sin perfil
    assert clase_de_semaforo({"type": 0, "profile": "gas"}, "ets2") is None
    assert clase_de_semaforo({"type": 0, "profile": "us_toll"}, "ats") is None
    assert clase_de_semaforo({"type": 0, "profile": ""}, "ats") is None
    assert clase_de_semaforo({}, "ats") is None


def test_la_tabla_corrige_lo_que_el_nombre_confunde():
    # nombres que dicen otra cosa (semaforos_perfiles.py, del taller)
    assert clase_por_nombre("1x1_park") == "otro"
    assert clase_de_semaforo({"type": 0, "profile": "1x1_park"}, "ats") == SEMAFORO
    assert clase_por_nombre("la_lach_r") == "luz"
    assert clase_de_semaforo({"type": 0, "profile": "la_lach_r"}, "ats") == PASO_A_NIVEL
    assert clase_por_nombre("border_light") == "otro"
    assert clase_de_semaforo({"type": 0, "profile": "border_light"}, "ets2") == SEMAFORO
    # un perfil de un mod que no conocemos va por el nombre
    assert clase_de_semaforo({"type": 0, "profile": "belfast_3"}, "ets2") == SEMAFORO
    assert clase_de_semaforo({"type": 0, "profile": "crossing_l"}, "ets2") == PASO_A_NIVEL


def test_entrada_con_semaforo_por_rumbo_y_lugar():
    # En ATS el semaforo es el poste del otro lado del cruce: 41 m adelante y
    # 16 al costado de la entrada, con el rumbo del trafico que controla.
    desc = {
        "nodes": [
            {"x": 0, "y": 0, "rotation": 0, "inputLanes": [0]},
            {"x": 80, "y": 0, "rotation": math.pi, "inputLanes": [1]},
            {"x": 40, "y": 60, "rotation": -math.pi / 2, "inputLanes": []},
        ],
        "semaphores": [
            {"x": 41, "y": 16, "rotation": 0.1, "type": 2},
            # rumbo cruzado (el de la calle de al lado): no es de ninguna entrada
            {"x": 40, "y": -10, "rotation": math.pi / 2, "type": 2},
        ],
    }
    entradas, barreras = senales_del_prefab(desc, "ats")
    assert entradas == {0}
    assert barreras == []
    # muy al costado no cuenta
    desc["semaphores"][0]["y"] = 30
    assert senales_del_prefab(desc, "ats")[0] == set()


def test_paso_a_nivel_donde_el_camino_pasa_junto_a_la_barrera():
    camino = [(0, 0), (50, 0), (100, 0)]
    assert paso_a_nivel_en(camino, [(40, 4)]) == 0.4
    assert paso_a_nivel_en(camino, [(40, 15)]) is None
    # la primera que se cruza
    assert paso_a_nivel_en(camino, [(70, -3), (30, 3)]) == 0.3
    assert paso_a_nivel_en(camino, []) is None
    assert paso_a_nivel_en([(0, 0)], [(0, 0)]) is None


def test_write_prefabs_seccion_de_senales_por_sentido(tmp_path):
    nodos = [[0, 0]] * 4
    aristas = [[0, 1, 10, 0, 1], [1, 2, 10, 0, 1], [2, 3, 10, 2, 1]]
    prefab = [5, 5, 6]
    senales = [
        {(0, 1): [(SEMAFORO, 0.0)], (1, 0): [(PASO_A_NIVEL, 0.5)]},
        None,
        # de un solo sentido guardada como (2, 3): el par al reves no existe
        {(2, 3): [(SEMAFORO, 0.0), (PASO_A_NIVEL, 1.0)], (3, 2): [(SEMAFORO, 0.0)]},
    ]
    sin, con = tmp_path / "sin.bin", tmp_path / "con.bin"
    write_prefabs(nodos, aristas, prefab, str(sin), rotondas={6})
    stats = write_prefabs(nodos, aristas, prefab, str(con), rotondas={6}, senales=senales)
    assert stats["semaforos"] == 3 and stats["pasos_a_nivel"] == 2
    viejo, buf = sin.read_bytes(), con.read_bytes()
    # color y rotondas iguales: la web de antes no se entera
    assert buf[:len(viejo)] == viejo
    off = len(viejo)
    assert buf[off:off + 4] == b"TDSG"
    assert struct.unpack_from("<II", buf, off + 4) == (3, 5)
    claves = struct.unpack_from("<5I", buf, off + 12)
    clases = struct.unpack_from("<5B", buf, off + 12 + 20)
    fracs = struct.unpack_from("<5B", buf, off + 12 + 20 + 8)
    filas = sorted(zip(claves, fracs, clases))
    assert filas == [(0, 0, 1), (1, 128, 2), (4, 0, 1), (4, 255, 2), (5, 0, 1)]
    assert list(claves) == sorted(claves)
    assert len(buf) % 4 == 0


def test_el_constructor_marca_semaforo_y_paso_a_nivel(tmp_path):
    # Un prefab de A a B con un paso a nivel en el medio y un semaforo para
    # quien entra por A (del lado de B no hay).
    nodos = {"n1": (0, 0), "A": (100, 0), "B": (180, 0), "n4": (280, 0)}
    calles = [("n1", "A", True), ("B", "n4", True)]
    desc = {
        "token": "cruce",
        "nodes": [{"x": 100, "y": 0, "rotation": 0, "inputLanes": [0]},
                  {"x": 180, "y": 0, "rotation": math.pi, "inputLanes": [1]}],
        "navCurves": [curva(102, -2, 178, -2, 0), curva(178, 2, 102, 2, math.pi)],
        "navNodes": [fisico(0, (1, [0])), fisico(1, (0, [1]))],
        "semaphores": [{"x": 141, "y": 16, "rotation": 0, "type": 2},
                       {"x": 140, "y": -6, "rotation": math.pi / 2, "type": 0, "profile": "crossing"}],
    }
    prefab = {"uid": "p1", "token": "cruce", "nodeUids": ["A", "B"], "originNodeIndex": 0, "x": 140, "y": 0}
    armar(tmp_path, nodos, calles, [prefab], [desc])
    import json
    g = json.loads((tmp_path / "g.json").read_text(encoding="utf-8"))
    xy = [tuple(n) for n in g["nodes"]]
    buf = (tmp_path / "g-prefabs.bin").read_bytes()
    ne = struct.unpack_from("<I", buf, 12)[0]
    off = 16 + (ne + 3) // 4 * 4
    assert buf[off:off + 4] == b"TDSG"
    n = struct.unpack_from("<I", buf, off + 8)[0]
    pad = (n + 3) // 4 * 4
    claves = struct.unpack_from(f"<{n}I", buf, off + 12)
    clases = struct.unpack_from(f"<{n}B", buf, off + 12 + 4 * n)
    fracs = struct.unpack_from(f"<{n}B", buf, off + 12 + 4 * n + pad)
    por_sentido = {}
    for k, c, f in zip(claves, clases, fracs):
        e = g["edges"][k // 2]
        desde, hasta = (e[0], e[1]) if k % 2 == 0 else (e[1], e[0])
        por_sentido.setdefault((xy[desde], xy[hasta]), []).append((c, f))
    A, B = (100, 0), (180, 0)
    ida = sorted(por_sentido[(A, B)])
    assert ida[0] == (SEMAFORO, 0)
    assert ida[1][0] == PASO_A_NIVEL and abs(ida[1][1] - 128) < 10
    vuelta = por_sentido[(B, A)]
    assert [c for c, _ in vuelta] == [PASO_A_NIVEL]
    assert abs(vuelta[0][1] - 128) < 10
