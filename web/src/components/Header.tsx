import { Segmented } from '@/components/ui/toggle-group'
import { fill, type Dict, type Lang } from '@/i18n'
import { date } from '@/format'
import type { Meta } from '@/data'

export function Header({ lang, t, meta, onLang }: { lang: Lang; t: Dict; meta: Meta | null; onLang: (l: Lang) => void }) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-ink px-4 py-2.5">
      <h1 className="text-[1.375rem] leading-none font-bold tracking-[0.24em] uppercase">{t.appName}</h1>
      <p className="text-[0.9375rem] text-ink-2 max-md:hidden">{t.subtitle}</p>
      <div className="ml-auto flex items-center gap-3">
        {meta?.mock ? (
          // provisional matter is hatched in plan notation
          <span className="flex border border-ink text-sm font-semibold">
            <span className="hatch w-4 border-r border-ink" aria-hidden />
            <span className="px-2 py-1">{t.mockTag}</span>
          </span>
        ) : meta ? (
          <span className="text-sm text-ink-2">{fill(t.dataAsOf, { date: date(lang, meta.generated_at) })}</span>
        ) : null}
        <Segmented size="sm" className="w-[92px]" label={t.language} value={lang} onChange={onLang}
          options={[{ value: 'de', label: 'DE', title: 'Deutsch' }, { value: 'en', label: 'EN', title: 'English' }]} />
      </div>
    </header>
  )
}
