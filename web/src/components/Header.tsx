import { Segmented } from '@/components/ui/toggle-group'
import { fill, type Dict, type Lang } from '@/i18n'
import { date } from '@/format'
import type { Meta } from '@/data'
import type { Weights } from '@/plan'
import { ScoringFormula, type ScoredHex } from '@/components/ScoringFormula'
import { DataSources } from '@/components/DataSources'

export function Header({ lang, t, meta, onLang, weights, radius, example, results }: {
  lang: Lang; t: Dict; meta: Meta | null; onLang: (l: Lang) => void; weights: Weights; radius: number | null
  example: { name: string; result: ScoredHex } | null; results: Map<string, ScoredHex> | null
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-ink px-4 py-2.5">
      <h1 className="flex items-center gap-2 text-[1.625rem] leading-none font-bold tracking-[-0.01em] text-brand">
        <HubMark />
        {t.appName}
      </h1>
      <p className="border-l border-rule pl-5 text-[0.9375rem] text-ink-2 max-md:hidden">{t.subtitle}</p>
      <div className="ml-auto flex items-center gap-3">
        <ScoringFormula lang={lang} t={t} weights={weights} radius={radius} example={example} results={results} />
        {meta && <DataSources lang={lang} t={t} meta={meta} />}
        {meta && <span className="text-sm text-ink-2">{fill(t.dataAsOf, { date: date(lang, meta.generated_at) })}</span>}
        <Segmented size="sm" className="w-[92px]" label={t.language} value={lang} onChange={onLang}
          options={[{ value: 'de', label: 'DE', title: 'Deutsch' }, { value: 'en', label: 'EN', title: 'English' }]} />
      </div>
    </header>
  )
}

/** The favicon's mark (web/public/favicon.svg): a light-blue hub with six navy spokes. */
function HubMark() {
  const nodes = [[20.1, 16.6, 16.5], [88.7, 28.4, 12], [142.1, 64.4, 16.5], [16.6, 89, 16.5], [138.7, 138.7, 16.5], [70.2, 167, 12]]
  return (
    <svg viewBox="-10.5 0 180 180" className="size-7 shrink-0" aria-hidden="true">
      {nodes.map(([x, y, r]) => (
        <g key={x} fill="var(--brand)">
          <line x1="77.3" y1="90.1" x2={x} y2={y} stroke="var(--brand)" strokeWidth="8" strokeLinecap="round" />
          <circle cx={x} cy={y} r={r} />
        </g>
      ))}
      <circle fill="var(--brand-2)" cx="77.3" cy="90.1" r="22.5" />
    </svg>
  )
}
