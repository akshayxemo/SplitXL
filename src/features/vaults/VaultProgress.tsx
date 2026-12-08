import { CircleCheck, PiggyBank } from "lucide-react"
import { formatINR } from "@/lib/money"
export function VaultProgress({balance,target}:{balance:number;target:number}) {
  const reached=balance>=target,percentage=balance/target*100
  return <div className="space-y-3"><div className="flex flex-wrap items-baseline justify-between gap-2"><strong className="text-2xl font-bold tabular-nums">{formatINR(balance)}</strong><span className="text-sm text-muted-foreground">of {formatINR(target)}</span></div>
    <div role="progressbar" aria-label="Savings progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,percentage)} aria-valuetext={`${percentage.toFixed(1)}% of savings target`} className="h-3 overflow-hidden rounded-full bg-primary/10"><div className={`h-full rounded-full motion-safe:transition-[width] ${reached?"bg-emerald-500":"bg-primary"}`} style={{width:`${Math.min(100,percentage)}%`}}/></div>
    <p className={`flex items-start gap-2 text-sm ${reached?"text-emerald-700 dark:text-emerald-300":"text-muted-foreground"}`}>{reached?<CircleCheck className="mt-0.5 size-4 shrink-0"/>:<PiggyBank className="mt-0.5 size-4 shrink-0"/>}<span>{reached?`Goal reached · ${percentage.toFixed(1)}%${balance>target?` · ${formatINR(balance-target)} above target`:""}`:`${formatINR(target-balance)} to go · ${percentage.toFixed(1)}% saved`}</span></p>
  </div>
}
