#!/usr/bin/env python3
"""Campus Compass - command-line demo.

Authors: Muhammad Awais Abdullah, Nafeel Mannan

Solves the default campus map for the default trip (Main Gate to Cafeteria)
in the Normal scenario and prints:
  1. the fastest route (Floyd-Warshall, all-pairs),
  2. the fewest-stops route (BFS) with the real minutes of that path,
  3. the Floyd-Warshall vs Johnson agreement on every pair of places,
  4. the same check on the Week 8 lecture graph, which has negative weights,
  5. the emergency plan on the small demo map,
  6. the emergency plan on the real NUST H-12 map (nust-map.js),
  7. the best order to visit every NUST hostel (Held-Karp).

The data and rules match the web app (index.html, app.js).
Python 3 standard library only. Run: python main.py
"""

import heapq
import json
import math
from itertools import combinations, permutations
from pathlib import Path

# (id, name) - same 11 places as DEFAULT_PLACES in app.js.
PLACES = [
    ("p1", "Main Gate"),
    ("p2", "Admin Block"),
    ("p3", "Library"),
    ("p4", "CS Block"),
    ("p5", "Cafeteria"),
    ("p6", "Student Hostel"),
    ("p7", "Sports Ground"),
    ("p8", "Auditorium"),
    ("p9", "Bus Stop"),
    ("p10", "Medical Centre"),
    ("p11", "Parking Lot"),
]

# (a, b, base minutes, rush flag, closed in road works) - same 19 roads as DEFAULT_ROADS.
ROADS = [
    ("p1", "p2", 4, False, False),
    ("p1", "p9", 6, False, False),
    ("p2", "p3", 5, True, False),
    ("p2", "p10", 6, False, False),
    ("p2", "p11", 9, False, False),
    ("p9", "p10", 4, False, False),
    ("p10", "p8", 6, False, False),
    ("p10", "p3", 5, False, False),
    ("p8", "p4", 5, False, False),
    ("p8", "p7", 8, False, False),
    ("p3", "p4", 4, True, False),
    ("p3", "p11", 6, False, False),
    ("p4", "p5", 5, True, False),
    ("p4", "p7", 4, False, False),
    ("p7", "p5", 7, False, False),
    ("p5", "p6", 6, True, True),
    ("p5", "p11", 6, False, False),
    ("p11", "p6", 5, False, False),
    ("p3", "p5", 8, False, True),
]

SCENARIOS = ("normal", "rush", "rain", "works")
SCENARIO_NAMES = {
    "normal": "Normal",
    "rush": "Rush hour",
    "rain": "Heavy rain",
    "works": "Road works",
}


# ---------------- Scenario rules (same as effectiveCost in app.js) ----------------

def effective_cost(base, rush, closed, scenario):
    """Return the road time in minutes, or None when the road is closed."""
    if scenario == "works" and closed:
        return None
    factor = 1.0
    if scenario == "rush" and rush:
        factor = 1.8
    if scenario == "rain":
        factor = 1.4
    # Round half up, minimum 1 minute (same as Math.round in the app).
    return max(1, math.floor(base * factor + 0.5))


def active_edges(scenario):
    """Undirected open roads as (u, v, cost) using place indices."""
    index = {pid: i for i, (pid, _) in enumerate(PLACES)}
    edges = []
    for a, b, base, rush, closed in ROADS:
        cost = effective_cost(base, rush, closed, scenario)
        if cost is None:
            continue
        edges.append((index[a], index[b], cost))
    return edges


def two_way(edges):
    """Turn each two-way road into two directed arcs."""
    arcs = []
    for u, v, cost in edges:
        arcs.append((u, v, cost))
        arcs.append((v, u, cost))
    return arcs


# ---------------- Algorithms (same logic as app.js) ----------------

def bfs_prev(n, edges, source):
    """BFS for fewest stops. prev[v] is the place before v, or -1 if unseen."""
    adj = [[] for _ in range(n)]
    for u, v, _ in edges:
        adj[u].append(v)
        adj[v].append(u)
    prev = [-1] * n
    prev[source] = source
    queue = [source]
    head = 0
    while head < len(queue):
        u = queue[head]
        head += 1
        for v in adj[u]:
            if prev[v] == -1:
                prev[v] = u
                queue.append(v)
    return prev


def floyd_warshall(n, arcs):
    """All-pairs shortest paths. Returns (dist, next). Time O(V^3), space O(V^2)."""
    dist = [[0 if i == j else math.inf for j in range(n)] for i in range(n)]
    nxt = [[-1] * n for _ in range(n)]
    for i in range(n):
        nxt[i][i] = i
    for u, v, cost in arcs:
        if cost < dist[u][v]:
            dist[u][v] = cost
            nxt[u][v] = v
    for k in range(n):
        for i in range(n):
            if dist[i][k] == math.inf:
                continue
            for j in range(n):
                through = dist[i][k] + dist[k][j]
                if through < dist[i][j]:
                    dist[i][j] = through
                    nxt[i][j] = nxt[i][k]
    return dist, nxt


def floyd_path(nxt, s, t, n):
    """Rebuild the path from s to t using the next-hop table."""
    if s == t:
        return [s]
    if nxt[s][t] == -1:
        return None
    path = [s]
    cur = s
    guard = 0
    while cur != t and guard < n:
        guard += 1
        cur = nxt[cur][t]
        if cur == -1:
            return None
        path.append(cur)
    return path if cur == t else None


def johnson(n, directed):
    """All-pairs shortest paths by reweighting. Returns (dist, h).

    Bellman-Ford gives potentials h, each road becomes w + h[u] - h[v] (>= 0),
    Dijkstra runs from every place on the reweighted graph, then the shift is
    removed: d(u, v) = d'(u, v) - h[u] + h[v].
    Time O(V*E log V) with this binary heap (Fibonacci heap: O(V^2 log V + V*E)).
    """
    h = [0] * n
    for _ in range(n - 1):
        changed = False
        for u, v, w in directed:
            if h[u] + w < h[v]:
                h[v] = h[u] + w
                changed = True
        if not changed:
            break

    adj = [[] for _ in range(n)]
    for u, v, w in directed:
        adj[u].append((v, w + h[u] - h[v]))

    dist = [[math.inf] * n for _ in range(n)]
    for s in range(n):
        d = [math.inf] * n
        d[s] = 0
        heap = [(0, s)]
        while heap:
            du, u = heapq.heappop(heap)
            if du > d[u]:
                continue
            for v, w in adj[u]:
                nd = du + w
                if nd < d[v]:
                    d[v] = nd
                    heapq.heappush(heap, (nd, v))
        for v in range(n):
            if d[v] < math.inf:
                dist[s][v] = d[v] - h[s] + h[v]
    return dist, h


# ---------------- Emergency planner (same logic as app.js) ----------------

# Week 8 lecture graph (CLRS ch. 25): two negative arcs, no negative cycle.
LECTURE_ARCS = [
    (0, 1, 3), (0, 2, 8), (0, 4, -4), (1, 3, 1), (1, 4, 7),
    (2, 1, 4), (3, 0, 2), (3, 2, -5), (4, 3, 6),
]


def coverage(dist, stations):
    """Return (worst time, average time, hardest place) from the nearest station."""
    times = [min(dist[s][v] for s in stations) for v in range(len(dist))]
    worst = max(times)
    return worst, sum(times) / len(times), times.index(worst)


def exact_stations(dist, k):
    """Try every set of k places. Time O(C(n, k) * n * k)."""
    return min(combinations(range(len(dist)), k), key=lambda s: coverage(dist, s)[:2])


def greedy_stations(dist, first, k):
    """Keep `first`, then add the farthest place each time (2-approximation)."""
    chosen = [first]
    while len(chosen) < k:
        chosen.append(coverage(dist, chosen)[2])
    return tuple(chosen)


def critical_roads(n, edges, dist):
    """Minutes added over all pairs when each road closes. Time O(E * V^3)."""
    before = sum(map(sum, dist))
    rows = []
    for edge in edges:
        rest = [e for e in edges if e is not edge]
        after = sum(map(sum, floyd_warshall(n, two_way(rest))[0]))
        rows.append((after - before, edge))
    return sorted(rows, key=lambda r: -r[0])


# ---------------- Real NUST map ----------------

def nust_plan(scenario):
    """All-pairs times (seconds) between NUST places. Junctions are only passed through."""
    text = Path(__file__).with_name("nust-map.js").read_text(encoding="utf-8")
    data = json.loads(text[text.index("{"):text.rindex("}") + 1])
    index = {p["id"]: i for i, p in enumerate(data["places"])}
    arcs = []
    for r in data["roads"]:
        cost = effective_cost(r["base"], r["rush"], r["closed"], scenario)
        if cost is None:
            continue
        arcs.append((index[r["a"]], index[r["b"]], cost))
        if not r["oneway"]:
            arcs.append((index[r["b"]], index[r["a"]], cost))
    n = len(index)
    full, _ = floyd_warshall(n, arcs)
    check, _ = johnson(n, arcs)
    spots = [i for i, p in enumerate(data["places"]) if p.get("kind") != "junction"]
    names = [data["places"][i]["name"] for i in spots]
    dist = [[full[i][j] for j in spots] for i in spots]
    return names, dist, n, full == check


def held_karp(dist, start, stops, end):
    """Best order to visit all stops between fixed ends. Time O(2^k * k^2)."""
    k = len(stops)
    best = {(1 << j, j): (dist[start][s], (s,)) for j, s in enumerate(stops)}
    for size in range(2, k + 1):
        for group in combinations(range(k), size):
            mask = sum(1 << j for j in group)
            for j in group:
                best[mask, j] = min(
                    (best[mask ^ (1 << j), i][0] + dist[stops[i]][stops[j]],
                     best[mask ^ (1 << j), i][1] + (stops[j],))
                    for i in group if i != j)
    full = (1 << k) - 1
    return min((best[full, j][0] + dist[stops[j]][end], best[full, j][1]) for j in range(k))


def tour_time(dist, start, order, end):
    points = (start, *order, end)
    return sum(dist[a][b] for a, b in zip(points, points[1:]))


def nearest_first(dist, start, stops):
    left, order, cur = list(stops), [], start
    while left:
        cur = min(left, key=lambda s: dist[cur][s])
        left.remove(cur)
        order.append(cur)
    return order


def clock(seconds):
    return f"{int(seconds) // 60}:{int(seconds) % 60:02d}"


# ---------------- Helpers for printing ----------------

def name(i):
    return PLACES[i][1]


def route_text(path):
    return " -> ".join(name(i) for i in path)


def edge_costs(edges):
    """Cheapest open road between each pair of neighbouring places."""
    best = {}
    for u, v, cost in edges:
        key = (min(u, v), max(u, v))
        if key not in best or cost < best[key]:
            best[key] = cost
    return best


def path_minutes(path, costs):
    total = 0
    for a, b in zip(path, path[1:]):
        total += costs[(min(a, b), max(a, b))]
    return total


# ---------------- Main demo ----------------

def main():
    scenario = "normal"
    source = 0   # Main Gate
    target = 4   # Cafeteria
    n = len(PLACES)
    edges = active_edges(scenario)

    print("Campus Compass - command-line demo")
    print("Authors: Muhammad Awais Abdullah, Nafeel Mannan")
    print(f"Map: {n} places, {len(ROADS)} roads ({len(edges)} open)")
    print(f"Scenario: {SCENARIO_NAMES[scenario]}")
    print(f"Trip: {name(source)} -> {name(target)}")
    print()

    # 1. Fastest route: Floyd-Warshall all-pairs table.
    fw_dist, fw_next = floyd_warshall(n, two_way(edges))
    fast_path = floyd_path(fw_next, source, target, n)
    print("Fastest route (Floyd-Warshall, all-pairs):")
    if fast_path is None:
        print("  No open route.")
    else:
        print(f"  {route_text(fast_path)}")
        print(f"  Time: {fw_dist[source][target]} min   Stops: {len(fast_path)}")
    print()

    # 2. Fewest-stops route: BFS, then the real minutes of that path.
    costs = edge_costs(edges)
    prev = bfs_prev(n, edges, source)
    print("Fewest-stops route (BFS):")
    if prev[target] == -1:
        print("  No open route.")
    else:
        stops_path = []
        cur = target
        while cur != source:
            stops_path.append(cur)
            cur = prev[cur]
        stops_path.append(source)
        stops_path.reverse()
        minutes = path_minutes(stops_path, costs)
        roads_used = len(stops_path) - 1
        print(f"  {route_text(stops_path)}")
        print(f"  Stops: {len(stops_path)} ({roads_used} road{'s' if roads_used != 1 else ''})   Time: {minutes} min")
    print()

    # 3. Floyd-Warshall vs Johnson on every ordered pair.
    jh_dist, _ = johnson(n, two_way(edges))
    total = 0
    same = 0
    for i in range(n):
        for j in range(n):
            total += 1
            if math.isclose(fw_dist[i][j], jh_dist[i][j], rel_tol=1e-9, abs_tol=1e-9):
                same += 1
    print("Floyd-Warshall vs Johnson:")
    print(f"  Place pairs: {total}")
    print(f"  Same time:   {same}")
    if same == total:
        print(f"  Result: agree on all {total} place pairs")
    else:
        print(f"  Result: {total - same} pair(s) differ")
    print()

    # 4. Negative weights: the case Johnson's reweighting is made for.
    lec_fw, _ = floyd_warshall(5, LECTURE_ARCS)
    lec_jh, h = johnson(5, LECTURE_ARCS)
    print("Week 8 lecture graph (arcs -4 and -5):")
    print(f"  Potentials h: {h}")
    print(f"  Result: {'agree on all 25 pairs' if lec_fw == lec_jh else 'DIFFERENT'}")
    print()

    # 5. Emergency plan from the all-pairs table.
    def show(label, stations):
        worst, avg, at = coverage(fw_dist, stations)
        names = " + ".join(name(s) for s in stations)
        print(f"  {label:<18}{names}: worst {worst} min ({name(at)}), average {avg:.1f}")

    medical = 9
    print("Emergency planner, small demo map (worst time from a station to any place):")
    show("Today:", (medical,))
    for k in (1, 2):
        show(f"Best {k}:", exact_stations(fw_dist, k))
    show("Greedy 2:", greedy_stations(fw_dist, medical, 2))
    print("  Most critical roads (minutes added over all pairs if closed):")
    for added, (u, v, _) in critical_roads(n, edges, fw_dist)[:3]:
        print(f"    {name(u)} - {name(v)}: +{added}")
    print()

    # 6. The same question on the real campus.
    print("NUST H-12, real roads (worst driving time, min:sec):")
    print(f"  {'Condition':<12}{'Medical Center':>15}{'+ ASAB':>9}   Best place to add")
    for scenario in SCENARIOS:
        names, dist, n, same = nust_plan(scenario)
        med = names.index("NUST Medical Center")
        asab = names.index("ASAB")
        add = min((i for i in range(len(names)) if i != med), key=lambda i: coverage(dist, (med, i))[:2])
        print(f"  {SCENARIO_NAMES[scenario]:<12}{clock(coverage(dist, (med,))[0]):>15}"
              f"{clock(coverage(dist, (med, asab))[0]):>9}   {names[add]} ({clock(coverage(dist, (med, add))[0])})")
    print(f"  {len(names)} places, {n - len(names)} junctions. Floyd-Warshall and Johnson agree: {'yes' if same else 'NO'}")
    print()

    # 7. Checkpoints: visit every hostel and come back.
    names, dist, _, _ = nust_plan("normal")
    med = names.index("NUST Medical Center")
    hostels = [i for i, label in enumerate(names) if "Hostel" in label]
    total, order = held_karp(dist, med, hostels, med)
    brute = min(tour_time(dist, med, p, med) for p in permutations(hostels))
    greedy = tour_time(dist, med, nearest_first(dist, med, hostels), med)
    print("NUST hostel round, from the Medical Center and back:")
    print(f"  Best order: {' -> '.join(names[i] for i in order)}")
    print(f"  Held-Karp {clock(total)}, nearest first {clock(greedy)}, "
          f"list order {clock(tour_time(dist, med, hostels, med))}")
    print(f"  Checking all {math.factorial(len(hostels))} orders gives {clock(brute)}: "
          f"{'same' if brute == total else 'DIFFERENT'}")


if __name__ == "__main__":
    main()
