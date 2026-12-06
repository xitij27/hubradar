# 07 · Agent briefs

> [!NOTE]
> The team's plan from the hackathon (4–5 Dec 2026), kept as a record. It describes the work as planned then, including mock data and steps that no longer exist; the other docs describe the app as it is.

Give each agent: `AGENTS.md` + this file + the docs listed in its brief. One agent per workstream, one branch or folder each. Merge often.

## Timeline (Fri 4 Dec → Sat 5 Dec, Europe/Berlin)

| Time | Milestone |
|---|---|
| Fri 17:00 | Contract frozen (v1). A1 and A4 running. Humans start verifying coordinates. |
| Fri 18:30 | A1 cache complete. A2/A3 produce first real `web/public/data/` export, even if partial. |
| Fri 19:00 | Checkpoint: web app shows mock data end to end; decide what to cut. |
| Fri 22:00 | Real data in the app; network and tour done. Slides v1. |
| Sat 09:15 | Bug fixing only. |
| Sat 10:00 | Feature freeze. Record a 90-second demo video as backup. |
| Sat 10:50 | Slides submitted. |

---

## A1 · Data fetch (Python) · time box 90 min · start now

Read: `docs/05_pipeline.md` (01_fetch), `pipeline/config.py`.

Do:
- Implement `pipeline/01_fetch.py`: city boundary, buffered study area, bike and drive graphs (with speeds and travel times), all feature layers in the table, Hamm-Mitte polygon, Zensus 2022 grid cut to Hamm.
- Cache everything in `data/cache/`; skip outputs that exist unless `--force`.
- Print a summary: node/edge counts, feature counts, total residents.

Accept when:
- [ ] A second run makes no network requests and finishes in seconds.
- [ ] Zensus cut totals ≈ 180,000 residents (± 10%) for the city boundary.
- [ ] `junctions.parquet` contains motorway junctions (A1/A2 area) and `drive.graphml` reaches them.
- [ ] Hamm-Mitte polygon exists (OSM or `data/raw/mitte.geojson` fallback, which a human draws).
- [ ] `python pipeline/trucks.py` passes its georeference check and reports the LKW route length (expect ≈ 130–150 km).

---

## A2 · Demand and catchments (Python) · time box 2 h · start after A1 (prototype on partial data)

Read: `docs/05_pipeline.md` (02, 03 catchments), `docs/02_data_contract.md`.

Do:
- `02_demand.py`: H3 res-10 demand grid (res 9 until contract v1.7) calibrated to 5,200 parcels/day in Hamm-Mitte.
- Catchment part of `03_access.py`: 1/2/3 km bike-network catchments and the metrics `demand_2km`, `people_2km`, `biz_2km`, `pressure`, `stem_km`, `barriers`, `bike_route_m`, `neighbours_50m`.
- Context layers for the map (pedestrian zone, model quarters, bike routes, water, protected, simplified streets).

Accept when:
- [ ] Hamm-Mitte demand sums to 5,200 ± 1%.
- [ ] Every candidate with coordinates has all A2 metrics (or a logged reason for `null`).
- [ ] Catchments look plausible on a map: they follow streets, stop at the canal except at bridges. Post a screenshot.
- [ ] Runtime under 5 minutes.

---

## A3 · Feeder, network, tour, export (Python) · time box 2.5 h · start after A1

Read: `docs/05_pipeline.md` (03 feeder, 04, 05), `docs/02_data_contract.md`, `web/src/lib/model.js` (do not re-implement).

Do:
- Feeder part of `03_access.py`: `feeder_min`, `feeder_sensitive_m`, `truck_route_m`, `depot_km` (info only, lowest priority), on the feeder graph without `trucks.blocked` edges (`pipeline/trucks.py` has the helpers).
- `04_network_tour.py`: maximal covering location for k = 1–3; synthetic example tour, bike vs van.
- `05_export.py`: write all contract files, compute `conv_eur` and `units`, validate.

Accept when:
- [ ] `python pipeline/validate_contract.py` passes on real data.
- [ ] `network.json` has k = 1, 2, 3 and `covered_pd` increases with k.
- [ ] `tour.json` has `synthetic: true`, 60 stops, and plausible km (bike roughly 10–30 km).
- [ ] `meta.json` has `"mock": false` and the generation time.

---

## A4 · Web app (TypeScript / React) · time box 4 h · start now on mock data

Read: `docs/06_webapp.md`, `docs/03_scoring.md`, `docs/04_economics.md`, `docs/02_data_contract.md`. Use `web/src/lib/scoring.js` and `web/src/lib/model.js` unchanged.

Do:
- Build the Vite + React app in `web/` per the spec, starting from `src/App.tsx` (top bar + sites on the map already work). Split into components so two agents can work in parallel (map vs. panels/card/compare).
- Order: map with sites → ranking list with weights → site card with economics → catchments and context → compare tray → network and tour toggles → offline fallback → EN/DE → deploy.

Accept when:
- [ ] With mock data: moving a weight slider re-ranks live; a knock-out site is greyed; the card shows why bars, strengths/weaknesses, economics incl. 5-year totals and "what it would take".
- [ ] Switching `web/public/data/` to real files needs no code change.
- [ ] Works with Wi-Fi off (fallback basemap, `npm run preview`) and at a Vercel URL.
- [ ] `npm run build` passes (no TypeScript errors).
- [ ] Every string exists in EN and DE; no console errors.
- [ ] `node --test "web/tests/*.test.mjs"` still passes.

---

## H · Humans · now

- Verify every coordinate in `data/raw/candidates.csv` on a map; set `coord_verified` to `true` only then. Banning-Parkplatz has coordinates from ICEM; Wilhelmstraße/Viktoriastraße, Oststraße 65 and the Santa-Monica-Platz garage were geocoded from OSM on 5 Dec 2026, and the Königstraße and Gustav-Heinemann-Straße car parks sit at the middle of their street because the plot is unknown (the `source` column says how each was placed). All six still to be checked.
- Ask the mentors the open questions (see the team brief page) and fill the hand fields: `available`, `planning`, `funding`, `synergy`, `manoeuvre`, `rent_m2`, knock-outs.
- Draw `data/raw/mitte.geojson` if OSM has no Hamm-Mitte polygon, and `data/raw/model_quarters.geojson` (Hammer Westen, southern city centre) from the Masterplan maps.
- `data/raw/points.csv` holds 11 logistics sites (carrier depots DPD and DHL, MultiHub Westfalen, ports, terminals, warehouses; 5 Dec 2026), each placed on an OSM object named in `osm`. Check each position on a map and set `coord_verified` to `true` only then; add a depot when a carrier names one.
- **Traffic layer (Verkehrsbericht 2018), on the machine with the cache:** `python pipeline/01_fetch.py --only boundary,drive,junctions`, then `python pipeline/traffic.py`. For each row it reports as needing `where`, pick the ends from the printed cross streets and the report map page in `hint` (`between:<street A>|<street B>`, or `at:<cross street>`), then `python pipeline/traffic.py --force`. Regenerate `web/public/data/` (`make_mock.py` now, `05_export.py` later) and run `validate_contract.py`. Then compare every drawn section and bottleneck on the map with the report's maps (pp. 39–46) and set `verified` to `true` only for those that match; rerun.
- **Nature layer (protected areas + city forest), on the machine with the cache:** `python pipeline/nature.py --selfcheck`, then `python pipeline/01_fetch.py --only boundary,protected,stadtwald,mobilfunk` (mobilfunk may print that the city's server did not answer: fine), then `python pipeline/nature.py`. Read its summary: the NSG names should match the reserves you know in Hamm, and every "check:" line (a city forest parcel whose `schutz` names NSG/LSG/FFH but no OSM area of that class covers it) needs a look on the map. Then `python pipeline/nature.py --sites`, `python pipeline/make_mock.py`, `python pipeline/validate_contract.py`, `node --test "web/tests/*.test.mjs"`, `npm run build`, and a browser check of the "Natur & Wald" toggle (switch it on and off, hover a forest parcel and a reserve, tap one on a narrow window, check the heat map greys out the hexes inside them). Commit `data/raw/nature.geojson` and the regenerated `web/public/data/`. If `01_fetch` saved `mobilfunk.geojson`, paste its printed field summary to the team before anyone draws it.
- Slides and pitch (see `docs/08_demo.md`).

---

## Kick-off prompts for the agents

Moved from the README on 6 Dec 2026. Paste one per agent session (each in its own branch or folder):

**A1 · data fetch**
> You are agent A1 on this repo. Read AGENTS.md, docs/05_pipeline.md (section 01_fetch) and docs/07_tasks.md (A1). Implement pipeline/01_fetch.py so it caches everything listed there in data/cache/. It is the only step allowed to use the network. Stop when the A1 acceptance checklist passes and report the summary it prints.

**A2 · demand and catchments**
> You are agent A2. Read AGENTS.md, docs/02_data_contract.md, docs/05_pipeline.md (02_demand and the catchment part of 03_access) and docs/07_tasks.md (A2). Implement pipeline/02_demand.py and the catchment functions in pipeline/03_access.py using only data/cache/. Do not change the contract. Stop when the A2 checklist passes.

**A3 · feeder, network, tour, export**
> You are agent A3. Read AGENTS.md, docs/02_data_contract.md, docs/05_pipeline.md (03_access, 05_export) and docs/07_tasks.md (A3). Implement them using only data/cache/. 05_export.py must write every file in web/public/data/ and pass pipeline/validate_contract.py. Do not change the contract.

**A4 · web app**
> You are agent A4. Read AGENTS.md, docs/06_webapp.md, docs/03_scoring.md, docs/04_economics.md, docs/02_data_contract.md and docs/08_demo.md. Build the Vite + React + TypeScript app in web/ (Tailwind + shadcn/ui, react-map-gl/maplibre), starting from web/src/App.tsx, against the data in web/public/data/. Use web/src/lib/scoring.js and web/src/lib/model.js unchanged. Work in the order given in docs/07_tasks.md (A4) and stop for review after the map + ranking list + site card work end to end.
