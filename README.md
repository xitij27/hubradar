# Hamm Hub

Where should shared city-logistics micro-hubs go in Hamm, and when do they pay off? A map-based decision tool for the Mach mal! Hamm Makeathon (Challenge 1 "Find the Hub", 4–5 Dec 2026).

- **Agents:** start with [AGENTS.md](AGENTS.md).
- **Humans:** this file, then `docs/07_tasks.md` for who does what.

## Status

| Part | State |
|---|---|
| Data contract, schemas, mock data | ready (`web/public/data/` is mock: `meta.json` → `"mock": true`) |
| `web/src/lib/model.js` (economics), `web/src/lib/scoring.js` (ranking) | ready, tested |
| Pipeline `01_fetch` | implemented (A1): OSM, graphs, Zensus 2022 cut, cached in `data/cache/` |
| Pipeline `02_demand` | implemented (A2): H3 res-10 demand grid for Hamm, calibrated to 5,200 parcels/day in Hamm-Mitte |
| Pipeline `03`–`05` | implemented: site metrics and catchments, k = 1–3 network and example tour, export to `web/public/data/` |
| Web app UI (Vite + React + TS) | scaffolded: top bar + mock sites on the map; rest to be built by A4 |

## Quick start

```bash
# Python 3.11+
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r pipeline/requirements.txt

python pipeline/make_mock.py         # (re)build mock data
python pipeline/validate_contract.py # check web/public/data against the contract

# Web (Node 20+)
cd web && npm install
npm run dev                                   # http://localhost:5173
node --test "tests/*.test.mjs"
```

In VS Code: Terminal → Run Task → pick a task (mock data, validate, serve, tests, pipeline steps).

The web app is Vite + React + TypeScript with Tailwind + shadcn/ui and react-map-gl/maplibre. `npm run build` writes a static `web/dist/` (serve with `npm run preview` for the offline demo, or deploy to Vercel with root directory `web`). Data lives in `web/public/data/` and is served at `/data/`.

## Kick-off prompts for the agents

Paste one per agent session (each in its own branch or folder):

**A1 · data fetch**
> You are agent A1 on this repo. Read AGENTS.md, docs/05_pipeline.md (section 01_fetch) and docs/07_tasks.md (A1). Implement pipeline/01_fetch.py so it caches everything listed there in data/cache/. It is the only step allowed to use the network. Stop when the A1 acceptance checklist passes and report the summary it prints.

**A2 · demand and catchments**
> You are agent A2. Read AGENTS.md, docs/02_data_contract.md, docs/05_pipeline.md (02_demand and the catchment part of 03_access) and docs/07_tasks.md (A2). Implement pipeline/02_demand.py and the catchment functions in pipeline/03_access.py using only data/cache/. Do not change the contract. Stop when the A2 checklist passes.

**A3 · feeder, network, tour, export**
> You are agent A3. Read AGENTS.md, docs/02_data_contract.md, docs/05_pipeline.md (feeder part of 03_access, 04_network_tour, 05_export) and docs/07_tasks.md (A3). Implement them using only data/cache/. 05_export.py must write every file in web/public/data/ and pass pipeline/validate_contract.py with "mock": false. Do not change the contract.

**A4 · web app**
> You are agent A4. Read AGENTS.md, docs/06_webapp.md, docs/03_scoring.md, docs/04_economics.md, docs/02_data_contract.md and docs/08_demo.md. Build the Vite + React + TypeScript app in web/ (Tailwind + shadcn/ui, react-map-gl/maplibre), starting from web/src/App.tsx, against the mock data already in web/public/data/. Use web/src/lib/scoring.js and web/src/lib/model.js unchanged. Work in the order given in docs/07_tasks.md (A4) and stop for review after the map + ranking list + site card work end to end.

## Docs

| Doc | Content |
|---|---|
| `docs/01_context.md` | domain facts and numbers with sources |
| `docs/02_data_contract.md` | the JSON files between pipeline and web app |
| `docs/03_scoring.md` | knock-outs, criteria, weight profiles |
| `docs/04_economics.md` | cost model, defaults, reference results |
| `docs/05_pipeline.md` | Python steps |
| `docs/06_webapp.md` | UI spec |
| `docs/07_tasks.md` | agent briefs, acceptance criteria, timeline |
| `docs/08_demo.md` | the 90-second demo path |

## Data and licences

OpenStreetMap data © OpenStreetMap contributors (ODbL), show the attribution on the map. Zensus 2022 © Statistisches Bundesamt (Destatis). Study figures from ICEM 2018 (SRH Hamm, KE-CONSULT, Prognos), Masterplan Mobilität Hamm 2024, Fraunhofer IML (Herne, 2022), IHK Mittlerer Niederrhein micro-depot handbook (2019), BPEX KEP-Studie 2026.
