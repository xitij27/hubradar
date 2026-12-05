import { Segmented } from '@/components/ui/toggle-group'
import { fill, type Dict, type Lang } from '@/i18n'
import { date } from '@/format'
import type { Meta } from '@/data'

/** Brand mark: the plan symbol for a designated hub, a site circle inside a second ring. */
function Mark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[22px] shrink-0">
      <circle cx="12" cy="12" r="10.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="6" fill="currentColor" />
    </svg>
  )
}

export function Header({ lang, t, meta, onLang }: { lang: Lang; t: Dict; meta: Meta | null; onLang: (l: Lang) => void }) {
  const [what, where] = t.subtitle.split(' · ')
  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line bg-paper px-4 max-lg:h-auto max-lg:flex-wrap max-lg:gap-y-2 max-lg:py-2">
      <h1 className="flex items-center gap-2 text-lead leading-none font-semibold tracking-[-0.01em]">
        <Mark />{t.appName}
      </h1>
      <span aria-hidden className="h-5 w-px bg-line max-md:hidden" />
      <p className="min-w-0 truncate text-meta max-md:hidden">
        <span className="text-ink">{what}</span>
        {where && <span className="text-ink-2"> · {where}</span>}
      </p>
      <div className="ml-auto flex items-center gap-3">
        {meta && <span className="num text-meta text-ink-2">{fill(t.dataAsOf, { date: date(lang, meta.generated_at) })}</span>}
        <Segmented size="sm" className="w-[84px]" label={t.language} value={lang} onChange={onLang}
          options={[{ value: 'de', label: 'DE', title: 'Deutsch' }, { value: 'en', label: 'EN', title: 'English' }]} />
      </div>
    </header>
  )
}
