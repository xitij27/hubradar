import type { ReactNode } from 'react'
import { Check, ChevronDown, HelpCircle, LocateFixed, PanelRightClose, PanelRightOpen, Pin, PinOff, X } from 'lucide-react'
import { CRITERIA, DIMENSION_LABELS, KO_KEYS, KO_LABELS } from '@/lib/scoring.js'
import { DEFAULTS } from '@/lib/model.js'
import { PLOT_RADIUS_M } from '@/lib/suitability.js'
import { Button } from '@/components/ui/button'
import { Explain } from '@/components/Explain'
import { RankMark } from '@/components/RankMark'
import { BreakEvenChart } from '@/components/BreakEvenChart'
import { StackedBar, Swatch } from '@/components/DimBar'
import { DIMS, DIM_COLOR, dimTotals } from '@/dims'
import { fill, type Dict, type Lang } from '@/i18n'
import { eur, num, pct } from '@/format'
import { formatHexCriterion } from '@/criteria'
import type { Result, Robust, Scenario, useSiteEconomics } from '@/plan'
import type { KoKey, Site } from '@/data'
import { cn } from '@/lib/utils'

type Detail = NonNullable<ReturnType<typeof useSiteEconomics>>
const CRIT_LABEL = Object.fromEntries((CRITERIA as { key: string; label: Record<Lang, string> }[]).map((c) => [c.key, c.label]))
const KO_LABEL = KO_LABELS as Record<string, Record<Lang, string>>

type Props = {
  lang: Lang; t: Dict; site: Site | undefined; result: Result | undefined; detail: Detail | null
  scored: number; robust: Robust; scenario: Scenario
  pinned: boolean; compareFull: boolean; onPin: () => void; onZoom: () => void; onClose: () => void
  /** fold the entry to a narrow rail so the map gets the width back (desktop only) */
  onCollapse?: () => void
}

/** The open site's dossier: who it is, its two governing figures, whether it is feasible, why it ranks, the money in
 *  detail (a model estimate), what it would take, and what the data cannot say yet. The same for a ranked hex and for
 *  any other hex opened from the map (rank null; its percentile among all scored hexes stands in for the rank). */
export function SiteEntry({ lang, t, site, result, detail, scored, robust, scenario, pinned, compareFull, onPin, onZoom, onClose, onCollapse }: Props) {
  if (!site || !result || !detail) return null // App renders the entry column only while a site is open
  const p = site.properties
  const e = detail.econ
  const failed = result.ko === 'fail'
  const verify = KO_KEYS.filter((k: string) => p.ko[k as KoKey] == null).length
  const failedKo = KO_KEYS.filter((k: string) => p.ko[k as KoKey] === false).map((k: string) => KO_LABEL[k][lang])
  const missing = result.contributions.filter((c) => c.missing).length
  const days = DEFAULTS.days, H = DEFAULTS.H
  const cost = e.net > 0
  const meta = [t[`type_${p.type}`]]
  const units = p.m.units ?? null
  const dims = DIMS.map((d) => ({ d, ...dimTotals(result.contributions, d), rows: result.contributions.filter((c) => c.dim === d) })).filter((x) => x.max > 0)
  const feas = failed ? fill(t.feasFail, { list: failedKo.join(', ') }) : verify > 0 ? fill(t.feasVerify, { n: verify }) : t.feasPass

  return (
    <aside aria-labelledby="entry-head" className="flex min-h-0 flex-col bg-paper lg:border-l lg:border-line">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* who and where */}
        <header className="px-5 pt-3 pb-3.5">
          {/* the same inked symbol as on the map and in the ranking */}
          <div className="flex items-center gap-2.5">
            <RankMark rank={result.rank} selected={!failed} failed={failed} size={28} />
            <p className="text-meta text-ink-2">
              {result.rank ? fill(t.pointsRank, { r: result.rank, n: scored })
                : failed ? t.badgeFail
                : result.pct != null ? fill(t.hexUnranked, { n: scored, p: pct(lang, result.pct) }) // a hex opened from the map
                : t.noScore}
            </p>
            <div className="-mr-2 ml-auto flex shrink-0">
              {onCollapse && (
                <Button variant="ghost" size="icon" className="max-lg:hidden" aria-label={t.hidePanel} title={t.hidePanel} onClick={onCollapse}>
                  <PanelRightClose aria-hidden />
                </Button>
              )}
              <Button variant="ghost" size="icon" aria-label={t.closeEntry} title={t.closeEntry} onClick={onClose}>
                <X aria-hidden />
              </Button>
            </div>
          </div>
          <h2 id="entry-head" className="mt-2 text-title font-semibold [text-wrap:balance]">{p.name}</h2>
          <p className="mt-1 text-meta text-ink-2">{meta.join(' · ')}</p>
          {p.m.people_2km != null && <p className="num text-meta text-ink-2">{fill(t.catchPeople, { n: num(lang, p.m.people_2km) })}</p>}
          {(robust[p.id]?.robust || failed || verify > 0 || !p.coord_verified) && (
            <ul className="mt-2.5 flex flex-wrap gap-1.5 text-caption font-medium">
              {robust[p.id]?.robust && <li className="rounded-xs border border-ink bg-ink px-1.5 py-px text-paper" title={t.robustHint}>{t.badgeRobust}</li>}
              {failed && <li className="rounded-xs border border-cost px-1.5 py-px text-cost">{t.badgeFail}</li>}
              {!failed && verify > 0 && <li className="rounded-xs border border-dashed border-ink-2 px-1.5 py-px">{fill(t.badgeVerify, { n: verify })}</li>}
              {!p.coord_verified && <li className="rounded-xs border border-dashed border-ink-2 px-1.5 py-px">{t.badgeLocation}</li>}
            </ul>
          )}
        </header>

        {/* the site's governing figure: the location score. Money is in its own section below. */}
        <div className="border-y border-line" aria-live="polite">
          <div className="px-5 pt-3 pb-3.5">
            <p className="text-caption text-ink-2">{t.points}</p>
            <p className="mt-1 flex items-baseline gap-1">
              {result.score === null ? <span className="text-lead text-ink-2">{t.noScore}</span> : (
                <Explain working={t.explainScore}><span className="text-hero font-medium tracking-tight">{num(lang, result.score)}</span></Explain>
              )}
              <span className="text-meta text-ink-2">/ 100</span>
            </p>
            {result.score !== null && (
              <StackedBar className="mt-2.5" height={6} scale={100}
                title={fill(t.scoreBar, { list: dims.map((x) => `${DIMENSION_LABELS[x.d][lang]} ${num(lang, x.points, 1)}`).join(', ') })}
                segments={dims.map((x) => ({ key: x.d, value: x.points, color: DIM_COLOR[x.d] }))} />
            )}
          </div>
          <p className="num border-t border-hair bg-panel px-5 py-1.5 text-caption text-ink-2">
            {fill(t.scenarioLine, { part: t[`part_${scenario.part}`], evidence: t[`evidence_${scenario.evidence}`], pb: scenario.pb, lam: pct(lang, scenario.lam) })}
          </p>
        </div>

        {/* feasibility: the six knock-outs */}
        <Block id="ko" title={t.feasHead} aside={<span className={cn(failed && 'text-cost')}>{feas}</span>}>
          <ul className="grid grid-cols-3 gap-px overflow-hidden rounded-sm border border-line bg-line">
            {KO_KEYS.map((k: string) => {
              const v = p.ko[k as KoKey]
              const Icon = v === true ? Check : v === false ? X : HelpCircle
              const status = v === true ? t.koPass : v === false ? t.koFailS : t.koVerifyS
              return (
                <li key={k} className={cn('flex items-center gap-1.5 bg-paper px-2 py-2 text-caption leading-tight', v === false && 'bg-cost/5 text-cost')} title={status}>
                  <Icon className={cn('size-3.5 shrink-0', v === null && 'text-ink-2')} strokeWidth={2.5} aria-label={status} />
                  <span>{KO_LABEL[k][lang]}</span>
                </li>
              )
            })}
          </ul>
        </Block>

        {/* room nearby: the plots that make this hex pass `space` (lib/suitability.js plotsNear), nearest first */}
        <Block id="plots" title={fill(t.plotsHead, { r: PLOT_RADIUS_M })}>
          {p.plots.length === 0 ? <p className="text-meta text-ink-2">{t.plotsNone}</p> : (
            <ul>
              {p.plots.slice(0, 5).map((q) => (
                <li key={q.id} className="flex items-baseline justify-between gap-3 border-b border-hair py-1.5 text-meta last:border-b-0">
                  <span className="min-w-0 truncate">{t[`land_${q.land}`]}{q.name && <span className="text-ink-2"> · {q.name}</span>}{(q.access === 'private' || q.access === 'customers') && <span className="text-ink-2"> ({t[`access_${q.access}`]})</span>}</span>
                  <span className="num shrink-0">{num(lang, q.area_m2)} m² · {q.dist > 0 ? fill(t.plotAway, { d: num(lang, Math.round(q.dist / 10) * 10) }) : t.plotHere}</span>
                </li>
              ))}
            </ul>
          )}
          {p.plots.length > 5 && <p className="mt-1 text-caption text-ink-2">{fill(t.plotsMore, { n: p.plots.length - 5 })}</p>}
          <p className="mt-1.5 text-caption text-ink-2">{t.plotsNote}</p>
        </Block>

        {!failed && (
          <>
            {/* main advantages and disadvantages, in words */}
            <Block id="sw" title={`${t.strengths} · ${t.weaknesses}`} srTitle>
              <div className="grid grid-cols-2 gap-5">
                <Findings title={t.strengths} sign="+" keys={result.strengths} result={result} lang={lang} t={t} none={t.none} />
                <Findings title={t.weaknesses} sign="−" keys={result.weaknesses} result={result} lang={lang} t={t} none={t.none} />
              </div>
            </Block>

            {/* where the points come from: one meter per dimension, every criterion one disclosure away */}
            <Block id="why" title={result.rank ? fill(t.whyHead, { r: result.rank }) : t.whyHeadNoRank}>
              <ul>
                {dims.map((x) => <Meter key={x.d} label={DIMENSION_LABELS[x.d][lang]} color={DIM_COLOR[x.d]} got={x.points} max={x.max} lang={lang} strong />)}
              </ul>
              <details className="group mt-2.5">
                <summary className="-mx-1.5 flex cursor-pointer items-center gap-1.5 rounded-sm px-1.5 py-1 text-meta font-medium transition-colors duration-150 hover:bg-hover">
                  <ChevronDown aria-hidden className="size-4 -rotate-90 text-ink-2 transition-transform duration-150 group-open:rotate-0" />
                  {fill(t.allCriteria, { n: result.contributions.length })}
                </summary>
                <p className="mt-1 text-caption text-ink-2">{t.whyNote}</p>
                {dims.map((x) => (
                  <div key={x.d} className="mt-3">
                    <p className="flex items-center gap-1.5 border-b border-line pb-1 text-meta font-medium"><Swatch color={DIM_COLOR[x.d]} />{DIMENSION_LABELS[x.d][lang]}</p>
                    <ul>
                      {x.rows.map((c) => {
                        const value = formatHexCriterion(lang, t, c.key, c.value)
                        return (
                          <Meter key={c.key} label={CRIT_LABEL[c.key][lang]} color={DIM_COLOR[x.d]} got={c.points} max={c.max} lang={lang} missing={c.missing ? t.missing : undefined}
                            working={fill(t.explainWhy, { v: value ?? '–', p: num(lang, c.points, 1), max: num(lang, c.max, 1) })} />
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </details>
            </Block>
          </>
        )}

        {/* the money in detail: a model estimate, every figure with its working */}
        <Block id="econ" title={t.econHead} aside={<span className="rounded-xs border border-dashed border-ink-2 px-1.5 py-px text-caption text-ink">{t.estimateTag}</span>}>
          <p className="-mt-1 mb-2 text-caption text-ink-2">{t.estimateNote}</p>
          <Group title={t.grpMoney}>
            <Row label={t.perYear} value={<Explain working={fill(t.explainNet, {
              cost: eur(lang, e.cost), site: eur(lang, e.siteYr), bikes: eur(lang, e.bikeYr), riders: eur(lang, e.riderYr), mgmt: eur(lang, e.mgmt),
              save: eur(lang, e.save), drv: eur(lang, e.saveDrv), van: eur(lang, e.saveVan),
            })}><span className={cost ? 'text-cost' : 'text-saving'}>{eur(lang, e.net, 0, true)}</span></Explain>} />
            <Row label={fill(t.overYears, { h: H })} value={<Explain working={fill(t.explainH, { net: eur(lang, e.net, 0, true), h: H })}>
              <span className={cost ? 'text-cost' : 'text-saving'}>{eur(lang, e.netH, 0, true)}</span>
            </Explain>} />
            <Row label={cost ? t.extraPerParcel : t.savingPerParcel} value={<Explain working={<>
              <p>{fill(t.explainP, { D: num(lang, detail.q.D), s: `${pct(lang, detail.q.s)} %`, c: `${pct(lang, detail.q.c)} %`, P: num(lang, e.P) })}</p>
              <p className="mt-1.5">{fill(t.explainPer, { net: eur(lang, e.net, 0, true), P: num(lang, e.P), days })}</p>
            </>}><span className={cost ? 'text-cost' : 'text-saving'}>{eur(lang, e.per, 2, true)}</span></Explain>} />
          </Group>
          <Group title={t.grpOps}>
            <Row label={t.bikes} value={<>
              <Explain working={fill(t.explainBikes, { P: num(lang, e.P), pb: scenario.pb, fte: num(lang, e.fte, 1) })}>{e.bikes}</Explain>
              <span className="ml-1.5 font-normal text-ink-2">{units === null ? t.roomUnknown : e.bikes > units ? t.roomTight : fill(t.roomFor, { u: units })}</span>
            </>} />
            <Row label={t.riders} value={num(lang, e.fte, 1)} />
            <Row label={t.vanRounds} value={num(lang, e.R, 1)} />
          </Group>
          <Group title={t.grpSustain} swatch="var(--cat-sustainability)">
            <Row label={t.co2} value={<>
              <Explain working={fill(t.explainCo2, { P: num(lang, e.P), p: DEFAULTS.co2p, fte: num(lang, e.fte, 1), b: DEFAULTS.co2b, days })}>{fill(t.co2Value, { kg: num(lang, e.co2t * 1000) })}</Explain>
              <span className="block font-normal text-ink-2">{fill(t.co2Horizon, { kg: num(lang, e.co2tH * 1000), h: H })}</span>
            </>} />
          </Group>
        </Block>

        {/* conditions for viability */}
        <Block id="wit" title={t.witHead}>
          <p className="-mt-1 mb-1.5 text-caption text-ink-2">{t.witIntro}</p>
          <dl>
            <Row label={t.witPb} value={detail.takes.pb === null ? <span className="font-normal text-ink-2">{t.notReachable}</span> : num(lang, detail.takes.pb)} />
            <Row label={t.witC} value={detail.takes.c === null ? <span className="font-normal text-ink-2">{t.notReachable}</span> : `${detail.takes.c} %`} />
            <Row label={t.witLam} value={detail.takes.lam === null ? <span className="font-normal text-ink-2">{t.notReachable}</span> : `${detail.takes.lam} %`} />
          </dl>
          <BreakEvenChart lang={lang} t={t} curve={detail.curve} pb={scenario.pb} />
          <p className="mt-3 text-meta">{fill(t.mc, { p: pct(lang, detail.chance) })}</p>
          <p className="mt-0.5 text-caption text-ink-2">{t.mcNote}</p>
        </Block>

        {/* what the data cannot say yet, then what a hex is (an area, not a plot) */}
        <Block id="limits" title={t.limitsHead} last>
          <ul className="grid gap-1 text-meta">
            {!p.coord_verified && <Limit dashed>{t.limitLocation}</Limit>}
            {!failed && verify > 0 && <Limit dashed>{fill(t.limitVerify, { n: verify })}</Limit>}
            {missing > 0 && <Limit hatched>{fill(t.limitMissing, { n: missing, m: result.contributions.length })}</Limit>}
            <Limit>{t.whyNote}</Limit>
          </ul>
          <p className="mt-3 max-w-[60ch] text-body">{t.hexNote}</p>
        </Block>
      </div>

      <div className="sticky bottom-0 z-10 flex gap-2 border-t border-line bg-paper px-5 py-3">
        <Button className="flex-1" variant={pinned ? 'outline' : 'default'} aria-pressed={pinned} disabled={!pinned && compareFull} onClick={onPin}>
          {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          {pinned ? t.unpin : compareFull ? t.compareFull : t.pin}
        </Button>
        <Button variant="outline" onClick={onZoom}><LocateFixed aria-hidden />{t.zoomTo}</Button>
      </div>
    </aside>
  )
}

/** The folded entry: a narrow rail that keeps the selection visible and opens the dossier again. */
export function SiteRail({ lang, t, site, result, onExpand }: { lang: Lang; t: Dict; site: Site; result: Result; onExpand: () => void }) {
  const name = site.properties.name
  const failed = result.ko === 'fail'
  return (
    <aside className="flex h-full min-h-0 w-12 flex-col items-center gap-3 border-l border-line bg-paper py-3" aria-label={name}>
      <Button variant="ghost" size="icon" aria-label={fill(t.showPanel, { name })} title={fill(t.showPanel, { name })} onClick={onExpand}>
        <PanelRightOpen aria-hidden />
      </Button>
      <RankMark rank={result.rank} selected={!failed} failed={failed} size={28} />
      {result.score !== null && <span className="num text-meta font-semibold">{num(lang, result.score)}</span>}
      <span aria-hidden className="min-h-0 truncate text-meta text-ink-2 [writing-mode:vertical-rl]">{name}</span>
    </aside>
  )
}

function Block({ id, title, aside, children, srTitle = false, last = false }: {
  id: string; title: string; aside?: ReactNode; children: ReactNode; srTitle?: boolean; last?: boolean
}) {
  return (
    <section aria-labelledby={`${id}-head`} className={cn('px-5 pt-3.5 pb-4', !last && 'border-b border-line')}>
      <div className={cn('flex items-baseline justify-between gap-3', srTitle ? 'sr-only' : 'mb-2')}>
        <h3 id={`${id}-head`} className="text-body font-semibold">{title}</h3>
        {aside && <p className="min-w-0 text-right text-meta text-ink-2">{aside}</p>}
      </div>
      {children}
    </section>
  )
}

function Group({ title, swatch, children }: { title: string; swatch?: string; children: ReactNode }) {
  return (
    <div className="mt-2.5">
      <p className="flex items-center gap-1.5 text-caption font-medium text-ink-2">{swatch && <Swatch color={swatch} />}{title}</p>
      <dl>{children}</dl>
    </div>
  )
}

/** One meter row: name, a bar in its dimension's colour against its maximum, the figure. Missing values show a hatched track. */
function Meter({ label, color, got, max, lang, strong = false, missing, working }: {
  label: string; color: string; got: number; max: number; lang: Lang; strong?: boolean; missing?: string; working?: string
}) {
  const figure = `${num(lang, got, 1)} / ${num(lang, max, 1)}`
  return (
    <li className={cn('grid grid-cols-[minmax(0,1fr)_88px_72px] items-center gap-2.5 border-b border-hair py-1.5 last:border-b-0', strong ? 'text-body' : 'text-meta')}>
      <span className="leading-snug">{label}</span>
      <span className={cn('h-1.5 overflow-hidden rounded-full bg-ink/8', missing && 'hatch')} aria-hidden>
        {!missing && <span className="block h-full rounded-full" style={{ width: `${(got / Math.max(max, 1e-9)) * 100}%`, background: color }} />}
      </span>
      <span className={cn('num text-right', strong && 'font-semibold')}>
        {missing ? <span className="font-normal text-ink-2">{missing}</span> : working ? <Explain working={working}>{figure}</Explain> : figure}
      </span>
    </li>
  )
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-hair py-1.5 text-body last:border-b-0">
      <dt className="text-ink-2 first-letter:uppercase">{label}</dt>
      <dd className="num text-right font-semibold">{value}</dd>
    </div>
  )
}

function Findings({ title, sign, keys, result, lang, t, none }: { title: string; sign: '+' | '−'; keys: string[]; result: Result; lang: Lang; t: Dict; none: string }) {
  return (
    <div>
      <h4 className="mb-1 text-meta font-semibold">{title}</h4>
      {keys.length === 0 ? <p className="text-meta text-ink-2">{none}</p> : (
        <ul className="grid gap-1.5 text-meta leading-snug">
          {keys.map((k) => {
            const c = result.contributions.find((x) => x.key === k)!
            return (
              <li key={k} className="flex gap-1.5">
                <b aria-hidden className={cn('w-2.5 shrink-0 font-semibold', sign === '+' ? 'text-ink' : 'text-cost')}>{sign}</b>
                <span>{CRIT_LABEL[k][lang]}: <span className="num font-semibold">{formatHexCriterion(lang, t, k, c.value)}</span></span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** One limitation of the data, keyed like the plan marks it: dashed for "to check", hatched for missing. */
function Limit({ children, dashed = false, hatched = false }: { children: ReactNode; dashed?: boolean; hatched?: boolean }) {
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden className={cn('mt-[5px] block h-2.5 w-3.5 shrink-0 rounded-[1px] border', dashed ? 'border-dashed border-ink-2' : hatched ? 'hatch border-ink-3' : 'border-ink-3 bg-ink/5')} />
      <span className="text-ink-2">{children}</span>
    </li>
  )
}
