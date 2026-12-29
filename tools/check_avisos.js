// Avisos de giro de rutas fijas contra una lista guardada (tools/avisos-golden.json).
//
// Por que: un cambio en detectManeuver/findUpcomingTurn cambia lo que el
// tablero anuncia en miles de cruces y los tests de pure.js solo miran casos
// armados a mano. El 10-10 la regla del carril con isleta convirtio en
// "turn left" la salida a la derecha de los treboles y nadie lo vio hasta
// que un usuario lo reporto. Esto recorre rutas reales de ATS y ETS2 con el
// codigo real de app.js y muestra cada aviso que cambia.
//
// El grafo se baja de R2. Si cambio (otro hash), no falla: avisa que hay que
// regenerar la lista, porque un grafo nuevo cambia avisos a proposito. Si el
// grafo es el mismo y los avisos cambian, es el codigo: falla y los lista.
//
// Uso: node tools/check_avisos.js            compara
//      node tools/check_avisos.js --update   reescribe la lista (revisar el diff)
//      node tools/check_avisos.js --cada-salida   con el ajuste "en cada salida"
//        (navEveryExit) prendido: lista los avisos que suma, sin fallar. La
//        lista guardada es con el ajuste apagado, como viene la app.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'docs', 'app');
const GOLDEN = path.join(__dirname, 'avisos-golden.json');
const BASE = 'https://maps.trucksim-dash.com';
const VARIANTS = { ats: 25, ets2: 25 };
const SEED = 20261010;

function harness() {
  const src = fs.readFileSync(path.join(APP, 'app.js'), 'utf8');
  const pure = require(path.join(APP, 'pure.js'));
  const extract = (name, kw = 'function') => {
    const start = src.indexOf(`\n${kw} ${name}`);
    if (start < 0) throw new Error(`check_avisos: no encuentro ${kw} ${name} en app.js (se renombro? actualizar este script)`);
    let i = src.indexOf('{', start), depth = 0;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    return src.slice(start, i + 1);
  };
  const consts = src.split('\n').filter(l => /^const (NAV_[A-Z_]+|ROUTE_BEHIND_[A-Z_]+|MIN_REAL_COMPONENT_NODES) = [-0-9]/.test(l)).join('\n');
  const propias = new Set(['geoBearingDeg']);
  const code = [
    consts,
    /const MIN_REAL_COMPONENT_NODES/.test(consts) ? '' : 'const MIN_REAL_COMPONENT_NODES = 300;',
    extract('decodeRouteGraphBin'), extract('buildRouteGraph'), extract('nearestNodeIndex'),
    extract('MinHeap', 'class'), extract('findRouteWith'), extract('nodeRoutePath'), extract('findUpcomingTurn'),
    extract('laneGuidanceAt'), extract('laneKeepAt'), extract('laneRecordAt'),
    `const { ${Object.keys(pure).filter(k => !propias.has(k)).join(', ')} } = pure;`,
    'const nearestRoadName = () => null;',
    'const normDeg = (d) => ((d + 540) % 360) - 180;',
    'const toLngLat = (x, z) => [x, -z];',
    'const geoBearingDeg = (a, b, c, d) => (Math.atan2(c - a, d - b) * 180 / Math.PI + 360) % 360;',
    `return { decodeRouteGraphBin, buildRouteGraph, findRouteWith, findUpcomingTurn,
      set: (g, cur, behind) => { routeGraph = g; currentRouteWorldPoints = cur; routeBehind = behind; },
      // Los carriles del grafo (decodeLanesBin): con ellos salen los "keep"
      // de seguir derecho donde un carril se va (laneKeepAt). Sin ellos, nada.
      setLanes: (l) => { routeLanes = l || null; },
      // El ajuste "en cada salida" de la app (navEveryExit): apagado, como viene.
      setEveryExit: (v) => { navEveryExit = !!v; } };`,
  ].join('\n');
  const mod = new Function('pure', 'let routeGraph = null, routeLanes = null, currentRouteWorldPoints = null, routeBehind = [], navEveryExit = false; const routeProfile = "fastest";\n' + code)(pure);
  const behindMax = Number((src.match(/const ROUTE_BEHIND_MAX = (\d+)/) || [])[1]) || 32;
  // Lo ya recorrido, como lo guarda la app (trimRouteBehind: por metros, y
  // adentro de una rotonda desde su entrada: keep es el node del aviso).
  const behindM = Number((src.match(/const ROUTE_BEHIND_M = (\d+)/) || [])[1]) || 0;
  const behind = (pts, h, keep = null) => {
    const b = pts.slice(keep ? 0 : Math.max(0, h + 1 - behindMax), h + 1);
    return behindM && pure.trimRouteBehind ? pure.trimRouteBehind(b, behindM, behindMax, keep) : b;
  };
  return { mod, pure, behind };
}

// El ?v= de la variante, como la app. Cloudflare guarda cada URL: con solo ?g=
// siguio sirviendo los grafos de antes de ATS 1.62 y ETS2 1.62 aunque R2 ya
// tuviera los nuevos, y esto comparaba contra un mapa que nadie usa (05-11).
function mapRev(v) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'data', 'map-manifest.json'), 'utf8'));
  return (m.variants[v] || {}).mapDataVersion || '';
}

function graphRev() {
  const m = fs.readFileSync(path.join(APP, 'app.js'), 'utf8').match(/const ROUTE_GRAPH_V3_REV = (\d+);/);
  return m ? m[1] : '';
}

// Los carriles, como loadRouteLanes de app.js: con ROUTE_LANES_REV en 0 la
// app no los pide y aca tampoco.
function lanesRev() {
  const m = fs.readFileSync(path.join(APP, 'app.js'), 'utf8').match(/const ROUTE_LANES_REV = (\d+);/);
  return m ? Number(m[1]) : 0;
}

// Los carriles de una variante para el arnes (decodeLanesBin), o null. Con
// TRUCKDASH_LANES_DIR, los de esa carpeta (<dir>/<variante>/route-graph-
// <variante>-lanes.bin, como r2-upload-lanes del taller): para ver los avisos
// con carriles regenerados ANTES de subirlos a R2.
async function bajarCarriles(pure, v, decoded) {
  if (!lanesRev()) return null;
  const local = process.env.TRUCKDASH_LANES_DIR;
  const lb = local
    ? fs.readFileSync(path.join(local, v, `route-graph-${v}-lanes.bin`))
    : await bajar(`${BASE}/${v}/route-graph-${v}-lanes.bin?v=${mapRev(v)}&g=${graphRev()}&l=${lanesRev()}`);
  return pure.decodeLanesBin(lb.buffer.slice(lb.byteOffset, lb.byteOffset + lb.byteLength), decoded.n, decoded.ne);
}

// Las decimas de segundo de cada arista, como loadRouteTimes de app.js: con
// ROUTE_TIMES_REV en 0 la app no las pide y aca tampoco.
function timesRev() {
  const m = fs.readFileSync(path.join(APP, 'app.js'), 'utf8').match(/const ROUTE_TIMES_REV = (\d+);/);
  return m ? Number(m[1]) : 0;
}

// De que prefab es cada arista, como loadRoutePrefabs de app.js: con
// ROUTE_PREFABS_REV en 0 la app no lo pide de R2 y aca tampoco. Con
// TRUCKDASH_PREFABS_DIR, el de esa carpeta (<dir>/<variante>/route-graph-
// <variante>-prefabs.bin, como r2-upload-prefabs del taller): para ver los
// avisos con las rotondas marcadas ANTES de subirlo y de subir el numero.
function prefabsRev() {
  const m = fs.readFileSync(path.join(APP, 'app.js'), 'utf8').match(/const ROUTE_PREFABS_REV = (\d+);/);
  return m ? Number(m[1]) : 0;
}

// Fuera del navegador, los mapas de R2 piden este header: la regla de
// Cloudflare deja pasar lo que trae Referer de trucksim-dash.com o de la
// copia LAN, y lo demas solo con el secreto (TRUCKDASH_MAPS_KEY: el de
// Actions, o el mismo en tu PC). Solo a nuestros mapas, nunca a otro host.
const MAPS_KEY = process.env.TRUCKDASH_MAPS_KEY || '';
async function bajar(url) {
  const res = await fetch(url, MAPS_KEY && url.startsWith(`${BASE}/`) ? { headers: { 'x-truckdash-tools': MAPS_KEY } } : undefined);
  if (!res.ok) {
    const err = new Error(`${url}: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return Buffer.from(await res.arrayBuffer());
}

function simular({ mod, pure, behind }, g, cities, n) {
  let seed = SEED;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const out = [];
  for (let r = 0, intentos = 0; r < n && intentos < n * 50; intentos++) {
    const a = cities[Math.floor(rnd() * cities.length)], b = cities[Math.floor(rnd() * cities.length)];
    const d = Math.hypot(a.X - b.X, a.Y - b.Y);
    if (d < 1500 || d > 12000) continue;
    r++;
    mod.set(g, null, []);
    const pts = mod.findRouteWith([a.X, a.Y], [b.X, b.Y], null);
    const ruta = { from: a.Name, to: b.Name, man: [] };
    out.push(ruta);
    if (!pts) continue;
    const state = {}, vistos = new Set();
    for (let h = 0; h < pts.length - 2; h++) {
      const [ax, az] = pts[h], [bx, bz] = pts[h + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 25));
      for (let s = 0; s < steps; s++) {
        const f = s / steps;
        const here = [ax + (bx - ax) * f, az + (bz - az) * f, 0, 0, null, pts[h + 1][5], pts[h + 1][6]];
        mod.set(g, [here, ...pts.slice(h + 1)], behind(pts, h, state.shown && state.shown.kind === 'roundabout' ? state.shown.node : null));
        const turn = pure.stabilizeManeuver(state, mod.findUpcomingTurn(), 2);
        if (!turn) continue;
        const item = [turn.kind, turn.direction || null, Math.round(turn.node[0]), Math.round(turn.node[1])];
        if (turn.exit != null) item.push(turn.exit);
        const key = item.join('|');
        if (!vistos.has(key)) { vistos.add(key); ruta.man.push(item); }
      }
    }
  }
  return out;
}

function diferencias(viejo, nuevo) {
  const out = [];
  for (let r = 0; r < Math.max(viejo.length, nuevo.length); r++) {
    const A = (viejo[r] || {}).man || [], B = (nuevo[r] || {}).man || [];
    const nombre = `${(nuevo[r] || viejo[r]).from} -> ${(nuevo[r] || viejo[r]).to}`;
    const k = (m) => m.join('|');
    const sa = new Set(A.map(k)), sb = new Set(B.map(k));
    for (const m of A) if (!sb.has(k(m))) out.push(`  - ${nombre}: ${m[0]} ${m[1] || ''} en (${m[2]},${m[3]})${m[4] != null ? ' salida ' + m[4] : ''}`);
    for (const m of B) if (!sa.has(k(m))) out.push(`  + ${nombre}: ${m[0]} ${m[1] || ''} en (${m[2]},${m[3]})${m[4] != null ? ' salida ' + m[4] : ''}`);
  }
  return out;
}

async function main() {
  const update = process.argv.includes('--update');
  const cadaSalida = process.argv.includes('--cada-salida');
  if (cadaSalida && update) throw new Error('check_avisos: --update va sin --cada-salida (la lista es con el ajuste apagado)');
  const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : { variants: {} };
  const h = harness();
  h.mod.setEveryExit(cadaSalida);
  const nuevo = { variants: {} };
  let falla = false;
  for (const [v, n] of Object.entries(VARIANTS)) {
    // Con el ?v= y el ?g= de la app: sin ellos, el CDN puede servir el grafo anterior.
    const bin = await bajar(`${BASE}/${v}/route-graph-${v}-v3.bin?v=${mapRev(v)}&g=${graphRev()}`);
    const cities = JSON.parse(await bajar(`${BASE}/${v}/Cities.json?v=${mapRev(v)}`));
    const sha = crypto.createHash('sha256').update(bin).digest('hex').slice(0, 16);
    const decoded = h.mod.decodeRouteGraphBin(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const g = h.mod.buildRouteGraph(decoded);
    if (timesRev()) {
      const tb = await bajar(`${BASE}/${v}/route-graph-${v}-times.bin?v=${mapRev(v)}&g=${graphRev()}&t=${timesRev()}`);
      g.edgeT = h.pure.decodeTimesBin(tb.buffer.slice(tb.byteOffset, tb.byteOffset + tb.byteLength), decoded.n, decoded.ne);
    }
    const prefabsLocal = process.env.TRUCKDASH_PREFABS_DIR;
    if (prefabsRev() || prefabsLocal) {
      const pb = prefabsLocal
        ? fs.readFileSync(path.join(prefabsLocal, v, `route-graph-${v}-prefabs.bin`))
        : await bajar(`${BASE}/${v}/route-graph-${v}-prefabs.bin?v=${mapRev(v)}&g=${graphRev()}&p=${prefabsRev()}`);
      g.edgePrefab = h.pure.decodePrefabsBin(pb.buffer.slice(pb.byteOffset, pb.byteOffset + pb.byteLength), decoded.n, decoded.ne);
      if (h.pure.decodePrefabRoundabouts) g.edgeRoundabout = h.pure.decodePrefabRoundabouts(pb.buffer.slice(pb.byteOffset, pb.byteOffset + pb.byteLength), decoded.n, decoded.ne);
      if (h.pure.decodePrefabExactTurns) g.exactTurns = h.pure.decodePrefabExactTurns(pb.buffer.slice(pb.byteOffset, pb.byteOffset + pb.byteLength), decoded.n, decoded.ne);
      if (!g.edgePrefab) throw new Error(`check_avisos: el -prefabs.bin de ${v} no es de este grafo`);
    }
    h.mod.setLanes(await bajarCarriles(h.pure, v, decoded));
    const rutas = simular(h, g, Array.isArray(cities) ? cities : Object.values(cities), n);
    const total = rutas.reduce((s, r) => s + r.man.length, 0);
    nuevo.variants[v] = { graph: sha, routes: rutas };
    const g0 = golden.variants[v];
    if (!g0) { console.log(`${v}: sin lista guardada (${total} avisos en ${rutas.length} rutas)`); continue; }
    const diff = diferencias(g0.routes, rutas);
    if (g0.graph !== sha) {
      console.log(`${v}: el grafo de R2 cambio (${g0.graph} -> ${sha}); ${diff.length} avisos distintos. Regenerar con --update y revisar el diff.`);
      continue;
    }
    if (diff.length && cadaSalida) {
      console.log(`${v}: con el ajuste "en cada salida", ${diff.length} avisos distintos (${total} en ${rutas.length} rutas):`);
      for (const linea of diff) console.log(linea);
    } else if (diff.length) {
      falla = true;
      console.log(`${v}: ${diff.length} avisos cambiaron con el mismo grafo (es el codigo):`);
      for (const linea of diff.slice(0, 80)) console.log(linea);
      if (diff.length > 80) console.log(`  ... y ${diff.length - 80} mas`);
    } else {
      console.log(`${v}: ${total} avisos en ${rutas.length} rutas, iguales a la lista`);
    }
  }
  if (update) {
    fs.writeFileSync(GOLDEN, JSON.stringify(nuevo, null, 0).replace(/\{"from"/g, '\n{"from"') + '\n');
    console.log(`lista reescrita: ${path.relative(ROOT, GOLDEN)}`);
    return;
  }
  if (falla) {
    console.log('\nSi el cambio es a proposito: node tools/check_avisos.js --update y commitear la lista con el cambio.');
    process.exit(1);
  }
}

// Sin el secreto (el PR de un fork: GitHub no le pasa los secretos) R2 dice
// 403 y no hay con que comparar: se saltea con un aviso, no se falla. Con el
// secreto puesto, un 403 es un error de verdad.
if (require.main === module) main().catch(e => {
  if (e.status === 403 && !MAPS_KEY) {
    console.log('::warning::check_avisos: los mapas de R2 piden TRUCKDASH_MAPS_KEY y no esta; se saltea.');
    process.exit(0);
  }
  console.error(e);
  process.exit(2);
});
module.exports = { harness, bajar, bajarCarriles, mapRev, graphRev, timesRev, lanesRev, prefabsRev, BASE };
