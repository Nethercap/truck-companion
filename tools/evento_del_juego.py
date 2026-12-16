"""Las zonas de evento del juego instalado, para `GAME_EVENT_AREAS` de pure.js.

Los eventos de SCS (Navidad, Halloween) son una zona aparte, lejos del mapa, a
la que se entra por un portal: sus sectores van en otra carpeta de `map/`
(`map/event2023` para Winterland) y el juego la anuncia en
`map/<mapa>.external.sii` con la caja del mapa del juego para esa zona
(`ui_map_camera_min` y `_max`). Su ciudad y su pais van en archivos propios de
`def/` (`city.xmas2023.sii`, `country.xmas2023.sii`): el pais trae `pos`, y una
ciudad de un pais con `pos` adentro de la caja es del evento. El parser de
mapas lee un solo `.mbd` y nunca la ve.

Uso:
    python tools/evento_del_juego.py "<carpeta de ETS2 o ATS>" [...]

Escribe cada zona como va en pure.js. Sin zona (el evento termino y el parche
que la saco ya salio), no escribe nada. Solo lee: nunca toca el juego.
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "client"))

from juego.montaje import montar_juego  # noqa: E402
from juego.sii import SiiIlegible, leer_unidades, texto_de  # noqa: E402


def _unidades(fs, ruta):
    datos = fs.leer(ruta)
    if datos is None:
        return []

    def incluir(otra):
        d = fs.leer(otra)
        return texto_de(d) if d is not None else None

    try:
        return leer_unidades(texto_de(datos), incluir, ruta)
    except SiiIlegible as exc:
        print(f"  {ruta}: no se pudo leer ({exc})", file=sys.stderr)
        return []


def _xz(valor):
    """(x, z) de un vector del .sii: (x, y, z) o (x, z)."""
    if isinstance(valor, (list, tuple)):
        if len(valor) >= 3:
            return float(valor[0]), float(valor[2])
        if len(valor) == 2:
            return float(valor[0]), float(valor[1])
    return None


def _archivos(fs, carpeta, empieza, termina):
    listado = fs.carpeta(carpeta)
    if not listado:
        return []
    return sorted(f"{carpeta}/{n}" for n in listado.archivos
                  if n.lower().startswith(empieza) and n.lower().endswith(termina))


def zonas(carpeta_juego):
    """Las zonas de evento del juego: [{name, cities, minX, maxX, minZ, maxZ, root}]."""
    fs = montar_juego(carpeta_juego)
    try:
        cajas = []
        for ruta in _archivos(fs, "map", "", ".external.sii"):
            for u in _unidades(fs, ruta):
                lo, hi = _xz(u.get("ui_map_camera_min")), _xz(u.get("ui_map_camera_max"))
                if lo and hi:
                    cajas.append({"root": u.get("map_root_path"), "desde": ruta,
                                  "minX": min(lo[0], hi[0]), "maxX": max(lo[0], hi[0]),
                                  "minZ": min(lo[1], hi[1]), "maxZ": max(lo[1], hi[1])})
        if not cajas:
            return []
        paises = {}
        for ruta in _archivos(fs, "def", "country", ".sii"):
            for u in _unidades(fs, ruta):
                if u.tipo == "country_data":
                    paises[u.nombre.split(".")[-1]] = (u.get("name"), _xz(u.get("pos")))
        ciudades = []
        for ruta in _archivos(fs, "def", "city", ".sii"):
            for u in _unidades(fs, ruta):
                if u.tipo == "city_data":
                    ciudades.append((u.nombre.split(".")[-1], u.get("city_name"), u.get("country")))
        salida = []
        for c in cajas:
            adentro = lambda p: p and c["minX"] <= p[0] <= c["maxX"] and c["minZ"] <= p[1] <= c["maxZ"]
            del_evento = {tok for tok, (_, pos) in paises.items() if adentro(pos)}
            suyas = [(tok, nombre) for tok, nombre, pais in ciudades if pais in del_evento]
            nombre = (suyas[0][1] if suyas else None) or next(
                (paises[p][0] for p in sorted(del_evento) if paises[p][0]), None) or str(c["root"])
            salida.append({"name": nombre, "cities": sorted(t for t, _ in suyas),
                           "minX": c["minX"], "maxX": c["maxX"], "minZ": c["minZ"], "maxZ": c["maxZ"],
                           "root": c["root"], "desde": c["desde"]})
        return salida
    finally:
        fs.cerrar()


def _numero(v):
    return str(int(v)) if float(v).is_integer() else repr(v)


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    for carpeta in argv:
        print(f"{carpeta}:")
        encontradas = zonas(carpeta)
        if not encontradas:
            print("  sin zona de evento")
        for z in encontradas:
            print(f"  {z['desde']} -> {z['root']}")
            print("  { name: '%s', cities: [%s], minX: %s, maxX: %s, minZ: %s, maxZ: %s },"
                  % (z["name"], ", ".join(f"'{c}'" for c in z["cities"]),
                     _numero(z["minX"]), _numero(z["maxX"]), _numero(z["minZ"]), _numero(z["maxZ"])))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
