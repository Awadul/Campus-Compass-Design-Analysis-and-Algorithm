# Campus-Compass-Design-Analysis-and-Algorithm

Campus Compass finds where ambulances should wait at **NUST H-12** and which road closures hurt most, using the real campus road network. **Result:** keeping the Medical Center and adding a standby point at ASAB cuts the longest drive from 3:10 to 2:13 minutes in our model. It is also an interactive route planner, built for a Design and Analysis of Algorithms (DAA) course project. It has no libraries and no build step.

## What it does

- Shows a campus map of places and roads, and lets the user move, add, rename and delete them. A road can be marked one-way.
- **Response map:** colours every road by how long help takes to arrive, and compares today's station with the recommended plan.
- **Emergency planner:** finds the best 1 to 3 ambulance stations (exact and greedy) and ranks the most critical roads.
- Plans a trip by **Fastest time** (Floyd–Warshall) or **Fewest stops** (BFS).
- **Map controls:** drag the start, destination and checkpoint pins onto places, zoom, pan, and undo. A saved map file can be dropped on the map to load it.
- **Checkpoints:** add up to 10 stops, such as every hostel, and it finds the best visiting order (Held–Karp).
- Handles changing conditions: Rush hour, Heavy rain, Road works and the **time of day** (traffic ×0.8 to ×1.5). The route updates at once.
- Saves and loads maps as JSON files, and includes an 11-place small demo and a 36-place sample campus.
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

## Deploy to Vercel

The web app is a static site with four files: `index.html`, `app.js`, `nust-map.js` and `styles.css`. It needs no build step, no server code and no environment variables.

1. Import this repository at vercel.com (**Add New → Project**).
2. Keep the framework as **Other**. Leave the build command and output directory empty.
3. Click **Deploy**. Vercel serves `index.html` at the site root.

`vercel.json` sets the framework to Other. `.vercelignore` keeps the report, slides, zip, demo script and config files out of the upload, so only the four web files are deployed.

With the Vercel CLI: `vercel` for a preview link and `vercel --prod` for production.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page layout: planner, Emergency planner, Algorithms lab and map |
| `styles.css` | Styling |
| `app.js` | Map data, scenario rules, algorithms, trace and scaling test |
| `nust-map.js` | NUST H-12 roads, places and buildings, © OpenStreetMap contributors (ODbL) |
| `REPORT.md` | Course report: problem, correctness, complexity, timings and limits |
| `main.py` | Command-line demo: routes, algorithm checks (including negative weights) and the emergency plan |
| `slides.html` | Source of the presentation slides (16:9 pages, prints to PDF) |
| `slide-images/` | App screenshots used in the slides |
| `Campus-Compass-Slides.pdf` | Presentation slides for the defence: problem, algorithms, results and analysis (14 pages) |

## Report in short

The report explains how BFS, Floyd–Warshall and Johnson are used, why each is correct, their time and space costs, and measured timings. On generated sparse maps, Floyd–Warshall follows `O(V³)` growth and Johnson becomes faster from 200 places (about 2.1× faster at 400 places). Both agree on all pairs at every size.
