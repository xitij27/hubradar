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

Implemented: `python pipeline/trucks.py` (needs `pymupdf` and the event material folder `materials/`, which is not in git). It digitises the Stadt Hamm **LKW-Routenplan (Stand 06/2013)**, `config.LKW_PLAN_PDF`, because OSM has no signed truck network for Hamm (no `hgv=designated`):

1. Render the sheet at 100 dpi (8.4 m per pixel). The motorway-junction labels in its text layer ("18 AS Hamm") are matched to `junctions.parquet` by number: first affine fit.
2. Refine by ICP of the plan's red and yellow road strokes onto OSM main roads. The step asserts a median residual < 25 m (measured: 9.5 m) and an undistorted fit (one scale, no rotation).
3. A drive edge is a route edge when ≥ 60% of points sampled every 8 m along it lie on the plan's red strokes; edges under 40 m count only between two route edges, so side streets crossing a route stay off. Motorways, service roads, tracks are never route edges; edges outside the sheet neither.

Writes `truck_routes.parquet` (drive edges, index `u, v, key`, EPSG:25832) and `data/raw/truck_network.geojson` (the routes and OSM restrictions as context features; committed because the PDF is not). Helpers for 03: `blocked(edges)`, `truck_route_m(G, routes, nodes)`.

Newer plan? The city's dataset "Lkw-Routenplan der Stadt Hamm" on geoportal.ruhr was created 2010 and is only shown in the city's Stadtplan portal, not downloadable; the 06/2013 sheet is the newest published edition (checked 4 Dec 2026).

## traffic.py (A1 → A3) · run after 01_fetch

`python pipeline/traffic.py [--force]` places the figures of Stadt Hamm, **Verkehrsbericht 2018** (August 2018) on OSM. Inputs typed in by hand, with report pages: `data/raw/traffic_sections.csv` (20 street sections: vehicles/day, truck share, through-traffic share, 2030 forecast) and `data/raw/bottlenecks.csv` (5 places the report names as overloaded or disruptive). Reads `drive.graphml`, `junctions.parquet`, `boundary.parquet`; no network.

- The drive graph is cut to the city boundary, because street names repeat in neighbouring towns.
- A section is found from the street name(s) plus the rule in column `where`: `between:A|B` (from the junction with A to the junction with B), `at:A` (`TRAFFIC_SPAN_M` = 400 m centred on the junction with A), `near:junction` (400 m around the point nearest a motorway junction), `part:west|east|north|south` (that half of the street), `whole`. Paths run directed first, so a dual carriageway is drawn once. Sections must be 50 m–5 km.
- A bottleneck is found by its rule: `meet` (where two streets meet), `junction_near` (motorway junction nearest the street), `level_crossing` (node tagged `railway=level_crossing`, nearest `arg2`), `bridge` (one point per bridge on the street).
- Rows with an empty `where` are skipped and the run prints the cross streets along that street, in order, so someone can choose the ends from the report's map page in `hint`. `--cross "Street"` prints the same list on demand; `--selfcheck` tests the rules on a toy graph.
- Writes `data/raw/traffic_2018.geojson` (context layers `traffic`, `bottleneck`; committed like `truck_network.geojson`). Every row stays `verified: false` until a human has compared it with the report's maps (pp. 39–46).

## nature.py (A1 → A3) · run after 01_fetch

`python pipeline/nature.py [--force]` reads `protected.parquet`, `stadtwald.geojson` and `boundary.parquet` (no network) and writes `data/raw/nature.geojson`: context layers `protected` (with `protect`) and `forest`, clipped to the city boundary + `NATURE_CLIP_M` (1 km), simplified by `NATURE_SIMPLIFY_M` (5 m), slivers under `NATURE_MIN_AREA_M2` dropped. Committed like `truck_network.geojson`, so the mock shows real nature data.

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

## points.py · no network

`pipeline/points.py` `features()` turns the hand-kept `data/raw/points.csv` into context points (contract v1.5): `depot` (carrier depots), `multihub` (MultiHub Westfalen) and `logistics` (terminals, ports, warehouses, distribution centres, logistics parks), with `id`, `category`, `status`, `operator`, `osm`, `source`, `note_en`, `note_de`, `coord_verified`. A row without coordinates is skipped and named, never placed. Each position is taken from the OSM object in the `osm` column (checked 5 Dec 2026: all 11 objects exist and match their names; 10 points lie within 87 m of the object's centre, the Inlogparc point inside its 90 ha area, about 480 m from the centroid). Depot facts in `note_en`/`note_de` (DPD Depot 159, DHL Zustellbasis) were checked against their pages on 5 Dec 2026; the other notes are as researched, with sources in `source`. `make_mock.py` and `05_export.py` both use it; columns `address`, `in_hamm` and `coord_note` are for people.

## 02_demand.py (A2)

1. Assign population points and POIs to H3 resolution-10 cells (`h3.latlng_to_cell(lat, lon, config.H3_RES)`, `H3_RES = 10` since contract v1.7).
2. Calibrate on Hamm-Mitte: `total = 4000 × 1.30 = 5200` parcels/day.
   - `rate_pop = (0.50 + 0.05) × total / people_mitte` (B2C + C2C by population)
   - `rate_poi = 0.45 × total / pois_mitte` (B2B by business POIs)
3. Apply the rates to every cell in Hamm: `pd_b2c = 0.50/0.55 × people × rate_pop`, `pd_c2c = 0.05/0.55 × people × rate_pop`, `pd_b2b = pois × rate_poi`, `pd_total` = sum.
4. Save `demand_hex.parquet` (polygon via `h3.cell_to_boundary`). Check: Hamm-Mitte sums to 5,200 ± 1%.

As built (5 Dec 2026): a hex belongs to Hamm, or to Hamm-Mitte, when its centre lies inside that polygon, and the rates are calibrated on exactly those Mitte hexes. The grid covers the **city of Hamm only** (1,282 hexes with residents or POIs), not the +5 km study area. So `network.json` `share` is relative to Hamm's bike-suitable demand. Extra column `in_mitte`. First real run: Hamm-Mitte (OSM district, 99 hexes, 36,271 residents, 586 POIs) gives 0.0789 parcels per resident and 3.99 per business POI per day; all of Hamm comes to 20,366 parcels/day. If ICEM's "Hamm-Mitte" was a smaller area than the district, these rates are too low.

## 03_access.py (A2 catchments, A3 feeder)

Read `data/raw/candidates.csv` (+ OSM finds, see below). Snap each site to the nearest bike node and drive node (`ox.distance.nearest_nodes(G, X=lon, Y=lat)`).

Catchments (A2):

```python
dist = nx.single_source_dijkstra_path_length(G_bike, node, cutoff=3000, weight="length")
for r in (1000, 2000, 3000):
    nodes = [n for n, d in dist.items() if d <= r]
    edges = subgraph edges between those nodes → GeoDataFrame → to_crs(25832).buffer(60).union_all() → polygon
    demand_pd, people, biz = sums over hexes whose centroid lies in the polygon
```

- `stem_km`: bike distance from the site node to the node nearest the demand-weighted centroid of its 2 km catchment.
- `barriers`: mean number of edges with `bridge` or `tunnel` set on shortest bike paths to the 20 highest-demand hexes.
- `bike_route_m`: distance to the nearest `bike_routes` geometry (fallback: `highway=cycleway`).
- `pressure`: share of 2 km demand in hexes within 300 m of `pedestrian.parquet` or inside `model_quarter` polygons (hand-drawn in `data/raw/model_quarters.geojson`: Hammer Westen, southern city centre).
- `neighbours_50m`: residents of Zensus cells within 50 m of the site.

Feeder (A3):

- Feeder graph: drop the drive edges `trucks.blocked(edges)` flags: `hgv=no`, parsed `maxheight` < 3.5 m, `maxweight` < 7.5 t (strings like "3.5", "3,5 m"; unparsable → keep).
- For every motorway junction: `nx.shortest_path_length(G_drive, j, site_node, weight="travel_time")`; take the minimum → `feeder_min`.
- `feeder_sensitive_m`: metres of that route on `highway` in (residential, living_street, pedestrian) or within 100 m of `schools.parquet`.
- `truck_route_m`: `trucks.truck_route_m(G_feeder, read_parquet("truck_routes.parquet"), site_nodes)`, drive metres from the nearest signed LKW route to the site (0 = on a route).
- `depot_km`: drive km to the nearest `depot`/`multihub` point from `data/raw/points.csv` (fill when mentors tell us depot locations); fallback: nearest junction. Info only since contract v1.2 (not scored): lowest priority.

OSM auto-candidates (Could): surface car parks ≥ 600 m², multi-storey car parks and brownfields within 3 km of the centre, `status: "osm"`, `coord_verified: false`, hand fields null.

Save `site_metrics.parquet` and `catchments.parquet`.

As built (5 Dec 2026): a candidate without coordinates is named and left out, never placed. The nature knock-out (see 05_export) runs here, because 04 needs the final knock-outs: `site_metrics.parquet` holds the CSV hand fields, the final `ko_*` and the metrics, and 04 and 05 read only it. Bike distances use the bike graph as undirected. `barriers` counts crossings: a run of consecutive `bridge`/`tunnel` edges counts once, so a bridge split into several OSM edges is one. `neighbours_50m` weights each Zensus cell by the share of its 100 m square inside the 50 m disk. `feeder_min` starts only at junctions with an exit number (`ref`). Nearest nodes come from a shapely STRtree (the venv has neither scipy nor scikit-learn, which `ox.distance.nearest_nodes` needs). Pressure without `data/raw/model_quarters.geojson` counts pedestrian and living streets only. OSM auto-candidates are not built.

## 04_network_tour.py (A3)

**Network (maximal covering location, CBC via OR-Tools):**

- Demand points: hexes with `pd_total × 0.16` (bike-suitable, full participation).
- Candidates: sites with no failed knock-out.
- `a_ij = 1` if bike distance hex i → site j ≤ 2 km.
- Variables: `y_j` binary (open site), `x_ij` in [0, 1] (share of hex i served by j).
- Maximise Σ d_i x_ij subject to Σ_j x_ij ≤ 1, x_ij ≤ a_ij y_j, Σ_i d_i x_ij ≤ 600 y_j (5 bikes × 120), Σ_j y_j = k.
- Solve for k = 1, 2, 3 → `network.json` (`covered_pd`, `share` of total bike-suitable demand in the study area).

**Example tour (OR-Tools):**

- Site: the top-ranked site under the balanced profile (or `--site <id>`).
- 60 stops: sample hexes in its 2 km catchment weighted by `pd_total` (seed 7), random point inside each, snap to bike nodes.
- Bike tour: TSP from the site on bike-network distances (`pywrapcp`, 10 s limit). Minutes = km / 15 km/h × 60 + 4 min per stop.
- Van tour: from the nearest depot/junction through the same stops on the drive network. Minutes = drive time + 7 min per stop (incl. parking search).
- Write `tour.json` with `synthetic: true` and the `assumptions` object. Geometry: concatenate node coordinates of the shortest paths.

As built (5 Dec 2026): `a_ij = 1` when hex i's centre lies in site j's 2 km catchment polygon, the same hexes `demand_2km` sums. The tour runs from the k = 1 site (or `--site`), because the ranking lives in `scoring.js` and Python does not re-implement it. Van minutes = km / `van_kmh_city` + 7 min per stop, so `tour.json` agrees with its own `assumptions`; the van starts at the carrier depot (`depot` points) nearest the hub by drive distance. Solver: CBC through OR-Tools (PuLP 4 no longer bundles CBC); when several sets cover the same demand (for k = 1 every central site fills its 600 parcels), the set with more bike-suitable demand in reach wins.

## 05_export.py (A3)

- Merge CSV hand fields + metrics; compute `conv_eur` and `units` (rules in `02_data_contract.md`).
- `context.geojson` also gets the features of `data/raw/truck_network.geojson`: `truck_route` lines and `truck_restriction` points. Add "Stadt Hamm, LKW-Routenplan (Stand 06/2013)" to `meta.sources`.
- `context.geojson` also gets the features of `data/raw/traffic_2018.geojson` (`traffic` lines, `bottleneck` points) when it exists. Add "Stadt Hamm, Verkehrsbericht 2018 (August 2018)" to `meta.sources`.
- `context.geojson` also gets `points.features()` (depots, MultiHub, other logistics sites from `data/raw/points.csv`); they replace any mock `depot` and `multihub` points. Add "OpenStreetMap contributors (ODbL): positions of the carrier depots, MultiHub Westfalen and other logistics sites (unverified)" to `meta.sources`.
- `context.geojson` also gets the features of `data/raw/nature.geojson` (`protected` areas with `protect`, `forest` parcels) when it exists; they replace any other `protected` features. Add "Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)" to `meta.sources` (OSM is already there).
- Sites: `ko.allowed = false` when `nature.site_status(lon, lat, *nature.load_output())["inside"]` is set (a nature reserve, Natura 2000 site or city forest), whatever the CSV says; append which area to `note_en` / `note_de`. Otherwise keep the CSV value.
- Write `meta.json`, `sites.geojson`, `catchments.geojson`, `demand.geojson` (cells with `pd_total > 0` only, round to 1 decimal), `context.geojson` (simplify `streets` to ≈ 10 m, major roads only, to keep the file < 3 MB), `network.json`, `tour.json`.
- Round coordinates to 6 decimals; convert NaN to null.
- Run `validate_contract.py`; fail loudly on errors.

As built (5 Dec 2026): `pedestrian_zone` = pedestrian and living streets inside the city, buffered by 5 m (the geometry `pressure` uses, so the heat map and the sites agree); `bike_main_route` = the `route=bicycle` relations clipped to the city; `water` = water areas ≥ 2,000 m² and canal/river lines within the city + 1 km; `streets` = motorway to tertiary roads of the drive graph, merged per name; `junction` = every motorway junction node. `model_quarter` only once `data/raw/model_quarters.geojson` is drawn.

## Performance and gotchas

- Bike graph for Hamm + 5 km has tens of thousands of nodes; Dijkstra with `cutoff=3000` per site is fast. Do not compute all-pairs.
- `graph_from_polygon` returns MultiDiGraph; for undirected bike reach use `G.to_undirected()` if one-way cycle tags cause odd catchments.
- Zensus coordinates are EPSG:3035 (LAEA), not 25832.
- Keep file sizes small: the browser loads everything at start.
