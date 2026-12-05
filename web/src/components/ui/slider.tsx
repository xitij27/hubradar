import * as React from "react"
import { Slider as SliderPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

// A ruled scale: hairline track, inked range, square marker as thumb.
function Slider({ className, label, valueText, ...props }:
  React.ComponentProps<typeof SliderPrimitive.Root> & { label: string; valueText?: string }) {
  return (
    <SliderPrimitive.Root className={cn("relative flex h-6 w-full touch-none items-center select-none", className)} {...props}>
      <SliderPrimitive.Track className="relative h-px grow bg-ink-3">
        <SliderPrimitive.Range className="absolute -top-px h-[3px] bg-ink" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        className="block size-4 border-2 border-ink bg-paper transition-colors duration-150 hover:bg-rose focus-visible:bg-rose"
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
