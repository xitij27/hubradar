# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: planners at Hamm's Wirtschaftsförderung (economic development agency) and the city's planning office**, at a desk, choosing candidate sites for shared city-logistics micro-hubs and preparing to defend a short list in talks with carriers, property owners and politics. The product is designed as their working tool (confirmed 4 Dec 2026).
- **Secondary: parcel carriers (KEP: DPD, GLS, UPS, Amazon Logistics, DHL)** checking what a shared hub would cost them per parcel, and what it would take to break even.
- **Evaluation audience: the Makeathon jury** (Fraunhofer IML transport logistics, NRW.BANK equity financing, EANG / MultiHub Westfalen, Hochschule Ruhr West, Friedrich-List-Berufskolleg), who see a 90-second live demo on Sat 5 Dec 2026 and ask questions for 5 minutes.

## Product Purpose

HubRadar ranks candidate sites for shared micro-hubs in Hamm by **location and economic viability together**, and explains every rank. It answers the challenge's lead question: where must logistics hubs be so they make sense for traffic, work for logistics and pay their way. Success: a planner can pick and defend a top 3–4 with evidence, and a carrier can see under which conditions a shared hub breaks even.

## Positioning

Every site carries its own cost per parcel and a "what it would take" to break even next to its location score, and the ranking can be re-weighted by whose priorities count. It shows **conditions for viability instead of promising profit**, following the brief: a spatially suitable site is not yet an economically viable one.

## Operating Context

- Desk use: comparing sites, switching priorities, reading a site's case, pinning a short list.
- The pitch on Sat 5 Dec 2026 12:15 (5 min + 5 min Q&A) includes a 90-second live demo on a projector laptop at 1280 px, possibly offline; the demo path is in `docs/08_demo.md`. Feature freeze Sat 10:00.
- Data comes from the Python pipeline as the files in `web/public/data/` (contract: `docs/02_data_contract.md`), real since 5 Dec 2026.
- Background sources in `materials/`: ICEM study 2018, Masterplan Mobilität 2024, Verkehrsbericht 2018, LKW-Routenplan 2013, the challenge slides.

## Capabilities and Constraints

- Two-stage ranking in `web/src/lib/scoring.js` (tested, used unchanged): knock-outs (pass / to verify / fail), then a 0–100 score over four dimensions (demand & bike productivity, feeder access & network, cost & economics, city fit & availability), weighted by four sliders that start at the balanced weights.
- Economics in `web/src/lib/model.js` (tested, used unchanged): € per parcel, per year and over 5 years, riders and bikes, van rounds and CO₂ avoided, what it would take, break-even curve, Monte Carlo chance of breaking even.
- Map: candidate sites, 1/2/3 km bike catchments, parcel demand grid, city context, best 1/2/3-hub network, a synthetic example tour (bike vs van).
- German and English; **German is the default** (confirmed). Numbers via `Intl.NumberFormat` (`de-DE` / `en-GB`).
- Must work offline (fallback basemap) and from a Vercel URL; at 1280 px and at 390 px.
- Never invent coordinates; unverified sites are flagged. Every number traces to the data, the model, the scoring or a sourced constant; synthetic and assumed values are labelled.
- Real data since 5 Dec 2026 (no mock data left); the ranking is the 5 best hexes, plot-level fields stay unknown (neutral) until a plot is chosen.

## Brand Commitments

- Name: **HubRadar** (written as one word since the blue logo, 5 Dec 2026; earlier that day "Hub Radar", before that "Hamm Hub", confirmed 4 Dec, which replaced the starter pack's "HubCheck Hamm"). Logo: a light-blue hub (`#769cbb`) with six navy spokes and nodes (`#2d3d6d`, `--brand`/`--brand-2`; `web/public/favicon.svg`), also set before the navy wordmark in the header.
- Map attribution: © OpenStreetMap contributors (ODbL); Zensus 2022 © Destatis.

## Evidence on Hand

- Sourced key figures: `docs/01_context.md`; scoring and economics rationale: `docs/03_scoring.md`, `docs/04_economics.md`.
- 12 candidate sites in `data/raw/candidates.csv`; coordinates are unverified except the ICEM pilot site Banning-Parkplatz (still to be checked).
- No user tests, pilots, customer quotes or testimonials exist; future work must not fabricate any.

## Product Principles

1. **Conditions, not promises.** Show what it would take to break even; never imply a site pays off by default.
2. **Every number explains itself.** Its source, formula or assumption is one step away.
3. **Priorities are a lens, not a verdict.** The user sets whose priorities count and sees the ranking move.
4. **Honest about uncertainty.** Synthetic, unverified and "to verify" are always visible.
5. **Location and money together.** The map and the economics of a site are never separate views.

## Accessibility & Inclusion

From `docs/06_webapp.md`: 44 px touch targets, visible keyboard focus, `aria-live` on the site score, every string in German and English, no console errors. Figures must stay legible on a projector.
