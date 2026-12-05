---
version: 1
slug: "web-src-app-tsx"
primary_target: "web/src/App.tsx"
related_targets: ["web/src/components/SiteMap.tsx","web/src/index.css"]
---

# Surface brief: Hub Radar web app (main screen)

Scope: the single working screen of `web/` (map, ranking, site entry, compare tray). Visitor mode: **Operate**.
Audience and job: planners at the Wirtschaftsförderung / planning office choosing and defending a short list of shared micro-hub sites; carriers checking € per parcel; the jury in a 90-second live demo (docs/08_demo.md).
Constraints: German default, EN switch; works offline (fallback basemap) and at 1280 px / 390 px; mock data labelled.
Chosen direction: the Bebauungsplan sheet (the user's pick on the decision page, 4 Dec 2026); sketch `.impeccable/mocks/decision/model-pick.html`.
Unresolved: real data (mock until the pipeline delivers).

## Direction contract

THESIS: Hub Radar is drawn as a Bebauungsplan sheet. Sites are plan entries in plan notation; each site's Nutzungsschablone (the B-Plan's ruled key-value tag: rank, score, € per parcel) opens on hover or focus and stays open for the selected site, whose 2 km bike catchment is the plan's thick dashed Geltungsbereich. The basemap is drawn in PlanZV colours (Wohnbaufläche, hatched Gewerbe/Bahn, Grünfläche, Wasser). It refuses the category default: a white GIS dashboard with blue dots, soft cards and KPI tiles.

OWN-WORLD: Plan paper #fdfdfb inside a double sheet frame on drafting-table grey #e9e9e4; ink #1a1a1a hairlines; PlanZV fills as data roles: Wohnbaufläche rose ramp = parcel demand, Grünfläche green, water blue, grey hatch; Geltungsbereich grey #8c8c8c thick dash; red #b3261e extra cost and knock-out, blue #1d4fa3 saving. Barlow Semi Condensed as technical lettering, tracked caps heads, tabular figures. Square segmented controls, ruled tables, circle Planzeichen with rank numerals, a Schriftfeld title block. No radius, no shadow.

STORY: The planner sees the ranked sites with the top one already open, switches whose priorities count and watches the order hold, reads why a site ranks, what it costs per parcel and what it would take to break even, and pins 3–4 sites to the compare tray for the decision paper.

FIRST VIEWPORT: 1440×900 inside the sheet frame. Header strip: HUB RADAR tracked caps, subtitle, Testdaten tag, DE|EN. Left 380 px: Gewichtung (profiles + 4 sliders), Szenario (scopes the € column below it), Rangfolge table (rank circle, name, points, €/parcel; selected row rose). Centre: a ruled layer toolbar above the drawing field; the plan-coloured map with circle Planzeichen, the selected site's dashed Geltungsbereich and Nutzungsschablone, north arrow; below the field, as on a plan sheet, the Planzeichenerklärung (open at desktop widths) beside the Schriftfeld with a Maßstabsleiste. Right 400 px: Standort entry with big points and big € per parcel, the four dimension meters, strengths and weaknesses, the Festsetzungen (K.o.) grid, then the economics table, Was es bräuchte and the break-even curve; "Zum Vergleich" pinned at the bottom. Primary action: select a site, pin it.

FORM: Bebauungsplan sheet, position 1 on my ordered list (IMPECCABLE'S PICK, chosen over the roll's assigned position 5); seed:429ef41c9b78b2ec. Signature move: per-site Nutzungsschablone plus the Geltungsbereich drawn around the selection. Motion grammar: ranking rows travel to their new rank on a profile switch (FLIP, ~250 ms ease-out, instant under reduced motion); the Geltungsbereich dash draws in on selection; nothing else moves.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
