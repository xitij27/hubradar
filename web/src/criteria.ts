// How each criterion's raw value reads in the UI. Display only; the scoring lives in lib/scoring.js.
// Units and value codes follow docs/02_data_contract.md.
import { CRITERIA } from '@/lib/scoring.js'
import { fill, type Dict, type Lang } from '@/i18n'
import { num, eur } from '@/format'

type Fmt = (lang: Lang, v: number) => string
const unit = (deU: string, enU: string, digits = 0): Fmt => (l, v) => `${num(l, v, digits)} ${l === 'de' ? deU : enU}`
const coded = (map: Record<string, [string, string]>): Fmt => (l, v) => {
  const hit = map[String(v)]
  return hit ? hit[l === 'de' ? 0 : 1] : num(l, v, 1)
}

export const CRITERION_FORMAT: Record<string, Fmt> = {
  demand_2km: unit('Pakete/Tag', 'parcels/day'),
  pressure: (l, v) => `${num(l, Math.round(v * 100))} %`,
  stem_km: unit('km', 'km', 1),
  barriers: unit('Brücken/Tunnel im Schnitt', 'bridges/tunnels on average', 1),
  bike_route_m: unit('m', 'm'),
  feeder_min: unit('Min.', 'min', 1),
  feeder_sensitive_m: unit('m', 'm'),
  truck_route_m: (l, v) => (v === 0 ? (l === 'de' ? 'liegt an der Lkw-Route' : 'on a truck route') : `${num(l, v)} m`),
  depot_km: unit('km', 'km', 1),
  manoeuvre: coded({ 1: ['ja', 'yes'], 0.5: ['teilweise', 'partly'], 0: ['nein', 'no'] }),
  rent_m2: (l, v) => (v === 0 ? (l === 'de' ? 'mietfrei' : 'rent-free') : `${eur(l, v, 2)}/m²`),
  conv_eur: (l, v) => eur(l, v),
  units: unit('Räder', 'bikes'),
  funding: coded({ 1: ['ja', 'yes'], 0: ['nein', 'no'] }),
  available: coded({ 1: ['verfügbar', 'available'], 0.5: ['unklar', 'unclear'], 0: ['Konflikt', 'conflict'] }),
  neighbours_50m: unit('Anwohner', 'residents'),
  planning: coded({ 1: ['passt', 'fits'], 0.5: ['unklar', 'unclear'], 0: ['problematisch', 'problematic'] }),
  synergy: (l, v) => (l === 'de' ? `${num(l, v)} von 3` : `${num(l, v)} of 3`),
}

export const formatCriterion = (lang: Lang, key: string, v: number | null) =>
  v === null ? null : (CRITERION_FORMAT[key] ?? ((l: Lang, x: number) => num(l, x, 1)))(lang, v)

/** Hex values (lib/suitability.js): distances there are straight-line proxies, so they read as km straight-line. */
const STRAIGHT_LINE = new Set(['stem_km', 'feeder_min'])
export const formatHexCriterion = (lang: Lang, t: Dict, key: string, v: number | null) =>
  v === null ? null : STRAIGHT_LINE.has(key) ? fill(t.hexStraight, { v: num(lang, v, 1) }) : formatCriterion(lang, key, v)

const LABEL = Object.fromEntries((CRITERIA as { key: string; label: Record<Lang, string> }[]).map((c) => [c.key, c.label]))
/** A criterion's name for a hex. A hex's feeder_min is straight-line km to the nearest motorway exit, not drive minutes,
 *  so it is named for what it measures (scoring.js keeps the site label). */
export const hexCriterionLabel = (lang: Lang, t: Dict, key: string) => (key === 'feeder_min' ? t.hexFeederLabel : LABEL[key]?.[lang] ?? key)
