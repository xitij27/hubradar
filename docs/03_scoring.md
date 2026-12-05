# 03 · Scoring: knock-outs, criteria, weights

Implemented in `web/src/lib/scoring.js` (tested). This doc explains it; if you change the logic, change both and the tests.

## Stage 1: knock-outs

Each site has `ko.{space, feeder, building, power, reach, allowed}`:

| Key | Passes when | Source |
|---|---|---|
| `space` | ≥ 100 m² indoors and ≈ 20 m² per planned bike; open lot ≈ 600 m² incl. manoeuvring | IML Herne 2022 p. 16; ICEM 2018 (open lot) |
| `feeder` | vehicles up to 7.5 t with tail lift can stop, unload roll containers and turn; clearance on the access route above vehicle height | IML Herne 2022 p. 17; IHK handbook 2019 |
| `building` | step-free (stairs only: fails; goods lift ≥ 3.40 m long: check), doors ≥ 1.35 m, ceiling ≥ 2.10 m (open lots: `true`) | IML Herne 2022 pp. 16–17 |
| `power` | power for charging bike batteries and scanners, lighting, a computer with modem; data connection "möglichst LAN/W-LAN oder gute Mobilnetzabdeckung"; supervised overnight battery charging (fire alarm, extinguishing agent); lockable unit per carrier | IML Herne 2022 pp. 16–17 (data connection p. 17; fit-out incl. data connection p. 26); IHK; ICEM |
| `reach` | within 2–3 km of the delivery area | IML Herne 2022 pp. 10, 16, 20 |
| `allowed` | use permitted by zoning and building law; owner willing; lease of 2–5 years possible (IML: at least 2 years without special permits; Herne: 3 years); not inside or right next to a nature reserve; not in forest. Inside a nature reserve, a Natura 2000 site or the city's forest fails from the data (`pipeline/nature.py`, see below); "right next to" has no distance in any source, so it stays a check on the map | IML Herne 2022 pp. 13, 15, 26; IHK handbook; mentor note; § 23 Abs. 2, § 34 BNatSchG; § 9 Abs. 1 BWaldG; ICEM 2018 pp. 14, 16, 20 |

`koStatus()`: any `false` → **fail** (site greyed out, no score); any `null` → **verify** (scored, with a "to verify" badge); all `true` → **pass**.

## Stage 2: weighted score (0–100)

```
score = 100 × Σ_dimensions W_dim × Σ_criteria(dim) share × norm
norm  = (v − min) / (max − min)        over sites that do not fail a knock-out
norm  = 1 − norm                        for lower-is-better criteria
norm  = 0.5                             if v is null or all sites are equal (neutral, shown as "missing")
```

Each criterion's contribution (`points`, out of `max = 100 × W_dim × share`) drives the "why" bars in the site card.

**Strengths / weaknesses:** impact = (norm − 0.5) × max. The top 3 positive impacts are strengths, the 3 most negative are weaknesses.

## Dimension weights

The app starts at Balanced; four dimension sliders change it, and `normaliseWeights()` rescales them to sum 1. `lib/scoring.js` keeps the other three profiles below (and `robustness()`, top 3 under every profile), but since 5 Dec 2026 the app offers neither profile buttons nor a robust badge: the sliders alone set the weights.

| Profile | Demand & bike productivity | Feeder access & network | Cost & economics | City fit & availability |
|---|---|---|---|---|
| Balanced (default) | 35 | 25 | 25 | 15 |
| Carriers | 40 | 30 | 25 | 5 |
| City | 25 | 15 | 20 | 40 |
| ICEM 2018 | 23 | 42 | 35 | 0 |

The ICEM row maps the 2018 factor list (customer proximity 6, traffic infrastructure 5, motorway 4, rent 3, conversion 3, canal 2, funding 2, power 1) onto our dimensions. It has no weight for availability, the factor that killed Peitzmeier-Platz in 2018.

## Criteria (share = weight inside the dimension)

| Dimension | Key | Share | Better | Why |
|---|---|---|---|---|
| Demand | `demand_2km` | 40% | higher | more parcels per site spread fixed costs; IML p. 20: the search area with more parcels came first |
| Demand | `pressure` | 25% | higher | bikes win where vans cannot stop; IML p. 19: dense areas with parking search, shopping and one-way streets, access restrictions; on a road with over 3 million vehicles a year a stopping van blocks a lane (see Traffic counts) |
| Demand | `stem_km` | 20% | lower | every empty km costs delivery time; IML p. 20: search within 2–3 km of the demand centre |
| Demand | `barriers` | 7.5% | lower | canals, rail lines, narrow underpasses slow bikes; IML pp. 27–28: cargo bikes need wide, even paths |
| Demand | `bike_route_m` | 7.5% | lower | the 11 main bike routes are the fast lanes; IML p. 19: well-built cycling infrastructure |
| Feeder | `feeder_min` | 35% | lower | feeder minutes are paid daily |
| Feeder | `feeder_sensitive_m` | 20% | lower | no trucks through the centre, schools, nurseries |
| Feeder | `truck_route_m` | 20% | lower | the city signs where trucks should drive (LKW-Routenplan 2013); every metre off it is a street the city did not plan for trucks |
| Feeder | `manoeuvre` | 25% | higher | trucks must not block the street; the delivery situation on site is one of the two central site factors (Fraunhofer IML Herne 2022 p. 13); manoeuvring room for 7.5 t (p. 17) |
| Cost | `rent_m2` | 30% | lower | biggest running cost after staff; IML pp. 13, 16: at most market rent, orientation under €10/m² |
| Cost | `conv_eur` | 30% | lower | open lots need fence, surface, utilities; IML p. 25: €150–500 per m² in an existing building |
| Cost | `units` | 25% | higher | sharing is what makes it pay; IML pp. 16, 19: at least 2 carriers, 50–200 m² each |
| Cost | `funding` | 15% | higher | subsidies cut investment; IML p. 23: the city helps apply for funding |
| City | `available` | 40% | higher | sites vanish (Peitzmeier 2018); IML p. 21: site profiles record when a site can be rented |
| City | `neighbours_50m` | 20% | lower | early feeder deliveries are noisy |
| City | `planning` | 20% | higher | permits take months; IML pp. 13, 15: carriers need at least 2 years of planning security without special permits |
| City | `synergy` | 20% | higher | cheapest when planned into car parks, mobility stations; IML p. 42: combine with parcel lockers, parcel shops, loading zones |

Metric definitions and units: `02_data_contract.md`.

`depot_km` is in the data but not scored (since 4 Dec 2026). It rewarded hubs near a carrier depot. Fraunhofer IML Herne 2022 (p. 15, from interviews with five carriers, p. 12) points the other way: the farther a carrier's depot is from the delivery area, the more willing the carrier can be to join a micro-depot. Its fallback (nearest motorway junction) also duplicated `feeder_min`. Its 15% went to `manoeuvre`.

## Compared with the Fraunhofer IML Herne 2022 method (juror Achim Klukas co-wrote it)

- **Theirs is a process, not a formula.** Demand-based search areas from carrier shipment data (DISMOD, drive-distance bands, pp. 19–20) → 7 sites (2 car parks, 5 buildings) within 2–3 km, written up as site profiles and checked against a requirements list (pp. 16–17, 20–22) → carriers choose (3 carriers liked 3 of the 7, visited them and reached a provisional agreement on one, p. 22). It gives no weights.
- **What maps onto ours:** their requirements list is our knock-outs; their search areas are our `reach` knock-out and the demand criteria. Our weights make their implicit trade-offs explicit and repeatable. Feeder routes, the truck route plan and city fit are ours only.
- **What we took from them:** no reward for being near a depot (p. 15); more weight on the delivery situation on site (p. 13); page references for every knock-out and most criteria (tables above). The economics use their delivery days, parcels per bike and van, and CO₂ method (`04_economics.md`).
- **Not scored, on purpose:** toilets, break room and public transport for staff (pp. 16–17; p. 17 allows toilet and changing room nearby through a cooperation, so check them at the site visit); at least 2 carriers (p. 16; not a property of the site, and the economics show why one carrier is not enough); flat terrain (p. 19; not measured for Hamm, unverified).
- **What they have that we lack:** real carrier shipment data and carrier commitment. Pitch line: the tool produces the shortlist (the top 3); carriers still choose on a joint site visit, as in Herne.
- **Do not add an "IML" weight profile:** the report gives no weights, so any numbers would be ours, not theirs.

## Location heat map ("Hub potential": hexagons or heat map)

Implemented in `web/src/lib/suitability.js` (tested in `web/tests/suitability.test.mjs`); it calls `scoreSites()` unchanged. Every demand hex from `demand.geojson` (H3 resolution 10) is scored as a stand-in site, under the weighting the user has chosen, so the map answers "where would a hub score well?" for the whole area, not just for the candidates. Green means "a hub would score well here", not "already well served".

| Criterion | Per hex | Data |
|---|---|---|
| `demand_2km` | parcels/day of hexes whose centre lies within r* straight-line; with a hub network shown, only parcels outside those hubs' 2 km catchments | `demand.geojson`, `catchments.geojson`, `network.json` |
| `pressure` | share of that demand in hexes within 300 m of a pedestrian zone, inside a model quarter, or within 100 m of a counted street over 3 million vehicles a year | `context.geojson` |
| `stem_km` | straight-line km to the demand-weighted centre of that catchment | `demand.geojson` |
| `bike_route_m` | distance to the nearest main bike route | `context.geojson` |
| `feeder_min` | proxy: straight-line km to the nearest motorway exit (junctions with an exit number; rest areas are left out) | `context.geojson` |
| `truck_route_m` | straight-line distance to the nearest signed truck route (LKW-Routenplan 2013) | `context.geojson` |
| `neighbours_50m` | hex residents ÷ hex area × π·50² | `demand.geojson` |
| `rent_m2` | asking rent for shop units in the IHK zone the hex centre lies in, middle of the range: Innenstadt 12.75, Zentrum 10.25, Rhynern 10.00, rest of the city 8.50 €/m² per month; Bockum-Hövel and Heessen `null` (the IHK had no offers there), so neutral | `context.geojson` `rent_zone` (IHK zu Dortmund, Gewerbemietpreisspiegel 2025, p. 20) |
| all others | plot-specific (conversion, units, funding, availability, planning, synergy, manoeuvring) or route-specific (barriers, sensitive feeder metres): `null`, so neutral at half points | – |

- **Why straight-line proxies are allowed:** min-max normalisation is unchanged by any increasing affine transform. If a network value is roughly a + b × the straight-line value, the hexes rank the same.
- **r\* is calibrated, not assumed:** it is the radius at which straight-line demand around the sample hexes of `meta.json` `reach_sample` best matches their 2 km demand measured along the bike network (`pipeline/03_access.py`; least squares on the log ratio, 1–3 km in 50 m steps). With ≥ 3 points it is calibrated; otherwise it is 2 km.
- **Edge of the data (`MAX_OUTSIDE`):** a hex is scored only if at most 10% of its r* disk lies beyond the data's outline (convex hull of the hex corners; the share is the circular segment beyond the nearest hull edge). Further out, its parcels drop because the data ends, not because the place is worse; that drew the red rim of the first version. 10% is our judgement. The demand grid covers the city of Hamm, so hexes near the city boundary are the ones affected.
- **The next hub (IML Herne 2022 p. 20, p. 42):** with "Hub network k" on, parcels inside the 2 km catchments of those k hubs (`network.json`, `catchments.geojson`) count as served, so the map shows where one more hub adds the most. This is the network logic of the IML study: the first search area (Herne-Innenstadt) by volume and carrier feedback, a second one (Wanne) to follow. The k-hub sets are not nested (k = 2 is not k = 1 plus one), so the map answers "given these k hubs", not "the optimal k + 1". The `reach` knock-out still uses all demand: an already served hex is weak, not excluded.
- **Knock-outs per hex:** a centre inside a nature reserve or Natura 2000 site (`protected` with `protect` `nsg` or `natura2000`) or inside a city `forest` parcel fails `allowed` (`excludes()` in `web/src/lib/nature.js`); a landscape protection area (`lsg`) does not. A centre inside a `water` polygon fails `space`, and so does a centre with no `plot` (car park ≥ 600 m², parking garage, brownfield lot ≥ 600 m²; `02_data_contract.md`) within `PLOT_RADIUS_M` = 300 m; a plot nearby passes it. The 600 m² is the open-lot size incl. manoeuvring (ICEM 2018); 300 m is our judgement, not a source. These hexes are drawn faint and not scored. All other knock-outs are `null` ("to verify").
- **Colour:** deep blue-green → green → yellow → orange → red, interpolated continuously over `v = (score − min) / (max − min)` at opacity 0.62: green is the weakest scored hex, yellow the middle of the score range, red the strongest, so a placed hub turns its reach green. Flipped on 5 Dec 2026 (green reads as good, red as a problem); until then red was the weakest. Yellow is only the middle of the range, not a threshold. Chosen by the team on 4 Dec 2026 after trying a grey midpoint (read as empty) and a one-hue green (looked flat). The green end leans blue and red and green differ in lightness, so all five stops stay ≥ 9.7 ΔE apart under simulated red-green colour vision deficiency (dataviz palette validator). The first version coloured five quintile classes, which turned a smooth slope into hard rings and always painted 40% red and 40% green. Hex scores are min-max over hexes, a different pool from the sites, so compare hex with hex.
- **Two views of the same score:** hexagons (fill by `v`) or a heat map: `scoreSurface()` paints a raster whose colour is the Gaussian-weighted average of the nearby hex values (σ = 2/3 of the hex spacing) and whose transparency rises where the kernels thin out at the edge of the data. A summed density (MapLibre's `heatmap` layer) would fade through the low end of the ramp there and paint a red rim at the edge of the data, so it is not used. In the heat map view the hexes stay as an invisible layer, so hovering still shows a hex's tag. Knocked-out hexes are cut out of the surface (`scoreSurface()` holes) and stay faint, as in the hexagon view: the kernels of their neighbours would otherwise paint a score over a reserve, forest or water.
- **"Green mainly because of":** the legend lists the criteria with the largest mean-points gap between the top and the bottom fifth of the hexes (`drivers()`).
- **Hex size (`resolutionCheck()`):** a level fits when two things hold. First, one level finer would hold fewer than 2 Zensus 100 m cells per hex, so it would map census noise. Second, one level coarser (7 hexes merged) would merge hexes from different quintiles in ≥ 25 % of cells, so it would blur the pattern. By that test resolution 9 fits (mock data: 9.2 census cells per hex, 1.3 one level finer; one level coarser mixed quintiles in 76 % of cells). Since contract v1.7 the map uses resolution 10 by the team's choice, for smaller hexes: on the real data one hex averages 1.3 census cells, so `too_fine` is true and the legend says that a hex's own residents follow single census cells. The score sums demand over the catchment: neighbours differ by a median of 0.3 points against 1.8 points between quintiles, and one level coarser (resolution 9) would mix quintiles in 30 % of cells. The legend recomputes and shows these figures for whatever data is loaded.

## Nature, forest and mobile coverage (checked 4 Dec 2026)

Three open datasets were proposed for the map: forest, nature reserves and mobile coverage. What the sources support:

- **Nature reserves: knock-out, from data.** The rule "not inside or right next to a nature reserve" comes from a mentor; none of the documents we searched states it (IML Herne 2022, ICEM 2018, Masterplan Mobilität 2024, Verkehrsbericht 2018, the challenge slides; not searched: the scanned WA article, the LKW-Routenplan sheet, the programme deck). The law backs the "inside" part: in a Naturschutzgebiet "alle Handlungen, die zu einer Zerstörung, Beschädigung oder Veränderung … führen können, sind nach Maßgabe näherer Bestimmungen verboten" (§ 23 Abs. 2 BNatSchG). A project in a Natura 2000 site needs an assessment and is inadmissible if it can significantly impair the site (§ 34 Abs. 1–2 BNatSchG); treating that as a knock-out is our decision, since a micro-hub has no reason to be there. Data: OpenStreetMap. Hamm's open-data portal lists no reserve dataset (searched for Naturschutz, Schutzgebiet, Landschaft, Biotop, FFH, NSG, LSG on 4 Dec 2026), and the state's protected-area WFS (`wfs.nrw.de/umwelt/linfos`) listed no feature types on 4 Dec 2026.
- **Landscape protection areas: drawn, no knock-out.** § 26 Abs. 2 BNatSchG forbids what changes the area's character "nach Maßgabe näherer Bestimmungen", so it depends on the area's ordinance: "check".
- **Forest: knock-out, from the city's data.** Forest may be converted to another use only with a permit, which "soll versagt werden", where keeping it is mainly in the public interest (§ 9 Abs. 1 BWaldG). ICEM 2018 wants hubs on land that is already sealed, "nicht die grüne Wiese" (pp. 14, 16), and NRW wants building only on sealed land "um Landwirtschaft und Forst zu schonen" (p. 20). The dataset "Wald der Stadt Hamm" covers only city-owned and planned forest (154 parcels, 506 ha on 4 Dec 2026), so private forest is not excluded. Its `schutz` column (e.g. "NSG 26, LSG 53") is used to cross-check the OSM reserves (`nature.py` reports disagreements).
- **Trucks and protected areas: not scored.** No source we have says feeder trucks must avoid protected areas. Where trucks should drive is the city's LKW-Routenplan (`truck_route_m`).
- **Mobile coverage: not on the map, not a criterion.** IML Herne 2022 lists "Datenanbindung: möglichst LAN/W-LAN oder gute Mobilnetzabdeckung" among the hub requirements (p. 17). This is a requirement for the hub site, met by a fixed line or mobile coverage; it is not about trucks on the road. It sits in the `power` knock-out, checked at the site visit. The city's dataset "Mobilfunkabdeckung 4G und 5G in der Stadt Hamm" is published only as a WMS on a server project that answered 504 Gateway Time-out on 4 Dec 2026, so its fields are unknown. `01_fetch.py` tries it and prints what it holds. Unverified until then: whether it would separate central sites at all, and whether it says anything about reception indoors or underground (relevant for the planned Santa-Monica-Platz garage).

## Traffic counts (5 Dec 2026)

- **In `pressure`:** a hex within 100 m (`MAJOR_ROAD_BUFFER_M`, our judgement) of a counted street section (context `traffic`) over 3 million vehicles a year (`MAJOR_ROAD_KFZ`, 8,219 a day) counts as parking pressure, like one near a pedestrian zone. Why it raises the score: a van stopping on such a street blocks a lane; the city plans to give the space of its main centre streets (Goethestraße, Richard-Wagner-Straße, Werler Straße) to pedestrians and cyclists (Verkehrsbericht 2018 p. 73); delivery vans already crowd the streets of dense inner-city quarters (Masterplan Mobilität 2024, "Initiativen für eine City-Logistik Hamm", p. 45 of the final PDF). Why the threshold: over three million motor vehicles a year is the volume of a "Hauptverkehrsstraße" in § 47b Nr. 3 BImSchG (checked 5 Dec 2026; the law also asks for a federal, state or cross-border road, so only the volume is borrowed), and Hamm's noise action plan applies it to its streets (Lärmaktionsplanung Stufe 4, 2024, ch. 7).
- **Effect on the real export:** 39 more hexes count as pressured (2,527 instead of 2,488 of 4,321). The Balanced top 5 stays the same; #1's pressure rises from 83 % to 89 %.
- **Data:** the sections of the Verkehrsbericht 2018 that `traffic.py` has placed (12, all `verified: false`; 10 are over the line); 8 rows of `traffic_sections.csv` are not placed yet. The 2024 figures (`data/raw/traffic_2024_labels.csv`) are not used: they are label points, not sections, and name no city-centre street.
- **The threshold matters:** with 15,000 vehicles a day instead, #1 moves about 560 m to Neue Bahnhofstraße and the reach spacing reshuffles 3 of the top 5; with 10,000 nothing changes. So the threshold stays tied to its source and is not tuned.
- **Not used, on purpose:** in the economics, counts are vehicles per day, not speeds, so they cannot set `lam` (van slowdown) without road capacities and a delay curve we would have to invent. For the feeder, routing the `feeder_min` proxy around the overloaded A 2 exit at Werler Straße (Verkehrsbericht 2018 p. 41) changes the distance of 1,230 hexes but not the top 5, and when feeder trucks run is not known.

## When to stop (5 Dec 2026)

- **The challenge sets no number of hubs.** "Entwickelt ein datenbasiertes Standortkonzept für einen oder mehrere Logistik-Hubs, Micro-Depots oder Übergabepunkte"; the goal is "ein konkreter Prototyp für einen Standortvorschlag oder ein Standortnetz" (`materials/Challenges/Programmfolien_Challenges.pdf` p. 5; the programme deck, slide 13, has the same words). The Masterplan slide of the deck (slide 32) names "neutrale Hubs am Rand der City", plural, without a number.
- **ICEM 2018, the study the challenge cites:** its cost comparison sizes the city centre (4,000 parcels/day) with 6 sites of 5 cargo bikes each (appendix 7.7: "Annahme 6 Standorte", p. 133; 30 bikes, 5 per site, p. 135); mobile parcel delivery would use 12 locations (p. 132). For the pilot, the Wirtschaftsförderung first named three possible sites (Banning-Parkplatz, Ortsgüterbahnhof, Peitzmeier-Platz) and then added a shop at Oststraße 65; a supply point in the north-east of the centre was named as needed for full coverage (p. 77). One pilot site was chosen: the Banning-Parkplatz, because the Peitzmeier-Platz was not available (pp. 79–80).
- **The score cannot stop the list.** It is min-max over the hexes left, so after every placed hub some hex scores high again: placing hubs on each new #1 (Balanced), the #1 scores 62–68 from the 1st hub to the 14th, while the parcels a new hub adds fall from 4,136 to 199 a day.
- **The rule:** the network is planned for a shared hub, the concept of this tool (`01_context.md`) and of the challenge ("anbieterneutrale Depots", challenge slides p. 4), whatever "Who uses the hub" says; that setting changes the € figures only. A hex is listed only if a new shared hub there would fill the smallest hub: at least 100 m² indoors at about 20 m² per cargo bike (IML Herne 2022 p. 16), plus 15 m² for staff (IHK), holds 4 bikes, as `lib/model.js` sizes a building (area = max(100, 20 × bikes + 15)). So: unserved parcels within reach × 0.30 bike-suitable (IHK 2019) ÷ 120 parcels per bike (IML p. 16) ≥ 4, i.e. at least 1,600 parcels a day within reach (`run()` `fte ≥ 4` with all carriers; `plan.ts` `fillsSmallestHub`, passed to `pickHexes` as `keep`). Below that the hub pays for empty floor. When fewer than 5 hexes pass, the list is shorter and says why; with none, it says the network is complete and how many bikes the best area left would fill.
- **What it gives** (real export, Balanced, hubs placed on each new #1; `web/tests/suitability.test.mjs` checks the count): **5 hubs, 64 % of all parcels within reach**: Theodor-Heuss-Platz (+4,136 parcels/day), Hammer Straße (+2,741), Hafenstraße (+1,956), an area east of the centre at 51.6846° N, 7.8704° E (+2,149), Am Hämmschen (+1,977). With all carriers each costs €0.32–0.39 extra per parcel; the best area left would fill 3.7 bikes and cost about €0.45. The starting list is Theodor-Heuss-Platz, Dortmunder Straße, Münsterstraße, Hammer Straße and Werler Straße, whatever the participation.
- **Bars we tried** (same run): 1 full bike for a shared hub → 10 hubs, 88 %; 2 bikes → 8, 82 %; 3 bikes → 6, 71 %; 4 bikes → 5, 64 %. A first version used 1 bike *in the chosen participation*: with DPD alone (the app's default) it stopped at 3 hubs (45 %), but its third hub skipped the largest unserved area south-west of the centre (Hafenstraße, 1,956 parcels a day: 0.93 of a DPD bike) for one in the east, and the map still showed that area red. The 4-bike bar for a shared hub does not move with the participation buttons and reaches that area with hub 3.
- The 5 hubs sit between ICEM's pilot shortlist (three, then four sites) and its 6-site sizing of the centre; the count follows from the rule, not from those numbers.
- **The map stays relative:** red means the best of the hexes left, so after the last hub some hex is still red. The end note says how many bikes the best area left would fill, which is why it gets no hub.
- **Not used as a rule:** break-even (no hub breaks even in the model, `04_economics.md`, so it would allow none); a coverage target or a cost ceiling per parcel (no source gives a number; the city could set one).

## Known limitations (say them in the pitch if asked)

- Nature reserves come from OpenStreetMap, which may miss or misclassify an area; `nature.py` cross-checks against the city's forest table and prints the disagreements. The forest layer is city-owned forest only.

- `rent_m2` per hex (contract v1.13): the IHK figures are asking rents from ImmoScout (2023/24); the IHK says agreed rents are 5–10% lower and calls them guide values. Shop units are the only category with a figure in every zone, and a hub in town is a ground-floor unit (`01_context.md`: Nürnberg, Herne). Innenstadt and Zentrum are discs on the IHK's photo, not boundaries; `pipeline/rent.py` places them by fitting the photo to the OSM B 63, so their edge is our estimate. Bockum-Hövel and Heessen stay `null` and get half points, which ranks them below the rest of the city on rent (8.50 €/m², full points): no data scores worse than the cheapest zone.
- `truck_route_m` uses the 2013 plan, the latest the city published; routes signed or removed since then are not in it. Its overlap with `feeder_sensitive_m` (both keep trucks off residential streets) is why the two share 40% of the feeder dimension instead of 30% for sensitive streets alone.

- Where the list stops depends on the weighting too: the hubs are placed on the best-scoring hex that passes the hub rule, so another weighting places them elsewhere and can stop at a different count.
- Min-max over ~10–20 sites is relative: a score of 80 means "best of these candidates", not "good in absolute terms". The economics in the site card give the absolute view.
- The heat map scores location; of the plot it only knows that one exists nearby (`space`, from OSM). Its rent is the area's typical asking rent for a shop unit, not a plot's price; conversion, availability and the rest stay neutral, so a green hex means "a good area with a plot to check", not "a good plot".
- Hand-entered 0/0.5/1 fields (`available`, `planning`, `funding`, `synergy`, `manoeuvre`) are judgements; the card shows their source.
