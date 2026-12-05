import { Check, ChevronDown, HelpCircle, LocateFixed, Pin, PinOff, X } from 'lucide-react'
import { CRITERIA, DIMENSIONS, DIMENSION_LABELS, KO_KEYS, KO_LABELS } from '@/lib/scoring.js'
import { DEFAULTS } from '@/lib/model.js'
import { PLOT_RADIUS_M } from '@/lib/suitability.js'
import { Button } from '@/components/ui/button'
import { Explain } from '@/components/Explain'
import { BreakEvenChart } from '@/components/BreakEvenChart'
import { fill, type Dict, type Lang } from '@/i18n'
import { eur, num, pct } from '@/format'
import { formatHexCriterion } from '@/criteria'
import type { Contribution, Dim, Result, Robust, Scenario, useSiteEconomics } from '@/plan'
import type { KoKey, Site } from '@/data'
import { cn } from '@/lib/utils'

type Detail = NonNullable<ReturnType<typeof useSiteEconomics>>
const CRIT_LABEL = Object.fromEntries((CRITERIA as { key: string; label: Record<Lang, string> }[]).map((c) => [c.key, c.label]))
const KO_LABEL = KO_LABELS as Record<string, Record<Lang, string>>
const sum = (rows: Contribution[], k: 'points' | 'max') => rows.reduce((a, c) => a + c[k], 0)

type Props = {
  lang: Lang; t: Dict; site: Site | undefined; result: Result | undefined; detail: Detail | null
  scored: number; robust: Robust; scenario: Scenario
  pinned: boolean; compareFull: boolean; onPin: () => void; onZoom: () => void; onClose: () => void
}

/** The open site's entry: its Nutzungsschablone, why it ranks, its binding requirements, then the money in detail. */
export function SiteEntry({ lang, t, site, result, detail, scored, robust, scenario, pinned, compareFull, onPin, onZoom, onClose }: Props) {
  if (!site || !result || !detail) return null // App renders the entry column only while a site is open
  const p = site.properties
  const e = detail.econ
  const failed = result.ko === 'fail'
  const verify = KO_KEYS.filter((k: string) => p.ko[k as KoKey] == null).length
  const days = DEFAULTS.days, H = DEFAULTS.H
  const cost = e.net > 0
  const meta = [t[`type_${p.type}`]]
  const units = p.m.units ?? null
  const dims = (DIMENSIONS as Dim[]).map((d) => ({ d, rows: result.contributions.filter((c) => c.dim === d) })).filter((x) => sum(x.rows, 'max') > 0)

  return (
    <aside aria-labelledby="entry-head" className="flex min-h-0 flex-col border-ink lg:border-l">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="border-b border-ink px-4 pt-3 pb-2.5">
          <div className="flex items-start justify-between gap-2">
            <h2 id="entry-head" className="text-[1.375rem] leading-tight font-bold [text-wrap:balance]">{p.name}</h2>
            <Button variant="ghost" size="icon" className="-mr-2 shrink-0" aria-label={t.closeEntry} title={t.closeEntry} onClick={onClose}>
              <X aria-hidden className="size-4" />
            </Button>
          </div>
          <p className="mt-0.5 text-sm text-ink-2">{meta.join(' · ')}</p>
          {p.m.people_2km != null && <p className="text-sm text-ink-2">{fill(t.catchPeople, { n: num(lang, p.m.people_2km) })}</p>}
          <ul className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-semibold tracking-[0.04em]">
            {robust[p.id]?.robust && <li className="border border-ink px-1.5 py-0.5">{t.badgeRobust}</li>}
            {failed && <li className="border border-cost px-1.5 py-0.5 text-cost">{t.badgeFail}</li>}
            {!failed && verify > 0 && <li className="border border-dashed border-ink px-1.5 py-0.5">{fill(t.badgeVerify, { n: verify })}</li>}
            {!p.coord_verified && <li className="border border-dashed border-ink px-1.5 py-0.5">{t.badgeLocation}</li>}
          </ul>
        </header>

        {/* Nutzungsschablone: the site's two governing figures, ruled like the tag on a land-use plan */}
        <div className="border-b border-ink" aria-live="polite">
          <dl className="grid grid-cols-1">
            <div className="px-4 py-2">
              <dt className="text-[0.8125rem] font-semibold text-ink-2">{t.points}</dt>
              <dd>
                {result.score === null ? <span className="text-lg text-ink-2">{t.noScore}</span> : (
                  <Explain working={t.explainScore}><span className="text-[2.5rem] leading-none font-bold">{num(lang, result.score)}</span></Explain>
                )}
                <span className="ml-1 text-sm text-ink-2">/ 100</span>
              </dd>
              {result.rank && <dd className="text-sm">{fill(t.pointsRank, { r: result.rank, n: scored })}</dd>}
            </div>
          </dl>
          <p className="border-t border-rule px-4 py-1 text-[0.8125rem] text-ink-2">
            {fill(t.scenarioLine, { part: t[`part_${scenario.part}`], evidence: t[`evidence_${scenario.evidence}`], pb: scenario.pb, lam: pct(lang, scenario.lam) })}
          </p>
        </div>

        {/* Why this rank: one meter per dimension, then the findings in words */}
        {!failed && (
          <section className="border-b border-ink px-4 pt-2.5 pb-3" aria-labelledby="why-head">
            <h3 id="why-head" className="caps mb-1">{result.rank ? fill(t.whyHead, { r: result.rank }) : t.whyHeadNoRank}</h3>
            <ul>
              {dims.map(({ d, rows }) => <Meter key={d} label={DIMENSION_LABELS[d][lang]} got={sum(rows, 'points')} max={sum(rows, 'max')} lang={lang} strong />)}
            </ul>
            <div className="mt-2 grid grid-cols-2 gap-4 text-sm">
              <Findings title={t.strengths} keys={result.strengths} result={result} lang={lang} t={t} none={t.none} />
              <Findings title={t.weaknesses} keys={result.weaknesses} result={result} lang={lang} t={t} none={t.none} />
            </div>
            <details className="group mt-2 text-sm">
              <summary className="flex cursor-pointer list-none items-center gap-1 font-semibold hover:underline">
                <ChevronDown aria-hidden className="size-4 transition-transform duration-150 group-open:rotate-180" />
                {fill(t.allCriteria, { n: result.contributions.length })}
              </summary>
              <p className="mt-1 text-[0.8125rem] text-ink-2">{t.whyNote}</p>
              {dims.map(({ d, rows }) => (
                <div key={d} className="mt-2">
                  <p className="border-b border-ink pb-0.5 font-semibold">{DIMENSION_LABELS[d][lang]}</p>
                  <ul>
                    {rows.map((c) => {
                      const value = formatHexCriterion(lang, t, c.key, c.value)
                      return (
                        <Meter key={c.key} label={CRIT_LABEL[c.key][lang]} got={c.points} max={c.max} lang={lang} missing={c.missing ? t.missing : undefined}
                          working={fill(t.explainWhy, { v: value ?? '–', p: num(lang, c.points, 1), max: num(lang, c.max, 1) })} />
                      )
                    })}
                  </ul>
                </div>
              ))}
            </details>
          </section>
        )}

        {/* Knock-outs, read as the plan's binding requirements */}
        <section className="border-b border-ink px-4 pt-2.5 pb-3" aria-labelledby="ko-head">
          <h3 id="ko-head" className="caps mb-1.5">{t.koHead}</h3>
          <ul className="grid grid-cols-3 gap-px border border-ink bg-ink">
            {KO_KEYS.map((k: string) => {
              const v = p.ko[k as KoKey]
              const Icon = v === true ? Check : v === false ? X : HelpCircle
              const status = v === true ? t.koPass : v === false ? t.koFailS : t.koVerifyS
              return (
                <li key={k} className={cn('flex items-center gap-1.5 bg-paper px-2 py-1.5 text-[0.8125rem] leading-tight', v === false && 'text-cost')} title={status}>
                  <Icon className={cn('size-4 shrink-0', v === null && 'text-ink-2')} strokeWidth={2.25} aria-label={status} />
                  <span>{KO_LABEL[k][lang]}</span>
                </li>
              )
            })}
          </ul>
        </section>

        {/* Room nearby: the plots that make this hex pass `space` (lib/suitability.js plotsNear), nearest first */}
        <section className="border-b border-ink px-4 pt-2.5 pb-3" aria-labelledby="plots-head">
          <h3 id="plots-head" className="caps mb-1">{fill(t.plotsHead, { r: PLOT_RADIUS_M })}</h3>
          {p.plots.length === 0 ? <p className="text-sm text-ink-2">{t.plotsNone}</p> : (
            <ul className="grid gap-0.5 text-sm">
              {p.plots.slice(0, 5).map((q) => (
                <li key={q.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{t[`land_${q.land}`]}{q.name && <span className="text-ink-2"> · {q.name}</span>}{(q.access === 'private' || q.access === 'customers') && <span className="text-ink-2"> ({t[`access_${q.access}`]})</span>}</span>
                  <span className="num shrink-0">{num(lang, q.area_m2)} m² · {q.dist > 0 ? fill(t.plotAway, { d: num(lang, Math.round(q.dist / 10) * 10) }) : t.plotHere}</span>
                </li>
              ))}
            </ul>
          )}
          {p.plots.length > 5 && <p className="text-[0.8125rem] text-ink-2">{fill(t.plotsMore, { n: p.plots.length - 5 })}</p>}
          <p className="mt-1 text-[0.8125rem] text-ink-2">{t.plotsNote}</p>
        </section>

        {/* The money in detail: a ruled key-value table, every figure with its working */}
        <section className="border-b border-ink px-4 pt-2.5 pb-3" aria-labelledby="econ-head">
          <h3 id="econ-head" className="caps mb-1">{t.econHead}</h3>
          <dl className="text-[0.9375rem]">
            <Row label={t.perYear} value={<Explain working={fill(t.explainNet, {
              cost: eur(lang, e.cost), site: eur(lang, e.siteYr), bikes: eur(lang, e.bikeYr), riders: eur(lang, e.riderYr), mgmt: eur(lang, e.mgmt),
              save: eur(lang, e.save), drv: eur(lang, e.saveDrv), van: eur(lang, e.saveVan),
            })}>{eur(lang, e.net, 0, true)}</Explain>} />
            <Row label={fill(t.overYears, { h: H })} value={<Explain working={fill(t.explainH, { net: eur(lang, e.net, 0, true), h: H })}>{eur(lang, e.netH, 0, true)}</Explain>} />
            <Row label={cost ? t.extraPerParcel : t.savingPerParcel} value={<Explain working={<>
              <p>{fill(t.explainP, { D: num(lang, detail.q.D), s: `${pct(lang, detail.q.s)} %`, c: `${pct(lang, detail.q.c)} %`, P: num(lang, e.P) })}</p>
              <p className="mt-1.5">{fill(t.explainPer, { net: eur(lang, e.net, 0, true), P: num(lang, e.P), days })}</p>
            </>}>{eur(lang, e.per, 2, true)}</Explain>} />
            <Row label={t.bikes} value={<>
              <Explain working={fill(t.explainBikes, { P: num(lang, e.P), pb: scenario.pb, fte: num(lang, e.fte, 1) })}>{e.bikes}</Explain>
              <span className="ml-1.5 font-normal text-ink-2">{units === null ? t.roomUnknown : e.bikes > units ? t.roomTight : fill(t.roomFor, { u: units })}</span>
            </>} />
            <Row label={t.riders} value={num(lang, e.fte, 1)} />
            <Row label={t.vanRounds} value={num(lang, e.R, 1)} />
            <Row label={t.co2} value={<>
              <Explain working={fill(t.explainCo2, { P: num(lang, e.P), p: DEFAULTS.co2p, fte: num(lang, e.fte, 1), b: DEFAULTS.co2b, days })}>{fill(t.co2Value, { kg: num(lang, e.co2t * 1000) })}</Explain>
              <span className="ml-1.5 font-normal text-ink-2">{fill(t.co2Horizon, { kg: num(lang, e.co2tH * 1000), h: H })}</span>
            </>} />
          </dl>
        </section>

        {/* Conditions for viability */}
        <section className="border-b border-ink px-4 pt-2.5 pb-4" aria-labelledby="wit-head">
          <h3 id="wit-head" className="caps mb-1">{t.witHead}</h3>
          <p className="mb-1 text-sm text-ink-2">{t.witIntro}</p>
          <dl className="text-[0.9375rem]">
            <Row label={t.witPb} value={detail.takes.pb === null ? t.notReachable : num(lang, detail.takes.pb)} />
            <Row label={t.witC} value={detail.takes.c === null ? t.notReachable : `${detail.takes.c} %`} />
            <Row label={t.witLam} value={detail.takes.lam === null ? t.notReachable : `${detail.takes.lam} %`} />
          </dl>
          <BreakEvenChart lang={lang} t={t} curve={detail.curve} pb={scenario.pb} />
          <p className="mt-2 text-[0.9375rem]">{fill(t.mc, { p: pct(lang, detail.chance) })}</p>
          <p className="text-[0.8125rem] text-ink-2">{t.mcNote}</p>
        </section>

        <section className="px-4 pt-2.5 pb-4">
          <h3 className="caps mb-1">{t.noteHead}</h3>
          <p className="max-w-[60ch] text-[0.9375rem]">{t.hexNote}</p>
        </section>
      </div>

      <div className="sticky bottom-0 z-10 flex gap-2 border-t border-ink bg-paper px-4 py-3">
        <Button className="flex-1" variant={pinned ? 'outline' : 'default'} aria-pressed={pinned} disabled={!pinned && compareFull} onClick={onPin}>
          {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          {pinned ? t.unpin : compareFull ? t.compareFull : t.pin}
        </Button>
        <Button variant="outline" onClick={onZoom}><LocateFixed aria-hidden />{t.zoomTo}</Button>
      </div>
    </aside>
  )
}

/** One meter row: name, inked bar against its maximum, figure. Missing values show a hatched track. */
function Meter({ label, got, max, lang, strong = false, missing, working }: {
  label: string; got: number; max: number; lang: Lang; strong?: boolean; missing?: string; working?: string
}) {
  const figure = `${num(lang, got, 1)} / ${num(lang, max, 1)}`
  return (
    <li className={cn('grid grid-cols-[minmax(0,1fr)_96px_76px] items-center gap-2 border-b border-rule py-1', strong ? 'text-[0.9375rem]' : 'text-sm')}>
      <span className="leading-tight">{label}</span>
      <span className={cn('h-2 bg-muted', missing && 'hatch')} aria-hidden>
        {!missing && <span className="block h-full bg-ink" style={{ width: `${(got / Math.max(max, 1e-9)) * 100}%` }} />}
      </span>
      <span className={cn('num text-right', strong && 'font-semibold')}>
        {missing ? <span className="text-ink-2">{missing}</span> : working ? <Explain working={working}>{figure}</Explain> : figure}
      </span>
    </li>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-rule py-1">
      <dt>{label}</dt>
      <dd className="num text-right font-semibold">{value}</dd>
    </div>
  )
}

function Findings({ title, keys, result, lang, t, none }: { title: string; keys: string[]; result: Result; lang: Lang; t: Dict; none: string }) {
  return (
    <div>
      <h4 className="mb-0.5 font-semibold">{title}</h4>
      {keys.length === 0 ? <p className="text-ink-2">{none}</p> : (
        <ul className="grid gap-0.5 leading-snug">
          {keys.map((k) => {
            const c = result.contributions.find((x) => x.key === k)!
            return <li key={k}>{CRIT_LABEL[k][lang]}: <span className="font-semibold">{formatHexCriterion(lang, t, k, c.value)}</span></li>
          })}
        </ul>
      )}
    </div>
  )
}
