import * as React from "react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

// Single-choice segmented control: one strip on paper, the chosen cell inked. Radix gives roving focus and arrow keys.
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
      className={cn("flex w-full gap-px rounded-sm border border-ink/70 bg-ink/15 p-0", className)}
    >
      {options.map((o) => (
        <ToggleGroupPrimitive.Item
          key={o.value}
          value={o.value}
          title={o.title}
          className={cn(
            fit ? "flex-auto" : "min-w-0 flex-1",
            "bg-paper px-2 font-medium text-ink-2 transition-colors duration-150 first:rounded-l-[2px] last:rounded-r-[2px]",
            "hover:bg-hover hover:text-ink data-[state=on]:bg-ink data-[state=on]:text-paper",
            "focus-visible:relative focus-visible:z-10",
            size === "sm" ? "h-8 text-meta" : "h-9 text-body",
          )}
        >
          <span className="block truncate">{o.label}</span>
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  )
}

export { Segmented }
