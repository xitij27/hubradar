import * as React from "react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

// Single-choice segmented control: one ruled strip, the chosen cell inked. Radix gives roving focus and arrow keys.
type Option<T extends string> = { value: T; label: React.ReactNode; title?: string }

function Segmented<T extends string>({ value, onChange, options, label, className, size = "default", fit = false }: {
  value: T | null
  onChange: (v: T) => void
  options: Option<T>[]
  label: string
  className?: string
  size?: "default" | "sm"
  /** cells take their label's width instead of equal shares */
  fit?: boolean
}) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value ?? ""}
      onValueChange={(v: string) => { if (v) onChange(v as T) }}
      aria-label={label}
      className={cn("flex w-full border border-ink bg-paper", className)}
    >
      {options.map((o) => (
        <ToggleGroupPrimitive.Item
          key={o.value}
          value={o.value}
          title={o.title}
          className={cn(
            fit ? "flex-auto" : "min-w-0 flex-1",
            "border-r border-ink px-2 font-semibold transition-colors duration-150 last:border-r-0",
            "hover:bg-muted data-[state=on]:bg-ink data-[state=on]:text-paper",
            "focus-visible:relative focus-visible:z-10",
            size === "sm" ? "h-8 text-sm" : "h-9 text-[0.9375rem]",
          )}
        >
          <span className="block truncate">{o.label}</span>
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  )
}

export { Segmented }
