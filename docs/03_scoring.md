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
| Feeder | `feeder_min` | 35% | lower | feeder minutes are paid daily |
| Feeder | `feeder_sensitive_m` | 20% | lower | no trucks through the centre, schools, nurseries |
| Feeder | `truck_route_m` | 20% | lower | the city signs where trucks should drive (LKW-Routenplan 2013); every metre off it is a street the city did not plan for trucks |
| Feeder | `depot_km` | 15% | lower | shorter feeder; canals and port matter here, not at the hub |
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

## Known limitations (say them in the pitch if asked)

- `truck_route_m` uses the 2013 plan, the latest the city published; routes signed or removed since then are not in it. Its overlap with `feeder_sensitive_m` (both keep trucks off residential streets) is why the two share 40% of the feeder dimension instead of 30% for sensitive streets alone.

- Min-max over ~10–20 sites is relative: a score of 80 means "best of these candidates", not "good in absolute terms". The economics in the site card give the absolute view.
- Hand-entered 0/0.5/1 fields (`available`, `planning`, `funding`, `synergy`, `manoeuvre`) are judgements; the card shows their source.
