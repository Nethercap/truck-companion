"""
Genera docs/data/pois-<variante>.json para cada variante de R2 a partir del
output del parser de truckermudgeon/maps. La logica vive en
client/mapbuild/pois.py, que el cliente usa tambien para el mapa armado en la
PC; aca solo se recorren las variantes y se suman los puntos de trabajo de
las empresas (company-points-<variante>.json del taller).

Uso (rutas relativas a D:\\ets2-companion, ver VARIANTS):
  python tools/build_pois.py
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSER_ROOT = os.path.dirname(ROOT)  # D:\ets2-companion
OUT_DIR = os.path.join(ROOT, "docs", "data")

sys.path.insert(0, os.path.join(ROOT, "client"))
from mapbuild import pois as mapbuild_pois  # noqa: E402
from mapbuild.pois import FACILITY_CODES  # noqa: E402,F401  (lo importa check_map_data.py)

# variante de mapa en la web -> (carpeta del parser, prefijo)
VARIANTS = {
    "ats": ("parser-output-ats", "usa"),  # ATS 1.62.1.1 (1.62.2.0 da el mismo mapa)
    # ATS 1.61.2.0, el mapa de antes de la 1.62: no se vuelve a parsear (en
    # el taller no hay parser-output-ats_161), queda el json publicado
    "ats_161": ("parser-output-ats_161", "usa"),
    "ats_c2c": ("parser-output-ats_c2c", "usa"),  # Coast to Coast 2.24.62.1 (ATS 1.62.2)
    "ats_promods": ("parser-output-ats_promods", "usa"),  # ProMods Canada 1.71
    "ats_c2c_promods": ("parser-output-ats_c2c_promods", "usa"),  # C2C 2.24.62.1 + ProMods Canada 1.71
    "ats_reforma": ("parser-output-ats_reforma", "usa"),  # Reforma 3.0.4.162 + Mega Resources + Sierra Nevada 1.21
    "ats_reforma_c2c_promods": ("parser-output-ats_reforma_c2c_promods", "usa"),  # Reforma 3.0.4 + C2C + ProMods Canada + OtherMaps Patch 42
    "ats_canada": ("parser-output-ats_canada", "usa"),  # Western Canada Expansion 1.7.4 + Eastern 1.2.2
    "ats_c2c_canada": ("parser-output-ats_c2c_canada", "usa"),  # C2C 2.24.62.1 + Western/Eastern Canada + sus conectores C2C (1.7.3/1.2.1)
    "ats_expansion": ("parser-output-ats_expansion", "usa"),  # ATS Expansion 24.0 (Sineptorro, ATS 1.62)
    "ats_c2c_expansion": ("parser-output-ats_c2c_expansion", "usa"),  # C2C 2.24.62.1 + ATS Expansion 24.0 (este arriba)
    "ets2": ("parser-output-ets2", "europe"),  # ETS2 1.62.2.1 (con Islandia)
    # ETS2 1.61.1.0, para quien volvio a la 1.61 en Steam
    "ets2_161": ("parser-output-ets2_161", "europe"),
    "ets2_promods": ("parser-output-ets2_promods", "europe"),  # ProMods 2.85 + ME 2.85 + Maghreb 1.05 + TGS 1.71 (ETS2 1.62.3; RusMap y Roextended siguen en 2.84)
    "ets2_promods_rusmap": ("parser-output-ets2_promods_rusmap", "europe"),  # + RusMap 2.61 + conector 2.84/2.61
    "ets2_promods_roex": ("parser-output-ets2_promods_roex", "europe"),  # ProMods + Roextended Hybrid 1.61 v3 + ROEX53PMME284
    "ets2_promods_rusmap_roex": ("parser-output-ets2_promods_rusmap_roex", "europe"),  # + RusMap + ROEX53RM261
    "ets2_gu": ("parser-output-ets2_gu", "europe"),  # Grand Utopia 1.21 (standalone, ETS2 1.62.3)
    "ets2_eugu": ("parser-output-ets2_eugu", "europe"),  # European Grand Utopia 1.13 + GU 1.21 (ETS2 1.62.3)
    "ets2_promods_eugu": ("parser-output-ets2_promods_eugu", "europe"),  # ProMods 2.85 + EUGU 1.13 (+ su parche para ProMods)
    "ets2_tmp": ("parser-output-ets2_tmp", "europe"),  # TruckersMP (sede TMP + CD road)
}


def build(variant, folder, prefix):
    # Puntos de trabajo por empresa. Si el archivo no esta (variante todavia
    # no procesada en esta maquina), se cae al icono y no se rompe nada.
    work_points = {}
    wp_path = os.path.join(PARSER_ROOT, f"company-points-{variant}.json")
    if os.path.exists(wp_path):
        with open(wp_path, encoding="utf-8") as f:
            work_points = json.load(f)
    pois = mapbuild_pois.build(os.path.join(PARSER_ROOT, folder), prefix, work_points)
    if pois is None:
        # variante todavia no parseada en esta maquina: se conserva el json publicado
        print(f"  {variant}: sin {folder}/{prefix}-pois.json, se saltea")
        return
    out_path = os.path.join(OUT_DIR, f"pois-{variant}.json")
    mapbuild_pois.write(pois, out_path)
    facilities, atlas = pois["facilities"], pois.get("atlas") or []
    autos = sum(1 for f in facilities if f[2] == "c")
    extra = (f", {len(atlas)} atlas" if atlas else "") + (f", {autos} car parking" if autos else "")
    print(f"  {variant}: {len(facilities)} facilities, {len(pois['companies'])} companies{extra} -> {os.path.getsize(out_path) // 1024}KB")


if __name__ == "__main__":
    for variant, (folder, prefix) in VARIANTS.items():
        build(variant, folder, prefix)
