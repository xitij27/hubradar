import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The plan symbol for a ranked area: a pointy-top hexagon (the areas are H3 hexes) with a 1.5 px ink outline and its
 * rank. Shared by the ranking, the map and the legend. Drawn as SVG so the outline stays crisp; stroke and dashes are
 * given in px and converted to the 100-unit viewBox.
 * addable: inside a `group` button, hovering or keyboard focus inks the hexagon and turns the rank into a "+" (the button
 * then places a hub). Tailwind's group-hover only applies where the device can hover, so touch screens keep the rank.
 */
export function RankMark({ rank, selected = false, failed = false, addable = false, size = 28, className }: {
  rank: number | null
  selected?: boolean
  failed?: boolean
  addable?: boolean
  size?: number
  className?: string
}) {
  const u = 100 / size // viewBox units per px
  const sw = 1.5 * u, r = 50 - sw / 2 - 0.5 * u, k = Math.sqrt(3) / 2
  const points = [[0, -r], [k * r, -r / 2], [k * r, r / 2], [0, r], [-k * r, r / 2], [-k * r, -r / 2]].map(([x, y]) => `${50 + x},${50 + y}`).join(' ')
  const swap = 'transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none'
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.46)) }}
      className={cn(
        'num relative inline-grid shrink-0 place-items-center font-bold leading-none transition-colors duration-200 motion-reduce:transition-none',
        failed ? 'text-ink-3' : selected ? 'text-paper' : 'text-ink',
        addable && 'group-hover:text-paper group-focus-visible:text-paper',
        className,
      )}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
        <polygon points={points} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={failed ? `${3 * u} ${2 * u}` : undefined}
          className={cn('transition-[fill] duration-200 motion-reduce:transition-none',
            failed ? 'fill-paper stroke-ink-3' : selected ? 'fill-ink stroke-ink' : 'fill-paper stroke-ink',
            addable && 'group-hover:fill-ink group-focus-visible:fill-ink')} />
      </svg>
      {failed ? <X className="relative size-[45%]" strokeWidth={2.5} /> : addable ? (
        <>
          <span className={cn(swap, 'relative group-hover:scale-50 group-hover:opacity-0 group-focus-visible:scale-50 group-focus-visible:opacity-0')}>{rank}</span>
          <Plus strokeWidth={3} className={cn(swap, 'absolute size-[52%] scale-50 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100')} />
        </>
      ) : <span className="relative">{rank}</span>}
    </span>
  )
}
