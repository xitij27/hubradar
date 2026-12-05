// Derived plan state: the hex heat map and its ranked picks (lib/suitability.js, scoring via lib/scoring.js) and
// economics (lib/model.js), all used unchanged.
import { useMemo } from 'react'
import { EVIDENCE, PARTICIPATION, breakEvenCurve, monteCarlo, run, siteScenario, whatItTakes } from '@/lib/model.js'
import { hexBase, hexGrid, hexSites, pickHexes, plotsNear, projector, resolutionCheck, scoreHexes, streetNear } from '@/lib/suitability.js'
import type { FeatureCollection } from 'geojson'
import type { Meta, Site } from '@/data'
import { fill, type Dict } from '@/i18n'

export type Dim = 'demand' | 'feeder' | 'cost' | 'city'
export type Weights = Record<Dim, number>
export type Scenario = { part: keyof typeof PARTICIPATION; pb: number; lam: number }
export type Contribution = { key: string; dim: Dim; value: number | null; norm: number; points: number; max: number; missing: boolean }
export type Result = {
  id: string; ko: 'pass' | 'verify' | 'fail'; score: number | null; rank: number | null
  contributions: Contribution[]; strengths: string[]; weaknesses: string[]
  /** share of scored hexes with a lower score (lib/suitability.js scoreHexes `pct`); set for a hex outside the ranking */
  pct?: number | null
}
export type Econ = ReturnType<typeof run>

export const DEFAULT_SCENARIO: Scenario = { part: 'dpd', pb: EVIDENCE.bench.pb, lam: 0 }

/** Model input for the scenario, before the site's own demand is set. Figures from IML 2022, the newest source (Hamm 2018 toggle removed 5 Dec 2026). */
export const scenarioInput = (s: Scenario) => ({ ...EVIDENCE.bench, c: PARTICIPATION[s.part], pb: s.pb, lam: s.lam })

/** Hexes in the ranking (user's choice, 5 Dec 2026). */
export const PICKS = 5

/**
 * When the ranking stops (docs/03_scoring.md, When to stop). The network is planned for a shared hub, the concept of
 * this tool (docs/01_context.md), whatever "Who uses the hub" says; that setting changes the € figures only. A hex is
 * listed only if a new hub there would fill the smallest hub: Fraunhofer IML Herne 2022 p. 16 asks for ≥ 100 m² indoors
 * at about 20 m² per cargo bike, and with 15 m² for staff (IHK) that holds 4 bikes (lib/model.js: area = max(100,
 * 20 × bikes + 15)). In riders: run() fte ≥ 4 with all carriers and the IML 2022 figures, i.e. at least
 * 4 × 120 ÷ 0.30 = 1,600 unserved parcels a day within reach. Below that the hub pays for empty floor. The score cannot
 * be the stop: it is min-max over the hexes left, so some hex always scores high.
 */
export const SHARED_HUB = { ...EVIDENCE.bench, c: PARTICIPATION.all, lam: 0 }
export const HUB_MIN_BIKES = 4
/** Parcels a day within reach that fill the smallest hub: bikes × parcels per bike ÷ bike-suitable share (1,600). */
export const HUB_MIN_PARCELS = (HUB_MIN_BIKES * SHARED_HUB.pb) / SHARED_HUB.s
type HexSite = { properties: { m: Site['properties']['m'] } }
/** Riders (full bikes) a shared hub here would keep busy. */
export const hubBikes = (f: HexSite) => run(siteScenario(f, SHARED_HUB)).fte
export const fillsSmallestHub = (f: HexSite) => hubBikes(f) >= HUB_MIN_BIKES

type Pick = { id: string; result: Result; feature: { properties: { id: string; centre: [number, number]; ko: Site['properties']['ko']; m: Site['properties']['m'] } }; xy: number[] }

/** A hex as a site in the shape the entry, map and compare tray read: named after the nearest major street not yet in
 *  `taken` (so two areas in the list never share a name; none left within reach: its coordinates), with the plots around
 *  it. Adds its street to `taken`. Plot fields (area, owner, notes) are unknown for a hex and stay empty. */
function hexSite(p: Pick, context: FeatureCollection | null, t: Dict, taken: Set<string>): Site {
  const ll = p.feature.properties.centre, street = streetNear(context, ll, undefined, taken)
  if (street) taken.add(street)
  return {
    type: 'Feature', geometry: { type: 'Point', coordinates: ll },
    properties: {
      id: p.id, name: street ? fill(t.hexNear, { street }) : fill(t.hexAt, { lat: ll[1].toFixed(4), lon: ll[0].toFixed(4) }),
      type: 'hex', status: 'idea', area_m2: null, owner: null, source: '', note_en: '', note_de: '', coord_verified: false,
      ko: p.feature.properties.ko, m: p.feature.properties.m, plots: plotsNear(context, ll),
    },
  }
}

/**
 * The ranking: the PICKS best hexes under the current weights, at least the reach radius apart (pickHexes), as sites in
 * the shape the list, entry, map and compare tray read. Scores, strengths and weaknesses are the heat map's, so the list
 * agrees with the map; rank = place in the list. Placed hubs lower the demand around them, so the list moves on.
 *
 * `extra`: further hex ids (the hex clicked on the map, pinned hexes) built the same way, so any hex opens the same entry
 * and can be compared. They are in byId / resultById / econ but not in sites / results (the list and the map's rank
 * symbols), and carry rank null and their percentile among all scored hexes instead.
 */
export function usePicks(suit: Suitability | null, context: FeatureCollection | null, scenario: Scenario, t: Dict, extra: string[] = []) {
  const spacing = suit?.radius.r ?? 0
  const picks = useMemo<Pick[]>(() => (suit ? pickHexes(suit.results, suit.features, spacing, PICKS, fillsSmallestHub) : []), [suit, spacing])
  // when the list runs short: the most bikes a new shared hub could fill anywhere left (the end note names it)
  const bestLeft = useMemo(() => {
    if (!suit || picks.length === PICKS) return null
    const open = suit.features.filter((f) => { const r = suit.results.get(f.properties.id); return r && r.score !== null && r.ko !== 'fail' })
    return open.reduce((best, f) => Math.max(best, hubBikes(f)), 0)
  }, [suit, picks])
  // the extra hexes in pickHexes' shape; keyed by the ids' text, so a new array with the same ids changes nothing
  const extraKey = extra.join(' ')
  const others = useMemo<Pick[]>(() => {
    if (!suit || !suit.features.length || !extraKey) return []
    const taken = new Set(picks.map((p) => p.id)), proj = projector(suit.features[0].properties.centre[1])
    const byId = new Map(suit.features.map((f) => [f.properties.id, f]))
    return [...new Set(extraKey.split(' '))].flatMap((id) => {
      const result = suit.results.get(id), feature = byId.get(id)
      return !taken.has(id) && result && feature ? [{ id, result, feature, xy: proj(feature.properties.centre) }] : []
    })
  }, [suit, picks, extraKey])
  // names in rank order, then the extra hexes, so a higher-ranked area keeps the nearest street
  const named = useMemo(() => { const taken = new Set<string>(); return { sites: picks.map((p) => hexSite(p, context, t, taken)), taken } }, [picks, context, t])
  const sites = named.sites
  const otherSites = useMemo<Site[]>(() => { const taken = new Set(named.taken); return others.map((p) => hexSite(p, context, t, taken)) }, [others, context, t, named])
  const results = useMemo<Result[]>(() => picks.map((p, i) => ({ ...p.result, rank: i + 1 })), [picks])
  const otherResults = useMemo<Result[]>(() => others.map((p) => ({ ...p.result, rank: null })), [others])
  const econ = useMemo(() => {
    const q = scenarioInput(scenario)
    return new Map<string, Econ>([...sites, ...otherSites].map((f) => [f.properties.id, run(siteScenario(f, q))]))
  }, [sites, otherSites, scenario])
  const byId = useMemo(() => new Map([...sites, ...otherSites].map((f) => [f.properties.id, f])), [sites, otherSites])
  const resultById = useMemo(() => new Map([...results, ...otherResults].map((r) => [r.id, r])), [results, otherResults])
  return { sites, results, econ, byId, resultById, scored: results.length, bestLeft }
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
