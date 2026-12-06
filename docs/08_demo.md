# 08 · The 90-second demo

The pitch is 5 minutes; the live demo gets 90 seconds (1:10–2:40). Since contract v1.8 the app has no candidate list: it ranks the **5 best hexes** of the heat map that have a real plot (car park, parking garage or brownfield) within 300 m, a hub's reach apart, and placing a hub moves that list on.

| Time | Click | Say (one line) | Must be visible |
|---|---|---|---|
| 0:00 | App open, default weighting, hexes on | "Every hex of Hamm is scored like a hub site, from the census, OpenStreetMap and the city's truck plan; these are the five best areas." | Heat map, 5 numbered areas, ranked list |
| 0:15 | Click #1 | "Here is why: about 4,000 parcels a day within reach, right on the demand, where vans struggle to park, and a 4,700 m² car park 100 m away. Its weakness: 6 km from the nearest motorway exit, as the crow flies." | Entry: score, why bars, strengths and weaknesses, plots within 300 m |
| 0:35 | Scroll to economics; switch "Who uses the hub" from DPD alone to All | "Alone it costs 71 cents extra per parcel; shared by all carriers, 32. To break even it takes 168 parcels per bike instead of 120." | € per parcel shrinks; what-it-would-take lines |
| 0:50 | In the ranking, hover the number of #1 (it turns into "+") and click it; then the same on the new #1 | "Once a hub stands here, the list moves on: the next hub goes where it adds the most. Two hubs reach a third of all parcels in Hamm." | New-hub tag (+ parcels/day), reach circle, list re-ranks, coverage line in the legend |
| 1:15 | Done (15 s spare) | | |

> [!NOTE]
> These numbers were written before rent was scored (commit 9330bba, 5 Dec 2026, 09:51), so they no longer match the app. The live app's balanced top 5 is Theodor-Heuss-Platz 71, Dortmunder Straße 66, Werler Straße 63, Östingstraße 62 and Soester Straße 62; the economics of #1 are unchanged (+€0.71 → +€0.32 per parcel; 168 parcels per bike, or vans 27 % slower). Other figures below may have moved too.

Numbers as of the real export of 5 Dec 2026, after rest areas were dropped from the motorway exits and with traffic counts in parking pressure (H3 level 10, reach radius 1.6 km, default scenario IML 2022), computed with the app's own functions (`lib/suitability.js`, `lib/model.js`):

- Balanced top 5: Theodor-Heuss-Platz 68, Dortmunder Straße 63, Münsterstraße 60, Hammer Straße 59, Werler Straße 59 points; the same with every "Who uses the hub" setting. Zum Torksfeld (1,477 parcels/day within reach) is no longer listed: a shared hub there would not fill the smallest hub (4 cargo bikes). 1,780 of 4,321 hexes have no plot within 300 m and are excluded.
- #1: the area named after Theodor-Heuss-Platz; strengths `demand_2km` 4,136 parcels/day, parking pressure 89 %, `stem_km` 0.0 km; weakness: 6.1 km straight-line to the nearest motorway exit.
- Traffic in the score: counted streets over 3 million vehicles a year count as parking pressure within 100 m. With them the top 5 is the same as without; #1's pressure rises from 83 % to 89 % (`03_scoring.md`, Traffic counts).
- Economics of #1, DPD alone → all carriers: +€0.71 → +€0.32 per parcel (extra cost, not a saving); what it would take, all carriers: 168 parcels per bike, or vans 27 % slower in the centre; no participation level alone is enough.
- Hubs placed in turn on each new #1, with All (as after 0:35): +4,136, +2,741, +1,956 parcels/day; together 20 %, 34 %, 44 % of all parcels in Hamm. The second #1 is the area at Hammer Straße, the third the area at Hafenstraße.
- When to stop (how many hubs?): the list only offers areas where a shared hub would fill at least the smallest hub, 4 cargo bikes (1,600 parcels a day within reach). Placing hubs on each new #1 it ends after 5 (Theodor-Heuss-Platz, Hammer Straße, Hafenstraße, an area east of the centre, Am Hämmschen), which reach 64 % of all parcels, each at €0.32–0.39 extra per parcel with all carriers; then it says the network is complete and that the best area left would fill 3.7 bikes. The challenge asks for "one or more" hubs; ICEM 2018 sized the centre at 6 sites and shortlisted three, then four pilot sites (`03_scoring.md`, When to stop). A click a few metres off the hex centre changes these figures slightly, so say "about".
- Plots of #1 within 300 m (OpenStreetMap): a 4,665 m² car park at 100 m, an 831 m² parking garage at 120 m, a 1,754 m² car park at 150 m. OSM knows type and size, not whether a plot is free.
- An area's name is the nearest named main road, not an address; when a higher-ranked area already has that name, the next nearest (so #4, nearest to Dortmunder Straße like #2, is named after Zum Torksfeld, 91 m away). Distances in the entry are straight-line.

Backup: a recorded video of exactly this path, plus screenshots in the slides. If the projector laptop is offline, the fallback basemap must still show streets and water.

The compare tray (pin #1–#3 with "Zum Vergleich") is screenshotted for the "recommendation" slide.
