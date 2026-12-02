import type { GroupStatus } from "@/lib/db"
import { statusLabel } from "@/lib/group-guards"
import { cn } from "@/lib/utils"

const styles: Record<GroupStatus, string> = {
  active: "border-emerald-600/30 bg-emerald-50 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-400/10 dark:text-emerald-300",
  settlement_in_progress: "border-amber-600/30 bg-amber-50 text-amber-800 dark:border-amber-400/35 dark:bg-amber-400/10 dark:text-amber-300",
  settled: "border-sky-600/30 bg-sky-50 text-sky-800 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-300",
  archived: "border-slate-500/30 bg-slate-100 text-slate-600 dark:border-slate-400/30 dark:bg-slate-400/10 dark:text-slate-300",
}
export function StatusBadge({ status, className }: { status: GroupStatus; className?: string }) {
  return <span className={cn("inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-4", styles[status], className)}><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{statusLabel(status)}</span>
}
