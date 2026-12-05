# 05 · Python pipeline

Python 3.11+, `pip install -r pipeline/requirements.txt`. Constants and paths live in `pipeline/config.py`. Each step reads `data/cache/` and writes `data/cache/`; only `05_export.py` writes `web/public/data/`. Steps are idempotent: if an output exists, skip unless `--force`.

Metric work in EPSG:25832, export in EPSG:4326. Seed 7.

## 01_fetch.py (A1) · the only network step

```python
import osmnx as ox
ox.settings.use_cache = True
ox.settings.timeout = 300
ox.settings.useful_tags_way += ["maxheight", "maxweight", "hgv", "cycleway", "bicycle"]   # set BEFORE downloading graphs
boundary = ox.geocode_to_gdf("Hamm, Germany")                                   # city polygon
area = boundary.to_crs(25832).buffer(5000).to_crs(4326).iloc[0]                # +5 km so motorway junctions are inside
G_bike  = ox.graph_from_polygon(area, network_type="bike")
G_drive = ox.graph_from_polygon(area, network_type="drive")
G_drive = ox.routing.add_edge_speeds(G_drive); G_drive = ox.routing.add_edge_travel_times(G_drive)
```

Features with `ox.features_from_polygon(area, tags=...)`:

| Output (data/cache/) | Tags |
|---|---|
| `pois.parquet` | `shop=True`, `office=True`, `amenity` in (doctors, pharmacy, dentist, clinic, restaurant, cafe, bank), `healthcare=True` |
| `parking.parquet` | `amenity=parking` (incl. multi-storey) |
| `brownfield.parquet` | `landuse` in (brownfield, railway, industrial) |
| `pedestrian.parquet` | `highway` in (pedestrian, living_street), `area:highway=pedestrian` |
| `water.parquet` | `natural=water`, `waterway` in (canal, river) |
| `protected.parquet` | `boundary=protected_area`, `leisure=nature_reserve` (polygons, with the tags `nature.py` classifies by) |
| `rail.parquet` | `railway=rail` |
| `junctions.parquet` | `highway=motorway_junction` (nodes) |
| `schools.parquet` | `amenity` in (school, kindergarten) |
| `bike_routes.parquet` | `route=bicycle` relations (fallback for the 11 main bike routes) |
| `districts.parquet` | step `districts`: the Stadtbezirke Rhynern, Bockum-Hövel and Heessen (`config.RENT_DISTRICTS`, Nominatim), for `rent.py` |
| `boundary.parquet`, `mitte.parquet` | city boundary; Hamm-Mitte district (try `ox.geocode_to_gdf("Hamm-Mitte, Hamm, Germany")`; fallback: hand-drawn `data/raw/mitte.geojson`) |

Graphs: `bike.graphml`, `drive.graphml` (`ox.save_graphml`).

**Zensus 2022 grid:** download the 100 m population grid CSV from zensus2022.de (Ergebnisse → Gitterzellen). Cell centroids are in EPSG:3035; check the header (expected something like `GITTER_ID_100m; x_mp_100m; y_mp_100m; Einwohner`, semicolon-separated; values may be `-` for suppressed cells → treat as 0). Filter to the buffered Hamm bbox **while reading in chunks** (the national file is large) and save `zensus_hamm.parquet` (point geometry, `people`). Sanity: Hamm has ≈ 180,000 residents.
Downloaded 5 Dec 2026 (git-ignored): `data/raw/zensus2022/Zensus2022_Bevoelkerungszahl.zip` (18.5 MB), linked from zensus2022.de → Ergebnisse → Gitterzellen as `https://www.destatis.de/static/DE/zensus/gitterdaten/Zensus2022_Bevoelkerungszahl.zip`. Read `Zensus2022_Bevoelkerungszahl_100m-Gitter.csv` (153 MB) straight from the zip. Checked: header `GITTER_ID_100m;x_mp_100m;y_mp_100m;Einwohner`, centroids in EPSG:3035, no `-` values in the Hamm bbox, 5,062 cells and 178,788 residents inside `boundary.parquet`.
Boundary check (5 Dec 2026): the OSM boundary matches the official one from Geobasis NRW (`https://www.wfs.nrw.de/geobasis/wfs_nw_dvg`, type `dvg:nw_dvg1_gem`, `KN` 05915000, as of 12 Nov 2025): 226.33 vs 226.30 km², 15 ha only in OSM and 12 ha only in the official one, outlines at most 68 m apart. Inside the official boundary the grid holds 178,794 residents; the official Zensus 2022 count for Hamm is 179,070 (`Regionaltabelle_Bevoelkerung.xlsx` on the same Zensus page, ARS 059150000000). The 276 missing (0.15%) are unexplained; the smallest cell in Hamm holds 3 residents, so cells with fewer may be left out of the grid (not checked).

As built (5 Dec 2026): `01_fetch.py` downloads the zip to `config.ZENSUS_ZIP` (the path above) if it is absent, or takes `--zensus <path>`. All cached layers are WGS84 and clipped to the study area; OSM layers keep OSMnx's id columns `element` and `id` (`nature.py` reads them). POIs are stored as one representative point each. OSMnx 2.x does not build route relations, so `bike_routes` comes straight from Overpass: relation member lists plus only the member ways inside the study-area bbox (a relation-level `out geom` timed out). Overpass servers come from `config.OVERPASS_URLS` and rotate on failure; the main server was at capacity on 5 Dec, so start on the mirror with `--overpass <url>`. Two extra cache files: `study_area.parquet` (city + 5 km, for later steps) and `fetch_checks.json` (per junction: motorway, `to_city` = a drive path leads into the city network, the direction `feeder_min` needs). For `feeder_min`, use junctions with an exit number (`ref`); rest areas have none and are not exits. The script exits 1 if an A1 acceptance check fails.

Overpass can rate-limit: keep `use_cache = True`, retry with back-off, never loop requests.

**City open data (WFS on the city's QGIS server, `config.HAMM_WFS`):**

| Output (data/cache/) | Dataset (hamm.opendata.ruhr, licence dl-de/by-2-0) | Notes |
|---|---|---|
| `stadtwald.geojson` | "Wald der Stadt Hamm": city-owned and planned forest; project `od_natur_umwelt.qgs`, WFS type `Stadtwald` | GeoJSON in WGS84; 154 parcels, 506 ha on 4 Dec 2026. The portal's link names a layer `wald`; the WFS type is `Stadtwald`. |
| `mobilfunk.geojson` | "Mobilfunkabdeckung 4G und 5G in der Stadt Hamm"; project `od_digitale_infrastruktur.qgs` | Best effort: the project answered 504 Gateway Time-out on 4 Dec 2026 (WMS and WFS). The step looks for a WFS type like `mobil*`, saves it and prints its fields and values; if the server fails it prints why and goes on. No later step reads it. |

Implemented (5 Dec 2026): every step above plus `stadtwald` and `mobilfunk`. `--only` takes a comma list of steps (`boundary, mitte, bike, drive, pois, parking, brownfield, pedestrian, water, protected, rail, junctions, schools, bike_routes, zensus, stadtwald, mobilfunk`; default all but `mobilfunk`, which runs only on request because its server answered 504 on 4 and 5 Dec and no later step reads it), and `--force` then redoes only those. Settings beyond the snippet above: `ox.settings.cache_folder = data/cache/osmnx` (keeps the HTTP cache out of the repo root), `"railway"` in `useful_tags_node` (level crossings, used by traffic.py), and `ox.settings.requests_timeout` (OSMnx 2.x's name for `timeout`).

## trucks.py (A1 → A3) · run after 01_fetch

Implemented: `python pipeline/trucks.py [--force]` (needs `pymupdf` and the event material folder `materials/`, which is not in git). It traces the red routes ("Beschilderte LKW-Routen") of the Stadt Hamm **LKW-Routenplan (Stand 06/2013)**, `config.LKW_PLAN_PDF`, onto OSM streets, because OSM has no signed truck network for Hamm (no `hgv=designated`). The sheet's map is a raster stored at about 300 dpi; its text layer holds the junction labels, the road-number boxes and the sign values.

1. Georeference at 100 dpi (8.4 m per pixel). The motorway-junction labels ("18 AS Hamm") are matched to `junctions.parquet` by number for a first affine fit, refined by ICP of the plan's red and yellow road strokes onto OSM main roads. The step asserts a median residual < 25 m (measured: 9.5 m, p90 19.7 m) and an undistorted fit (one scale, no rotation).
2. The red route paths at 300 dpi (2.8 m per pixel) by colour: route red is about (250, 52, 20); the sign rings (250, 3, 3) and the arrows pointing from signs (250, 84, 3) are other colours, so they stay out.
3. Road-number boxes (text layer), sign circles (sign values in the text layer; LKW-ban rings by colour) and green direction arrows are drawn over the routes and hide them. Overlapping ones are merged; through each, the stroke is drawn on between stroke ends on opposite sides, of which one heads along the join, and a stroke ending at such a join is joined to it (a T-junction under a box). Blobs over 320 px are sign clusters beside the routes and are left alone (measured: 31 joins).
4. A drive edge runs along a route where, across the street (perpendicular to it), the nearest red within 22 m is a band at most 26 px wide centred within 22 m of the street. Side streets crossing a route and streets running beside one fail. Edges under 50 m only need red within 4 px and count only as links between route stretches. Gaps inside an edge of up to 45 m, or of any length staying within 70 m of red (the plan is hand-drawn: at Hafenstraße its red bows away from the street), are closed; long stretches are extended to a junction ≤ 45 m away; a stretch ending mid-edge shorter than 120 m from a junction is a side street; a stretch reaching neither end of its edge is a street beside a route.
5. Loose route ends are joined to each other, or else to the nearest route node, along a street path of ≤ 150 m that is no detour and stays within 62 m of red: junctions where a yellow main road is painted across the route, roundabouts (measured: 85 ends joined).

Motorways, service roads, tracks and living streets are never route edges; motorway ramps are when drawn red (AS Hamm). Result (5 Dec 2026): 146 km of routes; of the plan's red (with the hidden parts above), 0.9 % lies over 39 m from a traced line, mostly where the hand-drawn line strays from the street; 0.6 % of the traced lines lie over 22 m from red. Writes `truck_routes.parquet` (stretches of drive edges, index `u, v, key`, columns `from_m`, `to_m`, `at_u`, `at_v`, EPSG:25832) and `data/raw/truck_network.geojson` (the routes and OSM restrictions as context features; committed because the PDF is not). Helpers for 03: `blocked(edges)`, `truck_route_m(G, routes, nodes)` (sources: the nodes a stretch reaches).

Newer plan? The city's dataset "Lkw-Routenplan der Stadt Hamm" on geoportal.ruhr was created 2010 and is only shown in the city's Stadtplan portal, not downloadable; the 06/2013 sheet is the newest published edition (checked 4 Dec 2026).

## traffic.py (A1 → A3) · run after 01_fetch

`python pipeline/traffic.py [--force]` places the figures of Stadt Hamm, **Verkehrsbericht 2018** (August 2018) on OSM. Inputs typed in by hand, with report pages: `data/raw/traffic_sections.csv` (20 street sections: vehicles/day, truck share, through-traffic share, 2030 forecast) and `data/raw/bottlenecks.csv` (5 places the report names as overloaded or disruptive). Reads `drive.graphml`, `junctions.parquet`, `boundary.parquet`; no network.

- The drive graph is cut to the city boundary, because street names repeat in neighbouring towns.
- A section is found from the street name(s) plus the rule in column `where`: `between:A|B` (from the junction with A to the junction with B), `at:A` (`TRAFFIC_SPAN_M` = 400 m centred on the junction with A), `near:junction` (400 m around the point nearest a motorway junction), `part:west|east|north|south` (that half of the street), `whole`. Paths run directed first, so a dual carriageway is drawn once. Sections must be 50 m–5 km.
- A bottleneck is found by its rule: `meet` (where two streets meet), `junction_near` (motorway junction nearest the street), `level_crossing` (node tagged `railway=level_crossing`, nearest `arg2`), `bridge` (one point per bridge on the street).
- Rows with an empty `where` are skipped and the run prints the cross streets along that street, in order, so someone can choose the ends from the report's map page in `hint`. `--cross "Street"` prints the same list on demand; `--selfcheck` tests the rules on a toy graph.
- Writes `data/raw/traffic_2018.geojson` (context layers `traffic`, `bottleneck`; committed like `truck_network.geojson`). Every row stays `verified: false` until a human has compared it with the report's maps (pp. 39–46). Since 5 Dec 2026 the heat map's `pressure` uses the sections over 3 million vehicles a year (`03_scoring.md`, Traffic counts), so placing or moving a section changes scores.

Newer figures, not read by any step yet (5 Dec 2026): `data/raw/traffic_2024_labels.csv` holds the 93 vehicles/day labels of *Masterplan Mobilität Hamm 2024* (raumkom, Abschlussbericht zur Offenlage), Abb. 11 "Verkehrsstärken im klassifizierten Straßennetz mit DTV-Werten", p. 28 (`https://www.hamm.de/fileadmin/user_upload/Medienarchiv_neu/Dokumente/Stadtplanungsamt/Verkehr/Masterplan_Mobilitaet_Bericht_2024.pdf`). The figure gives no count year: data "Stadt Hamm", base map © 2023. It labels classified roads only (A, B, L, K) and none of the city-centre streets of the 2018 layer (Westring, Wilhelm-, Allee-, Richard-Wagner-, Goethe-, Neue Bahnhof-, Stern-/Nordstraße). How the file was made: the map is three image strips in the PDF, stacked to 945 × 666 px; `px`, `py` are the label's centre in that image. The image was fitted to OSM roads with a `ref` (north-up, EPSG:25832, 28.04 m/px, pixel (0, 0) at E 404423.8, N 5733382.2; mean misfit 1.9 px), which gives `lon`, `lat` (the label, not the road). `kfz` was read by eye (2 labels under the boundary line are blank); `map_class` is the line colour. `street`, `ref` are the nearest OSM road of that class running parallel to the label, `match_m` metres away (labels sit 100–300 m beside their line); `check` names the rows to look at first. All rows `verified: false` until a human has compared them with the figure.

## nature.py (A1 → A3) · run after 01_fetch

`python pipeline/nature.py [--force]` reads `protected.parquet`, `stadtwald.geojson` and `boundary.parquet` (no network) and writes `data/raw/nature.geojson`: context layers `protected` (with `protect`) and `forest`, clipped to the city boundary + `NATURE_CLIP_M` (1 km), simplified by `NATURE_SIMPLIFY_M` (5 m), slivers under `NATURE_MIN_AREA_M2` dropped. Committed like `truck_network.geojson`.

- **Classification** of an OSM area, first rule that matches (OSM wiki DE:Tag:boundary=protected_area and Key:protect_class, read 4 Dec 2026; for Germany the wiki puts Naturschutzgebiet in class 4, Naturpark and Landschaftsschutzgebiet in class 5, protected biotopes and natural monuments in class 7, "continentally-protected nature areas" in class 97 (that this means Natura 2000, the EU network, is our reading), and gives Natura 2000 areas (FFH and Vogelschutz) `ref:DE` = their code):
  1. `nsg`: `protection_title`/`designation` "Naturschutzgebiet", `short_protection_title` "NSG", or `protect_class=4`;
  2. `natura2000`: title with FFH, Fauna-Flora-Habitat, Vogelschutz or Natura 2000, short FFH/VSG/SPA, `protect_class=97`, or `ref:DE` shaped like `dddd-ddd`;
  3. `lsg`: title "Landschaftsschutzgebiet", short "LSG", or `protect_class=5` unless the title says Naturpark;
  4. `nsg`: `leisure=nature_reserve` with no class information at all (the wiki asks NSGs to carry this tag too);
  5. dropped: everything else (Naturpark, class 7, water, soil and heritage protection), counted in the summary.
- **Forest:** every parcel of the city's dataset; `schutz` "-" becomes `null`. The server sent WGS84 lon/lat on 4 Dec 2026; a lat/lon or EPSG:25832 answer is detected from the coordinates and handled, anything else stops the run.
- **Cross-check (printed):** for parcels whose `schutz` names NSG, LSG or FFH, does an OSM area of that class cover at least 10 % of the parcel? Disagreements are listed for a human: OSM lacks the area, or the rules missed it.
- **`--sites`:** for `candidates.csv` rows with coordinates: inside a reserve or city forest, and the distance to the nearest of each. The mentor's "right next to" has no distance in any source; a human judges from these figures and the map.
- **`--selfcheck`:** the classification rules, the site check and the axis-order guard on toy data.
- **Helpers for 05_export:** `load_output()` and `site_status(lon, lat, reserves, forests)`.

## rent.py (A1 → A3) · run after 01_fetch

`python pipeline/rent.py` reads `boundary.parquet` and `districts.parquet` (no network) and writes `data/raw/rent_zones.geojson`: context layer `rent_zone`, six disjoint polygons that cover the city, each with the IHK Dortmund Gewerbemietpreisspiegel 2025 (p. 20) range for shop units and its middle as `rent_m2`. Innenstadt and Zentrum are discs of 130 m around centres taken from the IHK's photo, fitted to the OSM B 63 (scale and offset, north up; mean miss about 5 m); Rhynern, Bockum-Hövel and Heessen are the OSM Stadtbezirke (no IHK figures for the last two: `rent_m2` null); the rest of the city is "außerhalb der Kerngebiete". The run checks that zones do not overlap and cover the city. `--selfcheck` tests that on toy geometry. Committed like `truck_network.geojson`.

## points.py · no network

`pipeline/points.py` `features()` turns the hand-kept `data/raw/points.csv` into context points (contract v1.5): `depot` (carrier depots), `multihub` (MultiHub Westfalen) and `logistics` (terminals, ports, warehouses, distribution centres, logistics parks), with `id`, `category`, `status`, `operator`, `osm`, `source`, `note_en`, `note_de`, `coord_verified`. A row without coordinates is skipped and named, never placed. Each position is taken from the OSM object in the `osm` column (checked 5 Dec 2026: all 11 objects exist and match their names; 10 points lie within 87 m of the object's centre, the Inlogparc point inside its 90 ha area, about 480 m from the centroid). Depot facts in `note_en`/`note_de` (DPD Depot 159, DHL Zustellbasis) were checked against their pages on 5 Dec 2026; the other notes are as researched, with sources in `source`. `05_export.py` uses it; columns `address`, `in_hamm` and `coord_note` are for people.

## 02_demand.py (A2)

1. Assign population points and POIs to H3 resolution-10 cells (`h3.latlng_to_cell(lat, lon, config.H3_RES)`, `H3_RES = 10` since contract v1.7).
2. Calibrate on Hamm-Mitte: `total = 4000 × 1.30 = 5200` parcels/day.
   - `rate_pop = (0.50 + 0.05) × total / people_mitte` (B2C + C2C by population)
   - `rate_poi = 0.45 × total / pois_mitte` (B2B by business POIs)
3. Apply the rates to every cell in Hamm: `pd_b2c = 0.50/0.55 × people × rate_pop`, `pd_c2c = 0.05/0.55 × people × rate_pop`, `pd_b2b = pois × rate_poi`, `pd_total` = sum.
4. Save `demand_hex.parquet` (polygon via `h3.cell_to_boundary`). Check: Hamm-Mitte sums to 5,200 ± 1%.

As built (5 Dec 2026): a hex belongs to Hamm, or to Hamm-Mitte, when its centre lies inside that polygon, and the rates are calibrated on exactly those Mitte hexes. The grid covers the **city of Hamm only** (1,282 hexes with residents or POIs), not the +5 km study area. Extra column `in_mitte`. First real run: Hamm-Mitte (OSM district, 99 hexes, 36,271 residents, 586 POIs) gives 0.0789 parcels per resident and 3.99 per business POI per day; all of Hamm comes to 20,366 parcels/day. If ICEM's "Hamm-Mitte" was a smaller area than the district, these rates are too low.

POI filter (`business_pois`, 5 Dec 2026): a POI counts only with a real `shop`/`office`/`healthcare` tag (not `no`) or an amenity in `config.POI_AMENITIES`. The `shop=*` query also matched `shop=no`, which let in fuel stations. Logistics sites listed in `data/raw/points.csv` (matched on `osm`) are dropped too, because they ship freight and do not receive parcels. Together that removes 4 POIs: 2 fuel stations, Maxi Terminal Hamm and one DHL node. Result: 4,321 hexes, 3.98 parcels per POI per day.

## 03_access.py (A2) · reach sample

Since contract v1.8 (5 Dec 2026) there are no candidate sites: the web app ranks the hexes itself. What it cannot do in the browser is route on the bike network, so its straight-line reach radius r* is fitted to real catchments. This step draws `config.REACH_SAMPLE` (30) hexes by demand (seed 7), snaps each centre to the nearest bike node (shapely STRtree; the venv has neither scipy nor scikit-learn), runs Dijkstra on the undirected bike graph with cutoff 2 km, buffers the reachable edges by 60 m and sums `pd_total` of the hexes whose centre lies inside. Output `data/cache/reach_sample.json`, which 05 writes to `meta.json` `reach_sample`. First run (H3 level 10): 944–4,410 parcels/day, median 2,119.

The per-site metrics, the feeder routes, the k = 1–3 network and the example tour (former 03 and 04) were removed with the candidate list; git history up to commit 918cde5 has them.

## 05_export.py (A3)

- `context.geojson` also gets the features of `data/raw/truck_network.geojson`: `truck_route` lines and `truck_restriction` points. Add "Stadt Hamm, LKW-Routenplan (Stand 06/2013)" to `meta.sources`.
- `context.geojson` also gets the features of `data/raw/traffic_2018.geojson` (`traffic` lines, `bottleneck` points) when it exists. Add "Stadt Hamm, Verkehrsbericht 2018 (August 2018)" to `meta.sources`.
- `context.geojson` also gets `points.features()` (depots, MultiHub, other logistics sites from `data/raw/points.csv`). Add "OpenStreetMap contributors (ODbL): positions of the carrier depots, MultiHub Westfalen and other logistics sites (unverified)" to `meta.sources`.
- `context.geojson` also gets the features of `data/raw/nature.geojson` (`protected` areas with `protect`, `forest` parcels) when it exists; they replace any other `protected` features. Add "Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)" to `meta.sources` (OSM is already there).
- Write `meta.json` (with `reach_sample`), `demand.geojson` (cells with `pd_total > 0` only, round to 1 decimal), `context.geojson` (simplify `streets` to ≈ 10 m, major roads only, to keep the file < 3 MB); delete retired files (`sites.geojson`, `catchments.geojson`, `network.json`, `tour.json`) if present.
- Round coordinates to 6 decimals; convert NaN to null.
- Run `validate_contract.py`; fail loudly on errors.

As built (5 Dec 2026): `plot` = car parks ≥ `PLOT_MIN_M2` (600 m²; street-side strips left out), parking garages and brownfield lots ≥ 600 m² inside the city, from `parking.parquet` and `brownfield.parquet` (contract v1.10; 480 plots on 5 Dec: 445 car parks, 21 parking garages, 14 brownfields). `pedestrian_zone` = pedestrian and living streets inside the city, buffered by 5 m (the geometry the heat map's `pressure` uses); `bike_main_route` = the `route=bicycle` relations clipped to the city; `water` = water areas ≥ 2,000 m² and canal/river lines within the city + 1 km; `streets` = motorway to tertiary roads of the drive graph, merged per name; `junction` = every motorway junction node. `model_quarter` only once `data/raw/model_quarters.geojson` is drawn.

## Performance and gotchas

- Bike graph for Hamm + 5 km has tens of thousands of nodes; Dijkstra with `cutoff=3000` per site is fast. Do not compute all-pairs.
- `graph_from_polygon` returns MultiDiGraph; for undirected bike reach use `G.to_undirected()` if one-way cycle tags cause odd catchments.
- Zensus coordinates are EPSG:3035 (LAEA), not 25832.
- Keep file sizes small: the browser loads everything at start.
