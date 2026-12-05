// "How scores work": the scoring formula of lib/scoring.js and how lib/suitability.js measures a hex, kept short.
// Every number comes from those modules or the weight sliders, so the panel follows the current weighting.
import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, Sigma } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { CRITERIA, normaliseWeights } from '@/lib/scoring.js'
import { MAJOR_ROAD_BUFFER_M, MAJOR_ROAD_KFZ, NETWORK_RADIUS_M, PLOT_RADIUS_M, PRESSURE_BUFFER_M } from '@/lib/suitability.js'
import { formatHexCriterion, hexCriterionLabel } from '@/criteria'
import { HUB_MIN_BIKES, PICKS, type Dim, type Weights } from '@/plan'
import { fill, type Dict, type Lang } from '@/i18n'
import { num } from '@/format'

type Criterion = { key: string; dim: Dim; share: number; dir: number }
type Contribution = { key: string; value: number | null; points: number }
/** A scored hex as lib/suitability.js scoreHexes() returns it (contributions are empty for an excluded hex). */
export type ScoredHex = { score: number | null; contributions: Contribution[] }

/** Criteria lib/suitability.js measures per hex (rent_m2 from the IHK zones); every other criterion is plot-specific, null for a hex, so half points. */
const MEASURED = ['demand_2km', 'pressure', 'stem_km', 'bike_route_m', 'feeder_min', 'truck_route_m', 'neighbours_50m', 'rent_m2']

const Frac = ({ top, bottom }: { top: ReactNode; bottom: ReactNode }) => (
  <span className="inline-flex flex-col items-center px-1 align-middle leading-tight">
    <span className="border-b border-ink px-0.5">{top}</span>
    <span className="px-0.5">{bottom}</span>
  </span>
)
/** Which way earns points: a bold ink arrow in a square, the plan's tag look. */
const Dir = ({ up, label }: { up: boolean; label: string }) => {
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <span role="img" aria-label={label} title={label} className="inline-grid size-[18px] shrink-0 place-items-center bg-ink text-paper">
      <Icon className="size-3.5" strokeWidth={3} aria-hidden />
    </span>
  )
}
const V = ({ children }: { children: ReactNode }) => <i className="font-serif text-[1.05em]">{children}</i>

/** The criteria the example walks through: one where more is better, one where less is better. Digits for x. */
const EXAMPLE: [string, number][] = [['demand_2km', 0], ['feeder_min', 1]]

/** The formula worked through for the #1 area, with x_min and x_max taken over the scored hexes as scoreSites() does. */
function Example({ lang, t, W, name, top, results }:
  { lang: Lang; t: Dict; W: Record<Dim, number>; name: string; top: ScoredHex; results: Map<string, ScoredHex> }) {
  const crit = new Map((CRITERIA as Criterion[]).map((c) => [c.key, c]))
  const of = (h: ScoredHex, key: string) => h.contributions.find((c) => c.key === key)
  const range = (key: string) => {
    let lo = Infinity, hi = -Infinity
    for (const h of results.values()) { const v = of(h, key)?.value; if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v) } }
    return [lo, hi]
  }
  const measuredPts = MEASURED.reduce((a, k) => a + (of(top, k)?.points ?? 0), 0)
  return (
    <div className="border border-ink px-4 py-3">
      <p className="caps mb-2">{fill(t.fxExample, { name })}</p>
      {EXAMPLE.map(([key, d]) => {
        const c = crit.get(key)!, got = of(top, key)
        if (!got || got.value === null) return null
        const [lo, hi] = range(key), up = c.dir > 0
        const n = hi > lo ? (got.value - lo) / (hi - lo) : 0.5
        const f = (v: number) => num(lang, v, d)
        // the factors are shown to 2 decimals; where that rounding moves the product, the result reads "≈", not "="
        const r2 = (v: number) => Math.round(v * 100) / 100, r1 = (v: number) => Math.round(v * 10) / 10
        const eq = r1(100 * r2(W[c.dim]) * r2(c.share) * r2(up ? n : 1 - n)) === r1(got.points) ? '=' : '≈'
        return (
          <div key={key} className="mb-3 space-y-1 text-[0.9375rem]">
            <p className="flex items-center gap-2 text-sm font-semibold"><Dir up={up} label={up ? t.fxMore : t.fxLess} />{hexCriterionLabel(lang, t, key)}</p>
            <p className="text-[0.8125rem] text-ink-2"><V>x</V> = {formatHexCriterion(lang, t, key, got.value)} · <V>x</V><sub>min</sub> = {f(lo)} · <V>x</V><sub>max</sub> = {f(hi)}</p>
            <p><V>n</V> = {up ? '' : '1 − '}<Frac top={<>{f(got.value)} − {f(lo)}</>} bottom={<>{f(hi)} − {f(lo)}</>} /> = {num(lang, up ? n : 1 - n, 2)}
              {!up && <span className="ml-2 text-[0.8125rem] text-ink-2">({t.fxExFlip})</span>}</p>
            <p><V>P</V> = 100 · {num(lang, W[c.dim], 2)} · {num(lang, c.share, 2)} · {num(lang, up ? n : 1 - n, 2)} {eq} <b>{num(lang, got.points, 1)}</b> {t.ptsUnit}</p>
          </div>
        )
      })}
      <p className="border-t border-ink pt-2 text-[0.8125rem]">{fill(t.fxExSum, { k: MEASURED.length, m: num(lang, measuredPts, 1), h: num(lang, (top.score ?? 0) - measuredPts, 1), s: num(lang, top.score ?? 0, 1) })}</p>
    </div>
  )
}

export function ScoringFormula({ lang, t, weights, radius, example, results }: {
  lang: Lang; t: Dict; weights: Weights; radius: number | null
  example: { name: string; result: ScoredHex } | null; results: Map<string, ScoredHex> | null
}) {
  const W = normaliseWeights(weights) as Record<Dim, number>
  const maxOf = (c: Criterion) => 100 * W[c.dim] * c.share
  const all = CRITERIA as Criterion[]
  const measured = all.filter((c) => MEASURED.includes(c.key)).sort((a, b) => maxOf(b) - maxOf(a))
  const neutral = all.filter((c) => !MEASURED.includes(c.key))
  const neutralMax = neutral.reduce((s, c) => s + maxOf(c), 0)
  const r = num(lang, (radius ?? NETWORK_RADIUS_M) / 1000, 1)
  const how = (key: string) => fill(t[`fx_${key}` as keyof Dict], { r, ped: PRESSURE_BUFFER_M, m: MAJOR_ROAD_BUFFER_M, yr: num(lang, Math.round(MAJOR_ROAD_KFZ * 365)) })
  const legend: [ReactNode, string][] = [
    [<>W<sub>g</sub></>, t.fxLegW], [<>s<sub>k</sub></>, t.fxLegS], [<>x</>, t.fxLegX], [<>n<sub>k</sub></>, t.fxLegN],
  ]
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><Sigma aria-hidden />{t.fxButton}</Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.fxClose} aria-describedby={undefined} className="max-w-[940px] text-sm">
        <DialogTitle>{t.fxTitle}</DialogTitle>
        <p className="mt-2">{t.fxIntro}</p>

        <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
        <div className="space-y-2 border border-ink bg-muted px-4 py-3 text-[1.0625rem]">
          <p>{t.fxScore} = Σ<sub>k</sub> <V>P</V><sub>k</sub></p>
          <p><V>P</V><sub>k</sub> = 100 · <V>W</V><sub>g</sub> · <V>s</V><sub>k</sub> · <V>n</V><sub>k</sub></p>
          <p><V>n</V><sub>k</sub> = <Frac top={<><V>x</V> − <V>x</V><sub>min</sub></>} bottom={<><V>x</V><sub>max</sub> − <V>x</V><sub>min</sub></>} /></p>
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem] text-ink-2">
          {legend.map(([sym, text], i) => (
            <div key={i} className="contents"><dt className="font-serif italic text-ink">{sym}</dt><dd>{text}</dd></div>
          ))}
        </dl>
        </div>
        {example && results && <Example lang={lang} t={t} W={W} name={example.name} top={example.result} results={results} />}
        </div>

        <h3 className="caps mt-4 mb-1">{t.fxMeasured}</h3>
        <table className="w-full border-collapse text-[0.8125rem]">
          <thead>
            <tr className="border-b border-ink text-left">
              <th className="py-1 pr-2 font-semibold">{t.fxColCrit}</th>
              <th className="py-1 pr-2 font-semibold">{t.fxColHow}</th>
              <th className="py-1 text-right font-semibold whitespace-nowrap">{t.fxColMax}</th>
            </tr>
          </thead>
          <tbody>
            {measured.map((c) => (
              <tr key={c.key} className="border-b border-ink-3/50 align-top">
                <td className="py-1 pr-2 font-semibold"><span className="flex items-start gap-2"><Dir up={c.dir > 0} label={c.dir > 0 ? t.fxMore : t.fxLess} />{hexCriterionLabel(lang, t, c.key)}</span></td>
                <td className="py-1 pr-2 text-ink-2">{how(c.key)}</td>
                <td className="num py-1 text-right">{num(lang, maxOf(c), 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[0.8125rem]">{fill(t.fxNeutral, { n: neutral.length, pts: num(lang, neutralMax / 2, 1), max: num(lang, neutralMax, 1) })}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-ink-2">
          <span className="flex items-center gap-1.5"><Dir up label={t.fxMore} />{t.fxMore}</span>
          <span className="flex items-center gap-1.5"><Dir up={false} label={t.fxLess} />{t.fxLess}</span>
          <span>{t.fxStraight}</span>
        </p>

        <ul className="mt-4 space-y-1 border-t border-ink pt-3 text-[0.8125rem]">
          <li>{fill(t.fxExcluded, { plot: PLOT_RADIUS_M })}</li>
          <li>{fill(t.fxRank, { n: PICKS, r, b: HUB_MIN_BIKES })}</li>
          <li className="text-ink-2">{t.fxEcon}</li>
        </ul>
      </DialogContent>
    </Dialog>
  )
}
