import * as Popover from "@radix-ui/react-popover"
import { MoreHorizontal } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function ActionMenu({ label, actions }: { label: string; actions: { label: string; icon: LucideIcon; onSelect: () => void; destructive?: boolean; disabled?: boolean }[] }) {
  return <Popover.Root>
    <Popover.Trigger asChild><Button variant="ghost" size="icon-sm" aria-label={label}><MoreHorizontal className="size-5" /></Button></Popover.Trigger>
    <Popover.Portal><Popover.Content align="end" sideOffset={6} collisionPadding={12} aria-label={label} className="z-50 w-52 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl outline-none">
      {actions.map(({ label: actionLabel, icon: Icon, onSelect, destructive, disabled }) => <Popover.Close key={actionLabel} asChild><button type="button" disabled={disabled} onClick={onSelect} className={cn("flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:cursor-not-allowed disabled:opacity-40", destructive && "mt-1 border-t border-border text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10")}><Icon className="size-4 shrink-0" />{actionLabel}</button></Popover.Close>)}
    </Popover.Content></Popover.Portal>
  </Popover.Root>
}
