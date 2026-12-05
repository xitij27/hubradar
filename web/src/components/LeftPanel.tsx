import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, Pin } from 'lucide-react'
import { DIMENSION_LABELS, KO_KEYS, KO_LABELS, normaliseWeights } from '@/lib/scoring.js'
import { EVIDENCE, PARTICIPATION } from '@/lib/model.js'
import { Segmented } from '@/components/ui/toggle-group'
import { Slider } from '@/components/ui/slider'
import { RankMark } from '@/components/RankMark'
import { Explain } from '@/components/Explain'
import { StackedBar, Swatch } from '@/components/DimBar'
import { DIMS, DIM_COLOR, dimTotals } from '@/dims'
import { fill, type Dict, type Lang } from '@/i18n'
import { num, pct } from '@/format'
import { PROFILE_IDS, type Dim, type ProfileId, type Result, type Robust, type Scenario, type Weights } from '@/plan'
import type { Site } from '@/data'
import { cn } from '@/lib/utils'

type Props = {
  lang: Lang; t: Dict
  profile: ProfileId; weights: Weights; onProfile: (p: Exclude<ProfileId, 'custom'>) => void; onWeight: (d: Dim, v: number) => void
  scenario: Scenario; onScenario: (s: Scenario) => void
  results: Result[]; scored: number; byId: Map<string, Site>; robust: Robust
  selected: string | null; onSelect: (id: string) => void; compare: string[]
  /** a click opens the site, or closes it when it is already open */
  onToggle: (id: string) => void
  /** the active weighting in words, e.g. "Balanced" or "Custom 40/20/20/20" */
  weightingLabel: string
}

/** Whose priorities count and which scenario the € figures use. */
export function Controls(p: Props) {
  return (
    <div className="flex flex-col">
      <Weighting {...p} />
      <ScenarioBlock {...p} />
    </div>
  )
}

/** A sidebar section whose head folds it; folded, the head carries a one-line summary of the settings inside. */
function Section({ id, title, aside, summary, collapseLabel, expandLabel, children, startOpen = true }: {
  id: string; title: string; aside?: string; summary: string; collapseLabel: string; expandLabel: string; children: ReactNode; startOpen?: boolean
}) {
  const [open, setOpen] = useState(startOpen)
  return (
    <section aria-labelledby={`${id}-head`} className={cn('border-b border-line px-4 pt-3', open ? 'pb-4' : 'pb-3')}>
      <h2 id={`${id}-head`}>
        <button
          type="button" aria-expanded={open} aria-controls={`${id}-body`} title={open ? collapseLabel : expandLabel}
          onClick={() => setOpen(!open)}
          className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-1.5 rounded-sm px-1.5 py-1 text-left transition-colors duration-150 hover:bg-ink/5"
        >
          <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-ink-2 transition-transform duration-150', !open && '-rotate-90')} />
          <span className="text-body font-semibold">{title}</span>
          <span className="ml-auto min-w-0 truncate pl-2 text-meta text-ink-2">{open ? aside : summary}</span>
        </button>
      </h2>
      {open && <div id={`${id}-body`} className="mt-2.5">{children}</div>}
    </section>
  )
}

function Weighting({ lang, t, profile, weights, onProfile, onWeight, weightingLabel }: Props) {
  const norm = normaliseWeights(weights) as Weights
  return (
    <Section id="weights" title={t.weightsHead} aside={t.weightsHint} summary={weightingLabel} collapseLabel={t.collapse} expandLabel={t.expand}>
      <Segmented
        fit size="sm"
        label={t.weightsHead}
        value={profile === 'custom' ? null : profile}
        onChange={onProfile}
        options={PROFILE_IDS.map((id) => ({ value: id, label: t[`profile_${id}`] }))}
      />
      {profile === 'custom' && <p className="mt-1.5 text-caption text-ink-2">{t.weightsCustomNote}</p>}

      {/* the four weights as one bar: what share of the 100 points each dimension can earn */}
      <figure className="mt-3.5">
        <figcaption className="mb-1.5 text-caption text-ink-2">{t.composition}</figcaption>
        <StackedBar height={8} scale={1} segments={DIMS.map((d) => ({ key: d, value: norm[d], color: DIM_COLOR[d] }))} />
      </figure>

      <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2.5">
        {DIMS.map((d) => {
          const off = norm[d] === 0
          return (
            <li key={d} className="flex flex-col justify-end">
              <span className={cn('flex items-start gap-1.5 text-meta leading-tight', off && 'text-ink-2')}>
                <Swatch color={DIM_COLOR[d]} off={off} className="mt-[3px]" />
                <span>{DIMENSION_LABELS[d][lang]}{off && <span className="text-ink-2"> · {t.weightOff}</span>}</span>
              </span>
              <span className="flex items-center gap-2">
                <Slider
                  tone={DIM_COLOR[d]}
                  label={DIMENSION_LABELS[d][lang]}
                  valueText={`${pct(lang, norm[d])} %`}
                  min={0} max={100} step={1}
                  value={[Math.round(weights[d] * 100)]}
                  onValueChange={([v]) => onWeight(d, v / 100)}
                />
                <span className="num w-10 shrink-0 text-right text-meta font-semibold whitespace-nowrap">{pct(lang, norm[d])} %</span>
              </span>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function ScenarioBlock({ lang, t, scenario, onScenario }: Props) {
  const set = (patch: Partial<Scenario>) => onScenario({ ...scenario, ...patch })
  const summary = fill(t.scenarioLine, { part: t[`part_${scenario.part}`], evidence: t[`evidence_${scenario.evidence}`], pb: scenario.pb, lam: pct(lang, scenario.lam) })
  return (
    // On short screens (the 1280 × 760 projector) the scenario starts folded to its summary, so the ranking stays in view;
    // carrier participation is also in the site entry, beside the € figure it moves.
    <Section id="scenario" title={t.scenarioHead} aside={t.scenarioHint} summary={summary} collapseLabel={t.collapse} expandLabel={t.expand}
      startOpen={typeof window === 'undefined' || window.innerHeight >= 880}>
      <p className="mb-1.5 text-meta font-medium">
        <Explain working={t[`evidenceNote_${scenario.evidence}`]}>{t.evidenceLabel}</Explain>
      </p>
      <Segmented
        size="sm"
        label={t.evidenceLabel}
        value={scenario.evidence}
        // switching the evidence resets parcels per bike to that source's figure
        onChange={(e) => set({ evidence: e, pb: EVIDENCE[e].pb })}
        options={(['icem', 'bench'] as const).map((e) => ({ value: e, label: t[`evidence_${e}`], title: t[`evidenceNote_${e}`] }))}
      />
      <p className="mt-3 mb-1.5 flex items-baseline justify-between gap-2 text-meta">
        <span className="font-medium">{t.participationLabel}</span>
        <span className="num text-caption text-ink-2">{fill(t.partNote, { p: pct(lang, PARTICIPATION[scenario.part]) })}</span>
      </p>
      <Segmented
        size="sm"
        label={t.participationLabel}
        value={scenario.part}
        onChange={(v) => set({ part: v })}
        options={(['dpd', 'two', 'four', 'all'] as const).map((v) => ({ value: v, label: t[`part_${v}`] }))}
      />
      <details className="group mt-3 border-t border-hair pt-2">
        <summary className="-mx-1.5 flex cursor-pointer items-center gap-1.5 rounded-sm px-1.5 py-1 text-meta whitespace-nowrap transition-colors duration-150 hover:bg-ink/5">
          <ChevronDown aria-hidden className="size-4 shrink-0 -rotate-90 text-ink-2 transition-transform duration-150 group-open:rotate-0" />
          <span className="font-medium">{t.fineTune.replace(/:$/, '')}</span>
          <span className="num ml-auto truncate text-ink-2">{fill(t.fineTuneSummary, { pb: scenario.pb, lam: pct(lang, scenario.lam) })}</span>
        </summary>
        <div className="mt-2 grid gap-2.5 pl-[22px]">
          <label className="block">
            <span className="flex justify-between text-meta"><span>{t.pbLabel}</span><span className="num font-semibold">{scenario.pb}</span></span>
            <Slider label={t.pbLabel} min={40} max={250} step={5} value={[scenario.pb]} onValueChange={([v]) => set({ pb: v })} />
          </label>
          <label className="block">
            <span className="flex justify-between text-meta"><span>{t.lamLabel}</span><span className="num font-semibold">{pct(lang, scenario.lam)} %</span></span>
            <Slider label={t.lamLabel} valueText={`${pct(lang, scenario.lam)} %`} min={0} max={50} step={5} value={[Math.round(scenario.lam * 100)]} onValueChange={([v]) => set({ lam: v / 100 })} />
          </label>
          <p className="text-caption text-ink-2">{t[`evidenceNote_${scenario.evidence}`]}</p>
        </div>
      </details>
    </Section>
  )
}

/** Rows keep their place on screen while their rank changes, then travel to the new one (FLIP). */
function useTravellingRows(order: string) {
  const rows = useRef(new Map<string, HTMLElement>())
  const last = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    rows.current.forEach((el, id) => {
      const top = el.offsetTop
      const before = last.current.get(id)
      if (!still && before !== undefined && before !== top) {
        el.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'translateY(0)' }], { duration: 260, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
      }
      last.current.set(id, top)
    })
  }, [order])
  return (id: string) => (el: HTMLElement | null) => { if (el) rows.current.set(id, el); else rows.current.delete(id) }
}

export function Ranking({ lang, t, results, scored, byId, robust, selected, onSelect, onToggle, compare, weightingLabel }: Props) {
  const register = useTravellingRows(results.map((r) => r.id).join())
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const step = (e: KeyboardEvent, i: number) => {
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? results.length - 1 : null
    if (to === null || to < 0 || to >= results.length) return
    e.preventDefault()
    onSelect(results[to].id)
    buttons.current.get(results[to].id)?.focus()
  }
  return (
    <section className="pt-3 pb-4" aria-labelledby="ranking-head">
      <div className="flex items-baseline justify-between gap-3 px-4">
        <h2 id="ranking-head" className="text-body font-semibold">{t.rankingHead}</h2>
        <p className="min-w-0 truncate text-meta text-ink-2">{fill(t.rankingWeighting, { w: weightingLabel })} · {fill(t.rankingMeta, { n: scored, m: results.length })}</p>
      </div>
      <table className="mt-2 w-full table-fixed border-collapse">
        <colgroup><col className="w-[50px]" /><col /><col className="w-[72px]" /></colgroup>
        <thead>
          <tr className="border-b border-line text-left text-caption text-ink-2">
            <th scope="col" className="py-1.5 pl-4 font-normal"><span className="sr-only">{t.colRank}</span>#</th>
            <th scope="col" className="py-1.5 font-normal">{t.colSite}</th>
            <th scope="col" className="py-1.5 pr-4 pl-1 text-right font-normal">{t.colScore}</th>
            </tr>
        </thead>
        <tbody>
          {results.map((r, i) => {
            const site = byId.get(r.id)!.properties
            const on = r.id === selected
            const failed = r.ko === 'fail'
            const reasons = failed ? KO_KEYS.filter((k: string) => site.ko[k as keyof typeof site.ko] === false).map((k: string) => (KO_LABELS as Record<string, Record<Lang, string>>)[k][lang]).join(', ') : ''
            const parts = DIMS.map((d) => ({ d, ...dimTotals(r.contributions, d) }))
            return (
              <tr
                key={r.id}
                ref={register(r.id)}
                onClick={() => onToggle(r.id)}
                className={cn('cursor-pointer border-b border-hair transition-colors duration-150', on ? 'bg-select' : 'hover:bg-hover')}
              >
                <td className={cn('py-2.5 pl-4 align-top', on && 'shadow-[inset_3px_0_0_var(--ink)]')}>
                  <RankMark rank={r.rank} selected={on} failed={failed} size={26} />
                </td>
                <td className="min-w-0 py-2.5 pr-2 align-top">
                  <button
                    type="button"
                    ref={(el) => { if (el) buttons.current.set(r.id, el); else buttons.current.delete(r.id) }}
                    aria-current={on ? 'true' : undefined}
                    title={site.name}
                    onKeyDown={(ev) => step(ev, i)}
                    className={cn('line-clamp-2 w-full rounded-xs text-left text-body leading-snug font-medium', failed && 'text-ink-2')}
                  >
                    {site.name}
                  </button>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-caption text-ink-2">
                    <span className={cn('truncate', failed && 'text-cost')}>{failed ? fill(t.koFailReason, { list: reasons }) : t[`type_${site.type}`]}</span>
                    {robust[r.id]?.robust && <span title={t.robustHint} className="shrink-0 rounded-xs border border-ink/70 px-1 text-micro font-medium text-ink">{t.robust}</span>}
                    {compare.includes(r.id) && <Pin aria-label={t.inComparison} className="size-3.5 shrink-0 text-ink" />}
                  </span>
                </td>
                <td className="py-2.5 pr-4 pl-1 text-right align-top">
                  <span className="num block text-lead leading-[1.375rem] font-semibold">{r.score === null ? '–' : num(lang, r.score)}</span>
                  {r.score !== null && (
                    <StackedBar
                      className="mt-1 ml-auto w-11" height={4} scale={100}
                      title={fill(t.scoreBar, { list: parts.map((x) => `${DIMENSION_LABELS[x.d][lang]} ${num(lang, x.points, 1)}`).join(', ') })}
                      segments={parts.map((x) => ({ key: x.d, value: x.points, color: DIM_COLOR[x.d] }))}
                    />
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-2 px-4 text-caption text-ink-2">{t.keysHint}</p>
    </section>
  )
}
