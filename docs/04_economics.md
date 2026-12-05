# 04 · Economics model

Implemented in `web/src/lib/model.js` (tested; identical to the calculator on the team brief page). Do not re-implement it.

## What it answers

What does it cost per parcel, per year and over 5 years if bike-suitable parcels move from vans to cargo bikes via one shared hub, and what would it take to break even?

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
co2t   = (P × co2p − fte × co2b) × days / 10⁶      t CO₂e avoided, net of charging (Fraunhofer IML Herne 2022 method)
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
| `pb` | 80 | parcels per bike per day | DPD in ICEM (IML Herne 2022 p. 16: 100–120; 120 in the IML 2022 preset) |
| `pv` | 162 | parcels per van round per day | DPD in ICEM (IML Herne 2022 p. 29: 180, fleet mix; in the IML 2022 preset) |
| `lam` | 0 | van productivity loss in the centre | scenario |
| `L` | 32,000 | €/yr per full-time rider or driver | assumption; minimum wage €13.90/h (2026) + employer costs; ICEM 2018 used 25,000 |
| `V` | 45 | € van cost per day without driver | assumption |
| `B` | 2,700 | € per bike per year | ICEM: €12,000 over 8 years + €100/month maintenance |
| `days` | 280 | delivery days per year | Fraunhofer IML Herne 2022 p. 29 (ICEM implies ≈ 316; the brief page used 300) |
| `site` | `lot` | `lot` open lot with containers / `bldg` existing building | |
| `idx` | 1.0 | construction price index vs 2018 | raise to test inflation |
| `fit` | 300 | € fit-out per m² | IML Herne 2022 p. 25: 150–500 (DIN 276 incl. 28% ancillary costs, 30% risk) |
| `rent` | 7 | € per m² per month | IML Herne 2022 p. 16: under 10 (Herne: under 5 incl. fit-out, p. 26) |
| `M` | 0 | € hub management per year | IHK: ≈ 0.3 FTE ≈ 21,000 (IML Herne: the city's management role, no cost given, pp. 23, 42) |
| `sub` | 0 | subsidy share of site investment | IHK scenarios: 0.65; ISEK hopes 0.8; Herne planned no subsidy (IML p. 26) |
| `co2p` | 4 | g CO₂e saved per bike parcel | Fraunhofer IML Herne 2022 p. 29 (17 km mean depot distance, HBEFA 3.3) |
| `co2b` | 204 | g CO₂e per bike tour for charging | IML p. 30: 20 km × 25 Wh/km × 0.408 kg/kWh |
| `H` | 5 | horizon in years | IHK handbook scenarios run five years (`01_context.md`); leases 2–5 years (`03_scoring.md`). Replaces 7, an example from a mentor note |

Presets: `EVIDENCE.icem` ("Hamm 2018"; kept for the tests and the comparison below, not offered in the app since 5 Dec 2026) and `EVIDENCE.bench` ("IML 2022", the only one the app uses): pb 120, pv 180 and an existing building from Fraunhofer IML Herne 2022 (pp. 16, 25, 29); s 0.30 and M 21,000 from the IHK handbook 2019, because the Herne report gives no figure for them. Participation presets: DPD alone 0.19, two carriers 0.40, four carriers 0.75, all 1.0.

## Helper functions

- `whatItTakes(q)` → `{ pb, c, lam }`: minimum parcels per bike, % participation, % van slowdown for break-even with everything else unchanged; `null` = not reachable in the scan range.
- `breakEvenCurve(q)` → cost per parcel for pb 60–220 and the first break-even point.
- `monteCarlo(q, n, seed)` → share of draws that break even; ranges `MC_RANGES` (s 0.16–0.30, pb 80–120, pv 162–180: each end from ICEM 2018 or IML 2022/IHK 2019; lam 0–0.25 is an assumption) must be labelled in the UI.

## Reference results (the tests check these; 280 delivery days)

| Scenario | € per parcel | Break-even needs |
|---|---|---|
| Hamm 2018, DPD alone | +1.27 | not reachable via bike productivity or participation; vans 57% slower |
| Hamm 2018, all carriers | +0.76 | 151 parcels/bike or vans 44% slower |
| IML 2022, DPD alone | +0.61 | 297 parcels/bike or vans 41% slower |
| IML 2022, all carriers | +0.30 | 164 parcels/bike or vans 26% slower |
| IML 2022, all carriers, vans 20% slower | +0.07 | 130 parcels/bike |

With the brief page's 300 delivery days the € formula gives its values (+1.17 and +0.69 for Hamm 2018); a test keeps that.

Message for the UI and pitch: a single carrier never breaks even; a shared hub can, if bikes stay busy (location!) and vans lose time in the calmed centre. Show conditions, do not promise profit.

## CO₂ follows Fraunhofer IML Herne 2022 (since 4 Dec 2026)

The model uses the method of the report co-written by juror Achim Klukas (pp. 29–30): 4 g CO₂e saved per bike parcel, minus the bikes' charging (204 g per bike tour, i.e. 57 kg per bike over 280 days). A test reproduces the report's case: 9 bikes, 302,400 parcels a year, 1,209.6 kg saved − 514.08 kg charging = 695.5 kg net. Charging counts per full-time bike tour (`fte`), which equals the report's bikes when they are fully used. The 4 g rest on Herne's 17 km mean depot distance; Hamm's depot distances are unknown. ICEM's van-km method (≈ 6 t/yr for 2 vans) gave 15–25 times more per parcel and is no longer used. Pitch the CO₂ effect as small and lead with euros and street space.

## Not in the model

Feeder trips, sorting time, parcels too big for bikes (they stay on vans), seasonal peaks, failed deliveries, discounting. Results show direction, not a forecast.
