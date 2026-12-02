import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "flex min-h-28 w-full rounded-lg border border-input bg-background px-4 py-3 text-base text-foreground shadow-xs transition-[border-color,box-shadow,background-color] outline-none placeholder:text-muted-foreground/75 hover:border-foreground/30 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/20",

        className
      )}
      {...props}
    />
  )
}

export { Textarea }
