# 06 · Web app spec (A4)

Vite + React + TypeScript app in `web/`, styled with Tailwind + shadcn/ui. `src/App.tsx` is the shell; build out from there with components in `src/components/` (e.g. `SiteMap`, `LeftPanel`, `RankingList`, `SiteCard`, `CompareTray`), so two people can work in parallel. Strings in `src/i18n.ts`. Import the provided `src/lib/model.js` and `src/lib/scoring.js` unchanged. Run with `npm run dev` (from `web/`, after `npm install`); `npm run build` writes a static `dist/`.

The app reads the real export in `web/public/data/` (contract v1.9; there is no mock data).

## Libraries

- `react-map-gl/maplibre` + `maplibre-gl` (npm, bundled, so no CDN is needed offline).
- shadcn/ui for chips, sliders, cards, tables, badges, sheet (`npx shadcn@latest add slider toggle-group card table badge sheet tooltip`).
- Basemap: OpenFreeMap `positron` (no API key), repainted at load in PlanZV colours by `src/basemap.ts` (Wohnbaufläche rose, hatched Gewerbe/Bahn, Grünfläche, Wasser). Light only. Our own labels are HTML markers in the UI font, so they also work on the offline style.
- **Offline fallback:** if the style has not loaded within 4 s or errors, switch to a local style object: background colour + `context.geojson` layers `water` and `streets`. Test this with Wi-Fi off. (Done in `src/components/SiteMap.tsx`; the offline style has no glyphs, so text labels are hidden there.)
- Nothing else. No chart library (bars are divs with % widths), no router, no state library, no i18n library.

## Map (`src/components/SiteMap.tsx`, built)

The first version of the whole screen is built (4 Dec 2026). The visual world is a Bebauungsplan sheet; its rules are in `DESIGN.md` at the repo root, read it before changing the look. In short: the basemap is positron repainted in PlanZV colours (`src/basemap.ts`); sites are circle Planzeichen with their rank (size by `demand_2km`, dashed × for a failed knock-out); hovering or focusing a site opens its Nutzungsschablone (rank, points, € per parcel), the selected one stays open (nothing is selected at start; a click on the empty map or on the selected symbol again clears it); layer toggles are a ruled toolbar above the map; legend and title block (with live scale) sit below the map. Network k = 1–3, demand, offline fallback, compare tray, EN/DE and the `setWorkerUrl` fix are in. Light only (office daylight, projector). German display names for the starter candidates live in `src/siteNames.ts` until the contract carries localized names.

**Ideas from Do.move** ([xitij27/domove](https://github.com/xitij27/domove), `dashboard/src/ui/MapView.tsx`), take them if time allows:

- **Heat view toggle:** done as the hex layer "Suitability" (location score per hex, not demand density).
- **Animated tour:** draw the bike route from depot to hub with `line-gradient` + `['step', ['line-progress'], colour, t, transparent]`, animated over ~1.2 s (skip under `prefers-reduced-motion`); the van route stays static and dashed for contrast.
- **Fit to a selection:** "Zoom to" in the card and picking a network k should `fitBounds` the sites involved.
- **Ranked numbers on the map match the list:** the same numbers everywhere so the pitch can say "site 1, site 2".
- **Dotted-underlined figures:** every computed number in the card shows how it was worked out on hover/focus (Do.move's `working.ts`): the formula with this site's own values. Strong for a jury asking "where does this come from?".
- **Halo under coloured lines** (`line-color: surface`, wider) so routes read on both basemaps.

## State (`App.tsx`, React state)

```js
state = {
  lang: 'en' | 'de',                       // localStorage 'hc-lang', default from navigator.language
  weights: { demand, feeder, cost, city }, // sliders; start and reset at PROFILES.bal
  scenario: { part: 'dpd', pb: 120, lam: 0 },        // + EVIDENCE.bench, passed to siteScenario()
  selected: siteId | null,
  compare: [siteId, ...],                  // max 4
  layers: { hexes: 'hex', nature: false, trucks: true, network: 0 /*k*/ },
}
```

On any change: score every hex (`scoreHexes`, i.e. `scoreSites` per hex), recolour the map, and take the 5 best hexes a reach radius r* apart (`pickHexes`) as the ranked list, counting only hexes where a new shared hub would fill the smallest hub, 4 cargo bikes or 1,600 parcels a day within reach, whatever the participation (`plan.ts` `fillsSmallestHub`; fewer when fewer pass, with a note why, and none once the network is complete, with the bikes the best area left would fill; `03_scoring.md`, When to stop); re-render list, card, compare (`plan.ts` `usePicks`). Placed hubs lower the demand around them, so the list moves on. Since contract v1.8 there is no candidate list (user's decision, 5 Dec 2026).

## Layout

Desktop (≥ 1024 px): top bar · left panel 360 px · map · right card 400 px (only while a site is selected; otherwise the map takes the width) · compare tray at the bottom when ≥ 2 sites are pinned.
Below 1024 px: map 55 vh on top, panels below, card as a bottom sheet.

**Top bar:** "HubRadar", "How scores work" button, data date from `meta.generated_at`, EN | DE switch. The button opens a dialog (`components/ScoringFormula.tsx`, shadcn `dialog`): the score formula typeset with sub- and superscripts and a key to its symbols and, beside it, the formula worked through for the current #1 area (parcel demand, where more is better, and distance to the motorway exit, where less is better, with x_min and x_max over the scored hexes, then the sum to its score), the 7 criteria a hex is measured on (direction, what is measured, maximum points under the current weights), one line for the 10 plot criteria every hex gets half points for, then exclusion, ranking and that cost per parcel is not in the score; all numbers come from `lib/scoring.js`, `lib/suitability.js` and the weight sliders.

**Left panel:**

1. Weighting: four dimension sliders (0–100, shown as normalised %), starting at Balanced (`PROFILES.bal`); a Reset button returns to it. No profile buttons and no robust badge (user's decision, 5 Dec 2026).
2. Scenario: figures from IML 2022 (`EVIDENCE.bench`), named under the chips; no "Numbers from" toggle (Hamm 2018 removed, user's decision, 5 Dec 2026). "Who uses the hub" chips (DPD alone 19% / 2 carriers 40% / 4 carriers 75% / All 100%), sliders for parcels per bike (40–250) and van slowdown in the centre (0–50%).
3. Ranked list: rank, name, score bar, € per parcel (from `run(siteScenario(...))`), badges: Excluded (grey), {n} to verify, Verify location (`coord_verified: false`).

**Map layers (`<Source>`/`<Layer>` from react-map-gl):**

| Layer | Style |
|---|---|
| sites | circles, radius 7–14 by `demand_2km`; colour by score on a sequential blue ramp; grey if knock-out fails; dashed outline if "verify"; label = name |
| shading (segmented: off · Hexagons · Heatmap; default Hexagons) | Hexagons and Heatmap show the same hub potential: every hex scored by `scoreSites()` under the current weighting (`lib/suitability.js`, see `03_scoring.md`), continuous green → yellow → red from weakest to strongest; hexes whose catchment runs off the data are not scored. Heatmap draws it as a smoothed raster (`scoreSurface()`), fading out at the edge of the data; knocked-out hexes are cut out of it and stay faint, as in Hexagons. With Hub network k on, parcels the k hubs already reach do not count, so the map shows where one more hub adds the most. Hover or tap a hex for its points, percentile, two strengths and two weaknesses (and "Click for every criterion and the economics"). A click on any hex opens it in the site card, the same entry a ranked site gets (rank "–"; it can be pinned and compared); the open hex is outlined in 3 px ink on a paper casing; the legend names what separates red from green, explains the hex size and, in its explainer, says what counts as parking pressure (pedestrian and living streets within 300 m, counted streets over 3 million vehicles a year within 100 m). Demand and Residents views (hidden from the toolbar since 5 Dec 2026; their data still feeds the scoring and catchments, and the drawing code is kept): Demand colours hexes by `pd_total`, Residents by `people`. Both use five classes that each hold a fifth of the total, not a fifth of the hexes (`lib/shares.js`: half of Hamm's residents live in 12% of the populated hexes, so equal-count classes coloured farmsteads and lumped the centre together) |
| nature (own toggle "Natur & Wald", shown only when the data has it) | `pipeline/nature.py`: nature reserves and Natura 2000 sites from OSM (green dashed boundary over a 0.12 fill; knock-out), landscape protection areas (green dotted boundary, no fill; "check"), the city's own forest from Stadt Hamm open data (green solid edge over a 0.28 fill; knock-out). Hover or tap an area: its class or forest number, name, size, the city's protection note and goal, what it means for a hub, the source. Legend caption names the laws (§§ 23, 26, 34 BNatSchG, § 9 BWaldG) and the sources. Starts off; the suitability hexes already grey out what it excludes (`lib/nature.js` `excludes()`). Mobile coverage is not drawn: see `03_scoring.md`. |
| plots (always, from zoom 13) | context `plot`: car parks ≥ 600 m², parking garages, brownfields, as dashed ink outlines; a hex with none within 300 m is excluded (`space`). Hover (tap on touch) names the plot: type, OSM name, m², access, OSM id, and that OSM cannot say whether it is free; it wins over nature areas and hexes, truck dots and traffic bands win over it |
| trucks (own toggle "LKW-Routenplan") | signed truck routes of the city's LKW-Routenplan 2013 (solid orange-red, as on the city's plan); from zoom 13 the plan's own signs (compact until zoom 15) (`truck_sign`: LKW ban, height or weight limit, drawn as on the plan, hover or focus for the source and how the position was traced; `web/src/components/TruckSigns.tsx`); OSM truck restrictions from zoom 13 (cost-red dot: ban; ring: height or weight limit). Hover or tap a dot: what it is, that the feeder route counts it as closed, its OSM tag, and the limits of the data (not checked against the signs; the dot is the middle of the section; what is not counted as closed, from `pipeline/trucks.py`). From `data/raw/truck_network.geojson`; starts on. |
| logistics (always on, no toggle; shown only when the data has it) | logistics sites from `data/raw/points.csv` (`pipeline/points.py`, contract v1.5): carrier depots as filled ink squares (a feeder to a micro-hub starts there), the MultiHub Westfalen and every other terminal, port, warehouse, distribution centre or logistics park as a square in a square; ink only (context, not a score). Below zoom 13 only depots and the MultiHub are named, because the rest sit close together in the Inlogparc, the port and Uentrop. Hover or focus a symbol: name, type and status, operator, note (EN/DE), sources, the OSM object the position comes from, and "Position not checked" until a human has checked it. `web/src/components/LogisticsLayer.tsx`. |
| new hubs (button "Hub setzen" in the toolbar, or "+" on a rank in the list) | While the button is pressed, a click on the map sets a new hub there (crosshair cursor; the button turns rose; a hint says so). Faster for the ranked areas: on a device that can hover, hovering (or keyboard focus on) the rank circle in the ranking list inks it and turns the rank into "+" (200 ms, none with reduced motion); a click sets the hub at that hex's centre (`RankMark` `addable`), while a click elsewhere in the row still opens the site. A touch screen cannot hover, so there the circle stays a number and a tap opens the site. The map markers keep opening the site. Each hub is a dashed site circle `+n` (proposed, not a plot; since 5 Dec 2026 it no longer shows the parcels/day it adds, which still feed its economics) with a name tag, and its reach as a dashed circle of the hex map's calibrated straight-line radius r\*. The tag has a × that removes the hub (the legend, which starts folded, has one too). `added` = parcels/day within r\* that neither the hub network k nor an earlier new hub reaches; those parcels then count as reached, so the heat map shows where one more hub would add the most (`hexSites(…, placed)` in `lib/suitability.js`, tested; IML Herne 2022 p. 20). The legend lists each hub: bike parcels (`model.js` `run()` with D = added, current scenario), extra cost or saving per year in cost red / saving blue, a remove button; then the share of all parcels the network and new hubs reach, and "remove all". Not ranked with the candidates: a hex's metrics are straight-line proxies (e.g. km to a junction, not feeder minutes), so they are not comparable with a site's. |
| traffic | Not drawn (removed 5 Dec 2026). The Verkehrsbericht 2018 sections (context `traffic`, from `pipeline/traffic.py`) still feed the score: over 3 million vehicles a year count as parking pressure within 100 m (`MAJOR_ROAD_KFZ`, `MAJOR_ROAD_BUFFER_M` in `lib/suitability.js`). |
| network (toggle k = 1–3) | chosen sites enlarged with a ring; caption "covers X% of bike-suitable parcels" |

Click a site → select; click it again (map or ranking) or use the × in the site entry → deselect. Nothing is selected on load, so the first view is the whole area with the heat map. Hover → tooltip with name, rank, score. Recolour by changing the layer `paint` expression or feature state; keep the sites `<Source>` data stable on slider moves.

## Site card ("Steckbrief")

1. Name ("Area <nearest named major street>" not already used by a higher-ranked area or, for a hex opened from the map, by the list; else the hex's coordinates), type "hex area"; badges (verify location, to verify). Distances read as straight-line km (`formatHexCriterion`), and `feeder_min` is named "Distance to motorway exit", since for a hex it is not a drive time (`hexCriterionLabel`); a note says the hex is an area, not a plot. Below the knock-outs: the plots within 300 m (type, OSM name, m², distance; `plotsNear`), with the note that OSM does not know whether a plot is free.
2. Score (big) and rank; "why" bars per criterion grouped by dimension: points vs max (missing values marked).
3. Strengths (top 3) and weaknesses (top 3) as plain sentences using criterion labels and values.
4. Requirements checklist (the knock-outs) with ✓ / ✗ / ? per `KO_LABELS`.
5. Economics for this site (`run(siteScenario(site, state.scenario))`): € per parcel (big, red if extra cost, blue if saving), per year, over 5 years, bike parcels/day, bikes and riders, van rounds replaced, kg CO₂e per year and over 5 years (IML method), and "What it would take" (`whatItTakes`). Optional: chance of break-even from `monteCarlo`, labelled "assumption ranges".
6. Note (EN/DE) and source. Buttons: "Pin to compare", "Zoom to".

## Compare tray

Table for up to 4 pinned sites: score, the four dimension sub-scores, € per parcel, 5-year net, CO₂ over 5 years, strengths and weaknesses. This table is what goes on the "top 3–4 sites" slide.

## i18n

`src/i18n.ts` exports `STRINGS = { en: {...}, de: {...} }` and `t(lang, key)` (typed: a key missing in DE is a compile error). Criterion, dimension and knock-out labels come from `scoring.js`. The UI never says "knock-out": the checklist is "Requirements" / "Anforderungen", and a site or area that fails one is "excluded" / "ausgeschlossen". Numbers: `Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB')`; currency EUR. Every visible string must exist in both languages.

## Quality bar

- Works at 1280 px (laptop on the projector) and 390 px (phone).
- 44 px touch targets, visible keyboard focus, `aria-live` on the score in the card.
- No console errors. Loads in < 2 s from local files.
- Deploy: Vercel project with root directory `web` (framework preset Vite, output `dist`), or `npm run build` and drag `web/dist/` into Vercel. For the offline demo: `npm run build && npm run preview` on the laptop; keep a zipped `dist/` for the pitch.
