import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The plan symbol for a site: a ruled circle with its rank. Shared by the ranking, the map and the legend. */
export function RankMark({ rank, selected = false, failed = false, network = false, size = 28, className }: {
  rank: number | null
  selected?: boolean
  failed?: boolean
  network?: boolean
  size?: number
  className?: string
}) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.46)) }}
      className={cn(
        'num inline-grid shrink-0 place-items-center rounded-full border-[1.5px] font-bold leading-none transition-colors duration-150',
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
