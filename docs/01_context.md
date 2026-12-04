# 01 · Context: what agents need to know about the domain

Use these facts for UI text, site notes and sanity checks. Always show the year with a figure.

## The challenge

"Find the Hub – Wo gehört die Citylogistik hin?" Develop a data-based location concept for one or more logistics hubs, micro-depots or handover points in Hamm. Expected prototype: interactive map, GIS model, site scoring or simulation. The brief stresses: *a spatially suitable site is not yet an economically viable one.* It asks: who builds, who uses, who pays, why does it pay?

Jury criteria: innovation; user focus and value for the target group; how far the prototype is built; pitch quality incl. timing; answers to jury questions; structure and completeness.

Jury: Achim Klukas (Fraunhofer IML, head of transport logistics; co-author of IML's 2022 micro-depot concept for Herne), Lennart Schöne (NRW.BANK, equity financing), Elena Otto-Erley (EANG, challenge setter, MultiHub Westfalen), Prof. Dr. Jutta Lommatzsch (Hochschule Ruhr West), Peter Haas (Friedrich-List-Berufskolleg).

## The three tiers

1. **Inbound:** MultiHub Westfalen (planned combined-transport terminal on > 50 ha of the former marshalling yard: road, rail, water), Stadthafen (city port), carriers' regional depots.
2. **Shared micro-hub (our pick):** at the edge of the city centre; car-park bay, vacant shop or container lot; one lockable unit per carrier. Fed by e-vans or trucks ≤ 7.5 t in the morning.
3. **Recipients:** pedestrian-zone shops, residents of dense quarters, parcel lockers. Served by cargo bikes within 2–3 km. Bulky parcels stay on vans.

## Key numbers

| Figure | Value | Source |
|---|---|---|
| Parcels/day in Hamm-Mitte, all carriers | 4,000 | ICEM 2018 |
| Growth of German KEP shipments | 3.35 bn (2017) → 4.37 bn (2025), ×1.30 | ICEM 2018; BPEX KEP-Studie 2026 |
| Parcels that fit a cargo bike | 16% (ICEM) · ≥ 30% (IHK handbook 2019) | |
| DPD market share | 18.8% | ICEM 2018 |
| Parcels per cargo bike per day | 80 (DPD in ICEM) · 100–120 (Fraunhofer IML Herne 2022 p. 16; 120 in its CO₂ case, p. 29) | |
| Parcels per van round per day | 162 (DPD in ICEM) · 180, fleet mix (IML Herne 2022 p. 29; IHK ≈ 180) | |
| Area served by one micro-depot | 10–15 km² (DPD) · tour radius 2–3 km (IML pp. 10, 16) | |
| Space | ≥ 100 m² indoors, ≈ 20 m² per bike incl. walkways, 50–200 m² per carrier (IML pp. 16, 19) · open lot ≈ 600 m² incl. manoeuvring (ICEM) | |
| Delivery days per year | 280 (IML p. 29; used in the app) | |
| Building requirements | step-free, doors ≥ 1.35 m, ceiling ≥ 2.10 m, vehicles up to 7.5 t (IML) | |
| Data connection at the hub | "möglichst LAN/W-LAN oder gute Mobilnetzabdeckung"; power for a computer with modem and scanners | Fraunhofer IML Herne 2022 p. 17 |
| Land for a hub | ideally land that is already sealed, "nicht die grüne Wiese"; NRW wants building only on sealed land "um Landwirtschaft und Forst zu schonen" | ICEM 2018 pp. 14, 16, 20 |
| Rent / fit-out | rent < €10/m² per month, fit-out €150–500/m² (IML) | |
| ICEM pilot investment | €302,000 (2018 prices, open lot with containers) | ICEM 2018 |
| ICEM pilot running cost | €93,200/yr incl. 2 riders → ≈ €0.80/parcel at 380/day, ≈ €1.84 at DPD's 160/day | ICEM 2018 |
| Diesel avoided | ≈ 100 km/day for 2 vans, ≈ 6 t CO₂e/yr (not used in the app) | ICEM 2018 |
| CO₂e saved per bike parcel | 4 g gross, ≈ 2.3 g net of charging; ≈ 0.7 t/yr for 9 bikes (used in the app) | Fraunhofer IML Herne 2022 pp. 29–30 |
| Truck trips in the city | > 30,000/day, motorways excluded | Masterplan 2024 |
| Transport emissions | ≈ 34% of Hamm's GHG (41,400 t CO₂, 2023); target −40% by 2035 (16,560 t/yr) | Masterplan 2024 |
| Cycling share, Mitte | 22% | Masterplan 2024 |
| Minimum wage | €13.90/h (2026) | Bundesregierung |

## Plans that create synergies

- **ISEK 2040** (city-centre plan, Sept 2026): B63 through traffic out of Stern-/Nordstraße; Santa-Monica-Platz as central square with an underground car park at its south-west corner (details due H1 2027); new car parks at Königstraße and Gustav-Heinemann-Straße; on-street parking removed elsewhere.
- **Masterplan Mobilität 2024:** mobility stations at train stations and district centres, with parcel lockers named as an option; 11 radial main bike routes; neighbourhood garages; model mobility quarters in the Hammer Westen and the southern city centre; city logistics is measure 4C (medium term), cooperate with existing carriers rather than compete.

## City open data we use (hamm.opendata.ruhr, licence dl-de/by-2-0)

- **Wald der Stadt Hamm:** city-owned and planned forest, with each parcel's protection status (NSG, LSG, FFH) and goal; 154 parcels, 506 ha (4 Dec 2026). Not all forest in Hamm: private forest is missing.
- **Mobilfunkabdeckung 4G und 5G in der Stadt Hamm:** published only as a WMS; the server project answered 504 Gateway Time-out on 4 Dec 2026, so it is not in the app (`03_scoring.md`).
- Hamm's portal lists no dataset of nature reserves (searched 4 Dec 2026); they come from OpenStreetMap.

## Earlier attempts

- 1990s: shared warehouse in the port plus a truck for the city. Stopped for lack of demand.
- 2018 ICEM study: neutral hubs at the edge of the centre, cargo bikes. Open issue: carrier incentives. Peitzmeier-Platz dropped (city institutions wanted it); Banning-Parkplatz planned as pilot.

## Precedents

Dortmund Ostwall (temporary depot shared by Amazon Logistics, DPD, GLS, UPS, 2021–22; bikes allowed in the pedestrian zone at all hours) · Hanau (DPD depot in a public car park, 2020) · Nürnberg (DPD, 130 m² commercial unit) · Konstanz (swap body in public space) · Herne (Fraunhofer IML 2022: 3 carriers want plots totalling 170 m² (without walkways) for up to 9 bikes or small vehicles, in a 375 m² ground floor; rent under €5/m² incl. fit-out; 3-year leases; the property company operates it; pp. 22, 25–26).

## Economic reality (drives the UI message)

A micro-hub adds no revenue; it re-organises the last mile. With Hamm 2018 figures a bike does half a van's parcels, so staff cost rises. A single carrier never breaks even; a hub shared by all carriers needs ≈ 151 parcels per bike per day with Hamm 2018 figures, ≈ 164 with IML 2022 figures (IML itself reports 100–120), or vans 26–44% slower in the centre (app model, 280 days). Even the IHK handbook's scenarios with 65% subsidy stay negative after five years. The tool must therefore show **conditions for viability**, not promise profit.
