// Derived plan state: ranking (lib/scoring.js) and economics (lib/model.js), both used unchanged.
import { useMemo } from 'react'
import { PROFILES, robustness, scoreSites } from '@/lib/scoring.js'
import { EVIDENCE, PARTICIPATION, breakEvenCurve, monteCarlo, run, siteScenario, whatItTakes } from '@/lib/model.js'
import { hexBase, hexGrid, hexSites, resolutionCheck, scoreHexes, servedCatchments } from '@/lib/suitability.js'
import type { FeatureCollection } from 'geojson'
import type { Site } from '@/data'

export type Dim = 'demand' | 'feeder' | 'cost' | 'city'
export type Weights = Record<Dim, number>
export type ProfileId = keyof typeof PROFILES | 'custom'
export type Scenario = { evidence: keyof typeof EVIDENCE; part: keyof typeof PARTICIPATION; pb: number; lam: number }
export type Contribution = { key: string; dim: Dim; value: number | null; norm: number; points: number; max: number; missing: boolean }
export type Result = {
  id: string; ko: 'pass' | 'verify' | 'fail'; score: number | null; rank: number | null
  contributions: Contribution[]; strengths: string[]; weaknesses: string[]
}
export type Econ = ReturnType<typeof run>
export type Robust = Record<string, { ranks: Record<string, number | null>; robust: boolean }>

export const PROFILE_IDS = ['bal', 'car', 'city', 'icem'] as const
export const DEFAULT_SCENARIO: Scenario = { evidence: 'bench', part: 'dpd', pb: EVIDENCE.bench.pb, lam: 0 }

/** Model input for the scenario, before the site's own demand is set. */
export const scenarioInput = (s: Scenario) => ({ ...EVIDENCE[s.evidence], c: PARTICIPATION[s.part], pb: s.pb, lam: s.lam })

export function usePlan(sites: Site[] | null, weights: Weights, scenario: Scenario) {
  const robust = useMemo<Robust>(() => (sites ? robustness(sites) : {}), [sites])
  const results = useMemo<Result[]>(() => (sites ? (scoreSites(sites, weights) as Result[]) : []), [sites, weights])
  const econ = useMemo(() => {
    const q = scenarioInput(scenario)
    return new Map<string, Econ>((sites ?? []).map((f) => [f.properties.id, run(siteScenario(f, q))]))
  }, [sites, scenario])
  const byId = useMemo(() => new Map((sites ?? []).map((f) => [f.properties.id, f])), [sites])
  const resultById = useMemo(() => new Map(results.map((r) => [r.id, r])), [results])
  return { robust, results, econ, byId, resultById, scored: results.filter((r) => r.score !== null).length }
}

/** Detail for the open site: break-even conditions, curve and chance, in the current scenario. */
export function useSiteEconomics(site: Site | undefined, scenario: Scenario) {
  return useMemo(() => {
    if (!site) return null
    const q = siteScenario(site, scenarioInput(scenario))
    return { q, econ: run(q), takes: whatItTakes(q), curve: breakEvenCurve(q), chance: monteCarlo(q, 1000, 7) }
  }, [site, scenario])
}

export type HexResult = Result & { cls: number; pct: number | null; v: number | null }
export type Suitability = {
  fc: FeatureCollection
  pts: FeatureCollection
  results: Map<string, HexResult>
  breaks: number[] | null
  range: [number | null, number | null]
  /** hubs whose catchments count as served (hub network k), or null */
  served: { k: number; site_ids: string[] } | null
  drivers: { key: string; diff: number }[]
  radius: { r: number; n: number; calibrated: boolean; err: number | null }
  check: ReturnType<typeof resolutionCheck>
  centres: Map<string, [number, number]>
  /** latitude of the data, for metres per pixel */
  lat: number
  /** per hub set on the map, in order: parcels/day only it reaches (straight line within radius.r), residents there */
  placed: { added: number; people: number }[]
  /** parcels/day reached by the hub network and the placed hubs together, of all parcels/day in the data */
  coverage: { covered: number; total: number }
}

/**
 * Location heat map (lib/suitability.js): every demand hex scored by scoreSites() under the current weights.
 * Hex metrics and the grid are computed per data load and hub network k (served demand); the scoring follows the sliders.
 */
export function useSuitability(
  demand: FeatureCollection | null, context: FeatureCollection | null, sites: Site[] | null, weights: Weights,
  network: { k: number; site_ids: string[] }[] | null, catchments: FeatureCollection | null, k: number,
  placed: [number, number][] = [],
) {
  const served = useMemo(() => servedCatchments(network, catchments, k), [network, catchments, k])
  // the data-only part (distances, knock-outs, grid) once per data load; a placed hub only redoes the demand sums
  const fixed = useMemo(() => {
    if (!demand || !sites) return null
    const hb = hexBase(demand, context, sites)
    return { hb, grid: hexGrid(hb.cells), centres: new Map<string, [number, number]>(hb.cells.map((c: { id: string; ll: [number, number] }) => [c.id, c.ll])) }
  }, [demand, context, sites])
  const base = useMemo(() => {
    if (!fixed) return null
    const hs = hexSites(demand, context, sites, served, placed, fixed.hb)
    if (!hs.features.length) return null
    return { ...hs, grid: fixed.grid, centres: fixed.centres }
  }, [fixed, demand, context, sites, served, placed])
  return useMemo<Suitability | null>(() => {
    if (!base) return null
    const s = scoreHexes(base.features, weights)
    return {
      fc: s.fc as FeatureCollection, pts: s.pts as FeatureCollection, results: s.results as Map<string, HexResult>, breaks: s.breaks,
      range: s.range as [number | null, number | null], served: served && { k: served.k, site_ids: served.site_ids },
      drivers: s.drivers, radius: base.radius, check: resolutionCheck(base.grid, s.results, s.breaks), centres: base.centres,
      lat: base.cells[0].ll[1], placed: base.placed, coverage: base.coverage,
    }
  }, [base, weights, served])
}

export type PlacedHub = { ll: [number, number]; added: number; people: number; econ: Econ }
/** Hubs set on the map: what each adds (lib/suitability.js) and its economics (lib/model.js) with that demand as D. */
export function usePlacedHubs(placed: [number, number][], suit: Suitability | null, scenario: Scenario) {
  return useMemo<PlacedHub[]>(() => {
    if (!suit) return []
    const q = scenarioInput(scenario)
    return suit.placed.map((p, i) => ({ ll: placed[i], ...p, econ: run(siteScenario({ properties: { m: { demand_2km: p.added } } }, q)) }))
  }, [placed, suit, scenario])
}
