// Marks of the dimension colour code (src/dims.ts): a swatch and a stacked bar. Marks only; labels stay in ink.
import { cn } from '@/lib/utils'

/** A small square key in the dimension's colour; hatched when the dimension does not count. */
export function Swatch({ color, off = false, className }: { color: string; off?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-block size-2.5 shrink-0 rounded-[2px]', off && 'hatch border border-ink-3', className)}
      style={off ? undefined : { background: color }} />
  )
}

/** One horizontal bar split into coloured segments with a 2 px gap; whatever is left of `scale` shows as the track. */
export function StackedBar({ segments, scale, className, height = 6, title }: {
  segments: { key: string; value: number; color: string }[]
  scale: number
  className?: string
  height?: number
  title?: string
}) {
  const shown = segments.filter((s) => s.value > 0)
  const rest = Math.max(0, scale - shown.reduce((a, s) => a + s.value, 0))
  return (
    <span aria-hidden title={title} className={cn('flex w-full gap-[2px] overflow-hidden rounded-[2px]', className)} style={{ height }}>
      {shown.map((s) => <span key={s.key} className="block h-full transition-[flex-grow] duration-200" style={{ flexGrow: s.value, flexBasis: 0, background: s.color }} />)}
      {rest > scale * 0.002 && <span className="block h-full bg-ink/8 transition-[flex-grow] duration-200" style={{ flexGrow: rest, flexBasis: 0 }} />}
    </span>
  )
}
