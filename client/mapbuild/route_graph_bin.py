"""Formato binario del grafo de rutas ("TDRG" v2) para que la web lo use como
typed arrays sin parsear JSON: el JSON de 27 MB se volvia ~150 MB de objetos
de JS y tumbaba la pestana en tablets con poca RAM. Mismo contenido que el
JSON (aristas no dirigidas + flags), la web arma la adyacencia (CSR) sola.

Layout (little-endian, cada seccion alineada a 4 bytes):
  header   'TDRG', u32 version=2, u32 nNodes, u32 nEdges, u32 nMidPts, u32 nComp
  nodesXY  i32[nNodes*2]      x, y en decimetros (coords crudas del juego * 10)
  edgeA    u32[nEdges]        nodo a
  edgeB    u32[nEdges]        nodo b
  edgeM    u32[nEdges]        metros * 10
  edgeS    u16[nEdges] (+pad) segundos (tiempo tipico de camion, tope 65535)
  edgeF    u8[nEdges] (+pad)  flags: bit 0 = ferry/tren, bit 1 = un solo sentido (solo a -> b)
  midOff   u32[nEdges+1]      puntos intermedios de la arista e: [midOff[e], midOff[e+1]) en midXY
  midXY    i32[nMidPts*2]     decimetros, codificados como delta respecto del punto anterior (global)
  degree   u8[nNodes] (+pad)  vecinos distintos (sin sentido), tope 255
  compId   i32[nNodes]        componente conexa (0..nComp-1)
  compSize u32[nComp]         nodos por componente

v3 agrega al final shiftA, shiftB (i8[nEdges] cada uno, +pad) y, desde el
07-10-2026, edgeG u8[nEdges] (+pad): el dlcGuard de cada arista (bits 2 a 7
de flags en las aristas del constructor). Un lector viejo de v3 corta en las
corridas y no se entera; uno nuevo sabe que esta por el largo del archivo.

Uso como libreria: write_bin(node_list, edges, path). Suelto:
  python route_graph_bin.py <grafo.json> <salida.bin>   (convierte un JSON existente)
  python route_graph_bin.py --info <archivo.bin>
"""
import json
import struct
import sys
from array import array


def _pad4(b: bytes) -> bytes:
    return b + b"\0" * ((4 - len(b) % 4) % 4)


def _le(arr):
    if sys.byteorder != "little":
        arr.byteswap()
    return arr


def _i8(values):
    """Metros con signo -> medios metros en un byte (tope +-63,5 m)."""
    return bytes((max(-127, min(127, int(round(v * 2)))) & 0xFF) for v in values)


def write_bin(node_list, edges, path, shifts=None):
    """shifts: [(corrida en a, corrida en b)] por arista, en metros, o None.
    Con shifts sale la version 3: la misma de siempre mas dos secciones al
    final (shiftA, shiftB: i8 en medios metros), que dicen cuanto hay que
    correr la ruta dibujada hacia la mano por la que se va en cada punta de
    la arista (+ derecha / - izquierda del sentido de marcha). Un lector de
    la version 2 no las lee y no se entera."""
    n = len(node_list)
    nodes_xy = array("i")
    for x, y in node_list:
        nodes_xy.append(int(round(x * 10))); nodes_xy.append(int(round(y * 10)))
    ea, eb, em, es = array("I"), array("I"), array("I"), array("H")
    ef = bytearray()
    mid_off = array("I", [0])
    mid_xy = array("i")
    px = py = 0
    neigh = [set() for _ in range(n)]
    for e in edges:
        a, b, m, flags, s = int(e[0]), int(e[1]), float(e[2]), int(e[3] or 0), float(e[4])
        ea.append(a); eb.append(b); em.append(int(round(m * 10))); es.append(min(65535, int(round(s))))
        ef.append(flags & 3)
        mid = e[5] if len(e) > 5 and e[5] else None
        if mid:
            for mx, my in mid:
                ix, iy = int(round(mx * 10)), int(round(my * 10))
                mid_xy.append(ix - px); mid_xy.append(iy - py)
                px, py = ix, iy
        mid_off.append(len(mid_xy) // 2)
        neigh[a].add(b); neigh[b].add(a)
    degree = bytes(min(255, len(s)) for s in neigh)
    comp = array("i", [-1] * n)
    sizes = []
    for start in range(n):
        if comp[start] != -1:
            continue
        cid = len(sizes); size = 0
        stack = [start]; comp[start] = cid
        while stack:
            cur = stack.pop(); size += 1
            for nb in neigh[cur]:
                if comp[nb] == -1:
                    comp[nb] = cid; stack.append(nb)
        sizes.append(size)
    comp_size = array("I", sizes)
    with open(path, "wb") as f:
        version = 3 if shifts is not None else 2
        f.write(b"TDRG" + struct.pack("<IIIII", version, n, len(ea), len(mid_xy) // 2, len(sizes)))
        f.write(_le(nodes_xy).tobytes())
        f.write(_le(ea).tobytes()); f.write(_le(eb).tobytes()); f.write(_le(em).tobytes())
        f.write(_pad4(_le(es).tobytes())); f.write(_pad4(bytes(ef)))
        f.write(_le(mid_off).tobytes()); f.write(_le(mid_xy).tobytes())
        f.write(_pad4(degree)); f.write(_le(comp).tobytes()); f.write(_le(comp_size).tobytes())
        if shifts is not None:
            assert len(shifts) == len(ea), "una corrida por arista"
            f.write(_pad4(_i8(s[0] for s in shifts)))
            f.write(_pad4(_i8(s[1] for s in shifts)))
            f.write(_pad4(bytes((int(e[3] or 0) >> 2) & 63 for e in edges)))
    out = {"nodes": n, "edges": len(ea), "mid_points": len(mid_xy) // 2, "components": len(sizes), "giant": max(sizes) if sizes else 0}
    if shifts is not None:
        out["con_corrida"] = sum(1 for sa, sb in shifts if sa or sb)
        out["con_dlc"] = sum(1 for e in edges if int(e[3] or 0) >> 2)
    return out


def write_times(node_list, edges, path):
    """Las decimas de segundo de cada arista ("TDTS" v1), en un archivo aparte
    del grafo: el .bin guarda los segundos enteros (u16) y con eso, en un
    cruce, la recta de 63 m (5,7 s -> 6) empataba o perdia con pasar por el
    brazo, 34 + 34 m (3,1 + 3,1 s -> 3 + 3), y la ruta hacia una V con un
    "turn left" donde se sigue derecho (simulaciones del 15-10). La web suma
    estas decimas a los segundos del grafo; sin el archivo, rutea como antes.

    Layout (little-endian):
      header  'TDTS', u32 version=1, u32 nNodes, u32 nEdges
      tenths  i8[nEdges] (+pad)  segundos - segundos del .bin, en decimas (-5..5)
    """
    tenths = bytearray()
    for e in edges:
        s = float(e[4])
        entero = min(65535, int(round(s)))
        d = int(round((s - entero) * 10)) if s < 65535 else 0
        tenths.append(max(-127, min(127, d)) & 0xFF)
    with open(path, "wb") as f:
        f.write(b"TDTS" + struct.pack("<III", 1, len(node_list), len(edges)))
        f.write(_pad4(bytes(tenths)))
    return {"aristas": len(edges), "con_decimas": sum(1 for t in tenths if t)}


def write_prefabs(node_list, edges, prefab_ids, path, rotondas=None, senales=None, giros_exactos=False):
    """De que prefab es cada arista ("TDPF" v1), en un archivo aparte del
    grafo: la web toma como vuelta en U llegar a un nodo por una arista de un
    prefab y salir por otra del mismo (se sale del prefab ahi y se vuelve a
    entrar). El constructor ya no saca caminos que pasen por un tercer nodo
    del prefab (prefab_nav_paths), y sin esto la vuelta de Kiel (ProMods,
    22-10) quedaba por a -> c -> b, repartida en tres nodos.

    prefab_ids: un numero por arista, igual para las del mismo prefab (0 = una
    calle, un ferry). No se guarda el numero sino un color de 1 a 255 que no
    repite el de ningun prefab con el que comparte un nodo: un byte por
    arista, y en un nodo, mismo color es mismo prefab.

    rotondas: los prefab_ids que son rotondas (por el nombre del prefab,
    es_rotonda de build_route_graph). Van en una seccion al final, despues
    del color: la web de antes lee solo los nEdges bytes del color y no la
    ve (la version sigue en 1). Con una rotonda que la forma no reconoce (de
    tres brazos, con brazos ocultos), la web la marca igual.

    senales: por arista, None o {(desde, hasta): [(clase, fraccion)]} con los
    semaforos (clase 1, en la entrada del prefab: fraccion 0) y los pasos a
    nivel (clase 2) de cada sentido en que se recorre (semaforos.py). Van en
    otra seccion al final, despues de las rotondas si estan; la web de antes
    mira solo si lo que sigue al color es 'TDRB'.

    Layout (little-endian):
      header  'TDPF', u32 version=1, u32 nNodes, u32 nEdges
      color   u8[nEdges] (+pad)  0 = no es de un prefab
      opcional, si hay rotondas:
      'TDRB', u32 nEdges, marca u8[nEdges] (+pad)  bit 0 = arista de un prefab de rotonda
      opcional, si hay semaforos o pasos a nivel:
      'TDSG', u32 nEdges, u32 n,
        key   u32[n]  arista * 2 + sentido (0 = de a hacia b, 1 = de b hacia a), ordenadas
        clase u8[n] (+pad)  1 = semaforo, 2 = paso a nivel
        frac  u8[n] (+pad)  donde, de 0 (el comienzo de la arista en ese sentido) a 255 (el final)
      opcional, si giros_exactos (los prefabs tienen solo los giros del juego,
      relax_turns con sin_calle), siempre al final:
      'TDEX', u32 nEdges
    """
    por_nodo = {}
    for e, pid in zip(edges, prefab_ids):
        if pid:
            por_nodo.setdefault(int(e[0]), set()).add(pid)
            por_nodo.setdefault(int(e[1]), set()).add(pid)
    vecinos = {}
    for ps in por_nodo.values():
        for pid in ps:
            vecinos.setdefault(pid, set()).update(ps - {pid})
    color = {}
    for pid in sorted(vecinos, key=lambda x: (-len(vecinos[x]), x)):
        usados = {color[v] for v in vecinos[pid] if v in color}
        c = 1
        while c in usados:
            c += 1
        if c > 255:
            raise ValueError(f"prefab {pid}: mas de 255 colores")
        color[pid] = c
    colores = bytes(color.get(pid, 0) if pid else 0 for pid in prefab_ids)
    with open(path, "wb") as f:
        f.write(b"TDPF" + struct.pack("<III", 1, len(node_list), len(edges)))
        f.write(_pad4(colores))
        marcas = bytes(1 if (pid and rotondas and pid in rotondas) else 0 for pid in prefab_ids)
        if any(marcas):
            f.write(b"TDRB" + struct.pack("<I", len(edges)))
            f.write(_pad4(marcas))
        filas = []
        for idx, (e, sg) in enumerate(zip(edges, senales or [])):
            if not sg:
                continue
            a, b = int(e[0]), int(e[1])
            for (desde, hasta), lista in sg.items():
                sentido = 0 if (desde, hasta) == (a, b) else 1 if (desde, hasta) == (b, a) else None
                if sentido is None:
                    continue
                for clase, frac in lista:
                    filas.append((idx * 2 + sentido, int(round(max(0.0, min(1.0, frac)) * 255)), clase))
        filas.sort()
        if filas:
            f.write(b"TDSG" + struct.pack("<II", len(edges), len(filas)))
            f.write(_le(array("I", (k for k, _, _ in filas))).tobytes())
            f.write(_pad4(bytes(c for _, _, c in filas)))
            f.write(_pad4(bytes(fr for _, fr, _ in filas)))
        if giros_exactos:
            f.write(b"TDEX" + struct.pack("<I", len(edges)))
    return {"aristas": len(edges), "de_prefab": sum(1 for c in colores if c), "prefabs": len(color),
            "colores": max(color.values(), default=0), "de_rotonda": sum(marcas),
            "semaforos": sum(1 for f in filas if f[2] == 1), "pasos_a_nivel": sum(1 for f in filas if f[2] == 2)}


def write_lanes(node_list, edges, records, path):
    """Flechas de carril ("TDLN" v1), en un archivo aparte del grafo: las
    usa solo la guia (giro a giro) y no hace falta bajarlas para rutear.

    records: {(nodo a, nodo b): (carriles, mascara, flechas, giro)} por paso
    dirigido de un prefab (ver prefab_lane_table). Se guardan por indice de
    arista de ESTE grafo; nNodes y nEdges van en el encabezado para que la
    web descarte un archivo de otra corrida.

    Layout (little-endian, cada seccion alineada a 4 bytes):
      header  'TDLN', u32 version=1, u32 nNodes, u32 nEdges, u32 n (entradas)
      key     u32[n]    arista * 2 + sentido (0 = de a hacia b, 1 = de b hacia a), ordenadas
      lanes   u8[n]     carriles que entran al cruce
      mask    u8[n]     bit k = el carril k, de izquierda a derecha, lleva a la salida
      turn    u8[n]     flecha de la salida que se toma; + 64 si es seguir derecho
                        donde un carril que venia de antes se va por una salida
                        (CARRIL_QUE_SE_PIERDE en build_route_graph)
      arrows  u8[n*8]   flechas de cada carril (1 izquierda, 2 izquierda suave,
                        4 derecho, 8 derecha suave, 16 derecha, 32 vuelta en U)
    """
    entradas = []
    for idx, e in enumerate(edges):
        a, b, flags = int(e[0]), int(e[1]), int(e[3] or 0) & 3
        if flags & 1:
            continue  # ferry o tren
        rec = records.get((a, b))
        if rec:
            entradas.append((idx * 2, rec))
        if not flags & 2:
            rec = records.get((b, a))
            if rec:
                entradas.append((idx * 2 + 1, rec))
    entradas.sort(key=lambda x: x[0])
    keys = array("I", (k for k, _ in entradas))
    lanes = bytes(r[0] for _, r in entradas)
    mask = bytes(r[1] for _, r in entradas)
    turn = bytes(r[3] for _, r in entradas)
    arrows = bytearray()
    for _, r in entradas:
        fila = list(r[2])[:8]
        arrows.extend(bytes(fila + [0] * (8 - len(fila))))
    with open(path, "wb") as f:
        f.write(b"TDLN" + struct.pack("<IIII", 1, len(node_list), len(edges), len(entradas)))
        f.write(_le(keys).tobytes())
        f.write(_pad4(lanes)); f.write(_pad4(mask)); f.write(_pad4(turn))
        f.write(bytes(arrows))
    return {"entradas": len(entradas)}


def info(path):
    with open(path, "rb") as f:
        head = f.read(24)
    magic, ver, n, ne, nmid, ncomp = struct.unpack("<4sIIIII", head)
    print(f"{path}: magic={magic} v{ver} nodes={n} edges={ne} midPts={nmid} comps={ncomp}")


if __name__ == "__main__":
    if sys.argv[1] == "--info":
        info(sys.argv[2])
    else:
        g = json.load(open(sys.argv[1], encoding="utf-8"))
        print(write_bin(g["nodes"], g["edges"], sys.argv[2]))
