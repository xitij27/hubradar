import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { CRITERIA, DIMENSION_LABELS } from '@/lib/scoring.js'
import { DEFAULTS } from '@/lib/model.js'
import { Button } from '@/components/ui/button'
import { RankMark } from '@/components/RankMark'
import { StackedBar, Swatch } from '@/components/DimBar'
import { DIMS, DIM_COLOR, dimTotals } from '@/dims'
import { fill, type Dict, type Lang } from '@/i18n'
import { eur, num } from '@/format'
import { formatHexCriterion } from '@/criteria'
import { PROFILE_IDS, type Econ, type Result, type Robust } from '@/plan'
import type { Site } from '@/data'
import { cn } from '@/lib/utils'

const CRIT_LABEL = Object.fromEntries((CRITERIA as { key: string; label: Record<Lang, string> }[]).map((c) => [c.key, c.label]))

type Props = {
  lang: Lang; t: Dict; ids: string[]; byId: Map<string, Site>; results: Map<string, Result>; econ: Map<string, Econ>; robust: Robust
  selected: string | null; onSelect: (id: string) => void; onRemove: (id: string) => void; onClear: () => void
}

/** The short list side by side: the table that goes on the recommendation slide. */
export function CompareTray({ lang, t, ids, byId, results, econ, robust, selected, onSelect, onRemove, onClear }: Props) {
  const [open, setOpen] = useState(true)
  if (ids.length === 0) return null
  const H = DEFAULTS.H
  const cols = ids.map((id) => ({ id, site: byId.get(id)!, r: results.get(id)!, e: econ.get(id)! }))

  return (
    <section aria-labelledby="compare-head" className="flex max-h-[46vh] min-h-0 flex-col border-t border-ink bg-paper lg:max-h-[34%]">
      <div className="flex items-center gap-3 border-b border-line px-4 py-1.5">
        <h2 id="compare-head" className="text-body font-semibold">{t.compareHead} <span className="num font-normal text-ink-2">{ids.length}/4</span></h2>
        {ids.length === 1 && <p className="truncate text-meta text-ink-2">{t.compareOne}</p>}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={onClear}>{t.clearAll}</Button>
          <Button size="icon" variant="ghost" aria-expanded={open} aria-label={open ? t.collapse : t.expand} title={open ? t.collapse : t.expand} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
          </Button>
        </div>
      </div>
      {open && ids.length > 1 && (
        <div className="min-h-0 overflow-auto">
          <table className="w-full min-w-[640px] table-fixed border-collapse text-body">
            <colgroup><col className="w-[196px]" />{cols.map((c) => <col key={c.id} />)}</colgroup>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="sticky left-0 bg-paper px-4 py-2 text-left"><span className="sr-only">{t.colSite}</span></th>
                {cols.map(({ id, site, r }) => (
                  <th key={id} scope="col" className={cn('border-l border-line px-3 py-2 text-left align-top font-normal', id === selected && 'bg-select')}>
                    <div className="flex items-start gap-2">
                      <RankMark rank={r.rank} failed={r.ko === 'fail'} selected={id === selected} size={22} className="mt-px" />
                      <button type="button" onClick={() => onSelect(id)} className="min-w-0 flex-1 rounded-xs text-left leading-snug font-semibold underline-offset-2 hover:underline">
                        {site.properties.name}
                      </button>
                      <Button size="icon" variant="ghost" className="-mt-1 -mr-2 size-7" aria-label={`${t.remove}: ${site.properties.name}`} onClick={() => onRemove(id)}><X aria-hidden /></Button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Tr label={t.points} cells={cols.map((c) => (
                <span key={c.id} className="flex items-center gap-3">
                  <b className="num w-7 text-lead font-semibold">{c.r.score === null ? '–' : num(lang, c.r.score)}</b>
                  {c.r.score !== null && <StackedBar className="max-w-28" height={5} scale={100}
                    segments={DIMS.map((d) => ({ key: d, value: dimTotals(c.r.contributions, d).points, color: DIM_COLOR[d] }))} />}
                </span>
              ))} />
              <Tr label={t.compareRank} cells={cols.map((c) => (
                <span key={c.id} className="grid grid-cols-2 gap-x-3 text-meta">
                  {PROFILE_IDS.map((p) => (
                    <span key={p} className="flex justify-between gap-2"><span className="truncate text-ink-2">{t[`profile_${p}`]}</span><b className="num font-semibold">{robust[c.id]?.ranks[p] ?? '–'}</b></span>
                  ))}
                </span>
              ))} />
              {DIMS.map((d) => (
                <Tr key={d} label={<><Swatch color={DIM_COLOR[d]} className="mt-[5px]" /><span>{DIMENSION_LABELS[d][lang]}</span></>} cells={cols.map((c) => {
                  const x = dimTotals(c.r.contributions, d)
                  return (
                    <span key={c.id} className="flex items-center gap-3">
                      <span className="num w-[76px] shrink-0">{num(lang, x.points, 1)} / {num(lang, x.max, 1)}</span>
                      <span aria-hidden className="h-1.5 max-w-24 flex-1 overflow-hidden rounded-full bg-ink/8">
                        <span className="block h-full rounded-full" style={{ width: `${(x.points / Math.max(x.max, 1e-9)) * 100}%`, background: DIM_COLOR[d] }} />
                      </span>
                    </span>
                  )
                })} />
              ))}
              <Tr label={t.tipEur} cells={cols.map((c) => <b key={c.id} className={cn('num font-semibold', c.e.per > 0 ? 'text-cost' : 'text-saving')}>{eur(lang, c.e.per, 2, true)}</b>)} />
              <Tr label={fill(t.compareNet, { h: H })} cells={cols.map((c) => <span key={c.id} className="num">{eur(lang, c.e.netH, 0, true)}</span>)} />
              <Tr label={<><Swatch color="var(--cat-sustainability)" className="mt-[5px]" /><span>{fill(t.compareCo2, { h: H })}</span></>} cells={cols.map((c) => <span key={c.id} className="num">{num(lang, c.e.co2tH * 1000)} kg</span>)} />
              <Tr label={t.strengths} cells={cols.map((c) => <List key={c.id} lang={lang} t={t} r={c.r} keys={c.r.strengths} none={t.none} sign="+" />)} />
              <Tr label={t.weaknesses} cells={cols.map((c) => <List key={c.id} lang={lang} t={t} r={c.r} keys={c.r.weaknesses} none={t.none} sign="−" />)} />
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Tr({ label, cells }: { label: ReactNode; cells: ReactNode[] }) {
  return (
    <tr className="border-b border-hair align-top">
      <th scope="row" className="sticky left-0 bg-paper px-4 py-1.5 text-left text-meta font-normal text-ink-2"><span className="flex gap-1.5">{label}</span></th>
      {cells.map((c, i) => <td key={i} className="border-l border-line px-3 py-1.5">{c}</td>)}
    </tr>
  )
}

function List({ lang, t, r, keys, none, sign }: { lang: Lang; t: Dict; r: Result; keys: string[]; none: string; sign: '+' | '−' }) {
  if (keys.length === 0) return <span className="text-meta text-ink-2">{none}</span>
  return (
    <ul className="grid gap-1 text-meta leading-snug">
      {keys.map((k) => (
        <li key={k} className="flex gap-1.5">
          <b aria-hidden className={cn('w-2.5 shrink-0', sign === '+' ? 'text-ink' : 'text-cost')}>{sign}</b>
          <span>{CRIT_LABEL[k][lang]}: <b className="num font-semibold">{formatHexCriterion(lang, t, k, r.contributions.find((x) => x.key === k)?.value ?? null)}</b></span>
        </li>
      ))}
    </ul>
  )
}
