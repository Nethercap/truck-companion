// Corre con: node --test docs/app/test_pure.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { poiRelative, stopsAlongRoute, pickFuelStop, createRefuelWatch, settingsChangedKeys, spreadEdgeShift, routeDrawShift, dropShortExcursions, taperShortSteps, cleanRouteForDrawing, navZoomSetting, NAV_ZOOM_DEFAULT, NAV_ZOOM_MIN, NAV_ZOOM_MAX, routeHasLine,layoutScaleFor, LAYOUT_SCALE_MIN, LAYOUT_SCALE_MAX, geoBearingDeg, gridHeadingToGeo, smoothLineCoords, roundTurnDistanceMeters, formatTurnDistance, formatTurnDistanceImperial, connectionViewFor, routeMetrics, junctionClusterEnd, junctionManeuver, ringThrough, detectManeuver, continuesTurn, stabilizeManeuver, createFuelTracker , gameClockFromMinutes, createTimeScale,
  createPaceEta, createSessionStats, createDemoTelemetry, createVoiceGuide, voiceTimingSetting, VOICE_TIMING_DEFAULT, sideExitToward, forkDecoyExit, pickVoice, mapBoundsFromCities, insideMapBounds } = require("./pure.js");

test('fuel tracker: consumo medido sobre la ventana, reinicio al cargar y al cambiar de camion', () => {
  const f = createFuelTracker({ windowKm: 100, minKm: 10 });
  assert.equal(f.avgLPer100(), null);
  // 25 L/100km constantes: cada km gasta 0.25 L
  for (let km = 0; km <= 20; km++) f.push(1000 + km, 500 - km * 0.25, 'ets2|Scania S');
  assert.ok(Math.abs(f.avgLPer100() - 25) < 1e-6);
  assert.ok(Math.abs(f.spanKm() - 20) < 1e-6);
  // ventana movil: despues de 150 km a 40 L/100km la media refleja solo los ultimos ~100 km
  for (let km = 21; km <= 170; km++) f.push(1000 + km, 500 - 20 * 0.25 - (km - 20) * 0.4, 'ets2|Scania S');
  assert.ok(Math.abs(f.avgLPer100() - 40) < 0.5, String(f.avgLPer100()));
  assert.ok(f.spanKm() <= 101);
  // cargar combustible reinicia la serie
  f.push(1171, 900, 'ets2|Scania S');
  assert.equal(f.avgLPer100(), null);
  for (let km = 1; km <= 12; km++) f.push(1171 + km, 900 - km * 0.3, 'ets2|Scania S');
  assert.ok(Math.abs(f.avgLPer100() - 30) < 1e-6);
  // otro camion: desde cero
  f.push(50, 300, 'ets2|Volvo FH');
  assert.equal(f.avgLPer100(), null);
  // datos invalidos se ignoran, el odometro quieto no rompe nada
  f.push(null, 300, 'ets2|Volvo FH'); f.push(50, 299, 'ets2|Volvo FH');
  assert.equal(f.avgLPer100(), null);
  // restaurar estado guardado
  const g = createFuelTracker({ windowKm: 100, minKm: 10 });
  g.restore(f.state());
  assert.equal(g.spanKm(), f.spanKm());
});

test('geoBearingDeg: norte puro es 0deg', () => {
  const bearing = geoBearingDeg(0, 0, 0, 1);
  assert.ok(Math.abs(bearing - 0) < 0.01);
});

test('geoBearingDeg: este puro es ~90deg', () => {
  const bearing = geoBearingDeg(0, 0, 1, 0);
  assert.ok(Math.abs(bearing - 90) < 0.5);
});

test('geoBearingDeg: sur puro es 180deg', () => {
  const bearing = geoBearingDeg(0, 1, 0, 0);
  assert.ok(Math.abs(bearing - 180) < 0.01);
});

test('geoBearingDeg: oeste puro es ~270deg', () => {
  const bearing = geoBearingDeg(1, 0, 0, 0);
  assert.ok(Math.abs(bearing - 270) < 0.5);
});

// Proyeccion de juguete: la grilla del juego girada `rotDeg` respecto del
// norte verdadero, cerca del ecuador (1 grado ~ 111 km, igual en los dos
// ejes para que sea conforme como la esfera de geoBearingDeg).
const rotatedGrid = (rotDeg) => (x, z) => {
  const r = rotDeg * Math.PI / 180;
  const e = x * Math.cos(r) - z * Math.sin(r); // este, en metros
  const n = -x * Math.sin(r) - z * Math.cos(r); // norte, en metros
  return [e / 111195, n / 111195];
};

test('gridHeadingToGeo: sin convergencia es la identidad', () => {
  for (const h of [0, 45, 90, 180, 270, 359]) {
    const g = gridHeadingToGeo(h, 1000, -2000, rotatedGrid(0));
    assert.ok(Math.abs(((g - h + 540) % 360) - 180) < 0.1, `${h} -> ${g}`);
  }
});

test('gridHeadingToGeo: suma la rotacion de la grilla respecto del norte', () => {
  // Grilla girada 15 grados antihorario: el "norte" del juego apunta a 345.
  const g = gridHeadingToGeo(0, 0, 0, rotatedGrid(-15));
  assert.ok(Math.abs(g - 345) < 0.1, String(g));
  const e = gridHeadingToGeo(90, 0, 0, rotatedGrid(-15));
  assert.ok(Math.abs(e - 75) < 0.1, String(e));
});

test('gridHeadingToGeo: ATS en la costa oeste, el norte del juego no es el norte', () => {
  // Misma proyeccion que usa app.js para ATS. Sobre el meridiano central
  // (-96) coinciden; en Los Angeles la grilla esta girada ~14 grados.
  const proj4 = require('./vendor/proj4-2.15.0.js');
  const R = 6370997, LOD = R * Math.PI / 180, f = [-0.00017706234, 0.000176689948];
  const p = proj4(`+proj=lcc +R=${R} +lat_1=33 +lat_2=45 +lat_0=39 +lon_0=-96`);
  const toLngLat = (x, z) => p.inverse([x * f[1] * LOD, z * f[0] * LOD]);
  const at = (lng, lat) => { const [a, b] = p.forward([lng, lat]); return [a / (f[1] * LOD), b / (f[0] * LOD)]; };
  const [lax, laz] = at(-118.2, 34);
  const la = gridHeadingToGeo(0, lax, laz, toLngLat);
  assert.ok(la > 344 && la < 348, String(la));
  const [dx, dz] = at(-96, 33);
  const dallas = gridHeadingToGeo(0, dx, dz, toLngLat);
  assert.ok(Math.abs(((dallas + 180) % 360) - 180) < 0.5, String(dallas));
});

test('gridHeadingToGeo: si el punto de adelante cruza un corte, mide hacia atras', () => {
  const base = rotatedGrid(0);
  // Todo lo que tiene z < -5 salta 50 km (como el borde del hack de UK).
  const cut = (x, z) => { const ll = base(x, z); return z < -5 ? [ll[0] + 0.5, ll[1]] : ll; };
  const g = gridHeadingToGeo(0, 0, 0, cut);
  assert.ok(Math.abs(((g + 180) % 360) - 180) < 0.1, String(g));
});

test('gridHeadingToGeo: sin rumbo o sin proyeccion lo devuelve tal cual', () => {
  assert.equal(gridHeadingToGeo(undefined, 0, 0, rotatedGrid(10)), undefined);
  assert.equal(gridHeadingToGeo(30, 0, 0, null), 30);
});

test('smoothLineCoords: devuelve el input sin cambios con menos de 3 puntos', () => {
  const points = [[0, 0], [1, 1]];
  assert.deepEqual(smoothLineCoords(points), points);
});

test('smoothLineCoords: empieza en el primer punto y termina en el ultimo', () => {
  const points = [[0, 0], [1, 1], [2, 0], [3, 1]];
  const result = smoothLineCoords(points, 4);
  assert.deepEqual(result[0], points[0]);
  const last = result[result.length - 1];
  assert.ok(Math.abs(last[0] - points[points.length - 1][0]) < 1e-9);
  assert.ok(Math.abs(last[1] - points[points.length - 1][1]) < 1e-9);
});

test('smoothLineCoords: con tramos desparejos no hace rizos (salida de un puente)', () => {
  // Tablero de 59 m, empalme de 11 m que se corre 3 m, autopista de 60 m: la
  // uniforme volvia para atras y se pasaba de los 3 m, y se veia una muesca
  const points = [[0, 0], [59, 0], [69.8, 3], [129.5, 3]];
  const result = smoothLineCoords(points, 8);
  for (let i = 1; i < result.length; i++) {
    assert.ok(result[i][0] >= result[i - 1][0] - 1e-9, `vuelve para atras en ${i}`);
  }
  // y no se pasa: la uniforme se iba 0,22 m afuera, la centripeta 0,7 m
  for (const [, y] of result) assert.ok(y >= -1e-9 && y <= 3 + 1e-9, `se pasa: ${y}`);
  // los tramos rectos quedan rectos (el tablero, en y = 0, hasta la esquina)
  assert.ok(result.filter(([x]) => x <= 50).every(([, y]) => Math.abs(y) < 1e-9));
});

test('smoothLineCoords: genera mas puntos que el original (interpolacion)', () => {
  const points = [[0, 0], [1, 1], [2, 0]];
  const result = smoothLineCoords(points, 6);
  assert.ok(result.length > points.length);
});

test('roundTurnDistanceMeters: escalones segun rango (ejemplo del usuario)', () => {
  assert.equal(roundTurnDistanceMeters(11000), 11000);
  assert.equal(roundTurnDistanceMeters(9500), 9500);
  assert.equal(roundTurnDistanceMeters(800), 800);
  assert.equal(roundTurnDistanceMeters(80), 80);
});

test('roundTurnDistanceMeters: redondea a la resolucion correcta por rango', () => {
  assert.equal(roundTurnDistanceMeters(15400), 15000); // >10km -> step 1000
  assert.equal(roundTurnDistanceMeters(4750), 5000);   // 1-10km -> step 500
  assert.equal(roundTurnDistanceMeters(340), 300);     // 100m-1km -> step 100
  assert.equal(roundTurnDistanceMeters(47), 50);       // <100m -> step 10
});

test('formatTurnDistance: usa km con un decimal cuando no es entero', () => {
  assert.equal(formatTurnDistance(9500), '9.5 km');
});

test('formatTurnDistance: usa km sin decimales cuando es entero', () => {
  assert.equal(formatTurnDistance(11000), '11 km');
});

test('formatTurnDistance: usa metros por debajo de 1km', () => {
  assert.equal(formatTurnDistance(800), '800 m');
  assert.equal(formatTurnDistance(80), '80 m');
});

test('compartir posicion: en LAN se puede apagar si el cliente lo reenvia al relay (Discord, 20-10)', () => {
  const { liveShareControls } = require('./pure.js');
  // Con el codigo, como siempre: la ruta depende de compartir
  assert.deepEqual(liveShareControls({ lan: false, lanRelay: false, enabled: true }), { shareDisabled: false, routeDisabled: false, hint: null });
  assert.deepEqual(liveShareControls({ lan: false, lanRelay: false, enabled: false }), { shareDisabled: false, routeDisabled: true, hint: null });
  // LAN con un cliente viejo: gris, y se dice donde se cambia
  assert.deepEqual(liveShareControls({ lan: true, lanRelay: false, enabled: true }), { shareDisabled: true, routeDisabled: true, hint: 'liveShareLanHint' });
  // LAN con un cliente que lo reenvia: compartir se toca, la ruta no (la manda la pestana con el codigo)
  for (const enabled of [true, false]) {
    assert.deepEqual(liveShareControls({ lan: true, lanRelay: true, enabled }), { shareDisabled: false, routeDisabled: true, hint: 'liveShareLanRouteHint' });
  }
});

test('compartir posicion: viene apagado y sin tocarlo no se le dice nada al relay (20-10)', () => {
  const { liveShareChoice } = require('./pure.js');
  // Nunca lo cambio en este navegador (saveSettings guarda solo lo que cambia)
  assert.equal(liveShareChoice({}), null);
  assert.equal(liveShareChoice(null), null);
  assert.equal(liveShareChoice({ navEveryExit: true }), null);
  // De cuando venia prendido: liveShareV2 solo no lo prende
  assert.equal(liveShareChoice({ liveShareV2: true }), null);
  // Lo tildo o lo destildo (o se lo dijo el relay): eso manda
  assert.equal(liveShareChoice({ liveShareEnabled: true }), true);
  assert.equal(liveShareChoice({ liveShareEnabled: false, liveShareV2: true }), false);
  assert.equal(liveShareChoice({ liveShareEnabled: 'si' }), null);
});

// ---------------------------------------------------------------------------
// connectionViewFor: el diagnostico que ve el usuario segun el estado
// ---------------------------------------------------------------------------
const base = { socket: 'open', demo: false, invalidCode: false, clientConnected: null, clientStatus: null, hasTelemetry: false, paused: false };
const view = (over) => connectionViewFor({ ...base, ...over });

test('conn: sin sesion no hay nada que mostrar', () => {
  assert.equal(view({ socket: 'idle' }), null);
});

test('conn: conectando muestra el chip neutro sin tarjeta', () => {
  const v = view({ socket: 'connecting' });
  assert.equal(v.chip, 'chipConnecting');
  assert.equal(v.empty, null);
});

test('conn: socket caido -> reconectando con tarjeta, aunque antes estuviera live', () => {
  const v = view({ socket: 'closed', hasTelemetry: true, clientStatus: { status: 'live' } });
  assert.equal(v.chip, 'chipReconnecting');
  assert.equal(v.empty[0], 'emptyReconnectTitle');
});

test('conn: codigo invalido gana sobre todo lo demas (menos demo)', () => {
  const v = view({ invalidCode: true, clientConnected: true, hasTelemetry: true });
  assert.equal(v.chip, 'chipInvalidCode');
  assert.equal(view({ invalidCode: true, demo: true }).chip, 'chipDemo');
});

test('conn: backend dice que no hay cliente -> "cliente no corriendo" con link de descarga', () => {
  const v = view({ clientConnected: false });
  assert.equal(v.chip, 'chipNoClient');
  assert.equal(v.empty[3], true); // showDownload
});

test('conn: cliente conectado sin diagnostico ni telemetria -> esperando el juego', () => {
  const v = view({ clientConnected: true });
  assert.equal(v.chip, 'chipWaitingGame');
});

test('conn: plugin no instalado / faltante -> tarjeta del plugin', () => {
  for (const status of ['plugin_missing', 'plugin_not_installed']) {
    const v = view({ clientConnected: true, clientStatus: { status } });
    assert.equal(v.chip, 'chipPluginMissing');
    assert.equal(v.empty[0], 'emptyPluginTitle');
  }
});

test('conn: en el menu (waiting_truck) -> "ya casi", sin telemetria todavia', () => {
  const v = view({ clientConnected: true, clientStatus: { status: 'waiting_truck' } });
  assert.equal(v.chip, 'chipWaitingTruck');
  assert.equal(v.cls, 'info');
});

test('conn: live con telemetria -> chip verde sin tarjeta; pausado cambia el chip', () => {
  const live = view({ clientConnected: true, clientStatus: { status: 'live' }, hasTelemetry: true });
  assert.equal(live.chip, 'chipLive');
  assert.equal(live.live, true);
  assert.equal(live.empty, null);
  const paused = view({ clientConnected: true, clientStatus: { status: 'live' }, hasTelemetry: true, paused: true });
  assert.equal(paused.chip, 'chipPaused');
});

test('conn: el cliente dijo live pero todavia no llego un frame -> esperando camion, no live', () => {
  const v = view({ clientConnected: true, clientStatus: { status: 'live' }, hasTelemetry: false });
  assert.equal(v.chip, 'chipWaitingTruck');
});

test('conn: demo siempre es live, sin importar lo demas', () => {
  const v = view({ demo: true, clientConnected: false });
  assert.equal(v.chip, 'chipDemo');
  assert.equal(v.live, true);
});


// ---- detectManeuver: geometria plana (x = este, y = norte; rumbo horario, derecha = +)
const planarBearing = (p, q) => (Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI + 360) % 360;
// Arma pts con indice de nodo (5to elemento) y un grafo dirigido: nodes[] +
// adjacency Map idx -> [[to]]. La ruta entra por el sur (0,-300) al nodo 1.
function scenario({ route, extraNodes, edges }) {
  const nodes = [[0, -300], [0, 0], ...route.slice(2).map(p => [p[0], p[1]]), ...(extraNodes || [])];
  // route: [[0,-300],[0,0], ...] -> indices 0,1,2..; extraNodes siguen despues
  const pts = route.map((p, k) => [p[0], p[1], 0, k === 1 ? 1 : 0, k]);
  const adjacency = new Map();
  const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push([b]); };
  for (let k = 0; k < route.length - 1; k++) add(k, k + 1);
  for (const [a, b] of (edges || [])) add(a, b);
  const { cum, pointAt } = routeMetrics(pts);
  return { pts, i: 1, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency };
}

test('maneuver: salida de autopista a la derecha (rampa a 10 grados) -> keep right', () => {
  // ruta: nodo 1 -> rampa (40,250) -> (120,500); alternativa recta: nodo 4 (0,100) -> nodo 5 (0,700)
  const ctx = scenario({ route: [[0, -300], [0, 0], [40, 250], [120, 500]], extraNodes: [[0, 100], [0, 700]], edges: [[1, 4], [4, 5]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction], ['fork', 'right']);
});

test('maneuver: pasar de largo una salida (nosotros seguimos derecho) -> nada', () => {
  const ctx = scenario({ route: [[0, -300], [0, 0], [0, 100], [0, 700]], extraNodes: [[40, 250], [120, 500]], edges: [[1, 4], [4, 5]] });
  assert.equal(detectManeuver(ctx), null);
});

test('maneuver: bifurcacion en Y simetrica -> keep left', () => {
  const ctx = scenario({ route: [[0, -300], [0, 0], [-60, 250], [-150, 500]], extraNodes: [[60, 250], [150, 500]], edges: [[1, 4], [4, 5]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction], ['fork', 'left']);
});

test('maneuver: carril de giro con isleta que termina doblando 90 grados -> turn, no keep (resena de Roane Gaming)', () => {
  // la ruta se separa 24 grados en los primeros 60 m y a 250 m ya va casi al este;
  // la otra salida sigue derecho al norte
  const ctx = scenario({ route: [[0, -300], [0, 0], [25, 55], [60, 80], [400, 80]], extraNodes: [[0, 100], [0, 400]], edges: [[1, 5], [5, 6]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'right', false, 1]);
  assert.ok(m.outBearing > 55 && m.outBearing < 90);
  // espejado a la izquierda
  const izq = scenario({ route: [[0, -300], [0, 0], [-25, 55], [-60, 80], [-400, 80]], extraNodes: [[0, 100], [0, 400]], edges: [[1, 5], [5, 6]] });
  assert.deepEqual([detectManeuver(izq).kind, detectManeuver(izq).direction], ['turn', 'left']);
});

test('maneuver: una salida de autopista que despues dobla mucho sigue siendo keep (se separa de a poco)', () => {
  // rampa a 5 grados los primeros 60 m, despues se abre hacia el este: a 250 m va 60 grados
  const ctx = scenario({ route: [[0, -300], [0, 0], [5, 60], [30, 100], [300, 100]], extraNodes: [[0, 150], [0, 700]], edges: [[1, 5], [5, 6]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction], ['fork', 'right']);
});

test('maneuver: salida corta a la derecha que enseguida dobla a la izquierda -> keep right, no turn left (Gargamosch, 10-10)', () => {
  // rampa a 17 grados hasta (25,80) y ahi dobla al oeste, cruzando la
  // autopista hacia el area de descanso: a 250 m el punto de la ruta queda
  // a la izquierda, pero en el cruce la salida es a la derecha
  const ctx = scenario({ route: [[0, -300], [0, 0], [25, 80], [-400, 85]], extraNodes: [[0, 150], [0, 700]], edges: [[1, 4], [4, 5]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction], ['fork', 'right']);
  // espejado (se maneja por la izquierda)
  const izq = scenario({ route: [[0, -300], [0, 0], [-25, 80], [400, 85]], extraNodes: [[0, 150], [0, 700]], edges: [[1, 4], [4, 5]] });
  assert.deepEqual([detectManeuver(izq).kind, detectManeuver(izq).direction], ['fork', 'left']);
});

test('maneuver: salida que se abre de a poco a la derecha y dobla a la izquierda por arriba de la autopista -> keep right (Wells, reporte #44)', () => {
  // La autopista sigue derecho (nodo 6, a 330 m). La rampa va 6,7 grados a la
  // derecha a los 60 m (no llega a los 8), 8,8 a los 100 y 13 a los 155, y
  // despues dobla al oeste: a los 250 m queda 12,6 grados a la izquierda.
  const ruta = (s) => [[0, -300], [0, 0], [10 * s, 85], [35 * s, 150], [-40 * s, 200], [-300 * s, 230]];
  const ctx = scenario({ route: ruta(1), extraNodes: [[0, 330], [0, 800]], edges: [[1, 6], [6, 7]] });
  assert.deepEqual([detectManeuver(ctx).kind, detectManeuver(ctx).direction], ['fork', 'right']);
  const izq = scenario({ route: ruta(-1), extraNodes: [[0, 330], [0, 800]], edges: [[1, 6], [6, 7]] });
  assert.deepEqual([detectManeuver(izq).kind, detectManeuver(izq).direction], ['fork', 'left']);
});

test('maneuver: giro de 90 grados sigue siendo turn', () => {
  // con la calle que sigue derecho como otra opcion
  const ctx = scenario({ route: [[0, -300], [0, 0], [300, 0], [600, 0]], extraNodes: [[0, 300]], edges: [[1, 4]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction, m.quiet], ['turn', 'right', false]);
});

test('maneuver: la calle dobla y no hay otro camino -> giro callado (reporte de Discord)', () => {
  // sin ninguna otra salida
  let m = detectManeuver(scenario({ route: [[0, -300], [0, 0], [300, 0], [600, 0]] }));
  assert.deepEqual([m.kind, m.direction, m.quiet], ['turn', 'right', true]);
  // la calle dobla 40 grados a la izquierda y sale un camino a la derecha: seguimos la calle
  m = detectManeuver(scenario({ route: [[0, -300], [0, 0], [-257, 306], [-514, 612]], extraNodes: [[300, 0]], edges: [[1, 4]] }));
  assert.deepEqual([m.kind, m.direction, m.quiet], ['turn', 'left', true]);
  // misma curva, pero la otra salida sigue derecho: ahi si hay que avisar
  m = detectManeuver(scenario({ route: [[0, -300], [0, 0], [-257, 306], [-514, 612]], extraNodes: [[0, 300]], edges: [[1, 4]] }));
  assert.equal(m.quiet, false);
});

test('maneuver: una salida que vuelve enseguida a la ruta o que no lleva a ningun lado no es otro camino', () => {
  // rombo de la calzada: la ruta sigue por el medio y dobla 40 grados a la derecha 60 m
  // despues; los dos lados del rombo (nodos 5 y 6) vuelven a la ruta en el nodo 2. Sin
  // ellos tampoco hay otra salida: nada que anunciar.
  const route = [[0, -300], [0, 0], [0, 60], [190, 220], [380, 380]];
  const ctx = scenario({ route, extraNodes: [[-15, 30], [15, 30]], edges: [[1, 5], [5, 2], [1, 6], [6, 2]] });
  assert.equal(detectManeuver(ctx), null);
  // brazo muerto de un prefab (nodo 4, sin calle) que sigue derecho en una curva de 40 grados
  const curva = scenario({ route: [[0, -300], [0, 0], [-257, 306], [-514, 612]], extraNodes: [[0, 25]], edges: [[1, 4], [4, 1]] });
  assert.equal(detectManeuver(curva).quiet, true);
  // el mismo brazo con una calle de verdad detras si cuenta
  const calle = scenario({ route: [[0, -300], [0, 0], [-257, 306], [-514, 612]], extraNodes: [[0, 25], [0, 400]], edges: [[1, 4], [4, 5]] });
  assert.equal(detectManeuver(calle).quiet, false);
});

test('maneuver: una calzada que se abre en dos y se junta entre los 100 y los 120 m no es otro camino (Tonopah, 25-10)', () => {
  // La US-6 al oeste de Tonopah (ATS, -98772,-5680): la calzada se abre en dos
  // en el nodo 1, la ruta sigue por la izquierda (2, 3) y la rama de la
  // derecha (6, 7, de un solo sentido) vuelve a la ruta en el 3, a 112 m.
  // Pasados los 100 m de rejoinM y antes de los 120 de escapeM, salia del
  // cruce por la ruta misma y se decia "keep left".
  const { otherBranchesAt } = require('./pure.js');
  const route = [[0, -300], [0, 0], [-10, 60], [-20, 110], [-60, 400], [-100, 700]];
  const ctx = scenario({ route, extraNodes: [[20, 40], [15, 90]], edges: [[1, 6], [6, 7], [7, 3]] });
  assert.equal(detectManeuver(ctx), null);
  assert.equal(otherBranchesAt(ctx).length, 0);
  // si la rama sigue a otra calle antes de juntarse, si es otro camino
  const calle = scenario({ route, extraNodes: [[20, 40], [15, 90], [300, 90]], edges: [[1, 6], [6, 7], [7, 3], [7, 8]] });
  assert.deepEqual([detectManeuver(calle).kind, detectManeuver(calle).direction], ['fork', 'left']);
  // y una calle de doble mano que vuelve igual (un triangulo de calles, Cody
  // y El Centro) se sigue avisando como antes
  const triangulo = scenario({ route, extraNodes: [[20, 40], [15, 90]], edges: [[1, 6], [6, 1], [6, 7], [7, 6], [7, 3], [3, 7]] });
  assert.deepEqual([detectManeuver(triangulo).kind, detectManeuver(triangulo).direction], ['fork', 'left']);
});

test('maneuver: la entrada a una rotonda se anuncia aunque no tenga otra salida', () => {
  // la ruta entra al anillo de un solo sentido (nodos 1 -> 2 -> 4 -> 5 -> 1) y lo deja por el 3
  const route = [[0, -300], [0, 0], [30, 30], [300, 30]];
  const ctx = scenario({ route, extraNodes: [[0, 60], [-30, 30]], edges: [[2, 4], [4, 5], [5, 1]] });
  // solo el anillo y la salida de la ruta: el 1 no tiene otra salida que el 2
  ctx.adjacency.set(1, [[2]]);
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.quiet], ['turn', false]);
  assert.equal(ringThrough(ctx.adjacency, (k) => ctx.nodes[k], 1, 0), true);
  // una calle comun de doble mano no es un anillo
  const recta = new Map([[0, [[1]]], [1, [[0], [2]]], [2, [[1], [3]]], [3, [[2]]]]);
  const nodos = [[0, 0], [0, 50], [0, 100], [0, 150]];
  assert.equal(ringThrough(recta, (k) => nodos[k], 1, 0), false);
});

test('maneuver: esquina con un brazo muerto del prefab no es la entrada a una rotonda (Discord, 17-10)', () => {
  // la calle dobla 90 grados a la derecha en el nodo 1; el prefab tiene un
  // brazo (nodo 4) que sigue derecho 30 m y no lleva a ninguna calle
  const route = [[0, -300], [0, 0], [300, 0], [600, 0]];
  // brazo de doble mano con su tapa: un triangulo de un sentido (5 -> 6 -> 7
  // -> 5) para dar la vuelta. Se podia ir y volver por los mismos nodos.
  let ctx = scenario({ route, extraNodes: [[0, 30], [0, 45], [8, 55], [-8, 55]],
    edges: [[1, 4], [4, 1], [4, 5], [5, 4], [5, 6], [6, 7], [7, 5]] });
  assert.equal(ringThrough(ctx.adjacency, (k) => ctx.nodes[k], 1, 0), false);
  assert.deepEqual([detectManeuver(ctx).kind, detectManeuver(ctx).quiet], ['turn', true]);
  // curvas de doble mano del prefab en T: 1 -> 2 -> 4 -> 1 es un triangulo
  ctx = scenario({ route, extraNodes: [[0, 30]], edges: [[2, 1], [1, 4], [4, 1], [2, 4], [4, 2]] });
  assert.equal(ringThrough(ctx.adjacency, (k) => ctx.nodes[k], 1, 0), false);
  assert.deepEqual([detectManeuver(ctx).kind, detectManeuver(ctx).quiet], ['turn', true]);
  // con una calle de verdad detras del brazo, si: hay por donde equivocarse
  ctx = scenario({ route, extraNodes: [[0, 30], [0, 400]], edges: [[2, 1], [1, 4], [4, 1], [2, 4], [4, 2], [4, 5]] });
  assert.deepEqual([detectManeuver(ctx).kind, detectManeuver(ctx).quiet], ['turn', false]);
});

test('maneuver: la esquina en escuadra de una cruz con dos brazos muertos se anuncia (salida 115 de Rockford, Discord 18-10)', () => {
  // la calle llega del sur y en la cruz (nodo 1) dobla 90 grados al este; el
  // prefab tiene dos brazos mas, al norte y al oeste, que no llevan a ninguna calle
  const route = [[0, -300], [0, 0], [300, 0], [600, 0]];
  const muertos = [[0, 30], [-30, 0]];
  const cruz = (r, extra = muertos) => scenario({ route: r, extraNodes: extra, edges: extra.flatMap((_, k) => [[1, r.length + k], [r.length + k, 1]]) });
  assert.deepEqual([detectManeuver(cruz(route)).kind, detectManeuver(cruz(route)).quiet], ['turn', false]);
  // con un solo brazo muerto es una esquina con un prefab en T: callada (Oregon, 17-10)
  assert.equal(detectManeuver(cruz(route, [[0, 30]])).quiet, true);
  // con la calle doblando otra vez enseguida (zigzag, sierra): callada
  const zigzag = [[0, -300], [0, 0], [60, 0], [100, -40], [100, -300]];
  assert.equal(detectManeuver(cruz(zigzag)).quiet, true);
});

test('maneuver: una curva en escuadra con dos bahias de sobrepaso no es una cruz (ruta 60 de Islandia, reporte #47)', () => {
  // La calle llega del sur y dobla al este entre los nodos 1 y 4, todos del
  // mismo grupo de cruce. Una bahia (7) une el 1 con el 2 y otra (8) el 3 con
  // el 4: dos "brazos muertos", pero cada uno de su par de nodos.
  const route = [[0, -300], [0, 0], [0, 20], [20, 40], [40, 40], [300, 40], [600, 40]];
  const bahias = (a, b) => scenario({ route, extraNodes: [[-8, 10], [30, 50]],
    edges: [[a[0], 7], [7, a[0]], [7, a[1]], [a[1], 7], [b[0], 8], [8, b[0]], [8, b[1]], [b[1], 8]] });
  const grupo = (ctx) => { for (let k = 1; k <= 4; k++) ctx.pts[k][3] = 1; ctx.iEnd = 4; return ctx; };
  const m = detectManeuver(grupo(bahias([1, 2], [3, 4])));
  assert.deepEqual([m.kind, m.direction, m.quiet], ['turn', 'right', true]);
  // Los dos colgados del mismo nodo (la cruz de Rockford): se anuncia
  assert.equal(detectManeuver(grupo(bahias([1, 2], [1, 2]))).quiet, false);
});

test('maneuver: la cruz con el brazo de enfrente oculto se anuncia aunque la calle se enderece enseguida (Bakersfield, reporte del 26-10)', () => {
  // La cruz con semaforos de Bakersfield (ATS, -104665,7299): se entra por el
  // brazo sur (1), se sale por el oeste (2) y a los 10 m la calzada vuelve
  // al norte, asi que a 60 m dobla 43 grados. Los brazos norte (5) y este (6)
  // son tocos: su calle es oculta y no esta en el grafo.
  const route = [[0, -300], [0, 0], [-30, 30], [-40, 40], [-40, 340]];
  const brazos = [[1, 5], [1, 6], [5, 6], [6, 5], [5, 2], [6, 2], [2, 5], [2, 6]];
  const cruz = (edges, stubs) => ({ ...scenario({ route, extraNodes: [[0, 60], [30, 30]], edges }), stubs });
  const tocos = [0, 0, 0, 0, 0, 1, 1];
  // sin los tocos (un grafo sin -prefabs.bin), como antes: la curva de la calle
  assert.deepEqual([detectManeuver(cruz(brazos)).kind, detectManeuver(cruz(brazos)).quiet], ['turn', true]);
  const m = detectManeuver(cruz(brazos, tocos));
  assert.deepEqual([m.kind, m.direction, m.quiet], ['turn', 'left', false]);
  // una T (el brazo de enfrente es el unico toco): aca callada, como en Tulsa;
  // con la curva de cada arista la anuncia stubTee (ver la T con la otra calle oculta)
  assert.equal(detectManeuver(cruz([[1, 5], [5, 2], [2, 5]], [0, 0, 0, 0, 0, 1])).quiet, true);
  // dos tocos que no se unen entre si son de dos prefabs pegados (Messina): callada
  assert.equal(detectManeuver(cruz([[1, 5], [1, 6], [5, 2], [6, 2]], tocos)).quiet, true);
  // con los tocos al costado y ninguno enfrente, tambien
  const costado = { ...scenario({ route, extraNodes: [[30, 30], [20, -20]], edges: brazos }), stubs: tocos };
  assert.equal(detectManeuver(costado).quiet, true);
  // y un cruce chico que se pasa derecho en medio de una curva (Moline, Coast
  // to Coast): un brazo del costado queda a 15 grados de como se llega, pero
  // mas cerca que el de enfrente, por donde sale la ruta
  const curva = scenario({ route: [[0, -300], [0, 0], [11, 20], [40, 45], [300, 100]], extraNodes: [[-5, 19], [25, 5]],
    edges: [[1, 5], [1, 6], [5, 6], [6, 5], [5, 2], [6, 2], [2, 5], [2, 6]] });
  assert.deepEqual([detectManeuver({ ...curva, stubs: tocos }).kind, detectManeuver({ ...curva, stubs: tocos }).quiet], ['turn', true]);
  // ni la vuelta en U por ahi (una rotonda con los otros brazos ocultos, Sevilla -> Olhao)
  const vuelta = scenario({ route: [[0, -300], [0, 0], [-10, 20], [-20, 0], [-20, -300]], extraNodes: [[0, 60], [30, 30]], edges: brazos });
  assert.equal(detectManeuver({ ...vuelta, stubs: tocos }).quiet, true);
});

test('maneuver: la T con la otra calle oculta se anuncia, aunque el palo se curve antes de la barra (Odense -> Kiel)', () => {
  // Se entra por el palo (nodo 1), que sube 32 m, y en la barra la ruta dobla
  // a la izquierda hasta el nodo 4. El brazo derecho (nodo 6) sigue por una
  // calle oculta: es un toco, que solo se une a los otros brazos del prefab.
  // A 60 m la ruta dobla 31 grados.
  const T = (tocoLinea, extra = {}) => {
    const route = [[0, -300], [0, 0], [0, 32], [-8, 40], [-60, 42], [-300, 45]];
    const s = scenario({ route, extraNodes: [tocoLinea[tocoLinea.length - 1]], edges: [[1, 6], [6, 4], [4, 6]] });
    const lineas = { '1>6': tocoLinea };
    const edgeLine = (a, b) => lineas[`${a}>${b}`] || [s.nodes[a], s.nodes[b]];
    return { ...s, edgeLine, stubs: [0, 0, 0, 0, 0, 0, 1], ...extra };
  };
  const derecha = [[0, 0], [0, 32], [10, 40], [55, 42]];
  const m = detectManeuver(T(derecha));
  assert.deepEqual([m.kind, m.direction, m.quiet, m.stubTee, m.at], ['turn', 'left', false, true, 1]);
  // sin los tocos (un grafo sin -prefabs.bin) o sin la curva de cada arista, como antes
  assert.equal(detectManeuver(T(derecha, { stubs: undefined })), null);
  assert.equal(detectManeuver(T(derecha, { edgeLine: undefined })), null);
  // un brazo muerto que no es un toco (el otro lado de un rombo, un callejon) no cuenta
  assert.equal(detectManeuver(T(derecha, { stubs: [0, 0, 0, 0, 0, 0, 0] })), null);
  // el toco de enfrente (la calle que sigue derecho es oculta, como la T de
  // Tulsa): se ve la calle y la ruta dobla, se anuncia (desde el 27-11)
  const enfrente = detectManeuver(T([[0, 0], [0, 32], [0, 60], [1, 100]]));
  assert.deepEqual([enfrente.kind, enfrente.direction, enfrente.stubTee], ['turn', 'left', true]);
  // y el que se abre apenas para el mismo lado, tambien: sigue casi derecho
  assert.equal(detectManeuver(T([[0, 0], [0, 32], [-6, 50], [-14, 90]])).stubTee, true);
  // el que se va para el mismo lado que la ruta, no: las dos calles doblan
  assert.equal(detectManeuver(T([[0, 0], [0, 32], [-6, 34], [-40, 10]])), null);
  // una rotonda compacta con los otros brazos ocultos: la curva del toco a la
  // salida rodea la isla (Bilbao, Innsbruck -> Zurich); "turn left" ahi es pasar
  // derecho
  const rotonda = T(derecha);
  const isla = [[55, 42], [50, 62], [30, 80], [0, 85], [-25, 75], [-35, 55], [-40, 45], [-60, 42]];
  const recta = rotonda.edgeLine;
  rotonda.edgeLine = (a, b) => (a === 6 && b === 4 ? isla : recta(a, b));
  assert.equal(detectManeuver(rotonda), null);
  // una calle de verdad en el brazo derecho: decide la regla de siempre, no esta
  const conCalle = T(derecha);
  conCalle.adjacency.get(6).push([7]);
  conCalle.nodes.push([400, 50]);
  const r = detectManeuver(conCalle);
  assert.ok(!r || !r.stubTee);
  // una curva suave con una entrada del otro lado no es una T: la ruta dobla
  // 30 grados donde se separa el toco
  const curva = scenario({ route: [[0, -300], [0, 0], [0, 30], [-12, 60], [-60, 140]], extraNodes: [[40, 50]], edges: [[1, 5], [5, 3]] });
  assert.equal(detectManeuver({ ...curva, edgeLine: (a, b) => (a === 1 && b === 5 ? [[0, 0], [0, 30], [8, 38], [40, 50]] : [curva.nodes[a], curva.nodes[b]]), stubs: [0, 0, 0, 0, 0, 1] }), null);
  // ni una esquina de 42 grados: menos que stubTeeDeg
  const abierta = scenario({ route: [[0, -300], [0, 0], [0, 30], [-27, 60], [-160, 208]], extraNodes: [[40, 50]], edges: [[1, 5], [5, 3]] });
  assert.equal(detectManeuver({ ...abierta, edgeLine: (a, b) => (a === 1 && b === 5 ? [[0, 0], [0, 30], [8, 38], [40, 50]] : [abierta.nodes[a], abierta.nodes[b]]), stubs: [0, 0, 0, 0, 0, 1] }), null);
});

test('continuesTurn: una esquina partida en dos nodos se anuncia una vez; dos giros de verdad, dos', () => {
  const prev = { direction: 'left', inBearing: 0, outBearing: 315, quiet: false, end: 1000 };
  // segunda mitad de la misma esquina: de la entrada (norte) a la salida (oeste) son 90 grados
  assert.equal(continuesTurn(prev, { kind: 'turn', direction: 'left', outBearing: 270 }, 1040), true);
  // vuelta en U (izquierda y otra vez izquierda): 180 grados, son dos giros
  assert.equal(continuesTurn(prev, { kind: 'turn', direction: 'left', outBearing: 180 }, 1040), false);
  // lejos, o hacia el otro lado: otro cruce
  assert.equal(continuesTurn(prev, { kind: 'turn', direction: 'left', outBearing: 270 }, 1200), false);
  assert.equal(continuesTurn(prev, { kind: 'turn', direction: 'right', outBearing: 45 }, 1040), false);
  // despues de una curva callada de 40 grados, una esquina de 90 hacia el mismo lado se anuncia
  const curva = { direction: 'left', inBearing: 0, outBearing: 320, quiet: true, end: 1000 };
  assert.equal(continuesTurn(curva, { kind: 'turn', direction: 'left', outBearing: 230 }, 1060), false);
  // pero el cruce que solo arrastra la misma curva en su tramo de entrada no
  assert.equal(continuesTurn(curva, { kind: 'turn', direction: 'left', outBearing: 310 }, 1060), true);
});

test('maneuver: calle lateral mientras la ruta curva un poco -> nada (la lateral dobla mas que nosotros)', () => {
  const ctx = scenario({ route: [[0, -300], [0, 0], [-40, 250], [-100, 500]], extraNodes: [[200, 100]], edges: [[1, 4]] });
  assert.equal(detectManeuver(ctx), null);
});

test('maneuver: nodo de la otra calzada (prefab) no cuenta: su continuacion va para atras', () => {
  // ruta curva 9 grados; el "vecino" interno del prefab esta 15 m al costado y
  // su unica salida (grafo dirigido) es la calzada opuesta, que vuelve al sur
  const ctx = scenario({ route: [[0, -300], [0, 0], [-40, 250], [-100, 500]], extraNodes: [[15, 100], [15, -500]], edges: [[1, 4], [4, 5]] });
  assert.equal(detectManeuver(ctx), null);
});

test('maneuver: rampa de ingreso que se une por atras no es alternativa (grafo dirigido: no es salida del nodo)', () => {
  const ctx = scenario({ route: [[0, -300], [0, 0], [-30, 250], [-60, 500]], extraNodes: [[60, -200]], edges: [[4, 1]] });
  assert.equal(detectManeuver(ctx), null);
});

test('maneuver: sin grafo solo detecta giros', () => {
  const ctx = scenario({ route: [[0, -300], [0, 0], [40, 250], [120, 500]] });
  ctx.adjacency = null;
  assert.equal(detectManeuver(ctx), null);
});

test('forkDecoyExit: la rampa que se abre de a poco para ese lado antes de un keep (reporte #69)', () => {
  const derecho = [[0, -300], [0, 0], [0, 300], [0, 600]];
  // rampa a la derecha que se separa 5 grados y se va
  let ctx = scenario({ route: derecho, extraNodes: [[13, 150], [60, 400]], edges: [[1, 4], [4, 5]] });
  assert.equal(forkDecoyExit(ctx, 'right'), true);
  assert.equal(forkDecoyExit(ctx, 'left'), false);
  // sideExitToward no la ve: para doblar pide 25 grados
  assert.equal(sideExitToward(ctx, 'right'), false);
  // la autopista dobla a la izquierda y la salida sigue derecho: contra el
  // rumbo de llegada va derecho, contra la ruta queda a la derecha
  ctx = scenario({ route: [[0, -300], [0, 0], [-25, 150], [-90, 400]], extraNodes: [[0, 150], [0, 400]], edges: [[1, 4], [4, 5]] });
  assert.equal(forkDecoyExit(ctx, 'right'), true);
  assert.equal(forkDecoyExit(ctx, 'left'), false);
  // una calle de costado (90 grados) no es una salida que se confunda con un keep
  ctx = scenario({ route: derecho, extraNodes: [[200, 0]], edges: [[1, 4]] });
  assert.equal(forkDecoyExit(ctx, 'right'), false);
  // una rampa que vuelve enseguida a la ruta no es otro camino
  ctx = scenario({ route: [[0, -300], [0, 0], [0, 60], [0, 600]], extraNodes: [[5, 30]], edges: [[1, 4], [4, 2]] });
  assert.equal(forkDecoyExit(ctx, 'right'), false);
  // de contramano (una rampa de ingreso que se une por atras)
  ctx = scenario({ route: derecho, extraNodes: [[13, 150], [60, 400]], edges: [[4, 1], [5, 4]] });
  assert.equal(forkDecoyExit(ctx, 'right'), false);
  // Una salida para cada lado (Lubbock, -16910,36191): "keep" a cualquiera de
  // los dos mandaria por la otra.
  ctx = scenario({ route: derecho, extraNodes: [[13, 150], [60, 400], [-13, 150], [-60, 400]], edges: [[1, 4], [4, 5], [1, 6], [6, 7]] });
  assert.equal(forkDecoyExit(ctx, 'right'), false);
  assert.equal(forkDecoyExit(ctx, 'left'), false);
  ctx = scenario({ route: derecho, extraNodes: [[13, 150], [60, 400], [-200, 0]], edges: [[1, 4], [4, 5], [1, 6]] });
  assert.equal(forkDecoyExit(ctx, 'right'), false);
  assert.equal(forkDecoyExit({ ...ctx, adjacency: null }, 'right'), false);
});

test('sideExitToward: otra calle hacia ese lado en el cruce, que lleve a algun lado', () => {
  const derecho = [[0, -300], [0, 0], [0, 300], [0, 600]];
  // calle al este (derecha) en el nodo 1
  let ctx = scenario({ route: derecho, extraNodes: [[200, 0]], edges: [[1, 4]] });
  assert.equal(sideExitToward(ctx, 'right'), true);
  assert.equal(sideExitToward(ctx, 'left'), false);
  // de contramano (solo se sale de ella hacia la ruta): no se puede doblar
  ctx = scenario({ route: derecho, extraNodes: [[200, 0]], edges: [[4, 1]] });
  assert.equal(sideExitToward(ctx, 'right'), false);
  // ensanche que vuelve enseguida a la ruta
  ctx = scenario({ route: [[0, -300], [0, 0], [0, 60], [0, 600]], extraNodes: [[15, 30]], edges: [[1, 4], [4, 2]] });
  assert.equal(sideExitToward(ctx, 'right'), false);
  // una rampa que casi sigue derecho, o una calle que vuelve para atras, no es "doblar"
  ctx = scenario({ route: derecho, extraNodes: [[35, 200]], edges: [[1, 4]] });
  assert.equal(sideExitToward(ctx, 'right'), false);
  ctx = scenario({ route: derecho, extraNodes: [[30, -200]], edges: [[1, 4]] });
  assert.equal(sideExitToward(ctx, 'right'), false);
  // sin grafo no se sabe: nada que esperar
  assert.equal(sideExitToward({ ...ctx, adjacency: null }, 'right'), false);
});

test('stabilizeManeuver: la misma maniobra trae la calle anterior al dia (y la pierde al pasarla)', () => {
  const st = {};
  const g = (d, decoy) => ({ kind: 'turn', direction: 'right', distanceMeters: d, decoyMeters: decoy, node: [500, 500] });
  stabilizeManeuver(st, g(200, 150), 2);
  assert.equal(stabilizeManeuver(st, g(190, 140), 2).decoyMeters, 140);
  assert.equal(stabilizeManeuver(st, { ...g(40), node: [510, 505] }, 2).decoyMeters, undefined);
});

test('stabilizeManeuver: una indicacion nueva necesita 2 ticks; un parpadeo de 1 tick se ignora', () => {
  const st = {};
  const turn = { kind: 'turn', direction: 'right', distanceMeters: 400, node: [10, 20] };
  assert.equal(stabilizeManeuver(st, turn, 2), null);        // 1er tick: todavia no
  assert.equal(stabilizeManeuver(st, { ...turn, distanceMeters: 390 }, 2).distanceMeters, 390); // 2do: se muestra, fresca
  assert.equal(stabilizeManeuver(st, { ...turn, distanceMeters: 380 }, 2).distanceMeters, 380); // misma: distancia al dia
  assert.equal(stabilizeManeuver(st, null, 2).distanceMeters, 380); // parpadeo: 1 tick sin giro, se mantiene
  assert.equal(stabilizeManeuver(st, { ...turn, distanceMeters: 370 }, 2).distanceMeters, 370);
  assert.equal(stabilizeManeuver(st, null, 2).distanceMeters, 370);
  assert.equal(stabilizeManeuver(st, null, 2), null);        // 2 ticks sin giro: se borra
});


test('maneuver: zigzag de 70 grados dentro de un prefab (cuerdas de 45 m) no es giro si la calzada sigue derecha', () => {
  // nodos 1,2,3 son de cruce y estan a 12 m: el grupo entra a 0 grados y sale a 0 grados
  const route = [[0, -300], [0, 0], [42.3, 15.4], [0, 30.8], [0, 400]]; // cuerdas de 45 m a +70 / -70 grados
  const pts = route.map((p, k) => [p[0], p[1], 0, (k >= 1 && k <= 3) ? 1 : 0, k]);
  const { cum, pointAt } = routeMetrics(pts);
  const iEnd = junctionClusterEnd(pts, cum, 1, 50);
  assert.equal(iEnd, 3);
  const m = detectManeuver({ pts, i: 1, iEnd, cum, pointAt, bearingBetween: planarBearing, nodes: null, adjacency: null });
  assert.equal(m, null);
  // sin agrupar, el mismo nodo daba un giro falso
  const bad = detectManeuver({ pts, i: 1, cum, pointAt, bearingBetween: planarBearing, nodes: null, adjacency: null });
  assert.equal(bad && bad.kind, 'turn');
});

test('junctionClusterEnd: nodos de cruce separados por tramos largos no se agrupan', () => {
  const route = [[0, -300], [0, 0], [0, 200], [0, 400]];
  const pts = route.map((p, k) => [p[0], p[1], 0, 1, k]);
  const { cum } = routeMetrics(pts);
  assert.equal(junctionClusterEnd(pts, cum, 1, 50), 1);
});

test('stabilizeManeuver: el mismo cruce conserva tipo y sentido aunque la deteccion cambie a giro', () => {
  const st = {};
  const fork = { kind: 'fork', direction: 'left', distanceMeters: 500, node: [100, 100], nearSign: { label: 'I-70' } };
  stabilizeManeuver(st, fork, 2); const shown = stabilizeManeuver(st, fork, 2);
  assert.equal(shown.kind, 'fork');
  const asTurn = { kind: 'turn', direction: 'left', distanceMeters: 80, node: [110, 95], nearSign: null };
  const kept = stabilizeManeuver(st, asTurn, 2);
  assert.deepEqual([kept.kind, kept.direction, kept.distanceMeters, kept.nearSign.label], ['fork', 'left', 80, 'I-70']);
});

test('junctionClusterEnd: una cadena larga de nodos de cruce se corta a maxSpanM', () => {
  const route = []; for (let k = 0; k < 12; k++) route.push([0, k * 30]);
  const pts = route.map((p, k) => [p[0], p[1], 0, 1, k]);
  const { cum } = routeMetrics(pts);
  assert.equal(junctionClusterEnd(pts, cum, 1, 50, 100), 4); // 30+30+30 = 90 <= 100, el siguiente pasaria a 120
  assert.equal(junctionClusterEnd(pts, cum, 1, 50), 4);      // default 100
});

test('maneuver: en una cadena de nodos, el giro se atribuye al nodo de la esquina', () => {
  // nodos de cruce cada 25 m por x=0 hacia el norte; esquina de 90 grados en el nodo 4 (0,100) -> este
  const route = [[0, -300], [0, 0], [0, 25], [0, 50], [0, 75], [0, 100], [100, 100], [400, 100]];
  const pts = route.map((p, k) => [p[0], p[1], 0, (k >= 1 && k <= 6) ? 1 : 0, k]);
  const { cum, pointAt } = routeMetrics(pts);
  const iEnd = junctionClusterEnd(pts, cum, 1, 50, 100); // 1..5 (100 m)
  assert.equal(iEnd, 5);
  const m = detectManeuver({ pts, i: 1, iEnd, cum, pointAt, bearingBetween: planarBearing, nodes: null, adjacency: null });
  assert.deepEqual([m.kind, m.direction, m.at], ['turn', 'right', 5]);
});

test('formatTurnDistance imperial: millas y pies con escalones tipo GPS', () => {
  assert.equal(formatTurnDistance(16093, true), '10 mi');
  assert.equal(formatTurnDistance(4000, true), '2.5 mi');
  assert.equal(formatTurnDistance(1609, true), '1 mi');
  assert.equal(formatTurnDistance(650, true), '0.4 mi');
  assert.equal(formatTurnDistance(240, true), '800 ft');
  assert.equal(formatTurnDistance(30, true), '100 ft');
  assert.equal(formatTurnDistance(650, false), '700 m'); // metrico intacto
  assert.equal(formatTurnDistanceImperial(4000), '2.5 mi');
});

test('connectionView: link guardado esperando al cliente de la PC', () => {
  // El backend no conoce el codigo porque el cliente no arranco todavia: se
  // muestra "no hay cliente" (y se sigue reintentando), no "codigo invalido".
  const view = connectionViewFor({ socket: 'connecting', waitingClient: true });
  assert.equal(view.chip, 'chipNoClient');
  assert.equal(view.empty[0], 'emptyNoClientTitle');
  const typed = connectionViewFor({ socket: 'open', invalidCode: true });
  assert.equal(typed.chip, 'chipInvalidCode');
});

test('gameClockFromMinutes: time_abs del SDK a dia de la semana y hora', () => {
  assert.deepEqual(gameClockFromMinutes(0), { dayIndex: 0, hours: 0, minutes: 0 });        // lunes 00:00
  assert.deepEqual(gameClockFromMinutes(1440 + 917), { dayIndex: 1, hours: 15, minutes: 17 }); // martes 15:17
  assert.deepEqual(gameClockFromMinutes(1440 * 9 + 60), { dayIndex: 2, hours: 1, minutes: 0 }); // da la vuelta la semana
  assert.equal(gameClockFromMinutes(null), null);
  assert.equal(gameClockFromMinutes(-5), null);
});

test('gameClockText: el dia en el idioma elegido y la hora, o la hora sola sin Intl', () => {
  const { gameClockText } = require('./pure.js');
  const martes = 1440 + 917; // martes 15:17
  assert.equal(gameClockText(martes, 'en', false), 'Tue 15:17');
  assert.equal(gameClockText(martes, 'en', true), 'Tue 3:17 PM');
  assert.equal(gameClockText(martes, 'es', false), 'mar 15:17');
  // Tres semanas despues es el mismo martes.
  assert.equal(gameClockText(martes + 1440 * 21, 'en', false), 'Tue 15:17');
  assert.equal(gameClockText(null, 'en', false), null);
  assert.equal(gameClockText(-5, 'en', false), null);
  // Un idioma que Intl no acepta no rompe el tick: queda la hora.
  assert.equal(gameClockText(martes, 'no es un idioma!', false), '15:17');
  // Sin Intl (QuickJS en la app nativa), la hora sola.
  const intl = globalThis.Intl;
  try {
    delete globalThis.Intl;
    assert.equal(gameClockText(martes, 'en', false), '15:17');
  } finally {
    globalThis.Intl = intl;
  }
});

test('timeScale: mediana de lo medido, y null hasta tener dos muestras', () => {
  const ts = createTimeScale({ minSampleSeconds: 30 });
  ts.push(1000, 0);
  assert.equal(ts.value(), null);
  // 19 minutos de juego por minuto real (la escala de ETS2 manejando).
  for (let i = 1; i <= 4; i++) ts.push(1000 + i * 19, i * 60);
  assert.ok(Math.abs(ts.value() - 19) < 1e-6, String(ts.value()));
  // Una pausa larga mete una muestra absurda: la mediana no se mueve.
  ts.push(1000 + 4 * 19, 60 * 60);
  assert.ok(Math.abs(ts.value() - 19) < 1e-6, String(ts.value()));
});

// Maneja a ritmo parejo: un dato por segundo, kmh de juego, desde t0.
function andar(pace, { destino = 'Albuquerque', t0 = 0, segundos, kmh, km0 }) {
  let km = km0;
  for (let i = 0; i <= segundos; i++) {
    pace.push(destino, t0 + i, km);
    km -= kmh / 3600;
  }
  return km;
}

test('paceEta: lo medido sale de la distancia que baja, en segundos reales', () => {
  const p = createPaceEta();
  assert.equal(p.measuredSeconds(), null);
  andar(p, { segundos: 60, kmh: 60, km0: 100 });
  // A 60 km/h quedan 99 km: 99 minutos.
  assert.ok(Math.abs(p.measuredSeconds() - 99 * 60) < 10, String(p.measuredSeconds()));
  assert.ok(Math.abs(p.avgSpeedKmh() - 60) < 0.5);
});

test('paceEta: el peso de lo medido llega a 0,7 a los 10 min aunque la ventana sea de 5', () => {
  // El bug: el peso se contaba desde la muestra mas vieja de la ventana y
  // nunca pasaba de 0,26.
  const p = createPaceEta();
  andar(p, { segundos: 15 * 60, kmh: 50, km0: 300 });
  assert.equal(p.weight(15 * 60), 0.7);
  assert.equal(p.weight(60), 0);
  assert.ok(Math.abs(p.weight(360) - 0.35) < 1e-9);
});

test('paceEta: mas lento que el juego, la llegada se corre (el reporte del 7:30)', () => {
  const p = createPaceEta();
  const km = andar(p, { segundos: 20 * 60, kmh: 45, km0: 200 });
  // El juego supone el limite (90 km/h): la mitad de lo que se tarda de verdad.
  const juego = km / 90 * 3600;
  const real = km / 45 * 3600;
  const est = p.estimate(juego, 20 * 60);
  assert.ok(est > juego * 1.6 && est < real, `${juego} ${est} ${real}`);
  // Sin medicion todavia, el del juego; sin el del juego, lo medido.
  assert.equal(createPaceEta().estimate(juego, 0), juego);
  assert.equal(p.estimate(null, 20 * 60), p.measuredSeconds());
});

test('paceEta: parado no inventa horas, y otro destino arranca de cero', () => {
  const p = createPaceEta();
  andar(p, { segundos: 120, kmh: 60, km0: 100 });
  const antes = p.measuredSeconds();
  // Diez minutos en un peaje: la distancia no baja.
  for (let i = 1; i <= 600; i++) p.push('Albuquerque', 120 + i, 98);
  assert.equal(p.measuredSeconds(), antes);
  p.push('Santa Fe', 800, 50);
  assert.equal(p.measuredSeconds(), null);
  assert.equal(p.weight(800), 0);
});

test('timeScale: no muestrea mas seguido que minSampleSeconds', () => {
  const ts = createTimeScale({ minSampleSeconds: 30 });
  for (let i = 0; i < 20; i++) ts.push(1000 + i, i);  // un tick por segundo
  assert.equal(ts.value(), null);
});

// Un viaje sintetico: 10 minutos reales a 80 km/h de velocidad de juego, con
// escala 19x. Sirve para las dos cuentas que se confunden facil.
function conducir(stats, { minutosReales = 10, kmh = 80, escala = 19, limite = 90, t0 = 1000, odo = 500000, fuel = 400 } = {}) {
  const pasos = minutosReales * 60;  // un tick por segundo
  let km = odo, litros = fuel;
  for (let i = 0; i <= pasos; i++) {
    km += kmh * (escala / 3600);   // el odometro corre en tiempo de juego
    litros -= 0.139;               // unos 33 L/100km
    stats.push({
      ts: t0 + i, game: 'ets2', speedKmh: kmh, speedLimitKmh: limite,
      odometerKm: km, fuel: litros, gameTimeMinutes: 600 + i * (escala / 60),
      truckBrand: 'Scania', truckName: 'S',
    });
  }
}

test('sessionStats: la velocidad promedio se mide en horas de juego, no reales', () => {
  const s = createSessionStats();
  conducir(s, { minutosReales: 10, kmh: 80, escala: 19 });
  const st = s.state();
  // 10 min reales x 19 = 190 min de juego = 3.17 h de juego a 80 km/h.
  assert.ok(Math.abs(st.kmDriven - 253.3) < 1, String(st.kmDriven));
  assert.ok(Math.abs(st.avgSpeedKmh - 80) < 1, String(st.avgSpeedKmh));
  // El tiempo al volante si es real: 10 minutos.
  assert.ok(Math.abs(st.wheelSeconds - 600) < 2, String(st.wheelSeconds));
});

test('sessionStats: cambiar de camion no resta kilometros ni inventa consumo', () => {
  const s = createSessionStats();
  conducir(s, { minutosReales: 2, odo: 500000, fuel: 400 });
  const antes = s.state().kmDriven;
  const litrosAntes = s.state().fuelUsedL;
  // Otro camion, odometro en 12 y el tanque lleno: ni km negativos ni
  // litros de golpe.
  s.push({ ts: 5000, game: 'ets2', truckBrand: 'Volvo', truckName: 'FH',
           odometerKm: 12, fuel: 900, speedKmh: 0 });
  s.push({ ts: 5001, game: 'ets2', truckBrand: 'Volvo', truckName: 'FH',
           odometerKm: 12.01, fuel: 899.99, speedKmh: 50, speedLimitKmh: 90,
           gameTimeMinutes: 700 });
  const st = s.state();
  assert.ok(st.kmDriven >= antes, String(st.kmDriven) + ' < ' + String(antes));
  assert.ok(st.kmDriven < antes + 1, String(st.kmDriven));
  assert.ok(st.fuelUsedL - litrosAntes < 0.1, String(st.fuelUsedL - litrosAntes));
});

test('sessionStats: cargar combustible no cuenta como consumo negativo', () => {
  const s = createSessionStats();
  s.push({ ts: 1, game: 'ets2', fuel: 100, odometerKm: 10, speedKmh: 0 });
  s.push({ ts: 2, game: 'ets2', fuel: 95, odometerKm: 10, speedKmh: 0 });
  s.push({ ts: 3, game: 'ets2', fuel: 600, odometerKm: 10, speedKmh: 0 });  // cargo
  s.push({ ts: 4, game: 'ets2', fuel: 597, odometerKm: 10, speedKmh: 0 });
  assert.ok(Math.abs(s.state().fuelUsedL - 8) < 1e-6, String(s.state().fuelUsedL));
  // Y una carga CHICA tambien es carga. Sin este caso, un tope por valor
  // absoluto ("cualquier cambio menor a 20 l es consumo") pasaba los tests
  // contando diez litros cargados como diez gastados. Lo encontro la
  // version de Python del mismo acumulador (client/test_accumulator.py).
  const otro = createSessionStats();
  [100, 95, 105, 103].forEach((litros, i) => {
    otro.push({ ts: i + 1, game: 'ets2', fuel: litros, odometerKm: 10, speedKmh: 0 });
  });
  assert.ok(Math.abs(otro.state().fuelUsedL - 7) < 1e-6, String(otro.state().fuelUsedL));
});

test('sessionStats: un ferry no suma kilometros manejados', () => {
  const s = createSessionStats();
  s.push({ ts: 1, game: 'ets2', odometerKm: 1000, speedKmh: 0 });
  s.push({ ts: 2, game: 'ets2', odometerKm: 1000.02, speedKmh: 60, speedLimitKmh: 90, gameTimeMinutes: 100 });
  // El ferry deja el camion 140 km mas alla sin que nadie haya manejado.
  s.push({ ts: 3, game: 'ets2', odometerKm: 1140, speedKmh: 0 });
  assert.ok(s.state().kmDriven < 1, String(s.state().kmDriven));
});

test('sessionStats: tiempo por encima del limite, con tolerancia', () => {
  const s = createSessionStats({ overLimitToleranceKmh: 2 });
  for (let i = 0; i < 10; i++) s.push({ ts: 100 + i, game: 'ets2', speedKmh: 91, speedLimitKmh: 90, odometerKm: 1 });
  assert.equal(s.state().overLimitSeconds, 0);  // 1 km/h de mas no es exceso
  for (let i = 10; i < 20; i++) s.push({ ts: 100 + i, game: 'ets2', speedKmh: 110, speedLimitKmh: 90, odometerKm: 1 });
  assert.ok(Math.abs(s.state().overLimitSeconds - 10) < 1.5, String(s.state().overLimitSeconds));
  assert.ok(s.state().topSpeedKmh === 110);
});

test('sessionStats: peajes, multas y entregas se cuentan una vez por evento', () => {
  const s = createSessionStats();
  const base = { ts: 0, game: 'ets2', speedKmh: 0, odometerKm: 1 };
  // El flag del SDK queda en true varios ticks: no son tres peajes.
  for (let i = 1; i <= 3; i++) s.push({ ...base, ts: i, event: { tollgate: true, tollgatePayAmount: 12 } });
  s.push({ ...base, ts: 4, event: {} });
  s.push({ ...base, ts: 5, event: { tollgate: true, tollgatePayAmount: 12 } });
  s.push({ ...base, ts: 6, event: { fined: true, fineAmount: 300 } });
  s.push({ ...base, ts: 7, event: { jobDelivered: true, jobDeliveredRevenue: 5000, jobSrc: 'Berlin', jobDst: 'Praga' } });
  const st = s.state();
  assert.equal(st.tolls.count, 2);
  assert.equal(st.tolls.amount, 24);
  assert.equal(st.fines.count, 1);
  assert.equal(st.jobs.amount, 5000);
  assert.equal(st.netProfit, 5000 - 300 - 24);
});

test('sessionStats: cambiar de juego empieza una sesion nueva', () => {
  const s = createSessionStats();
  s.push({ ts: 1, game: 'ets2', speedKmh: 0, odometerKm: 1, event: { fined: true, fineAmount: 500 } });
  assert.equal(s.state().fines.amount, 500);
  s.push({ ts: 2, game: 'ats', speedKmh: 0, odometerKm: 1 });
  assert.equal(s.state().fines.amount, 0);
  assert.equal(s.state().game, 'ats');
});

test('sessionStats: una reconexion larga no regala kilometros', () => {
  const s = createSessionStats({ maxGapSeconds: 10 });
  s.push({ ts: 1, game: 'ets2', odometerKm: 1000, speedKmh: 80, speedLimitKmh: 90 });
  // Media hora sin datos y 40 km mas en el odometro: no se vieron manejar.
  s.push({ ts: 1800, game: 'ets2', odometerKm: 1040, speedKmh: 80, speedLimitKmh: 90 });
  assert.ok(s.state().kmDriven < 1, String(s.state().kmDriven));
  // Y el tiempo al volante suma como mucho el hueco maximo, no media hora.
  assert.ok(s.state().wheelSeconds <= 10, String(s.state().wheelSeconds));
});

test('demo: los kilometros, el reloj del juego y el consumo cierran entre si', () => {
  // El bug que encontro el panel: el odometro avanzaba a un ritmo, el
  // reloj del juego a otro y el combustible a un tercero. Nada los cruzaba,
  // asi que la demo mostraba 166 l/100km y 29 km/h de promedio.
  const demo = createDemoTelemetry({ totalKm: 5000 });
  const stats = createSessionStats();
  let t = 1000;
  for (let i = 0; i < 2000; i++) {
    const data = demo.next();
    data.ts = t; t += 0.25;
    stats.push(data);
  }
  const st = stats.state();
  // La velocidad promedio tiene que dar la del velocimetro (~94 km/h)...
  assert.ok(Math.abs(st.avgSpeedKmh - 94) < 3, 'promedio: ' + st.avgSpeedKmh);
  // ...y el consumo, el configurado.
  assert.ok(Math.abs(st.fuelPer100Km - 32) < 1, 'consumo: ' + st.fuelPer100Km);
});

test('demo: va al ritmo del juego (un tick de 250 ms son 6,5 m de mapa a 94 km/h)', () => {
  // A 6x el camion volaba en modo navegacion. 26 m/s * 0,25 s = 6,5 m del
  // juego = 0,13 km a la escala 1:20.
  const demo = createDemoTelemetry({ totalKm: 1000 });
  for (let i = 0; i < 100; i++) demo.next();
  assert.ok(Math.abs(demo.progress() * 1000 - 13) < 0.5, String(demo.progress() * 1000));
});

test('demo: puede arrancar mas adelante (para grabar videos)', () => {
  const demo = createDemoTelemetry({ totalKm: 1000, startKm: 60 });
  demo.next();
  assert.ok(Math.abs(demo.progress() * 1000 - 60.13) < 0.05, String(demo.progress() * 1000));
  assert.ok(createDemoTelemetry({ totalKm: 100, startKm: 250 }).progress() < 1);
});

// Tamano de los elementos acomodados a mano (pedido de usuarios: poder
// agrandar la velocidad y las indicaciones, no solo moverlas).
test('tamano acomodado: sigue a la manija, con topes y sin salirse del mapa', () => {
  const base = { startScale: 1, startWidth: 100, startHeight: 50, maxWidth: 1000, maxHeight: 1000, snap: false };
  // arrastrar 50 px a la derecha en un panel de 100 px lo agranda a 1,5
  assert.equal(layoutScaleFor({ ...base, dx: 50, dy: 0 }), 1.5);
  // para abajo tambien agranda: 25 px en un alto de 50 es la misma proporcion
  assert.equal(layoutScaleFor({ ...base, dx: 0, dy: 25 }), 1.5);
  // parte de la escala que ya tenia: 2 x (80/100) = 1,6
  assert.equal(layoutScaleFor({ ...base, startScale: 2, startWidth: 100, dx: -20, dy: -10 }), 1.6);
  // topes
  assert.equal(layoutScaleFor({ ...base, dx: -95, dy: -45 }), LAYOUT_SCALE_MIN);
  assert.equal(layoutScaleFor({ ...base, dx: 900, dy: 0 }), LAYOUT_SCALE_MAX);
  // no mas grande de lo que entra hasta el borde: 130 px de lugar para 100
  assert.equal(layoutScaleFor({ ...base, dx: 500, dy: 0, maxWidth: 130 }), 1.3);
  assert.equal(layoutScaleFor({ ...base, dx: 500, dy: 0, maxHeight: 60 }), 1.2);
  // con grilla, de a 5 %
  assert.equal(layoutScaleFor({ ...base, dx: 33, dy: 0, snap: true }), 1.35);
  // medidas rotas no rompen nada: se queda como estaba
  assert.equal(layoutScaleFor({ ...base, startWidth: 0, dx: 50, dy: 0 }), 1);
  assert.equal(layoutScaleFor({ ...base, startScale: 1.4, startHeight: NaN, dx: 50, dy: 0 }), 1.4);
});

// Con ruta, las autopistas pierden el naranja (setRouteData en app.js).
test('routeHasLine: solo cuenta una linea que se puede dibujar', () => {
  const linea = (coords) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords } });
  const multi = (parts) => ({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: parts } });
  assert.equal(routeHasLine(linea([])), false);            // emptyLineString()
  assert.equal(routeHasLine(linea([[1, 2]])), false);      // un punto no es una ruta
  assert.equal(routeHasLine(linea([[1, 2], [3, 4]])), true);
  assert.equal(routeHasLine(multi([])), false);
  assert.equal(routeHasLine(multi([[[1, 2]], []])), false);
  assert.equal(routeHasLine(multi([[[1, 2]], [[3, 4], [5, 6]]])), true); // tramo por tierra despues de un ferry
  assert.equal(routeHasLine(null), false);
  assert.equal(routeHasLine({ type: 'Feature', geometry: null }), false);
});

// Dibujo de la ruta: ganchos y escalones donde las dos manos de una
// autopista se separan (I-15, salida 257 a Spanish Fork, ATS, 29-09-2026).
// Puntos reales del grafo de ATS (metros del juego).
const I15_SPANISH_FORK = [[-67297.1, -11792.7], [-67338.2, -11750.3], [-67330.5, -11737.4], [-67357.8, -11705.5], [-67381.9, -11671.1], [-67403.9, -11635.0], [-67424.7, -11598.2], [-67445.6, -11561.5], [-67460.1, -11565.3], [-67486.0, -11512.1], [-67479.4, -11503.6], [-67509.6, -11452.1], [-67598.4, -11300.1], [-67610.9, -11275.3], [-67620.5, -11249.3], [-67627.7, -11222.3], [-67632.9, -11194.5]];

function giroMaximo(pts) {
  let peor = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    const b = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
    const c = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
    peor = Math.max(peor, Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI);
  }
  return peor;
}

test('ruta dibujada: el gancho del puente de la salida 257 se dibuja derecho', () => {
  const limpia = cleanRouteForDrawing(I15_SPANISH_FORK);
  // El tablero del puente (14 y 10 m al costado) no se dibuja; el nodo de
  // antes, sobre el eje, se queda
  for (const p of [[-67460.1, -11565.3], [-67486.0, -11512.1]]) {
    assert.ok(!limpia.some(q => q[0] === p[0] && q[1] === p[1]), `sigue ${p}`);
  }
  // Las puntas de la ruta no se tocan nunca
  assert.deepEqual(limpia[0], I15_SPANISH_FORK[0]);
  assert.deepEqual(limpia.at(-1), I15_SPANISH_FORK.at(-1));
  // Antes habia quiebres de casi 80 grados; limpia, ninguno pasa de 30
  assert.ok(giroMaximo(I15_SPANISH_FORK) > 75);
  assert.ok(giroMaximo(limpia) < 30, String(giroMaximo(limpia)));
});

test('ruta dibujada: un escalon se reparte en 60 m como maximo', () => {
  // Recta, escalon de 12 m al costado en 10 m, y otra recta paralela
  const pts = [[0, 0], [300, 0], [305, 12], [605, 12]];
  const limpia = taperShortSteps(pts);
  assert.equal(limpia.length, 4);
  assert.deepEqual(limpia[1], [240, 0]);          // 60 m antes, sobre su misma linea
  assert.deepEqual(limpia[2], [305, 12]);
  assert.ok(giroMaximo(limpia) < 15);
});

test('ruta dibujada: la limpieza no toca curvas, rotondas, giros ni rectas', () => {
  const arco = (cx, cy, r, a0, a1, pasos) => Array.from({ length: pasos + 1 }, (_, k) => {
    const a = a0 + (a1 - a0) * k / pasos;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  const recta = [[0, 0], [50, 0], [100, 0], [150, 0], [200, 0]];
  // Curva en S cerrada, como las de las rutas de ETS2: muchos puntos juntos
  const s = [[-60, 0], [0, 0], ...arco(0, 40, 40, -Math.PI / 2, 0, 8), ...arco(80, 40, 40, Math.PI, Math.PI / 2, 8), [140, 80]];
  // Pasar derecho por una rotonda de 20 m de radio
  const rotonda = [[-80, 0], [-20, 0], ...arco(0, 0, 20, Math.PI, 0, 12).map(([x, y]) => [x, -y]), [20, 0], [80, 0]];
  // Giro de 90 grados en un cruce
  const giro = [[0, 0], [100, 0], [110, 5], [115, 15], [115, 100]];
  for (const [nombre, pts] of [['recta', recta], ['S', s], ['rotonda', rotonda], ['giro', giro]]) {
    assert.deepEqual(cleanRouteForDrawing(pts), pts, nombre);
  }
});

test('ruta dibujada: solo se saca un desvio abrupto, de pocos tramos y que sigue derecho', () => {
  // Abrupto (en 12 m), de pocos tramos y vuelve a la misma linea: se saca
  const brusco = [[0, 0], [100, 0], [104, 11], [164, 11], [168, 0], [268, 0]];
  assert.deepEqual(dropShortExcursions(brusco), [[0, 0], [100, 0], [168, 0], [268, 0]]);
  // El mismo corrimiento pero en 40 m de subida es una curva: se queda
  const suave = [[0, 0], [100, 0], [140, 8], [180, 8], [220, 0], [320, 0]];
  assert.deepEqual(dropShortExcursions(suave), suave);
  // Abrupto pero hecho de muchos puntos (una curva con geometria): se queda
  const denso = [[0, 0], [100, 0], [104, 11], ...Array.from({ length: 12 }, (_, k) => [109 + 5 * k, 11]), [168, 0], [268, 0]];
  assert.deepEqual(dropShortExcursions(denso), denso);
  // Vuelve a la linea pero dobla: es un giro, no un desvio
  const dobla = [[0, 0], [100, 0], [104, 11], [164, 11], [168, 0], [168, -100]];
  assert.deepEqual(dropShortExcursions(dobla), dobla);
});

test('ruta dibujada: un escalon solo se reparte entre dos lineas paralelas y si es cruzado', () => {
  // Esquina de 90 grados con un chanfle corto: no es un escalon
  const esquina = [[0, 0], [100, 0], [108, 8], [108, 100]];
  assert.deepEqual(taperShortSteps(esquina), esquina);
  // Cambio de linea que ya es suave (4 m en 20 m): no hay nada que repartir
  const suave = [[0, 0], [100, 0], [120, 4], [220, 4]];
  assert.deepEqual(taperShortSteps(suave), suave);
});

// Grafo v3: la ruta se dibuja sobre la calzada de la mano por la que se va.
test('corrida de la ruta: hacia la derecha del sentido de marcha', () => {
  // Coordenadas del juego: x al este, y al sur
  const este = routeDrawShift([[0, 0, 0, 0, null, 0, 5], [100, 0, 0, 0, null, 0, 5]]);
  assert.deepEqual(este.map(p => [p[0], p[1]]), [[0, 5], [100, 5]]);          // yendo al este, la derecha es el sur
  const norte = routeDrawShift([[0, 0, 0, 0, null, 0, 5], [0, -100, 0, 0, null, 0, 5]]);
  assert.deepEqual(norte.map(p => [p[0], p[1]]), [[5, 0], [5, -100]]);        // yendo al norte, la derecha es el este
  const izquierda = routeDrawShift([[0, 0, 0, 0, null, 0, -5], [100, 0, 0, 0, null, 0, -5]]);
  assert.deepEqual(izquierda.map(p => [p[0], p[1]]), [[0, -5], [100, -5]]);   // mano izquierda (Reino Unido)
  // Sin corrida (grafo v2) no se toca nada, y lo demas del punto viaja igual
  const v2 = [[0, 0, 1, 0, 7, 2], [100, 0, 0, 1, 8, 2]];
  assert.deepEqual(routeDrawShift(v2), v2);
  assert.equal(este[0][5], 0);
});

test('corrida de la ruta: un tramo cortito en diagonal no da vuelta el lado', () => {
  // Hacia el este con un quiebre de 2 m en diagonal (un empalme): todos los
  // puntos tienen que quedar corridos hacia el sur, ninguno para otro lado
  // (dos tramos de 1,4 m seguidos: con solo los vecinos pegados, el punto
  // del medio creeria que se va en diagonal)
  const pts = [[0, 0], [50, 0], [51, 1], [52, 2], [100, 2], [150, 2]].map(([x, y]) => [x, y, 0, 0, null, 0, 5]);
  const dibujo = routeDrawShift(pts);
  dibujo.forEach((q, i) => {
    assert.ok(q[1] - pts[i][1] > 4.9, `punto ${i} corrido ${q[1] - pts[i][1]}`);
    assert.ok(Math.abs(q[0] - pts[i][0]) < 0.5, `punto ${i} se fue de costado`);
  });
});

test('corrida de la ruta: se reparte a lo largo de la arista', () => {
  const pts = [[0, 0], [25, 0], [100, 0]];
  spreadEdgeShift(pts, 0, 9.5, 0);
  assert.deepEqual(pts.map(p => p[6]), [9.5, 9.5 * 0.75, 0]);
  // El nodo de salida ya traia la corrida de la arista anterior: se respeta
  const siguiente = [[0, 0, 0, 0, null, 0, 7], [50, 0]];
  spreadEdgeShift(siguiente, 0, 9.5, 9.5);
  assert.deepEqual(siguiente.map(p => p[6]), [7, 9.5]);
  // y se pasa de a poco a la propia, sin escalon en el nodo
  const tres = [[0, 0, 0, 0, null, 0, 7], [25, 0], [100, 0]];
  spreadEdgeShift(tres, 0, 9.5, 9.5);
  assert.deepEqual(tres.map(p => p[6]), [7, 7.625, 9.5]);
});

test('corrida de la ruta: el puente de la salida 257 queda sobre la calzada y sin gancho', () => {
  // Nodos reales del grafo de ATS y corridas del v3 (diag_corrida.py):
  // autopista de 6 carriles +9,5; us_20 del eje al tablero +9,5 -> 0;
  // tablero 0; us_18 del tablero al eje 0 -> +7; autopista de 4 carriles +7.
  const nodos = [[-67330.5, -11737.4], [-67445.6, -11561.5], [-67460.1, -11565.3], [-67486.0, -11512.1], [-67479.4, -11503.6], [-67509.6, -11452.1]];
  const corridas = [[9.5, 9.5], [9.5, 0], [0, 0], [0, 7], [7, 7]];
  const pts = [[...nodos[0], 0, 0, 0]];
  corridas.forEach(([a, b], k) => { pts.push([...nodos[k + 1], 0, 0, k + 1]); spreadEdgeShift(pts, pts.length - 2, a, b); });
  const dibujo = routeDrawShift(pts);
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  // La autopista va 9,5 m corrida, sobre su calzada, no por el eje
  assert.ok(Math.abs(d(dibujo[0], nodos[0]) - 9.5) < 0.5);
  // Llegando al puente, el punto corrido ya esta a pocos metros del tablero:
  // antes, del eje al tablero habia 14 m de golpe
  assert.ok(d(nodos[1], nodos[2]) > 14);
  assert.ok(d(dibujo[1], dibujo[2]) < 16 && d(dibujo[1], nodos[2]) < 10, String(d(dibujo[1], nodos[2])));
  // El tablero se dibuja donde esta
  assert.deepEqual([dibujo[2][0], dibujo[2][1]], nodos[2]);
  assert.deepEqual([dibujo[3][0], dibujo[3][1]], nodos[3]);
});

// Logos de las empresas: la capa pide "co:<token>" y solo esas se bajan.
test('logos de empresas: solo las imagenes de la capa, con un token limpio', () => {
  const { companyIconToken, COMPANY_ICON_PREFIX } = require('./pure.js');
  assert.equal(companyIconToken(COMPANY_ICON_PREFIX + 'flv_food_str'), 'flv_food_str');
  assert.equal(companyIconToken('co:lintukai_hrv'), 'lintukai_hrv');
  // Otras imagenes que falten (POIs genericos, carteles) no son logos.
  assert.equal(companyIconToken('gas_ico'), null);
  assert.equal(companyIconToken('co:'), null);
  // Un sprite raro no se arma en la URL.
  assert.equal(companyIconToken('co:../icons/gas_ico'), null);
  assert.equal(companyIconToken('co:a?b'), null);
  assert.equal(companyIconToken(undefined), null);
});

test('logos de empresas: primero el mapa armado en la PC, despues R2', () => {
  const { companyIconUrls } = require('./pure.js');
  const r2 = 'https://maps.trucksim-dash.com/vector/company-icons';
  // Mapa de R2 o armado antes de la 1.5.32: solo R2, con su ?v=.
  assert.deepEqual(companyIconUrls('flv_food_str', null, r2, '1'), [`${r2}/flv_food_str.png?v=1`]);
  // Armado con logos: los de sus mods solo estan ahi.
  assert.deepEqual(companyIconUrls('mod_co', 'http://127.0.0.1:27765/localmap/ats/company-icons', r2, '1'),
    ['http://127.0.0.1:27765/localmap/ats/company-icons/mod_co.png', `${r2}/mod_co.png?v=1`]);
  // Modo LAN: mismo origen, ruta relativa.
  assert.equal(companyIconUrls('mod_co', '/localmap/ets2/company-icons', r2, '1')[0], '/localmap/ets2/company-icons/mod_co.png');
});

// Zoom del modo navegacion elegido en Ajustes (pedido de usuarios).
test('zoom de navegacion: valida lo guardado y respeta el rango', () => {
  assert.equal(navZoomSetting(undefined), NAV_ZOOM_DEFAULT); // nunca se toco
  assert.equal(NAV_ZOOM_DEFAULT, 10);                        // el que estaba fijo
  assert.equal(navZoomSetting(11.5), 11.5);
  assert.equal(navZoomSetting('12'), 12);                    // viene del <input type=range>
  assert.equal(navZoomSetting(11.3), 11.5);                  // de a 0,5
  assert.equal(navZoomSetting(3), NAV_ZOOM_MIN);
  assert.equal(navZoomSetting(40), NAV_ZOOM_MAX);
  assert.equal(navZoomSetting(NaN), NAV_ZOOM_DEFAULT);
  assert.equal(navZoomSetting('lejos'), NAV_ZOOM_DEFAULT);
  assert.equal(navZoomSetting(null), NAV_ZOOM_DEFAULT);
});

test('fatiga: lo manejado sobre el intervalo de 11 h, con tope que crece si un mod lo alarga', () => {
  const { createFatigue, REST_INTERVAL_MINUTES } = require('./pure.js');
  assert.equal(REST_INTERVAL_MINUTES, 660);
  const f = createFatigue();
  assert.equal(f.push(660), 0);          // recien dormido
  assert.equal(f.push(330), 50);
  assert.equal(f.push(6 * 60 + 40), 39); // el de la demo: 6 h 40 por delante
  assert.equal(f.push(1), 100);
  // Fatiga apagada o sin dato: no hay porcentaje.
  assert.equal(f.push(0), null);
  assert.equal(f.push(null), null);
  assert.equal(f.push(24 * 60), null);
  // Un mod con 14 h: el tope pasa a ser lo visto, nunca da negativo.
  const m = createFatigue();
  assert.equal(m.push(840), 0);
  assert.equal(m.push(420), 50);
});


// ---------------------------------------------------------------- voz
const giro = (dist, extra = {}) => ({ kind: 'turn', direction: 'right', distanceMeters: dist, node: [100, 200], ...extra });

test('voz: aviso anticipado y en el punto, una sola vez cada uno, por tiempo ("con anticipacion", el de antes)', () => {
  const v = createVoiceGuide({ timing: 'early' });
  // 90 km/h = 25 m/s: 800 m son 32 s, todavia nada
  assert.equal(v.maneuver(giro(800), 90), null);
  assert.equal(v.maneuver(giro(480), 90), 'soon_turn_right'); // 19 s
  assert.equal(v.maneuver(giro(400), 90), null);              // ya avisado
  assert.equal(v.maneuver(giro(140), 90), 'turn_right');      // 5,6 s
  assert.equal(v.maneuver(giro(60), 90), null);
});

test('voz: la misma distancia es otro momento a otra velocidad', () => {
  // 300 m a 90 km/h son 12 s (anticipado); a 30 km/h son 36 s (nada todavia)
  assert.equal(createVoiceGuide().maneuver(giro(300), 90), 'soon_turn_right');
  assert.equal(createVoiceGuide().maneuver(giro(300), 30), null);
});

test('voz: parado antes de doblar igual avisa (velocidad minima)', () => {
  const v = createVoiceGuide();
  assert.equal(v.maneuver(giro(25), 0), 'turn_right'); // 25 m / 5 m/s = 5 s
});

test('voz: si la maniobra aparece cerca, no hay aviso anticipado pegado al del punto', () => {
  const v = createVoiceGuide();
  assert.equal(v.maneuver(giro(220), 90), null);            // 8,8 s: entre 5 y 9, se calla
  assert.equal(v.maneuver(giro(60), 90), 'turn_right');
});

test('voz: el giro se dice cerca aunque se venga rapido (Discord, 11-10: "demasiado temprano")', () => {
  // 80 km/h = 22 m/s: antes "turn right" salia a 6 s, 133 m antes, y
  // frenando para doblar se llegaba mucho despues
  const v = createVoiceGuide();
  assert.equal(v.maneuver(giro(400), 80), 'soon_turn_right');
  assert.equal(v.maneuver(giro(130), 80), null);
  assert.equal(v.maneuver(giro(100), 80), null);            // 4,5 s, pero a 100 m
  assert.equal(v.maneuver(giro(65), 80), 'turn_right');
  // la rotonda igual: "primera salida" cerca de la entrada
  const r = createVoiceGuide();
  const rotonda = (d) => giro(d, { kind: 'roundabout', exit: 1 });
  assert.equal(r.maneuver(rotonda(100), 60), null);
  assert.equal(r.maneuver(rotonda(60), 60), 'roundabout_1');
  // una salida de autopista se toma a velocidad: sigue siendo por tiempo
  const k = createVoiceGuide();
  assert.equal(k.maneuver(giro(110, { kind: 'fork' }), 90), 'keep_right'); // 4,4 s
});

test('voz: el momento del aviso del punto se elige en Ajustes', () => {
  assert.equal(voiceTimingSetting('late'), 'late');
  assert.equal(voiceTimingSetting('cualquiera'), VOICE_TIMING_DEFAULT);
  assert.equal(voiceTimingSetting(undefined), 'normal');
  // a 50 km/h (13,9 m/s): con anticipacion a 83 m, normal a 69 m, en el giro a 35 m
  const cuando = (timing) => {
    const v = createVoiceGuide({ timing });
    for (let d = 150; d >= 0; d -= 5) if (v.maneuver(giro(d), 50) === 'turn_right') return d;
    return null;
  };
  assert.deepEqual([cuando('early'), cuando('normal'), cuando('late')], [80, 65, 35]);
  // cambiarlo con la guia andando vale para el proximo aviso
  const v = createVoiceGuide({ timing: 'early' });
  v.setTiming('late');
  assert.equal(v.maneuver(giro(60), 50), null);
  assert.equal(v.maneuver(giro(30), 50), 'turn_right');
});

test('voz: con otra calle a la derecha antes del giro, "turn right" espera a pasarla (Discord, 11-10)', () => {
  const v = createVoiceGuide();
  assert.equal(v.maneuver(giro(250, { decoyMeters: 200 }), 50), 'soon_turn_right'); // el aviso anticipado no espera
  assert.equal(v.maneuver(giro(60, { decoyMeters: 10 }), 50), null);  // la otra calle esta 10 m adelante
  assert.equal(v.maneuver(giro(45), 50), 'turn_right');                // ya pasada
  // sin aviso anticipado tampoco se dice antes de tiempo
  const w = createVoiceGuide();
  assert.equal(w.maneuver(giro(40, { decoyMeters: 15 }), 30), null);
  assert.equal(w.maneuver(giro(20, { decoyMeters: 0 }), 30), 'turn_right');
});

test('voz: bifurcacion dice "keep"; un cruce nuevo vuelve a avisar', () => {
  const v = createVoiceGuide();
  assert.equal(v.maneuver(giro(100, { kind: 'fork', direction: 'left' }), 90), 'keep_left');
  assert.equal(v.maneuver(giro(450, { node: [900, 900] }), 90), 'soon_turn_right');
  assert.equal(v.maneuver(null, 90), null);
});

test('voz: si el aviso va a otra maniobra y vuelve, no la repite (Salem, Cheyenne, 22-10)', () => {
  const v = createVoiceGuide();
  const keep = (d) => giro(d, { kind: 'fork', node: [500, 500] });
  const otro = (d) => giro(d, { node: [900, 900] });
  // Salem: el keep se dice en el punto, al pisar el nodo se ve el giro que
  // sigue y al dato siguiente vuelve el keep: no se repite
  assert.equal(v.maneuver(keep(30), 50), 'keep_right');
  assert.equal(v.maneuver(otro(340), 50), null);
  assert.equal(v.maneuver(keep(0), 50), null);
  // con el anticipado dicho, un ida y vuelta no lo repite y el del punto sale igual
  const w = createVoiceGuide();
  assert.equal(w.maneuver(giro(300, { node: [1, 1] }), 72), 'soon_turn_right'); // 15 s
  assert.equal(w.maneuver(otro(280), 72), 'soon_turn_right');
  assert.equal(w.maneuver(giro(250, { node: [1, 1] }), 72), null);
  assert.equal(w.maneuver(giro(60, { node: [1, 1] }), 72), 'turn_right');
  // pasadas RECENT_MANEUVERS_MAX maniobras se olvida: un cruce que vuelve
  // mucho despues se avisa otra vez
  const { RECENT_MANEUVERS_MAX } = require('./pure.js');
  const x = createVoiceGuide();
  assert.equal(x.maneuver(keep(30), 50), 'keep_right');
  for (let k = 0; k < RECENT_MANEUVERS_MAX; k++) x.maneuver(giro(30, { node: [k * 1000, 0] }), 50);
  assert.equal(x.maneuver(keep(30), 50), 'keep_right');
});

test('voz: el ferry y el tren, anticipado y en el punto como un giro (24-11)', () => {
  const cruce = (d, train, node = [5000, 0]) => ({ kind: 'ferry', direction: null, distanceMeters: d, node, train });
  const v = createVoiceGuide();
  // 50 km/h = 13,9 m/s
  assert.equal(v.maneuver(cruce(600, false), 50), null);               // 43 s
  assert.equal(v.maneuver(cruce(270, false), 50), 'soon_take_ferry');  // 19 s
  assert.equal(v.maneuver(cruce(200, false), 50), null);
  assert.equal(v.maneuver(cruce(60, false), 50), 'take_ferry');        // 4,3 s
  assert.equal(v.maneuver(cruce(3, false), 0), null);                  // ya dicho: esperando en el muelle
  // el tren, con su frase
  const tren = createVoiceGuide();
  assert.equal(tren.maneuver(cruce(270, true), 50), 'soon_take_train');
  assert.equal(tren.maneuver(cruce(60, true), 50), 'take_train');
  // cerca aunque se venga rapido, y con el momento elegido en Ajustes, como un giro
  const rapido = createVoiceGuide();
  assert.equal(rapido.maneuver(cruce(400, false), 80), 'soon_take_ferry');
  assert.equal(rapido.maneuver(cruce(100, false), 80), null);          // 4,5 s, pero a 100 m
  assert.equal(rapido.maneuver(cruce(65, false), 80), 'take_ferry');
  const tarde = createVoiceGuide({ timing: 'late' });
  assert.equal(tarde.maneuver(cruce(60, false), 60), null);
  assert.equal(tarde.maneuver(cruce(30, false), 60), 'take_ferry');
  // parado en el muelle, recien aparecido
  assert.equal(createVoiceGuide().maneuver(cruce(0, false), 0), 'take_ferry');
  // dos cruces seguidos (A -> B -> C): cada uno el suyo
  const dos = createVoiceGuide();
  assert.equal(dos.maneuver(cruce(10, false), 10), 'take_ferry');
  assert.equal(dos.maneuver(cruce(10, true, [8000, 0]), 10), 'take_train');
});

test('voz: sin el puerto no adivina si es ferry o tren, y lo dice si llega a tiempo (24-11)', () => {
  const cruce = (d, extra) => ({ kind: 'ferry', direction: null, distanceMeters: d, node: [5000, 0], ...extra });
  // Todavia bajando (o la app nativa, que no lee los tiles): callada
  for (const extra of [{}, { train: null }, { train: undefined }]) {
    const v = createVoiceGuide();
    for (let d = 800; d >= 0; d -= 10) assert.equal(v.maneuver(cruce(d, extra), 50), null);
  }
  // El puerto llega despues del momento del anticipado: no se dio por dicho
  const v = createVoiceGuide();
  assert.equal(v.maneuver(cruce(270), 50), null);
  assert.equal(v.maneuver(cruce(180, { train: true }), 50), 'soon_take_train'); // 13 s
  // o ya en el punto
  const w = createVoiceGuide();
  assert.equal(w.maneuver(cruce(270), 50), null);
  assert.equal(w.maneuver(cruce(50), 50), null);
  assert.equal(w.maneuver(cruce(20, { train: false }), 20), 'take_ferry');
  // y si el tipo se pierde entre medio (el mapa recargando), no se repite al volver
  assert.equal(w.maneuver(cruce(15), 10), null);
  assert.equal(w.maneuver(cruce(10, { train: false }), 10), null);
});

test('voz: lo que se puede decir tiene frase en los 8 idiomas, y audio en todos los paquetes', () => {
  const fs = require('fs'), path = require('path');
  const { voiceManeuverKey } = require('./pure.js');
  const dir = path.join(__dirname, 'voice');
  const catalogo = JSON.parse(fs.readFileSync(path.join(dir, 'voices.json'), 'utf8'));
  const maniobras = [false, true].map(train => ({ kind: 'ferry', train }));
  for (const direction of ['left', 'right']) for (const kind of ['turn', 'fork']) maniobras.push({ kind, direction });
  for (let exit = 1; exit <= 9; exit++) maniobras.push({ kind: 'roundabout', exit, direction: 'right' });
  const claves = new Set(['arrive_dest', 'arrive_pickup', 'job_new', 'fuel_low', 'rest_soon']);
  for (const m of maniobras) { claves.add(voiceManeuverKey(m)); claves.add(`soon_${voiceManeuverKey(m)}`); }
  for (const [idioma, frases] of Object.entries(catalogo.phrases)) {
    assert.deepEqual(Object.keys(frases).sort(), [...claves].sort(), idioma); // ni de menos ni de mas
    // Sin nombres ni numeros que pronunciar mal
    for (const texto of Object.values(frases)) assert.doesNotMatch(texto, /\d|\{/);
  }
  assert.deepEqual([...new Set(catalogo.voices.map(v => v.lang))].sort(), ['de', 'en', 'es', 'fr', 'pl', 'pt', 'ru', 'tr']);
  for (const voz of catalogo.voices.filter(v => !v.system)) {
    const paquete = JSON.parse(fs.readFileSync(path.join(dir, voz.file), 'utf8'));
    assert.equal(paquete.id, voz.id);
    assert.deepEqual(Object.keys(paquete.clips).sort(), [...claves].sort(), voz.file);
    for (const [k, src] of Object.entries(paquete.clips)) {
      assert.match(src, /^data:audio\/mpeg;base64,/, `${voz.file} ${k}`);
      // 48 kbps: mas de medio segundo, con su silencio del comienzo
      assert.ok(Buffer.from(src.split(',')[1], 'base64').length > 3000, `${voz.file} ${k}`);
    }
  }
});

test('voiceManeuverTick (app.js): el cruce va a la guia con el tipo de su puerto', () => {
  const app = require('fs').readFileSync(require('path').join(__dirname, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const codigo = /^function voiceManeuverTick\(turn\) \{[\s\S]*?\n\}\n/m.exec(app)[0];
  const correr = (turn, puerto) => {
    const pedidos = [], dichos = [];
    const f = new Function('voiceOn', 'ferryPortAt', 'voiceGuide', 'lastData', 'voiceHere', 'speakVoice', `${codigo}; return voiceManeuverTick;`)(
      true, (x, z) => { pedidos.push([x, z]); return puerto; }, createVoiceGuide(), { speedKmh: 20 }, () => true, (k) => dichos.push(k));
    f(turn);
    return { pedidos, dichos };
  };
  const cruce = { kind: 'ferry', direction: null, distanceMeters: 20, node: [5000, 7] };
  assert.deepEqual(correr(cruce, { name: 'Dover', train: false }), { pedidos: [[5000, 7]], dichos: ['take_ferry'] });
  assert.deepEqual(correr(cruce, { name: null, train: true }).dichos, ['take_train']); // sin nombre tambien se sabe
  assert.deepEqual(correr(cruce, null), { pedidos: [[5000, 7]], dichos: [] });
  // un giro no pregunta por el puerto
  assert.deepEqual(correr(giro(20), { name: 'Dover', train: true }), { pedidos: [], dichos: ['turn_right'] });
  assert.deepEqual(correr(null, null), { pedidos: [], dichos: [] });
});

test('voz: llegada una vez por destino, y no al tomar un trabajo ya en la empresa', () => {
  const v = createVoiceGuide();
  assert.equal(v.arrival('job1|dest', 'dest', 5, 120), null);
  assert.equal(v.arrival('job1|dest', 'dest', 0.2, 120), 'arrive_dest');
  assert.equal(v.arrival('job1|dest', 'dest', 0.1, 120), null);
  assert.equal(v.arrival('job2|pickup', 'pickup', 0.1, 0.4), null); // ruta de 400 m: ya estaba ahi
  assert.equal(v.arrival('job3|pickup', 'pickup', 0.2, 30), 'arrive_pickup');
  assert.equal(v.arrival('wp', 'waypoint', 0, 30), null);
});

test('voz: el ultimo waypoint sin trabajo es el destino (Gargamosch, Discord 18-10)', () => {
  const v = createVoiceGuide();
  // quedan otros, o hay trabajo (los waypoints son paradas en el camino): nada
  assert.equal(v.waypointReached('wp|a,b', false, 'waypoint', 30), null);
  assert.equal(v.waypointReached('job|dest', true, 'dest', 30), null);
  assert.equal(v.waypointReached('job|pickup', true, 'pickup', 30), null);
  // un viaje de 400 m: ya estaba ahi
  assert.equal(v.waypointReached('wp|corto', true, 'waypoint', 0.4), null);
  // el ultimo, sin trabajo: "llegaste", una sola vez
  assert.equal(v.waypointReached('wp|b', true, 'waypoint', 30), 'arrive_dest');
  assert.equal(v.waypointReached('wp|b', true, 'waypoint', 30), null);
});

test('voz: la elegida aunque sea de otro idioma; si no, la primera del idioma (Discord 22-10)', () => {
  const voices = [{ id: 'en-a', lang: 'en' }, { id: 'en-b', lang: 'en' }, { id: 'es-a', lang: 'es' }];
  assert.equal(pickVoice(voices, 'en', 'en-b').id, 'en-b');
  // con la app en ingles se puede elegir la voz en castellano
  assert.equal(pickVoice(voices, 'en', 'es-a').id, 'es-a');
  assert.equal(pickVoice(voices, 'en', null).id, 'en-a');
  assert.equal(pickVoice(voices, 'en', 'ya-no-existe').id, 'en-a');
  assert.equal(pickVoice(voices, 'pl', null), null);
  assert.equal(pickVoice(voices, 'pl', 'es-a').id, 'es-a');
  assert.equal(pickVoice(null, 'en', null), null);
});

test('voz: en Ajustes estan todas, primero las del idioma de la app y las otras con su idioma', () => {
  const { voiceChoices } = require('./pure.js');
  const voices = [{ id: 'en-k', lang: 'en', label: 'Kristin' }, { id: 'en-j', lang: 'en', label: 'Joe' },
    { id: 'de-t', lang: 'de', label: 'Thorsten' }, { id: 'tr-s', lang: 'tr', system: true }];
  const nombre = (l) => ({ en: 'English', de: 'Deutsch', tr: 'Türkçe' })[l];
  assert.deepEqual(voiceChoices(voices, 'de', nombre, 'System voice'), [
    { id: 'de-t', label: 'Thorsten' }, { id: 'en-k', label: 'Kristin · English' },
    { id: 'en-j', label: 'Joe · English' }, { id: 'tr-s', label: 'System voice · Türkçe' }]);
  assert.deepEqual(voiceChoices(voices, 'en', nombre, 'System voice').map(o => o.id), ['en-k', 'en-j', 'de-t', 'tr-s']);
  assert.deepEqual(voiceChoices(null, 'en', nombre, 'x'), []);
});


test('fuera del mapa: la caja sale de las ciudades con margen; sin caja, adentro', () => {
  const ciudades = [{ X: -90000, Y: -120000 }, { X: 77000, Y: 85000 }, { X: 0, Y: 0 }];
  const b = mapBoundsFromCities(ciudades);
  assert.ok(insideMapBounds(b, -9800, 47600));            // Pescara
  assert.ok(insideMapBounds(b, -100000, 0));              // pasado la ultima ciudad, dentro del margen
  assert.ok(!insideMapBounds(b, -659907, 131729));        // el mod de Sudamerica, en el Atlantico
  assert.ok(insideMapBounds(null, -659907, 131729));      // sin ciudades cargadas no se esconde a nadie
  assert.equal(mapBoundsFromCities([{ X: 1, Y: 1 }]), null);
  assert.equal(mapBoundsFromCities(null), null);
});

test('DLC: un tramo de un DLC destildado no se usa, el de frontera pide los dos', () => {
  const { dlcBlockedGuards, dlcGameOf, normalizeDlcOff } = require('./pure.js');
  const todo = dlcBlockedGuards('ats', []);
  assert.equal(todo[0], 0);            // base
  assert.equal(todo[1], 0);            // Nevada viene con el juego
  assert.equal(todo[13], 0);           // Colorado
  assert.equal(todo[53], 0);           // South Dakota ya salio
  const sinCo = dlcBlockedGuards('ats', ['co']);
  assert.equal(sinCo[13], 1);          // Colorado
  assert.equal(sinCo[17], 1);          // Wyoming + Colorado: pide los dos
  assert.equal(sinCo[16], 0);          // Wyoming solo
  assert.equal(sinCo[0], 0);
});

test('DLC: lo que no esta en la tabla o no se publico no se usa nunca', () => {
  const { dlcBlockedGuards } = require('./pure.js');
  const ats = dlcBlockedGuards('ats', []);
  assert.equal(ats[58], 1);            // Illinois con un estado que no salio
  assert.equal(ats[59], 1);
  assert.equal(ats[63], 1);            // fuera de rango (65 recortado)
  const ets2 = dlcBlockedGuards('ets2', []);
  assert.equal(ets2[13], 1);           // Heart of Russia
  assert.equal(ets2[14], 1);
  assert.equal(ets2[26], 1);           // no esta en la tabla
  assert.equal(ets2[27], 0);           // el ferry de Alesund a Islandia (1.62.2)
  assert.equal(ets2[23], 0);           // Nordic Horizons
  assert.equal(dlcBlockedGuards('ets2', ['nordic', 'north'])[25], 1);
});

test('DLC: juego de la variante y ajustes guardados limpios', () => {
  const { dlcGameOf, normalizeDlcOff } = require('./pure.js');
  assert.equal(dlcGameOf('ats_c2c_promods'), 'ats');
  assert.equal(dlcGameOf('ets2_promods_eugu'), 'ets2');
  assert.equal(dlcGameOf(null), 'ets2');
  // El mapa armado en la PC es del juego que dice despues de 'local_'
  assert.equal(dlcGameOf('local_ats'), 'ats');
  assert.equal(dlcGameOf('local_ets2'), 'ets2');
  assert.deepEqual(normalizeDlcOff({ ats: ['co', 'co', 'xx', 'nv'], ets2: 'iberia' }), { ats: ['co'], ets2: [] });
  assert.deepEqual(normalizeDlcOff(undefined), { ats: [], ets2: [] });
});

test('version del juego: la 1.61 cambia solo el mapa base, si esta publicada', () => {
  const { gameVersionSetting, gameVersionVariant, dlcGameOf } = require('./pure.js');
  const publicadas = { ats: '20261103', ats_161: '20261103', ats_c2c: '20261101', ets2: '20261105', ets2_161: '20261105', ets2_promods: '20261022' };
  assert.equal(gameVersionVariant('ats', { ats: '1.61' }, publicadas), 'ats_161');
  assert.equal(gameVersionVariant('ats', { ats: 'latest' }, publicadas), 'ats');
  assert.equal(gameVersionVariant('ets2', { ets2: '1.61' }, publicadas), 'ets2_161');
  assert.equal(gameVersionVariant('ets2', { ets2: 'latest' }, publicadas), 'ets2');
  // Cada juego con lo suyo: elegir la 1.61 en uno no mueve al otro
  assert.equal(gameVersionVariant('ets2', { ats: '1.61', ets2: 'latest' }, publicadas), 'ets2');
  assert.equal(gameVersionVariant('ats', { ats: 'latest', ets2: '1.61' }, publicadas), 'ats');
  // Los mods siguen en su variante (armada sobre la version de su mod), y el
  // mapa armado en la PC es el del juego instalado
  const las161 = { ats: '1.61', ets2: '1.61' };
  assert.equal(gameVersionVariant('ats_c2c', las161, publicadas), 'ats_c2c');
  assert.equal(gameVersionVariant('local_ats', las161, publicadas), 'local_ats');
  assert.equal(gameVersionVariant('ets2_promods', las161, publicadas), 'ets2_promods');
  assert.equal(gameVersionVariant('local_ets2', las161, publicadas), 'local_ets2');
  // Sin el mapa de la 1.61 publicado, el de ahora
  assert.equal(gameVersionVariant('ats', las161, { ats: '20261103' }), 'ats');
  assert.equal(gameVersionVariant('ets2', las161, { ets2: '20261105' }), 'ets2');
  // Lo guardado que no es una version conocida es "la de ahora"
  assert.equal(gameVersionSetting('ats', undefined), 'latest');
  assert.equal(gameVersionSetting('ets2', undefined), 'latest');
  assert.equal(gameVersionSetting('ets2', '1.60'), 'latest');
  assert.equal(gameVersionSetting('ats', '__proto__'), 'latest');
  assert.equal(gameVersionSetting('__proto__', '1.61'), 'latest');
  assert.equal(gameVersionSetting('ets2', '1.61'), '1.61');
  assert.equal(gameVersionVariant('ats', { ats: '__proto__' }, publicadas), 'ats');
  assert.equal(gameVersionVariant('__proto__', las161, publicadas), '__proto__');
  assert.equal(gameVersionVariant('ats', undefined, publicadas), 'ats');
  assert.equal(dlcGameOf('ats_161'), 'ats');
  assert.equal(dlcGameOf('ets2_161'), 'ets2');
});

test('version del juego: el mapa en vivo y el convoy juntan la 1.61 con la de ahora', () => {
  const { sharedMapVariant } = require('./pure.js');
  assert.equal(sharedMapVariant('ats_161'), 'ats');
  assert.equal(sharedMapVariant('ats'), 'ats');
  assert.equal(sharedMapVariant('ats_c2c'), 'ats_c2c');
  assert.equal(sharedMapVariant('ets2_161'), 'ets2');
  assert.equal(sharedMapVariant('ets2'), 'ets2');
  assert.equal(sharedMapVariant('ets2_promods'), 'ets2_promods');
  assert.equal(sharedMapVariant(null), null);
});

test('version del juego: la etiqueta lleva mayor y menor', () => {
  const { gameVersionTag } = require('./pure.js');
  assert.equal(gameVersionTag('1.62.1.1'), '(1.62)');
  assert.equal(gameVersionTag(undefined), '');
  assert.equal(gameVersionTag('x'), '');
});

test('DLC: automatico usa lo que encontro el cliente; sin datos, todos; manual, lo elegido', () => {
  const { effectiveDlcOff, DLC_LIST } = require('./pure.js');
  const todosAts = DLC_LIST.ats.map(d => d[0]);
  const sinCoNiSd = todosAts.filter(id => id !== 'co' && id !== 'sd');
  assert.deepEqual(effectiveDlcOff('ats', true, { ats: sinCoNiSd.concat(['nv', 'az']) }, ['tx']), ['co', 'sd']);
  assert.deepEqual(effectiveDlcOff('ats', true, null, ['tx']), []);              // cliente viejo
  assert.deepEqual(effectiveDlcOff('ets2', true, { ats: todosAts }, ['it']), []); // ETS2 sin datos
  assert.deepEqual(effectiveDlcOff('ats', false, { ats: [] }, ['tx']), ['tx']);   // manual
  assert.equal(effectiveDlcOff('ets2', true, { ets2: [] }).length, DLC_LIST.ets2.length);
});

test('facilityCodesFor: en camion sin los surtidores de auto, en auto sin el descanso de camiones', () => {
  const { facilityCodesFor } = require('./pure.js');
  assert.deepEqual(facilityCodesFor('g', false), ['g']);
  assert.deepEqual(facilityCodesFor('g', true), ['g', 'f']);
  assert.deepEqual(facilityCodesFor('p', false), ['p']);
  assert.deepEqual(facilityCodesFor('p', true), ['c']);
  assert.deepEqual(facilityCodesFor('s', true), ['s']);
  assert.deepEqual(facilityCodesFor('a', false), ['a']);
});

test('isDrivingCar: auto por la marca, y por el trabajo con auto si el cliente es viejo', () => {
  const { isDrivingCar } = require('./pure.js');
  assert.equal(isDrivingCar({ game: 'ats', truckBrandId: 'ford' }), true);
  assert.equal(isDrivingCar({ game: 'ats', truckBrandId: 'kenworth', onJob: true, cargo: 'Ford Bronco', cargoMassKg: 0 }), false);
  assert.equal(isDrivingCar({ game: 'ets2', truckBrandId: 'ford' }), false);
  // Cliente sin truckBrandId: trabajo con auto (carga con nombre, sin peso)
  assert.equal(isDrivingCar({ game: 'ats', onJob: true, cargo: 'Crown Victoria', cargoMassKg: 0 }), true);
  assert.equal(isDrivingCar({ game: 'ats', onJob: true, cargo: 'Gravel', cargoMassKg: 21000 }), false);
  assert.equal(isDrivingCar({ game: 'ats', onJob: false }), false);
  assert.equal(isDrivingCar(null), false);
});

test('projectAheadOnRoute: un hueco entre lecturas no congela la ruta, el puente sigue sin ganar', () => {
  const { projectAheadOnRoute } = require('./pure.js');
  // Ruta recta hacia el este, un punto cada 50 m durante 5 km.
  const recta = [];
  for (let x = 0; x <= 5000; x += 50) recta.push([x, 0]);
  // Tick normal: 30 m mas adelante.
  let r = projectAheadOnRoute(recta, 30, 2, 400);
  assert.equal(r.idx, 0);
  assert.ok(r.dist < 3);
  // Hueco de un minuto (pestana frenada): 1,82 km mas adelante. Con la
  // ventana fija de 400 m el mas cercano quedaba a 1,4 km y no se recortaba.
  r = projectAheadOnRoute(recta, 1820, 3, 400);
  assert.equal(r.idx, 36);
  assert.ok(r.dist < 4, String(r.dist));
  // Puente: la ruta sigue 400 m al este, da la vuelta por un lazo y cruza
  // por debajo del camion 800 m despues. Recien arrancado, tiene que caer
  // al principio de la ruta y no en el cruce.
  const lazo = [[0, 0], [200, 0], [400, 0], [400, 200], [200, 200], [10, 200], [10, 100], [10, 8], [10, -200]];
  r = projectAheadOnRoute(lazo, 12, 6, 400);
  assert.equal(r.idx, 0);
  assert.equal(projectAheadOnRoute([[0, 0]], 0, 0), null);
});

test('projectAheadOnRoute: en una ida y vuelta por el mismo camino no pasa a la vuelta antes de llegar al fondo', () => {
  const { projectAheadOnRoute } = require('./pure.js');
  // Calle sin salida de 600 m al oeste, con curvas y puntos desparejos como
  // los del grafo; la vuelta son los mismos puntos al reves. Hasta el 16-10
  // el empate lo decidia la coma flotante y 1 de cada 50 lecturas caia en la
  // vuelta: la ruta perdia lo de adelante (ATS + C2C).
  const ida = [];
  for (let x = 0; x > -600; x -= 17.3) ida.push([x, Math.sin(x / 90) * 30]);
  ida.push([-600, Math.sin(-600 / 90) * 30]);
  const ruta = [...ida, ...ida.slice(0, -1).reverse(), [300, 0]];
  const finIda = ida.length - 1; // los tramos de la ida son 0 .. finIda - 1
  let lecturas = 0;
  for (let k = 0; k < finIda; k++) {
    const [ax, az] = ida[k], [bx, bz] = ida[k + 1];
    const L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (const f of [0, 0.3, 0.71]) {
      for (const lado of [-4, -2.5, 0, 1.3, 2.5, 4]) {
        // como la app: la ruta ya recortada hasta el tramo del camion
        const r = projectAheadOnRoute(ruta.slice(k), ax + (bx - ax) * f + nx * lado, az + (bz - az) * f + nz * lado, 400);
        assert.ok(r.idx + k < finIda, `tramo ${k} f ${f} lado ${lado}: cayo en el ${r.idx + k} (la vuelta)`);
        lecturas++;
      }
    }
  }
  assert.ok(lecturas > 500);
  // Ya dio la vuelta (antes del fondo, donde pudo): la vuelta gana enseguida.
  const desde = ruta.slice(20); // recortada en la ida, a unos 350 m
  const r = projectAheadOnRoute(desde, ida[12][0], ida[12][1] - 3, 400);
  assert.ok(r.idx + 20 >= finIda, String(r.idx + 20));
  assert.ok(r.dist < 4);
  // Y un tramo de mas adelante que pasa mas cerca por mas de 1 m sigue ganando:
  // el camion a 4 m del primero y encima del que baja por x = 20.
  const cruce = [[0, 0], [100, 0], [100, 50], [20, 50], [20, 1.5], [20, -100]];
  assert.equal(projectAheadOnRoute(cruce, 20, 4, 400).idx, 3);
});

test('projectAheadOnRoute: en el cruce de un lazo corto, el rumbo dice que todavia no se recorrio (#78)', () => {
  const { projectAheadOnRoute } = require('./pure.js');
  // Al oeste por z = 0, lazo de 360 m, y la salida cruza la primera pasada
  // hacia el sur por x = 0. El camion va al oeste, 6 m al costado, y ya casi
  // encima del cruce: el tramo de despues queda mas cerca.
  const lazo = [[80, 0], [-60, 0], [-60, -90], [0, -90], [0, 100]];
  assert.equal(projectAheadOnRoute(lazo, 2, 6, 400, 270).idx, 0);
  assert.equal(projectAheadOnRoute(lazo, 2, 6, 400, 257).idx, 0);
  assert.equal(projectAheadOnRoute(lazo, 2, 6, 400, -90).idx, 0); // el rumbo puede venir negativo
  assert.deepEqual(Object.keys(projectAheadOnRoute(lazo, 2, 6, 400, 270)), ['idx', 'point', 'dist']);
  // ya recorrido el lazo va al sur: gana la salida
  assert.equal(projectAheadOnRoute(lazo, 2, 6, 400, 180).idx, 3);
  // sin rumbo, como siempre
  assert.equal(projectAheadOnRoute(lazo, 2, 6, 400).idx, 3);
  // el de antes tiene que estar en el ancho de la calle: a 40 m ya no es ese
  assert.equal(projectAheadOnRoute(lazo, 2, 40, 400, 270).idx, 3);
  // una esquina no es un cruce: a metros de haber doblado, con el rumbo viejo
  const esquina = [[80, 0], [0, 0], [0, 100]];
  assert.equal(projectAheadOnRoute(esquina, 0, 10, 400, 270).idx, 1);
});

test('createRoadFit y roadFitMatches: ProMods en TruckersMP se ve por donde anda el camion (#82, #83)', () => {
  const { createRoadFit, roadFitMatches, roadFitVariant, graphRoadDistances } = require('./pure.js');
  const manejar = (fit, off, n, kmh = 80, desde = 0) => {
    let avisos = 0;
    for (let i = 0; i < n; i++) if (fit.push(desde + i * 100, 0, kmh, () => off(i))) avisos++;
    return avisos;
  };
  assert.equal(manejar(createRoadFit(), () => 5, 40), 0);
  assert.equal(manejar(createRoadFit(), () => 200, 5), 0);
  assert.equal(manejar(createRoadFit(), () => 200, 6), 1);
  assert.equal(manejar(createRoadFit(), () => 200, 20, 10), 0); // un predio, despacio
  assert.equal(manejar(createRoadFit(), i => (i % 12 < 5 ? 200 : 5), 60), 0); // un atajo suelto
  // parado o entre dos puntos no se vuelve a medir
  const quieto = createRoadFit();
  let medidas = 0;
  for (let i = 0; i < 50; i++) quieto.push(i, 0, 80, () => { medidas++; return 200; });
  assert.equal(medidas, 1);
  // un ferry corta la cuenta
  const ferry = createRoadFit();
  manejar(ferry, () => 200, 5);
  assert.equal(manejar(ferry, () => 200, 5, 80, 90000), 0);
  assert.equal(ferry.points().length, 5);

  assert.equal(roadFitMatches([3, 8, 12, 24, 90]), true);
  assert.equal(roadFitMatches([3, 8, 12, 60, 90]), false);
  assert.equal(roadFitMatches([]), false);

  const pub = { ets2_promods: '1' };
  assert.equal(roadFitVariant('ets2', { truckersmp: true }, pub), 'ets2_promods');
  assert.equal(roadFitVariant('ets2', { truckersmp: true, promods: true }, pub), null);
  assert.equal(roadFitVariant('ets2', { truckersmp: false }, pub), null);
  assert.equal(roadFitVariant('ats', { truckersmp: true }, pub), null);
  assert.equal(roadFitVariant('ets2', { truckersmp: true }, {}), null);

  // una calle con un punto del medio y un ferry por encima de los puntos
  const d = {
    ne: 2, nodes: [0, 0, 200, 0, 0, 50, 200, 50], edgeA: [0, 2], edgeB: [1, 3], edgeF: [0, 1],
    midOff: [0, 1, 1], midXY: [100, 20],
  };
  const [a, b, c] = graphRoadDistances(d, [[100, 30], [0, 50], [200, 7]]);
  assert.ok(Math.abs(a - 10 * Math.cos(Math.atan(0.2))) < 0.1 || Math.abs(a - 10) < 0.1, String(a));
  assert.ok(b > 40, 'el ferry no es una calle');
  assert.ok(c < 7.1, String(c));
});

test('waypointReached: por la ruta hasta el icono o el nodo de su tramo, en linea recta solo sin ruta', () => {
  const { waypointReached, WAYPOINT_ROUTE_END_M, WAYPOINT_STOPPED_M, WAYPOINT_SNAP_M } = require('./pure.js');
  const desde = (x, z, leg, resto) => [[x, z, 0, 0, null, leg], ...resto];
  // Tramo 0 por z = 0 hasta el nodo del waypoint en (1000, 0); el 1 sigue derecho.
  const ruta = [[0, 0, 0, 0, null, 0], [500, 0, 0, 0, 1, 0], [1000, 0, 0, 0, 2, 0], [1100, 0, 0, 0, null, 1], [2000, 0, 0, 0, 3, 1]];
  const resto = (x) => ruta.filter(p => p[0] > x);
  const legDe = (x) => (x < 1000 ? 0 : 1);
  const en = (x, wp, o) => waypointReached(x, 0, wp, desde(x, 0, legDe(x), resto(x)), o);
  // Sin ruta: en linea recta, como siempre.
  assert.equal(waypointReached(900, -280, [1000, -300], null), true);
  assert.equal(waypointReached(900, 0, [1000, -300], null), false);
  // Con ruta, la linea recta no: a 150 m del mundo (3 km del juego a 1:20) el
  // waypoint se iba casi 2 millas antes del icono (Discord, Gargamosch, 18-10).
  assert.equal(en(860, [1000, 5]), false);
  assert.equal(en(1000 - WAYPOINT_ROUTE_END_M + 2, [1000, 5]), true);
  assert.equal(en(1050, [1000, 5]), true);
  // El icono despues del nodo (el nodo mas cercano al toque quedo antes):
  // llega al pasar por el icono, no en el nodo.
  assert.equal(en(995, [1060, 5]), false);
  assert.equal(en(1030, [1060, 5]), false);
  assert.equal(en(1055, [1060, 5]), true);
  // ... pero salirse de la ruta pasado el nodo es llegar: la ruta nueva
  // mandaria a volver al nodo.
  assert.equal(waypointReached(1030, 80, [1060, 5], desde(1030, 0, 1, resto(1030))), true);
  // El icono antes del nodo, en una arista larga: llega en el icono.
  assert.equal(en(700, [840, 10]), false);
  assert.equal(en(835, [840, 10]), true);
  // Toque lejos del camino (en el celular, con el mapa alejado): llega en el
  // nodo; antes quedaba puesto y la ruta mandaba a volver (16-10).
  const lejos = [1000, -300];
  assert.ok(300 > WAYPOINT_SNAP_M);
  assert.equal(en(800, lejos), false);
  assert.equal(en(995, lejos), true);
  assert.equal(en(1010, lejos), true);
  // Parado un poco antes del nodo (estacionado) tambien es llegar; andando no.
  assert.equal(en(1000 - WAYPOINT_STOPPED_M + 5, lejos, { speedKmh: 0 }), true);
  assert.equal(en(1000 - WAYPOINT_STOPPED_M + 5, lejos, { speedKmh: 60 }), false);
  // La ruta da la vuelta en el nodo (el destino queda atras) y el camion siguio
  // derecho: el recorte lo deja clavado en el nodo, cuenta como llegado.
  const vuelta = [[1000, 0, 0, 0, 2, 0], [500, 0, 0, 0, 1, 1], [0, 0, 0, 0, 0, 1]];
  assert.equal(waypointReached(1040, 0, lejos, desde(1000, 0, 0, vuelta)), true);
  // Una rampa que corre a 25 m de la autopista, con el icono sobre ella (la
  // salida 115 de Gargamosch): cerca en linea recta, a 325 m por la ruta.
  const rampa = [[1200, 25, 0, 0, 7, 0], [1200, 0, 0, 0, 8, 0], [1000, 0, 0, 0, 9, 0], [1000, -500, 0, 0, 10, 1]];
  assert.equal(waypointReached(1000, 25, [1100, 0], desde(1000, 25, 0, rampa)), false);
  assert.equal(waypointReached(1105, 0, [1100, 0], desde(1105, 0, 0, rampa.slice(2))), true);
  // Sin datos que sirvan
  assert.equal(waypointReached(NaN, 0, lejos, ruta), false);
  assert.equal(waypointReached(0, 0, null, ruta), false);
  assert.equal(waypointReached(0, 0, lejos, [[0, 0, 0, 0, null, 2]]), false);
});

test('storedWaypoints: vuelven los de la variante, vigentes y con forma de waypoint', () => {
  const { storedWaypoints } = require('./pure.js');
  const now = 1_000_000_000_000;
  const stored = {
    ats: { at: now - 3600 * 1000, list: [{ pos: [10, 20], inGame: true, label: 'Fuel' }, { pos: [1, 'x'] }, null, { pos: [30, 40] }] },
    ets2: { at: now - 13 * 3600 * 1000, list: [{ pos: [5, 5] }] },
  };
  assert.deepEqual(storedWaypoints(stored, 'ats', now), [
    { pos: [10, 20], inGame: true, label: 'Fuel' },
    { pos: [30, 40], inGame: false, label: null },
  ]);
  // mas de 12 h sin tocarlos: vencidos
  assert.deepEqual(storedWaypoints(stored, 'ets2', now), []);
  // otra variante, nada guardado o basura
  assert.deepEqual(storedWaypoints(stored, 'ats_c2c', now), []);
  assert.deepEqual(storedWaypoints(null, 'ats', now), []);
  assert.deepEqual(storedWaypoints({ ats: { at: 'ayer', list: [] } }, 'ats', now), []);
  // tope de cantidad
  const muchos = { ats: { at: now, list: Array.from({ length: 20 }, (_, k) => ({ pos: [k, k] })) } };
  assert.equal(storedWaypoints(muchos, 'ats', now, undefined, 9).length, 9);
});

test('routePlanOffers: al conectar se ofrece lo vigente con su rev, no lo que espera mandarse', () => {
  const { routePlanOffers } = require('./pure.js');
  const now = 1_000_000_000_000;
  const stored = {
    ats: { at: now - 1000, rev: 999, list: [{ pos: [10, 20], inGame: true, label: 'Fuel', kind: 'g' }] },
    ets2: { at: now - 13 * 3600 * 1000, rev: 5, list: [{ pos: [5, 5] }] }, // vencido
    ats_c2c: { at: now, list: [{ pos: [1, 2] }], pending: true }, // va como cambio
    ats_promods: { at: now, rev: 7, list: [] }, // los saco todos: tambien cuenta
    ets2_promods: { at: now, list: [] }, // vacio y nunca sincronizado: nada
  };
  assert.deepEqual(routePlanOffers(stored, now), {
    ats: { list: [{ pos: [10, 20], inGame: true, label: 'Fuel', kind: 'g' }], rev: 999 },
    ats_promods: { list: [], rev: 7 },
  });
  assert.deepEqual(routePlanOffers(null, now), {});
});

test('routePlanAction: se aplica lo mas nuevo de otro, y el cambio propio vuelve como respuesta', () => {
  const { routePlanAction, samePlanList } = require('./pure.js');
  const msg = (rev, nonce) => ({ type: 'route_plan', variant: 'ats', list: [], rev, nonce });
  assert.equal(routePlanAction(msg(10), { rev: 5 }, null), 'apply');
  assert.equal(routePlanAction(msg(10), null, null), 'apply');
  assert.equal(routePlanAction(msg(5), { rev: 5 }, null), null); // ya lo teniamos
  assert.equal(routePlanAction(msg(4), { rev: 5 }, null), null);
  // Con un cambio propio en camino: solo cuenta su respuesta
  assert.equal(routePlanAction(msg(11, 'n1'), { rev: 5 }, 'n1'), 'ack');
  assert.equal(routePlanAction(msg(12, 'otro'), { rev: 5 }, 'n1'), null);
  assert.equal(routePlanAction(msg(12), { rev: 5 }, 'n1'), null);
  assert.equal(routePlanAction({ rev: 'x', list: [] }, null, null), null);
  const a = [{ pos: [1, 2], inGame: true, label: 'A', kind: 'g' }];
  assert.equal(samePlanList(a, [{ pos: [1, 2], inGame: true, label: 'A', kind: 'g', marker: {} }]), true);
  assert.equal(samePlanList(a, [{ pos: [1, 2], inGame: true, label: 'B', kind: 'g' }]), false);
  assert.equal(samePlanList([], null), true);
});

test('syncAction y routePrefsOf: los ajustes de ruta de la sesion', () => {
  const { syncAction, routePrefsOf, sameRoutePrefs } = require('./pure.js');
  assert.equal(syncAction(10, undefined, 5, null), 'apply');
  assert.equal(syncAction(5, undefined, 5, null), null);
  assert.equal(syncAction(11, 'n1', 5, 'n1'), 'ack');
  assert.equal(syncAction(12, undefined, 5, 'n1'), null);
  assert.equal(syncAction('x', undefined, 0, null), null);
  // Normalizados: perfil valido, DLC conocidos y en orden
  const a = routePrefsOf('shortest', 0, { ats: ['ut', 'co', 'nada'], ets2: [] });
  assert.deepEqual(a, { profile: 'shortest', dlcAuto: false, dlcOff: { ats: ['co', 'ut'], ets2: [] } });
  assert.equal(routePrefsOf('otra', true, null).profile, 'fastest');
  assert.equal(sameRoutePrefs(a, routePrefsOf('shortest', false, { ats: ['co', 'ut'] })), true);
  assert.equal(sameRoutePrefs(a, routePrefsOf('fastest', false, { ats: ['co', 'ut'] })), false);
});

test('deviceInfo: telefono, tablet o computadora, con el sistema y el navegador', () => {
  const { deviceInfo } = require('./pure.js');
  assert.deepEqual(deviceInfo('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36'),
    { kind: 'phone', os: 'Android', browser: 'Chrome' });
  assert.deepEqual(deviceInfo('Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0 Safari/537.36'),
    { kind: 'tablet', os: 'Android', browser: 'Samsung Internet' });
  assert.deepEqual(deviceInfo('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'),
    { kind: 'phone', os: 'iOS', browser: 'Safari' });
  // El iPad con Safari dice ser una Mac: lo delata la pantalla tactil
  const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  assert.deepEqual(deviceInfo(ipad, 5), { kind: 'tablet', os: 'iPadOS', browser: 'Safari' });
  assert.deepEqual(deviceInfo(ipad, 0), { kind: 'computer', os: 'macOS', browser: 'Safari' });
  assert.deepEqual(deviceInfo('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36 Edg/129.0'),
    { kind: 'computer', os: 'Windows', browser: 'Edge' });
  assert.deepEqual(deviceInfo('Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0'),
    { kind: 'computer', os: 'Linux', browser: 'Firefox' });
  assert.deepEqual(deviceInfo(''), { kind: 'other', os: null, browser: null });
});

test('voiceSpeaksHere: con un dispositivo elegido habla solo ese; sin eleccion o por LAN, como antes', () => {
  const { voiceSpeaksHere } = require('./pure.js');
  const celular = { device: 'celular1', kind: 'phone' };
  assert.equal(voiceSpeaksHere(true, true, true, celular, 'celular1'), true);
  assert.equal(voiceSpeaksHere(true, true, true, celular, 'pcdelcasa'), false);
  assert.equal(voiceSpeaksHere(true, true, true, null, 'pcdelcasa'), true);
  assert.equal(voiceSpeaksHere(true, true, true, { device: null }, 'pcdelcasa'), true);
  // Por LAN (sin el relay) no se sabe quien la tiene: habla
  assert.equal(voiceSpeaksHere(true, true, false, celular, 'pcdelcasa'), true);
  // Apagada, o en una pestana que no es la lider del navegador: nunca
  assert.equal(voiceSpeaksHere(false, true, true, null, 'celular1'), false);
  assert.equal(voiceSpeaksHere(true, false, true, celular, 'celular1'), false);
});

test('voiceElsewhere: el aviso de Ajustes sale si la voz la tiene otro, este prendida o no aca', () => {
  const { voiceElsewhere } = require('./pure.js');
  const tablet = { device: 'tabletchica', kind: 'tablet' };
  assert.equal(voiceElsewhere(true, tablet, 'tabletgrande'), true);
  // La tiene este dispositivo, nadie, o no se sabe (LAN con un cliente viejo)
  assert.equal(voiceElsewhere(true, tablet, 'tabletchica'), false);
  assert.equal(voiceElsewhere(true, null, 'tabletgrande'), false);
  assert.equal(voiceElsewhere(true, { device: null }, 'tabletgrande'), false);
  assert.equal(voiceElsewhere(false, tablet, 'tabletgrande'), false);
});

test('voiceBlockedNotice: tocar la pagina, y si ya se toco, el ajuste del sitio', () => {
  const { voiceBlockedNotice, VOICE_BLOCKED_TOAST_MS } = require('./pure.js');
  // Sin nada que haya sonado con un clic: tocar la pagina, y no repetirlo enseguida
  const primero = voiceBlockedNotice(null, false, 1000);
  assert.deepEqual(primero, { key: 'voiceBlockedToast', at: 1000 });
  assert.equal(voiceBlockedNotice(primero, false, 1000 + VOICE_BLOCKED_TOAST_MS - 1), null);
  assert.deepEqual(voiceBlockedNotice(primero, false, 1000 + VOICE_BLOCKED_TOAST_MS), { key: 'voiceBlockedToast', at: 1000 + VOICE_BLOCKED_TOAST_MS });
  // Toco, sono el clic y la frase siguiente igual se rechaza (Brave con Autoplay
  // bloqueado): el del ajuste sale enseguida aunque el otro recien haya salido
  const sitio = voiceBlockedNotice(primero, true, 5000);
  assert.deepEqual(sitio, { key: 'voiceBlockedSiteToast', at: 5000 });
  assert.equal(voiceBlockedNotice(sitio, true, 5000 + VOICE_BLOCKED_TOAST_MS - 1), null);
  assert.equal(voiceBlockedNotice(sitio, true, 5000 + VOICE_BLOCKED_TOAST_MS).key, 'voiceBlockedSiteToast');
  // Ya habia sonado con un clic antes del primer rechazo: directo al ajuste
  assert.equal(voiceBlockedNotice(null, true, 0).key, 'voiceBlockedSiteToast');
});

test('createVoiceLoadState: que no cargo de la voz, para Ajustes, el aviso y el reporte', () => {
  const { createVoiceLoadState, VOICE_LOAD_TOAST_MS } = require('./pure.js');
  const s = createVoiceLoadState();
  assert.equal(s.problem('en-kristin'), null);
  // El paquete de otra voz no es problema de la elegida
  s.failed('en-joe', 'HTTP 404', 0);
  assert.equal(s.problem('en-kristin'), null);
  assert.deepEqual(s.problem('en-joe'), { what: 'en-joe', detail: 'HTTP 404', count: 1 });
  // Sin catalogo manda el catalogo (no hay voz elegida), y cuenta las veces seguidas
  s.failed('catalog', 'TypeError: Failed to fetch', 1);
  s.failed('catalog', 'TypeError: Failed to fetch', 2);
  assert.deepEqual(s.problem(null), { what: 'catalog', detail: 'TypeError: Failed to fetch', count: 2 });
  assert.equal(s.problem('en-joe').what, 'catalog');
  s.ok('catalog');
  assert.equal(s.problem(null), null);
  assert.equal(s.problem('en-joe').what, 'en-joe');
  s.ok('en-joe');
  s.failed('en-joe', 'HTTP 500', 3);
  assert.equal(s.problem('en-joe').count, 1);
  // El aviso: la primera vez, y otra recien a los VOICE_LOAD_TOAST_MS
  assert.equal(s.toastDue(1000), true);
  assert.equal(s.toastDue(1000 + VOICE_LOAD_TOAST_MS - 1), false);
  assert.equal(s.toastDue(1000 + VOICE_LOAD_TOAST_MS), true);
});

test('voiceLoadDetail: la respuesta, el error de fetch o de JSON, corto', () => {
  const { voiceLoadDetail, VOICE_LOAD_DETAIL_MAX } = require('./pure.js');
  assert.equal(voiceLoadDetail({ ok: false, status: 404 }), 'HTTP 404');
  assert.equal(voiceLoadDetail(new TypeError('Failed to fetch')), 'TypeError: Failed to fetch');
  assert.equal(voiceLoadDetail(new Error('no voices in voices.json')), 'Error: no voices in voices.json');
  let json;
  try { JSON.parse('<html>'); } catch (e) { json = e; }
  assert.match(voiceLoadDetail(json), /^SyntaxError: /);
  assert.equal(voiceLoadDetail({ name: 'AbortError' }), 'AbortError');
  // El motor de la app nativa puede rechazar con un texto
  assert.equal(voiceLoadDetail('sin red'), 'sin red');
  assert.equal(voiceLoadDetail(null), 'error');
  const largo = voiceLoadDetail(new Error('x'.repeat(300)));
  assert.equal(largo.length, VOICE_LOAD_DETAIL_MAX);
  assert.ok(largo.endsWith('…'));
});

test('turnReportVoiceLine: prendida o no, donde habla y lo que no cargo', () => {
  const { turnReportVoiceLine, turnReportText } = require('./pure.js');
  assert.equal(turnReportVoiceLine(null), null);
  assert.equal(turnReportVoiceLine({ on: false, here: true, id: 'en-kristin', problem: null }), 'Voice: off, en-kristin');
  assert.equal(turnReportVoiceLine({ on: true, here: true, id: 'en-kristin', problem: null }), 'Voice: on, speaks here, en-kristin');
  assert.equal(turnReportVoiceLine({ on: true, here: false, id: 'en-joe', problem: { what: 'en-joe', detail: 'HTTP 404', count: 1 } }),
    'Voice: on, speaks on another device or tab, en-joe, the voice did not load (HTTP 404)');
  assert.equal(turnReportVoiceLine({ on: true, here: true, id: null, problem: { what: 'catalog', detail: 'TypeError: Failed to fetch', count: 3 } }),
    'Voice: on, speaks here, the voice list did not load (TypeError: Failed to fetch, 3 times)');
  // En el turn report va despues de la red de calles; sin voice, como antes
  const base = { game: 'ets2', map: 'ets2', web: '20261220a', client: '1.5.53', truck: [1, 2], now: 0, items: [], formatTime: () => '10:00' };
  assert.doesNotMatch(turnReportText(base), /Voice:/);
  const texto = turnReportText({ ...base, voice: { on: true, here: true, id: 'en-kristin', problem: null } });
  assert.match(texto, /\nVoice: on, speaks here, en-kristin\n/);
});

// ---- rotondas
// Grafo dirigido chico: nodos [x, y] (y = norte) y aristas [a, b, dosManos].
function grafoChico(nodos, aristas) {
  const adjacency = new Map();
  const add = (a, b) => {
    if (!adjacency.has(a)) adjacency.set(a, []);
    adjacency.get(a).push([b, Math.hypot(nodos[b][0] - nodos[a][0], nodos[b][1] - nodos[a][1])]);
  };
  for (const [a, b, dos] of aristas) { add(a, b); if (dos) add(b, a); }
  return { adjacency, nodeAt: (k) => nodos[k] };
}
// Calle larga que sale de un nodo hacia (dx, dy), para que la salida sea de verdad.
function conCalle(nodos, aristas, desde, dx, dy) {
  const k = nodos.length;
  nodos.push([nodos[desde][0] + dx, nodos[desde][1] + dy]);
  aristas.push([desde, k, true]);
  return k;
}
function rutaPor(nodos, ids) {
  const pts = ids.map((n, k) => [nodos[n][0], nodos[n][1], 0, 1, n]);
  const { cum, pointAt } = routeMetrics(pts);
  return { pts, cum, pointAt };
}

test('detectRoundabout: anillo de un sentido, cuenta las salidas hasta la de la ruta', () => {
  const { detectRoundabout } = require('./pure.js');
  // anillo de radio 30 en sentido antihorario, 8 nodos (0..7) arrancando al sur
  const nodos = [], aristas = [];
  for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + k * Math.PI / 4; nodos.push([30 * Math.cos(a), 30 * Math.sin(a)]); }
  for (let k = 0; k < 8; k++) aristas.push([k, (k + 1) % 8, false]);
  const sur = conCalle(nodos, aristas, 0, 0, -300); // entrada (doble mano)
  const este = conCalle(nodos, aristas, 2, 300, 0); // primera salida
  conCalle(nodos, aristas, 4, 0, 300); // segunda: norte
  const oeste = conCalle(nodos, aristas, 6, -300, 0); // tercera
  const g = grafoChico(nodos, aristas);
  const ctx = (ids) => ({ ...rutaPor(nodos, ids), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing });
  // del sur al oeste: sur -> 0 -> 1 .. 6 -> oeste
  let r = detectRoundabout(ctx([sur, 0, 1, 2, 3, 4, 5, 6, oeste]));
  assert.deepEqual([r.exit, r.enter, r.leave], [3, 1, 7]);
  r = detectRoundabout(ctx([sur, 0, 1, 2, este]));
  assert.equal(r.exit, 1);
  // recalculada a 10 m de la entrada, sin el nodo de antes: la ruta arranca en el
  // tramo del camion (Almeria -> Murcia, ETS2: decia "turn left")
  const recalculada = (ids) => {
    const pts = [[0, -40, 0, 0, null], ...ids.slice(1).map((n) => [nodos[n][0], nodos[n][1], 0, 1, n])];
    const { cum, pointAt } = routeMetrics(pts);
    return { pts, cum, pointAt, i: 1, iEnd: 1, ...g, bearingBetween: planarBearing };
  };
  r = detectRoundabout(recalculada([sur, 0, 1, 2, 3, 4, 5, 6, oeste]));
  assert.deepEqual([r.exit, r.enter, r.leave], [3, 1, 7]);
  assert.equal(detectRoundabout(recalculada([sur, 0, 1, 2, este])).exit, 1);
  // con la calle de llegada de un solo sentido, hacia la entrada: se la busca entre las que llegan
  const unaMano = aristas.map(([a, b, dos]) => (a === 0 && b === sur ? [sur, 0, false] : [a, b, dos]));
  const g3 = grafoChico(nodos, unaMano);
  const llegan = (n) => unaMano.flatMap(([a, b, dos]) => (b === n ? [a] : dos && a === n ? [b] : []));
  const r3 = detectRoundabout({ ...recalculada([sur, 0, 1, 2, 3, 4, 5, 6, oeste]), ...g3, incoming: llegan });
  assert.deepEqual([r3.exit, r3.enter], [3, 1]);
  // la misma forma con calles de doble mano (una calle que da la vuelta a una plaza): no
  const dobles = aristas.map(([a, b]) => [a, b, true]);
  const g2 = grafoChico(nodos, dobles);
  assert.equal(detectRoundabout({ ...rutaPor(nodos, [sur, 0, 1, 2, este]), i: 1, iEnd: 1, ...g2, bearingBetween: planarBearing }), null);
});

test('decodePrefabRoundabouts: la seccion de rotondas al final del -prefabs.bin, opcional', () => {
  const { decodePrefabsBin, decodePrefabRoundabouts } = require('./pure.js');
  // TDPF v1 con 5 aristas (color en 8 bytes con relleno) y despues TDRB
  const armar = (conRotondas) => {
    const largo = 16 + 8 + (conRotondas ? 8 + 8 : 0);
    const buf = new ArrayBuffer(largo), dv = new DataView(buf), u8 = new Uint8Array(buf);
    dv.setUint32(0, 0x54445046, false); dv.setUint32(4, 1, true); dv.setUint32(8, 3, true); dv.setUint32(12, 5, true);
    u8.set([1, 1, 2, 0, 3], 16);
    if (conRotondas) { dv.setUint32(24, 0x54445242, false); dv.setUint32(28, 5, true); u8.set([0, 0, 1, 0, 1], 32); }
    return buf;
  };
  const con = armar(true), sin = armar(false);
  // el color se lee igual: la web de antes no ve la seccion
  assert.deepEqual([...decodePrefabsBin(con, 3, 5)], [1, 1, 2, 0, 3]);
  assert.deepEqual([...decodePrefabRoundabouts(con, 3, 5)], [0, 0, 1, 0, 1]);
  assert.equal(decodePrefabRoundabouts(sin, 3, 5), null);
  // de otro grafo (otra cantidad de aristas), nada
  assert.equal(decodePrefabRoundabouts(con, 3, 6), null);
});

// Un -prefabs.bin como lo escribe write_prefabs (route_graph_bin.py): color de
// 5 aristas, la seccion de rotondas si se pide y la de semaforos (filas de
// [clave, clase, frac 0..255], ordenadas por clave).
function prefabsConSenales(conRotondas, filas) {
  const pad = (k) => (k + 3) & ~3;
  const largo = 16 + 8 + (conRotondas ? 8 + 8 : 0) + (filas ? 12 + 4 * filas.length + 2 * pad(filas.length) : 0);
  const buf = new ArrayBuffer(largo), dv = new DataView(buf), u8 = new Uint8Array(buf);
  dv.setUint32(0, 0x54445046, false); dv.setUint32(4, 1, true); dv.setUint32(8, 3, true); dv.setUint32(12, 5, true);
  u8.set([1, 1, 2, 0, 3], 16);
  let off = 24;
  if (conRotondas) { dv.setUint32(off, 0x54445242, false); dv.setUint32(off + 4, 5, true); u8.set([0, 0, 1, 0, 1], off + 8); off += 16; }
  if (filas) {
    const n = filas.length;
    dv.setUint32(off, 0x54445347, false); dv.setUint32(off + 4, 5, true); dv.setUint32(off + 8, n, true);
    filas.forEach(([k], i) => dv.setUint32(off + 12 + 4 * i, k, true));
    u8.set(filas.map((f) => f[1]), off + 12 + 4 * n);
    u8.set(filas.map((f) => f[2]), off + 12 + 4 * n + pad(n));
  }
  return buf;
}

test('decodePrefabSignals: semaforos y pasos a nivel al final del -prefabs.bin, con o sin rotondas', () => {
  const { decodePrefabsBin, decodePrefabRoundabouts, decodePrefabSignals, signalsForEdge } = require('./pure.js');
  const filas = [[2, 1, 0], [3, 2, 128], [6, 1, 0], [6, 2, 255]];
  const ambas = prefabsConSenales(true, filas);
  const sola = prefabsConSenales(false, filas);
  // lo de antes se lee igual
  assert.deepEqual([...decodePrefabsBin(ambas, 3, 5)], [1, 1, 2, 0, 3]);
  assert.deepEqual([...decodePrefabRoundabouts(ambas, 3, 5)], [0, 0, 1, 0, 1]);
  // la web de antes mira solo si lo que sigue al color es 'TDRB'
  assert.equal(decodePrefabRoundabouts(sola, 3, 5), null);
  for (const buf of [ambas, sola]) {
    const d = decodePrefabSignals(buf, 3, 5);
    assert.equal(d.n, 4);
    // arista 1 de a hacia b: el semaforo de la entrada
    assert.deepEqual(signalsForEdge(d, 1, false), [{ kind: 'light', frac: 0 }]);
    // y de b hacia a: el paso a nivel a la mitad
    assert.equal(signalsForEdge(d, 1, true).length, 1);
    assert.equal(signalsForEdge(d, 1, true)[0].kind, 'rail');
    assert.ok(Math.abs(signalsForEdge(d, 1, true)[0].frac - 0.5) < 0.01);
    // los dos de la arista 3, aunque la clave se repita
    assert.deepEqual(signalsForEdge(d, 3, false), [{ kind: 'light', frac: 0 }, { kind: 'rail', frac: 1 }]);
    assert.equal(signalsForEdge(d, 0, false), null);
    assert.equal(signalsForEdge(d, 4, true), null);
  }
  // sin la seccion (los de antes del 16-12) o de otro grafo, nada
  assert.equal(decodePrefabSignals(prefabsConSenales(true, null), 3, 5), null);
  assert.equal(decodePrefabSignals(prefabsConSenales(false, null), 3, 5), null);
  assert.equal(decodePrefabSignals(ambas, 3, 6), null);
  assert.equal(signalsForEdge(null, 1, false), null);
});

test('routeSignalsAhead: el mas cercano de cada clase adelante del camion, por la arista y su fraccion', () => {
  const { routeSignalsAhead } = require('./pure.js');
  // Una recta por x: nodos 10 (x 0), 11 (x 100), 12 (x 200), 13 (x 300), con
  // un punto del medio en x 150. Lo recorrido llega a x 40 (el camion).
  const pts = [[0, 0, 0, 0, 10], [40, 0], [100, 0, 0, 0, 11], [150, 0], [200, 0, 0, 0, 12], [300, 0, 0, 0, 13]];
  const senales = {
    '10>11': [{ kind: 'rail', frac: 0.2 }], // en x 20: ya pasado
    '11>12': [{ kind: 'light', frac: 0 }, { kind: 'rail', frac: 0.5 }], // x 100 y x 150
    '12>13': [{ kind: 'light', frac: 0 }, { kind: 'rail', frac: 0.9 }], // x 200 y x 290
  };
  const lookup = (a, b) => senales[`${a}>${b}`] || null;
  const r = routeSignalsAhead(pts, 1, 600, lookup);
  assert.deepEqual(r.map((s) => [s.kind, Math.round(s.distanceMeters)]), [['light', 60], ['rail', 110]]);
  // mas alla del tope no se ve
  assert.deepEqual(routeSignalsAhead(pts, 1, 100, lookup).map((s) => s.kind), ['light']);
  // pasado el semaforo de x 100, el que sigue es el de x 200
  const mas = routeSignalsAhead(pts, 3, 600, lookup);
  assert.deepEqual(mas.map((s) => [s.kind, Math.round(s.distanceMeters)]), [['light', 50], ['rail', 140]]);
  // sin nada en el camino, lista vacia
  assert.deepEqual(routeSignalsAhead(pts, 1, 600, () => null), []);
  assert.deepEqual(routeSignalsAhead(null, 0, 600, lookup), []);
});

test('createSignalWatch: entra a su distancia segun la velocidad y sigue hasta pasarlo', () => {
  const { createSignalWatch, signalAheadRangeM } = require('./pure.js');
  // a 90 km/h, 300 m el semaforo y 500 el paso a nivel; parado, el piso
  assert.equal(signalAheadRangeM('light', 90), 300);
  assert.equal(signalAheadRangeM('rail', 90), 500);
  assert.equal(signalAheadRangeM('light', 0), 120);
  assert.equal(signalAheadRangeM('light', NaN), 120);
  const w = createSignalWatch();
  assert.deepEqual(w.next([{ kind: 'light', distanceMeters: 320 }], 90), []);
  assert.equal(w.next([{ kind: 'light', distanceMeters: 290 }], 90).length, 1);
  // frenando el rango baja a 120 m, pero el mismo semaforo sigue
  assert.equal(w.next([{ kind: 'light', distanceMeters: 200 }], 30).length, 1);
  assert.equal(w.next([{ kind: 'light', distanceMeters: 150 }], 20).length, 1);
  // pasado: el siguiente, a 250 m y despacio, todavia no
  assert.deepEqual(w.next([{ kind: 'light', distanceMeters: 250 }], 20), []);
  assert.equal(w.next([{ kind: 'light', distanceMeters: 110 }], 20).length, 1);
  w.reset();
  assert.deepEqual(w.next([{ kind: 'light', distanceMeters: 200 }], 20), []);
});

test('signalsHtml: el texto de cada uno con su distancia, en el idioma de la pagina', () => {
  const { signalsHtml, signalAheadText } = require('./pure.js');
  const textos = { navSignalLight: (d) => 'Semáforo en ' + d, navSignalRail: (d) => 'Paso a nivel en ' + d };
  const t = (k, d) => textos[k](d);
  assert.equal(signalAheadText({ kind: 'light', meters: 180 }, { t, imperial: false, lang: 'es' }), 'Semáforo en 200 m');
  assert.equal(signalAheadText({ kind: 'rail', meters: 2400 }, { t, imperial: false, lang: 'es' }), 'Paso a nivel en 2,5 km');
  const html = signalsHtml([{ kind: 'light', meters: 180 }, { kind: 'rail', meters: 2400 }], { t, imperial: false, lang: 'es' });
  assert.match(html, /class="navSignal light"><svg[^]*Semáforo en 200 m<\/span>/);
  assert.match(html, /class="navSignal rail"><svg[^]*Paso a nivel en 2,5 km<\/span>/);
  assert.equal(signalsHtml([], { t }), '');
});

test('navHudSignals: lo que va a los overlays, con los metros de a 10 y el texto ya armado', () => {
  const { navHudSignals, signalsHtml } = require('./pure.js');
  const textos = { navSignalLight: (d) => 'Traffic light in ' + d, navSignalRail: (d) => 'Level crossing in ' + d };
  const t = (k, d) => textos[k](d);
  const opts = { t, imperial: false, lang: 'en' };
  assert.deepEqual(navHudSignals([{ kind: 'light', meters: 183.4 }, { kind: 'rail', meters: 2404 }], opts), [
    { kind: 'light', meters: 180, text: 'Traffic light in 200 m' },
    { kind: 'rail', meters: 2400, text: 'Level crossing in 2.5 km' },
  ]);
  // sin nada, null (nav_hud no cambia de forma con la lista vacia)
  assert.equal(navHudSignals([], opts), null);
  assert.equal(navHudSignals(null, opts), null);
  // lo que no se sabe dibujar o no tiene metros no va, y a lo sumo dos
  assert.deepEqual(navHudSignals([{ kind: 'stop', meters: 50 }, { kind: 'light', meters: NaN }, { kind: 'light', meters: 90 },
    { kind: 'rail', meters: 300 }, { kind: 'light', meters: 400 }], opts).map((s) => s.meters), [90, 300]);
  // del relay al overlay de OBS: una clase inventada no entra al HTML
  assert.equal(signalsHtml([{ kind: '"><img src=x onerror=alert(1)>', meters: 100 }], opts), '');
  assert.equal(signalsHtml({ kind: 'light', meters: 100 }, opts), '');
  assert.match(signalsHtml([{ kind: 'light', meters: 100 }, { kind: 'x', meters: 5 }], opts), /^<span class="navSignals"><span class="navSignal light">/);
});

test('detectRoundabout: la rotonda de tres brazos con uno oculto, con la geometria del grafo (Zurich, reporte #63)', () => {
  const { detectRoundabout } = require('./pure.js');
  // El prefab mod_ger_71 de ETS2 (-4320,18540), con +y al norte: se entra por
  // el brazo sur (1) y se sale por el oeste (2); el noreste (4) es un toco,
  // con la calle oculta. Desde la entrada la curva al toco dobla una vez y la
  // de la ruta rodea media isla: no llegaban a las dos curvas que rodean.
  const lineas = {
    '0>1': [[98.4, -55.9], [86.5, -47.9], [73.2, -41.7], [59.1, -36.4], [44.8, -31.5], [31.1, -26], [18.6, -19.5], [8, -11], [0, 0]],
    '1>0': [[0, 0], [8, -11], [18.6, -19.5], [31.1, -26], [44.8, -31.5], [59.1, -36.4], [73.2, -41.7], [86.5, -47.9], [98.4, -55.9]],
    '1>4': [[0, 0], [-6, 16.3], [-5.4, 29.1], [15.5, 48.7]],
    '1>2': [[0, 0], [-9.5, 40.4], [-16.9, 43.6], [-36.8, 39.7], [-51.1, 43]],
    '4>1': [[15.5, 48.7], [0.4, 43], [-20.4, 43.4], [-27.7, 35], [-25.3, 23.9], [-12.7, 17], [0, 0]],
    '4>2': [[15.5, 48.7], [-0.2, 42.4], [-28.7, 39.6], [-51.1, 43]],
    '2>3': [[-51.1, 43], [-60.7, 47.7], [-68.9, 54.8], [-75.7, 63.7], [-81.2, 74.1], [-85.4, 85.5], [-88.3, 97.3], [-90.1, 109.1], [-90.8, 120.4]],
    '2>4': [[-51.1, 43], [-36.1, 36.6], [-24.1, 23.2], [-16.8, 21.1], [-9, 24.1], [-1.1, 36.5], [15.5, 48.7]],
    '2>1': [[-51.1, 43], [-35.4, 36.4], [-22.7, 22.7], [-12.9, 18], [0, 0]],
  };
  const nodos = [[98.4, -55.9], [0, 0], [-51.1, 43], [-90.8, 120.4], [15.5, 48.7]];
  const largo = (l) => l.reduce((acc, p, k) => (k ? acc + Math.hypot(p[0] - l[k - 1][0], p[1] - l[k - 1][1]) : 0), 0);
  const adjacency = new Map();
  for (const [clave, l] of Object.entries(lineas)) {
    const [a, b] = clave.split('>').map(Number);
    if (!adjacency.has(a)) adjacency.set(a, []);
    adjacency.get(a).push([b, largo(l)]);
  }
  const edgeLine = (a, b) => lineas[`${a}>${b}`] || null;
  const pts = [];
  const tramo = (a, b) => lineas[`${a}>${b}`].forEach((p, k, l) => {
    if (k === 0 && pts.length) return;
    const nodo = k === 0 ? a : k === l.length - 1 ? b : null;
    pts.push([p[0], p[1], 0, nodo === 1 || nodo === 2 ? 1 : 0, nodo]);
  });
  tramo(0, 1); tramo(1, 2); tramo(2, 3);
  const { cum, pointAt } = routeMetrics(pts);
  const i = pts.findIndex(p => p[4] === 1);
  const ctx = { pts, cum, pointAt, i, iEnd: i, adjacency, nodeAt: (n) => nodos[n], edgeLine, bearingBetween: planarBearing };
  // sin los tocos, como antes: no es una rotonda
  assert.equal(detectRoundabout(ctx), null);
  // con el toco: la rotonda, y la salida de la ruta es la segunda (el toco es la primera)
  const r = detectRoundabout({ ...ctx, stubs: [0, 0, 0, 0, 1] });
  assert.deepEqual([r.exit, r.enter, r.leave], [2, i, pts.findIndex(p => p[4] === 2)]);
  // y la T con la calle oculta no se la toma: sus curvas rodean la isla
  const m = detectManeuver({ ...ctx, nodes: nodos, nodeXY: (n) => nodos[n], stubs: [0, 0, 0, 0, 1] });
  assert.ok(!m || !m.stubTee);
  // marcada por el constructor como prefab de rotonda (el nombre del prefab, la
  // seccion TDRB del -prefabs.bin): se reconoce aunque no se sepa del toco
  const marcadas = new Set(['1>2', '1>4', '4>1', '4>2', '2>1', '2>4']);
  const roundaboutEdge = (a, b) => marcadas.has(`${a}>${b}`);
  assert.equal(detectRoundabout({ ...ctx, roundaboutEdge }).exit, 1);
  assert.equal(detectRoundabout({ ...ctx, roundaboutEdge, stubs: [0, 0, 0, 0, 1] }).exit, 2);
  // la marca de otra arista (la calle de llegada) no la hace rotonda
  assert.equal(detectRoundabout({ ...ctx, roundaboutEdge: (a, b) => a === 0 && b === 1 }), null);
});

test('detectRoundabout: la salida que se abre en el mismo nodo de la entrada es la primera (Discord, 15-10)', () => {
  const { detectRoundabout } = require('./pure.js');
  // rotonda de 4 brazos como la del nodo 9654 de ATS: anillo antihorario de
  // radio 30 y 8 nodos (0 sur, 1 sureste, ... 7 suroeste). Cada brazo entra
  // al anillo en el nodo diagonal del que sale el brazo siguiente: en 1
  // entra el sur y sale el este, en 3 entra el este y sale el norte, etc.
  const nodos = [], aristas = [];
  for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + k * Math.PI / 4; nodos.push([30 * Math.cos(a), 30 * Math.sin(a)]); }
  for (let k = 0; k < 8; k++) aristas.push([k, (k + 1) % 8, false]);
  const brazo = (x, y, desde, hasta) => { const k = nodos.length; nodos.push([x, y]); aristas.push(desde == null ? [k, hasta, false] : [desde, k, false]); return k; };
  const surEntra = brazo(15, -300, null, 1), este = brazo(300, -15, 1);
  brazo(300, 15, null, 3); const norte = brazo(15, 300, 3);
  brazo(-15, 300, null, 5); const oeste = brazo(-300, 15, 5);
  brazo(-300, -15, null, 7); const surSale = brazo(-15, -300, 7);
  const ctx = (ids, g) => ({ ...rutaPor(nodos, ids), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing });
  let g = grafoChico(nodos, aristas);
  // derecho: segunda salida (antes decia "primera")
  assert.equal(detectRoundabout(ctx([surEntra, 1, 2, 3, norte], g)).exit, 2);
  assert.equal(detectRoundabout(ctx([surEntra, 1, 2, 3, 4, 5, oeste], g)).exit, 3);
  assert.equal(detectRoundabout(ctx([surEntra, 1, 2, 3, 4, 5, 6, 7, surSale], g)).exit, 4);
  // la primera, que sale del nodo de la entrada sin pisar el anillo: rotonda
  // y no "doblar a la derecha"
  const r = detectRoundabout(ctx([surEntra, 1, este], g));
  assert.deepEqual([r.exit, r.enter, r.leave], [1, 1, 1]);
  // una calle que sale del nodo de la entrada dandose vuelta (para el lado
  // del que se viene) no es otra salida
  brazo(25, -300, 1);
  g = grafoChico(nodos, aristas);
  assert.equal(detectRoundabout(ctx([surEntra, 1, 2, 3, norte], g)).exit, 2);
});

test('detectRoundabout: una rotonda grande, de mas de 700 m de vuelta (Alexandria, 15-10)', () => {
  const { detectRoundabout, oneWayRing } = require('./pure.js');
  // anillo antihorario de radio 200 (1253 m de vuelta) y 24 nodos, brazos
  // de doble mano al sur (0), este (6), norte (12) y oeste (18)
  const nodos = [], aristas = [];
  for (let k = 0; k < 24; k++) { const a = -Math.PI / 2 + k * Math.PI / 12; nodos.push([200 * Math.cos(a), 200 * Math.sin(a)]); }
  for (let k = 0; k < 24; k++) aristas.push([k, (k + 1) % 24, false]);
  const sur = conCalle(nodos, aristas, 0, 0, -300);
  conCalle(nodos, aristas, 6, 300, 0);
  const norte = conCalle(nodos, aristas, 12, 0, 300);
  const oeste = conCalle(nodos, aristas, 18, -300, 0);
  const g = grafoChico(nodos, aristas);
  const ctx = (ids) => ({ ...rutaPor(nodos, ids), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing });
  // la primera busqueda (700 m) no la ve; la segunda si
  assert.equal(oneWayRing(g.adjacency, g.nodeAt, 0, sur), null);
  const ids = (hasta, salida) => [sur, ...Array.from({ length: hasta + 1 }, (_, k) => k), salida];
  assert.equal(detectRoundabout(ctx(ids(12, norte))).exit, 2);
  assert.equal(detectRoundabout(ctx(ids(18, oeste))).exit, 3);
});

test('detectRoundabout: una curva con muchos vertices no corre el centro del anillo (Miles City, salida 139)', () => {
  const { detectRoundabout, ringOutline } = require('./pure.js');
  // anillo redondo de radio 29 y 12 nodos; del lado oeste el grafo trae la
  // curva con un vertice cada ~1 m, del este va recto de nodo a nodo (asi
  // venian las dos rotondas de Miles City, que daban 1,305 y no pasaban)
  const R = 29, N = 12, nodos = [], aristas = [];
  for (let k = 0; k < N; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / N; nodos.push([R * Math.cos(a), R * Math.sin(a)]); }
  for (let k = 0; k < N; k++) aristas.push([k, (k + 1) % N, false]);
  const edgeLine = (a, b) => {
    const a0 = -Math.PI / 2 + a * 2 * Math.PI / N;
    if (b !== (a + 1) % N || Math.cos(a0 + Math.PI / N) >= 0) return null;
    return Array.from({ length: 16 }, (_, t) => [R * Math.cos(a0 + 2 * Math.PI / N * t / 15), R * Math.sin(a0 + 2 * Math.PI / N * t / 15)]);
  };
  // los puntos del contorno quedan parejos, cada 5 m, tenga la curva los vertices que tenga
  const contorno = ringOutline([...Array(N).keys()], (k) => nodos[k], edgeLine);
  for (let k = 1; k < contorno.length; k++) {
    assert.ok(Math.abs(Math.hypot(contorno[k][0] - contorno[k - 1][0], contorno[k][1] - contorno[k - 1][1]) - 5) < 0.05);
  }
  const sur = conCalle(nodos, aristas, 0, 0, -300);
  conCalle(nodos, aristas, 3, 300, 0);
  const norte = conCalle(nodos, aristas, 6, 0, 300);
  conCalle(nodos, aristas, 9, -300, 0);
  const g = grafoChico(nodos, aristas);
  const r = detectRoundabout({ ...rutaPor(nodos, [sur, 0, 1, 2, 3, 4, 5, 6, norte]), i: 1, iEnd: 1, ...g, edgeLine, bearingBetween: planarBearing });
  assert.ok(r, 'la rotonda no se reconocio');
  assert.equal(r.exit, 2); // derecho: segunda salida
});

test('detectRoundabout: un tramo corto de calle dividida o una manzana de una mano no son rotondas', () => {
  const { detectRoundabout } = require('./pure.js');
  // calle que se divide: 0 -> (1 mano norte, 2 mano sur) -> 3, 120 m de largo y 10 de ancho
  let nodos = [[0, 0], [60, 5], [60, -5], [120, 0]], aristas = [[0, 1, false], [1, 3, false], [3, 2, false], [2, 0, false]];
  const oeste = conCalle(nodos, aristas, 0, -300, 0), este = conCalle(nodos, aristas, 3, 300, 0);
  let g = grafoChico(nodos, aristas);
  let base = { ...rutaPor(nodos, [oeste, 0, 1, 3, este]), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing };
  assert.equal(detectRoundabout(base), null);
  // manzana cuadrada de 100 m con calles de una mano alrededor
  nodos = [[0, 0], [100, 0], [100, 100], [0, 100]]; aristas = [[0, 1, false], [1, 2, false], [2, 3, false], [3, 0, false]];
  const s = conCalle(nodos, aristas, 0, 0, -300); conCalle(nodos, aristas, 1, 300, 0); const n = conCalle(nodos, aristas, 2, 0, 300);
  g = grafoChico(nodos, aristas);
  base = { ...rutaPor(nodos, [s, 0, 1, 2, n]), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing };
  assert.equal(detectRoundabout(base), null);
});

test('detectRoundabout: rotonda ovalada armada con calles, dos lados rectos y las puntas redondas (Colville, 23-10)', () => {
  const { detectRoundabout, ovalRing, ringOutline, roundish, longestStraightFrac, RING_MAX_STRAIGHT } = require('./pure.js');
  // como el ovalo de Colville (ATS, -81881,-63722): puntas de radio 27,5 y
  // lados rectos de 40 m, 253 m de vuelta, antihorario desde el sur. Nodos
  // cada 22,5 grados en las puntas: 0 sur, 4 abajo del lado este, 9 norte,
  // 13 arriba del lado oeste
  const punta = (cy, grados) => [27.5 * Math.cos(grados * Math.PI / 180), cy + 27.5 * Math.sin(grados * Math.PI / 180)];
  const anillo = [];
  for (let a = -90; a <= 0; a += 22.5) anillo.push(punta(-20, a));
  for (let a = 0; a <= 180; a += 22.5) anillo.push(punta(20, a));
  for (let a = 202.5; a < 270; a += 22.5) anillo.push(punta(-20, a));
  const armar = (conBrazos) => {
    const nodos = anillo.map(p => [...p]), aristas = nodos.map((_, k) => [k, (k + 1) % nodos.length, false]);
    const b = conBrazos(nodos, aristas);
    return { nodos, b, g: grafoChico(nodos, aristas) };
  };
  const { nodos, b, g } = armar((n, a) => ({ sur: conCalle(n, a, 0, 0, -300), este: conCalle(n, a, 4, 300, 0), norte: conCalle(n, a, 9, 0, 300), oeste: conCalle(n, a, 13, -300, 0) }));
  // la regla de siempre no la toma: alargada y con lados rectos
  const contorno = ringOutline([...anillo.keys()], g.nodeAt, null);
  assert.equal(roundish(contorno, 1.3) && longestStraightFrac(contorno) < RING_MAX_STRAIGHT, false);
  const ctx = (ids) => ({ ...rutaPor(nodos, ids), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing });
  // del sur al oeste: tercera salida (este, norte, oeste), antihoraria
  const r = detectRoundabout(ctx([b.sur, ...Array.from({ length: 14 }, (_, k) => k), b.oeste]));
  assert.deepEqual([r.exit, r.ccw], [3, true]);
  assert.equal(detectRoundabout(ctx([b.sur, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, b.norte])).exit, 2);
  // con dos brazos (un lazo o la vuelta de una calle) no
  assert.equal(ovalRing(contorno, () => 2), false);
  assert.equal(ovalRing(contorno, () => 3), true);
  const dos = armar((n, a) => ({ sur: conCalle(n, a, 0, 0, -300), norte: conCalle(n, a, 9, 0, 300) }));
  assert.equal(detectRoundabout({ ...rutaPor(dos.nodos, [dos.b.sur, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, dos.b.norte]), i: 1, iEnd: 1, ...dos.g, bearingBetween: planarBearing }), null);
  // una manzana de calles de una mano del mismo tamano, con las esquinas
  // cortadas como en ATS: cuatro lados rectos, no
  const manzana = [[0, -35], [37, -35], [45, -27], [45, 27], [37, 35], [0, 35], [-37, 35], [-45, 27], [-45, -27], [-37, -35]];
  const am = manzana.map((_, k) => [k, (k + 1) % manzana.length, false]);
  const ms = conCalle(manzana, am, 0, 0, -300); conCalle(manzana, am, 2, 300, 0); conCalle(manzana, am, 5, 0, 300); const mo = conCalle(manzana, am, 7, -300, 0);
  const gm = grafoChico(manzana, am);
  assert.equal(ovalRing(ringOutline([...Array(10).keys()], gm.nodeAt, null), () => 4), false);
  assert.equal(detectRoundabout({ ...rutaPor(manzana, [ms, 0, 1, 2, 3, 4, 5, 6, 7, mo]), i: 1, iEnd: 1, ...gm, bearingBetween: planarBearing }), null);
});

test('detectRoundabout: rotonda compacta de un prefab, las salidas por el largo de su curva', () => {
  const { detectRoundabout } = require('./pure.js');
  // brazos a 25 m del centro: 0 sur (entrada), 1 este, 2 norte, 3 oeste; curvas antihorarias
  const nodos = [[0, -25], [25, 0], [0, 25], [-25, 0]];
  const arco = (desde, hasta) => { // de un brazo a otro por el anillo de radio 12, antihorario
    const a0 = Math.atan2(nodos[desde][1], nodos[desde][0]);
    let a1 = Math.atan2(nodos[hasta][1], nodos[hasta][0]);
    while (a1 <= a0) a1 += 2 * Math.PI;
    const line = [nodos[desde]];
    for (let a = a0; a <= a1 + 1e-9; a += Math.PI / 12) line.push([12 * Math.cos(a), 12 * Math.sin(a)]);
    line.push(nodos[hasta]);
    return line;
  };
  const largo = (l) => l.slice(1).reduce((s2, p, k) => s2 + Math.hypot(p[0] - l[k][0], p[1] - l[k][1]), 0);
  const aristas = [];
  const adjacency = new Map(), lineas = new Map();
  // los brazos se cargan en orden inverso: el orden de las salidas sale del largo de la curva
  for (let a = 0; a < 4; a++) for (let b = 3; b >= 0; b--) if (a !== b) {
    const l = arco(a, b);
    lineas.set(`${a},${b}`, l);
    if (!adjacency.has(a)) adjacency.set(a, []);
    adjacency.get(a).push([b, largo(l)]);
  }
  // calles de afuera
  const calle = (desde, dx, dy) => { const k = nodos.length; nodos.push([nodos[desde][0] + dx, nodos[desde][1] + dy]);
    adjacency.get(desde).push([k, 300]); adjacency.set(k, [[desde, 300]]); return k; };
  const sur = calle(0, 0, -300); calle(1, 300, 0); const norte = calle(2, 0, 300); const oeste = calle(3, -300, 0);
  const nodeAt = (k) => nodos[k];
  const edgeLine = (a, b) => lineas.get(`${a},${b}`) || [nodos[a], nodos[b]];
  const ctx = (ids) => ({ ...rutaPor(nodos, ids), i: 1, iEnd: 2, adjacency, nodeAt, edgeLine, bearingBetween: planarBearing });
  assert.equal(detectRoundabout(ctx([sur, 0, 2, norte])).exit, 2);
  assert.equal(detectRoundabout(ctx([sur, 0, 3, oeste])).exit, 3);
  // el mismo cruce con curvas derechas (una esquina comun): no
  const recta = (a, b) => [nodos[a], [0, 0], nodos[b]];
  assert.equal(detectRoundabout({ ...ctx([sur, 0, 2, norte]), edgeLine: recta }), null);
  assert.equal(detectRoundabout({ ...ctx([sur, 0, 3, oeste]), edgeLine: recta }), null);
  // el brazo este sin calle en el grafo (oculta en el mapa del juego): sin los
  // tocos el norte era la primera salida; con ellos, la segunda, como se ve
  // (Frederikshavn -> Hirtshals, ETS2, decia "primera salida" por la tercera)
  adjacency.set(1, adjacency.get(1).filter(([n]) => n < 4));
  assert.equal(detectRoundabout(ctx([sur, 0, 2, norte])).exit, 1);
  const tocos = nodos.map((_, k) => (k === 1 ? 1 : 0));
  assert.equal(detectRoundabout({ ...ctx([sur, 0, 2, norte]), stubs: tocos }).exit, 2);
  assert.equal(detectRoundabout({ ...ctx([sur, 0, 3, oeste]), stubs: tocos }).exit, 3);
});

test('voiceManeuverKey: rotonda hasta la octava salida, despues hacia que lado', () => {
  const { voiceManeuverKey } = require('./pure.js');
  assert.equal(voiceManeuverKey({ kind: 'roundabout', exit: 2, direction: 'left' }), 'roundabout_2');
  assert.equal(voiceManeuverKey({ kind: 'roundabout', exit: 7, direction: 'left' }), 'roundabout_7');
  assert.equal(voiceManeuverKey({ kind: 'roundabout', exit: 9, direction: 'left' }), 'turn_left');
  assert.equal(voiceManeuverKey({ kind: 'fork', direction: 'right' }), 'keep_right');
  assert.equal(voiceManeuverKey({ kind: 'ferry', train: false }), 'take_ferry');
  assert.equal(voiceManeuverKey({ kind: 'ferry', train: true }), 'take_train');
  assert.equal(voiceManeuverKey({ kind: 'ferry' }), null); // no se sabe: ni ferry ni "turn right"
});

test('correctProModsFlags: un mod que nombra ProMods no carga el mapa de ProMods (reportes #56 y #58)', () => {
  const { correctProModsFlags, ACTIVE_MOD_NAMES_MAX } = require('./pure.js');
  const flags = { ets2: { promods: true, rusmap: false }, ats: { promods_canada: true, c2c: true } };
  // #58: 66 mods, el unico "de mapa" era este; el camion iba por las calles del juego base
  const falso = { ets2: ['Real life currency exchange ratio - ProMods version', 'YARA - Yet Another Route Advisor'],
    ats: ['Coast to Coast v2.24.62.1', 'Currency for ProMods Canada'] };
  const corregido = correctProModsFlags(flags, falso);
  assert.deepEqual(corregido, { ets2: { promods: false, rusmap: false }, ats: { promods_canada: false, c2c: true } });
  assert.deepEqual(flags.ets2, { promods: true, rusmap: false }, 'no toca lo que recibe');
  // los paquetes de verdad (como los nombra el manifest, o el archivo sin manifest)
  const real = { ets2: ['ProMods Map Package', 'ProMods Definition Package'], ats: ['promods-ats-map-v171', 'ProMods Canada Definition Package'] };
  assert.equal(correctProModsFlags(flags, real), flags);
  // ProMods Canada no cuenta como ProMods Europa
  assert.deepEqual(correctProModsFlags({ ets2: { promods: true } }, { ets2: ['ProMods Canada Map Package'] }), { ets2: { promods: false } });
  // sin nombres (pestana que abre despues: el relay no los guarda), con null o con
  // la lista en el tope (puede estar cortada), queda lo del cliente
  assert.equal(correctProModsFlags(flags, undefined), flags);
  assert.equal(correctProModsFlags(flags, { ets2: null, ats: null }), flags);
  const tope = Array.from({ length: ACTIVE_MOD_NAMES_MAX }, (_, i) => `mod ${i}`);
  assert.equal(correctProModsFlags(flags, { ets2: tope, ats: tope }), flags);
  // nunca prende, y pasa de largo lo que no es un objeto
  assert.deepEqual(correctProModsFlags({ ets2: { promods: false } }, { ets2: ['ProMods Map Package'] }), { ets2: { promods: false } });
  assert.equal(correctProModsFlags(null, falso), null);
  assert.deepEqual(correctProModsFlags({ ets2: null, ats: null }, falso), { ets2: null, ats: null });
});

test('holdDetectedMods: el hueco sin lista de mods al rearrancar el juego no tira la variante', () => {
  const { holdDetectedMods } = require('./pure.js');
  const c2c = { c2c: true, promods_canada: false, canada_expansion: true };
  const antes = { ets2: null, ats: c2c };
  // Log del 10-10: el juego reescribe game.log.txt y ats vuelve a null 40 s.
  assert.deepEqual(holdDetectedMods(antes, { ets2: null, ats: null }), { ets2: null, ats: c2c });
  // Un perfil sin mods trae flags en false, no null: eso si cambia.
  const sinMods = { c2c: false, promods_canada: false, canada_expansion: false };
  assert.deepEqual(holdDetectedMods(antes, { ets2: null, ats: sinMods }), { ets2: null, ats: sinMods });
  // Sin deteccion previa sigue null (la web usa el selector manual).
  assert.deepEqual(holdDetectedMods(null, { ets2: null, ats: null }), { ets2: null, ats: null });
  assert.equal(holdDetectedMods(antes, null), null);
});

test('deliverySummary: pago, xp, distancia, tiempo, dano y lo pagado en el viaje', () => {
  const { deliverySummary, formatGameMinutes } = require('./pure.js');
  const s = deliverySummary({ jobDeliveredRevenue: 61158, jobEarnedXp: 812, jobDeliveredDistanceKm: 402, jobDeliveryTime: 205,
    jobCargoDamage: 0.034, jobSrc: 'Oxnard', jobDst: 'Los Angeles', jobCargo: 'Lumber' }, { fines: 250, tolls: 0 });
  assert.equal(s.route, 'Oxnard → Los Angeles');
  assert.equal(s.cargo, 'Lumber');
  assert.deepEqual(s.rows.map(r => r[0]), ['deliveredPay', 'deliveredXp', 'deliveredDistance', 'deliveredTime', 'cargoDamage', 'fines']);
  assert.ok(Math.abs(s.rows[4][2] - 3.4) < 1e-9);
  assert.equal(formatGameMinutes(205), '3 h 25 min');
  assert.equal(formatGameMinutes(45, 'Std.', 'Min.'), '45 Min.');
});

test('deliverySummary: un cliente viejo sin xp ni dano muestra igual el pago', () => {
  const { deliverySummary } = require('./pure.js');
  const s = deliverySummary({ jobDelivered: true });
  assert.deepEqual(s.rows, [['deliveredPay', 'money', 0]]);
  assert.equal(s.route, null);
  assert.equal(deliverySummary(null), null);
});

test('deliverySummary: un bus lleva sus paradas con la hora y lo tarde, y los pasajeros', () => {
  const { deliverySummary, createBusJobMemory } = require('./pure.js');
  // La linea del game.log del 13-11: Brussels -> Duisburg -> Dortmund -> Kassel,
  // con las llegadas reales de Duisburg y Dortmund (esta, 5 minutos tarde).
  const datos = { onJob: true, cityDst: 'Kassel', cityDstId: 'kassel', bus: { stage: 2, stops: [
    { id: 'brussel', name: 'Brussels', departurePlanned: 355575, departureActual: 355575, boardingPlanned: 34 },
    { id: 'duisburg', name: 'Duisburg', arrivalPlanned: 355775, arrivalActual: 355757, boardingPlanned: 47 },
    { id: 'dortmund', name: 'Dortmund', arrivalPlanned: 355845, arrivalActual: 355850, boardingPlanned: 50 },
    { id: 'kassel', name: 'Kassel', arrivalPlanned: 356040 }] } };
  const memoria = createBusJobMemory();
  memoria.push(datos);
  // La entrega: el plugin ya borro la tabla de paradas.
  memoria.push({ onJob: false, event: { jobDelivered: true } });
  const bus = memoria.take();
  const s = deliverySummary({ jobDeliveredRevenue: 6420, jobCargoDamage: 0, jobSrc: 'Brussels', jobDst: 'Kassel' }, {}, bus);
  assert.deepEqual(s.rows.map(r => r[0]), ['deliveredPay', 'deliveredPassengers']);
  assert.equal(s.rows[1][2], 131);
  assert.deepEqual(s.stops, [
    { name: 'Brussels', kind: 'departure', time: 355575, late: 0 },
    { name: 'Duisburg', kind: 'arrival', time: 355757, late: 0 },
    { name: 'Dortmund', kind: 'arrival', time: 355850, late: 5 },
    { name: 'Kassel', kind: 'arrival', time: 356040, late: 0 }]);
  // Se toma una vez: la proxima entrega no lleva estas paradas.
  assert.equal(memoria.take(), null);
  // Un trabajo de camion despues de un bus la olvida.
  memoria.push(datos);
  memoria.push({ onJob: true, cityDst: 'Praga', cityDstId: 'praga' });
  assert.equal(memoria.take(), null);
  // Sin bus, la tarjeta de siempre (con el dano de la carga).
  assert.equal(deliverySummary({ jobCargoDamage: 0 }).stops, null);
  assert.ok(deliverySummary({ jobCargoDamage: 0 }).rows.some(r => r[0] === 'cargoDamage'));
});

test('truckSizeSetting: de 1 a 3 en pasos de 0.25, lo raro vuelve al tamano normal', () => {
  const { truckSizeSetting } = require('./pure.js');
  assert.equal(truckSizeSetting(undefined), 1);
  assert.equal(truckSizeSetting('2.1'), 2);
  assert.equal(truckSizeSetting(5), 3);
  assert.equal(truckSizeSetting(0.2), 1);
  assert.equal(truckSizeSetting('x'), 1);
  assert.equal(truckSizeSetting(1.4), 1.5);
});

test('waypointEta: abajo del ETA del juego, horas de juego; abajo del real, tiempo real', () => {
  const { waypointEta } = require('./pure.js');
  // el waypoint sobre la ruta del juego: el mismo ETA que el juego, no el
  // tiempo real (antes "1h 30m" abajo de "17h 40m", Discord 13-10)
  const own = { seconds: 3000, worldM: 75000 };
  let r = waypointEta({ viaKm: 1588.7, gameKm: 1588.7, gameEtaSeconds: 63600, realEtaSeconds: 3180, own });
  assert.equal(r.gameSeconds, 63600);
  assert.equal(r.realSeconds, 3180);
  // un desvio de 100 km: los dos del juego estirados al mismo ritmo
  r = waypointEta({ viaKm: 1100, gameKm: 1000, gameEtaSeconds: 40000, realEtaSeconds: 2000, own });
  assert.ok(Math.abs(r.gameSeconds - 44000) < 1e-6);
  assert.ok(Math.abs(r.realSeconds - 2200) < 1e-6);
  // el juego sin ETA real todavia: el suyo sale igual, el real de nuestra ruta
  r = waypointEta({ viaKm: 500, gameKm: 400, gameEtaSeconds: 20000, realEtaSeconds: null, own });
  assert.equal(r.gameSeconds, 25000);
  assert.equal(r.realSeconds, 3000);
  // sin GPS del juego ni ruta nuestra, o sin distancia: nada
  assert.deepEqual(waypointEta({ viaKm: 500, gameKm: 0, gameEtaSeconds: 0, own: null }), { gameSeconds: null, realSeconds: null });
  assert.deepEqual(waypointEta({ viaKm: null, gameKm: 400, gameEtaSeconds: 20000, own }), { gameSeconds: null, realSeconds: null });
});

test('waypointEta: con el GPS del juego, el real sale del ETA real (16-10)', () => {
  const { waypointEta } = require('./pure.js');
  // Saliendo de Sioux Falls: el juego 224,6 mi y 4h 1m, el ETA real 0h 15m,
  // nuestra ruta por el waypoint 233,9 mi.
  const MI = 1.609344;
  const r = waypointEta({ viaKm: 233.9 * MI, gameKm: 224.6 * MI, gameEtaSeconds: 14460, realEtaSeconds: 900,
    own: { seconds: 1200, worldM: 18800 } });
  assert.ok(Math.abs(r.realSeconds - 900 * 233.9 / 224.6) < 1e-6);
  assert.ok(Math.abs(r.gameSeconds - 14460 * 233.9 / 224.6) < 1e-6);
});

test('waypointEta: sin GPS del juego, de nuestra ruta y no de un ritmo viejo (Discord, 07-11)', () => {
  const { waypointEta } = require('./pure.js');
  // Un waypoint solo en la app y el GPS del juego vacio: 32,2 mi por la I-10 hasta
  // Exit 121, 2581 m de mundo y 123 s por el grafo. Con el ritmo que quedo de
  // antes (77 km/h, una ciudad) y el reloj a 1:18 decia "0h 40m" y "12h 0m".
  const MI = 1.609344;
  const own = { seconds: 123, worldM: 2581 };
  const viaKm = 32.2 * MI;
  const r = waypointEta({ viaKm, gameKm: 0, gameEtaSeconds: 0, realEtaSeconds: null, own });
  assert.equal(r.realSeconds, 123);
  assert.ok(Math.abs(r.gameSeconds - 123 * viaKm * 1000 / 2581) < 1e-6);
  assert.ok(r.gameSeconds > 35 * 60 && r.gameSeconds < 50 * 60);
  // el GPS del juego en el remolque (2 km contra 300): tampoco sirve
  const remolque = waypointEta({ viaKm: 300, gameKm: 2, gameEtaSeconds: 600, realEtaSeconds: 30, own: { seconds: 800, worldM: 15000 } });
  assert.equal(remolque.realSeconds, 800);
  assert.ok(Math.abs(remolque.gameSeconds - 800 * 20) < 1e-6);
  // Saliendo de una ciudad la escala es la de la ruta, no la del reloj de ahora:
  // 500 m a 1:3 y 2000 m a 1:20 son 41,5 km del juego, 16,6 por metro.
  const saliendo = waypointEta({ viaKm: 41.5, gameKm: 0, own: { seconds: 120, worldM: 2500 } });
  assert.ok(Math.abs(saliendo.gameSeconds - 120 * 16.6) < 1e-6);
  // ya en el destino: 0, no "calculando"
  assert.deepEqual(waypointEta({ viaKm: 0, gameKm: 0, own: { seconds: 0, worldM: 0 } }), { gameSeconds: 0, realSeconds: 0 });
});

test('routeTimeAhead: lo que falta por los tiempos del grafo', () => {
  const { routeTimeAhead, ROUTE_TIME_DEFAULT_KMH } = require('./pure.js');
  const aristas = { '1-2': 10, '2-3': 30 };
  const tiempo = (a, b) => (aristas[`${a}-${b}`] ?? null);
  // Del nodo 1 al 2, 1000 m con un punto en el medio; del 2 al 3, otros 1000 m.
  const ruta = [[0, 0, 0, 0, 1], [300, 400, 0, 0, null], [300, 900, 0, 0, 2], [300, 1900, 0, 0, 3]];
  assert.deepEqual(routeTimeAhead(ruta, tiempo), { seconds: 40, worldM: 2000 });
  // El camion a 100 m del nodo 2: esos 100 m, al ritmo de la arista que sigue
  const recortada = [[300, 800, 0, 0, null], [300, 900, 0, 0, 2], [300, 1900, 0, 0, 3]];
  const r = routeTimeAhead(recortada, tiempo);
  assert.equal(r.worldM, 1100);
  assert.ok(Math.abs(r.seconds - (30 + 100 * 30 / 1000)) < 1e-9);
  // Del ultimo nodo al waypoint, lo mismo
  const alFinal = routeTimeAhead([[300, 900, 0, 0, 2], [300, 1900, 0, 0, 3], [300, 2100, 0, 0, null]], tiempo);
  assert.ok(Math.abs(alFinal.seconds - (30 + 200 * 30 / 1000)) < 1e-9);
  // En la ultima arista, sin ninguna entera: al ritmo del grafo sin tiempos
  const sinArista = routeTimeAhead([[300, 400, 0, 0, null], [300, 900, 0, 0, 2]], tiempo);
  assert.ok(Math.abs(sinArista.seconds - 500 * 3.6 / ROUTE_TIME_DEFAULT_KMH) < 1e-9);
  // Una arista de 2 m no alcanza para sacar un ritmo: 1 s en 2 m daria 1000 s
  // para los 2 km que faltan (el tiempo de cada arista viene redondeado).
  const corta = routeTimeAhead([[0, 0, 0, 0, null], [0, 2000, 0, 0, 7], [0, 2002, 0, 0, 8]], () => 1);
  assert.ok(Math.abs(corta.seconds - (1 + 2000 * 3.6 / ROUTE_TIME_DEFAULT_KMH)) < 1e-9);
  // Una arista que no esta en el grafo cuenta como lo que no se midio
  const sinTiempo = routeTimeAhead(ruta, (a) => (a === 1 ? null : 30));
  assert.ok(Math.abs(sinTiempo.seconds - 60) < 1e-9);
  // Un solo punto, o sin ruta
  assert.deepEqual(routeTimeAhead([[0, 0, 0, 0, 1]], tiempo), { seconds: 0, worldM: 0 });
  assert.equal(routeTimeAhead(null, tiempo), null);
  assert.equal(routeTimeAhead([], tiempo), null);
});

test('waypointLegMeters: desde el camion hasta el final del tramo de cada waypoint', () => {
  const { waypointLegMeters } = require('./pure.js');
  // El camion en (0, 0); el tramo 0 llega al waypoint 1 en (300, 400), el 1
  // al waypoint 2 en (300, 1400) y el 2 al destino del trabajo en (1300, 1400).
  const ruta = [[0, 0, 0, 0, null, 0], [300, 400, 0, 0, null, 0],
    [300, 900, 0, 0, null, 1], [300, 1400, 0, 0, null, 1], [1300, 1400, 0, 0, null, 2]];
  assert.deepEqual(waypointLegMeters(ruta, 2), { legs: [500, 1500], total: 2500 });
  // sin trabajo el ultimo waypoint es el destino: su tramo es la ruta entera
  assert.deepEqual(waypointLegMeters(ruta.slice(0, 4), 2), { legs: [500, 1500], total: 1500 });
  // el camion ya paso el waypoint 1 y todavia no se saco: 0, no null
  const pasado = [[300, 600, 0, 0, null, 1], [300, 900, 0, 0, null, 1], [300, 1400, 0, 0, null, 1]];
  assert.deepEqual(waypointLegMeters(pasado, 2), { legs: [0, 800], total: 800 });
  // un tramo que no esta en la ruta, o sin ruta: null
  assert.deepEqual(waypointLegMeters(ruta.slice(0, 2), 2), { legs: [500, null], total: 500 });
  assert.deepEqual(waypointLegMeters(null, 2), { legs: [null, null], total: null });
});

test('waypointLegEtas: el juego por los km del juego, el real por los metros manejados (Discord, 17-10)', () => {
  const { waypointLegEtas, waypointEta } = require('./pure.js');
  // Saliendo de la ciudad: hasta el waypoint 1 hay 2 km de mundo, 1 adentro
  // de la ciudad (1:3) y 1 afuera (1:20), 23 km del juego. Despues 48 km de
  // mundo de ruta hasta el destino: 50 km de mundo y 983 km del juego.
  const total = { worldM: 50000, km: 983 };
  const eta = waypointEta({ viaKm: 983, gameKm: 960, gameEtaSeconds: 40000, realEtaSeconds: 2400 });
  const [uno, dos] = waypointLegEtas([{ worldM: 2000, km: 23 }, { worldM: 50000, km: 983 }], total, eta);
  assert.equal(uno.km, 23);
  assert.ok(Math.abs(uno.gameSeconds - eta.gameSeconds * 23 / 983) < 1e-6);
  // el real por los metros de mundo: por los km del juego daria la mitad
  assert.ok(Math.abs(uno.realSeconds - eta.realSeconds * 2000 / 50000) < 1e-6);
  assert.ok(uno.realSeconds > eta.realSeconds * 23 / 983 * 1.5);
  // el ultimo waypoint (el destino, sin trabajo) da lo mismo que la fila "via waypoint"
  assert.ok(Math.abs(dos.gameSeconds - eta.gameSeconds) < 1e-6);
  assert.ok(Math.abs(dos.realSeconds - eta.realSeconds) < 1e-6);
  // sin ETA real todavia: el del juego sale igual, el real no
  const [sinReal] = waypointLegEtas([{ worldM: 2000, km: 23 }], total, { gameSeconds: 40000, realSeconds: null });
  assert.equal(sinReal.realSeconds, null);
  assert.ok(sinReal.gameSeconds > 0);
  // un tramo que no se sabe, o una ruta de largo 0 (ya en el destino)
  assert.deepEqual(waypointLegEtas([null], total, eta), [null]);
  assert.deepEqual(waypointLegEtas([{ worldM: 0, km: 0 }], { worldM: 0, km: 0 }, { gameSeconds: 0, realSeconds: 0 }),
    [{ km: 0, gameSeconds: 0, realSeconds: 0 }]);
});

test('createCityScale: adentro de las cajas de ciudad el juego va a 1:3', () => {
  const { createCityScale, CITY_SCALE, waypointEta } = require('./pure.js');
  assert.equal(CITY_SCALE, 3);
  // Una ciudad de 2 km x 2 km con la esquina en (0, 0), y otra caja chica
  // que cruza el borde de una celda de la grilla.
  const escala = createCityScale([[0, 0, 2000, 2000], [2950, 950, 100, 100]], { outside: 20, margin: 0 });
  assert.equal(escala.at(1000, 1000), 3);
  assert.equal(escala.at(2000, 2000), 3);   // el borde es ciudad
  assert.equal(escala.at(2001, 1000), 20);
  assert.equal(escala.at(-1, 1000), 20);
  assert.equal(escala.at(3020, 1020), 3);   // la chica, del otro lado de la celda
  // Rockford (Discord, 14-10): 2 km de calles adentro de la ciudad. A 1:20
  // eran 40 km (24,9 mi) contra los 4,0 mi del juego; a 1:3, 6 km.
  const calles = [[100, 1900], [100, 1100], [600, 400], [1300, 300], [1400, 380]];
  const mundo = calles.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - calles[i][0], p[1] - calles[i][1]), 0);
  assert.ok(Math.abs(escala.pathMeters(calles) - mundo * 3) < 1e-6);
  // y con el km corregido, la fila "via waypoint" sigue al ETA del juego
  // (antes caia al ritmo real porque 4 mi < 25 % de 25,5 mi)
  const viaKm = escala.pathMeters(calles) / 1000;
  const eta = waypointEta({ viaKm, gameKm: viaKm * 1.02, gameEtaSeconds: 1200 });
  assert.ok(Math.abs(eta.gameSeconds - 1200 / 1.02) < 1e-6);
  // Una recta de la ruta que entra a la ciudad: cada parte a su escala, no
  // toda del lado de su punto medio. 1000 m afuera y 500 adentro.
  assert.ok(Math.abs(escala.pathMeters([[-1000, 1000], [500, 1000]]) - (1000 * 20 + 500 * 3)) < 1e-6);
  // Hasta un tope de metros de mundo (la distancia al proximo giro): corta
  // el tramo a la mitad si hace falta.
  assert.ok(Math.abs(escala.pathMeters([[100, 100], [100, 600], [100, 1600]], 800) - 800 * 3) < 1e-6);
  assert.ok(Math.abs(escala.pathMeters([[2100, 0], [2100, 300], [2100, 1300]], 800) - 800 * 20) < 1e-6);
  // Sin areas (POIs de antes, o bajando todavia): todo a la escala de la
  // ruta, como antes.
  const sinAreas = createCityScale(null, { outside: 19 });
  assert.equal(sinAreas.at(1000, 1000), 19);
  assert.ok(Math.abs(sinAreas.pathMeters(calles) - mundo * 19) < 1e-6);
  assert.equal(sinAreas.pathMeters(null), 0);
  assert.equal(sinAreas.pathMeters([[0, 0]]), 0);
  // Filas raras (lado en 0, cortas) no rompen nada ni hacen ciudad.
  assert.equal(createCityScale([[0, 0, 0, 100], [5, 5], null], { outside: 20 }).at(0, 50), 20);
});

test('createCityScale: con gapM, un hueco corto entre dos cajas de la misma ciudad es ciudad', () => {
  const { createCityScale, CITY_GAP_M } = require('./pure.js');
  assert.equal(CITY_GAP_M, 0); // apagado desde el 17-10 (Sidney NE): ver el test de las cajas con margen
  // Rockford (Discord, 14-10): de la caja del oeste (hasta x = 27389) a la
  // del este (desde x = 27654) hay 265 m de calle sin caja, y el GPS del
  // juego decia 4,0 mi: todo a 1:3. Con el hueco a 1:20 serian 6,6.
  const escala = createCityScale([[26841, -20470, 548, 1319], [27654, -19953, 578, 855]], { outside: 20, gapM: 500, margin: 0 });
  const cruce = [[27000, -19940], [27389, -19940], [27654, -19940], [28000, -19940]];
  assert.ok(Math.abs(escala.pathMeters(cruce) - 1000 * 3) < 1e-6);
  // Hasta el proximo giro, adentro del hueco: el hueco ya cuenta como ciudad
  // aunque el tope corte antes de la otra caja.
  assert.ok(Math.abs(escala.pathMeters(cruce, 500) - 500 * 3) < 1e-6);
  // Un hueco largo (otra ciudad, o la ruta entre dos barrios lejos) no.
  const lejos = createCityScale([[0, 0, 1000, 1000], [1800, 0, 1000, 1000]], { outside: 20, gapM: 500, margin: 0 });
  assert.ok(Math.abs(lejos.pathMeters([[500, 500], [2300, 500]]) - (500 * 3 + 800 * 20 + 500 * 3)) < 1e-6);
  // Las puntas no se rellenan: salir de la ciudad sigue a 1:20 desde la caja,
  // y arrancar afuera tambien.
  assert.ok(Math.abs(lejos.pathMeters([[500, 500], [1300, 500]]) - (500 * 3 + 300 * 20)) < 1e-6);
  assert.ok(Math.abs(lejos.pathMeters([[-200, 500], [500, 500]]) - (200 * 20 + 500 * 3)) < 1e-6);
});

test('createCityScale: las cajas cuentan 30 m mas de cada lado y los huecos van a 1:20 (Sidney NE, 17-10)', () => {
  const { createCityScale, CITY_MARGIN_M } = require('./pure.js');
  assert.equal(CITY_MARGIN_M, 30);
  // Gargamosch midio el GPS del juego a EliMax en tres puntos de la US-385
  // (7, 5 y 2 mi). Con los huecos de 150, 210 y 200 m entre cajas rellenos
  // a 1:3 la app decia 3,1, 1,9 y 0,8; asi da 7,1, 4,9 y 2,1.
  const escala = createCityScale([[0, 0, 100, 100], [300, 0, 100, 100]], { outside: 20, step: 1 });
  assert.equal(escala.at(129, 50), 3);
  assert.equal(escala.at(131, 50), 20);
  assert.equal(escala.at(-29, 50), 3);
  assert.equal(escala.at(50, 131), 20);
  // de una caja a la otra: 80 m de ciudad, 140 m del hueco a 1:20, 80 de ciudad
  assert.ok(Math.abs(escala.pathMeters([[50, 50], [350, 50]]) - (160 * 3 + 140 * 20)) < 1e-6);
  // dos cajas a menos de 60 m quedan pegadas
  const pegadas = createCityScale([[0, 0, 100, 100], [150, 0, 100, 100]], { outside: 20, step: 1 });
  assert.ok(Math.abs(pegadas.pathMeters([[50, 50], [200, 50]]) - 150 * 3) < 1e-6);
});

test('createCityScale: el primer tramo de la ruta recortada se mide cada vez', () => {
  const { createCityScale } = require('./pure.js');
  const escala = createCityScale([[0, 0, 1000, 1000]], { outside: 20, margin: 0 });
  // Un tramo largo que sale de la ciudad: 500 m adentro, 500 afuera.
  const fin = [1500, 500];
  const ruta = [[0, 500], [500, 500], fin];
  assert.ok(Math.abs(escala.pathMeters(ruta) - (500 * 3 + 500 * 3 + 500 * 20)) < 1e-6);
  // El camion ya salio de la ciudad: la ruta recortada arranca en (1200,
  // 500) y el primer tramo, el mismo punto final, ya es todo de afuera.
  assert.ok(Math.abs(escala.pathMeters([[1200, 500], fin]) - 300 * 20) < 1e-6);
});

test('useOwnRemaining: el GPS del juego apuntando al remolque no cuenta como llegada', () => {
  const { useOwnRemaining } = require('./pure.js');
  assert.equal(useOwnRemaining(0.1, 820), true);   // freight market: el juego va al remolque
  assert.equal(useOwnRemaining(0, 50), true);      // el juego sin ruta todavia
  assert.equal(useOwnRemaining(780, 820), false);  // las dos parecidas: manda el juego
  assert.equal(useOwnRemaining(0.3, 0.5), false);  // cerca del destino
  assert.equal(useOwnRemaining(5, null), false);   // sin ruta nuestra
});

test('foldText: buscar sin tildes encuentra las ciudades con tildes', () => {
  const { foldText } = require('./pure.js');
  assert.equal(foldText('Kraków'), 'krakow');
  assert.equal(foldText('Zürich'), 'zurich');
  assert.equal(foldText('Wrocław'), 'wroclaw');
  assert.equal(foldText('Târgu Mureș'), 'targu mures');
  assert.equal(foldText('Strzelce Krajeńskie'), 'strzelce krajenskie');
  assert.equal(foldText('Tromsø'), 'tromso');
  assert.equal(foldText(null), '');
});

test('createMissingCompanyWatch: reporta la empresa que falta donde se carga y donde se entrega', () => {
  const { createMissingCompanyWatch } = require('./pure.js');
  const conocidas = new Set(['eddys|gulfport']);
  const known = (token, _name, city) => conocidas.has(`${token}|${city}`);
  const w = createMissingCompanyWatch();
  const job = { onJob: true, jobMarket: 'cargo_market', companySrcId: 'homburg', companySrc: 'Homburg Freight', citySrcId: 'gulfport', citySrc: 'Gulfport',
                companyDstId: 'nuevo_dst', companyDst: 'Nueva', cityDstId: 'meridian', cityDst: 'Meridian' };
  assert.deepEqual(w.tick({ ...job, isCargoLoaded: false }, { x: 10, z: 20 }, known), []);
  const carga = w.tick({ ...job, isCargoLoaded: true }, { x: 11.4, z: 20.6 }, known);
  assert.deepEqual(carga, [{ kind: 'pickup', company: 'homburg', companyName: 'Homburg Freight', city: 'gulfport', cityName: 'Gulfport', x: 11, z: 21 }]);
  w.tick({ ...job, isCargoLoaded: true }, { x: 500, z: 600 }, known);
  // el pulso de entrega llega con el trabajo ya borrado
  const entrega = w.tick({ onJob: false, event: { jobDelivered: true } }, { x: 900, z: 950 }, known);
  assert.deepEqual(entrega, [{ kind: 'dest', company: 'nuevo_dst', companyName: 'Nueva', city: 'meridian', cityName: 'Meridian', x: 900, z: 950 }]);
  // el mismo pulso en el tick siguiente no repite
  assert.deepEqual(w.tick({ onJob: false, event: { jobDelivered: true } }, { x: 900, z: 950 }, known), []);
});

test('createMissingCompanyWatch: freight market al enganchar, empresas conocidas y repetidas no', () => {
  const { createMissingCompanyWatch } = require('./pure.js');
  const known = (token) => token === 'eddys';
  const w = createMissingCompanyWatch();
  const job = { onJob: true, jobMarket: 'freight_market', isCargoLoaded: true, companySrcId: 'homburg', citySrcId: 'gulfport', companyDstId: 'eddys', cityDstId: 'gulfport' };
  w.tick({ ...job, trailerAttached: false }, { x: 1, z: 2 }, known);
  assert.equal(w.tick({ ...job, trailerAttached: true }, { x: 3, z: 4 }, known)[0].kind, 'pickup');
  // destino conocido: nada
  assert.deepEqual(w.tick({ onJob: false, event: { jobDelivered: true } }, { x: 5, z: 6 }, known), []);
  // en cargo market enganchar un remolque propio no es cargar
  const w2 = createMissingCompanyWatch();
  const propio = { ...job, jobMarket: 'cargo_market', isCargoLoaded: false };
  w2.tick({ ...propio, trailerAttached: false }, { x: 1, z: 2 }, known);
  assert.deepEqual(w2.tick({ ...propio, trailerAttached: true }, { x: 3, z: 4 }, known), []);
  // otra vez la misma empresa: una sola vez por pagina
  w.tick({ ...job, trailerAttached: false }, { x: 1, z: 2 }, known);
  assert.deepEqual(w.tick({ ...job, trailerAttached: true }, { x: 3, z: 4 }, known), []);
});

test('ajustes: una pestana solo escribe lo que cambio ella (no pisa lo de otra)', () => {
  const base = { truckSize: 1, useImperial: false, btnLayout: { panels: { a: { x: 1 } } } };
  // nada cambio: no escribe nada
  assert.deepEqual(settingsChangedKeys(base, JSON.parse(JSON.stringify(base))), []);
  // cambio las unidades: solo esa clave, aunque otra pestana haya cambiado truckSize en el guardado
  assert.deepEqual(settingsChangedKeys(base, { ...base, useImperial: true }), ['useImperial']);
  // objetos mutados en el lugar se comparan por contenido
  assert.deepEqual(settingsChangedKeys(base, { ...base, btnLayout: { panels: { a: { x: 2 } } } }), ['btnLayout']);
  // sin base (todavia cargando): todo, como antes
  assert.deepEqual(settingsChangedKeys(null, { truckSize: 2, useImperial: true }), ['truckSize', 'useImperial']);
});

test('poiRelative: adelante, atras y al costado segun el rumbo del juego', () => {
  // rumbo 0 = norte = z negativo
  assert.equal(poiRelative(0, 0, 0, 0, -500).side, 'ahead');
  assert.equal(poiRelative(0, 0, 0, 0, 500).side, 'behind');
  assert.equal(poiRelative(0, 0, 0, 500, 0).side, 'side');
  assert.ok(Math.abs(poiRelative(0, 0, 0, 500, 0).rel - 90) < 1e-9); // al este = derecha
  // yendo al este (90), algo al este esta adelante y al oeste atras
  assert.equal(poiRelative(0, 0, 90, 800, 50).side, 'ahead');
  assert.equal(poiRelative(0, 0, 90, -800, 0).side, 'behind');
  assert.equal(poiRelative(0, 0, null, 0, -500), null); // cliente viejo sin rumbo
});

test('pickFuelStop: la de la ruta antes que la mas cercana de atras (Discord, 10-10)', () => {
  // camion en (0,0) yendo al norte; la mas cercana esta 300 m atras
  const stations = [{ x: 0, z: 300, dist: 300 }, { x: 150, z: -2000, dist: 2006 }, { x: 3000, z: -1000, dist: 3162 }];
  const route = [[0, 0], [0, -5000]];
  const conRuta = pickFuelStop(stations, 0, 0, 0, route);
  assert.deepEqual([conRuta.x, conRuta.z, conRuta.why], [150, -2000, 'route']);
  // sin ruta: la mas cercana adelante
  const sinRuta = pickFuelStop(stations, 0, 0, 0, null);
  assert.deepEqual([sinRuta.x, sinRuta.why], [150, 'ahead']);
  // sin rumbo ni ruta: la mas cercana, como antes
  assert.equal(pickFuelStop(stations, 0, 0, null, null).why, 'nearest');
  assert.equal(pickFuelStop([], 0, 0, 0, route), null);
  // una sobre la ruta pero muy lejos no gana a una cercana al costado adelante
  const lejos = [{ x: 600, z: -800, dist: 1000 }, { x: 0, z: -40000, dist: 40000 }];
  const elegida = pickFuelStop(lejos, 0, 0, 0, [[0, 0], [0, -50000]]);
  assert.deepEqual([elegida.x, elegida.why], [600, 'ahead']);
});

test('stopsAlongRoute: ordena por lo que hay que andar, no por la recta', () => {
  // ruta en L: norte 1000 y despues este; una estacion cerca en recta pero al final
  const route = [[0, 0], [0, -1000], [3000, -1000]];
  const st = stopsAlongRoute(route, [{ x: 2900, z: -1100 }, { x: 100, z: -500 }, { x: 5000, z: 5000 }]);
  assert.deepEqual(st.map(s => s.x), [100, 2900]); // la lejana del recorrido queda fuera
});

test('pickFuelStop: el area de descanso de la otra mano o ya pasada no gana a la de adelante (Grand Island, Discord 19-10)', () => {
  // Camion en (0,0) yendo al este; el primer tramo es corto (hasta el
  // proximo punto de la curva). Un area 200 m atras y 100 m al costado: por
  // la linea queda "sobre la ruta" a 30 m, pero el camino da la vuelta.
  const route = [[0, 0], [30, 0], [5000, 0]];
  const atras = { x: -200, z: 100, dist: 224 };
  const salida = { x: 3000, z: 150, dist: 3004 };
  assert.equal(pickFuelStop([atras, salida], 0, 0, 90, route).x, -200); // sin el camino
  const reach = (st) => ({ [-200]: 2800, 600: 3000, 3000: 3200 })[st.x];
  const sinVolver = pickFuelStop([atras, salida], 0, 0, 90, route, 3, 1500, { reach });
  assert.deepEqual([sinVolver.x, sinVolver.why], [3000, 'route']);
  // Una a 600 m adelante pero de la otra mano (el camino da la vuelta en la
  // salida siguiente: 3 km) y otra a 3 km, en la salida
  const otraMano = { x: 600, z: 100, dist: 608 };
  const stations = [atras, otraMano, salida];
  assert.equal(pickFuelStop([otraMano, salida], 0, 0, 90, route).x, 600); // sin el camino, la de la otra mano
  const elegida = pickFuelStop(stations, 0, 0, 90, route, 3, 1500, { reach });
  assert.deepEqual([elegida.x, elegida.why], [3000, 'route']);
  // Sin ruta no hay a donde volver: gana la de menos camino aunque haya que
  // dar la vuelta (3000 m contra 3200)
  const soloAdelante = pickFuelStop([otraMano, salida], 0, 0, 90, null, 3, 1500, { reach });
  assert.deepEqual([soloAdelante.x, soloAdelante.why], [600, 'ahead']);
  // La de la otra mano no da el tope: con ella, la de la salida (a 3500 m,
  // pasado 608 * 3 + 1500) quedaba afuera
  const lejana = { x: 3500, z: 150, dist: 3503 };
  const conTope = pickFuelStop([otraMano, lejana], 0, 0, 90, route, 3, 1500, { reach: (st) => ({ 600: 3000, 3500: 3600 })[st.x] });
  assert.deepEqual([conTope.x, conTope.why], [3500, 'route']);
  // Pero si la otra queda tan lejos que ir y volver por la vuelta sale menos,
  // la de la vuelta (2 * 3000 - 600 contra 2 * 6200 - 6000)
  const muyLejos = { x: 6000, z: 150, dist: 6002 };
  const conVuelta = pickFuelStop([otraMano, muyLejos], 0, 0, 90, [[0, 0], [30, 0], [9000, 0]], 3, 1500, { reach: (st) => ({ 600: 3000, 6000: 6200 })[st.x] });
  assert.equal(conVuelta.x, 600);
  // Sin camino a ninguna, la de siempre
  const sinCamino = pickFuelStop([otraMano, salida], 0, 0, 90, route, 3, 1500, { reach: () => null });
  assert.deepEqual([sinCamino.x, sinCamino.why], [600, 'route']);
});

test('pickFuelStop: con el camino, la de al costado le gana a la de adelante lejos (Austin, ATS)', () => {
  // Camion en (0,0) yendo al este, ruta que dobla al norte enseguida. Una
  // estacion a 550 m al sur (al costado, fuera de la ruta: 750 m por el
  // camino) y otra 3,6 km adelante (5,2 km por el camino). Por el rumbo
  // ganaba la de adelante.
  const route = [[0, 0], [200, 0], [200, -6000]];
  const costado = { x: 100, z: 540, dist: 549 };
  const adelante = { x: 3600, z: -300, dist: 3612 };
  const camino = { 100: 750, 3600: 5200 };
  const reach = (st) => camino[st.x];
  assert.equal(pickFuelStop([costado, adelante], 0, 0, 90, route).x, 3600); // sin el camino
  const elegida = pickFuelStop([costado, adelante], 0, 0, 90, route, 3, 1500, { reach });
  assert.deepEqual([elegida.x, elegida.why], [100, 'near']);
  // Si la de al costado obliga a dar la vuelta (camino de 3 km), queda la de adelante
  camino[100] = 3000;
  assert.equal(pickFuelStop([costado, adelante], 0, 0, 90, route, 3, 1500, { reach }).x, 3600);
  // Y por poco no se cambia (switchM): 3600 contra 4500 de costo
  camino[100] = 1800; camino[3600] = 2250;
  assert.equal(pickFuelStop([costado, adelante], 0, 0, 90, route, 3, 1500, { reach }).x, 3600);
});

test('pickFuelStop: entre dos sobre la ruta, la de la mano propia aunque la otra quede mas cerca de la linea (George West, Discord 25-10)', () => {
  // Camion en (0,0) yendo al este por la autopista. Las dos areas quedan
  // "sobre la ruta": la de la otra mano a 166 m de la linea, la de la derecha
  // a 230. Por el camino, la de la otra mano es salir, cruzar el puente y
  // volver (779 m mas que lo que se avanza) y la de la derecha, 388.
  const route = [[0, 0], [30, 0], [5000, 0]];
  const otraMano = { x: 1769, z: -166, dist: 1777 };
  const derecha = { x: 1909, z: 230, dist: 1923 };
  const reach = (st) => ({ 1769: 2548, 1909: 2297 })[st.x];
  assert.equal(pickFuelStop([otraMano, derecha], 0, 0, 90, route).x, 1769); // sin el camino
  // 2 * 2297 - 1909 = 2685 contra 2 * 2548 - 1769 = 3327: 642 menos
  const elegida = pickFuelStop([otraMano, derecha], 0, 0, 90, route, 3, 1500, { reach });
  assert.deepEqual([elegida.x, elegida.why], [1909, 'route']);
  // Con el margen de siempre (1 km) se quedaba la de la otra mano
  assert.equal(pickFuelStop([otraMano, derecha], 0, 0, 90, route, 3, 1500, { reach, switchRouteM: 1000 }).x, 1769);
  // Por menos de switchRouteM no se cambia
  assert.equal(pickFuelStop([otraMano, derecha], 0, 0, 90, route, 3, 1500, { reach: (st) => ({ 1769: 2548, 1909: 2550 })[st.x] }).x, 1769);
});

test('pickFuelStop: el descanso, una que se alcance antes de que se acabe (Discord 22-10)', () => {
  // Camion en (0,0) yendo al este por la ruta. Un area sobre la ruta a 6 km
  // (6,1 por el camino) y otra al costado a 2,8 km (3,3 por el camino). Sin
  // tope gana la de la ruta: ir al costado y volver cuesta mas.
  const route = [[0, 0], [20000, 0]];
  const sobre = { x: 6000, z: -50, dist: 6000 };
  const costado = { x: 2000, z: 2000, dist: 2828 };
  const camino = { 6000: 6100, 2000: 3300 };
  const reach = (st) => camino[st.x];
  const elegir = (maxReachM) => pickFuelStop([costado, sobre], 0, 0, 90, route, 3, 1500, { reach, maxReachM }).x;
  assert.equal(elegir(Infinity), 6000);
  assert.equal(elegir(7000), 6000);  // se llega a la de la ruta
  assert.equal(elegir(5000), 2000);  // no se llega: la que si
  assert.equal(elegir(2000), 2000);  // ninguna: la mas cercana por el camino
  // Sin el camino no hay tope que mirar
  assert.equal(pickFuelStop([costado, sobre], 0, 0, 90, route, 3, 1500, { maxReachM: 2000 }).x, 6000);
  // Entre las que se alcanzan, primero las que no obligan a volver
  const vuelta = { x: 1000, z: 300, dist: 1044 };
  camino[1000] = 4000; // 4 km por el camino para 1 km de recta: dar la vuelta
  assert.equal(pickFuelStop([vuelta, costado, sobre], 0, 0, 90, route, 3, 1500, { reach, maxReachM: 5000 }).x, 2000);
});

test('restReachMeters: los metros de mundo hasta el descanso a 70 km/h', () => {
  const { restReachMeters, REST_REACH_KMH } = require('./pure.js');
  assert.equal(REST_REACH_KMH, 70);
  assert.equal(Math.round(restReachMeters(150, 20)), 8750); // ATS, en la ruta
  assert.equal(Math.round(restReachMeters(90, 3)), 35000);  // en la ciudad el reloj va mas lento
  assert.equal(restReachMeters(null, 20), Infinity);
  assert.equal(restReachMeters(90, 0), Infinity);
});

test('stopInsertIndex: la parada nueva va primero, no despues del destino (Discord, 13-10)', () => {
  const { stopInsertIndex } = require('./pure.js');
  // Sin trabajo, yendo a un pueblo (waypoint 0) 20 km al norte: un solo tramo
  const alPueblo = [[0, 0, 0, 0, null, 0], [0, -10000, 0, 0, null, 0], [0, -20000, 0, 0, null, 0]];
  // la estacion sobre la ruta, o a un costado: antes del pueblo, no despues
  assert.equal(stopInsertIndex(alPueblo, { x: 150, z: -4000 }, 1), 0);
  assert.equal(stopInsertIndex(alPueblo, { x: 5000, z: -4000 }, 1), 0);
  // la de atras tampoco se manda al final
  assert.equal(stopInsertIndex(alPueblo, { x: 0, z: 300 }, 1), 0);
  // Pueblo A (waypoint 0) a 2 km y despues B (waypoint 1); la estacion queda
  // pasando A: entra entre A y B, sin pasar A de largo e ir a buscarlo despues
  const aYb = [[0, 0, 0, 0, null, 0], [0, -2000, 0, 0, null, 0], [0, -8000, 0, 0, null, 1], [0, -20000, 0, 0, null, 1]];
  assert.equal(stopInsertIndex(aYb, { x: 100, z: -6000 }, 2), 1);
  assert.equal(stopInsertIndex(aYb, { x: 100, z: -1000 }, 2), 0);
  // Con trabajo: un waypoint propio y despues el destino del trabajo (tramo 1).
  // La estacion pasando el waypoint va al final de la lista, antes del destino.
  assert.equal(stopInsertIndex(aYb, { x: 100, z: -15000 }, 1), 1);
  // Sin waypoints, sin ruta o con una parada sin posicion: primero
  assert.equal(stopInsertIndex(aYb, { x: 100, z: -6000 }, 0), 0);
  assert.equal(stopInsertIndex(null, { x: 100, z: -6000 }, 2), 0);
  assert.equal(stopInsertIndex(aYb, { x: NaN, z: 0 }, 2), 0);
  // Ruta sin tramos (vieja) o con mas tramos que waypoints: nunca fuera de la lista
  assert.equal(stopInsertIndex([[0, 0], [0, -20000]], { x: 100, z: -6000 }, 2), 0);
  assert.equal(stopInsertIndex([[0, 0, 0, 0, null, 4], [0, -20000, 0, 0, null, 4]], { x: 100, z: -6000 }, 2), 2);
});

test('createRefuelWatch: una vez por carga, no por el ruido ni por gastar', () => {
  const w = createRefuelWatch();
  assert.equal(w.push(300, 1000), false);
  assert.equal(w.push(250, 1000), false); // gastar
  assert.equal(w.push(260, 1000), false); // 10 l: menos que el 8 % de 1000
  assert.equal(w.push(340, 1000), true);  // cargo 90 l
  assert.equal(w.push(400, 1000), false); // la misma carga sigue: no avisa dos veces
  assert.equal(w.push(Number.NaN, 1000), false);
});

test('ciudades repetidas: el estado si los POIs lo traen, si no la ciudad cercana (Discord, 11-10: tres Jackson)', () => {
  const { regionLabel, cityChoiceLabels, citiesMatchingInput } = require('./pure.js');
  const names = { jackson: 'Jackson', jackson_ms: 'Jackson', jackson_tn: 'Jackson', casper: 'Casper', memphis: 'Memphis', vicksburg: 'Vicksburg' };
  const xy = { jackson: [0, 0], jackson_ms: [1000, 1000], jackson_tn: [2000, 0], casper: [50, 50], memphis: [1900, 50], vicksburg: [950, 950] };
  const conEstado = cityChoiceLabels(names, { countries: { jackson: 'wyoming', jackson_ms: 'mississippi', jackson_tn: 'tennessee' } });
  assert.deepEqual([conEstado.jackson, conEstado.jackson_ms, conEstado.jackson_tn], ['Jackson, WY', 'Jackson, MS', 'Jackson, TN']);
  assert.equal(conEstado.casper, 'Casper'); // las de nombre unico, como siempre
  // POIs publicados antes del cambio: sin estado, la ciudad unica mas cercana
  const sinEstado = cityChoiceLabels(names, { coords: (t) => xy[t], near: (c) => `cerca de ${c}` });
  assert.deepEqual([sinEstado.jackson, sinEstado.jackson_ms, sinEstado.jackson_tn],
    ['Jackson (cerca de Casper)', 'Jackson (cerca de Vicksburg)', 'Jackson (cerca de Memphis)']);
  // en ATS, la sigla del token separa a las mellizas de una frontera
  const kc = { kansas_ci_ks: 'Kansas City', kansas_ci_mo: 'Kansas City', st_joseph: 'St. Joseph' };
  const kcXY = { kansas_ci_ks: [0, 0], kansas_ci_mo: [30, 0], st_joseph: [0, -500] };
  assert.deepEqual(cityChoiceLabels(kc, { coords: (t) => kcXY[t], tokenRegions: true }),
    { kansas_ci_ks: 'Kansas City, KS', kansas_ci_mo: 'Kansas City, MO', st_joseph: 'St. Joseph' });
  const tx = cityChoiceLabels({ texarkana: 'Texarkana', texarkana_ar: 'Texarkana', shreveport: 'Shreveport' },
    { coords: () => [0, 0], tokenRegions: true });
  assert.deepEqual([tx.texarkana, tx.texarkana_ar], ['Texarkana (near Shreveport)', 'Texarkana, AR']);
  // en ETS2 no: "_de" no es Delaware
  assert.equal(cityChoiceLabels({ a_de: 'Tours', b: 'Tours' }, { coords: () => [0, 0] }).a_de.includes(', DE'), false);
  // sin nada con que distinguirlas, el token: feo, pero cada una se puede elegir
  const nada = cityChoiceLabels({ a: 'Brest', b: 'brest' });
  assert.notEqual(nada.a, nada.b);
  // en Europa, el pais entero
  assert.deepEqual(cityChoiceLabels({ brest: 'Brest', brect: 'Brest' }, { countries: { brest: 'france', brect: 'belarus' } }),
    { brest: 'Brest, France', brect: 'Brest, Belarus' });
  assert.equal(regionLabel('british_columbia'), 'BC');
  assert.equal(regionLabel('uk'), 'UK');
  assert.equal(regionLabel(undefined), '');
  // lo elegido de la lista es una sola; "jackson" escrito a mano, las tres
  assert.deepEqual(citiesMatchingInput(names, conEstado, 'Jackson, MS'), ['jackson_ms']);
  assert.deepEqual(citiesMatchingInput(names, conEstado, ' jackson '), ['jackson', 'jackson_ms', 'jackson_tn']);
  assert.deepEqual(citiesMatchingInput(names, conEstado, 'casper'), ['casper']);
  assert.deepEqual(citiesMatchingInput(names, conEstado, 'jack'), []);
  assert.deepEqual(citiesMatchingInput(names, conEstado, ''), []);
});

test('restMinutesOf: con la fatiga apagada no hay descanso (panel de docs/dash/, barrido del 21-10)', () => {
  const { restMinutesOf, createFatigue, REST_MINUTES_MAX } = require('./pure.js');
  assert.equal(restMinutesOf({ restStopMinutes: 400 }), 400);
  // El nombre viejo del cliente (<= 1.4.1), tambien en minutos
  assert.equal(restMinutesOf({ restStopSeconds: 90 }), 90);
  assert.equal(restMinutesOf({ restStopMinutes: 30, restStopSeconds: 999 }), 30);
  // Fatiga apagada: 0, o mas de un dia; y sin dato
  assert.equal(restMinutesOf({ restStopMinutes: 0 }), null);
  assert.equal(restMinutesOf({ restStopMinutes: REST_MINUTES_MAX }), null);
  assert.equal(restMinutesOf({ restStopMinutes: 4294967295 }), null);
  assert.equal(restMinutesOf({ restStopMinutes: -5 }), null);
  assert.equal(restMinutesOf({ restStopMinutes: null }), null);
  assert.equal(restMinutesOf({}), null);
  assert.equal(restMinutesOf(null), null);
  // La misma regla que la fatiga del panel de la app
  for (const m of [0, 1, 400, 1439, 1440, 99999]) {
    assert.equal(restMinutesOf({ restStopMinutes: m }) == null, createFatigue().push(m) == null, `con ${m}`);
  }
});

test('gameRouteSeconds: sin ruta en el GPS del juego no hay ETA del juego, ni "0h 0m"', () => {
  const { gameRouteSeconds } = require('./pure.js');
  assert.equal(gameRouteSeconds({ routeTimeSeconds: 5400 }), 5400);
  assert.equal(gameRouteSeconds({ routeTimeSeconds: 0 }), null);
  assert.equal(gameRouteSeconds({ routeTimeSeconds: null }), null);
  assert.equal(gameRouteSeconds({ routeTimeSeconds: -3 }), null);
  assert.equal(gameRouteSeconds({}), null);
  assert.equal(gameRouteSeconds(null), null);
});

test('createRestWatch: dormir cumple la parada de descanso, manejar no', () => {
  const { createRestWatch } = require('./pure.js');
  const w = createRestWatch();
  assert.equal(w.push(300), false);
  assert.equal(w.push(40), false);   // manejando baja
  assert.equal(w.push(0), false);    // fatiga apagada: se ignora
  assert.equal(w.push(660), true);   // durmio
  assert.equal(w.push(660), false);  // no avisa dos veces
  assert.equal(w.push(Number.NaN), false);
});

test('createStatusAlerts: trabajo nuevo solo si aparece con la pagina abierta y recien tomado', () => {
  const { createStatusAlerts } = require('./pure.js');
  const base = { ts: 1000, citySrc: 'Reno', cityDst: 'Elko', cargo: 'Wood', fuel: 500, fuelCapacity: 600, restStopMinutes: 600, trailerAttached: true, plannedDistanceKm: 400 };
  // El trabajo que ya estaba al abrir la pagina no se anuncia.
  let a = createStatusAlerts();
  assert.equal(a.push({ ...base, onJob: true, routeDistanceKm: 200 }).say, null);
  assert.equal(a.push({ ...base, ts: 1001, onJob: true, routeDistanceKm: 199 }).say, null);
  // Uno tomado despues, con todo el camino por delante, si.
  a = createStatusAlerts();
  a.push({ ...base, onJob: false });
  assert.equal(a.push({ ...base, ts: 1001, onJob: true, routeDistanceKm: 395 }).say, 'job_new');
  // Cerrar y abrir el juego: el mismo trabajo no es nuevo.
  a.push({ ...base, ts: 1002, onJob: false });
  assert.equal(a.push({ ...base, ts: 1003, onJob: true, routeDistanceKm: 390 }).say, null);
  // Partida cargada a mitad de camino con el tablero abierto: se espera al
  // GPS del juego y no se anuncia.
  a = createStatusAlerts();
  a.push({ ...base, onJob: false });
  assert.equal(a.push({ ...base, ts: 1001, onJob: true, cityDst: 'Ely', routeDistanceKm: 0 }).say, null);
  assert.equal(a.push({ ...base, ts: 1002, onJob: true, cityDst: 'Ely', routeDistanceKm: 120 }).say, null);
  // Sin GPS nunca: a los 15 s se da por visto, callado.
  a = createStatusAlerts();
  a.push({ ...base, onJob: false });
  a.push({ ...base, ts: 1001, onJob: true, routeDistanceKm: 0 });
  assert.equal(a.push({ ...base, ts: 1020, onJob: true, routeDistanceKm: 0 }).say, null);
  assert.equal(a.push({ ...base, ts: 1021, onJob: true, routeDistanceKm: 395 }).say, null);
  // Freight market: sin remolque enganchado el GPS va al remolque; es nuevo.
  a = createStatusAlerts();
  a.push({ ...base, onJob: false });
  assert.equal(a.push({ ...base, ts: 1001, onJob: true, trailerAttached: false, routeDistanceKm: 3 }).say, 'job_new');
});

test('createStatusAlerts: el aviso de descanso de Ajustes (REST_WARN_OPTIONS)', () => {
  const { createStatusAlerts, REST_WARN_OPTIONS, REST_WARN_DEFAULT, restWarnSetting, restWarnLabel } = require('./pure.js');
  assert.deepEqual(REST_WARN_OPTIONS, [180, 150, 120, 90, 60]);
  assert.equal(REST_WARN_DEFAULT, 150);
  assert.equal(restWarnSetting(undefined), 150);
  assert.equal(restWarnSetting('90'), 90);  // el <select> da texto
  assert.equal(restWarnSetting(100), 150);
  assert.deepEqual(REST_WARN_OPTIONS.map(restWarnLabel), ['3h', '2h 30m', '2h', '1h 30m', '1h']);
  const base = { ts: 1000, onJob: false, fuelCapacity: 600, fuel: 500 };
  // A 60: nada a los 100 minutos, si a los 55
  const a = createStatusAlerts({ restSoonMin: 60 });
  assert.equal(a.push({ ...base, restStopMinutes: 100 }).restSoon, false);
  assert.equal(a.push({ ...base, restStopMinutes: 55 }).say, 'rest_soon');
  // Ya avisado a 150 con 100 por delante: bajarlo a 90 avisa otra vez a los 90
  const b = createStatusAlerts();
  b.push({ ...base, restStopMinutes: 300 });
  assert.equal(b.push({ ...base, restStopMinutes: 100 }).say, 'rest_soon');
  b.setRestSoonMin(90);
  assert.equal(b.push({ ...base, restStopMinutes: 95 }).say, null);
  assert.equal(b.push({ ...base, restStopMinutes: 88 }).say, 'rest_soon');
  // Subirlo con lo que falta adentro del nuevo avisa enseguida
  const c = createStatusAlerts({ restSoonMin: 60 });
  assert.equal(c.push({ ...base, restStopMinutes: 100 }).say, null);
  c.setRestSoonMin(120);
  assert.equal(c.push({ ...base, restStopMinutes: 99 }).say, 'rest_soon');
  // Bajarlo con lo que falta ya por debajo del nuevo no repite
  const d = createStatusAlerts();
  d.push({ ...base, restStopMinutes: 300 });
  assert.equal(d.push({ ...base, restStopMinutes: 50 }).say, 'rest_soon');
  d.setRestSoonMin(60);
  assert.equal(d.push({ ...base, restStopMinutes: 45 }).say, null);
});

test('createStatusAlerts: poco combustible y descanso, una vez cada uno hasta cargar o dormir', () => {
  const { createStatusAlerts } = require('./pure.js');
  const base = { ts: 1000, onJob: false, fuelCapacity: 600, restStopMinutes: 600 };
  const a = createStatusAlerts();
  assert.equal(a.push({ ...base, fuel: 300 }).fuelLow, false);
  let r = a.push({ ...base, fuel: 80, mechanicalWarnings: { fuel: true } });
  assert.equal(r.say, 'fuel_low');
  assert.equal(r.fuelLow, true);
  assert.equal(a.push({ ...base, fuel: 70, mechanicalWarnings: { fuel: true } }).say, null);
  // Carga un poco: la alerta del juego se apaga pero no se rearma.
  assert.equal(a.push({ ...base, fuel: 110, mechanicalWarnings: { fuel: false } }).fuelLow, false);
  assert.equal(a.push({ ...base, fuel: 85, mechanicalWarnings: { fuel: true } }).say, null);
  // Llena el tanque: la proxima vez avisa de nuevo.
  a.push({ ...base, fuel: 600, mechanicalWarnings: { fuel: false } });
  assert.equal(a.push({ ...base, fuel: 80, mechanicalWarnings: { fuel: true } }).say, 'fuel_low');
  // Cliente viejo sin la alerta del juego: el 15 % del tanque.
  const b = createStatusAlerts();
  assert.equal(b.push({ ...base, fuel: 60 }).say, 'fuel_low');

  // Descanso: aviso al bajar de 150 min de juego (antes que el juego, a las
  // ~2 h: Discord 22-10), de nuevo recien despues de dormir.
  const c = createStatusAlerts();
  c.push({ ...base, fuel: 500 });
  assert.equal(c.push({ ...base, fuel: 500, restStopMinutes: 160 }).restSoon, false);
  r = c.push({ ...base, fuel: 500, restStopMinutes: 145 });
  assert.equal(r.say, 'rest_soon');
  assert.equal(r.restSoon, true);
  assert.equal(c.push({ ...base, fuel: 500, restStopMinutes: 30 }).say, null);
  assert.equal(c.push({ ...base, fuel: 500, restStopMinutes: 0 }).restSoon, false); // fatiga apagada
  c.push({ ...base, fuel: 500, restStopMinutes: 660 });
  assert.equal(c.push({ ...base, fuel: 500, restStopMinutes: 80 }).say, 'rest_soon');

  // Dos a la vez: uno por tick. En pausa se guardan.
  const e = createStatusAlerts();
  e.push({ ...base, fuel: 500 });
  assert.equal(e.push({ ...base, paused: true, fuel: 50, restStopMinutes: 20 }).say, null);
  assert.equal(e.push({ ...base, fuel: 50, restStopMinutes: 20 }).say, 'fuel_low');
  assert.equal(e.push({ ...base, fuel: 50, restStopMinutes: 20 }).say, 'rest_soon');
  assert.equal(e.push({ ...base, fuel: 50, restStopMinutes: 20 }).say, null);
});

test('createStopSuggestion: el atajo aparece con la condicion, no si ya hay parada, y cerrado hasta que vuelva', () => {
  const { createStopSuggestion } = require('./pure.js');
  const s = createStopSuggestion();
  assert.equal(s.update({ fuelLow: false, restSoon: false }, []), null);
  assert.equal(s.update({ fuelLow: true, restSoon: true }, []), 'g');       // el combustible primero
  assert.equal(s.update({ fuelLow: true, restSoon: true }, ['g']), 'p');    // ya va a una estacion
  assert.equal(s.update({ fuelLow: true, restSoon: true }, ['g', 'p']), null);
  s.close('g');
  assert.equal(s.update({ fuelLow: true, restSoon: false }, []), null);     // cerrado
  assert.equal(s.update({ fuelLow: false, restSoon: false }, []), null);    // cargo
  assert.equal(s.update({ fuelLow: true, restSoon: false }, []), 'g');      // vuelve a faltar
});

test('gaugeAngle y gaugeScaleMax: la aguja queda en el rango y la escala no salta', () => {
  const { gaugeAngle, gaugeScaleMax } = require('./pure.js');
  assert.equal(gaugeAngle(0, 0, 100), -135);
  assert.equal(gaugeAngle(50, 0, 100), 0);
  assert.equal(gaugeAngle(100, 0, 100), 135);
  assert.equal(gaugeAngle(130, 0, 100), 135);   // pasado: clavada en la punta
  assert.equal(gaugeAngle(-5, 0, 100), -135);
  assert.equal(gaugeAngle(null, 0, 100), -135);
  assert.equal(gaugeAngle(16, 8, 16), 135);
  assert.equal(gaugeScaleMax(820, [500, 1000, 2000]), 1000);
  assert.equal(gaugeScaleMax(1000, [500, 1000, 2000]), 1000);
  assert.equal(gaugeScaleMax(9000, [500, 1000, 2000]), 2000);
  assert.equal(gaugeScaleMax(undefined, [500, 1000, 2000]), 500);
});

test('truckDashLamps: testigos del cuadro, alerta del juego primero y escondidos si no hay dato', () => {
  const { truckDashLamps } = require('./pure.js');
  const d = {
    lights: { blinkerLeft: true, blinkerRight: false, beamLow: true, beamHigh: false, parking: true, hazards: false, beacon: false },
    wipers: false, cruiseControl: true, cruiseControlSpeedKmh: 90, motorBrake: false, retarder: 2, retarderSteps: 3,
    differentialLock: false, parkingBrake: true, liftAxle: false, trailerAttached: true,
    batteryVoltage: 25.6, oilPressure: 60, waterTemperature: 90, airPressure: 120,
    fuel: 300, fuelCapacity: 600, adblue: 40, adblueCapacity: 80,
    mechanicalWarnings: { batteryVoltage: false, oilPressure: false, waterTemperature: true, airPressure: false, fuel: false, adblue: false },
  };
  const l = truckDashLamps(d);
  assert.equal(l.blinkerLeft, true);
  assert.equal(l.beamHigh, false);
  assert.equal(l.cruise, true);
  assert.equal(l.retarder, true);
  assert.equal(l.parkingBrake, true);
  assert.equal(l.waterTemp, true);      // la alerta del juego, aunque marque 90
  assert.equal(l.adblueLow, false);
  // Crucero prendido sin velocidad puesta no es crucero.
  assert.equal(truckDashLamps(Object.assign({}, d, { cruiseControlSpeedKmh: 0 })).cruise, false);
  // Sin retarder, sin AdBlue o sin el dato: el testigo no existe.
  const viejo = truckDashLamps({ lights: {}, retarderSteps: 0, adblueCapacity: 0, adblue: 0, mechanicalWarnings: { adblue: false } });
  assert.equal(viejo.retarder, undefined);
  assert.equal(viejo.adblueLow, undefined);
  assert.equal(viejo.beamLow, undefined);
  assert.equal(viejo.battery, undefined);
  // Un cliente sin las alertas usa el umbral de la zona roja.
  const sinAlertas = truckDashLamps({ batteryVoltage: 12.2, oilPressure: 0, waterTemperature: 110, airPressure: 40,
                                      fuel: 50, fuelCapacity: 600, adblue: 30, adblueCapacity: 80 });
  assert.deepEqual([sinAlertas.battery, sinAlertas.oilPressure, sinAlertas.waterTemp, sinAlertas.airPressure,
                    sinAlertas.fuelLow, sinAlertas.adblueLow], [false, true, true, true, true, false]);
  assert.equal(truckDashLamps({ batteryVoltage: 20 }).battery, true);   // 24 V caida
  assert.deepEqual(truckDashLamps(null), {});
});

test('mapDashSetting y mapDashHosts: el tablero en la vista del mapa, con el mapa al medio o a un costado', () => {
  const { mapDashSetting, mapDashHosts } = require('./pure.js');
  // Lo que no se conoce vuelve al valor de siempre: apagado y europeo.
  assert.deepEqual(mapDashSetting(undefined), { mode: 'off', style: 'euro' });
  assert.deepEqual(mapDashSetting({ mode: 'raro', style: 'pink' }), { mode: 'off', style: 'euro' });
  assert.deepEqual(mapDashSetting({ mode: 'middle', style: 'american' }), { mode: 'middle', style: 'american' });
  assert.deepEqual(mapDashSetting({ mode: 'left', style: 'digital' }), { mode: 'left', style: 'digital' });
  // El de cada reloj suelto ya no existe: lo guardado asi queda apagado.
  assert.equal(mapDashSetting({ mode: 'parts', parts: ['tach'] }).mode, 'off');
  // El flotante y el del costado del mapa se fueron: pasan al mapa en el
  // medio y al mapa a la derecha, con su estilo.
  assert.deepEqual(mapDashSetting({ mode: 'float', style: 'digital' }), { mode: 'middle', style: 'digital' });
  assert.deepEqual(mapDashSetting({ mode: 'side' }), { mode: 'right', style: 'euro' });
  assert.deepEqual(mapDashHosts({ mode: 'off' }), []);
  // Siempre en la fila del mapa, con el hueco donde va el mapa.
  assert.deepEqual(mapDashHosts({ mode: 'middle' }), [{ id: 'mapDashStage', mapHole: 'middle' }]);
  assert.deepEqual(mapDashHosts({ mode: 'left' }), [{ id: 'mapDashStage', mapHole: 'left' }]);
  assert.deepEqual(mapDashHosts({ mode: 'right' }), [{ id: 'mapDashStage', mapHole: 'right' }]);
  assert.deepEqual(mapDashHosts({ mode: 'side' }), [{ id: 'mapDashStage', mapHole: 'right' }]);
});

test('mapDashLimitOnMap: el cartel de la maxima en el mapa con el europeo y el americano', () => {
  const { mapDashLimitOnMap } = require('./pure.js');
  // El europeo lo tiene en la pantalla que tapa el mapa y el americano no
  // tiene: va en el mapa, con el mapa al medio o a un costado.
  for (const mode of ['middle', 'left', 'right']) {
    assert.equal(mapDashLimitOnMap({ mode, style: 'euro' }), true, mode);
    assert.equal(mapDashLimitOnMap({ mode, style: 'american' }), true, mode);
    // El digital lo lleva adentro del aro de la velocidad.
    assert.equal(mapDashLimitOnMap({ mode, style: 'digital' }), false, mode);
  }
  // Sin tablero en el mapa, el mini-HUD de siempre.
  assert.equal(mapDashLimitOnMap({ mode: 'off', style: 'euro' }), false);
  assert.equal(mapDashLimitOnMap(undefined), false);
  // Un estilo que no se conoce es el europeo.
  assert.equal(mapDashLimitOnMap({ mode: 'middle', style: 'pink' }), true);
});

test('mapHoleCompact: botones chicos con el mapa en un hueco chico', () => {
  const { mapHoleCompact, MAP_HOLE_COMPACT_W, MAP_HOLE_COMPACT_H } = require('./pure.js');
  // Telefono acostado (el mapa a un costado, unos 290 x 280) y parado (el
  // del medio, unos 360 x 210): chicos.
  assert.equal(mapHoleCompact(290, 280), true);
  assert.equal(mapHoleCompact(360, 210), true);
  // El del medio en una pantalla de 1920 x 1080: los de siempre.
  assert.equal(mapHoleCompact(780, 670), false);
  // Basta con que falte de un lado.
  assert.equal(mapHoleCompact(MAP_HOLE_COMPACT_W - 1, 900), true);
  assert.equal(mapHoleCompact(900, MAP_HOLE_COMPACT_H - 1), true);
  assert.equal(mapHoleCompact(MAP_HOLE_COMPACT_W, MAP_HOLE_COMPACT_H), false);
});

test('truckGaugeScales: rpm con aire sobre el tope, bateria de 12 o 24 V y velocidad por unidades', () => {
  const { truckGaugeScales } = require('./pure.js');
  const camion = truckGaugeScales({ engineRpmMax: 2500, batteryVoltage: 25.4 }, false);
  assert.equal(camion.rpm.max, 3000);
  assert.deepEqual(camion.rpm.red, [[2500, 3000]]);
  assert.deepEqual(camion.rpm.green, [[1000, 1500]]);
  assert.equal(camion.rpm.major, 500);
  assert.equal(camion.battery.max, 32);
  assert.equal(camion.speed.max, 125);
  assert.equal(truckGaugeScales({}, true).speed.max, 85);
  // Sin el dato del motor, el de un diesel de camion.
  assert.equal(truckGaugeScales({}, false).rpm.max, 3000);
  // Un auto del Road Trip: hasta 7000, de a mil y sin la franja verde.
  const auto = truckGaugeScales({ engineRpmMax: 6000, batteryVoltage: 12.6 }, true);
  assert.equal(auto.rpm.max, 7000);
  assert.equal(auto.rpm.major, 1000);
  assert.equal(auto.rpm.green, null);
  assert.equal(auto.battery.max, 16);
  // La escala no salta con el tope del motor: 2100 y 2250 caen en la misma.
  assert.equal(truckGaugeScales({ engineRpmMax: 2100 }).rpm.max, truckGaugeScales({ engineRpmMax: 2250 }).rpm.max);
});

test('miniDialReadings: cuatro relojitos, alerta del juego primero, F en millas', () => {
  const { miniDialReadings } = require('./pure.js');
  const d = { airPressure: 120, brakeTemperature: 320, waterTemperature: 90, oilPressure: 50,
              mechanicalWarnings: { airPressure: false, waterTemperature: false, oilPressure: false } };
  const r = miniDialReadings(d, false);
  assert.deepEqual(r.map(x => x.key), ['air', 'brake', 'water', 'oil']);
  assert.equal(r[0].frac, 0.8);
  assert.equal(r[1].bad, true);            // frenos pasados de 300
  assert.equal(r[2].text, '90 °C');
  assert.equal(miniDialReadings(d, true)[2].text, '194 °F');
  // La alerta del juego manda sobre el umbral; sin ella, el umbral.
  assert.equal(miniDialReadings({ ...d, airPressure: 50 }, false)[0].bad, false);
  assert.equal(miniDialReadings({ airPressure: 50 }, false)[0].bad, true);
  assert.equal(miniDialReadings({ ...d, mechanicalWarnings: { airPressure: true } }, false)[0].bad, true);
  // Lo que el cliente no manda no tiene reloj.
  assert.deepEqual(miniDialReadings({ airPressure: 100 }, false).map(x => x && x.key), ['air', null, null, null]);
  assert.deepEqual(miniDialReadings(null, false), []);
});

test('maneuver: Y abierta (dos calzadas que recien se separan lejos) -> keep, mirando a 500 m (Lightningroc771, 11-10)', () => {
  // a 250 m la ruta y la otra rama van casi juntas (2 grados a cada lado);
  // a 500 m ya se fueron 13 grados para cada lado
  const ctx = scenario({ route: [[0, -300], [0, 0], [-10, 250], [-120, 500], [-300, 650]],
                         extraNodes: [[10, 250], [120, 500], [300, 650]], edges: [[1, 5], [5, 6], [6, 7]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction, m.far], ['fork', 'left', true]);
  // la ruta sigue derecho y la otra se va: pasar de largo una salida, nada
  const recta = scenario({ route: [[0, -300], [0, 0], [0, 250], [0, 500], [0, 700]],
                           extraNodes: [[10, 250], [120, 500], [300, 650]], edges: [[1, 5], [5, 6], [6, 7]] });
  assert.equal(detectManeuver(recta), null);
  // con otro cruce de la ruta antes de los 500 m, el desvio lejano es de ese cruce: nada
  const otro = scenario({ route: [[0, -300], [0, 0], [-10, 250], [-120, 500], [-300, 650]],
                          extraNodes: [[10, 250], [120, 500], [300, 650]], edges: [[1, 5], [5, 6], [6, 7]] });
  otro.pts[2][3] = 1;
  assert.equal(detectManeuver(otro), null);
});

test('junctionClusterEnd: el punto del camion no parte un cruce en dos', () => {
  const { junctionClusterEnd: jce } = require('./pure.js');
  // nodo de cruce, punto del camion (sin nodo), nodo de cruce a 15 m, calle
  const pts = [[0, -100, 0, 0, 0], [0, 0, 0, 1, 1], [0, 8, 0, 0, null], [0, 15, 0, 1, 2], [0, 300, 0, 0, 3]];
  const { cum } = routeMetrics(pts);
  assert.equal(jce(pts, cum, 1, 50, 100), 1);      // sin saber del camion: se corta
  assert.equal(jce(pts, cum, 1, 50, 100, 2), 3);   // con el camion en 2: un solo cruce
  assert.equal(jce(pts, cum, 1, 50, 100, 4), 1);   // el camion en otro lado no cambia nada
  assert.equal(jce(pts, cum, 1, 50, 100, undefined, 60), 3); // de punta a punta del prefab, tampoco
});

test('junctionClusterEnd: de punta a punta de la curva de un prefab (curveSpanM, 17-10)', () => {
  const { junctionClusterEnd: jce } = require('./pure.js');
  // nodo de entrada del prefab, dos puntos de su curva, nodo de salida a 40 m
  const pts = [[0, -100, 0, 0, 0], [0, 0, 0, 1, 1], [5, 15, 0, 0, null], [15, 28, 0, 0, null], [30, 32, 0, 1, 2], [300, 32, 0, 0, 3]];
  const { cum } = routeMetrics(pts);
  assert.equal(jce(pts, cum, 1, 50, 100), 1);          // por defecto la curva corta
  assert.equal(jce(pts, cum, 1, 50, 100, undefined, 60), 4);
  // La curva puede pasar de maxGapM mientras no pase de curveSpanM: la de
  // 55 m de la cruz de Modesto (ATS, -108128,-6338, simulaciones del 21-10)
  // partia la esquina en dos mitades calladas
  const curva55 = [[0, -100, 0, 0, 0], [0, 0, 0, 1, 1], [0, 30, 0, 0, null], [0, 55, 0, 1, 2], [0, 300, 0, 0, 3]];
  assert.equal(jce(curva55, routeMetrics(curva55).cum, 1, 50, 100, undefined, 60), 3);
  assert.equal(jce(curva55, routeMetrics(curva55).cum, 1, 50, 100), 1); // sin curveSpanM, como siempre
  // a mas de 60 m por la curva ya no es el mismo cruce
  const lejos = [[0, -100, 0, 0, 0], [0, 0, 0, 1, 1], [0, 30, 0, 0, null], [0, 65, 0, 1, 2], [0, 300, 0, 0, 3]];
  assert.equal(jce(lejos, routeMetrics(lejos).cum, 1, 50, 100, undefined, 60), 1);
  // ni 55 m de calle sin puntos de curva: son dos prefabs (Tulsa -> Ardmore,
  // la T a 59 m de la esquina tomaba el giro de la esquina)
  const calle = [[0, -100, 0, 0, 0], [0, 0, 0, 1, 1], [0, 55, 0, 1, 2], [0, 300, 0, 0, 3]];
  assert.equal(jce(calle, routeMetrics(calle).cum, 1, 50, 100, undefined, 60), 1);
  // ni un nodo que, por la curva, deja el cruce en mas de 60 m (dos cruces:
  // uno que se pasa derecho y la esquina, con una curva en S entre los dos)
  const dos = [[0, -100, 0, 0, 0], [0, 0, 0, 1, 1], [0, 30, 0, 1, 2], [0, 45, 0, 0, null], [0, 70, 0, 1, 3], [0, 300, 0, 0, 4]];
  assert.equal(jce(dos, routeMetrics(dos).cum, 1, 50, 100, undefined, 60), 2);
});

test('maneuver: T partida por la curva del prefab: el giro y la calle del otro lado son del mismo cruce', () => {
  // La T de la ruta de Aberdeen a Dallas (ATS, -53869,9028): la ruta llega
  // en diagonal al nodo 1, dobla a la izquierda por la curva del prefab
  // hasta el nodo 2 (53 m) y la otra calle sale del nodo 1 al otro lado.
  // Cada mitad medida sola se callaba: el 1 dobla poco y el 2 no tiene otra
  // salida que doble menos que la calle de enfrente.
  const pts = [[-73, 121, 0, 0, 0], [-15, 50, 0, 0, null], [-7, 34, 0, 0, null], [-2, 17, 0, 0, null], [0, 0, 0, 1, 1],
    [2.5, -21.7, 0, 0, null], [9.5, -27, 0, 0, null], [28, -28, 0, 1, 2], [199, -28.5, 0, 0, 3], [400, -28, 0, 0, 4]];
  const nodes = [[-73, 121], [0, 0], [28, -28], [199, -28.5], [400, -28], [-28, -25.6], [-65, -25.6], [-155, -26.6], [-400, -26]];
  const adjacency = new Map();
  const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push([b]); };
  for (const [a, b] of [[0, 1], [1, 2], [1, 5], [2, 5], [5, 6], [6, 7], [7, 8], [2, 3], [3, 4]]) { add(a, b); add(b, a); }
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency };
  // partida por la curva, ninguna mitad avisa
  assert.equal(junctionClusterEnd(pts, cum, 4, 50, 100), 4);
  const mitad = (i) => detectManeuver({ ...ctx, i, iEnd: i });
  assert.ok(!mitad(4) || mitad(4).quiet);
  assert.ok(!mitad(7) || mitad(7).quiet);
  // el prefab entero si, en el nodo de la entrada
  const { iEnd, m } = junctionManeuver({ ...ctx, i: 4, iEnd: 4 }, 50, 100);
  assert.equal(iEnd, 7);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'left', false, 4]);
});

test('junctionManeuver: la esquina de una cruz con dos brazos muertos y 55 m de curva se avisa (Modesto, 21-10)', () => {
  // La cruz de Modesto (ATS, -108128,-6338): se entra por el brazo sur (1) y
  // se sale por el este (2) por una curva de 55 m; los brazos norte (3) y
  // oeste (4) no tienen calle. Con el corte de 50 m entre nodos la esquina
  // quedaba en dos mitades calladas y la app decia "Continue straight".
  const pts = [[0, -300, 0, 0, 0], [0, 0, 0, 1, 1], [4, 17, 0, 0, null], [12, 28, 0, 0, null], [24, 34, 0, 0, null], [35, 35, 0, 1, 2],
    [300, 35, 0, 0, 6], [600, 35, 0, 0, 7]];
  const nodes = [[0, -300], [0, 0], [35, 35], [0, 70], [-35, 35], null, [300, 35], [600, 35]];
  const adjacency = new Map();
  const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push([b]); };
  for (const [a, b] of [[0, 1], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4], [2, 6], [6, 7]]) { add(a, b); add(b, a); }
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency };
  const mitad = (i) => detectManeuver({ ...ctx, i, iEnd: i });
  assert.ok(!mitad(1) || mitad(1).quiet);
  assert.ok(!mitad(5) || mitad(5).quiet);
  const { iEnd, m } = junctionManeuver({ ...ctx, i: 1, iEnd: 1 }, 50, 100);
  assert.equal(iEnd, 5);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'right', false, 1]);
});

test('junctionManeuver: la esquina de una cruz que queda despues de un rombo se avisa (Davenport -> Quincy, 21-10)', () => {
  // Davenport -> Quincy (ATS, 22846,-9173; el norte es +y): la ruta baja al
  // sur por un rombo (nodos 2 y 3, con 10 y 11 a los costados), entra a la
  // cruz por el 4 y sale al este por el 5, por una curva de 51 m. Los brazos
  // oeste (9) y sur (8) no tienen calle y se unen al 4 y al 5. El grupo
  // arranca en el rombo, asi que el prefab entero pasa de 60 m y cada mitad
  // dobla poco y se calla: "Continue straight" donde se termina la calle.
  const pts = [[-2, 232, 0, 0, 0], [-2, 73, 0, 0, 1], [0, 43, 0, 1, 2], [0, 13, 0, 1, 3], [0, 0, 0, 1, 4],
    [2, -24, 0, 0, null], [9, -31, 0, 0, null], [23, -32, 0, 1, 5], [73, -32, 0, 0, 6], [400, -32, 0, 0, 7]];
  const nodes = [[-2, 232], [-2, 73], [0, 43], [0, 13], [0, 0], [23, -32], [73, -32], [400, -32], [-2, -60], [-28, -27], [-25, 15], [22, 36]];
  const cruz = (salidas) => {
    const adjacency = new Map(Object.entries(salidas).map(([n, xs]) => [Number(n), xs.map((x) => [x])]));
    const incoming = (n) => [...adjacency].filter(([, xs]) => xs.some(([x]) => x === n)).map(([k]) => k);
    const { cum, pointAt } = routeMetrics(pts);
    return { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency, incoming };
  };
  const ctx = cruz({ 0: [1], 1: [0, 2], 2: [1, 3, 10, 11], 3: [4, 2, 10, 11], 4: [3, 5, 8, 9], 5: [6, 4, 8, 9], 6: [5, 7], 7: [6],
    8: [4, 5, 9], 9: [4, 5, 8], 10: [11, 2, 3], 11: [10, 2, 3] });
  assert.equal(junctionClusterEnd(ctx.pts, ctx.cum, 2, 50, 100, undefined, 60), 4);
  const mitad = (i, iEnd) => detectManeuver({ ...ctx, i, iEnd });
  assert.ok(!mitad(2, 4) || mitad(2, 4).quiet);
  assert.ok(!mitad(7, 7) || mitad(7, 7).quiet);
  // las dos mitades comparten los brazos muertos: es la misma cruz y se avisa
  // en el 4, donde empieza la esquina
  const { iEnd, m } = junctionManeuver({ ...ctx, i: 2, iEnd: 4 }, 50, 100, undefined, 60);
  assert.equal(iEnd, 7);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'left', false, 4]);
  // Sin un vecino comun son dos prefabs unidos por una calle (la T a 59 m de
  // una esquina en Tulsa -> Ardmore): cada uno con su brazo muerto, callados.
  const dos = cruz({ 0: [1], 1: [0, 2], 2: [1, 3, 10, 11], 3: [4, 2, 10, 11], 4: [3, 5, 9], 5: [6, 4, 8], 6: [5, 7], 7: [6],
    8: [5], 9: [4], 10: [11, 2, 3], 11: [10, 2, 3] });
  const r = junctionManeuver({ ...dos, i: 2, iEnd: 4 }, 50, 100, undefined, 60);
  assert.equal(r.iEnd, 4);
  assert.ok(!r.m || r.m.quiet, JSON.stringify(r.m));
  // Ni si la curva de una mitad a la otra dobla para los dos lados: la de una
  // rotonda chica que rodea la isla (la 2.a salida de Oslo, ETS2, 1888,-53484)
  const ese = [...pts.slice(0, 5), [3, -12, 0, 0, null], [-6, -24, 0, 0, null], [8, -33, 0, 0, null], ...pts.slice(7)];
  const { cum: cumS, pointAt: pointAtS } = routeMetrics(ese);
  const s = junctionManeuver({ ...ctx, pts: ese, cum: cumS, pointAt: pointAtS, i: 2, iEnd: 4 }, 50, 100, undefined, 60);
  assert.equal(s.iEnd, 4);
  assert.ok(!s.m || s.m.quiet, JSON.stringify(s.m));
});

test('junctionManeuver: una cruz ancha que dobla en dos mitades bajo el umbral se avisa (Idaho Falls, 21-10)', () => {
  // La cruz de Idaho Falls (ATS, -63981,-32641; el norte es +y): la ruta
  // llega al oeste-suroeste, entra por el brazo este (3) y sale por el sur
  // (4) por una curva de 71 m. El brazo de enfrente (7) esta cortado con
  // barreras y no tiene calle; el norte (8) sigue (9, 10). Cada mitad dobla
  // menos de 35 grados y la app decia "Continue straight" (Discord, 21-10).
  const pts = [[251, 91, 0, 0, 0], [54, 21, 0, 0, 1], [40, 14, 0, 0, 2], [0, 0, 0, 1, 3], [-21, -8, 0, 0, null], [-36, -19, 0, 0, null],
    [-43, -48, 0, 1, 4], [-83, -264, 0, 0, 5], [-90, -500, 0, 0, 6]];
  const nodes = [[251, 91], [54, 21], [40, 14], [0, 0], [-43, -48], [-83, -264], [-90, -500], [-72, -21], [-29, 26], [-13, 116], [-12, 300]];
  const cruz = (aristas) => {
    const adjacency = new Map();
    const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push([b]); };
    for (const [a, b] of aristas) { add(a, b); add(b, a); }
    const { cum, pointAt } = routeMetrics(pts);
    return { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency };
  };
  const calle = [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [8, 9], [9, 10]];
  const ctx = cruz([...calle, [3, 4], [3, 7], [3, 8], [4, 7], [4, 8], [7, 8]]);
  assert.equal(junctionClusterEnd(pts, ctx.cum, 3, 50, 100, undefined, 60), 3);
  assert.equal(detectManeuver({ ...ctx, i: 3, iEnd: 3 }), null);
  assert.equal(detectManeuver({ ...ctx, i: 6, iEnd: 6 }), null);
  const { iEnd, m } = junctionManeuver({ ...ctx, i: 3, iEnd: 3 }, 50, 100, undefined, 60);
  assert.equal(iEnd, 6);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'left', false, 3]);
  // Sin un vecino comun son dos prefabs unidos por una calle: nada
  const dos = cruz([...calle, [3, 4], [3, 7], [3, 8], [7, 8]]);
  const r = junctionManeuver({ ...dos, i: 3, iEnd: 3 }, 50, 100, undefined, 60);
  assert.equal(r.iEnd, 3);
  assert.equal(r.m, null);
});

test('junctionManeuver: una cruz de 2-1-2 carriles, de 104 m por la curva, con los brazos de enfrente ocultos se avisa (reporte #59, Billings)', () => {
  // La cruz con semaforos al este de Billings (ATS, -47829,-43712; el norte es
  // +y), prefab us_cross_angled_2-1-2_country_x_2-1-2_country_mirrored_tmpl:
  // la ruta llega al noreste por la US-87, entra por el brazo oeste (3) y sale
  // al norte (4) por una curva de 104 m. Los brazos este (8) y sur (9) llevan a
  // calles ocultas: solo se unen a los otros brazos. Cada mitad dobla menos de
  // 35 grados (3 y 23) y, a mas de 80 m una de otra, no se median juntas: la
  // app decia "Continue straight" y el GPS del juego "turn left" (18-11).
  const pts = [[-84, -239, 0, 0, 0], [-81, -209, 0, 0, 1], [-69, -89, 0, 0, 2], [-66, -75, 0, 0, null], [-61, -61, 0, 0, null],
    [-54, -48, 0, 0, null], [-45, -36, 0, 0, null], [-35, -25, 0, 0, null], [-24, -15, 0, 0, null], [-12, -7, 0, 0, null], [0, 0, 0, 1, 3],
    [36, 26, 0, 0, null], [51, 49, 0, 0, null], [61.4, 78.7, 0, 1, 4], [63, 123, 0, 0, 5], [72, 218, 0, 0, 6], [80, 500, 0, 0, 7]];
  // El brazo este queda a 119,8 m de la entrada: no llega a escapeM (120) y no
  // es otra salida, como en el grafo.
  const nodes = [[-84, -239], [-81, -209], [-69, -89], [0, 0], [61.4, 78.7], [63, 123], [72, 218], [80, 500], [108.7, 50.4], [47.3, -28.3]];
  const cruz = (aristas) => {
    const adjacency = new Map();
    const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push([b]); };
    for (const [a, b] of aristas) { add(a, b); add(b, a); }
    const { cum, pointAt } = routeMetrics(pts);
    return { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency, stubs: { 8: 1, 9: 1 } };
  };
  const calle = [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7]];
  const ctx = cruz([...calle, [3, 4], [3, 8], [3, 9], [4, 8], [4, 9], [8, 9]]);
  assert.equal(junctionClusterEnd(pts, ctx.cum, 10, 50, 100, undefined, 60), 10);
  assert.ok(ctx.cum[13] - ctx.cum[10] > 100);
  assert.equal(detectManeuver({ ...ctx, i: 10, iEnd: 10 }), null);
  assert.equal(detectManeuver({ ...ctx, i: 13, iEnd: 13 }), null);
  const { iEnd, m } = junctionManeuver({ ...ctx, i: 10, iEnd: 10 }, 50, 100, undefined, 60);
  assert.equal(iEnd, 13);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'left', false, 10]);
  // Sin un vecino comun son dos prefabs unidos por una calle: nada
  const dos = cruz([...calle, [3, 4], [3, 8], [3, 9], [8, 9]]);
  const r = junctionManeuver({ ...dos, i: 10, iEnd: 10 }, 50, 100, undefined, 60);
  assert.equal(r.iEnd, 10);
  assert.equal(r.m, null);
});

test('junctionManeuver: la segunda vuelta de una S, con la cruz pegada a la T de antes, se avisa (Wenatchee -> Everett, 21-10)', () => {
  // Wenatchee -> Everett (ATS, -98451,-65259; el norte es +y): la ruta dobla a
  // la derecha en una T (1 -> 2) y 38 m despues entra a una cruz por el sur
  // (3), de donde sale al oeste (4) por una curva de 40 m. El brazo este (9)
  // lleva a una calle (10, 11, 12) y el norte (8) no tiene calle. La salida de
  // la T y la entrada a la cruz quedan en un grupo que no dice nada, la salida
  // de la cruz sola dobla callada, y el "turn left" de la cruz no salia.
  const pts = [[79, -96, 0, 0, 0], [-13, -61, 0, 1, 1], [-21, -56, 0, 0, null], [-26, -47, 0, 0, null], [-21, -32, 0, 1, 2], [0, 0, 0, 1, 3],
    [11, 23, 0, 0, null], [8, 30, 0, 0, null], [-4, 38, 0, 1, 4], [-18, 45, 0, 0, 5], [-57, 72, 0, 0, null], [-95, 100, 0, 0, null], [-132, 131, 0, 0, 6], [-300, 270, 0, 0, 7]];
  const nodes = [[79, -96], [-13, -61], [-21, -32], [0, 0], [-4, 38], [-18, 45], [-132, 131], [-300, 270], [30, 47], [33, 9], [60, -5], [98, -30], [300, -150], [-44, -68], [-150, -250]];
  const salidas = { 0: [1], 1: [2, 13], 2: [3, 13], 3: [2, 4, 8, 9], 4: [3, 8, 9, 5], 5: [6, 4], 6: [5, 7], 7: [6],
    8: [3, 4, 9], 9: [10, 3, 4, 8], 10: [11, 9], 11: [10, 12], 12: [11], 13: [2, 14], 14: [13] };
  const adjacency = new Map(Object.entries(salidas).map(([n, xs]) => [Number(n), xs.map((x) => [x])]));
  const incoming = (n) => [...adjacency].filter(([, xs]) => xs.some(([x]) => x === n)).map(([k]) => k);
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency, incoming };
  assert.equal(junctionClusterEnd(pts, cum, 4, 50, 100, undefined, 60), 5);
  assert.equal(detectManeuver({ ...ctx, i: 4, iEnd: 5 }), null);
  assert.equal(detectManeuver({ ...ctx, i: 8, iEnd: 8 }).quiet, true);
  // la cruz se mide desde su entrada (3), sin la curva de la T, y se avisa ahi
  const { iEnd, m } = junctionManeuver({ ...ctx, i: 4, iEnd: 5 }, 50, 100, undefined, 60);
  assert.equal(iEnd, 8);
  assert.deepEqual([m.kind, m.direction, m.quiet, m.at], ['turn', 'left', false, 5]);
});

test('maneuver: al final de una autovia, volver por la calzada contraria no es una bifurcacion (17-10)', () => {
  // La US-12 al este de Aberdeen (ATS, -105601,-61480), corrida al origen: la
  // ruta llega al noreste por su calzada (nodos 3 y 4) y sigue al este; del
  // prefab donde se juntan sale la calzada contraria (9 en adelante), que
  // arranca pareja con la ruta por la curva del prefab y vuelve al oeste.
  const pts = [[-92, -144, 0, 0, 0], [-60, -71, 0, 0, 1], [-52, -53, 0, 0, 2], [-44, -34, 0, 0, 3], [-40, -28, 0, 0, null], [-36, -23, 0, 0, null],
    [-31, -19, 0, 0, null], [-26, -16, 0, 1, 4], [0, 0, 0, 1, 5], [28, 10, 0, 1, 6], [50, 16, 0, 0, null], [61, 19, 0, 0, 7], [300, 30, 0, 0, 8]];
  const nodes = [[-92, -144], [-60, -71], [-52, -53], [-44, -34], [-26, -16], [0, 0], [28, 10], [61, 19], [300, 30],
    [-30, -4], [-42, -7], [-66, -15], [-116, -32], [-182, -55], [-400, -120], [19, -9]];
  const adjacency = new Map();
  const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push([b]); };
  for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [4, 9], [5, 9], [5, 15], [5, 6], [6, 7], [6, 15], [6, 5], [15, 5], [15, 6], [7, 8],
    [9, 10], [10, 11], [11, 12], [12, 13], [13, 14]]) add(a, b);
  const curvas = { '4-9': [[-26, -16], [1, -7], [-12, 2], [-30, -4]], '6-15': [[28, 10], [16, 4], [19, -9]] };
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency, edgeLine: (a, b) => curvas[`${a}-${b}`] || null, i: 7, iEnd: 9 };
  const m = detectManeuver(ctx);
  assert.ok(!m || (m.kind === 'turn' && m.quiet), JSON.stringify(m));
  // sin mirar a donde va la otra rama, era "keep right" (forkInCurve)
  const viejo = detectManeuver({ ...ctx, uTurnDeg: 180, forkTeeDeg: 999 });
  assert.deepEqual([viejo.kind, viejo.direction], ['fork', 'right']);
});

// Rotondas marcadas por el constructor (roundaboutEdge y prefabColor), en la
// grilla del juego (y para abajo) y con rumbos del reloj.
const gridBearing = (p, q) => (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180 / Math.PI + 360) % 360;
function rotondaMarcada(nodes, edges, prefabs, route, curvas = {}) {
  const adjacency = new Map(nodes.map((_, i) => [i, []]));
  const linea = (a, b) => curvas[`${a}-${b}`] || [nodes[a], nodes[b]];
  for (const [a, b] of edges) { const l = linea(a, b); let m = 0; for (let k = 1; k < l.length; k++) m += Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]); adjacency.get(a).push([b, m]); }
  const color = (a, b) => 1 + prefabs.findIndex((l) => l.some(([x, y]) => x === a && y === b));
  const pts = route.map((n) => [...nodes[n], 0, color(route[route.indexOf(n) - 1], n) || color(n, route[route.indexOf(n) + 1]) ? 1 : 0, n]);
  const { cum } = routeMetrics(pts);
  return { pts, cum, adjacency, incoming: (i) => [...adjacency].filter(([, l]) => l.some(([m]) => m === i)).map(([x]) => x), nodeAt: (i) => nodes[i],
    bearingBetween: gridBearing, stubs: new Uint8Array(nodes.length), edgeLine: linea, roundaboutEdge: (a, b) => color(a, b) > 0, prefabColor: color };
}

test('detectRoundabout: un anillo armado con varios prefabs marcados es una sola rotonda (Munchen)', () => {
  const { detectRoundabout } = require('./pure.js');
  // La que cruza un tranvia (ETS2, 4370,14337): se entra por 1, que no es del
  // anillo y ya abre una salida (2); el anillo es 3..10.
  const nodes = [[4420, 14286], [4376, 14337], [4346, 14325], [4358, 14343], [4340, 14354], [4332, 14382], [4340, 14410], [4358, 14421], [4376, 14410], [4384, 14382], [4376, 14354],
    [3900, 14290], [4310, 14350], [3900, 14400], [4330, 14450], [4300, 14800], [4410, 14430], [4800, 14500]];
  const edges = [[0, 1], [1, 3], [1, 2], [2, 11], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 3], [4, 12], [12, 13], [6, 14], [14, 15], [8, 16], [16, 17]];
  const prefabs = [[[1, 3], [1, 2], [10, 3]], [[4, 5], [4, 12]], [[6, 7], [6, 14]], [[8, 9]]];
  const base = rotondaMarcada(nodes, edges, prefabs, [0, 1, 3, 4, 5, 6, 14, 15]);
  const rb = detectRoundabout({ ...base, i: 1, iEnd: 2 });
  assert.ok(rb, 'no la reconoce');
  // salidas: la 2 (antes del anillo), la 12 y la nuestra
  assert.deepEqual([rb.exit, rb.enter, rb.leave, rb.ccw], [3, 1, 5, true]);
  // sin la marca de los giros exactos (prefabColor) queda como antes
  assert.equal(detectRoundabout({ ...base, prefabColor: null, i: 1, iEnd: 2 }), null);
  // la 12, aunque su calle sea oculta (un toco), se ve y se cuenta
  const tocos = new Uint8Array(nodes.length); tocos[12] = 1;
  const oculta = rotondaMarcada(nodes, [...edges.filter(([a]) => a !== 12), [9, 13]], prefabs, [0, 1, 3, 4, 5, 6, 14, 15]);
  assert.equal(detectRoundabout({ ...oculta, stubs: tocos, i: 1, iEnd: 2 }).exit, 3);
  // y si la ruta arranca adentro, un pedazo no se anuncia como otra rotonda
  const adentro = rotondaMarcada(nodes, edges, prefabs, [3, 4, 5, 6, 14, 15]);
  assert.equal(detectRoundabout({ ...adentro, i: 1, iEnd: 2 }), null);
});

test('decodePrefabExactTurns: la seccion TDEX, al final del -prefabs.bin', () => {
  const { decodePrefabsBin, decodePrefabRoundabouts, decodePrefabSignals, decodePrefabExactTurns } = require('./pure.js');
  const u32 = (x) => [x & 255, (x >> 8) & 255, (x >> 16) & 255, x >>> 24], txt = (t) => [...t].map(ch => ch.charCodeAt(0));
  const base = [...txt('TDPF'), ...u32(1), ...u32(3), ...u32(5), 1, 0, 2, 2, 0, 0, 0, 0];
  const rb = [...txt('TDRB'), ...u32(5), 0, 0, 1, 1, 0, 0, 0, 0];
  const sg = [...txt('TDSG'), ...u32(5), ...u32(1), ...u32(4), 1, 0, 0, 0, 0, 0, 0, 0];
  const ex = [...txt('TDEX'), ...u32(5)];
  const buf = (...l) => new Uint8Array(l.flat()).buffer;
  assert.equal(decodePrefabExactTurns(buf(base, rb, sg, ex), 3, 5), true);
  assert.equal(decodePrefabExactTurns(buf(base, ex), 3, 5), true);
  for (const b of [buf(base), buf(base, rb, sg)]) assert.equal(decodePrefabExactTurns(b, 3, 5), false);
  assert.equal(decodePrefabExactTurns(buf(base, [...txt('TDZZ'), ...u32(5)]), 3, 5), false);
  assert.equal(decodePrefabExactTurns(buf(base, ex), 4, 5), false); // de otro grafo
  // lo de antes se lee igual con la seccion nueva
  const todo = buf(base, rb, sg, ex);
  assert.deepEqual([...decodePrefabsBin(todo, 3, 5)], [1, 0, 2, 2, 0]);
  assert.deepEqual([...decodePrefabRoundabouts(todo, 3, 5)], [0, 0, 1, 1, 0]);
  assert.equal(decodePrefabSignals(todo, 3, 5).n, 1);
  assert.equal(decodePrefabSignals(buf(base, rb, ex), 3, 5), null);
});

test('maneuver: dos ramas que arrancan parejas y se abren en escuadra son un giro', () => {
  // La T de ATS (25710,3889): las curvas del prefab salen casi juntas
  const pts = [[0, 300, 0, 0, 0], [0, 0, 0, 1, 1], [3, -20, 0, 0, null], [15, -35, 0, 0, null], [40, -42, 0, 0, 2], [400, -42, 0, 0, 3]];
  const nodes = [[0, 300], [0, 0], [40, -42], [400, -42], [-40, -42], [-400, 40]];
  const adjacency = new Map([[0, [[1]]], [1, [[2], [4]]], [2, [[3]]], [3, []], [4, [[5]]], [5, []]]);
  const curvas = { '1-4': [[0, 0], [-3, -20], [-15, -35], [-40, -42]], '1-2': [[0, 0], [3, -20], [15, -35], [40, -42]] };
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency, edgeLine: (a, b) => curvas[`${a}-${b}`] || null, i: 1, iEnd: 1 };
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction, !!m.quiet], ['turn', 'left', false]);
  // si la curva del cruce sigue derecho y dobla la calle de despues, no
  const recta = detectManeuver({ ...ctx, edgeLine: (a, b) => (a === 1 && b === 2 ? [[0, 0], [0, -10], [1, -20]] : ctx.edgeLine(a, b)) });
  assert.equal(recta.kind, 'fork');
  const viejo = detectManeuver({ ...ctx, forkTeeDeg: 999 });
  assert.deepEqual([viejo.kind, viejo.direction], ['fork', 'left']);
});

test('maneuver: el brazo de enfrente que pasa a otro prefab y se termina avisa la T (-1952,-8092)', () => {
  // derecho, el nodo 4 es de dos prefabs y del otro lado solo hay un toco (5)
  const pts = [[0, 300, 0, 0, 0], [0, 0, 0, 1, 1], [5, -15, 0, 0, null], [17, -18, 0, 0, 2], [300, -18, 0, 0, 3]];
  const nodes = [[0, 300], [0, 0], [17, -18], [300, -18], [0, -35], [0, -71]];
  const adjacency = new Map([[0, [[1]]], [1, [[2], [4]]], [2, [[3]]], [3, []], [4, [[5], [1]]], [5, [[4]]]]);
  const color = (a, b) => { const k = [a, b].sort().join(); return { '1,2': 1, '1,4': 1, '4,5': 2 }[k] || 0; };
  const stubs = new Uint8Array(6); stubs[5] = 1;
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency, stubs, prefabColor: color,
    edgeLine: (a, b) => (a === 1 && b === 2 ? [[0, 0], [5, -15], [17, -18]] : [nodes[a], nodes[b]]), i: 1, iEnd: 1 };
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction, m.quiet], ['turn', 'left', false]);
  // si la ruta sigue derecho en el cruce y dobla despues, no
  const recta = detectManeuver({ ...ctx, edgeLine: (a, b) => (a === 1 && b === 2 ? [[0, 0], [0, -8], [1, -18]] : ctx.edgeLine(a, b)) });
  assert.ok(!recta || recta.quiet);
  // si del otro lado el nodo da a una calle que se termina ahi, no es una T
  const calle = detectManeuver({ ...ctx, prefabColor: (a, b) => (color(a, b) === 1 ? 1 : 0) });
  assert.ok(!calle || calle.quiet);
});

test('junctionManeuver: si la otra mitad del prefab avisa sola, no se junta', () => {
  // derecho por el nodo 1 (sin otra salida), curva corta y en el nodo 2 un
  // giro a la derecha con otra calle que sigue derecho: se avisa en el 2
  const pts = [[0, -300, 0, 0, 0], [0, 0, 0, 1, 1], [0, 15, 0, 0, null], [0, 30, 0, 0, null], [0, 40, 0, 1, 2], [300, 40, 0, 0, 3]];
  const nodes = [[0, -300], [0, 0], [0, 40], [300, 40], [0, 400]];
  const adjacency = new Map([[0, [[1]]], [1, [[2]]], [2, [[3], [4]]], [3, []], [4, []]]);
  const { cum, pointAt } = routeMetrics(pts);
  const ctx = { pts, cum, pointAt, bearingBetween: planarBearing, nodes, adjacency };
  const r = junctionManeuver({ ...ctx, i: 1, iEnd: 1 }, 50, 100);
  assert.deepEqual([r.iEnd, r.m], [1, null]);
  const m2 = detectManeuver({ ...ctx, i: 4, iEnd: 4 });
  assert.deepEqual([m2.kind, m2.direction, m2.quiet], ['turn', 'right', false]);
});

test('passedRoutePoints: el primer recorte guarda tambien el comienzo de la ruta (17-10)', () => {
  const { passedRoutePoints } = require('./pure.js');
  const ruta = [[0, 0], [0, 10], [0, 20], [0, 30]];
  // recien calculada: el 0 es el comienzo y va a lo recorrido
  assert.deepEqual(passedRoutePoints([], ruta, 2), [[0, 0], [0, 10], [0, 20]]);
  // despues el 0 es el punto del camion del recorte anterior: no se repite
  const camino = [[0, 25], [0, 30], [0, 40]];
  assert.deepEqual(passedRoutePoints([[0, 0], [0, 20]], camino, 1), [[0, 0], [0, 20], [0, 30]]);
});

test('trimRouteBehind: lo ya recorrido se guarda por metros, con tope de puntos', () => {
  const { trimRouteBehind } = require('./pure.js');
  const denso = Array.from({ length: 300 }, (_, k) => [0, k * 0.5]); // 150 m en 300 puntos
  assert.equal(trimRouteBehind(denso, 200, 400).length, 300);        // todo: no llega a 200 m
  assert.equal(trimRouteBehind(denso, 50, 400).length, 101);         // 50 m = 100 tramos
  assert.equal(trimRouteBehind(denso, 200, 40).length, 40);          // el tope manda
  const ralo = [[0, 0], [0, 100], [0, 200], [0, 300], [0, 400]];
  assert.deepEqual(trimRouteBehind(ralo, 150, 400), [[0, 200], [0, 300], [0, 400]]);
  assert.deepEqual(trimRouteBehind([], 200, 400), []);
});

test('trimRouteBehind: adentro de una rotonda se guarda desde su entrada (rotondas grandes, 15-10)', () => {
  const { trimRouteBehind } = require('./pure.js');
  const ralo = Array.from({ length: 11 }, (_, k) => [0, k * 100]); // 1 km, un punto cada 100 m
  assert.deepEqual(trimRouteBehind(ralo, 150, 400), ralo.slice(8));
  // entrada en (0, 500): los 150 m se cuentan desde ella, no desde el camion
  assert.deepEqual(trimRouteBehind(ralo, 150, 400, [0, 500]), ralo.slice(3));
  // el tope de puntos tambien cuenta desde la entrada
  assert.deepEqual(trimRouteBehind(ralo, 150, 1, [0, 500]), ralo.slice(5));
  // una entrada que no esta (ya recortada, o de otra ruta): como siempre
  assert.deepEqual(trimRouteBehind(ralo, 150, 400, [7, 7]), ralo.slice(8));
  // ni mas de 2 km detras del camion
  const largo = Array.from({ length: 31 }, (_, k) => [0, k * 100]);
  assert.deepEqual(trimRouteBehind(largo, 150, 400, [0, 0]), largo.slice(28));
});

test('maneuver: Y donde la otra rama se abre mas que la ruta, pero la ruta tambien dobla de verdad -> keep (I-25, Denver)', () => {
  // a 500 m la ruta va 33 grados a la izquierda y la otra rama 57 a la derecha
  const ctx = scenario({ route: [[0, -300], [0, 0], [-10, 250], [-400, 450]],
                         extraNodes: [[10, 250], [500, 330]], edges: [[1, 4], [4, 5]] });
  const m = detectManeuver(ctx);
  assert.deepEqual([m.kind, m.direction, m.far], ['fork', 'left', true]);
});

test('maneuver: rampa que sale a la derecha y cruza por arriba de la autopista, que dobla a la derecha -> nada (US-63 al NE de Columbia, 16-10)', () => {
  // la autopista sigue derecho y a 500 m dobla 12 grados a la derecha; la
  // rampa sale 20 grados a la derecha y despues pasa al otro lado sin nodo
  // (puente): a 500 m queda 7 grados a la izquierda
  const ctx = scenario({ route: [[0, -300], [0, 0], [3, 125], [28, 250], [105, 490]],
                         extraNodes: [[14, 44], [60, 120], [60, 200], [0, 330], [-60, 480]],
                         edges: [[1, 5], [5, 6], [6, 7], [7, 8], [8, 9]] });
  assert.equal(detectManeuver(ctx), null);
  // espejado: la rampa sale a la izquierda y cruza a la derecha
  const espejo = (p) => [-p[0], p[1]];
  const izq = scenario({ route: [[0, -300], [0, 0], [3, 125], [28, 250], [105, 490]].map(espejo),
                         extraNodes: [[14, 44], [60, 120], [60, 200], [0, 330], [-60, 480]].map(espejo),
                         edges: [[1, 5], [5, 6], [6, 7], [7, 8], [8, 9]] });
  assert.equal(detectManeuver(izq), null);
  // la misma rampa sin cruzar (se queda a la derecha): pasar de largo una salida, nada
  const sinCruzar = scenario({ route: [[0, -300], [0, 0], [3, 125], [28, 250], [105, 490]],
                               extraNodes: [[14, 44], [60, 120], [110, 200], [200, 330], [300, 480]],
                               edges: [[1, 5], [5, 6], [6, 7], [7, 8], [8, 9]] });
  assert.equal(detectManeuver(sinCruzar), null);
});

test('maneuver: rampa que se abre de a poco a la derecha y cruza por arriba -> nada, no "keep right" (I-70, turn report #5, 26-10)', () => {
  // La I-70 en Colorado (-48320,-6177): la salida va 17 m a la derecha a los
  // 100 m pero a los 250 solo 6 grados (no llega a forkMinSep), pasa por
  // arriba de la autopista y a 500 m queda a la izquierda. Se decia "keep
  // right" y el camion se fue por la salida.
  const ruta = [[0, -300], [0, 0], [0, 100], [10, 250], [60, 400], [200, 450]];
  const rampa = [[17, 98], [35, 250], [45, 400], [40, 560]];
  const ctx = scenario({ route: ruta, extraNodes: rampa, edges: [[1, 6], [6, 7], [7, 8], [8, 9]] });
  assert.equal(detectManeuver(ctx), null);
  const espejo = (p) => [-p[0], p[1]];
  assert.equal(detectManeuver(scenario({ route: ruta.map(espejo), extraNodes: rampa.map(espejo), edges: [[1, 6], [6, 7], [7, 8], [8, 9]] })), null);
});

test('maneuver: cruz que se pasa derecho con la calle doblando despues -> nada, no "keep right" (reporte #12, ATS, 30-10)', () => {
  // Cerca de la US-95 (-77362,-48018), un carril por mano: la calle de al
  // lado cruza a -20 grados y la ruta sigue derecho 150 m antes de doblar a
  // la derecha; a 250 m va 13 grados y la bifurcacion por angulo decia "keep
  // right".
  const ruta = [[0, -300], [0, 0], [0, 150], [50, 230], [200, 300]];
  const calle = [[-34, 94], [-103, 282], [34, -94]];
  const ida = [[1, 5], [5, 6], [1, 7]], vuelta = [[5, 1], [6, 5], [7, 1]];
  assert.equal(detectManeuver(scenario({ route: ruta, extraNodes: calle, edges: [...ida, ...vuelta] })), null);
  const espejo = (p) => [-p[0], p[1]];
  assert.equal(detectManeuver(scenario({ route: ruta.map(espejo), extraNodes: calle.map(espejo), edges: [...ida, ...vuelta] })), null);
  // Una rama de un sentido (la rampa que se abre en dos) sigue siendo keep.
  const m = detectManeuver(scenario({ route: ruta, extraNodes: calle, edges: ida }));
  assert.deepEqual([m.kind, m.direction], ['fork', 'right']);
  // Y si a los 100 m la ruta ya dobla, la bifurcacion es de verdad.
  const ruta2 = [[0, -300], [0, 0], [12, 100], [50, 230], [200, 300]];
  const m2 = detectManeuver(scenario({ route: ruta2, extraNodes: calle, edges: [...ida, ...vuelta] }));
  assert.deepEqual([m2.kind, m2.direction], ['fork', 'right']);
});

test('maneuver: el conector se parte en dos calzadas casi paralelas y la ruta toma la que se abre -> keep right (Council Bluffs, 17-10)', () => {
  // del I-29 al I-80: a 120 m la ruta (la colectora) va 5 grados a la
  // derecha y la otra (el I-80) 3 a la izquierda, 16 m entre las dos; por
  // angulo no llegaba a forkMinDev ni a forkMinSep y no se decia nada
  const geo = { route: [[0, -300], [0, 0], [10, 120], [14, 148], [20, 400]],
                extraNodes: [[-6, 120], [-30, 400]], edges: [[1, 5], [5, 6]] };
  const m = detectManeuver(scenario(geo));
  assert.deepEqual([m.kind, m.direction, m.parallel], ['fork', 'right', true]);
  // espejado: la ruta es la de la izquierda
  const espejo = (p) => [-p[0], p[1]];
  const izq = detectManeuver(scenario({ ...geo, route: geo.route.map(espejo), extraNodes: geo.extraNodes.map(espejo) }));
  assert.deepEqual([izq.kind, izq.direction], ['fork', 'left']);
});

test('maneuver: bifurcacion pareja con los carriles del juego: manda la flecha de la rama de la ruta', () => {
  const B = { straight: 4, slightRight: 8 };
  const geo = { route: [[0, -300], [0, 0], [10, 120], [14, 148], [20, 400]],
                extraNodes: [[-6, 120], [-30, 400]], edges: [[1, 5], [5, 6]] };
  const flechas = (ruta, otra) => (a, b) => (a === 1 && b === 2 ? ruta : a === 1 && b === 5 ? otra : null);
  // la rama de la ruta es la "slight right" del juego: keep right
  const m = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightRight, B.straight) });
  assert.deepEqual([m.kind, m.direction], ['fork', 'right']);
  // la de la ruta sigue derecho (la autopista dobla al lado de una rampa
  // recta, I-15 en Helena): nada
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.straight, B.slightRight) }), null);
  // sin flecha en la ruta y con flecha en la otra: la otra es la salida
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(null, B.slightRight) }), null);
});

test('maneuver: bifurcacion pareja donde la ruta es la mas recta por angulo pero el juego le pone flecha al costado -> keep (I-35, San Antonio, 25-10)', () => {
  const B = { slightLeft: 2, straight: 4, slightRight: 8 };
  // a 100 m la ruta va 3,3 grados a la derecha y la otra 3,8 a la izquierda,
  // 12 m entre las dos: por angulo la ruta es la autopista y no se decia nada
  const geo = { route: [[0, -300], [0, 0], [7, 120], [12, 250], [20, 520]],
                extraNodes: [[-8, 120], [-30, 400]], edges: [[1, 5], [5, 6]] };
  const flechas = (ruta, otra) => (a, b) => (a === 1 && b === 2 ? ruta : a === 1 && b === 5 ? otra : null);
  assert.equal(detectManeuver(scenario(geo)), null);
  // el juego: la ruta por los carriles de la derecha con flecha a la derecha,
  // la otra derecho
  const m = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightRight, B.straight) });
  assert.deepEqual([m.kind, m.direction, m.parallel], ['fork', 'right', true]);
  // la ruta sigue derecho segun el juego: nada, como sin carriles
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.straight, B.slightLeft) }), null);
  // con los carriles de San Antonio (de 3, la ruta los dos de la derecha y la
  // otra los dos de la izquierda): keep right igual
  const sa = { ...scenario(geo), laneTurn: flechas(B.slightRight, B.straight), laneMask: flechas(6, 3) };
  assert.deepEqual([detectManeuver(sa).kind, detectManeuver(sa).direction], ['fork', 'right']);
  // la ruta se lleva dos carriles y la otra uno: la ruta es la autopista y la
  // otra un carril que sale (ATS, cerca de Lewiston, -79849,-52508): nada
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightRight, B.straight), laneMask: flechas(6, 1) }), null);
  // el lado lo dan los carriles, no la flecha: la ruta por el de la derecha
  // con flecha "slight left" (ETS2, 1785,-21153) es keep right
  const flechaAlReves = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightLeft, B.straight), laneMask: flechas(4, 3) });
  assert.deepEqual([flechaAlReves.kind, flechaAlReves.direction], ['fork', 'right']);
  // carriles mezclados (la ruta el 0 y el 2, la otra el 1): no dicen el lado, nada
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightRight, B.straight), laneMask: flechas(5, 2) }), null);
  // la otra sin flechas (sirven todos los carriles): no hay con que comparar, nada
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightRight, null) }), null);
  // espejado: la ruta es la de la izquierda
  const espejo = (p) => [-p[0], p[1]];
  const izq = { ...geo, route: geo.route.map(espejo), extraNodes: geo.extraNodes.map(espejo) };
  const l = detectManeuver({ ...scenario(izq), laneTurn: flechas(B.slightLeft, B.straight) });
  assert.deepEqual([l.kind, l.direction, l.parallel], ['fork', 'left', true]);
});

test('maneuver: salida pegada a la calzada que se va en un rulo, con los carriles partidos -> keep left (Reino Unido, reporte #50, 14-11)', () => {
  // ETS2, -50174,-13949: los dos carriles de la izquierda de tres se van por
  // una salida a la izquierda que da la vuelta por un rulo y cruza por arriba
  // (flecha "right" del juego); a los 100 m van a 2 m de la calzada, a los
  // 250 a 12 y despues el rulo vuelve. No se decia nada.
  const ruta = [[0, -300], [0, 0], [-2, 100], [-5, 200], [-12, 250], [-30, 300], [-60, 320], [-90, 300], [-95, 260], [-70, 240], [30, 260], [300, 300]];
  const geo = { route: ruta, extraNodes: [[0, 490]], edges: [[1, 12]] };
  const flechas = (r, o) => (a, b) => (a === 1 && b === 2 ? r : a === 1 && b === 12 ? o : null);
  const B = { left: 1, straight: 4, right: 16 };
  // sin carriles no hay como saber que es una salida: nada, como antes
  assert.equal(detectManeuver(scenario(geo)), null);
  const m = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.right, B.straight), laneMask: flechas(3, 6) });
  assert.deepEqual([m.kind, m.direction, m.parallel], ['fork', 'left', true]);
  // carriles mezclados, o la ruta se lleva mas carriles (es la autopista): nada
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.right, B.straight), laneMask: flechas(5, 2) }), null);
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(B.right, B.straight), laneMask: flechas(3, 4) }), null);
  // espejado (mano derecha): keep right
  const espejo = (p) => [-p[0], p[1]];
  const der = detectManeuver({ ...scenario({ ...geo, route: ruta.map(espejo), extraNodes: geo.extraNodes.map(espejo) }), laneTurn: flechas(B.left, B.straight), laneMask: flechas(6, 3) });
  assert.deepEqual([der.kind, der.direction], ['fork', 'right']);
  // pegadas hasta los 500 m (no se separan): nada
  const pegadas = { route: [[0, -300], [0, 0], [-2, 100], [-4, 250], [-6, 500], [-8, 700]], extraNodes: [[0, 900]], edges: [[1, 6]] };
  const f6 = (r, o) => (a, b) => (a === 1 && b === 2 ? r : a === 1 && b === 6 ? o : null);
  assert.equal(detectManeuver({ ...scenario(pegadas), laneTurn: f6(B.right, B.straight), laneMask: f6(3, 6) }), null);
});

test('maneuver: la autopista dobla en una salida y los carriles del juego dicen que sigue derecho -> nada, o keep sin nombre (I-90, 23-10)', () => {
  const B = { slightLeft: 2, straight: 4, slightRight: 8 };
  // la ruta (la autopista) dobla 10 grados a la izquierda y la salida se va
  // casi derecho por la derecha: por angulo, "keep left"
  const geo = { route: [[0, -300], [0, 0], [-8, 46], [-45, 250], [-110, 500]],
                extraNodes: [[4, 46], [30, 400]], edges: [[1, 5], [5, 6]] };
  const m = detectManeuver(scenario(geo));
  assert.deepEqual([m.kind, m.direction], ['fork', 'left']);
  const flechas = (ruta, otra) => (a, b) => (a === 1 && b === 2 ? ruta : a === 1 && b === 5 ? otra : null);
  // sin flechas en la ruta (sirven todos los carriles) y la otra "slight
  // right": seguir por la autopista al lado de una salida, nada (I-90 al
  // este de Missoula, -68763,-52020)
  assert.equal(detectManeuver({ ...scenario(geo), laneTurn: flechas(null, B.slightRight) }), null);
  // la ruta es la "straight" del juego pero no la sirven todos los carriles:
  // keep como antes, sin el nombre del cartel ("Keep left onto US-395" 1 km
  // antes de la salida a la US-395, -79816,-58949)
  const derecho = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.straight, B.slightRight) });
  assert.deepEqual([derecho.kind, derecho.direction, derecho.through], ['fork', 'left', true]);
  // la ruta es la "slight left" del juego: una bifurcacion de verdad (la US-93
  // y la I-90 en Missoula, -72993,-55079), con nombre
  const izq = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.slightLeft, B.straight) });
  assert.deepEqual([izq.kind, izq.direction, izq.through], ['fork', 'left', undefined]);
  // las dos derecho: no se sabe, manda el angulo
  const dos = detectManeuver({ ...scenario(geo), laneTurn: flechas(B.straight, B.straight) });
  assert.deepEqual([dos.kind, dos.through], ['fork', undefined]);
});

test('turnAfterFork: la curva callada de la rampa no tapa la salida (I-25 en Walsenburg, Discord 18-10)', () => {
  const { turnAfterFork } = require('./pure.js');
  // la ruta sale a la derecha en el nodo 1 (la autopista sigue derecho por
  // 6-7) y a 180 m la rampa dobla 47 grados a la izquierda en el nodo 3
  const geo = (otra) => {
    const ctx = scenario({ route: [[0, -300], [0, 0], [15, 100], [30, 180], [-60, 300], [-200, 450]],
      extraNodes: [[-5, 150], [-5, 600], ...otra], edges: [[1, 6], [6, 7], [3, 8], [8, 9]] });
    ctx.pts[3][3] = 1;
    return ctx;
  };
  // en el nodo 3 solo sale otra calle que vuelve para atras: el giro se
  // calla, no se anuncia, y la salida tiene que avisarse
  assert.equal(turnAfterFork(geo([[100, 100], [150, 0]]), 1), false);
  // una calle que sigue derecho al norte: el giro de la rampa se anuncia y
  // la salida se deja (como antes)
  assert.equal(turnAfterFork(geo([[35, 400], [40, 700]]), 1), true);
  // sin grafo no se sabe si se calla: cuenta
  assert.equal(turnAfterFork({ ...geo([[100, 100], [150, 0]]), adjacency: null }, 1), true);
  // el giro mas lejos que legM no cuenta
  assert.equal(turnAfterFork(geo([[35, 400], [40, 700]]), 1, 150), false);
  // Salir a la derecha y doblar a la izquierda al final de la rampa: la salida
  // se avisa primero (salida 115 de Rockford, Discord 18-10). Si el giro es
  // para el mismo lado, como antes.
  assert.equal(turnAfterFork(geo([[35, 400], [40, 700]]), 1, 250, 50, 100, undefined, 60, 'right'), false);
  assert.equal(turnAfterFork(geo([[35, 400], [40, 700]]), 1, 250, 50, 100, undefined, 60, 'left'), true);
  // Si el nodo no es una salida de una mano (en el prefab de una rotonda o
  // un cruce, una calle vuelve al nodo), tambien como antes.
  const dobleMano = geo([[35, 400], [40, 700]]);
  dobleMano.adjacency.get(6).push([1]);
  assert.equal(turnAfterFork(dobleMano, 1, 250, 50, 100, undefined, 60, 'right'), true);
});

test('turnAfterFork: la cruz que sigue a la curva callada de la rampa no tapa la salida (US-395 en Spokane, 23-10)', () => {
  const { turnAfterFork, continuesTurn, junctionManeuver } = require('./pure.js');
  // la ruta sale a la derecha de la autopista en el nodo 1, la rampa dobla a
  // la derecha sin otra calle en el nodo 5 (callada) y 20 m despues cruza
  // derecho una cruz (nodo 7). Medido con 60 m de entrada, en la cruz "dobla"
  // 45 grados y hay otras calles: un giro que se anuncia, pero
  // findUpcomingTurn lo junta con la curva callada (continuesTurn) y no dice
  // nada. Contarlo dejaba sin aviso la salida ("Continue straight" en la
  // salida a la US-395 norte, ATS, -80764,-58654)
  const ctx = scenario({ route: [[0, -300], [0, 0], [13, 44], [22, 114], [24, 170], [38, 188], [43, 188], [58, 188], [103, 187], [200, 186]],
    extraNodes: [[-4, 46], [-10, 400], [81, 209], [100, 400], [81, 165], [100, -50]],
    edges: [[1, 10], [10, 11], [7, 12], [12, 13], [7, 14], [14, 15]] });
  ctx.pts[5][3] = 1;
  ctx.pts[7][3] = 1;
  const geoCtx = { ...ctx, legM: 60, turnThreshold: 35 };
  // asi lo ve findUpcomingTurn: la curva callada y la cruz que la sigue
  const curva = junctionManeuver({ ...geoCtx, i: 5, iEnd: 5 }, 50, 100, 0, 60).m;
  const cruz = junctionManeuver({ ...geoCtx, i: 7, iEnd: 7 }, 50, 100, 0, 60).m;
  assert.deepEqual([curva.kind, curva.quiet, cruz.kind, cruz.quiet], ['turn', true, 'turn', false]);
  assert.ok(continuesTurn({ direction: curva.direction, outBearing: curva.outBearing, quiet: true, end: ctx.cum[5] }, cruz, ctx.cum[7], 80, 135, 35));
  assert.equal(turnAfterFork(geoCtx, 1, 250, 50, 100, 0, 60, 'right'), false);
  // sin la curva callada antes, la cruz que dobla de verdad sigue contando
  const sinCurva = scenario({ route: [[0, -300], [0, 0], [13, 44], [22, 114], [24, 170], [70, 220], [120, 230]],
    extraNodes: [[-4, 46], [-10, 400], [24, 300], [24, 500]],
    edges: [[1, 7], [7, 8], [4, 9], [9, 10]] });
  sinCurva.pts[4][3] = 1;
  assert.equal(turnAfterFork({ ...sinCurva, legM: 60, turnThreshold: 35 }, 1, 250, 50, 100, 0, 60, 'right'), true);
});

test('maneuver: seguir por la autopista cuando sale una rampa suave -> nada (la ruta es la mas recta)', () => {
  const ctx = scenario({ route: [[0, -300], [0, 0], [0, 120], [0, 400]],
                         extraNodes: [[14, 120], [40, 400]], edges: [[1, 4], [4, 5]] });
  assert.equal(detectManeuver(ctx), null);
});

test('layoutAnchor y layoutCss: un panel pegado abajo sigue pegado abajo con el mapa mas alto (Gargamosch, 11-10)', () => {
  const { layoutAnchor, layoutCss } = require('./pure.js');
  const area = { left: 0, top: 0, width: 400, height: 600 };
  // abajo a la derecha, pegado al borde: se guarda desde abajo y la derecha
  const abajo = layoutAnchor({ left: 250, top: 480, width: 150, height: 120 }, area);
  assert.deepEqual(abajo, { r: 0, b: 0 });
  assert.deepEqual(layoutCss(abajo), { left: 'auto', right: '0%', top: 'auto', bottom: '0%', transformOrigin: '100% 100%' });
  // arriba a la izquierda: como antes, desde arriba y la izquierda
  const arriba = layoutAnchor({ left: 20, top: 30, width: 100, height: 50 }, { ...area, left: 10, top: 10 });
  assert.deepEqual(arriba, { x: 2.5, y: 3.3 });
  assert.deepEqual(layoutCss(arriba), { left: '2.5%', right: 'auto', top: '3.3%', bottom: 'auto', transformOrigin: '0 0' });
  // lo guardado antes del cambio ({x, y}) se lee igual
  assert.deepEqual(layoutCss({ x: 60, y: 80, s: 1.5 }), { left: '60%', right: 'auto', top: '80%', bottom: 'auto', transformOrigin: '0 0' });
  // un poco afuera del mapa (redondeos) no da negativos
  assert.deepEqual(layoutAnchor({ left: 251, top: 481, width: 150, height: 120 }, area), { r: 0, b: 0 });
});

test('routeProgressTotal: la barra no vuelve a cero al recargar (Gargamosch, 11-10)', () => {
  const { routeProgressTotal } = require('./pure.js');
  const now = 1e12, H = 3600 * 1000;
  // con trabajo, por el GPS del juego: la distancia planeada aunque la pagina sea nueva
  assert.equal(routeProgressTotal({ kind: 'dest', manual: false, plannedKm: 2300, remainingKm: 1140, seenKm: 0, key: 'a', now }), 2300);
  // yendo a buscar la carga, o con ruta propia, la planeada no cuenta
  assert.equal(routeProgressTotal({ kind: 'pickup', manual: false, plannedKm: 2300, remainingKm: 12, seenKm: 15, key: 'a', now }), 15);
  assert.equal(routeProgressTotal({ kind: 'dest', manual: true, plannedKm: 2300, remainingKm: 900, seenKm: 0, key: 'a', now }), 900);
  // sin trabajo: lo guardado para esta ruta, si no vencio y es la misma
  const stored = { key: 'a', total: 640, at: now - H };
  assert.equal(routeProgressTotal({ kind: 'waypoint', manual: true, remainingKm: 300, seenKm: 0, stored, key: 'a', now }), 640);
  assert.equal(routeProgressTotal({ kind: 'waypoint', manual: true, remainingKm: 300, seenKm: 0, stored, key: 'b', now }), 300);
  assert.equal(routeProgressTotal({ kind: 'waypoint', manual: true, remainingKm: 300, seenKm: 0, stored: { ...stored, at: now - 13 * H }, key: 'a', now }), 300);
  // nunca menos de lo que falta ni de lo visto
  assert.equal(routeProgressTotal({ kind: 'dest', manual: false, plannedKm: 500, remainingKm: 520, seenKm: 530, key: 'a', now }), 530);
  assert.equal(routeProgressTotal({ kind: 'dest', manual: false, plannedKm: null, remainingKm: null, seenKm: 0, key: 'a', now }), 0);
});

test('routeDismissed: la ruta borrada a mano se puede volver a mostrar (Discord, 15-10)', () => {
  const { routeIdentity, routeDismissed } = require('./pure.js');
  const viaje = { game: 'ats', citySrc: 'Reno', cityDst: 'Elko', companySrcId: 'wal', companyDstId: 'tree_et',
    onJob: true, isCargoLoaded: true, cargo: 'Lumber' };
  const objetivo = { kind: 'dest', key: 'dest:tree_et@elko' };
  const borrada = routeIdentity(viaje);
  // el mismo viaje: oculta, con el boton para traerla
  assert.equal(routeDismissed(borrada, { ...viaje, position: { x: 1, z: 2 } }, objetivo), true);
  // otro trabajo, o enganchar la carga: la ruta vuelve sola y no hay "oculta"
  assert.equal(routeDismissed(borrada, { ...viaje, cityDst: 'Ely' }, objetivo), false);
  assert.equal(routeDismissed(borrada, { ...viaje, isCargoLoaded: false }, objetivo), false);
  // nada que mostrar (sin trabajo ni waypoints) o nada borrado: no hay boton
  assert.equal(routeDismissed(borrada, viaje, null), false);
  assert.equal(routeDismissed(null, viaje, objetivo), false);
  assert.equal(routeDismissed(borrada, null, objetivo), false);
  // cliente viejo sin los campos del trabajo: igual se reconoce el mismo viaje
  const viejo = { game: 'ets2', cityDst: 'Berlin' };
  assert.equal(routeDismissed(routeIdentity(viejo), { ...viejo }, objetivo), true);
});

test('routeDismissed: una ruta de waypoints borrada tambien se puede traer (Brackenreach, 15-10)', () => {
  const { routeIdentity, routeDismissed, plainWaypoints } = require('./pure.js');
  // destino del evento de Halloween, fuera del mapa: sin objetivo propio, la
  // ruta eran los waypoints, y el borrado se los llevo
  const evento = { game: 'ats', citySrc: 'Dallas', cityDst: 'Brackenreach', companySrcId: 'wal', companyDstId: 'castle',
    onJob: true, isCargoLoaded: true, cargo: 'Halloween Treats' };
  const borrada = routeIdentity(evento);
  assert.equal(routeDismissed(borrada, evento, null, 2), true);
  assert.equal(routeDismissed(borrada, evento, null, 0), false);
  assert.equal(routeDismissed(borrada, evento, null), false);
  // otro viaje: el borrado ya no cuenta, aunque haya waypoints guardados
  assert.equal(routeDismissed(borrada, { ...evento, onJob: false }, null, 2), false);
  // lo que se guarda: sin marcador y sin el de seguir al lider del convoy
  const marcador = { remove() {} };
  assert.deepEqual(plainWaypoints([
    { pos: [1, 2], inGame: true, label: 'A', kind: null, marker: marcador },
    { pos: [3, 4], inGame: false, label: null, kind: 'g', marker: marcador },
    { pos: [5, 6], inGame: false, label: 'Lider', marker: marcador, convoyFollow: true },
  ]), [
    { pos: [1, 2], inGame: true, label: 'A' },
    { pos: [3, 4], inGame: false, label: null, kind: 'g' },
  ]);
});

test('alternateModVariants: otros mapas publicados para Grand Utopia con RusMap o ROEX (07-11)', () => {
  const { alternateModVariants } = require('./pure.js');
  const publicadas = { ets2_promods_rusmap_roex: '1', ets2_promods_roex: '1', ets2_promods_rusmap: '1' };
  const todos = { eu_grand_utopia: true, grand_utopia: true, promods: true, rusmap: true, roextended: true };
  assert.deepEqual(alternateModVariants('ets2', todos, publicadas), ['ets2_promods_rusmap_roex', 'ets2_promods_roex', 'ets2_promods_rusmap']);
  assert.deepEqual(alternateModVariants('ets2', { ...todos, rusmap: false }, publicadas), ['ets2_promods_roex']);
  assert.deepEqual(alternateModVariants('ets2', { ...todos, roextended: false }, publicadas), ['ets2_promods_rusmap']);
  // Sin publicar no se ofrece
  assert.deepEqual(alternateModVariants('ets2', todos, { ets2_promods_rusmap: '1' }), ['ets2_promods_rusmap']);
  // Sin Grand Utopia, resolveModVariant ya elige el que trae todo
  assert.deepEqual(alternateModVariants('ets2', { ...todos, eu_grand_utopia: false }, publicadas), []);
  assert.deepEqual(alternateModVariants('ets2', { eu_grand_utopia: true, promods: true }, publicadas), []);
  assert.deepEqual(alternateModVariants('ats', todos, publicadas), []);
  assert.deepEqual(alternateModVariants('ets2', null, publicadas), []);
});

test('variantForJobPlace: el primer mapa con el destino y con el camion adentro', () => {
  const { variantForJobPlace } = require('./pure.js');
  const eugu = { variant: 'eugu', cities: [
    { Token: 'bucuresti', Name: 'Bucharest', X: 60000, Y: 30000 },
    { Token: 'assamaka', Name: 'Assamaka', X: -218000, Y: -5000 },
  ] };
  const roex = { variant: 'roex', cities: [
    { Token: 'bucuresti', Name: 'Bucharest', X: 60000, Y: 30000 },
    { Token: 'kerson', Name: 'Херсон', X: 84000, Y: 15000 },
  ] };
  const enBucarest = { x: 60000, z: 30000 };
  assert.equal(variantForJobPlace([eugu, roex], { id: 'kerson', name: 'x', ...enBucarest }), 'roex');
  // Sin id, o con un id que no esta, por el nombre que manda el juego
  assert.equal(variantForJobPlace([eugu, roex], { name: 'Херсон', ...enBucarest }), 'roex');
  assert.equal(variantForJobPlace([eugu, roex], { id: 'otro', name: 'Assamaka', ...enBucarest }), 'eugu');
  // Con varios, el primero
  assert.equal(variantForJobPlace([eugu, roex], { id: 'bucuresti', ...enBucarest }), 'eugu');
  assert.equal(variantForJobPlace([roex, eugu], { id: 'bucuresti', ...enBucarest }), 'roex');
  // En ninguno: el evento de Halloween
  assert.equal(variantForJobPlace([eugu, roex], { id: 'brackenreach', name: 'Brackenreach', ...enBucarest }), null);
  // Desde las islas no sirve un mapa que no las tiene
  assert.equal(variantForJobPlace([roex], { id: 'kerson', x: -218000, z: -5000 }), null);
  // Sin posicion todavia, alcanza con el destino
  assert.equal(variantForJobPlace([roex], { id: 'kerson' }), 'roex');
  // Un mapa que no se pudo bajar no cuenta
  assert.equal(variantForJobPlace([{ variant: 'x', cities: null }, roex], { id: 'kerson', ...enBucarest }), 'roex');
  assert.equal(variantForJobPlace([], { id: 'kerson' }), null);
});

test('localMapRebuilt: el mapa armado en la PC que se ve, con otros archivos', () => {
  const { localMapRebuilt } = require('./pure.js');
  assert.equal(localMapRebuilt('local_ats', 'aaaaaaaaaaaa', 'bbbbbbbbbbbb'), true);
  assert.equal(localMapRebuilt('local_ats', 'aaaaaaaaaaaa', 'aaaaaaaaaaaa'), false);
  // la primera vez que se lo ve, o si deja de estar, no hay nada que recargar
  assert.equal(localMapRebuilt('local_ats', undefined, 'bbbbbbbbbbbb'), false);
  assert.equal(localMapRebuilt('local_ats', 'aaaaaaaaaaaa', undefined), false);
  // uno de R2 no se recarga por esto, ni si todavia no hay mapa
  assert.equal(localMapRebuilt('ats', '20261104', '20261105'), false);
  assert.equal(localMapRebuilt(null, null, undefined), false);
});

test('canOfferMapBuild: con mods, con cliente con armador y sin mapa armado', () => {
  const { canOfferMapBuild } = require('./pure.js');
  const si = { modsAuto: true, clientConnected: true, spectator: false, demo: false, hasLocalMap: false, clientHasBuilder: true, modNames: ['RusMap'] };
  assert.equal(canOfferMapBuild(si), true);
  assert.equal(canOfferMapBuild({ ...si, modsAuto: false }), false);
  assert.equal(canOfferMapBuild({ ...si, clientConnected: false }), false);
  assert.equal(canOfferMapBuild({ ...si, spectator: true }), false);
  assert.equal(canOfferMapBuild({ ...si, demo: true }), false);
  assert.equal(canOfferMapBuild({ ...si, hasLocalMap: true }), false);
  assert.equal(canOfferMapBuild({ ...si, clientHasBuilder: false }), false);
  assert.equal(canOfferMapBuild({ ...si, modNames: [] }), false);
  assert.equal(canOfferMapBuild({ ...si, modNames: null }), false);
  assert.equal(canOfferMapBuild(), false);
});

test('offMapJobPlace: trabajo a un lugar que no esta en el mapa (Brackenreach, 15-10)', () => {
  const { offMapJobPlace } = require('./pure.js');
  const evento = { game: 'ats', citySrc: 'Dallas', cityDst: 'Brackenreach', companyDst: 'Castle Brackenhelm',
    onJob: true, isCargoLoaded: true };
  // sin objetivo con el mapa ya cargado: se dice por que no hay ruta
  assert.equal(offMapJobPlace(evento, null, true), 'Brackenreach');
  assert.equal(offMapJobPlace({ ...evento, cityDst: '' }, null, true), 'Castle Brackenhelm');
  // mientras cargan las ciudades o los POIs tampoco se encuentra: nada
  assert.equal(offMapJobPlace(evento, null, false), null);
  // con un waypoint (o el destino encontrado) ya hay objetivo
  assert.equal(offMapJobPlace(evento, { kind: 'waypoint', key: 'wp:1,2' }, true), null);
  // sin trabajo, o cliente viejo sin onJob: no hay destino que avisar
  assert.equal(offMapJobPlace({ ...evento, onJob: false }, null, true), null);
  assert.equal(offMapJobPlace({ game: 'ats', cityDst: 'Brackenreach' }, null, true), null);
  assert.equal(offMapJobPlace({ game: 'ats', onJob: true }, null, true), null);
  assert.equal(offMapJobPlace(null, null, true), null);
});

test('gameEventAreaAt y gameEventCity: Winterland, el evento de Navidad (16-12)', () => {
  const { gameEventAreaAt, gameEventCity, GAME_EVENT_AREAS } = require('./pure.js');
  // la caja de map/europe.external.sii y map/usa.external.sii (iguales en los dos juegos)
  assert.equal(gameEventAreaAt({ x: -160000, z: 124000 }).name, 'Winterland');
  assert.equal(gameEventAreaAt({ x: -164000, z: 120000 }).name, 'Winterland');
  // un poco afuera de la caja (el portal, la calle de entrada) todavia cuenta
  assert.equal(gameEventAreaAt({ x: -164900, z: 128900 }).name, 'Winterland');
  // mas alla del margen, o en el mapa de siempre, no
  assert.equal(gameEventAreaAt({ x: -165100, z: 124000 }), null);
  assert.equal(gameEventAreaAt({ x: -160000, z: 129100 }), null);
  assert.equal(gameEventAreaAt({ x: -104665, z: 7299 }), null);
  assert.equal(gameEventAreaAt({ x: 0, z: 0 }), null);
  // sin posicion o con un dato roto
  assert.equal(gameEventAreaAt(null), null);
  assert.equal(gameEventAreaAt({ x: NaN, z: 124000 }), null);
  assert.equal(gameEventAreaAt({ x: -160000 }), null);
  // la ciudad del evento (def/city.xmas2023.sii)
  assert.equal(gameEventCity('x_village').name, 'Winterland');
  assert.equal(gameEventCity('berlin'), null);
  assert.equal(gameEventCity(''), null);
  assert.equal(gameEventCity(undefined), null);
  // otra lista (el evento siguiente)
  const otra = [{ name: 'Otro', cities: ['h_town'], minX: 0, maxX: 10, minZ: 0, maxZ: 10 }];
  assert.equal(gameEventAreaAt({ x: 5, z: 5 }, otra).name, 'Otro');
  assert.equal(gameEventCity('h_town', otra).name, 'Otro');
  assert.equal(gameEventCity('x_village', otra), null);
  // cada zona con nombre, ciudades y una caja que no esta al reves
  for (const a of GAME_EVENT_AREAS) {
    assert.ok(a.name && a.cities.length);
    assert.ok(a.minX < a.maxX && a.minZ < a.maxZ);
  }
});

test('hasJobDestination: un trabajo terminado sin evento no deja la ruta al destino (16-10)', () => {
  const { hasJobDestination } = require('./pure.js');
  const trabajo = { game: 'ats', citySrc: 'Reno', cityDst: 'Sacramento', companyDstId: 'wal_food',
    cityDstId: 'sacramento', jobMarket: 'external_contracts', onJob: true, isCargoLoaded: true };
  assert.equal(hasJobDestination(trabajo), true);
  // carga externa cancelada al pedir la grua: onJob en false, el destino queda
  assert.equal(hasJobDestination({ ...trabajo, onJob: false }), false);
  // con el evento el plugin borra el destino
  assert.equal(hasJobDestination({ ...trabajo, onJob: false, cityDst: null }), false);
  // cliente < 1.3.1, sin onJob: rutea al destino como antes
  const { onJob, ...viejo } = trabajo;
  assert.equal(hasJobDestination(viejo), true);
  assert.equal(hasJobDestination({ game: 'ats', onJob: true }), false);
  assert.equal(hasJobDestination(null), false);
});

test('noRouteReason: sin trabajo, la ruta del GPS del juego se explica en vez de "No destination set" (#56)', () => {
  const { noRouteReason } = require('./pure.js');
  // ATS sin trabajo con un destino puesto en el GPS del juego: el SDK da los km, no el punto
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: false, gameRouteKm: 312.4 }), 'game_gps');
  // ni trabajo ni GPS del juego
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: false, gameRouteKm: 0 }), 'none');
  // clientes viejos sin el campo
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: false, gameRouteKm: undefined }), 'none');
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: false, gameRouteKm: NaN }), 'none');
  // con trabajo o waypoint la app tiene a donde ir: si no hay indicaciones es por otra cosa
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: false, gameRouteKm: 312.4 }), null);
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: true, gameRouteKm: 312.4 }), null);
  // Con destino y sin grafo de rutas: por que no hay ruta, no "No destination
  // set" (la demo en un telefono, 03-11).
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: false, routing: 'loading' }), 'graph_loading');
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: false, routing: 'failed' }), 'graph_failed');
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: false, routing: 'off' }), 'routing_off');
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: false, routing: 'ready' }), null);
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: true, routing: 'failed' }), null);
  // En la zona de un evento del juego (Winterland): ni el trabajo ni los km del GPS del
  // juego sirven para buscar ruta o empresas; se dice donde esta.
  assert.equal(noRouteReason({ hasTarget: true, hasRoute: false, gameRouteKm: 12, eventArea: true }), 'event_area');
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: false, gameRouteKm: 0, eventArea: true }), 'event_area');
  assert.equal(noRouteReason({ hasTarget: false, hasRoute: false, gameRouteKm: 312.4, eventArea: false }), 'game_gps');
});

test('routeGraphRetryDue: el grafo que no bajo se vuelve a pedir, cada vez mas espaciado (beta 0.2.1, 11-11)', () => {
  const { routeGraphRetryDue, ROUTE_GRAPH_LATE_RETRY_S } = require('./pure.js');
  const t0 = 1_000_000;
  const al = (failures, s) => routeGraphRetryDue({ state: 'failed', failures, failedAt: t0, now: t0 + s * 1000 });
  // la primera vez, al minuto; despues 2 y 5 minutos, y de ahi cada 5
  assert.deepEqual(ROUTE_GRAPH_LATE_RETRY_S, [60, 120, 300]);
  assert.equal(al(1, 59), false);
  assert.equal(al(1, 60), true);
  assert.equal(al(2, 119), false);
  assert.equal(al(2, 120), true);
  assert.equal(al(3, 299), false);
  assert.equal(al(3, 300), true);
  assert.equal(al(9, 299), false);
  assert.equal(al(9, 300), true);
  // bajando, listo o apagado (liviano sin ruteo, espectador): nada
  for (const state of ['loading', 'ready', 'off']) {
    assert.equal(routeGraphRetryDue({ state, failures: 1, failedAt: t0, now: t0 + 3600e3 }), false, state);
  }
  // sin un fallo anotado no hay de cuando contar
  assert.equal(routeGraphRetryDue({ state: 'failed', failures: 0, failedAt: t0, now: t0 + 3600e3 }), false);
  assert.equal(routeGraphRetryDue({ state: 'failed', failures: 1, failedAt: NaN, now: t0 + 3600e3 }), false);
  assert.equal(routeGraphRetryDue({ state: 'failed', failures: 1, failedAt: t0, now: undefined }), false);
});

test('poisRetryDue: los POIs que no bajaron se vuelven a pedir (reporte #75)', () => {
  const { poisRetryDue, POIS_RETRY_S } = require('./pure.js');
  const t0 = 1e12;
  POIS_RETRY_S.forEach((s, i) => {
    assert.equal(poisRetryDue({ failures: i + 1, failedAt: t0, now: t0 + s * 1000 - 1 }), false, `antes de ${s}`);
    assert.equal(poisRetryDue({ failures: i + 1, failedAt: t0, now: t0 + s * 1000 }), true, `a los ${s}`);
  });
  const ultimo = POIS_RETRY_S[POIS_RETRY_S.length - 1];
  assert.equal(poisRetryDue({ failures: 50, failedAt: t0, now: t0 + ultimo * 1000 }), true);
  assert.equal(poisRetryDue({ failures: 0, failedAt: t0, now: t0 + 3600e3 }), false);
  assert.equal(poisRetryDue({ failures: 1, failedAt: NaN, now: t0 }), false);
});

test('turnReportPoisLine: sin POIs el reporte dice que los km van sin escala de ciudad', () => {
  const { turnReportPoisLine, turnReportText } = require('./pure.js');
  assert.equal(turnReportPoisLine({ ready: true, failures: 0, error: null }), null);
  assert.equal(turnReportPoisLine(null), null);
  assert.equal(turnReportPoisLine({ ready: false, failures: 0, error: null }), 'Places: loading, distances without city scale');
  assert.equal(turnReportPoisLine({ ready: false, failures: 2, error: 'HTTP 404' }), 'Places: failed 2 times (HTTP 404), distances without city scale');
  const texto = turnReportText({ game: 'ats', map: 'ats', web: 'x', client: null, truck: null, now: 0, items: [], formatTime: () => '--', places: { ready: false, failures: 1, error: 'sin red' } });
  assert.match(texto, /\nPlaces: failed \(sin red\)/);
});

test('turnReportGraphLine: el grafo que no esta listo va al turn report con su error', () => {
  const { turnReportGraphLine, turnReportText } = require('./pure.js');
  assert.equal(turnReportGraphLine({ state: 'failed', failures: 1, error: 'sin red' }), 'Road network: failed (sin red)');
  assert.equal(turnReportGraphLine({ state: 'failed', failures: 3, error: 'HTTP 404' }), 'Road network: failed 3 times (HTTP 404)');
  // reintentando: el error de la vez anterior sigue sirviendo
  assert.equal(turnReportGraphLine({ state: 'loading', failures: 2, error: 'HTTP 0' }), 'Road network: loading (HTTP 0)');
  assert.equal(turnReportGraphLine({ state: 'loading', failures: 0, error: null }), 'Road network: loading');
  assert.equal(turnReportGraphLine({ state: 'off', failures: 0, error: null }), 'Road network: off');
  assert.equal(turnReportGraphLine({ state: 'ready', failures: 0, error: null }), null);
  assert.equal(turnReportGraphLine(null), null);
  // un error largo no se come el mensaje de Discord
  assert.ok(turnReportGraphLine({ state: 'failed', failures: 1, error: 'x'.repeat(5000) }).length < 140);
  const hora = (ms) => `h${ms}`;
  const txt = turnReportText({ game: 'ats', map: 'ats', web: 'x', client: '1.5.38', truck: [-30078, -14738], now: 1, items: [],
    formatTime: hora, speed: { kmh: 0, limitKmh: 0 }, graph: { state: 'failed', failures: 4, error: 'sin red' } });
  assert.equal(txt.split('\n')[5], 'Road network: failed 4 times (sin red)');
  const listo = turnReportText({ game: 'ats', map: 'ats', web: 'x', client: null, truck: null, now: 1, items: [], formatTime: hora,
    graph: { state: 'ready', failures: 0, error: null } });
  assert.ok(!listo.includes('Road network'));
});

test('turnReportGameGpsLine: los waypoints de la partida y los km de cada candidato (13-12)', () => {
  const { turnReportGameGpsLine, turnReportText } = require('./pure.js');
  const hora = (ms) => `h${ms}`;
  const save = { savedAt: 100, waypoints: [[-78337.4, 63452.6], [-56413, 64667]] };
  // Sin buscar todavia (o la busqueda es de otra partida): solo lo que trajo.
  assert.equal(turnReportGameGpsLine(save, null, hora), 'Game GPS save: saved h100000, 2 waypoints -78337, 63453 / -56413, 64667; not checked');
  assert.equal(turnReportGameGpsLine(save, { savedAt: 99, tried: [] }, hora).endsWith('; not checked'), true);
  // De recien, con el trabajo, y ninguno coincide: los km de cada uno, sin camino tambien.
  const busqueda = { savedAt: 100, t: 5000, truck: [-80001.6, 63000.2], fresh: true, job: true, gameKm: 538.24,
    tried: [{ skipped: 0, kind: null, km: 581.31 }, { skipped: 1, kind: null, km: 600 }, { skipped: 2, kind: null, km: null }], picked: null };
  assert.equal(turnReportGameGpsLine(save, busqueda, hora),
    'Game GPS save: saved h100000, 2 waypoints -78337, 63453 / -56413, 64667; checked h5000, fresh, with the job, truck at -80002, 63000, '
    + 'game GPS 538.2 km: skip 0 581.3 km, skip 1 600.0 km, skip 2 no route; none matched');
  // Sin trabajo, la empresa del remolque y la elegida.
  const libre = { ...busqueda, fresh: false, job: false, tried: [{ skipped: 0, kind: 'dest', km: 540 }, { skipped: 0, kind: 'pickup', km: 12 }], picked: 0 };
  assert.ok(turnReportGameGpsLine(save, libre, hora).endsWith('not fresh, truck at -80002, 63000, game GPS 538.2 km: skip 0 540.0 km, pickup 12.0 km; picked skip 0'));
  assert.ok(turnReportGameGpsLine(save, { ...libre, picked: 'pickup' }, hora).endsWith('; picked pickup'));
  // Muchos waypoints o candidatos no se comen el mensaje.
  const muchos = { savedAt: 100, waypoints: Array.from({ length: 30 }, (_, k) => [k * 1000, -k * 1000]) };
  const largo = turnReportGameGpsLine(muchos, { ...busqueda, tried: Array.from({ length: 31 }, (_, k) => ({ skipped: k, km: 100 + k })) }, hora);
  assert.ok(largo.includes('(+22 more)') && largo.includes('(+25 more)') && largo.length < 500, largo);
  // Sin partida, nada; una partida sin waypoints (el GPS sin ruta) tambien se dice.
  assert.equal(turnReportGameGpsLine(null, busqueda, hora), null);
  assert.equal(turnReportGameGpsLine({ waypoints: [] }, null, hora), null);
  assert.equal(turnReportGameGpsLine({ savedAt: 100, waypoints: [] }, null, hora), 'Game GPS save: saved h100000, 0 waypoints; not checked');
  // En el reporte, despues de "Route:".
  const txt = turnReportText({ game: 'ets2', map: 'ets2', web: 'x', client: '1.5.50', truck: [1, 2], now: 1, items: [], formatTime: hora,
    route: { profile: 'fastest', to: { kind: 'dest', x: 1, z: 2 }, via: [] }, gameGps: { save, search: busqueda } });
  const lineas = txt.split('\n');
  const i = lineas.findIndex(l => l.startsWith('Route: '));
  assert.ok(i > 0 && lineas[i + 1].startsWith('Game GPS save: saved h100000'), txt);
  assert.ok(!turnReportText({ game: 'ets2', map: 'ets2', web: 'x', client: null, truck: null, now: 1, items: [], formatTime: hora }).includes('Game GPS'));
  // Sin partida porque el cliente no la lee (log del 20-12): se dice; un cliente
  // viejo (undefined) o con el ajuste prendido y sin partida todavia, nada.
  assert.equal(turnReportGameGpsLine(null, null, hora, false), 'Game GPS save: off in the client');
  assert.equal(turnReportGameGpsLine(null, null, hora, null), 'Game GPS save: not answered in the client');
  assert.equal(turnReportGameGpsLine(null, null, hora, undefined), null);
  assert.equal(turnReportGameGpsLine(null, null, hora, true), null);
  assert.ok(turnReportGameGpsLine(save, null, hora, false).startsWith('Game GPS save: saved'));
  assert.ok(turnReportText({ game: 'ats', map: 'ats', web: 'x', client: '1.5.54', truck: [1, 2], now: 1, items: [], formatTime: hora,
    gameGps: { save: null, search: null, readSaves: false } }).includes('\nGame GPS save: off in the client'));
});

test('turnReportMapLines y turnReportDlcLine: por que ese mapa y que DLC se evitan (#41, #43)', () => {
  const { turnReportMapLines, turnReportDlcLine, turnReportText, TURN_REPORT_MODS_CHARS } = require('./pure.js');
  // Automatico con la lista del cliente: los mods de mapa que encendieron la variante.
  assert.deepEqual(turnReportMapLines({ auto: true, detected: { promods: true, rusmap: true, c2c: false }, names: null }),
    ['Map choice: auto, detected promods, rusmap']);
  assert.deepEqual(turnReportMapLines({ auto: true, detected: { promods: false } }), ['Map choice: auto, detected no map mods']);
  // El armado en la PC gana sobre lo detectado.
  assert.deepEqual(turnReportMapLines({ auto: true, local: true, detected: { reforma: true } }), ['Map choice: auto, map built on this PC']);
  // Sin la lista del cliente manda Ajustes aunque este en automatico.
  assert.deepEqual(turnReportMapLines({ auto: true, detected: null, manual: 'promods' }),
    ['Map choice: auto, no mod list from the client (falls back to promods)']);
  assert.deepEqual(turnReportMapLines({ auto: false, manual: null, version: '1.61', jobMap: 'ets2_promods' }),
    ['Map choice: manual, base; game version 1.61; switched to ets2_promods for this job']);
  assert.match(turnReportMapLines({ auto: true, jobMap: 'ets2_promods', jobMapByRoads: true })[0], /switched to ets2_promods, the truck is on its roads/);
  assert.deepEqual(turnReportMapLines(null), []);
  // Los nombres que parecen de mapa van primero, y la lista larga se corta con "+N more".
  const muchos = [...Array.from({ length: 60 }, (_, k) => `Truck skin pack number ${k}`), 'ProMods Europe', 'Coast to Coast'];
  const [, mods] = turnReportMapLines({ auto: true, detected: { promods: true }, names: muchos });
  assert.ok(mods.startsWith('Active mods (62): ProMods Europe, Coast to Coast, Truck skin pack number 0'), mods);
  assert.match(mods, /\(\+\d+ more\)$/);
  assert.ok(mods.length < TURN_REPORT_MODS_CHARS + 40, mods.length);
  assert.deepEqual(turnReportMapLines({ auto: true, detected: {}, names: [] }), ['Map choice: auto, detected no map mods', 'Active mods: none']);

  // El #41: la tabla de ETS2 sobre un mapa de ATS se ve en "ets2 list".
  assert.equal(turnReportDlcLine({ table: 'ets2', auto: true, detected: 5, total: 12, off: ['blke', 'iberia'], unchecked: false }),
    'DLC: auto, ets2 list, 5 of 12 detected, avoiding blke, iberia');
  assert.equal(turnReportDlcLine({ table: 'ats', auto: true, detected: null, total: 22, off: [], unchecked: false }),
    'DLC: auto, ats list, none from the client yet, avoiding none');
  assert.equal(turnReportDlcLine({ table: 'ats', auto: false, detected: null, total: 22, off: ['nm'], unchecked: true }),
    'DLC: manual, ats list, avoiding nm; route uses an unchecked DLC');
  assert.equal(turnReportDlcLine(null), null);

  // En el reporte: el mapa abajo de "Map:", los DLC despues de "Route:"; sin los datos, como antes.
  const hora = (ms) => `h${ms}`;
  const base = { game: 'ats', map: 'local_ats', web: 'x', client: '1.5.39', truck: [1, 2], now: 1, items: [], formatTime: hora,
    route: { profile: 'fastest', to: { kind: 'dest', x: 68228, z: 57696 }, via: [] } };
  const lineas = turnReportText({ ...base, mapChoice: { auto: true, local: true }, dlc: { table: 'ats', auto: true, detected: 20, total: 22, off: ['ia'] } }).split('\n');
  assert.equal(lineas[3], 'Map choice: auto, map built on this PC');
  assert.equal(lineas[lineas.indexOf('Route: fastest, to dest at 68228, 57696') + 1], 'DLC: auto, ats list, 20 of 22 detected, avoiding ia');
  const viejo = turnReportText(base);
  assert.ok(!viejo.includes('Map choice') && !viejo.includes('DLC:'));
  // el destino leido de la partida guardada (gameGpsSave) se distingue del de un trabajo
  const delGps = turnReportText({ ...base, route: { profile: 'fastest', to: { kind: 'dest', x: 1, z: 2, gameGps: true }, via: [[5, 6]] } });
  assert.ok(delGps.includes('to dest (in-game GPS, from the save) at 1, 2'));
});

test('gameRouteDistanceText: entero lejos, un decimal cerca, en millas con imperial', () => {
  const { gameRouteDistanceText } = require('./pure.js');
  assert.equal(gameRouteDistanceText(312.4, false, 'en'), '312 km');
  assert.equal(gameRouteDistanceText(1312.4, false, 'en'), '1,312 km');
  assert.equal(gameRouteDistanceText(4.56, false, 'es'), '4,6 km');
  assert.equal(gameRouteDistanceText(100, true, 'en'), '62 mi');
  assert.equal(gameRouteDistanceText(10, true, 'en'), '6.2 mi');
});

test('jobPanelFields: el panel no sigue con el trabajo cancelado (16-10)', () => {
  const { jobPanelFields } = require('./pure.js');
  const trabajo = { game: 'ats', citySrc: 'Reno', cityDst: 'Sacramento', cargo: 'Bulldozer', cargoMassKg: 16200,
    jobIncome: 61158, jobDeadlineSeconds: 7200, onJob: true };
  const enCurso = { citySrc: 'Reno', cityDst: 'Sacramento', cargo: 'Bulldozer', cargoMassKg: 16200,
    income: 61158, deadlineSeconds: 7200, passengers: null };
  const nada = { citySrc: null, cityDst: null, cargo: null, cargoMassKg: null, income: null, deadlineSeconds: null,
    passengers: null };
  assert.deepEqual(jobPanelFields(trabajo), enCurso);
  // terminado sin evento: los campos quedan, el panel no los muestra
  assert.deepEqual(jobPanelFields({ ...trabajo, onJob: false }), nada);
  // vencido sigue siendo un vencimiento (en rojo), no "sin vencimiento"
  assert.equal(jobPanelFields({ ...trabajo, jobDeadlineSeconds: 0 }).deadlineSeconds, 0);
  assert.equal(jobPanelFields({ ...trabajo, jobDeadlineSeconds: -60 }).deadlineSeconds, -60);
  // cliente < 1.3.1, sin onJob: como antes
  const { onJob, ...viejo } = trabajo;
  assert.deepEqual(jobPanelFields(viejo), enCurso);
  assert.deepEqual(jobPanelFields(null), nada);
});

test('jobDeadlineSeconds: el "sin plazo" del SDK no es un plazo (Discord, 17-10)', () => {
  const { jobDeadlineSeconds, jobPanelFields } = require('./pure.js');
  // la entrega en 2^32 - 1 minutos menos la hora del juego: "71567355h 55m"
  const sinPlazo = (4294967295 - 925940) * 60;
  assert.equal(Math.floor(sinPlazo / 3600), 71567355);
  assert.equal(jobDeadlineSeconds({ jobDeadlineSeconds: sinPlazo }), null);
  assert.equal(jobPanelFields({ cityDst: 'Cheyenne', jobDeadlineSeconds: sinPlazo, onJob: true }).deadlineSeconds, null);
  // un plazo de verdad, vencido o no, sigue
  assert.equal(jobDeadlineSeconds({ jobDeadlineSeconds: 9 * 3600 }), 9 * 3600);
  assert.equal(jobDeadlineSeconds({ jobDeadlineSeconds: -60 }), -60);
  assert.equal(jobDeadlineSeconds({ jobDeadlineSeconds: 30 * 24 * 3600 }), 30 * 24 * 3600);
  assert.equal(jobDeadlineSeconds({ jobDeadlineSeconds: null }), null);
  assert.equal(jobDeadlineSeconds(null), null);
});

test('demo: la ruta guardada sirve solo con el mismo grafo y la misma version del mapa', () => {
  const { demoPathUsable } = require('./pure.js');
  const fs = require('node:fs');
  const path = require('node:path');
  const buena = { rev: 5, mapData: '20260929', path: [[0, 0], [10, 5], [20, 9]] };
  assert.deepEqual(demoPathUsable(buena, 5, '20260929'), buena.path);
  // Otro grafo u otros datos: el camion se iria de la ruta que dibuja la app
  assert.equal(demoPathUsable(buena, 6, '20260929'), null);
  assert.equal(demoPathUsable(buena, 5, '20261012'), null);
  assert.equal(demoPathUsable(buena, 5, ''), null);
  // Archivo roto o que no llego
  assert.equal(demoPathUsable(null, 5, '20260929'), null);
  assert.equal(demoPathUsable({ ...buena, path: [[0, 0]] }, 5, '20260929'), null);
  assert.equal(demoPathUsable({ ...buena, path: [[0, 0], [1, null]] }, 5, '20260929'), null);
  assert.equal(demoPathUsable({ ...buena, path: 'x' }, 5, '20260929'), null);
  // El archivo publicado corresponde al grafo y al mapa que pide la app hoy:
  // si se sube ROUTE_GRAPH_V3_REV o la version de ATS, correr
  // python tools/build_demo_route.py
  const guardada = JSON.parse(fs.readFileSync(path.join(__dirname, 'demo-route-ats.json'), 'utf8'));
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const variantes = fs.readFileSync(path.join(__dirname, 'variants.js'), 'utf8');
  const rev = Number(app.match(/const ROUTE_GRAPH_V3_REV = (\d+);/)[1]);
  const mapData = variantes.match(/"ats": "(\d+)"/)[1];
  assert.ok(demoPathUsable(guardada, rev, mapData),
    `demo-route-ats.json es del grafo ${guardada.rev}/${guardada.mapData} y la app pide ${rev}/${mapData}: correr python tools/build_demo_route.py`);
});

test('numeros con el idioma de la interfaz y peso de la carga en t o lb', () => {
  const { formatInt, formatCargoMass } = require('./pure.js');
  assert.equal(formatInt(61158, 'en'), '61,158');
  assert.equal(formatInt(61158, 'es'), '61.158');
  assert.equal(formatInt(61158, 'de'), '61.158');
  assert.equal(formatInt(184225.4, 'en'), '184,225');
  assert.equal(formatInt(null, 'en'), '0');
  assert.equal(formatCargoMass(18189, 'en', false), '18.2 t');
  assert.equal(formatCargoMass(18189, 'es', false), '18,2 t');
  assert.equal(formatCargoMass(18189, 'en', true), '40,100 lb');
  assert.equal(formatCargoMass(0, 'en', false), '');
  assert.equal(formatCargoMass(undefined, 'en', true), '');
});

test('decimales con la coma o el punto del idioma de la interfaz', () => {
  const { formatDec, formatTurnDistance } = require('./pure.js');
  assert.equal(formatDec(760.84, 'en'), '760.8');
  assert.equal(formatDec(760.84, 'es'), '760,8');
  assert.equal(formatDec(1532, 'en'), '1,532.0');
  assert.equal(formatTurnDistance(9500, false, 'es'), '9,5 km');
  assert.equal(formatTurnDistance(9500, false), '9.5 km');
  assert.equal(formatTurnDistance(11000, false, 'de'), '11 km');
  assert.equal(formatTurnDistance(2.5 * 1609.344, true, 'pl'), '2,5 mi');
  assert.equal(formatTurnDistance(0.4 * 1609.344, true, 'en'), '0.4 mi');
});

test('proxima ciudad: la de adelante, no la que acaba de quedar atras', () => {
  const { nextCityAlongRoute } = require('./pure.js');
  // Ruta recta hacia el sur desde el camion (0, 0) hasta (0, -20000)
  const ruta = [];
  for (let z = 0; z >= -20000; z -= 100) ruta.push([0, z]);
  const provo = { Name: 'Provo', X: 0, Y: 2200 };          // atras, a 2,2 km del camion
  const salina = { Name: 'Salina', X: 500, Y: -15000 };    // adelante, al costado de la ruta
  const lejos = { Name: 'Salina KS', X: 60000, Y: -15000 }; // mismo nombre, otro estado
  const nephi = { Name: 'Nephi', X: -800, Y: -6000 };      // adelante y antes que Salina
  assert.equal(nextCityAlongRoute(ruta, [provo, salina, lejos], [0, 0]), 'Salina');
  assert.equal(nextCityAlongRoute(ruta, [provo, salina, nephi], [0, 0]), 'Nephi');
  // La que se esta atravesando (centro a menos de 2 km) no cuenta
  assert.equal(nextCityAlongRoute(ruta, [{ Name: 'Aca', X: 0, Y: -1500 }, salina], [0, 0]), 'Salina');
  // Si la lista trae tramo de atras, se mide desde donde esta el camion
  const conAtras = [[0, 5000], [0, 2500], ...ruta];
  assert.equal(nextCityAlongRoute(conAtras, [provo, salina], [0, 0]), 'Salina');
  assert.equal(nextCityAlongRoute(ruta, [lejos], [0, 0]), null);
  assert.equal(nextCityAlongRoute([[0, 0]], [salina], [0, 0]), null);
});

test('proxima ciudad: pasada una ciudad, una vuelta de la ruta que se le arrima unos metros no la vuelve a hacer proxima (Vancouver, ATS)', () => {
  const { nextCityAlongRoute } = require('./pure.js');
  // El camion en (0, 0) se aleja al este de Vancouver (centro a 2,21 km al
  // oeste); 885 m adelante la ruta serpentea y queda a 2,10 km, y sigue
  // al este hasta Yakima.
  const ruta = [[0, 0], [300, 300], [-150, 400], [2000, 600], [5000, 350], [9000, 0]];
  const vancouver = { Name: 'Vancouver', X: -2213, Y: 0 };
  const yakima = { Name: 'Yakima', X: 9000, Y: 300 };
  assert.equal(nextCityAlongRoute(ruta, [vancouver, yakima], [0, 0]), 'Yakima');
  // Sin el margen salia Vancouver
  assert.equal(nextCityAlongRoute(ruta, [vancouver, yakima], [0, 0], { approachM: 0 }), 'Vancouver');
  // Una que la ruta todavia tiene que atravesar sale igual
  const nephi = { Name: 'Nephi', X: 5000, Y: -200 };
  assert.equal(nextCityAlongRoute(ruta, [vancouver, nephi, yakima], [0, 0]), 'Nephi');
});

test('escudos de ruta: uno por ruta y por celda, solo los carteles con numero (Discord, 19-10)', () => {
  const { roadShieldPoints } = require('./pure.js');
  const carteles = [
    // tres de la US-20 en la misma celda: queda el del medio
    { x: 100, y: 100, label: 'US-20', kind: 'road' },
    { x: 1000, y: 1000, label: 'US-20', kind: 'road' },
    { x: 1900, y: 1900, label: 'US-20', kind: 'road' },
    // otra ruta en el mismo cruce: tiene el suyo
    { x: 1000, y: 1000, label: 'I-80', kind: 'road' },
    // la misma ruta en otra celda: otro escudo
    { x: 5000, y: 100, label: 'US-20', kind: 'road' },
    // ETS2: nombres de ciudad, sin numero de ruta
    { x: 300, y: 300, label: 'Berlin', kind: 'city' },
    // datos rotos
    { x: NaN, y: 1, label: 'US-1', kind: 'road' }, null, { x: 1, y: 1, label: '', kind: 'road' },
  ];
  const escudos = roadShieldPoints(carteles, 2000).map(e => `${e.label}@${e.x},${e.y}:${e.k}:${e.n}`).sort();
  assert.deepEqual(escudos, ['I-80@1000,1000:i:80', 'US-20@1000,1000:us:20', 'US-20@5000,100:us:20']);
  assert.deepEqual(roadShieldPoints(null, 2000), []);
  assert.deepEqual(roadShieldPoints(carteles, 0), []);
});

test('carteles: grilla igual a la busqueda lineal', () => {
  const { buildPointGrid, nearestInGrid } = require('./pure.js');
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const signs = [];
  for (let i = 0; i < 3000; i++) signs.push({ x: rnd() * 20000 - 10000, y: rnd() * 20000 - 10000, label: 'S' + i });
  const lineal = (x, z, max) => { let b = null, bd = max; for (const s of signs) { const d = Math.hypot(s.x - x, s.y - z); if (d < bd) { bd = d; b = s; } } return b; };
  const grid = buildPointGrid(signs, 500);
  for (let k = 0; k < 400; k++) {
    const x = rnd() * 22000 - 11000, z = rnd() * 22000 - 11000;
    for (const max of [150, 400, 1200]) assert.equal(nearestInGrid(grid, x, z, max), lineal(x, z, max));
  }
  assert.equal(nearestInGrid(null, 0, 0, 100), null);
});

test('nombre del giro: el de la salida, no un cartel de destino junto al vertice', () => {
  const { roadSignForTurn, buildPointGrid, nearestInGrid } = require('./pure.js');
  // Salida recta hacia el sur desde (0, 0); carteles de la US-189 al costado
  // desde los 700 m, y uno de destino "I-80" a 250 m del vertice.
  const signs = [{ x: 250, y: 0, label: 'I-80', kind: 'road' }];
  for (let z = 700; z <= 1500; z += 200) signs.push({ x: 40, y: z, label: 'US-189', kind: 'road' });
  const grid = buildPointGrid(signs);
  const nearest = (x, z, max) => nearestInGrid(grid, x, z, max);
  const pointAt = (m) => [0, m];
  assert.equal(roadSignForTurn(pointAt, 0, 5000, nearest, [0, 20]).label, 'US-189');
  // Sin carteles al costado de la salida: el criterio de antes (el mas cercano)
  const solo = buildPointGrid([{ x: 250, y: 0, label: 'I-80', kind: 'road' }]);
  assert.equal(roadSignForTurn(pointAt, 0, 5000, (x, z, m) => nearestInGrid(solo, x, z, m), [0, 20]).label, 'I-80');
  // La ruta vuelve a doblar a los 300 m: la calle de este giro junta mas votos
  const dobla = [{ x: 30, y: 60, label: 'A', kind: 'road' }, { x: 30, y: 150, label: 'A', kind: 'road' },
    { x: 30, y: 500, label: 'B', kind: 'road' }, { x: 30, y: 800, label: 'B', kind: 'road' }];
  const g2 = buildPointGrid(dobla);
  assert.equal(roadSignForTurn(pointAt, 0, 5000, (x, z, m) => nearestInGrid(g2, x, z, m), null).label, 'A');
  // Cerca del final de la ruta: solo las muestras que entran
  assert.equal(roadSignForTurn(pointAt, 0, 100, nearest, null), null);
  // Carteles de destino (ETS2) sin onExit (rotondas): no votan, queda el del
  // cruce aunque mas adelante haya uno de la otra mano
  const destinos = buildPointGrid([{ x: 60, y: 20, label: 'Venezia', kind: 'city' },
    { x: 30, y: 600, label: 'Firenze', kind: 'city' }, { x: 30, y: 900, label: 'Firenze', kind: 'city' }]);
  assert.equal(roadSignForTurn(pointAt, 0, 5000, (x, z, m) => nearestInGrid(destinos, x, z, m), [0, 20]).label, 'Venezia');
});

test('nombre del giro: el cartel del cruce o el de la otra rama no nombra la salida (I-80 en Salt Lake City, Discord 19-10)', () => {
  const { roadSignForTurn, exitSignTest, otherBranchesAt, buildPointGrid, nearestInGrid } = require('./pure.js');
  // La autopista llega del sur al nodo 1; la ruta sale a la derecha por la
  // rampa (nodos 2, 3, 4) y la autopista sigue derecho (nodos 5, 6, 7).
  const ctx = scenario({ route: [[0, -300], [0, 0], [40, 250], [120, 500], [200, 1500]],
    extraNodes: [[0, 100], [0, 700], [0, 1500]], edges: [[1, 5], [5, 6], [6, 7]] });
  const others = otherBranchesAt(ctx);
  assert.equal(others.length, 1);
  assert.deepEqual(others[0](700).map(Math.round), [0, 700]);
  assert.equal(others[0](1600), null);
  // El cartel de la autopista en el cruce, 14 m antes del nodo, y los de la
  // rampa mas adelante: a 60 y 150 m el del cruce era el mas cercano, empataba
  // con los dos de la rampa y ganaba por salir primero.
  const signs = [{ x: 5, y: -13, label: 'I-80', kind: 'road' }, { x: -10, y: 700, label: 'I-80', kind: 'road' },
    { x: 130, y: 520, label: 'I-84', kind: 'road' }, { x: 150, y: 800, label: 'I-84', kind: 'road' }];
  const grid = buildPointGrid(signs);
  const nearest = (x, z, m) => nearestInGrid(grid, x, z, m);
  const { pointAt, cum } = ctx;
  // Sin onExit, desde el 21-10 tambien la I-84: el del cruce vota una vez
  // aunque lo encuentren las muestras de 60 y 150 m (antes empataba 2 a 2)
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearest, null).label, 'I-84');
  const onExit = exitSignTest({ ...ctx, iEnd: 1, others });
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearest, null, { onExit }).label, 'I-84');
  assert.equal(onExit(signs[0]), false);
  assert.equal(onExit(signs[2]), true);
  // El de la autopista que corre al lado de la rampa queda mas cerca de la otra rama
  assert.equal(onExit({ x: 14, y: 200, label: 'I-80', kind: 'road' }), false);
  // Con solo el del cruce, sin nombre: el respaldo seria ese mismo cartel
  const solo = buildPointGrid([signs[0]]);
  const soloNearest = (x, z, m) => nearestInGrid(solo, x, z, m);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], soloNearest, [10, 60], { onExit }), null);
  // Sin ningun cartel de ruta cerca de la salida queda el respaldo de antes
  const lejos = buildPointGrid([{ x: 380, y: 0, label: 'US-6', kind: 'road' }]);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m) => nearestInGrid(lejos, x, z, m), [10, 60], { onExit }).label, 'US-6');
});

test('nombre del giro: no vota el cartel de la otra mano ("Turn left onto I-90" al final de la salida, Discord 20-10)', () => {
  const { roadSignForTurn, exitSignTest, buildPointGrid, nearestInGrid } = require('./pure.js');
  // La rampa llega del sur al nodo 1 y la ruta dobla a la izquierda, al
  // oeste, por la calle que cruza la autopista recien dejada. En el puente,
  // del lado sur (a la izquierda yendo al oeste), los carteles de sus rampas
  // para el que viene de enfrente; la calle nueva tiene el suyo a la derecha.
  const ctx = scenario({ route: [[0, -300], [0, 0], [-60, 0], [-400, 0]] });
  const { pointAt, cum } = ctx;
  const signs = [{ x: -150, y: -12, label: 'I-90', kind: 'road' }, { x: -250, y: 10, label: 'US-20', kind: 'road' }];
  const grid = buildPointGrid(signs);
  const nearest = (x, z, m) => nearestInGrid(grid, x, z, m);
  const onExit = exitSignTest({ ...ctx, iEnd: 1 });
  assert.equal(onExit(signs[0]), false);
  assert.equal(onExit(signs[1]), true);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearest, null, { onExit }).label, 'US-20');
  // Sin rumbos (como antes) votaba la de la otra mano, que quedaba mas cerca
  const sinLado = exitSignTest({ ...ctx, bearingBetween: undefined, iEnd: 1 });
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearest, null, { onExit: sinLado }).label, 'I-90');
  // Con solo ese cartel, sin nombre (no el respaldo, que lo encontraria igual)
  const gridSolo = buildPointGrid([signs[0]]);
  const solo = (x, z, m) => nearestInGrid(gridSolo, x, z, m);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], solo, [-70, 0], { onExit }), null);
  // A 4 m a la izquierda todavia vota: un portico sobre la calzada queda
  // casi en la linea de la ruta
  assert.equal(onExit({ x: -150, y: -4, label: 'US-20', kind: 'road' }), true);
});

test('nombre del giro: vota el cartel mas cercano que es de la salida, y una vez (Lafayette -> DeRidder y Sheridan, ATS, 21-10)', () => {
  const { roadSignForTurn, exitSignTest, buildPointGrid, nearestInGrid } = require('./pure.js');
  // Dobla a la izquierda, al oeste, en el nodo 1 (como el de la otra mano).
  const ctx = scenario({ route: [[0, -300], [0, 0], [-60, 0], [-1500, 0]] });
  const { pointAt, cum } = ctx;
  const onExit = exitSignTest({ ...ctx, iEnd: 1 });
  // Uno de la otra mano junto a cada muestra tapaba al de la calle nueva, a 40 m
  const signs = [-60, -150, -300, -500, -800, -1200].map((x) => ({ x, y: -12, label: 'I-10', kind: 'road' }));
  signs.push({ x: -110, y: 12, label: 'US-165', kind: 'road' });
  const grid = buildPointGrid(signs);
  const conFiltro = (x, z, m, ok) => nearestInGrid(grid, x, z, m, ok);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], conFiltro, null, { onExit }).label, 'US-165');
  // Con un nearest que no filtra, como antes: sin nombre (no vota el rechazado)
  const sinFiltro = (x, z, m) => nearestInGrid(grid, x, z, m);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], sinFiltro, null, { onExit }), null);
  // nearestInGrid con ok: el mas cercano que cumple
  assert.equal(nearestInGrid(grid, -60, 0, 200, (s) => s.label === 'US-165').label, 'US-165');
  assert.equal(nearestInGrid(grid, -60, 0, 200).label, 'I-10');
  // Un cartel a 45 m de las muestras de 60 y 150 m votaba dos veces y
  // empataba con dos de la calle nueva; ahora vota una
  const dos = buildPointGrid([{ x: -105, y: 10, label: 'I-90 Bus', kind: 'road' },
    { x: -300, y: 10, label: 'I-25', kind: 'road' }, { x: -500, y: 10, label: 'I-25', kind: 'road' }]);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m, ok) => nearestInGrid(dos, x, z, m, ok), null, { onExit }).label, 'I-25');
});

test('nombre del giro: en una bifurcacion, el cartel pegado al nodo vota solo si no hay otro ("Keep right onto I-20" en Shreveport, ATS, 21-10)', () => {
  const { roadSignForTurn, exitSignTest, otherBranchesAt, buildPointGrid, nearestInGrid, ROAD_SIGN_FORK_NEAR_M } = require('./pure.js');
  // La ruta sale a la derecha por la rampa (nodos 2, 3, 4) y la otra rama
  // sigue derecho (5, 6, 7). A 60 m del nodo, del lado de la rampa, un
  // cartel de la autopista que se deja; a 600 m, el de la ruta nueva.
  const ctx = scenario({ route: [[0, -300], [0, 0], [40, 250], [120, 500], [200, 1500]],
    extraNodes: [[0, 100], [0, 700], [0, 1500]], edges: [[1, 5], [5, 6], [6, 7]] });
  const { pointAt, cum } = ctx;
  const others = otherBranchesAt(ctx);
  const pegado = { x: 19, y: 58, label: 'I-20', kind: 'road' }, lejos = { x: 140, y: 584, label: 'US-59', kind: 'road' };
  const nearestDe = (lista) => { const grid = buildPointGrid(lista); return (x, z, m, ok) => nearestInGrid(grid, x, z, m, ok); };
  const fork = exitSignTest({ ...ctx, iEnd: 1, others }, { cercaM: ROAD_SIGN_FORK_NEAR_M });
  assert.equal(fork(pegado), true);
  assert.equal(fork.desdeGiro(pegado) < ROAD_SIGN_FORK_NEAR_M, true);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([pegado, lejos]), null, { onExit: fork }).label, 'US-59');
  // Sin cercaM (un giro, no una bifurcacion) empatan y gana el primero
  const giro = exitSignTest({ ...ctx, iEnd: 1, others });
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([pegado, lejos]), null, { onExit: giro }).label, 'I-20');
  // Si es el unico que vota, nombra igual
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([pegado]), null, { onExit: fork }).label, 'I-20');
});

test('nombre del giro: los carteles de destino votan si son de la salida ("toward TALLINN" saliendo de Tallinn, ETS2, 21-10)', () => {
  const { roadSignForTurn, exitSignTest, buildPointGrid, nearestInGrid } = require('./pure.js');
  // Dobla a la izquierda, al oeste. Junto al cruce, de la otra mano, el de lo
  // que queda atras; a 300 m, de esta mano, el de adonde se va.
  const ctx = scenario({ route: [[0, -300], [0, 0], [-60, 0], [-1500, 0]] });
  const { pointAt, cum } = ctx;
  const onExit = exitSignTest({ ...ctx, iEnd: 1 });
  const atras = { x: -100, y: -12, label: 'TALLINN', kind: 'city' }, adelante = { x: -280, y: 12, label: 'KUNDA', kind: 'city' };
  const nearestDe = (lista) => { const grid = buildPointGrid(lista); return (x, z, m, ok) => nearestInGrid(grid, x, z, m, ok); };
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([atras, adelante]), [-70, 0], { onExit }).label, 'KUNDA');
  // Sin onExit (las rotondas) no votan: el respaldo de siempre
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([atras, adelante]), [-70, 0]).label, 'TALLINN');
  // El respaldo de destino no es de la otra mano, pero puede estar antes del
  // cruce: el que lo anuncia, a la derecha de la llegada
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([atras]), [-70, 0], { onExit }), null);
  const anuncia = { x: 10, y: -50, label: 'NARVA', kind: 'city' };
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([atras, anuncia]), [-70, 0], { onExit }).label, 'NARVA');
  // Los de ruta (ATS) sin votos siguen con el respaldo de antes
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearestDe([{ ...atras, kind: 'road', x: -100, y: -300 }]), [-70, 0], { onExit }).label, 'TALLINN');
});

test('exitSignTest: donde se maneja por la izquierda, la otra mano es la derecha (ETS2, Reino Unido)', () => {
  const { exitSignTest } = require('./pure.js');
  const ctx = scenario({ route: [[0, -300], [0, 0], [-60, 0], [-1500, 0]] });
  const derecha = { x: -300, y: 12, label: 'A', kind: 'city' }, izquierda = { x: -300, y: -12, label: 'B', kind: 'city' };
  const porDerecha = exitSignTest({ ...ctx, iEnd: 1 });
  assert.deepEqual([porDerecha(derecha), porDerecha(izquierda)], [true, false]);
  // La corrida de la ruta dibujada (p[6]) negativa: mano izquierda
  const pts = ctx.pts.map((p) => { const q = p.slice(); q[6] = -3; return q; });
  const porIzquierda = exitSignTest({ ...ctx, pts, iEnd: 1 });
  assert.deepEqual([porIzquierda(derecha), porIzquierda(izquierda)], [false, true]);
  assert.deepEqual([porIzquierda.lado(derecha), porIzquierda.lado(izquierda)], [false, true]);
});

test('groupSignsByPoint: los escudos de un mismo cartel quedan juntos', () => {
  const { groupSignsByPoint } = require('./pure.js');
  const signs = groupSignsByPoint([{ x: 1, y: 2, label: 'I-94', kind: 'road' }, { x: 1, y: 2, label: 'I-90', kind: 'road' },
    { x: 1, y: 2, label: 'I-90', kind: 'road' }, { x: 5, y: 2, label: 'US-14', kind: 'road' }]);
  assert.deepEqual(signs[0].labels, ['I-94', 'I-90']);
  assert.deepEqual(signs[2].labels, ['I-94', 'I-90']);
  assert.equal(signs[3].labels, undefined);
  assert.doesNotThrow(() => JSON.stringify(signs));
  assert.deepEqual(groupSignsByPoint(null), null);
  // Las claves del juego de ETS2 no son nombres ("toward traffic_rule.limit_80")
  const ets2 = groupSignsByPoint([{ x: 1, y: 2, label: 'traffic_rule.limit_80', kind: 'city' }, { x: 3, y: 2, label: '@@fp_de_diesel@@', kind: 'city' },
    { x: 5, y: 2, label: 'Beograd', kind: 'city' }, { x: 7, y: 2, label: 'c.nuclear', kind: 'city' }]);
  assert.deepEqual(ets2.map((s) => s.label), ['Beograd', 'c.nuclear']);
  // El relleno de las plantillas no es un nombre ("hacia XXXXXXX" en Nuremberg, reporte #51)
  const relleno = groupSignsByPoint([{ x: 1, y: 2, label: 'XXXXXXX', kind: 'city' }, { x: 1, y: 2, label: 'Nürnberg', kind: 'city' },
    { x: 3, y: 2, label: ' xxx ', kind: 'city' }, { x: 5, y: 2, label: 'Xanten', kind: 'city' }, { x: 7, y: 2, label: 'Exx', kind: 'city' }]);
  assert.deepEqual(relleno.map((s) => s.label), ['Nürnberg', 'Xanten', 'Exx']);
  assert.equal(relleno[0].labels, undefined);
  // Sin espacios de mas ("Richtung     Dalasysla", reporte #47)
  const espacios = groupSignsByPoint([{ x: 1, y: 2, label: '    Dalasýsla', kind: 'city' }, { x: 3, y: 2, label: 'Hella  ', kind: 'city' },
    { x: 5, y: 2, label: 'Vík   í Mýrdal', kind: 'city' }]);
  assert.deepEqual(espacios.map((s) => s.label), ['Dalasýsla', 'Hella', 'Vík í Mýrdal']);
});

test('nombre del giro: el portico con dos escudos de una bifurcacion ("Keep left onto I-94" por la I-90 en Chicago, Discord 20-10)', () => {
  const { roadSignForTurn, exitSignTest, otherBranchesAt, groupSignsByPoint, buildPointGrid, nearestInGrid } = require('./pure.js');
  // La ruta sale a la derecha por la rampa (nodos 2, 3, 4) y la otra rama
  // sigue derecho (5, 6, 7). Pasado el nodo, el portico "I-94 / I-90" (una
  // entrada por escudo, la I-94 primero); mas adelante, uno de la I-90 junto
  // a la ruta (de la otra mano: no vota) y uno de la I-94 junto a la otra rama.
  const ctx = scenario({ route: [[0, -300], [0, 0], [40, 250], [120, 500], [200, 1500]],
    extraNodes: [[0, 100], [0, 700], [0, 1500]], edges: [[1, 5], [5, 6], [6, 7]] });
  const { pointAt, cum } = ctx;
  const others = otherBranchesAt(ctx);
  const portico = [{ x: 15, y: 60, label: 'I-94', kind: 'road' }, { x: 15, y: 60, label: 'I-90', kind: 'road' }];
  const conRamas = groupSignsByPoint([...portico.map((s) => ({ ...s })), { x: 66, y: 380, label: 'I-90', kind: 'road' }, { x: 8, y: 700, label: 'I-94', kind: 'road' }]);
  const grid = buildPointGrid(conRamas);
  const nearest = (x, z, m) => nearestInGrid(grid, x, z, m);
  const onExit = exitSignTest({ ...ctx, iEnd: 1, others });
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearest, null, { onExit }).label, 'I-90');
  // Solo el portico, como en un tramo compartido: los dos empatan en todo y
  // queda el primero, como antes
  const soloGrid = buildPointGrid(groupSignsByPoint(portico.map((s) => ({ ...s }))));
  const soloPortico = (x, z, m) => nearestInGrid(soloGrid, x, z, m);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], soloPortico, null, { onExit }).label, 'I-94');
  // Sin agrupar (road-names.json tal cual) votaba solo el primer escudo
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m) => nearestInGrid(buildPointGrid(portico), x, z, m), null, { onExit }).label, 'I-94');
});

test('nombre del giro: en un tramo compartido gana la interestatal ("onto US-36" por la I-72 en Jacksonville, Discord 20-10)', () => {
  const { roadSignForTurn, exitSignTest, groupSignsByPoint, buildPointGrid, nearestInGrid } = require('./pure.js');
  // La ruta llega del norte al nodo 1 y sigue al este por la autopista. A la
  // derecha, un escudo de la US-36 y despues uno de la I-72: dos votos cada
  // uno, y la US-36 aparecio primero.
  const ctx = scenario({ route: [[0, -300], [0, 0], [60, 0], [1500, 0]] });
  const { pointAt, cum } = ctx;
  const onExit = exitSignTest({ ...ctx, iEnd: 1 });
  const separados = [{ x: 100, y: -10, label: 'US-36', kind: 'road' }, { x: 400, y: -10, label: 'I-72', kind: 'road' }];
  const grid = buildPointGrid(separados);
  const nearest = (x, z, m) => nearestInGrid(grid, x, z, m);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], nearest, null, { onExit }).label, 'I-72');
  // Con una I- con letra tambien (I-35E con la US-77 en Dallas)
  const conLetra = buildPointGrid([separados[0], { ...separados[1], label: 'I-35E' }]);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m) => nearestInGrid(conLetra, x, z, m), null, { onExit }).label, 'I-35E');
  // Una Bus de interestatal es una calle: no le gana a la US (empate, la primera)
  const bus = buildPointGrid([separados[0], { ...separados[1], label: 'I-72 Bus' }]);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m) => nearestInGrid(bus, x, z, m), null, { onExit }).label, 'US-36');
  // Si la US tiene mas votos, gana igual
  const masUS = buildPointGrid([...separados, { x: 800, y: -10, label: 'US-36', kind: 'road' }]);
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m) => nearestInGrid(masUS, x, z, m), null, { onExit }).label, 'US-36');
  // Un solo cartel con los dos escudos puede ser el portico de una
  // bifurcacion: ahi decide labelEvidence, como antes (aca, la primera)
  const portico = buildPointGrid(groupSignsByPoint([{ x: 100, y: -10, label: 'US-36', kind: 'road' }, { x: 100, y: -10, label: 'I-72', kind: 'road' }]));
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], (x, z, m) => nearestInGrid(portico, x, z, m), null, { onExit }).label, 'US-36');
});

test('nombre del giro: dos carteles o mas con los dos escudos son un tramo compartido (I-435 / US-50 en Kansas City, ATS 21-10)', () => {
  const { roadSignForTurn, exitSignTest, groupSignsByPoint, buildPointGrid, nearestInGrid } = require('./pure.js');
  const ctx = scenario({ route: [[0, -300], [0, 0], [60, 0], [1500, 0]] });
  const { pointAt, cum } = ctx;
  const onExit = exitSignTest({ ...ctx, iEnd: 1 });
  const cartel = (x, labels) => labels.map((label) => ({ x, y: -10, label, kind: 'road' }));
  const de = (lista) => { const g = buildPointGrid(groupSignsByPoint(lista)); return (x, z, m) => nearestInGrid(g, x, z, m); };
  // Dos carteles "US-50 / I-435": empatan en votos y en evidencia, y no es
  // un portico (son dos): la interestatal
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([...cartel(100, ['US-50', 'I-435']), ...cartel(400, ['US-50', 'I-435'])]), null, { onExit }).label, 'I-435');
  // Si entre los empatados esta la "Bus" de esa interestatal, es el cartel
  // de un enlace: queda la primera, como antes
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([...cartel(100, ['US-50', 'I-435', 'I-435 Bus']), ...cartel(400, ['US-50', 'I-435', 'I-435 Bus'])]), null, { onExit }).label, 'US-50');
  // Si la US tiene mas votos, gana igual
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([...cartel(100, ['US-50', 'I-435']), ...cartel(400, ['US-50', 'I-435']), ...cartel(1300, ['US-50'])]), null, { onExit }).label, 'US-50');
});

test('nombre del giro: el escudo pintado de la US-66 historica no le gana a la ruta de hoy (Kingman, ATS 21-10)', () => {
  const { roadSignForTurn, exitSignTest, groupSignsByPoint, buildPointGrid, nearestInGrid } = require('./pure.js');
  const ctx = scenario({ route: [[0, -300], [0, 0], [60, 0], [1500, 0]] });
  const { pointAt, cum } = ctx;
  const onExit = exitSignTest({ ...ctx, iEnd: 1 });
  const de = (lista) => { const g = buildPointGrid(groupSignsByPoint(lista)); return (x, z, m) => nearestInGrid(g, x, z, m); };
  const hist = (x) => ({ x, y: -10, label: 'US-66 Hist', kind: 'road' });
  // Dos escudos historicos y un cartel de la US-93: la US-93
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([hist(100), hist(400), { x: 700, y: -10, label: 'US-93', kind: 'road' }]), null, { onExit }).label, 'US-93');
  // En un cartel con los dos, vota por el otro
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([hist(100), { x: 100, y: -10, label: 'I-40 Bus', kind: 'road' }]), null, { onExit }).label, 'I-40 Bus');
  // Uno solo no nombra el aviso, ni por el respaldo (seria el mismo)
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([hist(100)]), [100, 0], { onExit }), null);
  // Dos, sin otra ruta: la calle es la US-66 historica
  assert.equal(roadSignForTurn(pointAt, cum[1], cum[cum.length - 1], de([hist(100), hist(400)]), null, { onExit }).label, 'US-66 Hist');
});

// Navegador de mentira para createScreenKeeper: pestana, Wake Lock API con
// pedidos que el test resuelve a mano, y videos.
function navegadorFalso({ api = true } = {}) {
  const env = { pedidos: [], videos: [], agregados: 0 };
  env.doc = {
    visibilityState: 'visible',
    body: { appendChild() { env.agregados++; } },
    createElement() {
      const v = {
        paused: true, attrs: {}, style: {}, plays: 0, bloqueado: false,
        setAttribute(k, val) { this.attrs[k] = val; },
        canPlayType: () => '',
        play() {
          this.plays++;
          if (this.bloqueado) return Promise.reject(new Error('NotAllowedError'));
          this.paused = false;
          return Promise.resolve();
        },
        pause() { this.paused = true; },
      };
      env.videos.push(v);
      return v;
    },
  };
  if (api) {
    env.wakeLock = {
      request(tipo) {
        assert.equal(tipo, 'screen');
        return new Promise((resolve, reject) => env.pedidos.push({ resolve, reject }));
      },
    };
  }
  // Lo que da el navegador al conceder: se suelta solo (pestana oculta) o con release().
  env.sentinel = () => {
    const s = { released: false, liberado: 0, oyentes: [],
      addEventListener(ev, fn) { if (ev === 'release') this.oyentes.push(fn); },
      soltar() { this.released = true; this.oyentes.forEach(fn => fn()); },
      release() { this.liberado++; this.soltar(); return Promise.resolve(); } };
    return s;
  };
  env.ocultar = (oculta) => { env.doc.visibilityState = oculta ? 'hidden' : 'visible'; };
  return env;
}
const esperar = () => new Promise(r => setImmediate(r));

test('pantalla encendida: un solo pedido, y se suelta al dejar de hacer falta', async () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso();
  const k = createScreenKeeper({ wakeLock: env.wakeLock, doc: env.doc });
  k.want(true);
  k.want(true);
  k.sync();
  assert.equal(env.pedidos.length, 1);
  const s = env.sentinel();
  env.pedidos[0].resolve(s);
  await esperar();
  k.sync();
  assert.equal(env.pedidos.length, 1);
  k.want(false);
  assert.equal(s.liberado, 1);
  assert.equal(k.usingVideo(), false);
  assert.equal(env.videos.length, 0);
});

test('pantalla encendida: se vuelve a pedir al volver a la pestana', async () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso();
  const k = createScreenKeeper({ wakeLock: env.wakeLock, doc: env.doc });
  k.want(true);
  const s = env.sentinel();
  env.pedidos[0].resolve(s);
  await esperar();
  // Al ocultarla el navegador suelta el lock por su cuenta
  env.ocultar(true);
  s.soltar();
  k.sync();
  assert.equal(env.pedidos.length, 1);
  env.ocultar(false);
  k.sync();
  assert.equal(env.pedidos.length, 2);
  // Aunque el aviso de 'release' no haya llegado, un lock ya soltado no cuenta
  const s2 = env.sentinel();
  env.pedidos[1].resolve(s2);
  await esperar();
  s2.released = true;
  k.sync();
  assert.equal(env.pedidos.length, 3);
});

test('pantalla encendida: deja de hacer falta mientras se pide y se suelta al llegar', async () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso();
  const k = createScreenKeeper({ wakeLock: env.wakeLock, doc: env.doc });
  k.want(true);
  k.want(false);
  const s = env.sentinel();
  env.pedidos[0].resolve(s);
  await esperar();
  assert.equal(s.liberado, 1);
});

test('pantalla encendida: sin la API (modo LAN por http) un video mudo e invisible', () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso({ api: false });
  const k = createScreenKeeper({ wakeLock: undefined, doc: env.doc });
  assert.equal(env.videos.length, 0); // nada hasta que haga falta
  k.want(true);
  k.sync();
  assert.equal(env.videos.length, 1);
  assert.equal(env.agregados, 1);
  const v = env.videos[0];
  assert.equal(v.muted, true);
  assert.equal(v.loop, true);
  assert.equal(v.attrs.playsinline, '');
  assert.match(v.src, /^data:video\/mp4;base64,/);
  assert.match(v.style.cssText, /opacity:0/);
  assert.match(v.style.cssText, /pointer-events:none/);
  assert.match(v.style.cssText, /width:100%;height:100%/);
  assert.equal(v.paused, false);
  assert.equal(v.plays, 1);
  // Oculta: se pausa; a la vista: sigue
  env.ocultar(true);
  k.sync();
  assert.equal(v.paused, true);
  env.ocultar(false);
  k.sync();
  assert.equal(v.paused, false);
  k.want(false);
  assert.equal(v.paused, true);
  assert.equal(env.videos.length, 1);
});

test('pantalla encendida: video bloqueado sin un toque se reintenta con el proximo', async () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso({ api: false });
  const k = createScreenKeeper({ wakeLock: null, doc: env.doc });
  k.want(true);
  const v = env.videos[0];
  // Primer intento rechazado (ahorro de bateria): en el falso el primer play ya paso
  v.paused = true;
  v.bloqueado = true;
  k.sync();
  await esperar();
  assert.equal(v.paused, true);
  v.bloqueado = false;
  k.sync(); // el toque
  assert.equal(v.paused, false);
  assert.equal(v.plays, 3);
});

test('pantalla encendida: la API rechaza con la pestana a la vista, va el video', async () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso();
  const k = createScreenKeeper({ wakeLock: env.wakeLock, doc: env.doc });
  k.want(true);
  env.pedidos[0].reject(new Error('NotAllowedError'));
  await esperar();
  assert.equal(k.usingVideo(), true);
  assert.equal(env.videos.length, 1);
  assert.equal(env.videos[0].paused, false);
  k.sync();
  assert.equal(env.pedidos.length, 1);
});

test('pantalla encendida: rechazo con la pestana oculta no es motivo para el video', async () => {
  const { createScreenKeeper } = require('./pure.js');
  const env = navegadorFalso();
  const k = createScreenKeeper({ wakeLock: env.wakeLock, doc: env.doc });
  k.want(true);
  env.ocultar(true);
  env.pedidos[0].reject(new Error('NotAllowedError'));
  await esperar();
  assert.equal(k.usingVideo(), false);
  env.ocultar(false);
  k.sync();
  assert.equal(env.pedidos.length, 2);
  assert.equal(env.videos.length, 0);
});

test('waypointRouteKey: otro destino es otro viaje, los intermedios no (Gargamosch, 12-10)', () => {
  const { waypointRouteKey, routeProgressTotal } = require('./pure.js');
  const haciaA = waypointRouteKey([{ pos: [100.4, 200.6] }]);
  assert.equal(haciaA, 'wp:100,201');
  // Con una parada antes: al pasarla se saca y la ruta sigue siendo la misma
  assert.equal(waypointRouteKey([{ pos: [5, 5] }, { pos: [100.4, 200.6] }]), haciaA);
  const haciaB = waypointRouteKey([{ pos: [3000, -400] }]);
  assert.notEqual(haciaB, haciaA);
  assert.equal(waypointRouteKey([]), null);
  assert.equal(waypointRouteKey(null), null);
  assert.equal(waypointRouteKey([{ pos: [NaN, 1] }]), null);
  // Viaje rapido, borrar el waypoint y poner otro: la barra arranca de cero
  // (antes todas las rutas de waypoints eran 'wp-only' y heredaban el total).
  const id = '["ats","","",null,null,false,false,""]';
  const now = Date.parse('2026-10-12T18:00:00Z');
  const stored = { key: id + haciaA, total: 640, at: now - 3600 * 1000 };
  assert.equal(routeProgressTotal({ kind: 'waypoint', manual: true, remainingKm: 300, seenKm: 0, stored, key: id + haciaB, now }), 300);
  // La misma ruta despues de recargar sigue midiendo contra lo guardado
  assert.equal(routeProgressTotal({ kind: 'waypoint', manual: true, remainingKm: 300, seenKm: 0, stored, key: id + haciaA, now }), 640);
});

// Un -lanes.bin como lo escribe write_lanes (client/mapbuild/route_graph_bin.py)
function lanesBin(nNodes, nEdges, entradas) {
  const n = entradas.length, pad = (k) => (k + 3) & ~3;
  const buf = new ArrayBuffer(20 + 4 * n + 3 * pad(n) + 8 * n);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x54444c4e, false);
  [1, nNodes, nEdges, n].forEach((v, i) => dv.setUint32(4 + 4 * i, v, true));
  let off = 20;
  entradas.forEach((e, i) => dv.setUint32(off + 4 * i, e.key, true)); off += 4 * n;
  const u8 = new Uint8Array(buf);
  entradas.forEach((e, i) => { u8[off + i] = e.lanes; }); off += pad(n);
  entradas.forEach((e, i) => { u8[off + i] = e.mask; }); off += pad(n);
  entradas.forEach((e, i) => { u8[off + i] = e.turn; }); off += pad(n);
  entradas.forEach((e, i) => e.arrows.forEach((a, c) => { u8[off + 8 * i + c] = a; }));
  return buf;
}

test('carriles: el archivo se lee y se busca por arista y sentido', () => {
  const { decodeLanesBin, lanesForEdge, LANE_ARROW_BITS: B, LANE_DROP_BIT } = require('./pure.js');
  const buf = lanesBin(100, 50, [
    { key: 3 * 2 + 1, lanes: 3, mask: 0b001, turn: B.left, arrows: [B.left, B.straight, B.straight | B.right] },
    { key: 7 * 2, lanes: 2, mask: 0b10, turn: B.slightRight, arrows: [B.straight, B.slightRight] },
    { key: 40 * 2, lanes: 4, mask: 0b0111, turn: B.straight | LANE_DROP_BIT, arrows: [B.straight, B.straight, B.straight, B.slightRight] },
  ]);
  const d = decodeLanesBin(buf, 100, 50);
  assert.equal(d.n, 3);
  assert.deepEqual(lanesForEdge(d, 3, true), { count: 3, mask: 1, turn: B.left, arrows: [B.left, B.straight, B.straight | B.right], drop: false });
  assert.equal(lanesForEdge(d, 3, false), null); // el otro sentido no avisa nada
  assert.deepEqual(lanesForEdge(d, 7, false).arrows, [B.straight, B.slightRight]);
  assert.equal(lanesForEdge(d, 40, false).count, 4);
  // el carril que se pierde viene aparte: el giro queda con las flechas solas
  assert.equal(lanesForEdge(d, 40, false).turn, B.straight);
  assert.equal(lanesForEdge(d, 40, false).drop, true);
  assert.equal(lanesForEdge(d, 41, false), null);
  assert.equal(lanesForEdge(null, 3, true), null);
  // De otra corrida del grafo, roto o de otro formato: no se usa
  assert.equal(decodeLanesBin(buf, 101, 50), null);
  assert.equal(decodeLanesBin(buf, 100, 49), null);
  assert.equal(decodeLanesBin(buf.slice(0, 40), 100, 50), null);
  assert.equal(decodeLanesBin(new ArrayBuffer(10), 100, 50), null);
  const otro = buf.slice(0);
  new DataView(otro).setUint32(0, 0x54445247, false); // 'TDRG'
  assert.equal(decodeLanesBin(otro, 100, 50), null);
});

test('carriles: solo los del giro que se anuncia', () => {
  const { laneTurnMatches, LANE_ARROW_BITS: B } = require('./pure.js');
  assert.ok(laneTurnMatches('turn', 'left', B.left));
  assert.ok(laneTurnMatches('turn', 'left', B.slightLeft));
  assert.ok(laneTurnMatches('turn', 'right', B.right));
  // la salida de la autopista de al lado no es la esquina a la izquierda
  assert.ok(!laneTurnMatches('turn', 'left', B.slightRight));
  assert.ok(!laneTurnMatches('turn', 'right', B.straight));
  // en una bifurcacion la rama que se toma puede seguir derecho
  assert.ok(laneTurnMatches('fork', 'right', B.straight));
  assert.ok(laneTurnMatches('fork', 'right', B.slightRight));
  assert.ok(!laneTurnMatches('fork', 'right', B.slightLeft));
  assert.ok(!laneTurnMatches('roundabout', 'right', B.right));
});

test('carriles: keep left yendo derecho cuando el de la derecha sale (Discord, 17-10)', () => {
  const { laneKeepSide, LANE_ARROW_BITS: B } = require('./pure.js');
  const rec = (mask, arrows, turn = B.straight) => ({ count: arrows.length, mask, turn, arrows, drop: true });
  // tres carriles, el de la derecha solo a la salida: por los dos de la izquierda
  assert.equal(laneKeepSide(rec(0b011, [B.straight, B.straight, B.slightRight])), 'left');
  // dos de la derecha a la salida
  assert.equal(laneKeepSide(rec(0b0011, [B.straight, B.straight, B.slightRight, B.slightRight])), 'left');
  // una salida por la izquierda: keep right
  assert.equal(laneKeepSide(rec(0b110, [B.slightLeft, B.straight, B.straight])), 'right');
  // nuestro lado puede ser "suave" si la salida es mas recta (los dos se abren)
  assert.equal(laneKeepSide(rec(0b01, [B.slightLeft, B.straight], B.slightLeft)), 'left');
  // el de la derecha sirve para las dos (salida comun): todos sirven, nada
  assert.equal(laneKeepSide(rec(0b111, [B.straight, B.straight, B.straight | B.slightRight])), null);
  // el carril de doblar a la derecha de una esquina no es un "keep left"
  assert.equal(laneKeepSide(rec(0b011, [B.straight, B.straight, B.right])), null);
  assert.equal(laneKeepSide(rec(0b011, [B.straight, B.straight, B.slightRight | B.right])), null);
  // los que no sirven a los dos lados, o uno del medio: no hay un lado
  assert.equal(laneKeepSide(rec(0b010, [B.slightLeft, B.straight, B.slightRight])), null);
  assert.equal(laneKeepSide(rec(0b101, [B.straight, B.slightRight, B.straight])), null);
  // lo que se toma dobla de verdad: es un giro, no un keep
  assert.equal(laneKeepSide(rec(0b100, [B.straight, B.straight, B.right], B.right)), null);
  // sin la marca del constructor el carril se agrego para la salida (el de
  // desaceleracion): ahi no se avisa
  assert.equal(laneKeepSide({ ...rec(0b011, [B.straight, B.straight, B.slightRight]), drop: false }), null);
  // sin datos, un carril, o un carril sin flechas
  assert.equal(laneKeepSide(null), null);
  assert.equal(laneKeepSide(rec(0b1, [B.straight])), null);
  assert.equal(laneKeepSide(rec(0b01, [B.straight, 0])), null);
  // sin la marca pero el carril entro por una rampa poco antes (laneFromOnRamp)
  assert.equal(laneKeepSide({ ...rec(0b011, [B.straight, B.straight, B.slightRight]), drop: false }, true), 'left');
  assert.equal(laneKeepSide({ ...rec(0b011, [B.straight, B.straight, B.right]), drop: false }, true), null);
});

test('carriles: keep en cada salida de autopista, con el ajuste (Discord, 19-10)', () => {
  const { everyExitKeepSide, LANE_ARROW_BITS: B } = require('./pure.js');
  const rec = (mask, arrows, turn = B.straight) => ({ count: arrows.length, mask, turn, arrows, drop: false });
  // el carril de desaceleracion de la derecha, sin la marca: keep left
  assert.equal(everyExitKeepSide(rec(0b011, [B.straight, B.straight, B.slightRight])), 'left');
  // una salida por la izquierda: keep right
  assert.equal(everyExitKeepSide(rec(0b110, [B.slightLeft, B.straight, B.straight])), 'right');
  // con la marca tambien (es el keep de siempre)
  assert.equal(everyExitKeepSide({ ...rec(0b011, [B.straight, B.straight, B.slightRight]), drop: true }), 'left');
  // el carril de la ruta va a la salida: eso es la bifurcacion, no un keep
  assert.equal(everyExitKeepSide(rec(0b100, [B.straight, B.straight, B.slightRight], B.slightRight)), null);
  // el carril de doblar de una esquina de ciudad no
  assert.equal(everyExitKeepSide(rec(0b011, [B.straight, B.straight, B.right])), null);
  // todos sirven, o no hay datos
  assert.equal(everyExitKeepSide(rec(0b111, [B.straight, B.straight, B.straight | B.slightRight])), null);
  assert.equal(everyExitKeepSide(null), null);
});

// Una autopista hacia el norte (z baja) por x = 0: nodo 0 en z 400, el cruce
// de antes (1) en z 200, un nodo en z 130 (2, otro cruce con salidaAntes) y
// la salida del aviso (3) en z 70. otros: los nodos ([x, z]) desde el 5;
// tramos: los suyos, dirigidos [a, b]. desde: los puntos de la ruta que ya
// no estan (recortados de lo recorrido).
function rampaAntes({ cruce = 200, otros = [], tramos = [], desde = 0, salidaAntes = false } = {}) {
  const { laneFromOnRamp, routeMetrics } = require('./pure.js');
  const ruta = [[0, 400], [0, cruce], [0, 130], [0, 70], [0, -300]];
  const nodos = [...ruta, ...otros];
  const cruces = new Set([1, 3, ...(salidaAntes ? [2] : [])]);
  const pts = ruta.map((p, k) => [p[0], p[1], 0, cruces.has(k) ? 1 : 0, k]).slice(desde);
  const sale = new Map(), llega = new Map();
  const add = (a, b) => {
    if (!sale.has(a)) sale.set(a, []);
    sale.get(a).push([b]);
    if (!llega.has(b)) llega.set(b, []);
    llega.get(b).push(a);
  };
  for (let k = 0; k < ruta.length - 1; k++) add(k, k + 1);
  for (const [a, b] of tramos) add(a, b);
  if (salidaAntes) { nodos.push([40, 30]); add(2, nodos.length - 1); }
  const { cum, pointAt } = routeMetrics(pts);
  return laneFromOnRamp({ pts, cum, pointAt, i: 3 - desde, nodes: nodos, adjacency: { get: (k) => sale.get(k) || [] }, incoming: (k) => llega.get(k) || [] });
}

test('carriles: el carril de una rampa de entrada que se va por la salida siguiente (I-25 al norte de Raton, Discord 18-10)', () => {
  // la rampa llega desde atras por la derecha y se suma en el cruce de antes
  const rampa = { otros: [[60, 600], [20, 300]], tramos: [[5, 6], [6, 1]] };
  assert.equal(rampaAntes(rampa), true);
  // por la izquierda tambien (dos autopistas que se juntan)
  assert.equal(rampaAntes({ ...rampa, otros: [[-60, 600], [-20, 300]] }), true);
  // la entrada mas lejos que maxM: el carril pudo agregarse despues
  assert.equal(rampaAntes({ ...rampa, cruce: 320, otros: [[60, 700], [20, 400]] }), false);
  // donde empieza una autovia, el retorno del prefab llega pegado y parejo a
  // la ruta, pero desde la calzada contraria, que va para adelante
  assert.equal(rampaAntes({ otros: [[-20, -200], [-20, 180], [-10, 215]], tramos: [[5, 6], [6, 7], [7, 1]] }), false);
  // entre la rampa y el aviso hay otra salida: el carril de la rampa se iba por ella
  assert.equal(rampaAntes({ ...rampa, salidaAntes: true }), false);
  // sin rampa, o sin el nodo de antes del cruce (recortado de lo recorrido):
  // la calle por la que llega la ruta no es otra que se suma
  assert.equal(rampaAntes(), false);
  assert.equal(rampaAntes({ ...rampa, desde: 1 }), false);
});

test('carriles: sin giro, las flechas del proximo cruce donde no sirven todos (Ittikorn, Discord 18-10)', () => {
  const { quietLanesAhead, routeMetrics } = require('./pure.js');
  // hacia el norte por x = 0: el camion (2) entre cruces; cruces en z -100
  // (nodos 3 y 4, un prefab), -400 (5) y -900 (6). [x, z, ferry, cruce, nodo]
  const ruta = (ferry = -1) => [[0, 100, 0, 1, 0], [0, 50, 0, 0, 1], [0, 0, 0, 0, null], [0, -100, 0, 1, 3], [0, -120, 0, 1, 4],
    [0, -400, ferry === 5 ? 1 : 0, 1, 5], [0, -900, 0, 1, 6], [0, -1200, 0, 0, 7]];
  const correr = (pts, conCarriles, maxM = 500) => {
    const { cum } = routeMetrics(pts);
    const pedidos = [];
    const q = quietLanesAhead(pts, cum, 2, maxM, (i, iEnd) => { pedidos.push([i, iEnd]); return conCarriles.includes(pts[i][4]) ? { count: 3 } : null; });
    return { q, pedidos };
  };
  // el prefab de z -100 no tiene nada que mostrar: el de -400, a 400 m
  let { q, pedidos } = correr(ruta(), [5, 6]);
  assert.deepEqual([q.node, q.distanceMeters, q.lanes], [[0, -400], 400, { count: 3 }]);
  // el prefab entero se pide una vez (nodos 3 y 4), y el cruce de atras no
  assert.deepEqual(pedidos, [[3, 4], [5, 5]]);
  // el primero que tiene flechas, aunque haya otro despues
  assert.deepEqual(correr(ruta(), [3, 5]).q.node, [0, -100]);
  // mas lejos que maxM, nada
  assert.equal(correr(ruta(), [6]).q, null);
  assert.equal(correr(ruta(), [5], 300).q, null);
  // del otro lado de un ferry, nada
  assert.equal(correr(ruta(5), [5, 6]).q, null);
});

test('carriles: para dibujar, de izquierda a derecha y cuales sirven', () => {
  const { laneGuidance, LANE_ARROW_BITS: B } = require('./pure.js');
  const g = laneGuidance({ count: 3, mask: 0b110, turn: B.right, arrows: [B.left, B.straight, B.straight | B.right] });
  assert.deepEqual(g, [
    { dirs: ['left'], active: false, turn: 'right' },
    { dirs: ['straight'], active: true, turn: 'right' },
    { dirs: ['straight', 'right'], active: true, turn: 'right' },
  ]);
  assert.equal(laneGuidance(null), null);
  assert.equal(laneGuidance({ count: 1, mask: 1, turn: B.left, arrows: [B.left] }), null);
});

test('overlay: el texto del giro, igual para el tablero y para OBS', () => {
  const { turnInstructionText } = require('./pure.js');
  const dic = {
    navStraight: 'Continue straight', navToward: 'toward', navOnto: 'onto', navIn: 'in',
    navOrdinals: 'first,second,third,fourth', navRoundaboutIn: 'Roundabout in {d}: take the {n} exit',
    navKeepLeft: 'Keep left', navKeepRight: 'Keep right', navTurnLeft: 'Turn left', navTurnRight: 'Turn right',
  };
  const o = { t: (k) => dic[k], imperial: false, lang: 'en' };
  const d = (m, imp = false) => formatTurnDistance(m, imp, 'en');
  assert.equal(turnInstructionText('straight', o), '⬆ Continue straight');
  assert.equal(turnInstructionText(null, o), '');
  assert.equal(turnInstructionText({ kind: 'turn', direction: 'left' }, o), ''); // sin metros
  assert.equal(turnInstructionText({ kind: 'turn', direction: 'right', meters: 1200, sign: { kind: 'road', label: 'I-15' } }, o),
    `↱ Turn right onto I-15 in ${d(1200)}`);
  assert.equal(turnInstructionText({ kind: 'turn', direction: 'left', meters: 300, sign: null }, o), `↰ Turn left in ${d(300)}`);
  assert.equal(turnInstructionText({ kind: 'fork', direction: 'left', meters: 800, sign: { kind: 'city', label: 'Provo' } }, o),
    `↖ Keep left toward Provo in ${d(800)}`);
  assert.equal(turnInstructionText({ kind: 'roundabout', direction: 'right', exit: 2, meters: 300, sign: { kind: 'city', label: 'Reno' } }, o),
    `↻ Roundabout in ${d(300)}: take the second exit toward Reno`);
  // mas alla de los ordinales, el numero
  assert.equal(turnInstructionText({ kind: 'roundabout', direction: 'right', exit: 6, meters: 300 }, o), `↻ Roundabout in ${d(300)}: take the 6 exit`);
  // en millas si el link las pide, aunque el tablero este en km
  assert.equal(turnInstructionText({ kind: 'turn', direction: 'right', meters: 1200 }, { ...o, imperial: true }), `↱ Turn right in ${d(1200, true)}`);
});

test('overlay: llegada en hora del juego, como client/overlay.py', () => {
  const { gameArrivalClock } = require('./pure.js');
  assert.equal(gameArrivalClock(600, 3600), '11:00');
  assert.equal(gameArrivalClock(1430, 1200), '00:10 +1d'); // pasa la medianoche
  assert.equal(gameArrivalClock(100, 2 * 1440 * 60), '01:40 +2d');
  assert.equal(gameArrivalClock(3 * 1440 + 61, 60), '01:02'); // dia 4 del juego, mismo dia
  assert.equal(gameArrivalClock(600, 0), ''); // el GPS del juego sin ruta
  assert.equal(gameArrivalClock(null, 3600), '');
  assert.equal(gameArrivalClock(600, undefined), '');
  // En 12 h, igual que la llegada real
  assert.equal(gameArrivalClock(600, 3600, true), '11:00 AM');
  assert.equal(gameArrivalClock(1430, 1200, true), '12:10 AM +1d');
  assert.equal(gameArrivalClock(700, 3600, true), '12:40 PM');
});

test('formato de hora: el mismo para la llegada real y la del juego', () => {
  const { clockFormatSetting, clockIs12h, formatClockHM } = require('./pure.js');
  assert.equal(clockFormatSetting(undefined), 'auto');
  assert.equal(clockFormatSetting('13'), 'auto');
  assert.equal(clockFormatSetting('12'), '12');
  // auto: 12 h solo en ingles
  assert.equal(clockIs12h('auto', 'en'), true);
  assert.equal(clockIs12h('auto', 'de'), false);
  assert.equal(clockIs12h(undefined, 'en'), true);
  // elegido a mano gana sobre el idioma
  assert.equal(clockIs12h('24', 'en'), false);
  assert.equal(clockIs12h('12', 'es'), true);
  assert.equal(formatClockHM(0, 5, false), '00:05');
  assert.equal(formatClockHM(0, 5, true), '12:05 AM');
  assert.equal(formatClockHM(12, 0, true), '12:00 PM');
  assert.equal(formatClockHM(15, 45, true), '3:45 PM');
  assert.equal(formatClockHM(15, 45, false), '15:45');
});

test('overlay de OBS: que se muestra segun el link', () => {
  const { obsOverlayItems, OBS_ITEMS } = require('./pure.js');
  // en el orden de siempre, sin lo que no existe
  assert.deepEqual(obsOverlayItems('speed,turn,inventado', null, false), ['turn', 'speed']);
  assert.deepEqual(obsOverlayItems('', null, false), []);
  assert.deepEqual(obsOverlayItems(OBS_ITEMS.join(','), null, false), OBS_ITEMS);
  // los links de antes de las casillas se ven igual que antes
  assert.deepEqual(obsOverlayItems(null, null, false), ['speed', 'dest', 'remaining', 'time']);
  assert.deepEqual(obsOverlayItems(null, '0', false), ['speed']);
  assert.deepEqual(obsOverlayItems(null, '0', true), ['speed']);
  // el armador arranca con el giro
  assert.deepEqual(obsOverlayItems(null, null, true), ['turn', 'speed', 'dest', 'remaining', 'time']);
  // las del overlay del juego estan todas (el crucero sale con la velocidad)
  for (const k of ['turn', 'speed', 'gear', 'remaining', 'arrival', 'game_arrival']) assert.ok(OBS_ITEMS.includes(k), k);
  // la marcha es casilla nueva: los links de antes no la muestran sola
  assert.deepEqual(obsOverlayItems('gear,speed', null, false), ['speed', 'gear']);
  assert.ok(!obsOverlayItems(null, null, false).includes('gear'));
});

test('navHudHeadingRoad: la ruta y los puntos cardinales para el overlay del juego (Discord 12-11)', () => {
  const { navHudHeadingRoad, NAV_HUD_ROAD_MAX } = require('./pure.js');
  assert.deepEqual(navHudHeadingRoad('I-80', 'N,NE,E,SE,S,SW,W,NW'),
    { road: 'I-80', headingNames: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] });
  // Sin cartel cerca (o ETS2, sin numeros de ruta) va vacio
  assert.equal(navHudHeadingRoad(null, 'N,NE,E,SE,S,SW,W,NW').road, '');
  assert.equal(navHudHeadingRoad('  US-6  ', '').road, 'US-6');
  assert.equal(navHudHeadingRoad('x'.repeat(40), '').road.length, NAV_HUD_ROAD_MAX);
  // Una traduccion que no da 8 puntos cortos: null y el cliente usa los suyos
  assert.equal(navHudHeadingRoad('I-80', 'N,E,S,W').headingNames, null);
  assert.equal(navHudHeadingRoad('I-80', 'N,NE,E,SE,S,SW,W,Noroeste').headingNames, null);
  assert.equal(navHudHeadingRoad('I-80', undefined).headingNames, null);
  // Los 8 idiomas de la app traen los 8 puntos
  const fs = require('fs');
  const vm = require('vm');
  const ctx = vm.createContext({});
  for (const f of ['i18n_en_es.js', 'i18n.js']) vm.runInContext(fs.readFileSync(require('path').join(__dirname, f), 'utf8'), ctx);
  const textos = vm.runInContext('({ ...TRANSLATIONS, ...TRANSLATIONS_EXTRA })', ctx);
  assert.deepEqual(Object.keys(textos).sort(), ['de', 'en', 'es', 'fr', 'pl', 'pt', 'ru', 'tr']);
  for (const [lang, t] of Object.entries(textos)) {
    assert.ok(navHudHeadingRoad('', t.overlayCompassPoints).headingNames, lang);
  }
});

test('formatGear: la marcha igual que en el overlay del juego', () => {
  const { formatGear } = require('./pure.js');
  // los mismos casos que formato_marcha en client/test_overlay.py
  assert.deepEqual([0, null, 1, 12, -1, -2, 3.0].map(formatGear), ['N', 'N', '1', '12', 'R', 'R2', '3']);
  assert.equal(formatGear(true), 'N');
  assert.equal(formatGear(NaN), 'N');
  assert.equal(formatGear('5'), 'N');
  assert.equal(formatGear(undefined), 'N'); // un cliente que no la manda
  assert.equal(formatGear(3.7), '3'); // como int() de Python
});

test('pipWindowSize: la ventana flotante con mapa es mas alta que la de texto', () => {
  const { pipWindowSize } = require('./pure.js');
  assert.deepEqual(pipWindowSize(false), { width: 400, height: 160 });
  const conMapa = pipWindowSize(true);
  assert.equal(conMapa.width, pipWindowSize(false).width); // al cambiar de modo no cambia el ancho
  assert.ok(conMapa.height >= 400);
  conMapa.height = 1; // es una copia
  assert.ok(pipWindowSize(true).height >= 400);
});

test('pipWindowSize: con el tamano que le dejo el usuario, ese (Discord, 21-10)', () => {
  const { pipWindowSize, pipSavedSize } = require('./pure.js');
  assert.deepEqual(pipWindowSize(true, '{"width":520,"height":610}'), { width: 520, height: 610 });
  assert.deepEqual(pipWindowSize(false, { width: 300.4, height: 120.6 }), { width: 300, height: 121 });
  // lo que no sirve vuelve al de fabrica: sin guardar, roto, chico o enorme
  for (const malo of [null, '', 'x', '{}', '{"width":"a","height":200}', '{"width":20,"height":200}', '{"width":5000,"height":200}', '[1,2]']) {
    assert.deepEqual(pipWindowSize(true, malo), { width: 400, height: 460 }, String(malo));
  }
  assert.equal(pipSavedSize({ width: 0, height: 0 }), null); // ventana minimizada
});

test('pipRequestSize: se pide lo mismo que la ultima vez si se cerro en el mismo modo, asi Chrome la deja donde estaba', () => {
  const { pipRequestSize } = require('./pure.js');
  const guardado = '{"width":520,"height":610}';
  // Primera vez en la pestana: el tamano guardado del modo
  assert.deepEqual(pipRequestSize(true, guardado, null), { width: 520, height: 610 });
  // Se cerro con mapa: lo mismo que se pidio (Chrome recuerda por tamano
  // pedido y devuelve la ventana donde y como la dejo el usuario), aunque se
  // haya abierto sin mapa
  const ultima = JSON.stringify({ width: 400, height: 460, closeMap: true });
  assert.deepEqual(pipRequestSize(true, guardado, ultima), { width: 400, height: 460 });
  assert.deepEqual(pipRequestSize(true, guardado, { width: 400, height: 160, closeMap: true }), { width: 400, height: 160 });
  // Cerrada en el otro modo: el guardado del que se abre
  assert.deepEqual(pipRequestSize(true, guardado, { width: 400, height: 460, closeMap: false }), { width: 520, height: 610 });
  assert.deepEqual(pipRequestSize(false, null, ultima), { width: 400, height: 160 });
  // sessionStorage roto: como la primera vez
  assert.deepEqual(pipRequestSize(true, guardado, '{roto'), { width: 520, height: 610 });
});

test('createFrameRace: el cuadro sale de la primera ventana que lo da y nunca queda colgado', () => {
  const { createFrameRace } = require('./pure.js');
  // Una ventana de mentira: guarda los pedidos y los cumple con fire()
  const ventana = () => {
    let n = 0;
    const q = new Map();
    return {
      raf: (cb) => { q.set(++n, cb); return n; },
      cancel: (id) => { q.delete(id); },
      fire() { const l = [...q.values()]; q.clear(); l.forEach(cb => cb(999999)); },
      get size() { return q.size; },
    };
  };
  const tab = ventana(), pip = ventana();
  let reloj = 10;
  const race = createFrameRace(tab.raf, tab.cancel, () => reloj);
  const vistos = [];
  // Sin ventana flotante: solo la pestana
  race.request((t) => vistos.push(['tab', t]));
  assert.equal(pip.size, 0);
  tab.fire();
  assert.deepEqual(vistos, [['tab', 10]]);
  // Con el mapa en la ventana: se pide en las dos. La pestana tapada por el
  // juego no da cuadros y sale por la ventana, con el reloj de la pestana.
  race.setExtra({ raf: pip.raf, cancel: pip.cancel });
  reloj = 20;
  race.request((t) => vistos.push(['pip', t]));
  assert.equal(tab.size, 1);
  assert.equal(pip.size, 1);
  pip.fire();
  assert.deepEqual(vistos[1], ['pip', 20]);
  assert.equal(tab.size, 0); // el de la pestana se cancelo
  assert.equal(race.pending, 0);
  // Cancelar cancela en las dos
  const id = race.request(() => vistos.push(['nunca']));
  race.cancel(id);
  assert.equal(tab.size + pip.size, 0);
  // La ventana se cierra con un pedido en vuelo: lo cumple la pestana
  race.request((t) => vistos.push(['cerrada', t]));
  race.setExtra(null);
  tab.fire();
  assert.deepEqual(vistos[2], ['cerrada', 20]);
  // Una ventana que ya no da pedidos (tira): sale por la pestana igual
  race.setExtra({ raf: () => { throw new Error('cerrada'); }, cancel: () => {} });
  race.request(() => vistos.push(['rota']));
  tab.fire();
  assert.deepEqual(vistos[3], ['rota']);
  assert.equal(vistos.length, 4);
  // Si las dos dan el cuadro (una cancelacion que no llego), corre una vez
  const t2 = ventana(), p2 = ventana();
  const race2 = createFrameRace(t2.raf, () => {}, () => 0);
  race2.setExtra({ raf: p2.raf, cancel: () => {} });
  let veces = 0;
  race2.request(() => veces++);
  p2.fire();
  t2.fire();
  assert.equal(veces, 1);
  assert.equal(race2.pending, 0);
});

test('modales: Tab da la vuelta adentro y Shift+Tab tambien', () => {
  const { focusTrapTarget } = require('./pure.js');
  // tres controles: del ultimo al primero, del primero al ultimo
  assert.equal(focusTrapTarget(3, 2, false), 0);
  assert.equal(focusTrapTarget(3, 0, true), 2);
  // en el medio decide el navegador
  assert.equal(focusTrapTarget(3, 1, false), null);
  assert.equal(focusTrapTarget(3, 1, true), null);
  assert.equal(focusTrapTarget(3, 0, false), null);
  assert.equal(focusTrapTarget(3, 2, true), null);
  // foco en el panel o afuera: entra por la punta que corresponde
  assert.equal(focusTrapTarget(3, -1, false), 0);
  assert.equal(focusTrapTarget(3, -1, true), 2);
  assert.equal(focusTrapTarget(3, 7, false), 0);
  // uno solo: siempre ese; ninguno: quieto
  assert.equal(focusTrapTarget(1, 0, false), 0);
  assert.equal(focusTrapTarget(1, 0, true), 0);
  assert.equal(focusTrapTarget(0, -1, false), -1);
});

test('giro para lector de pantalla: una vez por maniobra y sin la flecha', () => {
  const { createTurnAnnouncer, turnIdentity, createVoiceGuide } = require('./pure.js');
  const a = createTurnAnnouncer();
  const giro = (d, x = 100) => ({ kind: 'turn', direction: 'left', node: [x, 50.4], distanceMeters: d });
  assert.equal(a.next(giro(900), '↰ Turn left onto I-80 in 900 m'), 'Turn left onto I-80 in 900 m');
  // la misma maniobra mas cerca: nada (si no, se leeria en cada dato)
  assert.equal(a.next(giro(600), '↰ Turn left onto I-80 in 600 m'), null);
  // un dato sin giro (recta) y vuelve la misma: tampoco
  assert.equal(a.next(null, '⬆ Continue straight'), null);
  assert.equal(a.next(giro(400), '↰ Turn left onto I-80 in 400 m'), null);
  // otra maniobra: si
  assert.equal(a.next(giro(2000, 900), '↰ Turn left in 2 km'), 'Turn left in 2 km');
  // y si vuelve a la de antes (A, B, A), no la lee de nuevo
  assert.equal(a.next(giro(300), '↰ Turn left onto I-80 in 300 m'), null);
  const rot = { kind: 'roundabout', direction: 'right', exit: 2, node: [5, 5], distanceMeters: 300 };
  assert.equal(a.next(rot, '↻ Roundabout in 300 m: take the 2nd exit'), 'Roundabout in 300 m: take the 2nd exit');
  // sin texto o sin nodo no hay nada que anunciar
  assert.equal(createTurnAnnouncer().next(giro(100), ''), null);
  assert.equal(createTurnAnnouncer().next({ kind: 'turn', direction: 'left' }, 'x'), null);
  // la identidad es la misma que usa la voz: redondeo del nodo incluido
  assert.equal(turnIdentity(giro(1, 100.2)), turnIdentity(giro(5, 99.8)));
  assert.notEqual(turnIdentity(giro(1, 100)), turnIdentity({ ...giro(1, 100), direction: 'right' }));
  // una rotonda, por su salida: el lado cambia recalculando cerca de la entrada
  const rotonda3 = { kind: 'roundabout', exit: 3, direction: 'left', node: [100, 200], distanceMeters: 50 };
  assert.equal(turnIdentity(rotonda3), turnIdentity({ ...rotonda3, direction: 'right' }));
  assert.notEqual(turnIdentity(rotonda3), turnIdentity({ ...rotonda3, exit: 2 }));
  const v = createVoiceGuide({ timing: 'early' });
  assert.equal(v.maneuver(giro(300), 90), 'soon_turn_left');
  assert.equal(v.maneuver(giro(250, 100.3), 90), null); // mismo nodo redondeado: ya avisado
});


// --- Ruteo sin vueltas en U en los nodos (13-10) ---
const { findArcRoute, routeArcDirections, isUTurnArc } = require('./pure.js');

// Un grafo como el de buildRouteGraph, armado a mano: nodos [[x, y]] y
// aristas { a, b, uno (sentido unico a->b), mids [[x, y]], ferry, m }.
function grafoDePrueba(nodos, aristas) {
  const n = nodos.length;
  const nodes = Float64Array.from(nodos.flat());
  const midOff = new Uint32Array(aristas.length + 1);
  const mids = [];
  aristas.forEach((e, i) => { midOff[i] = mids.length / 2; for (const p of e.mids || []) mids.push(p[0], p[1]); });
  midOff[aristas.length] = mids.length / 2;
  const csr = new Uint32Array(n + 1), adjTo = [], adjEdge = [], adjRev = [];
  for (let i = 0; i < n; i++) {
    csr[i] = adjTo.length;
    aristas.forEach((e, k) => {
      if (e.a === i) { adjTo.push(e.b); adjEdge.push(k); adjRev.push(0); }
      if (e.b === i && !e.uno) { adjTo.push(e.a); adjEdge.push(k); adjRev.push(1); }
    });
  }
  csr[n] = adjTo.length;
  const largo = (e) => e.m || Math.hypot(nodos[e.a][0] - nodos[e.b][0], nodos[e.a][1] - nodos[e.b][1]);
  return {
    g: { n, nodes, csr, adjTo: Int32Array.from(adjTo), adjEdge: Int32Array.from(adjEdge), adjRev: Uint8Array.from(adjRev), midOff, midXY: Float64Array.from(mids) },
    opts: (fin) => ({
      cost: (k) => largo(aristas[k]),
      heuristic: (i) => Math.hypot(nodos[i][0] - nodos[fin][0], nodos[i][1] - nodos[fin][1]),
      isFerry: (k) => !!aristas[k].ferry,
    }),
  };
}

test('ruteo: no da la vuelta en el nodo donde una calzada separada pasa a doble mano', () => {
  // a -> s por la calzada que va al este, s -> b por la que vuelve al oeste
  // (10 m al costado). s sigue al este por una calle de doble mano hasta una
  // rotonda (r -> v -> w -> r). Destino: z, del otro lado de b.
  const nodos = [[0, 0], [100, 5], [0, 10], [-100, 10], [200, 5], [300, 5], [350, 40], [350, -30]];
  const [a, s, b, z, t, r, v, w] = nodos.keys();
  const { g, opts } = grafoDePrueba(nodos, [
    { a, b: s, uno: true }, { a: s, b, uno: true }, { a: b, b: z, uno: true },
    { a: s, b: t }, { a: t, b: r }, { a: r, b: v, uno: true }, { a: v, b: w, uno: true }, { a: w, b: r, uno: true },
  ]);
  const camino = findArcRoute(g, a, z, opts(z));
  assert.deepEqual(camino, [a, s, t, r, v, w, r, t, s, b, z]);
  // El A* por nodos hubiera hecho a, s, b, z: la vuelta en U en s
  const dirs = routeArcDirections(g);
  const llegaS = [...g.adjTo.keys()].find(k => dirs.from[k] === a && g.adjTo[k] === s);
  const aB = [...g.adjTo.keys()].find(k => dirs.from[k] === s && g.adjTo[k] === b);
  assert.ok(isUTurnArc(dirs, llegaS, aB));
});

test('uTurnShortcuts: la arista de un prefab que pasa por otro nodo dandose vuelta (Kiel, 22-10)', () => {
  const { uTurnShortcuts } = require('./pure.js');
  // Calzada que baja al sur (e -> a), la que sube (b -> f), y en c la calle
  // de doble mano (c - z), que termina en z. El prefab tiene a -> c, c -> b
  // y tambien a -> b, que es a -> c -> b (sus puntos pasan por c). En c dobla
  // 120 grados: la vuelta se reparte entre a, c y b, como en Kiel (133).
  // Ademas p -> q -> r derecho, con un p -> r del mismo largo: ese no.
  const nodos = [[-2, -200], [-2, 0], [0, 20], [14, 10], [14, -200], [0, 220], [100, 0], [100, 20], [100, 40]];
  const [e, a, c, b, f, z, p, q, r] = nodos.keys();
  const aristas = [
    { a: e, b: a, uno: true, m: 200 }, { a, b: c, uno: true, m: 20 }, { a: c, b, uno: true, m: 17 },
    { a, b, uno: true, m: 37, mids: [[0, 20]] }, { a: b, b: f, uno: true, m: 210 }, { a: c, b: z, m: 200 },
    { a: p, b: q, uno: true, m: 20 }, { a: q, b: r, uno: true, m: 20 }, { a: p, b: r, uno: true, m: 40 },
  ];
  const { g, opts } = grafoDePrueba(nodos, aristas);
  g.edgeM = Float32Array.from(aristas.map(x => x.m));
  const atajos = uTurnShortcuts(g);
  assert.equal(atajos.length, 1);
  const [{ k, k1, k2 }] = atajos;
  assert.deepEqual([g.adjEdge[k], g.adjEdge[k1], g.adjEdge[k2]], [3, 1, 2]);
  assert.ok(!isUTurnArc(routeArcDirections(g), k1, k2)); // en c sola no llega a vuelta en U
  // Con el atajo, de la calzada que baja a la que sube sin pasar por z: la
  // ruta "cruza al otro lado". Sin el atajo, por a -> c -> b igual.
  assert.deepEqual(findArcRoute(g, e, f, opts(f)), [e, a, b, f]);
  const sinAtajo = { ...opts(f), blocked: (x) => x === 3 };
  assert.deepEqual(findArcRoute(g, e, f, sinAtajo), [e, a, c, b, f]);
  // Como lo deja buildRouteGraph (uTurnPairs): a -> c -> b es darse vuelta,
  // y como z no tiene salida, se da la vuelta alla
  g.uTurnPairs = new Map([[k1, new Set([k2])]]);
  assert.deepEqual(findArcRoute(g, e, f, sinAtajo), [e, a, c, z, c, b, f]);
});

test('edgePrefab: llegar a un nodo por un prefab y salir por otra arista del mismo es darse vuelta', () => {
  const { decodePrefabsBin } = require('./pure.js');
  // Kiel como lo deja el constructor nuevo: sin el atajo a -> b. e -> a y
  // b -> f calzadas, a -> c y c -> b del prefab, c - z la doble mano.
  const nodos = [[-2, -200], [-2, 0], [0, 20], [14, 10], [14, -200], [0, 220]];
  const [e, a, c, b, f, z] = nodos.keys();
  const aristas = [
    { a: e, b: a, uno: true, m: 200 }, { a, b: c, uno: true, m: 20 }, { a: c, b, uno: true, m: 17 },
    { a: b, b: f, uno: true, m: 210 }, { a: c, b: z, m: 200 },
  ];
  const { g, opts } = grafoDePrueba(nodos, aristas);
  // Sin el archivo, la vuelta queda (120 grados en c)
  assert.deepEqual(findArcRoute(g, e, f, opts(f)), [e, a, c, b, f]);
  // -prefabs.bin: TDPF v1, nNodes, nEdges, un color por arista
  const buf = new ArrayBuffer(16 + 8);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x54445046, false); dv.setUint32(4, 1, true); dv.setUint32(8, 6, true); dv.setUint32(12, 5, true);
  new Uint8Array(buf, 16, 5).set([0, 1, 1, 0, 0]);
  assert.equal(decodePrefabsBin(buf, 6, 4), null); // de otro grafo
  g.edgePrefab = decodePrefabsBin(buf, 6, 5);
  assert.deepEqual([...g.edgePrefab], [0, 1, 1, 0, 0]);
  // Con el: a -> c -> b es salir del prefab y volver; se da la vuelta en z,
  // que no tiene salida
  assert.deepEqual(findArcRoute(g, e, f, opts(f)), [e, a, c, z, c, b, f]);
  // Dos prefabs distintos pegados en c (colores distintos): se pasa
  g.edgePrefab = Uint8Array.from([0, 1, 2, 0, 0]);
  assert.deepEqual(findArcRoute(g, e, f, opts(f)), [e, a, c, b, f]);
});

test('prefabStubs: en el brazo de un prefab sin calle no se da la vuelta, salvo que sea el destino', () => {
  const { prefabStubs } = require('./pure.js');
  // El de Kiel con un brazo s mas a mano (Iasi, Knoxville, 22-10): su calle
  // es oculta y no esta en el grafo, asi que de s solo se vuelve al prefab
  const nodos = [[-2, -200], [-2, 0], [0, 20], [14, 10], [14, -200], [0, 220], [6, -6]];
  const [e, a, c, b, f, z, s] = nodos.keys();
  const aristas = [
    { a: e, b: a, uno: true, m: 200 }, { a, b: c, uno: true, m: 20 }, { a: c, b, uno: true, m: 17 },
    { a: b, b: f, uno: true, m: 210 }, { a: c, b: z, m: 200 }, { a, b: s, uno: true, m: 9 },
    { a: s, b, uno: true, m: 18 },
  ];
  const { g, opts } = grafoDePrueba(nodos, aristas);
  g.edgePrefab = Uint8Array.from([0, 1, 1, 0, 0, 1, 1]);
  assert.deepEqual([...prefabStubs(g)], [0, 0, 0, 0, 0, 0, 1]);
  // Se da la vuelta en z, la punta de una calle de verdad, no en s
  assert.deepEqual(findArcRoute(g, e, f, opts(f)), [e, a, c, z, c, b, f]);
  // Si s es el destino, se llega
  assert.deepEqual(findArcRoute(g, e, s, opts(s)), [e, a, s]);
  // Sin c ni z, la unica forma de llegar a f es darse vuelta en s: por ahi,
  // no sin camino (Charlotte, una T con el brazo de enfrente oculto)
  const sinC = aristas.filter((x) => x.a !== c && x.b !== c);
  const g3 = grafoDePrueba(nodos, sinC);
  g3.g.edgePrefab = Uint8Array.from([0, 0, 1, 1]);
  assert.deepEqual(findArcRoute(g3.g, e, f, g3.opts(f)), [e, a, s, b, f]);
  // Una calle sin salida que termina en un prefab con el otro brazo oculto:
  // la vuelta es en la punta de la calle (r), y no se queda sin camino
  const g2 = grafoDePrueba([[0, 0], [100, 0], [110, 0]], [{ a: 0, b: 1 }, { a: 1, b: 2 }]);
  g2.g.edgePrefab = Uint8Array.from([0, 1]);
  const llegada = g2.g.csr[0];
  assert.deepEqual(findArcRoute(g2.g, 1, 0, { ...g2.opts(0), startArc: llegada }), [1, 0]);
});

test('uTurnCost: darse vuelta en una calle sin salida cuesta de mas, y la ruta da la vuelta a la manzana', () => {
  const { routeUTurnCost, ROUTE_UTURN_PENALTY_S, ROUTE_UTURN_PENALTY_M } = require('./pure.js');
  assert.equal(routeUTurnCost(true), ROUTE_UTURN_PENALTY_S + ROUTE_UTURN_PENALTY_M * 1e-3);
  assert.equal(routeUTurnCost(false), ROUTE_UTURN_PENALTY_M + ROUTE_UTURN_PENALTY_S * 4);
  // El camion va al este por s y el destino w queda atras. b - d es una
  // calle sin salida (la vuelta ahi: 420 m) y b -> p -> q -> s una manzana de
  // una mano (460 m)
  const nodos = [[-100, 0], [0, 0], [100, 0], [160, 0], [100, 80], [0, 80]];
  const [w, s, b, d, p, q] = nodos.keys();
  const { g, opts } = grafoDePrueba(nodos, [
    { a: w, b: s }, { a: s, b }, { a: b, b: d },
    { a: b, b: p, uno: true }, { a: p, b: q, uno: true }, { a: q, b: s, uno: true },
  ]);
  const llegada = g.csr[w];
  assert.deepEqual(findArcRoute(g, s, w, { ...opts(w), startArc: llegada }), [s, b, d, b, s, w]);
  assert.deepEqual(findArcRoute(g, s, w, { ...opts(w), startArc: llegada, uTurnCost: 100 }), [s, b, p, q, s, w]);
  // Si la manzana es mucho mas larga que el recargo, se da vuelta igual
  assert.deepEqual(findArcRoute(g, s, w, { ...opts(w), startArc: llegada, uTurnCost: 30 }), [s, b, d, b, s, w]);
  // Arrancando hacia el fondo de una calle sin salida no hay otra: se da vuelta
  const g2 = grafoDePrueba([[0, 0], [100, 0]], [{ a: 0, b: 1 }]);
  assert.deepEqual(findArcRoute(g2.g, 1, 0, { ...g2.opts(0), startArc: g2.g.csr[0], uTurnCost: 100 }), [1, 0]);
});

test('ruteo: un giro cerrado que no es vuelta en U se puede, y una calle sin salida tambien', () => {
  // 120 grados en s: se puede
  const nodos = [[0, 0], [100, 0], [50, 87]];
  const g1 = grafoDePrueba(nodos, [{ a: 0, b: 1, uno: true }, { a: 1, b: 2, uno: true }]);
  assert.deepEqual(findArcRoute(g1.g, 0, 2, g1.opts(2)), [0, 1, 2]);
  // Sin otra salida que volver (la entrada de una empresa): se puede
  const g2 = grafoDePrueba([[0, 0], [50, 0], [0, 5]], [{ a: 0, b: 1, uno: true }, { a: 1, b: 2, uno: true }]);
  assert.deepEqual(findArcRoute(g2.g, 0, 2, g2.opts(2)), [0, 1, 2]);
});

test('ruteo: al bajar del ferry el rumbo del barco no cuenta como vuelta en U', () => {
  // A -> F en ferry hacia el este; en F la calle sale para el oeste (a B) o
  // sigue al este (a C, que no lleva a ningun lado).
  const nodos = [[0, 0], [1000, 0], [0, 5], [2000, 0]];
  const { g, opts } = grafoDePrueba(nodos, [
    { a: 0, b: 1, uno: true, ferry: true }, { a: 1, b: 2, uno: true }, { a: 1, b: 3, uno: true },
  ]);
  assert.deepEqual(findArcRoute(g, 0, 2, opts(2)), [0, 1, 2]);
});

// El grafo de prueba con lo que miran prefabStubs y ferryPortStubs
function grafoConPrefabs(nodos, aristas) {
  const out = grafoDePrueba(nodos, aristas);
  out.g.edgePrefab = Uint8Array.from(aristas.map(x => x.pf || 0));
  out.g.edgeF = Uint8Array.from(aristas.map(x => x.ferry ? 1 : 0));
  out.g.edgeM = Float32Array.from(aristas.map(x => x.m != null ? x.m : Math.hypot(nodos[x.a][0] - nodos[x.b][0], nodos[x.a][1] - nodos[x.b][1])));
  return out;
}

test('ruteo: en un muelle al que se llega por tierra se puede dar la vuelta, con el recargo (reporte #72, Bari)', () => {
  const { prefabStubs, ferryPortStubs } = require('./pure.js');
  // Al bajar del ferry en Bari el camion queda sobre el carril que entra al
  // muelle (i -> d); el que sale (d -> o) es del mismo prefab, asi que ir de
  // uno al otro es darse vuelta. s es el toco del muelle (la rampa oculta).
  const nodos = [[100, 0], [20, 5], [0, 0], [20, -5], [100, -100], [-5000, 0], [0, -110]];
  const [r, i, d, o, z, x, s] = nodos.keys();
  const aristas = [
    { a: r, b: i, uno: true, m: 80 }, { a: i, b: d, uno: true, m: 20, pf: 1 }, { a: d, b: o, uno: true, m: 20, pf: 1 },
    { a: o, b: z, uno: true, m: 140 }, { a: d, b: x, m: 5000, ferry: true }, { a: d, b: s, m: 110, pf: 2 },
  ];
  const { g, opts } = grafoConPrefabs(nodos, aristas);
  assert.equal(prefabStubs(g)[s], 1);
  // Al muelle se entra (i -> d) y de el se sale (d -> o) sin s: s no es de muelle
  assert.equal(ferryPortStubs(g)[s], 0);
  // Antes el ferry contaba como otra salida y darse vuelta en d no se podia:
  // la ruta iba a x y volvia (a Durres, 1.090 km contra 558 del GPS del juego).
  // Tampoco entra al toco para dar la vuelta ahi.
  const base = { ...opts(z), uTurnCost: 100 };
  assert.deepEqual(findArcRoute(g, i, z, base), [i, d, o, z]);
  assert.deepEqual(findArcRoute(g, i, z, { ...base, startArc: g.csr[r] }), [i, d, o, z]);
  // Subir al ferry no lleva el recargo
  const alFerry = findArcRoute(g, r, x, { ...opts(x), uTurnCost: 100 });
  assert.deepEqual(alFerry, [r, i, d, x]);
  assert.equal(alFerry.cost, 5100);
  // Al toco de un muelle se va, pero de el no se vuelve por donde se llego.
  // Al muelle (c, pegado al nodo de ferry f) solo se llega por t: t es de
  // muelle. Con otra salida de verdad en u (a e), ir y volver por t seria
  // darse vuelta gratis: se sigue por e y la vuelta a la manzana.
  const nodos2 = [[-100, 0], [0, 0], [100, 0], [100, 100], [0, -30], [0, -60], [0, -60.5], [0, -5000]];
  const [w, u, e, v, t, c, f, y] = nodos2.keys();
  const g2 = grafoConPrefabs(nodos2, [
    { a: w, b: u, m: 100 }, { a: u, b: e, uno: true, m: 100 }, { a: e, b: v, uno: true, m: 100 },
    { a: v, b: w, uno: true, m: 230 }, { a: u, b: t, m: 30, pf: 1 }, { a: t, b: c, uno: true, m: 30, pf: 1 },
    { a: c, b: f, m: 0.5 }, { a: f, b: y, m: 5000, ferry: true },
  ]);
  assert.equal(ferryPortStubs(g2.g)[t], 1);
  assert.deepEqual(findArcRoute(g2.g, u, w, { ...g2.opts(w), startArc: g2.g.csr[w], uTurnCost: 100 }), [u, e, v, w]);
  assert.deepEqual(findArcRoute(g2.g, w, y, { ...g2.opts(y), uTurnCost: 100 }), [w, u, t, c, f, y]);
});

test('ruteo: al ferry de Villa San Giovanni se sube pasando por el toco del puerto (reporte #72)', () => {
  const { prefabStubs, ferryPortStubs } = require('./pure.js');
  // r -> a es la entrada al puerto. Del prefab (color 1): a -> c, c -> b y
  // b -> a; c sigue por una calle oculta (el control del puerto), asi que es
  // un toco, y b esta a 0,5 m de f, de donde sale el ferry a Messina (m). q
  // es otro toco del prefab, pegado solo a la entrada. La otra forma de
  // llegar a z es el ferry de Napoles (n) a Palermo (p).
  const nodos = [[0, -200], [0, 0], [60, 60], [-60, 60], [-60, 60.5], [-1000, 400], [-1000, 2000], [2000, -200], [1500, 2500], [30, -20]];
  const [r, a, c, b, f, m, z, n, p, q] = nodos.keys();
  const aristas = [
    { a: r, b: a, m: 200 }, { a, b: c, uno: true, m: 85, pf: 1 }, { a: c, b, uno: true, m: 120, pf: 1 },
    { a: b, b: a, uno: true, m: 85, pf: 1 }, { a: b, b: f, m: 0.5 }, { a: f, b: m, m: 1000, ferry: true },
    { a: m, b: z, m: 1600 }, { a: r, b: n, m: 2000 }, { a: n, b: p, m: 3000, ferry: true }, { a: p, b: z, m: 2600 },
    { a, b: q, m: 30, pf: 1 },
  ];
  const { g, opts } = grafoConPrefabs(nodos, aristas);
  const tocos = prefabStubs(g);
  assert.deepEqual([tocos[c], tocos[q]], [1, 1]);
  // c lleva al ferry; q no
  assert.deepEqual([...ferryPortStubs(g)].map((v, i) => v ? i : -1).filter(i => i >= 0), [c]);
  // Antes a c no se iba y la ruta a Sicilia iba por Palermo (679,5 km contra
  // 554,6 del GPS del juego)
  assert.deepEqual(findArcRoute(g, r, z, { ...opts(z), uTurnCost: 100 }), [r, a, c, b, f, m, z]);
  // Bajando en f, a la entrada derecho (b -> a), sin pasar por c
  assert.deepEqual(findArcRoute(g, m, r, { ...opts(r), uTurnCost: 100 }), [m, f, b, a, r]);
});

test('ruteo: el rumbo en la punta sale de la curva de la arista, no de la recta', () => {
  // De a a s la recta va al este, pero la curva llega a s desde el sur
  // (subiendo): salir de s hacia el norte no es darse vuelta.
  const nodos = [[0, 0], [100, 0], [100, 100]];
  const { g } = grafoDePrueba(nodos, [
    { a: 0, b: 1, uno: true, mids: [[50, -60], [100, -50], [99.6, 0.3]] }, { a: 1, b: 2, uno: true },
  ]);
  const dirs = routeArcDirections(g);
  // la llegada ignora el punto a medio metro (que apunta para otro lado):
  // viene de (100, -50), hacia +y
  assert.ok(Math.abs(dirs.arrX[0]) < 1e-6 && dirs.arrY[0] > 0.99);
  assert.ok(!isUTurnArc(dirs, 0, 1));
  // y recorrida al reves (doble mano), la salida de s va hacia -y
  const g2 = grafoDePrueba(nodos, [{ a: 0, b: 1, mids: [[50, -60], [100, -50], [99.6, 0.3]] }]);
  const d2 = routeArcDirections(g2.g);
  const k = [...g2.g.adjTo.keys()].find(i => d2.from[i] === 1);
  assert.ok(d2.depY[k] < -0.99);
});


test('carriles en nav_hud: solo enteros chicos, y el dibujo sale de ahi', () => {
  const { laneHudRecord, lanesHtml, LANE_ARROW_BITS: B } = require('./pure.js');
  const rec = { count: 3, mask: 0b110, turn: B.right, arrows: [B.straight, B.straight | B.right, B.right, 0, 0, 0, 0, 0] };
  assert.deepEqual(laneHudRecord(rec), { count: 3, mask: 6, turn: B.right, arrows: [B.straight, B.straight | B.right, B.right] });
  // Llega por el relay: cualquier cosa rara es "sin carriles"
  for (const malo of [null, 'x', { ...rec, count: 1 }, { ...rec, count: 9 }, { ...rec, mask: '6' }, { ...rec, turn: -1 },
    { ...rec, arrows: [1, 2] }, { ...rec, arrows: [1, 2, '<b>'] }, { ...rec, arrows: 'abc' }, { ...rec, count: 2.5 }]) {
    assert.equal(laneHudRecord(malo), null, JSON.stringify(malo));
    assert.equal(lanesHtml(malo), '');
  }
  const html = lanesHtml(rec);
  assert.equal((html.match(/class="navLane[ "]/g) || []).length, 3);
  assert.equal((html.match(/navLane on/g) || []).length, 2);
});

test('vista de cabina: se prende solo con cab=1', () => {
  const { cabModeFromSearch } = require('./pure.js');
  assert.equal(cabModeFromSearch('?cab=1'), true);
  assert.equal(cabModeFromSearch('?code=ABCD1234&cab=1'), true);
  for (const s of ['', '?cab=0', '?cab=', '?cabin=1', '?demo=1']) assert.equal(cabModeFromSearch(s), false, s);
});

test('vista de cabina: el mapa se estira con la ventana, como el zoom del navegador', () => {
  const { cabMapScale, CAB_MAP_HEIGHT } = require('./pure.js');
  // A cualquier alto, el mapa ocupa lo mismo de la ventana: a pantalla
  // completa no vuelve a quedar chico
  assert.equal(cabMapScale(CAB_MAP_HEIGHT * 2, 1), 2);
  assert.equal(cabMapScale(1080, 1), 1080 / CAB_MAP_HEIGHT);
  // Mas grande con + (tambien la letra, en el CSS)
  assert.equal(cabMapScale(1080, 1.5), 1080 * 1.5 / CAB_MAP_HEIGHT);
  // Nunca se achica, y sin alto (la ventana todavia sin armar) queda en 1
  assert.equal(cabMapScale(CAB_MAP_HEIGHT / 2, 1), 1);
  for (const h of [0, -5, NaN, undefined, null]) assert.equal(cabMapScale(h, 1), 1, String(h));
  // Un tamano guardado roto no rompe la cuenta
  assert.equal(cabMapScale(600, 'abc'), 600 / CAB_MAP_HEIGHT);
});

test('vista de cabina: el tamano con + y -, entre los topes y de a 10 %', () => {
  const { cabSizeStep, cabSizeSetting, CAB_SIZE_MIN, CAB_SIZE_MAX, CAB_SIZE_DEFAULT } = require('./pure.js');
  assert.equal(cabSizeStep(1, '+'), 1.1);
  assert.equal(cabSizeStep(1, '='), 1.1); // la misma tecla sin Shift
  assert.equal(cabSizeStep(1, '-'), 0.9);
  assert.equal(cabSizeStep(1.7, '0'), CAB_SIZE_DEFAULT);
  assert.equal(cabSizeStep(1, 'a'), null);
  assert.equal(cabSizeStep(1, 'Enter'), null);
  assert.equal(cabSizeStep(CAB_SIZE_MAX, '+'), CAB_SIZE_MAX);
  assert.equal(cabSizeStep(CAB_SIZE_MIN, '-'), CAB_SIZE_MIN);
  // Sin errores de coma flotante que se acumulen
  let s = 1;
  for (let i = 0; i < 7; i++) s = cabSizeStep(s, '+');
  assert.equal(s, 1.7);
  // Lo guardado en localStorage llega como texto, o no llega
  assert.equal(cabSizeSetting('1.3'), 1.3);
  for (const malo of [null, '', 'x', undefined, NaN]) assert.equal(cabSizeSetting(malo), CAB_SIZE_DEFAULT, String(malo));
  assert.equal(cabSizeSetting('9'), CAB_SIZE_MAX);
  assert.equal(cabSizeSetting('0.1'), CAB_SIZE_MIN);
});

test('vista de cabina: el link lleva lo que hace falta para conectarse sola', () => {
  const { cabViewUrl } = require('./pure.js');
  const q = (u) => Object.fromEntries(new URL(u).searchParams);
  // Con codigo (el link que abre el cliente trae backend): el codigo viaja
  assert.deepEqual(q(cabViewUrl('https://trucksim-dash.com/app/?code=OLD&backend=wss%3A%2F%2Fx', 'ABCD1234')),
    { code: 'ABCD1234', backend: 'wss://x', cab: '1' });
  // Codigo tipeado a mano, sin nada en la URL
  assert.equal(cabViewUrl('https://trucksim-dash.com/app/', 'ABCD1234'), 'https://trucksim-dash.com/app/?code=ABCD1234&cab=1');
  // LAN y demo siguen como estan, sin codigo
  assert.deepEqual(q(cabViewUrl('http://192.168.1.5:27765/app/?local=1', 'ABCD1234')), { local: '1', cab: '1' });
  assert.deepEqual(q(cabViewUrl('https://trucksim-dash.com/app/?demo=1', 'DEMO')), { demo: '1', cab: '1' });
  // Convoy y mapa en vivo se quedan en la pestana; el ancla tambien
  assert.deepEqual(q(cabViewUrl('https://trucksim-dash.com/app/?code=ABCD1234&convoy=XY12&live=ats#x', 'ABCD1234')),
    { code: 'ABCD1234', cab: '1' });
  assert.equal(new URL(cabViewUrl('https://trucksim-dash.com/app/#x', '')).hash, '');
});

test('codigo recordado: /app sin ?code= se conecta con el ultimo que el relay acepto', () => {
  const { normalPairingCode, pairingCodeToSave, savedPairingCode, PAIRING_CODE_KEY } = require('./pure.js');
  const RELAY = 'wss://truck-companion-production.up.railway.app';
  assert.equal(PAIRING_CODE_KEY, 'truckdash_pairing_code');
  // Como lo genera el relay: 8 de A-Z y 0-9 (los viejos con I, O, 0 y 1 siguen valiendo)
  assert.equal(normalPairingCode(' abcd2345 '), 'ABCD2345');
  assert.equal(normalPairingCode('IO01ABCD'), 'IO01ABCD');
  for (const raw of ['DEMO', '', 'ABCD234', 'ABCD23456', 'ABCD-234', null, 12345678]) assert.equal(normalPairingCode(raw), null, String(raw));

  // Se guarda con el relay; lo mismo otra vez no se escribe
  const saved = pairingCodeToSave('abcd2345', RELAY);
  assert.deepEqual(JSON.parse(saved), { code: 'ABCD2345', backend: RELAY });
  assert.equal(pairingCodeToSave('ABCD2345', RELAY, saved), null);
  assert.notEqual(pairingCodeToSave('WXYZ6789', RELAY, saved), null);   // otro codigo pisa al anterior
  // La demo y un codigo sin relay no se guardan
  assert.equal(pairingCodeToSave('DEMO', RELAY), null);
  assert.equal(pairingCodeToSave('ABCD2345', ''), null);

  // Abrir /app pelado (o la app instalada, que abre ./index.html): el guardado
  assert.equal(savedPairingCode('', saved, RELAY), 'ABCD2345');
  assert.equal(savedPairingCode('?cab=1&lang=es', saved, RELAY), 'ABCD2345');
  // Un codigo en la URL manda, y demo, LAN, mapa en vivo y convoy entran sin codigo
  for (const search of ['?code=WXYZ6789', '?demo=1', '?local=1', '?live=ats', '?convoy=ABCDEF']) {
    assert.equal(savedPairingCode(search, saved, RELAY), null, search);
  }
  // El de otro relay no se prueba contra este (?backend= de prueba)
  assert.equal(savedPairingCode('', saved, 'ws://localhost:8000'), null);
  assert.equal(savedPairingCode('?backend=ws%3A%2F%2Flocalhost%3A8000', pairingCodeToSave('ABCD2345', 'ws://localhost:8000'), 'ws://localhost:8000'), 'ABCD2345');
  // Nada guardado, localStorage que no anda (lsGet da null) o basura: sin codigo
  for (const bad of [null, '', 'ABCD2345', '{', '[]', '"x"', JSON.stringify({ code: 'DEMO', backend: RELAY }), JSON.stringify({ code: 'ABCD2345' })]) {
    assert.equal(savedPairingCode('', bad, RELAY), null, String(bad));
  }
});

test('convoy que no existe: el codigo de un evento lo crea, tras un redeploy se reintenta', () => {
  const { convoyNotFoundAction } = require('./pure.js');
  const join = { kind: 'join', code: 'QWERTY', nickname: 'Ana' };
  assert.equal(convoyNotFoundAction(null, 1000, 5000), 'fail');
  assert.equal(convoyNotFoundAction(join, 1000, 0), 'fail');
  assert.equal(convoyNotFoundAction(join, 1000, 5000), 'retry');
  assert.equal(convoyNotFoundAction(join, 6000, 5000), 'fail');
  // Entrando con el codigo del evento: se crea, aunque este en la ventana de reintento
  assert.equal(convoyNotFoundAction({ ...join, orCreate: true }, 1000, 0), 'create');
  assert.equal(convoyNotFoundAction({ ...join, orCreate: true }, 1000, 5000), 'create');
  // Ya se pidio crear: lo que conteste el relay no vuelve a pedirlo
  assert.equal(convoyNotFoundAction({ ...join, kind: 'create', orCreate: true }, 1000, 0), 'fail');
});

test('link de convoy: con el codigo guardado entra a manejar, sin el mira (Discord 27-11)', () => {
  const { convoyLinkStart, convoyDriverUrl, pairingCodeToSave } = require('./pure.js');
  const RELAY = 'wss://truck-companion-production.up.railway.app';
  const saved = pairingCodeToSave('ABCD2345', RELAY);
  // El link de "Copy link" en el navegador de quien ya uso la app: se conecta con su
  // codigo y abre la ventana del convoy (antes quedaba de espectador y no aparecia)
  assert.deepEqual(convoyLinkStart('?convoy=qwerty', saved, RELAY), { convoy: 'QWERTY', mode: 'join', pairing: 'ABCD2345' });
  // Sin codigo guardado, de otro relay o basura: espectador, como antes
  for (const s of [null, '', '{', pairingCodeToSave('ABCD2345', 'ws://localhost:8000')]) {
    assert.deepEqual(convoyLinkStart('?convoy=QWERTY', s, RELAY), { convoy: 'QWERTY', mode: 'spectator', pairing: null }, String(s));
  }
  // Con ?code= o en la copia LAN se conecta como siempre (en LAN el convoy avisa que no anda)
  assert.deepEqual(convoyLinkStart('?code=WXYZ6789&convoy=QWERTY', saved, RELAY), { convoy: 'QWERTY', mode: 'join', pairing: null });
  assert.deepEqual(convoyLinkStart('?local=1&convoy=QWERTY', null, RELAY), { convoy: 'QWERTY', mode: 'join', pairing: null });
  // No es un link de convoy
  for (const search of ['', '?code=WXYZ6789', '?convoy=', '?convoy=%20']) assert.equal(convoyLinkStart(search, saved, RELAY), null, search);

  // El link de un evento de empresa lo marca, con o sin codigo guardado
  assert.deepEqual(convoyLinkStart('?convoy=QWERTY&event=1', saved, RELAY), { convoy: 'QWERTY', mode: 'join', pairing: 'ABCD2345', event: true });
  assert.deepEqual(convoyLinkStart('?convoy=QWERTY&event=1', null, RELAY), { convoy: 'QWERTY', mode: 'spectator', pairing: null, event: true });
  assert.equal(convoyLinkStart('?convoy=QWERTY&event=0', saved, RELAY).event, undefined);

  // De espectador a conductor: la misma pagina con los dos codigos, sin perder ?lang= ni ?backend=
  const url = new URL(convoyDriverUrl('https://trucksim-dash.com/app/?convoy=QWERTY&lang=es#x', ' abcd2345 ', 'qwerty'));
  assert.equal(url.pathname, '/app/');
  assert.equal(url.searchParams.get('code'), 'ABCD2345');
  assert.equal(url.searchParams.get('convoy'), 'QWERTY');
  assert.equal(url.searchParams.get('lang'), 'es');
  assert.equal(url.hash, '');
  // Y ese link ya no es de espectador
  assert.equal(convoyLinkStart(url.search, null, RELAY).mode, 'join');
  for (const bad of ['', 'DEMO', 'ABCD234', null]) assert.equal(convoyDriverUrl('https://trucksim-dash.com/app/?convoy=QWERTY', bad, 'QWERTY'), null, String(bad));
  assert.equal(convoyDriverUrl('https://trucksim-dash.com/app/', 'ABCD2345', ''), null);
});

test('vista de cabina: la flecha grande sale de la maniobra', () => {
  const { turnIconShape, turnIconHtml, LANE_PATHS } = require('./pure.js');
  assert.deepEqual(turnIconShape('straight'), { shape: 'straight' });
  assert.deepEqual(turnIconShape({ kind: 'turn', direction: 'left' }), { shape: 'left' });
  assert.deepEqual(turnIconShape({ kind: 'turn', direction: 'right' }), { shape: 'right' });
  assert.deepEqual(turnIconShape({ kind: 'fork', direction: 'left' }), { shape: 'slightLeft' });
  assert.deepEqual(turnIconShape({ kind: 'fork', direction: 'right' }), { shape: 'slightRight' });
  assert.deepEqual(turnIconShape({ kind: 'roundabout', exit: 3, ccw: true }), { shape: 'roundabout', exit: 3 });
  // Sin maniobra no hay flecha
  for (const nada of [null, undefined, '', 'x', {}, { kind: 'otro' }]) {
    assert.equal(turnIconShape(nada), null, JSON.stringify(nada));
    assert.equal(turnIconHtml(nada), '');
  }
  // La forma es la de la flecha de carril, y la rotonda lleva su salida
  assert.ok(turnIconHtml({ kind: 'turn', direction: 'right' }).includes(LANE_PATHS.right[0]));
  assert.ok(turnIconHtml({ kind: 'roundabout', exit: 2 }).includes('>2</text>'));
  // Una salida rara no se escribe en el SVG
  for (const exit of ['<b>', 2.5, -1, 0, 120]) {
    const html = turnIconHtml({ kind: 'roundabout', exit });
    assert.ok(html.includes('<circle') && !html.includes('<text'), String(exit));
  }
});

test('vista de cabina: el texto del giro sin la flecha del principio', () => {
  const { turnTextWithoutArrow } = require('./pure.js');
  assert.equal(turnTextWithoutArrow('↱ Turn right in 300 m'), 'Turn right in 300 m');
  assert.equal(turnTextWithoutArrow('↻ Roundabout in 1 km: take the 2nd exit'), 'Roundabout in 1 km: take the 2nd exit');
  assert.equal(turnTextWithoutArrow('⬆ Continue straight'), 'Continue straight');
  assert.equal(turnTextWithoutArrow('Sin destino asignado'), 'Sin destino asignado');
  assert.equal(turnTextWithoutArrow(null), '');
});

test('stabilizeManeuver: el giro siguiente hacia el otro lado, a menos de 40 m, no queda tapado por el anterior', () => {
  // Pasado un "turn left", la entrada a la empresa a la derecha 38 m despues
  // (Le Mans -> Bourges, simulaciones del 15-10): antes seguia "turn left".
  const st = {};
  const izq = { kind: 'turn', direction: 'left', distanceMeters: 60, node: [0, 0] };
  stabilizeManeuver(st, izq, 2); stabilizeManeuver(st, izq, 2);
  const der = { kind: 'turn', direction: 'right', distanceMeters: 30, node: [30, 24] };
  assert.equal(stabilizeManeuver(st, der, 2).direction, 'left'); // 1 dato: anti-parpadeo
  const nuevo = stabilizeManeuver(st, { ...der, distanceMeters: 28 }, 2);
  assert.deepEqual([nuevo.direction, nuevo.node], ['right', [30, 24]]);
  // Del mismo lado sigue siendo el mismo cruce (keep -> turn), y en el mismo
  // nodo tambien aunque cambie el sentido (la rotonda, que se mide de nuevo)
  const st2 = {};
  const rb = { kind: 'roundabout', direction: 'left', exit: 2, distanceMeters: 80, node: [5, 5] };
  stabilizeManeuver(st2, rb, 2); stabilizeManeuver(st2, rb, 2);
  const otra = stabilizeManeuver(st2, { kind: 'turn', direction: 'right', distanceMeters: 70, node: [5.2, 5] }, 2);
  assert.deepEqual([otra.kind, otra.direction, otra.distanceMeters], ['roundabout', 'left', 70]);
});

test('ruteo: con los segundos redondeados, la recta del cruce le gana a la V por el brazo', () => {
  // Fort Dodge (ATS): oeste -> este derecho 63 m (5,67 s, guardado 6) contra
  // oeste -> brazo sur -> este, 34 + 34 m (3 + 3 s). Empataban.
  const { routeEdgeCost } = require('./pure.js');
  const nodos = [[0, 0], [63, 0], [31.5, 20]];
  const aristas = [{ a: 0, b: 1, s: 6 }, { a: 0, b: 2, s: 3, m: 34 }, { a: 2, b: 1, s: 3, m: 34 }];
  const { g } = grafoDePrueba(nodos, aristas.map(e => ({ ...e, uno: true })));
  const largo = (e) => e.m || Math.hypot(nodos[e.a][0] - nodos[e.b][0], nodos[e.a][1] - nodos[e.b][1]);
  const base = { heuristic: (i) => Math.hypot(nodos[i][0] - 63, nodos[i][1]) / 25, isFerry: () => false };
  assert.deepEqual(findArcRoute(g, 0, 1, { ...base, cost: (k) => routeEdgeCost(aristas[k].s, largo(aristas[k]), true) }), [0, 1]);
  assert.ok(routeEdgeCost(6, 63, true) < routeEdgeCost(3, 34, true) + routeEdgeCost(3, 34, true));
});

test('ruteo: "mas corta" no sale de la autopista por un area de descanso para ahorrar unos metros', () => {
  const { routeEdgeCost, ROUTE_SHORT_M_PER_S } = require('./pure.js');
  // Por metros, mas unos metros por segundo
  assert.equal(routeEdgeCost(6, 63, false), 63 + 6 * ROUTE_SHORT_M_PER_S);
  const mas = (a, b) => routeEdgeCost(a.s, a.m, false) < routeEdgeCost(b.s, b.m, false);
  // Beaumont -> Lafayette (ATS): por el cruce 748 m y 49 s, por la autopista 764 m y 41 s
  assert.ok(mas({ m: 764, s: 41 }, { m: 748, s: 49 }));
  // La salida y la entrada en Jefferson City: 3 m menos y 10 s mas
  assert.ok(mas({ m: 657, s: 38 }, { m: 654, s: 48 }));
  // Un atajo de verdad sigue ganando: Salem -> Bend, 122 m menos y 2 s mas
  assert.ok(mas({ m: 1394, s: 86 }, { m: 1516, s: 84 }));
});

test('createCityScale: lo que falta medido sobre la ruta entera no salta al entrar al hueco entre cajas', () => {
  // Little Rock -> Tulsa (ATS, simulaciones del 15-10): caja, 300 m de
  // hueco, caja. Medido sobre la ruta recortada, al entrar al hueco el resto
  // pasaba a 1:20 y la distancia al giro subia de 1 km a 6,5.
  const { createCityScale } = require('./pure.js');
  const escala = createCityScale([[0, 0, 1000, 1000], [1300, 0, 1000, 1000]], { outside: 20, gapM: 500, margin: 0 });
  const ruta = [[200, 500], [1000, 500], [1300, 500], [2000, 500], [3000, 500]];
  const total = escala.routeMeters(ruta, ruta);
  assert.ok(Math.abs(total - ((800 + 300 + 1000) * 3 + 700 * 20)) < 1e-6); // el hueco a 1:3
  let antes = Infinity, giroAntes = Infinity;
  for (let x = 200; x < 2950; x += 5) {
    // la ruta recortada como trimRouteBehindTruck: el camion y los puntos de adelante
    const k = ruta.findIndex(p => p[0] > x);
    const recortada = [[x, 500], ...ruta.slice(k)];
    const falta = escala.routeMeters(ruta, recortada);
    assert.ok(falta <= antes + 1e-6, `en x=${x}: ${falta} > ${antes}`);
    antes = falta;
    if (x < 2000) {
      const giro = escala.routeMeters(ruta, recortada, 2000 - x); // el giro esta en x = 2000
      assert.ok(giro <= giroAntes + 1e-6, `giro en x=${x}: ${giro} > ${giroAntes}`);
      giroAntes = giro;
    }
  }
  // Lo de antes, sobre la ruta recortada, si saltaba (entrando al hueco)
  const adentro = escala.pathMeters([[990, 500], [1000, 500], ...ruta.slice(2)], 1010);
  const enElHueco = escala.pathMeters([[1010, 500], ...ruta.slice(2)], 990);
  assert.ok(enElHueco > adentro + 4000);
  // Un camino que no sale de la ruta (la recta a un POI) se mide como siempre
  assert.equal(escala.routeMeters(ruta, [[1100, 500], [1200, 500]]), escala.pathMeters([[1100, 500], [1200, 500]]));
  assert.equal(escala.routeMeters(null, [[1100, 500], [1200, 500]]), 100 * 20);
  assert.equal(escala.routeMeters(ruta, null), 0);
});

test('stoppedRouteLead: parado antes de un cruce, la ruta empieza con la entrada al cruce', () => {
  const { stoppedRouteLead, STOPPED_LEAD_MAX_M, STOPPED_LEAD_BACK_M } = require('./pure.js');
  // Rumbo del juego: 0 = hacia -z, horario. El cruce en (0, 0) y la ruta dobla
  // a la derecha (+x), como la T de Rockford (Discord, Gargamosch, 18-10).
  const ruta = [[0, 0, 0, 1, 7], [50, 0, 0, 0, null], [100, 0, 0, 1, 8]];
  // 5 m antes, mirando al cruce: un punto STOPPED_LEAD_BACK_M detras del camion
  assert.deepEqual(stoppedRouteLead(ruta, 0, 5, 0), [0, 5 + STOPPED_LEAD_BACK_M, 0, 0, null]);
  // En la linea, corrido por el carril: igual (a menos de 5 m no se mira el angulo)
  const enLaLinea = stoppedRouteLead(ruta, 3, 2, 0);
  assert.ok(enLaLinea && enLaLinea[4] === null && enLaLinea[1] > 2);
  // Ya arranca en el tramo del camion (andando): nada
  assert.equal(stoppedRouteLead([[0, 3, 0, 0, null], ...ruta], 0, 5, 0), null);
  // El nodo lejos, atras o al costado: nada
  assert.equal(stoppedRouteLead(ruta, 0, STOPPED_LEAD_MAX_M + 5, 0), null);
  assert.equal(stoppedRouteLead(ruta, 0, -10, 0), null);
  assert.equal(stoppedRouteLead(ruta, -10, 1, 0), null);
  // La ruta sale del nodo para atras (hay que dar la vuelta): nada
  assert.equal(stoppedRouteLead([[0, 0, 0, 1, 7], [0, 50, 0, 0, null]], 0, 5, 0), null);
  // Sin rumbo del juego (cliente viejo): el del camion al nodo, si no esta encima
  assert.deepEqual(stoppedRouteLead(ruta, 0, 10, null), [0, 10 + STOPPED_LEAD_BACK_M, 0, 0, null]);
  assert.equal(stoppedRouteLead(ruta, 0, 3, null), null);
  // Sin datos
  assert.equal(stoppedRouteLead(null, 0, 5, 0), null);
  assert.equal(stoppedRouteLead(ruta, NaN, 5, 0), null);
});

test('snapRouteStartToNode: recalculada andando a 1 m de un nodo, arranca en el nodo con la entrada de parado (US-85, Cheyenne)', () => {
  const { snapRouteStartToNode, stoppedRouteLead, ROUTE_START_SNAP_M } = require('./pure.js');
  // Rumbo del juego: 0 = hacia -z, horario. Una cadena de nodos de cruce
  // hacia el norte (A, B, C y D en 99 m, como la entrada a la US-85) y la
  // calle dobla a la izquierda despues de D. La ruta recalculada arranca en
  // el tramo del camion a 1,4 m de A, con esa cuerda a 37 grados.
  const rumboJuego = (p, q) => (Math.atan2(q[0] - p[0], -(q[1] - p[1])) * 180 / Math.PI + 360) % 360;
  const resto = [[0, 0, 0, 1, 1], [0, -15, 0, 1, 2], [0, -62, 0, 1, 3], [0, -99, 0, 1, 4],
    [-0.2, -113, 0, 0, null], [-4, -121, 0, 0, null], [-12, -126.6, 0, 0, null], [-31, -126.6, 0, 0, 5], [-400, -126.6, 0, 0, 6]];
  const arranque = [-0.84, 1.12, 0, 0, null];
  const recalculada = [arranque, ...resto];
  const giro = (pts) => {
    const { cum, pointAt } = routeMetrics(pts);
    const i = pts.findIndex((p) => p[3] === 1);
    const iEnd = junctionClusterEnd(pts, cum, i, 50, 100);
    const m = detectManeuver({ pts, i, iEnd, cum, pointAt, bearingBetween: rumboJuego, nodes: null, adjacency: null });
    return m && [m.kind, m.direction, pts[m.at][4]];
  };
  // Asi el giro quedaba en A, 99 m antes de la esquina: "in 0 ft"
  assert.deepEqual(giro(recalculada), ['turn', 'left', 1]);
  const pegada = snapRouteStartToNode(recalculada);
  assert.equal(pegada[0], resto[0]);
  const entrada = stoppedRouteLead(pegada, arranque[0], arranque[1], 0);
  assert.ok(entrada && entrada[0] === 0 && entrada[1] > 30); // detras del camion, sobre su rumbo
  assert.deepEqual(giro([entrada, ...pegada]), ['turn', 'left', 4]); // en D, la esquina
  // Lejos del nodo, ya arrancando en un nodo (parado) o antes de un punto de
  // la curva: la misma ruta
  const lejos = [[0, ROUTE_START_SNAP_M + 1, 0, 0, null], ...resto];
  assert.equal(snapRouteStartToNode(lejos), lejos);
  assert.equal(snapRouteStartToNode(resto), resto);
  const curva = [[-0.1, -110, 0, 0, null], ...resto.slice(4)];
  assert.equal(snapRouteStartToNode(curva), curva);
  assert.equal(snapRouteStartToNode(null), null);
});

test('recalcRouteStart: el comienzo de la ruta recalculada, parado y andando', () => {
  const { recalcRouteStart, STOPPED_LEAD_BACK_M } = require('./pure.js');
  // Rumbo del juego 0 = hacia -z. Un cruce en (0, 0) y la ruta sigue al norte.
  const nodos = [[0, 0, 0, 1, 7], [0, -50, 0, 0, null], [0, -100, 0, 1, 8]];
  // Parado (sin rumbo): arranca en el nodo y lleva la entrada
  assert.deepEqual(recalcRouteStart(nodos, 0, 5, 0, null)[0], [0, 5 + STOPPED_LEAD_BACK_M, 0, 0, null]);
  // Andando a 1 m del nodo: sin el punto del tramo, con la entrada
  const pegada = [[0.5, 1, 0, 0, null], ...nodos];
  const r = recalcRouteStart(pegada, 0.5, 1, 0, 0);
  assert.equal(r.length, nodos.length + 1);
  assert.equal(r[1], nodos[0]);
  assert.ok(r[0][4] === null && r[0][1] > 30);
  // Igual, pero siguiendo lo recorrido: sin la entrada (la da lo recorrido)
  assert.deepEqual(recalcRouteStart(pegada, 0.5, 1, 0, 0, true), nodos);
  // Andando lejos del nodo: la misma ruta
  const lejos = [[0, 20, 0, 0, null], ...nodos];
  assert.equal(recalcRouteStart(lejos, 0, 20, 0, 0), lejos);
});

test('positionAtOrigin: el camion en 0,0 exacto es un dato sin posicion (Cheyenne, 22-10)', () => {
  const { positionAtOrigin } = require('./pure.js');
  assert.equal(positionAtOrigin({ x: 0, y: 0, z: 0 }), true);
  assert.equal(positionAtOrigin({ x: 0, z: 0 }), true);
  assert.equal(positionAtOrigin({ x: 0, z: 5 }), false);
  assert.equal(positionAtOrigin({ x: 0.4, z: 0 }), false);
  assert.equal(positionAtOrigin({ x: -35759, y: 10, z: -16539 }), false);
  // sin dato no es 0,0 (Number(null) es 0)
  assert.equal(positionAtOrigin({ x: null, z: null }), false);
  assert.equal(positionAtOrigin(null), false);
  assert.equal(positionAtOrigin(undefined), false);
});

test('truckJumped: un hueco de datos que explica la velocidad no es un salto (reporte #57, 16-11)', () => {
  const { truckJumped, TRUCK_JUMP_MIN_M, TRUCK_JUMP_MAX_GAP_S } = require('./pure.js');
  // El camion por una autopista de ATS hacia el este; dato(m, s, km/h): m metros y s segundos despues
  const t0 = 1763300000;
  const antes = { x: -30000, z: 12000, ts: t0, speedKmh: 121, paused: false, event: {} };
  const dato = (m, s, kmh, extra = {}) => ({ x: antes.x + m, z: antes.z, ts: t0 + s, speedKmh: kmh, paused: false, event: {}, ...extra });
  // Pestana en segundo plano a 121 km/h: 15 s son 504 m (antes, "truck jumped"), 25 s 840 m, 60 s 2 km
  assert.equal(truckJumped(antes, dato(504, 15, 121)), false);
  assert.equal(truckJumped(antes, dato(840, 25, 120)), false);
  assert.equal(truckJumped(antes, dato(2017, 60, 121)), false);
  // #57: 5,1 km de mundo en 3 minutos a unos 120 km/h
  assert.equal(truckJumped(antes, dato(5100, 180, 119)), false);
  // Acelerando desde parado en el hueco: vale la velocidad de despues
  assert.equal(truckJumped({ ...antes, speedKmh: 0 }, dato(650, 40, 100)), false);
  // Marcha atras: la velocidad negativa tambien anda
  assert.equal(truckJumped({ ...antes, speedKmh: -20 }, dato(520, 60, -20)), false);
  // El borde: a 72 km/h (20 m/s) en 20 s explica hasta 20 * 20 * 1,5 + 200 = 800 m
  assert.equal(truckJumped({ ...antes, speedKmh: 72 }, dato(799, 20, 72)), false);
  assert.equal(truckJumped({ ...antes, speedKmh: 72 }, dato(801, 20, 72)), true);
  // Hasta TRUCK_JUMP_MIN_M nunca es salto, ni parado
  assert.equal(truckJumped({ ...antes, speedKmh: 0 }, dato(TRUCK_JUMP_MIN_M, 0.25, 0)), false);
  assert.equal(truckJumped({ ...antes, speedKmh: 0 }, dato(TRUCK_JUMP_MIN_M + 1, 0.25, 0)), true);

  // Siguen siendo salto. Trabajo rapido con los datos al dia: el menu en pausa (con
  // la velocidad de antes de la pausa) y despues la empresa, parado, a 40 km
  const enElMenu = { ...antes, speedKmh: 90, paused: true };
  assert.equal(truckJumped(enElMenu, dato(40000, 0.25, 0)), true);
  // Aunque el menu haya durado un minuto y la empresa quede a 2 km: pausado no anda
  // (con los 90 km/h de antes de la pausa explicaria 2.450 m)
  assert.equal(truckJumped(enElMenu, dato(2000, 60, 0)), true);
  // Parado antes y despues (servicio, garaje), 30 s de carga
  assert.equal(truckJumped({ ...antes, speedKmh: 0 }, dato(12000, 30, 0)), true);
  // En segundo plano: manejando a 90 y un minuto despues la empresa, a 25 km
  assert.equal(truckJumped({ ...antes, speedKmh: 90 }, dato(25000, 60, 0)), true);
  // Ferry o tren: el pulso del evento, en el dato del salto o en el anterior, aunque la velocidad alcance
  assert.equal(truckJumped({ ...antes, speedKmh: 60 }, dato(800, 30, 60, { event: { ferry: true } })), true);
  assert.equal(truckJumped({ ...antes, speedKmh: 60, event: { train: true } }, dato(800, 30, 60)), true);
  assert.equal(truckJumped({ ...antes, speedKmh: 60 }, dato(800, 30, 60, { event: { ferry: false, train: false } })), false);
  // Un dato en 0,0 (handleTelemetry ya lo saca, ver positionAtOrigin), sin ts, o con el reloj para atras
  // (a 600 m del origen, que 15 s a 121 km/h explicarian)
  const cercaDel00 = { ...antes, x: 600, z: 0 };
  assert.equal(truckJumped(cercaDel00, { ...dato(0, 15, 121), x: 0, z: 0 }), true);
  assert.equal(truckJumped({ ...cercaDel00, x: 0, z: 0 }, { ...dato(0, 15, 121), x: 600, z: 0 }), true);
  assert.equal(truckJumped(cercaDel00, { ...dato(0, 15, 121), x: 0, z: 1 }), false);
  assert.equal(truckJumped(antes, dato(504, 15, 121, { ts: undefined })), true);
  assert.equal(truckJumped({ ...antes, ts: null }, dato(504, 15, 121)), true);
  assert.equal(truckJumped(antes, dato(504, -1, 121)), true);
  // Un hueco de mas de TRUCK_JUMP_MAX_GAP_S (el juego cerrado y vuelto a abrir): como antes
  assert.equal(truckJumped(antes, dato(2000, TRUCK_JUMP_MAX_GAP_S + 1, 121)), true);
  assert.equal(truckJumped(antes, dato(2000, TRUCK_JUMP_MAX_GAP_S, 121)), false);
  // Sin dato anterior no hay salto
  assert.equal(truckJumped(null, dato(9999, 1, 0)), false);
});

test('parseWsJson: NaN e Infinity del json.dumps del cliente son null, no un dato perdido (Discord 07-11)', () => {
  const { parseWsJson } = require('./pure.js');
  // Lo que manda el cliente con un float del juego que no es un numero
  const texto = '{"speedKmh": 52.3, "fuelRangeKm": Infinity, "fuelAvgConsumption": NaN, "x": -Infinity, '
    + '"position": {"x": 10.5, "z": -3}, "lista": [NaN, 1, Infinity]}';
  assert.throws(() => JSON.parse(texto));
  const d = parseWsJson(texto);
  assert.equal(d.speedKmh, 52.3);
  assert.equal(d.fuelRangeKm, null);
  assert.equal(d.fuelAvgConsumption, null);
  assert.equal(d.x, null);
  assert.deepEqual(d.position, { x: 10.5, z: -3 });
  assert.deepEqual(d.lista, [null, 1, null]);
  // Adentro de un texto no se toca, tampoco con comillas escapadas
  const nombres = parseWsJson('{"truckName": "NaN Infinity \\"NaN\\"", "cargo": "a\\\\", "v": NaN}');
  assert.equal(nombres.truckName, 'NaN Infinity "NaN"');
  assert.equal(nombres.cargo, 'a\\');
  assert.equal(nombres.v, null);
  // El JSON valido sale igual que con JSON.parse
  assert.deepEqual(parseWsJson('{"type": "client_status", "status": "live", "n": 1e3}'), { type: 'client_status', status: 'live', n: 1000 });
  // Otro error sigue siendo un error
  assert.throws(() => parseWsJson('{"a": '), SyntaxError);
  assert.throws(() => parseWsJson('{"a": NaN'), SyntaxError);
  assert.throws(() => parseWsJson('{"a": nan}'), SyntaxError);
});

test('recalcOnRoute: sin desviarse, la ruta nueva sigue con lo recorrido y el rumbo (Tyler -> Lufkin, ATS)', () => {
  const { recalcOnRoute } = require('./pure.js');
  // Lo recorrido: 100 m al norte con los nodos de la esquina; la ruta vieja
  // recortada arranca en el camion y sigue 200 m
  const behind = [[0, 100, 0, 0, null], [0, 40, 0, 1, 7], [0, 0, 0, 0, null]];
  const route = [[0, 0, 0, 0, null], [0, -60, 0, 1, 8], [0, -200, 0, 0, 9]];
  assert.equal(recalcOnRoute({ offRoute: false, behind, route, x: 0, z: 0 }), true);
  assert.equal(recalcOnRoute({ offRoute: false, behind, route, x: 20, z: -5 }), true);
  // Desviado, o lejos del comienzo de la ruta vieja: de cero, como siempre
  assert.equal(recalcOnRoute({ offRoute: true, behind, route, x: 0, z: 0 }), false);
  assert.equal(recalcOnRoute({ offRoute: false, behind, route, x: 60, z: 0 }), false);
  // Recien calculada parado en el deposito (no anduvo nada), o al final del
  // viaje (a la ruta vieja no le queda nada): tampoco
  assert.equal(recalcOnRoute({ offRoute: false, behind: [[0, 10, 0, 0, null], [0, 0, 0, 0, null]], route, x: 0, z: 0 }), false);
  assert.equal(recalcOnRoute({ offRoute: false, behind, route: [[0, 0], [0, -20]], x: 0, z: 0 }), false);
  // Sin ruta vieja, sin lo recorrido o sin posicion
  assert.equal(recalcOnRoute({ offRoute: false, behind, route: null, x: 0, z: 0 }), false);
  assert.equal(recalcOnRoute({ offRoute: false, behind: [], route, x: 0, z: 0 }), false);
  assert.equal(recalcOnRoute({ offRoute: false, behind, route, x: NaN, z: 0 }), false);
  assert.equal(recalcOnRoute(), false);
});

test('startArcForHeading: no arranca en el carril que va a un brazo con la calle oculta (Dortmund -> Osnabruck)', () => {
  const { startArcForHeading, START_ARC_STUB_M } = require('./pure.js');
  // Una cruz: se pasa derecho de 0 a 1 (al este); de la entrada sale tambien
  // un carril que dobla al brazo norte (2), un toco (su calle es oculta). El
  // camion va 3 m mas cerca del carril que dobla que del que sigue derecho.
  const nodos = [[0, 0], [100, 0], [40, -60], [-300, 0], [400, 0]];
  const { g } = grafoDePrueba(nodos, [
    { a: 0, b: 1, uno: true }, { a: 0, b: 2, uno: true, mids: [[30, -8]] }, { a: 2, b: 1, uno: true },
    { a: 3, b: 0, uno: true }, { a: 1, b: 4, uno: true }, // las calles de afuera
  ]);
  const punto = [20, -4.5];
  // sin -prefabs.bin, como antes: el mas cercano, el que dobla
  assert.equal(startArcForHeading(g, punto[0], punto[1], 80).to, 2);
  // con el: los tres tramos son del mismo prefab y el 2 no tiene calle, es un toco
  g.edgePrefab = new Uint8Array([1, 1, 1, 0, 0]);
  const r = startArcForHeading(g, punto[0], punto[1], 80);
  assert.equal(r.to, 1);
  assert.ok(!r.alts.some(c => c.to === 2));
  assert.ok(START_ARC_STUB_M > 3);
});

test('startArcForHeading: recalcular andando arranca en la calzada y el sentido del camion', () => {
  const { startArcForHeading } = require('./pure.js');
  // Autovia: calzada al este en z = 0 y al oeste en z = -20, de un sentido,
  // con nodos solo en las puntas (1 km); y una calle de doble mano al sur.
  const nodos = [[0, 0], [1000, 0], [1000, -20], [0, -20], [0, 40], [1000, 40]];
  const { g } = grafoDePrueba(nodos, [
    { a: 0, b: 1, uno: true }, { a: 2, b: 3, uno: true }, { a: 4, b: 5, mids: [[500, 45]] },
  ]);
  const llegaA = (r) => r && r.to;
  // Yendo al este a 6 m de la calzada este: su punta, aunque el nodo mas
  // cercano (a 500 m) sea cualquiera
  let r = startArcForHeading(g, 500, -6, 90);
  assert.equal(llegaA(r), 1);
  assert.deepEqual(r.point.map(Math.round), [500, 0]);
  assert.ok(Math.abs(r.f - 0.5) < 1e-6);
  // Mas cerca de la calzada oeste pero yendo al este: igual la este
  r = startArcForHeading(g, 500, -12, 90);
  assert.equal(llegaA(r), 1);
  // Yendo al oeste: la oeste, hacia su punta
  assert.equal(llegaA(startArcForHeading(g, 500, -8, 270)), 3);
  // Doble mano: el sentido lo pone el rumbo, con lo que queda de la curva
  r = startArcForHeading(g, 300, 42, 265);
  assert.deepEqual([r.to, r.rest.length], [4, 0]);
  r = startArcForHeading(g, 300, 42, 85);
  assert.deepEqual([r.to, r.rest.map(p => p.map(Math.round))], [5, [[500, 45]]]);
  // Lejos de todo, o cruzado (rumbo norte sobre la autovia): nada, como antes
  assert.equal(startArcForHeading(g, 500, 200, 90), null);
  assert.equal(startArcForHeading(g, 500, -6, 0), null);
  assert.equal(startArcForHeading(g, 500, -6, NaN), null);
  // edgeOk deja afuera lo que no se puede usar (DLC, islas)
  assert.equal(llegaA(startArcForHeading(g, 500, -6, 90, { edgeOk: (e) => e !== 0 })), null);
});

test('startArcForHeading: en una autovia de una sola arista cuenta la calzada, no el eje (Grimsby -> Sheffield, ETS2)', () => {
  const { startArcForHeading } = require('./pure.js');
  // La autovia es una arista de doble mano (0-1) dibujada 6 m a la derecha de
  // cada sentido; un carril de prefab de un sentido (2-3) pasa a 4 m del eje,
  // del lado de la calzada que va al este. El camion va al este por su
  // calzada, a 6 m del eje y a 2 del carril de prefab.
  const nodos = [[0, 0], [1000, 0], [0, 4], [1000, 4]];
  const { g } = grafoDePrueba(nodos, [{ a: 0, b: 1 }, { a: 2, b: 3, uno: true }]);
  g.shiftA = Int8Array.from([12, 0]); g.shiftB = Int8Array.from([12, 0]); // medios metros
  assert.equal(startArcForHeading(g, 500, 6, 90).to, 1);
  // La otra mano (al oeste) va 6 m del otro lado: a 6 m al norte del eje, su punta es 0
  assert.equal(startArcForHeading(g, 500, -6, 270).to, 0);
  // En Inglaterra la corrida es para la izquierda (negativa): el camion al
  // este va al norte del eje, y el carril de prefab del sur ya no le gana
  g.shiftA = Int8Array.from([-12, 0]); g.shiftB = Int8Array.from([-12, 0]);
  assert.equal(startArcForHeading(g, 500, -6, 90).to, 1);
  // Sin corrida (grafo v2), el eje como antes: el prefab, mas cerca
  delete g.shiftA; delete g.shiftB;
  assert.equal(startArcForHeading(g, 500, 6, 90).to, 3);
});

test('startArcForHeading: los carriles de un prefab que todavia no se separan van como alternativas', () => {
  const { startArcForHeading, START_ARC_TIE_M } = require('./pure.js');
  // Dos carriles que salen juntos y se abren: derecho (0-1) y doblando (0-2,
  // con la curva pegada al derecho al principio); y una calle a 30 m.
  const nodos = [[0, 0], [100, 0], [60, 60], [0, 30], [100, 30]];
  const { g } = grafoDePrueba(nodos, [
    { a: 0, b: 1, uno: true }, { a: 0, b: 2, uno: true, mids: [[20, 0.5], [40, 8]] }, { a: 3, b: 4, uno: true },
  ]);
  const r = startArcForHeading(g, 10, 0.6, 90);
  assert.equal(r.to, 2); // el de la curva queda mas cerca
  assert.deepEqual(r.alts.map(c => c.to), [1]);
  assert.ok(r.alts[0].dist <= r.dist + START_ARC_TIE_M);
  // Ya separados, una sola
  assert.deepEqual(startArcForHeading(g, 50, 0.5, 90).alts, []);
});

test('startArcForHeading: una arista de doble mano sin el arco de ida (un atajo en U sacado) sigue de vuelta', () => {
  const { startArcForHeading } = require('./pure.js');
  const { g } = grafoDePrueba([[0, 0], [100, 0]], [{ a: 0, b: 1 }]);
  // Como buildRouteGraph sin el arco 0 -> 1 (uTurnShortcuts): queda 1 -> 0
  const k = [...g.adjRev.keys()].find(j => g.adjRev[j] === 1);
  g.csr = Uint32Array.from([0, 0, 1]);
  g.adjTo = Int32Array.from([g.adjTo[k]]); g.adjEdge = Int32Array.from([g.adjEdge[k]]); g.adjRev = Uint8Array.from([1]);
  const r = startArcForHeading(g, 50, 0, 270);
  assert.equal(r.to, 0);
  assert.equal(startArcForHeading(g, 50, 0, 90), null);
});

test('routeReachability: una zona sin salida (Volkhov, ETS2) y una sin entrada (Durango, ATS)', () => {
  const { routeReachability } = require('./pure.js');
  // 0, 1 y 2 de doble mano (la componente fuerte mayor); 2 -> 3 de una mano
  // y 3-4 de doble mano: se entra y no se sale. 5 -> 0 de una mano: se sale
  // y no se entra.
  const nodos = [[0, 0], [100, 0], [200, 0], [300, 0], [400, 0], [-100, 0]];
  const { g } = grafoDePrueba(nodos, [
    { a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3, uno: true }, { a: 3, b: 4 }, { a: 5, b: 0, uno: true },
  ]);
  const r = routeReachability(g);
  assert.deepEqual([...r.inMain], [1, 1, 1, 0, 0, 0]);
  assert.deepEqual([...r.reachFromMain], [1, 1, 1, 1, 1, 0]); // a 5 no se llega
  assert.deepEqual([...r.reachesMain], [1, 1, 1, 0, 0, 1]); // de 3 y 4 no se sale
  assert.equal(routeReachability(g), r); // una vez por grafo
});

test('slowNodes: los nodos de una calle o un prefab, para terminar la ruta en una parada y no en la autopista', () => {
  const { slowNodes, STOP_SLOW_KMH } = require('./pure.js');
  // Autopista 0-1-2 a 90 km/h; del 1 sale la entrada a una estacion (1-3, 40
  // km/h). El 0 y el 2 son solo de autopista; el 1 y el 3, no.
  const nodos = [[0, 0], [500, 0], [1000, 0], [520, 30]];
  const aristas = [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 1, b: 3 }];
  const { g } = grafoDePrueba(nodos, aristas);
  g.edgeM = Float32Array.from([500, 500, 36]);
  g.edgeS = Uint16Array.from([20, 20, 3]); // 90, 90 y ~43 km/h
  assert.deepEqual([...slowNodes(g)], [0, 1, 0, 1]);
  assert.equal(slowNodes(g), slowNodes(g)); // una vez por grafo
  // Con otro tope se arma de nuevo
  assert.deepEqual([...slowNodes(g, 95)], [1, 1, 1, 1]);
  assert.ok(STOP_SLOW_KMH > 60 && STOP_SLOW_KMH < 90);
});

test('stopEndNodes: los nodos lentos casi igual de cerca de una parada, para entrar por la mano que queda a mano (turn report #6, 26-10)', () => {
  const { stopEndNodes, STOP_SLOW_TIE_M } = require('./pure.js');
  // El icono de un area de descanso entre las dos calzadas (en 0,0): el area
  // de la otra mano a 23 m (nodo 0, el elegido), la suya a 48 (1), otra calle
  // a 70 (2, mas de 40 m mas lejos), la autopista a 10 (3, rapido) y un nodo
  // de otra componente a 30 (4)
  const g = { n: 5, nodes: Float32Array.from([0, -23, 0, 48, 70, 0, 0, 10, 30, 0]), componentId: Int32Array.from([0, 0, 0, 0, 1]) };
  const lentos = Uint8Array.from([1, 1, 1, 0, 1]);
  assert.deepEqual(stopEndNodes(g, 0, 0, 0, lentos), [0, 1]);
  assert.deepEqual(stopEndNodes(g, 0, 0, 0, lentos, 50), [0, 1, 2]);
  // los que no pasa nodeOk (DLC apagado) no cuentan
  assert.deepEqual(stopEndNodes(g, 0, 0, 0, lentos, STOP_SLOW_TIE_M, Uint8Array.from([1, 0, 1, 1, 1])), [0]);
});

test('ruteo a una parada cuyo nodo mas cercano no se alcanza: entra por el lado que queda a mano (Roextended, 29-12)', () => {
  const H = require('../../tools/check_avisos.js').harness();
  // La parada esta en 0,0. El nodo mas cercano (0, a 5 m) es el brazo de una
  // calle oculta: se sale, no se llega. Le siguen el de la otra mano (1, a
  // 20 m), al que se llega con una vuelta de 20 km, y el de esta (2, a 45).
  const nodos = [[0, 5], [0, 20], [0, -45], [-500, -45], [10000, -45]];
  const aristas = [[0, 1, 15, 2], [3, 2, 500, 0], [2, 4, 10000, 2], [4, 1, 10000, 2], [1, 3, 600, 2]];
  // relleno: una calle larga para que la componente sea de las reales (300)
  for (let i = 0; i < 400; i++) { nodos.push([-600 - i * 100, -45]); aristas.push([i ? nodos.length - 2 : 3, nodos.length - 1, 100, 0]); }
  const n = nodos.length, ne = aristas.length;
  const g = H.mod.buildRouteGraph({ n, ne, nodes: Float32Array.from(nodos.flat()),
    edgeA: Uint32Array.from(aristas, e => e[0]), edgeB: Uint32Array.from(aristas, e => e[1]),
    edgeM: Float32Array.from(aristas, e => e[2]), edgeS: Uint16Array.from(aristas, e => Math.max(1, Math.round(e[2] / 10))),
    edgeF: Uint8Array.from(aristas, e => e[3]), midOff: new Uint32Array(ne + 1), midXY: new Float32Array(0) });
  H.mod.set(g, null, []);
  const ruta = H.mod.findRouteWith([-5000, -45], [0, 0], null, null, null, null, { entrar: true });
  const ids = ruta.map(p => p[4]).filter(x => x != null);
  assert.equal(ids[ids.length - 1], 2);
  assert.ok(!ids.includes(4)); // sin la vuelta
  // A la empresa del trabajo, el mas cercano al que se llega, como siempre
  const emp = H.mod.findRouteWith([-5000, -45], [0, 0], null, null, null, null, { entrar: true, empresa: true });
  assert.equal(emp[emp.length - 1][4], 1);
});

test('yardNodes: a la empresa del trabajo no se llega por un nodo de la autopista, aunque sus tramos de prefab sean lentos', () => {
  const { slowNodes, yardNodes } = require('./pure.js');
  // Como Rail Export de Casper (22-10): calzada de un sentido 0 -> 1 a 90
  // km/h, un prefab de la autopista 1 -> 2 (8 m, 40 km/h, como todo prefab
  // del grafo) y sigue 2 -> 3 a 90. Del otro lado, una calle 4 - 5 a 60 y
  // el patio 5 - 6 a 40. Para slowNodes el 1 es lento (sale por el prefab);
  // para yardNodes no: le llega la autopista.
  const nodos = [[0, 0], [500, 0], [508, 0], [1000, 0], [300, 200], [500, 200], [550, 120]];
  const aristas = [
    { a: 0, b: 1, uno: true }, { a: 1, b: 2, uno: true }, { a: 2, b: 3, uno: true },
    { a: 4, b: 5 }, { a: 5, b: 6 },
  ];
  const { g } = grafoDePrueba(nodos, aristas);
  g.edgeM = Float32Array.from([500, 8, 492, 200, 94]);
  g.edgeS = Uint16Array.from([20, 1, 20, 12, 8]); // 90, ~29, ~89, 60 y ~42 km/h
  assert.deepEqual([...slowNodes(g)], [0, 1, 0, 0, 1, 1, 1]);
  assert.deepEqual([...yardNodes(g)], [0, 0, 0, 0, 1, 1, 1]);
  assert.equal(yardNodes(g), yardNodes(g)); // una vez por grafo
  assert.deepEqual([...yardNodes(g, 95)], [1, 1, 1, 1, 1, 1, 1]);
});

test('yardNodes y slowNodes se rehacen cuando llegan las decimas despues del grafo (reportes #44 y #45, Casper)', () => {
  const { slowNodes, yardNodes } = require('./pure.js');
  // Calle 0 - 1 de 100 m en 4 s enteros (90 km/h): sin decimas es rapida. Con
  // ellas (+1,5 s, ~65 km/h) es lenta. La primera ruta se calcula antes de que
  // lleguen (la app las pide despues del grafo) y quedaba guardada sin ellas.
  const { g } = grafoDePrueba([[0, 0], [100, 0]], [{ a: 0, b: 1 }]);
  g.edgeM = Float32Array.from([100]);
  g.edgeS = Uint16Array.from([4]);
  assert.deepEqual([...yardNodes(g)], [0, 0]);
  assert.deepEqual([...slowNodes(g)], [0, 0]);
  g.edgeT = Uint8Array.from([15]);
  assert.deepEqual([...yardNodes(g)], [1, 1]);
  assert.deepEqual([...slowNodes(g)], [1, 1]);
  assert.equal(yardNodes(g), yardNodes(g)); // con las mismas decimas, una vez
});

test('waypointArcs y findArcRoute con endArcs: un waypoint sobre la autovia pasa por su calzada, no por el nodo mas cercano', () => {
  const { waypointArcs, findArcRoute, waypointPassesBy, WAYPOINT_ARC_M } = require('./pure.js');
  // Autovia de dos calzadas de una mano, 20 m entre si: la de ida (0 -> 1 ->
  // 2, al este, z = 0) y la de vuelta (3 -> 4 -> 5, al oeste, z = -20), con
  // un retorno en cada punta (2 -> 3, 5 -> 0). El nodo 4 (vuelta) queda a 10
  // m del waypoint y el 1 (ida) a 60: con el nodo mas cercano, la ruta hasta
  // el waypoint iba hasta la punta, daba la vuelta y volvia por la otra.
  const nodos = [[0, 0], [550, 0], [1000, 0], [1000, -20], [490, -20], [0, -20], [600, 40]];
  const aristas = [
    { a: 0, b: 1, uno: true }, { a: 1, b: 2, uno: true }, { a: 2, b: 3, uno: true },
    { a: 3, b: 4, uno: true }, { a: 4, b: 5, uno: true }, { a: 5, b: 0, uno: true },
  ];
  const { g, opts } = grafoDePrueba(nodos, aristas);
  g.edgeF = Uint8Array.from(aristas.map(() => 2));
  g.edgeM = Float32Array.from(aristas.map(e => Math.hypot(nodos[e.a][0] - nodos[e.b][0], nodos[e.a][1] - nodos[e.b][1])));
  g.edgeS = Uint16Array.from([...g.edgeM].map(m => Math.round(m / 25)));
  const wp = [490, -3]; // sobre la calzada de ida, a 3 m
  const arcos = waypointArcs(g, wp[0], wp[1]);
  // La de ida, y la contraria a los dos lados del nodo 4 (de una mano, para
  // el otro lado y a la misma velocidad)
  assert.deepEqual(arcos.map(c => g.adjEdge[c.arc]).sort(), [0, 3, 4]);
  const ida = arcos.find(c => g.adjEdge[c.arc] === 0);
  assert.ok(Math.abs(ida.f - 490 / 550) < 1e-6 && ida.dist < 3.01);
  // Desde 0 por la de ida: termina en el punto del waypoint sobre ella
  const ruta = findArcRoute(g, 0, -1, { ...opts(1), endArcs: new Map(arcos.map(c => [c.arc, c.f])) });
  assert.deepEqual([...ruta], [0, 1]);
  assert.equal(g.adjEdge[ruta.endArc], 0);
  assert.ok(Math.abs(ruta.cost - 490) < 1e-6);
  // Lejos de toda calle (un estacionamiento), ninguno: va al nodo mas cercano
  assert.deepEqual(waypointArcs(g, 600, 40 + WAYPOINT_ARC_M + 30), []);
  // Sin endArcs, nada cambia: hasta el nodo, y el costo
  const normal = findArcRoute(g, 0, 2, opts(2));
  assert.deepEqual([...normal], [0, 1, 2]);
  assert.equal(normal.endArc, null);
  assert.ok(Math.abs(normal.cost - 1000) < 1e-6);
  // Solo el puesto tocando el mapa pasa por la calle; una parada, una empresa o el lider del convoy, no
  assert.equal(waypointPassesBy({ pos: wp, label: null }), true);
  assert.equal(waypointPassesBy({ pos: wp, label: 'Gas station (I-80)', kind: 'g' }), false);
  assert.equal(waypointPassesBy({ pos: wp, label: 'Coastline Mining (Salt Lake City)' }), false);
  assert.equal(waypointPassesBy(null), false);
});

test('ruteo: arrancando en el tramo del camion no se da la vuelta en el primer nodo', () => {
  // El camion va de a hacia s (al este) y el destino z esta atras, pasando b.
  // Sin el arco de llegada, desde s la ruta volvia derecho a a.
  const nodos = [[0, 0], [100, 0], [-100, 0], [200, 0], [300, 30], [300, -30]];
  const [a, s, z, t, v, w] = nodos.keys();
  const { g, opts } = grafoDePrueba(nodos, [
    { a, b: s }, { a, b: z }, { a: s, b: t }, { a: t, b: v, uno: true }, { a: v, b: w, uno: true }, { a: w, b: t, uno: true },
  ]);
  assert.deepEqual(findArcRoute(g, s, z, opts(z)), [s, a, z]);
  const llegada = [...g.adjTo.keys()].find(k => routeArcDirections(g).from[k] === a && g.adjTo[k] === s);
  assert.deepEqual(findArcRoute(g, s, z, { ...opts(z), startArc: llegada }), [s, t, v, w, t, s, a, z]);
  // Calle sin salida adelante: se puede volver
  const g2 = grafoDePrueba([[0, 0], [100, 0], [-100, 0]], [{ a: 0, b: 1 }, { a: 0, b: 2 }]);
  const k2 = [...g2.g.adjTo.keys()].find(k => routeArcDirections(g2.g).from[k] === 0 && g2.g.adjTo[k] === 1);
  assert.deepEqual(findArcRoute(g2.g, 1, 2, { ...g2.opts(2), startArc: k2 }), [1, 0, 2]);
});

test('detectRoundabout: una manzana de una mano con las esquinas redondeadas no es rotonda (Texas, 15-10)', () => {
  const { detectRoundabout, longestStraightFrac, RING_MAX_STRAIGHT } = require('./pure.js');
  // manzana de 100 m, calles de una mano en sentido antihorario y esquinas
  // con curvas de giro de radio 15: pasa por redonda (1,29) pero tiene lados
  // rectos de 70 m (el 19 % de la vuelta)
  const nodos = [], aristas = [], lineas = new Map();
  const esquinas = [[35, -35, -Math.PI / 2], [35, 35, 0], [-35, 35, Math.PI / 2], [-35, -35, Math.PI]];
  for (const [cx, cy, a0] of esquinas) nodos.push([cx + 15 * Math.cos(a0), cy + 15 * Math.sin(a0)], [cx + 15 * Math.cos(a0 + Math.PI / 2), cy + 15 * Math.sin(a0 + Math.PI / 2)]);
  for (let k = 0; k < 8; k++) aristas.push([k, (k + 1) % 8, false]);
  // la curva de cada esquina (de 2c a 2c+1), con un vertice cada 10 grados
  esquinas.forEach(([cx, cy, a0], c) => lineas.set(`${2 * c},${2 * c + 1}`, Array.from({ length: 10 }, (_, t) => [cx + 15 * Math.cos(a0 + t * Math.PI / 18), cy + 15 * Math.sin(a0 + t * Math.PI / 18)])));
  const sur = conCalle(nodos, aristas, 0, 0, -300); conCalle(nodos, aristas, 2, 300, 0); const norte = conCalle(nodos, aristas, 4, 0, 300);
  const g = grafoChico(nodos, aristas);
  const edgeLine = (a, b) => lineas.get(`${a},${b}`) || null;
  const ctx = { ...rutaPor(nodos, [sur, 0, 1, 2, 3, 4, norte]), i: 1, iEnd: 1, ...g, edgeLine, bearingBetween: planarBearing };
  assert.equal(detectRoundabout(ctx), null);
  // una rotonda de verdad dobla parejo
  const circulo = Array.from({ length: 60 }, (_, k) => [30 * Math.cos(k * Math.PI / 30), 30 * Math.sin(k * Math.PI / 30)]);
  assert.ok(longestStraightFrac(circulo) < RING_MAX_STRAIGHT);
});

test('detectRoundabout: un cruce con curvas que pasan por el medio no es una rotonda compacta', () => {
  const { detectRoundabout, compactIslandM } = require('./pure.js');
  // el mismo armado que la rotonda compacta, con las curvas por un anillo de
  // radio r: con 12 m hay isla, con 1,5 m es un cruce de curvas "cuadradas"
  const armar = (r) => {
    const nodos = [[0, -25], [25, 0], [0, 25], [-25, 0]];
    const arco = (desde, hasta) => {
      const a0 = Math.atan2(nodos[desde][1], nodos[desde][0]);
      let a1 = Math.atan2(nodos[hasta][1], nodos[hasta][0]);
      while (a1 <= a0) a1 += 2 * Math.PI;
      const line = [nodos[desde]];
      for (let a = a0; a <= a1 + 1e-9; a += Math.PI / 12) line.push([r * Math.cos(a), r * Math.sin(a)]);
      line.push(nodos[hasta]);
      return line;
    };
    const largo = (l) => l.slice(1).reduce((s2, p, k) => s2 + Math.hypot(p[0] - l[k][0], p[1] - l[k][1]), 0);
    const adjacency = new Map(), lineas = new Map();
    for (let a = 0; a < 4; a++) for (let b = 3; b >= 0; b--) if (a !== b) {
      const l = arco(a, b); lineas.set(`${a},${b}`, l);
      if (!adjacency.has(a)) adjacency.set(a, []);
      adjacency.get(a).push([b, largo(l)]);
    }
    const calle = (desde, dx, dy) => { const k = nodos.length; nodos.push([nodos[desde][0] + dx, nodos[desde][1] + dy]);
      adjacency.get(desde).push([k, 300]); adjacency.set(k, [[desde, 300]]); return k; };
    const sur = calle(0, 0, -300); calle(1, 300, 0); const norte = calle(2, 0, 300); calle(3, -300, 0);
    const nodeAt = (k) => nodos[k];
    const edgeLine = (a, b) => lineas.get(`${a},${b}`) || [nodos[a], nodos[b]];
    return { ctx: { ...rutaPor(nodos, [sur, 0, 2, norte]), i: 1, iEnd: 2, adjacency, nodeAt, edgeLine, bearingBetween: planarBearing }, nodeAt, edgeLine };
  };
  const conIsla = armar(12), cruce = armar(1.5);
  assert.ok(Math.abs(compactIslandM(0, [1, 2, 3], conIsla.nodeAt, conIsla.edgeLine) - 12) < 0.5);
  assert.equal(detectRoundabout(conIsla.ctx).exit, 2);
  assert.ok(compactIslandM(0, [1, 2, 3], cruce.nodeAt, cruce.edgeLine) < 2);
  assert.equal(detectRoundabout(cruce.ctx), null);
});

test('voz: una frase nueva no corta la que suena, salvo un aviso en el punto a uno anticipado', () => {
  const { voiceQueueAction, voiceQueuePick } = require('./pure.js');
  assert.equal(voiceQueueAction(null, 'soon_turn_right'), 'play');
  // "turn left" y 0,75 s despues "soon turn right" (ProMods, 15-10): espera
  assert.equal(voiceQueueAction('turn_left', 'soon_turn_right'), 'queue');
  assert.equal(voiceQueueAction('turn_left', 'keep_right'), 'queue');
  assert.equal(voiceQueueAction('turn_left', 'arrive_dest'), 'queue');
  // el giro ya esta encima: corta al anticipado o a un aviso del camion
  assert.equal(voiceQueueAction('soon_turn_left', 'roundabout_2'), 'play');
  assert.equal(voiceQueueAction('fuel_low', 'turn_right'), 'play');
  assert.equal(voiceQueueAction('soon_turn_left', 'take_ferry'), 'play');
  assert.equal(voiceQueueAction('rest_soon', 'take_train'), 'play');
  assert.equal(voiceQueueAction('take_ferry', 'soon_turn_left'), 'queue');
  assert.equal(voiceQueueAction('soon_turn_left', 'soon_take_ferry'), 'queue');
  // en espera queda una: la urgente le gana a la anticipada; si no, la ultima
  assert.equal(voiceQueuePick(null, 'soon_keep_left'), 'soon_keep_left');
  assert.equal(voiceQueuePick('turn_left', 'soon_turn_right'), 'turn_left');
  assert.equal(voiceQueuePick('soon_turn_right', 'turn_right'), 'turn_right');
  assert.equal(voiceQueuePick('take_train', 'soon_turn_right'), 'take_train');
  assert.equal(voiceQueuePick('soon_turn_right', 'soon_keep_left'), 'soon_keep_left');
});

test('decodeTimesBin: las decimas de cada arista, solo si el archivo es de este grafo', () => {
  const { decodeTimesBin } = require('./pure.js');
  const armar = (version, n, ne, decimas) => {
    const buf = new ArrayBuffer(16 + ((decimas.length + 3) & ~3));
    const dv = new DataView(buf);
    dv.setUint32(0, 0x54445453, false); dv.setUint32(4, version, true); dv.setUint32(8, n, true); dv.setUint32(12, ne, true);
    new Int8Array(buf, 16, decimas.length).set(decimas);
    return buf;
  };
  const t = decodeTimesBin(armar(1, 3, 5, [-3, 1, 1, 5, 0]), 3, 5);
  assert.deepEqual([...t], [-3, 1, 1, 5, 0]);
  // segundos exactos: los del grafo mas las decimas (6 - 0.3 = 5.7)
  assert.ok(Math.abs(6 + t[0] / 10 - 5.7) < 1e-9);
  assert.equal(decodeTimesBin(armar(1, 3, 4, [0, 0, 0, 0]), 3, 5), null); // otro grafo
  assert.equal(decodeTimesBin(armar(2, 3, 5, [0, 0, 0, 0, 0]), 3, 5), null); // otra version
  assert.equal(decodeTimesBin(null, 3, 5), null);
});

test('rotondas: el sentido de giro, para que la flecha del aviso gire para el mismo lado', () => {
  const { detectRoundabout, ringCcw, sweepCcw, turnInstructionText } = require('./pure.js');
  // anillo de radio 30 y 8 nodos, como el primer test de rotondas; en un
  // sentido (antihorario, mano derecha) y en el otro (mano izquierda)
  const armar = (antihorario) => {
    const nodos = [], aristas = [];
    for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + (antihorario ? 1 : -1) * k * Math.PI / 4; nodos.push([30 * Math.cos(a), 30 * Math.sin(a)]); }
    for (let k = 0; k < 8; k++) aristas.push([k, (k + 1) % 8, false]);
    const sur = conCalle(nodos, aristas, 0, 0, -300);
    const sale = conCalle(nodos, aristas, 4, 0, 300);
    const g = grafoChico(nodos, aristas);
    return detectRoundabout({ ...rutaPor(nodos, [sur, 0, 1, 2, 3, 4, sale]), i: 1, iEnd: 1, ...g, bearingBetween: planarBearing });
  };
  assert.equal(armar(true).ccw, true);
  assert.equal(armar(false).ccw, false);
  // una curva que da la vuelta alrededor de un centro, para cada lado
  const arco = (sentido) => Array.from({ length: 10 }, (_, k) => [12 * Math.cos(sentido * k * Math.PI / 12), 12 * Math.sin(sentido * k * Math.PI / 12)]);
  assert.equal(sweepCcw(arco(1), [0, 0], planarBearing), true);
  assert.equal(sweepCcw(arco(-1), [0, 0], planarBearing), false);
  assert.equal(ringCcw(null, planarBearing), null);
  // la flecha: antihoraria si se sabe que lo es; si no, la de antes
  const o = { t: (k) => ({ navOrdinals: 'first,second', navRoundaboutIn: 'Roundabout in {d}: take the {n} exit' }[k]), imperial: false, lang: 'en' };
  const texto = (ccw) => turnInstructionText({ kind: 'roundabout', direction: 'left', exit: 2, meters: 300, sign: null, ccw }, o);
  assert.ok(texto(true).startsWith('↺ '));
  assert.ok(texto(false).startsWith('↻ '));
  assert.ok(texto(undefined).startsWith('↻ '));
});

test('createTurnLog: los ultimos avisos, cada uno una vez, el mas nuevo primero (Discord, 17-10)', () => {
  const { createTurnLog, TURN_LOG_MAX } = require('./pure.js');
  const log = createTurnLog();
  const giro = (x, dir = 'right', kind = 'turn') => ({ kind, direction: dir, node: [x + 0.4, -45600.6], distanceMeters: 300 });
  let llamadas = 0;
  const datos = (x) => () => { llamadas++; return { t: 1000 + x, truck: [x - 50.2, -45700.7], text: `Turn right in ${x} ft` }; };
  assert.equal(log.push(giro(1), datos(1)), true);
  // el mismo aviso en el dato siguiente (con otra distancia): no se repite
  // ni se arma el texto de nuevo
  assert.equal(log.push({ ...giro(1), distanceMeters: 120 }, datos(1)), false);
  assert.equal(llamadas, 1);
  // sin aviso (derecho): nada
  assert.equal(log.push(null, datos(2)), false);
  log.push(giro(2, 'left', 'fork'), datos(2));
  const l = log.list();
  assert.equal(l.length, 2);
  assert.deepEqual(l[0], { id: 'fork|left|2,-45601', t: 1002, kind: 'fork', direction: 'left', exit: null,
    node: [2, -45601], truck: [-48, -45701], text: 'Turn right in 2 ft', km: null });
  assert.equal(l[1].kind, 'turn');
  // el mismo cruce despues de un "derecho" en el medio tampoco se repite
  assert.equal(log.push(giro(1), datos(1)), false);
  // no crece mas que el tope
  for (let k = 10; k < 40; k++) log.push(giro(k * 100), datos(k));
  assert.equal(log.list().length, TURN_LOG_MAX);
  assert.equal(log.list()[0].node[0], 3900);
  // list devuelve una copia
  log.list().length = 0;
  assert.equal(log.list().length, TURN_LOG_MAX);
});

test('turnReportText: mapa, versiones, el camion y los avisos, para pegar en Discord', () => {
  const { turnReportText, createTurnLog, TURN_LOG_MAX } = require('./pure.js');
  const hora = (ms) => `h${ms}`;
  const items = [
    { t: 20, kind: 'roundabout', direction: 'right', exit: 2, node: [10, 20], truck: [5, 6], text: '' },
    { t: 10, kind: 'turn', direction: 'right', exit: null, node: [-63500, -45600], truck: [-63800, -45900], text: 'Turn right in 0.2 mi onto OR-22' },
  ];
  const txt = turnReportText({ game: 'ats', map: 'ats_c2c', web: '20261017f', client: '1.5.32', truck: [-63577.4, -45687.6],
    heading: 311.6, now: 30, items, formatTime: hora });
  const lineas = txt.split('\n');
  assert.equal(lineas[0], '```');
  assert.equal(lineas[lineas.length - 1], '```');
  assert.equal(lineas[2], 'Map: ats_c2c (game ats), web 20261017f, client 1.5.32');
  assert.equal(lineas[3], 'Truck now: x -63577, z -45688, heading 312 (h30)');
  assert.equal(lineas[5], '1. h20 roundabout exit 2 at 10, 20, truck at 5, 6');
  assert.equal(lineas[6], '2. h10 turn right at -63500, -45600, truck at -63800, -45900 "Turn right in 0.2 mi onto OR-22"');
  // sin posicion ni avisos todavia
  const vacio = turnReportText({ game: null, map: 'ats', web: 'x', client: null, truck: null, now: 1, items: [], formatTime: hora });
  assert.ok(vacio.includes('Truck now: no position (h1)'));
  assert.ok(vacio.includes('No turn warnings shown yet'));
  assert.ok(vacio.includes('client ?'));
  // diez avisos largos entran en un mensaje de Discord (2000 caracteres)
  const log = createTurnLog();
  for (let k = 0; k < TURN_LOG_MAX + 5; k++) {
    log.push({ kind: 'fork', direction: 'left', node: [-123456 - k, -98765] },
      () => ({ t: 1792000000000, truck: [-123456, -98765], text: 'Keep left in 1.5 mi onto I-5 N toward Portland' }));
  }
  const largo = turnReportText({ game: 'ats', map: 'ats_c2c_promods', web: '20261017f', client: '1.5.32', truck: [-123456, -98765],
    heading: 359, now: 1792000000000, items: log.list(), formatTime: () => '23:59' });
  assert.ok(largo.length < 2000, `${largo.length} caracteres`);
  // con lo que falta por la app y por el GPS del juego
  const conKm = turnReportText({ game: 'ats', map: 'ats', web: 'x', client: '1.5.32', truck: [1, 2], now: 1, items: [],
    formatTime: hora, routeKm: { app: 178.94, game: 164.2 } });
  assert.equal(conKm.split('\n')[4], 'Route left: app 178.9 km, game GPS 164.2 km');
  assert.ok(turnReportText({ game: 'ats', map: 'ats', web: 'x', client: null, truck: null, now: 1, items: [], formatTime: hora,
    routeKm: { app: 12, game: null } }).includes('Route left: app 12.0 km, game GPS ?'));
  assert.ok(!vacio.includes('Route left'));
  // la velocidad y el limite del juego, despues del camion (reporte #36)
  const conVel = turnReportText({ game: 'ets2', map: 'ets2_tmp', web: 'x', client: '1.5.38', truck: [1, 2], now: 1, items: [],
    formatTime: hora, speed: { kmh: 47.6, limitKmh: 0 } });
  assert.equal(conVel.split('\n')[4], 'Speed: 48 km/h, game speed limit none');
  assert.ok(!vacio.includes('Speed:'));
  // diez avisos largos con la velocidad siguen entrando en Discord
  const largoVel = turnReportText({ game: 'ats', map: 'ats_c2c_promods', web: '20261017f', client: '1.5.32', truck: [-123456, -98765],
    heading: 359, now: 1792000000000, items: log.list(), formatTime: () => '23:59', speed: { kmh: 104.4, limitKmh: 104.6 } });
  assert.ok(largoVel.includes('Speed: 104 km/h, game speed limit 105 km/h'));
  assert.ok(largoVel.length < 2000, `${largoVel.length} caracteres`);
});

test('createTurnLog: cada aviso con lo que faltaba por la app y por el GPS del juego (reporte #39, 11-11)', () => {
  const { createTurnLog } = require('./pure.js');
  const log = createTurnLog();
  const giro = (x) => ({ kind: 'fork', direction: 'left', node: [x, 17000] });
  log.push(giro(1), () => ({ t: 1, truck: [0, 0], text: 'Keep left', km: { app: 1097.94, game: 1150.26 } }));
  log.push(giro(2), () => ({ t: 2, truck: [0, 0], text: 'Keep left', km: { app: 12.04, game: null } }));
  log.push(giro(3), () => ({ t: 3, truck: [0, 0], text: 'Keep left', km: { app: null, game: NaN } }));
  log.push(giro(4), () => ({ t: 4, truck: [0, 0], text: 'Keep left' }));
  const l = log.list();
  assert.equal(l[0].km, null); // sin km (como antes)
  assert.equal(l[1].km, null); // ninguno de los dos se sabe
  assert.deepEqual(l[2].km, { app: 12, game: null });
  assert.deepEqual(l[3].km, { app: 1097.9, game: 1150.3 });
});

test('createRouteChangeLog: los ultimos recalculos con su motivo, juntando los seguidos por lo mismo (reporte #39)', () => {
  const { createRouteChangeLog, ROUTE_CHANGES_MAX, ROUTE_CHANGE_MERGE_MS } = require('./pure.js');
  const log = createRouteChangeLog();
  const MIN = 60000;
  assert.equal(log.push({ t: 0, reason: 'new', truck: [-101478.4, 17607.6], before: null, after: 1128.64, game: 1128.6 }), true);
  assert.deepEqual(log.list()[0], { t: 0, reason: 'new', truck: [-101478, 17608], before: null, after: 1128.6, game: 1128.6,
    pick: null, fastest: null, complete: true, count: 1, tLast: 0 });
  // cambiada para seguir al GPS del juego: con lo que media la mas rapida
  log.push({ t: MIN, reason: 'game_check', truck: [1, 2], before: 1120.2, after: 1150.14, game: 1150.3, pick: 'game', fastest: 1120.04 });
  assert.equal(log.list()[0].pick, 'game');
  assert.equal(log.list()[0].fastest, 1120);
  // fastest sin pick no va; un pick que no se conoce tampoco
  log.push({ t: 2 * MIN, reason: 'destination', before: 5, after: 6, game: 7, pick: 'otra', fastest: 9 });
  assert.equal(log.list()[0].pick, null);
  assert.equal(log.list()[0].fastest, null);
  assert.equal(log.list()[0].truck, null);
  // lejos de toda calle se recalcula cada 200 m: seguidos y por lo mismo se juntan,
  // con el antes del primero y el despues del ultimo
  log.push({ t: 3 * MIN, reason: 'off_route', truck: [10, 20], before: 300, after: 301, game: 290 });
  assert.equal(log.push({ t: 4 * MIN, reason: 'off_route', truck: [30, 40], before: 301, after: 302.5, game: 289, complete: false }), false);
  log.push({ t: 4 * MIN + ROUTE_CHANGE_MERGE_MS, reason: 'off_route', truck: [50, 60], before: 302.5, after: 303, game: 288 });
  let l = log.list();
  assert.equal(l.length, 4);
  assert.deepEqual(l[0], { t: 3 * MIN, reason: 'off_route', truck: [10, 20], before: 300, after: 303, game: 288,
    pick: null, fastest: null, complete: true, count: 3, tLast: 4 * MIN + ROUTE_CHANGE_MERGE_MS });
  // pasado el tiempo, otro motivo o otra eleccion, uno nuevo
  log.push({ t: 6 * MIN + ROUTE_CHANGE_MERGE_MS + 1, reason: 'off_route', before: 1, after: 2, game: 3 });
  log.push({ t: 7 * MIN + ROUTE_CHANGE_MERGE_MS, reason: 'off_route', before: 1, after: 2, game: 3, pick: 'game', fastest: 1 });
  log.push({ t: 7 * MIN + ROUTE_CHANGE_MERGE_MS, reason: 'other_branch', before: 1, after: 2, game: 3 });
  l = log.list();
  assert.equal(l.length, ROUTE_CHANGES_MAX);
  assert.deepEqual(l.map(c => [c.reason, c.count]), [['other_branch', 1], ['off_route', 1], ['off_route', 1], ['off_route', 3], ['destination', 1]]);
  // un motivo que no se conoce es un recalculo a secas
  log.push({ t: 8 * MIN + ROUTE_CHANGE_MERGE_MS, reason: 'cualquiera', before: 1, after: 2, game: 3 });
  assert.equal(log.list()[0].reason, 'refresh');
  // list devuelve copias
  log.list()[0].count = 99;
  assert.equal(log.list()[0].count, 1);
  // las elecciones que se conocen, y nada del prototipo
  const picks = createRouteChangeLog();
  for (const pick of ['game_ferry', 'game_ferry_more', 'toString']) picks.push({ t: 0, reason: 'refresh', pick, fastest: 1 });
  assert.deepEqual(picks.list().map(c => c.pick), [null, 'game_ferry_more', 'game_ferry']);
});

test('routeChangeReason: por que se recalculo la ruta (reporte #39)', () => {
  const { routeChangeReason } = require('./pure.js');
  const base = { prevKey: 'dest:a@b|1,2', prevTarget: 'dest:a@b', key: 'dest:a@b|1,2', target: 'dest:a@b', forced: null, offRoute: false, far: false, recheck: false };
  assert.equal(routeChangeReason({ ...base, offRoute: true, far: true }), 'off_route');
  assert.equal(routeChangeReason({ ...base, offRoute: true }), 'other_branch');
  assert.equal(routeChangeReason({ ...base, recheck: true }), 'game_check');
  assert.equal(routeChangeReason({ ...base, prevKey: null, prevTarget: null }), 'new');
  assert.equal(routeChangeReason({ ...base, key: 'dest:c@d|3,4', target: 'dest:c@d' }), 'destination');
  assert.equal(routeChangeReason({ ...base, key: 'dest:a@b|9,9;1,2' }), 'waypoints');
  // la misma ruta invalidada: lo que dijo quien la invalido
  assert.equal(routeChangeReason({ ...base, forced: 'road_data' }), 'road_data');
  assert.equal(routeChangeReason({ ...base, forced: 'route_settings' }), 'route_settings');
  assert.equal(routeChangeReason({ ...base, forced: 'cualquiera' }), 'refresh');
  assert.equal(routeChangeReason(base), 'refresh');
  // un cambio de destino le gana al motivo forzado (un salto al tomar el trabajo)
  assert.equal(routeChangeReason({ ...base, key: 'dest:c@d|3,4', target: 'dest:c@d', forced: 'jump' }), 'destination');
});

test('turnReportText: km por aviso y los cambios de ruta; sin ellos, como antes (reporte #39)', () => {
  const { turnReportText, createRouteChangeLog, createTurnLog, TURN_LOG_MAX, ROUTE_CHANGES_MAX } = require('./pure.js');
  const hora = (ms) => `h${ms}`;
  const base = { game: 'ats', map: 'ats', web: '20261111c', client: '1.5.38', truck: [-101478, 17607], heading: 160, now: 100,
    formatTime: hora, routeKm: { app: 1097.9, game: 1128.6 } };
  const viejos = [{ t: 20, kind: 'fork', direction: 'left', exit: null, node: [-101771, 15447], truck: [-101500, 16000], text: 'Keep left onto I-10' }];
  const antes = turnReportText({ ...base, items: viejos });
  // una pestana vieja o la app nativa sin el motor nuevo: sin km ni cambios, igual
  assert.equal(turnReportText({ ...base, items: viejos.map(it => ({ ...it, km: null })), changes: [] }), antes);
  assert.ok(!antes.includes('Route changes'));
  assert.ok(antes.includes('"Keep left onto I-10"\n'));
  // con los km de cuando aparecio el aviso
  const conKm = turnReportText({ ...base, items: [{ ...viejos[0], km: { app: 1101.24, game: 1150 } }] });
  assert.ok(conKm.includes('1. h20 keep left at -101771, 15447, truck at -101500, 16000 "Keep left onto I-10" (left: app 1101.2 km, game 1150.0 km)'), conKm);
  assert.ok(turnReportText({ ...base, items: [{ ...viejos[0], km: { app: 3.5, game: null } }] }).includes('(left: app 3.5 km, game ?)'));
  // los cambios de ruta, el mas nuevo primero, despues de los avisos
  const log = createRouteChangeLog();
  log.push({ t: 10, reason: 'new', truck: [-99000, 18000], before: null, after: 1180.04, game: 1181 });
  log.push({ t: 15, reason: 'off_route', truck: [-100000, 17900], before: 1150, after: 1149, game: 1150 });
  log.push({ t: 16, reason: 'off_route', truck: [-100100, 17900], before: 1149, after: 1148.5, game: 1149 });
  log.push({ t: 30, reason: 'game_check', truck: [-101478.2, 17607], before: 1128.64, after: 1150.1, game: 1150.3, pick: 'game', fastest: 1128.6 });
  log.push({ t: 40, reason: 'road_data', truck: [1, 2], before: 50, after: null, game: 49, complete: false });
  log.push({ t: 50, reason: 'off_route', truck: [1, 2], before: 50, after: 2000, game: 49, pick: 'game_ferry', fastest: 1500 });
  // y por mas ferrys: el GPS del juego cuenta solo lo que va por tierra (reporte #66)
  log.push({ t: 60, reason: 'jump', truck: [13605, 71877], before: null, after: 1609.2, game: 465.2, pick: 'game_ferry_more', fastest: 2862.5 });
  const txt = turnReportText({ ...base, items: viejos, changes: log.list() });
  const lineas = txt.split('\n');
  const i = lineas.indexOf('Route changes, newest first:');
  assert.ok(i > lineas.indexOf('Last turn warnings, newest first:'));
  assert.deepEqual(lineas.slice(i + 1, -1), [
    '1. h60 truck jumped, truck at 13605, 71877: app ? -> 1609.2 km, game 465.2 km, matched the game GPS with more ferries (fastest 2862.5 km)',
    '2. h50 off route, truck at 1, 2: app 50.0 -> 2000.0 km, game 49.0 km, matched the game GPS with fewer ferries (fastest 1500.0 km)',
    '3. h40 road data arrived, truck at 1, 2: app 50.0 -> no route (incomplete), game 49.0 km',
    '4. h30 game GPS check, truck at -101478, 17607: app 1128.6 -> 1150.1 km, game 1150.3 km, matched the game GPS (fastest 1128.6 km)',
    '5. h15 off route (2 times, last h16), truck at -100000, 17900: app 1150.0 -> 1148.5 km, game 1149.0 km',
  ]);
  assert.equal(lineas[lineas.length - 1], '```');
  // los cambios van aunque no haya avisos (sin modo navegacion no se anota ninguno)
  const sinAvisos = turnReportText({ ...base, items: [], changes: log.list() });
  assert.ok(sinAvisos.includes('No turn warnings shown yet') && sinAvisos.includes('Route changes, newest first:'));
  // lo mas largo entra en lo que acepta la API (REPORTE_MAX de reportes.py, 6000), con
  // diez avisos largos y cinco cambios con todo; sin los cambios, en Discord (2000)
  const avisos = createTurnLog();
  for (let k = 0; k < TURN_LOG_MAX; k++) {
    avisos.push({ kind: 'fork', direction: 'left', node: [-123456 - k, -98765] },
      () => ({ t: 1792000000000, truck: [-123456, -98765], text: 'Keep left in 1.5 mi onto I-5 N toward Portland', km: { app: 12345.6, game: 12345.6 } }));
  }
  const cambios = createRouteChangeLog();
  for (let k = 0; k < ROUTE_CHANGES_MAX + 2; k++) {
    cambios.push({ t: k * 1e9, reason: k % 2 ? 'road_data' : 'route_ahead', truck: [-123456, -98765], before: 12345.6, after: 12345.6,
      game: 12345.6, pick: 'game_ferry', fastest: 12345.6 });
    cambios.push({ t: k * 1e9 + 1, reason: k % 2 ? 'road_data' : 'route_ahead', truck: [-123456, -98765], before: 12345.6, after: 12345.6,
      game: 12345.6, pick: 'game_ferry', fastest: 12345.6 });
  }
  const largo = { ...base, map: 'ats_c2c_promods', truck: [-123456, -98765], now: 1792000000000, items: avisos.list(), formatTime: () => '23:59',
    speed: { kmh: 104.4, limitKmh: 104.6 }, routeKm: { app: 12345.6, appLand: 12345.5, game: 12345.6 } };
  const todo = turnReportText({ ...largo, changes: cambios.list() });
  assert.ok(todo.length < 6000, `${todo.length} caracteres`);
  assert.ok(turnReportText(largo).length < 2000, `${turnReportText(largo).length} caracteres`);
});

test('turnReportSpeedLine: el limite en 0 es sin limite, sin velocidad no va', () => {
  const { turnReportSpeedLine } = require('./pure.js');
  assert.equal(turnReportSpeedLine({ kmh: 80, limitKmh: 80 }), 'Speed: 80 km/h, game speed limit 80 km/h');
  assert.equal(turnReportSpeedLine({ kmh: 0, limitKmh: null }), 'Speed: 0 km/h, game speed limit none');
  assert.equal(turnReportSpeedLine({ kmh: null, limitKmh: 50 }), null);
  assert.equal(turnReportSpeedLine(null), null);
});

test('pickRouteLikeGame: casi empatadas, la que coincide con el GPS del juego (I-80 en Salt Lake City, Discord 19-10)', () => {
  const { pickRouteLikeGame, routeGameAgreement, routeAlternatives } = require('./pure.js');
  // La mas rapida por la I-84 (179 km del juego), la I-80 3 s mas lenta (164 km)
  const rutas = [{ km: 179, seconds: 428.4 }, { km: 164, seconds: 431.4 }];
  assert.equal(routeGameAgreement(179, 164), 'differ');
  assert.equal(pickRouteLikeGame(rutas, 164), 1);
  // Si el juego coincide con la nuestra, o no hay dato, la nuestra
  assert.equal(routeGameAgreement(179, 177), 'agree');
  assert.equal(pickRouteLikeGame(rutas, 177), 0);
  assert.equal(pickRouteLikeGame(rutas, null), 0);
  assert.equal(pickRouteLikeGame(rutas, 0), 0);
  // El juego muy lejos de todas: apunta a otra cosa (el remolque, otro destino)
  assert.equal(routeGameAgreement(179, 120), 'unknown');
  assert.equal(pickRouteLikeGame([{ km: 179, seconds: 400 }, { km: 120, seconds: 410 }], 120), 0);
  // Cerca del final no se compara (la escala de ciudad pesa mucho), ni por
  // menos de 5 km: el error de la escala es mas de km que de porcentaje
  assert.equal(pickRouteLikeGame([{ km: 30, seconds: 60 }, { km: 26, seconds: 61 }], 26), 0);
  assert.equal(routeGameAgreement(60, 56), 'agree');
  assert.equal(pickRouteLikeGame([{ km: 60, seconds: 100 }, { km: 56, seconds: 101 }], 56), 0);
  // Una que coincide pero es mucho mas lenta, o que no coincide del todo: no
  assert.equal(pickRouteLikeGame([{ km: 179, seconds: 400 }, { km: 164, seconds: 430 }], 164), 0);
  assert.equal(pickRouteLikeGame([{ km: 179, seconds: 400 }, { km: 170, seconds: 405 }], 164), 0);
  // Entre varias que sirven, la que mas coincide
  assert.equal(pickRouteLikeGame([{ km: 179, seconds: 400 }, { km: 166, seconds: 405 }, { km: 164.5, seconds: 410 }], 164), 2);
  // Alternativas: cada una con las aristas de la anterior encarecidas, acumulado
  const pedidos = [];
  const route = (penal) => { pedidos.push(new Map(penal)); return { edges: [pedidos.length + 10] }; };
  const alts = routeAlternatives({ edges: [1, 2] }, route, (r) => r.edges, { tries: 2, factor: 2 });
  assert.equal(alts.length, 3);
  assert.deepEqual([...pedidos[0]], [[1, 2], [2, 2]]);
  assert.deepEqual([...pedidos[1]], [[1, 2], [2, 2], [11, 2]]);
  assert.equal(routeAlternatives({ edges: [1] }, () => null, (r) => r.edges).length, 1);
  // Cada una recibe las rutas ya encontradas (para dropRouteDetours)
  const previas = [];
  routeAlternatives({ edges: [1] }, (penal, prev) => { previas.push(prev.map(r => r.edges[0])); return { edges: [previas.length + 1] }; }, (r) => r.edges, { tries: 2 });
  assert.deepEqual(previas, [[1], [1, 2]]);
});

test('pickRouteLikeGame: en un viaje largo, otro corredor aunque el largo este a menos de 5 % (reporte #28, Pamplona -> A Coruna)', () => {
  const { pickRouteLikeGame, routeGameAgreement, routeGameMayDiffer } = require('./pure.js');
  // La app por Burgos y Leon, 871,2 km. El juego por la costa, 843,6 km. Los
  // numeros son los de la ruta real: la de 845,2 km sigue por Burgos y entra
  // al destino por otro lado; coincide mejor que la costa, pero no es. La
  // ultima es la costa otra vez (dropRouteDetours, reporte #33).
  const rutas = [
    { km: 871.2, seconds: 2319, shared: 1 },
    { km: 834.7, seconds: 2356, shared: 0.203 },
    { km: 845.2, seconds: 2374, shared: 0.899 },
    { km: 834.7, seconds: 2356, shared: 0.203 },
  ];
  assert.equal(routeGameAgreement(871.2, 843.6), 'near');
  assert.equal(routeGameMayDiffer('near'), true);
  assert.equal(pickRouteLikeGame(rutas, 843.6), 1);
  // Coincide con el juego, pero es la misma con una vuelta distinta: queda la nuestra
  assert.equal(pickRouteLikeGame([rutas[0], rutas[2]], 843.6), 0);
  // Sin saber cuanto comparte, tampoco
  assert.equal(pickRouteLikeGame([rutas[0], { km: 836.9, seconds: 2353 }], 843.6), 0);
  // Otro corredor mucho mas lento, o que no coincide del todo: no
  assert.equal(pickRouteLikeGame([rutas[0], { km: 836.9, seconds: 2500, shared: 0.2 }], 843.6), 0);
  assert.equal(pickRouteLikeGame([rutas[0], { km: 820, seconds: 2353, shared: 0.2 }], 843.6), 0);
  // Hasta 2,5 % o 15 km es el error de la escala: no se busca nada
  assert.equal(routeGameAgreement(860, 843.6), 'agree');
  assert.equal(pickRouteLikeGame([{ km: 860, seconds: 2319, shared: 1 }, { km: 845, seconds: 2353, shared: 0.2 }], 843.6), 0);
  assert.equal(routeGameAgreement(314.9, 300), 'agree');
  assert.equal(routeGameMayDiffer('agree'), false);
  assert.equal(routeGameMayDiffer('unknown'), false);
  // De 5 % para arriba es 'differ' como siempre, y no pide otro corredor
  assert.equal(routeGameAgreement(900, 843.6), 'differ');
  assert.equal(pickRouteLikeGame([{ km: 900, seconds: 2319, shared: 1 }, { km: 845, seconds: 2353, shared: 0.9 }], 843.6), 1);
});

test('routeSharedFrac: que parte de una ruta va por las aristas de otra, en metros', () => {
  const { routeSharedFrac } = require('./pure.js');
  const edgeM = [100, 300, 600];
  assert.equal(routeSharedFrac([0, 1, 2], [0, 1, 2], edgeM), 1);
  assert.equal(routeSharedFrac([1, 2], [0], edgeM), 0);
  assert.equal(routeSharedFrac([0, 1, 2], [1], edgeM), 0.3);
  assert.equal(routeSharedFrac([], [1], edgeM), 1);
});

test('routeFerryLegs: cada cruce en ferry (tramos seguidos marcados), en km del juego', () => {
  const { routeFerryLegs } = require('./pure.js');
  const pts = [[0, 0, 0], [1000, 0, 0], [1000, 3000, 1], [1000, 4000, 1], [2000, 4000, 0], [2000, 5000, 1]];
  assert.deepEqual(routeFerryLegs(pts, 19), [76, 19]);
  assert.deepEqual(routeFerryLegs(pts.slice(0, 5), 19), [76]);
  assert.deepEqual(routeFerryLegs(pts.map(p => [p[0], p[1], 0]), 19), []);
  assert.deepEqual(routeFerryLegs(null, 19), []);
});

test('routeGameFerryShorter: la nuestra va por ferry y la del juego es mucho mas larga (reporte #37, Hamburgo -> Helsinki)', () => {
  const { routeGameFerryShorter, routeGameAgreement } = require('./pure.js');
  // La app por Puttgarden, Suecia y Kapellskar -> Naantali: 1.299,1 km, con
  // 11 y 164 en ferry. El GPS del juego por los balticos: 1.673,9. Con 22 %
  // la comparacion de siempre no busca nada.
  assert.equal(routeGameAgreement(1299.1, 1673.9), 'unknown');
  assert.equal(routeGameFerryShorter(1299.1, [11, 164], 1673.9), true);
  // Sin ferry en la nuestra, nunca
  assert.equal(routeGameFerryShorter(1299.1, [], 1673.9), false);
  assert.equal(routeGameFerryShorter(1299.1, null, 1673.9), false);
  // La diferencia la explica como cuente el juego los ferrys (sus datos dan
  // hasta 60 % mas que nuestra recta, o el triple en uno corto): igual que el
  // juego. Berlin -> Copenhague por Rostock -> Gedser, 22 km en el grafo y 65
  // en los datos del juego.
  assert.equal(routeGameFerryShorter(1000, [200], 1090), false);
  assert.equal(routeGameFerryShorter(1000, [200], 1150), false);
  assert.equal(routeGameFerryShorter(450, [22], 493), false);
  assert.equal(routeGameFerryShorter(1000, [20], 1150), true);
  // Nuestra ruta mas larga que la del juego, o el juego apuntando a otra cosa
  assert.equal(routeGameFerryShorter(1300, [175], 1200), false);
  assert.equal(routeGameFerryShorter(1000, [175], 1700), false);
  assert.equal(routeGameFerryShorter(20, [5], 30), false);
  assert.equal(routeGameFerryShorter(1299.1, [175], null), false);
});

test('routeFerrySearch: encarece los ferrys hasta que la ruta coincide con el juego (reporte #37)', () => {
  const { routeFerrySearch } = require('./pure.js');
  // Lo medido con el grafo de ProMods: hasta x3 por el mar, x4 por Tallin y
  // de x6 por San Petersburgo.
  const mar = { km: 1299.1, ferryS: 1100 }, tallin = { km: 1700.2, ferryS: 300 }, rusia = { km: 2439, ferryS: 0 };
  const probados = [];
  const ruta = (corte1, corte2) => (f) => { probados.push(Math.round(f * 100) / 100); return f < corte1 ? mar : f < corte2 ? tallin : rusia; };
  assert.deepEqual(routeFerrySearch(ruta(4, 6), 1673.9, 1100), { result: tallin, factor: 4 });
  assert.deepEqual(probados, [2, 4]);
  // Si x4 ya da la vuelta por Rusia, parte al medio el tramo de x2 a x4
  probados.length = 0;
  assert.deepEqual(routeFerrySearch(ruta(2.5, 3), 1673.9, 1100), { result: tallin, factor: Math.sqrt(8) });
  assert.deepEqual(probados, [2, 4, 2.83]);
  // A lo sumo dos veces: si la ventana es mas angosta, queda la nuestra
  probados.length = 0;
  assert.equal(routeFerrySearch(ruta(2.1, 2.2), 1673.9, 1100), null);
  assert.deepEqual(probados, [2, 4, 2.83, 2.38]);
  // Siempre por el mar (una isla sin otro camino): queda la nuestra
  probados.length = 0;
  assert.equal(routeFerrySearch(ruta(100, 200), 1673.9, 1100), null);
  assert.deepEqual(probados, [2, 4, 8]);
  // Coincide pero no va menos por ferry: es otra cosa, no se cambia
  assert.equal(routeFerrySearch(() => ({ km: 1680, ferryS: 1100 }), 1673.9, 1100), null);
  // A mas de 4 % del juego, no
  assert.equal(routeFerrySearch(() => ({ km: 1745, ferryS: 300 }), 1673.9, 1100), null);
  assert.deepEqual(routeFerrySearch(() => ({ km: 1720, ferryS: 300 }), 1673.9, 1100).factor, 2);
  // Islandia (reporte #46): por tierra 519,0 medido contra 501,7 del GPS
  // (3,4 %), y por el ferry 388; hasta x2 sigue por el mar
  const islandia = (f) => (f <= 2 ? { km: 388.1, ferryS: 363 } : { km: 519.0, ferryS: 0 });
  assert.equal(routeFerrySearch(islandia, 501.7, 363).factor, 4);
  // Sin ruta, nada
  assert.equal(routeFerrySearch(() => null, 1673.9, 1100), null);
});

test('routeFerryGameMeters: los cruces en ferry o tren, medidos como el resto (reporte #66)', () => {
  const { routeFerryGameMeters, createCityScale } = require('./pure.js');
  const escala = createCityScale([], { outside: 19 });
  // 100 m de tierra, 4 km de ferry, 100 m de tierra, 1 km de tren
  const pts = [[0, 0, 0], [100, 0, 0], [4100, 0, 1], [4200, 0, 0], [5200, 0, 1]];
  assert.equal(routeFerryGameMeters(pts, escala.pathMeters), 5000 * 19);
  assert.equal(escala.pathMeters(pts) - routeFerryGameMeters(pts, escala.pathMeters), 200 * 19);
  assert.equal(routeFerryGameMeters(pts.map(p => [p[0], p[1], 0]), escala.pathMeters), 0);
  // Un punto sin marca (el camion, al principio de la ruta recortada) no es ferry
  assert.equal(routeFerryGameMeters([[0, 0], [100, 0], [200, 0, 0]], escala.pathMeters), 0);
  assert.equal(routeFerryGameMeters(null, escala.pathMeters), 0);
  // El muelle adentro de una caja de ciudad va a 1:3, como en gameKmOf
  const conPuerto = createCityScale([[4000, -50, 300, 100]], { outside: 19, margin: 0 });
  assert.ok(routeFerryGameMeters(pts.slice(0, 3), conPuerto.pathMeters) < 4000 * 19);
});

test('routeGameFerryLonger: el GPS del juego da bastante menos que lo nuestro por tierra (reporte #66, Messina -> Madrid)', () => {
  const { routeGameFerryLonger, routeGameAgreement } = require('./pure.js');
  // La app por tierra, 2.862 km; el juego por el ferry de Palermo a Valencia,
  // 465,2 sin contar el cruce. Con 515 % la comparacion de siempre no busca.
  assert.equal(routeGameAgreement(2856.6, 465.2), 'unknown');
  assert.equal(routeGameFerryLonger(2856.6, 465.2), true);
  // Con el error de escala de siempre, no
  assert.equal(routeGameFerryLonger(480, 465.2), false);
  assert.equal(routeGameFerryLonger(487, 465.2), false);
  assert.equal(routeGameFerryLonger(495, 465.2), true);
  // Cortas: 5 km de diferencia al menos, y el juego con 40 km o mas
  assert.equal(routeGameFerryLonger(54, 50), false);
  assert.equal(routeGameFerryLonger(60, 30), false);
  // El juego mas largo es el otro caso (routeGameFerryShorter)
  assert.equal(routeGameFerryLonger(465.2, 2856.6), false);
  assert.equal(routeGameFerryLonger(2856.6, null), false);
  assert.equal(routeGameFerryLonger(0, 465.2), false);
});

test('routeFerrySearch con ferrys abaratados: el juego va por un ferry que la nuestra no toma (reporte #66)', () => {
  const { routeFerrySearch, ROUTE_GAME_FERRY } = require('./pure.js');
  const baratos = ROUTE_GAME_FERRY.cheaperFactors;
  // Lo medido en el #66 al final: por tierra 2.856,6 km sin ferry (el estrecho,
  // 81 s); con x0,75 o menos por Valencia, 458,5 por tierra.
  const tierra = { km: 2856.6, ferryS: 81 }, valencia = { km: 458.5, ferryS: 6579 };
  const probados = [];
  const ruta = (corte) => (f) => { probados.push(Math.round(f * 1000) / 1000); return f <= corte ? valencia : tierra; };
  assert.deepEqual(routeFerrySearch(ruta(0.75), 465.2, 81, ROUTE_GAME_FERRY, baratos), { result: valencia, factor: 0.5 });
  // Primero el mas barato: si ni asi llega, no hay ruta por ferry que se parezca
  assert.deepEqual(probados, [0.125, 0.5]);
  probados.length = 0;
  assert.equal(routeFerrySearch(ruta(0), 465.2, 81, ROUTE_GAME_FERRY, baratos), null);
  assert.deepEqual(probados, [0.125]);
  // Si recien x0,25 va por Valencia: 0,5 todavia no llega
  probados.length = 0;
  assert.deepEqual(routeFerrySearch(ruta(0.3), 465.2, 81, ROUTE_GAME_FERRY, baratos).factor, 0.25);
  assert.deepEqual(probados, [0.125, 0.5, 0.25]);
  // Con un ferry mas barato pasa de largo (va por otro, mas corto que el
  // juego): parte al medio entre el ultimo que no llego y ese
  const corto = { km: 300, ferryS: 9000 };
  probados.length = 0;
  const tres = (f) => { probados.push(Math.round(f * 1000) / 1000); return f >= 0.5 ? tierra : f >= 0.3 ? valencia : corto; };
  assert.deepEqual(routeFerrySearch(tres, 465.2, 81, ROUTE_GAME_FERRY, baratos), { result: valencia, factor: Math.sqrt(0.125) });
  assert.deepEqual(probados, [0.125, 0.5, 0.25, 0.354]);
  // Coincide pero sin mas ferry que la nuestra: otra ruta por tierra, no se cambia
  assert.equal(routeFerrySearch(() => ({ km: 470, ferryS: 81 }), 465.2, 81, ROUTE_GAME_FERRY, baratos), null);
  // A mas de 4 % del juego, no
  assert.equal(routeFerrySearch(() => ({ km: 440, ferryS: 6579 }), 465.2, 81, ROUTE_GAME_FERRY, baratos), null);
  assert.equal(routeFerrySearch(() => null, 465.2, 81, ROUTE_GAME_FERRY, baratos), null);
  // Encareciendo sigue igual que antes (reporte #37)
  assert.deepEqual(routeFerrySearch((f) => (f < 4 ? { km: 1299.1, ferryS: 1100 } : { km: 1700.2, ferryS: 300 }), 1673.9, 1100).factor, 4);
});

test('turnReportText: con ferry, lo de tierra al lado (lo que cuenta el GPS del juego, reporte #66)', () => {
  const { turnReportText } = require('./pure.js');
  const base = { map: 'ets2', game: 'ets2', web: 'x', client: '1.5.50', truck: [0, 0], now: 0, items: [], formatTime: () => '00:00' };
  assert.ok(turnReportText({ ...base, routeKm: { app: 1608.7, appLand: 458.5, game: 465.2 } })
    .includes('Route left: app 1608.7 km (458.5 km by land), game GPS 465.2 km'));
  // Sin ferry por delante, como siempre
  assert.ok(turnReportText({ ...base, routeKm: { app: 178.94, appLand: 178.94, game: 164.2 } })
    .includes('Route left: app 178.9 km, game GPS 164.2 km'));
  assert.ok(turnReportText({ ...base, routeKm: { app: 12, game: null } }).includes('Route left: app 12.0 km, game GPS ?'));
  // Con un bus, tambien hasta la ultima parada con los cruces a su largo del juego (reporte #67)
  assert.ok(turnReportText({ ...base, routeKm: { app: 233.1, appLand: 73.1, busLine: 1016.5, game: 1148.6 } })
    .includes('Route left: app 233.1 km (73.1 km by land, 1016.5 km to the last stop), game GPS 1148.6 km'));
  assert.ok(turnReportText({ ...base, routeKm: { app: 300, appLand: 300, busLine: 1000, game: 1010 } })
    .includes('Route left: app 300.0 km (1000.0 km to the last stop), game GPS 1010.0 km'));
});

test('followGameBusRoute: con un bus, la ruta como la del GPS del juego con la parada exacta, sin waypoints y con la mas rapida', () => {
  const { followGameBusRoute, followGameRoute } = require('./pure.js');
  const parada = { kind: 'dest', bus: true, terminal: true };
  assert.equal(followGameBusRoute(parada, 0, 'fastest'), true);
  assert.equal(followGameBusRoute({ kind: 'dest', bus: true }, 0, 'fastest'), true); // un mirador
  // La de siempre sigue sin el bus: las alternativas por otro camino no van
  assert.equal(followGameRoute(parada, 0, 'fastest'), false);
  assert.equal(followGameBusRoute({ ...parada, approx: true }, 0, 'fastest'), false);
  assert.equal(followGameBusRoute(parada, 1, 'fastest'), false);
  assert.equal(followGameBusRoute(parada, 0, 'shortest'), false);
  assert.equal(followGameBusRoute({ kind: 'dest' }, 0, 'fastest'), false);
  assert.equal(followGameBusRoute(null, 0, 'fastest'), false);
});

test('ferryGameKm: el largo de un cruce en los datos del juego, por las terminales (reporte #67)', () => {
  const { ferryGameKm } = require('./pure.js');
  // Patras -> Argostoli, 131 km; Igoumenitsa -> Argostoli, 240
  const ferrys = [[41000, 70101, 39500, 69801, 131], [44000, 62000, 39600, 69900, 240]];
  // El grafo une el nodo mas cercano a cada terminal: a unos metros
  assert.equal(ferryGameKm(ferrys, [41040, 70080], [39520, 69790]), 131);
  assert.equal(ferryGameKm(ferrys, [39520, 69790], [41040, 70080]), 131); // de vuelta
  assert.equal(ferryGameKm(ferrys, [44030, 62010], [39610, 69880]), 240);
  // Dos terminales a 400 m (Rio y Rio B, ProMods): la de las puntas mas cerca
  const rio = [[100, 0, 5000, 0, 5], [100, 400, 5000, 0, 4]];
  assert.equal(ferryGameKm(rio, [100, 30], [5020, 0]), 5);
  assert.equal(ferryGameKm(rio, [100, 380], [5020, 0]), 4);
  // Una punta lejos: no es ese
  assert.equal(ferryGameKm(ferrys, [41040, 70080], [37000, 69790]), null);
  assert.equal(ferryGameKm(ferrys, [41040, 70080], [39520, 70700], 500), null);
  assert.equal(ferryGameKm(ferrys, [41040, 70080], [39520, 70700]), 131);
  assert.equal(ferryGameKm(null, [0, 0], [1, 1]), null);
  assert.equal(ferryGameKm([[0, 0, 1000, 0, 0], [0, 0, 1000]], [0, 0], [1000, 0]), null);
});

test('routeFerryDefKm: los cruces de una ruta con su largo del juego, arista por arista (reporte #67)', () => {
  const { routeFerryDefKm } = require('./pure.js');
  const ferrys = [[41000, 70101, 39500, 69801, 131], [39500, 69801, 30000, 60000, 50]];
  // [x, z, ferry (el tramo que llega), _, nodo]
  const tierra = [[0, 0, 0, 0, 1], [40000, 70000, 0, 0, 2], [41040, 70080, 0, 0, 3]];
  const ruta = [...tierra, [39520, 69790, 1, 0, 4], [39000, 69000, 0, 0, 5]];
  assert.equal(routeFerryDefKm(ruta, ferrys), 131);
  // Con puntos de dibujo en el medio del cruce (sin nodo)
  assert.equal(routeFerryDefKm([...tierra, [40500, 70000, 1, 0, null], [39520, 69790, 1, 0, 4], [39000, 69000, 0, 0, 5]], ferrys), 131);
  // Dos ferrys seguidos son dos cruces, y la ruta puede terminar en el muelle
  assert.equal(routeFerryDefKm([...tierra, [39520, 69790, 1, 0, 4], [30010, 60020, 1, 0, 6]], ferrys), 181);
  assert.equal(routeFerryDefKm([...tierra, [39520, 69790, 1, 0, null]], ferrys), 131);
  // Sin ferry, 0; con un cruce sin par (arriba del barco, otro mapa), null
  assert.equal(routeFerryDefKm(tierra, ferrys), 0);
  assert.equal(routeFerryDefKm(null, ferrys), 0);
  assert.equal(routeFerryDefKm([[40000, 69500, 0, 0, null], [39520, 69790, 1, 0, 4]], ferrys), null);
  assert.equal(routeFerryDefKm(ruta, []), null);
});

test('busRemainingLegs: las etapas despues de la que se maneja, hasta la ultima parada (reporte #67)', () => {
  const { busRemainingLegs, busJobOf } = require('./pure.js');
  const lugares = { skopje: { x: 1, z: 1 }, argostoli: { x: 2, z: 2 }, heraklion: { x: 3, z: 3 }, patras: { x: 4, z: 4, approx: true } };
  const lugar = (p) => lugares[p.id] || null;
  const bus = (stage, ids) => busJobOf({ bus: { stage, stops: ids.map(id => ({ id, type: 'city' })) } });
  const linea = ['pristina', 'skopje', 'argostoli', 'heraklion'];
  assert.deepEqual(busRemainingLegs(bus(1, linea), lugar), [{ from: lugares.argostoli, to: lugares.heraklion }]);
  assert.deepEqual(busRemainingLegs(bus(0, linea), lugar), [
    { from: lugares.skopje, to: lugares.argostoli }, { from: lugares.argostoli, to: lugares.heraklion }]);
  // La proxima es la ultima: nada mas
  assert.deepEqual(busRemainingLegs(bus(2, linea), lugar), []);
  // Una parada sin lugar exacto (el centro de la ciudad) o sin lugar: no se compara
  assert.equal(busRemainingLegs(bus(0, ['pristina', 'skopje', 'patras', 'heraklion']), lugar), null);
  assert.equal(busRemainingLegs(bus(0, ['pristina', 'skopje', 'nadie']), lugar), null);
  assert.equal(busRemainingLegs(bus(0, ['pristina', 'patras', 'heraklion']), lugar), null);
  assert.equal(busRemainingLegs(null, lugar), null);
});

test('busGameFerryAction: con un bus, ferrys mas caros o mas baratos segun la linea entera (reporte #67)', () => {
  const { busGameFerryAction } = require('./pure.js');
  // De Skopje a Argostoli por Igoumenitsa, 313,1 km con el cruce a su largo del
  // juego, mas Argostoli -> Heraklion, 703,4: 1.016,5 contra 1.148,6 del GPS
  assert.equal(busGameFerryAction(1016.5, 313.1, 1148.6, true, true), 'dearer');
  // Por Patras, 1.139,6: coincide
  assert.equal(busGameFerryAction(1139.6, 436.2, 1148.6, true, true), null);
  // Encarecer pide un ferry en la etapa que se maneja
  assert.equal(busGameFerryAction(1016.5, 313.1, 1148.6, false, true), null);
  // Con el error de escala de siempre, nada (5 % y 5 km)
  assert.equal(busGameFerryAction(1100, 400, 1148.6, true, true), null);
  assert.equal(busGameFerryAction(50, 50, 54, true, true), null);
  // Mas de 60 % mas largo, el juego va a otra cosa
  assert.equal(busGameFerryAction(600, 300, 1148.6, true, true), null);
  // El juego da bastante menos: ferrys mas baratos, si el grafo tiene alguno
  assert.equal(busGameFerryAction(1300, 500, 1148.6, false, true), 'cheaper');
  assert.equal(busGameFerryAction(1300, 500, 1148.6, true, false), null);
  // La proxima parada es la ultima: es la etapa sola
  assert.equal(busGameFerryAction(313.1, 313.1, 436.2, true, true), 'dearer');
  // Si la etapa sola coincide con el juego, su GPS va a la proxima parada: nada
  assert.equal(busGameFerryAction(1500, 410, 420, true, true), null);
  // Sin el GPS del juego, o a menos de 40 km
  assert.equal(busGameFerryAction(1016.5, 313.1, null, true, true), null);
  assert.equal(busGameFerryAction(20, 10, 30, true, true), null);
  assert.equal(busGameFerryAction(0, 0, 1148.6, true, true), null);
});

test('navReportRefreshDue: el reporte abierto sigue al dia, salvo mandandolo o copiandolo (ShadE, 07-11)', () => {
  const { navReportRefreshDue, NAV_REPORT_REFRESH_MS } = require('./pure.js');
  const base = { open: true, sending: false, selecting: false, nowMs: 10000, lastMs: 10000 - NAV_REPORT_REFRESH_MS };
  assert.equal(navReportRefreshDue(base), true);
  // No en cada dato
  assert.equal(navReportRefreshDue({ ...base, lastMs: 9500 }), false);
  // Cerrado no se arma
  assert.equal(navReportRefreshDue({ ...base, open: false }), false);
  // Mandandolo no cambia lo que salio, y seleccionando no se pierde la seleccion
  assert.equal(navReportRefreshDue({ ...base, sending: true }), false);
  assert.equal(navReportRefreshDue({ ...base, selecting: true }), false);
});

test('poiUrls: en LAN el sitio y despues el cliente (Discord 21-12: una PC sin el sitio)', () => {
  const { poiUrls, POI_SITE_BASE } = require('./pure.js');
  assert.deepEqual(poiUrls('ats', false), ['../data/pois-ats.json']);
  assert.deepEqual(poiUrls('ets2_promods', true),
    ['https://trucksim-dash.com/data/pois-ets2_promods.json', '../data/pois-ets2_promods.json']);
  assert.equal(POI_SITE_BASE, 'https://trucksim-dash.com/data');
  // El cliente los sirve en /data/ (local_server.py, con la copia del .exe si no llega al sitio)
  const servidor = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'client', 'local_server.py'), 'utf8');
  assert.match(servidor, /path\.startswith\("\/data\/"\)/);
});

test('sw.js: sin llegar al sitio, la app abre de la copia aunque el link traiga el codigo', async () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'sw.js'), 'utf8');
  const base = 'https://trucksim-dash.com/app/';
  const guardado = { [base]: 'pagina', [`${base}app.js?v=1`]: 'js' };
  const oyentes = {};
  const caches = {
    match: async (req, op = {}) => {
      const limpia = (u) => (op.ignoreSearch ? u.split('?')[0] : u);
      const k = Object.keys(guardado).find((u) => limpia(u) === limpia(req.url));
      return k && guardado[k];
    },
  };
  const self = { location: { origin: 'https://trucksim-dash.com' }, addEventListener: (n, f) => { oyentes[n] = f; } };
  const sinRed = async () => { throw new TypeError('Failed to fetch'); };
  new Function('self', 'caches', 'fetch', 'Response', src)(self, caches, sinRed, { error: () => 'error' });
  const pedir = (url, mode) => {
    let r;
    oyentes.fetch({ request: { url, mode, method: 'GET', headers: new Map() }, respondWith: (p) => { r = p; } });
    return r;
  };
  assert.equal(await pedir(`${base}?backend=wss%3A%2F%2Fx&code=ABCD2345`, 'navigate'), 'pagina');
  assert.equal(await pedir(`${base}app.js?v=1`, 'no-cors'), 'js');
  // Otra version de un archivo no se reemplaza por la guardada.
  assert.equal(await pedir(`${base}app.js?v=2`, 'no-cors'), 'error');
  assert.equal(await pedir(`${base}otra.html?x=1`, 'navigate'), 'error');
});

test('webVersionIn: la version de la web en sw.js y en index.html', () => {
  const { webVersionIn } = require('./pure.js');
  const fs = require('fs'), path = require('path');
  // Los archivos de verdad: si cambia el formato del token, esto avisa
  const leer = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  const enSw = webVersionIn(leer('sw.js'));
  assert.match(enSw, /^\d{8}[a-z]*$/);
  assert.equal(webVersionIn(leer('index.html')), enSw);
  assert.equal(webVersionIn("'./app.js?v=20261106c',"), '20261106c');
  // No lo confunde con otro archivo, y sin token no hay version
  assert.equal(webVersionIn("'./pure.js?v=20261106c',"), null);
  assert.equal(webVersionIn('<html></html>'), null);
  assert.equal(webVersionIn(null), null);
});

test('webUpdateAction: avisar solo de una version posterior, y en LAN decir que recargar no alcanza (reporte #29)', () => {
  const { webVersionNewer, webUpdateAction } = require('./pure.js');
  assert.equal(webVersionNewer('20261105b', '20261106a'), true);
  assert.equal(webVersionNewer('20261106a', '20261106b'), true);
  assert.equal(webVersionNewer('20261106z', '20261106aa'), true);
  // La misma, o una copia mas vieja del CDN: no
  assert.equal(webVersionNewer('20261106b', '20261106b'), false);
  assert.equal(webVersionNewer('20261106b', '20261106a'), false);
  assert.equal(webVersionNewer('20261107a', '20261106z'), false);
  // Sin dato, o una pagina que no sabe su version (webVersion da 'unknown')
  assert.equal(webVersionNewer('unknown', '20261106a'), false);
  assert.equal(webVersionNewer('20261106a', null), false);
  // Por internet: la que sirve el sitio
  assert.equal(webUpdateAction({ current: '20261105b', served: '20261106c' }), 'reload');
  assert.equal(webUpdateAction({ current: '20261106c', served: '20261106c' }), null);
  assert.equal(webUpdateAction({ current: '20261106c', served: null }), null);
  // En LAN con la copia vieja: reiniciar el cliente
  assert.equal(webUpdateAction({ current: '20261105b', served: '20261105b', site: '20261106c' }), 'restart_client');
  assert.equal(webUpdateAction({ current: '20261105b', served: null, site: '20261106c' }), 'restart_client');
  // La copia ya es nueva (el cliente se reinicio) y esta pagina no: recargar
  assert.equal(webUpdateAction({ current: '20261105b', served: '20261106c', site: '20261106c' }), 'reload');
  // Sin internet en la LAN
  assert.equal(webUpdateAction({ current: '20261106c', served: '20261106c', site: null }), null);
  // El cliente no pudo bajar la copia (Discord 21-11): reiniciarlo no la trae
  assert.equal(webUpdateAction({ current: '20261116b', served: '20261116b', site: '20261121a', copyError: true }), 'client_cant_download');
  // Y la tablet tampoco llega al sitio: no se sabe, la copia puede ser vieja
  assert.equal(webUpdateAction({ current: '20261116b', served: '20261116b', site: null, copyError: true }), 'client_cant_download');
  // El sitio contesta y no hay nada nuevo: la copia es la de hoy aunque no se haya podido bajar
  assert.equal(webUpdateAction({ current: '20261121a', served: '20261121a', site: '20261121a', copyError: true }), null);
  // Recargar sigue primero: la copia se pudo bajar despues
  assert.equal(webUpdateAction({ current: '20261116b', served: '20261121a', site: '20261121a', copyError: true }), 'reload');
});

test('followGameRoute: la ruta como la del juego solo con la empresa del trabajo, sin waypoints y con la mas rapida', () => {
  const { followGameRoute } = require('./pure.js');
  assert.equal(followGameRoute({ kind: 'dest' }, 0, 'fastest'), true);
  assert.equal(followGameRoute({ kind: 'pickup' }, 0, 'fastest'), true);
  // Con "shortest" no: el juego sigue en la rapida y se cambiaba la mas corta
  // por una mas larga
  assert.equal(followGameRoute({ kind: 'dest' }, 0, 'shortest'), false);
  // El centro de la ciudad (destino aproximado), con waypoints o sin destino
  assert.equal(followGameRoute({ kind: 'dest', approx: true }, 0, 'fastest'), false);
  assert.equal(followGameRoute({ kind: 'dest' }, 1, 'fastest'), false);
  assert.equal(followGameRoute({ kind: 'waypoint' }, 0, 'fastest'), false);
  assert.equal(followGameRoute(null, 0, 'fastest'), false);
});

test('dropRouteDetours: la alternativa no se baja de la autopista para volver a subir (I-15, salida 385, Discord 20-10)', () => {
  const { dropRouteDetours, ROUTE_DETOUR_MAX_M } = require('./pure.js');
  // Autopista 0-1-2-3-4 (100 m y 4 s cada tramo). Salida en 1, la calle del
  // cruce 5-6 y la entrada en 3; un area de descanso 7 entre 3 y 4.
  const aristas = {
    '0-1': [100, 4], '1-2': [100, 4], '2-3': [100, 4], '3-4': [100, 4],
    '1-5': [80, 7], '5-6': [60, 5], '6-3': [80, 7], '3-7': [55, 6], '7-4': [55, 6],
    '8-1': [100, 4], '2-9': [40, 3], '9-3': [40, 3],
  };
  const edge = (a, b) => { const x = aristas[`${a}-${b}`]; return x ? { m: x[0], cost: x[1] } : null; };
  const ruta = [0, 1, 2, 3, 4];
  assert.deepEqual(dropRouteDetours([0, 1, 5, 6, 3, 4], ruta, edge), ruta);
  // Por el area de descanso, mas corta pero mas lenta: tambien
  assert.deepEqual(dropRouteDetours([0, 1, 2, 3, 7, 4], ruta, edge), ruta);
  // Dos seguidas: la salida y enseguida el area de descanso
  assert.deepEqual(dropRouteDetours([0, 1, 5, 6, 3, 7, 4], ruta, edge), ruta);
  // Lejos de la ruta anterior (mas de ROUTE_DETOUR_MAX_M) es otro camino: queda
  const largas = (a, b) => { const x = edge(a, b); return x && { m: x.m * ROUTE_DETOUR_MAX_M / 150, cost: x.cost }; };
  const otra = [0, 1, 5, 6, 3, 4];
  assert.equal(dropRouteDetours(otra, ruta, largas), otra);
  // Si el desvio cuesta menos que la anterior (que no era la mas rapida), queda
  const atajo = [0, 1, 2, 9, 3, 4];
  assert.equal(dropRouteDetours(atajo, [0, 1, 2, 3, 4], (a, b) => (a === 2 && b === 3 ? { m: 100, cost: 40 } : edge(a, b))), atajo);
  // Llegando a la salida por otro lado, volviendo para atras o sin seguir
  // por la anterior despues de volver: no se toca
  const deOtroLado = [8, 1, 5, 6, 3, 4];
  assert.equal(dropRouteDetours(deOtroLado, ruta, edge), deOtroLado);
  assert.equal(dropRouteDetours([0, 1, 2, 3, 6, 5, 1], ruta, edge).join(), '0,1,2,3,6,5,1');
  assert.equal(dropRouteDetours([0, 1, 5, 6, 3, 2], ruta, edge).join(), '0,1,5,6,3,2');
  // Sin camino que vuelva, o sin datos de una arista: igual
  assert.deepEqual(dropRouteDetours([0, 1, 5, 6], ruta, edge), [0, 1, 5, 6]);
  assert.deepEqual(dropRouteDetours([0, 1, 5, 6, 3, 4], ruta, () => null), [0, 1, 5, 6, 3, 4]);
  // Termina en el mismo nodo que la anterior: vale como volver
  assert.deepEqual(dropRouteDetours([0, 1, 5, 6, 3], [0, 1, 2, 3], edge), [0, 1, 2, 3]);
  assert.equal(dropRouteDetours(null, ruta, edge), null);
});

test('dropRouteDetours: un desvio que ahorra poco tampoco es otro camino (reporte #33, N-121-A al norte de Pamplona)', () => {
  const { dropRouteDetours, ROUTE_RAMP_DETOUR_MAX_S, ROUTE_DETOUR_MAX_M } = require('./pure.js');
  // La calle 2+1: de 1 a 2, 1.234 m y 83,8 s. Por la rampa y el camino viejo
  // de un carril, 1-3-2: 1.355 m y 80,7 s. Son los numeros del grafo.
  const con = (seg) => (a, b) => ({ '0-1': { m: 100, cost: 4 }, '1-2': { m: 1234, cost: 83.8 }, '2-4': { m: 100, cost: 4 },
    '1-3': { m: 300, cost: 12 }, '3-2': { m: 1055, cost: seg } })[`${a}-${b}`] || null;
  const calle = [0, 1, 2, 4], viejo = [0, 1, 3, 2, 4];
  assert.deepEqual(dropRouteDetours(viejo, calle, con(68.7)), calle);
  // Justo en el limite tambien; con mas ahorro, y si no se admite ahorro, queda
  assert.deepEqual(dropRouteDetours(viejo, calle, con(83.8 - 12 - ROUTE_RAMP_DETOUR_MAX_S)), calle);
  assert.equal(dropRouteDetours(viejo, calle, con(83.8 - 12 - ROUTE_RAMP_DETOUR_MAX_S - 1)), viejo);
  assert.equal(dropRouteDetours(viejo, calle, con(68.7), ROUTE_DETOUR_MAX_M, 0), viejo);
  // Lo largo sigue siendo otro camino, ahorre lo que ahorre
  assert.equal(dropRouteDetours(viejo, calle, con(68.7), 1000), viejo);
  // Por otra de las rutas ya encontradas, lo encarecido era el desvio: queda.
  // Si cuesta mas que ref se saca igual, y por otra que no lo toca, tambien.
  assert.equal(dropRouteDetours(viejo, calle, con(68.7), ROUTE_DETOUR_MAX_M, ROUTE_RAMP_DETOUR_MAX_S, [[9, 1, 3, 2, 8]]), viejo);
  assert.deepEqual(dropRouteDetours(viejo, calle, con(90), ROUTE_DETOUR_MAX_M, ROUTE_RAMP_DETOUR_MAX_S, [[9, 1, 3, 2, 8]]), calle);
  assert.deepEqual(dropRouteDetours(viejo, calle, con(68.7), ROUTE_DETOUR_MAX_M, ROUTE_RAMP_DETOUR_MAX_S, [[9, 8]]), calle);
});

test('offRouteBranch: el camion siguio por la colectora en vez de subir a la rampa (reporte #7, Amarillo, 27-10)', () => {
  const { offRouteBranch } = require('./pure.js');
  // La colectora al este, de un sentido: w -> a -> c1 -> c2. En a la ruta
  // sube a la rampa, que se abre al norte (-z): a -> r1 -> r2 -> r3.
  const nodos = [[-200, 0], [0, 0], [60, -6], [200, -40], [400, -40], [60, 0], [300, 0]];
  const [w, a, r1, r2, r3, c1, c2] = nodos.keys();
  const armar = (otra) => grafoDePrueba(nodos, [
    { a: w, b: a, uno: true }, { a, b: r1, uno: true }, { a: r1, b: r2, uno: true }, { a: r2, b: r3, uno: true },
    { a, b: c1, uno: true }, otra,
  ]).g;
  const g = armar({ a: c1, b: c2, uno: true });
  const P = (i, nodo = true) => [nodos[i][0], nodos[i][1], 0, 0, nodo ? i : null];
  // El camion a 100 m de a por la colectora: la app lo proyecta sobre la
  // rampa (95, -14.5), a 15 m, y lo recorrido llega hasta r1
  const behind = [P(w), P(a), P(r1)];
  const ahead = [[95, -14.5, 0, 0, null], P(r2), P(r3)];
  const r = offRouteBranch(g, behind, ahead, 100, 0, 90);
  assert.ok(r);
  assert.equal(r.node, a);
  assert.equal(r.branch, c1);
  assert.ok(r.dRoute > 15 && r.dRoute < 16 && r.dBranch < 1e-9);
  // Sobre la rampa, o todavia pegado a la bifurcacion (a 4 m de la ruta): no
  assert.equal(offRouteBranch(g, behind, ahead, 100, -15.7, 76), null);
  assert.equal(offRouteBranch(g, [P(w), P(a)], [[39.6, -4, 0, 0, null], P(r1), P(r2), P(r3)], 40, 0, 90), null);
  // Parado (sin rumbo), o mirando para el otro lado: no
  assert.equal(offRouteBranch(g, behind, ahead, 100, 0, null), null);
  assert.equal(offRouteBranch(g, behind, ahead, 100, 0, 270), null);
  // Una rama que vuelve a la ruta (la calzada que se abre alrededor de una
  // isleta) no es otro camino
  assert.equal(offRouteBranch(armar({ a: c1, b: r2, uno: true }), behind, ahead, 100, 0, 90), null);
  // La bifurcacion quedo mas atras que backM
  assert.equal(offRouteBranch(g, behind, ahead, 100, 0, 90, { backM: 50 }), null);
  // Lo recorrido sin el nodo de antes de la bifurcacion (una arista larga):
  // como se llega sale del ultimo tramo
  const sinW = offRouteBranch(g, [[-150, 0, 0, 0, null], P(a), P(r1)], ahead, 100, 0, 90);
  assert.ok(sinW && sinW.branch === c1);
});

test('dropRampDetours: la ruta no se baja por la salida para volver a subir a la misma calle (US-6 en Price, 24-10)', () => {
  const { dropRampDetours, ROUTE_RAMP_DETOUR_MAX_S } = require('./pure.js');
  // La US-6 al este, de doble mano y a 60 km/h: w - a - m1 - m2 - b - e
  // (100 m y 6 s cada tramo de a a b). La salida a -> r1 -> j -> r2 -> b va
  // por rampas de un sentido a 90 km/h y cruza derecho la calle de abajo
  // (j, con x1 y x2): 306 m en 17,2 s contra 300 m en 18 s por la calle.
  const armar = (nodos, aristas) => {
    const { g, opts } = grafoDePrueba(nodos, aristas);
    g.edgeM = Float64Array.from(aristas.map(e => e.m || Math.hypot(nodos[e.a][0] - nodos[e.b][0], nodos[e.a][1] - nodos[e.b][1])));
    const vecinos = nodos.map(() => new Set());
    aristas.forEach(e => { vecinos[e.a].add(e.b); vecinos[e.b].add(e.a); });
    g.degree = Uint8Array.from(vecinos.map(v => v.size));
    return { g, opts: (fin) => ({ ...opts(fin), cost: (k) => aristas[k].s }) };
  };
  const nodos = [[-200, 0], [0, 0], [100, 0], [200, 0], [300, 0], [500, 0], [100, 20], [150, 30], [200, 20], [150, 200], [150, -150]];
  const [w, a, m1, m2, b, e, r1, j, r2, x1, x2] = nodos.keys();
  const calle = [{ a: w, b: a, s: 12 }, { a, b: m1, s: 6 }, { a: m1, b: m2, s: 6 }, { a: m2, b, s: 6 }, { a: b, b: e, s: 12 }];
  const rampas = [{ a, b: r1, uno: true, s: 4 }, { a: r1, b: j, uno: true, s: 4.6 }, { a: j, b: r2, uno: true, s: 4.6 }, { a: r2, b, uno: true, s: 4 },
    { a: j, b: x1, s: 10 }, { a: j, b: x2, s: 10 }];
  const { g, opts } = armar(nodos, [...calle, ...rampas]);
  const ruta = findArcRoute(g, w, e, opts(e));
  assert.deepEqual(ruta, [w, a, r1, j, r2, b, e]); // por la salida: 0,8 s menos
  const sinDesvio = dropRampDetours(ruta, g, { cost: opts(e).cost });
  assert.deepEqual(sinDesvio, [w, a, m1, m2, b, e]);
  assert.ok(Math.abs(sinDesvio.cost - ruta.cost - 0.8) < 1e-9);
  assert.equal(sinDesvio.endArc, null);
  assert.ok(ROUTE_RAMP_DETOUR_MAX_S >= 5);
  // Si bajarse ahorra mas que maxExtra, o la ruta termina abajo (una
  // estacion en el cruce), o se sigue de largo por el cruce: queda
  assert.equal(dropRampDetours(ruta, g, { cost: opts(e).cost, maxExtra: 0.5 }), ruta);
  const alCruce = findArcRoute(g, w, j, opts(j));
  assert.equal(dropRampDetours(alCruce, g, { cost: opts(j).cost }), alCruce);
  const porElCruce = findArcRoute(g, w, x1, opts(x1));
  assert.equal(dropRampDetours(porElCruce, g, { cost: opts(x1).cost }), porElCruce);
  // Arrancando en a sin saber por donde se llega: no se sabe cual es la calle
  const desdeA = findArcRoute(g, a, e, opts(e));
  assert.equal(dropRampDetours(desdeA, g, { cost: opts(e).cost }), desdeA);
  const arcoDe = (gg, p, q) => [...gg.adjTo.keys()].find(k => routeArcDirections(gg).from[k] === p && gg.adjTo[k] === q);
  assert.deepEqual(dropRampDetours(desdeA, g, { cost: opts(e).cost, startArc: arcoDe(g, w, a) }), [a, m1, m2, b, e]);
  // Termina en b: por la calle, salvo que pase por un waypoint al llegar
  // (endArc, el de la rampa)
  const hastaB = findArcRoute(g, w, b, opts(b));
  assert.deepEqual(dropRampDetours(hastaB, g, { cost: opts(b).cost }), [w, a, m1, m2, b]);
  const alWaypoint = [...hastaB];
  Object.defineProperty(alWaypoint, 'endArc', { value: arcoDe(g, r2, b) });
  assert.equal(dropRampDetours(alWaypoint, g, { cost: opts(b).cost }), alWaypoint);
  // Si la calle es mas larga que el desvio, o si de la calle en b lo que
  // sigue es darse vuelta (b -> f, solo por la rampa): queda
  const larga = armar(nodos, [...calle.map(x => (x.s === 6 ? { ...x, m: 110 } : x)), ...rampas]);
  const rl = findArcRoute(larga.g, w, e, larga.opts(e));
  assert.equal(dropRampDetours(rl, larga.g, { cost: larga.opts(e).cost }), rl);
  const vuelve = armar([...nodos, [209.4, -42.3]], [...calle, ...rampas, { a: b, b: 11, uno: true, s: 6 }]);
  const rv = findArcRoute(vuelve.g, w, 11, vuelve.opts(11));
  assert.deepEqual(rv, [w, a, r1, j, r2, b, 11]);
  assert.equal(dropRampDetours(rv, vuelve.g, { cost: vuelve.opts(11).cost }), rv);
  // Un desvio sin cruce (otro carril de un sentido al lado de la calle) no es
  // bajarse: queda
  const sinCruce = armar(nodos, [...calle, ...rampas.slice(0, 4)]);
  const r1c = findArcRoute(sinCruce.g, w, e, sinCruce.opts(e));
  assert.deepEqual(r1c, [w, a, r1, j, r2, b, e]);
  assert.equal(dropRampDetours(r1c, sinCruce.g, { cost: sinCruce.opts(e).cost }), r1c);
  // Con un cruce en la calle entre a y b ya no es la misma calle sin salidas
  const conCalle = armar([...nodos, [100, -100]], [...calle, ...rampas, { a: m1, b: 11, s: 10 }]);
  const r2c = findArcRoute(conCalle.g, w, e, conCalle.opts(e));
  assert.equal(dropRampDetours(r2c, conCalle.g, { cost: conCalle.opts(e).cost }), r2c);
  // Una rampa que solo entra a la calle no es una salida: se sigue por un solo
  // lado (reporte #10, 29-10, Lincoln NE: la rampa de la I-80 este se suma a
  // la US-77 entre la salida a la US-6 y la entrada de despues)
  const seSuma = armar([...nodos, [100, -100]], [...calle, ...rampas, { a: 11, b: m1, uno: true, s: 10 }]);
  const rs = findArcRoute(seSuma.g, w, e, seSuma.opts(e));
  assert.deepEqual(rs, [w, a, r1, j, r2, b, e]);
  assert.deepEqual(dropRampDetours(rs, seSuma.g, { cost: seSuma.opts(e).cost }), [w, a, m1, m2, b, e]);
  // Una que solo sale si es otro camino
  const seVa = armar([...nodos, [100, -100]], [...calle, ...rampas, { a: m1, b: 11, uno: true, s: 10 }]);
  const rv2 = findArcRoute(seVa.g, w, e, seVa.opts(e));
  assert.equal(dropRampDetours(rv2, seVa.g, { cost: seVa.opts(e).cost }), rv2);
  // La "calle" dobla y el desvio sigue derecho (un carril de un prefab que se
  // aparta, el giro libre de una rotonda): no es la calle por la que se venia
  const nodos2 = [[-200, 0], [0, 0], [86.6, -50], [300, 0], [500, 0], [100, 0], [150, 0], [250, 0], [150, 200]];
  const [, , c1, b2, e2, s1, j2, s2, y1] = nodos2.keys();
  const dobla = armar(nodos2, [{ a: w, b: a, s: 12 }, { a, b: c1, m: 140, s: 12 }, { a: c1, b: b2, m: 140, s: 12 }, { a: b2, b: e2, s: 12 },
    { a, b: s1, uno: true, s: 4 }, { a: s1, b: j2, uno: true, s: 4.6 }, { a: j2, b: s2, uno: true, s: 4.6 }, { a: s2, b: b2, uno: true, s: 4 }, { a: j2, b: y1, s: 10 }]);
  const r3 = findArcRoute(dobla.g, w, e2, dobla.opts(e2));
  assert.deepEqual(r3, [w, a, s1, j2, s2, b2, e2]);
  assert.equal(dropRampDetours(r3, dobla.g, { cost: dobla.opts(e2).cost }), r3);
  assert.equal(dropRampDetours(null, g, { cost: opts(e).cost }), null);
});

test('dropSideStreetShortcuts: la ruta no deja la avenida por una calle de empresas que sale un poco mas adelante (reporte #7, Amarillo, 27-10)', () => {
  const { dropSideStreetShortcuts, ROUTE_SIDE_STREET_MAX_S } = require('./pure.js');
  // La avenida al norte (s0 -> a -> p1 -> j -> n, a 80 km/h salvo los
  // prefabs) y en j el enlace a la colectora (j -> f1, de un sentido, al
  // este). En la cruz de a sale al este una calle de empresas a 60 km/h
  // (a -> q -> q2 -> q3) que llega a la colectora en f1: 25,2 s contra 26,1
  // por la avenida. La colectora sigue al este (f1 -> r -> e).
  const nodos = [[0, 400], [0, 300], [40, 300], [100, 300], [100, 50], [100, 0], [200, 0], [400, 0], [0, 260], [0, 0], [0, -100]];
  const [s0, a, q, q2, q3, f1, r, e, p1, j, n] = nodos.keys();
  const armar = (cambios = {}) => {
    const aristas = [
      { a: s0, b: a, s: 4.5 }, { a, b: q, pf: 1, s: 3.6 }, { a: q, b: q2, s: 3.6 }, { a: q2, b: q3, s: 15 },
      { a: q3, b: f1, uno: true, pf: 2, s: 3 }, { a: f1, b: r, uno: true, s: 4.5 }, { a: r, b: e, uno: true, s: 9 },
      { a, b: p1, pf: 1, s: 3.6 }, { a: p1, b: j, s: 11.7 }, { a: j, b: f1, uno: true, pf: 3, m: 120, s: 10.8 }, { a: j, b: n, s: 4.5 },
    ].map((x, k) => ({ ...x, ...(cambios[k] || {}) }));
    const { g, opts } = grafoDePrueba(nodos, aristas);
    g.edgeM = Float64Array.from(aristas.map(x => x.m || Math.hypot(nodos[x.a][0] - nodos[x.b][0], nodos[x.a][1] - nodos[x.b][1])));
    g.edgeS = Uint16Array.from(aristas.map(x => Math.floor(x.s)));
    g.edgeT = Int8Array.from(aristas.map(x => Math.round((x.s - Math.floor(x.s)) * 10)));
    g.edgePrefab = Uint32Array.from(aristas.map(x => x.pf || 0));
    const vecinos = nodos.map(() => new Set());
    aristas.forEach(x => { vecinos[x.a].add(x.b); vecinos[x.b].add(x.a); });
    g.degree = Uint8Array.from(vecinos.map(v => v.size));
    // Costo en segundos: la heuristica en metros de grafoDePrueba no sirve
    return { g, opts: (fin) => ({ ...opts(fin), cost: (k) => aristas[k].s, heuristic: () => 0 }) };
  };
  const { g, opts } = armar();
  const ruta = findArcRoute(g, s0, e, opts(e));
  assert.deepEqual(ruta, [s0, a, q, q2, q3, f1, r, e]); // por la calle: 0,9 s menos
  const porLaAvenida = dropSideStreetShortcuts(ruta, g, { cost: opts(e).cost });
  assert.deepEqual(porLaAvenida, [s0, a, p1, j, f1, r, e]);
  assert.ok(Math.abs(porLaAvenida.cost - ruta.cost - 0.9) < 1e-9);
  assert.equal(porLaAvenida.endArc, null);
  assert.ok(ROUTE_SIDE_STREET_MAX_S >= 1 && ROUTE_SIDE_STREET_MAX_S <= 10);
  // Si la calle ahorra mas que maxExtra: queda
  assert.equal(dropSideStreetShortcuts(ruta, g, { cost: opts(e).cost, maxExtra: 0.5 }), ruta);
  // Si la empresa esta en la calle, la avenida no vuelve a la ruta: queda
  const alPatio = findArcRoute(g, s0, q3, opts(q3));
  assert.equal(dropSideStreetShortcuts(alPatio, g, { cost: opts(q3).cost }), alPatio);
  // Llegando por una calle lenta (s0 -> a a 60 km/h), o si la calle es otra
  // avenida (a 80 km/h): no es dejar la avenida por una calle de empresas
  const lenta = armar({ 0: { s: 6 } });
  const rl = findArcRoute(lenta.g, s0, e, lenta.opts(e));
  assert.deepEqual(rl, ruta);
  assert.equal(dropSideStreetShortcuts(rl, lenta.g, { cost: lenta.opts(e).cost }), rl);
  const otra = armar({ 2: { s: 2.7 }, 3: { s: 11.3 } });
  const ro = findArcRoute(otra.g, s0, e, otra.opts(e));
  assert.deepEqual(ro, ruta);
  assert.equal(dropSideStreetShortcuts(ro, otra.g, { cost: otra.opts(e).cost }), ro);
  // Un carril de un sentido que corta la esquina antes del cruce (el giro a
  // la derecha de Kalispell y Cheyenne) no es una calle de empresas: queda
  const carril = armar({ 2: { uno: true }, 3: { uno: true } });
  const rc = findArcRoute(carril.g, s0, e, carril.opts(e));
  assert.deepEqual(rc, ruta);
  assert.equal(dropSideStreetShortcuts(rc, carril.g, { cost: carril.opts(e).cost }), rc);
  // Arrancando en a sin saber por donde se llega: no se sabe cual es la avenida
  const desdeA = findArcRoute(g, a, e, opts(e));
  assert.equal(dropSideStreetShortcuts(desdeA, g, { cost: opts(e).cost }), desdeA);
  const arcoDe = (gg, x, y) => [...gg.adjTo.keys()].find(k => routeArcDirections(gg).from[k] === x && gg.adjTo[k] === y);
  assert.deepEqual(dropSideStreetShortcuts(desdeA, g, { cost: opts(e).cost, startArc: arcoDe(g, s0, a) }), [a, p1, j, f1, r, e]);
  // Sin el -prefabs.bin no se distingue una calle de un prefab: queda
  const sinPrefabs = armar();
  delete sinPrefabs.g.edgePrefab;
  assert.equal(dropSideStreetShortcuts(ruta, sinPrefabs.g, { cost: opts(e).cost }), ruta);
  assert.equal(dropSideStreetShortcuts(null, g, { cost: opts(e).cost }), null);
});

test('turnPassed: parado en la linea de una T el giro sigue adelante; ya doblando, no (Discord 18-10)', () => {
  const { turnPassed } = require('./pure.js');
  // T a la derecha: se entra mirando al norte (0) y se sale al este (90); el cruce va de 100 a 160 m
  const t = { atM: 100, endM: 160, entryBearing: 0, outBearing: 90 };
  assert.equal(turnPassed({ ...t, hereM: 80, heading: 0 }), false);  // todavia no llega
  assert.equal(turnPassed({ ...t, hereM: 100, heading: 0 }), false); // parado en el nodo
  assert.equal(turnPassed({ ...t, hereM: 104, heading: 3 }), false); // en la linea, sin doblar
  assert.equal(turnPassed({ ...t, hereM: 108, heading: 70 }), true);  // ya dobla: el giro siguiente puede aparecer
  assert.equal(turnPassed({ ...t, hereM: 105, heading: 30 }), true);  // empezo a doblar (25 grados alcanzan)
  assert.equal(turnPassed({ ...t, hereM: 105, heading: 330 }), false); // se desvio, pero para el otro lado
  assert.equal(turnPassed({ ...t, hereM: 180, heading: 0 }), true);   // paso el cruce entero
  // una calle que llega curvandose: al llegar ya mira casi a la salida (296 contra 280)
  const c = { atM: 100, endM: 100, entryBearing: 296, outBearing: 280 };
  assert.equal(turnPassed({ ...c, hereM: 103, heading: 296 }), false);
  assert.equal(turnPassed({ ...c, hereM: 110, heading: 282 }), true);
  // sin rumbos (bifurcacion, o sin el del camion): solo la posicion
  assert.equal(turnPassed({ atM: 100, endM: 100, hereM: 104 }), false);
  assert.equal(turnPassed({ atM: 100, endM: 160, hereM: 121 }), true);
  assert.equal(turnPassed({ atM: 100, endM: 100, hereM: 116 }), true);
});

test('layoutResizeCornerPx: en algo chico la esquina de agrandar no tapa el centro', () => {
  const { layoutResizeCornerPx } = require('./pure.js');
  // un boton de 44 y un panel grande: la esquina de siempre
  assert.equal(layoutResizeCornerPx(44, 44), 22);
  assert.equal(layoutResizeCornerPx(200, 60), 22);
  // la brujula de 36 o un boton achicado: un tercio, el centro queda para mover
  assert.equal(layoutResizeCornerPx(36, 36), 12);
  assert.ok(layoutResizeCornerPx(26, 26) < 13);
  // sin medidas: la de siempre
  assert.equal(layoutResizeCornerPx(0, 0), 22);
});

test('compassView: la brujula aparece con el norte torcido o en navegacion, y la aguja apunta al norte', () => {
  const { compassView } = require('./pure.js');
  // norte arriba fuera de navegacion: no hace falta
  assert.deepEqual(compassView(0), { show: false, angle: 0 });
  assert.equal(compassView(0.4).show, false);
  assert.equal(compassView(359.6).show, false);
  // girado a mano: aparece, y la aguja gira al reves que el mapa
  assert.deepEqual(compassView(90), { show: true, angle: -90 });
  assert.deepEqual(compassView(-90), { show: true, angle: -270 });
  assert.equal(compassView(450).angle, -90);
  // en navegacion siempre
  assert.deepEqual(compassView(37, { navMode: true }), { show: true, angle: -37 });
  // datos raros: como norte arriba
  assert.deepEqual(compassView(NaN), { show: false, angle: 0 });
  assert.deepEqual(compassView(undefined, {}), { show: false, angle: 0 });
});

test('citiesOnLand y basemapFitsCities: un mapa armado en el mar no pinta el mar (Explorando a America, Discord 18-10)', () => {
  const { citiesOnLand, basemapFitsCities } = require('./pure.js');
  // tierra: un cuadrado de 10 grados con un lago (hueco) de 2 grados en el medio
  const tierra = [{ properties: { k: 'land' }, geometry: { type: 'Polygon', coordinates: [
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]],
  ] } }, { properties: { k: 'lake' }, geometry: { type: 'Polygon', coordinates: [[[20, 20], [30, 20], [30, 30], [20, 20]]] } }];
  const r = citiesOnLand([[2, 2], [8, 9], [10.3, 5], [4.3, 5], [5, 5], [15, 5], [25, 25]], tierra);
  // adentro, a 0,3 grados de la costa del mar o del lago: en tierra (el mapa
  // del juego no coincide con la costa real); en el medio del lago (a 1
  // grado), a 5 grados y adentro de un lago que no es tierra: afuera
  assert.deepEqual([r.total, r.off], [7, 3]);
  assert.equal(citiesOnLand([[10.3, 5]], tierra, { nearDeg: 0 }).off, 1); // sin margen, a 0,3 grados es agua
  // un mapa del juego casi todo en tierra sirve; uno con la mitad en el mar, no
  assert.equal(basemapFitsCities({ share: 0.95, off: 5, total: 100 }), true);
  assert.equal(basemapFitsCities({ share: 0.5, off: 300, total: 600 }), false);
  // con muy pocas ciudades no se decide
  assert.equal(basemapFitsCities({ share: 0, off: 5, total: 5 }), true);
  assert.equal(basemapFitsCities(null), true);
  // sin datos que sirvan
  assert.deepEqual(citiesOnLand([[NaN, 1], null], tierra), { share: 1, off: 0, total: 0 });
});

test('basemapForVariant: las variantes con ProMods llevan su Islandia (10-11)', () => {
  const { basemapForVariant, BASEMAP_PROMODS } = require('./pure.js');
  const fs = require('fs');
  const vm = require('vm');
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(require('path').join(__dirname, 'variants.js'), 'utf8') + ';this.V = VARIANT_META;', ctx);
  const base = { ats: 'usa', ets2: 'europe', gu: null };
  const elegido = Object.fromEntries(Object.entries(ctx.V).map(([id, m]) => [id, basemapForVariant(base[m.projection], m.mods)]));
  // la Islandia del DLC de SCS va en el de siempre; ProMods la tiene en otro
  // lugar del juego (y con mas mods encima, la misma)
  assert.equal(elegido.ets2, 'europe');
  assert.equal(elegido.ets2_promods, BASEMAP_PROMODS);
  assert.equal(elegido.ets2_promods_rusmap_roex, BASEMAP_PROMODS);
  assert.equal(elegido.ets2_promods_eugu, BASEMAP_PROMODS);
  assert.equal(elegido.ets2_eugu, 'europe');
  // ProMods Canada es de ATS: su fondo no tiene Islandia
  assert.equal(elegido.ats_promods, 'usa');
  assert.equal(elegido.ets2_gu, null);
  assert.equal(basemapForVariant('europe', undefined), 'europe');
  assert.equal(basemapForVariant(undefined, ['promods']), null);
  // ProMods 2.85 usa la Islandia del DLC: nombra su fondo en el manifest. Las
  // combinaciones que siguen en la 2.84 no, y un fondo propio nunca cambia el de ATS.
  assert.equal(basemapForVariant('europe', ['promods'], 'europe-promods285'), 'europe-promods285');
  assert.equal(basemapForVariant('europe', ['promods'], ''), BASEMAP_PROMODS);
  assert.equal(basemapForVariant('usa', ['promods_canada'], 'europe-promods285'), 'usa');
});

test('mapa base: BASE_LAYER_IDS tiene cada capa y los limites se apagan al acercarse (Discord 12-11)', () => {
  // applyBaseMap saca las capas por BASE_LAYER_IDS antes de volver a
  // ponerlas: una que falte en la lista queda y addLayer falla al tocar el
  // ajuste o cambiar de juego.
  const fs = require('fs');
  const vm = require('vm');
  const app = fs.readFileSync(require('path').join(__dirname, 'app.js'), 'utf8');
  const constante = (nombre) => app.match(new RegExp(`^const ${nombre} = .*;$`, 'm'))[0];
  const fn = app.match(/^function buildBaseLayers\([^)]*\) \{[\s\S]*?\n\}/m)[0];
  const ctx = vm.createContext({});
  vm.runInContext(['BASE_LAYER_IDS', 'MAP_BG_FLAT', 'MAP_BG_WATER', 'BORDER_FADE_FROM_ZOOM', 'BORDER_FADE_TO_ZOOM', 'BORDER_COLOR']
    .map(constante).join('\n') + '\n' + fn + '\nthis.ids = BASE_LAYER_IDS; this.capas = buildBaseLayers(false); this.lisas = buildBaseLayers(true);'
    + '\nthis.desde = BORDER_FADE_FROM_ZOOM; this.hasta = BORDER_FADE_TO_ZOOM;', ctx);
  // Por JSON: los arrays del contexto de vm son de otro realm
  const { ids, capas, lisas } = JSON.parse(JSON.stringify({ ids: ctx.ids, capas: ctx.capas, lisas: ctx.lisas }));
  assert.deepEqual(ids, capas.map(c => c.id));
  for (const id of ['base-state', 'base-border']) {
    const capa = capas.find(c => c.id === id);
    assert.ok(capa, id);
    assert.equal(capa.maxzoom, ctx.hasta);
    assert.deepEqual(capa.paint['line-opacity'], ['interpolate', ['linear'], ['zoom'], ctx.desde, 0.9, ctx.hasta, 0]);
    assert.equal(capa.layout.visibility, 'visible');
    // con el fondo liso (un mapa armado que cae en el mar) tampoco calzan
    assert.equal(lisas.find(c => c.id === id).layout.visibility, 'none');
  }
  assert.equal(capas.find(c => c.id === 'base-state').filter[2], 'state');
  assert.equal(capas.find(c => c.id === 'base-border').filter[2], 'border');
});

test('roadLayerFilter: una calle con carriles que el generator no conoce se dibuja como local', () => {
  const { roadLayerFilter, ROAD_LAYER_TYPES } = require('./pure.js');
  // Lo justo de las expresiones de MapLibre para evaluar el filtro contra un feature.
  const evaluar = (e, props) => {
    if (!Array.isArray(e)) return e;
    switch (e[0]) {
      case 'all': return e.slice(1).every(x => evaluar(x, props));
      case '==': return evaluar(e[1], props) === evaluar(e[2], props);
      case 'in': return evaluar(e[2], props).includes(evaluar(e[1], props));
      case 'get': return props[e[1]];
      case 'literal': return e[1];
      default: throw new Error('expresion sin evaluar: ' + e[0]);
    }
  };
  const capas = Object.keys(ROAD_LAYER_TYPES);
  assert.deepEqual(capas, ['road-local', 'road-divided', 'road-freeway']);
  const capasDe = props => capas.filter(id => evaluar(roadLayerFilter(id), props));
  assert.deepEqual(capasDe({ type: 'road', roadType: 'local' }), ['road-local']);
  // carriles propios de un mod (build.log del 27-11: Canada entera sin calles)
  assert.deepEqual(capasDe({ type: 'road', roadType: 'unknown' }), ['road-local']);
  assert.deepEqual(capasDe({ type: 'road', roadType: 'divided' }), ['road-divided']);
  assert.deepEqual(capasDe({ type: 'road', roadType: 'freeway' }), ['road-freeway']);
  // vias y tranvia, y lo que no es calle, en ninguna
  assert.deepEqual(capasDe({ type: 'road', roadType: 'train' }), []);
  assert.deepEqual(capasDe({ type: 'road', roadType: 'tram' }), []);
  assert.deepEqual(capasDe({ type: 'prefab', roadType: 'local' }), []);
  // cada filtro es nuevo: MapLibre puede quedarse con el array
  const f = roadLayerFilter('road-local');
  f[2][2][1].push('train');
  assert.deepEqual(capasDe({ type: 'road', roadType: 'train' }), []);
  assert.throws(() => roadLayerFilter('road-otra'));
});

test('roadLineWidth: el ancho de siempre de lejos y el de la calle del juego de cerca', () => {
  const { roadLineWidth, ROAD_WIDTH_GAME_M, ROAD_WIDTH_SHARE } = require('./pure.js');
  const base = [5, 0.5, 12, 1.5, 17, 5]; // road-local
  const m = 19.23; // metros del mapa por metro del juego en ETS2
  const e = roadLineWidth(base, m, 50);
  assert.deepEqual(e.slice(0, 3), ['interpolate', ['exponential', 2], ['zoom']]);
  const at = (expr, z) => { const i = expr.indexOf(z, 3); assert.ok(i > 2 && (i - 3) % 2 === 0, `sin parada en ${z}`); return expr[i + 1]; };
  const real = (z, lat) => ROAD_WIDTH_SHARE * ROAD_WIDTH_GAME_M * m * 512 * 2 ** z / (40075016.686 * Math.cos(lat * Math.PI / 180));
  // de lejos manda el de siempre (a zoom 8 la calle real mide menos de 1 px)
  assert.equal(at(e, 5), 0.5);
  assert.ok(Math.abs(at(e, 8) - (0.5 + 3 / 7)) < 0.01);
  // de cerca, la calle del juego: a zoom 12 en la latitud 50 son unos 11 px
  // (la linea fina de siempre tenia 1,5) y se duplica con cada zoom
  assert.ok(Math.abs(at(e, 12) - real(12, 50)) < 0.01);
  assert.ok(at(e, 12) > 10 && at(e, 12) < 12, String(at(e, 12)));
  assert.ok(Math.abs(at(e, 16) / at(e, 15) - 2) < 0.01);
  // nunca mas fina que antes, y crece con el zoom
  for (let z = 5; z <= 17; z++) assert.ok(at(e, z) >= 0.5 + (Math.min(z, 12) - 5) / 7 - 0.01, `zoom ${z}`);
  for (let z = 6; z <= 22; z++) assert.ok(at(e, z) >= at(e, z - 1), `zoom ${z}`);
  // mas al norte un metro ocupa mas pixeles (Mercator): Suecia contra Espana
  assert.ok(at(roadLineWidth(base, m, 60), 13) > at(roadLineWidth(base, m, 40), 13) * 1.5);
  // sin escala o sin latitud, la linea de siempre
  const lineal = ['interpolate', ['linear'], ['zoom'], ...base];
  assert.deepEqual(roadLineWidth(base, NaN, 50), lineal);
  assert.deepEqual(roadLineWidth(base, m, undefined), lineal);
});

test('tmpPlayersUpdate: la lista de TruckersMP dura hasta la siguiente y vence sin otra', () => {
  const { tmpPlayersUpdate, TMP_PLAYERS_STALE_MS, TMP_PLAYERS_MAX } = require('./pure.js');
  const ana = { id: 7, name: 'Ana', x: 100, z: -50.1, heading: 270, speedKmh: 36 };
  // El payload que los trae (uno por segundo).
  const a = tmpPlayersUpdate(null, { tmpPlayers: [ana] }, 1000);
  assert.deepEqual(a, { list: [ana], at: 1000 });
  // Los payloads del medio no los traen: la misma lista, el mismo objeto.
  assert.equal(tmpPlayersUpdate(a, { speed: 20 }, 1500), a);
  assert.equal(tmpPlayersUpdate(a, null, 1000 + TMP_PLAYERS_STALE_MS), a);
  // Sin otra a tiempo (TMP o el juego se cerraron, o un cliente viejo).
  assert.equal(tmpPlayersUpdate(a, null, 1001 + TMP_PLAYERS_STALE_MS), null);
  assert.equal(tmpPlayersUpdate(null, { speed: 20 }, 9e9), null);
  // Sin servidor llega vacia: se borran.
  assert.deepEqual(tmpPlayersUpdate(a, { tmpPlayers: [] }, 2000), { list: [], at: 2000 });
});

test('tmpPlayersUpdate: descarta lo que no se puede dibujar', () => {
  const { tmpPlayersUpdate, TMP_PLAYERS_MAX } = require('./pure.js');
  const r = tmpPlayersUpdate(null, { tmpPlayers: [
    null,
    { id: 1, name: 'sin posicion', x: null, z: 3 },
    { id: 2, name: 'x'.repeat(200), x: 1, z: 2 },
    { id: 2, name: 'repetido', x: 5, z: 5 },
    { id: 3, name: 7, x: 1, z: 2, heading: 'norte', speedKmh: NaN },
  ] }, 0);
  assert.deepEqual(r.list.map(p => [p.id, p.name.length, p.heading, p.speedKmh]), [[2, 64, 0, null], [3, 0, 0, null]]);
  const muchos = Array.from({ length: 50 }, (_, i) => ({ id: i, name: '', x: i, z: i }));
  assert.equal(tmpPlayersUpdate(null, { tmpPlayers: muchos }, 0).list.length, TMP_PLAYERS_MAX);
});

test('turnReportText: a donde va la ruta, para reproducirla (Tonopah, 25-10)', () => {
  const { turnReportText, TURN_REPORT_VIA_MAX } = require('./pure.js');
  const base = { game: 'ats', map: 'ats', web: 'x', client: '1.5.35', truck: [-100462, -6374], now: 1, items: [], formatTime: () => 'h' };
  const linea = (route) => turnReportText({ ...base, route }).split('\n').find(l => l.startsWith('Route: ')) || null;
  assert.equal(linea({ profile: 'fastest', to: { kind: 'dest', x: -106153.4, z: 326.2 }, via: [] }), 'Route: fastest, to dest at -106153, 326');
  assert.equal(linea({ profile: 'shortest', to: { kind: 'pickup', x: 10, z: 20, approx: true }, via: [[1.4, 2.6], [3, 4]] }),
    'Route: shortest, to pickup (approx) at 10, 20, via 1, 3 / 3, 4');
  // solo waypoints (sin trabajo)
  assert.equal(linea({ profile: 'fastest', to: null, via: [[5, 6]] }), 'Route: fastest, via 5, 6');
  // sin destino ni waypoints, o sin route: no va la linea
  assert.equal(linea({ profile: 'fastest', to: null, via: [] }), null);
  assert.equal(linea(null), null);
  // muchos waypoints: los primeros y cuantos faltan
  const muchos = Array.from({ length: TURN_REPORT_VIA_MAX + 3 }, (_, k) => [k, k]);
  assert.ok(linea({ profile: 'fastest', to: null, via: muchos }).endsWith(' (+3 more)'));
});

test('reporte de navegacion: el pedido, la cookie y que decir despues', () => {
  const { navReportBody, navReportCredentials, navReportOutcome, NAV_REPORT_KINDS, NAV_REPORT_DESC_MAX } = require('./pure.js');
  const datos = { kind: 'wrong_warning', description: '  dos avisos pegados  ', report: 'Truck Dash turn report', game: 'ats', map: 'ats', web: 'w', client: null };
  assert.deepEqual(navReportBody(datos).body,
    { kind: 'wrong_warning', description: 'dos avisos pegados', report: 'Truck Dash turn report', game: 'ats', map: 'ats', web: 'w', client: null });
  // sin tipo elegido, o uno que la API no conoce
  assert.equal(navReportBody({ ...datos, kind: null }).error, 'kind');
  assert.equal(navReportBody({ ...datos, kind: 'otra' }).error, 'kind');
  assert.equal(navReportBody({ ...datos, report: '' }).error, 'report');
  // la descripcion es opcional y se recorta al tope de la API
  assert.equal(navReportBody({ ...datos, description: '   ' }).body.description, null);
  assert.equal(navReportBody({ ...datos, description: 'x'.repeat(NAV_REPORT_DESC_MAX + 50) }).body.description.length, NAV_REPORT_DESC_MAX);
  assert.ok(NAV_REPORT_KINDS.includes('missing_warning') && NAV_REPORT_KINDS.includes('other'));
  // la cookie de la cuenta solo desde nuestro dominio
  assert.equal(navReportCredentials('trucksim-dash.com'), 'include');
  assert.equal(navReportCredentials('www.trucksim-dash.com'), 'include');
  assert.equal(navReportCredentials('192.168.1.20'), 'omit');
  assert.equal(navReportCredentials('localhost'), 'omit');
  assert.equal(navReportCredentials('eviltrucksim-dash.com'), 'omit');
  // lo que vuelve
  assert.deepEqual(navReportOutcome(200, { ok: true, id: 12, token: 'k' }), { state: 'sent', id: 12, token: 'k' });
  assert.deepEqual(navReportOutcome(200, { ok: true, id: 12 }), { state: 'sent', id: 12, token: null });
  assert.deepEqual(navReportOutcome(429, { error: 'demasiados_reportes' }), { state: 'tooMany' });
  for (const [st, body] of [[0, null], [404, null], [400, { error: 'tipo_invalido' }], [500, null], [200, { ok: true }]]) {
    assert.deepEqual(navReportOutcome(st, body), { state: 'failed' }, String(st));
  }
});

test('reporte de navegacion: en la web se manda solo con avisos de giro y con ruta, si no va a Discord', () => {
  const { navReportCanSend } = require('./pure.js');
  assert.equal(navReportCanSend({ hasTurns: true, hasRoute: true }), true);
  assert.equal(navReportCanSend({ hasTurns: false, hasRoute: true }), false);
  assert.equal(navReportCanSend({ hasTurns: true, hasRoute: false }), false);
  assert.equal(navReportCanSend({ hasTurns: false, hasRoute: false }), false);
});

test('reporte de navegacion: la app nativa, sin avisos de giro y sin nada escrito pide confirmar', () => {
  const { navReportLooksEmpty } = require('./pure.js');
  assert.equal(navReportLooksEmpty({ hasTurns: false, description: '' }), true);
  assert.equal(navReportLooksEmpty({ hasTurns: false, description: '   \n ' }), true);
  assert.equal(navReportLooksEmpty({ hasTurns: false, description: null }), true);
  // con algo escrito, o con avisos, se manda de una
  assert.equal(navReportLooksEmpty({ hasTurns: false, description: 'el nombre de la ruta' }), false);
  assert.equal(navReportLooksEmpty({ hasTurns: true, description: '' }), false);
});

test('reportes mandados: se guardan, se pregunta por ellos y se avisa una vez al arreglarse (26-10)', () => {
  const { navReportsParse, navReportsAdd, navReportsAfterStatus, NAV_REPORTS_MAX, NAV_REPORTS_DAYS } = require('./pure.js');
  const dia = 86400000, ahora = 1792000000000;
  // lo guardado: sin lo roto ni lo vencido
  const guardado = JSON.stringify([{ id: 3, token: 'c', sent: ahora - dia }, { id: 'x', token: 'a', sent: ahora },
    { id: 2, token: '', sent: ahora }, { id: 1, token: 'a', sent: ahora - (NAV_REPORTS_DAYS + 1) * dia }]);
  assert.deepEqual(navReportsParse(guardado, ahora), [{ id: 3, token: 'c', sent: ahora - dia }]);
  assert.deepEqual(navReportsParse('no es json', ahora), []);
  assert.deepEqual(navReportsParse('{"id":1}', ahora), []);
  assert.deepEqual(navReportsParse(null, ahora), []);
  // uno nuevo adelante, sin repetir, con tope
  let lista = navReportsAdd([{ id: 3, token: 'c', sent: 1 }], { id: 4, token: 'd' }, ahora);
  assert.deepEqual(lista.map(r => r.id), [4, 3]);
  assert.deepEqual(navReportsAdd(lista, { id: 3, token: 'c2' }, ahora).map(r => [r.id, r.token]), [[3, 'c2'], [4, 'd']]);
  assert.equal(navReportsAdd(lista, { id: 5, token: null }, ahora), lista); // la API vieja no da clave
  let muchos = [];
  for (let k = 0; k < NAV_REPORTS_MAX + 5; k++) muchos = navReportsAdd(muchos, { id: k, token: 't' }, ahora);
  assert.equal(muchos.length, NAV_REPORTS_MAX);
  assert.equal(muchos[0].id, NAV_REPORTS_MAX + 4);
  // la respuesta: arreglado avisa y sale; duplicado y no se arregla salen callados; abierto o sin respuesta quedan
  lista = [5, 6, 7, 8, 9].map(id => ({ id, token: 't', sent: ahora }));
  const { list, fixed } = navReportsAfterStatus(lista,
    [{ id: 5, status: 'fixed' }, { id: 6, status: 'duplicate' }, { id: 7, status: 'wontfix' }, { id: 8, status: 'open' }]);
  assert.deepEqual(fixed, [5]);
  assert.deepEqual(list.map(r => r.id), [8, 9]);
  // otra pestana ya aviso (ya no esta en lo guardado): no se avisa dos veces
  assert.deepEqual(navReportsAfterStatus(list, [{ id: 5, status: 'fixed' }]).fixed, []);
});

test('nearStopCandidates: las mas cercanas, las primeras sobre la ruta y las primeras adelante, sin repetir', () => {
  const { nearStopCandidates } = require('./pure.js');
  const key = (l) => l.map(st => `${st.x},${st.z}`);
  // Al norte (-z). 9 cercanas atras; sobre la ruta y adelante, mas lejos.
  const atras = Array.from({ length: 9 }, (_, i) => ({ x: 0, z: 100 + i * 100, dist: 100 + i * 100 }));
  const adelante = [1, 2, 3, 4, 5].map(k => ({ x: 0, z: -3000 * k, dist: 3000 * k }));
  const estaciones = [...atras, ...adelante];
  const ruta = [[0, 0], [0, -100000]];
  const conRuta = key(nearStopCandidates(estaciones, 0, 0, 0, ruta));
  assert.deepEqual(conRuta, [...key(atras.slice(0, 8)), ...key(adelante.slice(0, 3))]);
  // Sin ruta quedan las de adelante: las 8 cercanas pueden estar todas atras
  assert.deepEqual(key(nearStopCandidates(estaciones, 0, 0, 0, null)), [...key(atras.slice(0, 8)), ...key(adelante.slice(0, 2))]);
  // Sin rumbo (parado en el deposito), solo las cercanas
  assert.deepEqual(key(nearStopCandidates(estaciones, 0, 0, null, null)), key(atras.slice(0, 8)));
  assert.deepEqual(nearStopCandidates([], 0, 0, 0, ruta), []);
});

test('createNearStopPick: la de menos camino sin alejarse primero, de a una busqueda por vez', () => {
  const { createNearStopPick } = require('./pure.js');
  const recta = (st) => [[0, 0], [st.x, st.z]];
  const correr = (estaciones, caminos) => {
    const pick = createNearStopPick(estaciones, 0, 0, 0, null);
    let busquedas = 0, vueltas = 0;
    for (let listo = false; !listo; vueltas++) {
      const antes = busquedas;
      listo = pick.step((st) => { busquedas++; return caminos(st); });
      assert.ok(busquedas - antes <= 1, 'una sola busqueda por vez');
    }
    return { best: pick.best(), busquedas, vueltas };
  };
  const a = { x: 0, z: -1000, dist: 1000 };
  const b = { x: 200, z: -2000, dist: 2010 };
  // La de menos camino, aunque no sea la mas cercana en recta
  let r = correr([a, b], (st) => (st === a ? { path: recta(a), m: 5000 } : { path: recta(b), m: 2100 }));
  assert.equal(r.best.st, b);
  assert.equal(r.best.m, 2100);
  assert.equal(r.busquedas, 2);
  // La de la otra mano: 100 m en recta, pero hay que alejarse hasta la salida
  // siguiente y volver. Gana la de adelante, aunque tenga mas camino.
  const otraMano = { x: 40, z: -100, dist: 108 };
  const vueltaLarga = [[0, 0], [0, -1500], [40, -1500], [40, -100]];
  r = correr([otraMano, a], (st) => (st === otraMano ? { path: vueltaLarga, m: 2900 } : { path: recta(a), m: 3500 }));
  assert.equal(r.best.st, a);
  // Un camino con curvas no se aleja: largo contra la recta, pero vale
  const curvas = [[0, 0], [300, -300], [-300, -600], [0, -1000]];
  r = correr([a, b], (st) => (st === a ? { path: curvas, m: 2600 } : { path: recta(b), m: 4000 }));
  assert.equal(r.best.st, a);
  // Si todas obligan a alejarse, la de menos camino: algo hay que decir
  r = correr([otraMano], () => ({ path: vueltaLarga, m: 2900 }));
  assert.equal(r.best.st, otraMano);
  // Sin camino a ninguna, o sin paradas, nada
  assert.equal(correr([a, b], () => null).best, null);
  r = correr([], () => null);
  assert.equal(r.best, null);
  assert.equal(r.busquedas, 0);
});

test('createBusyGate: lo que tardo mucho espera varias veces eso, y lo rapido no espera', () => {
  const { createBusyGate } = require('./pure.js');
  const g = createBusyGate(4);
  assert.equal(g.ready(1000), true); // nunca corrio
  g.ran(1000, 3000);
  assert.equal(g.ready(1000), false);
  assert.equal(g.ready(12999), false);
  assert.equal(g.ready(13000), true);
  // Una busqueda de 30 ms en una PC: el dato siguiente (250 ms) ya puede
  g.ran(20000, 30);
  assert.equal(g.ready(20250), true);
  // Con el reloj atrasado no queda trabada hasta que se ponga al dia
  g.ran(50000, 3000);
  assert.equal(g.ready(40000), true);
  // Sin medir (el reloj falso de los guiones): nada espera
  g.ran(60000, 0);
  assert.equal(g.ready(60000), true);
  g.ran(61000, NaN);
  assert.equal(g.ready(61000), true);
});

test('createOffRouteRetry: un desvio se recalcula en el momento, lejos del grafo no en cada dato', () => {
  const { createOffRouteRetry } = require('./pure.js');
  const r = createOffRouteRetry({ moveM: 200, factor: 4 });
  // Un desvio de verdad: sin nada anotado, en el momento
  assert.equal(r.due(0, 0, 1000), true);
  r.computed(0, 0, 1000, 100);
  // La ruta nueva paso cerca: el proximo desvio tambien va en el momento
  r.onRoute();
  assert.equal(r.due(10, 0, 1250), true);
  // La ruta nueva no paso cerca: parado no se busca de nuevo, nunca
  r.computed(10, 0, 1250, 100);
  assert.equal(r.due(10, 0, 1500), false);
  assert.equal(r.due(10, 0, 999999), false);
  // Andando, recien a los 200 m
  assert.equal(r.due(209, 0, 9000), false);
  assert.equal(r.due(210, 0, 9000), true);
  // Sin JIT, una ruta de 20 s: aunque ya se haya movido, espera 80 s
  r.computed(210, 0, 100000, 20000);
  assert.equal(r.due(1000, 0, 179999), false);
  assert.equal(r.due(1000, 0, 180000), true);
});

test('createNearStops: sigue al camion por el camino y dice cuando volver a elegir', () => {
  const { createNearStops } = require('./pure.js');
  const largo = (p) => p.slice(1).reduce((m, q, i) => m + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  const n = createNearStops({ repickM: 1000, offM: 100, minGapMs: 10000, hideM: 1000 });
  const camino = [[0, 0], [0, -3000], [500, -3000]];
  // Sin elegir todavia: de a uno, en orden, y nada para mostrar
  assert.equal(n.due(['g', 'p'], 'r', 0), 'g');
  assert.equal(n.left('g'), null);
  n.put('g', camino, { x: 0, z: 0, now: 0, routeKey: 'r' });
  assert.equal(n.due(['g', 'p'], 'r', 0), 'p');
  n.put('p', null, { x: 0, z: 0, now: 0, routeKey: 'r' });
  assert.equal(n.due(['g', 'p'], 'r', 0), null);
  // No hay parada: nada para mostrar, y parado no se vuelve a buscar
  assert.equal(n.left('p'), null);
  assert.equal(n.due(['g', 'p'], 'r', 3600000), null);
  // Lo que falta baja con lo andado y deja el camino entero para medirlo
  n.move(5, -800);
  const p = n.left('g');
  assert.ok(Math.abs(largo(p.left) - 2700) < 1, String(largo(p.left)));
  assert.equal(p.full, camino);
  assert.equal(p.left[1], camino[1], 'los puntos del camino, para routeMeters');
  assert.equal(n.due(['g', 'p'], 'r', 100000), null);
  // Andado repickM se vuelve a elegir, primero la que se eligio hace mas
  n.move(0, -1000);
  n.put('p', null, { x: 0, z: -1000, now: 500, routeKey: 'r' });
  assert.equal(n.due(['g', 'p'], 'r', 1000), 'g');
  // Otra ruta: se elige de nuevo, pero no en cada dato
  const m = createNearStops({ repickM: 1000, offM: 100, minGapMs: 10000, hideM: 1000 });
  m.put('g', [[0, 0], [0, -3000]], { x: 0, z: 0, now: 0, routeKey: 'r' });
  assert.equal(m.due(['g'], 'otra', 5000), null);
  assert.equal(m.due(['g'], 'otra', 10000), 'g');
  // Fuera del camino: igual, con el mismo tope
  m.move(150, -50);
  assert.equal(m.due(['g'], 'r', 5000), null);
  assert.equal(m.due(['g'], 'r', 10000), 'g');
  assert.ok(m.left('g'), 'cerca del camino el numero sigue');
  // Lejos (un ferry, el taller) el numero no dice nada hasta elegir de nuevo
  m.move(5000, 0);
  assert.equal(m.left('g'), null);
  assert.equal(m.due(['g'], 'r', 0), 'g', 'lo andado no espera el tope');
  // reset: otra variante u otro vehiculo
  m.reset();
  assert.equal(m.left('g'), null);
  assert.equal(m.due(['g'], 'r', 0), 'g');
});

test('createNearStops: la elegida se queda hasta pasarla o que aparezca una mas cerca', () => {
  const { createNearStops } = require('./pure.js');
  const largo = (p) => p.slice(1).reduce((m, q, i) => m + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  const falta = (n) => Math.round(largo(n.left('g').left));
  const n = createNearStops({ repickM: 1000, offM: 100, minGapMs: 10000, hideM: 1000 });
  n.put('g', [[0, 0], [0, -3000]], { x: 0, z: 0, now: 0, routeKey: 'r' });
  n.move(0, -1000);
  assert.equal(n.due(['g'], 'r', 1000), 'g');
  // Se eligio otra mas lejos, o ninguna: el numero no sube y no se vuelve a
  // pedir hasta andar otro tanto
  n.put('g', [[0, -1000], [0, -9000]], { x: 0, z: -1000, now: 1000, routeKey: 'r' });
  assert.equal(falta(n), 2000);
  assert.equal(n.due(['g'], 'r', 1000), null);
  n.move(0, -1500);
  n.put('g', null, { x: 0, z: -1500, now: 2000, routeKey: 'r' });
  assert.equal(falta(n), 1500);
  // Una mas cerca le gana
  n.put('g', [[0, -1500], [0, -2000]], { x: 0, z: -1500, now: 3000, routeKey: 'r' });
  assert.equal(falta(n), 500);
  // Pasada de largo (fuera del camino): entra la siguiente aunque este mas lejos
  n.move(150, -1900);
  n.put('g', [[150, -1900], [150, -9000]], { x: 150, z: -1900, now: 20000, routeKey: 'r' });
  assert.equal(falta(n), 7100);
  // Otra ruta: tambien, la que venia puede no ser de esta
  n.put('g', [[150, -1900], [150, -9500]], { x: 150, z: -1900, now: 40000, routeKey: 'otra' });
  assert.equal(falta(n), 7600);
  // Ya no hay ninguna al pasar de largo: nada para mostrar
  n.move(400, -1900);
  n.put('g', null, { x: 400, z: -1900, now: 60000, routeKey: 'otra' });
  assert.equal(n.left('g'), null);
});

test('createTrailerPickupWatch: en el freight market la ruta va al remolque hasta engancharlo (Discord 05-11)', () => {
  const { createTrailerPickupWatch } = require('./pure.js');
  let guardado = null;
  const load = () => guardado;
  const save = (v) => { guardado = v; };
  const trabajo = { game: 'ets2', onJob: true, jobMarket: 'freight_market', isCargoLoaded: true,
    companySrcId: 'tradeaux', citySrcId: 'berlin', companyDstId: 'posped', cityDstId: 'praha',
    cargo: 'Apples', plannedDistanceKm: 350, jobIncome: 9400, trailerAttached: false };
  const w = createTrailerPickupWatch(load, save);
  // recien tomado, sin enganchar: ir a buscarlo
  assert.equal(w.update(trabajo), true);
  assert.equal(guardado, null);
  // enganchado: a la entrega, y queda guardado
  assert.equal(w.update({ ...trabajo, trailerAttached: true }), false);
  assert.ok(guardado);
  // soltado a mitad del viaje: esta donde se dejo, no en el origen
  assert.equal(w.update(trabajo), false);
  // recargar la pagina (u otro dispositivo) con el remolque suelto: tampoco
  assert.equal(createTrailerPickupWatch(load, save).update(trabajo), false);
  // otro trabajo: al remolque otra vez
  assert.equal(w.update({ ...trabajo, cityDstId: 'wien', jobIncome: 11200 }), true);
});

test('createTrailerPickupWatch: cargo market, quick job, clientes viejos y sin trabajo no cambian', () => {
  const { createTrailerPickupWatch } = require('./pure.js');
  const w = createTrailerPickupWatch(() => null, () => {});
  const base = { game: 'ats', onJob: true, isCargoLoaded: true, companySrcId: 'wal', citySrcId: 'reno',
    companyDstId: 'tree_et', cityDstId: 'elko', cargo: 'Lumber', trailerAttached: false };
  // contratos de World of Trucks: igual que el freight market
  assert.equal(w.update({ ...base, jobMarket: 'external_contracts' }), true);
  // el cargo market sale por isCargoLoaded; el quick job arranca enganchado
  assert.equal(w.update({ ...base, jobMarket: 'cargo_market', isCargoLoaded: false }), false);
  assert.equal(w.update({ ...base, jobMarket: 'quick_job' }), false);
  // cliente sin trailerAttached, o sin mercado: la ruta a la entrega, como antes
  const sinDato = { ...base, jobMarket: 'freight_market' };
  delete sinDato.trailerAttached;
  assert.equal(w.update(sinDato), false);
  assert.equal(w.update({ ...base, jobMarket: null }), false);
  // sin trabajo, o sin dato
  assert.equal(w.update({ ...base, jobMarket: 'freight_market', onJob: false }), false);
  assert.equal(w.update(null), false);
  // sin almacenamiento (localStorage que tira excepcion): sigue andando
  const roto = createTrailerPickupWatch(() => { throw new Error('x'); }, () => { throw new Error('x'); });
  assert.equal(roto.update({ ...base, jobMarket: 'freight_market' }), true);
  assert.equal(roto.update({ ...base, jobMarket: 'freight_market', trailerAttached: true }), false);
  assert.equal(roto.update({ ...base, jobMarket: 'freight_market' }), false);
});

test('createTrailerPickupWatch: el enganche que vio otra pestana, y el mismo viaje despues de entregar', () => {
  const { createTrailerPickupWatch, trailerPickupJobKey } = require('./pure.js');
  let guardado = null;
  const load = () => guardado;
  const save = (v) => { guardado = v; };
  const trabajo = { game: 'ets2', onJob: true, jobMarket: 'freight_market', isCargoLoaded: true,
    companySrcId: 'tradeaux', citySrcId: 'berlin', companyDstId: 'posped', cityDstId: 'praha',
    cargo: 'Apples', plannedDistanceKm: 350, jobIncome: 9400, trailerAttached: false };
  // el celular estaba apagado al enganchar; la PC lo vio y lo guardo
  const celular = createTrailerPickupWatch(load, save);
  assert.equal(celular.update(trabajo), true);
  guardado = trailerPickupJobKey(trabajo);
  assert.equal(celular.update(trabajo), false);
  // onJob en false un momento (el menu, una partida cargando): no se olvida
  assert.equal(celular.update({ ...trabajo, onJob: false }), false);
  assert.equal(celular.update(trabajo), false);
  // entregado: el mismo viaje otra vez es otro trabajo
  assert.equal(celular.update({ onJob: false, event: { jobDelivered: true } }), false);
  assert.equal(guardado, null);
  assert.equal(celular.update(trabajo), true);
  // cancelado, igual
  celular.update({ ...trabajo, trailerAttached: true });
  assert.ok(guardado);
  celular.update({ onJob: false, event: { jobCancelled: true } });
  assert.equal(celular.update(trabajo), true);
});

test('routeIdentity: enganchar el remolque del freight market cambia el viaje, sin cambiar los demas', () => {
  const { routeIdentity } = require('./pure.js');
  const viaje = { game: 'ets2', citySrc: 'Berlin', cityDst: 'Praha', companySrcId: 'tradeaux', companyDstId: 'posped',
    onJob: true, isCargoLoaded: true, cargo: 'Apples' };
  // la ruta al remolque borrada a mano vuelve, ya a la entrega, al engancharlo
  assert.notEqual(routeIdentity({ ...viaje, trailerPickup: true }), routeIdentity(viaje));
  // sin la marca, la clave de siempre (la barra de progreso guardada no se reinicia)
  assert.equal(routeIdentity(viaje),
    JSON.stringify(['ets2', 'Berlin', 'Praha', 'tradeaux', 'posped', true, true, 'Apples']));
});

test('gameGpsGuessList: Nuremberg, SellPlan a 7,04 km por nuestra ruta y 6,5 en el GPS del juego (reporte #30)', () => {
  const { gameGpsGuessList, gameGpsCandidates } = require('./pure.js');
  // Los km de ruta del caso real desde el camion del reporte. La empresa la dijo el
  // reporte siguiente: Job: from sellplan@nurnberg
  const rutas = [['dfh', 0.77], ['lkwlog', 0.94], ['rt_log', 2.14], ['cnp', 2.45], ['sellplan', 7.04],
    ['volvo_dlr', 7.65], ['ai', 7.83], ['kathode', 8.81], ['sanbuilders', 10.34]].map(([company, km]) => ({ company, km }));
  assert.deepEqual(gameGpsGuessList(rutas, 6.5).map(f => f.company), ['sellplan']);
  // Con el camion mas adelante (la foto del mismo viaje, 5,8 km en el GPS)
  assert.deepEqual(gameGpsGuessList([{ company: 'sellplan', km: 6.34 }, { company: 'volvo_dlr', km: 6.95 }], 5.8).map(f => f.company), ['sellplan']);
  // Una empresa que la recta deja justo: el juego puede dar menos que nuestra ruta
  assert.equal(gameGpsCandidates([{ d: 7.5 }], 6.5, (c) => c.d).length, 1);
});

test('gameGpsCandidates y gameGpsGuessList: Bilbao, el remolque a 4,0 km sin trabajo en la telemetria (06-11)', () => {
  const { gameGpsCandidates, gameGpsGuessList, gameGpsKmMatches, GAME_GPS_GUESS_MAX_KM } = require('./pure.js');
  // los km de ruta del caso real desde el camion del reporte
  const rutas = [['gallia_ferry', 2.19], ['vitas_pwr', 2.22], ['ns_oil', 2.48], ['ts_atlas', 4.02], ['acc', 63.67], ['spinelli', 69.5]]
    .map(([company, km]) => ({ company, km }));
  assert.deepEqual(gameGpsGuessList(rutas, 4.0).map(f => f.company), ['ts_atlas']);
  // la mas parecida primero
  assert.deepEqual(gameGpsGuessList(rutas, 2.2).map(f => f.company), ['gallia_ferry', 'vitas_pwr', 'ns_oil']);
  // nada a esa distancia, o sin datos
  assert.deepEqual(gameGpsGuessList(rutas, 30), []);
  assert.deepEqual(gameGpsGuessList(null, 4), []);
  assert.deepEqual(gameGpsGuessList([{ company: 'x', km: null }], 4), []);
  // mas de 3 no dicen nada: la lista queda vacia y sigue la explicacion
  const muchas = ['a', 'b', 'c', 'd'].map(company => ({ company, km: 100 }));
  assert.deepEqual(gameGpsGuessList(muchas, 100), []);
  assert.equal(gameGpsGuessList(muchas.slice(0, 3), 100).length, 3);
  // de cerca la tolerancia es fija, de lejos proporcional
  assert.equal(gameGpsKmMatches(4.7, 4), true);
  assert.equal(gameGpsKmMatches(4.8, 4), false);
  assert.equal(gameGpsKmMatches(203, 200), true);
  assert.equal(gameGpsKmMatches(204, 200), false);
  // solo se calculan las que la recta deja: 7 km de recta no entran en 4 km de ruta
  const empresas = [{ id: 'cerca', d: 1 }, { id: 'justo', d: 4.3 }, { id: 'lejos', d: 7 }];
  const recta = (c) => c.d;
  assert.deepEqual(gameGpsCandidates(empresas, 4, recta).map(c => c.id), ['cerca', 'justo']);
  assert.deepEqual(gameGpsCandidates(empresas, 0, recta), []);
  assert.deepEqual(gameGpsCandidates(empresas, GAME_GPS_GUESS_MAX_KM + 1, recta), []);
  assert.deepEqual(gameGpsCandidates(null, 4, recta), []);
});

test('gameGpsGuessPanelShown: sin modo navegacion, solo parado y con empresas para ofrecer (Discord 06-11, ShadE)', () => {
  const { gameGpsGuessPanelShown } = require('./pure.js');
  const base = { reason: 'game_gps', guesses: 1, speedKmh: 0 };
  assert.equal(gameGpsGuessPanelShown(base), true);
  // Marcha atras o maniobrando en la playa tambien es estar parado
  assert.equal(gameGpsGuessPanelShown({ ...base, speedKmh: -3 }), true);
  assert.equal(gameGpsGuessPanelShown({ ...base, speedKmh: undefined }), true);
  // Sin empresas no se abre: la explicacion larga es para el modo navegacion
  assert.equal(gameGpsGuessPanelShown({ ...base, guesses: 0 }), false);
  // Andando la lista sigue valiendo, pero el panel no tapa el mapa
  assert.equal(gameGpsGuessPanelShown({ ...base, speedKmh: 60 }), false);
  assert.equal(gameGpsGuessPanelShown({ ...base, speedKmh: -6 }), false);
  // Con otra razon (trabajo, waypoint, sin ruta en el juego) no hay nada que ofrecer
  assert.equal(gameGpsGuessPanelShown({ ...base, reason: null }), false);
  assert.equal(gameGpsGuessPanelShown({ ...base, reason: 'none' }), false);
});

test('clientReadSavesOf: si el cliente lee la partida, sin contestar, o no lo dice', () => {
  const { clientReadSavesOf } = require('./pure.js');
  assert.equal(clientReadSavesOf({ readSaves: true }), true);
  assert.equal(clientReadSavesOf({ readSaves: false }), false);
  assert.equal(clientReadSavesOf({ readSaves: null }), null);
  assert.equal(clientReadSavesOf({ readSaves: 'si' }), null);
  // Un cliente o un relay viejo no lo manda: no se sabe
  assert.equal(clientReadSavesOf({ status: 'live' }), undefined);
  assert.equal(clientReadSavesOf(null), undefined);
  assert.equal(clientReadSavesOf('x'), undefined);
});

test('createReadSavesHint: prender "seguir el GPS del juego" en Setup (log del 20-12)', () => {
  const { createReadSavesHint } = require('./pure.js');
  const h = createReadSavesHint();
  const base = { reason: 'game_gps', readSaves: false, gameGps: null };
  // Un pin en el mapa del juego, sin trabajo, y el cliente que no lee la partida
  assert.equal(h.push(base), true);
  assert.equal(h.push({ ...base, readSaves: null }), true); // nadie contesto la pregunta
  // Prendido, o ya con la partida en el dato: lo que sigue es del aviso de F5
  assert.equal(h.push({ ...base, readSaves: true }), false);
  assert.equal(h.push({ ...base, gameGps: { savedAt: 1, waypoints: [] } }), false);
  // Un cliente viejo puede no tener el ajuste
  assert.equal(h.push({ ...base, readSaves: undefined }), false);
  // Sin ruta que no se sigue: con trabajo, con destino en la app, sin ruta en el juego
  for (const reason of [null, 'none', 'event_area', 'graph_loading']) assert.equal(h.push({ ...base, reason }), false, reason);
  // La X lo calla mientras siga esa ruta, y vuelve con la proxima
  assert.equal(h.push(base), true);
  h.close();
  assert.equal(h.push(base), false);
  assert.equal(h.push({ ...base, readSaves: null }), false);
  assert.equal(h.push({ ...base, reason: 'none' }), false);
  assert.equal(h.push(base), true);
});

test('gameGpsGuessStep: se busca parado, sigue valiendo al acercarse y se borra si el GPS va a otro lado', () => {
  const { gameGpsGuessStep, GAME_GPS_GUESS_MAX_KM } = require('./pure.js');
  // primera vez: parado se busca, andando se espera
  assert.equal(gameGpsGuessStep(null, 4, 0), 'search');
  assert.equal(gameGpsGuessStep(null, 4, 80), 'keep');
  assert.equal(gameGpsGuessStep(null, 4, undefined), 'search');
  assert.equal(gameGpsGuessStep(null, 4, -3), 'search'); // marcha atras despacio
  // los mismos km: nada que hacer
  assert.equal(gameGpsGuessStep(4, 4.1, 0), 'keep');
  // andando hacia alla: lo mismo; al parar, de nuevo desde ahi
  assert.equal(gameGpsGuessStep(40, 30, 80), 'keep');
  assert.equal(gameGpsGuessStep(40, 30, 0), 'search');
  // los km suben: el GPS va a otro lado
  assert.equal(gameGpsGuessStep(4, 90, 80), 'clear');
  assert.equal(gameGpsGuessStep(4, 90, 0), 'search');
  // sin ruta en el GPS o demasiado lejos
  assert.equal(gameGpsGuessStep(4, 0, 0), 'clear');
  assert.equal(gameGpsGuessStep(4, undefined, 0), 'clear');
  assert.equal(gameGpsGuessStep(null, GAME_GPS_GUESS_MAX_KM + 1, 0), 'clear');
});

test('turnReportJobLine: dice si la web tenia el trabajo, para separar el SDK del mapa (06-11)', () => {
  const { turnReportJobLine, turnReportText } = require('./pure.js');
  const viaje = { jobMarket: 'freight_market', companySrcId: 'ts_atlas', citySrcId: 'bilbao', companyDstId: 'acc', cityDstId: 'santander' };
  assert.equal(turnReportJobLine({ ...viaje, onJob: true, trailerAttached: false, isCargoLoaded: true, trailerPickup: true }),
    'Job: market freight_market, from ts_atlas@bilbao, to acc@santander, trailer off, cargo loaded, going to the trailer');
  // lo del reporte de Bilbao: sin trabajo y sin nada de antes
  assert.equal(turnReportJobLine({ onJob: false, trailerAttached: false, isCargoLoaded: false }), 'Job: none, trailer off, cargo not loaded');
  assert.equal(turnReportJobLine({ onJob: false, cityDst: 'Santander', ...viaje, trailerAttached: true, isCargoLoaded: true, paused: true }),
    'Job: none (left over: market freight_market, from ts_atlas@bilbao, to acc@santander), trailer on, cargo loaded, paused');
  // sin el id, el nombre; sin nada, un signo
  assert.equal(turnReportJobLine({ onJob: true, companySrc: 'TS Atlas', citySrc: 'Bilbao' }),
    'Job: market ?, from TS Atlas@Bilbao, to ?@?, trailer off, cargo not loaded');
  assert.equal(turnReportJobLine({}), 'Job: ? (client without onJob)');
  assert.equal(turnReportJobLine(null), null);
  // va en el reporte despues de la ruta, y sin ella el reporte queda como antes
  const base = { game: 'ets2', map: 'ets2', web: 'x', client: '1.5.37', truck: [1, 2], now: 1, items: [], formatTime: () => 'h' };
  assert.ok(turnReportText({ ...base, job: 'Job: none, trailer off, cargo not loaded' }).includes('\nJob: none, trailer off, cargo not loaded\n'));
  assert.ok(!turnReportText(base).includes('Job:'));
});

test('companyForJob: la sucursal de la ciudad de al lado no es la del trabajo (reporte #49, 13-11)', () => {
  const { companyForJob } = require('./pure.js');
  // Lo de ATS: Gallup sin NAMIQ en el mapa, el de Farmington a 7,5 km de Gallup
  // y a 512 m de Farmington.
  const empresas = [
    [-55599, 8905, 'nmq_min_str', 'NAMIQ', 'farmington'],
    [-38472, 10745, 'nmq_min_str', 'NAMIQ', 'raton'],
    [-57973, 15724, 'aml_rail_wrk', 'Amarillo Rail', 'gallup'],
  ];
  // exacta y sin ciudad, como antes
  assert.equal(companyForJob(empresas, 'nmq_min_str', 'farmington'), empresas[0]);
  assert.equal(companyForJob(empresas, 'nmq_min_str', 'raton'), empresas[1]);
  assert.equal(companyForJob(empresas, 'nmq_min_str', null), empresas[0]);
  // la del reporte: antes daba la de Farmington (7,5 km < 15 km), y una de otra
  // ciudad pegada a la pedida tampoco (medido, casi siempre pierde con el centro)
  assert.equal(companyForJob(empresas, 'nmq_min_str', 'gallup'), null);
  const pegada = [-58000, 15500, 'nmq_min_str', 'NAMIQ', 'farmington'];
  assert.equal(companyForJob([...empresas, pegada], 'nmq_min_str', 'gallup'), null);
  // token que no esta, sin datos
  assert.equal(companyForJob(empresas, 'xyz', 'gallup'), null);
  assert.equal(companyForJob(null, 'nmq_min_str', 'gallup'), null);
  assert.equal(companyForJob(empresas, '', 'gallup'), null);
});

test('companyRouteEnd y routeEndPoint: la ruta a la empresa termina en su entrada (reporte #52, 15-11)', () => {
  const { companyRouteEnd, routeEndPoint, COMPANY_ENTRY_MAX_M, gameGpsPlaces, gameGpsSaveCandidates } = require('./pure.js');
  // NBFC de Calais (ETS2): los muelles quedan a 61 m de la puerta de LkwLog y el
  // icono a 14 m de la calle que entra a NBFC
  const nbfc = [-30161, -4884, 'nbfc', 'NBFC', 'calais', -30243, -4911];
  assert.deepEqual(companyRouteEnd(nbfc), [-30243, -4911]);
  // sin icono aparte (mapa armado en la PC: x, z ya es el icono)
  assert.deepEqual(companyRouteEnd([-30055, -4910, 'lkwlog', 'LkwLog GmbH', 'calais']), [-30055, -4910]);
  // dos empresas iguales en la misma ciudad: el icono de una y los muelles de la
  // otra (bm_con_pln de Escobedo, 1,6 km), el punto de siempre
  const lejos = [0, 0, 'bm_con_pln', 'X', 'escobedo', COMPANY_ENTRY_MAX_M + 1, 0];
  assert.deepEqual(companyRouteEnd(lejos), [0, 0]);
  assert.deepEqual(companyRouteEnd([0, 0, 'a', 'A', 'c', COMPANY_ENTRY_MAX_M, 0]), [COMPANY_ENTRY_MAX_M, 0]);
  assert.deepEqual(companyRouteEnd([0, 0, 'a', 'A', 'c', null, 5]), [0, 0]);
  assert.equal(companyRouteEnd(null), null);
  assert.equal(companyRouteEnd(['x', 0]), null);
  // routeEndPoint: solo a la empresa del trabajo
  const dest = [-30161, -4884];
  assert.deepEqual(routeEndPoint(dest, { entrar: true, empresa: true, puerta: [-30243, -4911] }), [-30243, -4911]);
  assert.equal(routeEndPoint(dest, { entrar: true, empresa: false, puerta: [-30243, -4911] }), dest);
  assert.equal(routeEndPoint(dest, { entrar: true, empresa: true, puerta: null }), dest);
  assert.equal(routeEndPoint(dest, { entrar: true, empresa: true }), dest);
  assert.equal(routeEndPoint(dest, { empresa: true, puerta: [NaN, 1] }), dest);
  assert.equal(routeEndPoint(dest, null), dest);
  // las empresas que ofrece el panel con los km del GPS y la de la partida guardada
  const lugares = gameGpsPlaces({ companies: [nbfc], cities: { calais: 'Calais' } });
  assert.deepEqual(lugares[0].entry, [-30243, -4911]);
  assert.equal(lugares[0].x, -30161);
  const cand = gameGpsSaveCandidates({ savedAt: 5, waypoints: [], job: { srcCompany: 'nbfc', srcCity: 'calais' } },
    () => ({ x: -30161, z: -4884, token: 'nbfc', city: 'calais', entry: [-30243, -4911] }));
  assert.deepEqual(cand[0].entry, [-30243, -4911]);
});

test('approxNoticeKey: el cartel del centro de la ciudad dice por que (reporte #49)', () => {
  const { approxNoticeKey } = require('./pure.js');
  assert.equal(approxNoticeKey(null), null);
  assert.equal(approxNoticeKey({ approx: false, unknownCompany: true }), null);
  assert.equal(approxNoticeKey({ approx: true, market: 'external_contracts' }), 'destApprox');
  assert.equal(approxNoticeKey({ approx: true, market: 'quick_job', unknownCompany: true }), 'destApproxUnknown');
  assert.equal(approxNoticeKey({ approx: true, market: 'bus', unknownCompany: true }), 'busStationApprox');
});

test('turnReportBusLine: la tabla de paradas del cliente en el turn report (reporte #48, 13-11)', () => {
  const { turnReportBusLine, turnReportText, TURN_REPORT_BUS_CHARS } = require('./pure.js');
  const linea = {
    onJob: true, jobMarket: 'company_job',
    bus: { stage: 1, stages: 3, updates: 5, stops: [
      { type: 'city', id: 'oslo', name: 'Oslo', departureActual: 1000 },
      { type: 'city', id: 'linkoping', name: 'Linköping', arrivalActual: 1300, departureActual: 1310 },
      { type: 'city', id: 'liepaja', name: 'Liepāja', arrivalPlanned: 1900 },
      { type: 'city', id: 'kaunas', name: 'Kaunas' },
    ] },
  };
  assert.equal(turnReportBusLine(linea), 'Bus: stage 2 of 3, 5 updates: oslo -> linkoping (arrived) -> [liepaja] -> kaunas');
  // un mirador va con su tipo, y una etapa fuera de la tabla dice cual mando el cliente
  const turismo = { onJob: true, bus: { stage: 4, updates: 1, stops: [{ type: 'city', id: 'oulu' }, { type: 'viewpoints', id: 'fi_viitasaari' }, { type: 'city', id: 'oulu' }] } };
  assert.equal(turnReportBusLine(turismo), 'Bus: stage 2 of 2 (client sent 4), 1 updates: oulu -> viewpoints:fi_viitasaari -> [oulu]');
  // sin bus o sin trabajo, nada
  assert.equal(turnReportBusLine({ onJob: true }), null);
  assert.equal(turnReportBusLine({ ...linea, onJob: false }), null);
  assert.equal(turnReportBusLine(null), null);
  // una linea larga va alrededor de la parada que sigue, con las que quedan afuera contadas
  const larga = (stage) => ({ onJob: true, bus: { stage, stops: Array.from({ length: 30 }, (_, k) => ({ type: 'city', id: `ciudad_con_un_nombre_largo_${k}`, ...(k && k <= stage ? { arrivalActual: 100 + k } : {}) })) } });
  for (let stage = 0; stage < 29; stage++) {
    const corta = turnReportBusLine(larga(stage));
    assert.ok(corta.length <= TURN_REPORT_BUS_CHARS && corta.length > TURN_REPORT_BUS_CHARS / 2, `${stage}: ${corta.length}`);
    assert.ok(corta.includes(`[ciudad_con_un_nombre_largo_${stage + 1}]`), corta);
    assert.ok(corta.startsWith(`Bus: stage ${stage + 1} of 29`));
    const antes = Number((corta.match(/\((\d+) before\)/) || [0, 0])[1]);
    const despues = Number((corta.match(/\((\d+) after\)/) || [0, 0])[1]);
    assert.equal(antes + despues + corta.split(' -> ').length, 30, corta);
  }
  // en el medio se ven las dos puntas, y un nombre que solo no entra se corta
  assert.match(turnReportBusLine(larga(14)), /^Bus: stage 15 of 29: \(\d+ before\) .*\(\d+ after\)$/);
  const enorme = turnReportBusLine({ onJob: true, bus: { stage: 0, stops: [{ id: 'a'.repeat(300) }, { id: 'b'.repeat(500) }] } });
  assert.equal(enorme.length, TURN_REPORT_BUS_CHARS);
  assert.ok(enorme.endsWith('...'));
  // va despues de la linea del trabajo
  const base = { game: 'ets2', map: 'ets2', web: 'x', client: '1.5.40', truck: [1, 2], now: 1, items: [], formatTime: () => 'h' };
  const txt = turnReportText({ ...base, job: 'Job: market company_job', bus: turnReportBusLine(linea) });
  assert.ok(txt.includes('\nJob: market company_job\nBus: stage 2 of 3, 5 updates: '));
  assert.ok(!turnReportText(base).includes('Bus:'));
});

// --- La empresa virtual (VTC) de quien maneja (client/vtc.py) ---

test('vtcOf: lo que manda el cliente, acotado', () => {
  const { vtcOf } = require('./pure.js');
  const kl = { tag: 'KL', name: ' Kappa  Logistics ', color: '#3B9eff', mode: 'vtc' };
  assert.deepEqual(vtcOf(kl), { tag: 'KL', name: 'Kappa Logistics', color: '#3B9eff', mode: 'vtc' });
  assert.equal(vtcOf({ ...kl, color: 'red;background:url(x)' }).color, null);
  assert.equal(vtcOf({ ...kl, name: 7 }).name, '');
  assert.equal(vtcOf({ ...kl, name: 'x'.repeat(99) }).name.length, 40);
  for (const malo of [undefined, null, '', 'KL', 1, [], {}, { ...kl, tag: '<img>' }, { ...kl, tag: 'KL\n' }, { ...kl, tag: '' },
    { ...kl, tag: '123456789' }, { ...kl, mode: 'otro' }, { ...kl, mode: undefined }]) assert.equal(vtcOf(malo), null);
});

test('vtcChipView: con empresa y cliente conectado; al tocarlo pide el otro modo, explicito', () => {
  const { vtcChipView } = require('./pure.js');
  const kl = { tag: 'KL', name: 'Kappa Logistics', color: '#3b9eff', mode: 'vtc' };
  assert.deepEqual(vtcChipView(kl, true), { mode: 'vtc', label: '[KL]', titleKey: 'vtcChipTitle', company: '[KL] Kappa Logistics', color: '#3b9eff', next: 'personal' });
  assert.deepEqual(vtcChipView({ ...kl, mode: 'personal' }, true), { mode: 'personal', label: null, titleKey: 'vtcChipTitlePersonal', company: '[KL] Kappa Logistics', color: null, next: 'vtc' });
  assert.equal(vtcChipView({ ...kl, name: '' }, true).company, '[KL]');
  assert.equal(vtcChipView(null, true), null);
  for (const sinCliente of [false, null, undefined]) assert.equal(vtcChipView(kl, sinCliente), null);
});

test('createVtcModeRequest: hecho, no se pudo o no contesto', () => {
  const { createVtcModeRequest, VTC_MODE_TIMEOUT_MS } = require('./pure.js');
  const kl = (mode) => ({ tag: 'KL', name: '', color: null, mode });
  const p = createVtcModeRequest();
  // sin un pedido de aca, el cambio de otro dispositivo o su error no avisan nada
  assert.equal(p.pending(), null);
  assert.equal(p.onVtc(kl('personal')), false);
  assert.equal(p.onFail(), false);
  assert.equal(p.expired(1e9), false);
  p.start('personal', 1000);
  assert.equal(p.pending(), 'personal');
  assert.equal(p.onVtc(kl('vtc')), false); // otro client_status, con el modo de antes
  assert.equal(p.onVtc(null), false);
  assert.equal(p.onVtc(kl('personal')), true);
  assert.equal(p.pending(), null);
  assert.equal(p.onVtc(kl('personal')), false); // una vez sola
  p.start('vtc', 1000);
  assert.equal(p.onFail(), true);
  assert.equal(p.pending(), null);
  p.start('vtc', 1000);
  assert.equal(p.expired(1000 + VTC_MODE_TIMEOUT_MS - 1), false);
  assert.equal(p.expired(1000 + VTC_MODE_TIMEOUT_MS), true);
  assert.equal(p.pending(), null);
  assert.equal(p.expired(1e9), false);
});

test('vtcEventOf: el proximo evento que manda el cliente, acotado', () => {
  const { vtcEventOf, vtcEventPlaceLabel } = require('./pure.js');
  const raw = {
    id: 'c9b41d08-9c44-4a23-9af8-851781eff080', title: 'Sunday  convoy to Prague', game: 'ets2', map_variant: 'ets2',
    place: 'tmp', server: 'Simulation 1', starts_at: '2026-12-09T21:00:00Z', ends_at: '2026-12-09T23:00:00Z',
    meetup: { city: 'berlin', city_name: 'Berlin', company: 'df_hafen', company_name: 'Deutsche Frachthäfen', x: 10500, z: -9000.5 },
    dest: { city: 'praha', city_name: 'Prague', company: null, company_name: null, x: null, z: null },
    convoy_code: 'TKMMER', answer: 'going', attendance_window: { before_min: 60, after_min: 90 },
  };
  const ev = vtcEventOf(raw);
  assert.equal(ev.title, 'Sunday convoy to Prague');
  assert.equal(ev.startMs, Date.UTC(2026, 11, 9, 21, 0));
  assert.equal(ev.endMs - ev.startMs, 2 * 3600 * 1000);
  assert.deepEqual(ev.meetup, { city: 'berlin', cityName: 'Berlin', company: 'df_hafen', companyName: 'Deutsche Frachthäfen', x: 10500, z: -9000.5 });
  assert.equal(ev.dest.x, null);
  assert.equal(vtcEventPlaceLabel(ev.meetup), 'Berlin (Deutsche Frachthäfen)');
  assert.equal(vtcEventPlaceLabel(ev.dest), 'Prague');
  assert.equal(ev.convoyCode, 'TKMMER');
  assert.equal(ev.place, 'tmp');
  assert.equal(ev.server, 'Simulation 1');
  assert.equal(ev.answer, 'going');
  assert.equal(ev.afterMin, 90);
  // Lo raro se cae a lo seguro, y lo que no se entiende no es un evento.
  const raro = vtcEventOf({ ...raw, convoy_code: 'tkmmer', place: 'lan', answer: 'quizas', server: 7,
    attendance_window: { before_min: 1.5, after_min: 9999 }, meetup: { ...raw.meetup, x: Infinity, company: 'Mal!' } });
  assert.equal(raro.convoyCode, null);
  assert.equal(raro.place, 'convoy');
  assert.equal(raro.answer, null);
  assert.equal(raro.server, null);
  assert.equal(raro.beforeMin, 60);
  assert.equal(raro.afterMin, 90);
  assert.equal(raro.meetup.x, null);
  assert.equal(raro.meetup.company, null);
  assert.equal(raro.meetup.companyName, null);
  for (const cambio of [{ id: 'x' }, { game: 'fs22' }, { title: '  ' }, { starts_at: 'manana' }, { ends_at: '2026-12-09T20:00:00Z' },
    { meetup: null }, { dest: { city: 'Praha!' } }, { answer: 'no' }]) {
    assert.equal(vtcEventOf({ ...raw, ...cambio }), null, JSON.stringify(cambio));
  }
  assert.equal(vtcEventOf(null), null);
  assert.equal(vtcEventOf('x'), null);
});

test('vtcEventView: cuenta regresiva, en curso, hasta cuando sirve ir y el aviso de media hora', () => {
  const { vtcEventView, VTC_EVENT_TOAST_MS } = require('./pure.js');
  const min = 60000;
  const ev = { startMs: 1000 * min, endMs: 1120 * min, afterMin: 90 };
  assert.deepEqual(vtcEventView(ev, 900 * min), { phase: 'soon', minutes: 100, canGo: true, toast: false });
  assert.equal(vtcEventView(ev, 1000 * min - VTC_EVENT_TOAST_MS - 1).toast, false);
  assert.equal(vtcEventView(ev, 1000 * min - VTC_EVENT_TOAST_MS).toast, true);
  assert.equal(vtcEventView(ev, 1000 * min - 1000).minutes, 1); // en 1 min hasta que empieza
  assert.deepEqual(vtcEventView(ev, 1010.5 * min), { phase: 'live', minutes: 10, canGo: true, toast: false });
  assert.equal(vtcEventView(ev, 1090 * min).canGo, false); // el trabajo ya no contaria
  assert.equal(vtcEventView(ev, 1119 * min).phase, 'live');
  assert.equal(vtcEventView(ev, 1120 * min), null);
  assert.equal(vtcEventView(null, 0), null);
});

test('createVtcJobNotice: "este trabajo es personal", una vez por trabajo tomado', () => {
  const { createVtcJobNotice } = require('./pure.js');
  const personal = { tag: 'KL', name: '', color: null, mode: 'personal' };
  const propia = { ...personal, mode: 'vtc' };
  const libre = { game: 'ets2', onJob: false, event: {} };
  const job = { game: 'ets2', onJob: true, citySrcId: 'berlin', cityDstId: 'lyon', cityDst: 'Lyon', cargo: 'Cheese', plannedDistanceKm: 900, jobIncome: 20000, event: {} };
  const otro = { ...job, cityDstId: 'wien', cityDst: 'Wien' };
  const entrega = { ...job, event: { jobDelivered: true } };

  let a = createVtcJobNotice();
  assert.equal(a.push(libre, personal), false);
  assert.equal(a.push(job, personal), true);
  assert.equal(a.push(job, personal), false); // el mismo, en cada dato
  assert.equal(a.push(libre, personal), false); // volver a cargar la partida
  assert.equal(a.push(job, personal), false);
  assert.equal(a.push(otro, personal), true); // otro trabajo
  assert.equal(a.push({ ...otro, event: { jobCancelled: true } }, personal), false);
  assert.equal(a.push(libre, personal), false);
  assert.equal(a.push(otro, personal), true); // el mismo viaje otra vez, despues de cancelar

  // con los trabajos para la empresa, nada; y pasar a personal en el medio es a proposito
  a = createVtcJobNotice();
  a.push(libre, propia);
  assert.equal(a.push(job, propia), false);
  assert.equal(a.push(job, personal), false);
  assert.equal(a.push(entrega, personal), false);
  assert.equal(a.push(libre, personal), false);
  assert.equal(a.push(job, personal), true);

  // abrir la pagina en medio de un trabajo no es tomarlo
  a = createVtcJobNotice();
  assert.equal(a.push(job, personal), false);
  assert.equal(a.push(job, personal), false);
  assert.equal(a.push(otro, personal), true);

  // sin empresa no se mira nada: la que llega con el trabajo tomado no avisa
  a = createVtcJobNotice();
  assert.equal(a.push(libre, null), false);
  assert.equal(a.push(job, null), false);
  assert.equal(a.push(job, personal), false);

  // onJob sin el resto todavia (los primeros datos de un trabajo) espera; un cliente sin onJob, nunca
  a = createVtcJobNotice();
  a.push(libre, personal);
  assert.equal(a.push({ game: 'ets2', onJob: true, event: {} }, personal), false);
  assert.equal(a.push(job, personal), true);
  a = createVtcJobNotice();
  a.push({ game: 'ets2' }, personal);
  assert.equal(a.push({ ...job, onJob: undefined }, personal), false);
  assert.equal(a.push(null, personal), false);
});

test('createVtcJobNotice: un bus cambia de destino en cada parada y sigue siendo el mismo trabajo', () => {
  const { createVtcJobNotice, vtcJobKey } = require('./pure.js');
  const personal = { tag: 'KL', name: '', color: null, mode: 'personal' };
  const bus = (stage, fin = 'lyon') => ({ game: 'ets2', onJob: true, event: {}, plannedDistanceKm: 700, jobIncome: 9000, cityDstId: ['wien', 'graz', fin][stage], cityDst: 'x',
    bus: { stage, stages: 3, stops: ['berlin', 'wien', 'graz', fin].map(id => ({ type: 'city', id, name: id })) } });
  const a = createVtcJobNotice();
  a.push({ game: 'ets2', onJob: false, event: {} }, personal);
  assert.equal(a.push(bus(0), personal), true);
  assert.equal(a.push(bus(1), personal), false);
  assert.equal(a.push(bus(2), personal), false);
  assert.equal(a.push(bus(0, 'roma'), personal), true);
  assert.equal(vtcJobKey({ game: 'ets2', onJob: false }), null);
});

test('los textos de la empresa virtual estan en los ocho idiomas', () => {
  const fs = require('fs');
  const vm = require('vm');
  const ctx = vm.createContext({});
  for (const f of ['i18n_en_es.js', 'i18n.js']) vm.runInContext(fs.readFileSync(require('path').join(__dirname, f), 'utf8'), ctx);
  const textos = vm.runInContext('({ ...TRANSLATIONS, ...TRANSLATIONS_EXTRA })', ctx);
  const conVtc = ['vtcChipTitle', 'vtcChipTitlePersonal', 'vtcModeNow', 'vtcModeNowPersonal', 'vtcJobPersonal'];
  assert.equal(Object.keys(textos).length, 8);
  for (const [lang, d] of Object.entries(textos)) {
    for (const clave of [...conVtc, 'vtcPersonal', 'vtcJobCount', 'vtcModeFailed']) assert.ok(d[clave], `${lang}: ${clave}`);
    for (const clave of conVtc) assert.ok(d[clave].includes('{vtc}'), `${lang}: ${clave}`);
    if (lang !== 'en') assert.notEqual(d.vtcModeFailed, textos.en.vtcModeFailed, lang);
  }
});

// Trabajo de bus del DLC Coaches como lo manda el cliente (client/trabajo_bus.py),
// el del primer game.log.txt visto (12-11): turismo Oulu -> mirador de
// Viitasaari -> Oulu.
const BUS_DE_TURISMO = {
  stage: 0, stages: 2, updates: 1,
  stops: [
    { type: 'city', id: 'oulu', name: 'Oulu', departurePlanned: 256620, boardingPlanned: 25 },
    { type: 'viewpoints', id: 'pocviitasaar', name: 'Viitasaari', arrivalPlanned: 256880, departurePlanned: 257000 },
    { type: 'city', id: 'oulu', name: 'Oulu', arrivalPlanned: 257250, alightingPlanned: 25 },
  ],
};
const MIRADORES = { pocviitasaar: [43560, -73398, 'Viitasaari'] };
// Las terminales de ETS2 1.62.3 (BusStop del mapa): la de Oulu, a 11 m de
// donde arranco el trabajo del log real; Joensuu tiene ademas un punto de
// turismo aparte.
const TERMINALES = { lines: { oulu: [41338, -82372], joensuu: [55088, -71260] }, tourist: { joensuu: [57167, -69782], lulea: [33366, -85131] } };
const ciudadesBus = (id, nombre) => ({ oulu: { X: 40223, Y: -83629 }, viitasaari_mod: { X: 1, Y: 2 } })[id]
  || (nombre === 'Viitasaari' ? { X: 1, Y: 2 } : null);

test('busJobOf: la proxima parada del trabajo de bus, y nada sin bus o con un cliente viejo', () => {
  const { busJobOf } = require('./pure.js');
  const bus = busJobOf({ onJob: true, bus: BUS_DE_TURISMO });
  assert.equal(bus.stage, 0);
  assert.equal(bus.stages, 2);
  assert.equal(bus.nextIndex, 1);
  assert.equal(bus.next.id, 'pocviitasaar');
  // una etapa de mas (el juego al terminar) no se sale de la lista
  assert.equal(busJobOf({ onJob: true, bus: { ...BUS_DE_TURISMO, stage: 5 } }).next.name, 'Oulu');
  assert.equal(busJobOf({ onJob: false, bus: BUS_DE_TURISMO }), null);
  assert.equal(busJobOf({ onJob: true }), null);
  assert.equal(busJobOf({ onJob: true, bus: { stage: 0, stops: [BUS_DE_TURISMO.stops[0]] } }), null);
  assert.equal(busJobOf(null), null);
});

test('busStopPlace: el mirador exacto por el id del album; la ciudad al centro; un mirador que falta no se busca entre las ciudades', () => {
  const { busStopPlace } = require('./pure.js');
  const [oulu, viitasaari] = BUS_DE_TURISMO.stops;
  assert.deepEqual(busStopPlace(viitasaari, MIRADORES, ciudadesBus), { x: 43560, z: -73398, approx: false });
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus), { x: 40223, z: -83629, approx: true });
  // ProMods sin ese mirador: no a la "Viitasaari" que encuentre por nombre
  assert.equal(busStopPlace(viitasaari, {}, ciudadesBus), null);
  assert.equal(busStopPlace(viitasaari, undefined, ciudadesBus), null);
  assert.equal(busStopPlace({ type: 'city', id: 'nada', name: 'Nada' }, MIRADORES, ciudadesBus), null);
  assert.equal(busStopPlace(null, MIRADORES, ciudadesBus), null);
});

test('busStopPlace: una ciudad con terminal en los POIs va a la terminal; sin terminal, al centro como antes', () => {
  const { busStopPlace } = require('./pure.js');
  const [oulu, viitasaari] = BUS_DE_TURISMO.stops;
  const enOulu = { x: 41338, z: -82372, approx: false, terminal: true };
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus, TERMINALES), enOulu);
  // sin findCity tambien: la terminal no necesita la lista de ciudades
  assert.deepEqual(busStopPlace(oulu, MIRADORES, null, TERMINALES), enOulu);
  // turismo en una ciudad sin punto de turismo aparte: la terminal (Oulu, log real)
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus, TERMINALES, true), enOulu);
  // con punto de turismo aparte: la linea a la terminal, el turismo a su punto
  const joensuu = { type: 'city', id: 'joensuu', name: 'Joensuu' };
  assert.deepEqual(busStopPlace(joensuu, {}, null, TERMINALES), { x: 55088, z: -71260, approx: false, terminal: true });
  assert.deepEqual(busStopPlace(joensuu, {}, null, TERMINALES, true), { x: 57167, z: -69782, approx: false, terminal: true });
  // una ciudad con solo punto de turismo: ese, tambien para una linea
  assert.deepEqual(busStopPlace({ type: 'city', id: 'lulea' }, {}, null, TERMINALES), { x: 33366, z: -85131, approx: false, terminal: true });
  // el mirador sigue por su id, aunque haya terminales
  assert.deepEqual(busStopPlace(viitasaari, MIRADORES, ciudadesBus, TERMINALES), { x: 43560, z: -73398, approx: false });
  // una ciudad sin terminal (o POIs viejos, o una fila rota) cae al centro
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus, { lines: { tampere: [1, 2] } }), { x: 40223, z: -83629, approx: true });
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus, { lines: undefined, tourist: undefined }), { x: 40223, z: -83629, approx: true });
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus, undefined), { x: 40223, z: -83629, approx: true });
  assert.deepEqual(busStopPlace(oulu, MIRADORES, ciudadesBus, { lines: { oulu: [null, 3] } }), { x: 40223, z: -83629, approx: true });
  // un id que es el nombre de algo del objeto no es una terminal
  assert.equal(busStopPlace({ type: 'city', id: 'constructor' }, {}, null, TERMINALES), null);
  // un mirador que el mapa no tiene no se busca entre las terminales
  assert.equal(busStopPlace({ type: 'viewpoints', id: 'oulu' }, {}, ciudadesBus, TERMINALES), null);
});

test('busStopList: las terminales de linea y las de turismo de los POIs, para el mapa y el buscador', () => {
  const { busStopList } = require('./pure.js');
  const pois = { busStations: TERMINALES.lines, busTouristStops: TERMINALES.tourist };
  assert.deepEqual(busStopList(pois), [
    { x: 41338, z: -82372, city: 'oulu', tourist: false },
    { x: 55088, z: -71260, city: 'joensuu', tourist: false },
    { x: 57167, z: -69782, city: 'joensuu', tourist: true },
    { x: 33366, z: -85131, city: 'lulea', tourist: true },
  ]);
  // POIs de antes de la 1.62.3 (o de ATS): ninguna
  assert.deepEqual(busStopList({ companies: [] }), []);
  assert.deepEqual(busStopList(null), []);
  // una fila rota no va
  assert.deepEqual(busStopList({ busStations: { oulu: [null, 3], tampere: 'x', pori: [1, 2] }, busTouristStops: 7 }),
    [{ x: 1, z: 2, city: 'pori', tourist: false }]);
});

test('gameGpsGuessList: la terminal de un trabajo de bus elegido en el mapa, con empresas a la misma distancia (Discord 14-11)', () => {
  const { gameGpsGuessList } = require('./pure.js');
  // Un trabajo de linea o de turismo se elige en el mapa y se toma en la terminal:
  // hasta ahi, sin trabajo en la telemetria y el GPS del juego a 12 km.
  const empresas = [['a', 12.1], ['b', 12.3], ['c', 11.8], ['d', 12.4], ['lejos', 20]].map(([company, km]) => ({ company, km }));
  const terminal = { group: 'bus', city: 'tallinn', km: 12.2 };
  // cuatro empresas no dicen nada, pero la terminal sigue saliendo
  assert.deepEqual(gameGpsGuessList([...empresas, terminal], 12), [terminal]);
  // con tres, todas, la mas parecida primero
  assert.deepEqual(gameGpsGuessList([...empresas.slice(0, 3), terminal], 12).map(f => f.company || f.city), ['a', 'c', 'tallinn', 'b']);
  // y mas de tres terminales tampoco
  const terminales = [12, 12.1, 12.2, 11.9].map((km, i) => ({ group: 'bus', city: `t${i}`, km }));
  assert.deepEqual(gameGpsGuessList([empresas[0], ...terminales], 12).map(f => f.company), ['a']);
});

test('gameGpsPlaces: empresas, terminales y lugares del Atlas para el GPS del juego sin trabajo (Reddit 14-11)', () => {
  const { gameGpsPlaces, gameGpsGuessList } = require('./pure.js');
  const pois = {
    companies: [[10, 20, 'bnr', 'BNR', 'palmas'], [null, 3, 'roto', 'Roto', 'x']],
    cities: { palmas: 'Palmas', joensuu: 'Joensuu' },
    busStations: { joensuu: [55088, -71260] },
    atlas: [[-1000, 500, 't', 'Welcome to Utah'], [-900, 600, 'p', 'Arches'], ['x', 1, 't', 'Roto']],
  };
  const textos = { busStation: 'Bus station', busTourist: 'Tourist bus stop', atlasTouristBoard: 'Tourist Board', atlasPoi: 'Point of Interest' };
  assert.deepEqual(gameGpsPlaces(pois, textos), [
    { x: 10, z: 20, name: 'BNR', sub: 'Palmas', group: 'company', yard: true, entry: [10, 20] },
    { x: 55088, z: -71260, name: 'Bus station', sub: 'Joensuu', group: 'bus', yard: true },
    // a un lugar del Atlas se entra como a una parada, no como al patio de una empresa
    { x: -1000, z: 500, name: 'Welcome to Utah', sub: 'Tourist Board', group: 'atlas', yard: false },
    { x: -900, z: 600, name: 'Arches', sub: 'Point of Interest', group: 'atlas', yard: false },
  ]);
  // POIs sin Atlas (ETS2) o sin nada
  assert.equal(gameGpsPlaces({ companies: [] }, textos).length, 0);
  assert.deepEqual(gameGpsPlaces(null, textos), []);
  // el Atlas en su grupo: con cuatro empresas a la misma distancia, el cartel sigue saliendo
  const halladas = ['a', 'b', 'c', 'd'].map(name => ({ name, group: 'company', km: 30 }))
    .concat([{ name: 'Welcome to Utah', group: 'atlas', km: 30.2 }]);
  assert.deepEqual(gameGpsGuessList(halladas, 30).map(f => f.name), ['Welcome to Utah']);
});

test('gameGpsSaveCandidates: una cola de waypoints por cada uno ya pasado, y el remolque del trabajo elegido (Discord 15-11)', () => {
  const { gameGpsSaveCandidates } = require('./pure.js');
  const gg = { savedAt: 1700000000, waypoints: [[10, 20], [30, 40], [50, 60]], job: null, jobActive: false };
  const c = gameGpsSaveCandidates(gg, null);
  assert.equal(c.length, 3);
  assert.deepEqual(c[0], { x: 50, z: 60, via: [[10, 20], [30, 40]], kind: 'dest', skipped: 0, key: 'gamegps:1700000000:50,60', gameGps: true });
  assert.deepEqual(c[2].via, []);
  assert.equal(c[2].skipped, 2);
  // el mismo destino con menos paradas: la misma clave (la barra de progreso no vuelve a empezar)
  assert.equal(c[1].key, c[0].key);
  // el trabajo elegido: a la empresa de origen, si los POIs la tienen
  const job = { srcCompany: 'tradeaux', srcCity: 'berlin', dstCompany: 'posped', dstCity: 'praha', market: 'freight_market' };
  const empresas = (j) => (j.srcCompany === 'tradeaux' ? { x: 1, z: 2, token: 'tradeaux', city: 'berlin' } : null);
  const conTrabajo = gameGpsSaveCandidates({ savedAt: 5, waypoints: [], job }, empresas);
  assert.deepEqual(conTrabajo, [{ x: 1, z: 2, via: [], kind: 'pickup', skipped: 0, key: 'gamegps:5:pickup:tradeaux@berlin', gameGps: true }]);
  assert.deepEqual(gameGpsSaveCandidates({ savedAt: 5, waypoints: [], job: { ...job, srcCompany: 'otra' } }, empresas), []);
  // un cliente viejo (sin gameGps), o datos rotos
  assert.deepEqual(gameGpsSaveCandidates(undefined, empresas), []);
  assert.deepEqual(gameGpsSaveCandidates({ waypoints: [[1, 2]] }, empresas), []);
  assert.equal(gameGpsSaveCandidates({ savedAt: 1, waypoints: [[1, 'x'], [3, 4]] }, null).length, 1);
});

test('gameGpsSaveJobCandidates: con trabajo, los waypoints de la partida como paradas antes de la entrega', () => {
  const { gameGpsSaveJobCandidates, gameGpsSavePick } = require('./pure.js');
  const entrega = { x: 1000, z: 1000 };
  // una estacion de servicio en el camino: con ella, o ya pasada (ninguna parada)
  const c = gameGpsSaveJobCandidates({ savedAt: 9, waypoints: [[100, 100]] }, entrega);
  assert.deepEqual(c, [{ via: [[100, 100]], skipped: 0 }, { via: [], skipped: 1 }]);
  // el ultimo waypoint pegado a la entrega es la entrega misma
  const conDestino = gameGpsSaveJobCandidates({ savedAt: 9, waypoints: [[100, 100], [1100, 1050]] }, entrega);
  assert.deepEqual(conDestino.map(x => x.via), [[[100, 100]], []]);
  // sin waypoints en la partida (o sin partida, o sin destino), nada que agregar
  assert.deepEqual(gameGpsSaveJobCandidates({ savedAt: 9, waypoints: [] }, entrega), []);
  assert.deepEqual(gameGpsSaveJobCandidates(null, entrega), []);
  assert.deepEqual(gameGpsSaveJobCandidates({ savedAt: 9, waypoints: [[1, 2]] }, null), []);
  // gana lo que coincide con el GPS: con la parada si el GPS la cuenta, sin ella si no
  assert.deepEqual(gameGpsSavePick([{ ...c[0], km: 212 }, { ...c[1], km: 200 }], 211.5).via, [[100, 100]]);
  assert.deepEqual(gameGpsSavePick([{ ...c[0], km: 212 }, { ...c[1], km: 200 }], 200.2).via, []);
  // una de recien tambien: lejos de la ruta la parada no coincide sin estar en el GPS
  assert.deepEqual(gameGpsSavePick([{ ...c[0], km: 212 }, { ...c[1], km: 200 }], 200.2, { fresh: true }).via, []);
});

test('gameGpsSavePick: una estacion en el camino, con la partida de recien, queda aunque nuestra escala erre (Discord 11-12)', () => {
  const { gameGpsSaveJobCandidates, gameGpsSavePick } = require('./pure.js');
  const c = gameGpsSaveJobCandidates({ savedAt: 9, waypoints: [[100, 100]] }, { x: 1000, z: 1000 });
  // El GPS del juego: 300 km con la estacion. La nuestra sale 1 % mas larga (303,0) y
  // la estacion suma 1,5 km: sin ella, 301,5 queda mas cerca de los 300.
  const halladas = [{ ...c[0], km: 303.0 }, { ...c[1], km: 301.5 }];
  assert.deepEqual(gameGpsSavePick(halladas, 300).via, [], 'por el mas parecido se perdia');
  assert.deepEqual(gameGpsSavePick(halladas, 300, { fresh: true }).via, [[100, 100]]);
  // con la nuestra mas corta ya ganaba
  assert.deepEqual(gameGpsSavePick([{ ...c[0], km: 297.5 }, { ...c[1], km: 296 }], 300).via, [[100, 100]]);
  // de recien y sin coincidir, nada; y sin waypoints que tomar, la que coincide
  assert.equal(gameGpsSavePick([{ ...c[0], km: 330 }], 300, { fresh: true }), null);
  assert.deepEqual(gameGpsSavePick([{ ...c[0], km: 330 }, { ...c[1], km: 301 }], 300, { fresh: true }).via, []);
  // sin trabajo: los mismos waypoints antes del destino, y el remolque del trabajo elegido
  // compite por lo parecido (los dos se saltean 0)
  const sinTrabajo = [{ kind: 'dest', skipped: 0, km: 120.9 }, { kind: 'dest', skipped: 1, km: 120.2 }, { kind: 'pickup', skipped: 0, km: 120.4 }];
  assert.equal(gameGpsSavePick(sinTrabajo, 120, { fresh: true }).kind, 'pickup');
  assert.equal(gameGpsSavePick(sinTrabajo.slice(0, 2), 120, { fresh: true }).skipped, 0);
});

test('createGameGpsSaveArrival: de recien solo la partida que cambio con la pestana abierta y el camion cerca', () => {
  const { createGameGpsSaveArrival, GAME_GPS_SAVE_FRESH_M } = require('./pure.js');
  const a = createGameGpsSaveArrival();
  // la primera que ve la pestana puede ser de ayer (el cliente lee la ultima al arrancar)
  a.push(100, [0, 0]);
  assert.equal(a.fresh(100, [0, 0]), false);
  // F5: cambia la fecha con la pestana abierta
  a.push(160, [10, 0]);
  a.push(160, [40, 0]); // los datos siguientes no la mueven
  assert.equal(a.fresh(160, [40, 0]), true);
  assert.equal(a.fresh(160, [10 + GAME_GPS_SAVE_FRESH_M + 1, 0]), false, 'el camion ya anduvo (el remolque enganchado)');
  assert.equal(a.fresh(100, [10, 0]), false, 'otra partida');
  // sin partida en el medio (el ajuste apagado, el juego en el menu): la que vuelve no es de recien
  a.push(null, [10, 0]);
  a.push(200, [10, 0]);
  assert.equal(a.fresh(200, [10, 0]), false);
  // sin posicion al llegar, tampoco
  a.push(260, null);
  assert.equal(a.fresh(260, [10, 0]), false);
  a.push(300, [5, 5]);
  assert.equal(a.fresh(300, [5, 5]), true);
  assert.equal(a.fresh(300, null), false);
});

test('gameGpsSavePick: gana el que coincide con los km del GPS, y la partida vieja no', () => {
  const { gameGpsSavePick, gameGpsSaveMatches, gameGpsSaveStale } = require('./pure.js');
  // camion pasado del primer waypoint por 2 km: con el, 4 km de mas (ir y volver); sin el, lo del GPS
  const pasado = [{ skipped: 0, km: 104.2 }, { skipped: 1, km: 100.3 }, { skipped: 2, km: 61 }];
  assert.equal(gameGpsSavePick(pasado, 100).skipped, 1);
  // todavia antes del primero: con el
  assert.equal(gameGpsSavePick([{ skipped: 0, km: 100.4 }, { skipped: 1, km: 92 }], 100).skipped, 0);
  // el GPS ya va a otro lado: nada
  assert.equal(gameGpsSavePick([{ skipped: 0, km: 40 }], 100), null);
  assert.equal(gameGpsSavePick([{ skipped: 0, km: null }], 100), null);
  assert.equal(gameGpsSavePick([], 100), null);
  // margen: 1 km de cerca, 5 % de lejos
  assert.equal(gameGpsSaveMatches(3.9, 3), true);
  assert.equal(gameGpsSaveMatches(4.1, 3), false);
  assert.equal(gameGpsSaveMatches(209, 200), true);
  assert.equal(gameGpsSaveMatches(211, 200), false);
  assert.equal(gameGpsSaveMatches(10, 0), false);
  // el GPS cambio: los km saltan sin que salte el camion
  assert.equal(gameGpsSaveStale(100, 99.98, 25), false); // andando
  assert.equal(gameGpsSaveStale(100, 140, 0), true); // destino mas lejos
  assert.equal(gameGpsSaveStale(100, 20, 0), true); // o mas cerca
  assert.equal(gameGpsSaveStale(100, 40, 30000), false); // un ferry
  assert.equal(gameGpsSaveStale(0, 40, 0), false);
  // Datos de a rafagas (pestana en segundo plano): lo que anduvo el camion, a 1:20, no es otro GPS
  assert.equal(gameGpsSaveStale(100, 90, 504), false); // 15 s a 121 km/h: 504 m de mundo, 10 km del GPS
  assert.equal(gameGpsSaveStale(20, 19.33, 33.6), false); // un dato por segundo, cerca del final
  assert.equal(gameGpsSaveStale(20, 30, 33.6), true); // andando, el GPS a otro lado
  assert.equal(gameGpsSaveStale(100, 140, 34), true);
});

test('createGameGpsViaCheck: un waypoint del juego que el GPS ya no cuenta se prueba sacar una vez (reporte #57)', () => {
  const { createGameGpsViaCheck, gameGpsViaTails, gameGpsSavePick, GAME_GPS_VIA_RECHECK_MS } = require('./pure.js');
  const chk = createGameGpsViaCheck();
  chk.reset('k1');
  // con el waypoint coincide (2.754 contra 2.807 del juego, dentro del 5 %): nada
  for (let t = 0; t < 20000; t += 1000) assert.equal(chk.push('k1', 2754.1, 2807, t), false);
  // paso de largo por la estacion: 2.875 contra 2.708. Espera a que el GPS del
  // juego tenga su ruta nueva (si el waypoint sigue ahi, sus km suben)
  const veces = [];
  for (let t = 30000; t < 45000; t += 1000) veces.push(chk.push('k1', 2875.1, 2708.4, t));
  const primera = veces.indexOf(true);
  assert.ok(primera >= 2, 'no en el primer dato');
  assert.ok(primera * 1000 >= GAME_GPS_VIA_RECHECK_MS, 'despues de unos segundos');
  assert.equal(veces.filter(Boolean).length, 1, 'una sola vez por ruta');
  // si el juego vuelve a coincidir antes, se empieza a contar de nuevo
  chk.reset('k2');
  assert.equal(chk.push('k2', 2875.1, 2708.4, 0), false);
  assert.equal(chk.push('k2', 2875.1, 2708.4, 1000), false);
  assert.equal(chk.push('k2', 2875.1, 2870, 2000), false); // el GPS del juego tambien volvio a buscarlo
  for (let t = 3000; t < 7000; t += 1000) assert.equal(chk.push('k2', 2875.1, 2708.4, t), false);
  assert.equal(chk.push('k2', 2875.1, 2708.4, 9000), true);
  // otra ruta (otra clave), sin GPS del juego, sin clave: nada
  chk.reset('k3');
  for (let t = 0; t < 20000; t += 1000) {
    assert.equal(chk.push('otra', 2875.1, 2708.4, t), false);
    assert.equal(chk.push('k3', 2875.1, 0, t), false);
  }
  chk.reset(null);
  for (let t = 0; t < 20000; t += 1000) assert.equal(chk.push(null, 2875.1, 2708.4, t), false);
  // la ruta se mide solo cuando toca (cada segundo), no en cada dato
  chk.reset('k4');
  let medidas = 0;
  for (let t = 0; t < 3000; t += 250) chk.push('k4', () => { medidas += 1; return 2754; }, 2807, t);
  assert.equal(medidas, 3);
  // las colas sin los primeros, y la que coincide: sin la estacion, 2.498 contra 2.575
  assert.deepEqual(gameGpsViaTails([[33704, 46531]]), [{ via: [], skipped: 1 }]);
  assert.deepEqual(gameGpsViaTails([[1, 2], [3, 4]]).map(c => c.via), [[[3, 4]], []]);
  assert.deepEqual(gameGpsViaTails(null), []);
  assert.deepEqual(gameGpsSavePick([{ via: [], skipped: 1, km: 2497.8 }], 2574.5).via, []);
  // si sin ellos tampoco coincide, quedan como estaban (gameGpsViaRecheck no toca nada)
  assert.equal(gameGpsSavePick([{ via: [], skipped: 1, km: 2000 }], 2574.5), null);
});

test('routeChangeReason: sacar un waypoint del juego que ya no cuenta se dice aparte (reporte #57)', () => {
  const { routeChangeReason, ROUTE_CHANGE_REASONS } = require('./pure.js');
  const base = { prevKey: 'dest:a@b|33704,46531;1,2', prevTarget: 'dest:a@b', key: 'dest:a@b|1,2', target: 'dest:a@b', forced: null, offRoute: false, far: false, recheck: false };
  assert.equal(routeChangeReason(base), 'waypoints');
  assert.equal(routeChangeReason({ ...base, forced: 'game_gps_via' }), 'game_gps_via');
  assert.ok(ROUTE_CHANGE_REASONS.game_gps_via);
  // un cambio de destino le sigue ganando
  assert.equal(routeChangeReason({ ...base, target: 'dest:c@d', forced: 'game_gps_via' }), 'destination');
});

test('busRouteTarget: la ruta va a la proxima parada, con una clave por parada', () => {
  const { busRouteTarget, followGameRoute } = require('./pure.js');
  const a = busRouteTarget({ onJob: true, bus: BUS_DE_TURISMO }, MIRADORES, ciudadesBus);
  assert.deepEqual(a, { x: 43560, z: -73398, kind: 'dest', bus: true, key: 'bus:1:pocviitasaar' });
  const b = busRouteTarget({ onJob: true, bus: { ...BUS_DE_TURISMO, stage: 1 } }, MIRADORES, ciudadesBus);
  assert.deepEqual(b, { x: 40223, z: -83629, kind: 'dest', bus: true, key: 'bus:2:oulu', approx: true, market: 'bus' });
  assert.equal(busRouteTarget({ onJob: true, bus: BUS_DE_TURISMO }, {}, ciudadesBus), null);
  assert.equal(busRouteTarget({ onJob: true, cityDst: 'Oulu' }, MIRADORES, ciudadesBus), null);
  // con la terminal de Oulu en los POIs: exacta, sin el aviso del centro
  const t = busRouteTarget({ onJob: true, bus: { ...BUS_DE_TURISMO, stage: 1 } }, MIRADORES, ciudadesBus, TERMINALES);
  assert.deepEqual(t, { x: 41338, z: -82372, kind: 'dest', bus: true, key: 'bus:2:oulu', terminal: true });
  assert.equal(followGameRoute(t, 0, 'fastest'), false);
  // el mercado del trabajo elige entre la terminal y el punto de turismo
  const aJoensuu = { stage: 0, stops: [BUS_DE_TURISMO.stops[0], { type: 'city', id: 'joensuu', name: 'Joensuu' }] };
  assert.equal(busRouteTarget({ onJob: true, jobMarket: 'company_job', bus: aJoensuu }, {}, null, TERMINALES).x, 55088);
  assert.equal(busRouteTarget({ onJob: true, jobMarket: 'tourist_job', bus: aJoensuu }, {}, null, TERMINALES).x, 57167);
  // el GPS del juego va por todas las paradas hasta el final: no se lo sigue
  assert.equal(followGameRoute(a, 0, 'fastest'), false);
  assert.equal(followGameRoute({ ...a, bus: false }, 0, 'fastest'), true);
});

test('busStopArcs: la parada armada sobre una calle termina en esa calle, no en la calzada contraria ni en otra calle (16-11)', () => {
  const { busStopArcs, busStopRoadPoint, findArcRoute, BUS_STOP_ARC_M } = require('./pure.js');
  // Como la terminal de Stuttgart (ETS2, -5230,9775): una calle de una mano al
  // oeste (0 -> 1, z = 0) con la parada al norte, la calzada de vuelta al este
  // 20 m al sur (2 -> 3) con los retornos en las puntas (1 -> 2, 3 -> 0), y una
  // calle de doble mano 30 m al norte (4 - 5).
  const nodos = [[1000, 0], [0, 0], [0, 20], [1000, 20], [400, -30], [600, -30]];
  const aristas = [
    { a: 0, b: 1, uno: true }, { a: 2, b: 3, uno: true }, { a: 4, b: 5 },
    { a: 1, b: 2, uno: true }, { a: 3, b: 0, uno: true },
  ];
  const { g, opts } = grafoDePrueba(nodos, aristas);
  const aristasDe = (arcos) => arcos.map(c => g.adjEdge[c.arc]).sort();
  // Desde el punto de su calle (pois.py, [x, z, xc, zc]): solo esa calle, en su sentido
  const enLaCalle = busStopArcs(g, 500, 0);
  assert.deepEqual(aristasDe(enLaCalle), [0]);
  assert.ok(Math.abs(enLaCalle[0].f - 0.5) < 1e-6);
  // Desde el cartel, 12 m al norte: la arista mas cercana sigue siendo la suya,
  // y la calzada contraria (32 m) no entra aunque quede a menos de BUS_STOP_ARC_M
  assert.deepEqual(aristasDe(busStopArcs(g, 500, -12)), [0]);
  // Un cartel entre dos calles (la de turismo de Atenas): mas cerca de la otra.
  // Por eso la ruta sale del punto de su calle y no del cartel.
  assert.deepEqual(aristasDe(busStopArcs(g, 500, -22)), [2, 2]);
  // Una calle de doble mano: los dos sentidos (la mano de la parada no se pide)
  assert.equal(busStopArcs(g, 500, -30).length, 2);
  // Lejos de toda calle: ninguna, y la ruta va al patio como antes
  assert.deepEqual(busStopArcs(g, 500, -30 - BUS_STOP_ARC_M - 5), []);
  // La ruta desde la calzada de vuelta da la vuelta en la punta y pasa por la parada por su calle
  const ruta = findArcRoute(g, 2, -1, { ...opts(0), endArcs: new Map(enLaCalle.map(c => [c.arc, c.f])) });
  assert.deepEqual([...ruta], [2, 3, 0, 1]);
  assert.equal(g.adjEdge[ruta.endArc], 0);
  assert.ok(Math.abs(ruta.cost - (1000 + 20 + 500)) < 1e-6);
  // El punto de la calle en tramo.parada: [x, z] o nada
  assert.deepEqual(busStopRoadPoint([1, 2]), [1, 2]);
  assert.deepEqual(busStopRoadPoint([1, 2, 3]), [1, 2]);
  for (const malo of [undefined, null, [], [1], [1, 'a'], [NaN, 1], 'x']) assert.equal(busStopRoadPoint(malo), null);
});

test('busStopPlace y busRouteTarget: una parada armada sobre una calle lleva el punto de su calle (road); una terminal de prefab no', () => {
  const { busStopPlace, busRouteTarget, busStopList, gameGpsPlaces } = require('./pure.js');
  const conCalle = { lines: { stuttgart: [-5230, 9775, -5225, 9789], oulu: [41338, -82372] }, tourist: { stuttgart: [-4989, 9744], rota: [1, 2, 3, 'x'] } };
  const stuttgart = { type: 'city', id: 'stuttgart', name: 'Stuttgart' };
  assert.deepEqual(busStopPlace(stuttgart, {}, null, conCalle),
    { x: -5230, z: 9775, approx: false, terminal: true, road: [-5225, 9789] });
  // la de turismo de Stuttgart esta sobre un prefab de calle: sin road, al patio
  assert.deepEqual(busStopPlace(stuttgart, {}, null, conCalle, true), { x: -4989, z: 9744, approx: false, terminal: true });
  // un punto de la calle roto no va (POIs de antes: dos numeros solos)
  assert.deepEqual(busStopPlace({ type: 'city', id: 'rota' }, {}, null, conCalle, true), { x: 1, z: 2, approx: false, terminal: true });
  const aStuttgart = { stage: 0, stops: [BUS_DE_TURISMO.stops[0], stuttgart] };
  assert.deepEqual(busRouteTarget({ onJob: true, jobMarket: 'company_job', bus: aStuttgart }, {}, null, conCalle),
    { x: -5230, z: 9775, kind: 'dest', bus: true, key: 'bus:1:stuttgart', terminal: true, road: [-5225, 9789] });
  assert.equal(busRouteTarget({ onJob: true, jobMarket: 'tourist_job', bus: aStuttgart }, {}, null, conCalle).road, undefined);
  // en la lista del mapa y en lo que puede ser el GPS del juego, con el punto de su calle
  const pois = { busStations: conCalle.lines, busTouristStops: { stuttgart: [-4989, 9744] }, cities: { stuttgart: 'Stuttgart' } };
  assert.deepEqual(busStopList(pois)[0], { x: -5230, z: 9775, city: 'stuttgart', tourist: false, road: [-5225, 9789] });
  assert.deepEqual(busStopList(pois)[2], { x: -4989, z: 9744, city: 'stuttgart', tourist: true });
  const lugares = gameGpsPlaces(pois, { busStation: 'Bus station', busTourist: 'Tourist bus stop' });
  assert.deepEqual(lugares[0], { x: -5230, z: 9775, name: 'Bus station', sub: 'Stuttgart', group: 'bus', yard: true, road: [-5225, 9789] });
  assert.equal('road' in lugares[2], false);
});

test('busPassengersOnBoard: los que subieron menos los que bajaron, los reales si los hay', () => {
  const { busJobOf, busPassengersOnBoard } = require('./pure.js');
  const bus = (cambios) => busJobOf({ onJob: true, bus: { ...BUS_DE_TURISMO, ...cambios } });
  assert.equal(busPassengersOnBoard(bus({})), 25);
  assert.equal(busPassengersOnBoard(bus({ stage: 1 })), 25);
  const linea = { stage: 1, stops: [
    { id: 'a', boardingPlanned: 30, boardingActual: 28 },
    { id: 'b', alightingPlanned: 10, boardingPlanned: 5 },
    { id: 'c', alightingPlanned: 23 },
  ] };
  assert.equal(busPassengersOnBoard(bus(linea)), 28 - 10 + 5);
  assert.equal(busPassengersOnBoard(bus({ stops: [{ id: 'a' }, { id: 'b' }] })), null);
});

test('busNextStopLine: numero, nombre del juego, hora planificada en el reloj del juego y si se paso', () => {
  const { busJobOf, busNextStopLine } = require('./pure.js');
  const bus = busJobOf({ onJob: true, bus: BUS_DE_TURISMO });
  // 256880 minutos: dia 178, 09:20
  assert.deepEqual(busNextStopLine(bus, 256600), { n: 1, total: 2, name: 'Viitasaari', due: '09:20', late: false });
  assert.equal(busNextStopLine(bus, 256600, true).due, '9:20 AM');
  assert.equal(busNextStopLine(bus, 256900).late, true);
  const llego = busJobOf({ onJob: true, bus: { ...BUS_DE_TURISMO, stops: [BUS_DE_TURISMO.stops[0],
    { ...BUS_DE_TURISMO.stops[1], arrivalActual: 256890 }, BUS_DE_TURISMO.stops[2]] } });
  assert.equal(busNextStopLine(llego, 256900).late, false);
  const sinHorario = busJobOf({ onJob: true, bus: { stage: 0, stops: [{ id: 'a' }, { id: 'b' }] } });
  assert.deepEqual(busNextStopLine(sinHorario, 1), { n: 1, total: 1, name: 'b', due: null, late: false });
  assert.equal(busNextStopLine(null, 1), null);
});

test('jobPanelFields: con un trabajo de bus, primera y proxima parada y los pasajeros', () => {
  const { jobPanelFields } = require('./pure.js');
  const datos = { onJob: true, cityDst: null, citySrc: 'Oulu', cargo: null, jobIncome: 6718,
    jobDeadlineSeconds: 16800, bus: BUS_DE_TURISMO };
  assert.deepEqual(jobPanelFields(datos), { citySrc: 'Oulu', cityDst: 'Viitasaari', cargo: null, cargoMassKg: null,
    income: 6718, deadlineSeconds: 16800, passengers: 25 });
});

// ------------------------------------------------ zoom, parada, ferry y F5 (24-11)
const nav4 = require('./pure.js');

test('navAutoZoomOffset: a 90 el zoom elegido, a la mitad un nivel mas cerca, y en ciudad nunca como en la autopista', () => {
  const { navAutoZoomOffset: off } = nav4;
  assert.equal(off(90, false), 0);
  assert.ok(Math.abs(off(45, false) - 1) < 1e-9);
  assert.ok(off(120, false) < -0.3, 'a 120 se aleja');
  assert.equal(off(0, false), 2);                        // parado: lo mas cerca, acotado
  assert.equal(off(10, false), off(0, false));
  assert.equal(off(200, false), off(130, false));        // y no se aleja sin tope
  assert.equal(off(-45, false), off(45, false));         // marcha atras
  assert.ok(off(90, true) > 0.5, 'en ciudad, mas cerca aunque se vaya rapido');
  assert.equal(off(90, true), off(60, true));
  assert.equal(off(30, true), off(30, false));           // despacio da lo mismo donde sea
  assert.equal(off(NaN, false), 2);                      // sin dato, como parado
});

// Un viaje de prueba: velocidades por segundo, a 4 datos por segundo.
function manejarZoom(z, kmhs, { inCity = false, reduced = false, t0 = 0 } = {}) {
  const out = [];
  kmhs.forEach((v, s) => {
    for (let k = 0; k < 4; k++) out.push(z.push({ speedKmh: v, inCity, now: t0 + (s * 4 + k) * 250, reduced }));
  });
  return out;
}
const repetir = (v, n) => new Array(n).fill(v);

test('createNavAutoZoom: se desliza despacio, sin saltos de un dato al otro', () => {
  const z = nav4.createNavAutoZoom();
  manejarZoom(z, repetir(90, 5));
  assert.equal(z.offset(), 0);
  // De la autopista a 30 por hora: baja en varios segundos, nunca de golpe
  const bajada = manejarZoom(z, repetir(30, 60), { t0: 5000 });
  for (let i = 1; i < bajada.length; i++) {
    assert.ok(Math.abs(bajada[i] - bajada[i - 1]) <= nav4.NAV_AUTO_ZOOM.maxPerS * 0.25 + 1e-9, `salto en ${i}`);
  }
  assert.ok(bajada[7] < 0.1, 'a los 2 s todavia no se nota');
  const fin = bajada[bajada.length - 1];
  assert.ok(fin > 1.1 && fin <= nav4.navAutoZoomOffset(30, false), String(fin));
  // Una caja de ciudad cambia la meta mas de un nivel de golpe: igual de a poco
  const c = nav4.createNavAutoZoom();
  manejarZoom(c, repetir(130, 5));
  const entrada = manejarZoom(c, repetir(130, 40), { t0: 5000, inCity: true });
  for (let i = 1; i < entrada.length; i++) {
    assert.ok(entrada[i] - entrada[i - 1] <= nav4.NAV_AUTO_ZOOM.maxPerS * 0.25 + 1e-9, `salto en ${i}`);
  }
  assert.ok(Math.abs(entrada[entrada.length - 1] - nav4.navAutoZoomOffset(130, true)) < 0.02);
});

test('createNavAutoZoom: la meta cambia recien despues de holdS segundos pidiendolo', () => {
  const o = { ...nav4.NAV_AUTO_ZOOM, speedS: 1e-6 }; // sin promediar: se ve solo la espera
  const z = nav4.createNavAutoZoom(o);
  manejarZoom(z, repetir(90, 5));
  manejarZoom(z, [40], { t0: 5000 });                    // un segundo
  assert.equal(z.offset(), 0);
  manejarZoom(z, repetir(90, 20), { t0: 6000 });
  assert.equal(z.offset(), 0);
  manejarZoom(z, repetir(40, 4), { t0: 26000 });
  assert.ok(z.offset() > 0.1);
});

test('createNavAutoZoom: los cambios chicos y los cortos no mueven nada (histeresis)', () => {
  const z = nav4.createNavAutoZoom();
  manejarZoom(z, repetir(85, 5));
  const base = z.offset();
  // Subiendo y bajando 8 km/h alrededor: el mismo zoom, cuadro a cuadro
  const vaiven = manejarZoom(z, Array.from({ length: 60 }, (_, s) => 85 + 8 * Math.sin(s / 2)), { t0: 5000 });
  assert.ok(vaiven.every(v => v === base), 'con la velocidad casi igual no se mueve');
  // Un frenazo de 3 segundos tampoco
  const frenazo = manejarZoom(z, [...repetir(40, 3), ...repetir(85, 20)], { t0: 65000 });
  assert.ok(Math.max(...frenazo) - base < 0.1, String(Math.max(...frenazo) - base));
});

test('createNavAutoZoom: parado no cambia, en pausa tampoco, y despues de un hueco largo arranca de una', () => {
  const z = nav4.createNavAutoZoom();
  manejarZoom(z, repetir(90, 5));
  // Parado en un semaforo un minuto: la meta no cambia por estar en 0
  const semaforo = manejarZoom(z, repetir(0, 60), { t0: 5000 });
  assert.equal(semaforo[semaforo.length - 1], 0);
  // Y en ciudad, parado: tampoco
  assert.equal(manejarZoom(z, repetir(0, 20), { t0: 65000, inCity: true }).pop(), 0);
  // En pausa el reloj corre y no pasa nada
  const z2 = nav4.createNavAutoZoom();
  manejarZoom(z2, repetir(90, 5));
  for (let i = 0; i < 80; i++) z2.push({ speedKmh: 30, inCity: true, now: 5000 + i * 250, paused: true });
  assert.equal(z2.offset(), 0);
  // Pestana dormida un minuto: lo que toca, de una (la camara tambien salta)
  z2.push({ speedKmh: 45, inCity: false, now: 90000 });
  assert.ok(Math.abs(z2.offset() - 1) < 1e-9);
  // Un dato sin velocidad no rompe
  assert.equal(z2.push({ speedKmh: undefined, inCity: false, now: 90250 }), z2.offset());
  // reset: el proximo dato arranca de una
  z2.reset();
  z2.push({ speedKmh: 90, inCity: false, now: 90500 });
  assert.equal(z2.offset(), 0);
});

test('createNavAutoZoom: con prefers-reduced-motion corta en vez de deslizarse, y mucho menos seguido', () => {
  const z = nav4.createNavAutoZoom();
  manejarZoom(z, repetir(90, 5), { reduced: true });
  const bajada = manejarZoom(z, repetir(25, 60), { t0: 5000, reduced: true });
  const distintos = new Set(bajada);
  assert.ok(distintos.size >= 2 && distintos.size <= 3, `${distintos.size} zooms distintos`);
  for (let i = 1; i < bajada.length; i++) {
    const paso = Math.abs(bajada[i] - bajada[i - 1]);
    assert.ok(paso === 0 || paso >= 0.5, `se desliza (${paso})`);
  }
  // De 85 a 60 sin el ajuste se movia; con el, no llega a la diferencia que pide
  const z2 = nav4.createNavAutoZoom();
  manejarZoom(z2, repetir(85, 5), { reduced: true });
  const antes = z2.offset();
  assert.equal(manejarZoom(z2, repetir(60, 40), { t0: 5000, reduced: true }).pop(), antes);
  const z3 = nav4.createNavAutoZoom();
  manejarZoom(z3, repetir(85, 5));
  assert.ok(manejarZoom(z3, repetir(60, 40), { t0: 5000 }).pop() > antes + 0.3);
});

test('navPaddingTop: el camion abajo, pero nunca debajo del resumen de la ruta', () => {
  const { navPaddingTop: top, NAV_TRUCK_CLEAR_PX: margen } = nav4;
  const y = (h, s) => (h + top(h, s)) / 2; // donde queda el camion
  assert.equal(top(543, 0), 244);                        // sin resumen, al 72 %
  assert.equal(top(543, 55), 244);                       // en escritorio, con el resumen, igual
  // Celular acostado: 300 px de mapa y el resumen con un renglon de mas
  assert.ok(y(300, 79) <= 300 - 79 - margen, String(y(300, 79)));
  assert.ok(y(300, 79) > 150, 'y no mas arriba de lo que hace falta');
  assert.equal(top(150, 120), 0);                        // sin lugar: en el medio
  assert.equal(top(300, null), 135);
  assert.equal(top(100, 0), 45);                           // sin resumen no hay nada que esquivar
});

test('navAutoZoomOf: dentro de lo que se puede elegir en Ajustes', () => {
  assert.equal(nav4.navAutoZoomOf(10, 1.25), 11.25);
  assert.equal(nav4.navAutoZoomOf(12.5, 2), nav4.NAV_ZOOM_MAX);
  assert.equal(nav4.navAutoZoomOf(8, -0.5), nav4.NAV_ZOOM_MIN);
  assert.equal(nav4.navAutoZoomOf(10, NaN), 10);
});

test('nextStopText: distancia y hora de llegada de la proxima parada, en las unidades y el formato elegidos', () => {
  const now = new Date(2026, 10, 24, 14, 30).getTime();
  const leg = { km: 100, realSeconds: 45 * 60, gameSeconds: 999 };
  assert.equal(nav4.nextStopText(leg, { imperial: false, lang: 'en', hour12: false, now }), '100.0 km · 15:15');
  assert.equal(nav4.nextStopText(leg, { imperial: true, lang: 'en', hour12: true, now }), '62.1 mi · 3:15 PM');
  assert.equal(nav4.nextStopText(leg, { imperial: false, lang: 'es', hour12: false, now }), '100,0 km · 15:15');
  // Pasada la medianoche, la hora de manana
  assert.equal(nav4.nextStopText({ km: 900, realSeconds: 10 * 3600 }, { imperial: false, lang: 'en', hour12: false, now }), '900.0 km · 00:30');
  // Sin tiempo, la distancia sola; sin tramo (ruta recien cambiada), nada
  assert.equal(nav4.nextStopText({ km: 12.34, realSeconds: null }, { imperial: false, lang: 'en', hour12: false, now }), '12.3 km');
  assert.equal(nav4.nextStopText(null, { imperial: false, lang: 'en', hour12: false, now }), '');
  assert.equal(nav4.nextStopText({ km: NaN }, { imperial: false, lang: 'en', hour12: false, now }), '');
  // Si es el final de la ruta, arriba ya dice lo mismo
  assert.equal(nav4.nextStopText(leg, { imperial: false, lang: 'en', hour12: false, now, last: true }), '');
});

test('ferryAhead: el proximo cruce por la ruta, con el nodo donde llega', () => {
  const pts = [[0, 0, 0], [100, 0, 0], [300, 0, 0], [5000, 0, 1], [5100, 0, 0], [9000, 0, 1]];
  const f = nav4.ferryAhead(pts, 800);
  assert.deepEqual(f, { kind: 'ferry', direction: null, distanceMeters: 300, node: [5000, 0] });
  assert.equal(nav4.ferryAhead(pts, 250), null);         // mas lejos de lo que se mira
  // Ya en el muelle: el camion es el primer punto y el tramo siguiente es el barco
  assert.deepEqual(nav4.ferryAhead([[290, 3, 0], [5000, 0, 1]], 800), { kind: 'ferry', direction: null, distanceMeters: 0, node: [5000, 0] });
  // Dos cruces seguidos (A -> B -> C): en A se elige el de B
  assert.deepEqual(nav4.ferryAhead([[0, 0, 0], [50, 0, 0], [4000, 0, 1], [8000, 0, 1]], 800).node, [4000, 0]);
  assert.equal(nav4.ferryAhead([[0, 0, 0], [100, 0, 0]], 800), null);
  assert.equal(nav4.ferryAhead(null, 800), null);
  assert.deepEqual(nav4.ferryAhead(pts, Infinity).node, [5000, 0]);
});

test('landAround: los giros se buscan en el tramo por tierra donde esta el camion', () => {
  const pts = [[0, 0, 0], [100, 0, 0], [300, 0, 0], [5000, 0, 1], [5100, 0, 0], [5200, 0, 0], [9000, 0, 1], [9100, 0, 0]];
  assert.deepEqual(nav4.landAround(pts), { pts: pts.slice(0, 3), here: 0 });
  assert.deepEqual(nav4.landAround(pts, 1), { pts: pts.slice(0, 3), here: 1 });
  // En el muelle, o pasado su nodo (el camion va sobre la linea del ferry): nada que girar
  assert.deepEqual(nav4.landAround(pts, 2).pts, []);
  assert.deepEqual(nav4.landAround([[0, 0, 0], [300, 0, 0], [320, 4, 0], [5000, 0, 1], [5100, 0, 0]], 2).pts, []);
  // Recien bajado: lo de atras es mar, la entrada se mide desde donde llego
  assert.deepEqual(nav4.landAround(pts, 3), { pts: pts.slice(3, 6), here: 0 });
  assert.deepEqual(nav4.landAround(pts, 4), { pts: pts.slice(3, 6), here: 1 });
  assert.deepEqual(nav4.landAround(pts, 7), { pts: pts.slice(6), here: 1 });     // pasado el segundo
  // Sin mar, la misma lista (no se copia en cada dato)
  const tierra = pts.slice(0, 3);
  assert.equal(nav4.landAround(tierra, 1).pts, tierra);
  assert.equal(nav4.landAround(tierra, 1).here, 1);
});

// Un tile MVT escrito a mano: capas con puntos (y una linea) y propiedades.
function tileMvt(capas) {
  const varint = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b += 128; o.push(b); } while (n); return o; };
  const campo = (num, bytes) => [...varint(num * 8 + 2), ...varint(bytes.length), ...bytes];
  const entero = (num, v) => [...varint(num * 8), ...varint(v)];
  const texto = (s) => [...Buffer.from(s, 'utf8')];
  const zz = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
  return Uint8Array.from(capas.flatMap(({ name, extent, features }) => {
    const claves = [], valores = [];
    const idx = (lista, v) => { if (!lista.includes(v)) lista.push(v); return lista.indexOf(v); };
    const figuras = features.map(({ x, y, props, line, geoAntes }) => {
      const tags = Object.entries(props).flatMap(([k, v]) => [idx(claves, k), idx(valores, v)]);
      const geo = line ? [9, zz(x), zz(y), 10, zz(5), zz(5)] : [9, zz(x), zz(y)];
      const tipo = entero(3, line ? 2 : 1), geometria = campo(4, geo.flatMap(varint));
      return campo(2, [...campo(2, tags.flatMap(varint)), ...(geoAntes ? [...geometria, ...tipo] : [...tipo, ...geometria])]);
    });
    const valor = (v) => (typeof v === 'string' ? campo(1, texto(v)) : typeof v === 'boolean' ? entero(7, v ? 1 : 0) : [...varint(3 * 8 + 1), 0, 0, 0, 0, 0, 0, 12, 64]); // un double
    return campo(3, [...entero(15, 2), ...campo(1, texto(name)), ...figuras.flat(), ...claves.flatMap(k => campo(3, texto(k))),
      ...valores.flatMap(v => campo(4, valor(v))), ...(extent ? entero(5, extent) : [])]);
  }));
}

test('mvtPoints: los puntos de una capa de un tile, con sus propiedades de texto', () => {
  const tile = tileMvt([
    { name: 'otra', features: [{ x: 1, y: 1, props: { poiName: 'No' } }] },
    { name: 'ets2', extent: 8192, features: [
      { x: 10, y: 20, props: { type: 'road' }, line: true },
      { x: 11, y: 21, props: { type: 'road' }, line: true, geoAntes: true }, // el orden de los campos es libre
      { x: 300, y: -15, props: { type: 'poi', poiType: 'ferry', poiName: 'Travemünde', secret: false, dlcGuard: 3.5 } },
      { x: 4000, y: 4001, props: { type: 'poi', poiType: 'train', poiName: 'Folkestone' } },
    ] },
    { name: 'tercera', features: [{ x: 2, y: 2, props: {} }] },
  ]);
  const pts = nav4.mvtPoints(tile, 'ets2');
  assert.equal(pts.length, 2);                            // la linea no
  assert.deepEqual([pts[0].x, pts[0].y, pts[0].extent], [300, -15, 8192]);
  assert.equal(pts[0].props.poiName, 'Travemünde');
  assert.equal(pts[0].props.secret, null);                // lo que no es texto no hace falta
  assert.deepEqual([pts[1].x, pts[1].y, pts[1].props.poiType], [4000, 4001, 'train']);
  assert.equal(nav4.mvtPoints(tile, 'otra')[0].extent, 4096); // el de siempre, sin decirlo
  assert.deepEqual(nav4.mvtPoints(tile, 'nada'), []);
  assert.deepEqual(nav4.mvtPoints(new Uint8Array(0), 'ets2'), []);
  assert.deepEqual(nav4.mvtPoints(tile.buffer, 'ets2').length, 2); // un ArrayBuffer tambien
  assert.throws(() => nav4.mvtPoints(tile.slice(0, tile.length - 40), 'ets2')); // cortado: se sabe
});

test('tilesCovering y tilePointLngLat: ida y vuelta por el mismo tile', () => {
  const [lng, lat] = [10.8, 54.02];
  const tiles = nav4.tilesCovering([[lng, lat]], 10);
  assert.equal(tiles.length, 1);
  const [tx, ty] = tiles[0];
  assert.deepEqual([tx, ty], [542, 328]);                 // el de Travemunde
  const [oLng, oLat] = nav4.tilePointLngLat(10, tx, ty, 0, 0, 4096);
  const [fLng, fLat] = nav4.tilePointLngLat(10, tx, ty, 4096, 4096, 4096);
  assert.ok(oLng <= lng && lng <= fLng && fLat <= lat && lat <= oLat);
  // Un rectangulo que cruza el borde pide los cuatro
  assert.equal(nav4.tilesCovering([[oLng - 0.01, oLat + 0.01], [oLng + 0.01, oLat - 0.01]], 10).length, 4);
});

test('worldNear: las coordenadas de juego de un punto cercano, sin la proyeccion inversa', () => {
  // Una proyeccion girada y con otra escala en cada eje
  const proj = (x, z) => [10 + x * 0.0002 + z * 0.00003, 50 - z * 0.0001 + x * 0.00001];
  const [x, z] = nav4.worldNear(-32502, -7179, proj(-32302, -7000), proj);
  assert.ok(Math.abs(x + 32302) < 0.01 && Math.abs(z + 7000) < 0.01, `${x},${z}`);
});

// Las proyecciones de ETS2 de app.js, con el proj4 de la web.
function ets2Projection() {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const desde = app.indexOf('const EARTH_RADIUS_M'), hasta = app.indexOf('let map = null;');
  assert.ok(desde > 0 && hasta > desde, 'las proyecciones de app.js');
  const ctx = vm.createContext({ proj4: require('./vendor/proj4-2.15.0.js'), ets2InGb: nav4.ets2InGb, ets2PickSide: nav4.ets2PickSide });
  return vm.runInContext(app.slice(desde, hasta) + `;({ ida: ets2ToLngLat, vuelta: ets2FromLngLat, guIda: guToLngLat, guVuelta: guFromLngLat })`, ctx);
}

test('ets2InGb: arriba a la izquierda del sector de Calais', () => {
  for (const [x, z] of [[-32502, -7179], [-33772, -8554], [-36082, -7001], [-32001, -4001], [-28001, -8001]]) assert.equal(nav4.ets2InGb(x, z), true, `${x},${z}`);
  for (const [x, z] of [[-31141, -5506], [-31866, -5788], [-31999, -7999], [-27999, -8001], [-32001, -3999], [0, 0]]) assert.equal(nav4.ets2InGb(x, z), false, `${x},${z}`);
});

test('ETS2: ida y vuelta da el mismo punto a los dos lados del borde de Gran Bretana', () => {
  const { ida, vuelta, guIda, guVuelta } = ets2Projection();
  const lugares = [
    ['puerto de Dover', -32502, -7179], ['Dover', -33772, -8554], ['puerto de Folkestone', -36082, -7001],
    ['la calle mas al sur del puerto de Dover', -32276, -7384], ['la calle al norte de Dover', -32654, -8723],
    ['Calais', -31141, -5506], ['Calais de ProMods', -31866, -5788], ['su puerto', -31678, -5770], ['su calle mas al sur', -31600, -5599],
    ['el tunel de ProMods', -32637, -4092], ['su punta francesa', -32498, -3998], ['Coquelles', -32149, -1764],
    ['Shetland', -29500, -19000], ['Londres', -39000, -11000], ['Lille', -26840, -2930], ['origen', 0, 0],
    // a un metro del borde, lejos de la franja
    ['borde este, GB', -28001, -13000], ['borde este, mar', -27999, -13000], ['borde sur, GB', -36000, -4001], ['borde sur, Francia', -36000, -3999],
  ];
  for (const [nombre, x, z] of lugares) {
    const [a, b] = vuelta(...ida(x, z));
    assert.ok(Math.hypot(a - x, b - z) < 0.01, `${nombre}: ${x},${z} vuelve como ${a},${b}`);
    const [c, d] = guVuelta(...guIda(x, z));              // Grand Utopia va sin la escala
    assert.ok(Math.hypot(c - x, d - z) < 0.01, `${nombre} en gu: ${c},${d}`);
  }
});

test('ETS2: cerca del borde solo se corre el lado que no se elige de la franja que se pisa', () => {
  // Achicada, GB cae en parte encima del sector de Calais: dos lugares del juego en el
  // mismo punto del mapa, y la vuelta solo puede dar uno.
  const { ida, vuelta } = ets2Projection();
  let corridos = 0;
  for (let x = -35950; x < -24000; x += 100) {
    for (let z = -11950; z < 0; z += 100) {
      const [a, b] = vuelta(...ida(x, z));
      if (Math.hypot(a - x, b - z) < 0.01) continue;
      corridos++;
      const gb = nav4.ets2InGb(x, z), zMapa = gb ? (z - 6900) * 0.75 + 4150 : z;
      assert.notEqual(nav4.ets2InGb(a, b), gb, `${x},${z} vuelve del otro lado`);
      assert.equal(gb, zMapa > -6100 && zMapa < -4900, `${x},${z} (z del mapa ${zMapa})`);
      const [[lng, lat], [lng2, lat2]] = [ida(x, z), ida(a, b)];
      assert.ok(Math.abs(lng - lng2) < 1e-6 && Math.abs(lat - lat2) < 1e-6, `${x},${z}: otro lugar del mapa`);
    }
  }
  assert.ok(corridos > 0 && corridos < 600, `${corridos} corridos`);   // con el continente siempre, 891
});

test('pickFerryPort y ferryPortName: el puerto de ese nodo, y su nombre', () => {
  const puertos = [{ x: 0, z: 0, raw: 'Priwall' }, { x: 118, z: 0, raw: 'Travemünde' }, { x: 5000, z: 0, raw: 'Lejos' }];
  assert.equal(nav4.pickFerryPort(puertos, 20, 5).raw, 'Priwall');
  assert.equal(nav4.pickFerryPort(puertos, 90, 5).raw, 'Travemünde');
  assert.equal(nav4.pickFerryPort(puertos, 2500, 0), null);
  assert.equal(nav4.pickFerryPort([], 0, 0), null);
  const ciudades = [
    { Name: 'Tórshavn', X: 500, Y: 0 }, { Name: 'Newcastle upon Tyne', X: 1800, Y: 0 }, { Name: 'Vesterø Havn', X: 100, Y: 100 },
    { Name: 'Bar', X: 50, Y: 0 }, { Name: 'Gdańsk', X: 700, Y: 0 }, { Name: 'Rosslare Harbour', X: 90000, Y: 0 },
  ];
  const n = (raw) => nav4.ferryPortName(raw, ciudades, 0, 0);
  assert.equal(n('Gdynia'), 'Gdynia');                    // el del juego, no la ciudad de al lado
  assert.equal(n('@@torshavn2@@'), 'Tórshavn');
  assert.equal(n('@@newcastle@@'), 'Newcastle upon Tyne');
  assert.equal(n('@@vestero_havn@@'), 'Vesterø Havn');
  assert.equal(n('@@rosslare@@'), 'Rosslare');            // la ciudad esta lejos: la clave
  assert.equal(n('@@puttgarden@@'), 'Puttgarden');
  assert.equal(n('@@larnaka1@@'), 'Larnaka');
  assert.equal(n('@@bar_me@@'), null);                    // 'Bar' es muy corto para estar seguro
  assert.equal(n('@@s6ru@@'), null);
  assert.equal(n(''), null);
  assert.equal(n(undefined), null);
  assert.equal(n('x'.repeat(90)).length, 40);
});

test('el ferry en el panel, en la voz y en el turn report', () => {
  const textos = { navFerry: 'Take the ferry', navFerryTo: 'Take the ferry to {port}', navTrain: 'Take the train', navTrainTo: 'Take the train to {port}', navIn: 'in' };
  const t = (k) => textos[k] || `??${k}`;
  const que = (info) => nav4.turnInstructionText({ kind: 'ferry', meters: 3000, ...info }, { t, imperial: false, lang: 'en' });
  assert.equal(que({ port: 'Dover' }), '⛴ Take the ferry to Dover in 3 km');
  assert.equal(que({ port: 'Folkestone', train: true }), '⇨ Take the train to Folkestone in 3 km');
  assert.equal(que({ port: null }), '⛴ Take the ferry in 3 km');
  assert.equal(que({ port: 'Dover', meters: 20 }), '⛴ Take the ferry to Dover'); // en el muelle
  // Sin los emojis de afuera del BMP, que el overlay del juego no dibuja
  assert.ok([...que({ port: 'X', train: true }), ...que({ port: 'X' })].every(c => c.codePointAt(0) <= 0xffff));
  // La voz, sin saber si es ferry o tren: callada, no "turn right"
  const voz = nav4.createVoiceGuide();
  const turn = { kind: 'ferry', direction: null, distanceMeters: 10, node: [5000, 0] };
  assert.equal(voz.maneuver(turn, 50), null);
  assert.equal(voz.maneuver({ ...turn, kind: 'turn', direction: 'right' }, 50), 'turn_right'); // y un giro si
  // El icono grande de la vista de cabina
  assert.deepEqual(nav4.turnIconShape({ kind: 'ferry' }), { shape: 'ferry' });
  assert.deepEqual(nav4.turnIconShape({ kind: 'ferry', train: true }), { shape: 'train' });
  assert.match(nav4.turnIconHtml({ kind: 'ferry' }), /^<svg /);
  assert.match(nav4.turnIconHtml({ kind: 'ferry', train: true }), /<rect /);
  // Se estabiliza como un giro: dos datos para aparecer, y la distancia al dia
  const st = {};
  assert.equal(nav4.stabilizeManeuver(st, { ...turn, distanceMeters: 500 }, 2), null);
  assert.equal(nav4.stabilizeManeuver(st, { ...turn, distanceMeters: 480 }, 2).distanceMeters, 480);
  assert.equal(nav4.stabilizeManeuver(st, { ...turn, distanceMeters: 460 }, 2).distanceMeters, 460);
  const log = nav4.createTurnLog();
  log.push(turn, () => ({ t: 0, truck: [0, 0], text: '⛴ Take the ferry to Dover' }));
  const rep = nav4.turnReportText({ game: 'ets2', map: 'ets2', web: 'x', client: 'y', truck: [0, 0], now: 0, items: log.list(), formatTime: () => '10:00' });
  assert.match(rep, /ferry/);
  assert.doesNotMatch(rep, /turn \?/);
});

// Una corrida del aviso de F5: un dato por segundo con lo que cambie en cada paso.
// Parado (speedKmh 0) si no se dice otra cosa: asi se pone un destino en el juego.
function corridaF5(pasos, base = {}) {
  const h = nav4.createGpsSaveHint();
  let d = { now: 0, ts: 1000, savedAt: 900, gameKm: 200, ownKm: 200, targetKey: 'dest:a', skip: false, comparable: true, pos: [0, 0],
    speedKmh: 0, paused: false, offRouteAt: null, ...base };
  const out = [];
  for (const p of pasos) {
    for (let k = 0; k < (p.n || 1); k++) {
      const { n, ...cambios } = p;
      d = { ...d, ...cambios, now: d.now + 1000, ts: d.ts + 1 };
      out.push(h.push(d));
    }
  }
  return { h, out, d, ultimo: out[out.length - 1] };
}
const ESPERA_F5 = nav4.GPS_SAVE_HINT.settleMs / 1000 + 2;

test('aviso de F5: con trabajo, el GPS del juego cambia y la ruta de la app no', () => {
  // 200 km a la entrega; ponen un pin en el juego y pasa a 260
  const r = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }]);
  assert.equal(r.ultimo, true);
  assert.ok(r.out.slice(0, 10 + 8).every(v => v === false), 'no avisa antes de esperar a que recalcule');
  // Una estacion a 2,5 km de la ruta, puesta a mano: mas de 1 km
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 202.5 }]).ultimo, true);
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 200.6 }]).ultimo, false);
  // Y en uno corto, el 10 %: de 6 a 6,8 km
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 6.8 }], { gameKm: 6, ownKm: 6 }).ultimo, true);
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 3.4 }], { gameKm: 3, ownKm: 3 }).ultimo, false); // medio km, nada
  // Puso un pin lejos y enseguida lo cambio por uno cerca: se compara con lo de antes de los dos
  assert.equal(corridaF5([{ n: 10 }, { n: 3, gameKm: 260 }, { n: ESPERA_F5, gameKm: 203 }]).ultimo, true);
  // Saca la ruta del juego: el aviso se va, aunque la vuelva a poner
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }, { n: 3, gameKm: 0 }, { n: 3, gameKm: 260 }]).ultimo, false);
  // En un viaje largo 3 km no dicen nada (1 %)
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 1003 }], { gameKm: 1000, ownKm: 1000 }).ultimo, false);
});

test('aviso de F5: sin gameGps nunca avisa, y sin ruta en el juego tampoco', () => {
  for (const savedAt of [null, undefined, NaN]) {
    const r = corridaF5([{ n: 10 }, { n: 40, gameKm: 400, targetKey: null, ownKm: null }], { savedAt });
    assert.ok(r.out.every(v => v === false));
  }
  assert.equal(corridaF5([{ n: 10 }, { n: 40, gameKm: 0 }]).ultimo, false);
  // Deja de leer partidas con el aviso a la vista: se va
  const r = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }, { n: 1, savedAt: null }]);
  assert.equal(r.out[r.out.length - 2], true);
  assert.equal(r.ultimo, false);
});

test('aviso de F5: una partida guardada despues del cambio lo saca, y una de antes no lo evita', () => {
  const r = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }, { n: 1, savedAt: 1000 + 10 + ESPERA_F5 }]);
  assert.equal(r.out[r.out.length - 2], true);
  assert.equal(r.ultimo, false);
  // Guardada en el medio de la espera: ni aparece
  const r2 = corridaF5([{ n: 10 }, { n: 3, gameKm: 260 }, { n: 30, savedAt: 1014 }]);
  assert.ok(r2.out.every(v => v === false));
  // Otro cambio despues de ese guardado vuelve a avisar
  const r3 = corridaF5([{ n: 10 }, { n: 3, gameKm: 260 }, { n: 10, savedAt: 1014 }, { n: ESPERA_F5, gameKm: 340 }]);
  assert.equal(r3.ultimo, true);
  // Con el aviso a la vista cambia otra vez: un guardado de entre los dos no alcanza
  const r4 = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }, { n: 20, gameKm: 340 }, { n: 1, savedAt: 1000 + 10 + ESPERA_F5 }]);
  assert.equal(r4.ultimo, true);
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }, { n: 20, gameKm: 340 }, { n: 1, savedAt: 1000 + 12 + ESPERA_F5 }]).ultimo, false);
});

test('aviso de F5: un desvio no avisa (andando, o suben las dos)', () => {
  const andando = { speedKmh: 80 };
  // El juego recalcula a 225 y la app, 3 s despues, a 224
  assert.equal(corridaF5([{ n: 10 }, { n: 3, gameKm: 225 }, { n: 30, ownKm: 224 }], andando).ultimo, false);
  // Un area de descanso: el juego cree que hay que volver (14 km), la app sigue igual
  assert.equal(corridaF5([{ n: 10 }, { n: 40, gameKm: 214 }], andando).ultimo, false);
  // Y cerca del final, donde 14 km son mucho: el camion quedo lejos de la linea
  assert.equal(corridaF5([{ n: 10 }, { n: 40, gameKm: 54, offRouteAt: 10500 }], { ...andando, gameKm: 40, ownKm: 40 }).ultimo, false);
  assert.equal(corridaF5([{ n: 10 }, { n: 40, gameKm: 54 }], { ...andando, gameKm: 40, ownKm: 40 }).ultimo, true);
  assert.equal(corridaF5([{ n: 10 }, { n: 40, gameKm: 46 }], { ...andando, gameKm: 40, ownKm: 40 }).ultimo, false); // 6 km
  // La app recalcula primero, y el juego despues por otro lado
  assert.equal(corridaF5([{ n: 10 }, { n: 4, ownKm: 224, offRouteAt: 10500 }, { n: 30, gameKm: 255 }], andando).ultimo, false);
  // Un destino bien distinto, andando y sobre la ruta
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }], andando).ultimo, true);
  // Haberse salido hace rato no tapa nada
  assert.equal(corridaF5([{ n: 100, offRouteAt: 1 }, { n: ESPERA_F5, gameKm: 260 }], andando).ultimo, true);
  // Y parado en el area de descanso, con el mapa del juego, se pone un destino
  assert.equal(corridaF5([{ n: 10, offRouteAt: 9000 }, { n: ESPERA_F5, gameKm: 260 }]).ultimo, true);
  // Tambien a 80 km/h si viene de la pausa del mapa
  assert.equal(corridaF5([{ n: 10 }, { n: 5, paused: true }, { n: ESPERA_F5, paused: false, gameKm: 204 }], andando).ultimo, true);
  assert.equal(corridaF5([{ n: 10 }, { n: 5, paused: true }, { n: 10, paused: false }, { n: ESPERA_F5, gameKm: 204 }], andando).ultimo, false);
});

test('aviso de F5: la diferencia de siempre no es un cambio, y coincidir mejor que antes tampoco', () => {
  // Nuestra ruta siempre midio 12 km de mas: un salto de las dos juntas sigue siendo lo mismo
  assert.equal(corridaF5([{ n: 10 }, { n: 30, gameKm: 150, ownKm: 162.3 }], { gameKm: 100, ownKm: 112 }).ultimo, false);
  // El juego cambia a una ruta que coincide con la nuestra
  assert.equal(corridaF5([{ n: 10 }, { n: 30, gameKm: 203 }], { gameKm: 160, ownKm: 200 }).ultimo, false);
  // Y una que se aleja, aunque este dentro del 5 %, no
  assert.equal(corridaF5([{ n: 10 }, { n: 30, gameKm: 209 }]).ultimo, true);
});

test('aviso de F5: una parada propia, otro destino de la app o uno que no se puede comparar no avisan', () => {
  const salto = { n: 40, gameKm: 300 };
  assert.equal(corridaF5([{ n: 10 }, { ...salto, skip: true }]).ultimo, false);
  assert.equal(corridaF5([{ n: 10 }, { ...salto, targetKey: 'dest:b', ownKm: 380 }]).ultimo, false); // otro trabajo
  assert.equal(corridaF5([{ n: 10 }, { ...salto, comparable: false }]).ultimo, false);                // centro de la ciudad, bus
  assert.equal(corridaF5([{ n: 10 }, { ...salto, ownKm: null }]).ultimo, false);                      // sin ruta calculada
  // Con el aviso a la vista, poner una parada propia lo saca
  const r = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 300 }, { n: 6, skip: true }]);
  assert.equal(r.out[10 + ESPERA_F5 - 1], true);
  assert.equal(r.ultimo, false);
  // Un dato suelto no (la ruta recalculandose)
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 300 }, { n: 1, skip: true }, { n: 1, skip: false }]).ultimo, true);
});

test('aviso de F5: sin trabajo, cuando aparece una ruta que la app no sabe seguir', () => {
  const libre = { targetKey: null, ownKm: null, gameKm: 0, comparable: false, speedKmh: 60 };
  assert.equal(corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 120 }], libre).ultimo, true);
  // Si la partida ya la tenia, la app la encuentra y la sigue: no avisa
  assert.equal(corridaF5([{ n: 10 }, { n: 3, gameKm: 120 }, { n: 30, targetKey: 'gamegps:900:1,2', ownKm: 119, comparable: true }], libre).ultimo, false);
  // Abierta con la ruta ya puesta en el juego: tambien
  assert.equal(corridaF5([{ n: ESPERA_F5 }], { ...libre, gameKm: 120 }).ultimo, true);
  // Con trabajo, al abrir no: la ruta del juego puede medir otra cosa desde siempre
  assert.equal(corridaF5([{ n: 60 }], { gameKm: 200, ownKm: 260 }).ultimo, false);
  // Un 0 de paso (recalculando) no es una ruta nueva. El primer aviso, cerrado con un guardado.
  const guardo = [{ n: ESPERA_F5, gameKm: 200 }, { n: 1, savedAt: 1000 + ESPERA_F5 }];
  assert.equal(corridaF5([...guardo, { n: 5, gameKm: 0 }, { n: 40, gameKm: 199.5 }], libre).ultimo, false);
  assert.equal(corridaF5([...guardo, { n: 5, gameKm: 0 }, { n: 40, gameKm: 90 }], libre).ultimo, true);
  assert.equal(corridaF5([...guardo, { n: 100, gameKm: 0 }, { n: 40, gameKm: 199.5 }], libre).ultimo, true);
  // Andando sin ruta en la app, un recalculo del juego no dice nada; parado si
  assert.equal(corridaF5([...guardo, { n: 40, gameKm: 290 }], libre).ultimo, false);
  assert.equal(corridaF5([...guardo, { n: 40, gameKm: 290, speedKmh: 0 }], libre).ultimo, true);
});

test('aviso de F5: un salto del camion (ferry, otra partida) no cuenta y saca el aviso', () => {
  assert.equal(corridaF5([{ n: 10 }, { n: 40, gameKm: 90, pos: [9000, 0] }]).ultimo, false);
  const r = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }, { n: 1, pos: [50000, 0] }]);
  assert.equal(r.out[r.out.length - 2], true);
  assert.equal(r.ultimo, false);
  // Y despues del salto, lo que aparezca se compara con lo de despues
  assert.equal(corridaF5([{ n: 10 }, { n: 3, gameKm: 90, ownKm: 88, pos: [9000, 0] }, { n: 40 }]).ultimo, false);
});

test('aviso de F5: en pausa espera, se cierra a mano, vence solo y calla un rato', () => {
  // En el mapa del juego (pausa) el cambio se ve, pero la espera corre al volver a manejar
  const p = corridaF5([{ n: 10 }, { n: 60, gameKm: 260, paused: true }]);
  assert.ok(p.out.every(v => v === false));
  const p2 = corridaF5([{ n: 10 }, { n: 60, gameKm: 260, paused: true }, { n: ESPERA_F5, paused: false }]);
  assert.equal(p2.ultimo, true);
  // Cerrado con la X: no vuelve con otro cambio
  const c = corridaF5([{ n: 10 }, { n: ESPERA_F5, gameKm: 260 }]);
  c.h.close(c.d.now);
  let d = c.d;
  const seguir = (n, cambios) => { let v; for (let k = 0; k < n; k++) { d = { ...d, ...cambios, now: d.now + 1000, ts: d.ts + 1 }; v = c.h.push(d); } return v; };
  assert.equal(seguir(30, { gameKm: 330 }), false);
  // Pero si guarda y vuelve a cambiar el GPS, si
  assert.equal(seguir(5, { savedAt: d.ts + 1 }), false);
  assert.equal(seguir(ESPERA_F5, { gameKm: 420 }), true);
  // A los diez minutos se va solo, y calla
  assert.equal(seguir(nav4.GPS_SAVE_HINT.maxMs / 1000 + 2, {}), false);
  assert.equal(seguir(ESPERA_F5, { gameKm: 600 }), false);
  // Y si el GPS del juego queda sin ruta, vuelve a mirar
  assert.equal(seguir(3, { gameKm: 0 }), false);
  assert.equal(seguir(ESPERA_F5, { gameKm: 777 }), false); // con trabajo y sin saber como estaba antes, no se afirma
  assert.equal(seguir(ESPERA_F5, { gameKm: 900 }), true);
});

test('routeChoiceList: la mas rapida, las distintas y no mucho mas lentas, y la que se sigue', () => {
  const { routeChoiceList, ROUTE_CHOICE } = require('./pure.js');
  const edgeM = new Array(40).fill(100);
  const r = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
  const rapida = { seconds: 1000, edges: r(0, 10) };
  // Comparte 3 de sus 10 aristas con la rapida: otra ruta
  const otra = { seconds: 1200, edges: [...r(0, 3), ...r(10, 17)] };
  // Comparte 9 de 10: la misma con otra vuelta
  const parecida = { seconds: 1050, edges: [...r(0, 9), 17] };
  // Distinta pero 60 % mas lenta
  const lenta = { seconds: 1600, edges: r(20, 30) };
  const tercera = { seconds: 1400, edges: [...r(0, 2), ...r(30, 38)] };
  assert.deepEqual(routeChoiceList([rapida, otra, parecida, lenta, tercera], edgeM), [0, 1, 4]);
  // Hasta max en total
  assert.deepEqual(routeChoiceList([rapida, otra, tercera, { seconds: 1100, edges: r(20, 30) }], edgeM), [0, 1, 2]);
  // La que se sigue entra aunque se parezca o sea lenta, salvo que sea la misma
  assert.deepEqual(routeChoiceList([rapida, { ...lenta, keep: true }, otra], edgeM), [0, 1, 2]);
  assert.deepEqual(routeChoiceList([rapida, { ...parecida, keep: true }], edgeM), [0, 1]);
  assert.deepEqual(routeChoiceList([rapida, { ...rapida, keep: true }, otra], edgeM), [0, 2]);
  // Sin aristas o sin tiempo no entra; sin rapida, nada
  assert.deepEqual(routeChoiceList([rapida, { seconds: 1100, edges: [] }, { seconds: NaN, edges: r(20, 30) }, null], edgeM), [0]);
  assert.deepEqual(routeChoiceList([], edgeM), []);
  assert.deepEqual(routeChoiceList(null, edgeM), []);
  assert.equal(ROUTE_CHOICE.max, 3);
});

test('routeChoiceCurrent, routeChoicePenal y routeChoiceDelta', () => {
  const { routeChoiceCurrent, routeChoicePenal, routeChoiceDelta, ROUTE_CHOICE_FACTORS } = require('./pure.js');
  const edgeM = new Array(40).fill(100);
  const rutas = [[0, 1, 2, 3], [0, 10, 11, 3], [20, 21]];
  assert.equal(routeChoiceCurrent(rutas, [0, 10, 11, 3], edgeM), 1);
  // La que se sigue mas larga que una de la lista: no es esa
  assert.equal(routeChoiceCurrent(rutas, [0, 1, 2, 3, 30, 31], edgeM), -1);
  assert.equal(routeChoiceCurrent(rutas, [], edgeM), -1);
  assert.equal(routeChoiceCurrent(null, [1], edgeM), -1);
  // Solo encarece lo que no es de la elegida
  const penal = routeChoicePenal([4, 5], 6);
  assert.equal(penal.get(4), 1);
  assert.equal(penal.get(7), 6);
  assert.equal(routeChoicePenal(new Set([1]), 0.5).get(2), ROUTE_CHOICE_FACTORS[0]);
  assert.equal(routeChoicePenal(null).get(2), ROUTE_CHOICE_FACTORS[0]);
  assert.equal(routeChoiceDelta(12 * 60 + 20), '+12m');
  assert.equal(routeChoiceDelta(65 * 60), '+1h 5m');
  assert.equal(routeChoiceDelta(-30 * 60), '-30m');
  assert.equal(routeChoiceDelta(40), '');
  assert.equal(routeChoiceDelta(NaN), '');
});

test('routeChoiceLabels: la ciudad que distingue cada ruta, no una por la que pasan todas', () => {
  const { routeChoiceLabels } = require('./pure.js');
  // Las dos salen de (0, 0) y llegan a (0, 40000); una por el oeste y otra por el este
  const linea = (pts) => pts.flatMap((p, i) => (i ? Array.from({ length: 20 }, (_, k) => [
    pts[i - 1][0] + (p[0] - pts[i - 1][0]) * (k + 1) / 20, pts[i - 1][1] + (p[1] - pts[i - 1][1]) * (k + 1) / 20]) : [p]));
  const oeste = linea([[0, 0], [-15000, 20000], [0, 40000]]);
  const este = linea([[0, 0], [15000, 20000], [0, 40000]]);
  const cities = [
    { X: 0, Y: 500, Name: 'Salida' }, { X: 0, Y: 39500, Name: 'Llegada' },
    { X: -14000, Y: 20000, Name: 'Oeste' }, { X: -9000, Y: 12500, Name: 'Oeste chica' },
    { X: 16000, Y: 20500, Name: 'Este' }, { X: 40000, Y: 0, Name: 'Lejos' }, { X: 1, Y: 2 },
  ];
  assert.deepEqual(routeChoiceLabels([oeste, este], cities), ['Oeste', 'Este']);
  // La misma ruta dos veces no tiene nada que la distinga
  assert.deepEqual(routeChoiceLabels([oeste, oeste], cities), [null, null]);
  // Con una sola ruta de verdad no hay de que distinguirla
  assert.deepEqual(routeChoiceLabels([oeste, []], cities), [null, null]);
  assert.deepEqual(routeChoiceLabels([oeste, este, oeste], cities), [null, 'Este', null]);
  assert.deepEqual(routeChoiceLabels([este], null), [null]);
  assert.deepEqual(routeChoiceLabels(null, cities), []);
});

test('turnReportText y routeChangeReason: la ruta elegida a mano', () => {
  const { turnReportText, ROUTE_CHANGE_REASONS, routeChangeReason } = require('./pure.js');
  const base = { game: 'ats', map: 'ats', web: 'x', client: null, truck: null, now: 1, items: [], formatTime: () => '00:00' };
  const con = turnReportText({ ...base, route: { profile: 'fastest', to: { kind: 'dest', x: 1, z: 2 }, via: [], chosen: true } });
  assert.match(con, /^Route: fastest, to dest at 1, 2, chosen by hand$/m);
  const sin = turnReportText({ ...base, route: { profile: 'fastest', to: { kind: 'dest', x: 1, z: 2 }, via: [] } });
  assert.match(sin, /^Route: fastest, to dest at 1, 2$/m);
  assert.equal(routeChangeReason({ prevKey: 'a', prevTarget: 'd', key: 'a', target: 'd', forced: 'route_choice' }), 'route_choice');
  assert.equal(ROUTE_CHANGE_REASONS.route_choice, 'route chosen by hand');
});

test('maneuver: con el camion justo encima de un nodo, el giro sigue en su esquina (Turku, reporte #74)', () => {
  // Una avenida recta hacia el sudoeste con nodos cada 20-48 m y la esquina a
  // la izquierda al final. Recien pasado un nodo, la posicion del camion queda
  // en el mismo punto: el rumbo entre los dos daba 0 y el aviso saltaba ahi.
  const { projectAheadOnRoute, passedRoutePoints } = require('./pure.js');
  const ruta = [[38200, -56514, 0, 0, 0], [38104, -56443, 0, 1, 1], [38075, -56419, 0, 1, 2], [38060, -56407, 0, 1, 3], [38022, -56377, 0, 1, 4], [38020, -56375, 0, 1, 5], [38017, -56350, 0, 1, 6], [38110, -56227, 0, 0, 7]];
  const rumbo = (a, b) => (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI + 360) % 360;
  const giroCon = (pts, i) => {
    const { cum, pointAt } = routeMetrics(pts);
    const iEnd = junctionClusterEnd(pts, cum, i, 50, 100);
    return detectManeuver({ pts, i, iEnd, cum, pointAt, bearingBetween: rumbo, nodes: null, adjacency: null });
  };
  // 2,5 m pasado el nodo de 38075,-56419 y 2,8 m a la derecha de la linea
  const c = projectAheadOnRoute(ruta, 38071.3, -56419.6);
  assert.deepEqual(c.point, [38075, -56419], 'la posicion queda encima del nodo');
  const pts = [...passedRoutePoints([], ruta, c.idx), [...c.point, 0, 0, null], ...ruta.slice(c.idx + 1)];
  const i = pts.findIndex(p => p[4] === 2);
  const m = giroCon(pts, i);
  assert.deepEqual([m.kind, m.direction], ['turn', 'left']);
  assert.ok(pts[m.at][4] >= 4, `el giro, en la esquina y no en ${pts[m.at]}`);
});

// Jugadores de HaulMP: el camion propio va al norte a 90 km/h (25 m/s).
function haulmpManejando() {
  const { createHaulmpTracker } = require('./pure.js');
  const h = createHaulmpTracker();
  for (let t = 0; t <= 20000; t += 250) h.own(1000, 5000 - t * 0.025, t);
  return h;
}
const haulmpYo = (now, age) => ({ id: '7', name: 'Yo', x: 1000, z: 5000 - (now - age) * 0.025, heading: 0, speedKmh: 90, age });

test('HaulMP: se reconoce al propio con datos atrasados, y no se dibuja', () => {
  const h = haulmpManejando();
  // 100 m adelante, a la misma velocidad: con el dato atrasado 4 s, justo
  // donde estaria uno si no se compensara la antiguedad.
  const otro = (now, age) => ({ ...haulmpYo(now, age), id: '8', name: 'Ana', z: haulmpYo(now, age).z - 100 });
  const srv = (now) => [{ id: 'europe1', name: 'Europe 1', players: [otro(now, 4000), haulmpYo(now, 4000)] }];
  assert.equal(h.response(srv(10000), 10000), null, 'una sola coincidencia no alcanza');
  assert.equal(h.players(10000), null);
  assert.equal(h.response(srv(15000), 15000).key, 'europe1:7');
  const lista = h.players(15000);
  assert.deepEqual(lista.map(p => p.name), ['Ana']);
  // Adelantado los 4 s del dato: 100 m delante de donde estoy ahora.
  assert.ok(Math.abs(lista[0].z - (5000 - 15000 * 0.025 - 100)) < 0.01, `z ${lista[0].z}`);
});

test('HaulMP: jugando solo no aparece nadie, y lo reconocido vence', () => {
  const { HAULMP_STALE_MS } = require('./pure.js');
  const h = haulmpManejando();
  const lejos = (now) => [{ id: 'europe1', players: [{ ...haulmpYo(now, 0), x: 1500 }] }];
  h.response(lejos(10000), 10000);
  assert.equal(h.response(lejos(15000), 15000), null);
  assert.equal(h.players(15000), null);
  const yo = (now) => [{ id: 'traffic', players: [haulmpYo(now, 1000)] }];
  h.response(yo(16000), 16000);
  assert.equal(h.response(yo(20000), 20000).server, 'traffic');
  assert.deepEqual(h.players(20000), []);
  assert.equal(h.players(20001 + HAULMP_STALE_MS), null);
  h.response(yo(20000), 20000); h.reset();
  assert.equal(h.players(20000), null);
});

test('HaulMP: una respuesta rara no rompe nada', () => {
  const h = haulmpManejando();
  for (const r of [undefined, null, {}, [null], [{ id: 'a' }], [{ id: 'a', players: [null, { x: 'x' }] }]]) assert.equal(h.response(r, 10000), null);
});
