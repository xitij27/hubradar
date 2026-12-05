// The dimension colour code: one hue per scoring dimension (index.css --cat-*), shared by the weighting, the ranking,
// the site entry and the comparison, so a weight, the points it earns and a site's profile read in the same colour.
import { DIMENSIONS } from '@/lib/scoring.js'
import type { Contribution, Dim } from '@/plan'

export const DIMS = DIMENSIONS as Dim[]

export const DIM_COLOR: Record<Dim, string> = {
  demand: 'var(--cat-logistics)',
  feeder: 'var(--cat-infrastructure)',
  cost: 'var(--cat-economics)',
  city: 'var(--cat-community)',
}

/** Points and maximum per dimension, summed from a result's contributions (display only; scoring.js computes them). */
export const dimTotals = (contributions: Contribution[], d: Dim) => contributions.reduce(
  (a, c) => (c.dim === d ? { points: a.points + c.points, max: a.max + c.max } : a), { points: 0, max: 0 },
)
