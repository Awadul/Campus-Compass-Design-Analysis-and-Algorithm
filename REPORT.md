# Campus Compass — DAA Course Project Report

**Authors:** Muhammad Awais Abdullah, Nafeel Mannan
**Project:** Campus Compass, an interactive campus route planner
**Course topic area:** Graph algorithms, shortest paths, all-pairs shortest paths
**Algorithms used:** BFS, Floyd–Warshall, Johnson (Bellman–Ford reweighting + Dijkstra), greedy k-centre

---

## 1. Problem statement

**Main question:** where should campus ambulances wait so that the hardest place to reach is reached as fast as possible, and which road closure would hurt most? Both answers need the travel time between every pair of places, which is why the project uses all-pairs shortest paths. The route planner uses the same table for single trips.

The app opens on the **real NUST H-12 campus**, built from OpenStreetMap (section 1.1). A small 11-place teaching map is kept for hand-checkable traces and is loaded with the **Small demo** button. In sections 1 to 5, "default map" means this small demo map unless NUST is named.

### 1.1 NUST data and results

**Data.** Roads and places come from OpenStreetMap (© OpenStreetMap contributors, ODbL), downloaded on 30 December 2026 and stored in `nust-map.js`. The driving network inside the campus boundary was reduced to 22 places, 141 junctions and 230 roads (about 19 km). Dead ends and parking loops that serve none of the 22 places were removed. Each place is attached to a nearby point on the road network.

**Weights.** Driving time in whole seconds. Main roads use the 40 km/h limit recorded in OpenStreetMap. Service roads have no recorded limit, so 20 km/h is assumed.

**Question.** The planner minimises the longest drive from the nearest station to any of the 22 places. The NUST Medical Center is taken as today's station; actual dispatch practice was not checked.

| Condition (what-if) | Medical Center only | Medical Center + ASAB | Best place to add | Greedy addition |
|---|---|---|---|---|
| Normal | 3:10 | 2:13 | ASAB, 2:13 | Gate 2, 2:24 |
| Rush hour (main roads × 1.8) | 5:20 | 3:47 | Razi Hostels, 3:23 | Gate 2, 4:09 |
| Heavy rain (all roads × 1.4) | 4:26 | 3:05 | ASAB, 3:05 | Gate 2, 3:22 |
| Road works (one road closed) | 6:08 | 2:13 | ASAB, 2:13 | Gate 1, 3:24 |

**Findings.**

- Moving the single station barely helps: the best single place, SEECS, gives 2:52, only 18 seconds better.
- Keeping the Medical Center and adding ASAB gives 2:13, within 6 seconds of the best possible pair (Razi Hostels + NSTP, 2:07).
- Closing one 34 m road beside the Medical Center doubles its longest drive to 6:08. With the ASAB point the longest drive stays 2:13.
- In this data, a 44 m road next to it is the only link from the Medical Center and Gate 10 to the rest of the campus network.

**Sensitivity.** The unknown service-road speed was varied. The best exact spot changes, but a western point always helps.

| Service-road speed | Medical Center only | With the best added point | Added point | Reduction |
|---|---|---|---|---|
| 10 km/h | 210 s | 155 s | ASAB | 26% |
| 15 km/h | 194 s | 134 s | ASAB | 31% |
| 20 km/h (used) | 191 s | 132 s | ASAB | 31% |
| 25 km/h | 189 s | 128 s | Razi Hostels | 32% |
| 30 km/h | 188 s | 120 s | Razi Hostels | 36% |
| 40 km/h | 186 s | 109 s | Razi Hostels | 41% |

These use unrounded road times, so they can differ from the app by a second or two.

**Limits.** Rush hour, rain and road works are what-if settings, not measurements. Dispatch time, real ambulance speeds, traffic and the number of people at each place are not included. OpenStreetMap may miss roads or gate rules. The result should be checked with timed drives before any real decision.

A campus has places (gates, blocks, hostels, car parks) and roads between them.
Each road has a base travel time in minutes. Conditions change during the day:

- **Rush hour** adds 80% to marked heavy roads.
- **Heavy rain** adds 40% to every open road.
- **Road works** closes marked roads.
- **Time of day** scales every open road by a traffic factor from ×0.8 (night) to ×1.5 (08:00–09:00 and 16:00–17:00). 10:00 is neutral (×1.0).

The user picks a start and a destination and asks one of two questions:

1. What is the **fastest route** (minimum total travel time)?
2. What is the route with the **fewest stops** (minimum number of roads)?

The map is editable. A user can move places, add or delete places, add or delete roads, and change road times and flags. The route planner and the algorithm timings update after every change and every scenario switch.

Formally, the map is a weighted graph `G = (V, E)`.
`V` = places, `E` = open roads under the active scenario and hour, and `w(u, v)` = the effective travel time from `u` to `v`.
A road is two-way unless it is marked **one-way**, when it gives a single arc `a → b`.
`w` is a positive integer (rounded, at least 1). A closed road is removed from `E`.
The default map has `V = 11` places and `E = 19` roads (17 open in Road works).

---

## 2. How the algorithms are used

### 2.1 BFS — fewest stops

Used for the **Fewest stops** mode and for the BFS row in the lab.

- BFS ignores road times. It treats every open road as one step.
- It starts from the chosen start place and walks level by level with a queue array (`bfsPrev` in `app.js`).
- `prev[v]` stores the place that first reached `v`. Following `prev` from the destination back to the start gives a path with the minimum number of roads.
- The shown travel time of that path is the sum of the real effective road times, so the user sees both stop count and minutes.
- The Algorithms lab runs BFS from **every** place to time the full all-pairs pass.

### 2.2 Floyd–Warshall — fastest time

Used for the **Fastest time** mode and for the all-pairs matrix in the lab.

- `dist[i][j]` holds the best known travel time from place `i` to place `j`.
- Init: `dist[i][i] = 0`; each open road sets `dist[u][v]` and `dist[v][u]` to its effective time; all other pairs start at infinity.
- Three nested loops try each place `k` as an intermediate point:
  `dist[i][j] = min(dist[i][j], dist[i][k] + dist[k][j])`.
- A `next[i][j]` table records the first hop on the best path. `floydPath` follows it from start to destination to rebuild the route.
- One run solves **all** pairs at once. The planner reads `dist[source][target]` from it.
- The matrix in the lab shows this result for every pair under the current scenario.

### 2.3 Johnson — all-pairs shortest paths by reweighting

Used in the lab as the second all-pairs algorithm and as a cross-check of Floyd–Warshall.

1. **Potentials.** Bellman–Ford runs on a virtual source with a 0-cost edge to every place. All `h[]` start at 0. Up to `V − 1` rounds relax every directed road (`h[v] > h[u] + w`), with early exit when no value changes.
2. **Reweighting.** Each road gets `w'(u, v) = w(u, v) + h[u] − h[v]`. All reweighted times are non-negative.
3. **Dijkstra from every place.** A small binary min-heap (`MinHeap`) drives Dijkstra on the reweighted graph.
4. **Undo reweighting.** For every reachable pair, the true time is `d(u, v) = d'(u, v) − h[u] + h[v]`.

The lab compares Johnson's result with Floyd–Warshall's `dist` for every pair and shows a green check ("agree on all 121 place pairs") only when every value matches within `1e-7`.

Road times in this app are always positive, so `h` stays 0 and Johnson behaves like Dijkstra from every place. It is kept for two reasons: it is an independent check of Floyd–Warshall, and it is faster on large sparse maps. To test the reweighting itself, the lab and `main.py` also solve the Week 8 lecture graph (CLRS ch. 25), which has arcs of −4 and −5. There `h = [0, −1, −5, 0, −4]`, and both algorithms agree on all 25 pairs.

### 2.4 Scaling test

The lab also has a **Scaling test**. It builds connected random maps with 25, 50, 100, 200 and 400 places (2 roads per place, so `E = 2V`; each place touches about 4 roads) and times the same three passes on each map: BFS from every place, one Floyd–Warshall, and one Johnson. It also checks that Floyd–Warshall and Johnson agree on every pair. The results are in section 5.

### 2.5 Step trace

The **Step trace** in the lab shows one algorithm at a time on the current trip (From → To) and the current scenario. Pick BFS, Floyd–Warshall or Johnson, then use **Prev** and **Next** to move through the run. Each step shows the algorithm state after one loop and two running counters:

- **Checks** count road scans or comparisons. In BFS and Johnson, one check is a road scan. In Floyd–Warshall, one check adds `dist[i][k] + dist[k][j]` and compares it with `dist[i][j]`.
- **Updates** count changes to the stored result: new places found in BFS, shorter distances in Floyd–Warshall, and lower `h` values or shorter times in Johnson.

What each trace shows:

- **BFS:** one step per queue level. A step lists the new places at that level, the place each one came from, and the queue for the level. The last step shows the fewest-stop path and any place still unvisited when the search found the destination.
- **Floyd–Warshall:** one step for each intermediate place `k` (`k = 1` to `V`). A step lists every pair whose time became shorter through `k`, with the old time, the new time and the sum used. The first step shows the direct road times. The last step shows the fastest time and path for the trip.
- **Johnson:** first the Bellman–Ford rounds on `h`, then the reweight step, then one Dijkstra step for each place settled from the start. A Dijkstra step lists the places settled so far and the shorter times found from the new place. The last step converts the reweighted time back to real minutes. In this app all road times are positive, so `h` stays 0 and the first Bellman–Ford round makes no change.

Counter totals on the default map (Normal, Main Gate → Cafeteria):

| Trace | Steps | What the steps are | Checks | Updates | Result |
|---|---|---|---|---|---|
| BFS | 5 | levels 0 to 3, then the path | 21 | 9 | 4 stops (3 roads) |
| Floyd–Warshall | 13 | start, `k = 1` to `11`, then the summary | 1,144 | 104 | 17 min |
| Johnson | 15 | start, 1 Bellman–Ford round, reweight, 11 Dijkstra settles, then the summary | 76 | 10 | 17 min |

- Floyd–Warshall does 1,144 checks here, below the worst case `V³ = 1,331`, because a pair `(i, j)` is skipped when `i` cannot reach `k` yet.
- The Johnson run scans the `2E = 38` directed roads once in the Bellman–Ford round and once more across the 11 Dijkstra settles, which gives 76 checks.
- BFS stops at the level where it finds the destination. It visits 10 places, so one place stays unvisited and is named in the last step.

### 2.6 Emergency planner

The **Emergency** tab works on the Floyd–Warshall table for the current conditions.

- **Coverage** of a set of stations is the largest travel time from the nearest station to any place.
- **Exact search** tries every set of `k` places (`k` = 1 to 3) and keeps the smallest worst time. Ties go to the smaller average.
- **Greedy (farthest-first)** keeps today's station and repeatedly adds the place farthest from all stations.
- **Critical roads:** each open road is closed in turn and all trips between places are solved again. Times are positive, so Johnson's `h` is 0 and only its Dijkstra stage is needed, from each of the `P` places. On maps with junctions, a road that serves a single place is treated as its driveway and left out. Roads that cut places off rank first, then roads that add the most minutes over all pairs.

Exact search runs on maps of up to 60 places, and critical roads also need at most 400 roads. Larger maps use greedy only. A second exact search keeps today's station and finds the best places to add.

### 2.7 Checkpoints: best order for several stops

A trip can have up to 10 checkpoints, for example every hostel. Each must be visited once between a fixed start and a fixed end, which may be the same place. The app chooses the order. This is the travelling salesman problem with fixed ends, which is NP-hard.

1. Floyd–Warshall gives the travel time between every pair of points. (In *Fewest road segments* mode, BFS from each point gives the segment counts.)
2. **Held–Karp** fills `best[S][j]`: the least time to leave the start, visit every checkpoint in the set `S`, and finish at `j`.
   - `best[{j}][j] = cost(start, j)`
   - `best[S][j] = min over i in S \ {j} of best[S \ {j}][i] + cost(i, j)`
3. The answer is the least `best[all][j] + cost(j, end)`. Stored predecessors give the order.

The app also shows two simpler orders for comparison: always driving to the nearest remaining checkpoint, and the order in which the user added them.

Results for a round from the NUST Medical Center through all five hostels and back:

| Condition | Best order | Nearest first | Order added |
|---|---|---|---|
| Normal | 9:08 | 9:08 | 9:50 |
| Rush hour | 12:57 | 12:57 | 14:13 |
| Heavy rain | 12:48 | 12:48 | 13:46 |
| Road works | 14:01 | 14:21 | 14:01 |

Two orders tie at 9:08, because Razi and Ghazali Hostels can be swapped at no cost. The app and `main.py` may show either one. The nearest-first rule often works, but it has no guarantee: during road works it is 20 seconds worse. In 48 random tests on the NUST map (1 to 5 checkpoints, all four conditions, both modes), Held–Karp matched a check of every possible order. Nearest-first was worse in 13 of the 24 *Fastest time* tests, by up to 21%.

### 2.8 Scenario, time and direction handling

`effectiveCost(road, scenario, hour)` returns `null` for a closed road, else `round(base × scenario factor × traffic factor)` with a minimum of 1.
The scenario factor is `×1.8` for marked roads in Rush hour and `×1.4` for all open roads in Heavy rain.
The traffic factor comes from a 24-hour table: `×0.8`–`×0.9` at night, `×1.1` at 07:00 and 19:00, `×1.5` at 08:00–09:00 and 16:00–17:00, `×1.0` at 10:00–11:00 and 14:00–15:00, `×1.2` at 12:00–13:00 and 18:00.
The default hour is 10:00, so the default results equal the base times.

`activeEdges(scenario, hour)` builds the edge list from only the open roads. Each entry stores the `oneway` flag.
`directedArcs(edges)` then gives one arc `u → v` per road, plus the reverse arc `v → u` when the road is two-way (`!oneway`).
BFS, Floyd–Warshall, Johnson and the step trace all read this same arc list, so they always solve the same directed graph.

---

## 3. Correctness arguments

### 3.1 BFS returns a path with the fewest stops

- The queue holds places in non-decreasing order of their distance (number of roads) from the source. The source has distance 0.
- A place is marked (`prev[v] !== -1`) only when it is first discovered. It is discovered from a place at level `d`, so its level is `d + 1`.
- Assume every place at level `d` is found before any place at level `d + 1` is processed. Then every place that can be reached in `k` roads is discovered at level `k`. So the first path found to the destination has the minimum number of roads.
- Every open road is one hop. A one-way road adds one neighbour; a two-way road adds both.
- If `prev[target] === -1`, no open route exists, and the app shows "No open route".

### 3.2 Floyd–Warshall returns the minimum travel time for every pair

- **Invariant:** after the loop over `k` ends for value `k`, `dist[i][j]` is the shortest time from `i` to `j` using only intermediate places from `{0, …, k}`. The path is simple and does not repeat places, because all weights are positive.
- **Base case (`k = -1`):** before any intermediate is allowed, the best path is a single direct road (or 0 from a place to itself). This matches the initialization.
- **Inductive step:** a shortest path from `i` to `j` with intermediates in `{0..k}` either does not use `k` (old `dist[i][j]`) or is `i → … → k → … → j`. Both halves use only `{0..k-1}`, so their best times are `dist[i][k]` and `dist[k][j]` by the induction hypothesis. The update takes the minimum of these two cases.
- **Path rebuild:** `next[i][j]` is set to the first hop on the best path found. `floydPath` follows `next` and stops at the target. A guard limit of `V` steps prevents loops.
- **Two-way and one-way roads:** `directedArcs` adds both arcs for a two-way road and one arc for a one-way road, so the table is exact for mixed maps. The matrix is symmetric only when every road is two-way.
- **Non-negative weights:** the app rounds every effective time to an integer ≥ 1 (base times are ≥ 1). No negative cycle is possible, so shortest paths are well defined.

### 3.3 Johnson returns the correct all-pairs travel times

- **Potentials are valid.** Bellman–Ford from the virtual source computes `h[v] ≤ h[u] + w(u, v)` for every road `(u, v)`. After `V − 1` rounds the values equal the shortest distance from the virtual source (no negative cycles exist, because all weights are positive). The early exit is safe: if a full round makes no change, no further change is possible.
- **Reweighted edges are non-negative.** `w'(u, v) = w(u, v) + h[u] − h[v] ≥ 0` follows directly from `h[v] ≤ h[u] + w(u, v)`.
- **Path times shift by a constant.** For any path `P` from `u` to `v`, the sum of `w'` along `P` equals the sum of `w` along `P`, plus `h[u] − h[v]`. The intermediate `h` terms cancel. Therefore reweighting does not change which path is shortest.
- **Dijkstra is valid** on the reweighted graph because all `w'` are non-negative. It computes `d'(u, v)` correctly.
- **Convert back:** `d(u, v) = d'(u, v) − h[u] + h[v]` recovers the true time.
- **Lab check:** on the default map, Floyd–Warshall and Johnson agree on all `11 × 11 = 121` pairs in every scenario (Normal, Rush hour, Heavy rain, Road works). The app shows this check live. The scaling test repeats the check on generated maps up to 400 places, with the same result.

### 3.4 Greedy stations are at most twice the best

This holds when all roads are two-way, so that times are symmetric and obey the triangle inequality. Let `r` be the best possible worst time with `k` stations. Suppose greedy leaves some place more than `2r` from all its stations. Greedy always added the farthest place, so its `k` stations and this place are `k + 1` places that are pairwise more than `2r` apart. Two of them must share one optimal station, and each is within `r` of it, so they are at most `2r` apart. This is a contradiction. With one-way roads the guarantee does not apply, and the app says so.

### 3.5 Held–Karp returns the best order

By induction on the size of `S`. For one checkpoint, the only choice is to drive straight there. For a larger set, let `i` be the checkpoint visited just before `j` in a best route. The part up to `i` visits exactly `S \ {j}`. It must itself be best, since a cheaper version could replace it and improve the whole route. The recurrence tries every possible `i`, so it finds the minimum.

A route may drive past a later checkpoint on the way. This does not affect the result, because the costs are already shortest times between points.

### 3.6 Scenario, time and direction keep the graph consistent

Closed roads are removed before any algorithm runs, so BFS cannot use them, Floyd–Warshall starts them at infinity, and Johnson never reweights them. Time of day changes every open road's cost through the same `effectiveCost` call, and a one-way flag removes the reverse arc for every algorithm. All three therefore solve the same directed, open-road graph. The planner compares the current route with the Normal route at 10:00 to say whether conditions or the hour changed the best path.

---

## 4. Complexity analysis

Let `V = |places|`, `E = |open roads|`. A road gives one arc when one-way and two arcs when two-way, so the arc list has at most `2E` entries.

| Algorithm | One run | Lab pass (all places) | Time complexity | Space |
|---|---|---|---|---|
| BFS | one source to all places | BFS from each of `V` places | `O(V + E)` per source; `O(V(V + E))` for the all-pairs lab pass | `O(V + E)` |
| Floyd–Warshall | all pairs | one run gives all pairs | `O(V³)` | `O(V²)` for `dist` and `next` |
| Johnson | all pairs | one run gives all pairs | Bellman–Ford `O(V·E)` + reweight `O(E)` + `V` × Dijkstra `O((V + E) log V)` with a binary heap = `O(V·E log V)` on a connected map. A Fibonacci heap would give `O(V² log V + V·E)` | `O(V²)` for `dist`, `O(V + E)` extra |
| Exact stations | – | after all pairs | `O(C(V, k) · V · k)` | `O(k)` |
| Greedy stations | – | after all pairs | `O(V · k)` with stored nearest times; the app recomputes them, `O(V · k²)`, with `k ≤ 3` | `O(V)` |
| Checkpoint order | – | Held–Karp, `k` checkpoints | `O(2^k · k²)` after all pairs | `O(2^k · k)` |
| Critical roads | – | Dijkstra from `P` places, per road | `O(E · P · E log V)`; Floyd–Warshall each time would be `O(E · V³)` | `O(V + E + P²)` |

Choosing the best `k` stations is NP-hard when `k` is part of the input.

Notes:

- **BFS** is linear in graph size. It is the right choice for "fewest stops", which does not use road times.
- **Floyd–Warshall** is simple and cache-friendly. It is the fastest method here for dense graphs and for small maps like the 11-place campus. Its cost does not depend on `E`.
- **Johnson** saves work on **sparse** maps with many places, because `E` grows slower than `V²`. On the default map (`V = 11`, `E = 19`) the difference in asymptotic growth is not visible yet; Johnson also pays extra fixed work (Bellman–Ford, reweighting, heap operations). This is why Johnson is slower than Floyd–Warshall on the small demo map.
- **Route lookup after preprocessing:** Floyd–Warshall path rebuild takes `O(V)` steps (`next` hops). Johnson's Dijkstra run also takes `O((V + E) log V)` per source.
- **Scenario recomputation:** each scenario or edit rebuilds the edge list in `O(E)` and reruns the selected algorithms. On the default map this is well under a millisecond of useful work (see below).

Rough operation counts for the default map (`V = 11`, `E = 19`):

- BFS lab pass: about `V × (V + 2E) = 11 × 49 = 539` steps, because each two-way road is scanned from both ends.
- Floyd–Warshall: `V³ = 1,331` inner-loop checks.
- Johnson: Bellman–Ford scans up to `(V − 1) × 2E ≈ 380` arcs (early exit often much sooner), reweight `2E = 38` arcs, then `11` Dijkstra runs with heap operations on `38` directed edges each.

---

## 5. Live timing results

Measured in the running app (Chromium, `performance.now()`), with the default map (`V = 11`, `E = 19` open roads in Normal, Rush hour and Heavy rain; `E = 17` in Road works).

Method: the lab warms up all three algorithms once, then averages each timing over **10 runs**. The table shows the median of **40 repeats** of that lab measurement, because the browser timer is coarse on very fast code.

| Scenario | Open roads | BFS (all sources) | Floyd–Warshall | Johnson | Agreement |
|---|---|---|---|---|---|
| Normal | 19 | 0.09 ms | 0.07 ms | 0.12 ms | 121 / 121 pairs match |
| Rush hour | 19 | 0.08 ms | 0.06 ms | 0.14 ms | 121 / 121 pairs match |
| Heavy rain | 19 | 0.08 ms | 0.06 ms | 0.12 ms | 121 / 121 pairs match |
| Road works | 17 | 0.08 ms | 0.06 ms | 0.11 ms | 121 / 121 pairs match |

Worst single reading seen during these repeats: BFS 0.28 ms, Floyd–Warshall 0.20 ms, Johnson 0.34 ms. Earlier runs right after page load showed Johnson up to about 1.9 ms; the values fall after the engine settles. Chromium rounds `performance.now()` to 0.1 ms here, so differences of a few hundredths of a millisecond are timer noise, not real speed differences.

What the numbers show:

- All three algorithms finish in a fraction of a millisecond on the 11-place campus. The map is small, so constant factors dominate and the asymptotic curves are not visible. This matches the theory: `O(V³)` and `O(VE log V)` are tiny for `V = 11`.
- Floyd–Warshall is slightly faster than Johnson here because Johnson pays fixed extra costs (Bellman–Ford pass, reweighting, heap operations). On a larger sparse map Johnson would win.
- BFS and Floyd–Warshall are close in time; BFS does `O(V(V + E))` work and ignores road times, so it is a different question, not a competitor.
- Every scenario gives agreement on all 121 place pairs. The live matrix also shows the correct distances, for example Main Gate → Cafeteria = 17 min in Normal and 18 min in Road works.

### Scaling test on generated maps

The **Scaling test** section in the Algorithms lab builds connected random maps with 25, 50, 100, 200 and 400 places and times the same three passes on each map. Each map has 2 roads per place, so each place touches about 4 roads. Road times are random integers from 1 to 10. The test runs when the lab tab first opens, and again from the **Run test** button.

Method: each algorithm gets one warm-up pass. Fast calls repeat until the total time passes 60 ms, then divide by the number of repeats; slow calls run once. This lifts the work above the coarse 0.1 ms browser timer. The table is the median of 4 full test runs on the same machine and browser. Single runs vary: the largest spread was Floyd–Warshall at 400 places (609 to 782 ms).

| Places (V) | Roads (E) | BFS, all sources | Floyd–Warshall | Johnson | Same times on every pair? |
|---|---|---|---|---|---|
| 25 | 50 | 0.36 ms | 0.39 ms | 0.75 ms | Yes (625 pairs) |
| 50 | 100 | 1.46 ms | 2.30 ms | 4.13 ms | Yes (2,500 pairs) |
| 100 | 200 | 5.58 ms | 11.12 ms | 13.18 ms | Yes (10,000 pairs) |
| 200 | 400 | 23.4 ms | 93.6 ms | 71.2 ms | Yes (40,000 pairs) |
| 400 | 800 | 97.7 ms | 643 ms | 301 ms | Yes (160,000 pairs) |

What the table shows:

- **Floyd–Warshall grows fastest.** From 100 to 400 places (`V` × 4), its time rises about 58× (11.12 → 643 ms), close to the 4³ = 64× predicted by `O(V³)`. From 25 to 400 places it rises about 1,650×.
- **Johnson wins on large sparse maps.** It is slower below 100 places because of its fixed extra work (Bellman–Ford, reweighting, heap set-up). At 200 places it takes the lead (71.2 vs 93.6 ms). At 400 places it is about 2.1× faster (301 vs 643 ms). From 100 to 400 places its time rises about 23×, close to the `4² × (log 400 / log 100) ≈ 21×` predicted by `O(VE log V)` with `E = 2V`.
- **BFS grows like `V²` here.** Roads grow with places (`E = 2V`), so the all-sources BFS pass `O(V(V + E))` becomes `O(V²)`. From 25 to 400 places the time rises about 270× against a predicted 256×. It stays the cheapest pass because it ignores road times.
- **Agreement holds at every size.** Floyd–Warshall and Johnson give the same time for all `V²` pairs on every generated map, up to 160,000 pairs at 400 places. This supports the correctness argument in section 3.3.
- **Constant factors matter on small maps.** Below 100 places all three algorithms take only a few milliseconds. This explains why the 11-place campus shows no clear winner and why the lab averages 10 runs for the live timings.

### Live route results (default trip: Main Gate → Cafeteria, Fastest time)

| Scenario | Best time | Path | Stops | Scenario changed the route? |
|---|---|---|---|---|
| Normal | 17 min | Main Gate → Admin Block → Library → Cafeteria | 4 | — |
| Rush hour | 19 min | Main Gate → Admin Block → Parking Lot → Cafeteria | 4 | Yes (r3, the Admin Block–Library road, rises by 80% from 5 to 9 min; the detour via Parking Lot costs 19 min against 21 min for the old route) |
| Heavy rain | 24 min | Main Gate → Admin Block → Library → Cafeteria | 4 | No (all roads rise by 40%, same route stays best) |
| Road works | 18 min | Main Gate → Admin Block → Library → CS Block → Cafeteria | 5 | Yes (r19 Library–Cafeteria is closed) |

Fewest stops (BFS), Normal: 4 stops, 17 min, same path as Fastest.
Fewest stops, Road works: 4 stops, 19 min, Main Gate → Admin Block → Parking Lot → Cafeteria.

Two extra checks of the new rules (against the Normal 10:00 baseline):

- **Time of day:** at 08:00 the traffic factor is ×1.5, so every road rises by half. Main Gate → Cafeteria becomes 26 min on the same path, and the result board says that traffic at this hour adds time.
- **One-way road:** mark the Main Gate–Admin Block road one-way from Admin Block to Main Gate. Main Gate can no longer use it, so the fastest route becomes Main Gate → Bus Stop → Medical Centre → Library → Cafeteria, 23 min, 5 stops.

---

### Emergency planner results (default map, 10:00)

Each time is the worst travel time from the nearest station to any place.

| Condition | Today: Medical Centre | Best single point | Best two points | Greedy two (Medical Centre + Student Hostel) |
|---|---|---|---|---|
| Normal | 16 min | 11 min, Library | 9 min, Library + Cafeteria | 13 min |
| Rush hour | 16 min | 13 min, Library | 11 min, Cafeteria + Medical Centre | 14 min |
| Heavy rain | 22 min | 15 min, Library | 13 min, Library + Cafeteria | 18 min |
| Road works | 16 min | 11 min, Library | 9 min, Library + Parking Lot | 13 min |

- The Library is the best single waiting point in all four conditions.
- In Normal, closing Bus Stop–Medical Centre or Library–CS Block adds the most time over all ordered pairs (+112 min each). Closing Medical Centre–Library raises the ambulance's worst case from 16 to 20 min.
- In Road works, the Parking Lot–Student Hostel road is the only way to the hostel. Closing it too cuts the hostel off (20 ordered pairs).

## 6. Notes and limits

- The Emergency planner treats every place as equally important and assumes an ambulance is ready at its station.
- Time of day and Heavy rain multiply every road by the same factor, so they change times but not which path is truly shortest. Rounding to whole minutes can still tip a near-tie. Rush hour and Road works affect only some roads, so they can change the route.
- The lab times one run instead of 10 on maps above 150 places, to keep the page responsive.

- The app is a static web page (`index.html`, `styles.css`, `app.js`, `nust-map.js`, no libraries, no build step). Run it with `python -m http.server 5500 --bind 127.0.0.1` and open `http://127.0.0.1:5500/index.html`.
- The map is a weighted graph with positive integer times. Roads are two-way unless marked one-way (traffic from the first place to the second only). There are no turn restrictions and no negative times, so no negative cycles exist.
- The time-of-day control applies one traffic factor to every open road, from ×0.8 to ×1.5. It is a simple 24-hour table, not a live traffic feed.
- **Save map** downloads the current map, scenario, hour and trip as a JSON file. **Load map** checks a JSON file before use: 2 to 400 places, up to 4,000 roads. Bad files are refused with a message.
- **Big sample** loads a built-in 36-place, 60-road campus in a 6 × 6 grid. It has 10 one-way roads, 8 roads that slow in rush hour and 2 roads closed in Road works. The default trip North Gate → South Gate takes 39 min and 11 stops in Normal at 10:00.
- The lab times the whole all-pairs pass for each algorithm. BFS in the lab is "BFS from every place", which is not the same computation as Floyd–Warshall or Johnson; it is included to compare the three algorithms named in the course.
- The scaling test uses generated connected maps with about 4 roads per place and one fixed seed per size. A different road density or shape changes the exact times, but not the growth classes. Timings come from one machine and browser; compare ratios, not absolute milliseconds.
- On large maps, BFS in the lab still means "BFS from every place" (the all-pairs stop count), so its cost grows with `V` as well as with `E`.

---

## 7. Usage

### Web app

Run `python -m http.server 5500 --bind 127.0.0.1` in the project folder, then open `http://127.0.0.1:5500/index.html`. The app also opens directly from `index.html`.

Controls for the newer features:

- **Time of day** slider (planner panel): 00:00 to 23:00. 10:00 is neutral (traffic ×1.0); 08:00–09:00 and 16:00–17:00 are the busiest (×1.5).
- **Edit map → road → One-way road**: limits traffic to the direction shown in the road title (A → B). Roads also have rush-hour and road-works flags.
- **Response map** (Emergency): every road is coloured by how long help takes to arrive from the nearest station, using the all-pairs table. Darker roads take longer. Click **Today**, **Keep today, add the best** or another plan to compare them, and **Replay** to watch help spread again.
- **Big sample** (**Maps** menu): loads the 36-place sample campus.
- **Trip pins** (Route planner): drag **Start**, **Checkpoint** or **Destination** onto a place. Pins already on the map can be dragged to another place, and the route is solved again. Dropping a checkpoint away from every place removes it.
- **Map view:** scroll or press **+** and **−** to zoom, drag the background to pan, and press **Fit** to see the whole map. **Undo** (Ctrl+Z) reverses up to 50 changes to the map or trip.
- **Edit map:** drag a place to move it, or add and delete places and roads. A moved place keeps its road times, so change a road's time by clicking the road.
- **Drop a file:** drop a saved map file on the map to load it.
- **Checkpoints on the way** (Route planner): pick a place and press **Add**, click places on the map, or press **All hostels**. The app numbers the stops in the best order. Click a checkpoint again to remove it.
- **Save map / Load map** (**Maps** menu): downloads the current map as JSON and loads it back. A map file stores places, roads, scenario, hour, trip ends and checkpoints.

### Command-line demo (`main.py`)

`main.py` is a small Python 3 demo of the same algorithms. It needs no libraries outside the standard library. It loads the default campus map (11 places, 19 roads), solves the default trip Main Gate → Cafeteria in the Normal scenario, and prints seven results:

1. the fastest route and its time (Floyd–Warshall),
2. the fewest-stops route and the real minutes of that path (BFS),
3. the Floyd–Warshall vs Johnson check on every place pair,
4. the same check on the lecture graph with negative weights,
5. the best ambulance stations and the most critical roads on the small map,
6. the NUST results under all four conditions,
7. the best order to visit every NUST hostel, checked against all 120 orders.

Run it from the project folder:

```
python main.py
```

Output:

```
Campus Compass - command-line demo
Authors: Muhammad Awais Abdullah, Nafeel Mannan
Map: 11 places, 19 roads (19 open)
Scenario: Normal
Trip: Main Gate -> Cafeteria

Fastest route (Floyd-Warshall, all-pairs):
  Main Gate -> Admin Block -> Library -> Cafeteria
  Time: 17 min   Stops: 4

Fewest-stops route (BFS):
  Main Gate -> Admin Block -> Library -> Cafeteria
  Stops: 4 (3 roads)   Time: 17 min

Floyd-Warshall vs Johnson:
  Place pairs: 121
  Same time:   121
  Result: agree on all 121 place pairs

Week 8 lecture graph (arcs -4 and -5):
  Potentials h: [0, -1, -5, 0, -4]
  Result: agree on all 25 pairs

Emergency planner, small demo map (worst time from a station to any place):
  Today:            Medical Centre: worst 16 min (Student Hostel), average 8.5
  Best 1:           Library: worst 11 min (Student Hostel), average 6.7
  Best 2:           Library + Cafeteria: worst 9 min (Main Gate), average 5.5
  Greedy 2:         Medical Centre + Student Hostel: worst 13 min (Sports Ground), average 5.8
  Most critical roads (minutes added over all pairs if closed):
    Bus Stop - Medical Centre: +112
    Library - CS Block: +112
    Main Gate - Admin Block: +104

NUST H-12, real roads (worst driving time, min:sec):
  Condition    Medical Center   + ASAB   Best place to add
  Normal                 3:10     2:13   ASAB (2:13)
  Rush hour              5:20     3:47   Razi Hostels (3:23)
  Heavy rain             4:26     3:05   ASAB (3:05)
  Road works             6:08     2:13   ASAB (2:13)
  22 places, 141 junctions. Floyd-Warshall and Johnson agree: yes

NUST hostel round, from the Medical Center and back:
  Best order: Zainab Hostel -> Rumi Hostels -> Fatima Hostels -> Ghazali Hostels -> Razi Hostels
  Held-Karp 9:08, nearest first 9:08, list order 9:50
  Checking all 120 orders gives 9:08: same
```

The demo solves one fixed trip on the default map (two-way roads, Normal, 10:00). The web app is the full version: it edits the map, switches scenarios, and shows timings, the all-pairs matrix, the step trace and the scaling test.
