"""Constants and paths for the HubCheck Hamm pipeline. Sources: docs/01_context.md, docs/04_economics.md."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
CACHE = ROOT / "data" / "cache"
WEB_DATA = ROOT / "web" / "public" / "data"
SCHEMAS = ROOT / "docs" / "schemas"
for _p in (RAW, CACHE, WEB_DATA):
    _p.mkdir(parents=True, exist_ok=True)

PLACE = "Hamm, Germany"
MITTE_QUERY = "Hamm-Mitte, Hamm, Germany"      # fallback: data/raw/mitte.geojson (hand-drawn)
STUDY_BUFFER_M = 5000                           # boundary buffer so motorway junctions are inside

# OSM way tags kept on graph edges on top of OSMnx's defaults (which already include bridge, tunnel, highway):
# feeder clearance, weight limit and truck access for 03_access and trucks.py, bike infrastructure for catchments
EXTRA_WAY_TAGS = ["maxheight", "maxweight", "hgv", "cycleway", "bicycle"]

# Overpass servers, tried in this order and rotated on failure. The main server was "at capacity" on
# 5 Dec 2026; the mail.ru mirror served current data then. Start elsewhere with 01_fetch.py --overpass <url>.
OVERPASS_URLS = ["https://overpass-api.de/api", "https://maps.mail.ru/osm/tools/overpass/api"]

# Zensus 2022 population, 100 m grid (Destatis, linked from zensus2022.de → Ergebnisse → Gitterzellen).
# The zip holds Zensus2022_Bevoelkerungszahl_100m-Gitter.csv: GITTER_ID_100m;x_mp_100m;y_mp_100m;Einwohner (EPSG:3035).
ZENSUS_URL = "https://www.destatis.de/static/DE/zensus/gitterdaten/Zensus2022_Bevoelkerungszahl.zip"
ZENSUS_ZIP = RAW / "zensus2022" / "Zensus2022_Bevoelkerungszahl.zip"   # git-ignored (data/raw/zensus*/)
HAMM_RESIDENTS = 180_000                        # sanity check for the Zensus cut (docs/05_pipeline.md), ± 10%

CRS_METRIC = 25832                              # ETRS89 / UTM 32N
CRS_WGS84 = 4326
CRS_ZENSUS = 3035                               # Zensus grid centroids (LAEA)
SEED = 7

# Demand calibration (ICEM 2018, BPEX KEP-Studie 2026, KE-CONSULT split for 2017)
MITTE_PARCELS_PER_DAY_2018 = 4000
GROWTH = 1.30
MITTE_PARCELS_PER_DAY = MITTE_PARCELS_PER_DAY_2018 * GROWTH   # 5,200
SPLIT = {"b2c": 0.50, "b2b": 0.45, "c2c": 0.05}
# amenity values that count as a business POI (B2B parcel receiver); 01_fetch asks OSM for them, 02_demand keeps them
POI_AMENITIES = ["doctors", "pharmacy", "dentist", "clinic", "restaurant", "cafe", "bank"]
H3_RES = 10

# Access
REACH_SAMPLE = 30                               # hexes with a real 2 km bike catchment, for the web's radius fit (03_access)
EDGE_BUFFER_M = 60
MIN_CLEARANCE_M = 3.5                           # feeder vans/trucks up to 7.5 t
FEEDER_MAX_WEIGHT_T = 7.5                       # feeder trucks up to 7.5 t (docs/01_context.md)
LKW_PLAN_PDF = ROOT / "materials" / "Literatur" / "LKW_Routenplan_06_2013-1.pdf"   # Stadt Hamm, Stand 06/2013 (event material, not in git)
TRUCK_NETWORK = RAW / "truck_network.geojson"  # the digitised plan + OSM restrictions; in git because the PDF is not

# Traffic layer (Stadt Hamm, Verkehrsbericht 2018, Aug 2018): figures typed in by hand, placed on OSM by pipeline/traffic.py
TRAFFIC_SECTIONS = RAW / "traffic_sections.csv"   # street sections: vehicles/day, truck and through shares, 2030, pages
BOTTLENECKS = RAW / "bottlenecks.csv"             # places the report names as overloaded or disruptive, with a locating rule
TRAFFIC_NETWORK = RAW / "traffic_2018.geojson"    # output of traffic.py, committed like TRUCK_NETWORK
TRAFFIC_SPAN_M = 400                              # default length of an `at:` section, centred on the cross street
# Nature layer (pipeline/nature.py): protected areas from OSM and the city's own forest from Stadt Hamm open data
# (hamm.opendata.ruhr, licence dl-de/by-2-0). Both are fetched by 01_fetch.py; nature.py classifies and clips them.
HAMM_WFS = "https://www.hamm.de/wmsserver/qgisserver/qgis_mapserv.fcgi.exe"   # the city's QGIS server (WMS and WFS)
STADTWALD_MAP = "C:/qgis_server_daten/od_natur_umwelt.qgs"     # dataset "Wald der Stadt Hamm": city-owned and planned forest
STADTWALD_TYPE = "Stadtwald"                                    # its WFS feature type (GetCapabilities, checked 4 Dec 2026)
MOBILFUNK_MAP = "C:/qgis_server_daten/od_digitale_infrastruktur.qgs"   # dataset "Mobilfunkabdeckung 4G und 5G in der Stadt Hamm"
HAMM_WFS_TIMEOUT_S = 120                                        # the digital-infrastructure project answered 504 after 60 s (4 Dec 2026)
# Rent zones (pipeline/rent.py): IHK zu Dortmund, Gewerbemietpreisspiegel 2025, p. 20; districts from OSM (01_fetch.py)
RENT_DISTRICTS = {"rhynern": "Rhynern, Hamm, Germany", "bockum_hoevel": "Bockum-Hövel, Hamm, Germany",
                  "heessen": "Heessen, Hamm, Germany"}   # Stadtbezirke, OSM relations 17006380, 17006145, 17006153 (5 Dec 2026)
RENT_ZONES = RAW / "rent_zones.geojson"          # output of rent.py, committed like TRUCK_NETWORK
NATURE_NETWORK = RAW / "nature.geojson"         # output of nature.py, committed like TRUCK_NETWORK
POINTS = RAW / "points.csv"                     # carrier depots, MultiHub Westfalen, other logistics sites (hand-kept; pipeline/points.py)
NATURE_CLIP_M = 1000                            # keep protected areas within the city boundary + 1 km (map edge)
NATURE_SIMPLIFY_M = 5                           # geometry simplification, metres (keeps the file small)
NATURE_MIN_AREA_M2 = 500                        # drop slivers left by clipping
PRESSURE_BUFFER_M = 300
PLOT_MIN_M2 = 600                               # open lot incl. manoeuvring (ICEM 2018; docs/01_context.md): smallest car park or brownfield kept as a plot

NETWORK_RADIUS_M = 2000                         # bike catchment radius of demand_2km (IML tour radius)
