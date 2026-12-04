# 03 · Scoring: knock-outs, criteria, weights

Implemented in `web/src/lib/scoring.js` (tested). This doc explains it; if you change the logic, change both and the tests.

## Stage 1: knock-outs

Each site has `ko.{space, feeder, building, power, reach, allowed}`:

| Key | Passes when | Source |
|---|---|---|
| `space` | ≥ 100 m² indoors and ≈ 20 m² per planned bike; open lot ≈ 600 m² incl. manoeuvring | IML Herne 2022; ICEM 2018 |
| `feeder` | vehicles up to 7.5 t can stop and turn; clearance on the access route above vehicle height | IHK handbook 2019 |
| `building` | step-free, doors ≥ 1.35 m, ceiling ≥ 2.10 m (open lots: `true`) | IML Herne 2022 |
| `power` | power for charging, lighting, data; safe battery charging; lockable unit per carrier | IML, IHK, ICEM |
| `reach` | within 2–3 km of the delivery area | IML tour radius |
| `allowed` | use permitted by zoning and building law; owner willing; lease of 2–5 years possible; not inside or right next to a nature reserve | IHK handbook; mentor note |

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

**Robust badge:** `robustness()` ranks all sites under all four profiles; a site is robust if it is in the top 3 under every profile. This answers the jury question "why this site?" with "it stays on top whatever your priorities".

## Dimension weights (profiles)

| Profile | Demand & bike productivity | Feeder access & network | Cost & economics | City fit & availability |
|---|---|---|---|---|
| Balanced (default) | 35 | 25 | 25 | 15 |
| Carriers | 40 | 30 | 25 | 5 |
| City | 25 | 15 | 20 | 40 |
| ICEM 2018 | 23 | 42 | 35 | 0 |

The ICEM row maps the 2018 factor list (customer proximity 6, traffic infrastructure 5, motorway 4, rent 3, conversion 3, canal 2, funding 2, power 1) onto our dimensions. It has no weight for availability, the factor that killed Peitzmeier-Platz in 2018. Users can also drag four dimension sliders; `normaliseWeights()` rescales them to sum 1.

## Criteria (share = weight inside the dimension)

| Dimension | Key | Share | Better | Why |
|---|---|---|---|---|
| Demand | `demand_2km` | 40% | higher | more parcels per site spread fixed costs |
| Demand | `pressure` | 25% | higher | bikes win where vans cannot stop |
| Demand | `stem_km` | 20% | lower | every empty km costs delivery time |
| Demand | `barriers` | 7.5% | lower | canals, rail lines, narrow underpasses slow bikes |
| Demand | `bike_route_m` | 7.5% | lower | the 11 main bike routes are the fast lanes |
| Feeder | `feeder_min` | 40% | lower | feeder minutes are paid daily |
| Feeder | `feeder_sensitive_m` | 30% | lower | no trucks through the centre, schools, nurseries |
| Feeder | `depot_km` | 20% | lower | shorter feeder; canals and port matter here, not at the hub |
| Feeder | `manoeuvre` | 10% | higher | trucks must not block the street |
| Cost | `rent_m2` | 30% | lower | biggest running cost after staff |
| Cost | `conv_eur` | 30% | lower | open lots need fence, surface, utilities |
| Cost | `units` | 25% | higher | sharing is what makes it pay |
| Cost | `funding` | 15% | higher | subsidies cut investment |
| City | `available` | 40% | higher | sites vanish (Peitzmeier 2018) |
| City | `neighbours_50m` | 20% | lower | early feeder deliveries are noisy |
| City | `planning` | 20% | higher | permits take months |
| City | `synergy` | 20% | higher | cheapest when planned into car parks, mobility stations |

Metric definitions and units: `02_data_contract.md`.

## Location heat map (hex layer "Suitability")

Implemented in `web/src/lib/suitability.js` (tested in `web/tests/suitability.test.mjs`); it calls `scoreSites()` unchanged. Every demand hex from `demand.geojson` (H3 resolution 9) is scored as a stand-in site, under the weighting the user has chosen, so the map answers "where would a hub score well?" for the whole area, not just for the candidates.

| Criterion | Per hex | Data |
|---|---|---|
| `demand_2km` | parcels/day of hexes whose centre lies within r* straight-line | `demand.geojson` |
| `pressure` | share of that demand in hexes within 300 m of a pedestrian zone or inside a model quarter | `context.geojson` |
| `stem_km` | straight-line km to the demand-weighted centre of that catchment | `demand.geojson` |
| `bike_route_m` | distance to the nearest main bike route | `context.geojson` |
| `feeder_min` | proxy: straight-line km to the nearest motorway junction | `context.geojson` |
| `depot_km` | straight-line km to the nearest depot or MultiHub (fallback: junction) | `context.geojson` |
| `neighbours_50m` | hex residents ÷ hex area × π·50² | `demand.geojson` |
| all others | plot-specific (rent, conversion, units, funding, availability, planning, synergy, manoeuvring) or route-specific (barriers, sensitive feeder metres): `null`, so neutral at half points | – |

- **Why straight-line proxies are allowed:** min-max normalisation is unchanged by any increasing affine transform. If a network value is roughly a + b × the straight-line value, the hexes rank the same.
- **r\* is calibrated, not assumed:** it is the radius at which straight-line demand around the candidate sites best matches their pipeline `demand_2km`, which is measured along the bike network (least squares on the log ratio, 1–3 km in 50 m steps). With ≥ 3 sites it is calibrated; otherwise it is 2 km. On the mock data it comes out at exactly 2.00 km, because the mock is straight-line.
- **Knock-outs per hex:** a centre inside a `protected` polygon fails `allowed`, and a centre inside a `water` polygon fails `space`. These hexes are drawn faint and not scored. All other knock-outs are `null` ("to verify").
- **Colour classes** are the quintiles of the hex scores: red is the weakest 40 %, grey the middle 20 %, green the strongest 40 %. Hex scores are min-max over hexes, a different pool from the sites, so compare hex with hex.
- **"Why green":** the legend lists the criteria with the largest mean-points gap between the top and the bottom quintile (`drivers()`).
- **Hex size (`resolutionCheck()`):** H3 resolution 9 is kept when two things hold. First, one level finer would hold fewer than 2 Zensus 100 m cells per hex, so it would map census noise. Second, one level coarser (7 hexes merged) would mix colour classes in ≥ 25 % of cells, so it would blur the pattern. On the mock data: 9.2 census cells per hex (1.3 one level finer); neighbours differ by a median of 1.6 points against a class width of 5.7; one level coarser mixes classes in 60 % of cells. The legend recomputes and shows these figures for whatever data is loaded.

## Known limitations (say them in the pitch if asked)

- Min-max over ~10–20 sites is relative: a score of 80 means "best of these candidates", not "good in absolute terms". The economics in the site card give the absolute view.
- The heat map scores location only: plot-specific criteria are neutral, so a green hex means "a good place to look for a plot", not "a good plot".
- Hand-entered 0/0.5/1 fields (`available`, `planning`, `funding`, `synergy`, `manoeuvre`) are judgements; the card shows their source.
