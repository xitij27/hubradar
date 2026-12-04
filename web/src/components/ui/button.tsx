import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

// Square, ink-ruled buttons in the plan sheet's vocabulary.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 border font-semibold whitespace-nowrap select-none transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "border-ink bg-ink text-paper hover:bg-[#363636]",
        outline: "border-ink bg-paper text-ink hover:bg-muted aria-pressed:bg-rose-wash",
        ghost: "border-transparent bg-transparent text-ink hover:bg-muted",
      },
      size: {
        default: "h-9 px-3 text-[0.9375rem]",
        sm: "h-8 px-2.5 text-sm",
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
