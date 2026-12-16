import { useState } from "react"
import { Pagination } from "@/components/Pagination"
import { EntitySyncBadge } from "@/features/cloud/SyncStatus"
import { useNotifications } from "@/lib/cloud/use-notifications"
import { DashboardVaultSummary } from "./DashboardVaultSummary"
import { HomeBackdrop } from "@/components/HomeBackdrop"
import { Link } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { ArrowRight, Plus, Sparkles, Users, ReceiptText } from "lucide-react"
import { db, getAccountId } from "@/lib/db"
import { formatINR } from "@/lib/money"
import { computeNetBalances } from "@/lib/settlement"
import { useAuthStore } from "@/stores/auth.store"

export function DashboardPage() {
  const user = useAuthStore(s => s.user)!
  const notifications=useNotifications()
  const [requestedPage,setPage]=useState(0)
  const accountId = getAccountId(user)
  const data = useLiveQuery(async () => {
    const [groups, members, transactions, personal, categories] = await Promise.all([db.groups.toArray(), db.groupMembers.toArray(), db.transactions.toArray(), db.personalExpenses.where("ownerAccountId").equals(accountId).toArray(), db.categories.toArray()])
    const mine = members.filter(m => m.linkedAccountId === accountId && m.isActive)
    const projects = groups.filter(g => mine.some(m => m.groupId === g.id) && g.status !== "archived")
    let owe = 0, owed = 0
    const projectItems = projects.map(g => {
      const groupMembers = members.filter(m => m.groupId === g.id)
      const tx = transactions.filter(t => t.groupId === g.id)
      const me = mine.find(m => m.groupId === g.id)!
      const balance = computeNetBalances(tx, groupMembers)[me.id] ?? 0
      if (g.status !== "settled" && !tx.some(t => t.needsSplitReview)) { if (balance < 0) owe -= balance; else owed += balance }
      return { ...g, balance, review: tx.some(t => t.needsSplitReview), memberCount: groupMembers.filter(m => m.isActive).length, expenseCount: tx.filter(t => t.type === "expense").length }
    }).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))
    const month = new Date().toLocaleDateString("en-CA").slice(0,7)
    const thisMonth = personal.filter(e => e.date.startsWith(month))
    const byCategory = new Map<string,number>()
    for (const expense of thisMonth) byCategory.set(expense.categoryId,(byCategory.get(expense.categoryId) ?? 0) + expense.amountPaise)
    const breakdown = [...byCategory].sort((a,b) => b[1]-a[1]).slice(0,3).map(([id,amount]) => ({ name: categories.find(c => c.id === id)?.name ?? "Other", amount }))
    const recent = transactions.filter(t => projects.some(g => g.id === t.groupId)).sort((a,b) => b.transactionDateTime.localeCompare(a.transactionDateTime)).slice(0,5).map(t => ({...t, project: projects.find(g => g.id === t.groupId)?.name}))
    return { owe, owed, projects: projectItems, recent, breakdown, personalTotal: thisMonth.reduce((sum,e) => sum + e.amountPaise,0) }
  }, [accountId])
  if (!data) return <p>Loading your space…</p>
  const page=Math.min(requestedPage,Math.max(0,Math.ceil(data.projects.length/5)-1))
  return <div className="relative isolate space-y-8">
    <HomeBackdrop subtle />
    {!!notifications?.count&&<Link to="/notifications" className="block rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm font-semibold text-primary">Updates are waiting. {notifications.requests + notifications.invites > 0 ? `${notifications.requests} friend requests · ${notifications.invites} invitations. ` : ""}Review notifications →</Link>}
    <section className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 flex items-center gap-2 text-sm font-bold text-primary"><Sparkles className="size-4" /> YOUR SHARED SPACE</p><h1 className="text-3xl font-black tracking-tight sm:text-4xl">Hello, {user.displayName.split(" ")[0]} 👋</h1><p className="mt-2 text-muted-foreground">Good times are better when the splitting is easy.</p></div><Link to="/groups?new=1" className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"><Plus className="size-4" /> New split</Link></section>
    <section className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl bg-primary p-5 text-primary-foreground"><p className="text-sm font-medium opacity-85">You owe</p><p className="mt-2 text-3xl font-bold">{formatINR(data.owe)}</p><p className="mt-2 text-xs opacity-80">Across your open splits</p></div><div className="rounded-2xl border bg-card p-5"><p className="text-sm text-muted-foreground">You are owed</p><p className="mt-2 text-3xl font-bold">{formatINR(data.owed)}</p><p className="mt-2 text-xs text-muted-foreground">Across your open splits</p></div><div className="rounded-2xl border bg-card p-5"><p className="text-sm text-muted-foreground">Personal spending this month</p><p className="mt-2 text-3xl font-bold">{formatINR(data.personalTotal)}</p><Link className="mt-2 inline-block text-xs font-bold text-primary" to="/expenses">View personal expenses →</Link></div></section>
    <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]"><section className="rounded-2xl border bg-card p-6"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-xl font-bold">Your splits</h2><p className="text-sm text-muted-foreground">Pick up where you left off.</p></div><Link className="text-sm font-bold text-primary" to="/groups">See all →</Link></div>{data.projects.length ? <div className="space-y-2">{data.projects.slice(page*5,page*5+5).map(g => <div key={g.id} className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 p-4 hover:bg-muted"><div className="min-w-0 flex-1"><Link to={`/groups/${g.id}`} className="break-words font-bold hover:text-primary">{g.name}</Link><p className="text-xs text-muted-foreground">{g.review ? "Split needs review" : g.status === "settled" ? "Settled" : g.balance < 0 ? `You owe ${formatINR(-g.balance)}` : g.balance > 0 ? `You are owed ${formatINR(g.balance)}` : "All square"}</p><div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="size-3.5" /><span className="tabular-nums">{g.memberCount}</span> {g.memberCount === 1 ? "member" : "members"}</span><span className="inline-flex items-center gap-1.5"><ReceiptText aria-hidden="true" className="size-3.5" /><span className="tabular-nums">{g.expenseCount}</span> {g.expenseCount === 1 ? "expense" : "expenses"}</span></div><div className="mt-2"><EntitySyncBadge kind="group" entityId={g.id}/></div></div><Link to={`/groups/${g.id}`} aria-label={`Open ${g.name}`}><ArrowRight className="size-4 shrink-0 text-primary" /></Link></div>)}</div> : <p className="rounded-xl bg-muted/60 p-5 text-sm text-muted-foreground">No splits yet. Create one for your next shared plan.</p>}<Pagination page={page} total={data.projects.length} size={5} onChange={setPage} label="splits"/></section>
    <div className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1 lg:row-span-2"><section className="rounded-2xl border bg-card p-6"><h2 className="text-xl font-bold">Your spending</h2><p className="mt-1 text-sm text-muted-foreground">Personal expenses recorded this month</p><div className="mt-5 space-y-4">{data.breakdown.length ? data.breakdown.map(item => <div key={item.name} className="flex justify-between gap-3 text-sm"><span>{item.name}</span><strong>{formatINR(item.amount)}</strong></div>) : <p className="text-sm text-muted-foreground">No personal expenses recorded this month.</p>}</div></section><DashboardVaultSummary accountId={accountId}/></div>
    <section className="min-w-0 lg:col-start-1 lg:row-start-2"><h2 className="mb-4 text-xl font-bold">Recent activity</h2>{data.recent.length ? <div className="divide-y rounded-2xl border bg-card px-5">{data.recent.map(t => <Link key={t.id} to={`/groups/${t.groupId}`} className="flex justify-between gap-4 py-4 text-sm"><span><strong>{t.title}</strong><span className="block text-muted-foreground">{t.project} · {new Date(t.transactionDateTime).toLocaleDateString()}</span></span><strong>{formatINR(t.amountPaise)}</strong></Link>)}</div> : <p className="text-sm text-muted-foreground">Your shared expenses and payments will show up here.</p>}</section></div>
  </div>
}
