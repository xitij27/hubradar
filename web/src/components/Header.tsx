import { Segmented } from '@/components/ui/toggle-group'
import { fill, type Dict, type Lang } from '@/i18n'
import { date } from '@/format'
import type { Meta } from '@/data'
import type { Weights } from '@/plan'
import { ScoringFormula, type ScoredHex } from '@/components/ScoringFormula'

export function Header({ lang, t, meta, onLang, weights, radius, example, results }: {
  lang: Lang; t: Dict; meta: Meta | null; onLang: (l: Lang) => void; weights: Weights; radius: number | null
  example: { name: string; result: ScoredHex } | null; results: Map<string, ScoredHex> | null
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-ink px-4 py-2.5">
      <h1 className="text-[1.375rem] leading-none font-bold tracking-[0.24em] uppercase">{t.appName}</h1>
      <p className="text-[0.9375rem] text-ink-2 max-md:hidden">{t.subtitle}</p>
      <div className="ml-auto flex items-center gap-3">
        <ScoringFormula lang={lang} t={t} weights={weights} radius={radius} example={example} results={results} />
        {meta && <span className="text-sm text-ink-2">{fill(t.dataAsOf, { date: date(lang, meta.generated_at) })}</span>}
        <Segmented size="sm" className="w-[92px]" label={t.language} value={lang} onChange={onLang}
          options={[{ value: 'de', label: 'DE', title: 'Deutsch' }, { value: 'en', label: 'EN', title: 'English' }]} />
      </div>
    </header>
  )
}
