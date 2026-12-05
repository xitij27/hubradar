// Derived plan state: the hex heat map and its ranked picks (lib/suitability.js, scoring via lib/scoring.js) and
// economics (lib/model.js), all used unchanged.
import { useMemo } from 'react'
import { PROFILES } from '@/lib/scoring.js'
import { EVIDENCE, PARTICIPATION, breakEvenCurve, monteCarlo, run, siteScenario, whatItTakes } from '@/lib/model.js'
import { hexBase, hexGrid, hexSites, pickHexes, pickRobustness, plotsNear, profilePicks, resolutionCheck, scoreHexes, streetNear } from '@/lib/suitability.js'
import type { FeatureCollection } from 'geojson'
import type { Meta, Site } from '@/data'
import { fill, type Dict } from '@/i18n'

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

/** Hexes in the ranking (user's choice, 5 Dec 2026). */
export const PICKS = 5

type Pick = { id: string; result: Result; feature: { properties: { centre: [number, number]; ko: Site['properties']['ko']; m: Site['properties']['m'] } }; xy: number[] }

/**
 * The ranking: the PICKS best hexes under the current weights, at least the reach radius apart (pickHexes), as sites in
 * the shape the list, entry, map and compare tray read. Scores, strengths and weaknesses are the heat map's, so the list
 * agrees with the map; rank = place in the list. Placed hubs lower the demand around them, so the list moves on.
 */
export function usePicks(suit: Suitability | null, context: FeatureCollection | null, scenario: Scenario, t: Dict) {
  const features = suit?.features ?? null, spacing = suit?.radius.r ?? 0
  const picks = useMemo<Pick[]>(() => (suit ? pickHexes(suit.results, suit.features, spacing, PICKS) : []), [suit, spacing])
  const perProfile = useMemo(() => (features ? profilePicks(features, spacing, PROFILES, PICKS) : {}), [features, spacing])
  const robust = useMemo<Robust>(() => pickRobustness(picks, perProfile, spacing), [picks, perProfile, spacing])
  const sites = useMemo<Site[]>(() => picks.map((p) => {
    const ll = p.feature.properties.centre, street = streetNear(context, ll)
    return {
      type: 'Feature', geometry: { type: 'Point', coordinates: ll },
      properties: {
        id: p.id, name: street ? fill(t.hexNear, { street }) : fill(t.hexAt, { lat: ll[1].toFixed(4), lon: ll[0].toFixed(4) }),
        type: 'hex', status: 'idea', area_m2: null, owner: null, source: '', note_en: '', note_de: '', coord_verified: false,
        ko: p.feature.properties.ko, m: p.feature.properties.m, plots: plotsNear(context, ll),
      },
    }
  }), [picks, context, t])
  const results = useMemo<Result[]>(() => picks.map((p, i) => ({ ...p.result, rank: i + 1 })), [picks])
  const econ = useMemo(() => {
    const q = scenarioInput(scenario)
    return new Map<string, Econ>(sites.map((f) => [f.properties.id, run(siteScenario(f, q))]))
  }, [sites, scenario])
  const byId = useMemo(() => new Map(sites.map((f) => [f.properties.id, f])), [sites])
  const resultById = useMemo(() => new Map(results.map((r) => [r.id, r])), [results])
  return { sites, robust, results, econ, byId, resultById, scored: results.length }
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
  /** hexSites() stand-in sites: per hex its centre, knock-outs and metrics; the same object until data or placed hubs change */
  features: Pick['feature'][]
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
 * Hex metrics and the grid are computed per data load and placed hubs; the scoring follows the sliders. The reach radius
 * is fitted to meta.json reach_sample (2 km bike-network demand at sample hexes, pipeline/03_access.py).
 */
export function useSuitability(
  demand: FeatureCollection | null, context: FeatureCollection | null, meta: Meta | null, weights: Weights, placed: [number, number][] = [],
) {
  // the reach sample in the shape calibrateRadius() reads (a site with m.demand_2km)
  const reach = useMemo(() => (meta?.reach_sample ?? []).map((s) => ({ geometry: { coordinates: s.coordinates }, properties: { m: { demand_2km: s.demand_2km } } })), [meta])
  // the data-only part (distances, knock-outs, grid) once per data load; a placed hub only redoes the demand sums
  const fixed = useMemo(() => {
    if (!demand) return null
    const hb = hexBase(demand, context, reach)
    return { hb, grid: hexGrid(hb.cells), centres: new Map<string, [number, number]>(hb.cells.map((c: { id: string; ll: [number, number] }) => [c.id, c.ll])) }
  }, [demand, context, reach])
  const base = useMemo(() => {
    if (!fixed) return null
    const hs = hexSites(demand, context, reach, placed, fixed.hb)
    if (!hs.features.length) return null
    return { ...hs, grid: fixed.grid, centres: fixed.centres }
  }, [fixed, demand, context, reach, placed])
  return useMemo<Suitability | null>(() => {
    if (!base) return null
    const s = scoreHexes(base.features, weights)
    return {
      fc: s.fc as FeatureCollection, pts: s.pts as FeatureCollection, results: s.results as Map<string, HexResult>, breaks: s.breaks,
      range: s.range as [number | null, number | null], features: base.features,
      drivers: s.drivers, radius: base.radius, check: resolutionCheck(base.grid, s.results, s.breaks), centres: base.centres,
      lat: base.cells[0].ll[1], placed: base.placed, coverage: base.coverage,
    }
  }, [base, weights])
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
