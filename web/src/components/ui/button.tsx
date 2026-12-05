import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

// Flat, ink-led buttons with a 3 px corner. Primary is inked; outline sits on paper; ghost is for icon actions.
// `plan` is the square ghost button drawn on the map itself (the × on a new hub's tag); it keeps the map's look.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 border whitespace-nowrap select-none transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "rounded-sm font-medium border-ink bg-ink text-paper hover:bg-[#363636] active:bg-black",
        outline: "rounded-sm font-medium border-ink/70 bg-paper text-ink hover:border-ink hover:bg-hover active:bg-select aria-pressed:border-ink aria-pressed:bg-select",
        ghost: "rounded-sm font-medium border-transparent bg-transparent text-ink-2 hover:bg-hover hover:text-ink active:bg-select",
        plan: "font-semibold border-transparent bg-transparent text-ink hover:bg-muted",
      },
      size: {
        default: "h-9 px-3.5 text-body",
        sm: "h-8 px-2.5 text-meta",
        icon: "size-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({ className, variant, size, asChild = false, ...props }:
  React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
