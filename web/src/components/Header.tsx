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
      <h1 className="flex items-center gap-2 text-[1.375rem] leading-none font-bold tracking-[0.08em] uppercase">
        <HexMark />
        {t.appName}
      </h1>
      <p className="border-l border-rule pl-5 text-[0.9375rem] text-ink-2 max-md:hidden">{t.subtitle}</p>
      <div className="ml-auto flex items-center gap-3">
        <ScoringFormula lang={lang} t={t} weights={weights} radius={radius} example={example} results={results} />
        {meta && <span className="text-sm text-ink-2">{fill(t.dataAsOf, { date: date(lang, meta.generated_at) })}</span>}
        <Segmented size="sm" className="w-[92px]" label={t.language} value={lang} onChange={onLang}
          options={[{ value: 'de', label: 'DE', title: 'Deutsch' }, { value: 'en', label: 'EN', title: 'English' }]} />
      </div>
    </header>
  )
}

/** The favicon's mark: an ink map hex with an H and the rose hub square. */
function HexMark() {
  return (
    <svg viewBox="0 0 64 64" className="size-6 shrink-0" aria-hidden="true">
      <polygon fill="var(--ink)" stroke="var(--ink)" strokeWidth="4" strokeLinejoin="round"
        points="32,5.3 55.1,18.6 55.1,45.4 32,58.7 8.9,45.4 8.9,18.6" />
      <path fill="var(--paper)" d="M16 16h7.5v11.7h17V16H48v32h-7.5V36.3h-17V48H16z" />
      <rect fill="var(--rose)" x="27.7" y="27.7" width="8.6" height="8.6" />
    </svg>
  )
}
