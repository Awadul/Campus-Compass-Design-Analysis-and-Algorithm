#!/usr/bin/env python3
"""Campus Compass - command-line demo.

Authors: Muhammad Awais Abdullah, Nafeel Mannan

Solves the default campus map for the default trip (Main Gate to Cafeteria)
in the Normal scenario and prints:
  1. the fastest route (Floyd-Warshall, all-pairs),
  2. the fewest-stops route (BFS) with the real minutes of that path,
  3. the Floyd-Warshall vs Johnson agreement on every pair of places.

The data and rules match the web app (index.html, app.js).
Python 3 standard library only. Run: python main.py
"""

import heapq
import math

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


def floyd_warshall(n, edges):
    """All-pairs shortest paths. Returns (dist, next). Time O(V^3), space O(V^2)."""
    dist = [[0 if i == j else math.inf for j in range(n)] for i in range(n)]
    nxt = [[-1] * n for _ in range(n)]
    for i in range(n):
        nxt[i][i] = i
    for u, v, cost in edges:
        if cost < dist[u][v]:
            dist[u][v] = dist[v][u] = cost
            nxt[u][v] = v
            nxt[v][u] = u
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


def johnson(n, edges):
    """All-pairs shortest paths by reweighting.

    Bellman-Ford gives potentials h, each road becomes w + h[u] - h[v] (>= 0),
    Dijkstra runs from every place on the reweighted graph, then the shift is
    removed: d(u, v) = d'(u, v) - h[u] + h[v]. Time O(V^2 log V + V*E).
    """
    directed = []
    for u, v, cost in edges:
        directed.append((u, v, cost))
        directed.append((v, u, cost))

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
    return dist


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
    fw_dist, fw_next = floyd_warshall(n, edges)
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
    jh_dist = johnson(n, edges)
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


if __name__ == "__main__":
    main()
