---
name: Hamm Hub
description: Shared micro-hub site planning for Hamm, drawn as a Bebauungsplan sheet.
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
typography:
  display:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "3.25rem"
    fontWeight: 700
    lineHeight: 1.02
  display-score:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 700
    lineHeight: 1
  headline:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.25
  wordmark:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.24em"
  body:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
  body-sm:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.375
  ui:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1
  figure:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.4
    fontFeature: "tnum"
  label:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.14em"
  table-head:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.08em"
  micro:
    fontFamily: "Barlow Semi Condensed, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "tnum"
rounded:
  none: "0px"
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
    typography: "{typography.ui}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.wash}"
  button-outline-pressed:
    backgroundColor: "{colors.rose-wash}"
  button-ghost:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    size: "32px"
  segmented-cell:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.none}"
    padding: "0 8px"
    height: "36px"
  segmented-cell-on:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  slider-thumb:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.none}"
    size: "16px"
  slider-thumb-hover:
    backgroundColor: "{colors.rose}"
  tooltip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.none}"
    padding: "8px 10px"
    width: "300px"
  rank-mark:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.planzeichen}"
    size: "26px"
  rank-mark-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  rank-mark-ko:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-3}"
  ranking-row-selected:
    backgroundColor: "{colors.rose-wash}"
    textColor: "{colors.ink}"
  ranking-row-hover:
    backgroundColor: "{colors.wash}"
  schablone:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.none}"
    padding: "4px 8px"
    width: "230px"
  badge:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
---

# Design System: Hamm Hub

## Overview

**Creative North Star: "The Bebauungsplan Sheet"**

Hamm Hub is drawn as a German land-use plan drawn to the Planzeichenverordnung. The screen is one plan sheet: paper inside a double frame, lying on a grey drafting table. Sites are plan entries in plan notation: circle Planzeichen carrying their rank, each with a Nutzungsschablone (the plan's ruled key-value tag). The selected site's 2 km bike catchment is drawn as the plan's thick dashed Geltungsbereich. The basemap is redrawn in PlanZV colours: rose Wohnbaufläche, hatched Gewerbe and rail land, green Grünfläche, blue water. Below the drawing field, as on a real sheet, sit the Planzeichenerklärung (legend) and the Schriftfeld (title block) with its Maßstabsleiste.

The density is a planner's working sheet, not a pitch slide: three columns of ruled tables, meters and key-value rows, every figure set in technical lettering and every computed figure one hover away from its working. Structure comes from 1 px ink rules alone. There is no radius, no box shadow and no tinted card. Colour carries data only. Every hue is a PlanZV fill or a money status; the chrome is ink on paper.

The system is light only, set by where it is used: planners at office desks in daylight and a jury in front of a projector. It deliberately refuses the category default of a white GIS dashboard with blue dots, soft cards and KPI tiles.

**Key Characteristics:**
- Plan paper in a double ink frame on drafting-table grey; light only.
- 1 px ink rules divide everything; 0 radius, no box shadows.
- One typeface, Barlow Semi Condensed, used as technical lettering: tracked capitals for section heads, tabular figures in columns.
- Colour is reserved for data roles: the PlanZV rose demand ramp, context ochre and green, red for cost and knock-out, blue for saving. Signed truck routes keep the orange-red of the city's own LKW-Routenplan (`truck`), so they read as that plan does; it is lighter and more orange than cost red.
- Traffic volumes (Verkehrsbericht 2018) take no hue: a band in ink at 16 % whose width is proportional to vehicles per day, with an ink core at 50 % for the through-traffic share. Width carries the magnitude, so the hue budget stays as it is, and the truck routes stay legible on top.
- Signature devices: the Nutzungsschablone, the Geltungsbereich and the PlanZV basemap.
- Provisional matter (mock data, unverified, "to verify") is hatched or dashed, as plan notation marks it.

## Colors

Ink and paper carry the whole interface. The few hues are borrowed from the Planzeichenverordnung and each one stands for one kind of data.

### Primary
- **Drafting Ink** (ink): All text, every rule and frame line, the selected rank mark, the inked segmented cell, the primary button, meter bars, focus outlines. On paper it reaches 17:1.
- **Pressed Ink** (ink-hover): Used only as the hover fill of the primary button.

### Secondary
- **Wohnbaufläche Rose** (rose): Text selection, and the hover and focus fill of a slider thumb. In PlanZV this is the residential fill.
- **Rose Wash** (rose-wash): The single selection highlight: the selected ranking row, the selected compare-tray column and a pressed outline button.
- **Demand Ramp** (demand-1 to demand-5): Five ordinal classes of parcel demand on the map hex layer (fill opacity 0.55, cell edges in paper at 70%), and the legend strip beneath it. The fill sits beneath the road layers, so streets stay readable over it. Classes break at the data's own quintiles. The ramp was checked as an ordinal sequence on paper.

- **Suitability Ramp** (suit-1 to suit-5): The location heat map (hub potential), as hexagons or as a heat map: red (the weakest scored hex) through orange and a saturated yellow (the middle of the score range) to green and a deep blue-green (the strongest), interpolated continuously over the score, not in classes. The yellow replaces an earlier grey midpoint, which read as empty. Hexagons use fill opacity 0.62, cell edges in paper at 70 %; the heat map is a smoothed raster of the same colours at up to 0.62 alpha that fades to transparent at the edge of the data; the legend bar shows the colours at 0.62 over paper. Both sit beneath the road layers. Knocked-out hexes (nature reserve, city forest, water) recede in ink-3 at 0.22. The green end leans blue and red and green differ in lightness, so all five stops keep ≥ 9.7 ΔE under simulated deutan and protan vision and ≥ 16.8 for normal vision. Lightness rises from red to yellow and falls from yellow to green. Its red is a map fill for "weaker place for a hub", not money, and it never sets text; green does not mean "already served". The shading shows hub potential (hexagons or heat map) or demand, never both.
### Tertiary
- **Extra-Cost Red** (cost): Extra cost per parcel, knock-out failures, the cost side of the break-even curve, the load-error frame. It reaches 6.4:1 on paper.
- **Saving Blue** (saving): A saving per parcel and the saving side of the break-even curve. It reaches 7.6:1 on paper.
- **Pedestrian Ochre** (ochre): Pedestrian zones on the map, drawn as a 1.5 px line over a 0.16 fill. It reaches only 3.1:1, so it is used for map marks only and never for text.
- **Route Green** (green): Main bike routes as a 2 px line, and protected land as a dashed line over a 0.1 fill. On the "Natur & Wald" layer the line style carries the class: nature reserves and Natura 2000 sites keep the dashed line over a 0.12 fill, landscape protection areas get a dotted line without fill (no knock-out), the city's own forest a solid 1 px edge over a 0.28 fill. Ochre and green pass all-pairs distinguishability.

### Neutral
- **Drafting Table** (table): The page behind the sheet. It shows only in the 9 px margin around the frame.
- **Plan Paper** (paper): The sheet itself, plus tooltips, tags and inputs. On the map it is the label halo and the casing under the Geltungsbereich and the 1 km ring.
- **Paper Wash** (wash): The second neutral layer. It fills hover states, slider and meter tracks, and the muted background.
- **Secondary Ink** (ink-2): Secondary text, units, metadata and table heads. It reaches 6.5:1 on paper.
- **Faint Ink** (ink-3): Disabled and knocked-out symbols, the slider track hairline and scrollbars. It reaches only 3.3:1, so it is for large or non-text marks only.
- **Row Hairline** (rule): The light rule between rows inside a table or list. Ink rules are kept for structure.
- **Geltungsbereich Grey** (boundary): The thick dashed boundary of the selected catchment, the 3 km ring and the van tour line.
- **PlanZV basemap fills** (plan-residential, plan-green, plan-wood, plan-water, hatch-ground, hatch-line): These are the basemap colours, at plan-sheet strength; residential is laid at 0.9 opacity. Commercial, industrial, retail and railway land carries an 8×8 diagonal hatch (hatch-line on hatch-ground), drawn in code and handed to MapLibre on first request, so it ships without a sprite. At zoom 13 and above a 0.75 px hatch-line outline is added. The offline fallback style uses the same plan-water fill, so the sheet keeps its colours without a network.

### Named Rules
**The Data-Role Rule.** Every hue on the sheet stands for data. Chrome, controls and structure use ink, paper and wash only. A new hue enters only as a new data role and must be checked against the existing ones.

**The Two-Tone Money Rule.** Money has two tones: red means extra cost (and knock-out), blue means saving. Green is a map context colour (bike routes, protected land, the city's forest) and never marks money.

**The One Selection Rule.** Rose wash is the only highlight for "selected". Nothing else uses a tinted background.

## Typography

**Display Font:** Barlow Semi Condensed (with system-ui, sans-serif)
**Body Font:** Barlow Semi Condensed (with system-ui, sans-serif)

**Character:** One condensed grotesque, self-hosted at 400, 500, 600 and 700, used the way a draughtsman uses a lettering stencil. It is narrow enough to fit ruled columns and plain enough to read on a projector. Hierarchy comes from weight, size and tracked capitals, never from a second family.

### Hierarchy
- **Display** (700, 3.25rem, 1.02): The hero € per parcel figure in the site entry, coloured cost or saving. Proportional figures.
- **Display Score** (700, 2.5rem, 1): The site's points beside the hero figure, followed by "/ 100" in ink-2. Proportional figures.
- **Headline** (700, 1.375rem, 1.25, balanced wrap): The open site's name in the entry header.
- **Wordmark** (700, 1.375rem, 1, 0.24em, uppercase): HAMM HUB in the header strip. It appears there only.
- **Body** (400, 0.9375rem, 1.4): The base size for ranking and compare tables, economics rows and notes. Notes are capped at 60ch.
- **Body Small** (400, 0.875rem): Metadata, slider labels, strengths and weaknesses, and the layer toolbar.
- **Caption** (400, 0.8125rem, 1.375): The legend band, the Schriftfeld, tooltips, the map Nutzungsschablone and footnotes in ink-2.
- **UI** (600, 0.9375rem): Button and segmented-cell labels.
- **Figure** (600, 0.9375rem, tabular): Values in key-value rows, meter figures and score columns.
- **Label** (600, 0.75rem, 0.14em, uppercase): Section heads such as Gewichtung, Rangfolge, Festsetzungen and Planzeichenerklärung. Each one is the heading element itself.
- **Table Head** (600, 0.75rem, 0.08em, uppercase, ink-2): Column heads in the ranking table. The inline Robust tag uses the same tracking at 0.6875rem.
- **Micro** (400, 0.6875rem, tabular): Scale-bar distance, demand class breaks and chart axis ticks.

### Named Rules
**The Technical Lettering Rule.** There is one family. Weight steps 400, 600 and 700 carry the hierarchy, and tracked capitals mark a section. There is no second typeface, italic or serif.

**The Column Figures Rule.** Every figure that sits in a column or a ruled row uses tabular figures. The two hero figures (points and € per parcel) stay proportional, because they stand alone.

## Layout

The viewport holds one sheet. On screens 1024 px and wider, the sheet is fixed 9 px inside the viewport and nothing scrolls outside it. A header strip sits across the top. Below it are three columns: 380 px on the left (weighting and scenario controls above the ranking table), a fluid centre, and 400 px on the right (the site entry, with its action bar sticky at its foot and the compare tray beneath). The right column exists only while a site is open; with no site open, the map takes its width, and there is no placeholder text. Each column scrolls on its own. Ink rules separate the columns. There are no gaps.

The centre column is built like the drawing area of a plan: a ruled layer toolbar row, then the drawing field, then the sheet band. The drawing field keeps at least 300 px of height at desktop widths (half the viewport height when stacked). The sheet band holds the Planzeichenerklärung beside the Schriftfeld. It is capped at 26% of the viewport height and scrolls inside itself. It starts folded to one line: the legend head, the colour key of the active hex layer, and an inline Schriftfeld (weighting · data date · 1 : n with the Maßstabsleiste). It folds again while the compare tray shows its table. Opened, the legend is kept short: one row of site symbols (with catchment keys only while a site is open), one row per active layer, and no keys for the basemap fills. Longer explanations sit behind Explain figures.

The site entry reads top to bottom as a plan entry: the Nutzungsschablone (points with rank, and the € per parcel hero), the scenario line, the four dimension meters, strengths and weaknesses, a disclosure holding every criterion, the Festsetzungen grid, the economics key-value table, "what it would take" with the break-even curve and the Monte Carlo line, and the note.

Below 1024 px the sheet sits in normal flow with a 9 px margin and a minimum height of the viewport. The columns stack in task order: map, ranking, site entry (while a site is selected), controls. Below 1024 px the map Nutzungsschablone is hidden; the site entry carries it. The legend starts collapsed below 1024 px and the band is no longer capped. Below 640 px the Schriftfeld moves under the legend. Below 768 px the header subtitle is hidden. On coarse pointers every button, radio, slider and checkbox is at least 44 px.

Spacing follows a tight 4 px rhythm. Rows are padded 4 to 6 px vertically. Panel gutters are 16 px. Sections open with 10 to 12 px above their caps head and close with 12 to 16 px. Cells inside ruled grids use 8 px horizontal padding.

**The Plan Sheet Rule.** The drawing field is framed the way a plan is. Layer controls sit in one ruled row above it. The Planzeichenerklärung and the Schriftfeld (title, weighting, data date, scale 1 : n with its Maßstabsleiste) sit in one ruled band beneath it. Do not float a legend, a layer panel or a scale over the map.

**The Field First Rule.** The band yields to the drawing, never the reverse: it is capped and scrolls, and it folds to one line when the legend is closed or the compare tray needs the height. The field keeps its 300 px minimum.

## Elevation & Depth

The sheet is flat. There are no box shadows anywhere; even MapLibre's control shadow is forced to none. Depth and grouping come from line weight. Hairline rule (#cfccc5) separates rows within a group. A 1 px ink line separates sections, columns and cells. A 2 px ink line marks the top of the compare tray. The sheet border is 1 px ink with a 2 px ink outline offset 3 px, the plan's double frame. The one soft edge in the system is the paper halo behind map lettering: MapLibre's text halo, and a matching text-shadow on point labels. Plan lettering over a drawing needs it. Map lines that must read over the demand fill get a hard paper casing instead: a broader paper line drawn beneath them.

On the map, stacking is fixed: knocked-out site symbols lowest (1), other sites (2), the selected site (3), and the map controls and attribution above them all (5), so a symbol never covers a control.

**The Ink-Line Depth Rule.** Layers are separated by drawn lines, never by shadow or blur. Heavier means more structural: rule, then 1 px ink, then 2 px ink, then the double frame.

## Shapes

All corners are square: every Tailwind radius token resolves to 0, and MapLibre controls and attribution are squared to match. There is one shape exception, and it belongs to the world. A site is a circle Planzeichen (rank mark), which is fully round. A network hub carries a second concentric ring, as plan notation encloses a designated area. Tour stops and the break-even markers are small circles as well. Line style carries meaning: solid lines for what is fixed, dashed lines for boundaries and provisional matter, and a dotted underline for figures that explain themselves.

**The Square-Except-Planzeichen Rule.** Every box, button, field, tag and tooltip has 0 radius. A circle is used only for a point symbol on the plan: a site, a stop or a curve marker. A bottleneck from the traffic report is a small inked square turned 45° (a diamond), so it never reads as a site.

## Components

### Buttons
Square, ink-ruled and decisive.
- **Shape:** Square (0 radius), 1 px ink border.
- **Primary:** Ink fill with paper text, UI lettering at 600, 36 px tall with 12 px side padding. The 16 px icon leads the label. Hover fills with pressed ink. The colour transition takes 150 ms.
- **Outline:** Paper fill with an ink border. Hover fills with wash. When pressed (the pinned state), the fill is rose wash.
- **Ghost:** A transparent border. Hover fills with wash. It is used for the 28 to 32 px icon remove buttons in the compare tray.
- **Disabled:** 45% opacity with a not-allowed cursor.
- **Focus:** A 2 px ink outline offset 2 px, the same everywhere.

### Segmented Control
A single ruled strip replaces tabs, radio pills and toggles. Profiles, evidence, participation, network size and DE|EN all use it.
- **Style:** A paper strip in a 1 px ink border. Cells are divided by ink rules and set in UI lettering, 36 px tall (32 px for the small size).
- **State:** The chosen cell is inked (ink fill, paper text). Hover fills with wash. Radix provides roving focus and arrow keys.

### Slider
A ruled scale.
- **Style:** A 1 px ink-3 track, a 3 px ink range, and a 16 px square paper thumb with a 2 px ink border. The value is written beside it in tabular figures.
- **Hover / Focus:** The thumb fills with rose.

### Tooltip and Explain
- **Explain figure:** Any computed figure carries a dotted underline (1.5 px, currentColor at 55%, 0.18em offset) and a help cursor. Its working opens on hover or keyboard focus, after a 150 ms delay.
- **Tooltip:** A paper box with a 1 px ink border, caption lettering, padding of 8 by 10 px and a 300 px maximum width. It has no arrow and no shadow.

### Tables and Rows
- **Ranking table:** Fixed columns: rank mark, name, points and € per parcel. Column heads use the table-head style above a 1 px ink rule, and rows are divided by hairlines. Hover fills a row with wash; the selected row is rose wash. € values are coloured cost or saving. Knocked-out rows dim to ink-2 or ink-3.
- **Key-value rows:** The label sits left and the figure right. The figure uses tabular 600, the row is divided by a hairline, and the figure is usually an Explain figure.
- **Meter:** Label, a 96 px bar and a 76 px tabular figure. The bar is a wash track with an ink fill set to the share of the maximum. A missing value shows a hatched track and a word, never a zero bar.
- **Compare tray:** Columns for up to four pinned sites, divided by ink rules. The selected site's column head is rose wash.

### Badges and Tags
- **Style:** A 1 px border with no fill, 600 weight, 0.04em tracking and 2 by 6 px padding.
- **Variants:** Robust is solid ink. A knock-out badge uses a cost border and cost text. "To verify" and unverified location use a dashed ink border. The Testdaten (mock data) tag in the header leads with a hatched cell.

### Planzeichen (Rank Mark)
The site symbol, shared by the ranking table, the map and the legend: a circle with a 1.5 px ink border and its bold tabular rank. The numeral is about 46% of the diameter. On the map the diameter scales from 26 to 38 px with demand; in the table it is a fixed 26 px. Selected is ink with paper numerals. Knocked out is a dashed ink-3 ring around an X. A network hub adds a second ring 2 px outside.

### Nutzungsschablone
The signature tag. On the map it sits 8 px from its Planzeichen and is placed by collision: after every map move, each site's tag opens right, left, below or above (in that preference), on the first side that covers no other site symbol, no map control and stays inside the field; failing that, the side that covers least. It shows on hover or focus and stays open for the selected site. It is shown on screens 1024 px and wider only. It is a paper box with a 1 px ink border and a 230 px maximum width, ruled like the B-Plan key. The site name sits on top. Below it are two cells (rank and points) divided by an ink rule. Below those, a ruled line gives € per bike parcel in cost or saving. In the site entry the same Schablone grows to full width, with the display-score points on the left and the display € figure on the right. It is announced to screen readers through a polite live region.

### Geltungsbereich
The selected site's 2 km catchment is drawn as the plan's "Grenze des räumlichen Geltungsbereichs". It is a 5 px boundary-grey line with a 2.2 by 1.1 dash on a 9 px paper casing (90% opacity), over an ink wash at 3.5%. Around it sit the 1 km ring (1.25 px dashed ink on a 4 px paper casing) and the 3 km ring (1 px boundary grey). The casings keep both boundaries legible over the demand fill. When the selection changes, it draws itself in around the ring over 420 ms with an ease-out cubic curve. Under reduced motion it appears at once.

### Festsetzungen (K.o.) Grid
A three-column ruled grid made with 1 px gaps over ink. Each cell holds a 16 px Lucide check, X or question mark (stroke 2.25) and the requirement name. A failed cell turns cost red. An unknown cell uses an ink-2 question mark.

### Schriftfeld and Maßstabsleiste
The title block is a 252 px ruled key-value grid: a bold title, then weighting, data date (with a mock note) and scale. The scale is written as 1 : n in tabular figures above the Maßstabsleiste. When the band folds, the same three values run on one line after an ink rule, with the Maßstabsleiste beside the ratio; their labels stay for screen readers. The Maßstabsleiste is a 6 px bar of four alternating ink and paper segments with a 1 px ink border. Its length snaps to a round distance of at least 64 px.

### Map Chrome
The layer toolbar is one ruled row above the field: checkboxes in body-small lettering with an ink accent, then the network size as a small segmented control. Zoom controls are 34 px square paper buttons in a 1 px ink box, divided by ink rules, stacked above the site symbols. A north arrow is drawn as a half-inked plan arrow with an N. Compass, rotation and pitch are off. Attribution is compact and squared. Point labels are 0.75rem 600 ink with a paper halo beside a 10 px square marker.

### Motion
Two moves are choreographed. First, ranking rows travel to their new rank on a profile switch (FLIP, 260 ms, cubic-bezier(0.16, 1, 0.3, 1)). Second, the Geltungsbereich draws in (420 ms, ease-out cubic). Both are instant under reduced motion. The rest is state feedback: 150 ms colour transitions on hover, and a 150 ms disclosure chevron rotation. Map camera moves (fly to a site, 900 ms; keep the selection in view, 600 ms) are navigation, not decoration. Nothing else moves.

## Do's and Don'ts

### Do:
- **Do** separate everything with drawn lines: hairline (#cfccc5) within a group, 1 px ink between sections and cells, 2 px ink for the tray top, and the double frame for the sheet.
- **Do** keep every corner at 0 radius. Use a circle only for a plan point symbol (site Planzeichen, tour stop, curve marker).
- **Do** give every computed figure its working: the dotted-underline Explain treatment opening on hover or keyboard focus.
- **Do** set figures in columns and rows with tabular figures, and leave the two hero figures proportional.
- **Do** mark provisional matter as a plan marks it: diagonal hatch for mock data and missing values, dashed borders for "to verify" and unverified locations.
- **Do** put new map layers' keys into the Planzeichenerklärung band below the field, with a swatch or line key drawn in the layer's own style.
- **Do** lay a paper casing under any map line that must read over the demand fill (9 px under the Geltungsbereich, 4 px under the 1 km ring).
- **Do** keep motion to the two choreographed moves (rank travel 260 ms, boundary draw-in 420 ms), make both instant under reduced motion, and keep 150 ms colour feedback.

### Don't:
- **Don't** build a white GIS dashboard with blue dots, soft cards and KPI tiles; that is the category default this sheet replaces.
- **Don't** use box shadows, blur or elevated cards. The only soft edge allowed is the paper halo behind map lettering.
- **Don't** add a dark theme. The use scene is daylight offices and a projector.
- **Don't** introduce a second typeface, or set a figure column in proportional figures.
- **Don't** use colour for chrome. A new hue must be a data role: never ochre or green for money, never a tint other than rose wash for selection.
- **Don't** set small text or figures in ink-3 (#8c8c8c, 3.3:1). It is for large text, disabled symbols and non-text marks only.
- **Don't** float the legend, the layer controls or the scale over the map. Controls belong in the ruled row above the drawing field; legend and scale belong in the band beneath it.
