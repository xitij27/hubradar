---
name: Hamm Hub
description: Shared micro-hub site planning for Hamm. The map is drawn as a Bebauungsplan; the interface around it is its typeset annex.
colors:
  table: "#e9e9e4"
  paper: "#fdfdfb"
  wash: "#f2f1ec"
  ink: "#1a1a1a"
  ink-hover: "#363636"
  ink-2: "#5d5d5d"
  ink-3: "#8c8c8c"
  rule: "#cfccc5"
  rose: "#efc2c0"
  rose-wash: "#f8e6e5"
  boundary: "#8c8c8c"
  cost: "#b3261e"
  saving: "#1d4fa3"
  ochre: "#b8890f"
  green: "#2f7d3a"
  truck: "#e2401a"
  demand-1: "#e09c9c"
  demand-2: "#d07d82"
  demand-3: "#bc5d68"
  demand-4: "#9f3f4e"
  demand-5: "#7c2637"
  suit-1: "#a51f1e"
  suit-2: "#d95f19"
  suit-3: "#f7cd3a"
  suit-4: "#5fce8c"
  suit-5: "#157365"
  plan-residential: "#f4dedc"
  plan-green: "#d9eacb"
  plan-wood: "#cfe3be"
  plan-water: "#cfe4f3"
  hatch-ground: "#efeeea"
  hatch-line: "#aaa69d"
  panel: "#f7f7f4"
  line: "#d9d7d0"
  hair: "#e8e6e0"
  hover: "#f0efea"
  select: "#ebeae4"
  cat-logistics: "#6a45b5"
  cat-infrastructure: "#1a7ea6"
  cat-economics: "#b07a0c"
  cat-community: "#b03f78"
  cat-sustainability: "#4a7d22"
typography:
  wordmark:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1
  hero:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 500
    lineHeight: 1.06
  title:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
  lead:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: "tnum"
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.57
  meta:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.54
  caption:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.42
  micro:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  plan-lettering:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  none: "0px"
  tag: "2px"
  control: "3px"
  planzeichen: "50%"
spacing:
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "2.5": "10px"
  "3": "12px"
  "4": "16px"
  sheet-inset: "9px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.hover}"
  button-outline-pressed:
    backgroundColor: "{colors.select}"
  button-ghost:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    size: "32px"
  segmented-cell:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-2}"
    typography: "{typography.meta}"
    rounded: "{rounded.control}"
    padding: "0 8px"
    height: "32px"
  segmented-cell-on:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  slider-thumb:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.control}"
    size: "14px"
  tooltip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.meta}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    width: "320px"
  map-popup:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.plan-lettering}"
    rounded: "{rounded.none}"
    padding: "8px 10px"
    width: "300px"
  rank-mark:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.plan-lettering}"
    rounded: "{rounded.planzeichen}"
    size: "26px"
  rank-mark-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  rank-mark-ko:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-3}"
  ranking-row-selected:
    backgroundColor: "{colors.select}"
    textColor: "{colors.ink}"
  ranking-row-hover:
    backgroundColor: "{colors.hover}"
  schablone:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.plan-lettering}"
    rounded: "{rounded.none}"
    padding: "4px 8px"
    width: "230px"
  badge:
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    padding: "1px 6px"

---

# Design System: Hamm Hub

## Overview

**Creative North Star: "The plan and its annex"**

Hamm Hub has two layers. **The map is the plan:** a German land-use plan drawn to the Planzeichenverordnung. The basemap is redrawn in PlanZV colours (rose Wohnbaufläche, hatched Gewerbe and rail land, green Grünfläche, blue water); sites are circle Planzeichen carrying their rank, each with a Nutzungsschablone (the plan's ruled key-value tag); new hubs, truck routes, nature, traffic and logistics sites are drawn in plan notation. The map, its overlays, its popups and its lettering are fixed and are not restyled with the interface.

**The interface is the plan's typeset annex:** a calm, full-bleed planning workspace around the map. A compact header, a planning sidebar (settings on a grey panel surface, the ranking on paper), the map column with a toolbar above and the legend band below, and a site dossier that opens beside the map and folds to a rail. Structure comes from soft hairlines and alignment, not from boxes. There are no shadows, no cards and no decorative colour.

The one memorable device is the **dimension colour code**: each of the four scoring dimensions has one hue, and the same hue marks its weight in the sidebar, the points it earns in every ranking row, its meter in the dossier and its row in the comparison. A planner sees a weight turn into a rank.

The system is light only, set by where it is used: planners at office desks in daylight and a jury in front of a projector. It deliberately refuses the category default of a white GIS dashboard with blue dots, soft cards and KPI tiles.

**Key characteristics:**
- Full-bleed workspace on plan paper; the map takes the most space and is never covered by panels.
- Two families with two jobs: IBM Plex Sans sets the interface; Barlow Semi Condensed is the plan lettering (everything on the map, the rank symbols, the scale).
- Soft hairlines (`line`, `hair`) structure the interface; ink lines belong to the plan.
- Restrained corners: 3 px on controls, 2 px on tags, square panels, round only for plan point symbols.
- Colour carries data only: PlanZV fills and the heat map on the map, money in two tones, and the four dimension hues as marks (never as text).
- Provisional matter (missing values, unverified, "to verify") is hatched or dashed, as plan notation marks it.

## Colors

Ink and paper carry the whole interface. The map's hues are borrowed from the Planzeichenverordnung, the interface adds the four dimension hues, and each hue stands for one kind of data.

### Primary
- **Drafting Ink** (ink): All text, the plan's rules and frames, the selected rank mark, the inked segmented cell, the primary button, the selected row's edge, focus outlines. On paper it reaches 17:1.
- **Pressed Ink** (ink-hover): Used only as the hover fill of the primary button.

### Secondary
- **Wohnbaufläche Rose** (rose): Text selection. In PlanZV this is the residential fill.
- **Rose Wash** (rose-wash): Kept as a token; the interface's selection now uses `select` (see Interface).
- **Demand Ramp** (demand-1 to demand-5): Five ordinal classes of parcel demand on the map hex layer (fill opacity 0.55, cell edges in paper at 70%), and the legend strip beneath it. The fill sits beneath the road layers, so streets stay readable over it. Classes break at the data's own quintiles. The ramp was checked as an ordinal sequence on paper.

- **Suitability Ramp** (suit-1 to suit-5): The location heat map (hub potential), as hexagons or as a heat map: red (the weakest scored hex) through orange and a saturated yellow (the middle of the score range) to green and a deep blue-green (the strongest), interpolated continuously over the score, not in classes. The yellow replaces an earlier grey midpoint, which read as empty. Hexagons use fill opacity 0.62, cell edges in paper at 70 %; the heat map is a smoothed raster of the same colours at up to 0.62 alpha that fades to transparent at the edge of the data; the legend bar shows the colours at 0.62 over paper. Both sit beneath the road layers. Knocked-out hexes (nature reserve, city forest, water) recede in ink-3 at 0.22. The green end leans blue and red and green differ in lightness, so all five stops keep ≥ 9.7 ΔE under simulated deutan and protan vision and ≥ 16.8 for normal vision. Lightness rises from red to yellow and falls from yellow to green. Its red is a map fill for "weaker place for a hub", not money, and it never sets text; green does not mean "already served". The shading shows hub potential (hexagons or heat map) or demand, never both.
### Tertiary
- **Extra-Cost Red** (cost): Extra cost per parcel, knock-out failures, the cost side of the break-even curve, the load-error frame. It reaches 6.4:1 on paper.
- **Saving Blue** (saving): A saving per parcel and the saving side of the break-even curve. It reaches 7.6:1 on paper.
- **Pedestrian Ochre** (ochre): Pedestrian zones on the map, drawn as a 1.5 px line over a 0.16 fill. It reaches only 3.1:1, so it is used for map marks only and never for text.
- **Route Green** (green): Main bike routes as a 2 px line, and protected land as a dashed line over a 0.1 fill. On the "Natur & Wald" layer the line style carries the class: nature reserves and Natura 2000 sites keep the dashed line over a 0.12 fill, landscape protection areas get a dotted line without fill (no knock-out), the city's own forest a solid 1 px edge over a 0.28 fill. Ochre and green pass all-pairs distinguishability.

### Neutral
- **Drafting Table** (table): Kept as a token; the full-bleed workspace no longer shows a margin around a frame.
- **Plan Paper** (paper): The main surface of the interface and the plan, plus tooltips, tags and inputs. On the map it is the label halo and the casing under the Geltungsbereich and the 1 km ring.
- **Paper Wash** (wash): The muted background behind the map's own hover states.
- **Secondary Ink** (ink-2): Secondary text, units, metadata and table heads. It reaches 6.5:1 on paper.
- **Faint Ink** (ink-3): Disabled and knocked-out symbols, the slider track hairline and scrollbars. It reaches only 3.3:1, so it is for large or non-text marks only.
- **Row Hairline** (rule): The plan's light rule, and the default border colour inside the map field. The interface uses `line` and `hair`.
- **Geltungsbereich Grey** (boundary): The thick dashed boundary of the selected catchment, the 3 km ring and the van tour line.
- **PlanZV basemap fills** (plan-residential, plan-green, plan-wood, plan-water, hatch-ground, hatch-line): These are the basemap colours, at plan-sheet strength; residential is laid at 0.9 opacity. Commercial, industrial, retail and railway land carries an 8×8 diagonal hatch (hatch-line on hatch-ground), drawn in code and handed to MapLibre on first request, so it ships without a sprite. At zoom 13 and above a 0.75 px hatch-line outline is added. The offline fallback style uses the same plan-water fill, so the sheet keeps its colours without a network.

### Interface
- **Panel** (panel #f7f7f4): The control surface: the sidebar's settings (weighting, scenario) and the dossier's participation strip. Inputs sit on paper over it.
- **Line** (line #d9d7d0): Structural divider between panels, sections and table columns.
- **Hair** (hair #e8e6e0): Row divider inside a list or table, and recessive chart grid lines.
- **Hover** (hover #f0efea): Hover fill of rows, ghost buttons and outline buttons.
- **Select** (select #ebeae4): The selected ranking row and comparison column. Always paired with the inked rank symbol (and in the ranking a 3 px ink edge), so selection never depends on the tint alone.

### Dimension code
One hue per scoring dimension, used as marks only (swatches, stacked bars, meters, slider ranges), never for text:
- **Logistics** (cat-logistics #6a45b5): Demand & bike productivity.
- **Infrastructure** (cat-infrastructure #1a7ea6): Feeder access & network.
- **Economics** (cat-economics #b07a0c): Cost & economics.
- **Community** (cat-community #b03f78): City fit & availability.
- **Sustainability** (cat-sustainability #4a7d22): CO₂ avoided; marks that one labelled row only and never stacks with the four.

The four were validated as an adjacent categorical set on paper (dataviz validator, 5 Dec 2026): all inside the lightness band, chroma ≥ 0.1, CVD ΔE ≥ 10.2, normal-vision ΔE ≥ 16.8, ≥ 3:1 against paper. None is a money tone or a heat-map stop. The sustainability green fails against the ochre under protanopia, which is why it only ever appears beside its text label. Stacked order is always demand, feeder, cost, city.

### Named Rules
**The Data-Role Rule.** Every hue on the sheet stands for data. Chrome, controls and structure use ink, paper and wash only. A new hue enters only as a new data role and must be checked against the existing ones.

**The Two-Tone Money Rule.** Money has two tones: red means extra cost (and knock-out), blue means saving. Green is a map context colour (bike routes, protected land, the city's forest) and never marks money.

**The One Selection Rule.** Select (#ebeae4) is the only highlight for "selected" in the interface, always paired with the inked rank symbol. On the map, selection is the inked Planzeichen and its open Nutzungsschablone.

**The Map Is Fixed Rule.** Map colours (ink, paper, rule, cost, saving, ochre, green, truck, ramps, PlanZV fills) keep their values; the interface adds tokens beside them and never changes them.

## Typography

**Interface:** IBM Plex Sans (400, 500, 600; self-hosted via @fontsource, so it works offline)
**Plan lettering:** Barlow Semi Condensed (400–700; self-hosted)

**Character:** Plex is an engineered grotesque with clear tabular figures; it reads at 12–14 px on a projector and keeps columns of euros and points aligned. Barlow Semi Condensed stays what it was: the draughtsman's stencil for everything drawn on the plan. The two are clearly distinct (normal width against condensed), and each has one job. The `.plan-scope` class on the map field sets Barlow at the map's original base size (0.9375rem / 1.4); map popups use the tooltip's `plan` variant.

### Hierarchy (interface)
- **Wordmark** (600, 1rem): "Hamm Hub" beside the hub mark (a circle in a ring, the plan symbol of a designated hub). Header only.
- **Hero** (500, 2.125rem): The two governing figures in the dossier: points and € per bike parcel (cost red or saving blue). Proportional figures.
- **Title** (600, 1.25rem, balanced wrap): The open site's name.
- **Lead** (600, 1rem, tabular): Points in ranking rows and in the comparison.
- **Body** (400, 0.875rem): Section heads (600), site names in the ranking (500), key-value rows, notes (capped at 60ch).
- **Meta** (400, 0.8125rem): Control labels, slider values, strengths and weaknesses, the toolbar and legend.
- **Caption** (400, 0.75rem): Column heads, supporting explanations, data sources, badges.
- **Micro** (400, 0.6875rem, tabular): Chart ticks, ramp labels, the robust tag.

Section heads are sentence case in body 600. There are no tracked capitals and no eyebrow labels.

### Named Rules
**The Two Jobs Rule.** Plex for the interface, Barlow for the plan. A rank symbol is plan lettering wherever it appears (ranking, legend, dossier, comparison), so the number in a list is the same mark as on the map.

**The Column Figures Rule.** Every figure in a column or a ruled row uses tabular figures. The two hero figures stay proportional, because they stand alone.

## Layout

On screens 1024 px and wider the workspace fills the viewport and nothing scrolls outside it. A 48 px header runs across the top: wordmark, a hairline, the workspace (what · where), then the data date and DE | EN on the right.

Below it are three columns divided by `line` rules:

1. **Planning sidebar, 384 px.** Settings on the panel surface: *Weighting* (profiles, the score-composition bar, four colour-coded sliders) and *Scenario* (numbers from, who uses the hub, assumptions behind a disclosure). Each section folds from its head; folded, the head carries a one-line summary of what is set. Below 880 px of viewport height (the 1280 × 760 projector) the scenario starts folded so the ranking stays in view. The settings area is capped at 64 vh and scrolls; the ranking fills the rest on paper and scrolls on its own.
2. **Map column, fluid.** A toolbar row (shading, layer switches with their keys, "Place a hub"), the map field (at least 300 px tall), the legend band (folded to one line: legend toggle, the active key, the scale strip), and the compare tray when sites are pinned. When the column is narrower than 52 rem (container query), the toolbar puts shading and "Place a hub" on the first row and the layer switches on a second; the folded legend drops weighting and date (kept for screen readers) before it squeezes the key.
3. **Site dossier, 400 px**, only while a site is open. It folds to a 48 px rail (rank symbol, points, the name set vertically) so the map gets its width back; picking another site opens it again. MapLibre's own resize handling follows the field.

Below 1024 px the workspace is in normal flow and stacks in task order: map, ranking, dossier (while a site is selected), settings. The map field is half the viewport height. The dossier's action bar sticks to the bottom of the viewport while it is in view. Below 768 px the header subtitle is hidden. On coarse pointers every button, radio, slider and checkbox is at least 44 px.

Spacing follows a 4 px rhythm. Sidebar gutters are 16 px, dossier gutters 20 px; rows are padded 6–10 px vertically.

**The Plan Sheet Rule.** Layer controls sit in one row above the map field; the legend and the scale sit in one band beneath it. Do not float a legend, a layer panel or a scale over the map.

**The Field First Rule.** The band yields to the drawing, never the reverse: it is capped and scrolls, and it folds to one line when the legend is closed or the compare tray needs the height. The field keeps its 300 px minimum.

## Elevation & Depth

Everything is flat. There are no box shadows anywhere; even MapLibre's control shadow is forced to none. In the interface, grouping comes from surfaces (panel against paper) and two line weights: `hair` between rows, `line` between sections and columns. A 1 px ink line marks the top of the compare tray. Ink lines otherwise belong to the plan: map tags, popups, zoom controls and plan symbols keep their 1 px ink frames. The one soft edge in the system is the paper halo behind map lettering.

On the map, stacking is fixed: knocked-out site symbols lowest (1), other sites (2), the selected site (3), and the map controls and attribution above them all (5), so a symbol never covers a control.

## Shapes

Corners are restrained: 3 px on controls (buttons, segmented strips, slider thumbs, tooltips), 2 px on tags and swatches, square on panels, sections and tables. Everything drawn on the map stays square as before: tags, popups, zoom controls, attribution. A circle is used only for a plan point symbol: a site (rank mark), a new hub, a stop or a curve marker. A bottleneck from the traffic report is a small inked square turned 45°. Line style carries meaning: solid for what is fixed, dashed for boundaries and provisional matter (to verify, unverified position, model estimate), hatched for missing values, and a dotted underline for figures that explain themselves.

## Components

### Buttons
- **Primary:** Ink fill, paper text, body 500, 36 px tall, 3 px corner; the 16 px icon leads the label. Hover pressed ink, active black.
- **Outline:** Paper with a 70 % ink border; hover fills `hover` and inks the border; pressed (pinned, placing a hub) fills `select`.
- **Ghost:** Transparent, ink-2 icon; hover fills `hover`. Used for close, fold and remove.
- **Plan:** The square ghost button drawn on the map itself (the × on a new hub's tag); it keeps the map's look.
- **Disabled:** 45 % opacity with a not-allowed cursor. **Focus:** a 2 px ink outline offset 2 px, everywhere.

### Segmented Control
One strip replaces tabs, radio pills and toggles: profiles, evidence, participation, shading and DE | EN. Paper cells separated by 1 px gaps over a faint ink ground, 70 % ink border, 3 px outer corner, 32 px tall. The chosen cell is inked; other cells are ink-2 and hover to `hover`. Radix provides roving focus and arrow keys.

### Slider
A 3 px track at 12 % ink, the range in its dimension's colour (ink for scenario sliders), a 14 px square paper thumb with a 1.5 px ink border and a 3 px corner. Hover and focus grow the thumb slightly. The value sits beside it in tabular figures.

### Check box
The layer switches use a 16 px ink-bordered square with a 3 px corner; checked is inked with a paper tick. Each switch carries its layer's key drawn in the layer's own style (truck line, nature boundary, traffic band).

### Tooltip and Explain
- **Explain figure:** Any computed figure carries a dotted underline (1.5 px, currentColor at 50 %) and a help cursor; its working opens on hover or keyboard focus after 150 ms.
- **Tooltip (`ui`):** Paper, 80 % ink border, 3 px corner, meta lettering, 8 × 12 px padding, 320 px wide, no arrow, no shadow.
- **Map popup (`plan`, the default):** Unchanged plan style: plan lettering, square, 1 px ink frame, 300 px. Logistics and bottleneck tooltips use it.

### Dimension code
- **Score composition:** An 8 px bar under the profiles, split by the four normalised weights with 2 px gaps; it is what share of the 100 points each dimension can earn.
- **Row bar:** In each ranking row, a 44 × 4 px bar under the points: the site's points per dimension on a 0–100 track. The dossier repeats it full width under the hero score, the comparison beside each score.
- **Swatch:** A 10 px square with a 2 px corner beside a dimension's name; hatched when its weight is 0, and the label adds "not counted".

### Ranking table
Columns: rank symbol, site (name in body 500, two lines at most, full name on hover; type or knock-out reason below in caption, robust tag, pin), points (lead, tabular, with the row bar), € per parcel (meta 500, tabular, cost red or saving blue; ink-2 for knocked-out sites). Column heads are caption ink-2 above a `line` rule; rows are divided by `hair` and span the sidebar's full width. Hover fills `hover`; the selected row fills `select`, gets a 3 px ink edge and the inked rank symbol, the same mark the map shows. Rows travel to their new rank on a re-weighting. Arrow keys, Home and End step through the ranking.

### Site dossier
Read top to bottom: rank symbol and "Rank n of m" (for a hex opened from the map, which has no rank: the hexagon symbol and "Not in the top 5 · better than p % of hexes") with fold and close; the name; type, area, owner and residents in the catchment; badges (robust solid ink, knock-out failed in cost red, to verify and unverified position dashed). Then two hero cells: points out of 100 with the composition bar, and € per bike parcel marked "Model estimate". Below them, on the panel surface, *who uses the hub* (the same state as the sidebar control, next to the figure it moves) and the rest of the scenario. Then *Feasibility* (status in words, the six knock-outs as a 3-column grid with hairline gaps), the plots within 300 m (hairline rows, nearest first), strengths and weaknesses (+ in ink, − in cost red), *Why rank n* (one meter per dimension in its colour, every criterion behind a disclosure), *Economics* (tagged "Model estimate" with a dashed border; grouped into costs and savings, operations, sustainability), *What it would take* with the break-even curve and the Monte Carlo line, and *Data and limitations* (unverified position, knock-outs to verify, criteria without a value, scores relative to the other hexes; then the note that a hex is an area, not a plot). The action bar (pin to compare, show on map) sticks to the foot.

### Compare tray
Columns for up to four pinned sites, divided by `line` rules, the label column sticky. Head cells carry the rank symbol and the name; the selected site's column is `select`. Rows: points with the row bar, rank under each weighting as a 2 × 2 grid, the four dimensions (figure and a bar in the dimension's colour), € per parcel, the 7-year balance, CO₂ over 7 years, strengths and weaknesses.

### Badges and Tags
A 1 px border, 2 px corner, caption 500, 1 × 6 px padding. Robust is solid ink. A knock-out failure uses cost red. "To verify", unverified position and "Model estimate" use a dashed ink-2 border.

### Planzeichen (Rank Mark)
The site symbol, shared by the ranking table, the map, the legend, the dossier and the comparison, always in plan lettering: a circle with a 1.5 px ink border and its bold tabular rank. The numeral is about 46% of the diameter. On the map the diameter scales from 26 to 38 px with demand; in the table it is a fixed 26 px. Selected is ink with paper numerals. Knocked out is a dashed ink-3 ring around an X. A network hub adds a second ring 2 px outside. A hex opened from the map has no rank, so it takes no circle: a ruled hexagon of the same size and 1.75 px ink stroke (ink fill when selected), the shape it has on the map. On the map the open hex is outlined in 3 px ink over a 6 px paper casing, heavier than the 2 px hover edge.

### Nutzungsschablone
The signature tag. On the map it sits 8 px from its Planzeichen and is placed by collision: after every map move, each site's tag opens right, left, below or above (in that preference), on the first side that covers no other site symbol, no map control and stays inside the field; failing that, the side that covers least. It shows on hover or focus and stays open for the selected site. It is shown on screens 1024 px and wider only. It is a paper box with a 1 px ink border and a 230 px maximum width, ruled like the B-Plan key. The site name sits on top. Below it are two cells (rank and points) divided by an ink rule. Below those, a ruled line gives € per bike parcel in cost or saving. In the site entry the same Schablone grows to full width, with the display-score points on the left and the display € figure on the right. It is announced to screen readers through a polite live region.

### Geltungsbereich
The selected site's 2 km catchment is drawn as the plan's "Grenze des räumlichen Geltungsbereichs". It is a 5 px boundary-grey line with a 2.2 by 1.1 dash on a 9 px paper casing (90% opacity), over an ink wash at 3.5%. Around it sit the 1 km ring (1.25 px dashed ink on a 4 px paper casing) and the 3 km ring (1 px boundary grey). The casings keep both boundaries legible over the demand fill. When the selection changes, it draws itself in around the ring over 420 ms with an ease-out cubic curve. Under reduced motion it appears at once.

### Festsetzungen (K.o.) Grid
The dossier's feasibility grid: three columns with 1 px gaps over `line`, a 3 px outer corner. Each cell holds a 14 px Lucide check, X or question mark (stroke 2.5) and the requirement name in caption. A failed cell turns cost red over a 5 % cost wash. An unknown cell uses an ink-2 question mark. The section head states the result in words (meets all six, n of 6 to verify, fails: …).

### Schriftfeld and Maßstabsleiste
The title block is a 252 px ruled key-value grid: a bold title, then weighting, data date and scale. The scale is written as 1 : n in tabular figures above the Maßstabsleiste. When the band folds, the same three values run on one line after an ink rule, with the Maßstabsleiste beside the ratio; their labels stay for screen readers. The Maßstabsleiste is a 6 px bar of four alternating ink and paper segments with a 1 px ink border. Its length snaps to a round distance of at least 64 px.

### Map Chrome
The layer toolbar is one ruled row above the field: checkboxes in body-small lettering with an ink accent, then the network size as a small segmented control. Zoom controls are 34 px square paper buttons in a 1 px ink box, divided by ink rules, stacked above the site symbols. A north arrow is drawn as a half-inked plan arrow with an N. Compass, rotation and pitch are off. Attribution is compact and squared. Point labels are 0.75rem 600 ink with a paper halo beside a 10 px square marker.

### Motion
Two moves are choreographed. First, ranking rows travel to their new rank on a profile switch (FLIP, 260 ms, cubic-bezier(0.16, 1, 0.3, 1)); the composition and row bars resize with them over 200 ms. Second, the Geltungsbereich draws in (420 ms, ease-out cubic). Both are instant under reduced motion. The rest is state feedback: 150 ms colour transitions on hover, a 150 ms disclosure chevron rotation (right when folded, down when open) and a slight slider-thumb growth on hover and focus. Under reduced motion all transitions are effectively instant. Map camera moves (fly to a site, 900 ms; keep the selection in view, 600 ms) are navigation, not decoration. Nothing else moves.

## Do's and Don'ts

### Do:
- **Do** leave the map as it is drawn: its colours, lettering (`.plan-scope`), popups (`plan` tooltip), tags and controls. Restyle only the chrome around it.
- **Do** separate the interface with `hair` (rows) and `line` (sections, columns); keep ink lines for the plan and the compare tray's top.
- **Do** use the dimension colour code for every per-dimension mark, in the fixed order demand, feeder, cost, city, and always beside a text label or a legend.
- **Do** give every computed figure its working: the dotted-underline Explain treatment, on hover or keyboard focus.
- **Do** set figures in columns and rows with tabular figures; leave the two hero figures proportional.
- **Do** mark estimates and provisional matter: "Model estimate" (dashed tag) on model outputs, dashed for "to verify" and unverified positions, hatched for missing values.
- **Do** put new map layers' keys into the legend band below the field, drawn in the layer's own style, and give a new layer switch its key in the toolbar.
- **Do** keep motion to the two choreographed moves and 150 ms state feedback; instant under reduced motion.

### Don't:
- **Don't** build a white GIS dashboard with blue dots, soft cards and KPI tiles.
- **Don't** use box shadows, blur, glass or gradients as decoration.
- **Don't** add a dark theme. The use scene is daylight offices and a projector.
- **Don't** set interface text in Barlow or map lettering in Plex; don't add a third family, an italic or a serif.
- **Don't** use colour for chrome. A new hue must be a data role, checked against the dimension code, the money tones and the heat map; never ochre or green for money.
- **Don't** set text in a dimension colour, or small text in ink-3 (#8c8c8c, 3.3:1).
- **Don't** use tracked capitals or eyebrow labels; section heads are sentence case.
- **Don't** float the legend, the layer controls or the scale over the map, or cover it with a permanent panel.