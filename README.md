<div align="center">

<img src="web/public/favicon.svg" alt="" width="96" height="96">

<h1>HubRadar</h1>

<p><strong>Where shared parcel hubs belong in Hamm, and what it takes for them to pay off.</strong></p>

<p>A map that scores every part of the city as a site for a shared micro-hub, explains each rank,<br>
and prices the hub per parcel. 3rd place overall at the Mach mal! Hamm Makeathon 2026,<br>
and the only prize-winning team from Challenge 1, "Find the Hub".</p>

[![Mach mal! Hamm Makeathon 2026: 3rd place overall](https://img.shields.io/badge/Mach%20mal!%20Hamm%202026-3rd%20place%20overall-e9a23b)](#the-makeathon) [![Live app](https://img.shields.io/badge/live%20app-hubradar.vercel.app-2d3d6d)](https://hubradar.vercel.app) [![React 19 and TypeScript](https://img.shields.io/badge/React%2019-TypeScript-3178C6?logo=typescript&logoColor=white)](web/package.json) [![MapLibre GL](https://img.shields.io/badge/map-MapLibre%20GL-396CB2?logo=maplibre&logoColor=white)](web/src/App.tsx) [![Python pipeline](https://img.shields.io/badge/pipeline-Python%203.11%2B-3776AB?logo=python&logoColor=white)](pipeline/) [![Data: OpenStreetMap and Zensus 2022](https://img.shields.io/badge/data-OpenStreetMap%20%C2%B7%20Zensus%202022-555555)](#data) [![License: MIT](https://img.shields.io/badge/license-MIT-1b2531)](LICENSE)

<p>
  <a href="https://hubradar.vercel.app"><strong>Open the app</strong></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#how-it-works">How it works</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#what-the-numbers-say">What the numbers say</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#run-it">Run it</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#docs">Docs</a>
</p>

[**Kshitij Parashar**](https://github.com/xitij27) · [**Preyash Jain**](https://github.com/Preyashjain) · **Pham Thien Nguyen** · [**Melissa Özgül**](https://github.com/hidayetmelissaozgul-eng) · **Helios Stasa** · **Atila Tragaj**

<a href="https://hubradar.vercel.app">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/hero-still.jpg">
  <img src="assets/readme/hero.svg" alt="HubRadar on Hamm. A heat map of hexagons, shaded from green to red by hub potential, ranks the five best areas for a shared parcel hub, led by Theodor-Heuss-Platz with 71 points. A hub is placed on the #1 area three times. Each time, the hexagons it reaches turn green because their parcels no longer count, and the ranking moves on: Hafenstraße, then a hex east of the centre. After three hubs, only three areas are left with enough parcels for a hub." width="100%">
</picture>
</a>

<sub>The live app in English, recorded with its own clicks (<a href="assets/readme/make_hero.mjs">script</a>): balanced weighting, data of 5 Dec 2026. The interface opens in German.</sub>

</div>

<br>

## The problem

Hamm's city centre carries more traffic than its streets were built for, and parcel vans add to it every day.

<table>
  <tr>
    <td align="center" width="25%" valign="top"><h3>30,000+</h3><sub>truck trips a day in Hamm, motorways excluded<br>(Masterplan Mobilität 2024, p. 43)</sub></td>
    <td align="center" width="25%" valign="top"><h3>59 %</h3><sub>of the traffic on the city-centre axes only passes through<br>(Verkehrsbericht 2018, p. 71)</sub></td>
    <td align="center" width="25%" valign="top"><h3>5,200</h3><sub>parcels a day in Hamm-Mitte: 4,000 counted in 2018 (ICEM), grown ×1.30 to 2025 (BPEX)</sub></td>
    <td align="center" width="25%" valign="top"><h3>2018</h3><sub>the ICEM study proposed shared hubs with cargo bikes. It left open where exactly, and who pays</sub></td>
  </tr>
</table>

A shared micro-hub lets several parcel carriers hand over to cargo bikes at the edge of the centre. The challenge brief warns that a site that fits on the map is not yet one that pays. HubRadar answers both questions in one view: where a hub fits, and what it would take to break even there.

## How it works

1. **Rule out.** An area is dropped when it has no plot that fits a hub within 300 m (a car park or brownfield lot of at least 600 m², or a parking garage), when it lies in a nature reserve, a Natura 2000 site or the city's forest, or when its catchment runs off the edge of the data.
2. **Score.** Every remaining hexagon of the city grid (H3 level 10, about 1.5 ha; 4,321 in the study area) is scored as if it were a hub site: 17 criteria in four dimensions, from parcels within 2 km and van parking pressure to distance from the city's truck routes and rent. Four sliders set whose priorities count. The list shows the five best areas, a hub's reach apart.
3. **Price it.** Opening an area gives its cost per parcel, per year and over five years, the cargo bikes and riders it needs, the van rounds it replaces and the CO₂ it avoids. It also shows what would close the gap: more parcels per bike, more carriers in the hub, or slower vans in the centre.

**Placing a hub** moves the list on. Demand that a placed hub already reaches does not count again, so the next #1 is where a second hub adds the most.

## Every rank explains itself

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/readme/site-why.png" alt="The entry for Area Theodor-Heuss-Platz: 71 of 100 points, rank 1 of 5. Points per dimension: demand 31.9 of 35, feeder access 14.4 of 25, cost 16.3 of 25, city fit 8.9 of 15. Strengths: 4,136 parcels a day within 2 km, rent €8.50 per m², parking pressure 89 %. Weakness: 6.1 km straight-line to the nearest motorway exit. Requirements: space and reach met, four still to check.">
      <br><sub><b>Why #1 ranks first.</b> Points per dimension, the three biggest strengths and weaknesses, and the six requirements, each met (✓) or still to check on site (?).</sub>
    </td>
    <td width="50%" valign="top">
      <img src="assets/readme/site-economics.png" alt="Economics of the same area with all carriers in the hub: €111,220 extra cost a year, €556,102 over five years, €0.32 extra per bike parcel, 11 cargo bikes, 10.3 riders, 6.9 van rounds replaced a day, 799 kg CO₂ avoided a year. What it would take: 168 parcels per bike per day, or vans 27 % slower in the centre. A curve of cost per parcel against parcels per bike crosses zero at 168. The hub pays its way in 1 % of 1,000 random draws.">
      <br><sub><b>What it would take.</b> Shared by all carriers, the hub costs €0.32 extra per bike parcel. It breaks even at 168 parcels per bike a day, or if vans are 27 % slower in the centre.</sub>
    </td>
  </tr>
</table>

Every figure in the app traces back to the data, the scoring, the cost model or a constant with a source. Anything assumed or unchecked is labelled in the interface.

## What the numbers say

A micro-hub earns nothing by itself. It only pays when the vans and drivers it replaces cost more than the riders, bikes and rent it adds. So HubRadar shows **conditions for viability, not a promise of profit**. For the top-ranked area, Theodor-Heuss-Platz:

| Who uses the hub | Extra cost per bike parcel | Break-even needs |
|---|---|---|
| DPD alone | +€0.71 | 399 parcels per bike a day, or vans 45 % slower |
| All carriers | **+€0.32** | 168 parcels per bike a day, or vans 27 % slower |

<sub>Live app, 5 Dec 2026 data, IML 2022 assumptions: 120 parcels per bike, 180 per van round, 30 % of parcels fit a bike, 280 delivery days. The Herne pilot reports 100–120 parcels per bike (Fraunhofer IML 2022, p. 16).</sub>

- **One carrier alone is far from break-even.** It would need 399 parcels per bike a day, over three times what the Herne pilot reports. Shared by all carriers, the cost per parcel more than halves.
- **Location decides how busy the bikes are.** That is why demand within 2 km carries the most weight.
- **The city holds the other lever.** If vans lose time in a calmed centre, the hub pays sooner.

## Data

| Source | What it gives |
|---|---|
| Zensus 2022 (Destatis), residents on a 100 m grid | parcel demand, neighbours of a site |
| OpenStreetMap contributors (ODbL) | businesses, pedestrian zones, bike routes, motorway exits, plots, nature reserves |
| ICEM study 2018 · BPEX KEP-Studie 2026 · KE-CONSULT 2017 | parcels a day in Hamm-Mitte, growth since 2017, the B2C/B2B/C2C mix |
| Stadt Hamm, LKW-Routenplan 2013 | truck routes and restrictions, digitised from the city's PDF |
| Stadt Hamm, Verkehrsbericht 2018 | traffic counts, used for van parking pressure |
| Stadt Hamm, Wald der Stadt Hamm (open data, dl-de/by-2-0) | the city's forest, ruled out |
| IHK zu Dortmund, Gewerbemietpreisspiegel 2025 | rent per m² by zone |
| Fraunhofer IML, micro-depot concept Herne 2022 · IHK handbook 2019 · ICEM 2018 | the cost model's rates, delivery days and CO₂ method |

The app's **Data sources** dialog lists each source next to the criteria it feeds.

## Architecture

```mermaid
flowchart LR
  src["OpenStreetMap, Zensus 2022,<br>city PDFs and open data"] --> fetch["pipeline/01_fetch.py<br>the only network step"]
  fetch --> cache["data/cache/"]
  cache --> steps["02_demand → 03_access<br>→ 05_export"]
  steps --> contract["web/public/data/*.json<br>the data contract"]
  contract --> app["React app in the browser<br>scoring · suitability · cost model"]
```

- **No backend.** The Python pipeline writes three static files, checked against JSON Schemas ([data contract](docs/02_data_contract.md)). Scoring and economics run live in the browser, so a slider re-ranks the map at once.
- **Tested core.** Ranking ([`scoring.js`](web/src/lib/scoring.js)), the hex heat map ([`suitability.js`](web/src/lib/suitability.js)) and the cost model ([`model.js`](web/src/lib/model.js)) are plain JavaScript with `node --test` suites. The model tests reproduce the reference results in [`docs/04_economics.md`](docs/04_economics.md).
- **Works offline.** `npm run build` gives a static site with a fallback basemap, for a projector laptop without Wi-Fi.
- **Bilingual.** German and English throughout, numbers formatted per language.

Stack: Vite, React 19, TypeScript, Tailwind CSS, shadcn/ui, react-map-gl with MapLibre GL; Python with OSMnx, GeoPandas and H3 for the pipeline.

## Run it

The data in `web/public/data/` is committed, so the app runs without the pipeline.

```bash
cd web
npm install
npm run dev                              # http://localhost:5173
npm run build && npm run preview         # the offline build in web/dist/
```

The live app deploys to Vercel with `web` as the root directory. In VS Code, the same commands are tasks (Terminal → Run Task).

Check the core and the data contract (Node 20+, Python 3.11+):

```bash
node --test "web/tests/*.test.mjs"
pip install -r pipeline/requirements.txt
python pipeline/validate_contract.py
```

To rebuild the data, run the pipeline steps in the order listed in [`AGENTS.md`](AGENTS.md#commands). Only `01_fetch.py` uses the network. `trucks.py` reads the city's truck route PDF from the event material, which is not in this repository; its output, `data/raw/truck_network.geojson`, is committed.

## Limits

- **An area is not a plot.** A hexagon with high potential still needs a concrete site, found on the ground. Plot facts such as availability, conversion cost and planning status are unknown and count as neutral.
- **Distances are straight-line**, not along the street network.
- **Demand is modelled,** from the census and OpenStreetMap and calibrated to ICEM's 2018 count. No carrier shipment data was available.
- **The cost model leaves out** feeder trips, sorting time, parcels too big for a bike, seasonal peaks and discounting. It shows direction, not a forecast.

## The Makeathon

HubRadar was built for **Mach mal! Hamm** on 4–5 December 2026, in Challenge 1, "Find the Hub: Wo gehört die Citylogistik hin?". The jury came from Fraunhofer IML, NRW.BANK, EANG / MultiHub Westfalen, Hochschule Ruhr West and the Friedrich-List-Berufskolleg. The team pitched it in five minutes with a 90-second live demo ([slides](HubRadar_presentation.pptx), in German; [demo path](docs/08_demo.md)) and placed **3rd overall**, the only prize-winning team from Challenge 1.

Next step, from the pitch: load the city's own site ideas, bring the carriers to one table, and start a pilot.

## Docs

[Context and sources](docs/01_context.md) · [Data contract](docs/02_data_contract.md) · [Scoring](docs/03_scoring.md) · [Economics](docs/04_economics.md) · [Pipeline](docs/05_pipeline.md) · [Web app](docs/06_webapp.md) · [Tasks](docs/07_tasks.md) · [Demo](docs/08_demo.md) · [Design system](DESIGN.md) · [Product brief](PRODUCT.md) · [For coding agents](AGENTS.md)

## Licence

The code is under the [MIT licence](LICENSE). It does not cover the data and study figures below, or the photos in the pitch deck.

Map data © OpenStreetMap contributors. The data files derived from it, in `web/public/data/` and `data/raw/`, are available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The basemap is OpenFreeMap with OpenMapTiles. Zensus 2022 © Statistisches Bundesamt (Destatis). City of Hamm open data under dl-de/by-2-0. Study figures from ICEM 2018 (SRH Hamm, KE-CONSULT, Prognos), Masterplan Mobilität Hamm 2024, Verkehrsbericht Hamm 2018, Fraunhofer IML (Herne, 2022), the IHK Mittlerer Niederrhein micro-depot handbook (2019), the IHK zu Dortmund Gewerbemietpreisspiegel 2025 and the BPEX KEP-Studie 2026..
