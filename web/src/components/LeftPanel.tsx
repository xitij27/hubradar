import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { ChevronDown, Pin } from 'lucide-react'
import { DIMENSIONS, DIMENSION_LABELS, KO_KEYS, KO_LABELS, normaliseWeights } from '@/lib/scoring.js'
import { EVIDENCE, PARTICIPATION } from '@/lib/model.js'
import { Segmented } from '@/components/ui/toggle-group'
import { Slider } from '@/components/ui/slider'
import { RankMark } from '@/components/RankMark'
import { fill, type Dict, type Lang } from '@/i18n'
import { eur, num, pct } from '@/format'
import { PROFILE_IDS, type Dim, type Econ, type ProfileId, type Result, type Robust, type Scenario, type Weights } from '@/plan'
import type { Site } from '@/data'
import { siteName } from '@/siteNames'
import { cn } from '@/lib/utils'

type Props = {
  lang: Lang; t: Dict
  profile: ProfileId; weights: Weights; onProfile: (p: Exclude<ProfileId, 'custom'>) => void; onWeight: (d: Dim, v: number) => void
  scenario: Scenario; onScenario: (s: Scenario) => void
  results: Result[]; scored: number; byId: Map<string, Site>; econ: Map<string, Econ>; robust: Robust
  selected: string | null; onSelect: (id: string) => void; compare: string[]
  /** a click opens the site, or closes it when it is already open */
  onToggle: (id: string) => void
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

function Section({ title, aside, children, className }: { title: string; aside?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('border-b border-ink px-4 pt-3 pb-4', className)}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="caps">{title}</h2>
        {aside && <p className="text-sm text-ink-2">{aside}</p>}
      </div>
      {children}
    </section>
  )
}

function Weighting({ lang, t, profile, weights, onProfile, onWeight }: Props) {
  const norm = normaliseWeights(weights) as Weights
  return (
    <Section title={t.weightsHead} aside={t.weightsHint}>
      <Segmented
        fit size="sm"
        label={t.weightsHead}
        value={profile === 'custom' ? null : profile}
        onChange={onProfile}
        options={PROFILE_IDS.map((id) => ({ value: id, label: t[`profile_${id}`] }))}
      />
      {profile === 'custom' && <p className="mt-2 text-sm text-ink-2">{t.weightsCustomNote}</p>}
      <div className="mt-2.5 grid grid-cols-2 gap-x-5 gap-y-1.5">
        {(DIMENSIONS as Dim[]).map((d) => (
          <div key={d} className="flex flex-col justify-end">
            <span className="text-sm leading-tight">{DIMENSION_LABELS[d][lang]}</span>
            <div className="flex items-center gap-2">
              <Slider
                label={DIMENSION_LABELS[d][lang]}
                valueText={`${pct(lang, norm[d])} %`}
                min={0} max={100} step={1}
                value={[Math.round(weights[d] * 100)]}
                onValueChange={([v]) => onWeight(d, v / 100)}
              />
              <span className="num w-10 shrink-0 text-right text-sm font-semibold whitespace-nowrap">{pct(lang, norm[d])} %</span>
            </div>
          </div>
        ))}
      </div>
    </Section>
  )
}

function ScenarioBlock({ lang, t, scenario, onScenario }: Props) {
  const set = (patch: Partial<Scenario>) => onScenario({ ...scenario, ...patch })
  return (
    <Section title={t.scenarioHead} aside={t.scenarioHint}>
      <p className="mb-1 text-sm font-semibold" title={t[`evidenceNote_${scenario.evidence}`]}>{t.evidenceLabel}</p>
      <Segmented
        size="sm"
        label={t.evidenceLabel}
        value={scenario.evidence}
        // switching the evidence resets parcels per bike to that source's figure
        onChange={(e) => set({ evidence: e, pb: EVIDENCE[e].pb })}
        options={(['icem', 'bench'] as const).map((e) => ({ value: e, label: t[`evidence_${e}`], title: t[`evidenceNote_${e}`] }))}
      />
      <p className="mt-2.5 mb-1 flex justify-between text-sm"><span className="font-semibold">{t.participationLabel}</span><span className="text-ink-2">{fill(t.partNote, { p: pct(lang, PARTICIPATION[scenario.part]) })}</span></p>
      <Segmented
        size="sm"
        label={t.participationLabel}
        value={scenario.part}
        onChange={(v) => set({ part: v })}
        options={(['dpd', 'two', 'four', 'all'] as const).map((v) => ({ value: v, label: t[`part_${v}`] }))}
      />
      <details className="group mt-2.5">
        <summary className="flex cursor-pointer list-none items-center gap-1 text-sm whitespace-nowrap hover:underline">
          <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180" />
          <span className="font-semibold">{t.fineTune}</span>
          <span className="num truncate text-ink-2">{fill(t.fineTuneSummary, { pb: scenario.pb, lam: pct(lang, scenario.lam) })}</span>
        </summary>
      <div className="mt-2 grid gap-2">
        <div>
          <div className="flex justify-between text-[0.9375rem]"><span>{t.pbLabel}</span><span className="num font-semibold">{scenario.pb}</span></div>
          <Slider label={t.pbLabel} min={40} max={250} step={5} value={[scenario.pb]} onValueChange={([v]) => set({ pb: v })} />
        </div>
        <div>
          <div className="flex justify-between text-[0.9375rem]"><span>{t.lamLabel}</span><span className="num font-semibold">{pct(lang, scenario.lam)} %</span></div>
          <Slider label={t.lamLabel} valueText={`${pct(lang, scenario.lam)} %`} min={0} max={50} step={5} value={[Math.round(scenario.lam * 100)]} onValueChange={([v]) => set({ lam: v / 100 })} />
        </div>
      </div>
      </details>
      <p className="mt-1.5 text-[0.8125rem] leading-snug text-ink-2">{t[`evidenceNote_${scenario.evidence}`]}</p>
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

export function Ranking({ lang, t, results, scored, byId, econ, robust, selected, onSelect, onToggle, compare }: Props) {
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
    <section className="px-4 pt-3 pb-4" aria-labelledby="ranking-head">
      <div className="mb-1.5 flex items-baseline justify-between">
        <h2 id="ranking-head" className="caps">{t.rankingHead}</h2>
        <p className="text-sm text-ink-2">{fill(t.rankingMeta, { n: scored, m: results.length })}</p>
      </div>
      <table className="w-full table-fixed border-collapse text-[0.9375rem]">
        <colgroup><col className="w-9" /><col /><col className="w-12" /><col className="w-[74px]" /></colgroup>
        <thead>
          <tr className="border-b border-ink text-left text-xs font-semibold tracking-[0.08em] text-ink-2 uppercase">
            <th scope="col" className="py-1.5 font-semibold"><span className="sr-only">{t.colRank}</span>#</th>
            <th scope="col" className="py-1.5 font-semibold">{t.colSite}</th>
            <th scope="col" className="py-1.5 pl-2 text-right font-semibold">{t.colScore}</th>
            <th scope="col" className="py-1.5 pl-2 text-right font-semibold">{t.colEur}</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r, i) => {
            const site = byId.get(r.id)!.properties
            const e = econ.get(r.id)
            const on = r.id === selected
            const failed = r.ko === 'fail'
            const reasons = failed ? KO_KEYS.filter((k: string) => site.ko[k as keyof typeof site.ko] === false).map((k: string) => (KO_LABELS as Record<string, Record<Lang, string>>)[k][lang]).join(', ') : ''
            return (
              <tr
                key={r.id}
                ref={register(r.id)}
                onClick={() => onToggle(r.id)}
                className={cn('cursor-pointer border-b border-rule transition-colors duration-150', on ? 'bg-rose-wash' : 'hover:bg-muted')}
              >
                <td className="py-1.5 align-middle"><RankMark rank={r.rank} selected={on} failed={failed} size={26} /></td>
                <td className="min-w-0 py-1.5 pr-1 align-middle">
                  <button
                    type="button"
                    ref={(el) => { if (el) buttons.current.set(r.id, el); else buttons.current.delete(r.id) }}
                    aria-current={on ? 'true' : undefined}
                    onKeyDown={(ev) => step(ev, i)}
                    className={cn('line-clamp-2 block w-full text-left leading-snug font-semibold', failed && 'text-ink-2')}
                  >
                    {siteName(lang, site)}
                  </button>
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-[0.8125rem] text-ink-2">
                    {failed ? fill(t.koFailReason, { list: reasons }) : t[`type_${site.type}`]}
                    {robust[r.id]?.robust && <span title={t.robustHint} className="border border-ink px-1 text-[0.6875rem] font-semibold tracking-[0.08em] text-ink uppercase">{t.robust}</span>}
                    {compare.includes(r.id) && <Pin aria-label={t.inComparison} className="size-3.5 text-ink" />}
                  </span>
                </td>
                <td className="num py-1.5 pl-2 text-right align-middle text-base font-semibold">{r.score === null ? '–' : num(lang, r.score)}</td>
                <td className={cn('num py-1.5 pl-2 text-right align-middle whitespace-nowrap', failed || !e ? 'text-ink-2' : e.per > 0 ? 'text-cost' : 'text-saving')}>
                  {failed || !e ? '–' : eur(lang, e.per, 2, true)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[0.8125rem] text-ink-2">{t.keysHint}</p>
    </section>
  )
}
