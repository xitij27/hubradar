import * as React from "react"
import { Slider as SliderPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

// A ruled scale: a hairline track, the range in its dimension's colour (ink by default), a square thumb.
function Slider({ className, label, valueText, tone, ...props }:
  React.ComponentProps<typeof SliderPrimitive.Root> & { label: string; valueText?: string; tone?: string }) {
  return (
    <SliderPrimitive.Root
      className={cn("group relative flex h-6 w-full touch-none items-center select-none data-[disabled]:opacity-45", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-[3px] grow rounded-full bg-ink/12">
        <SliderPrimitive.Range className="absolute h-full rounded-full" style={{ background: tone ?? 'var(--ink)' }} />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        className="block size-3.5 rounded-[3px] border-[1.5px] border-ink bg-paper transition-[background-color,transform] duration-150 hover:scale-110 hover:bg-hover focus-visible:scale-110 active:bg-select"
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
