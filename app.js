'use strict';

/* ============================================================
   Campus Compass — DAA course project
   Algorithms from the course:
   - BFS: fewest stops (ignores minutes), O(V + E)
   - Floyd–Warshall: all-pairs shortest paths, O(V^3)
   - Johnson: Bellman–Ford reweighting + Dijkstra from each
     place, O(V*E log V) with the binary heap used here
     (a Fibonacci heap would give O(V^2 log V + V*E))
   - Emergency planner: k-centre on the all-pairs table, exact
     search and a greedy 2-approximation, plus critical roads
   ============================================================ */

/* ---------------- Default map data ---------------- */

const DEFAULT_PLACES = [
  { id: 'p1',  name: 'Main Gate',      x: 120, y: 560 },
  { id: 'p2',  name: 'Admin Block',    x: 250, y: 470 },
  { id: 'p3',  name: 'Library',        x: 400, y: 360 },
  { id: 'p4',  name: 'CS Block',       x: 560, y: 250 },
  { id: 'p5',  name: 'Cafeteria',      x: 700, y: 390 },
  { id: 'p6',  name: 'Student Hostel', x: 850, y: 540 },
  { id: 'p7',  name: 'Sports Ground',  x: 800, y: 200 },
  { id: 'p8',  name: 'Auditorium',     x: 480, y: 120 },
  { id: 'p9',  name: 'Bus Stop',       x: 120, y: 300 },
  { id: 'p10', name: 'Medical Centre', x: 300, y: 210 },
  { id: 'p11', name: 'Parking Lot',    x: 580, y: 560 },
];

const DEFAULT_ROADS = [
  { id: 'r1',  a: 'p1',  b: 'p2',  base: 4, rush: false, closed: false },
  { id: 'r2',  a: 'p1',  b: 'p9',  base: 6, rush: false, closed: false },
  { id: 'r3',  a: 'p2',  b: 'p3',  base: 5, rush: true,  closed: false },
  { id: 'r4',  a: 'p2',  b: 'p10', base: 6, rush: false, closed: false },
  { id: 'r5',  a: 'p2',  b: 'p11', base: 9, rush: false, closed: false },
  { id: 'r6',  a: 'p9',  b: 'p10', base: 4, rush: false, closed: false },
  { id: 'r7',  a: 'p10', b: 'p8',  base: 6, rush: false, closed: false },
  { id: 'r8',  a: 'p10', b: 'p3',  base: 5, rush: false, closed: false },
  { id: 'r9',  a: 'p8',  b: 'p4',  base: 5, rush: false, closed: false },
  { id: 'r10', a: 'p8',  b: 'p7',  base: 8, rush: false, closed: false },
  { id: 'r11', a: 'p3',  b: 'p4',  base: 4, rush: true,  closed: false },
  { id: 'r12', a: 'p3',  b: 'p11', base: 6, rush: false, closed: false },
  { id: 'r13', a: 'p4',  b: 'p5',  base: 5, rush: true,  closed: false },
  { id: 'r14', a: 'p4',  b: 'p7',  base: 4, rush: false, closed: false },
  { id: 'r15', a: 'p7',  b: 'p5',  base: 7, rush: false, closed: false },
  { id: 'r16', a: 'p5',  b: 'p6',  base: 6, rush: true,  closed: true  },
  { id: 'r17', a: 'p5',  b: 'p11', base: 6, rush: false, closed: false },
  { id: 'r18', a: 'p11', b: 'p6',  base: 5, rush: false, closed: false },
  { id: 'r19', a: 'p3',  b: 'p5',  base: 8, rush: false, closed: true  },
];

const SCENARIO_INFO = {
  normal: { name: 'Normal' },
  rush:   { name: 'Rush hour' },
  rain:   { name: 'Heavy rain' },
  works:  { name: 'Road works' },
};

/* ---------------- State ---------------- */

function demoState() {
  return {
    title: 'Small demo campus',
    unit: 'min',            // 'min' or 's': what road.base counts
    backdrop: 'demo',       // 'demo' | 'nust' | 'none'
    places: DEFAULT_PLACES.map((p) => ({ ...p })),
    roads: DEFAULT_ROADS.map((r) => ({ ...r, oneway: false })),
    scenario: 'normal',
    time: 10,               // hour of day, 0-23 (10:00 is neutral traffic)
    tab: 'planner',
    editMode: false,
    tool: 'move',
    selected: null,          // { type: 'place' | 'road', id }
    pendingRoadFrom: null,   // first place picked in "Add road"
    fromId: 'p1',
    toId: 'p5',
    checkpoints: [],      // place ids to visit on the way, in the order added
    mode: 'fastest',         // 'fastest' | 'stops'
    route: null,
    lab: null,
    bench: null,
    traceAlgo: 'bfs',     // 'bfs' | 'fw' | 'johnson'
    traceStep: 0,
    stationId: 'p10',     // where the ambulance waits today
    stationCount: 1,      // how many stations to place, 1-3
    plan: null,
    uidPlace: 12,
    uidRoad: 20,
  };
}

/* The app opens on the real NUST H-12 map from nust-map.js. */
function freshState() {
  const s = demoState();
  if (typeof NUST_MAP === 'undefined') return s;
  const data = parseMapData(NUST_MAP);
  if (data.error) return s;
  return Object.assign(s, data, {
    stationId: null,
    uidPlace: data.places.length + 1,
    uidRoad: data.roads.length + 1,
  });
}

let state = null; // set at the end of the file, once every helper exists

/* Junctions are road crossings. Routes pass through them, but they are not
   places people travel to, so menus, tables and the planner skip them.     */
function isPlace(p) { return p.kind !== 'junction'; }
function placeIndices() {
  const list = [];
  state.places.forEach((p, i) => { if (isPlace(p)) list.push(i); });
  return list;
}

/* Show a time in the unit of the current map: 17 min, or 3:11 min. */
function formatTime(v, withUnit = true) {
  if (!Number.isFinite(v)) return '∞';
  let text = String(Math.round(v * 10) / 10);
  if (state.unit === 's') {
    const s = Math.round(v);
    text = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  return withUnit ? text + ' min' : text;
}

/* ---------------- DOM references ---------------- */

const els = {
  svg: document.getElementById('map'),
  mapFrame: document.getElementById('mapFrame'),
  mapStat: document.getElementById('mapStat'),
  editToggle: document.getElementById('editToggle'),
  resetBtn: document.getElementById('resetBtn'),
  tabBtns: Array.from(document.querySelectorAll('.tab')),
  panelPlanner: document.getElementById('panel-planner'),
  panelLab: document.getElementById('panel-lab'),
  panelPlan: document.getElementById('panel-plan'),
  mapCredit: document.getElementById('mapCredit'),
  demoBtn: document.getElementById('demoBtn'),
  demoBackdrop: document.getElementById('demoBackdrop'),
  nustBackdrop: document.getElementById('nustBackdrop'),
  stationSelect: document.getElementById('stationSelect'),
  countBtns: Array.from(document.querySelectorAll('.count-btn')),
  planMount: document.getElementById('planMount'),
  planNote: document.getElementById('planNote'),
  labNegative: document.getElementById('labNegative'),
  scenarioGrid: document.getElementById('scenarioGrid'),
  scenarioNote: document.getElementById('scenarioNote'),
  fromSelect: document.getElementById('fromSelect'),
  toSelect: document.getElementById('toSelect'),
  swapBtn: document.getElementById('swapBtn'),
  modeBtns: Array.from(document.querySelectorAll('.mode-btn[data-mode]')),
  checkSelect: document.getElementById('checkSelect'),
  checkAdd: document.getElementById('checkAdd'),
  checkHostels: document.getElementById('checkHostels'),
  checkClear: document.getElementById('checkClear'),
  checkList: document.getElementById('checkList'),
  resultMount: document.getElementById('resultMount'),
  labStats: document.getElementById('labStats'),
  labVerify: document.getElementById('labVerify'),
  matrixWrap: document.getElementById('matrixWrap'),
  benchStatus: document.getElementById('benchStatus'),
  benchBtn: document.getElementById('benchBtn'),
  benchWrap: document.getElementById('benchWrap'),
  traceAlgoBtns: Array.from(document.querySelectorAll('.trace-algo')),
  traceSub: document.getElementById('traceSub'),
  traceCard: document.getElementById('traceCard'),
  tracePrev: document.getElementById('tracePrev'),
  traceNext: document.getElementById('traceNext'),
  tracePos: document.getElementById('tracePos'),
  traceNote: document.getElementById('traceNote'),
  saveMapBtn: document.getElementById('saveMapBtn'),
  loadMapBtn: document.getElementById('loadMapBtn'),
  loadMapFile: document.getElementById('loadMapFile'),
  sampleBtn: document.getElementById('sampleBtn'),
  timeRange: document.getElementById('timeRange'),
  timeValue: document.getElementById('timeValue'),
  editToolbar: document.getElementById('editToolbar'),
  toolBtns: Array.from(document.querySelectorAll('.tool-btn')),
  pinTray: document.getElementById('pinTray'),
  zoomIn: document.getElementById('zoomIn'),
  zoomOut: document.getElementById('zoomOut'),
  zoomFit: document.getElementById('zoomFit'),
  undoBtn: document.getElementById('undoBtn'),
  mapsMenu: document.getElementById('mapsMenu'),
  helpBoard: document.getElementById('helpBoard'),
  helpLabel: document.getElementById('helpLabel'),
  helpClock: document.getElementById('helpClock'),
  helpScale: document.getElementById('helpScale'),
  helpReplay: document.getElementById('helpReplay'),
  toolHint: document.getElementById('toolHint'),
  inspector: document.getElementById('inspector'),
};

/* ---------------- Small helpers ---------------- */

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

function displayName(place) {
  const n = (place.name || '').trim();
  return n || 'Unnamed place';
}

function getPlace(id) { return state.places.find((p) => p.id === id) || null; }
function getRoad(id) { return state.roads.find((r) => r.id === id) || null; }

function formatMs(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 0.01) return ms.toFixed(4);
  if (ms < 1) return ms.toFixed(3);
  return ms.toFixed(2);
}

function shortName(name) {
  const s = (name || '').trim();
  if (!s) return '—';
  const known = {
    'Main Gate': 'Gate',
    'Admin Block': 'Admin',
    'Student Hostel': 'Hostel',
    'Sports Ground': 'Sports',
    'Bus Stop': 'Bus',
    'Medical Centre': 'Medical',
    'Parking Lot': 'Parking',
    'CS Block': 'CS',
    'Cafeteria': 'Cafe',
    'Auditorium': 'Aud',
  };
  if (known[s]) return known[s];
  const first = s.split(/\s+/)[0];
  return first.length > 8 ? first.slice(0, 7) + '…' : first;
}

/* ---------------- Scenario logic ----------------
   Effective travel time of a road under the active scenario.
   Returns null when the road is closed.                     */

/* Time of day factor: traffic is heavy at 08-09 and 16-17, quieter at night.
   10:00 and 14-15 are neutral (x1.0), so the default results stay the same. */
const TIME_FACTORS = [
  0.8, 0.8, 0.8, 0.8, 0.8, 0.8,
  0.9, 1.1, 1.5, 1.5, 1.0, 1.0,
  1.2, 1.2, 1.0, 1.0, 1.5, 1.5,
  1.2, 1.1, 0.9, 0.9, 0.9, 0.8,
];

function timeFactor(time = state.time) {
  return TIME_FACTORS[clamp(Math.round(time), 0, 23)];
}

function formatHour(h) {
  return String(Math.round(h)).padStart(2, '0') + ':00';
}

function effectiveCost(road, scenario, time = state.time) {
  if (scenario === 'works' && road.closed) return null;
  let factor = 1;
  if (scenario === 'rush' && road.rush) factor *= 1.8;
  if (scenario === 'rain') factor *= 1.4;
  factor *= timeFactor(time);
  return Math.max(1, Math.round(road.base * factor));
}

/* Build the weighted edge list for the current places, scenario and hour.
   A road is one edge; set oneway: true when traffic goes only a -> b. */
function activeEdges(scenario, time = state.time) {
  const index = new Map(state.places.map((p, i) => [p.id, i]));
  const list = [];
  for (const road of state.roads) {
    const u = index.get(road.a);
    const v = index.get(road.b);
    if (u === undefined || v === undefined) continue;
    const cost = effectiveCost(road, scenario, time);
    if (cost === null) continue;
    list.push({ u, v, cost, roadId: road.id, oneway: !!road.oneway });
  }
  return list;
}

/* One directed arc per road, plus the reverse arc when the road is two-way. */
function directedArcs(edges) {
  const arcs = [];
  for (const e of edges) {
    arcs.push({ u: e.u, v: e.v, cost: e.cost });
    if (!e.oneway) arcs.push({ u: e.v, v: e.u, cost: e.cost });
  }
  return arcs;
}

/* ---------------- Algorithms ---------------- */

/* BFS: fewest stops. Returns prev[v] = place before v (-1 if unseen). */
function bfsPrev(n, edges, source) {
  const adj = Array.from({ length: n }, () => []);
  for (const arc of directedArcs(edges)) {
    adj[arc.u].push(arc.v);
  }
  const prev = new Array(n).fill(-1);
  prev[source] = source;
  const queue = [source];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of adj[u]) {
      if (prev[v] === -1) {
        prev[v] = u;
        queue.push(v);
      }
    }
  }
  return prev;
}

function floydWarshall(n, edges) {
  const dist = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity))
  );
  const next = Array.from({ length: n }, () => new Array(n).fill(-1));
  for (let i = 0; i < n; i++) next[i][i] = i;

  for (const arc of directedArcs(edges)) {
    if (arc.cost < dist[arc.u][arc.v]) {
      dist[arc.u][arc.v] = arc.cost;
      next[arc.u][arc.v] = arc.v;
    }
  }

  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      if (dist[i][k] === Infinity) continue;
      for (let j = 0; j < n; j++) {
        const through = dist[i][k] + dist[k][j];
        if (through < dist[i][j]) {
          dist[i][j] = through;
          next[i][j] = next[i][k];
        }
      }
    }
  }
  return { dist, next };
}

function floydPath(next, s, t, n) {
  if (s === t) return [s];
  if (next[s][t] === -1) return null;
  const path = [s];
  let cur = s;
  let guard = 0;
  while (cur !== t && guard++ < n) {
    cur = next[cur][t];
    if (cur === -1) return null;
    path.push(cur);
  }
  return cur === t ? path : null;
}

/* Tiny binary min-heap for Dijkstra and Johnson. Items: [key, value]. */
class MinHeap {
  constructor() { this.data = []; }
  get size() { return this.data.length; }
  push(item) {
    const a = this.data;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.data;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

/* Johnson all-pairs shortest paths.
   1) Bellman–Ford from a virtual source (h[] = 0) gives potentials.
   2) Reweight every edge: w' = w + h[u] - h[v] (now non-negative).
   3) Dijkstra from every place on the reweighted graph.
   4) Convert distances back: d(u,v) = d'(u,v) - h[u] + h[v].       */
function johnson(n, edges) {
  const h = new Array(n).fill(0);
  const dir = directedArcs(edges).map((arc) => [arc.u, arc.v, arc.cost]);

  for (let i = 0; i < n - 1; i++) {
    let changed = false;
    for (const [u, v, w] of dir) {
      if (h[u] + w < h[v]) {
        h[v] = h[u] + w;
        changed = true;
      }
    }
    if (!changed) break;
  }

  const adj = Array.from({ length: n }, () => []);
  for (const [u, v, w] of dir) {
    adj[u].push([v, w + h[u] - h[v]]);
  }

  const dist = Array.from({ length: n }, () => new Array(n).fill(Infinity));
  for (let s = 0; s < n; s++) {
    const d = new Array(n).fill(Infinity);
    d[s] = 0;
    const heap = new MinHeap();
    heap.push([0, s]);
    while (heap.size) {
      const [du, u] = heap.pop();
      if (du > d[u]) continue;
      for (const [v, w] of adj[u]) {
        const nd = du + w;
        if (nd < d[v]) {
          d[v] = nd;
          heap.push([nd, v]);
        }
      }
    }
    for (let v = 0; v < n; v++) {
      if (d[v] < Infinity) dist[s][v] = d[v] - h[s] + h[v];
    }
  }
  return dist;
}

/* Solve one trip with the selected algorithm and scenario. */
function solvePath(mode, scenario, source, target, time = state.time) {
  const n = state.places.length;
  const edges = activeEdges(scenario, time);
  let pathIdx = null;
  let ms = 0;
  let algo = '';
  let complexity = '';
  let distTotal = 0;

  if (mode === 'stops') {
    const t0 = performance.now();
    const prev = bfsPrev(n, edges, source);
    ms = performance.now() - t0;
    algo = 'BFS';
    complexity = 'O(V + E)';
    if (prev[target] === -1) return { reachable: false };
    pathIdx = [];
    let cur = target;
    let guard = 0;
    while (cur !== source && guard++ <= n) {
      pathIdx.push(cur);
      cur = prev[cur];
    }
    pathIdx.push(source);
    pathIdx.reverse();
  } else {
    const t0 = performance.now();
    const { dist, next } = floydWarshall(n, edges);
    ms = performance.now() - t0;
    algo = 'Floyd–Warshall';
    complexity = 'O(V³)';
    if (dist[source][target] === Infinity) return { reachable: false };
    pathIdx = floydPath(next, source, target, n);
    if (!pathIdx) return { reachable: false };
    distTotal = dist[source][target];
  }

  const details = pathDetails(pathIdx, edges);
  if (!details) return { reachable: false };
  // The total from Floyd–Warshall must match the sum along the path.
  if (mode === 'fastest') details.totalTime = distTotal;
  return { reachable: true, ...details, ms, algo, complexity };
}

/* Turn a list of map indices into road ids and running times. */
function pathDetails(pathIdx, edges) {
  // Map each direction of travel to its cheapest open road.
  const edgeMap = new Map();
  const offer = (key, e) => {
    const existing = edgeMap.get(key);
    if (!existing || e.cost < existing.cost) edgeMap.set(key, e);
  };
  for (const e of edges) {
    offer(`${e.u}-${e.v}`, e);
    if (!e.oneway) offer(`${e.v}-${e.u}`, e);
  }

  const edgeIds = [];
  const cumTimes = [0];
  let running = 0;
  for (let i = 0; i < pathIdx.length - 1; i++) {
    const a = pathIdx[i];
    const b = pathIdx[i + 1];
    const e = edgeMap.get(`${a}-${b}`);
    if (!e) return null;
    edgeIds.push(e.roadId);
    running += e.cost;
    cumTimes.push(running);
  }

  return {
    pathIdx,
    pathIds: pathIdx.map((i) => state.places[i].id),
    edgeIds,
    totalTime: running,
    cumTimes,
  };
}

/* ---------------- Checkpoints: best visiting order ----------------
   Visit every checkpoint once between a fixed start and a fixed end. This is
   the travelling salesman problem with fixed ends, which is NP-hard.
   Held–Karp (dynamic programming over subsets) is exact:
     best[S][j] = cheapest way to leave the start, visit the set S, end at j
     best[S][j] = min over i in S \ {j} of best[S \ {j}][i] + cost(i, j)
   Time O(2^k * k^2), space O(2^k * k) for k checkpoints.                  */

const MAX_CHECKPOINTS = 10;

/* cost is a (k + 2) x (k + 2) table: 0 = start, 1..k = checkpoints, k + 1 = end. */
function heldKarp(cost) {
  const k = cost.length - 2;
  const end = k + 1;
  const full = (1 << k) - 1;
  const best = Array.from({ length: 1 << k }, () => new Array(k).fill(Infinity));
  const from = Array.from({ length: 1 << k }, () => new Array(k).fill(-1));
  for (let j = 0; j < k; j++) best[1 << j][j] = cost[0][j + 1];
  for (let set = 1; set <= full; set++) {
    for (let j = 0; j < k; j++) {
      if (!(set & (1 << j)) || best[set][j] === Infinity) continue;
      for (let next = 0; next < k; next++) {
        if (set & (1 << next)) continue;
        const bigger = set | (1 << next);
        const through = best[set][j] + cost[j + 1][next + 1];
        if (through < best[bigger][next]) {
          best[bigger][next] = through;
          from[bigger][next] = j;
        }
      }
    }
  }
  let last = -1;
  let total = Infinity;
  for (let j = 0; j < k; j++) {
    const t = best[full][j] + cost[j + 1][end];
    if (t < total) { total = t; last = j; }
  }
  if (last < 0) return null;
  const order = [];
  let set = full;
  while (last >= 0) {
    order.push(last + 1);
    const before = from[set][last];
    set ^= 1 << last;
    last = before;
  }
  return { order: order.reverse(), total };
}

/* Greedy comparison: always drive to the nearest unvisited checkpoint. */
function nearestFirst(cost) {
  const left = new Set(Array.from({ length: cost.length - 2 }, (_, i) => i + 1));
  const order = [];
  let cur = 0;
  while (left.size) {
    let pick = -1;
    for (const i of left) if (pick < 0 || cost[cur][i] < cost[cur][pick]) pick = i;
    order.push(pick);
    left.delete(pick);
    cur = pick;
  }
  return order;
}

/* Best route from source to target through every stop. */
function solveTour(mode, scenario, source, target, stops, time = state.time) {
  const n = state.places.length;
  const edges = activeEdges(scenario, time);
  const points = [source, ...stops, target];
  const t0 = performance.now();
  let leg;
  let cost;
  if (mode === 'stops') {
    const trees = points.map((p) => bfsPrev(n, edges, p));
    leg = (a, b) => {
      if (trees[a][points[b]] === -1) return null;
      const path = [points[b]];
      while (path[path.length - 1] !== points[a]) path.push(trees[a][path[path.length - 1]]);
      return path.reverse();
    };
    cost = points.map((_, a) => points.map((__, b) => { const p = leg(a, b); return p ? p.length - 1 : Infinity; }));
  } else {
    const { dist, next } = floydWarshall(n, edges);
    leg = (a, b) => floydPath(next, points[a], points[b], n);
    cost = points.map((p) => points.map((q) => dist[p][q]));
  }
  const result = heldKarp(cost);
  const ms = performance.now() - t0;
  if (!result) return { reachable: false };

  const build = (order) => {
    const visits = [0, ...order, points.length - 1];
    const path = [source];
    const at = [0];
    for (let i = 1; i < visits.length; i++) {
      path.push(...leg(visits[i - 1], visits[i]).slice(1));
      at.push(path.length - 1);
    }
    return { ...pathDetails(path, edges), at };
  };
  const added = stops.map((_, i) => i + 1);
  const best = build(result.order);
  // With closed or one-way roads another order may be impossible.
  const timeOf = (order) => {
    const visits = [0, ...order, points.length - 1];
    for (let i = 1; i < visits.length; i++) if (cost[visits[i - 1]][visits[i]] === Infinity) return Infinity;
    return build(order).totalTime;
  };
  return {
    reachable: true,
    ...best,
    ms,
    algo: 'Held–Karp',
    complexity: `${mode === 'stops' ? 'BFS per stop' : 'O(V³)'} + O(2ᵏ·k²), k = ${stops.length}`,
    tour: {
      ids: result.order.map((i) => state.places[stops[i - 1]].id),
      at: best.at,
      addedTime: timeOf(added),
      nearestTime: timeOf(nearestFirst(cost)),
    },
  };
}

/* ---------------- Route computation ---------------- */

function computeRoute() {
  const n = state.places.length;
  const fromIdx = state.places.findIndex((p) => p.id === state.fromId);
  const toIdx = state.places.findIndex((p) => p.id === state.toId);

  if (n === 0 || fromIdx < 0 || toIdx < 0) {
    state.route = { kind: 'empty' };
    return;
  }
  const stopIdx = state.checkpoints.map((id) => state.places.findIndex((p) => p.id === id));
  const solve = (scenario, time) => (stopIdx.length
    ? solveTour(state.mode, scenario, fromIdx, toIdx, stopIdx, time)
    : solvePath(state.mode, scenario, fromIdx, toIdx, time));
  if (fromIdx === toIdx && !stopIdx.length) {
    state.route = { kind: 'same', placeId: state.fromId };
    return;
  }

  const result = solve(state.scenario, state.time);
  if (!result.reachable) {
    state.route = { kind: 'unreachable', fromId: state.fromId, toId: state.toId };
    return;
  }

  // Compare with the Normal route at the neutral hour (10:00) to explain
  // what the scenario and the time of day changed.
  const tf = timeFactor();
  let changed = false;
  if (state.scenario !== 'normal' || tf !== 1) {
    const base = solve('normal', 10);
    changed = !base.reachable || base.pathIds.join('|') !== result.pathIds.join('|');
  }

  let why = '';
  if (state.scenario === 'works') {
    why = changed
      ? 'Road works closed a usual link, so this route takes a detour.'
      : 'Road works are active, but every road on this route is open.';
  } else if (state.scenario === 'rush') {
    why = changed
      ? 'Rush-hour delays changed the best route.'
      : 'Rush hour adds time, but this route is still the best choice.';
  } else if (state.scenario === 'rain') {
    why = changed
      ? 'Rain delays changed the best route.'
      : 'Rain adds time to every road, but this route is still the best choice.';
  } else if (tf > 1) {
    why = changed
      ? 'Traffic slows every road equally. Rounding to whole minutes moved a near-tie to another route.'
      : `At ${formatHour(state.time)} traffic adds time to every road, but this route is still the best choice.`;
  } else if (tf < 1) {
    why = 'Traffic is light at this hour, so every road is faster.';
  }

  state.route = {
    kind: 'ok',
    path: result.pathIds,
    edgeIds: result.edgeIds,
    totalTime: result.totalTime,
    cumTimes: result.cumTimes,
    stops: result.pathIds.length,
    algo: result.algo,
    complexity: result.complexity,
    ms: result.ms,
    tour: result.tour || null,
    changed,
    why,
  };
}

/* ---------------- Lab computation ---------------- */

function computeLab() {
  const n = state.places.length;
  const edges = activeEdges(state.scenario);
  if (n === 0) {
    state.lab = { n: 0, m: 0, bfsMs: 0, fwMs: 0, jhMs: 0, fw: [], agree: true };
    return;
  }

  // Warm up once so the timings exclude engine start-up, then average 10 runs
  // to smooth out timer noise. Large maps run once so the page stays responsive.
  const large = n > 150;
  if (!large) {
    for (let s = 0; s < n; s++) bfsPrev(n, edges, s);
    floydWarshall(n, edges);
    johnson(n, edges);
  }
  const RUNS = large ? 1 : 10;

  let bfsTotal = 0;
  for (let run = 0; run < RUNS; run++) {
    const t0 = performance.now();
    for (let s = 0; s < n; s++) bfsPrev(n, edges, s);
    bfsTotal += performance.now() - t0;
  }
  const bfsMs = bfsTotal / RUNS;

  let fw = null;
  let fwTotal = 0;
  for (let run = 0; run < RUNS; run++) {
    const t1 = performance.now();
    fw = floydWarshall(n, edges);
    fwTotal += performance.now() - t1;
  }
  const fwMs = fwTotal / RUNS;

  let jh = null;
  let jhTotal = 0;
  for (let run = 0; run < RUNS; run++) {
    const t2 = performance.now();
    jh = johnson(n, edges);
    jhTotal += performance.now() - t2;
  }
  const jhMs = jhTotal / RUNS;

  let agree = true;
  for (let i = 0; i < n && agree; i++) {
    for (let j = 0; j < n; j++) {
      const a = fw.dist[i][j];
      const b = jh[i][j];
      const aInf = !Number.isFinite(a);
      const bInf = !Number.isFinite(b);
      if (aInf !== bInf || (!aInf && Math.abs(a - b) > 1e-7)) {
        agree = false;
        break;
      }
    }
  }

  state.lab = { n, m: edges.length, bfsMs, fwMs, jhMs, fw: fw.dist, agree };
}

/* The 5-vertex graph from the Week 8 lecture (CLRS ch. 25). It has two
   negative arcs and no negative cycle, so Johnson's reweighting matters. */
const LECTURE_ARCS = [
  [0, 1, 3], [0, 2, 8], [0, 4, -4], [1, 3, 1], [1, 4, 7],
  [2, 1, 4], [3, 0, 2], [3, 2, -5], [4, 3, 6],
];

function negativeCheck() {
  const edges = LECTURE_ARCS.map(([u, v, cost]) => ({ u, v, cost, oneway: true }));
  const fw = floydWarshall(5, edges).dist;
  const jh = johnson(5, edges);
  return fw.every((row, i) => row.every((d, j) => d === jh[i][j]));
}

/* ---------------- Emergency planner ----------------
   Question 1: where should ambulances wait so that the worst-off place is
   reached as fast as possible? This is the k-centre problem on the
   all-pairs table. Exact search tries every set of k places: O(C(n, k) * n * k).
   The greedy method (Gonzalez) keeps today's station and repeatedly adds the
   place that is farthest from every station: O(n * k). Its worst case is at
   most twice the best possible when all roads are two-way.
   Question 2: which road closure hurts most? Close each open road in turn
   and solve again. Repeating Floyd–Warshall would cost O(E * V^3). Road maps
   are sparse and times are positive (so Johnson's h is 0), so we run only
   Johnson's Dijkstra stage from each of the P places: O(E * P * E log V).   */

const PLAN_LIMIT = 60;       // more places than this: greedy method only
const CRITICAL_LIMIT = 400;  // more roads than this: no closure ranking

/* Times from each source to each target, skipping one road. */
function placeTimes(n, edges, sources, skip) {
  const adj = Array.from({ length: n }, () => []);
  for (const e of edges) {
    if (e === skip) continue;
    adj[e.u].push([e.v, e.cost]);
    if (!e.oneway) adj[e.v].push([e.u, e.cost]);
  }
  return sources.map((s) => {
    const d = new Array(n).fill(Infinity);
    d[s] = 0;
    const heap = new MinHeap();
    heap.push([0, s]);
    while (heap.size) {
      const [du, u] = heap.pop();
      if (du > d[u]) continue;
      for (const [v, w] of adj[u]) {
        if (du + w < d[v]) { d[v] = du + w; heap.push([du + w, v]); }
      }
    }
    return sources.map((t) => d[t]);
  });
}

function coverage(dist, stations) {
  let worst = 0;
  let worstAt = stations[0];
  let sum = 0;
  for (let v = 0; v < dist.length; v++) {
    let best = Infinity;
    for (const s of stations) if (dist[s][v] < best) best = dist[s][v];
    sum += best;
    if (best > worst) { worst = best; worstAt = v; }
  }
  return { stations: stations.slice(), worst, worstAt, avg: sum / dist.length };
}

/* `fixed` stations are always kept, so this also answers
   "keep today's station: what is the best place to add?" */
function exactStations(dist, k, fixed = []) {
  const n = dist.length;
  let best = null;
  const pick = fixed.slice();
  const walk = (start) => {
    if (pick.length === k) {
      const c = coverage(dist, pick);
      if (!best || c.worst < best.worst || (c.worst === best.worst && c.avg < best.avg)) best = c;
      return;
    }
    for (let i = start; i < n; i++) {
      if (fixed.includes(i)) continue;
      pick.push(i);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return best;
}

function greedyStations(dist, first, k) {
  const chosen = [first];
  while (chosen.length < k) {
    const c = coverage(dist, chosen);
    if (chosen.includes(c.worstAt)) break;
    chosen.push(c.worstAt);
  }
  return coverage(dist, chosen);
}

/* Rank roads by the travel time that all pairs lose when the road closes.
   Roads that cut places off come first. A road that serves a single place
   on a map with junctions is just its driveway, so it is left out.        */
function criticalRoads(n, edges, dist, station, sources) {
  const p = sources.length;
  const hasJunctions = p < n;
  const rows = [];
  for (const edge of edges) {
    const without = placeTimes(n, edges, sources, edge);
    let added = 0;
    let cut = 0;
    const lost = new Array(p).fill(0);
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) {
        if (dist[i][j] === Infinity) continue;
        if (without[i][j] === Infinity) { cut++; lost[i]++; lost[j]++; }
        else added += without[i][j] - dist[i][j];
      }
    }
    if (hasJunctions && cut && lost.some((x) => x === cut)) continue;
    rows.push({ roadId: edge.roadId, added, cut, worst: coverage(without, [station]).worst });
  }
  return rows.sort((a, b) => b.cut - a.cut || b.added - a.added);
}

function computePlan() {
  const n = state.places.length;
  const sources = placeIndices();
  if (sources.length < 2) { state.plan = null; return; }
  const spots = sources.map((i) => state.places[i]);
  let station = spots.findIndex((p) => p.id === state.stationId);
  if (station < 0) {
    station = Math.max(0, spots.findIndex((p) => /medical/i.test(p.name)));
    state.stationId = spots[station].id;
  }
  const edges = activeEdges(state.scenario);
  const all = floydWarshall(n, edges).dist;
  const dist = sources.map((i) => sources.map((j) => all[i][j]));
  const k = Math.min(state.stationCount, spots.length);
  const small = spots.length <= PLAN_LIMIT;
  // Solve on place numbers, then report map indices.
  const onMap = (c) => ({ ...c, stations: c.stations.map((i) => sources[i]), worstAt: sources[c.worstAt] });
  state.plan = {
    all,
    now: onMap(coverage(dist, [station])),
    greedy: onMap(greedyStations(dist, station, k)),
    keep: small && k > 1 ? onMap(exactStations(dist, k, [station])) : null,
    exact: small ? onMap(exactStations(dist, k)) : null,
    critical: small && edges.length <= CRITICAL_LIMIT
      ? criticalRoads(n, edges, dist, station, sources).slice(0, 5) : null,
    twoWay: edges.every((e) => !e.oneway),
  };
}

/* Name a road by its street name and the nearest named places. */
function nearestPlace(p) {
  if (isPlace(p)) return displayName(p);
  let best = null;
  let bestD = Infinity;
  for (const q of state.places) {
    if (!isPlace(q)) continue;
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < bestD) { bestD = d; best = q; }
  }
  return best ? displayName(best) : 'junction';
}

function roadLabel(road) {
  const a = getPlace(road.a);
  const b = getPlace(road.b);
  if (isPlace(a) && isPlace(b)) return `${displayName(a)} ${road.oneway ? '→' : '–'} ${displayName(b)}`;
  const na = nearestPlace(a);
  const nb = nearestPlace(b);
  return `${road.name || 'Campus road'}, ${na === nb ? 'near ' + na : na + ' – ' + nb}`;
}

/* ---------------- Response map ----------------
   Colours every road by how long help takes to arrive, using the all-pairs
   table. The colours spread outwards in arrival order.                     */

const WAVE_MS = 1500;
let waveKey = null;
let waveOn = false;
let waveFrame = 0;

/* The plan shown on the map: the one clicked, else the recommended one. */
function shownPlan(plan) {
  return plan[state.planView] ? state.planView : plan.keep ? 'keep' : plan.exact ? 'exact' : 'greedy';
}

/* Shortest time from the nearest station to every place and junction. */
function arrivalTimes(plan) {
  const { stations } = plan[shownPlan(plan)];
  return state.places.map((_, i) => Math.min(...stations.map((s) => plan.all[s][i])));
}

function bandLimits() {
  return state.unit === 's' ? [60, 120, 180] : [5, 10, 15];
}

function bandOf(t) {
  const at = bandLimits().findIndex((limit) => t <= limit);
  return at < 0 ? 3 : at;
}

function wantsMotion() {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function renderHelpBoard() {
  cancelAnimationFrame(waveFrame);
  const plan = state.tab === 'plan' ? state.plan : null;
  els.helpBoard.hidden = !plan || state.editMode;
  if (!plan) return;
  const shown = plan[shownPlan(plan)];
  const reached = Number.isFinite(shown.worst);
  els.helpLabel.textContent = reached ? 'Help reaches every place within' : 'Some places cannot be reached';
  const [a, b, c] = bandLimits().map((t) => (state.unit === 's' ? t / 60 : t));
  els.helpScale.innerHTML = [`0–${a}`, `${a}–${b}`, `${b}–${c}`, `${c}+ min`]
    .map((text, i) => `<span><i class="band-${i}"></i>${text}</span>`).join('');
  const show = (t) => { els.helpClock.textContent = reached ? formatTime(t, false) : '–'; };
  show(shown.worst);
  if (!waveOn || !reached || !wantsMotion()) return;
  const start = performance.now();
  const tick = (now) => {
    const part = clamp((now - start) / WAVE_MS, 0, 1);
    show(Math.round(shown.worst * part));
    if (part < 1) waveFrame = requestAnimationFrame(tick);
  };
  waveFrame = requestAnimationFrame(tick);
}

/* Play the spread only when the plan or the conditions change. */
function checkWave() {
  const key = state.tab === 'plan' && state.plan
    ? [state.scenario, state.places.length, ...state.plan[shownPlan(state.plan)].stations].join() : null;
  waveOn = key !== null && key !== waveKey;
  waveKey = key;
}

/* One vehicle drives a new route once, to show its direction. */
let runKey = null;

function runRoute() {
  const route = state.tab === 'planner' && !state.editMode && state.route && state.route.kind === 'ok' ? state.route : null;
  const key = route ? route.path.join() : null;
  const isNew = key !== null && key !== runKey;
  runKey = key;
  if (!isNew || route.path.length < 2 || !wantsMotion()) return;
  const points = route.edgeIds.flatMap((id, i) => {
    const road = getRoad(id);
    const a = getPlace(road.a);
    const b = getPlace(road.b);
    const line = road.path || [[a.x, a.y], [b.x, b.y]];
    return road.a === route.path[i] ? line : [...line].reverse();
  });
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('class', 'route-runner');
  dot.setAttribute('r', '6');
  dot.innerHTML = `<animateMotion dur="1.4s" begin="indefinite" fill="freeze" calcMode="linear" path="M${points.map((p) => p.join(' ')).join('L')}" />`;
  els.svg.querySelector('#edgeLayer').appendChild(dot);
  const move = dot.firstElementChild;
  move.addEventListener('endEvent', () => dot.remove());
  move.beginElement();
}

function renderPlan() {
  els.countBtns.forEach((btn) => {
    const on = Number(btn.dataset.count) === state.stationCount;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  els.stationSelect.innerHTML = state.places
    .filter(isPlace)
    .map((p) => `<option value="${esc(p.id)}">${esc(displayName(p))}</option>`)
    .join('');
  els.stationSelect.value = state.stationId || '';

  const plan = state.plan;
  if (!plan) {
    els.planMount.innerHTML = '<p class="lab-note">Add at least two places to plan stations.</p>';
    els.planNote.textContent = '';
    return;
  }

  const mins = (v) => (Number.isFinite(v) ? formatTime(v) : 'not reachable');
  const shown = shownPlan(plan);
  const card = (title, c, key) => `<button class="algo-row plan-row" type="button" data-plan="${key}" aria-pressed="${key === shown}">
    <span class="algo-main">
      <span class="algo-badge">${title}${key === 'keep' ? ' <em>Recommended</em>' : ''}</span>
      <span class="algo-role">${esc(c.stations.map(tracePlaceName).join(' + '))}</span>
      <span class="algo-role">Hardest to reach: ${esc(tracePlaceName(c.worstAt))}</span>
    </span>
    <span class="algo-nums">
      <span class="algo-ms plan-worst">${mins(c.worst)}</span>
      <span class="algo-big-o">${Number.isFinite(c.avg) ? 'average ' + formatTime(c.avg, false) : 'some places cut off'}</span>
    </span>
  </button>`;

  let html = '<div class="algo-stack">' + card('Today', plan.now, 'now');
  if (plan.keep) html += card('Keep today, add the best', plan.keep, 'keep');
  if (plan.exact) html += card('Best from scratch (exact search)', plan.exact, 'exact');
  if (plan.greedy.stations.length > 1) html += card('Greedy: keep today, add farthest', plan.greedy, 'greedy');
  html += '</div>';

  if (plan.critical) {
    const rows = plan.critical.map((c) => {
      const road = getRoad(c.roadId);
      const label = roadLabel(road);
      return `<tr>
        <td title="${esc(label)}">${esc(label)}</td>
        <td>${c.cut ? `${c.cut} trips cut` : `+${formatTime(c.added, false)}`}</td>
        <td>${Number.isFinite(c.worst) ? formatTime(c.worst, false) : 'cut off'}</td>
      </tr>`;
    }).join('');
    html += `<div class="section-head lab-matrix-head">
        <h2>Most critical roads</h2>
        <p>Each open road is closed in turn and every trip is solved again. Times are minutes.</p>
      </div>
      <div class="matrix-wrap"><table class="bench plan-roads">
        <thead><tr><th scope="col">If this road closes</th><th scope="col">All trips</th><th scope="col">Worst from today</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
  }
  els.planMount.innerHTML = html;

  let note = 'Times are one-way driving from a station to each place. ';
  if (!plan.exact) note += `This map has more than ${PLAN_LIMIT} places, so only the greedy method runs. `;
  note += plan.twoWay
    ? 'Choosing the best k places is NP-hard when k is part of the input. Greedy is never worse than twice the best when all roads are two-way, as here.'
    : 'This map has one-way roads, so the greedy factor-of-two guarantee does not apply.';
  els.planNote.textContent = note;
}

/* ---------------- Scaling benchmark ----------------
   Builds connected random maps of different sizes and times the
   same three algorithms on each one.                        */

const BENCH_SIZES = [25, 50, 100, 200, 400];

function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/* Connected undirected map with about `avgDegree` roads per place. */
function generateGraph(n, avgDegree, seed) {
  const rand = makeRng(seed);
  const edges = [];
  const seen = new Set();
  const add = (u, v) => {
    if (u === v) return;
    const key = u < v ? u + '-' + v : v + '-' + u;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ u, v, cost: 1 + Math.floor(rand() * 10) });
  };
  // A path over all places keeps the map connected.
  for (let i = 1; i < n; i++) add(i - 1, i);
  // Extra roads until the target count is reached.
  const target = Math.max(n - 1, Math.round((n * avgDegree) / 2));
  let guard = 0;
  while (edges.length < target && guard++ < n * 40) {
    add(Math.floor(rand() * n), Math.floor(rand() * n));
  }
  return edges;
}

/* Time fn() in ms per call. Slow calls run once; fast calls repeat
   so the total time rises above the coarse browser timer.        */
function timeMs(fn) {
  const MIN_MS = 60;
  const MAX_REPS = 4000;
  let reps = 1;
  let elapsed = 0;
  for (;;) {
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) fn();
    elapsed = performance.now() - t0;
    if (elapsed >= MIN_MS || reps >= MAX_REPS) break;
    reps = Math.min(MAX_REPS, reps * (elapsed < 1 ? 10 : 2));
  }
  return elapsed / reps;
}

function runScalingBench() {
  const rows = [];
  for (const n of BENCH_SIZES) {
    const edges = generateGraph(n, 4, 1234 + n);

    // Warm up, and keep one result of each all-pairs algorithm for the check.
    for (let s = 0; s < n; s++) bfsPrev(n, edges, s);
    const fwOut = floydWarshall(n, edges);
    const jhOut = johnson(n, edges);

    let agree = true;
    for (let i = 0; i < n && agree; i++) {
      for (let j = 0; j < n; j++) {
        const a = fwOut.dist[i][j];
        const b = jhOut[i][j];
        const aInf = !Number.isFinite(a);
        const bInf = !Number.isFinite(b);
        if (aInf !== bInf || (!aInf && Math.abs(a - b) > 1e-7)) {
          agree = false;
          break;
        }
      }
    }

    const bfsMs = timeMs(() => {
      for (let s = 0; s < n; s++) bfsPrev(n, edges, s);
    });
    const fwMs = timeMs(() => floydWarshall(n, edges));
    const jhMs = timeMs(() => johnson(n, edges));

    rows.push({ n, m: edges.length, bfsMs, fwMs, jhMs, agree });
  }
  state.bench = rows;
  renderBenchPanel();
}

function startScalingBench() {
  if (els.benchBtn.disabled) return;
  els.benchBtn.disabled = true;
  els.benchStatus.textContent = 'Running the test on generated maps…';
  // Let the status text paint before the blocking work starts.
  setTimeout(() => {
    runScalingBench();
    els.benchBtn.disabled = false;
  }, 30);
}

function renderBenchPanel() {
  const rows = state.bench;
  if (!rows) {
    els.benchWrap.innerHTML = '<p>No test run yet.</p>';
    els.benchStatus.textContent = 'Run the test to time each algorithm on generated maps.';
    return;
  }
  const ms = (v) => (v < 1 ? v.toFixed(3) : v.toFixed(v < 100 ? 2 : 1)) + ' ms';
  let body = '';
  for (const r of rows) {
    body += `<tr>
      <td>${r.n}</td>
      <td>${r.m}</td>
      <td>${ms(r.bfsMs)}</td>
      <td>${ms(r.fwMs)}</td>
      <td>${ms(r.jhMs)}</td>
      <td class="${r.agree ? 'ok' : 'bad'}">${r.agree ? 'yes' : 'no'}</td>
    </tr>`;
  }
  els.benchWrap.innerHTML = `<table class="bench">
    <thead><tr>
      <th scope="col">Places</th>
      <th scope="col">Roads</th>
      <th scope="col">BFS</th>
      <th scope="col">Floyd–Warshall</th>
      <th scope="col">Johnson</th>
      <th scope="col">Match</th>
    </tr></thead>
    <tbody>${body}</tbody>
  </table>`;
  els.benchStatus.textContent = `Tested ${rows.length} generated maps. Match means Floyd–Warshall and Johnson give the same time for every pair.`;
}

/* ---------------- Step trace ----------------
   A step-by-step view for the defense. Each step shows the state
   after one loop of the algorithm, plus running counters.      */

function tracePlaceName(i) {
  const p = state.places[i];
  return p ? displayName(p) : 'Unknown';
}

function traceChips(indices) {
  return indices
    .map((i) => `<span class="trace-chip">${esc(tracePlaceName(i))}</span>`)
    .join('');
}

/* Traces show the raw numbers the algorithm adds, in the unit of the map. */
function unitWord() { return state.unit === 's' ? 's' : 'min'; }

function traceDist(d) {
  return d === Infinity ? '∞' : String(d);
}

/* BFS: one step per queue level. */
function traceBfs(n, edges, source, target) {
  const adj = Array.from({ length: n }, () => []);
  for (const arc of directedArcs(edges)) {
    adj[arc.u].push(arc.v);
  }
  const prev = new Array(n).fill(-1);
  prev[source] = source;
  let checks = 0;
  let updates = 0;
  const steps = [];
  let level = [source];
  let depth = 0;
  let found = source === target;

  steps.push({
    title: `Level 0: start at ${tracePlaceName(source)}`,
    html: `<p>Queue for this level: ${traceChips([source])}</p>
      <p>${esc(tracePlaceName(source))} has level 0. BFS checks every open road from this place before it moves one level deeper.</p>`,
    checks,
    updates,
  });

  while (level.length && !found) {
    const nextLevel = [];
    const parent = new Map();
    for (const u of level) {
      for (const v of adj[u]) {
        checks++;
        if (prev[v] === -1) {
          prev[v] = u;
          updates++;
          nextLevel.push(v);
          parent.set(v, u);
          if (v === target) found = true;
        }
      }
    }
    depth++;
    let body;
    if (nextLevel.length === 0) {
      body = '<p>No new place is found. The queue is empty, so the search ends.</p>';
    } else {
      const items = nextLevel
        .map((v) => `<li>${esc(tracePlaceName(v))} from ${esc(tracePlaceName(parent.get(v)))}</li>`)
        .join('');
      body = `<p>New places at level ${depth} (${nextLevel.length}):</p><ul>${items}</ul>
        <p class="trace-dim">Queue for this level: ${traceChips(nextLevel)}</p>`;
    }
    if (found) {
      body += `<p class="trace-good">${esc(tracePlaceName(target))} is found at level ${depth}.</p>`;
    }
    steps.push({
      title: `Level ${depth}: ${nextLevel.length} new place${nextLevel.length === 1 ? '' : 's'}`,
      html: body,
      checks,
      updates,
    });
    level = nextLevel;
  }

  if (prev[target] === -1) {
    steps.push({
      title: 'Done: no open route',
      html: `<p>${esc(tracePlaceName(target))} is never reached. There is no open route from ${esc(tracePlaceName(source))} under these conditions.</p>`,
      checks,
      updates,
    });
  } else {
    const path = [];
    let cur = target;
    let guard = 0;
    while (cur !== source && guard++ <= n) {
      path.push(cur);
      cur = prev[cur];
    }
    path.push(source);
    path.reverse();
    const missing = [];
    for (let i = 0; i < n; i++) if (prev[i] === -1) missing.push(i);
    steps.push({
      title: 'Done: fewest-stop path',
      html: `<p>Fewest-stop path: ${traceChips(path)}</p>
        <p>${path.length} stops, ${path.length - 1} road${path.length === 2 ? '' : 's'}.</p>
        <p class="trace-dim">${missing.length ? `Not visited when the search stopped: ${traceChips(missing)}` : 'Every place was visited before the search stopped.'}</p>`,
      checks,
      updates,
    });
  }

  return {
    label: 'BFS',
    steps,
    note: 'One BFS run checks each open road about once: O(V + E) comparisons. Checks count road scans from visited places. Updates count new places found.',
  };
}

/* Floyd–Warshall: one step per intermediate place k. */
function traceFw(n, edges, source, target) {
  const dist = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity))
  );
  const next = Array.from({ length: n }, () => new Array(n).fill(-1));
  for (let i = 0; i < n; i++) next[i][i] = i;
  for (const arc of directedArcs(edges)) {
    if (arc.cost < dist[arc.u][arc.v]) {
      dist[arc.u][arc.v] = arc.cost;
      next[arc.u][arc.v] = arc.v;
    }
  }

  let checks = 0;
  let updates = 0;
  const steps = [];

  steps.push({
    title: 'Start: direct road times',
    html: `<p>The table starts with direct road times (${edges.length} open road${edges.length === 1 ? '' : 's'}). A place to itself is 0. Every other pair without a road starts at ∞.</p>`,
    checks,
    updates,
  });

  for (let k = 0; k < n; k++) {
    const changed = [];
    for (let i = 0; i < n; i++) {
      if (dist[i][k] === Infinity) continue;
      for (let j = 0; j < n; j++) {
        checks++;
        const through = dist[i][k] + dist[k][j];
        if (through < dist[i][j]) {
          const old = dist[i][j];
          const via = `${dist[i][k]} + ${dist[k][j]}`;
          changed.push(`<li>${esc(tracePlaceName(i))} → ${esc(tracePlaceName(j))}: ${traceDist(old)} → <strong>${traceDist(through)}</strong> ${unitWord()} (${via})</li>`);
          dist[i][j] = through;
          next[i][j] = next[i][k];
          updates++;
        }
      }
    }
    const body = changed.length
      ? `<p>Pairs that got shorter through ${esc(tracePlaceName(k))} (${changed.length}):</p><ul>${changed.join('')}</ul>`
      : `<p>No pair got shorter through ${esc(tracePlaceName(k))}. Every pair already has a time as good as the path via ${esc(tracePlaceName(k))}.</p>`;
    steps.push({
      title: `k = ${k + 1}: allow paths through ${tracePlaceName(k)}`,
      html: body,
      checks,
      updates,
    });
  }

  const path = floydPath(next, source, target, n);
  let finalHtml;
  if (!path) {
    finalHtml = `<p>No open route from ${esc(tracePlaceName(source))} to ${esc(tracePlaceName(target))}.</p>`;
  } else {
    finalHtml = `<p>Fastest time from ${esc(tracePlaceName(source))} to ${esc(tracePlaceName(target))}: <strong>${formatTime(dist[source][target])}</strong>.</p>
      <p>Path: ${traceChips(path)}</p>
      <p class="trace-dim">Each k compares every pair (i, j) where i can reach k. One check adds dist[i][k] + dist[k][j] and compares it with dist[i][j].</p>`;
  }
  steps.push({ title: 'Done: all-pairs table is complete', html: finalHtml, checks, updates });

  return {
    label: 'Floyd–Warshall',
    steps,
    note: 'Floyd–Warshall tries each place as an intermediate point. The worst case is V³ checks. Updates count the times a distance became shorter.',
  };
}

/* Johnson: Bellman–Ford rounds, reweight pass, then Dijkstra. */
function traceJohnson(n, edges, source, target) {
  const dir = directedArcs(edges).map((arc) => [arc.u, arc.v, arc.cost]);
  const h = new Array(n).fill(0);
  let checks = 0;
  let updates = 0;
  const steps = [];

  steps.push({
    title: 'Start: add a virtual source',
    html: '<p>Imagine a helper place with a 0 min road to every place. Its value is called h. Every h starts at 0. Bellman–Ford tries to lower h[v] with h[u] + time(u, v).</p>',
    checks,
    updates,
  });

  let rounds = 0;
  for (let i = 0; i < n - 1; i++) {
    const changed = [];
    for (const [u, v, w] of dir) {
      checks++;
      if (h[u] + w < h[v]) {
        const old = h[v];
        changed.push(`<li>h of ${esc(tracePlaceName(v))}: ${old} → <strong>${h[u] + w}</strong> (from ${esc(tracePlaceName(u))}, time ${w})</li>`);
        h[v] = h[u] + w;
        updates++;
      }
    }
    rounds++;
    const allZero = h.every((x) => x === 0);
    let body;
    if (changed.length) {
      body = `<p>h values that went down (${changed.length}):</p><ul>${changed.join('')}</ul>`;
    } else {
      body = `<p>No h value changed, so Bellman–Ford stops early.</p>${
        allZero ? '<p class="trace-dim">Every road time is positive, so h = 0 already fits every road. The next step keeps every road time the same.</p>' : ''
      }`;
    }
    steps.push({ title: `Bellman–Ford round ${rounds}`, html: body, checks, updates });
    if (!changed.length) break;
  }

  let minW = Infinity;
  let maxW = -Infinity;
  const reweighted = [];
  for (const [u, v, w] of dir) {
    const nw = w + h[u] - h[v];
    reweighted.push([u, v, nw]);
    if (nw < minW) minW = nw;
    if (nw > maxW) maxW = nw;
  }
  const allZero = h.every((x) => x === 0);
  let reweightBody;
  if (dir.length === 0) {
    reweightBody = '<p>There are no open roads, so there is nothing to reweight. Dijkstra from the start finds no other place.</p>';
  } else {
    reweightBody = `<p>New time = old time + h[from] − h[to]. Reweighted times run from ${minW} to ${maxW} ${unitWord()}, so none is negative and Dijkstra can run.</p>${
      allZero ? '<p class="trace-dim">Every h is 0, so each road keeps its time. In this app all road times are positive, so reweighting changes nothing.</p>' : ''
    }`;
  }
  steps.push({
    title: 'Reweight every road',
    html: reweightBody,
    checks,
    updates,
  });

  const adj = Array.from({ length: n }, () => []);
  for (const [u, v, w] of reweighted) adj[u].push([v, w]);
  const d = new Array(n).fill(Infinity);
  const prev = new Array(n).fill(-1);
  const done = new Array(n).fill(false);
  d[source] = 0;
  const heap = new MinHeap();
  heap.push([0, source]);
  const settled = [];

  while (heap.size) {
    const [du, u] = heap.pop();
    if (du > d[u] || done[u]) continue;
    done[u] = true;
    settled.push(u);
    const shorter = [];
    for (const [v, w] of adj[u]) {
      checks++;
      const nd = du + w;
      if (nd < d[v]) {
        shorter.push(`<li>${esc(tracePlaceName(v))}: ${traceDist(d[v])} → <strong>${nd}</strong> ${unitWord()} (from ${esc(tracePlaceName(u))}, road ${w})</li>`);
        d[v] = nd;
        prev[v] = u;
        updates++;
        heap.push([nd, v]);
      }
    }
    const body = `<p>Settled so far: ${traceChips(settled)}</p>${
      shorter.length
        ? `<p>Shorter times found (${shorter.length}):</p><ul>${shorter.join('')}</ul>`
        : `<p>No shorter time found from ${esc(tracePlaceName(u))}.</p>`
    }`;
    steps.push({ title: `Dijkstra: settle ${tracePlaceName(u)} at ${du} ${unitWord()}`, html: body, checks, updates });
  }

  let finalHtml;
  if (!Number.isFinite(d[target])) {
    finalHtml = `<p>${esc(tracePlaceName(target))} is not reached, so there is no open route from ${esc(tracePlaceName(source))}.</p>`;
  } else {
    const path = [];
    let cur = target;
    let guard = 0;
    while (cur !== source && cur !== -1 && guard++ <= n) {
      path.push(cur);
      cur = prev[cur];
    }
    path.push(source);
    path.reverse();
    finalHtml = `<p>Convert back to real minutes: d = d′ − h[from] + h[to] = ${d[target]} − ${h[source]} + ${h[target]} = <strong>${d[target] - h[source] + h[target]} ${unitWord()}</strong>.</p>
      <p>Path: ${traceChips(path)}</p>`;
  }
  steps.push({
    title: `Done: travel time from ${tracePlaceName(source)} to ${tracePlaceName(target)}`,
    html: finalHtml,
    checks,
    updates,
  });

  return {
    label: 'Johnson',
    steps,
    note: 'Johnson runs Bellman–Ford rounds, one reweight pass, then Dijkstra from the start. Checks count road scans. Updates count changed h values and shorter times found.',
  };
}

function renderTrace() {
  const n = state.places.length;
  const fromIdx = state.places.findIndex((p) => p.id === state.fromId);
  const toIdx = state.places.findIndex((p) => p.id === state.toId);
  const ready = n > 0 && fromIdx >= 0 && toIdx >= 0;

  els.traceAlgoBtns.forEach((btn) => {
    const on = btn.dataset.trace === state.traceAlgo;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  });

  if (!ready) {
    els.traceSub.textContent = 'Walk through one algorithm on the current trip.';
    els.traceCard.innerHTML = '<p class="trace-empty">Add two places, then pick a start and a destination to trace an algorithm.</p>';
    els.tracePos.textContent = '—';
    els.tracePrev.disabled = true;
    els.traceNext.disabled = true;
    els.traceNote.textContent = '';
    return;
  }

  const edges = activeEdges(state.scenario);
  const trace = state.traceAlgo === 'fw'
    ? traceFw(n, edges, fromIdx, toIdx)
    : state.traceAlgo === 'johnson'
      ? traceJohnson(n, edges, fromIdx, toIdx)
      : traceBfs(n, edges, fromIdx, toIdx);

  state.traceStep = clamp(state.traceStep, 0, trace.steps.length - 1);
  const i = state.traceStep;
  const step = trace.steps[i];

  els.traceSub.textContent = `Walk through ${trace.label} on the current trip: ${tracePlaceName(fromIdx)} → ${tracePlaceName(toIdx)}.`;
  els.traceCard.innerHTML = `<div class="trace-head">
      <span class="trace-step">Step ${i + 1} of ${trace.steps.length}</span>
      <span class="trace-counts">Checks: ${step.checks} · Updates: ${step.updates}</span>
    </div>
    <p class="trace-title">${esc(step.title)}</p>
    <div class="trace-body">${step.html}</div>`;
  els.tracePos.textContent = `Step ${i + 1} of ${trace.steps.length}`;
  els.tracePrev.disabled = i === 0;
  els.traceNext.disabled = i === trace.steps.length - 1;
  els.traceNote.textContent = trace.note;
}

/* ---------------- Rendering: sidebar ---------------- */

function ensureEndpoints() {
  const spots = state.places.filter(isPlace);
  const ids = new Set(spots.map((p) => p.id));
  if (!ids.has(state.fromId)) state.fromId = spots[0] ? spots[0].id : null;
  if (!ids.has(state.toId)) {
    const other = spots.find((p) => p.id !== state.fromId);
    state.toId = other ? other.id : state.fromId;
  }
  // A checkpoint must exist and differ from both ends.
  state.checkpoints = state.checkpoints.filter((id) => ids.has(id) && id !== state.fromId && id !== state.toId);
}

function renderSelects() {
  ensureEndpoints();
  if (state.places.length === 0) {
    els.fromSelect.innerHTML = '<option value="">No places yet</option>';
    els.toSelect.innerHTML = '<option value="">No places yet</option>';
    els.fromSelect.value = '';
    els.toSelect.value = '';
    return;
  }
  const options = state.places
    .filter(isPlace)
    .map((p) => `<option value="${esc(p.id)}">${esc(displayName(p))}</option>`)
    .join('');
  els.fromSelect.innerHTML = options;
  els.toSelect.innerHTML = options;
  els.fromSelect.value = state.fromId || '';
  els.toSelect.value = state.toId || '';
}

function renderCheckpoints() {
  const free = state.places.filter((p) => isPlace(p) && p.id !== state.fromId && p.id !== state.toId
    && !state.checkpoints.includes(p.id));
  const isFull = state.checkpoints.length >= MAX_CHECKPOINTS;
  els.checkSelect.innerHTML = free.map((p) => `<option value="${esc(p.id)}">${esc(displayName(p))}</option>`).join('');
  els.checkAdd.disabled = isFull || !free.length;
  els.checkHostels.hidden = isFull || free.filter((p) => /hostel/i.test(p.name)).length < 2;
  els.checkClear.hidden = !state.checkpoints.length;
  els.checkList.innerHTML = state.checkpoints.length
    ? state.checkpoints.map((id) => {
        const name = esc(displayName(getPlace(id)));
        return `<button class="check-chip" type="button" data-check-id="${esc(id)}" aria-label="Remove ${name}">${name} <span aria-hidden="true">×</span></button>`;
      }).join('')
    : '<span class="check-empty">None yet. Add one here or click a place on the map.</span>';
}

function toggleCheckpoint(id) {
  if (id === state.fromId || id === state.toId) return;
  if (state.checkpoints.includes(id)) state.checkpoints = state.checkpoints.filter((c) => c !== id);
  else if (state.checkpoints.length < MAX_CHECKPOINTS) state.checkpoints.push(id);
  refresh();
}

function renderScenario() {
  const scenario = state.scenario;
  els.scenarioGrid.querySelectorAll('.condition').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.scenario === scenario));
  });

  const rushCount = state.roads.filter((r) => r.rush).length;
  const closedCount = state.roads.filter((r) => r.closed).length;
  let note = '';
  if (scenario === 'normal') {
    note = 'Normal: every road runs at its base time. Switch conditions above to watch routes react.';
  } else if (scenario === 'rush') {
    note = rushCount === 0
      ? 'Rush hour: no road is marked heavy, so times stay the same. Mark a road in the editor to test it.'
      : `Rush hour: adds 80% to ${rushCount} marked road${rushCount === 1 ? '' : 's'}.`;
  } else if (scenario === 'rain') {
    note = 'Heavy rain: adds 40% to every open road.';
  } else if (scenario === 'works') {
    note = closedCount === 0
      ? 'Road works: no road is marked closed. Tick “Closed in road works” on a road in the editor to test it.'
      : `Road works: closes ${closedCount} marked road${closedCount === 1 ? '' : 's'}. BFS and shortest paths skip them.`;
  }
  const tf = timeFactor();
  note += ` Time ${formatHour(state.time)}: traffic ×${tf.toFixed(1)}.`;
  els.scenarioNote.dataset.scenario = scenario;
  els.scenarioNote.textContent = note;
}

function renderMapStat() {
  const open = state.roads.filter((r) => effectiveCost(r, state.scenario, state.time) !== null).length;
  const count = placeIndices().length;
  const crossings = state.places.length - count;
  els.mapStat.textContent = `${count} place${count === 1 ? '' : 's'}${crossings ? ` · ${crossings} junctions` : ''} · ${open} road${open === 1 ? '' : 's'} open · ${formatHour(state.time)}`;
}

function renderTime() {
  if (!els.timeRange) return;
  const tf = timeFactor();
  els.timeRange.value = String(state.time);
  els.timeRange.setAttribute('aria-valuetext', `${formatHour(state.time)}`);
  els.timeValue.textContent = `${formatHour(state.time)} · traffic ×${tf.toFixed(1)}`;
}

function renderModeButtons() {
  const junctions = state.places.some((p) => !isPlace(p));
  els.modeBtns.forEach((btn) => {
    if (btn.dataset.mode === 'stops') btn.textContent = junctions ? 'Fewest road segments' : 'Fewest stops';
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function renderRouteBoard() {
  const r = state.route;
  const mount = els.resultMount;

  if (!r || r.kind === 'empty') {
    mount.innerHTML = `<div class="result-board is-empty">
      <p class="empty-title">Plan a route</p>
      <p>Add at least two places on the map, then choose a start and a destination.</p>
    </div>`;
    return;
  }

  if (r.kind === 'same') {
    const p = getPlace(r.placeId);
    mount.innerHTML = `<div class="result-board is-empty">
      <p class="empty-title">You are already there</p>
      <p>${esc(p ? displayName(p) : 'This place')} is both the start and the destination. Pick a different destination.</p>
    </div>`;
    return;
  }

  if (r.kind === 'unreachable') {
    const from = getPlace(r.fromId);
    const to = getPlace(r.toId);
    mount.innerHTML = `<div class="result-board is-empty">
      <p class="empty-title">No open route</p>
      <p>${esc(from ? displayName(from) : 'Start')} and ${esc(to ? displayName(to) : 'destination')} are not connected right now. Open a road in the editor or pick another scenario.</p>
    </div>`;
    return;
  }

  // On a map with junctions, list the places passed and each street used.
  let rows = [];
  let street = null;
  if (r.tour) {
    // A trip with checkpoints lists only the visits, in the best order.
    const names = [state.fromId, ...r.tour.ids, state.toId].map((id) => displayName(getPlace(id)));
    rows = names.map((name, v) => ({
      i: r.tour.at[v],
      label: v > 0 && v < names.length - 1 ? `${v}. ${name}` : name,
    }));
  } else r.path.forEach((id, i) => {
    const p = getPlace(id);
    if (i > 0 && (!isPlace(p) || !isPlace(getPlace(r.path[i - 1])))) {
      const name = getRoad(r.edgeIds[i - 1]).name || 'Campus road';
      if (name !== street) rows.push({ i, label: 'via ' + name, via: true });
      else if (rows[rows.length - 1].via) rows[rows.length - 1].i = i;
      street = name;
    }
    if (!p || isPlace(p)) {
      rows.push({ i, label: p ? displayName(p) : 'Unknown place' });
      street = null;
    }
  });
  const segments = r.path.length - 1;
  const hasJunctions = state.places.some((p) => !isPlace(p));

  const stops = rows.map(({ i, label: name, via }) => {
    const cum = r.cumTimes[i];
    return `<li class="route-stop${via ? ' is-via' : ''}">
      <span class="route-dot" aria-hidden="true"></span>
      <span class="route-name">${esc(name)}</span>
      <span class="route-cum">${i === 0 ? 'start' : via ? '' : formatTime(cum)}</span>
    </li>`;
  }).join('');

  let compare = '';
  if (r.tour && r.tour.ids.length > 1 && state.mode === 'fastest') {
    const item = (label, t) => `<span>${label} <b>${Number.isFinite(t) ? formatTime(t, false) : 'no route'}</b></span>`;
    compare = `<p class="tour-compare">${item('Best order', r.totalTime)}${item('Nearest first', r.tour.nearestTime)}${item('Order added', r.tour.addedTime)}</p>`;
  }

  const why = r.why ? `<p class="result-why">${esc(r.why)}</p>` : '';

  mount.innerHTML = `<div class="result-board">
    <div class="result-top">
      <p class="result-time"><span class="result-number">${formatTime(r.totalTime, false)}</span><span class="result-unit">min</span></p>
      <div class="result-chips">
        <span class="chip">${esc(r.algo)}</span>
        <span class="chip chip-quiet">${hasJunctions ? segments + ' segments' : r.stops + ' stops'}</span>
      </div>
    </div>
    ${compare}
    <ol class="route-list">${stops}</ol>
    ${why}
    <p class="result-foot">${esc(r.complexity)} · computed in ${formatMs(r.ms)} ms</p>
  </div>`;
}

function renderLabPanel() {
  const lab = state.lab;
  if (!lab || lab.n === 0) {
    els.labStats.innerHTML = '';
    els.labVerify.className = 'verify';
    els.labVerify.innerHTML = '<span class="verify-dot"></span>Add places to the map to run the comparison.';
    els.matrixWrap.innerHTML = '<p>No places on the map yet.</p>';
    return;
  }

  const row = (badge, role, ms, bigO) => `<div class="algo-row">
    <div class="algo-main">
      <span class="algo-badge">${badge}</span>
      <span class="algo-role">${role}</span>
    </div>
    <div class="algo-nums">
      <span class="algo-ms">${formatMs(ms)} ms</span>
      <span class="algo-big-o">${bigO}</span>
    </div>
  </div>`;

  els.labStats.innerHTML =
    row('BFS', 'Fewest stops from each place', lab.bfsMs, 'O(V(V + E))') +
    row('Floyd–Warshall', 'All-pairs shortest travel time', lab.fwMs, 'O(V³)') +
    row('Johnson', 'All-pairs via reweighting + Dijkstra', lab.jhMs, 'O(VE log V)');

  els.labNegative.textContent = negativeCheck()
    ? 'Negative-weight check: on the Week 8 lecture graph (arcs −4 and −5) both methods also agree on all 25 pairs. Dijkstra alone is not safe there; Johnson reweights first.'
    : 'Negative-weight check failed on the lecture graph.';

  const pairs = lab.n * lab.n;
  const shown = placeIndices();
  els.labVerify.className = 'verify' + (lab.agree ? '' : ' is-bad');
  els.labVerify.innerHTML = lab.agree
    ? `<span class="verify-dot"></span><span>Floyd–Warshall and Johnson agree on all ${pairs} ${shown.length < lab.n ? 'pairs of places and junctions' : 'place pairs'} with ${lab.m} open road${lab.m === 1 ? '' : 's'}.</span>`
    : `<span class="verify-dot"></span><span>Floyd–Warshall and Johnson returned different distances. Check the map for a closed or missing road.</span>`;

  let head = '<tr><th scope="col">From \\ To</th>';
  for (const p of shown.map((i) => state.places[i])) {
    head += `<th scope="col" title="${esc(displayName(p))}">${esc(shortName(displayName(p)))}</th>`;
  }
  head += '</tr>';

  let body = '';
  for (const i of shown) {
    const p = state.places[i];
    body += `<tr><th scope="row" title="${esc(displayName(p))}">${esc(shortName(displayName(p)))}</th>`;
    for (const j of shown) {
      const d = lab.fw[i][j];
      if (i === j) {
        body += '<td class="is-self">0</td>';
      } else if (!Number.isFinite(d)) {
        body += '<td class="is-inf" title="No open route">—</td>';
      } else {
        body += `<td>${formatTime(d, false)}</td>`;
      }
    }
    body += '</tr>';
  }

  els.matrixWrap.innerHTML = `<table class="matrix">
    <thead>${head}</thead>
    <tbody>${body}</tbody>
  </table>`;
}

/* ---------------- Rendering: map ---------------- */

function nodeLabelWidth(name) {
  return Math.max(46, name.length * 6.7 + 20);
}

function pillWidth(text) {
  return Math.max(38, text.length * 6.1 + 16);
}

function renderMap() {
  const byId = new Map(state.places.map((p) => [p.id, p]));
  const plan = state.tab === 'plan' ? state.plan : null;
  const stations = new Set(plan ? plan[shownPlan(plan)].stations.map((i) => state.places[i].id) : []);
  const criticalId = plan && plan.critical && plan.critical[0] ? plan.critical[0].roadId : null;
  const route = !plan && state.route && state.route.kind === 'ok' ? state.route : null;
  const routeEdges = new Set(route ? route.edgeIds : []);
  const routePath = route ? route.path : [];
  const routeStart = routePath.length > 1 ? routePath[0] : null;
  const routeEnd = routePath.length > 1 ? routePath[routePath.length - 1] : null;

  const detailed = state.places.some((p) => !isPlace(p));
  els.mapFrame.classList.toggle('is-detailed', detailed);
  els.demoBackdrop.toggleAttribute('hidden', state.backdrop !== 'demo');
  els.nustBackdrop.toggleAttribute('hidden', state.backdrop !== 'nust');
  els.mapCredit.hidden = state.backdrop !== 'nust';
  const arrive = new Map();
  let lastArrival = 1;
  let hardestId = null;
  if (plan) {
    const times = arrivalTimes(plan);
    state.places.forEach((p, i) => arrive.set(p.id, times[i]));
    lastArrival = Math.max(1, ...times.filter(Number.isFinite));
    hardestId = state.places[plan[shownPlan(plan)].worstAt].id;
  }
  // Colour by arrival time, and delay each colour until help gets there.
  const reach = (t) => (Number.isFinite(t)
    ? { cls: ` band-${bandOf(t)}`, delay: `style="--at:${(t / lastArrival).toFixed(3)}"` }
    : { cls: ' band-none', delay: '' });
  let baseEdges = '';
  let routeOverlay = '';
  let labels = '';

  for (const road of state.roads) {
    const a = byId.get(road.a);
    const b = byId.get(road.b);
    if (!a || !b) continue;

    const cost = effectiveCost(road, state.scenario, state.time);
    const isClosed = cost === null;
    const isSlowed = !isClosed && cost > road.base;
    const onRoute = routeEdges.has(road.id);
    const isSelected = state.selected && state.selected.type === 'road' && state.selected.id === road.id;

    const lineClass = 'road-line' + (isClosed ? ' is-closed' : isSlowed && !plan ? ' is-slowed' : '') + (road.id === criticalId ? ' is-critical' : '') + (isSelected ? ' is-selected' : '');
    const near = plan && !isClosed ? reach((arrive.get(road.a) + arrive.get(road.b)) / 2) : { cls: '', delay: '' };
    const points = road.path || [[a.x, a.y], [b.x, b.y]];
    const coords = `points="${points.map((q) => q.join(',')).join(' ')}"`;

    baseEdges += `<polyline class="road-casing" ${coords} />`;
    baseEdges += `<polyline class="${lineClass}${near.cls}" ${near.delay} ${coords} />`;
    baseEdges += `<polyline class="road-hit" data-edge-id="${road.id}" ${coords} />`;

    if (road.oneway) {
      // Put the arrow on the middle piece of the road's real shape.
      const m = Math.floor((points.length - 1) / 2);
      const [px, py] = points[m];
      const [qx, qy] = points[m + 1];
      const ang = (Math.atan2(qy - py, qx - px) * 180) / Math.PI;
      const ax = px + (qx - px) * (road.path ? 0.5 : 0.72);
      const ay = py + (qy - py) * (road.path ? 0.5 : 0.72);
      const arrowClass = 'road-arrow' + (isClosed ? ' is-closed' : '') + (isSelected ? ' is-selected' : '');
      baseEdges += `<polygon class="${arrowClass}" points="-6,-5 7,0 -6,5" transform="translate(${ax.toFixed(1)} ${ay.toFixed(1)}) rotate(${ang.toFixed(1)}) scale(${detailed ? 0.55 : 1})" />`;
    }

    if (onRoute) {
      routeOverlay += `<polyline class="route-under" ${coords} />`;
      routeOverlay += `<polyline class="route-line" ${coords} />`;
    }

    // Real maps have too many short roads for a time label on each one.
    if (detailed && !isSelected) continue;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const text = isClosed ? 'closed' : formatTime(cost);
    const w = pillWidth(text);
    const pillClass = 'edge-pill' + (isClosed ? ' is-closed' : isSlowed ? ' is-slowed' : '') + (onRoute ? ' on-route' : '') + (isSelected ? ' is-selected' : '');
    labels += `<g class="${pillClass}" aria-hidden="true">
      <rect x="${(mx - w / 2).toFixed(1)}" y="${(my - 10).toFixed(1)}" width="${w.toFixed(1)}" height="20" rx="10" />
      <text x="${mx.toFixed(1)}" y="${(my + 3.7).toFixed(1)}" text-anchor="middle">${esc(text)}</text>
    </g>`;
  }

  // Markers grow more slowly than the map, so zooming in separates them.
  // On a phone, markers are larger and only the important names show until you zoom in.
  const compact = els.mapFrame.clientWidth < 640;
  const markerScale = Math.pow(view.zoom, -0.6) * (compact && detailed ? 1.9 : 1);
  let nodes = '';
  if (detailed) {
    for (const p of state.places) {
      if (isPlace(p)) continue;
      const on = (state.selected && state.selected.id === p.id) || state.pendingRoadFrom === p.id;
      nodes += `<circle class="junction${on ? ' is-selected' : ''}" data-node-id="${p.id}" cx="${p.x}" cy="${p.y}" r="${on ? 5 : 2.2}" />`;
    }
  }
  for (const place of state.places) {
    if (!isPlace(place)) continue;
    const isHardest = place.id === hardestId;
    const name = displayName(place) + (isHardest && Number.isFinite(arrive.get(place.id)) ? '  ' + formatTime(arrive.get(place.id), false) : '');
    const isSelected = state.selected && state.selected.type === 'place' && state.selected.id === place.id;
    const isPending = state.pendingRoadFrom === place.id;
    const onRoute = routePath.includes(place.id);
    const isStart = place.id === routeStart;
    const isEnd = place.id === routeEnd;

    let fill = '#16303B';
    let stroke = '#FFFFFF';
    let radius = detailed ? 6.5 : 10.5;
    let letter = '';
    if (isStart) {
      fill = '#176B87';
      letter = 'A';
      radius = 13;
    } else if (isEnd) {
      fill = '#C9431C';
      letter = 'B';
      radius = 13;
    } else if (route && route.tour && route.tour.ids.includes(place.id)) {
      fill = '#7A4B12';
      letter = String(route.tour.ids.indexOf(place.id) + 1);
      radius = 12;
    } else if (stations.has(place.id)) {
      fill = '#176B87';
      letter = 'S';
      radius = 14;
    } else if (onRoute) {
      stroke = '#E1542B';
    }

    const halo = (isSelected || isPending)
      ? `<circle class="node-halo" r="${radius + 7}" />`
      : '';
    const letterEl = letter
      ? `<text class="node-letter" y="4" aria-hidden="true">${letter}</text>`
      : '';
    const tagW = nodeLabelWidth(name);
    const tagClass = 'node' + (isSelected ? ' is-selected' : '') + (isPending ? ' is-pending' : '') + (onRoute ? ' is-route' : '') + (isHardest ? ' is-hardest' : '');

    nodes += `<g class="${tagClass}" data-node-id="${place.id}" transform="translate(${place.x.toFixed(1)} ${place.y.toFixed(1)}) scale(${(compact && detailed && !letter && !isHardest ? markerScale / 1.4 : markerScale).toFixed(3)})">
      ${halo}
      <circle class="node-dot" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="3" />
      ${letterEl}
      ${compact && detailed && view.zoom < 2 && !letter && !isHardest && !isSelected ? '' : `<g transform="translate(${place.lx || 0} ${place.ly ? place.ly : radius + 18})">
        <rect class="node-tag-bg" x="${(-tagW / 2).toFixed(1)}" y="-11" width="${tagW.toFixed(1)}" height="22" rx="6" />
        <text class="node-tag-text" y="4">${esc(name)}</text>
      </g>`}
    </g>`;
  }

  els.svg.querySelector('#edgeLayer')?.remove();
  els.svg.querySelector('#nodeLayer')?.remove();

  const edgeLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  edgeLayer.setAttribute('id', 'edgeLayer');
  edgeLayer.innerHTML = baseEdges + routeOverlay + labels;

  const nodeLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  nodeLayer.setAttribute('id', 'nodeLayer');
  nodeLayer.innerHTML = nodes;

  els.svg.appendChild(edgeLayer);
  els.svg.appendChild(nodeLayer);
}

/* ---------------- Rendering: editing UI ---------------- */

function toolHintText() {
  switch (state.tool) {
    case 'addPlace':
      return 'Click an empty spot on the map to add a place.';
    case 'addRoad': {
      const from = state.pendingRoadFrom ? getPlace(state.pendingRoadFrom) : null;
      if (from) return `Now click the second place to finish the road from ${displayName(from)}.`;
      return 'Click the first place, then the second place, to add a road.';
    }
    case 'delete':
      return 'Click a place or road to remove it.';
    default:
      return 'Drag a place to move it. Click a place or road to edit it. Moving a place keeps its road times.';
  }
}

function renderToolbar() {
  els.editToolbar.hidden = !state.editMode;
  els.pinTray.hidden = state.editMode || state.tab !== 'planner';
  els.editToggle.textContent = state.editMode ? 'Done' : 'Edit map';
  els.editToggle.classList.toggle('is-on', state.editMode);
  els.editToggle.setAttribute('aria-pressed', String(state.editMode));
  els.mapFrame.classList.toggle('is-editing', state.editMode);
  els.mapFrame.dataset.tool = state.tool;

  els.toolBtns.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.tool === state.tool));
  });
  els.toolHint.textContent = state.editMode ? toolHintText() : '';
}

function renderInspector() {
  if (!state.editMode) {
    els.inspector.hidden = true;
    els.inspector.innerHTML = '';
    return;
  }
  els.inspector.hidden = false;

  const sel = state.selected;
  if (!sel) {
    els.inspector.innerHTML = `<div class="insp-head">
        <span class="insp-kind">Map editor</span>
      </div>
      <p class="insp-title">Make the map yours</p>
      <p class="insp-help">Pick a place or road to edit it. Drag places in Move mode. Use the tools to add a place, add a road, or delete something.</p>`;
    return;
  }

  if (sel.type === 'place') {
    const place = getPlace(sel.id);
    if (!place) {
      state.selected = null;
      renderInspector();
      return;
    }
    const connected = state.roads.filter((r) => r.a === place.id || r.b === place.id);
    const roadsHtml = connected.length
      ? connected.map((r) => {
          const otherId = r.a === place.id ? r.b : r.a;
          const other = getPlace(otherId);
          const cost = effectiveCost(r, state.scenario, state.time);
          const meta = cost === null ? 'closed now' : formatTime(cost);
          return `<button class="insp-road" type="button" data-action="select-road" data-road-id="${r.id}">
            <span>${esc(other ? displayName(other) : 'Missing place')}</span>
            <span class="insp-road-meta">${esc(meta)}</span>
          </button>`;
        }).join('')
      : '<p class="insp-empty">No roads yet. Use Add road to connect this place.</p>';

    els.inspector.innerHTML = `<div class="insp-head">
        <span class="insp-kind">Place</span>
        <button class="insp-close" type="button" data-action="close" aria-label="Close place details">×</button>
      </div>
      <label class="insp-label" for="placeName">Name</label>
      <input class="insp-input" id="placeName" data-field="placeName" type="text" maxlength="28" value="${esc(place.name)}" autocomplete="off" />
      <div class="insp-sub">Roads from here (${connected.length})</div>
      <div class="insp-roads">${roadsHtml}</div>
      <button class="btn btn-danger-soft" type="button" data-action="delete-place" data-place-id="${place.id}">Delete place</button>`;
    return;
  }

  if (sel.type === 'road') {
    const road = getRoad(sel.id);
    if (!road) {
      state.selected = null;
      renderInspector();
      return;
    }
    const a = getPlace(road.a);
    const b = getPlace(road.b);
    const cost = effectiveCost(road, state.scenario, state.time);
    const effectiveText = cost === null ? 'closed' : formatTime(cost);
    els.inspector.innerHTML = `<div class="insp-head">
        <span class="insp-kind">Road</span>
        <button class="insp-close" type="button" data-action="close" aria-label="Close road details">×</button>
      </div>
      <p class="insp-title">${esc(a ? displayName(a) : '?')} ${road.oneway ? '→' : '↔'} ${esc(b ? displayName(b) : '?')}</p>
      <label class="insp-label" for="roadBase">Base time (${state.unit === 's' ? 'seconds' : 'minutes'})</label>
      <input class="insp-input" id="roadBase" data-field="roadBase" type="number" inputmode="numeric" min="1" max="3600" step="1" value="${road.base}" />
      <p class="insp-help">In ${esc(SCENARIO_INFO[state.scenario].name)}: <strong id="inspEffective">${esc(effectiveText)}</strong></p>
      <div class="insp-checks">
        <label class="check">
          <input type="checkbox" data-field="roadOneway" ${road.oneway ? 'checked' : ''} />
          <span><strong>One-way road</strong><small>Traffic goes only from ${esc(a ? displayName(a) : 'A')} to ${esc(b ? displayName(b) : 'B')}</small></span>
        </label>
        <label class="check">
          <input type="checkbox" data-field="roadRush" ${road.rush ? 'checked' : ''} />
          <span><strong>Slow in rush hour</strong><small>Adds 80% in Rush hour</small></span>
        </label>
        <label class="check">
          <input type="checkbox" data-field="roadClosed" ${road.closed ? 'checked' : ''} />
          <span><strong>Closed in road works</strong><small>Removed in Road works</small></span>
        </label>
      </div>
      <button class="btn btn-danger-soft" type="button" data-action="delete-road" data-road-id="${road.id}">Delete road</button>`;
  }
}

/* ---------------- Refresh pipeline ---------------- */

function refresh(opts = {}) {
  if (opts.selects) renderSelects();
  ensureEndpoints();
  trackHistory();
  computeRoute();
  // The lab and the planner solve all pairs many times, so run them only when shown.
  if (state.tab === 'lab') computeLab();
  if (state.tab === 'plan') computePlan();
  renderScenario();
  renderMapStat();
  renderTime();
  renderModeButtons();
  renderCheckpoints();
  renderToolbar();
  checkWave();
  els.mapFrame.dataset.view = state.tab;
  els.mapFrame.classList.toggle('is-wave', waveOn);
  renderMap();
  renderHelpBoard();
  runRoute();
  renderRouteBoard();
  if (state.tab === 'lab') {
    renderLabPanel();
    renderBenchPanel();
    renderTrace();
  }
  if (state.tab === 'plan') renderPlan();
  if (opts.selects) renderSelects();
  if (opts.inspector) renderInspector();
}

/* ---------------- Editing actions ---------------- */

function setEditMode(on) {
  state.editMode = on;
  state.tool = 'move';
  state.pendingRoadFrom = null;
  state.selected = null;
  refresh({ inspector: true });
}

function setTool(tool) {
  state.tool = tool;
  state.pendingRoadFrom = null;
  state.selected = null;
  refresh({ inspector: true });
}

function addPlaceAt(x, y) {
  const id = 'p' + state.uidPlace++;
  const label = 'New place ' + (placeIndices().length + 1);
  state.places.push({
    id,
    name: label,
    x: clamp(x, 46, 954),
    y: clamp(y, 46, 636),
  });
  state.selected = { type: 'place', id };
  state.tool = 'move';
  state.pendingRoadFrom = null;
  refresh({ selects: true, inspector: true });
}

function tryAddRoad(secondId) {
  const firstId = state.pendingRoadFrom;
  if (!firstId) {
    state.pendingRoadFrom = secondId;
    state.selected = null;
    refresh({ inspector: true });
    return;
  }
  if (firstId === secondId) {
    state.pendingRoadFrom = null;
    refresh({ inspector: true });
    return;
  }
  const existing = state.roads.find(
    (r) => (r.a === firstId && r.b === secondId) || (r.a === secondId && r.b === firstId)
  );
  state.pendingRoadFrom = null;
  if (existing) {
    state.selected = { type: 'road', id: existing.id };
    refresh({ inspector: true });
    return;
  }
  const road = { id: 'r' + state.uidRoad++, a: firstId, b: secondId, base: state.unit === 's' ? 30 : 5, rush: false, closed: false, oneway: false };
  state.roads.push(road);
  state.selected = { type: 'road', id: road.id };
  refresh({ inspector: true });
}

function deletePlace(id) {
  const place = getPlace(id);
  if (!place) return;
  state.places = state.places.filter((p) => p.id !== id);
  state.roads = state.roads.filter((r) => r.a !== id && r.b !== id);
  if (state.selected && state.selected.type === 'place' && state.selected.id === id) state.selected = null;
  if (state.selected && state.selected.type === 'road' && !getRoad(state.selected.id)) state.selected = null;
  if (state.pendingRoadFrom === id) state.pendingRoadFrom = null;
  ensureEndpoints();
  refresh({ selects: true, inspector: true });
}

function deleteRoad(id) {
  state.roads = state.roads.filter((r) => r.id !== id);
  if (state.selected && state.selected.type === 'road' && state.selected.id === id) state.selected = null;
  refresh({ inspector: true });
}

/* ---------------- Save, load and larger sample maps ----------------
   Map files are plain JSON: { places, roads, scenario, time, fromId, toId }.
   Loading checks the data first so a bad file cannot break the app.   */

function saveMap() {
  const data = {
    app: 'Campus Compass',
    version: 2,
    title: state.title,
    unit: state.unit,
    backdrop: state.backdrop,
    savedAt: new Date().toISOString(),
    scenario: state.scenario,
    time: state.time,
    fromId: state.fromId,
    toId: state.toId,
    checkpoints: state.checkpoints,
    places: state.places,
    roads: state.roads,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'campus-compass-map.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* A road may carry its real shape: a list of at least two [x, y] points. */
function isPath(path) {
  return Array.isArray(path) && path.length > 1
    && path.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite));
}

function parseMapData(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { error: 'The file does not contain a map object.' };
  }
  const rawPlaces = Array.isArray(obj.places) ? obj.places : null;
  const rawRoads = Array.isArray(obj.roads) ? obj.roads : null;
  if (!rawPlaces || !rawRoads) return { error: 'The file needs a "places" list and a "roads" list.' };
  if (rawPlaces.length < 2 || rawPlaces.length > 400) return { error: 'A map needs between 2 and 400 places.' };
  if (rawRoads.length > 4000) return { error: 'A map can have at most 4000 roads.' };

  const places = [];
  const ids = new Set();
  for (const p of rawPlaces) {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id)) {
      return { error: 'Each place needs a unique text id.' };
    }
    const x = Number(p.x);
    const y = Number(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { error: 'Each place needs numeric x and y positions.' };
    ids.add(p.id);
    places.push({
      id: p.id,
      name: typeof p.name === 'string' ? p.name.slice(0, 28) : 'Unnamed place',
      x: clamp(x, 46, 954),
      y: clamp(y, 46, 636),
      ...(p.kind === 'junction' ? { kind: 'junction' } : {}),
      ...(Number.isFinite(p.lx) ? { lx: p.lx } : {}),
      ...(Number.isFinite(p.ly) ? { ly: p.ly } : {}),
    });
  }
  if (places.filter(isPlace).length < 2) return { error: 'A map needs at least 2 places that are not junctions.' };

  const roads = [];
  const roadIds = new Set();
  for (const r of rawRoads) {
    if (!r || typeof r.a !== 'string' || typeof r.b !== 'string' || !ids.has(r.a) || !ids.has(r.b) || r.a === r.b) {
      return { error: 'Each road needs two different place ids that exist in the places list.' };
    }
    const base = Number(r.base);
    if (!Number.isFinite(base)) return { error: 'Each road needs a numeric base time.' };
    let id = typeof r.id === 'string' && r.id ? r.id : 'r' + (roads.length + 1);
    if (roadIds.has(id)) id = 'r' + (roads.length + 1) + '-' + (roadIds.size + 1);
    roadIds.add(id);
    roads.push({
      id,
      a: r.a,
      b: r.b,
      base: clamp(Math.round(base), 1, 3600),
      rush: !!r.rush,
      closed: !!r.closed,
      oneway: !!r.oneway,
      ...(typeof r.name === 'string' && r.name ? { name: r.name.slice(0, 40) } : {}),
      ...(isPath(r.path) ? { path: r.path } : {}),
    });
  }

  const scenario = ['normal', 'rush', 'rain', 'works'].includes(obj.scenario) ? obj.scenario : 'normal';
  const timeNum = Number(obj.time);
  const time = Number.isFinite(timeNum) ? clamp(Math.round(timeNum), 0, 23) : 10;
  const fromId = typeof obj.fromId === 'string' && ids.has(obj.fromId) ? obj.fromId : null;
  const toId = typeof obj.toId === 'string' && ids.has(obj.toId) ? obj.toId : null;
  return {
    places, roads, scenario, time, fromId, toId,
    checkpoints: Array.isArray(obj.checkpoints)
      ? [...new Set(obj.checkpoints)].filter((id) => places.some((p) => p.id === id && isPlace(p))).slice(0, MAX_CHECKPOINTS)
      : [],
    title: typeof obj.title === 'string' ? obj.title.slice(0, 60) : 'Loaded map',
    unit: obj.unit === 's' ? 's' : 'min',
    backdrop: ['demo', 'nust'].includes(obj.backdrop) ? obj.backdrop : 'none',
  };
}

function applyLoadedMap(data) {
  clearHistory();
  state.places = data.places;
  state.roads = data.roads;
  state.title = data.title;
  state.unit = data.unit;
  state.backdrop = data.backdrop;
  state.stationId = null;
  state.scenario = data.scenario;
  state.time = data.time;
  state.fromId = data.fromId;
  state.toId = data.toId;
  state.checkpoints = data.checkpoints;
  state.selected = null;
  state.pendingRoadFrom = null;
  state.editMode = false;
  state.tool = 'move';
  state.traceStep = 0;
  let maxP = state.places.length;
  let maxR = state.roads.length;
  for (const p of state.places) {
    const m = /^[a-zA-Z]*?(\d+)$/.exec(p.id);
    if (m) maxP = Math.max(maxP, parseInt(m[1], 10));
  }
  for (const r of state.roads) {
    const m = /^[a-zA-Z]*?(\d+)$/.exec(r.id);
    if (m) maxR = Math.max(maxR, parseInt(m[1], 10));
  }
  state.uidPlace = maxP + 1;
  state.uidRoad = maxR + 1;
  ensureEndpoints();
  refresh({ selects: true, inspector: true });
}

/* Larger sample campus: 36 places in a 6 x 6 grid, 60 roads.
   Some roads are heavy in rush hour, two are closed in road works,
   and the two middle avenues are one-way (left to right). */
function buildBigCampus() {
  const names = [
    'North Gate', 'Security Office', 'Admin Block', 'Central Library', 'Lecture Hall 1', 'Lecture Hall 2',
    'Faculty Offices', 'Maths Block', 'Physics Lab', 'Chemistry Lab', 'CS Block', 'EE Block',
    'Design Studio', 'Innovation Hub', 'Auditorium', 'Seminar Room', 'Bookshop', 'Bank Branch',
    'Cafeteria', 'Student Centre', 'Medical Centre', 'Sports Complex', 'Gymnasium', 'Ground Office',
    'Hostel A', 'Hostel B', 'Hostel C', 'Parking Lot A', 'Parking Lot B', 'Bus Stop',
    'Research Lab', 'Bio Block', 'Business School', 'Post Office', 'Mosque', 'South Gate',
  ];
  const places = [];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const i = r * 6 + c;
      places.push({
        id: 'q' + (i + 1),
        name: names[i],
        x: 110 + c * 154,
        y: 130 + r * 96,
      });
    }
  }
  const roads = [];
  const addRoad = (a, b, base, rush, closed, oneway) => {
    roads.push({
      id: 's' + (roads.length + 1),
      a: 'q' + (a + 1),
      b: 'q' + (b + 1),
      base,
      rush: !!rush,
      closed: !!closed,
      oneway: !!oneway,
    });
  };
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 5; c++) {
      const i = r * 6 + c;
      addRoad(i, i + 1, 3 + ((r * 3 + c * 5) % 6), r % 2 === 1 && c % 3 === 0, false, r === 2 || r === 3);
    }
  }
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      const i = r * 6 + c;
      const n = roads.length;
      addRoad(i, i + 6, 3 + ((r * 5 + c * 7) % 6), c === 2 && r % 2 === 1, n === 38 || n === 51, false);
    }
  }
  return {
    places,
    roads,
    scenario: 'normal',
    time: 10,
    fromId: 'q1',
    toId: 'q36',
  };
}

/* ---------------- Map pointer interactions ---------------- */

function toSvgPoint(evt) {
  const pt = els.svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const ctm = els.svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

let drag = null;

function capture(evt) {
  try { els.svg.setPointerCapture(evt.pointerId); } catch (_) { /* ignore */ }
}

/* The browser sends a click after a drag ends. Ignore that one click. */
function skipNextClick() {
  state.suppressClick = true;
  setTimeout(() => { state.suppressClick = false; }, 0);
}

/* ---- Zoom and pan: the visible part of the 1000 x 700 map ---- */

const MAX_ZOOM = 6;
let view = { x: 0, y: 0, zoom: 1 };

function setView(x, y, zoom) {
  const z = clamp(zoom, 1, MAX_ZOOM);
  const w = 1000 / z;
  const h = 700 / z;
  const zoomed = z !== view.zoom;
  view = { x: clamp(x, 0, 1000 - w), y: clamp(y, 0, 700 - h), zoom: z };
  els.svg.setAttribute('viewBox', `${view.x} ${view.y} ${w} ${h}`);
  els.mapFrame.classList.toggle('is-zoomed', z > 1);
  els.zoomIn.disabled = z >= MAX_ZOOM;
  els.zoomOut.disabled = z <= 1;
  els.zoomFit.disabled = z <= 1;
  if (zoomed) renderMap();
}

/* Zoom while keeping one map point in the same spot on screen. */
function zoomBy(factor, px = view.x + 500 / view.zoom, py = view.y + 350 / view.zoom) {
  const z = clamp(view.zoom * factor, 1, MAX_ZOOM);
  const k = view.zoom / z;
  setView(px - (px - view.x) * k, py - (py - view.y) * k, z);
}

els.svg.addEventListener('wheel', (evt) => {
  // Trackpads send many small steps, a mouse wheel sends a few large ones.
  const step = clamp(evt.deltaY * (evt.deltaMode === 1 ? 33 : 1), -150, 150);
  if (!step) return;
  const factor = Math.exp(-step * 0.002);
  // At the limits, let the page scroll as usual.
  if ((factor > 1 && view.zoom >= MAX_ZOOM) || (factor < 1 && view.zoom <= 1)) return;
  evt.preventDefault();
  const p = toSvgPoint(evt);
  zoomBy(factor, p.x, p.y);
}, { passive: false });

els.zoomIn.addEventListener('click', () => zoomBy(1.5));
els.zoomOut.addEventListener('click', () => zoomBy(1 / 1.5));
els.zoomFit.addEventListener('click', () => setView(0, 0, 1));

/* ---- Undo: remembers the map and the trip before each change ---- */

let undoStack = [];
let lastSnapshot = null;

function trackHistory() {
  const now = JSON.stringify([state.places, state.roads, state.fromId, state.toId, state.checkpoints]);
  if (lastSnapshot !== null && now !== lastSnapshot) {
    undoStack.push(lastSnapshot);
    if (undoStack.length > 50) undoStack.shift();
  }
  lastSnapshot = now;
  els.undoBtn.disabled = !undoStack.length;
}

/* A new map starts with an empty history and the full view. */
function clearHistory() {
  undoStack = [];
  lastSnapshot = null;
  setView(0, 0, 1);
}

function undo() {
  if (!undoStack.length || drag) return;
  lastSnapshot = undoStack.pop();
  [state.places, state.roads, state.fromId, state.toId, state.checkpoints] = JSON.parse(lastSnapshot);
  state.selected = null;
  state.pendingRoadFrom = null;
  refresh({ selects: true, inspector: true });
}

els.undoBtn.addEventListener('click', undo);
document.addEventListener('keydown', (evt) => {
  if (!(evt.ctrlKey || evt.metaKey) || evt.shiftKey || evt.key.toLowerCase() !== 'z') return;
  if (evt.target.closest('input, textarea')) return;
  evt.preventDefault();
  undo();
});

/* ---- Drag and drop trip pins: start, destination and checkpoints ---- */

/* The place under the pointer, or the nearest one within 34 pixels. */
function placeAtPointer(evt) {
  const under = document.elementFromPoint(evt.clientX, evt.clientY);
  if (!under || !els.svg.contains(under)) return null;
  const node = under.closest('[data-node-id]');
  const direct = node && getPlace(node.dataset.nodeId);
  if (direct && isPlace(direct)) return direct;
  const p = toSvgPoint(evt);
  let near = null;
  let best = 34 / els.svg.getScreenCTM().a;
  for (const place of state.places) {
    if (!isPlace(place)) continue;
    const d = Math.hypot(place.x - p.x, place.y - p.y);
    if (d < best) { best = d; near = place; }
  }
  return near;
}

function canDropPin(pin, id) {
  if (pin.kind !== 'stop') return true;
  if (id === state.fromId || id === state.toId) return false;
  if (state.checkpoints.includes(id)) return id === pin.id;
  return !!pin.id || state.checkpoints.length < MAX_CHECKPOINTS;
}

function markDropTarget(id) {
  els.svg.querySelectorAll('.is-drop').forEach((n) => n.classList.remove('is-drop'));
  if (id) els.svg.querySelector(`.node[data-node-id="${id}"]`)?.classList.add('is-drop');
}

function movePin(evt) {
  if (!drag.ghost) {
    drag.ghost = document.createElement('div');
    drag.ghost.className = `pin-ghost is-${drag.kind}`;
    drag.ghost.textContent = drag.letter;
    document.body.appendChild(drag.ghost);
  }
  drag.ghost.style.left = evt.clientX + 'px';
  drag.ghost.style.top = evt.clientY + 'px';
  const place = placeAtPointer(evt);
  markDropTarget(place && canDropPin(drag, place.id) ? place.id : null);
}

function dropPin(pin, evt) {
  const place = placeAtPointer(evt);
  if (place && canDropPin(pin, place.id)) {
    if (pin.kind === 'from') state.fromId = place.id;
    else if (pin.kind === 'to') state.toId = place.id;
    else if (!pin.id) state.checkpoints.push(place.id);
    else state.checkpoints = state.checkpoints.map((c) => (c === pin.id ? place.id : c));
  } else if (!place && pin.id) {
    // Dropping a checkpoint away from every place removes it.
    state.checkpoints = state.checkpoints.filter((c) => c !== pin.id);
  }
  refresh({ selects: true });
}

/* Which trip pin, if any, sits on this place right now? */
function pinOnPlace(id) {
  if (state.editMode || state.tab !== 'planner' || !state.route || state.route.kind !== 'ok') return null;
  if (id === state.fromId) return { kind: 'from', letter: 'A' };
  if (id === state.toId) return { kind: 'to', letter: 'B' };
  const tour = state.route.tour;
  const at = tour ? tour.ids.indexOf(id) : -1;
  return at < 0 ? null : { kind: 'stop', id, letter: String(at + 1) };
}

/* ---- One pointer handler for places, pins and panning ---- */

function startDrag(evt, what) {
  drag = { ...what, pointerId: evt.pointerId, startX: evt.clientX, startY: evt.clientY, moved: false };
}

els.svg.addEventListener('pointerdown', (evt) => {
  if (drag || evt.button > 1) return;
  const nodeEl = evt.target.closest('[data-node-id]');
  const place = nodeEl && getPlace(nodeEl.dataset.nodeId);
  if (place && state.editMode && state.tool === 'move' && evt.button === 0) {
    const p = toSvgPoint(evt);
    startDrag(evt, { kind: 'place', id: place.id, dx: place.x - p.x, dy: place.y - p.y });
    state.selected = { type: 'place', id: place.id };
    refresh({ inspector: true });
    evt.preventDefault();
    return;
  }
  const pin = place && evt.button === 0 ? pinOnPlace(place.id) : null;
  startDrag(evt, pin || { kind: 'pan', x: view.x, y: view.y });
});

els.pinTray.addEventListener('pointerdown', (evt) => {
  const btn = evt.target.closest('[data-pin]');
  if (!btn || drag || evt.button !== 0) return;
  startDrag(evt, { kind: btn.dataset.pin, letter: btn.dataset.letter });
  // Touch would otherwise keep sending events to the button only.
  try { btn.releasePointerCapture(evt.pointerId); } catch (_) { /* ignore */ }
  evt.preventDefault();
});

window.addEventListener('pointermove', (evt) => {
  if (!drag || evt.pointerId !== drag.pointerId) return;
  if (!drag.moved) {
    // A tiny movement is still a click.
    if (Math.hypot(evt.clientX - drag.startX, evt.clientY - drag.startY) < 4) return;
    drag.moved = true;
    capture(evt);
    els.mapFrame.classList.add('is-dragging');
  }
  if (drag.kind === 'pan') {
    const scale = els.svg.getScreenCTM().a;
    setView(drag.x - (evt.clientX - drag.startX) / scale, drag.y - (evt.clientY - drag.startY) / scale, view.zoom);
  } else if (drag.kind === 'place') {
    const p = toSvgPoint(evt);
    const place = getPlace(drag.id);
    if (!place) return;
    place.x = clamp(p.x + drag.dx, 46, 954);
    place.y = clamp(p.y + drag.dy, 46, 636);
    // The real road shape no longer fits once an end has moved.
    for (const r of state.roads) {
      if (r.path && (r.a === place.id || r.b === place.id)) delete r.path;
    }
    renderMap();
  } else {
    movePin(evt);
  }
});

function endDrag(evt) {
  if (!drag || evt.pointerId !== drag.pointerId) return;
  const done = drag;
  drag = null;
  try { els.svg.releasePointerCapture(evt.pointerId); } catch (_) { /* ignore */ }
  els.mapFrame.classList.remove('is-dragging');
  if (done.ghost) done.ghost.remove();
  markDropTarget(null);
  // Pressing a place in Edit mode already selected it.
  if (done.moved || done.kind === 'place') skipNextClick();
  if (!done.moved) return;
  if (done.kind === 'place') refresh();
  else if (done.kind !== 'pan' && evt.type === 'pointerup') dropPin(done, evt);
}

window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

/* ---- Drop a saved map file on the map to load it ---- */

const hasFiles = (evt) => evt.dataTransfer && Array.from(evt.dataTransfer.types).includes('Files');

els.mapFrame.addEventListener('dragover', (evt) => {
  if (!hasFiles(evt)) return;
  evt.preventDefault();
  els.mapFrame.classList.add('is-file-over');
});
els.mapFrame.addEventListener('dragleave', (evt) => {
  if (!els.mapFrame.contains(evt.relatedTarget)) els.mapFrame.classList.remove('is-file-over');
});
els.mapFrame.addEventListener('drop', (evt) => {
  if (!hasFiles(evt)) return;
  evt.preventDefault();
  els.mapFrame.classList.remove('is-file-over');
  if (evt.dataTransfer.files[0]) readMapFile(evt.dataTransfer.files[0]);
});

els.svg.addEventListener('click', (evt) => {
  if (state.suppressClick) {
    state.suppressClick = false;
    return;
  }
  if (!state.editMode) {
    // In the planner, clicking a place adds or removes a checkpoint.
    const hit = state.tab === 'planner' && evt.target.closest('[data-node-id]');
    const place = hit && getPlace(hit.dataset.nodeId);
    if (place && isPlace(place)) toggleCheckpoint(place.id);
    return;
  }

  const nodeEl = evt.target.closest('[data-node-id]');
  const edgeEl = evt.target.closest('[data-edge-id]');

  if (state.tool === 'addPlace') {
    if (nodeEl) return;
    const p = toSvgPoint(evt);
    addPlaceAt(p.x, p.y);
    return;
  }

  if (state.tool === 'addRoad') {
    if (nodeEl) {
      tryAddRoad(nodeEl.dataset.nodeId);
    } else if (state.pendingRoadFrom) {
      state.pendingRoadFrom = null;
      refresh({ inspector: true });
    }
    return;
  }

  if (state.tool === 'delete') {
    if (nodeEl) {
      deletePlace(nodeEl.dataset.nodeId);
    } else if (edgeEl) {
      deleteRoad(edgeEl.dataset.edgeId);
    }
    return;
  }

  // Move tool without dragging: select place or road.
  if (nodeEl) {
    state.selected = { type: 'place', id: nodeEl.dataset.nodeId };
    refresh({ inspector: true });
  } else if (edgeEl) {
    state.selected = { type: 'road', id: edgeEl.dataset.edgeId };
    refresh({ inspector: true });
  } else if (state.selected) {
    state.selected = null;
    refresh({ inspector: true });
  }
});

/* ---------------- Inspector events ---------------- */

els.inspector.addEventListener('input', (evt) => {
  const field = evt.target.dataset.field;
  if (!field) return;

  if (field === 'placeName' && state.selected && state.selected.type === 'place') {
    const place = getPlace(state.selected.id);
    if (!place) return;
    place.name = evt.target.value;
    refresh({ selects: true });
    return;
  }

  if (field === 'roadBase' && state.selected && state.selected.type === 'road') {
    const road = getRoad(state.selected.id);
    if (!road) return;
    const v = parseInt(evt.target.value, 10);
    if (Number.isFinite(v) && v >= 1) {
      road.base = clamp(v, 1, 3600);
      refresh();
      const eff = document.getElementById('inspEffective');
      if (eff) {
        const cost = effectiveCost(road, state.scenario, state.time);
        eff.textContent = cost === null ? 'closed' : formatTime(cost);
      }
    }
  }
});

els.inspector.addEventListener('change', (evt) => {
  const field = evt.target.dataset.field;
  if (!field) return;

  if (field === 'roadBase' && state.selected && state.selected.type === 'road') {
    const road = getRoad(state.selected.id);
    if (!road) return;
    const v = parseInt(evt.target.value, 10);
    road.base = clamp(Number.isFinite(v) ? v : 1, 1, 3600);
    evt.target.value = road.base;
    refresh();
    const eff = document.getElementById('inspEffective');
    if (eff) {
      const cost = effectiveCost(road, state.scenario, state.time);
      eff.textContent = cost === null ? 'closed' : formatTime(cost);
    }
    return;
  }

  if (field === 'roadOneway' && state.selected && state.selected.type === 'road') {
    const road = getRoad(state.selected.id);
    if (!road) return;
    road.oneway = evt.target.checked;
    refresh({ inspector: true });
    return;
  }

  if (field === 'roadRush' && state.selected && state.selected.type === 'road') {
    const road = getRoad(state.selected.id);
    if (!road) return;
    road.rush = evt.target.checked;
    refresh();
    const eff = document.getElementById('inspEffective');
    if (eff) {
      const cost = effectiveCost(road, state.scenario, state.time);
      eff.textContent = cost === null ? 'closed' : formatTime(cost);
    }
    return;
  }

  if (field === 'roadClosed' && state.selected && state.selected.type === 'road') {
    const road = getRoad(state.selected.id);
    if (!road) return;
    road.closed = evt.target.checked;
    refresh();
    const eff = document.getElementById('inspEffective');
    if (eff) {
      const cost = effectiveCost(road, state.scenario, state.time);
      eff.textContent = cost === null ? 'closed' : formatTime(cost);
    }
  }
});

els.inspector.addEventListener('click', (evt) => {
  const btn = evt.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'close') {
    state.selected = null;
    refresh({ inspector: true });
  } else if (action === 'select-road') {
    state.selected = { type: 'road', id: btn.dataset.roadId };
    refresh({ inspector: true });
  } else if (action === 'delete-place') {
    deletePlace(btn.dataset.placeId);
  } else if (action === 'delete-road') {
    deleteRoad(btn.dataset.roadId);
  }
});

/* ---------------- Sidebar controls ---------------- */

els.scenarioGrid.addEventListener('click', (evt) => {
  const btn = evt.target.closest('.condition');
  if (!btn) return;
  state.scenario = btn.dataset.scenario;
  refresh({ inspector: true });
});

els.fromSelect.addEventListener('change', () => {
  state.fromId = els.fromSelect.value || null;
  refresh();
});

els.toSelect.addEventListener('change', () => {
  state.toId = els.toSelect.value || null;
  refresh();
});

els.checkAdd.addEventListener('click', () => {
  if (els.checkSelect.value) toggleCheckpoint(els.checkSelect.value);
});

els.checkHostels.addEventListener('click', () => {
  for (const p of state.places) {
    if (state.checkpoints.length >= MAX_CHECKPOINTS) break;
    if (!isPlace(p) || !/hostel/i.test(p.name) || p.id === state.fromId || p.id === state.toId) continue;
    if (!state.checkpoints.includes(p.id)) state.checkpoints.push(p.id);
  }
  refresh();
});

els.checkClear.addEventListener('click', () => {
  state.checkpoints = [];
  refresh();
});

els.checkList.addEventListener('click', (evt) => {
  const chip = evt.target.closest('[data-check-id]');
  if (chip) toggleCheckpoint(chip.dataset.checkId);
});

els.swapBtn.addEventListener('click', () => {
  const tmp = state.fromId;
  state.fromId = state.toId;
  state.toId = tmp;
  renderSelects();
  refresh();
});

els.stationSelect.addEventListener('change', () => {
  state.stationId = els.stationSelect.value;
  refresh();
});

els.countBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.stationCount = Number(btn.dataset.count);
    refresh();
  });
});

els.modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mode = btn.dataset.mode;
    refresh();
  });
});

els.toolBtns.forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});

els.editToggle.addEventListener('click', () => setEditMode(!state.editMode));

els.benchBtn.addEventListener('click', startScalingBench);

els.traceAlgoBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.traceAlgo = btn.dataset.trace;
    state.traceStep = 0;
    renderTrace();
  });
});

els.tracePrev.addEventListener('click', () => {
  state.traceStep = Math.max(0, state.traceStep - 1);
  renderTrace();
});

els.traceNext.addEventListener('click', () => {
  state.traceStep += 1;
  renderTrace();
});

els.timeRange.addEventListener('input', () => {
  const v = parseInt(els.timeRange.value, 10);
  state.time = clamp(Number.isFinite(v) ? v : 10, 0, 23);
  refresh({ inspector: true });
});

els.saveMapBtn.addEventListener('click', saveMap);

els.loadMapBtn.addEventListener('click', () => els.loadMapFile.click());

function readMapFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let obj;
    try {
      obj = JSON.parse(String(reader.result));
    } catch (_) {
      window.alert('That file is not valid JSON.');
      return;
    }
    const data = parseMapData(obj);
    if (data.error) {
      window.alert('Could not load the map: ' + data.error);
      return;
    }
    applyLoadedMap(data);
  };
  reader.readAsText(file);
}

els.loadMapFile.addEventListener('change', () => {
  const file = els.loadMapFile.files && els.loadMapFile.files[0];
  if (file) readMapFile(file);
  els.loadMapFile.value = '';
});

els.sampleBtn.addEventListener('click', () => {
  const data = parseMapData(buildBigCampus());
  if (!data.error) applyLoadedMap(data);
});

els.demoBtn.addEventListener('click', () => {
  const tab = state.tab;
  clearHistory();
  state = Object.assign(demoState(), { tab, bench: state.bench });
  refresh({ selects: true, inspector: true });
});

els.resetBtn.addEventListener('click', () => {
  clearHistory();
  state = freshState();
  syncTabs();
  refresh({ selects: true, inspector: true });
  if (state.tab === 'lab') startScalingBench();
});

els.planMount.addEventListener('click', (evt) => {
  const row = evt.target.closest('[data-plan]');
  if (!row) return;
  state.planView = row.dataset.plan;
  refresh();
  els.planMount.querySelector(`[data-plan="${state.planView}"]`)?.focus();
});

els.helpReplay.addEventListener('click', () => {
  waveKey = null;
  refresh();
});

/* The Maps menu closes after a choice, on Escape, and on a click elsewhere. */
document.addEventListener('click', (evt) => {
  if (evt.target.closest('.maps-list button') || !els.mapsMenu.contains(evt.target)) els.mapsMenu.open = false;
});
document.addEventListener('keydown', (evt) => {
  if (evt.key !== 'Escape' || !els.mapsMenu.open) return;
  els.mapsMenu.open = false;
  els.mapsMenu.querySelector('summary').focus();
});

function syncTabs() {
  els.tabBtns.forEach((btn) => {
    const active = btn.dataset.tab === state.tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
  });
  els.panelPlanner.hidden = state.tab !== 'planner';
  els.panelLab.hidden = state.tab !== 'lab';
  els.panelPlan.hidden = state.tab !== 'plan';
}

els.tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.tab = btn.dataset.tab;
    syncTabs();
    refresh();
    if (state.tab === 'lab' && !state.bench) startScalingBench();
  });
});

window.addEventListener('resize', () => renderMap());

/* Arrow keys move between tabs. */
document.querySelector('.tabs').addEventListener('keydown', (evt) => {
  const step = evt.key === 'ArrowRight' ? 1 : evt.key === 'ArrowLeft' ? -1 : 0;
  const at = els.tabBtns.indexOf(document.activeElement);
  if (!step || at < 0) return;
  const next = els.tabBtns[(at + step + els.tabBtns.length) % els.tabBtns.length];
  next.focus();
  next.click();
});

/* ---------------- Start ---------------- */

if (typeof NUST_MAP !== 'undefined') {
  const shape = (pts) => pts.map((q) => q.join(',')).join(' ');
  els.nustBackdrop.innerHTML = `<polygon class="campus-area" points="${shape(NUST_MAP.outline)}" />`
    + NUST_MAP.buildings.map((b) => `<polygon class="campus-building" points="${shape(b)}" />`).join('');
}
state = freshState();

syncTabs();
refresh({ selects: true, inspector: true });
