# 02 · Data contract: the files in `web/public/data/`

The pipeline (A3, `05_export.py`) writes these files. The web app (A4) reads them. JSON Schemas are in `docs/schemas/`; `python pipeline/validate_contract.py` checks all files.

General rules:

- WGS84, `[lon, lat]`, 6 decimals. UTF-8. No `NaN`: use `null` for unknown.
- Demand is **parcels per day, all carriers, all sizes**, already including growth (calibrated so Hamm-Mitte totals 4,000 × 1.30 = 5,200). Bike-suitable share and carrier participation are applied in the browser, not here.
- `null` means unknown. The web app treats unknown metrics as neutral and shows them as "missing".

| File | Content | Written by |
|---|---|---|
| `meta.json` | generation info, calibration, reach sample | 05_export |
| `demand.geojson` | H3 resolution-10 demand hexes | A2 |
| `context.geojson` | map context layers | A1/A2 |

Since v1.8 there is no candidate list: the web app ranks the hexes themselves (the 5 best, a reach radius apart; `web/src/lib/suitability.js` `pickHexes`), and placed hubs move that list on. `sites.geojson`, `catchments.geojson`, `network.json` and `tour.json` are retired.

## meta.json

```json
{
  "version": 1,
  "generated_at": "2026-12-04T18:30:00+01:00",
  "reach_sample": [ { "coordinates": [7.8165, 51.6805], "demand_2km": 4120.5 }, ... ],
  "calibration": { "area": "Hamm-Mitte", "parcels_per_day_2018": 4000, "growth": 1.3, "parcels_per_day": 5200,
                   "split": { "b2c": 0.50, "b2b": 0.45, "c2c": 0.05 } },
  "sources": ["OpenStreetMap contributors (ODbL)", "Zensus 2022 (Destatis)", "ICEM 2018", "Stadt Hamm, LKW-Routenplan (Stand 06/2013)",
              "Stadt Hamm, Verkehrsbericht 2018 (August 2018)", "Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)"]
}
```

`reach_sample` (since v1.8): parcels/day inside the real 2 km bike-network catchment at 30 hexes drawn by demand (seed 7; `pipeline/03_access.py`). The web app fits its straight-line reach radius r* to it (`calibrateRadius`); with fewer than 3 points it uses 2 km. 

## Criteria (formerly `sites.geojson`, retired in v1.8)

The file is gone, but its `ko` and `m` keys are still what `lib/scoring.js` reads: `lib/suitability.js` computes them per hex, with straight-line distances, and plot-specific fields stay `null` (neutral). The definitions below are those of the retired per-site file. Former `properties`:

| Field | Type | Unit / values | Filled by |
|---|---|---|---|
| `id` | string | slug, unique, e.g. `banning` | CSV |
| `name` | string | | CSV |
| `type` | enum | `lot` `building` `garage` `station` `ring` `other` | CSV |
| `status` | enum | `known` `planned` `blocked` `idea` `osm` | CSV / A2 for OSM finds |
| `area_m2` | number \| null | m² usable | CSV |
| `owner` | string \| null | `city`, `private`, `DB`, `unknown` | CSV |
| `source` | string | where the site comes from | CSV |
| `note_en`, `note_de` | string | one or two sentences | CSV |
| `coord_verified` | boolean | true only after a human checked the map | CSV |
| `ko` | object | knock-outs, see below | CSV + A3 |
| `m` | object | metrics, see below | A2, A3, CSV |

`ko` (each `true` = passes, `false` = fails, `null` = to verify):
`space`, `feeder`, `building`, `power`, `reach`, `allowed`. See `03_scoring.md`.

`m` (each `number | null`):

| Key | Meaning | Unit | Direction | Filled by |
|---|---|---|---|---|
| `demand_2km` | parcels/day reachable within 2 km along the bike network | parcels/day | higher better | A2 |
| `people_2km` | residents in that catchment | people | info only | A2 |
| `biz_2km` | business POIs in that catchment | count | info only | A2 |
| `pressure` | share of catchment demand within 300 m of pedestrian or living streets, inside a model-quarter polygon, or within 100 m of a counted street over 3 million vehicles a year (context `traffic` with `kfz` > 8,219) | 0–1 | higher better | A2 |
| `stem_km` | bike-network distance site → demand-weighted centroid of the 2 km catchment | km | lower better | A2 |
| `barriers` | mean number of bridge/tunnel edges on bike routes to the 20 highest-demand hexes | count | lower better | A2 |
| `bike_route_m` | distance to the nearest main bike route (fallback: cycle route relation or cycleway) | m | lower better | A2 |
| `feeder_min` | drive time from the nearest motorway junction | min | lower better | A3 |
| `feeder_sensitive_m` | feeder route metres on residential/living/pedestrian streets or within 100 m of schools/nurseries | m | lower better | A3 |
| `truck_route_m` | drive distance from the nearest signed truck route (Stadt Hamm LKW-Routenplan, 06/2013) to the site, on the feeder network (without `truck_restriction` edges); 0 = on a route | m | lower better | A3 (`pipeline/trucks.py`) |
| `depot_km` | drive distance to the nearest carrier depot or MultiHub point (fallback: motorway junction) | km | info only (not scored since v1.2) | A3 |
| `manoeuvre` | truck can stop and turn on site: 1 yes, 0.5 partly, 0 no | 0–1 | higher better | CSV |
| `rent_m2` | rent per month (0 if the city provides it free) | €/m² | lower better | CSV |
| `conv_eur` | conversion estimate: lot → 302,000; building/garage → 300 × clamp(area, 100, 300), null if area unknown; others → null | € | lower better | export |
| `units` | bike capacity = floor(usable m² / 20), usable = area − 300 for lots, area otherwise, capped at 20 | bikes | higher better | export |
| `funding` | inside the ISEK area or another known programme: 1 yes, 0 no | 0–1 | higher better | CSV |
| `available` | 1 available / public owner, 0.5 unknown, 0 known conflict | 0–1 | higher better | CSV |
| `neighbours_50m` | residents within 50 m of the site | people | lower better | A2 |
| `planning` | 1 permitted / existing use fits, 0.5 unknown, 0 problematic | 0–1 | higher better | CSV |
| `synergy` | +1 each: part of a planned car park; ≤ 300 m from a planned mobility station; ≤ 300 m from a model mobility quarter | 0–3 | higher better | CSV |

Example feature:

```json
{ "type": "Feature",
  "geometry": { "type": "Point", "coordinates": [7.807114, 51.672843] },
  "properties": {
    "id": "banning", "name": "Banning-Parkplatz", "type": "lot", "status": "known",
    "area_m2": 760, "owner": "city", "source": "ICEM 2018 pp. 76-84",
    "note_en": "ICEM pilot site ...", "note_de": "ICEM-Pilotstandort ...",
    "coord_verified": false,
    "ko": { "space": true, "feeder": true, "building": true, "power": null, "reach": true, "allowed": null },
    "m": { "demand_2km": 3120, "people_2km": 28400, "biz_2km": 940, "pressure": 0.41, "stem_km": 1.2,
           "barriers": 1.4, "bike_route_m": 180, "feeder_min": 7.5, "feeder_sensitive_m": 420, "truck_route_m": 0,
           "depot_km": 5.1, "manoeuvre": 1, "rent_m2": 0, "conv_eur": 302000, "units": 20,
           "funding": null, "available": 0.5, "neighbours_50m": 12, "planning": 0.5, "synergy": null } } }
```

(Values in the example are illustrative.)

## demand.geojson

`Polygon` features, one per H3 resolution-10 cell with demand > 0. Properties: `h3` (cell id), `pd_b2c`, `pd_b2b`, `pd_c2c`, `pd_total` (parcels/day), `people`, `biz`.

## context.geojson

Features with properties `layer` and optional `name`. `layer` is one of:
`pedestrian_zone` (Polygon) · `model_quarter` (Polygon, hand-drawn) · `bike_main_route` (LineString) · `truck_route` (LineString/MultiLineString) · `truck_restriction` (Point) · `truck_sign` (Point) · `water` (Polygon/LineString) · `protected` (Polygon/MultiPolygon) · `forest` (Polygon/MultiPolygon) · `streets` (LineString, simplified, for the offline basemap) · `multihub` (Point) · `depot` (Point) · `logistics` (Point, other logistics sites) · `junction` (Point, motorway junctions) · `traffic` (LineString) · `bottleneck` (Point) · `plot` (Polygon, a place a hub could go).

- `protected`: protected areas from OpenStreetMap (`boundary=protected_area`, `leisure=nature_reserve`), classified, clipped to the city boundary + 1 km and simplified by `pipeline/nature.py`; frozen in `data/raw/nature.geojson`, which the export copies in. Extra properties: `id` (`osm:<element>/<id>`), `protect` = `nsg` (Naturschutzgebiet) | `natura2000` (FFH or bird protection area) | `lsg` (Landschaftsschutzgebiet); rules in `docs/05_pipeline.md` (nature.py). `nsg` and `natura2000` knock a hub out, `lsg` does not (`03_scoring.md`, `allowed`). Every `protected` feature has `id` and `protect`.
- `forest`: the city's own forest parcels, Stadt Hamm open data "Wald der Stadt Hamm" (city-owned and planned forest; licence dl-de/by-2-0), from the city's WFS via `01_fetch.py` and `nature.py`, frozen in the same `data/raw/nature.geojson`. Only city-owned forest: private forest is not in it. Extra properties: `id` (`stadtwald:<n>`), `name` (the city's place label, column `flaeche`), `wald_nr` (forest number; one forest can have several parcels), `schutz` (the city's protection note as printed, e.g. `"NSG 26, LSG 53"`, or `null`), `leitziel` (the city's goal, e.g. `"Waldentwicklung"`, `"Aufforstung"`, or `null`), `area_m2` (the city's parcel size). A forest parcel knocks a hub out.

- `truck_route`: the signed truck routes (Beschilderte LKW-Routen) of the Stadt Hamm LKW-Routenplan, Stand 06/2013, digitised onto OSM roads by `pipeline/trucks.py`, merged per road; `name` = road number or street name. Frozen in `data/raw/truck_network.geojson` (with the restrictions), which the export copies in.
- `traffic`: street sections with their daily motor-vehicle volume from Stadt Hamm, *Verkehrsbericht 2018* (August 2018; counts up to 2015, analysis year 2018), typed into `data/raw/traffic_sections.csv` and placed on OSM roads by `pipeline/traffic.py`; frozen in `data/raw/traffic_2018.geojson`, which the export copies in. These are **24-hour volumes, not a congestion measure**. The heat map's `pressure` counts hexes within 100 m of a section with `kfz` over 8,219 (3 million vehicles a year; `docs/03_scoring.md`). Extra properties: `id`, `tier` (`centre` | `corridor`), `kfz` (vehicles/day), `lkw` (truck share 0–1 or `null`), `through` (share of through traffic in the report's city-centre analysis, p. 71, 0–1 or `null` where not measured), `kfz_2030`, `lkw_2030` (the report's 2030 forecast, which assumes the planned roads listed on p. 49, or `null`), `page`, `page_through`, `page_2030` (report pages for the figures, or `null`), `verified` (true only after a human compared the drawn section with the report's maps). `name` is the section label as the report prints it.
- `bottleneck`: places the same report names as overloaded or disruptive, located by a rule in `data/raw/bottlenecks.csv` (never by a typed coordinate). Extra properties: `id`, `issue` (`capacity` | `crossing` | `bridge`), `note_en`, `note_de`, `quote` (the report's German sentence), `page`, `verified`.
- `depot`, `multihub`, `logistics`: logistics sites from the hand-kept `data/raw/points.csv`, read by `pipeline/points.py`: carrier depots (`depot`), MultiHub Westfalen (`multihub`) and other logistics sites such as terminals, ports, warehouses and distribution centres (`logistics`). Positions come from OpenStreetMap and stay `coord_verified: false` until a human has checked them on a map. Extra properties: `id`, `category` = `parcel_depot` | `intermodal_terminal` | `port` | `distribution_centre` | `warehouse` | `logistics_park`, `status` = `operating` | `planned`, `operator` (or `null`), `osm` (`<element>/<id>`, the OSM object the position comes from), `source` (the pages the facts come from, separated by `; `), `note_en`, `note_de`, `coord_verified`. Every `depot`, `multihub` and `logistics` point has them. Info only: no score uses them (`03_scoring.md`); the example tour's van starts at the depot nearest the hub.
- `plot`: places a hub could go, from OpenStreetMap, inside the city boundary (`pipeline/05_export.py`, since v1.10): car parks of at least 600 m² (`amenity=parking`, not street-side strips; ICEM 2018: an open lot needs ≈ 600 m² incl. manoeuvring), parking garages of any size (`parking` = multi-storey, underground or rooftop) and `landuse=brownfield` lots of at least 600 m². Extra properties: `id` (`osm:<element>/<id>`), `land` = `car_park` | `parking_garage` | `brownfield`, `area_m2` (of the OSM polygon), `access` (OSM `access`, e.g. `private`, `customers`, or `null`). OSM knows type and size, not ownership or whether the plot is free. A hex with no plot within 300 m of its centre fails `space` (`03_scoring.md`).
- `rent_zone` (since v1.13): where a hex looks up its rent, from `data/raw/rent_zones.geojson` (`pipeline/rent.py`): six disjoint polygons covering the city. Extra properties: `id` = `innenstadt` | `zentrum` | `rhynern` | `bockum_hoevel` | `heessen` | `aussen`, `name`, `rent_m2` (middle of the IHK range for shop units, €/m² per month, or `null` where the IHK has no figure), `rent_min`, `rent_max` (the range, or `null`), `outline` = `ihk_map` (a disc traced from the IHK's photo, our estimate) | `osm_district` | `rest_of_city`, `source`. Every `rent_zone` has them. `web/src/lib/suitability.js` gives each hex the `rent_m2` of the zone its centre lies in.
- `truck_restriction`: OSM roads a 7.5 t feeder may not use, one point per road section. Extra properties: `kind` = `ban` (hgv=no) | `height` (maxheight < 3.5 m) | `weight` (maxweight < 7.5 t), `value` = the limit in m or t (`null` for `ban`).
- `truck_sign`: the signs printed on the same LKW-Routenplan (06/2013), read by `pipeline/trucks.py` and frozen in `data/raw/truck_network.geojson`: `kind` = `ban` (Verbot für LKW) | `height` (Höhenbeschränkung) | `weight` (Gewichtsbeschränkung), `value` = the printed limit in m or t (`null` for `ban`); both required. The point is where the sign's arrow points, if it has one, else where the plan draws the sign, georeferenced like the routes (about 20 m, see `docs/05_pipeline.md`); not checked on site. Info only: no score uses them.

## Changelog

- v1 (4 Dec 2026, 16:45): initial contract. `meta.json`, `tour.assumptions` and `status: idea` added on top of the version on the team brief page.
- v1.1 (4 Dec 2026, 20:30): LKW-Routenplan. `m.truck_route_m` (feeder criterion); context layer `truck_restriction` with `kind`, `value`; `truck_route` defined as the digitised plan; plan added to `meta.sources`.
- v1.2 (4 Dec 2026, 21:50): `m.depot_km` is info only; the scoring no longer uses it (reason: `03_scoring.md`, Fraunhofer IML Herne 2022 p. 15). Data shape unchanged; mocks and schema unchanged.
- v1.3 (4 Dec 2026, 22:50): Verkehrsbericht 2018. Context layers `traffic` and `bottleneck` with their properties; the report added to `meta.sources`.
- v1.4 (5 Dec 2026, 00:30): nature layer. `protected` gets `id` and `protect` (`nsg` | `natura2000` | `lsg`) and may be a MultiPolygon; new context layer `forest` (Stadt Hamm, Wald der Stadt Hamm) with `id`, `name`, `wald_nr`, `schutz`, `leitziel`, `area_m2`; the dataset added to `meta.sources`. Existing files stay valid; the mocks change once `pipeline/nature.py` has written `data/raw/nature.geojson`.
- v1.5 (5 Dec 2026, 01:00): logistics sites. New context layer `logistics`; `depot`, `multihub` and `logistics` points from `data/raw/points.csv` (`pipeline/points.py`) carry `id`, `category`, `status`, `operator`, `osm`, `source`, `note_en`, `note_de`, `coord_verified`; OpenStreetMap added to `meta.sources` for their positions. Existing files stay valid; the mocks now carry the real points instead of the mock depot and MultiHub.
- v1.6 (5 Dec 2026, 02:00): first real export (`05_export.py`, `mock: false`). Data shape unchanged; schemas unchanged. `pedestrian_zone` there holds OSM pedestrian and living streets buffered by 5 m, the same geometry the site metric `pressure` uses (see `docs/05_pipeline.md`, 05_export).
- v1.7 (5 Dec 2026, 02:30): demand hexes at H3 resolution 10 instead of 9 (smaller hexes on the map, asked for by the team): about 120 m across instead of 320 m, 4,323 hexes instead of 1,282. Shape and schemas unchanged; `pipeline/config.py` `H3_RES` and `web/src/lib/suitability.js` `H3_RES` must agree. Site metrics that count hexes move slightly (`demand_2km` within 4 %, `pressure` up by about 0.06; `barriers` uses the 20 highest-demand hexes, now a smaller area). One hex now averages 1.3 Zensus 100 m cells, below the 2 the hex-size check asks for; the legend says so (`03_scoring.md`, Hex size).
- v1.8 (5 Dec 2026, 03:04): no candidate sites. The ranking is the 5 best hexes, picked in the browser, and placed hubs move it on (user's decision: hubs are chosen from the hexes, not from a list). Retired: `sites.geojson`, `catchments.geojson`, `network.json`, `tour.json` (schemas deleted; `validate_contract.py`, `make_mock.py` and `05_export.py` follow). New: `meta.reach_sample`, the 2 km bike-network demand at 30 sample hexes, so the web app's reach radius stays calibrated without sites.
- v1.9 (5 Dec 2026, 03:25): no mock data. `pipeline/make_mock.py` is deleted and `meta.mock` is gone (the real export is the only data); `reach_sample` is required. `protected` features must carry `id` and `protect`, and `depot` and `multihub` points the same fields as `logistics` points, because the mock shapes that lacked them no longer exist.
- v1.10 (5 Dec 2026, 03:45): plots. New context layer `plot` (car parks ≥ 600 m², parking garages, brownfield lots ≥ 600 m² from OSM) with `id`, `land`, `area_m2`, `access`; a hex without a plot within 300 m now fails `space`, so the ranking only names areas with somewhere to build.
- v1.11 (5 Dec 2026, 05:13): LKW-Routenplan signs. New context layer `truck_sign` with `kind`, `value` (25 signs: 11 bans, 13 height limits, 1 weight limit). `truck_route` is now traced onto OSM through the boxes, signs and arrows printed over it (`docs/05_pipeline.md`, trucks.py); shape unchanged. Existing files stay valid.
- v1.12 (5 Dec 2026, 07:00): traffic counts in `pressure`. A hex within 100 m of a `traffic` section with `kfz` over 8,219 (over 3 million vehicles a year, the volume of a "Hauptverkehrsstraße" in § 47b Nr. 3 BImSchG) now counts as parking pressure, like one near a pedestrian zone (`web/src/lib/suitability.js` `MAJOR_ROAD_KFZ`, `MAJOR_ROAD_BUFFER_M`; why: `docs/03_scoring.md`). Files, shape and schemas unchanged. On the real export the Balanced top 5 stays the same; #1's pressure goes from 83 % to 89 %.
- v1.13 (5 Dec 2026): rent per hex. New context layer `rent_zone` (IHK zu Dortmund, Gewerbemietpreisspiegel 2025, p. 20: asking rents for shop units 2023/24) with `id`, `name`, `rent_m2`, `rent_min`, `rent_max`, `outline`, `source`; the IHK added to `meta.sources`. A hex's `rent_m2` is now the zone's figure instead of `null` (Bockum-Hövel and Heessen stay `null`). On the real export the Balanced top 5 keeps #1 and #2; a Rhynern hex (10.00 €/m²) and a Heessen hex (no figure) leave it.
