# Hamm Hub: instructions for coding agents

Read this file first, then the doc for your workstream in `docs/`. If anything here conflicts with a doc, this file wins. If something is unclear, stop and ask the human; do not guess.

## Goal

Hackathon "Mach mal! Hamm" (4–5 Dec 2026), Challenge 1 "Find the Hub": where should shared city-logistics micro-hubs go in Hamm (Germany)?

We build **Hamm Hub**, a map-based decision tool that ranks candidate hub sites by **location and economic viability** and explains why. Users: the city's economic development agency (Wirtschaftsförderung) choosing sites, and parcel carriers checking their cost per parcel.

Hard deadlines (Europe/Berlin):

- **Sat 5 Dec, 10:00:** feature freeze
- **Sat 5 Dec, 11:00:** slides submitted
- **Sat 5 Dec, 12:15:** pitch (5 min + 5 min jury Q&A)

## Architecture (fixed, do not change)

```
OpenStreetMap, Zensus 2022 grid, candidates.csv
        │  pipeline/01_fetch.py (the only step that uses the network), then pipeline/trucks.py (LKW-Routenplan PDF)
        │  and pipeline/traffic.py (Verkehrsbericht 2018 figures on OSM) and pipeline/nature.py (OSM reserves + city forest)
        ▼
data/cache/*.parquet, *.graphml
        │  pipeline/02_demand.py → 03_access.py → 04_network_tour.py → 05_export.py
        ▼
web/public/data/*.json        ← THE DATA CONTRACT (docs/02_data_contract.md)
        │  fetched by the browser
        ▼
web/  Vite + React + TypeScript, Tailwind + shadcn/ui, react-map-gl/maplibre; no backend
      `npm run build` → static web/dist/ (offline demo + Vercel)
      src/lib/scoring.js (ranking) and src/lib/model.js (economics) run live in the browser
```

- The data contract is the **only** interface between pipeline and web app.
- `web/public/data/` already contains **mock data** that follows the contract (`meta.json` → `"mock": true`). The web app is built against it while the pipeline runs; real files replace it later.
- `web/src/lib/model.js` and `web/src/lib/scoring.js` are provided and tested. Use them; do not re-implement their formulas.

## Workstreams

Details, acceptance criteria and time boxes are in `docs/07_tasks.md`.

| ID | Workstream | Language | Starts |
|----|------------|----------|--------|
| A1 | Data fetch (OSM, Zensus grid) | Python | now |
| A2 | Demand grid and bike catchments | Python | after A1 (prototype earlier) |
| A3 | Feeder routes, hub network, example tour, export | Python | after A1 |
| A4 | Web app | TypeScript / React | now, on mock data |
| H  | Humans: verify coordinates, fill `candidates.csv`, slides | – | now |

## Rules

1. **Do not change the data contract silently.** If a change is unavoidable, update `docs/02_data_contract.md`, the schema in `docs/schemas/`, `pipeline/make_mock.py`, regenerate the mocks, and add a changelog line at the bottom of `docs/02_data_contract.md`.
2. **Economics live in `web/src/lib/model.js` only.** If Python needs them, port them and reproduce the expected values in `web/tests/model.test.mjs`.
3. **Every number shown in the UI** comes from `web/public/data/`, `model.js`, `scoring.js`, or a constant with a source comment. Label assumptions and synthetic data in the UI.
4. **Never invent coordinates.** Geocoded or hand-placed sites keep `coord_verified: false` until a human has checked them on a map. The UI shows a "verify location" badge for them.
5. **No network calls after `01_fetch.py`.** Everything later reads `data/cache/`.
6. **Deterministic:** fixed random seed 7 everywhere.
7. **CRS:** compute distances and areas in EPSG:25832 (ETRS89 / UTM 32N); export in WGS84 (EPSG:4326), `[lon, lat]` order, 6 decimals.
8. **Bilingual UI (EN/DE):** all UI strings in `web/src/i18n.ts`; numbers formatted with `Intl.NumberFormat` (`en-GB` / `de-DE`).
9. **Keep it small:** the web stack is fixed (Vite + React + TS, Tailwind + shadcn/ui, react-map-gl/maplibre). No Next.js, no router, no state or i18n library, no chart library. Add shadcn components with `npx shadcn@latest add <name>`. Any other new dependency needs a reason in the PR or commit message.
10. **Before saying "done":** run `node --test "web/tests/*.test.mjs"` and `python pipeline/validate_contract.py`. Both must pass.
11. **Be exact; source every claim.** State a domain, legal or data fact only after checking it against a source (these docs, the official text, the data itself), and name the source. Mark anything you did not check as unverified. Do not present an assumption in these docs as a rule. Example: the 100 m school/nursery buffer in `feeder_sensitive_m` has no source in these docs, and § 45 StVO contains no truck rule for schools or nurseries; its only mention of them is a 30 km/h option for all traffic (Abs. 9 Satz 4 Nr. 6; checked 4 Dec 2026).
12. **See UI changes in a real browser before saying "done".** A clean build and passing tests are not enough: check light and dark mode and one interaction (a click or a toggle). Known trap: `<Source>` passes `source` only to its direct children (`@vis.gl/react-maplibre` `components/source.js`), so layers wrapped in a fragment get none, which trips the offline fallback and shows a bare map. Headless Chromium needs `--no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` for maplibre's WebGL. If it fails on missing `libnspr4`/`libnss3` and you have no sudo: `apt-get download libnspr4 libnss3`, unpack each with `dpkg-deb -x <deb> <dir>`, and set `LD_LIBRARY_PATH=<dir>/usr/lib/x86_64-linux-gnu`.

## Repo layout

```
AGENTS.md                    this file (CLAUDE.md and .github/copilot-instructions.md point here)
README.md                    setup and commands for humans
docs/
  01_context.md              domain facts and numbers with sources
  02_data_contract.md        JSON files the pipeline must write (+ changelog)
  03_scoring.md              knock-outs, criteria, weights, normalisation
  04_economics.md            cost model, defaults, sources, presets
  05_pipeline.md             Python steps in detail
  06_webapp.md               UI spec
  07_tasks.md                agent briefs, acceptance criteria, timeline
  08_demo.md                 the 90-second demo the app must support
  schemas/*.schema.json      JSON Schemas for web/public/data/*
data/
  raw/candidates.csv         seed list of candidate sites (hand-maintained)
  cache/                     pipeline cache (git-ignored)
pipeline/
  config.py                  constants and paths
  01_fetch.py … 05_export.py pipeline steps (stubs with specs)
  trucks.py                  LKW-Routenplan digitiser + truck restrictions (run after 01_fetch)
  traffic.py                 Verkehrsbericht 2018 street figures + bottlenecks on OSM (run after 01_fetch)
  nature.py                  protected areas (OSM) + the city's own forest (open data), classified and clipped (run after 01_fetch)
  make_mock.py               regenerates mock web/public/data/*
  validate_contract.py       validates web/public/data/* against docs/schemas
  requirements.txt
web/                         Vite + React + TS app (A4)
  src/App.tsx                app shell: top bar + map (starting point)
  src/i18n.ts                EN/DE strings
  src/components/ui/         shadcn/ui components (npx shadcn@latest add …)
  src/lib/model.js           economics (provided, tested; keep plain JS)
  src/lib/scoring.js         ranking (provided, tested; keep plain JS)
  public/data/               contract files (mock now, real later), served at /data/
  tests/                     node --test
```

## Commands

```bash
# Python (3.11+)
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r pipeline/requirements.txt
python pipeline/make_mock.py          # rebuild mock data
python pipeline/01_fetch.py           # network step, cached
python pipeline/trucks.py             # digitise the LKW-Routenplan (needs materials/)
python pipeline/traffic.py            # place the Verkehrsbericht 2018 figures on OSM (then make_mock.py / 05_export.py)
python pipeline/nature.py             # nature reserves (OSM) + city forest (Stadt Hamm open data) -> data/raw/nature.geojson
python pipeline/02_demand.py
python pipeline/03_access.py
python pipeline/04_network_tour.py
python pipeline/05_export.py          # writes web/public/data/*, validates
python pipeline/validate_contract.py

# Web (Node 20+)
cd web && npm install
npm run dev                            # open http://localhost:5173
npm run build && npm run preview       # production build in web/dist/
node --test "tests/*.test.mjs"         # from web/ (or "web/tests/*.test.mjs" from the root)
```

VS Code: the same commands exist as tasks (Terminal → Run Task).

## Definition of done (Sat 10:00)

- The web app loads **real** data and ranks at least 8 candidates; knock-outs grey sites out.
- Switching the weight profile (balanced / carriers / city / ICEM 2018) re-ranks live; a "robust" badge marks sites that stay top 3 under all profiles.
- The site card shows score breakdown, top 3 strengths and weaknesses, economics incl. 7-year totals and "what it would take".
- Network view (k = 1–3) and the example tour (labelled synthetic) are viewable.
- Works offline from a local copy (fallback basemap) and online at a deployed URL.

## Glossary (EN / DE)

micro-hub / Mikro-Hub · parcel carrier / Paketdienst (KEP) · cargo bike / Lastenrad · feeder / Zubringer · catchment / Einzugsgebiet · knock-out criterion / Ausschlusskriterium · pedestrian zone / Fußgängerzone · site profile / Steckbrief · ISEK 2040 = city-centre development plan · Masterplan Mobilität 2024 · MultiHub Westfalen = planned rail/road/water terminal · Wirtschaftsförderung = economic development agency
