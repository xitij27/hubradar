// Derived plan state: ranking (lib/scoring.js) and economics (lib/model.js), both used unchanged.
import { useMemo } from 'react'
import { PROFILES, robustness, scoreSites } from '@/lib/scoring.js'
import { EVIDENCE, PARTICIPATION, breakEvenCurve, monteCarlo, run, siteScenario, whatItTakes } from '@/lib/model.js'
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
