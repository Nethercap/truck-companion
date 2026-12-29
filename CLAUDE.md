# Truck Dash: reglas para cambiar el codigo

Cliente Python (`client/`, TruckDash.exe) que lee la telemetria del plugin y
la manda al relay (`backend/main.py`, Railway, se despliega solo desde main)
y al servidor LAN (`client/local_server.py`). La web (`docs/`) es GitHub Pages.
Los comentarios y los tests van en castellano, como el resto del codigo.

## Antes de dar algo por terminado

- Web: `node --test docs/app/test_pure.js`, `python tools/check_pois.py`,
  `python tools/build_variants_js.py --check`, `node --check` del .js tocado,
  `node tools/check_web_syntax.js`.
  Relay: `python -m pytest backend/test_main.py`. Cliente: `python -m pytest client/`.
- Tests del relay con websockets: siempre con el fixture `client` (un solo
  event loop para todas las conexiones). Un `TestClient` suelto corre cada
  conexion en su propio thread y los tests se cuelgan a veces en CI.
- Todo cambio en `docs/` sube `CACHE_NAME` en `docs/app/sw.js` y el `?v=`
  de `docs/{app,account,dash,overlay,vtc}/index.html` y del APP_SHELL (mismo token en todos).
- El `?v=` tiene que seguir siendo fecha y letra (`20261106c`): con el, una pestana
  abierta se entera de que hay web nueva (`checkWebUpdate`, `webUpdateAction`, cada 30
  min). Lee el de `app.js` en `sw.js`, y en LAN el de `index.html` de la copia del
  cliente y el `sw.js` del sitio: la copia se baja solo al arrancar el cliente, asi
  que ahi dice que lo reinicies. Antes una pestana seguia horas en la version con que
  se abrio (reporte #29, 07-11, ShadE). No recarga sola, y no sale en `?cab=1`.
  Si el cliente no pudo bajar la copia (`copia_vieja` de `local_server.py`, `webCopy` en
  el session_state LAN), no dice "reinicia" sino que la PC no la puede bajar, con un boton
  al sitio con el codigo, y Setup lo dice con el error (`lan_copy_old`): una PC no llegaba
  a trucksim-dash.com desde el 16-11 y su tablet siguio con esa copia (Discord 21-11).
- /dash/ anda desde iOS 12 (Safari 12.1, iPad Mini 2): lo que carga (`pure.js`,
  `i18n*.js`, `dash/*.js`) va sin `??`, `?.`, campos de clase ni lookbehind, y el CSS
  de /dash/ sin `clamp()` (va `max(a, min(b, c))`). `node tools/check_web_syntax.js`
  lo controla. El mapa (/app/) pide iOS 15.4 por MapLibre 5; al subir MapLibre, revisar
  el aviso de navegador viejo del final de `docs/app/index.html`.
- La logica de decision va en `docs/app/pure.js` con su test, no suelta en
  app.js: la mayoria de los bugs del 10-10 estaban en app.js, donde no hay tests.
- Cambios de cliente: anotarlos en CHANGELOG.md (seccion de la proxima
  version) y no publicar release sin que lo pida el maintainer. Web y relay
  salen apenas pasa CI.
- El .exe se arma con `client/requirements-build.txt` (versiones exactas con
  hash, `--require-hashes`), no con `requirements.txt`: al tocar ese, regenerar
  el otro con el comando de su encabezado (`test_requirements_build.py` falla
  si no). El bootloader de PyInstaller se compila en el runner (`--no-binary
  pyinstaller` con `PYINSTALLER_COMPILE_BOOTLOADER=1`) y
  `tools/bootloader_propio.py` falla si vuelve el de la rueda: el precompilado
  es el que marcan los antivirus (issue #2, Sabsik en la 1.5.37, 08-11).
- La guia (`docs/guide/`) tiene su propio `?v=` en `docs/guide/index.html`:
  subirlo al tocar `text.js`, `text_extra.js` o `guide.css`. Las 8 lenguas
  llevan las mismas secciones (`test_guide.js`).

## VTC (24-11)

- Paginas en `docs/vtc/` (directorio, empresa `/vtc/?TAG`, fundar, invitacion), sobre la
  API de cuentas (`/vtc/*` de truckdash-loginapp; el plan es `vtc-plan.md` de ese repo).
  Las reglas las decide la API: aca se muestran sus respuestas. Apagadas en produccion
  hasta que la API tenga `VTC_ABIERTO=1` (o el usuario en `VTC_BETA`): `/vtc/me` dice
  `enabled` y sin eso no hay link en la cuenta. Abierta a todos (`VTC_ABIERTO=1`) es la
  beta: las paginas llevan el aviso (`betaAviso`, con el link a Discord) y la marca
  `.betaTag` en el link de la cuenta, y siguen con `noindex`. Al salir de beta se sacan
  las tres cosas.
- Lo que escribe la gente entra al DOM como texto: todo nodo se arma con `el()` de
  `vtc.js` (append, nunca innerHTML). Los links de una empresa los valida la API.
- Textos en `docs/vtc/i18n.js`, los ocho idiomas en el mismo archivo.
  `node --test docs/vtc/test_vtc.js` controla claves, huecos y los motivos que devuelve
  la API: uno nuevo alla va en su lista y en los ocho idiomas.
- `qr.js` es propio (la web no carga JS de terceros) y se compara con la libreria de
  Python que usa el cliente. `tarjeta.js` solo dibuja; el logo es el icono del servidor
  de Discord (con CORS; si no carga, va el tag).
- El modo (los trabajos cuentan para la empresa o son personales) vive en la API
  (`vtc_members.mode`) y alcanza al viaje abierto. El cliente lo lee y lo cambia con su
  token (`client/vtc.py`: cada 5 min con el juego en vivo, al tomar un trabajo, al abrir
  Setup), lo muestra en la bandeja y en Setup, y lo manda en `client_status.vtc`. El chip
  de la tarjeta del viaje (`vtcChipView`) pide `set_vtc_mode` con el modo, no un toggle;
  contesta el `client_status` siguiente, o `command_result` con `action: 'vtc_mode'` si no
  se pudo. Que la API no conteste no es dejar la empresa: queda lo ultimo que se supo. El
  aviso de "este trabajo es personal" sale al tomarlo (`createVtcJobNotice`); de un bus la
  clave son las puntas de la linea, porque el destino cambia en cada parada. `/dash/` y la
  app nativa todavia no lo muestran.
- Pestana Mapa (27-11, etapa 2): los recorridos de los viajes que cuentan para la empresa
  (`GET /vtc/{tag}/map`, solo miembros; de los personales nada), un color por chofer.
  `mapa.js` es el mapa de la cuenta (`account.js`, "mapa de todo") sin compartir codigo:
  MapLibre se carga al abrir la pestana y se cierra al salir (`VtcMapa.cerrar` en
  `pintarEmpresa`). El CSS de MapLibre se carga despues y pone `position: relative` a
  `.maplibregl-map`: un contenedor con `position: absolute` necesita un selector mas
  especifico, o queda de alto 0 y el mapa se dibuja escondido.
- Mapa en vivo de la empresa (27-11, decisiones 4 y 5 del plan): la API firma un pase de
  12 minutos (`vtc_pase.py` de truckdash-loginapp, en `/vtc/me?live_pass=1`) con la clave
  `VTC_PASS_KEY`, que va igual en los dos servicios de Railway (API y relay). El cliente lo
  lee con la misma consulta de siempre (`client/vtc.py`, cada 5 min con el juego) y lo manda
  al relay como `{"type": "vtc_pass"}` solo en modo empresa (`pase_para_relay`); el relay lo
  verifica (`vtc_pass_valido`, copia de la de la API con un ejemplo comun en las dos pruebas),
  no lo reenvia a las pestanas y sirve `/ws/vtcmap/{id de la empresa}`: con el pase de un
  miembro, todos con nombre; sin pase, lo publico segun `pub` del pase (apagado, anonimo a
  250 unidades del mundo, o con nombres salvo `out`, y sin nombre con `hn`). Sin la clave,
  4503. El cliente siempre habla con el relay, tambien en modo LAN: no hizo falta nada para
  la decision 5. La pestana Live proyecta en el navegador (`aLngLat` de `mapa.js`, la forma
  cerrada de `proyeccion.py` de la API, probada con sus mismos valores de proj4).
- Eventos (08-12, primera parte del 3.8 del plan): pestana Eventos de `/vtc/?TAG` sobre
  `/vtc/{tag}/events*` de la API (`vtc_eventos.py`). Para miembros siempre; para los de
  afuera solo si hay un evento publico por venir (`next_event` de la pagina de la empresa,
  que tambien pinta la tarjeta "Next event" del Resumen). Encuentro y destino salen de los
  POIs de la web (`/data/pois-<variante>.json`): el token de la ciudad es lo que la API
  compara con el trabajo (asistencia = trabajo para la empresa de una ciudad a la otra que
  arranca entre 60 min antes y 90 despues; entregado si se entrega); las coordenadas son
  solo para el mapita. Cada evento trae un codigo de convoy que reserva la API, y el link es
  `/app/?convoy=CODIGO&event=1`. El relay no guarda convoyes: el primero que llega lo crea
  con ese codigo (`convoyNotFoundAction` en `pure.js`: el `not_found` de un link de evento
  pasa a `convoy_create` con `event: true`), y el relay convierte un create con `event` de
  un codigo que ya existe en un join (dos que llegan juntos). Calendario en
  `/vtc/{tag}/events.ics`; con `?k=` (clave HMAC por persona) trae tambien los de solo
  miembros. El proximo evento (24 h antes o en curso, salvo los contestados con "no") va en
  `next_event` de `/vtc/me`: el cliente lo pasa en `client_status.vtc.event` (solo si hay;
  `vtc.evento_de_la_api`) y avisa en Windows 30 min antes (`para_avisar`, hilo
  `vigilar_avisos`); el tablero lo lee con `vtcEventOf`/`vtcEventView` de `pure.js` y pinta
  la tarjeta `#vtcEventCard` (cuenta regresiva, "ir al punto de encuentro" con
  `addPoiWaypoint` a la empresa del encuentro, el convoy del evento) y un aviso con boton
  una vez en la media hora de antes. Pide cliente 1.5.51: los de antes no lo mandan.
- Entrar desde `/vtc/` deja en sessionStorage a donde volver (`truckdash_volver`,
  30 minutos) y `account.js` vuelve solo a rutas `/vtc/`.

## Pagina de un viaje (29-12)

- `/trip/?ID` redirige a `/account/?trip=ID` (como `/u/`), y `cargarViaje` de `account.js`
  vuelve a poner la direccion corta en la barra. La lee de `GET /trip-page/{id}` de la API,
  que decide quien la ve: el dueno, sus seguidores aceptados, y cualquiera con el link solo
  si el dueno marco "Anyone with the link" en ESE viaje (`PATCH /trips/{id}` con `shared`).
  Un perfil publico no abre recorridos. En curso se refresca sola cada 60 s.
- Usa el mapa de la cuenta (`opcionesMapa`) y la proyeccion de `docs/vtc/mapa.js`. Los tiles
  arrancan en el zoom 4: si el viaje no entra (de punta a punta de Europa en un celular), o
  no hay WebGL, va el dibujo SVG de siempre. Siempre sobre el mapa sin mods.

## Datos de mapa y R2

- El grafo de una variante son cinco archivos: `.bin` (v2, web vieja),
  `-v3.bin`, `-lanes.bin` (carriles por arista, `decodeLanesBin`),
  `-times.bin` (decimas de segundo por arista, `decodeTimesBin`) y
  `-prefabs.bin` (de que prefab es cada arista, `decodePrefabsBin`, desde el
  22-10; los de antes no lo tienen). Si se regenera el grafo, se regeneran y
  suben los cinco juntos (`rebuild_graphs_only.py` del taller) y se sube
  `ROUTE_GRAPH_V3_REV` en `app.js` (9 desde el 29-12, con `ROUTE_PREFABS_REV`
  en 4: sin giros de mas y con la marca `TDEX`, 20 variantes; ats_161 no tiene parse y sigue con los de antes), no `mapDataVersion` (haria bajar de nuevo los tiles): un grafo del constructor de hoy sin su `-prefabs.bin` deja otra vez
  la vuelta de Kiel (ver el ruteo). Los prefabs sin navCurves que lista el
  log del constructor (unidos todos contra todos, sin contramano) son
  patios, estaciones y talleres de dos nodos, y 15 `cross_temp` de ProMods.
  Antes de subir un grafo regenerado, `simular_navegacion --grafos
  <carpeta>` contra el publicado con la misma `--semilla`. Si solo cambian los carriles,
  `ROUTE_LANES_REV`, y si solo las decimas, `ROUTE_TIMES_REV`
  (`generar_carriles.py` y `generar_tiempos.py` del taller). Al subir `ROUTE_GRAPH_V3_REV` o la version de ATS en
  `variants.js`, correr `python tools/build_demo_route.py`.
- La regla de cache "Mapas R2" de Cloudflare guarda tambien los 404, por
  variante de compresion: nunca pedir desde la web un archivo antes de que
  este en R2. Si paso, subir el numero de su `?` (paso con `l=1` el 13-10).
  check_avisos, el simulador y `zonas_sin_salida` piden con el mismo `?v=` que la
  app (con solo `?g=` Cloudflare les daba el grafo de antes de la 1.62): el PR
  que sube la version de `ats` o `ets2` se abre con el mapa ya en R2 y trae
  `tools/avisos-golden.json` regenerado (`check_avisos.js --update`).
- Otra regla de Cloudflare (WAF, plan Free: sin regex) deja los mapas solo a
  la web propia, a la copia LAN (siempre el puerto 27765), a un servidor de
  desarrollo en localhost y a la app nativa, o con el header
  `x-truckdash-tools` igual al secreto `TRUCKDASH_MAPS_KEY` (en Actions y en
  la PC del maintainer). La expresion y la prueba que se corre despues de
  cada Deploy estan en el taller (`regla-mapas-cloudflare.md`,
  `probar_regla_mapas.py`), no aca.
  check_avisos, el simulador y
  `check_map_*` lo mandan solo a maps.trucksim-dash.com; sin el secreto,
  check_avisos se saltea con un aviso (el PR de un fork no lo recibe).
  Si se cambia el secreto, en los tres lugares a la vez (GitHub, la regla
  con su Deploy, la PC), o check_avisos falla con 403. La URL r2.dev del
  bucket esta apagada (saltearia la regla); el CORS del bucket queda en `*`
  porque el modo LAN pide desde direcciones que cambian en cada casa.
- Las paginas con mapa o con cuenta (/app/, /live/, /account/, /vtc/) no cargan
  adentro de un marco de otro sitio: el guard es el primer script del `<head>`,
  igual en las cuatro, y lleva a `framed.html`. Un iframe pedia los mapas con
  nuestro Referer y la regla lo dejaba pasar (25-11). Una pagina nueva con mapa
  o con cuenta lo lleva (smoke_web lo prueba). /dash/ y /overlay/ no: no tienen
  mapa y hay quien los pone en un panel propio. Solo en el dominio propio, la
  copia LAN no se toca.
- El pais de cada viaje en la cuenta sale de `app/data/city_regions.json` de
  truckdash-loginapp (`build_city_regions.py` del taller, todas las variantes
  juntas): un mapa con ciudades nuevas va con la tabla regenerada. Sin eso, la
  Islandia de ETS2 1.62.2 sumaba las Feroe de ProMods (Discord, 11-11): la tabla
  tenia solo la de ProMods, en otro lugar del mapa con los mismos tokens. Una
  ciudad en dos lugares va dos veces (`MISMO_LUGAR`).
- Un archivo de mapa nuevo es opcional en la web: sin el, la app hace lo
  de antes (sin flechas de carril, por ejemplo), nunca deja de rutear.
- Los mods con firma `AEM!` (ZIP con las cabeceras cambiadas: Project Russia,
  NNMap, M12 Vostok, Altai Map) los lee solo "Build my map", en la PC de quien
  ya los tiene. No van a `variants.json` ni a R2: lo decidio el maintainer el
  04-11, porque sus autores los protegieron a proposito.
- Un mod que falta entero en un mapa armado en la PC (build.log del 23-11, 77 mods de
  ATS, "Not all map mods/RCs are being detected"): mirar la lista "unknown .scs files
  containing map data" del log, que dice que mods aportaron sectores. Dos motivos: "no se
  pudo leer (incorrect header check)", que en HashFS v2 sale de una entrada basura o de la
  tabla de metadatos guardada sin comprimir (el campo de la cabecera es una cantidad de
  valores de 4 bytes, no bytes); y un mod en partes (`base/` y `dlc_<nombre>/` en la raiz,
  `partes-de-mod.ts`), que se leia por la raiz y no daba nada sin avisar. El juego monta
  solo las partes, y un `dlc_` solo con ese DLC (en el game.log.txt, un "requested
  subdirectory" por parte). ATS Expansion viene asi; en el taller `variants.json` apunta a
  su `base`. Lo de Beyond sigue sin probar con sus archivos. Con la 1.5.47 se abria pero
  22.147 de las 31.946 entradas de su primer .scs quedaban afuera y el armado se cortaba en
  `parseSectorFiles` (build.log del 25-11): ahora un sector ilegible se saltea con el mod, la
  compresion 2 (deflate sin cabecera) y la 4 (zstd) se leen, y lo que `createEntry` no acepta
  se lee otra vez como TruckLib (`leerEntradaFlexible`). El build.log dice cuantas entradas
  entraron asi y por que quedo afuera cada una de las otras: mirar eso antes de adivinar.
- Calles que faltan en un mapa armado en la PC con el mod leido entero (build.log del 27-11,
  los mismos 77 mods con la 1.5.49: Alberta, Saskatchewan, el norte de BC, Yukon, New
  Brunswick, Nova Scotia y la costa norte de Quebec sin calles): los carriles de su road
  look tienen nombres que `getRoadType` de truckermudgeon no conoce (un `traffic_lane` del
  mod), la calle sale con roadType `unknown` y ninguna capa la dibujaba. En el log se ve como
  "could not infer road type for prefab road" juntos en una zona (132 en Canada, ninguno en
  EE. UU.). Ahora van como locales (`ROAD_LAYER_TYPES` de pure.js, y lo mismo en `account.js`
  y `EstiloMapa.kt`), y el armador lista esos road looks con sus carriles ("roads of N road
  looks have lanes of unknown type"): si alguno es de autopista, se clasifica en
  `getRoadType` del parche. El ruteo no cambia (`lane_speed` del cliente les da 50 km/h).
- Un mapa armado sirve solo para su huella (juego, version y cada mod con su tamano y fecha):
  cambiar cualquier mod lo dejaba sin usar. Con `keep_local_map` (casilla de Setup, apagada por
  defecto; Discord 15-12) sigue el ultimo armado del juego (`map_in_use`, con `otherMods`), Setup
  dice que es de otros mods y, si la web ve el camion fuera, ofrece armarlo de nuevo
  (`needs_map_build`). Lo de `def/` que solo completa el mapa (album de miradores, carteles de
  distancia, logros, rutas de transporte especial) no corta el armado: el `viewpoints.sui` de PL
  Rebuilding 3.0.1 lo cortaba (build.log del 15-12), y un album que no se parsea se lee como texto
  (`album-flexible.ts` del parche).
- La carpeta de datos del juego (game.log.txt, perfiles, controles) puede no estar en Documentos
  (`-homedir`; Discord 26-12): se elige en Setup (`choose_data_dir`, ajuste `game_data_dirs`, por
  juego la carpeta que contiene la del juego). Todo lo que lea de ahi pide `documents_for(game)`,
  no `documents_folder()`: gana la del log mas nuevo, asi una eleccion vieja no queda pegada.
- Armar de nuevo con los mismos mods ("Build it again" de Setup) no cambia la huella: para
  la web la version de los archivos es `build` del manifest, que el cliente manda en
  `fingerprint` (`local_maps_summary`; los mapas de antes no lo traen). Si cambia con la
  misma variante, el tablero recarga el mapa (`localMapRebuilt`): el .pmtiles abierto tiene
  el indice del de antes.
- Escudos de ruta en el mapa (capa `road-shield`, Discord 19-10): salen de
  `road-names.json` (`roadShieldPoints`, uno por ruta cada
  `ROAD_SHIELD_CELL_M` = 4 km, desde zoom 8), dibujados en un canvas con la
  forma clasica y el numero adentro (`addRoadShieldImage`). Solo ATS: los carteles de ETS2
  no traen el numero (kind 'city'). Con 2,5 km se repetia la I-80 cerca de
  Omaha; en lite no se cargan los nombres y no hay escudos.
- Ancho de las calles (Discord 22-10, una rotonda de Suecia): de lejos el de
  siempre y de cerca el del juego (`roadLineWidth`: 9 m por 0,8, en pixeles
  segun la latitud del centro; `updateRoadWidths` lo rehace cada 2 grados),
  con puntas cuadradas y esquinas en punta. Las piezas de los cruces de
  truckermudgeon (las V de las entradas, las dos calzadas) estan pensadas
  para dibujarse con ancho: con la linea fina se veian sueltas y cruzadas.
  Donde terminan dos pedazos juntos en angulo, las puntas cuadradas dejaban
  una estrella: los tiles van con las calles que se tocan punta con punta
  unidas (`unir-calles.ts` del armador, en `truckdash.patch`; el taller lo
  corre antes de tippecanoe con `unir.ts`, parche 0005 de
  `tm-maps-patches`). En R2 desde `mapDataVersion` 20261022 (solo
  tippecanoe, `rebuild_tiles_light.sh`, las 17 variantes: de 123 mil calles
  quedan 44 mil en ATS, los .pmtiles bajan 10 a 15 %). tippecanoe nombra la
  capa por el archivo de entrada: con el unido salia "atsunido" y la web no
  dibujaba nada; va `-l ats` / `-l ets2`. Quedan pedazos rotos en algunos cruces (brazo
  noroeste de una rotonda de Uppsala, juego 24060,-51876): los tiles de
  truckermudgeon tienen los mismos, vienen del generador; sacar los sueltos
  dejaba la calle cortada antes de la rotonda. Desde el zoom 12 la ruta es
  mas fina que la calle y va encima, como un carril marcado.
- Destino del trabajo fuera del mapa elegido (`offMapJobPlace`, reporte del 07-11: Kherson
  con ProMods, RusMap, ROEX y European Grand Utopia). `resolveModVariant` sigue eligiendo
  el de Grand Utopia, para no dejar sin mapa al que maneja en las islas (y no cambia el
  golden de la app nativa). Pero si otro mapa publicado para esos mods
  (`alternateModVariants`) tiene el destino y al camion adentro (`variantForJobPlace`), la
  web cambia a ese hasta que se recargue (`jobMap`). Si no hay, y juega con mods y un
  cliente con armador (`canOfferMapBuild`), el resumen de la ruta lleva a Setup y manda
  `offmap_place`: el cliente lo ofrece con el lugar en el texto. Los limites de `mapBounds`
  no sirven para detectar esto: las 222 ciudades propias de RusMap y ROEX caen dentro de
  los del mapa de Grand Utopia. Los textos dicen "si lo agrega uno de tus mods": tambien
  puede ser un evento (Brackenreach), y ahi armar el mapa no ayuda.
- Eventos del juego (16-12, Tokens of Winterland, del 15-12-2026 al 17-01-2027 en los dos
  juegos): la zona del evento esta lejos del mapa y se entra por un portal. Vino con un parche
  (ETS2 1.62.4.2, ATS 1.62.3.2): sus sectores en `map/event2023` de `base_map.scs`, la caja en
  `map/<mapa>.external.sii` y la ciudad (`x_village`) y el pais en `def/city.xmas2023.sii` y
  `country.xmas2023.sii`. El parser lee un solo `.mbd` y no la ve, asi que ni R2 ni "Build my
  map" la tienen. Con el camion adentro de la caja (`gameEventAreaAt`, 1 km de margen) no hay
  ruta aunque haya trabajo (`resolveRouteTarget`: desde el nodo mas cercano saldria de la costa),
  el resumen y el panel dicen donde esta (`eventArea`, `noRouteReason` 'event_area'), y no van
  el aviso de fuera del mapa, su reporte ni el `offmap` al cliente ("Build my map"); un trabajo
  a su ciudad (`gameEventCity`) no manda `offmap_place` y dice que se siga el GPS del juego
  hasta el portal, y sus empresas no salen como `missing_company`. La app nativa lo dice igual
  (`avisoDeRuta`). La tabla es `GAME_EVENT_AREAS` de pure.js; con el evento siguiente,
  `python tools/evento_del_juego.py "<carpeta del juego>"` la lee del juego instalado (2 s,
  solo lee). Al terminar el evento puede quedar: ningun mapa publicado tiene nada en la caja.
  De Halloween (Brackenreach) no hay caja: el parche que la trajo ya no esta.
- La vuelta del mapa al juego en ETS2 (`ets2FromLngLatImpl`, tocar el mapa para un waypoint)
  no es unica junto a Gran Bretana: achicada a 0,75, se mete 502 m al este y 975 m al sur
  encima del sector de Calais, y en esa franja dos lugares del juego se dibujan en el mismo
  punto. Probar las dos lecturas y quedarse con la que vuelve al mismo punto no alcanza (las
  dos vuelven): decide `ets2PickSide` por lo que hay de cada lado en los nueve mapas, Dover o
  el Calais de ProMods, que esta en la franja (24-11; antes ganaba siempre el continente y el
  puerto de Dover se corria 993 m). En la app nativa, `elegirLado` de `Proyeccion.kt`.
- El mapa base real (`basemap/*.geojson` en R2, `build_basemap.py` del
  taller) dibuja Islandia donde la pone la proyeccion de la web, no donde esta:
  el hack de UK (escala 0,75 alrededor de Calais) la corre unos 3 grados al
  sur y 7 al este, y el taller mueve la costa real hasta ahi (10-11). La de
  ProMods (con sus Feroe) esta en otro lugar del juego: las variantes con el
  mod `promods` usan `europe-promods` (`basemapForVariant` en pure.js,
  `fondoDelMapa` en la app nativa, con golden). Un archivo nuevo o cambiado va
  a R2 antes de subir `BASEMAP_VERSION` (y `VERSION_MAPA_BASE` en Kotlin).
  Desde 20261112 trae los limites de paises y de estados de EE. UU., Canada y
  Mexico (`k` "border" y "state", capas `base-border` y `base-state`, tambien
  en `EstiloMapa.kt`; Discord 12-11). Son los reales y el mapa del juego no
  calza justo: 13 de 289 ciudades de ATS y 17 de 388 de ETS2 quedan del otro
  lado (Yuma 18 km, Reno 12, Ginebra, Luxemburgo), y una spline sobre 334
  ciudades solo cambiaba cuales; por eso se apagan entre el zoom 7 y el 8,5.
- Un mapa armado en la PC ("Build my map") cuyas ciudades caen sobre todo
  fuera de la tierra real (Explorando a America en ATS, 18-10) va con el
  fondo liso y sin mar: se mide una vez al cargarlo (`citiesOnLand`, con 0,5
  grados de margen por la costa, y `basemapFitsCities`, 80 %). Los de R2 no
  se miden (99 % en ATS, 95 a 98 % en ETS2).
- Desde un navegador, el relay (`SoloOrigenesPropios` en backend/main.py)
  solo atiende a trucksim-dash.com y a la copia LAN del cliente
  (`http://<ip>:27765`, localhost, IPs privadas); sin header Origin (cliente,
  curl) no mira nada. Una pagina en otro dominio no conecta:
  `TRUCKDASH_ORIGENES=avisar` en Railway la deja pasar y anota el origen.
  Una app nativa no manda Origin y entra igual: los terminos
  (`docs/terms.html`, "The relay and other apps", 18-10) prohiben conectar
  otras apps sin permiso escrito; bloquearlas de verdad seria otra medida.
- En el cliente, el WebSocket LAN (27766, `origen_permitido`) y el servidor de
  paginas (27765, `origen_cors`: lo mismo mas trucksim-dash.com y localhost
  con cualquier puerto) devuelven CORS solo a esos origenes, nunca `*`.
  `/__show-setup` (el segundo arranque abre Setup) pide el header
  `X-TruckDash: show-setup`, que una pagina no puede mandar sin preflight.
- "Compartir mi posicion" es de la sesion del relay, y el relay recibe la
  posicion de la telemetria del cliente aunque solo este abierto el tablero
  por LAN. Ese tablero lo cambia a traves del cliente (`pedido_live_share`,
  `al_relay`; en el relay `apply_set_live_share` con `from_client`) y ve el
  estado real (`live_share_state` tambien al cliente, `liveShare` en el
  session_state LAN). Por LAN solo prende el tilde tocado: el reenvio
  automatico de esa pagina no publica a quien nunca lo prendio. Con un
  cliente viejo la casilla queda gris (`liveShareControls`). La ruta en el
  mapa en vivo y los otros conductores siguen siendo de la pestana con el
  codigo (Discord, 20-10).
- Compartir viene apagado desde el 20-10 (del 21-09 al 20-10 venia prendido
  y lo prendia la pestana que abre el cliente en la PC). Una pestana que
  nunca lo cambio (`liveShareChoice` null: saveSettings guarda solo lo que
  cambia) no le manda nada al relay al conectar: ni lo prende ni apaga lo
  que eligio otro dispositivo. Ya no hay aviso de "apareces en el mapa".
- `/app` recuerda el ultimo codigo que el relay acepto en ese dispositivo
  (`PAIRING_CODE_KEY`, con el relay: `pairingCodeToSave`) y se conecta con el
  al abrir sin `?code=` (`savedPairingCode`; Discord 19-11, Niekie813: el celular
  y la app instalada, que abre `./index.html`, lo pedian cada vez). El cliente usa
  el mismo codigo en cada arranque. Espera al cliente como un link guardado
  (`rememberedCode`: solo ese codigo, uno escrito despues avisa enseguida si esta
  mal), y el lapiz (`changeCodeBtn`) lo olvida. La cuenta no sirve para esto: el
  relay no sabe de cuentas.
- El link de un convoy (`/app/?convoy=CODIGO`, el de "Copy link") con ese codigo guardado
  se conecta con el y abre la ventana del convoy con el codigo puesto (`convoyLinkStart`);
  sin codigo es espectador, y la ventana se abre sola con "Join as driver" (`convoyDrive`,
  `convoyDriverUrl`: recarga con `?code=`). El lapiz del chip del espectador abre esa
  ventana. Antes el link era siempre de espectador: quien maneja abria el que le pasaron
  en Discord y nadie lo veia, sin entender por que (Discord 27-11, gabbo). La linea de
  `detailSpectator` no se ve con la vista en vivo.
- Plan de ruta y voz por sesion (Discord 22-10, Gargamosch: los waypoints en
  la tablet, la navegacion en el celular y la voz en la PC). El relay guarda
  los waypoints de cada variante (`Session.route_plans`, con `rev` = su hora
  al aceptar un cambio) y el dispositivo que habla (`voice_device`), y los
  manda solo a las pestanas que saludaron (`route_plan_hello`): la web vieja
  toma por telemetria cualquier mensaje con un type que no conoce. Un cambio
  de aca va con `set_route_plan` y un nonce; hasta que vuelve, la pestana no
  aplica otros planes (el relay los ordena y el ultimo que acepta es el que
  queda en todos, `routePlanAction`). Al conectar, cada pestana ofrece lo que
  tiene guardado con su rev y el relay solo lo toma si no tiene algo mas
  nuevo: asi el plan sobrevive a un redeploy. Vaciar una lista que ya estaba
  vacia no se manda (borraria el plan de los demas). La ruta la sigue
  calculando cada dispositivo, y se rehace cuando llegan las decimas y el
  `-prefabs.bin`: calculada antes de que llegaran, dos dispositivos con los
  mismos waypoints mostraban caminos distintos. Prender la voz en un
  dispositivo la trae a ese (`set_voice_device`, `voiceSpeaksHere`) y los
  demas dicen donde esta, con "Decirlas aca" (en Ajustes, `voiceElsewhere`: tambien con
  la voz apagada ahi, y el boton la prende; Discord 21-11, una tablet nueva sin el tilde
  no tenia nada que tocar); apagarla la suelta, y si su
  dispositivo no vuelve en `VOICE_DEVICE_GRACE_S` (20 s) queda libre. Los
  ajustes que cambian la ruta (mas rapida o mas corta, DLC automatico o
  apagados: `route_prefs`, `routePrefsOf`, `syncAction`) van igual que el
  plan: cambiarlos en un dispositivo los cambia en los demas. Por LAN la
  telemetria sigue por la red de la casa y el plan, la voz y los ajustes van
  por una conexion solo de plan al relay (`?role=plan`, `connectLanPlan`):
  el cliente le pasa el relay y el codigo en el session_state (`planRelay`,
  `LocalServer.plan_relay`). Esa conexion no recibe telemetria ni cuenta
  como tablero. Con un cliente viejo (sin `planRelay`) la pestana por LAN
  sigue con lo suyo; sin internet reintenta cada vez mas espaciado. Lo que
  una pestana ofrece al conectar sin haberlo sincronizado nunca (rev 0)
  entra con rev 1: el segundo dispositivo adopta lo del primero, y
  cualquier cambio de verdad le gana. `tools/probar_dispositivos.py` lo
  prueba con el relay local, un cliente falso, dos navegadores con el
  codigo y uno por LAN (un 27766 falso).
- En el `-lanes.bin`, el giro de un paso lleva +64 (`CARRIL_QUE_SE_PIERDE`
  del constructor, `drop` de `lanesForEdge`) si se sigue derecho y un
  carril que venia de antes del cruce anterior se va por una salida: ahi
  la web avisa "keep left" sin giro (`laneKeepAt`). Sin la marca no: el
  carril de desaceleracion (la salida comun de ETS2) tambien deja afuera
  al de la derecha. Salvo que ese carril haya entrado por una rampa a menos
  de 200 m (`laneFromOnRamp`, `NAV_LANE_RAMP_M`, no mas que `ROUTE_BEHIND_M`):
  la calle que se suma tiene que venir de atras, no el retorno de la
  calzada contraria donde empieza una autovia. `check_avisos.js` y el simulador cargan los carriles;
  `TRUCKDASH_LANES_DIR` y `--carriles` prueban unos sin subir.
- Sin giro a la vista, abajo de "Continue straight" van las flechas del
  proximo cruce a menos de 500 m donde no sirven todos los carriles
  (`findQuietLanes`, `quietLanesAhead`, `navQuietLanes`): solo salidas de
  autopista (`laneKeepSide` sin la marca), sin voz ni texto. Las de doblar
  en una esquina de ciudad no (un carril de giro en cada cuadra).
- El ajuste "Highway exits" (`navEveryExit`, apagado por defecto; Discord,
  19-10) convierte esas mismas salidas en un "keep" con voz
  (`everyExitKeepSide` en pure.js, en `findUpcomingTurn` con los filtros
  del keep por carriles). El juego no los dice: +18 avisos en ATS y +28 en
  ETS2 en check_avisos. La lista guardada es con el ajuste apagado;
  `check_avisos.js --cada-salida` muestra los que suma.
- El ruteo (`findRouteWith`) es un A* por aristas sin vueltas en U en los
  nodos (`findArcRoute` en pure.js): el estado es la arista de llegada y no
  se sale a mas de 150 grados de ella, salvo en ferry/tren o si no queda
  otra salida. Si asi no hay camino, `nodeRoutePath` (el A* por nodos de
  antes). `tools/check_avisos.js` saca las dos de app.js por nombre.
  Tampoco por un nodo de prefab (`uTurnShortcuts`, 22-10): el constructor
  (`prefab_nav_paths`) saca caminos entre dos nodos de un prefab que pasan
  por un tercero (c), y queda una arista a -> b del largo de a -> c -> b.
  Donde una autovia pasa a ser una sola arista de doble mano es ir de una
  calzada a la otra dandose vuelta en c, repartido en tres nodos (unos 30,
  133 y 15 grados en Kiel, ProMods): pasada una salida la ruta mandaba a
  "cruzar la autopista" (Discord 22-10; 80 lugares asi a 6 km de Hamburgo,
  a los dos lados de cada area de servicio). `buildRouteGraph` saca a -> b
  y `findArcRoute` toma a -> c -> b como vuelta en U (`uTurnPairs`) si en c
  dobla 150 grados, o 90 y toda llegada a a contra toda salida de b pasa los
  150 (sin eso caia la recta de una T cuando el brazo sumaba lo mismo).
  Despues de una salida perdida cambian 17 de 300 rutas de ATS y 149 de 300
  de ETS2 (mediana +3 km: hasta el cruce siguiente, como el GPS del juego).
  La arista a -> b era la marca de que c es del mismo prefab, y desde el
  22-10 el constructor ya no la saca (`prefab_nav_paths` no pasa por otro
  nodo del prefab): la marca es `-prefabs.bin` (`write_prefabs`, un color
  por arista, distinto en dos prefabs que comparten un nodo), y
  `findArcRoute` toma como vuelta en U llegar a un nodo por una arista de un
  prefab y salir por otra del mismo (`g.edgePrefab`). Los grafos de antes
  siguen con `uTurnPairs`; los mapas armados en la PC piden el archivo
  siempre, los de R2 desde el 22-10 (`ROUTE_PREFABS_REV` 1). Con esos
  grafos (4 variantes, 120 rutas, semilla 7) cambian de largo 15 a 25 rutas
  por variante; las que se alargan mas de 5 % (Iasi, San Antonio, Knoxville,
  y en check_avisos la salida de Pendleton) pasaban por giros que el juego
  no tiene: salir a la izquierda de una entrada solo a la derecha, o la
  vuelta de Kiel misma.
  Un nodo de prefab sin calle (todas sus aristas, de llegada y de salida,
  del mismo prefab: lo que sigue es oculto y no esta en el grafo; 25 mil en
  ATS y 24 mil en ETS2) es un toco (`prefabStubs`): la ruta no va ahi salvo
  que sea el destino, y no cuenta como salida para decidir si un nodo es
  una calle sin salida. Sin eso la ruta entraba al brazo de un cruce y
  salia (una V con un "turn left" donde se sigue derecho: los 22
  `atajo_salteado` del simulador en 4 variantes) o se daba vuelta ahi
  (Iasi, Knoxville, 22-10). Si sin tocos no hay camino (la T de una empresa
  de Charlotte con el brazo de enfrente oculto), `findArcRoute` busca otra
  vez con ellos. La vuelta pasa a la punta de calle sin salida siguiente,
  que tambien puede ser una calle cortada por lo oculto (Knoxville, 300 m
  mas alla): darse vuelta en una calle sin salida sigue permitido, pero
  cuesta de mas (`routeUTurnCost`: 120 s y 2 km, `ROUTE_UTURN_PENALTY_S` y
  `_M`, en `opts.uTurnCost`): el GPS del juego no se da vuelta, y asi la
  ruta da la vuelta a la manzana si no es mucho mas larga. En 4 variantes
  (120 rutas, semilla 7) las vueltas en U bajan de 9 a 7 (Iasi, Akko), sin
  rutas perdidas ni recalculos peores; con 300 s bajan a 6 pero sale un
  recalculo mas largo. Las que quedan son puntas de calle donde la vuelta
  por otro lado es mucho mas larga (Knoxville, Sevilla) o la unica entrada.
  En un muelle (reporte #72, 13-12, ETS2, Bari -> Catania) dos excepciones.
  Un toco unido por su prefab a un muelle (un nodo de ferry y los pegados a
  el a menos de 1 m) al que no se entra, o del que no se sale, sin pasar por
  un toco, se puede pasar (`ferryPortStubs`, 5 de 24.861 en ETS2): en Villa
  San Giovanni la entrada del puerto llega al muelle del ferry a Messina por
  un nodo cuya calle es oculta (el control), y sin eso ese ferry no se
  tomaba desde tierra en ninguna variante de Europa (tampoco el chico de
  Travemunde): la ruta a Sicilia iba por el ferry de Napoles a Palermo,
  679,5 km contra 554,6 del GPS del juego (ahora 546,1). Con todos los tocos
  pegados a un muelle (58) la ruta hacia una V por el toco donde hay arista
  directa (Gedser, 0,2 s menos). Ese toco no cuenta como salida y de el no
  se vuelve por donde se llego. Y un ferry ya no es
  "otra salida" para decidir si se puede dar la vuelta: en un muelle al que
  se llega por tierra se sube (sin recargo) o se da la vuelta (con el
  recargo). Al bajar en Bari el camion quedaba sobre el carril que entra al
  muelle, y como el que sale es del mismo prefab la ruta iba a Durres y
  volvia (1.090 km contra 558).
  El costo es `routeEdgeCost` (segundos + 1 ms por metro: los segundos del
  grafo son enteros y sin desempate la ruta hacia una V por un brazo del
  cruce; "shortest", metros + 4 m por segundo, `ROUTE_SHORT_M_PER_S`: con
  los metros solos salia de la autopista por un area de descanso o por la
  salida y la entrada de un cruce para ahorrar 3 a 50 m, Discord 20-10).
  Andando, la ruta arranca en el tramo del camion en su sentido
  (`startArcForHeading`, `routeStartHeading`), no en el nodo mas cercano.
  La distancia es a la calzada (la corrida con que se dibuja la arista), no
  al eje: una autovia de una sola arista de doble mano tiene el eje entre
  las calzadas y le ganaba un carril de prefab (Grimsby -> Sheffield, ETS2,
  21-10). Los carriles de un prefab casi a la misma distancia
  (`START_ARC_TIE_M`) van como alternativas y se sigue por el que da la ruta
  mas barata. El carril que va a un toco (el brazo con la calle oculta)
  cuenta `START_ARC_STUB_M` (8 m) mas lejos y no va de alternativa: pasando
  derecho por una cruz con los brazos de los costados ocultos, al recalcular
  el camion quedaba mas cerca del carril que dobla al brazo oculto y la ruta
  iba hasta el toco, se daba vuelta y volvia, con un "turn right" a 20 m
  (Dortmund -> Osnabruck, ETS2, -7575,-9249). En 300 rutas por juego saca 7
  avisos que cambiaban al recalcular y suma 1, el mismo giro en otro nodo de
  una cadena de cruces (El Centro -> Lake Havasu).
  `tools/simular_navegacion.js` cuenta los recalculos malos.
- La ruta no se baja por una salida para volver a subir a la misma calle
  (`dropRampDetours`, en `porAristas` de `findRouteWith`; turn report del
  24-10, US-6 en Price, Utah: "Keep right onto US-191" y "onto US-6" en las
  salidas 240 y 241). Ahi la US-6 es una calle de doble mano a 60 km/h en el
  grafo (carriles `road.local` en `LANE_SPEEDS` del constructor) y las rampas
  van a 90 (`motorway`): bajar, cruzar derecho la calle de abajo y subir
  salia 2 s mas rapido que el puente. Vuelve a la calle donde la ruta la deja
  en a y la retoma en b si de a a b no tiene cruces, el desvio pasa por uno,
  no es mas corto, ahorra hasta `ROUTE_RAMP_DETOUR_MAX_S` (10 s) y la calle
  es la que sigue derecho desde la llegada (`ROUTE_RAMP_STRAIGHT_TOL_DEG`,
  al primer nodo a 15 m): sin esto ultimo cambiaba de carril en 20 prefabs
  de ETS2 y tomaba el giro libre de las rotondas. En todo el grafo, 20
  lugares de ATS (Price, Wenatchee, Odessa, St. Joseph, Victoria TX con un
  "turn left" falso) y 9 de ETS2 (Pamplona, Granada, Patras, Tirana); el de
  Primm (ahorra 22 s y el desvio es el que sigue derecho) queda. check_avisos
  y 240 rutas del simulador (semilla 7) no cambian; 120 de UT, WA, TX y CO
  (semilla 3) pierden 2 avisos falsos. Lo de fondo es el constructor (una
  US con cruces a distinto nivel no es una calle local): al regenerar el
  grafo, medir de nuevo.
  "Sin cruces" es sin salidas: una rampa que solo entra a la calle no la
  corta (reporte #10, 29-10, Lincoln NE, -4994,-9915: de la I-80 oeste a la
  US-77 sur, la rampa se abre a la salida a la US-6, que cruza derecho la
  calle de abajo y vuelve a subir; por la US-77 se suma la rampa de la I-80
  este, un prefab a 40 km/h, y la salida ahorraba 1,1 s). Con los 2 vecinos
  de antes no se veia. Barriendo todo el grafo (cada salida de cada nodo
  con un desvio mas barato que vuelve a la calle, por el `dropRampDetours`
  de main y el nuevo): cambian 11 lugares de ATS, 13 de ETS2 (6 la playa de
  la misma estacion de servicio de autopista), 11 de Coast to Coast y 18 de
  ProMods, ninguno al reves; dibujados uno por uno, la ruta dejaba la calle
  por una colectora, un area de servicio, una rotonda o una calle de al
  lado y volvia (Galveston, carriles de un sentido a 30 km/h: da igual).
  check_avisos no cambia; en el simulador (semilla 7, 120 rutas de ATS,
  ETS2, Coast to Coast y ProMods) cambia una ruta, Vyborg -> Lappeenranta
  (ProMods), que ya no se mete al estacionamiento del costado de
  51356,-58843 con un "turn right".
- Tampoco deja una avenida que sigue derecho por una calle lateral que sale
  a la ruta mas adelante (`dropSideStreetShortcuts`, despues de
  `dropRampDetours`; reporte #7, 27-10, Amarillo: "Turned me right early
  onto a side street"). Al norte por la US-287 la ruta doblaba en la cruz de
  -25866,21351 por una calle de empresas (`us 1-1`, 60 km/h) que sale a la
  colectora de la I-40 a 67 m de la rampa: 1,6 s menos que la US-287 (80
  km/h, pero cada cruce es un prefab a 40). El camion no llego a subir y la
  ruta lo hizo dar la vuelta a la manzana dos veces. Llegando por una calle
  de `ROUTE_MAIN_ROAD_KMH` (75) o mas, si la que sigue derecho (30 grados,
  por los prefabs hasta la primera calle) tambien lo es y la ruta sale por
  una mas lenta y de doble mano, se busca volver a la ruta por la derecha (a
  1 km, sin vueltas en U) con menos metros lentos y hasta
  `ROUTE_SIDE_STREET_MAX_S` (5 s) mas. De doble mano: el carril de giro a la
  derecha que corta la esquina antes del cruce (Kalispell, Cheyenne) es de
  un sentido y el juego lo usa. Necesita el `-prefabs.bin` para saber que es
  calle y que prefab. En 1.750 rutas de ATS, ETS2, Coast to Coast y ProMods
  (semillas 7 y 11) cambian 19, dibujadas una por una: todas dejaban la
  avenida por una calle paralela (Elko, Salina, Toulouse, Peoria, Cagliari),
  de 14 m menos a 115 m mas. check_avisos: Rock Springs -> Rawlins da la
  vuelta a la manzana por la calle principal (2 avisos en vez de 3). El
  simulador (semilla 7, 120 rutas) pierde un `sentido_al_reves` y un
  `giro_sin_otra_salida` de Woodward -> Guymon; nada nuevo. Lo de fondo es
  el constructor (un prefab que se cruza derecho no va a 40 km/h).
- Un waypoint puesto tocando el mapa (`waypointPassesBy`: sin nombre ni
  tipo) es un punto por donde pasar: el tramo termina sobre su calle
  (`waypointArcs`, `findArcRoute` con `endArcs`), por la calzada que le
  queda mas a mano, y el siguiente arranca ahi en el mismo sentido
  (`tramo` de `findRouteWith`, `.llegada`). Con el nodo mas cercano, en una
  autovia de dos calzadas el tramo iba a la contraria y daba la vuelta: 44
  de 600 waypoints sobre la ruta la alargaban en ATS, 26 de 589 en ETS2
  (21-10). En medio de un cruce elige el carril sumando el tramo que sigue.
  El de un POI (estacion, descanso, empresa) o el del lider del convoy es
  un lugar al que entrar (`tramo.entrar`, tambien la empresa del trabajo y
  el `reach` del boton de parada): al nodo mas cercano, pero si ese es de una
  via rapida, al de una calle o un prefab hasta `STOP_SLOW_NODE_M` mas lejos
  (`slowNodes`). Con el de la autopista la ruta pasaba de largo de la
  estacion y la daba por alcanzada (36 de 325 paradas del boton en ATS; asi,
  1). El centro de una ciudad (destino aproximado) no: cambiaba rutas.
  La empresa del trabajo (`tramo.empresa`) pide mas: un nodo sin ninguna
  arista de 75 km/h o mas, de salida ni de llegada (`yardNodes`). Todo
  prefab del grafo va a 40 km/h, tambien los de la autopista, y para
  `slowNodes` el nodo de un cambio de carriles de la I-25 era "de un
  prefab": la ruta a Rail Export de Casper terminaba en la autopista y daba
  la vuelta (22-10). Cambian 33 empresas de ATS y 9 de ETS2, ninguna queda
  en una via rapida (dibujadas una por una: al patio, a su calle de entrada
  o al nodo de al lado). Las paradas no: en ETS2 las calles de servicio de las
  estaciones van a 90 y 196 de 2.074 se iban a otro nodo, a veces el de la
  estacion de la otra mano.
  Y el nodo final sale de la entrada del patio, no de los muelles: el icono de
  la empresa (CompanyPos), que los POIs llevan como 6.o y 7.o elemento cuando
  el punto guardado es el centro de los muelles (`client/mapbuild/pois.py`;
  `companyRouteEnd` y `routeEndPoint` en pure.js, `tramo.puerta` en
  `findRouteWith`, `entry` del destino). La bandera sigue en los muelles. Al
  NBFC de Calais (ETS2, reporte #52, 15-11) el nodo mas cercano a los muelles
  era el de la calle de LkwLog, la de al lado: la ruta daba 0,1 km con el GPS
  del juego en 1,1; desde el icono, 1,08. El prefab de muchas empresas de
  ETS2 queda aislado en el grafo (la calle que entra es oculta) y el icono
  esta a pocos metros del brazo que lleva ahi. Cambia el final de 60 empresas
  de ETS2 y 97 de ATS a mas de 150 m de camino (dibujadas: casi siempre el
  nuevo queda en los nodos del prefab de la empresa); en 300 rutas por
  variante cambia el final en 55 a 70 %, mediana 0,15 km menos. A mas de
  `COMPANY_ENTRY_MAX_M` (300 m) de los muelles el icono no se usa: dos
  empresas iguales en una ciudad (bm_con_pln de Escobedo, Reforma). Los mapas
  armados en la PC no tienen muelles y su punto ya es el icono.
  `yardNodes` y `slowNodes` se guardan en el grafo con las decimas con que se
  calcularon (`edgeT`, que llegan despues): con el trabajo tomado al abrir, la
  primera ruta se calcula sin ellas y quedaba asi toda la sesion (22.568 nodos
  de patio distintos en ATS; la ruta a Rail Export de Casper daba 6 km de
  vuelta, reportes #44 y #45, 13-11). El arnes carga las decimas antes de
  rutear y no lo veia: solo la app de verdad (Playwright) dio los 802,6 km.
  A una parada se entra por otro nodo lento hasta `STOP_SLOW_TIE_M` (40 m)
  mas lejos que el mas cercano (`stopEndNodes`) si ahorra mas de
  `STOP_SIDE_SWITCH_M` (1 km): el icono de un area de descanso puede caer
  entre las dos calzadas. El de la I-80 al este de Council Bluffs (ATS,
  7245,-14697, turn report #6, 26-10) es del area de la mano este (lo dice la
  caja del trigger), pero el lento mas cercano era el de la otra mano: 10,6
  km con la vuelta en vez de 3,6, y apenas pasada la salida a otra area en
  el pueblo el boton de descanso elegia esa (8,4 km, tambien con vuelta).
  Con el mas barato siempre, sin el km, cambiaba donde termina la ruta en
  casi todos los pedidos por unos metros. Con el boton cada 1,5 km en 100
  rutas por variante (semilla 11): cambia la elegida en 48 de 1.790 pedidos
  en ATS, 42 de 1.976 en ETS2, 39 de 1.562 en Coast to Coast y 33 de 1.288
  en ProMods; el camino queda mas corto en 56, 48, 45 y 42 (hasta 7 km: la
  estacion de Yakima -> Seattle se alcanzaba pasandola y volviendo por el
  enlace) y mas largo en 7, 7, 4 y 2 (casi todas por elegir una mas adelante
  sobre la ruta, el costo de `pickFuelStop`); las que obligan a volver bajan
  de 131 a 117, 98 a 90, 97 a 86 y 85 a 75. Queda una peor (Wichita Falls,
  514 m mas y con vuelta): una con vuelta que ahora cuesta parecido y
  `switchM` no la cambia.
- La app rutea sola y del GPS del juego solo sabe cuanto falta
  (`routeDistanceKm`). Si nuestra ruta no coincide con eso (mas de 5 % y de
  5 km, con 40 km o mas por delante, `routeGameAgreement`), se buscan hasta 3
  alternativas encareciendo las aristas de la anterior (`routeAlternatives`)
  y gana la que coincide a menos de 1,5 % sin ser mas de 5 % mas lenta
  (`pickRouteLikeGame`, `routeLikeGame` en app.js). Solo con destino exacto
  (`dest`/`pickup` sin `approx`), sin waypoints y con "fastest"
  (`followGameRoute`: con "shortest" el juego sigue en su ruta, casi siempre
  la rapida, y se cambiaba la mas corta por una mas larga, 21-10); si a los 3 datos sigue sin
  coincidir (el juego tarda en tener la ruta nueva), se prueba una vez mas
  (`routeGameRecheck`). En Salt Lake City la app iba por la I-84 y el juego
  por la I-80, 3 s de diferencia (Discord, 19-10). Los margenes salen de
  250 rutas: con nuestra escala errada hasta 4 % u 8 km no se cambia ninguna;
  con 3 %, una de cada tres. El "Copy turn report" trae las dos distancias
  ("Route left"): con reportes reales se puede medir el error de la escala.
  Entre 2,5 % (con mas de 15 km) y esos 5 %, `routeGameAgreement` da 'near' y
  se buscan igual, pero solo gana la que comparte hasta la mitad de sus
  metros con la nuestra (`nearShared`, `routeSharedFrac`): otro corredor
  entero (reporte #28, 06-11, Pamplona -> A Coruna: la app por Burgos y Leon,
  871 km; el GPS por la costa, 844, y la costa medida da 835, 1,1 % de error;
  ya pasando Pamplona, en el reporte #33, 775,5 contra 777,4, 0,2 %). Por el largo solo ganaba otra que sigue por
  Burgos y entra a A Coruna por otro lado, 845 km. 300 rutas largas por
  variante (ETS2, ATS, ProMods, Coast to Coast, semilla 7, 650 a 740 km de
  mediana): con la escala errada hasta 2 % no cambia ninguna; con 2,5 %, 1 de
  100; con 3 %, 2 a 4 (10 sin `nearShared`). Con el juego de verdad por otro
  corredor en esa banda se lo encuentra siempre (152 pruebas). Lo de fondo
  sigue siendo el tiempo: la calle de Pamplona al norte (N-121-A en los carteles) va a 60 km/h en el
  grafo (`road.local`) y es lo que hace mas lenta la costa, 37 s de 2.319.
  Una alternativa no se desvia de una ruta anterior por menos de 1,5 km
  (`dropRouteDetours`, `ROUTE_DETOUR_MAX_M`): con la autopista encarecida
  se bajaba por la salida y volvia a subir, o pasaba por el area de
  descanso, y ese largo de mas la hacia coincidir con el juego (I-15,
  salida 385, camino a Ogden, Discord 20-10). Tampoco si el desvio ahorra
  hasta 10 s (`ROUTE_RAMP_DETOUR_MAX_S`): `dropRampDetours` deja la ruta en la
  calle, pero con la calle encarecida ya no, y la alternativa se iba por la
  rampa y el camino viejo (reporte #33, 07-11, N-121-A: 3 s menos en el grafo
  y 2,3 km mas por la calle de un carril, y ganaba por coincidir mejor). Salvo
  que el desvio vaya por otra ruta ya encontrada. 300 rutas por variante: otro
  corredor se sigue encontrando igual (344 antes, 343 despues) y la elegida
  cambia en 84 de 18.000 pruebas, 17 tramos, dibujados, de hasta 2,3 km.
  Si ninguna coincide, nuestra ruta va por ferry y la del juego es mas larga
  aun contando cada cruce 60 % de mas y al menos 60 km (`routeGameFerryShorter`),
  se buscan con todos los ferrys x2, x4 y x8 mas caros, partiendo al medio dos
  veces entre la ultima corta y la que se paso, y gana la primera a menos de
  4 % del juego que va menos por ferry (`routeFerrySearch`,
  `routeLikeGameByFerry`; tambien en `routeGameRecheck`), sin tope de lentitud.
  El 4 % es el error de escala de `routeGameAgreement`: con 3 %, de
  Patreksfjordur a Reykjavik (reporte #46, 13-11, Islandia) la app seguia por
  el ferry de Brjanslaekur (388 km) y el GPS por tierra (501,7, medido 519,0).
  Con `sim_ferry.js` y los largos del juego no cambia ninguna de 600 rutas;
  contando cada cruce 0,8 o 1,2 veces de mas (modelos extremos) cambian 10 mas
  de unas 380 que disparan.
  Reporte #37 (10-11, ProMods, Hamburgo -> Helsinki): la app por Puttgarden,
  Suecia y Kapellskar -> Naantali, 1.299 km; el GPS 1.674 por Polonia, los
  balticos y el ferry de Tallin (x4, 1.700 medido; x6 rodea por San
  Petersburgo). Al juego un ferry le cuesta mas que a nosotros (recta x1,2 a
  40 km/h en el constructor) y no se sabe cuanto: esto no cambia el costo,
  sigue al GPS cuando lo dice. El margen por cruce es porque el grafo tiene
  cada ferry en linea recta y los datos del juego un largo propio (Rostock ->
  Gedser 65 km contra 22); si el GPS cuenta ese, en 600 rutas con ferry de
  ETS2 y ProMods (semilla 7) no cambia ninguna (`sim_ferry.js` del reporte).
  Y al reves (reporte #66, 02-12, ETS2, Messina -> Madrid): el GPS del juego
  no cuenta el cruce, solo lo que se maneja por tierra. Iba por el ferry de
  Palermo a Valencia (465,2 km) y la app por Francia (2.862,5); por tierra la
  ruta del ferry da entre 0,9 y 1,4 % menos que el GPS en las diez posiciones
  del reporte, y con el cruce en linea recta, 1.609. Medido en un solo ferry
  largo: con otros reportes, mirar la linea "Route left", que trae los dos.
  El reporte #72 (13-12, ETS2, camion) dice otra cosa: a 200 m del ferry de
  Igoumenitsa a Bari el GPS daba 1.004,2 km y al bajar en Bari 557,9: 446 km
  por el cruce, su `distance` de los datos del juego (445). Ahi el GPS si lo
  conto. No se cambio nada: hacen falta mas reportes con un ferry largo.
  Si lo nuestro por tierra (`gameLandKmOf`, `routeFerryGameMeters`) supera al
  GPS en mas de 5 % y 5 km (`routeGameFerryLonger`), se busca con los ferrys
  x0,5, x0,25 y x0,125 (`cheaperFactors`) y gana la primera que por tierra
  queda a 4 % y va mas por ferry. La coincidencia, las alternativas y el caso
  del #37 siguen con los km totales: con los de tierra, en 40 rutas largas de
  ETS2 con ferry 6 cambiaban con el juego por la misma ruta. Con `sim66.js`
  (150 pares con ferry, semilla 7, el GPS con -3,4 a +3,4 % de error): con el
  juego por un ferry que la nuestra no toma se encuentra en 698 de 763 pruebas
  en ETS2 y 643 de 686 en ProMods (antes 1 y 0); los que no, difieren menos de
  6 % por tierra o la del ferry es mas larga tambien por tierra. Por la misma
  ruta cambian 12 y 21 de 1.050, igual que antes (alternativas de siempre), y
  el caso del #37 da igual. El resumen compara lo que falta por tierra
  (`useOwnRemaining`) y el turn report dice "app X km (Y km by land)".
  Con un trabajo de bus es otra cosa (reporte #67, 03-12, ProMods, linea
  Pristina -> Skopje -> Argostoli -> Heraklion): el GPS del juego va por todas
  las paradas que quedan y cuenta cada cruce por el largo de los datos del
  juego (`distance` de `<prefijo>-ferries.json`), no en linea recta ni sin
  contarlo como el de un camion. La app iba de Skopje a Argostoli por el ferry
  de Igoumenitsa y el juego por tierra hasta Patras y el ferry corto: con esos
  largos y Argostoli -> Heraklion, lo que falta del juego da entre 0,6 y 1,9 %
  mas que la ruta por Patras en las 11 posiciones del reporte. No hay un peso
  del ferry que cierre con los dos reportes (el #66 pide x1,04 o menos sobre el
  tiempo del juego, el #67 x1,04 o mas): no se cambia el costo. Los POIs de ETS2
  traen cada cruce con sus terminales y su largo (`ferries`, `pois.ferries` de
  `client/mapbuild/pois.py`; la arista del grafo se empareja por las puntas,
  `ferryGameKm`, a menos de 210 m en todas las variantes). Con un bus exacto,
  sin waypoints y "fastest" (`followGameBusRoute`), lo que falta es la etapa
  mas las que quedan (`busRemainingLegs`, `busRestKm` en app.js: cada etapa se
  busca una vez por grafo, de a una por dato con `createBusyGate`, desde
  `routeGameRecheck`), con los cruces a su largo (`busLineKmOf`,
  `routeFerryDefKm`); si eso difiere del GPS en mas de 5 % y 5 km
  (`busGameFerryAction`), se buscan solo en la etapa los ferrys encarecidos o
  abaratados (`routeLikeGameBus`, `routeFerrySearch`). Las alternativas por
  otro camino no: con todas las etapas sumadas, el error de escala de las que
  quedan se come la diferencia de la etapa. Si la etapa sola coincide con el
  GPS y con las demas no, el GPS va a la proxima parada (un trabajo que no
  vimos) y no se hace nada. Con lineas inventadas entre terminales (270 por
  juego, semillas 7 y 11, `sim67.js` del reporte): con el GPS por nuestra misma
  ruta y -3,4 a +3,4 % de error no cambia ninguna de 1.350 pruebas por juego;
  con el juego por otro ferry en la etapa se encuentra en 189 de 238 en ETS2 y
  159 de 237 en ProMods, y en 3 se elige otra que tambien coincide. En la app,
  con la telemetria del reporte, cambia a Patras a los pocos datos de salir de
  Skopje. El turn report suma "N km to the last stop".
- Elegir entre rutas (16-12): el boton de las flechas del resumen
  (`routeChoiceBtn`, `openRouteChoices`) busca desde el camion la mas rapida,
  la que se sigue y las de `routeAlternatives` (x2, 4 intentos) y deja las que
  comparten hasta 80 % con cada una de las anteriores y no tardan mas de 50 %
  (`routeChoiceList`, `ROUTE_CHOICE`; con 70 % y 35 % la mitad de las rutas no
  tenia ninguna). 40 rutas por juego: ATS 11 con dos, 14 con una, 15 sin
  ninguna; ETS2 13, 10 y 17; 20 ms de mediana, 56 de maximo. Se dibujan en
  `route-choices` (debajo de la ruta) y se eligen en la lista o tocando la
  linea. La elegida queda por clave de ruta (`routeChoice.key`, destino y
  waypoints) y grafo: al recalcular, las aristas que no son suyas cuestan x3
  (`routeChoicePenal`); con x3 salian 70 de 72, y por eso al elegir se prueba
  x3, x6 y x12 hasta que sale la misma (`ROUTE_CHOICE_FACTORS`). Con una
  elegida no se la cambia por la del GPS del juego (`routeLikeGame`,
  `routeGameRecheck`), lo que falta va por nuestra ruta (`manual`) y el tiempo
  por los del grafo con la escala del resumen de cuando se eligio
  (`timeScale`): el ETA real del juego es el de su ruta y con una mas lenta
  por los mismos km daba lo mismo. Solo con un tramo (sin waypoints ni
  paradas del GPS del juego), solo en esta pestana, no se guarda al recargar
  y la app nativa todavia no tiene el boton. "via <ciudad>" sale de
  `routeChoiceLabels`: la ciudad cerca de una y lejos de las demas; en rutas
  por el mismo corredor (la demo, I-15) no hay y queda solo el color.
- La distancia a la parada mas cercana en el overlay del juego ("near" en
  `nav_hud`, item `near_stops` del cliente, para jugar por Moonlight o con una
  sola pantalla) no usa `pickFuelStop`: lo que elige el boton cambia seguido
  andando (62, 207 y a los 16 km 84). Es la de menos camino sin alejarse
  primero (`createNearStopPick`, `NEAR_STOP_AWAY_M`) y queda pegada hasta
  pasarla o que aparezca una mas cerca (`createNearStops`): el numero solo
  sube al pasar de largo. Puede no ser la que elige el boton, a proposito.
  Una busqueda de ruta por dato y sin timers: en una pestana detras del juego
  una cadena de timers queda en uno por minuto.
- El boton de parada (estacion o descanso, `addNearestStop`) elige con
  `pickFuelStop` y despues mira el camino de verdad (`reach`, findRoute desde
  el camion): si la elegida obliga a dar la vuelta (el camino mide 1 km mas
  que lo que se avanza hasta ella), se elige otra vez sin ella y queda la de
  menor 2 * camino - along. Cerca de la linea de la ruta no dice de que mano
  queda: en la I-80 este de Grand Island mandaba al area de la mano oeste
  (Discord, 19-10). Ordenar todo por el camino cambiaba 30 % de las
  elecciones y alargaba muchas: ganaban paradas lejos sobre la ruta.
  Despues se miran tambien las 8 mas cercanas y las 3 primeras sobre la
  ruta: gana una que no obliga a volver si cuesta 1 km menos (`near`,
  `switchM`). Por el rumbo no se veian las de al costado: elegia una a 3,6 km
  con otra a 546 m (Austin). Dejar ganar a las que obligan a volver subia
  esas elecciones en ATS. Si la elegida y la otra estan las dos sobre la
  ruta alcanza con 500 m (`switchRouteM`): bajando por la I-37 en George
  West (Discord 25-10, Chillaxingone) ganaba el area de la otra mano (salir,
  cruzar el puente y volver) contra la de la derecha, 642 m mas barata.
  Medido cada 1,5 km en 100 rutas por variante (semilla 3): cambian 37 de
  1.392 pedidos en ATS (36 con menos camino), 15 de 1.638 en ETS2 (12; los
  otros, hasta 286 m mas) y 8 y 14 en Coast to Coast y ProMods. Bajar
  `switchM` para todas cambiaba tambien una fuera de la ruta por otra sobre
  la ruta de 3 a 7 km mas lejos.
  El descanso tiene plazo: con los minutos que faltan (`restReachMeters`, a
  70 km/h de velocimetro con la escala de tiempo medida), si la elegida no
  se alcanza gana la de menor costo entre las que si (`maxReachM`), y si no
  se alcanza ninguna, la mas cercana por el camino (Discord 22-10,
  Chillaxingone). El aviso "Rest soon" salta a los 150 minutos de juego por
  defecto (Ajustes, "Rest warning": de 60 a 180, `REST_WARN_OPTIONS`, en
  cada dispositivo; antes 90 fijo y el juego avisa a las ~2 h): en 40 rutas largas de ATS el area
  elegida quedaba fuera de alcance en 68 de 370 lugares, y asi en 5, donde
  no hay ninguna a mano.
- Lo que falta y la distancia al giro se miden sobre la ruta entera
  (`routeMeters` de `createCityScale`, con `currentRouteFull`), nunca solo
  sobre la ruta recortada al camion: asi saltaban 5 km al entrar al hueco
  entre dos cajas de ciudad.
- Escala de ciudad (`createCityScale`): cada caja cuenta 30 m mas de cada
  lado (`CITY_MARGIN_M`) y el hueco entre dos cajas va a 1:20
  (`CITY_GAP_M` = 0). Sale de medir el GPS del juego con la posicion del
  "Copy turn report" (Sidney NE, 17-10): antes de mover esos numeros,
  medir asi otro lugar.
- Las distancias del mundo se ven por 20 en el juego (por 3 en la ciudad):
  150 m en linea recta son casi 2 millas en el GPS. Un waypoint se da por
  alcanzado por la ruta, al pasar por el punto mas cerca del icono o por el
  nodo de su tramo (`waypointReached`); en linea recta solo sin ruta
  (Discord, Gargamosch, 18-10: se iba 1 o 2 millas antes).
- Rotondas: `detectRoundabout` descarta anillos con lados rectos largos
  (`longestStraightFrac`: manzanas y colectoras de una mano) y prefabs
  compactos sin isla (`compactIslandM`: cruces de ATS con curvas cuadradas).
  Los umbrales salen de medir contra el nombre del prefab del parser; antes
  de moverlos, correr el simulador con `--rotondas`.
  En un prefab compacto, un toco (`prefabStubs`: brazo con la calle oculta en
  el mapa del juego) cuenta como salida, porque se ve y se maneja: en la de
  Frederikshavn -> Hirtshals (ETS2, 1185,-37177), de cinco brazos, los dos
  que siguen a la entrada son ocultos y se decia "primera salida" por la
  tercera. Y si el prefab tiene un toco y desde la entrada no hay dos curvas
  que rodean la isla, cuentan tambien las que salen de los otros brazos: en
  una de tres brazos la primera salida dobla una vez y la segunda rodea media
  isla (0 y 48 grados de mas en la de Zurich, reporte #63, que se callaba).
  El simulador cuenta igual las salidas por angulo (`salidaPorAngulo`).
  Prefabs de rotonda marcados por el constructor (28-11): `es_rotonda` de
  `client/mapbuild/build_route_graph.py` mira la ruta del prefab en
  prefabDescriptions (la palabra round o roundabout, o round2/round3 de
  ProMods: en ETS2 1.62 son 194 de 3.165, en ATS 22, con ProMods 375) y
  `write_prefabs` agrega al final del `-prefabs.bin` una seccion `TDRB` con una
  marca por arista. La version sigue en 1 y la web de antes lee solo el color,
  asi que no se rompe nada (`decodePrefabRoundabouts`, `routeGraph.edgeRoundabout`,
  `roundaboutEdge` en el ctx). En `detectRoundabout` la marca saltea solo las
  pruebas de las curvas (dos que rodeen la isla y la de la ruta): siguen los
  brazos redondos, 150 m y la isla. Con la marca sola, en ATS se contaban mal
  18 de 43 (los `us_divide_roundabout` de los distribuidores) y en ETS2 se
  tomaban prefabs largos con "round" en el nombre que la ruta cruza derecho.
  Asi, en 300 rutas por juego (semilla 7, con los archivos marcados): ETS2
  anuncia 588 rotondas en vez de 242 (582 con la misma salida que el conteo por
  angulo, que es otro metodo), ATS 22 en vez de 18; `giro_sin_aviso` de ETS2
  173 -> 164 y de los 108 giros que se van, todos pasan a rotonda o se corren.
  La regla de la T con la calle oculta no mira la marca: en un prefab marcado
  que la forma no reconoce (los de ATS) sigue avisando el giro. Los archivos
  salen con `generar_prefabs.py` del taller (corta si el v3 o el color no son
  los publicados) y se pide el nuevo subiendo `ROUTE_PREFABS_REV`, despues de
  subirlos a R2: en R2 desde el 28-11 (`ROUTE_PREFABS_REV` 2), 20 variantes;
  ats_161 sigue sin la seccion (no hay parse en el taller) y ahi la web hace lo
  de antes. `TRUCKDASH_PREFABS_DIR` (check_avisos) y `--prefabs` (simulador)
  prueban unos sin subir. En check_avisos: ETS2 con 13 rotondas nuevas y 3
  "keep left" que pasan a rotonda en el mismo nodo (Kaliningrad, Valmiera,
  Zenica), dibujadas con las calles ocultas, todas con la salida bien contada;
  ATS igual. "Build my map" los marca desde la proxima version del cliente.
  Giros exactos (29-12): desde que `relax_turns` no les devuelve giros a los
  tocos (reporte #81), `write_prefabs` cierra el `-prefabs.bin` con la seccion
  `TDEX` (`giros_exactos`, `decodePrefabExactTurns`, `routeGraph.exactTurns`).
  Solo en esos mapas `findUpcomingTurn` pasa `prefabColor` en el ctx, y con el
  se prenden el anillo armado con varios prefabs marcados (`MARKED_RING`:
  Munchen 4370,14337, el ovalo de ATS -1050,3263; una sola rotonda, con las
  salidas de la entrada y los tocos contados) y la T cuyo brazo de enfrente se
  termina un prefab mas alla (`llevaATocos`). Con los giros de mas la cuenta
  daba "septima" por la tercera; por eso no se prende con el grafo viejo ni con
  un mapa armado por un cliente viejo. `generar_prefabs.py` del taller no
  escribe la seccion: los archivos con ella salen del grafo completo, y
  `ROUTE_PREFABS_REV` y `ROUTE_GRAPH_V3_REV` suben juntos.
  Sin un nodo de la ruta antes de la entrada (recalculada a pocos metros: la
  ruta arranca en el tramo del camion, `startArcForHeading`, y sin lo
  recorrido) la entrada no se miraba como entrada y la rotonda salia como
  "turn left" (Almeria -> Murcia, ETS2, -56413,64667: "tercera salida" sin
  recalcular). Ahora la calle de llegada es el vecino de la entrada hacia
  donde queda el comienzo de la ruta, a menos de 30 grados por la curva de la
  arista, tambien entre las que llegan (`incoming` en el ctx: la llegada a una
  rotonda suele ser de un sentido). En 300 rutas por juego (semilla 7), los
  avisos de rotonda distintos tras recalcular antes del cruce bajan de 150 a 2
  en ETS2 y de 10 a 0 en ATS, y los al reves de 21 a 7; manejando sin
  recalcular nada cambia. Los 7 son el lado del icono (`direction`, de 60 m
  antes de la entrada contra 60 m despues de la salida): con menos camino
  antes cambia en las salidas casi derechas, y como esta en `turnIdentity`
  la voz puede repetir la frase.
  En esas 300 rutas de ETS2 se anuncian 242 rotondas en vez de 191, y las de
  salida distinta por angulo bajan de 4 a 1.
  Las rotondas ovaladas armadas con calles (sin prefab de rotonda, sin
  nombre que ayude) pasan por otra regla (`ovalRing`, `OVAL_RING`): hasta
  x2 de redondez, a lo sumo dos lados rectos (el tercero, `straightRuns`,
  menos de 0,06 de la vuelta), convexas, de 150 a 450 m y con 3 salidas. El
  ovalo de Colville (ATS, -81881,-63722, turn report del 23-10) decia "turn
  left" dos veces. Las manzanas de ATS tienen las esquinas cortadas en dos de
  45 grados y doblan tan parejo como un ovalo: lo que las separa son los
  cuatro lados rectos. En ATS, ETS2, Coast to Coast y ProMods entran 21
  anillos, todos ovalos, y ninguna manzana, rombo de autovia ni estrella.
- La voz habla de a una frase (`voiceQueueAction`): una nueva espera a que
  termine la que suena, salvo un aviso en el punto contra uno anticipado.
  Una rotonda se identifica por su salida, no por el lado (`direction`, que
  recalculando cerca de la entrada cambia en las salidas casi derechas y la
  voz repetia la frase: 7 rotondas en 300 rutas de ETS2 del simulador).
  Lo dicho se recuerda por maniobra (`turnIdentity`) para las ultimas 8
  (`createRecentManeuvers`, tambien el lector de pantalla), no solo la
  ultima: al pisar el nodo de un giro el aviso pasaba al siguiente, volvia
  un dato y la voz lo repetia ("keep right" dos veces en Salem; 11 en 480
  rutas del simulador, 0 asi; `voz_repetida` en el simulador).
  Los `sentido_al_reves` del simulador pueden ser falsos: la zona junta
  varios giros y la suma pasa los 180 grados (Panevezys) o se le suma una
  horquilla callada de antes (Albacete); un "keep right" donde la ruta
  dobla a la izquierda y la otra rama dobla mas es correcto (Salem,
  Wenatchee, 22-10).
- Un giro sin otro camino se calla (`quiet` de `detectManeuver`), salvo la
  entrada a un anillo (`ringThrough`): solo tramos de un sentido y sin
  repetir nodos. Con cualquier camino dirigido, toda esquina con un brazo
  muerto de prefab parecia una rotonda (Discord, 17-10, Oregon).
  Tampoco la esquina en escuadra (60 a 120 grados entre tramos rectos) de
  una cruz con dos brazos muertos: la calle se termina y hay que doblar
  (salida 115 de Rockford, Discord 18-10, Gargamosch). Con un brazo muerto o
  con la calle curvandose (sierras, zigzags), callada. Los dos brazos tienen
  que salir del mismo nodo, como en la cruz (los brazos de un prefab se unen
  todos entre si): cada prefab en T con el brazo oculto, y cada bahia de
  sobrepaso, cuelga de dos nodos seguidos de la ruta, y una curva con dos de
  esas se anunciaba ("turn left" en la ruta 60 de Islandia, reporte #47,
  13-11). En 1.200 rutas (ATS, ETS2, Coast to Coast, ProMods, semilla 7) se
  van los avisos de 30 lugares, dibujados: curvas sin otra calle, con tocos o
  bahias al costado (Kaliningrad en check_avisos). Uno solo tapaba otro:
  saliendo del patio de Springfield IL la ruta dobla 18 grados con una calle
  a la derecha y ahora se dice ese "keep left" (`turnAfterFork` ya no tiene
  el giro de la esquina).
  Salvo que el brazo de enfrente sea un toco (`prefabStubs`, en `ctx.stubs`):
  desde el nodo de entrada sigue derecho (20 grados), se une a otro toco del
  mismo nodo y queda mas lejos que el brazo por donde sale la ruta, y la
  ruta dobla hasta 120 grados. La cruz con semaforos de Bakersfield (ATS,
  -104665,7299, reporte del 26-10) tiene ocultos el brazo norte y el este,
  la ruta dobla 90 grados al oeste y a los 10 m la calzada vuelve al norte:
  a 60 m dobla 40 y se callaba. Cada condicion saco falsos: con "dos brazos
  muertos" a secas, la T de Tulsa (el otro "brazo" era el rombo de la calle
  de despues); con tocos de dos prefabs pegados, una T de Messina; sin lo
  de "mas lejos", los cruces chicos que se pasan derecho en una curva
  (Moline, Olbia: llegando en curva, un brazo del costado queda a 20
  grados); sin el tope, la vuelta en U por una rotonda con los brazos
  ocultos (Sevilla -> Olhao, ProMods). En check_avisos suma 2 cruces de
  campo (Helena, Yankton); ETS2 igual. En el simulador (semilla 7, 120
  rutas de ATS, ETS2, Coast to Coast y ProMods) suma 45 avisos, dibujados
  uno por uno: cruces con el brazo de enfrente oculto, y tres rotondas sin
  reconocer con brazos ocultos que dicen "turn right" en la primera salida.
  Ni la T o la Y con la otra calle oculta (`stubTee`, 27-11): el otro brazo
  es un toco y la ruta no tiene otra salida de verdad, asi que la esquina se
  callaba aunque se ve la otra calle (en el parser es `hidden`: el grafo no
  la tiene, pero se maneja). En la T de Odense -> Kiel (ETS2, 888,-21811) la
  ruta llega por la barra y dobla al norte, y el brazo sur sigue por una
  calle oculta. Se mide donde el toco se separa de la ruta (a mas de 3 m, por
  la curva de la arista): la ruta dobla 50 grados o mas entre los 25 m de
  antes y de despues, hasta 150, y el toco se va 30 grados o mas para el
  otro lado. Asi tambien la T cuyo palo se curva antes de la barra, que a
  60 m no dobla. Desde el 27-11 tambien el toco de enfrente (la calle que
  sigue derecho es oculta y la ruta dobla, la T de Tulsa, que se callaba): con
  el simulador contando los tocos como salidas eran la mayoria de sus giros
  sin aviso, y dibujados son T de verdad; una curva con una entrada enfrente
  no llega porque en 25 m no dobla 50. Solo el del mismo lado sigue callado
  (las dos calles doblan), y la entrada a una rotonda no cuenta. Tampoco una rotonda
  compacta con los otros brazos ocultos (Bilbao, Murcia, Innsbruck ->
  Zurich): adentro del prefab la ruta tambien dobla con un toco del otro
  lado, y "turn left" ahi era pasar derecho. La separa una curva del prefab
  (entre el nodo del cruce, el toco y los vecinos de los dos) que rodea la
  isla, `extraTurningDeg` de 30 o mas (de 37 en la chica de Malaga -> Almeria
  a 148 en las rotondas de la muestra; 0, o 1, en las 60 T); esas ahora las
  reconoce casi siempre `detectRoundabout` (ver
  rotondas). El aviso va en el nodo de donde sale el toco, la entrada al
  prefab, como los otros giros. Lo busco el reporte #63, que resulto ser una
  de esas rotondas.
  En 60 rutas de ETS2 habia 71 esquinas con un toco del otro lado y sin
  aviso (dibujadas con las calles ocultas del parser: T e Y de verdad, y
  las rotondas); quedan 13, rotondas, puntas de ruta o cruces con otra salida.
  Con las dos reglas (y las rotondas de abajo), en 300 rutas por juego
  (semilla 7): ETS2 pasa de 2.441 a 2.738 avisos y ATS de 2.162 a 2.279;
  giros nuevos en 265 lugares (183 y 82), 51 rotondas mas en ETS2, y los
  `giro_sin_aviso` bajan de 65 a 58 y de 37 a 31. Ninguno se pierde: 17 se
  corren al nodo del toco (hasta 75 m, para el mismo lado) o pasan a
  rotonda. Dibujados 72 nuevos, con las calles ocultas del parser. Suben
  `giro_sin_otra_salida`, `aviso_sin_opcion` y `giro_en_recta`: el simulador
  no ve las calles ocultas, y en una T cuyo palo se curva la zona dobla poco.
  check_avisos: ATS +3 (Helena, Yankton, Pendleton) y ETS2 +13.
  Con el toco de enfrente (27-11) y el simulador contando los tocos como otra
  salida en los cruces (`verdadDeCruces`, la marca `oculta` en giros y en
  `giro_sin_aviso`), en 300 rutas por juego: `giro_sin_aviso` de 146 a 55 en
  ATS y de 257 a 173 en ETS2, `decision_sin_aviso_en_zona` de 12 a 7 y de 23
  a 12; avisos de 2.279 a 2.416 y de 2.738 a 2.899 (139 y 198 lugares). Los
  83 que se corren tienen uno igual a menos de 80 m. Dibujados 50 nuevos y
  los 26 de check_avisos (ATS +8, ETS2 +19): T e Y con la calle de enfrente
  oculta. De los `giro_sin_aviso` que quedan, los de calle de verdad son casi
  todos rulos de trebol (la bifurcacion de antes ya se aviso) y rotondas
  compactas que `detectRoundabout` no reconoce por forma (brazos poco
  redondos, curvas de 79 a 89 grados donde pide 90: Kiruna, Munchen, Atenas):
  lo robusto es marcar los prefabs de rotonda en el constructor.
- Los puntos de la curva de un prefab cortan el grupo de nodos de cruce
  (`junctionClusterEnd`). Si un grupo no avisa nada o se calla,
  `junctionManeuver` mira el prefab entero (60 m): partida, una T se callaba.
  Juntar siempre no: mezcla el giro con la curva de la calle de despues.
  Por los puntos de la curva el tramo puede pasar los 50 m del corte hasta
  esos 60 m (la cruz de Modesto con dos brazos muertos, 21-10); un tramo sin
  puntos de curva de 50 m o mas sigue cortando: son dos prefabs.
  Si el grupo arranca en otro prefab pegado y asi pasa los 60 m, la mitad
  que sigue (a menos de 160 m) se mide con la primera cuando se calla, dobla
  para el mismo lado (o la primera no dobla), sus nodos comparten un vecino
  (los otros brazos se unen a los dos: es el mismo prefab) y la curva entre
  las dos dobla para un solo lado (no la 2.a salida de una rotonda chica sin
  reconocer, Oslo), con el aviso en el nodo de entrada (`mismaCruz`): la
  esquina de Davenport -> Quincy despues de un rombo y la segunda vuelta de
  una S (una cruz a 38 m de una T, Wenatchee -> Everett) se callaban (ATS,
  21-10). Sin el vecino comun ponia el giro en otro cruce (Tulsa -> Ardmore,
  Topeka). En 900 rutas por juego: +55 avisos en ATS, +50 en ETS2, ninguno
  perdido ni movido.
  Tambien cuando ninguna mitad llega al umbral (35 grados) y juntas si: la
  cruz de Idaho Falls (ATS, -63981,-32641, Discord 21-10) mide 71 m por la
  curva, dobla 61 grados en dos mitades de 21 y 26, y su brazo de enfrente,
  cortado con barreras, no tiene calle: "Continue straight". Ese brazo se
  mide por adentro del prefab hacia el brazo norte (+63), no derecho; aun
  abierto habria dado "keep left". En 900 rutas de ATS y ETS2 y 600 de Coast
  to Coast y ProMods: 11 lugares mas, ninguno perdido ni movido (T e Y
  anchas; en Madaba, ProMods, "turn right" con otra salida a +70 del mismo
  lado, como pasa con un grupo solo).
  Hasta el 18-11 la otra mitad tenia que estar a menos de 80 m: la cruz con
  semaforos al este de Billings (ATS, -47829,-43712, reporte #59), un
  `us_cross_angled` de 2-1-2 carriles, tiene 104 m de curva del brazo oeste
  al norte, dobla 48 grados en mitades de 3 y 23 y tiene ocultos los brazos
  este y sur: "Continue straight" donde el GPS del juego dice "turn left".
  Con 160 m (`mismaCruzM`), en 1.200 rutas (300 de ATS, ETS2, Coast to Coast
  y ProMods, semilla 7) suman 14 avisos, ninguno perdido ni movido, y con
  250 m da lo mismo. Dibujados: la misma cruz en Peoria y Fort Collins (este
  tambien en check_avisos), T e Y anchas (Modesto, Munchen, Bitola, Katowice
  a 147 m, Ostroleka), cruces en X (Carson City, Huntsville) y dos rotondas
  compactas sin reconocer (Poznan, Liege). Dudoso uno: la T de calles
  iguales de Calarasi -> Pleven (ProMods, 58191,37428), la ruta por la barra
  y la calle curvandose 41 grados entre antes y despues, con el palo de la T
  doblando mas para el mismo lado ("turn left", como Madaba).
  Las segundas vueltas de una S que siguen calladas (Salt Lake -> Twin Falls,
  Timisoara) no tienen otra calle en el grafo: el brazo este de la T de Salt
  Lake (n84167) solo se une a la ruta y la calle oeste de la de Timisoara no
  sale a 120 m (`leadsAway`). Es la regla del giro callado, no un error.
  Medirlas despues de un giro anunciado con una entrada de 15 m (21-10)
  tomaba como otra salida volver a entrar a la cruz recien dejada ("turn
  left" despues de la cruz de Koln -> Osnabruck): sin eso quedaba 1 aviso
  en 1.800 rutas, y no se hizo.
- Una bifurcacion se deja al giro que viene a menos de 250 m solo si ese
  giro se anuncia (`turnAfterFork`): la curva callada de una rampa que
  termina en una T sin otra salida tapaba la salida 50 de la I-25 en
  Walsenburg (ATS, 18-10) y no se decia nada.
  Tampoco si el giro es para el otro lado despues de una salida de una mano
  (`salidaDeUnaMano`): salir a la derecha y doblar a la izquierda al final de
  la rampa avisa la salida primero (salida 115 de Rockford, 18-10).
  Ni si findUpcomingTurn lo junta con una curva callada de antes
  (`continuesTurn`): la rampa a la US-395 norte en Spokane dobla sin otra
  calle y 20 m despues cruza derecho una cruz que con la curva en la entrada
  "dobla" 43 grados; no se decia nada en la salida (turn report, 23-10).
- Una salida que a los 150 m vuelve por donde se vino (la calzada contraria
  donde termina una autovia) no es rama de una bifurcacion (`forkInCurve`).
- Una salida que vuelve a la ruta no es otro camino: tiene que llegar a 120 m
  del cruce (`escapeM` de `leadsAway`) sin pisar la ruta de los 100 m que
  siguen (`rejoinM`), y si es de un solo sentido (una calzada que se abre
  alrededor de una isleta) tampoco la de los primeros 120 m
  (`branchLeadsAway`, en detectManeuver, sideExitToward y otherBranchesAt).
  En la US-6 al oeste de Tonopah (ATS, -98772,-5680, turn report del 25-10)
  la calzada se abre en dos y se junta a 100,0 m: la rama salia del cruce
  por la ruta misma, y se decia "keep left" pegado al "turn right" de 400 m
  despues. Las calles de doble mano siguen con los 100 m: bloquear toda la
  ruta a menos de 120 m callaba triangulos y lazos de calles que el juego
  avisa (El Centro, Cody, Bloomington, Belgrado). En 500 rutas por variante
  (semilla 11) cambian solo calzadas partidas: 1 aviso en ATS (Medford), 3
  en ATS ProMods (Medford y una curva cerca de Penticton con los dos
  carriles separados), ninguno en ETS2 ni ETS2 ProMods; ningun nombre.
- Dos calzadas de un sentido que se separan casi paralelas (la colectora al
  lado de la autopista) no llegan a los grados de una bifurcacion: si a 100 m
  ya van a 10 m y la ruta toma la que se abre, es "keep" (`parallelFork`).
  Con carriles manda la flecha del juego de la rama de la ruta (`laneTurn`
  en el ctx): sin flecha a un costado, la ruta es la autopista y no se avisa.
  Y si la flecha de la ruta va a un costado y la de la otra derecho, se avisa
  aunque por angulo la ruta sea la mas recta: llegando en curva al I-35 norte
  en San Antonio (ATS, -13248,54085, turn report del 25-10) la ruta sale a
  +3,5 grados y la otra calzada a -3,9, y a los 400 m se cruzan por un
  puente; no se decia nada y el camion siguio por la otra. Salvo que la ruta
  se lleve mas carriles que la otra (`laneMask`: es la autopista y la otra
  un carril que sale), y el lado lo dan los carriles que van solo por cada
  rama, no la flecha (sale del rumbo en las puntas del prefab: en ETS2 hay
  salidas a la derecha con "slight left"); si se mezclan, nada. En todo el
  grafo cambian 34 lugares de ATS y 168 de ETS2, casi todos salidas de una
  autopista que dobla donde no se decia nada; 2 y 11 pasan de "keep left" a
  "keep right" en el mismo nodo, ramas que se cruzan como la de San Antonio.
  Con los carriles partidos de un lado (`porCarriles` y `lado`), la rampa
  puede ir pegada a la calzada mas de los 100 m: ahi los 10 m se miran tambien
  a 250 y a 500 m (`forkLegM`, `forkFarLegM`). La salida a la izquierda de
  -50174,-13949 (ETS2, Reino Unido, reporte #50, 14-11) da la vuelta por un
  rulo y va a 1,8 m a los 100 m, a 4,7 a los 200 y a 10 a los 250: no se decia
  nada. En 300 rutas por variante (semilla 7) suma un aviso en ProMods
  (Grimsby -> Manchester, la misma salida con rulo, dibujado); check_avisos igual.
  En la bifurcacion por angulo, lo mismo cuando la rama de la ruta no tiene
  flechas (sirven todos los carriles) y la otra sale a un costado: la
  autopista que dobla 8 a 10 grados en una salida comun daba "keep left"
  (I-90 en Montana e Idaho, turn report del 23-10). Si la ruta tiene flecha
  derecho pero no la sirven todos los carriles, se avisa igual, sin nombre
  (`through`): "Keep left onto US-395" salia del cartel de la salida que
  viene, 1 km antes, y esa salida es a la derecha.
- En la bifurcacion por angulo el lado es donde la ruta se separa de la otra
  salida (`laterTurn`), mirando a 60, 100 y 155 m: una salida de autopista se
  abre de a poco. En Wells (ATS, -79883,-20728, reporte #44, 13-11) la rampa a
  la US-93 sale a la derecha de la I-80 y a los 190 m dobla a la izquierda por
  arriba de la autopista, todo en un prefab: a 60 m iba 7 grados a la derecha
  (no llegaba a los 8) y a 250 m ya a la izquierda; se decia "keep left". En
  1.200 rutas no cambia ningun otro aviso.
- La bifurcacion lejana (`farFork`, a 500 m) no cuenta una rama que se separo
  para un lado y lejos queda del otro: cruzo la ruta por un puente y el lado
  es donde se separan (US-63 en Columbia, 16-10). Ademas de los 8 grados a
  250 m, vale estar a `parallelForkSepM` (10 m) a `parallelForkM` (100 m):
  la salida de la I-70 en Colorado (-48320,-6177, turn report #5, 26-10) va
  17 m a la derecha a los 100 m pero solo 4 grados a los 250, y pasa por
  arriba a los 350; se decia "keep right" donde la ruta sigue por la
  autopista y el camion salio. En 300 rutas por variante (ATS, ETS2, Coast
  to Coast, ProMods) cambian 9 lugares, todos ramas que se abren de un lado
  y lejos quedan del otro: 8 "keep" de mas y uno que pasa a "keep left"
  (Marysville -> Kansas City, la ruta es la de la izquierda).
- La bifurcacion por angulo (a 250 m) no cuenta la curva de la calle de
  despues de un cruce que se pasa derecho: si a `parallelForkM` (100 m) la
  ruta no se desvio `forkMinDev` (6 grados), la otra salida ya se abrio
  `forkMinSep` (8) y ahi es de doble mano, nada. En la cruz del reporte #12
  (ATS, -77362,-48018, cerca de la US-95; 30-10: "keep right" con un solo
  carril y yendo derecho) la calle de al lado va a -35 grados a los 100 m y
  la ruta a 0,3, y dobla a la derecha recien a los 150 m (22 grados a los
  250). La doble mano se mira a los 100 m porque los tramos de adentro del
  prefab son de un sentido aunque la calle no. Sin esa condicion cambiaban
  27 lugares, casi todos ramas de un sentido de autopista que se separan de
  a poco con la ruta derecha (la rampa que se abre en dos en Sheridan ->
  Casper, "keep right" bien dicho). Con ella, en 1.129 rutas (300 por
  variante de ATS, ETS2, Coast to Coast y ProMods, semilla 7) cambian 4
  lugares, dibujados: 3 "keep" menos en una cruz o una Y de calles
  (Columbus -> Sioux City, Porto -> O Barco, Folkestone -> Portsmouth) y en
  Edirne -> Corlu (ProMods) el "keep right" pasa a "turn right" 70 m
  despues, en el nodo donde la ruta dobla 40 grados. check_avisos igual; el
  simulador (60 rutas por variante, semilla 7): 3 avisos menos en ETS2 y 1
  en Coast to Coast, ningun sospechoso nuevo.
- Un giro no se da por pasado por estar en el primer nodo del cruce: parado en
  la linea de una T el camion queda ahi y decia "Continue straight" (Discord,
  Gargamosch, 18-10). `turnPassed`: hasta 15 m despues del ultimo nodo decide
  el rumbo del camion (`findUpcomingTurn(heading)`) contra como se entra (los
  ultimos 10 m antes del nodo, no los 60 m de `inBearing`): pasado si se
  desvio 25 grados (o la mitad del giro) hacia la salida.
- El nombre de un aviso ("onto I-84", `roadSignForTurn`) lo votan los carteles
  de ruta de la salida: no los del cruce ni los de antes (el punto de la ruta
  mas cerca del cartel tiene que quedar 10 m pasado el nodo del giro), ni los
  que quedan mas cerca de otra salida (`otherBranchesAt`) o a mas de 80 m de
  la ruta (`exitSignTest`). Si hubo carteles y ninguno vota, sin nombre. El
  "I-80" a 14 m del nodo nombraba la rampa a la I-84 en Salt Lake City
  (Discord, 19-10). Medido en 450 rutas de ATS: 183 nombres mejores, 6
  peores, unos 100 ambiguos sin nombre; ETS2 no cambia (sus carteles son de
  destino). `check_avisos` no mira nombres: comparar a mano contra main.
  Tampoco votan los de la otra mano: a mas de 5 m a la izquierda de la ruta
  (`leftM` de `exitSignTest`; casi ningun cartel queda entre -5 y 5). Los
  del puente sobre la autopista recien dejada son de sus rampas: "Turn left
  onto I-90" al final de la salida (Discord, 20-10). Con -15 m en los tramos
  de un sentido volvia eso: en el cruce de la rampa los nodos del prefab son
  de un sentido. El "keep" por carriles (`laneKeep`, tambien el de "Highway
  exits") va sin nombre: se sigue por la autopista y los carteles que vienen
  son de las salidas ("Keep left onto US-71" en el trebol de Joplin).
  Medido en 450 rutas de ATS contra los escudos a la derecha de la ruta de
  0,2 a 3 km despues (lejos de los cruces), en los 716 avisos que los tienen:
  181 mejores (124 bien, 57 sin nombre) y 46 peores (39 sin nombre, 7 con
  otro). Siguen mal los del lado propio antes de un cruce (el "I-49" de la
  entrada a la autopista).
  Un cartel con varios escudos (una entrada por escudo en el mismo punto,
  `groupSignsByPoint` al cargar) vota por todos, y un empate lo gana el
  numero con mas carteles junto a la ruta que junto a las otras ramas
  (`labelEvidence` de `exitSignTest`, de las dos manos); si no, el primero.
  Antes votaba solo el primero del archivo: "Keep left onto I-94" en la
  bifurcacion de la Kennedy, que es la I-90 (Discord, 20-10). En las mismas
  450 rutas: 175 nombres cambian, 163 entre numeros de un mismo cartel; en
  los que se pueden juzgar, 509 -> 521 bien y 83 -> 71 mal.
  Un empate entre carteles distintos (cada uno paso `exitSignTest`) es un
  tramo compartido y gana la interestatal (I-35E si, I-72 Bus no), antes de
  `labelEvidence`: "onto US-36" por la I-72 / US-36 / US-67 al este de
  Jacksonville (Discord, 20-10). Un solo cartel con los dos escudos sigue
  con `labelEvidence` (puede ser el portico de una bifurcacion). En 450
  rutas de ATS cambian 8 nombres, todos de una US a la interestatal del
  mismo tramo; la regla para todo empate cambiaba 43, con 2 peores.
  Si tambien empatan en `labelEvidence` y dos carteles o mas traen los dos
  escudos, es el tramo compartido y gana la interestatal, salvo que empate
  su "Bus" (un enlace): I-435 / US-50 en Kansas City, I-82 / US-97 en
  Yakima; en 450 rutas de ATS, 7 nombres y ninguno peor. Con un cartel solo
  no: era el portico (Truckee, Cheyenne) o la US que se toma (Fort Smith,
  Columbia). De los 41 avisos "US con la interestatal despues", casi todos
  son la ruta que deja la autopista por la US (Spokane, Peoria).
  Los escudos de rutas historicas ("US-66 Hist", `sinHistoricas`) votan
  solo si no voto otra ruta, y desde dos: "onto US-66 Hist" en Kingman
  era la US-93 (en 450 rutas, 6 nombres: 3 mejores, ninguno peor, 3 sin
  escudos despues para juzgar). De las 9 "Bus" que quedan, 4 tienen 2 o 3
  carteles junto a la ruta (se va por el loop: Bozeman, Springfield MO) y 5
  un voto solo (Kirksville, Hot Springs); dejar sin nombre el voto solo
  contra 3 o mas muestras sin cartel de la salida da 11 mejores, 47 peores.
  Los carteles de ETS2 con la clave del juego (`traffic_rule.limit_80`, 399
  de velocidad) o un texto sin traducir (`@@fp_de_diesel@@`) no son nombres:
  `groupSignsByPoint` los saca al cargar (18 de 2124 avisos en 300 rutas), y
  les saca los espacios de mas (4.656 en ETS2: "Richtung     Dalasysla").
  Cada muestra vota con el cartel mas cercano que pasa `exitSignTest` (no
  con el mas cercano a secas: si era de la otra mano tapaba al bueno y el
  aviso salia sin nombre), un cartel vota una vez aunque lo encuentren dos
  muestras, y en una bifurcacion los de los primeros
  `ROAD_SIGN_FORK_NEAR_M` (200 m) votan solo si no voto ninguno de mas
  adelante ("Keep right onto I-20" saliendo de la I-20 en Shreveport). Los
  de destino de ETS2 votan igual (`exitSignTest`, con la mano sacada de la
  corrida `p[6]`: negativa en el Reino Unido) y su respaldo no es de la
  otra mano (`lado`): una de cada cuatro ciudades nombradas quedaba atras
  ("toward TALLINN" saliendo de Tallinn). Medido el 21-10: ATS 266 -> 307
  bien, 76 -> 66 mal, 100 -> 69 sin nombre (de 448); ETS2 125 -> 53 atras,
  246 -> 306 adelante, 50 avisos mas sin nombre. Las rotondas no pasan por
  `exitSignTest` (en ETS2 casi no fallan: 6 de 53). Con el test desde la
  entrada a la salida cambian 95 nombres de rotonda en ETS2 sin ganar
  (adelante 307 -> 299, atras 53 -> 48, mas nombres locales: "centro",
  "Péage à 400 m"); en ATS los 9 que se pueden juzgar ya estaban bien.
- Recalculada parado (bajo `ROUTE_HEADING_MIN_KMH`), la ruta arranca en el nodo
  mas cercano: frente a una T es el del cruce, y sin nada antes el recorte lo
  borraba y no se avisaba ese giro (Discord, Gargamosch, 18-10, Rockford).
  `stoppedRouteLead` le antepone una entrada sobre el rumbo del camion si el
  nodo esta adelante y la ruta no sale de ahi para atras.
  Andando arranca en la proyeccion sobre el tramo del camion, que puede ser
  otro carril del prefab: a 1 o 2 m de un nodo esa cuerda iba para cualquier
  lado y el giro se ponia en el primer nodo del cruce, a 0 ft, y otro
  recalculo lo corria al siguiente ("Turn left onto US-85 in 0 ft" dos veces
  y la voz repitiendo, Cheyenne, Discord 22-10). A menos de 5 m del primer
  nodo arranca en el nodo con la misma entrada (`snapRouteStartToNode`),
  salvo que siga lo recorrido. Recalculando cada 5 m antes de cada giro en
  30 rutas por juego, los avisos falsos pasan de 14 a 11 en ATS y de 14 a 12
  en ETS2, sin los de sentido contrario; los que quedan ya estaban (el mismo
  giro en otro nodo de una cadena de cruces).
  La telemetria con el camion en 0,0 exacto es un dato sin posicion
  (`positionAtOrigin`, en `handleTelemetry`): la app lo tomaba como un salto,
  recalculaba desde 0,0 y otra vez al volver, sin lo recorrido.
  Si se recalcula sin desviarse (cambio el destino o un waypoint) y el camion
  sigue sobre la ruta de antes, se conservan lo recorrido (`routeBehind`) y
  el rumbo aunque este parado (`recalcOnRoute`): adentro de un cruce la ruta
  nueva arrancaba sin sus primeros nodos y el giro se perdia (1 de cada 5
  recalculos a menos de 35 m de un cruce con aviso; asi, 1 de cada 35). No
  recien calculada en el deposito ni al final del viaje.
- Lo recorrido (`routeBehind`) incluye el comienzo de la ruta
  (`passedRoutePoints`); el simulador y `check_avisos` lo arman igual.
- Se recalcula tambien al tomar la otra rama de una bifurcacion, sin esperar
  los 200 m de `OFF_ROUTE_THRESHOLD_M` (`offRouteBranch` en pure.js,
  `tookOtherBranch` en app.js, dos datos seguidos; reporte #7, 27-10). En
  Amarillo la ruta subia de la colectora a la rampa de la I-40 (-25691,21145)
  y el camion siguio por la colectora: van a 15 m a los 60 m y a 52 a los
  200, la app mostro el aviso siguiente de la I-40 y recalculo 260 m despues
  con la vuelta encima ("turn right in 0 ft"); asi, a los 63 m (la app con
  telemetria falsa, Playwright). Mira las otras salidas de los nodos de lo
  recorrido (200 m), cada una siguiendo lo mas derecho 300 m salvo que
  vuelva a la ruta: es esa si el camion va a 12 m o mas de la ruta (a la
  calzada, `routeDrawShift`: la autovia de una sola arista tiene el eje
  entre las calzadas), tres veces mas cerca de la rama, pasado 12 m por ella
  y con su rumbo (35 grados); parado (sin rumbo), nada. Si lo recorrido ya
  no tiene el nodo de antes de la bifurcacion (una arista larga), como se
  llega sale del ultimo tramo. Medido en 158 rutas de ATS, ETS2, Coast to
  Coast y ProMods (semilla 7): manejando 8.100 km sobre la ruta corrido
  -3,5, 0, 3,5 y 6 m, ningun recalculo de mas; tomando cada otra salida de
  cada cruce (3.098), salta en 3.023, mediana 36 m y p90 60 a 102 m (con los
  200 m, 1.073 en los primeros 300 m, mediana 225 m). Las que no saltan son
  tocos de 40 a 100 m que se apartan 12 a 17 m. Unos 4 us por dato.
- `tools/simular_navegacion.js` maneja rutas de las 17 variantes con el codigo
  de app.js y pure.js y lista sospechosos (escala, recalculos, avisos, voz,
  rotondas); `tools/dibujar_simulacion.py` dibuja cada uno. Correrlo antes y
  despues de tocar el ruteo o los avisos, con la misma `--semilla`.
  `--estados or,wa` (y `--destinos`) eligen rutas de esos estados; cada
  "turn" queda en `giros.json` con las otras salidas de su cruce.
  Tambien recalcula cada 10 m en los 120 m antes de cada aviso, sobre el
  carril y con el comienzo de la app (`recalcRouteStart`), y lista como
  `aviso_al_reves_tras_recalculo` / `aviso_distinto_tras_recalculo` lo que
  se muestra a menos de 150 m del cruce y no salio manejando sin recalcular:
  otra identidad, y la voz lo repite. Nadie lo miraba y asi entro la
  regresion de Cheyenne (0c0f37e). Con 60 rutas por juego y semilla 1, main
  antes del arreglo daba 146 recalculos malos de 3.477 en ATS y 254 de 4.983
  en ETS2 (57 y 70 avisos al reves); con el arreglo, 78 y 151 (7 y 3). Los
  que quedan son casi todos recalculando encima del nodo o el mismo giro en
  otro nodo de una cadena de cruces. `--antesDelGiro 0` lo saltea.

- Semaforos y pasos a nivel (16-12; TruckSim GPS 1.5.0 los avisa): abajo del giro, en el panel
  y en la ventana flotante, el proximo de cada uno a unos segundos de camino ("Traffic light in
  200 m", `findSignalsAhead`, `routeSignalsAhead`, `createSignalWatch`; ajuste `navSignals`,
  prendido). Sin voz. Tambien en la vista de cabina, en la app nativa (`senales` de
  `navegacion()` en `conduccion.js`, `FilaSenales` de `PanelNav.kt`) y en los dos overlays por
  `nav_hud` (`signals`, `navHudSignals`: clase, metros de a 10 y el texto ya traducido; el de
  OBS lo arma de nuevo con `signalsHtml`, que solo acepta las clases que conoce, y el del juego
  dibuja el icono con Tk y escribe el texto, `senales_validas` y `_fila_senales` de
  `client/overlay.py`, desde el cliente 1.5.53). Con solo el overlay de OBS
  abierto tambien se calculan. La guia los nombra en el modo navegacion; la linea del overlay
  del juego se suma a la guia al sacar el cliente. Salen de los `semaphores` de cada prefab (`client/mapbuild/semaforos.py`): un
  semaforo va en la entrada del prefab si hay uno de rumbo parecido adelante (en ATS es el poste
  del otro lado del cruce, a 4 m o mas de todo carril), y un paso a nivel donde el camino pasa a
  menos de 9 m de la barrera. El perfil (`def/world/semaphore_profile*.sii`) dice que es cada uno
  y casi siempre lo dice el nombre (`clase_por_nombre`); `semaforos_perfiles.py` guarda solo los
  que el nombre confunde, y sale de `generar_perfiles_semaforo.py` del taller, que lee el juego y
  los mods de mapa: correrlo con un juego o un mod de mapa nuevo. La barrera de un puente movil
  (`_br`, `cross_ship`) baja por un barco y no se avisa. Van en la seccion `TDSG` al final del
  `-prefabs.bin` (`write_prefabs`, `decodePrefabSignals`): la web de antes mira solo si lo que
  sigue al color es `TDRB`. Se regeneran con `generar_prefabs.py --publicado <bajado de R2>` y se
  piden subiendo `ROUTE_PREFABS_REV` despues de subirlos, nunca antes: en R2 desde el 16-12
  (`ROUTE_PREFABS_REV` 3), 20 variantes (ats_161 no tiene parse y queda sin ellos). En la demo de ATS hay 12 semaforos y ningun paso a nivel.

## Parser propio, fase 1: lector de archivos (27-11)

- `client/juego/` lee los archivos del juego en Python, sin Node ni modulos
  nativos: `cityhash` (CityHash64, igual al nativo en 69 vectores de 0 a 299
  bytes), `archivos` (HashFS v1 y v2, ZIP tambien con firma `AEM!`, carpetas y
  mods en partes), `sii` (texto, BSII y ScsC, y el locale) y `montaje` (base,
  DLC y mods, el ultimo gana). Es la fase 1 del plan del 25-11
  (`plan-independencia-mapas-2026-11-25.md` del taller): todavia no lo usa el
  armador, solo `partida_gps.py`, que toma de `juego/sii.py` el descifrado y
  los lectores de .sii (los nombres viejos siguen ahi para sus tests).
- Las trampas de los mods protegidos son las mismas que resuelve el armador
  (`builder/README.md`): entradas basura con su motivo en `salteadas`, la
  lectura flexible de una entrada que no cierra (`leidas_como_truco`), listados
  guardados como archivo, la tabla de metadatos sin comprimir (el campo cuenta
  valores de 4 bytes), zlib cortado, deflate sin cabecera (2) y zstd (4, con
  Python 3.14 o la libreria zstandard; el .exe y CI van con 3.12 y no lo leen).
  gdeflate (texturas) no: `CompresionNoSoportada` para ese archivo solo.
- Un caso nuevo de un mod va con su test en `test_juego_archivos.py`, armando
  el archivo a mano (`armar_v2`, `armar_v1`, `_zip`); CI no tiene el juego. La
  comparacion contra archivos reales (zipfile de Python para los ZIP y el
  extractor de WSL para HashFS) y la medicion de tiempo y memoria estan en
  `validar_lector_scs.py` del taller.
- No portar codigo de TruckLib ni del Extractor de sk-zk (GPL-2.0, no se puede
  mezclar con la AGPL-3.0). truckermudgeon/maps (GPL-3.0) y ts-map (MIT) si
  sirven de referencia, con sus avisos. Solo archivos: nunca la memoria del
  juego.

## Reportes de navegacion (25-10)

- El reporte abierto se rehace cada segundo con la telemetria (`refreshNavReport`,
  `navReportRefreshDue`), salvo mandandolo o con su texto seleccionado, y se cierra solo
  al salir bien. Se armaba solo al abrir: dejado abierto seguia con los datos de entonces,
  y eso se mandaba (07-11, ShadE: tomo el trabajo y veia el reporte de antes). A pantalla
  completa no estan el link ni los ajustes: ahi hay un boton sobre el mapa
  (`navReportFsBtn`), que no sale fuera de ese modo ni en `?cab=1`.
- Sin avisos de giro o sin ruta no se manda, aunque traiga algo escrito
  (`navReportCanSend`, 07-11): no se puede reproducir. La ventana lleva a Discord, con el
  reporte para copiar. Si aparecen mientras esta abierta, vuelve el formulario. Solo lo
  frena la web: una pestana vieja o la API directa siguen pudiendo mandarlo, y la app
  nativa sigue con `navReportLooksEmpty` y sus textos (`navReportOnlyNav`,
  `navReportSendAnyway`), que por eso no se borran. De los reportes de ShadE, #30 y el
  siguiente (`Job:`) ya no habrian salido por aca.
- Ajustes > "Report a navigation problem" (`navReportModal`; `navReportBody`,
  `navReportCredentials` y `navReportOutcome` en pure.js) manda lo que la
  persona elige (`NAV_REPORT_KINDS`) y escribe, mas el turn report entero,
  a POST /nav-reports del servicio de cuentas (repo truckdash-loginapp,
  tabla `nav_reports`, migracion 0018). Sin cuenta tambien; con cuenta queda
  de quien es, va en su exportacion y se borra con ella (`docs/privacy.html`
  lo dice). Techos: 5 por hora por IP (en memoria) y 200 por dia. La copia
  LAN entra solo a esa ruta y sin credenciales: la cookie va solo desde
  trucksim-dash.com. Si no sale (sin internet, la API vieja, un 400), la
  ventana ofrece copiarlo como antes: la web puede salir antes que la API.
- El turn report lleva la linea "Route:" (perfil, destino y waypoints,
  `route` de `turnReportText`): sin ella, reproducir el de Tonopah era
  adivinar la empresa hasta que la ruta pasara por los avisos.
  Con un trabajo de bus, "Bus:" (`turnReportBusLine`): la etapa que manda el
  cliente, cuantas configuraciones llegaron y las paradas, "(arrived)" las que
  tienen la llegada real y entre corchetes a la que va la ruta. El #48 (13-11,
  app nativa 0.2.2, linea de Oslo a Liepaja) iba a Jonkoping mientras el bus
  paraba en Linkoping y despues a Liepaja, con el GPS del juego (788,6 km desde
  Linkoping, bajando hacia el noreste) que no cierra con Liepaja sola (503,6 + 22
  del ferry del juego): sin la tabla no se supo que decia el cliente.
- La empresa del trabajo se busca exacta por token y ciudad (`companyForJob`):
  si el mapa no la tiene, el centro de la ciudad, aproximado y con
  `destApproxUnknown` ("esa empresa no esta en nuestro mapa", `approxNoticeKey`),
  no "el juego no dijo la empresa". Antes se tomaba la de la misma marca mas
  cercana hasta 15 km, que siempre era la de otra ciudad: en el #49 (13-11, ATS
  1.61, Kayenta -> NAMIQ de Gallup, que ningun mapa nuestro tiene) la ruta iba al
  NAMIQ de Farmington como destino exacto, 144 km contra 263 del GPS; al centro
  de Gallup, 248. Sacando cada empresa de los POIs, iba a otra ciudad en 70 % de
  los casos, mediana 140 a 180 km de la real; el centro, 21 a 25 km. Ahora esos
  trabajos tambien salen como `missing_company` (antes la otra los daba por
  conocidos).
- Cada aviso lleva lo que faltaba por la app y por el GPS del juego cuando
  aparecio (`(left: app ..., game ...)`, `km` de `createTurnLog`), y al final
  van los ultimos 5 recalculos ("Route changes", `createRouteChangeLog`): hora,
  motivo (`routeChangeReason`: ruta nueva, destino o waypoints, desvio, otra
  rama, `routeGameRecheck`, ajustes de ruta, DLC detectados, decimas o
  `-prefabs.bin` que llegan tarde, salto, el camion sobre la ruta mas
  adelante; quien pone `currentRouteTarget` en null deja el suyo en
  `routeForcedReason`), donde estaba el camion, km de la app antes y despues,
  km del juego y si `routeLikeGame` la cambio por la que coincide con el GPS
  (con los km de la mas rapida). Seguidos y por lo mismo a menos de 2 min van
  en uno ("3 times"): lejos de toda calle se recalcula cada 200 m. Los
  recalculos se anotan aunque no se este guiando; los avisos no. Reporte #39
  (11-11, ATS, Los Angeles): la ruta paso de la I-10 a la I-8 entre dos avisos
  y solo se sabia el km del juego del final. En la app con la posicion de las
  09:28 y el GPS en 1.155 km, la app elige la alternativa por San Diego (1.155,4
  contra 1.096,4 de la mas rapida) y da el mismo "keep left" en -101771, 15447
  que el reporte. Todo junto entra en los 6.000 caracteres de la API
  (`REPORTE_MAX`); para Discord (2.000) solo sin los recalculos.
- Se leen y resuelven en `docs/admin.html` (seccion "Navigation reports",
  GET y PATCH /admin/nav-reports con X-Admin-Key) y se arreglan de a tandas:
  con 10 abiertos o los viernes. "Copy open reports" los junta en un texto.
  Para reproducir uno, la ruta del aviso mas viejo al destino de "Route:",
  manejada con el codigo de la app (como `simular_navegacion`), y antes y
  despues del arreglo `check_avisos` y el simulador con la misma semilla. Al
  resolverlo, la nota lleva el PR. Los resueltos se borran a los 180 dias.
- Un tipo nuevo va en los dos lados a la vez (`NAV_REPORT_KINDS` y
  `reportes.TIPOS` de la API) y su texto en los 8 idiomas: la API rechaza
  con 400 un tipo que no conoce.
- Tambien se abre desde el link "Report navigation error" de arriba del mapa
  (`mapAboveBar`, `openNavReport`; oculto en pantalla completa y en cabina).
- Aviso de arreglado (26-10): cada reporte tiene una clave al azar (columna
  `token`, migracion 0019) que la app guarda con su numero en el
  dispositivo (`NAV_REPORTS_KEY`, `navReportsAdd`). Al abrir y cada 3 horas
  pregunta POST /nav-reports/status con las claves (sin cookie; la API solo
  da estado y fecha, y nada de un reporte con otra clave) y avisa una vez
  por cada "fixed" (`navReportsAfterStatus`: lo guardado se lee otra vez
  antes de avisar, por las otras pestanas). Duplicado y "won't fix" salen
  de la lista sin aviso: si un duplicado quedo arreglado con el otro,
  marcarlo "fixed" con la nota "duplicate of #N" para que le llegue. Con
  sesion, la pagina de la cuenta los lista con su estado (Ajustes,
  "Navigation reports", GET /user/nav-reports).

## Pendientes y decisiones (18-10)

- macOS: un usuario porto el plugin (dice que el juego en Mac lo carga) e
  hizo su propia app estilo CarPlay. Plan propio, por etapas: el plugin con
  `shm_open` o un archivo en vez de `CreateFileMapping`
  (`plugin/scs-telemetry/src/sharedmemory.cpp`), compilado en un runner
  macOS para Intel y Apple Silicon; `telemetry_compat.py` y
  `plugin_installer.py` con los caminos de Mac; beta desde el codigo con
  `client.py` (sin overlay ni botonera); despues un `.app`. El autor del
  port (uawannacry, PR #87) lo probo con el juego en su Mac. El plugin ya
  compila fuera de Windows (`plugin/build.sh`, sus cambios de #87) y la
  .dylib universal sale de "Build plugin" con plataforma macos, fijada en
  `PLUGIN_DYLIB_SHA256` (21-10); el cliente de Mac sigue en #87.
- Linux nativo (05-11, issue #7): el `.so` del plugin (`plugin/build.sh`,
  con libstdc++ adentro) publica en `/dev/shm/TruckDashTelemetry`, donde lo
  lee `telemetry_compat.py`; hasta el 05-11 escribia en el `/tmp` de macOS y
  el cliente no lo hubiera visto nunca. El cliente no lo instala: va como
  paquete de prueba (`plugin/linux/`, "Build plugin" con plataforma linux,
  artefacto de la corrida sin fijar nada). `tools/probar_plugin_linux.py`
  lo carga como el juego y lo lee como el cliente, en los tests de Linux.
  Nadie lo probo todavia en el juego.
- TruckersMP (23-10): la DLL es tambien plugin de TMP (`truckersmp_init`,
  Client SDK v1.1.0 en `plugin/truckersmp_sdk/`) y publica los jugadores
  cerca en `Local\TruckDashTMP` (`truckersmp_players.hpp`, revision 1). El
  cliente los lee una vez por segundo (`tmp_players.py`) y los manda como
  `tmpPlayers` (los 32 mas cercanos); la app los dibuja con flecha y nombre
  (`tmpPlayersUpdate`: vencen a los 5 s sin otra lista; ajuste
  `showTmpPlayers`, prendido). El relay no los mira: van solo a las pestanas
  del codigo, nunca al mapa en vivo ni al convoy (`docs/privacy.html` lo
  dice). El rumbo sale del cuaternion (frente -Z) y no se probo en el juego.
  `tools/probar_plugin.py` lo prueba con un TMP falso. Si cambia la
  disposicion del bloque, cambia en los dos lados y sube la revision
  (`test_tmp_players.py` compara el .hpp con el lector).
- Botones por el SDK de entrada (24-11): el plugin registra un dispositivo
  semantical con los 13 mixes de la botonera (`truckdash_input.cpp`) y el cliente
  pide cada toque en `Local\TruckDashInput` (`entrada_sdk.py`, revision 1; bloque
  aparte porque el SDK no dice si va primero `scs_input_init` o
  `scs_telemetry_init`, y telemetria borra el suyo al abrirlo). Las teclas quedan
  de respaldo y los custom siguen siendo teclas. Declarar una entrada es para el
  juego tenerla asignada aunque no mande nada: con todos los mixes declarados el
  limpiaparabrisas no se apaga mas con su tecla (foro SCS t=328756, `wipersback`),
  asi que solo los que usa un boton, y nunca `quicksave`. Sin foco el juego no
  pide entrada (issue 642 de ETS2LA): con el juego atras se lo trae al frente como
  antes y se espera. `first_in_frame` puede seguir prendido en las llamadas
  repetidas de un cuadro: no usarlo. Un pedido de mas de 300 ms no se aprieta
  nunca y el cliente espera mas que eso antes de usar la tecla, o el boton se
  apretaria dos veces. Si el juego lo toma y la telemetria no cambia (balizas,
  luces o freno de mano, `EFECTO`) dos veces, esa partida sigue con teclas:
  TruckersMP puede bloquearlo. `truckdash-no-input.txt` al lado de la DLL lo apaga.
  Si cambia la disposicion o la lista, en los dos lados (`test_entrada_sdk.py`
  compara; `tools/probar_entrada.py` prueba el plugin con un juego falso).
- Trabajos de bus (DLC Coaches, ETS2 1.62.3; 13-11): el juego no manda
  ciudades sino paradas, una etapa por indice (`source_stop.*`,
  `destination_stop.*`, tipo `city` o `viewpoints`). El plugin las guarda en
  una zona propia al final del bloque (offset 21600, `bus` de
  `scsTelemetryMap_t`, `BUS_ZONE_REVISION`), y el bloque sigue en la revision
  12. Desde el 25-11 (revision 2) guarda paradas y no etapas, 65, en los mismos
  32 KB: la revision 1 tenia lugar para 16 etapas y en un trabajo de 30 paradas
  (HaulMP) el tablero decia 16 y desde la 18 mandaba de vuelta a la 17. El
  bloque no se agranda: quien lo tenga abierto con 32 KB (el cliente, o el otro
  juego con el plugin de antes) deja sin memoria al plugin que pida mas. El
  cliente lee las dos revisiones (la .dylib de macOS se compila aparte, y la DLL
  no se cambia con el juego abierto) y lo que no entra va como parada vacia: el
  total y la etapa son los de verdad y la proxima queda sin saberse. El tope de
  la API (`MAX_PARADAS` de truckdash-loginapp) es el mismo.
  `telemetry_compat.leer_bus` la deja en `raw["bus"]` y
  `trabajo_bus.del_raw` la pasa a paradas: `payload["bus"]` (la clave existe
  solo con un trabajo de bus), el viaje de la cuenta de la primera parada a
  la ultima y `cityDst` con la proxima solo si es una ciudad (un mirador la
  web lo tomaria por una ciudad fuera del mapa). Si cambia la disposicion, en
  los dos lados y sube la revision (`test_trabajo_bus.py` compara el .hpp
  con el lector; `probar_plugin_linux.py` juega el trabajo del log real).
  En la web la ruta va a la proxima parada (`busRouteTarget`, antes que el
  destino de siempre en `resolveRawRouteTarget`): un mirador exacto por su id
  en `viewpoints` de `pois-<variante>.json` (`client/mapbuild/pois.py`, con la
  tabla `viewpoints-ets2.json` de `tools/build_viewpoints_ets2.py`: album de
  miradores de def.scs -> uid del cutscene, o la clave del nombre si un mod
  rehizo el sector), y una ciudad a su terminal (`busStations`, y
  `busTouristStops` para un viaje de turismo si la ciudad tiene un punto
  aparte; se entra como al patio de una empresa, `target.terminal`). Las
  terminales salen del objeto BusStop del mapa, que el juego ata a su ciudad:
  el parser lo leia y lo tiraba, y el parche de truckdash lo escribe en
  `<mapa>-busStops.json` (parche 0006 de `tm-maps-patches` del taller, y en
  `builder/truckdash.patch` para "Build my map", con `map_format("ets2")` en
  3). En ETS2 1.62.3 son 223 ciudades con terminal y 56 con punto de turismo;
  el de Tallinn queda a 13 m de donde el juego pone el bus al tomar la linea.
  Una parada armada sobre una calle (el BusStop apunta a un road: 149 de las 279
  de ETS2) lleva en la fila el punto de esa calle al lado del cartel ([x, z, xc,
  zc], `bus_stop_roads` de pois.py: la curva del road, leyendo solo sus nodos del
  `-nodes.json`), y la ruta termina pasando por ahi (`target.road`, `tramo.parada`,
  `busStopArcs`: la arista mas cercana a ese punto, en los dos sentidos). Por el
  nodo de patio (`yardNodes` saltea toda calle de 75 km/h o mas) la de Stuttgart
  terminaba en el retorno 103 m mas alla, del otro lado de su calle de una mano, y
  la de Zaragoza en una T a 121 m (Barcelona -> Zaragoza 291,9 -> 266,2 km, app de
  verdad). Desde el cartel la arista mas cercana era la de su calle en 151 de 181
  (la de turismo de Atenas queda entre dos calles); desde el punto, en 180. Pedir
  la mano de la parada (la calzada mas cercana sola) alejaba la de Duisburg a
  Kassel del GPS del juego (167,2 km: 173,4 -> 175,8) y mandaba a darse vuelta 5 km
  mas alla en Ginebra: no se pide. Las terminales de prefab siguen al patio (desde
  el cartel la arista mas cercana es una calle de afuera). Con el punto, rutas mas
  largas donde la calle de la parada solo se alcanza dando la vuelta: Strasbourg ->
  Stuttgart 184 -> 217,9 km (calle de una mano que muere en un retorno), Leipzig ->
  Dresden 106,6 -> 127,8 (el cruce de al lado no dobla hacia la parada).
  Una ciudad sin terminal en los datos (las variantes armadas sobre la 1.61,
  ProMods) sigue al centro con `busStationApprox`. Un parse de antes del
  13-11 no tiene `europe-busStops.json`, y sin el `build_pois.py` deja la
  variante sin terminales (el de `ets2` se copio de la 1.62.3, cuyo parse es
  igual byte a byte al de la 1.62.2.1 publicada). El GPS del juego va por todas
  las paradas hasta el final, y la ruta solo a la proxima: las alternativas de
  `followGameRoute` no van, solo los ferrys (`followGameBusRoute`, ver el ruteo,
  reporte #67). Lo que falta es el de nuestra ruta, y abajo del resumen la parada con su
  horario (`busNextStopLine`). La app nativa lo dibuja desde el 27-11 (`paradaBus`).
  Un trabajo de linea o de turismo se elige en el mapa del juego y se toma en
  la terminal (Discord 14-11, 1.5.41; el rapido te lleva ahi y anda): hasta
  ahi el GPS del juego va a la terminal y la telemetria no trae trabajo (la
  configuracion llega al embarcar). Las terminales entran en lo que ofrece el
  panel con los km del GPS (`gameGpsGuessList`, grupo `bus` con su propio tope
  de 3: con las empresas de alrededor pasaban de 3 y no salia ninguna). Con un
  camion en Tartu y el GPS a la terminal de Tallinn (159,6 km, Playwright)
  ofrece la terminal y AeroBaltica. Tambien van en el mapa (capa `bus-stop`, de
  `busStopList`, con iconos dibujados en un canvas, `addBusStopImages`: uno en
  R2 habria que subirlo antes, por los 404 guardados) y en el buscador (chip
  `b`, oculto si la variante no tiene terminales). La app nativa tiene las tres
  desde el 27-11 (`bus-stops` en `fuentesCapas`, iconos en `ControlMapa.terminalDeBus`).
  Visto en el juego (log de un usuario, 12-11, turismo de punta a punta): la
  configuracion vuelve al embarcar y en cada llegada (`current` sube en la
  parada del medio y queda en la ultima etapa al llegar al final), y unos 40 s
  despues `bus_job.completed` con revenue, distance.km y delivery.time. Las
  lineas (`company_job`, log del 13-11: Oulu -> Joensuu, Joensuu -> Lahti ->
  Helsinki -> Tallinn) avanzan de etapa igual. Del GPS del juego al salir de
  cada terminal contra nuestra ruta entre terminales: Oulu -> Joensuu 320,3
  contra 324,3 km (al centro, 298,4); Joensuu -> Tallinn 662,3 contra 664,9
  (647,5). El plugin sigue anotando cada `bus_job` en game.log.txt, con el
  indice y los s64.
- Reporte #60 (21-11, ETS2, Ostrava -> Brno): el constructor juntaba en una
  arista de doble mano los dos sentidos de un par de nodos de prefab del mismo
  largo y del mismo costado de la recta aunque fueran por caminos distintos. En
  el trebol del D1 (27618,5276, prefab 178) de la calle del este a Brno se
  sigue derecho por arriba de la autopista y se baja por un rulo del otro lado
  (729 m; los carriles le dan "left") y de vuelta se sale por otro rulo, del
  lado de la calle (695 m). Quedaba una arista con el dibujo del de 695: la ruta
  a Brno se dibujaba a la derecha por ese rulo, que sale junto con el ramal al
  norte, y el camion tomo el ramal (recalculo a 356 km). Desde el 23-11 van
  separados a mas de `PREFAB_OTRO_CAMINO_M` (40 m; el carril de giro de
  Wroclaw va a 12; `separar_sentidos`, y `diag_prefab_pares.py` del taller dice
  que hace con cada par). Los grafos de R2 van asi desde el 24-11
  (`ROUTE_GRAPH_V3_REV` 8): 41 pares en ets2, ets2_161, ets2_eugu y ets2_tmp,
  31 con ProMods, 43 con ROEX, 60 con RusMap y 70 con los dos (prefabs 134,
  166, 178, 225, 226, 244 y `arak17`/`arak19` de ROEX); ATS y ets2_gu quedaron
  iguales byte a byte en el ruteo. Cruzando cada par de ets2 en los dos
  sentidos (82 rutas cortas) cambian 31 avisos: 28 bifurcaciones pasan al otro
  lado, todas al que dicen los carriles del juego (antes todas al contrario,
  por el dibujo del otro sentido); 2 se callan, donde la ruta va 400 a 600 m
  por la misma calzada que otra rama y se separa adentro del prefab, sin nodo
  donde avisar; y 1 ruta de prueba va por otro lado (el sentido largo dejo de
  costar lo del corto). En Ostrava no se avisa la bifurcacion: la ruta va por
  todos los carriles y el ramal al norte tiene flecha a la derecha, y para
  `parallelFork` eso es una salida y la ruta sigue; ahora se dibuja derecho.
  El simulador (120 rutas, semilla 7) da igual; con 200 rutas de Polonia,
  Hungria, Chequia, Eslovaquia y Reino Unido, los mismos avisos en ets2 y 3
  menos en ProMods, sin sospechosos nuevos; check_avisos, igual.
- Comandos por voz: siguen en `exploring` en `docs/data/roadmap.json` a
  proposito (el maintainer lo dejo "en evaluacion"). La app habla, no escucha.
- Las flechas de carril (con giro o sin aviso) no tienen ajuste para
  apagarlas. Si se agrega, el texto va en todos los idiomas de la app.
- La guia no menciona las flechas sin aviso; su frase de los carriles sigue
  siendo cierta.
- Del barrido con simulaciones del 21-10, sin arreglar en la web (piden
  regenerar el grafo o una decision):
  - Zonas del grafo sin salida o sin entrada (carriles de prefab que
    quedaron de un solo sentido). La peor, Volkhov en ETS2 (289 nodos a 6 km
    de San Petersburgo, 11 empresas de Volkhov y Kirishi): los seis carriles
    del borde entran y ninguno sale (cruces cerca de (64750,-59810) y
    (65218,-56174)). Sin entrada: hs_mkt de Durango (ATS), chm_che_plnt de
    Chattanooga (Coast to Coast), bn_farm de Mezquital (Reforma); sin salida:
    Derramadero y Guadalupe y Calvo (Reforma), nbfc de Canterbury (ProMods +
    RusMap + Roex), Canakkale (Roex). Sin empresas pero en rutas: Folkestone
    (ProMods, 160 nodos), y en ATS pares de zonas con 1,6 a 2,2 km de
    autopista a 90 km/h cada una en Champaign, Marion y Effingham (Illinois:
    los cruces de la I-57 con la I-74, la I-24 y la I-70), que ninguna ruta
    puede usar. `simular_navegacion` no las ve: `tools/zonas_sin_salida.js
    [variante ...]` las lista con sus empresas (despues de regenerar un
    grafo, lo ideal es 0 con empresas). Mientras no se regenere el grafo,
    `findRouteWith` arranca o termina en el nodo mas cercano del que se sale
    o al que se llega (`routeReachability`, solo si no hay camino): la ruta
    empieza hasta 1,4 km mas alla (Kirishi) en vez de no haber ruta.
  - ETS2: pk_medved_ru y eskadra de Veliky Novgorod quedan a 380-480 m del
    grafo (la playa no esta en el grafo): la ruta termina afuera. Las cajas
    de ciudad de mas de 4 km (Estambul, Barcelona, una al lado de Mitilini)
    parecen de verdad; no se midio contra el GPS del juego.
  - Rotondas compactas de un solo prefab en ETS2: 11 de 29 sin reconocer (las
    curvas internas quedaron de doble mano en el grafo). Lo robusto es que el
    constructor marque los prefabs de rotonda por su nombre. Desde el 10-11
    (`ROUTE_GRAPH_V3_REV` 7, reporte #38, Vaxjo) el cruce derecho va con un
    sentido por cada lado del anillo (`PREFAB_OTRO_LADO_M` del constructor):
    antes uno de los dos se dibujaba de contramano. Eso no cambio cuantas se
    reconocen (`--rotondas`: 18 de 47 casos de prefab sin aviso en ETS2, 31 de
    69 en ProMods): la curva simplificada del cruce derecho da 76 grados de
    vuelta de mas y la de la tercera salida 88, y la regla del prefab compacto
    pide 90 en dos curvas.
  - Nombres (ATS, 63 mal de 447): sobre todo empates entre un cartel cerca
    del giro y otro mas adelante; que gane el de adelante da +8/-2 contra los
    escudos de despues y +2/-4 con los de las dos manos, sin regla segura.
    Tampoco el I-255 / US-67 de St. Louis (un cartel de la US de mas) ni el
    I-49 / US-82 de Shreveport (los de la autopista quedan a la izquierda).
  - "turn right" en Cedar Rapids -> Kirksville (ATS, 17744,-11442), donde la
    ruta es la rama izquierda de la division al final de un rulo: los 60 m
    de entrada toman la curva del rulo (+38) y la otra rama va a +71, con la
    ruta a +8 en el cruce. Medirlo como bifurcacion cuando la otra salida
    dobla mas para el mismo lado y la ruta dobla menos de 15 grados en el
    cruce lo calla, pero en 1.800 rutas sacaba avisos en otros 6 lugares,
    entre ellos dos que estan bien (la esquina de Fayetteville, "turn right"
    en Copenhague -> Odense): sin regla segura.
  - "turn left" en El Dorado -> Hot Springs (ATS, 13394,24184), una curva de
    36 grados donde empieza una autovia: no se calla porque las dos calzadas
    y el retorno hacen un lazo de un sentido de menos de 350 m y
    `entersRing` lo toma por la entrada a una rotonda. Pedirle al lazo lo de
    `detectRoundabout` (sin lados rectos largos) lo calla, pero en 1.800
    rutas cambia avisos en otros 3 lugares: el "turn left" de Stockton pasa
    a "keep left" 70 m antes, en otro cruce. Sin regla segura.
- Propuestas de afuera: pedir el codigo en un repo publico antes de mirar
  o correr nada; los forks y ports, con su propio nombre, relay y mapas
  (README y terminos). Registrar la marca quedo como sugerencia.

## Zoom automatico, proxima parada, ferry y aviso de F5 (24-11)

Salieron de comparar con los pedidos y resenas de TruckSim GPS.

- Zoom automatico (`navZoomAuto`, Ajustes, apagado por defecto): un corrimiento sobre
  `navZoom` (`createNavAutoZoom`), que a 90 km/h es 0 y a la mitad de velocidad un nivel
  mas cerca; en una caja de ciudad la velocidad cuenta hasta 60. No mira el giro: acercar
  al doblar daba saltos en los cruces y se saco. Velocidad promediada, meta con banda y
  espera, parado no cambia y a lo sumo 0,15 niveles por segundo; con
  `prefers-reduced-motion`, un corte (`map.jumpTo` antes de `followCameraTo`, que lo
  animaria). Medido en la app (88, 28 y 88 km/h): 0,026 niveles por dato.
- `navPaddingTop`: con el resumen alto el camion sube lo justo (en un celular acostado
  la flecha quedaba debajo).
- La proxima parada propia del resumen lleva km y hora de llegada (`nextStopText`, del
  mismo tramo que la lista del panel, `waypointLegEtas`). Sin trabajo y con una sola, no:
  arriba dice lo mismo.
- Ferry y tren: `ferryAhead` es lo que se muestra cuando `findUpcomingTurn` no encontro
  giro antes, y los giros se buscan solo en el tramo por tierra (`landAround`): el nodo
  del muelle se media con la salida sobre el mar, y ese "turn right" falso tapaba el
  ferry en 42 de 138 cruces de ETS2 y 73 de 266 de ProMods (con el corte, en ninguno).
  El nombre sale de los
  puertos del mismo `.pmtiles` del mapa (`loadFerryPort`: el tile de z10 de donde llega,
  leido con `mvtPoints`, porque MapLibre solo da los tiles a la vista), sin archivo nuevo
  en R2. La ciudad mas cercana no sirve: en 45 de 137 cruces de ETS2 no es el puerto. La
  mitad de los de ProMods traen la clave sin traducir (`ferryPortName`). Medido con la
  app: 138 de 138 en ETS2, 10 de 10 en ATS, 263 de 266 en ProMods y ninguno mal. Las
  coordenadas del puerto van con `worldNear`, no con `fromLngLat`, que junto al borde de
  Gran Bretana tiene que elegir un lado.
- La voz dice el ferry o el tren como un giro, anticipado y en el punto (paquetes v5;
  `voiceManeuverKey`, `take_ferry` y `take_train`), sin el puerto. Cual de los dos sale de
  `ferryPortAt` (`voiceManeuverTick`): mientras no llega se calla sin darlo por dicho,
  porque en Calais salen los dos. La app nativa lo dice desde el 27-11 (ver abajo).
- Aviso de F5 (`createGpsSaveHint`, renglon del resumen): solo con `gameGps`. Nunca
  aprieta nada. Un salto de los km del juego parado o recien salido de la pausa es un
  destino puesto a mano y alcanza con poco; andando puede ser un desvio o un area de
  descanso (a 1:20 volver por la otra salida son 20 km) y pide 10 km y 10 %, sin haber
  estado a mas de 30 m de la linea en un minuto. Compara contra nuestra ruta de antes y
  despues, no contra un largo fijo: si subieron juntas no avisa. Se va solo (partida
  nueva, sin ruta, salto del camion, parada propia, 10 min) y con la X. Con el resumen
  minimizado o en el hueco chico del tablero va como toast. Sin probar en el juego.
- La app nativa tiene todo esto desde el 27-11: ver "App nativa a la par de la web".

## App nativa a la par de la web (27-11)

- El motor lee tiles: `vendor/pmtiles` entra en el motor (`armar_motor.js`) y el `fetch`
  de `puente.js` acepta `{ rango: [desde, largo] }` (`FuenteRangos` en `conduccion.js`).
  Kotlin lo pide con Range, o del mapa bajado (`nav/Pedazos.kt`, `TilesDeMapa.archivoLocal`).
  `puente.js` tiene un `TextDecoder` (UTF-8, `mvtPoints`) y un `AbortController` con avisos
  (pmtiles los escucha): QuickJS no trae ninguno. En el guion, cada pedazo va como
  `url#desde+largo`. Con eso salen el puerto del ferry y su voz, iguales a la web.
- Lo que la web hace en `handleTelemetry` y el motor no llamaba: `updateWaypointRoute`
  (km y hora de la proxima parada), `updateGameGpsSave`, `updateGameGpsGuess`,
  `updateGpsSaveHint` y `busJobMemory.push`. Algo nuevo que la web llame por dato hay
  que sumarlo en `motor.telemetria` o no llega.
- El panel Moderno de la pestana Tablero es la excepcion a "el motor corre el codigo de la
  web": `docs/dash/dash.js` entra al motor por sus constantes, pero lo que su `render()`
  escribe lo rehace `tableroModerno()` en `conduccion.js` (ya en frases) y Kotlin lo dibuja
  (`ui/TableroModerno.kt`, colores y medidas de dash.css). Un cambio en el render del
  Moderno hay que hacerlo tambien ahi. Los otros estilos y el tablero alrededor del mapa no
  estan (pedido del usuario, 27-11); "Detallado" en Ajustes es el tablero de antes de la app.
- El zoom de navegacion vale tambien con el norte arriba (la app siempre guia). La vista 3D
  la guarda la app (`vista3d` en sus preferencias, prendida por defecto), no `nav3d` de la
  web: quien guardo cualquier ajuste alla tiene `nav3d: false` sin haberlo elegido.
- "Mover los botones" de la app mueve bloques (el giro, los botones, el mini-HUD), no cada
  boton; las posiciones con la misma forma que `layoutAnchor` (`core/Disposicion.kt`).

## Modales, overlay de OBS y accesibilidad (13-10)

- Un modal nuevo de la app es un `.settingsOverlay` con su `h3` y un boton
  `data-modal-close`, escrito en `docs/app/index.html` (`MODALS` los junta
  al cargar; uno creado despues por JS queda afuera): asi toma el foco, lo
  encierra (`focusTrapTarget`), cierra con Escape y lo devuelve al cerrar.
- Animaciones nuevas: dentro de `prefers-reduced-motion` tienen que
  apagarse (cada CSS tiene su bloque). Objetivos tactiles de 24 px minimo.
- La ventana flotante (Document Picture-in-Picture) guarda el tamano que le
  deja el usuario, con y sin mapa (`truckdash_pip_size_text` / `_map`), y
  abre con ese. La posicion no la puede elegir la pagina (`moveTo` no hace
  nada): Chrome la recuerda solo en la misma pestana y si se pide el mismo
  tamano que la vez anterior. Por eso `pipRequestSize` repite lo pedido
  (sessionStorage `truckdash_pip_open`) si se cerro en el mismo modo; pedir
  siempre el tamano guardado la mandaba a la esquina (medido en Chrome,
  21-10). En otra pestana o despues de reiniciar, el tamano si y la esquina
  de Chrome.
- El overlay de OBS (`/overlay/`) entra al relay con `?role=obs`; el relay
  avisa `obs_overlay` en `session_state` y la pestana lider manda `nav_hud`
  si hay overlay del juego O de OBS. Campos nuevos de `nav_hud` son
  opcionales: el HUD de OBS y el del cliente los ignoran si no los conocen.

## App de Android (13-10)

- `android/` es una TWA, la que se penso para Play el 13-10. Desde el 08-12 la de Play
  es la nativa (ver abajo), con el mismo paquete: no subir un AAB de `android/`.
  Lo de abajo sigue para quien instalo la TWA. Un link nuevo que
  pida plata (donar) lleva `data-donate`: adentro de la app se oculta
  (`.twa [data-donate]`, el script del `<head>` de app, cuenta, guia y
  landing marca `html.twa`), porque Play no deja mandar a pagar afuera.
- Una pagina nueva a la que se llega desde la app necesita ese script si
  tiene algo para ocultar. Para que algo abra dentro de la app, mismo
  origen y sin `target="_blank"` cuando `html.twa`.

## App nativa de Android (05-11)

- `android-native/` es la app nativa (Kotlin, Compose, MapLibre Native): interfaz
  propia, sin WebView. Es la de Google Play (08-12): `com.trucksimdash.app`, el paquete que
  era de la TWA. La beta de GitHub sigue con `com.trucksimdash.app.nativa` (`TD_BETA=1`, lo
  pone `armar_beta.ps1`) para instalarse al lado, y la de debug es `.debug`. El AAB de Play
  lo arma `tools/armar_play.ps1` (clave de subida, Play App Signing); el `versionCode` se
  sube a mano en cada subida. Sin links de donar ni nada que mande a pagar afuera (Play).
  Lo que tiene y lo que falta esta en `android-native/README.md`.
- Para Play pesan dos cosas del armado: con splits de ABI AGP 9 no arma el AAB, asi que se
  apagan cuando Gradle arma un bundle (el AAB va en una corrida de Gradle aparte); y MapLibre
  mete los permisos de ubicacion, que el manifiesto saca (`tools:node="remove"`): un permiso
  nuevo que entre por una libreria cambia lo que Play muestra y la seccion Data safety.
  `ServicioManejo` (`connectedDevice`) esta declarado en Play Console con video: cambiar su
  tipo o para que sirve es declararlo de nuevo.
- Habla con el relay como un dispositivo mas de la sesion (`/ws/live/<codigo>`, sin
  Origin) o directo por LAN (27766), y con la API de cuentas por `/auth/device` y
  Bearer, sin pedir contrasena: valen la lista de supuestos de abajo y las reglas de
  compartir (`explicit`, `compartirElegido` null como `liveShareChoice`). Manda lo que una
  pestana lider: `nav_hud` con overlay, `live_route` compartiendo, plan, ajustes de ruta y
  voz (lider es por navegador, ver `requestLeadership`: otro dispositivo no le saca nada).
  Por LAN abre la conexion solo de plan (`connectLanPlan`) como la web. Los viajes de la
  cuenta los guarda el cliente de la PC; la app guarda su historial local, como la web.
- Con una sesion abierta corre `ServicioManejo` (foreground, `connectedDevice`: dataSync se
  corta a las 6 horas), o Android congela la app con otra adelante y se queda sin voz, overlay
  ni ruta en el mapa en vivo (quien juega por Moonlight en el mismo telefono). Lo prende y lo
  apaga `Contenedor`, solo con la app adelante porque Android no deja desde atras. Sale solo
  a los 10 min sin juego (supuesto 8). Apagado en Ajustes, se corta al minuto como antes.
  La ventana flotante es el PiP de Android: `MainActivity`, `flotante` de `MapaScreen`.
- Lo de apariencia del mapa (`AparienciaMapa`) lo guarda la web como todos sus ajustes y Kotlin
  lo lee de `truckdash_settings` sin esperar al motor: liviano tiene que estar antes de que
  nazca el mapa. `liteMode` vale al volver a abrir, como en la web al recargar.
- Mapas armados en la PC: solo por LAN (`probarMapasLocales`), con `raiz` en `VarianteMapa` y en
  `ponerVariante`. No se ofrecen para bajar ni en el mapa en vivo (`esLocal`).
- La navegacion es el codigo de la web corriendo en QuickJS, no una copia en Kotlin:
  `tools/armar_motor.js` arma al compilar `motor/puente.js` (un navegador de mentira), proj4,
  `variants.js`, `pure.js`, i18n, las declaraciones de `app.js` que hacen falta (por clausura
  desde `RAICES` de `motor/conduccion.js`), `convoy.js` entero y `conduccion.js`, la API que
  llama `nav/MotorNav.kt`. Una regla nueva de la web entra sola; una raiz renombrada hace fallar la
  compilacion. La clausura sale de los nombres que usa cada declaracion (`nombresUsados`): lo que
  va despues de un punto es una propiedad, salvo los tres de `...f()` (hasta el 11-11 tambien
  esos, y `routeLikeGameByFerry` quedo afuera: `probar_motor` fallo en cada ruta). Un nombre que
  falta revienta recien manejando. Lo que no se ve al compilar: el DOM de mentira nunca falla. Lo que la web
  muestra escribiendo en la pagina (un aviso nuevo, como la voz en otro dispositivo) o
  escucha de un boton no existe en la app hasta sumarlo a `navegacion()` y a `motor` en
  `conduccion.js` y dibujarlo: revisar eso al tocar esa parte de la web. Lo que va en
  `QUEDA_AFUERA` de `puente.js` (el mapa, el HUD, las voces de la pagina) no llega a QuickJS.
  Los ajustes de navegacion los guarda la web (`saveSettings` corre en el motor): Kotlin no
  tiene copia, porque el perfil y los DLC los cambia tambien otro dispositivo. `urlsDeMapa`
  (mapas sin internet) tiene que dar lo que el mapa pide de verdad: `probar_motor` lo compara.
- Los textos de `values*/strings.xml` van en los 8 idiomas (`TraduccionesTest`: mismos
  nombres, mismos `%1$d`, y las formas de plural de polaco y ruso). Un texto nuevo va
  traducido en el mismo cambio, o sale de la web con `motor.textos` si ya existe alla.
- `tools/probar_motor.js` maneja el motor en Node con datos de R2, un escenario por funcion
  (CI). Con `--guion` graba la corrida con un reloj falso y `MotorGuionTest` (androidTest,
  emulador, no en CI; pasos en el README) la repite en QuickJS y compara paso a paso: otro
  motor, otra libm y sin Intl. Correrlo al tocar `motor/` o al subir QuickJS.
- Sin JIT el mismo codigo corre muchas veces mas lento que en el navegador (primer tester de la
  beta, 06-11: una ruta de 2.400 km son segundos de QuickJS en una PC rapida, y mientras tanto no
  hay giros ni busqueda). Nada caro en cada dato: lo que se repite va con `createBusyGate` o
  `createOffRouteRetry` (`pure.js`). Lo que mide `pc_falsa.py` es la ruta demo (670 km) sin
  overlay: los dos esconden esto.
- El motor vive lo que la app (dias, con `ServicioManejo`) y nunca recarga: un estado que en la
  web se arreglaba recargando ahi queda para siempre. El grafo que no baja tras los reintentos
  de `loadRouteGraph` (3, 10 y 30 s) se vuelve a pedir con destino a 1, 2 y cada 5 min
  (`routeGraphRetryDue`; beta 0.2.1, Discord 11-11: "Couldn't load the road network" con la red
  de la casa cortandose), y el turn report dice `Road network: failed N times (error)`: el log
  del cliente no ve la ruta.
- Los mapas piden Referer: la app manda el de trucksim-dash.com. Nunca el secreto
  `TRUCKDASH_MAPS_KEY`, que en una APK quedaria a la vista.
- Lo portado de la web tiene un golden que sale de correr la web
  (`android-native/tools/generar_golden.js`: proyecciones, `resolveModVariant`,
  `roadLineWidth`, `liveMapColor`, `BASEMAP_VERSION`, `COMPANY_ICONS_REV`) y lo que manda
  el cliente otro (`generar_telemetria.py`, con `build_payload`). CI corre los dos con
  `--check` si cambian `app.js`, `pure.js`, `livemap.js` o `client/client.py`: si falla,
  regenerar y portar el cambio a Kotlin en el mismo PR. El estilo del mapa
  (`EstiloMapa.kt`, de `buildVecLayers`) no tiene golden: al tocar capas, mirar los dos.
- Las variantes salen de `docs/data/map-manifest.json`: la app lo baja al abrir y trae
  una copia de cuando se compilo. Publicar un mapa no pide una version nueva de la app.
- Una ruta nativa nueva se prueba con `android-native/tools/pc_falsa.py` (camion por la
  ruta demo con `build_payload` real, por LAN o contra un relay local) en el emulador.
  Con `--entrega S` manda un peaje, una multa y la entrega, y con `--mapa-local` sirve
  `/localmap/` con Range como el cliente. Sin probar todavia: un telefono de verdad, el juego
  de verdad, una cuenta de verdad y oir la voz.
- Beta sin Play (`tools/armar_beta.ps1`, `BETA.md`, pasos en el README): clave propia y fuera del
  repo, version a mano en `app/build.gradle.kts`. Una release de GitHub va con tag que no empiece
  con `v` (compila el cliente y lo anuncia en Discord) y `--prerelease --latest=false` (el boton de
  descarga de la web es `releases/latest/download/TruckDash-windows.zip`).
- `core/Fallos.kt` guarda un cierre de Kotlin y lee de Android los nativos y los ANR. Con uno sin
  contar, `TruckDashApp` no arranca nada hasta pasar el aviso (`AvisoDeFallo`): un cierre del
  arranque tambien se puede contar. El informe lo manda la persona, no hay servidor. Promete no
  llevar la cuenta ni los codigos: lo nuevo que se anote con `Log` tiene que seguir cumpliendolo
  (`TextoFallo.limpiar` saca los de las URL, `legible` la memoria de una traza nativa).

## Supuestos que ya rompieron cosas (10-10-2026)

Revisar cada cambio contra esta lista:

1. **Mas de un dispositivo o pestana por sesion.** Celular + PC + otra
   pestana abiertos a la vez: voz, viajes guardados, nav_hud y live route
   salen solo de la pestana lider (`isLeaderTab`); un estado que es uno por
   sesion (compartir posicion, convoy) se manda explicito, nunca como toggle.
2. **Pestanas que abren despues.** El cliente solo manda client_status cuando
   algo cambia: lo que la web lee de ahi tiene que guardarlo el relay para el
   session_state (`test_contrato_client_status`), y el servidor LAN igual.
3. **Semantica del SDK.** `jobMarket` no es solo cargo_market: en freight
   market y external_* el GPS del juego apunta primero al remolque, no al
   destino. `is_cargo_loaded` es true fuera de cargo_market. `sdkActive` solo
   se apaga al salir bien del juego: un cuelgue se detecta por `renderTime`.
   Por eso, en esos mercados la ruta va a la empresa de origen hasta enganchar
   el remolque una vez en ESE trabajo (`createTrailerPickupWatch`, 05-11,
   guardado en `truckdash_trailer_hooked`): soltado despues, el remolque esta
   donde se dejo y el SDK no da su posicion, asi que sigue a la entrega.
   Eso pide que el trabajo este en la telemetria, y al elegirlo en el freight
   market todavia no esta: el SDK lo manda recien al elegirlo otra vez en la
   empresa, antes de enganchar (reporte #30 y el siguiente, 07-11, ShadE, en
   Nuremberg: con el GPS a 6,5 km `Job: none`, y en la empresa `from sellplan@nurnberg,
   trailer off, going to the trailer`). Un solo viaje medido, en ETS2. El trecho hasta
   la empresa la web solo sabe los km.
   Mientras, `gameGpsCandidates` ofrece en el panel las empresas a esa distancia
   (un toque, sin rutear solo: un destino a mano tambien coincide a veces).
   Se ven tambien con el modo navegacion apagado, parado y solo si hay empresas
   (`gameGpsGuessPanelShown`): la navegacion arranca apagada y en la vista normal
   del mapa la lista se calculaba sin mostrarse (Discord 06-11, ShadE). La
   tolerancia es de 0,75 km o 1,5 % (`GAME_GPS_GUESS_TOL_KM`): con 0,15 km, en
   Nuremberg nuestra ruta daba 7,04 km, el juego 6,5 y no salia nada. Nuestra ruta
   termina en el nodo de la playa y el GPS antes (al llegar, 0,3 km contra 0,0). Con
   ese error (juego de 0 a 0,6 km mas corto y +-0,5 %, 40 viajes por tramo desde una
   empresa) ofrece la correcta en 39 de 40 hasta 50 km en ETS2 (hasta 25 km en ATS, 33
   a 39), 35 de 50 a 100 (37), 27 de 100 a 200 (18) y 20 de 200 a 300 (10); de mas
   lejos, nunca. Mostrar siempre las 3 mas parecidas subiria los dos ultimos a 40 y 35
   (39 y 33), pero el modelo de error es optimista de lejos: sin datos reales, no.
   Tambien ofrece las terminales de bus y los lugares del Atlas del Road Trip de ATS
   (`gameGpsPlaces`, cada tipo con su propio tope de 3). El Road Trip agrega esos
   lugares al GPS del juego (Reddit 14-11), y a un lugar del Atlas se entra como a una
   parada. Con un camion en Jefferson City y el GPS a 83 km del cartel de Bagnell
   Dam (Playwright), sale ese solo.
   TruckSim GPS (su servidor 2.0.0) lee el destino y los waypoints del GPS del juego,
   y el trabajo elegido, de una partida guardada: su plugin registra un dispositivo
   de input del SDK (`scs_input_init`) que aprieta "quicksave" cuando lo pide el
   servidor, y el servidor descifra el `game.sii` mas nuevo y lee
   `economy.stored_gps_ahead_waypoints` (`nav_node_position`) y `player.selected_job`
   (`job_info`). Pisa el quicksave del jugador. En Discord (15-11) eligieron solo
   leer, preguntando la primera vez: `client/partida_gps.py` lee la partida mas
   nueva de los perfiles (los locales en Documentos, y los de Steam Cloud en
   `userdata/<cuenta>/<juego>/remote/profiles` de la carpeta de Steam,
   `steam_roots` de plugin_installer), la
   descifra (ScsC: AES-256-CBC con la clave publica y zlib; bcrypt en Windows,
   libcrypto en Linux y un AES propio de respaldo, probado con los vectores del
   NIST) y la recorre en BSII o en texto sin decodificar lo que no sirve (25 MB en
   0,26 s). Nunca escribe. `nav_node_position` va en punto fijo (/256). El ajuste es
   `read_saves` en los ajustes del cliente: sin la clave, el aviso de la primera vez
   (`preguntar_leer_partidas`, despues de cerrar Setup y, arrancado con Windows,
   con el juego abierto); la casilla de Setup lo cambia. Va en el dato como
   `gameGps` ({ savedAt, waypoints: [[x, z]], job, jobActive }, opcional). En la
   web, sin trabajo en la telemetria, cada partida nueva da candidatos
   (`gameGpsSaveCandidates`: una cola de waypoints por cada uno que pudo quedar
   atras, y la empresa de origen del trabajo elegido) y gana el que coincide con
   los km del GPS (`gameGpsSavePick`, 1 km o 5 %): una partida vieja no coincide.
   Si los km saltan sin que salte el camion (`gameGpsSaveStale`: un destino nuevo
   en el juego), se suelta hasta la proxima partida. Los waypoints del juego van
   en `target.via` (por donde se pasa) y se sacan al pasarlos
   (`checkGameGpsViaReached`). Con trabajo en la telemetria manda el trabajo, pero
   los waypoints puestos a mano en el GPS del juego van como paradas antes de la
   entrega o del remolque (`gameGpsSaveJobCandidates`, `gameGpsSave.jobVia`) si con
   ellos la ruta coincide con los km del GPS; uno a menos de 300 m del destino es
   el destino mismo. Con paradas, `gameRouteComparable` no busca alternativas: irian
   derecho al destino. Si la pestana vio cambiar la partida (un F5 con la pestana
   abierta) y el camion sigue a menos de 200 m de donde estaba
   (`createGameGpsSaveArrival`), entre las que coinciden gana la que se saltea menos
   waypoints, no la mas parecida (`gameGpsSavePick` con `fresh`): una estacion al lado
   de la ruta suma pocos km del GPS (12,7 de 648 la de la prueba `waypointDelJuegoConTrabajo`
   de `probar_motor`) y lo que erra nuestra escala es del mismo orden, asi que se tomaba
   o no segun ese error (Discord 11-12: un waypoint en una estacion con trabajo, F5, y
   nada). La primera partida que ve la pestana y la misma buscada otra vez con el
   remolque enganchado siguen por la mas parecida. Los waypoints del juego por los que
   pasa la ruta van en el mapa como pin azul (`syncGameViaMarkers`); la app nativa
   todavia no los dibuja. Los km de cada candidato (`gameGpsCandidateKm`) salen tramo
   por tramo con las mismas opciones que la ruta, `siguiente` incluido: sin el, con un
   waypoint pasado el destino el candidato media mas que la ruta que despues se dibuja
   (19 % al oeste de Las Vegas, `waypointDelJuegoPasadoElDestino` de `probar_motor`) y
   no coincidia con el GPS (reporte del 13-12). Un cambio en los tramos de la ruta va
   tambien ahi. Lo que trajo la partida y los km de cada candidato van en el turn report
   ("Game GPS save:", `turnReportGameGpsLine`). Se busca de nuevo con cada partida nueva y al cambiar el
   destino del trabajo (`evalKey`). En Playwright (ATS, Jefferson City): un pin, el
   GPS cambiado, un waypoint en el medio, uno ya pasado (317 km con el contra 83 del
   GPS), el trabajo elegido (al remolque), con trabajo y sin waypoints (manda el
   trabajo), con trabajo y un waypoint a mano (263 km contra 76,5 directo: dos
   tramos) y uno que el GPS ya no cuenta (directo). Hasta la 1.5.46 los perfiles de
   Steam Cloud se buscaban en `Documentos/<juego>/steam_profiles`, donde quedan solo
   los controles y la configuracion (las copias `.bak` de un update si traen
   partidas, y confundian): no se leia ninguna y no quedaba rastro (24-11). Con las
   partidas de verdad de la PC del maintainer (ETS2 y ATS) ahora se leen; sin probar
   con el juego andando. La app nativa lo usa desde el 27-11 (`motor.telemetria` llama
   a `updateGameGpsSave`).
4. **Datos de mapa incompletos.** Mods y DLC traen ciudades que el parser no
   lista; la web no debe depender de que un token tenga nombre ni de que el
   usuario escriba las tildes (`foldText`).
5. **Clientes viejos.** La web y el relay hablan con versiones viejas del
   cliente durante semanas: un campo nuevo es opcional y su ausencia tiene
   un comportamiento razonable (ej. OFFMAP_GRACE_MS).
6. **Entornos raros.** Proton/Wine (sin overlay), red Publica de Windows
   (LAN bloqueada), localStorage que tira excepcion (`lsGet`/`lsSet`), VPN.
7. **Reconexiones.** El relay se redespliega y pierde las sesiones; una
   conexion nueva del mismo cliente reemplaza a la vieja (4409) y el
   `finally` de la vieja no debe borrar el estado de la nueva. Una
   conexion puede quedar medio abierta sin onclose (WiFi mala): con el
   juego en vivo, 10 s sin mensajes es un socket muerto (`staleWatchArmed`).
8. **Estados que no se cumplen solos.** Un waypoint, una parada o cualquier
   estado temporal necesita una salida automatica (llegar, cargar
   combustible, vencer) y una manual a la vista. La parada de estacion que
   no se daba por alcanzada hacia volver la ruta para atras, y desde que se
   guarda 12 h sobrevivia a recargar (Discord, 10-10).
9. **Varias pestanas escriben el mismo localStorage.** Escribir solo lo que
   cambio esta pestana (`settingsChangedKeys`), nunca todo lo que tiene en
   memoria.
10. **Lo que el juego manda tal cual.** Un float puede ser NaN o infinito (un
    camion de mod) y un texto de 64 bytes o mas llega sin el 0 y cortado
    (`strncpy` del plugin). Con el primero el `json.dumps` del cliente escribia
    NaN/Infinity, el `JSON.parse` de la web tiraba cada dato y el tablero
    quedaba en "In the menu" con el juego andando; con el segundo
    `truck_telemetry` levantaba en cada lectura y el cliente no mandaba nada
    (Discord 07-11, warrensiks: su log tiene `ValueError: subsection not found`
    379 veces en 19 minutos, un texto de primer nivel del bloque, no de un
    remolque; arreglarlo pide version del cliente). El cliente los manda como null
    (`sin_no_finitos`) y lee los textos sin romperse (`telemetry_compat`), y la
    web acepta NaN/Infinity de clientes viejos (`parseWsJson`): todo socket que
    lea telemetria o algo armado con ella usa `parseWsJson`, no `JSON.parse`.
