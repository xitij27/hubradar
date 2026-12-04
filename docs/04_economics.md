# 04 · Economics model

Implemented in `web/src/lib/model.js` (tested; identical to the calculator on the team brief page). Do not re-implement it.

## What it answers

What does it cost per parcel, per year and over 7 years if bike-suitable parcels move from vans to cargo bikes via one shared hub, and what would it take to break even?

A micro-hub creates no new revenue; it re-organises the last mile (ICEM). It pays only if the vans and drivers it replaces cost more than the riders, bikes and site it adds.

## Formulas (per year)

```
P      = D × g × s × c                    bike parcels/day through the hub
fte    = P / pb                           riders (full-time equivalents)
bikes  = max(1, ceil(fte))
R      = P / (pv × (1 − lam))             van rounds replaced per day
site   lot : capex = (277,000 + 12,500 × bikes) × idx ;  siteYr = capex × (1 − sub) / 10 + 1,000
       bldg: area  = max(100, 20 × bikes + 15) ; capex = area × fit ;
             siteYr = capex × (1 − sub) / 5 + area × rent × 12 + area × 1.15 × 12
cost   = siteYr + M + bikes × B + fte × L
save   = R × L + R × V × days
net    = cost − save                       > 0 extra cost, < 0 saving
per    = net / (P × days)                  € per bike parcel
km     = R × km_per_round × days ; co2t = km × co2 / 1000
netH   = net × H ; co2tH = co2t × H        horizon totals, undiscounted
```

For a site in the app: `siteScenario(feature, scenario)` sets `D = m.demand_2km` and `g = 1` (site demand already includes growth).

## Defaults and sources

| Key | Default | Meaning | Source |
|---|---|---|---|
| `D` | 4,000 | parcels/day, Hamm-Mitte, all carriers | ICEM 2018 |
| `g` | 1.30 | growth since 2017 | KEP shipments 3.35 bn (2017, via ICEM) → 4.37 bn (2025, BPEX KEP-Studie 2026) |
| `s` | 0.16 | bike-suitable share | ICEM 2018 (IHK 2019: ≥ 0.30) |
| `c` | 0.19 | share of parcels from joining carriers | DPD 18.8%, ICEM |
| `pb` | 80 | parcels per bike per day | DPD in ICEM (IML/IHK: 100–120) |
| `pv` | 162 | parcels per van round per day | DPD in ICEM (IHK: ≈ 180) |
| `lam` | 0 | van productivity loss in the centre | scenario |
| `L` | 32,000 | €/yr per full-time rider or driver | assumption; minimum wage €13.90/h (2026) + employer costs; ICEM 2018 used 25,000 |
| `V` | 45 | € van cost per day without driver | assumption |
| `B` | 2,700 | € per bike per year | ICEM: €12,000 over 8 years + €100/month maintenance |
| `days` | 300 | delivery days per year | assumption (ICEM implies ≈ 316, IML used 280) |
| `site` | `lot` | `lot` open lot with containers / `bldg` existing building | |
| `idx` | 1.0 | construction price index vs 2018 | raise to test inflation |
| `fit` | 300 | € fit-out per m² | IML: 150–500 |
| `rent` | 7 | € per m² per month | IML: under 10 (Herne under 5) |
| `M` | 0 | € hub management per year | IHK: ≈ 0.3 FTE ≈ 21,000 |
| `sub` | 0 | subsidy share of site investment | IHK scenarios: 0.65; ISEK hopes 0.8 |
| `km` | 50 | van-km saved per replaced round | ICEM: ≈ 100 km/day for 2 vans |
| `co2` | 0.2 | kg CO₂ per avoided van-km | ICEM: ≈ 6 t per 30,000 km |
| `H` | 7 | horizon in years | mentor note "Nachhaltigkeit 7 Jahre" |

Presets: `EVIDENCE.icem` (Hamm 2018) and `EVIDENCE.bench` (s 0.30, pb 120, pv 180, building, M 21,000). Participation presets: DPD alone 0.19, two carriers 0.40, four carriers 0.75, all 1.0.

## Helper functions

- `whatItTakes(q)` → `{ pb, c, lam }`: minimum parcels per bike, % participation, % van slowdown for break-even with everything else unchanged; `null` = not reachable in the scan range.
- `breakEvenCurve(q)` → cost per parcel for pb 60–220 and the first break-even point.
- `monteCarlo(q, n, seed)` → share of draws that break even; ranges `MC_RANGES` (s 0.16–0.30, pb 80–150, pv 150–190, lam 0–0.25) must be labelled as assumptions in the UI.

## Reference results (the tests check these)

| Scenario | € per parcel | Break-even needs |
|---|---|---|
| Hamm 2018, DPD alone | +1.17 | not reachable via bike productivity or participation; vans 56% slower |
| Hamm 2018, all carriers | +0.69 | 147 parcels/bike or vans 43% slower |
| Benchmark, all carriers | +0.26 | 160 parcels/bike or vans 24% slower |
| Benchmark, all carriers, vans 20% slower | +0.05 | 127 parcels/bike |

Message for the UI and pitch: a single carrier never breaks even; a shared hub can, if bikes stay busy (location!) and vans lose time in the calmed centre. Show conditions, do not promise profit.

## Not in the model

Feeder trips, sorting time, parcels too big for bikes (they stay on vans), seasonal peaks, failed deliveries, discounting. Results show direction, not a forecast.
