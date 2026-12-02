import * as React from "react"
import { cn } from "@/lib/utils"

function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      className={cn("mb-2 block text-sm font-semibold leading-5 text-foreground", className)}
      {...props}
    />
  )
}

export { Label }
