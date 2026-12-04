import { useState } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { CRITERIA, DIMENSIONS, DIMENSION_LABELS } from '@/lib/scoring.js'
import { DEFAULTS } from '@/lib/model.js'
import { Button } from '@/components/ui/button'
import { fill, type Dict, type Lang } from '@/i18n'
import { eur, num } from '@/format'
import { formatCriterion } from '@/criteria'
import { PROFILE_IDS, type Dim, type Econ, type Result, type Robust } from '@/plan'
import type { Site } from '@/data'
import { siteName } from '@/siteNames'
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
    <section aria-labelledby="compare-head" className="flex max-h-[46vh] min-h-0 flex-col border-t-2 border-ink bg-paper lg:max-h-[30%]">
      <div className="flex items-center gap-3 border-b border-ink px-4 py-1.5">
        <h2 id="compare-head" className="caps">{t.compareHead} · {ids.length}/4</h2>
        {ids.length === 1 && <p className="text-sm text-ink-2">{t.compareOne}</p>}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={onClear}>{t.clearAll}</Button>
          <Button size="icon" variant="ghost" aria-expanded={open} aria-label={open ? t.collapse : t.expand} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
          </Button>
        </div>
      </div>
      {open && ids.length > 1 && (
        <div className="min-h-0 overflow-auto">
          <table className="w-full min-w-[640px] table-fixed border-collapse text-[0.9375rem]">
            <colgroup><col className="w-[200px]" />{cols.map((c) => <col key={c.id} />)}</colgroup>
            <thead>
              <tr className="border-b border-ink">
                <th scope="col" className="px-4 py-2 text-left"><span className="sr-only">{t.colSite}</span></th>
                {cols.map(({ id, site, r }) => (
                  <th key={id} scope="col" className={cn('border-l border-ink px-3 py-2 text-left align-top', id === selected && 'bg-rose-wash')}>
                    <div className="flex items-start gap-2">
                      <button type="button" onClick={() => onSelect(id)} className="min-w-0 flex-1 text-left font-bold underline-offset-2 hover:underline">
                        <span className="num mr-1.5">{r.rank ?? '–'}</span>{siteName(lang, site.properties)}
                      </button>
                      <Button size="icon" variant="ghost" className="-mt-1 -mr-2 size-7" aria-label={`${t.remove}: ${siteName(lang, site.properties)}`} onClick={() => onRemove(id)}><X aria-hidden /></Button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Tr label={t.points} cells={cols.map((c) => <b key={c.id} className="num text-lg">{c.r.score === null ? '–' : num(lang, c.r.score)}</b>)} />
              <Tr label={t.compareRank} cells={cols.map((c) => (
                <span key={c.id} className="num text-sm">{PROFILE_IDS.map((p) => `${t[`profile_${p}`]} ${robust[c.id]?.ranks[p] ?? '–'}`).join(' · ')}</span>
              ))} />
              {(DIMENSIONS as Dim[]).map((d) => (
                <Tr key={d} label={DIMENSION_LABELS[d][lang]} cells={cols.map((c) => {
                  const rows = c.r.contributions.filter((x) => x.dim === d)
                  return <span key={c.id} className="num">{num(lang, rows.reduce((a, x) => a + x.points, 0), 1)} / {num(lang, rows.reduce((a, x) => a + x.max, 0), 1)}</span>
                })} />
              ))}
              <Tr label={t.tipEur} cells={cols.map((c) => <b key={c.id} className={cn('num', c.e.per > 0 ? 'text-cost' : 'text-saving')}>{eur(lang, c.e.per, 2, true)}</b>)} />
              <Tr label={fill(t.compareNet, { h: H })} cells={cols.map((c) => <span key={c.id} className="num">{eur(lang, c.e.netH, 0, true)}</span>)} />
              <Tr label={fill(t.compareCo2, { h: H })} cells={cols.map((c) => <span key={c.id} className="num">{num(lang, c.e.co2tH * 1000)} kg</span>)} />
              <Tr label={t.strengths} cells={cols.map((c) => <List key={c.id} lang={lang} r={c.r} keys={c.r.strengths} none={t.none} />)} />
              <Tr label={t.weaknesses} cells={cols.map((c) => <List key={c.id} lang={lang} r={c.r} keys={c.r.weaknesses} none={t.none} />)} />
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Tr({ label, cells }: { label: string; cells: React.ReactNode[] }) {
  return (
    <tr className="border-b border-rule align-top">
      <th scope="row" className="px-4 py-1 text-left font-normal text-ink-2">{label}</th>
      {cells.map((c, i) => <td key={i} className="border-l border-ink px-3 py-1">{c}</td>)}
    </tr>
  )
}

function List({ lang, r, keys, none }: { lang: Lang; r: Result; keys: string[]; none: string }) {
  if (keys.length === 0) return <span className="text-ink-2">{none}</span>
  return (
    <ul className="grid gap-0.5 text-sm">
      {keys.map((k) => <li key={k}>{CRIT_LABEL[k][lang]}: <b>{formatCriterion(lang, k, r.contributions.find((x) => x.key === k)?.value ?? null)}</b></li>)}
    </ul>
  )
}
