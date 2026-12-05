import { useState } from "react"
import { subMonths } from "date-fns"
import { X } from "lucide-react"
import type { Group, GroupMember, Transaction, Category } from "@/lib/db"
import { splitAnalytics, localMonth } from "@/lib/analytics"
import { computeShares, getMemberDisplayName, sumExpenseTransactions } from "@/lib/settlement"
import { formatINR } from "@/lib/money"
import { SpendingChart } from "@/components/SpendingChart"
import { BudgetMeter } from "@/components/BudgetMeter"
import { Select } from "@/components/ui/select"
import { Button } from "@/components/ui/button"

export function SplitAnalytics({ group, members, transactions, categories }: { group: Group; members: GroupMember[]; transactions: Transaction[]; categories: Category[] }) {
  const [period, setPeriod] = useState("all")
  const [category, setCategory] = useState<string>()
  const [member, setMember] = useState<string>()
  const [month, setMonth] = useState<string>()
  const [metric, setMetric] = useState("paid")
  const data = splitAnalytics(transactions, members, categories, period === "all" ? undefined : subMonths(new Date(), Number(period)).toISOString())
  const filtered = data.expenses.filter(tx => (!category || (tx.categoryId || "uncategorized") === category) && (!month || localMonth(tx.transactionDateTime) === month) && (!member || (metric === "paid" ? tx.paidByMemberId === member : !tx.needsSplitReview && (computeShares(tx, members)[member] ?? 0) > 0)))
  const reset = () => { setCategory(undefined); setMember(undefined); setMonth(undefined) }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-bold">Split analytics</h2><p className="mt-1 text-sm text-muted-foreground">Select a bar, slice, or label to explore its expenses.</p></div><label className="text-sm font-semibold">Period<Select value={period} onChange={e => { setPeriod(e.target.value); reset() }}><option value="all">All time</option><option value="1">Last month</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last year</option></Select></label></div>
    <div className="grid gap-3 sm:grid-cols-3">{[{ label: "Expense total", value: formatINR(data.total) },{ label: "Expenses recorded", value: String(data.expenses.length) },{ label: "Refunds recorded separately", value: formatINR(data.refunds) }].map(stat => <div className="rounded-xl border bg-card p-4" key={stat.label}><p className="text-xs text-muted-foreground">{stat.label}</p><p className="mt-2 text-xl font-bold">{stat.value}</p></div>)}</div>
    <div className="rounded-2xl border bg-card p-5"><BudgetMeter spent={sumExpenseTransactions(transactions)} budget={group.budgetPaise} label="Overall split budget · all time" /><p className="mt-3 text-xs text-muted-foreground">Charts show recorded expense amounts. Refunds and settlement payments are separate. Category amounts are compared with the overall budget, not individual category limits.</p></div>
    <div className="grid min-w-0 gap-5 lg:grid-cols-2">
      <SpendingChart title="Spending by category" description="Where the shared costs went." data={data.categories} selected={category} onSelect={setCategory} budget={group.budgetPaise} />
      <div className="min-w-0 space-y-3"><label className="block text-sm font-semibold">Member comparison<Select value={metric} onChange={e => { setMetric(e.target.value); setMember(undefined) }}><option value="paid">Money paid for expenses</option><option value="shares">Share of expenses</option></Select></label>{metric === "shares" && data.needsReview ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 text-sm">Review flagged expense shares before comparing members.</p> : <SpendingChart title={metric === "paid" ? "Who paid more?" : "Each person’s share"} description={metric === "paid" ? "Payments towards expenses, excluding settlement transfers." : "The saved allocation of expenses, including former members."} data={metric === "paid" ? data.paid : data.shares} selected={member} onSelect={setMember} />}</div>
    </div>
    <SpendingChart title="Monthly spending" description="Recorded expense totals by month." data={data.months} selected={month} onSelect={setMonth} />
    <section className="rounded-2xl border bg-card p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">{category || member || month ? "Matching expenses" : "Recent expenses"} · {filtered.length}</h3>{(category || member || month) && <Button size="sm" variant="ghost" onClick={reset}><X />Clear filters</Button>}</div>{filtered.length ? <div className="divide-y">{[...filtered].sort((a,b) => b.transactionDateTime.localeCompare(a.transactionDateTime)).slice(0,20).map(tx => <div className="flex flex-wrap justify-between gap-3 py-3 text-sm" key={tx.id}><div className="min-w-0 break-words"><p className="font-semibold">{tx.title}</p><p className="text-xs text-muted-foreground">Paid by {getMemberDisplayName(members, tx.paidByMemberId)} · {new Date(tx.transactionDateTime).toLocaleDateString()}</p></div><strong>{formatINR(tx.amountPaise)}</strong></div>)}{filtered.length > 20 && <p className="pt-3 text-xs text-muted-foreground">Showing the latest 20 matches. The Expenses tab contains the full history.</p>}</div> : <p className="text-sm text-muted-foreground">No matching expenses.</p>}</section>
  </div>
}
