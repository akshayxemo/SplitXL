import { budgetBreakdown } from "@/lib/budget"
import { formatINR } from "@/lib/money"

export function BudgetMeter({ spent, budget, label = "Budget" }: { spent: number; budget?: number; label?: string }) {
  const parts = budgetBreakdown(spent, budget ?? 0)
  if (!parts) return <p className="text-sm text-muted-foreground">No budget set</p>
  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs"><span className="font-semibold">{label}</span><span className="text-muted-foreground">{formatINR(spent)} / {formatINR(budget!)}</span></div>
    <div role="img" aria-label={`${parts.usedPercent.toFixed(0)}% of budget used. ${parts.excess ? `${formatINR(parts.excess)} over budget` : `${formatINR(parts.remaining)} remaining`}`} className="relative flex h-3 w-full overflow-hidden rounded-full bg-muted">
      <span className="h-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${parts.withinPercent}%` }} />
      <span className="h-full bg-destructive transition-[width] motion-reduce:transition-none" style={{ width: `${parts.overPercent}%` }} />
      {parts.excess > 0 && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-background" style={{ left: `${parts.budgetPosition}%` }} />}
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="text-muted-foreground">{parts.usedPercent.toFixed(0)}% used</span><span className={parts.excess ? "font-semibold text-destructive" : "text-muted-foreground"}>{parts.excess ? `${formatINR(parts.excess)} over budget` : `${formatINR(parts.remaining)} remaining`}</span></div>
    {parts.excess > 0 && <p className="text-xs text-muted-foreground"><span className="text-primary">●</span> Planned budget <span className="ml-2 text-destructive">●</span> Extra spending</p>}
  </div>
}
