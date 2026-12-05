# 08 · The 90-second demo

The pitch is 5 minutes; the live demo gets 90 seconds (1:10–2:40). Since contract v1.8 the app has no candidate list: it ranks the **5 best hexes** of the heat map that have a real plot (car park, parking garage or brownfield) within 300 m, a hub's reach apart, and placing a hub moves that list on.

| Time | Click | Say (one line) | Must be visible |
|---|---|---|---|
| 0:00 | App open, balanced profile, hexes on | "Every hex of Hamm is scored like a hub site, from the census, OpenStreetMap and the city's truck plan; these are the five best areas." | Heat map, 5 numbered areas, ranked list |
| 0:15 | Switch to **City**, then **Carriers**, then **ICEM 2018** | "Whoever's priorities you take, the area at Theodor-Heuss-Platz stays first." | List re-ranks live, #1 keeps its place, Robust badge |
| 0:30 | Click #1 | "Here is why: about 4,000 parcels a day within reach, right on the demand, where vans struggle to park, and a 4,700 m² car park 100 m away. Its weakness: 6 km from the nearest motorway exit, as the crow flies." | Entry: score, why bars, strengths and weaknesses, plots within 300 m |
| 0:50 | Scroll to economics; switch "Who uses the hub" from DPD alone to All | "Alone it costs 72 cents extra per parcel; shared by all carriers, 33. To break even it takes 169 parcels per bike instead of 120." | € per parcel shrinks; what-it-would-take lines |
| 1:05 | **Hub setzen**, click on #1; then click on the new #1 | "Once a hub stands here, the list moves on: the next hub goes where it adds the most. Two hubs reach a third of all parcels in Hamm." | New-hub tag (+ parcels/day), reach circle, list re-ranks, coverage line in the legend |
| 1:30 | Done | | |

Numbers as of the real export of 5 Dec 2026 (H3 level 10, reach radius 1.55 km, default scenario IML 2022), computed with the app's own functions (`lib/suitability.js`, `lib/model.js`):

- Balanced top 5: Theodor-Heuss-Platz 67, Hafenstraße 62, Werler Straße 60, Dortmunder Straße 59, Heessener Straße 59 points. 1,780 of 4,323 hexes have no plot within 300 m and are excluded.
- #1 under all four profiles: the area named after Theodor-Heuss-Platz; strengths `demand_2km` 4,042 parcels/day, `stem_km` 0.0 km, parking pressure 83 %; weakness: 6.1 km straight-line to a motorway junction.
- Economics of #1, DPD alone → all carriers: +€0.72 → +€0.33 per parcel (extra cost, not a saving); what it would take: 169 parcels per bike, or vans 27 % slower in the centre; no participation level alone is enough.
- Hubs placed in turn on each new #1: +4,042, +2,670, +2,081 parcels/day; together 20 %, 33 %, 43 % of all parcels in Hamm. The second #1 is the area at Hammer Straße. A click a few metres off the hex centre changes these figures slightly, so say "about".
- Plots of #1 within 300 m (OpenStreetMap): a 4,665 m² car park at 100 m, an 831 m² parking garage at 120 m, a 1,754 m² car park at 150 m. OSM knows type and size, not whether a plot is free.
- An area's name is the nearest named main road, not an address. Distances in the entry are straight-line.

Backup: a recorded video of exactly this path (record Sat 10:00), plus screenshots in the slides. If the projector laptop is offline, the fallback basemap must still show streets and water.

The compare tray (pin #1–#3 with "Zum Vergleich") is screenshotted for the "recommendation" slide.
