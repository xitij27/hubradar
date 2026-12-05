import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

const TooltipProvider = ({ delayDuration = 150, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) =>
  <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />

const Tooltip = TooltipPrimitive.Root
const TooltipTrigger = TooltipPrimitive.Trigger

/**
 * Tooltip box. `plan` (the default) is the map's own popup, unchanged: plan lettering, square, ink frame; map markers
 * (logistics sites, traffic bottlenecks) use it. `ui` is the interface's tooltip for figures that explain themselves.
 */
function TooltipContent({ className, sideOffset = 6, variant = "plan", ...props }:
  React.ComponentProps<typeof TooltipPrimitive.Content> & { variant?: "plan" | "ui" }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          "z-50 border bg-paper text-ink",
          variant === "plan"
            ? "max-w-[300px] border-ink px-2.5 py-2 font-plan text-[0.8125rem] leading-snug"
            : "max-w-[320px] rounded-sm border-ink/80 px-3 py-2 text-meta",
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
