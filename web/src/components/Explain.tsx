import type { ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** A computed figure that explains itself: dotted underline, its working on hover or keyboard focus. */
export function Explain({ children, working, className }: { children: ReactNode; working: ReactNode; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className={cn('explain inline cursor-help bg-transparent p-0 text-left text-inherit', className)}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent variant="ui">{working}</TooltipContent>
    </Tooltip>
  )
}
