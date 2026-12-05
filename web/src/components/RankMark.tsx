import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The plan symbol for a site: a ruled circle with its rank. Shared by the ranking, the map and the legend, always in the
 *  plan lettering, so the number in the ranking is the same mark as on the map. A hex outside the ranking (opened from
 *  the map) has no rank: it is drawn as a ruled hexagon, the shape it has on the map, since circles mean ranked sites. */
export function RankMark({ rank, selected = false, failed = false, network = false, size = 28, className }: {
  rank: number | null
  selected?: boolean
  failed?: boolean
  network?: boolean
  size?: number
  className?: string
}) {
  if (rank === null && !failed) {
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className={cn('shrink-0', className)}>
        <polygon points="12,2.2 20.5,7.1 20.5,16.9 12,21.8 3.5,16.9 3.5,7.1" strokeWidth={1.75} strokeLinejoin="round"
          className={cn('stroke-ink transition-colors duration-150', selected ? 'fill-ink' : 'fill-paper')} />
      </svg>
    )
  }
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.46)) }}
      className={cn(
        'num inline-grid shrink-0 font-plan place-items-center rounded-full border-[1.5px] font-bold leading-none transition-colors duration-150',
        failed ? 'border-dashed border-ink-3 bg-paper text-ink-3' : selected ? 'border-ink bg-ink text-paper' : 'border-ink bg-paper text-ink',
        // a hub in the chosen network carries a second ring, as plan notation encloses a designated area
        network && 'outline-[1.5px] outline-offset-2 outline-ink outline-solid',
        className,
      )}
    >
      {failed ? <X className="size-[45%]" strokeWidth={2.5} /> : rank}
    </span>
  )
}
