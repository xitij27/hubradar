// Traffic layer helpers (Stadt Hamm, Verkehrsbericht 2018). Plain JS so node --test can check them, like model.js.
// One source of truth for the band widths: the map's line-width expression and the legend keys use the same constants.

/** Band width in px per 1,000 vehicles/day, at zoom z0 and z1 (linear in between, constant outside, as MapLibre does). */
export const BAND = { z0: 12, z1: 16, px0: 0.25, px1: 1 }

/** Figure labels only from street zoom and only for the busiest sections (selective direct labels). */
export const LABEL = { minZoom: 14, minKfz: 15000 }

/** Width keys shown in the legend, vehicles/day. */
export const KEYS = [10000, 20000, 30000]

/** City-centre totals: Stadt Hamm, Verkehrsbericht 2018, p. 71 (area between the railway, the canal, Alleestraße and
 *  Heßler-/Ludwig-Erhard-Straße): 116,000 vehicles/day, of which 68,000 (59 %) through traffic. */
export const CITY_CENTRE = { kfz: 116000, through: 0.59, page: 71 }

/** Band width in px for a volume at a zoom level. */
export function bandPx(kfz, zoom) {
  const t = Math.min(1, Math.max(0, (zoom - BAND.z0) / (BAND.z1 - BAND.z0)))
  return (kfz / 1000) * (BAND.px0 + t * (BAND.px1 - BAND.px0))
}

/** MapLibre line-width expression for the band, or for its through-traffic core (width × share). */
export function bandWidth(core = false) {
  const value = (px) => {
    const w = ['*', ['get', 'kfz'], px / 1000]
    return core ? ['*', w, ['coalesce', ['get', 'through'], 0]] : w
  }
  return ['interpolate', ['linear'], ['zoom'], BAND.z0, value(BAND.px0), BAND.z1, value(BAND.px1)]
}

/** The point halfway along a line (by length, equirectangular metres; fine at city scale), for its figure label. */
export function labelPoint(coords) {
  if (!coords || coords.length === 0) return null
  if (coords.length === 1) return coords[0]
  const k = Math.cos((coords[0][1] * Math.PI) / 180)
  const seg = coords.slice(1).map((c, i) => Math.hypot((c[0] - coords[i][0]) * k, c[1] - coords[i][1]))
  let rest = seg.reduce((a, b) => a + b, 0) / 2
  for (let i = 0; i < seg.length; i++) {
    if (rest <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(1, rest / seg[i]) : 0
      const [a, b] = [coords[i], coords[i + 1]]
      return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]
    }
    rest -= seg[i]
  }
  return coords[coords.length - 1]
}

/** The report pages behind a section's figures, in order, without repeats: [39, 71, 54]. */
export function pages(p) {
  return [p.page, p.page_through, p.page_2030].filter((x, i, a) => x != null && a.indexOf(x) === i)
}

/** Sections, busiest first (the table view). */
export function bySize(features) {
  return [...features].sort((a, b) => (b.properties.kfz ?? 0) - (a.properties.kfz ?? 0))
}
