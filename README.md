# Campus-Compass-Design-Analysis-and-Algorithm

Campus Compass is an interactive campus route planner for a Design and Analysis of Algorithms (DAA) course project. It has no libraries and no build step.

## What it does

- Shows a campus map of places and roads, and lets the user move, add, rename and delete them. A road can be marked one-way.
- Plans a trip by **Fastest time** (Floyd–Warshall) or **Fewest stops** (BFS).
- Handles changing conditions: Rush hour, Heavy rain, Road works and the **time of day** (traffic ×0.8 to ×1.5). The route updates at once.
- Saves and loads maps as JSON files, and includes a 36-place sample campus.
- Runs an **Algorithms lab** with live timings, an all-pairs table, a step-by-step trace, and a scaling test on generated maps of 25 to 400 places.
- Compares Floyd–Warshall with Johnson (Bellman–Ford reweighting + Dijkstra) on every pair of places.

## Run it

Open `index.html` in a browser. Or serve the folder:

```
python -m http.server 5500 --bind 127.0.0.1
```

Then open `http://127.0.0.1:5500/index.html`.

For a quick command-line check of the same algorithms:

```
python main.py
```

## Files

| File | Purpose |
|---|---|
| `index.html` | Page layout: planner, Algorithms lab and map |
| `styles.css` | Styling |
| `app.js` | Map data, scenario rules, algorithms, trace and scaling test |
| `REPORT.md` | Course report: problem, correctness, complexity, timings and limits |
| `main.py` | Command-line demo: solves the default map with BFS, Floyd–Warshall and Johnson |
| `slides.html` | Source of the presentation slides (16:9 pages, prints to PDF) |
| `Campus-Compass-Slides.pdf` | Presentation slides for the defence: context, pretext, intent and solution (19 pages) |

## Report in short

The report explains how BFS, Floyd–Warshall and Johnson are used, why each is correct, their time and space costs, and measured timings. On generated sparse maps, Floyd–Warshall follows `O(V³)` growth and Johnson becomes faster from 200 places (about 2.1× faster at 400 places). Both agree on all pairs at every size.
