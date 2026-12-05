// Class breaks for the Demand and Residents shading. Plain JS so node --test can check them, like model.js.
// Each class holds an equal share of the total, not an equal number of hexes: in Hamm half the residents live in 12%
// of the populated hexes (Zensus 2022, 100 m grid, checked 5 Dec 2026), so equal-count classes spent two colours on
// farmsteads and lumped the whole centre into the darkest one.

/**
 * Breaks b[0] < b[1] < … < b[n-2] such that hexes below b[k] hold about (k+1)/n of the total.
 * Rounded to whole numbers, at least 1 and strictly rising (MapLibre's `step` rejects equal stops).
 * Returns null with fewer than n positive values.
 * @param {number[]} values
 * @param {number} [n]
 * @returns {number[] | null}
 */
export function shareBreaks(values, n = 5) {
  const v = values.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b)
  if (v.length < n) return null
  const total = v.reduce((s, x) => s + x, 0)
  const out = []
  let cum = 0
  for (const x of v) {
    cum += x
    while (out.length < n - 1 && cum >= ((out.length + 1) * total) / n) out.push(x)
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(Math.round(out[i]), i ? out[i - 1] + 1 : 1)
  return out
}
