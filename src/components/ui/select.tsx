import * as React from "react"
import { cn } from "@/lib/utils"

function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-12 w-full min-w-0 rounded-lg border border-input bg-background px-4 pr-10 text-base text-foreground shadow-xs transition-[border-color,box-shadow,background-color] outline-none hover:border-foreground/30 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-popover dark:text-popover-foreground",

        className
      )}
      {...props}
    />
  )
}

export { Select }
