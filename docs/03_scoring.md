# 03 · Scoring: knock-outs, criteria, weights

Implemented in `web/src/lib/scoring.js` (tested). This doc explains it; if you change the logic, change both and the tests.

## Stage 1: knock-outs

Each site has `ko.{space, feeder, building, power, reach, allowed}`:

| Key | Passes when | Source |
|---|---|---|
| `space` | ≥ 100 m² indoors and ≈ 20 m² per planned bike; open lot ≈ 600 m² incl. manoeuvring | IML Herne 2022 p. 16; ICEM 2018 (open lot) |
| `feeder` | vehicles up to 7.5 t with tail lift can stop, unload roll containers and turn; clearance on the access route above vehicle height | IML Herne 2022 p. 17; IHK handbook 2019 |
| `building` | step-free (stairs only: fails; goods lift ≥ 3.40 m long: check), doors ≥ 1.35 m, ceiling ≥ 2.10 m (open lots: `true`) | IML Herne 2022 pp. 16–17 |
| `power` | power for charging, lighting, data; supervised overnight battery charging (fire alarm, extinguishing agent); lockable unit per carrier | IML Herne 2022 pp. 16–17; IHK; ICEM |
| `reach` | within 2–3 km of the delivery area | IML Herne 2022 pp. 10, 16, 20 |
| `allowed` | use permitted by zoning and building law; owner willing; lease of 2–5 years possible (IML: at least 2 years without special permits; Herne: 3 years); not inside or right next to a nature reserve | IML Herne 2022 pp. 13, 15, 26; IHK handbook; mentor note |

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
| Demand | `demand_2km` | 40% | higher | more parcels per site spread fixed costs; IML p. 20: the search area with more parcels came first |
| Demand | `pressure` | 25% | higher | bikes win where vans cannot stop; IML p. 19: dense areas with parking search, shopping and one-way streets, access restrictions |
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
- **What maps onto ours:** their requirements list is our knock-outs; their search areas are our `reach` knock-out and the demand criteria. Our weights and profiles make their implicit trade-offs explicit and repeatable. Feeder routes, the truck route plan and city fit are ours only.
- **What we took from them:** no reward for being near a depot (p. 15); more weight on the delivery situation on site (p. 13); page references for every knock-out and most criteria (tables above). The economics use their delivery days, parcels per bike and van, and CO₂ method (`04_economics.md`).
- **Not scored, on purpose:** toilets, break room and public transport for staff (pp. 16–17; p. 17 allows toilet and changing room nearby through a cooperation, so check them at the site visit); at least 2 carriers (p. 16; not a property of the site, and the economics show why one carrier is not enough); flat terrain (p. 19; not measured for Hamm, unverified).
- **What they have that we lack:** real carrier shipment data and carrier commitment. Pitch line: the tool produces the shortlist (the robust top 3); carriers still choose on a joint site visit, as in Herne.
- **Do not add an "IML" weight profile:** the report gives no weights, so any numbers would be ours, not theirs.

## Known limitations (say them in the pitch if asked)

- `truck_route_m` uses the 2013 plan, the latest the city published; routes signed or removed since then are not in it. Its overlap with `feeder_sensitive_m` (both keep trucks off residential streets) is why the two share 40% of the feeder dimension instead of 30% for sensitive streets alone.

- Min-max over ~10–20 sites is relative: a score of 80 means "best of these candidates", not "good in absolute terms". The economics in the site card give the absolute view.
- Hand-entered 0/0.5/1 fields (`available`, `planning`, `funding`, `synergy`, `manoeuvre`) are judgements; the card shows their source.
