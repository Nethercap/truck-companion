"""Tests de "Build my map": que mods se arman, la huella, y como sirve el
servidor local el mapa armado."""
import http.client
import http.server
import json
import os
import shutil
import sys
import threading

import pytest

import i18n
import local_server
import map_builder

LOG = """00:00:02.700 : [mod_package_manager] Requesting Steam Workshop content..
00:00:04.900 : [fs] device D:/Steam/steamapps/common/American Truck Simulator/dlc_wa.scs mounted to base pool.
00:00:11.039 : [mods] Active 2 mods (local: 1, workshop: 1)
00:00:11.039 : [mods] Active workshop mod ID 123 (name: Western Canada Expansion v1.7.3, version: 1.7.3, author: JacobKazias)
00:00:11.039 : [mods] Active local mod Eastern_Canada (name: Eastern Canada Expansion v1.2.1, version: 1.2.1, author: JacobKazias)
00:00:11.040 : [fs] device D:/Steam/steamapps/workshop/content/270880/123/latest mounted to mod pool.
00:00:11.041 : [fs] device C:/Users/x/Documents/American Truck Simulator/mod/Eastern_Canada.scs mounted to mod pool.
"""


def test_rutas_de_los_mods_en_el_orden_en_que_el_juego_los_monta():
    rutas = map_builder.mounted_mod_paths(LOG)
    assert rutas == [os.path.normpath("D:/Steam/steamapps/workshop/content/270880/123/latest"),
                     os.path.normpath("C:/Users/x/Documents/American Truck Simulator/mod/Eastern_Canada.scs")]


# Asi escribe los mods ETS2 1.53 (Discord 12-11, jalihaag): "mounted." pelado, y
# el mod_package_manager en la linea siguiente. Recortado de su game.log.txt.
LOG_153 = """00:00:14.955 : [fs] device C:/Program Files (x86)/Steam/steamapps/common/Euro Truck Simulator 2/dlc_balt.scs mounted.
00:00:18.258 : [mods] Active 3 mods (local: 2, workshop: 1)
00:00:18.258 : [mods] Active local mod realpoland_map (name: Real Poland 1:1 - MAP, version: 0.02, author: x)
00:00:18.258 : [mods] Active local mod RPM - Map (name: RPM - Map, version: 1.2, author: RPM-Modding)
00:00:18.259 : [mods] Active workshop mod ID 3434968486 (name: Brighter Nights, version: 1.0, author: x)
00:00:18.701 : [hashfs] realpoland_map.scs: Created, 75 entries
00:00:18.701 : [fs] device C:/Users/x/Documents/Euro Truck Simulator 2/mod/realpoland_map.scs mounted.
00:00:18.701 : [mod_package_manager] Mod "Real Poland 1:1 - MAP" has been mounted. (package_name: realpoland_map, version: 0.02, source: User mods)
00:00:18.900 : [zipfs] RPM - Map.scs: Created, 4200 entries
00:00:18.901 : [fs] device C:/Users/x/Documents/Euro Truck Simulator 2/mod/RPM - Map.scs mounted.
00:00:18.901 : [mod_package_manager] Mod "RPM - Map" has been mounted. (package_name: RPM - Map, version: 1.2, source: User mods)
00:00:19.436 : [fs] device C:/Program Files (x86)/Steam/steamapps/workshop/content/227300/3434968486/universal mounted.
00:00:19.436 : [mod_package_manager] Mod "Brighter Nights" has been mounted. (package_name: mod_workshop_package.00000000CC8A6E06, version: 1.0, source: Steam Workshop)
00:00:25.000 : [fs] device C:/Program Files (x86)/Steam/steamapps/common/Euro Truck Simulator 2/dlc_feldbinder.scs mounted.
00:00:25.001 : [core] Loading profile
"""


def test_los_mods_de_un_juego_viejo_tambien_se_encuentran():
    """Sin esto Setup no ofrecia Build my map con ETS2 1.53: no habia ninguna
    linea "mounted to mod pool" y daba cero mods. Lo montado que no es un mod
    (un DLC, aun despues de la lista) sigue sin contar."""
    assert map_builder.mounted_mod_paths(LOG_153) == [
        os.path.normpath("C:/Users/x/Documents/Euro Truck Simulator 2/mod/realpoland_map.scs"),
        os.path.normpath("C:/Users/x/Documents/Euro Truck Simulator 2/mod/RPM - Map.scs"),
        os.path.normpath("C:/Program Files (x86)/Steam/steamapps/workshop/content/227300/3434968486/universal"),
    ]
    # Con los finales de linea de Windows tal cual (si alguien lo lee en binario).
    assert map_builder.mounted_mod_paths(LOG_153.replace("\n", "\r\n")) == map_builder.mounted_mod_paths(LOG_153)


def test_los_dlc_montados_antes_de_la_lista_de_mods_no_cuentan():
    assert not any("dlc_wa" in r for r in map_builder.mounted_mod_paths(LOG))


def test_sin_lista_de_mods_no_hay_datos():
    assert map_builder.mounted_mod_paths("00:00:01 : [sys] arranque\n") is None


def test_solo_cuenta_el_ultimo_perfil_cargado():
    otro = LOG + "00:05:00.000 : [mods] Active 0 mods (local: 0, workshop: 0)\n"
    assert map_builder.mounted_mod_paths(otro) == []


def test_la_huella_cambia_con_los_mods_y_con_su_orden(tmp_path):
    juego = tmp_path / "juego"
    juego.mkdir()
    (juego / "version.scs").write_bytes(b"1.61")
    a = tmp_path / "a.scs"
    b = tmp_path / "b.scs"
    a.write_bytes(b"aaa")
    b.write_bytes(b"bbbb")
    h1 = map_builder.fingerprint("ats", str(juego), [str(a), str(b)])
    assert h1 == map_builder.fingerprint("ats", str(juego), [str(a), str(b)])
    assert h1 != map_builder.fingerprint("ats", str(juego), [str(b), str(a)])
    assert h1 != map_builder.fingerprint("ets2", str(juego), [str(a), str(b)])
    b.write_bytes(b"bbbbb")  # el mod se actualizo
    assert h1 != map_builder.fingerprint("ats", str(juego), [str(a), str(b)])


def test_un_mapa_a_medias_no_cuenta(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    carpeta = tmp_path / "TruckDash" / "maps" / "ats-abc"
    carpeta.mkdir(parents=True)
    assert map_builder.built_map("ats", "abc") is None
    (carpeta / "manifest.json").write_text(json.dumps({"format": map_builder.map_format("ats"), "fingerprint": "abc"}))
    assert map_builder.built_map("ats", "abc")["dir"] == str(carpeta)
    (carpeta / "manifest.json").write_text(json.dumps({"format": map_builder.map_format("ats") - 1, "fingerprint": "abc"}))
    assert map_builder.built_map("ats", "abc") is None


def test_con_keep_local_map_sigue_el_ultimo_mapa_armado(tmp_path, monkeypatch):
    """Discord 15-12: cambiar un mod que no toca el mapa cambia la huella. Con el
    ajuste se usa el ultimo armado del juego, marcado; sin el, como antes. Ni un
    armado a medias, ni el resto de un rearmado, ni otro formato, ni otro juego."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    maps = tmp_path / "TruckDash" / "maps"
    assert map_builder.map_in_use("ats", "zzz", keep=True) is None

    def armado(nombre, fp, built, formato=None):
        carpeta = maps / nombre
        carpeta.mkdir(parents=True)
        (carpeta / "manifest.json").write_text(json.dumps({
            "format": map_builder.map_format("ats") if formato is None else formato,
            "fingerprint": fp, "built": built}))
    armado("ats-aaa", "aaa", "2026-12-01T10:00:00")
    armado("ats-bbb", "bbb", "2026-12-10T10:00:00")
    armado("ats-ccc", "ccc", "2026-12-14T10:00:00", formato=1)
    armado("ats-ddd.old", "ddd", "2026-12-14T11:00:00")
    armado("ets2-eee", "eee", "2026-12-15T10:00:00", formato=map_builder.map_format("ets2"))
    (maps / "ats-fff.part").mkdir()

    assert map_builder.map_in_use("ats", "zzz", keep=False) is None
    man = map_builder.map_in_use("ats", "zzz", keep=True)
    assert man["fingerprint"] == "bbb" and man["otherMods"] is True
    assert man["dir"] == str(maps / "ats-bbb")
    # El de estos mods gana aunque haya uno mas nuevo
    man = map_builder.map_in_use("ats", "aaa", keep=True)
    assert man["fingerprint"] == "aaa" and "otherMods" not in man


def test_el_album_de_un_mod_que_no_se_lee_queda_en_una_linea_con_su_mod():
    """build.log del 15-12 (PL Rebuilding 3.0.1): el armador ya no se corta en el
    album de fotos; lee los miradores del texto y avisa en una linea con el mod."""
    texto = """\
✖ error parsing def/photo_album/viewpoints.sui
✖ \tobjects_uid[]: 0x590B87B484000000
}
✖ [ { MismatchedTokenException: Expecting token of type --> RCurly <-- but found --> '[' <--
      at RecognizerEngine2.consumeInternalError (file:///C:/x/parser.mjs:15113:33)
    token:
     { image: '[',
       startLine: 7,
       endLine: 7 } } ]
⚠ skipping def/photo_album/viewpoints.sui (223_z1_PL_Rebuilding_3.0.1_def_4b2f41cf.scs) - failed to \
parse/validate; read 412 viewpoints from its text instead: Error
    at convertSiiToJson (file:///C:/x/parser.mjs:26808:11)
i parsed 412 viewpoints and photo trophies
"""
    assert _compactar(texto) == [
        "⚠ skipping def/photo_album/viewpoints.sui (223_z1_PL_Rebuilding_3.0.1_def_4b2f41cf.scs) - failed to "
        "parse/validate; read 412 viewpoints from its text instead: Error; MismatchedTokenException: Expecting "
        "token of type --> RCurly <-- but found --> '[' <-- (line 7: objects_uid[]: 0x590B87B484000000)",
        "i parsed 412 viewpoints and photo trophies",
    ]


def test_el_formato_va_por_juego(tmp_path, monkeypatch):
    """Las terminales de bus (3) y los iconos con la textura desde la raiz (4)
    son solo de ETS2: un mapa de ATS armado con el formato 2 sigue sirviendo, y
    su huella es la de antes; uno de ETS2 con el 2 o el 3 se vuelve a armar."""
    import hashlib
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert map_builder.map_format("ats") == 2
    assert map_builder.map_format("ets2") == 4
    juego = tmp_path / "juego"
    juego.mkdir()
    (juego / "version.scs").write_bytes(b"v")
    h = hashlib.sha1()
    h.update(b"2|ats|")
    h.update(map_builder._huella_de(str(juego / "version.scs")).encode())
    assert map_builder.fingerprint("ats", str(juego), []) == h.hexdigest()[:12]
    for game in ("ats", "ets2"):
        carpeta = tmp_path / "TruckDash" / "maps" / f"{game}-abc"
        carpeta.mkdir(parents=True)
        (carpeta / "manifest.json").write_text(json.dumps({"format": 2, "fingerprint": "abc"}))
    assert map_builder.built_map("ats", "abc") is not None
    assert map_builder.built_map("ets2", "abc") is None


def test_los_mods_van_al_parser_en_una_lista_y_no_separados_por_coma(tmp_path, monkeypatch):
    """Un mod con coma en el nombre se partia en dos y el parser no
    encontraba el primer pedazo (#142)."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(map_builder, "ensure_builder", lambda version, progress: str(tmp_path / "armador"))
    comandos = []

    def correr(cmd, log_path, cancel, env):
        comandos.append(cmd)
        raise map_builder.BuildCancelled()

    monkeypatch.setattr(map_builder, "_correr", correr)
    mods = [os.path.normpath("C:/x/mod/FREE-TM DAF 2021 XF, XG & XG+ Multicolor Skin_locked.scs"),
            os.path.normpath("D:/Steam/steamapps/workshop/content/227300/123/universal")]
    with pytest.raises(map_builder.BuildCancelled):
        map_builder.build_map("ets2", str(tmp_path / "juego"), mods, "1.5.36")
    lista = comandos[0][3]
    assert lista.startswith("@")
    with open(lista[1:], encoding="utf-8") as f:
        assert f.read().splitlines() == mods
    # Lo que la persona adjunta cuando falla tiene que decir con que mods
    log = os.path.join(os.path.dirname(lista[1:]), "build.log")
    with open(log, encoding="utf-8") as f:
        assert f"  {mods[0]}\n" in f.read()


# Un .sii salteado como lo escribe el parser de la 1.5.35, con sus colores
# (build.log de #135, 28-10: 922 de estos en un perfil de 292 mods)
SALTEADO = """\x1b[31m✖\x1b[39m error validating def/company/acc/out/ARCHIVO.sii
{
  "cargoDef": {
    ".ARCHIVO": {
      "cargo": ""
    }
  }
}
\x1b[31m✖\x1b[39m data/cargoDef/.ARCHIVO/cargo must match pattern "^cargo\\.[0-9a-zA-Z_.]{1,40}$"
\x1b[31m✖\x1b[39m [ { instancePath: \x1b[32m'/cargoDef/.ARCHIVO/cargo'\x1b[39m,
    schemaPath:
     \x1b[32m'#/properties/cargoDef/patternProperties/%5E%5C.%3F%5B0-9a-zA-Z_.%5D%7B1%2C40%7D%24/properties/cargo/pattern'\x1b[39m,
    keyword: \x1b[32m'pattern'\x1b[39m,
    params: { pattern: \x1b[32m'^cargo\\\\.[0-9a-zA-Z_.]{1,40}$'\x1b[39m },
    message: \x1b[32m'must match pattern "^cargo\\\\.[0-9a-zA-Z_.]{1,40}$"'\x1b[39m } ]
\x1b[33m⚠\x1b[39m skipping def/company/acc/out/ARCHIVO.sii - failed to parse/validate: \n\

    \x1b[90mat \x1b[39mconvertSiiToJson (\x1b[36m/C:/x/bin/parser.mjs:26788:9\x1b[39m)
    \x1b[90mat \x1b[39mprocessCompanyJson (\x1b[36m/C:/x/bin/parser.mjs:30072:19\x1b[39m)
    \x1b[90mat \x1b[39masync asyncRunEntryPointWithESMLoader (\x1b[36mnode:internal/modules/run_main:101:5\x1b[39m)
"""


def _salteado(archivo):
    return SALTEADO.replace("ARCHIVO", archivo)


def _compactar(texto):
    lineas = []
    filtro = map_builder.LogCompacto(lineas.append)
    for linea in texto.splitlines(keepends=True):
        filtro.linea(linea)
    filtro.cerrar()
    return lineas


def test_el_build_log_deja_cada_archivo_salteado_en_una_linea():
    """Con 27 lineas por archivo el log pasaba las 25.000 de mclo.gs y el
    error que corto el armado quedaba afuera (#135)."""
    texto = "adding base.scs\n" + _salteado("exhausts_c") + _salteado("seal_bearing") + "parsing map files...\n"
    assert _compactar(texto) == [
        "adding base.scs",
        "⚠ skipping def/company/acc/out/exhausts_c.sii - failed to parse/validate: "
        'data/cargoDef/.exhausts_c/cargo must match pattern "^cargo\\.[0-9a-zA-Z_.]{1,40}$"',
        "⚠ skipping def/company/acc/out/seal_bearing.sii - failed to parse/validate: "
        'data/cargoDef/.seal_bearing/cargo must match pattern "^cargo\\.[0-9a-zA-Z_.]{1,40}$"',
        "parsing map files...",
    ]


def test_un_archivo_que_corta_el_armado_queda_con_el_json_recortado():
    """Sin el aviso de que se saltea, el error de despues es el que importa:
    queda entero, con su pila."""
    adentro = [f'  "k{i}": {i},' for i in range(49)]
    fatal = ["file:///C:/x/bin/parser.mjs:26791", "  throw new Error();", "  ^", "", "Error",
             "    at convertSiiToJson (file:///C:/x/bin/parser.mjs:26791:9)", "", "Node.js v22.12.0"]
    texto = "\n".join(["\x1b[31m✖\x1b[39m error validating def/city/x.sii", "{", *adentro, "}",
                       "\x1b[31m✖\x1b[39m data must have required property 'name'",
                       "\x1b[31m✖\x1b[39m [ { instancePath: '',", "    keyword: 'required' } ]", *fatal]) + "\n"
    assert _compactar(texto) == [
        "✖ error validating def/city/x.sii", "{", *adentro[:19], "  ... (30 more lines)", "}",
        "✖ data must have required property 'name'", "✖ [ { instancePath: '',", "    keyword: 'required' } ]",
        *fatal]


def test_un_archivo_que_no_valida_y_no_se_saltea_no_se_junta_con_el_siguiente():
    texto = "\x1b[31m✖\x1b[39m error validating def/a.sii\n{\n}\n\x1b[31m✖\x1b[39m data must be object\n" + _salteado("b")
    lineas = _compactar(texto)
    assert lineas[:4] == ["✖ error validating def/a.sii", "{", "}", "✖ data must be object"]
    assert lineas[4:] == ["⚠ skipping def/company/acc/out/b.sii - failed to parse/validate: "
                          'data/cargoDef/.b/cargo must match pattern "^cargo\\.[0-9a-zA-Z_.]{1,40}$"']


def test_los_avisos_van_sin_su_pila():
    texto = ("\x1b[33m⚠\x1b[39m skipping def/city.mod.sii - could not read its @include list: Error: zlib\n"
             "\n    at leer (/C:/x/bin/parser.mjs:1:1)\n    at main (/C:/x/bin/parser.mjs:2:2)\n"
             "parsing map files...\n    at no es una pila de un aviso\n")
    assert _compactar(texto) == [
        "⚠ skipping def/city.mod.sii - could not read its @include list: Error: zlib",
        "parsing map files...",
        "    at no es una pila de un aviso",
    ]


# Un .sii que no se puede parsear, como lo escribe el parser de la 1.5.35
# (build.log de #135, 29-10: 6.072 de estos, archivos de ferry vacios con una
# llave de mas, SiiNunit { } } con CRLF)
NO_PARSEA = """\x1b[31m✖\x1b[39m error parsing def/ferry/connection/ARCHIVO.sii
\x1b[31m✖\x1b[39m }
\x1b[31m✖\x1b[39m [ { NotAllInputParsedException: Redundant input, expecting EOF but found: }
      at RecognizerEngine2.ruleFinallyStateUpdate (file:///C:/x/bin/parser.mjs:15062:29)
      at parseSii (file:///C:/x/bin/parser.mjs:26088:22)
    token:
     { image: \x1b[32m'}'\x1b[39m,
       startOffset: \x1b[33m18\x1b[39m,
       startLine: \x1b[33m5\x1b[39m,
       tokenType: \x1b[36m[Object]\x1b[39m },
    resyncedTokens: [],
    context: { ruleStack: [], ruleOccurrenceStack: [] } } ]
\x1b[33m⚠\x1b[39m skipping ferry connection ARCHIVO.sii - failed to parse/validate: \n\
\n\
    \x1b[90mat \x1b[39mconvertSiiToJson (\x1b[36m/C:/x/bin/parser.mjs:26768:11\x1b[39m)
    \x1b[90mat \x1b[39mprocessFerryJson (\x1b[36m/C:/x/bin/parser.mjs:30128:14\x1b[39m)
"""

# El que cortaba el armado de #135 el 29-10: comillas alemanas en un
# local_module de un mod. El parser muestra la linea y la que sigue (vacia por
# el CRLF); el aviso de que se saltea es del armador nuevo.
NO_PARSEA_LOCALE = """\x1b[31m✖\x1b[39m error parsing locale/de_de/local_module.trigger_actions.sii
\x1b[31m✖\x1b[39m \tval[]: „Zur Erinnerung: Unterstützt keine kostenpflichtigen Mods. Dies verstößt gegen die Endbenutzer-Lizenzvereinbarung von SCS Software.“\r
\r
\x1b[31m✖\x1b[39m [ { NoViableAltException: Expecting: one of these possible Token sequences:
    1. [AtInclude]
    2. [Property, Colon, Property, LCurly]
  but found: 'tzt'
      at ErrorHandler2.raiseNoAltException (file:///C:/x/bin/parser.mjs:15260:33)
    token:
     { image: \x1b[32m'tzt'\x1b[39m,
       startLine: \x1b[33m927\x1b[39m,
       tokenType: \x1b[36m[Object]\x1b[39m },
    resyncedTokens: [],
    context: { ruleStack: \x1b[36m[Array]\x1b[39m, ruleOccurrenceStack: \x1b[36m[Array]\x1b[39m } } ]
"""

FATAL = ["file:///C:/x/bin/parser.mjs:26768", "    throw new Error();", "          ^", "", "Error",
         "    at convertSiiToJson (file:///C:/x/bin/parser.mjs:26768:11)",
         "    at parseLocaleFiles (file:///C:/x/bin/parser.mjs:32368:20)", "", "Node.js v24.19.0"]


def test_un_archivo_que_no_se_puede_parsear_queda_en_una_linea():
    """Con 37 lineas por archivo, el build.log de #135 del 29-10 tenia 383 mil
    lineas: 205 mil aun compactando los que no validan."""
    texto = "adding base.scs\n" + NO_PARSEA.replace("ARCHIVO", "aomori_hakodate") \
        + NO_PARSEA.replace("ARCHIVO", "calais_kobe") + "parsing map files...\n"
    assert _compactar(texto) == [
        "adding base.scs",
        "⚠ skipping ferry connection aomori_hakodate.sii - failed to parse/validate: "
        "NotAllInputParsedException: Redundant input, expecting EOF but found: } (line 5: })",
        "⚠ skipping ferry connection calais_kobe.sii - failed to parse/validate: "
        "NotAllInputParsedException: Redundant input, expecting EOF but found: } (line 5: })",
        "parsing map files...",
    ]


def test_el_aviso_de_un_archivo_que_no_parsea_trae_lo_que_encontro_y_la_linea():
    aviso = ("\x1b[33m⚠\x1b[39m skipping locale/de_de/local_module.trigger_actions.sii"
             " - failed to parse/validate (trigger_actions.scs): \n\n    at convertSiiToJson (/C:/x:1:1)\n")
    assert _compactar("parsing locale files...\n" + NO_PARSEA_LOCALE + aviso) == [
        "parsing locale files...",
        "⚠ skipping locale/de_de/local_module.trigger_actions.sii - failed to parse/validate"
        " (trigger_actions.scs): NoViableAltException: Expecting: one of these possible Token sequences:"
        " ... but found: 'tzt' (line 927: val[]: „Zur Erinnerung: Unterstützt keine kostenpflichtigen Mods."
        " Dies verstößt gegen die Endbenutze...)",
    ]


def test_un_error_del_lexer_se_resume_con_su_mensaje():
    texto = ("\x1b[31m✖\x1b[39m error parsing def/city/x.sii\n"
             "\x1b[31m✖\x1b[39m [ { offset: 40,\n    line: 3,\n    column: 9,\n    length: 1,\n"
             "    message: 'unexpected character: ->„<- at offset: 40, skipped 1 characters.' } ]\n"
             "\x1b[33m⚠\x1b[39m skipping def/city/x.sii - failed to parse/validate: \n")
    assert _compactar(texto) == [
        "⚠ skipping def/city/x.sii - failed to parse/validate: "
        "unexpected character: ->„<- at offset: 40, skipped 1 characters.",
    ]


def test_un_archivo_que_no_parsea_y_corta_el_armado_queda_entero():
    """Es el error que hay que ver: sin el aviso de que se saltea, el bloque
    sale como vino, con el throw y su pila."""
    lineas = _compactar(NO_PARSEA_LOCALE + "\n".join(FATAL) + "\n")
    assert lineas[0] == "✖ error parsing locale/de_de/local_module.trigger_actions.sii"
    assert lineas[1].startswith("✖ \tval[]: „Zur Erinnerung")
    assert lineas[3] == "✖ [ { NoViableAltException: Expecting: one of these possible Token sequences:"
    assert "  but found: 'tzt'" in lineas
    assert lineas[-len(FATAL):] == FATAL
    assert len(lineas) == NO_PARSEA_LOCALE.count("\n") + len(FATAL)


def test_un_ferry_vacio_que_no_valida_queda_en_una_linea():
    """El JSON de un archivo sin nada es "{}" en una linea, y el aviso de los
    ferry nombra el archivo sin la carpeta (4.969 asi en #135)."""
    texto = ("\x1b[31m✖\x1b[39m error validating def/ferry/connection/calais_merak.sii\n{}\n"
             "\x1b[31m✖\x1b[39m data must have required property 'ferryConnection'\n"
             "\x1b[31m✖\x1b[39m [ { instancePath: '',\n    schemaPath: '#/required',\n    keyword: 'required',\n"
             "    params: { missingProperty: 'ferryConnection' },\n"
             "    message: \"must have required property 'ferryConnection'\" } ]\n"
             "\x1b[33m⚠\x1b[39m skipping ferry connection calais_merak.sii - failed to parse/validate: \n\n"
             "    at convertSiiToJson (/C:/x:1:1)\n")
    assert _compactar(texto) == [
        "⚠ skipping ferry connection calais_merak.sii - failed to parse/validate: "
        "data must have required property 'ferryConnection'",
    ]


def test_el_aviso_de_otro_archivo_no_cierra_el_bloque():
    otro = NO_PARSEA.replace("ARCHIVO", "aomori_hakodate").replace(
        "skipping ferry connection aomori_hakodate.sii", "skipping ferry connection hakodate_aomori.sii")
    lineas = _compactar(otro)
    assert lineas[0] == "✖ error parsing def/ferry/connection/aomori_hakodate.sii"
    assert lineas[-1] == "⚠ skipping ferry connection hakodate_aomori.sii - failed to parse/validate: "


def _programa(tmp_path, cuerpo):
    script = tmp_path / "parser.py"
    script.write_text(cuerpo, encoding="utf-8")
    return [sys.executable, str(script)]


def test_correr_pasa_la_salida_del_armador_por_el_filtro(tmp_path):
    salida = _salteado("tyres") + "\x1b[31m✖\x1b[39m Error: se corto\n"
    cmd = _programa(tmp_path, f"import sys\nsys.stdout.buffer.write({salida.encode('utf-8')!r})\nsys.exit(3)\n")
    log = tmp_path / "build.log"
    with pytest.raises(RuntimeError, match=r"parser\.py failed \(exit 3\)"):
        map_builder._correr(cmd, str(log), threading.Event(), dict(os.environ))
    assert log.read_text(encoding="utf-8").splitlines()[2:] == [
        "⚠ skipping def/company/acc/out/tyres.sii - failed to parse/validate: "
        'data/cargoDef/.tyres/cargo must match pattern "^cargo\\.[0-9a-zA-Z_.]{1,40}$"',
        "✖ Error: se corto",
    ]


@pytest.mark.skipif(not shutil.which("node"), reason="sin node en esta maquina")
@pytest.mark.parametrize("programa, error", [
    ("'x'.repeat(2 ** 29);", "RangeError: Invalid string length"),
    ("import { constants } from 'node:buffer';\nBuffer.alloc(constants.MAX_STRING_LENGTH + 1).toString();",
     "ERR_STRING_TOO_LONG"),
])
def test_un_tope_de_v8_no_se_muestra_como_un_error_comun(tmp_path, programa, error):
    """Con node de verdad. Mas memoria no lo arregla: Setup tiene que decirlo y no
    solo "parser.mjs failed"."""
    script = tmp_path / "parser.mjs"
    script.write_text(programa, encoding="utf-8")
    log = tmp_path / "build.log"
    with pytest.raises(RuntimeError, match="parser.mjs: this map is too big") as exc:
        map_builder._correr([shutil.which("node"), str(script)], str(log), threading.Event(), dict(os.environ))
    assert "fewer map mods" in str(exc.value) and str(log) in str(exc.value)
    assert error in log.read_text(encoding="utf-8")


def test_el_tope_de_un_map_tambien_cuenta(tmp_path):
    cmd = _programa(tmp_path, "import sys\nprint('RangeError: Map maximum size exceeded')\nsys.exit(1)\n")
    with pytest.raises(RuntimeError, match="too big"):
        map_builder._correr(cmd, str(tmp_path / "build.log"), threading.Event(), dict(os.environ))


def test_el_texto_del_tope_en_un_paso_que_termina_bien_no_es_un_error(tmp_path):
    cmd = _programa(tmp_path, "print('Invalid string length')\n")
    map_builder._correr(cmd, str(tmp_path / "build.log"), threading.Event(), dict(os.environ))


def test_cancelar_corta_el_paso_aunque_no_escriba_nada(tmp_path):
    cmd = _programa(tmp_path, "import sys, time\nprint('arranco', flush=True)\ntime.sleep(60)\n")
    log = tmp_path / "build.log"
    cancel = threading.Event()
    threading.Timer(1.0, cancel.set).start()
    with pytest.raises(map_builder.BuildCancelled):
        map_builder._correr(cmd, str(log), cancel, dict(os.environ))
    texto = log.read_text(encoding="utf-8")
    assert "arranco" in texto
    assert texto.splitlines()[-1] == map_builder.LOG_CANCELADO


@pytest.mark.parametrize("total_gb, limite", [
    (None, 8192),  # fuera de Windows, o si falla la consulta: el de siempre
    (4, 8192), (7.9, 8192), (12, 8192),  # nunca menos que el de siempre
    (15.9, 12288), (16, 12288),  # Windows da un poco menos que lo que dice la caja
    (24, 20480),
    (28, 24576), (31.9, 24576), (64, 24576), (128, 24576),  # el tope
])
def test_el_limite_de_memoria_sale_de_la_ram_de_la_pc(total_gb, limite):
    assert map_builder.node_memory_mb(total_gb) == limite


def test_la_memoria_de_esta_pc():
    if sys.platform != "win32":
        assert map_builder.total_memory_gb() is None and map_builder.free_memory_gb() is None
        return
    total = map_builder.total_memory_gb()
    assert 0 < map_builder.free_memory_gb() <= total


def _node_o_saltear():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    return node


# Se queda sin heap de verdad: con 32 MB de limite tarda menos de un segundo
SIN_HEAP = ("const a = [];\nconsole.log('parsing europe sector files...');\n"
            "for (;;) a.push({ n: a.length, s: 'x'.repeat(8) + a.length });\n")
MENSAJE_SIN_HEAP = "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory"


def test_node_de_verdad_sin_heap_es_falta_de_memoria(tmp_path):
    script = tmp_path / "parser.mjs"
    script.write_text(SIN_HEAP, encoding="utf-8")
    log = tmp_path / "build.log"
    env = dict(os.environ, NODE_OPTIONS="--max-old-space-size=32")
    with pytest.raises(map_builder.BuildOutOfMemory, match=r"parser\.mjs ran out of memory \(exit "):
        map_builder._correr([_node_o_saltear(), str(script)], str(log), threading.Event(), env)
    texto = log.read_text(encoding="utf-8")
    assert "parsing europe sector files..." in texto
    assert "JavaScript heap out of memory" in texto
    # Lo que suma "Report a problem" alcanza para ver el error
    assert "JavaScript heap out of memory" in map_builder.build_log_tail(str(log))


def test_un_armado_de_verdad_sin_memoria_usa_el_limite_y_lo_anota(tmp_path, monkeypatch):
    """build_map con un armador cuyo parser se queda sin heap: si NODE_OPTIONS
    no le llegara a node, este tardaria mucho mas y usaria GB."""
    _node_o_saltear()
    bin_ = tmp_path / "armador" / "bin"
    bin_.mkdir(parents=True)
    (bin_ / "parser.mjs").write_text(SIN_HEAP, encoding="utf-8")
    (bin_ / "generator.mjs").write_text("", encoding="utf-8")
    (bin_ / "tiles.mjs").write_text("", encoding="utf-8")
    monkeypatch.setenv("TRUCKDASH_MAP_BUILDER", str(tmp_path / "armador"))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(map_builder, "node_memory_mb", lambda total_gb: 32)
    monkeypatch.setattr(map_builder, "total_memory_gb", lambda: 15.9)
    monkeypatch.setattr(map_builder, "free_memory_gb", lambda: 9.0)
    with pytest.raises(map_builder.BuildOutOfMemory):
        map_builder.build_map("ats", str(tmp_path / "juego"), [str(tmp_path / "mod.scs")], "1.5.37")
    log = os.path.join(map_builder.maps_dir(), os.listdir(map_builder.maps_dir())[0], "build.log")
    with open(log, encoding="utf-8") as f:
        lineas = f.read().splitlines()
    linea = "Memory: 15.9 GB total, 9.0 GB free, builder limit 32 MB"
    assert lineas[0] == linea
    assert lineas[1] == "Mods (1):"
    assert any("JavaScript heap out of memory" in lin for lin in lineas)
    assert map_builder.build_log_tail(log, lineas=3).splitlines()[-1] == linea


def test_sin_saber_la_memoria_el_log_igual_dice_el_limite():
    assert (map_builder._linea_de_memoria(None, None, 8192)
            == "Memory: ? GB total, ? GB free, builder limit 8192 MB")


@pytest.mark.parametrize("linea", [
    MENSAJE_SIN_HEAP,
    "FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory",
    "FATAL ERROR: Zone Allocation failed - process out of memory",
    "# Fatal JavaScript out of memory: Ineffective mark-compacts near heap limit",
    "RangeError: Array buffer allocation failed",
    "Error: ENOMEM: not enough memory, read",
])
def test_lo_que_dice_node_al_quedarse_sin_memoria(linea):
    filtro = map_builder.LogCompacto(lambda texto: None)
    filtro.linea("\x1b[31m" + linea + "\x1b[39m\r\n")
    assert filtro.sin_memoria


@pytest.mark.parametrize("linea", [
    "✖ Error: ENOENT: no such file or directory",
    "RangeError: Invalid string length",  # otro tope, no se arregla cerrando programas
    "⚠ skipping def/memory/out_of.sii - failed to parse/validate: memory",
])
def test_otros_errores_no_son_falta_de_memoria(linea):
    filtro = map_builder.LogCompacto(lambda texto: None)
    filtro.linea(linea)
    assert not filtro.sin_memoria


def test_quedarse_sin_memoria_en_medio_de_un_archivo_que_no_valida_queda_en_el_log():
    """Adentro del JSON, lo que pasa de LOG_JSON_LINEAS se recorta."""
    lineas = []
    filtro = map_builder.LogCompacto(lineas.append)
    filtro.linea("✖ error validating def/company/acc/out/tyres.sii")
    filtro.linea("{")
    for i in range(map_builder.LOG_JSON_LINEAS + 5):
        filtro.linea(f'  "campo{i}": {i},')
    filtro.linea(MENSAJE_SIN_HEAP)
    filtro.cerrar()
    assert filtro.sin_memoria
    assert lineas[-1] == MENSAJE_SIN_HEAP


def test_un_paso_que_falla_por_otra_cosa_no_es_falta_de_memoria(tmp_path):
    cmd = _programa(tmp_path, "import sys\nprint('Error: se corto', flush=True)\nsys.exit(1)\n")
    with pytest.raises(RuntimeError, match=r"parser\.py failed \(exit 1\)") as error:
        map_builder._correr(cmd, str(tmp_path / "build.log"), threading.Event(), dict(os.environ))
    assert not isinstance(error.value, map_builder.BuildOutOfMemory)


def test_el_texto_sin_salir_con_error_no_corta_el_armado(tmp_path):
    """El parser muestra lineas de los .sii de los mods: el texto solo no alcanza."""
    cmd = _programa(tmp_path, f"print({MENSAJE_SIN_HEAP!r}, flush=True)\n")
    map_builder._correr(cmd, str(tmp_path / "build.log"), threading.Event(), dict(os.environ))


def test_el_texto_de_sin_memoria_esta_en_todas_las_lenguas():
    ingles = i18n._STRINGS["en"]["local_map_out_of_memory"]
    for lang, textos in i18n._STRINGS.items():
        assert textos.get("local_map_out_of_memory"), lang
        assert lang == "en" or textos["local_map_out_of_memory"] != ingles, lang


def test_limpiar_un_armado_que_fallo_deja_lo_del_reporte_y_nada_de_otros(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    maps = tmp_path / "TruckDash" / "maps"
    for carpeta in ("ats-a.part", "ats-b.part", "ets2-a.part", "ats-c"):
        (maps / carpeta / "parser" / "icons").mkdir(parents=True)
        (maps / carpeta / "parser" / "usa-nodes.json").write_text("[]", encoding="utf-8")
        (maps / carpeta / "build.log").write_text("✖ Error: se corto\n", encoding="utf-8")
        (maps / carpeta / "mods.txt").write_text("mod.scs\n", encoding="utf-8")
        (maps / carpeta / "route-graph-local_ats.json").write_text("{}", encoding="utf-8")
    map_builder.limpiar_armados_fallidos("ats")
    for carpeta in ("ats-a.part", "ats-b.part"):
        assert sorted(os.listdir(maps / carpeta)) == ["build.log", "mods.txt"]
    # Otro juego y un mapa terminado no se tocan
    assert (maps / "ets2-a.part" / "parser" / "usa-nodes.json").exists()
    assert (maps / "ats-c" / "parser" / "usa-nodes.json").exists()
    # El reporte sigue encontrando el log, y borrar lo demas no cambia su hora
    assert map_builder.failed_build_log({"game": "ats", "step": "error", "started": 0}).endswith("build.log")


def test_limpiar_sin_carpeta_de_mapas_no_falla(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    map_builder.limpiar_armados_fallidos("ats")


def _build_log(tmp_path, nombre, hora, texto="✖ Error: se corto\n"):
    carpeta = tmp_path / "TruckDash" / "maps" / nombre
    carpeta.mkdir(parents=True)
    log = carpeta / "build.log"
    log.write_text(texto, encoding="utf-8")
    os.utime(log, (hora, hora))
    return str(log)


def test_el_reporte_toma_el_build_log_del_armado_que_fallo_en_esta_sesion(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    ahora = 1_800_000_000
    _build_log(tmp_path, "ats-viejo.part", ahora - 3600)
    otro_juego = _build_log(tmp_path, "ets2-def.part", ahora + 60)
    fallo = {"game": "ats", "step": "error", "error": "parser.mjs failed (exit 1)", "running": False, "started": ahora}
    # Fallo la descarga del armador: el .part de ahora no tiene build.log y
    # el de antes es de otro armado
    assert map_builder.failed_build_log(fallo) is None
    nuevo = _build_log(tmp_path, "ats-abc.part", ahora + 30)
    assert map_builder.failed_build_log(fallo) == nuevo
    assert map_builder.failed_build_log({**fallo, "game": "ets2"}) == otro_juego
    for paso in ("done", "cancelled", "parser"):
        assert map_builder.failed_build_log({**fallo, "step": paso, "error": None}) is None


def test_despues_de_reiniciar_el_reporte_toma_el_part_si_fue_el_ultimo_armado(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    ahora = 1_800_000_000
    assert map_builder.failed_build_log(None, ahora) is None  # sin carpeta de mapas
    _build_log(tmp_path, "ets2-bueno", ahora - 7200)
    part = _build_log(tmp_path, "ats-abc.part", ahora - 3600)
    assert map_builder.failed_build_log(None, ahora) == part
    # Hace mas de una semana: ya es otro problema
    assert map_builder.failed_build_log(None, ahora + map_builder.BUILD_LOG_MAX_EDAD_S) is None
    # Despues salio bien otro armado (su build.log queda en el mapa terminado)
    _build_log(tmp_path, "ets2-nuevo", ahora - 60)
    assert map_builder.failed_build_log(None, ahora) is None


def test_un_armado_cancelado_no_deja_gigas_en_el_disco(tmp_path, monkeypatch):
    """Lo intermedio pesa GB y el proximo armado empieza de cero. Queda el
    build.log, que dice que este armado no fallo (failed_build_log)."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(map_builder, "ensure_builder", lambda version, progress: str(tmp_path / "armador"))

    def correr(cmd, log_path, cancel, env):
        part = os.path.dirname(log_path)
        with open(os.path.join(part, "parser", "usa-cities.json"), "w", encoding="utf-8") as f:
            f.write("[]")
        with open(os.path.join(part, "route-graph-local_ats.json"), "w", encoding="utf-8") as f:
            f.write("{}")
        raise map_builder.BuildCancelled()

    monkeypatch.setattr(map_builder, "_correr", correr)
    with pytest.raises(map_builder.BuildCancelled):
        map_builder.build_map("ats", str(tmp_path / "juego"), [str(tmp_path / "mod.scs")], "1.5.37")
    carpetas = os.listdir(map_builder.maps_dir())
    assert len(carpetas) == 1 and carpetas[0].endswith(".part")
    assert sorted(os.listdir(os.path.join(map_builder.maps_dir(), carpetas[0]))) == ["build.log", "mods.txt"]


def _carpeta(ruta, **archivos):
    ruta.mkdir(parents=True)
    for nombre, texto in archivos.items():
        (ruta / nombre).write_text(texto)
    return str(ruta)


def test_armar_de_nuevo_reemplaza_el_mapa(tmp_path):
    final = _carpeta(tmp_path / "ats-abc", manifest="viejo", sobra="x")
    nuevo = _carpeta(tmp_path / "ats-abc.part", manifest="nuevo")
    map_builder._poner_en_su_lugar(nuevo, final)
    assert sorted(os.listdir(tmp_path)) == ["ats-abc"]
    assert os.listdir(final) == ["manifest"]
    assert (tmp_path / "ats-abc" / "manifest").read_text() == "nuevo"
    # Sin uno de antes, como siempre
    otro = _carpeta(tmp_path / "ets2-def.part", manifest="otro")
    map_builder._poner_en_su_lugar(otro, str(tmp_path / "ets2-def"))
    assert sorted(os.listdir(tmp_path)) == ["ats-abc", "ets2-def"]


def test_armar_de_nuevo_espera_a_que_el_tablero_suelte_el_archivo(tmp_path, monkeypatch):
    """Windows no deja mover la carpeta con un archivo abierto, y el servidor local
    abre el .pmtiles en cada pedido del tablero."""
    final = _carpeta(tmp_path / "ats-abc", manifest="viejo")
    nuevo = _carpeta(tmp_path / "ats-abc.part", manifest="nuevo")
    de_verdad, veces = os.replace, []

    def replace(a, b):
        veces.append((a, b))
        if len(veces) in (1, 3):  # no deja apartar el viejo, ni despues entrar el nuevo
            raise PermissionError(5, "Access is denied")
        de_verdad(a, b)

    monkeypatch.setattr(map_builder, "REEMPLAZO_ESPERA_S", 0)
    monkeypatch.setattr(map_builder.os, "replace", replace)
    map_builder._poner_en_su_lugar(nuevo, final)
    assert len(veces) == 4
    assert sorted(os.listdir(tmp_path)) == ["ats-abc"]
    assert (tmp_path / "ats-abc" / "manifest").read_text() == "nuevo"


def test_si_no_se_puede_reemplazar_queda_el_mapa_de_antes(tmp_path, monkeypatch):
    final = _carpeta(tmp_path / "ats-abc", manifest="viejo")
    nuevo = _carpeta(tmp_path / "ats-abc.part", manifest="nuevo")
    de_verdad = os.replace

    def replace(a, b):
        if a == nuevo:
            raise PermissionError(5, "Access is denied")
        de_verdad(a, b)

    monkeypatch.setattr(map_builder, "REEMPLAZO_INTENTOS", 3)
    monkeypatch.setattr(map_builder, "REEMPLAZO_ESPERA_S", 0)
    monkeypatch.setattr(map_builder.os, "replace", replace)
    with pytest.raises(PermissionError):
        map_builder._poner_en_su_lugar(nuevo, final)
    assert sorted(os.listdir(tmp_path)) == ["ats-abc", "ats-abc.part"]
    assert (tmp_path / "ats-abc" / "manifest").read_text() == "viejo"


def test_un_resto_de_un_rearmado_no_deja_afuera_otro_mapa(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    maps = tmp_path / "TruckDash" / "maps"
    for i, nombre in enumerate(("ats-otro", "ats-abc.123.old", "ats-abc")):
        _carpeta(maps / nombre, manifest="x")
        os.utime(maps / nombre, (1000 + i, 1000 + i))
    map_builder.prune_old_maps("ats", "abc")
    assert sorted(os.listdir(maps)) == ["ats-abc", "ats-otro"]


def test_la_version_que_ve_la_web_cambia_al_armar_de_nuevo(monkeypatch):
    """La huella (los mods) es la misma y los archivos no: con el mismo ?v= el
    tablero seguia con el indice del .pmtiles de antes. Un mapa de antes de la
    1.5.47 no trae "build" y va con su huella. El relay acepta de 6 a 16 hex."""
    import re
    import tray_client
    mapa = {"fingerprint": "45cb161739e4", "variant": "local_ats", "built": "2026-11-23T18:55:46", "cities": 1236,
            "mods": ["x"], "companyIcons": 3}
    monkeypatch.setattr(tray_client.state, "local_maps", {"ats": mapa})
    antes = tray_client.local_maps_summary()
    assert antes == {"ats": mapa}
    monkeypatch.setattr(tray_client.state, "local_maps", {"ats": {**mapa, "build": "0123456789ab"}})
    ahora = tray_client.local_maps_summary()
    assert ahora["ats"]["fingerprint"] == "0123456789ab" and "build" not in ahora["ats"]
    assert re.fullmatch(r"[0-9a-f]{6,16}", ahora["ats"]["fingerprint"])


def test_armar_de_nuevo_avisa_que_cambio_aunque_los_mods_sean_los_mismos(monkeypatch, tmp_path):
    import tray_client
    monkeypatch.setattr(tray_client.state, "mounted_mods", {"ats": ["mod.scs"], "ets2": None})
    monkeypatch.setattr(tray_client.state, "local_maps", {})
    monkeypatch.setattr(tray_client, "game_dir_for", lambda game: str(tmp_path))
    monkeypatch.setattr(local_server, "local_map_dirs", {})
    mapa = {"fingerprint": "abc", "built": "2026-11-23T18:55:46", "dir": str(tmp_path)}
    monkeypatch.setattr(map_builder, "built_map", lambda game, fp: dict(mapa))
    assert tray_client.refresh_local_maps() is True
    assert tray_client.refresh_local_maps() is False
    mapa["built"] = "2026-11-24T20:00:00"
    assert tray_client.refresh_local_maps() is True


def test_un_armado_que_falla_guarda_su_log(tmp_path, monkeypatch):
    """Es lo que suma "Report a problem" (failed_build_log)."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(map_builder, "ensure_builder", lambda version, progress: str(tmp_path / "armador"))

    def correr(cmd, log_path, cancel, env):
        raise RuntimeError("parser.mjs failed (exit 1)")

    monkeypatch.setattr(map_builder, "_correr", correr)
    with pytest.raises(RuntimeError):
        map_builder.build_map("ats", str(tmp_path / "juego"), [str(tmp_path / "mod.scs")], "1.5.37")
    carpeta = os.path.join(map_builder.maps_dir(), os.listdir(map_builder.maps_dir())[0])
    assert os.path.isfile(os.path.join(carpeta, "build.log"))


def test_un_armado_cancelado_no_va_al_reporte_despues_de_reiniciar(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    ahora = 1_800_000_000
    _build_log(tmp_path, "ats-abc.part", ahora - 60, f"$ node parser.mjs\narranco\n{map_builder.LOG_CANCELADO}\n\n")
    assert map_builder.failed_build_log(None, ahora) is None


def test_el_final_del_build_log_para_el_reporte(tmp_path):
    """Solo el final, sin las lineas vacias de abajo y con las largas
    recortadas, aunque el log pese mas de lo que se lee."""
    log = tmp_path / "build.log"
    relleno = "".join(f"⚠ skipping def/ferry/f{i}.sii - failed to parse\n" for i in range(3000))
    error = ["Error: ENOENT: no such file or directory, stat 'C:\\mod\\FREE-TM DAF 2021 XF'",
             "    at Object.statSync (node:fs:1795:25)", "x" * 500]
    log.write_text(relleno + "\n".join(error) + "\n\n\n", encoding="utf-8")
    assert log.stat().st_size > 64 * 1024
    final = map_builder.build_log_tail(str(log), lineas=5, ancho=100).splitlines()
    assert final == ["⚠ skipping def/ferry/f2998.sii - failed to parse", "⚠ skipping def/ferry/f2999.sii - failed to parse",
                     *error[:2], "x" * 100 + "..."]
    assert map_builder.build_log_tail(str(tmp_path / "no-esta.log")) == ""


def test_el_final_del_build_log_lleva_la_memoria_aunque_este_lejos(tmp_path):
    """Es la primera linea, y el reporte suma solo las ultimas. Va al final:
    issue_url recorta de arriba."""
    log = tmp_path / "build.log"
    memoria = "Memory: 31.9 GB total, 12.7 GB free, builder limit 24576 MB"
    log.write_text(memoria + "\n" + "".join(f"linea {i}\n" for i in range(100)), encoding="utf-8")
    assert map_builder.build_log_tail(str(log), lineas=2).splitlines() == ["linea 98", "linea 99", memoria]
    # Si ya esta entre las ultimas, una sola vez
    log.write_text(memoria + "\nlinea 0\n", encoding="utf-8")
    assert map_builder.build_log_tail(str(log)).splitlines() == [memoria, "linea 0"]


def _servidor(tmp_path):
    carpeta = tmp_path / "mapa"
    (carpeta / "vector").mkdir(parents=True)
    (carpeta / "vector" / "local_ats.pmtiles").write_bytes(bytes(range(256)) * 4)
    (carpeta / "local_ats").mkdir()
    (carpeta / "local_ats" / "Cities.json").write_text("[]")
    local_server.local_map_dirs["ats"] = str(carpeta)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), local_server._StaticHandler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _pedir(srv, path, headers=None, metodo="GET"):
    c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
    c.request(metodo, path, headers=headers or {})
    r = c.getresponse()
    return r, r.read()


def test_el_mapa_local_se_sirve_por_rangos(tmp_path):
    srv = _servidor(tmp_path)
    try:
        r, cuerpo = _pedir(srv, "/localmap/ats/vector/local_ats.pmtiles", {"Range": "bytes=10-19"})
        assert r.status == 206
        assert r.getheader("Content-Range") == "bytes 10-19/1024"
        assert cuerpo == bytes(range(10, 20))
        r, cuerpo = _pedir(srv, "/localmap/ats/vector/local_ats.pmtiles", {"Range": "bytes=-4"})
        assert r.status == 206 and cuerpo == bytes(range(252, 256))
        r, cuerpo = _pedir(srv, "/localmap/ats/local_ats/Cities.json?v=abc", {"Origin": "https://trucksim-dash.com"})
        assert r.status == 200 and cuerpo == b"[]"
        # trucksim-dash.com en la misma PC lee el mapa armado; otra web no (19-10)
        assert r.getheader("Access-Control-Allow-Origin") == "https://trucksim-dash.com"
        r, _ = _pedir(srv, "/localmap/ats/local_ats/Cities.json", {"Origin": "https://evil.example"})
        assert r.status == 200 and r.getheader("Access-Control-Allow-Origin") is None
    finally:
        srv.shutdown()


def test_el_mapa_local_no_sale_de_su_carpeta(tmp_path):
    (tmp_path / "secreto.txt").write_text("no")
    srv = _servidor(tmp_path)
    try:
        assert _pedir(srv, "/localmap/ats/../secreto.txt")[0].status == 404
        assert _pedir(srv, "/localmap/ets2/vector/local_ets2.pmtiles")[0].status == 404
        assert _pedir(srv, "/localmap/ats/")[0].status == 404
    finally:
        srv.shutdown()


def test_preflight_de_red_privada(tmp_path):
    srv = _servidor(tmp_path)
    try:
        r, _ = _pedir(srv, "/localmap/ats/vector/local_ats.pmtiles", {"Origin": "https://trucksim-dash.com",
                      "Access-Control-Request-Private-Network": "true"}, "OPTIONS")
        assert r.status == 204
        assert r.getheader("Access-Control-Allow-Private-Network") == "true"
        assert r.getheader("Access-Control-Allow-Origin") == "https://trucksim-dash.com"
    finally:
        srv.shutdown()


def test_el_mapa_local_sirve_los_logos_como_png(tmp_path):
    """El buscador los usa en un <img>: con octet-stream no es seguro que el
    navegador los muestre."""
    srv = _servidor(tmp_path)
    (tmp_path / "mapa" / "company-icons").mkdir()
    (tmp_path / "mapa" / "company-icons" / "mod_co.png").write_bytes(b"\x89PNG")
    try:
        r, cuerpo = _pedir(srv, "/localmap/ats/company-icons/mod_co.png", {"Origin": "https://trucksim-dash.com"})
        assert r.status == 200 and cuerpo == b"\x89PNG"
        assert r.getheader("Content-Type") == "image/png"
        assert r.getheader("Access-Control-Allow-Origin") == "https://trucksim-dash.com"
    finally:
        srv.shutdown()


def test_copia_los_logos_de_las_empresas(tmp_path):
    """Los de las empresas del mapa, mods incluidos (en R2 solo estan los de
    las variantes publicadas); no los cientos de iconos que no son empresas."""
    parser = tmp_path / "parser"
    (parser / "icons").mkdir(parents=True)
    for nombre in ("wal_mkt", "mod_co", "gas_ico", "sin_uso"):
        (parser / "icons" / f"{nombre}.png").write_bytes(nombre.encode())
    (parser / "usa-pois.json").write_text(json.dumps([
        {"x": 1, "y": 2, "type": "company", "icon": "wal_mkt", "cityToken": "a"},
        {"x": 3, "y": 4, "type": "company", "icon": "wal_mkt", "cityToken": "b"},
        {"x": 5, "y": 6, "type": "company", "icon": "mod_co", "cityToken": "c"},
        {"x": 7, "y": 8, "type": "company", "icon": "sin_png", "cityToken": "c"},
        {"x": 9, "y": 9, "type": "company", "icon": "../fuera", "cityToken": "c"},
        {"x": 9, "y": 9, "type": "facility", "icon": "gas_ico"},
    ]))
    destino = tmp_path / "mapa" / "company-icons"
    assert map_builder.copy_company_icons(str(parser), "usa", str(destino)) == 2
    assert sorted(os.listdir(destino)) == ["mod_co.png", "wal_mkt.png"]
    assert (destino / "mod_co.png").read_bytes() == b"mod_co"
    # Sin datos del parser no se rompe el armado: el mapa sale sin logos.
    assert map_builder.copy_company_icons(str(tmp_path / "nada"), "usa", str(tmp_path / "otro")) == 0


def test_pois_completa_ciudades_sin_nombre():
    """Empresas en ciudades que el parser no lista (Gulfport de C2C, Rusia
    de ETS2): sin nombre, buscar la ciudad no daba nada (Discord 10-10)."""
    from mapbuild import pois
    datos = {"companies": [[0, 0, "a", "A", "gulfport"], [0, 0, "b", "B", "v_novgorod"],
                           [0, 0, "c", "C", "nueva_ciudad"], [0, 0, "d", "D", "austin"]],
             "cities": {"austin": "Austin"}}
    assert pois.fill_missing_cities(datos) == ["gulfport", "nueva_ciudad", "v_novgorod"]
    assert datos["cities"] == {"austin": "Austin", "gulfport": "Gulfport",
                               "v_novgorod": "Veliky Novgorod", "nueva_ciudad": "Nueva Ciudad"}


def test_pois_surtidores_solo_para_auto(tmp_path):
    """Los techos de surtidores para auto (ATS 1.61) van con su propio codigo:
    en camion no se entra, y la web mandaba a un camion a la de Spearfish
    (Discord 12-10). Una parada de camiones tiene los dos techos; el de
    camion sigue siendo "g". En ETS2 no se maneja auto: todo es "g"."""
    import json
    from mapbuild import pois
    surtidores = [
        {"x": -31035, "y": -34508, "type": "facility", "icon": "gas_ico", "prefabPath": "prefab/gas/us_gas_gp_car_2rows_roof.ppd"},
        {"x": -28960, "y": -30470, "type": "facility", "icon": "gas_ico", "prefabPath": "prefab/gas/us_gas_driver_car_4rows_roof_rt.ppd"},
        {"x": -28990, "y": -30490, "type": "facility", "icon": "gas_ico", "prefabPath": "prefab/gas/us_gas_driver_truck_5rows_roof.ppd"},
        {"x": 5000, "y": 5000, "type": "facility", "icon": "gas_ico", "prefabPath": "prefab/gas/us_gas_station_trigger_only_rt.ppd"},
        {"x": 9000, "y": 9000, "type": "facility", "icon": "gas_ico"},
    ]
    (tmp_path / "usa-pois.json").write_text(json.dumps(surtidores))
    datos = pois.build(str(tmp_path), "usa")
    assert sorted(datos["facilities"]) == sorted([
        [-31035, -34508, "f"], [-28960, -30470, "f"], [-28990, -30490, "g"], [5000, 5000, "g"], [9000, 9000, "g"],
    ])
    (tmp_path / "europe-pois.json").write_text(json.dumps(surtidores))
    assert {f[2] for f in pois.build(str(tmp_path), "europe")["facilities"]} == {"g"}


def test_pois_sin_el_surtidor_de_los_garajes(tmp_path):
    """Cada garaje trae un surtidor en el prefab y salia como estacion de
    servicio, comprado o no; en el juego solo anda en los garajes propios
    agrandados, y la web no sabe cuales son (Discord 23-10). Se saca el del
    mismo prefab que el garaje, con la carpeta que sea (mods); el de una
    estacion de al lado queda."""
    import json
    from mapbuild import pois
    (tmp_path / "usa-pois.json").write_text(json.dumps([
        {"x": 100, "y": 100, "type": "facility", "icon": "garage_large_ico", "prefabUid": "g1", "prefabPath": "prefab/garage_player/garage_medium_01.ppd"},
        {"x": 120, "y": 130, "type": "facility", "icon": "gas_ico", "prefabUid": "g1", "prefabPath": "prefab/garage_player/garage_medium_01.ppd"},
        {"x": 5000, "y": 100, "type": "facility", "icon": "garage_large_ico", "prefabUid": "g2", "prefabPath": "prefab/garage/c2c_garage.ppd"},
        {"x": 5020, "y": 110, "type": "facility", "icon": "gas_ico", "prefabUid": "g2", "prefabPath": "prefab/garage/c2c_garage.ppd"},
        {"x": 250, "y": 100, "type": "facility", "icon": "gas_ico", "prefabUid": "e1", "prefabPath": "prefab/gas/us_gas_driver_truck_5rows_roof.ppd"},
    ]))
    datos = pois.build(str(tmp_path), "usa")
    assert sorted(datos["facilities"]) == sorted([[100, 100, "r"], [5000, 100, "r"], [250, 100, "g"]])


def test_pois_empresa_con_el_icono_aparte(tmp_path):
    """Con el centro de los muelles (company-points del taller), el icono va
    como 6.o y 7.o elemento: es la entrada del patio y ahi termina la ruta del
    trabajo (reporte #52, NBFC de Calais). Sin muelles, la fila de siempre."""
    import json
    from mapbuild import pois
    (tmp_path / "europe-pois.json").write_text(json.dumps([
        {"x": -30243.2, "y": -4910.6, "type": "company", "icon": "nbfc", "label": "NBFC", "cityToken": "calais"},
        {"x": -30086.9, "y": -4880.2, "type": "company", "icon": "lkwlog", "label": "LkwLog GmbH", "cityToken": "calais"},
        {"x": -29899.3, "y": -4903.5, "type": "company", "icon": "stokes", "label": "Stokes", "cityToken": "calais"},
    ]))
    puntos = {"nbfc|calais": [-30161, -4884], "stokes|calais": [-29899, -4904]}
    datos = pois.build(str(tmp_path), "europe", puntos)
    assert datos["companies"] == [
        [-30161, -4884, "nbfc", "NBFC", "calais", -30243, -4911],
        [-30087, -4880, "lkwlog", "LkwLog GmbH", "calais"],
        [-29899, -4904, "stokes", "Stokes", "calais"],
    ]


def test_pois_guarda_el_estado_de_cada_ciudad(tmp_path):
    """Tres Jackson en ATS + C2C: sin el estado, en el buscador de la web no
    se sabia cual era cual (Discord 11-10)."""
    import json
    from mapbuild import pois
    (tmp_path / "usa-pois.json").write_text(json.dumps([
        {"x": 10, "y": 20, "type": "company", "icon": "wal_mkt", "label": "Wallbert", "cityToken": "jackson_ms"},
    ]))
    (tmp_path / "usa-cities.json").write_text(json.dumps([
        {"token": "jackson", "name": "Jackson", "countryToken": "wyoming", "x": 0, "y": 0},
        {"token": "jackson_ms", "name": "Jackson", "countryToken": "mississippi", "x": 9, "y": 9},
        {"token": "sin_estado", "name": "Sin Estado", "x": 5, "y": 5},
    ]))
    datos = pois.build(str(tmp_path), "usa")
    assert datos["countries"] == {"jackson": "wyoming", "jackson_ms": "mississippi"}
    assert datos["cities"]["jackson_ms"] == "Jackson"


def test_pois_guarda_las_areas_de_ciudad(tmp_path):
    """Adentro de las cajas de ciudad el juego va a 1:3: sin ellas la web
    media Rockford a 1:20 y daba 25,5 mi con el GPS del juego en 4,0
    (Discord 14-10). Van las ocultas tambien, y una caja angosta no queda
    en 0 de ancho al redondear."""
    import json
    from mapbuild import pois
    (tmp_path / "usa-pois.json").write_text(json.dumps([
        {"x": 10, "y": 20, "type": "company", "icon": "wal_mkt", "label": "Wallbert", "cityToken": "rockford"},
    ]))
    (tmp_path / "usa-cities.json").write_text(json.dumps([
        {"token": "rockford", "name": "Rockford", "x": 0, "y": 0, "areas": [
            {"x": 26158.07, "y": -17487.24, "width": 337.18, "height": 329.42, "hidden": True},
            {"x": 100.6, "y": 200.2, "width": 0.4, "height": 50, "hidden": False},
            {"x": 5, "y": 5, "width": 0, "height": 10},
            {"x": 5, "y": 5},
        ]},
        {"token": "sin_areas", "name": "Sin Areas", "x": 5, "y": 5},
    ]))
    datos = pois.build(str(tmp_path), "usa")
    assert datos["areas"] == [[26158, -17488, 338, 331], [100, 200, 1, 51]]
    (tmp_path / "usa-cities.json").write_text(json.dumps([{"token": "a", "name": "A", "x": 0, "y": 0}]))
    assert "areas" not in pois.build(str(tmp_path), "usa")


def test_pois_guarda_el_largo_de_los_ferrys(tmp_path):
    """El GPS del juego de un trabajo de bus cuenta cada ferry por el largo de
    los datos del juego, y el grafo lo tiene en linea recta (reporte #67,
    Patras -> Argostoli). Uno por par de terminales, aunque venga de los dos
    lados; una conexion sin largo o con un largo raro no va. Solo ETS2."""
    import json
    from mapbuild import pois
    (tmp_path / "europe-pois.json").write_text(json.dumps([
        {"x": 10, "y": 20, "type": "company", "icon": "stokes", "label": "Stokes", "cityToken": "patras"},
    ]))
    (tmp_path / "europe-ferries.json").write_text(json.dumps([
        {"token": "patras", "x": 41000.4, "y": 70100.6, "connections": [
            {"token": "argostoli", "x": 39500.2, "y": 69800.7, "distance": 131, "time": 300},
            {"token": "bari", "x": 30000, "y": 60000, "distance": None},
            {"token": "ancona", "x": 20000, "y": 50000, "distance": 0},
        ]},
        {"token": "argostoli", "x": 39500.2, "y": 69800.7, "connections": [
            {"token": "patras", "x": 41000.4, "y": 70100.6, "distance": 131},
        ]},
    ]))
    datos = pois.build(str(tmp_path), "europe")
    assert datos["ferries"] == [[41000, 70101, 39500, 69801, 131]]
    (tmp_path / "usa-pois.json").write_text((tmp_path / "europe-pois.json").read_text())
    (tmp_path / "usa-ferries.json").write_text((tmp_path / "europe-ferries.json").read_text())
    assert "ferries" not in pois.build(str(tmp_path), "usa")


def test_nombres_de_ruta_con_el_cartelito():
    """Rockford es la Business US-20 (West State St) y el tablero decia
    "Keep right onto US-20" (Discord 14-10): el cartelito BUSINESS de abajo
    del escudo se perdia."""
    from mapbuild.extract_road_names import sign_labels
    a = "/def/sign/atlas/"
    # Los carteles de Rockford, tal cual vienen del parser
    assert sign_labels([a + "us_20.sii", "<sub scale=1.16>E</sub>AST", "BUSINESS", "/font/sign/us_sign_b.font"]) == ["US-20 Bus"]
    assert sign_labels([a + "us_20.sii", "BUSINESS", "/font/sign/us_sign_b.font", "WEST"]) == ["US-20 Bus"]
    assert sign_labels([a + "us_20.sii", "EAST", a + "small_arrow_10.sii"]) == ["US-20"]
    # Las dos manos en un cartel: los dos cartelitos, uno por escudo
    assert sign_labels([a + "us_20.sii", a + "us_20.sii", "BUSINESS", "BUSINESS", "EAST", "WEST"]) == ["US-20 Bus"]
    # Varias rutas: el cartelito es del escudo de antes, si no hay otro texto en el medio
    assert sign_labels([a + "us_61.sii", "BUSINESS", a + "us_67.sii"]) == ["US-61 Bus", "US-67"]
    assert sign_labels([a + "us_60.sii", "BUSINESS", a + "us_67.sii", "BUSINESS"]) == ["US-60 Bus", "US-67 Bus"]
    assert sign_labels([a + "us_75.sii", "BUSINESS", "Council Bluffs", a + "is_29.sii", "SOUTH"]) == ["US-75 Bus", "I-29"]
    assert sign_labels([a + "us_75.sii", "Council Bluffs", "BUSINESS", a + "is_29.sii"]) == ["US-75", "I-29"]
    # Una sola ruta: el cartelito es de ella aunque este arriba del escudo
    assert sign_labels(["TRUCK", a + "us_277.sii", "SOUTH"]) == ["US-277 Truck"]
    assert sign_labels(["ALTERNATE", "TO", a + "us_16.sii"]) == ["US-16 Alt"]
    # El cartelito en el nombre del sprite, y las variantes de dibujo que antes no se leian
    assert sign_labels([a + "us_71b.sii"]) == ["US-71 Bus"]
    assert sign_labels([a + "us_65b_2.sii"]) == ["US-65 Bus"]
    assert sign_labels([a + "us_16a.sii"]) == ["US-16 Alt"]
    assert sign_labels([a + "us_14_alt.sii"]) == ["US-14 Alt"]
    assert sign_labels([a + "us_54_bus_nm_2.sii"]) == ["US-54 Bus"]
    assert sign_labels([a + "us_66_h_nm.sii"]) == ["US-66 Hist"]
    assert sign_labels([a + "us_30_historic_or.sii"]) == ["US-30 Hist"]
    assert sign_labels([a + "bu_80.sii"]) == ["I-80 Bus"]
    assert sign_labels([a + "bu_10_white.sii"]) == ["I-10 Bus"]
    assert sign_labels([a + "is_35e_w.sii"]) == ["I-35E"]
    assert sign_labels([a + "is_69w.sii"]) == ["I-69W"]
    for variante in ("us_385_2", "us_50_guide", "us_101_ca_guide_2", "us_54_black", "us_97_ca"):
        assert sign_labels([a + variante + ".sii"]) == ["US-" + variante.split("_")[1]]
    assert sign_labels([a + "is_40_2.sii", a + "is_580_ca.sii"]) == ["I-40", "I-580"]
    # Lo que no es escudo de ruta no da nombre
    assert sign_labels([a + "ca_shields.sii", "US  Bus  20", "West  State  St"]) == []
    assert sign_labels(None) == []


def test_nombres_de_ruta_extract_deduplica_por_cartel(tmp_path):
    import json
    from mapbuild import extract_road_names
    carteles = [
        {"x": 26862.4, "y": -20129.6, "textItems": ["/def/sign/atlas/us_20.sii", "WEST", "BUSINESS"]},
        {"x": 26862.4, "y": -20129.6, "textItems": ["/def/sign/atlas/us_20.sii", "WEST", "BUSINESS"]},
        {"x": 27279, "y": -19323, "textItems": ["EAST", "/def/sign/atlas/us_20.sii"]},
        {"textItems": ["/def/sign/atlas/us_20.sii"]},
    ]
    entrada, salida = tmp_path / "usa-signs.json", tmp_path / "road-names.json"
    entrada.write_text(json.dumps(carteles))
    extract_road_names.main(["", str(entrada), str(salida)])
    assert json.loads(salida.read_text()) == [
        {"x": 26862.4, "y": -20129.6, "label": "US-20 Bus", "kind": "road"},
        {"x": 27279, "y": -19323, "label": "US-20", "kind": "road"},
    ]
