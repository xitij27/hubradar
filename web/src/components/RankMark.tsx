import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The plan symbol for a site: a ruled circle with its rank. Shared by the ranking, the map and the legend.
 * addable: inside a `group` button, hovering or keyboard focus inks the circle and turns the rank into a "+" (the button
 * then places a hub). Tailwind's group-hover only applies where the device can hover, so touch screens keep the rank.
 */
export function RankMark({ rank, selected = false, failed = false, network = false, addable = false, size = 28, className }: {
  rank: number | null
  selected?: boolean
  failed?: boolean
  network?: boolean
  addable?: boolean
  size?: number
  className?: string
}) {
  const swap = 'transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none'
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.46)) }}
      className={cn(
        'num relative inline-grid shrink-0 place-items-center rounded-full border-[1.5px] font-bold leading-none transition-colors duration-200 motion-reduce:transition-none',
        failed ? 'border-dashed border-ink-3 bg-paper text-ink-3' : selected ? 'border-ink bg-ink text-paper' : 'border-ink bg-paper text-ink',
        addable && 'group-hover:bg-ink group-hover:text-paper group-focus-visible:bg-ink group-focus-visible:text-paper',
        // a hub in the chosen network carries a second ring, as plan notation encloses a designated area
        network && 'outline-[1.5px] outline-offset-2 outline-ink outline-solid',
        className,
      )}
    >
      {failed ? <X className="size-[45%]" strokeWidth={2.5} /> : addable ? (
        <>
          <span className={cn(swap, 'group-hover:scale-50 group-hover:opacity-0 group-focus-visible:scale-50 group-focus-visible:opacity-0')}>{rank}</span>
          <Plus strokeWidth={3} className={cn(swap, 'absolute size-[58%] scale-50 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100')} />
        </>
      ) : rank}
    </span>
  )
}
