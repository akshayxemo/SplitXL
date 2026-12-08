import { Link } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { ArrowRight, PiggyBank } from "lucide-react"
import { db } from "@/lib/db"
import { VaultProgress } from "@/features/vaults/VaultProgress"
import { vaultTotals } from "@/features/vaults/vault-ledger"

export function DashboardVaultSummary({accountId}:{accountId:string}) {
  const vaults=useLiveQuery(async()=>{
    const active=(await db.vaults.where("ownerAccountId").equals(accountId).toArray())
      .filter(v=>!v.isArchived)
      .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id))
      .slice(0,2)
    return Promise.all(active.map(async vault=>({
      ...vault,
      balance:vaultTotals(await db.vaultEntries.where("vaultId").equals(vault.id).toArray()).balance,
    })))
  },[accountId])
  return <section aria-labelledby="home-vaults-title" className="min-w-0 rounded-2xl border bg-card p-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h2 id="home-vaults-title" className="flex items-center gap-2 text-xl font-bold"><PiggyBank aria-hidden="true" className="size-5 text-primary"/>Your vaults</h2>
      <Link to="/vaults" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-primary">See all<ArrowRight aria-hidden="true" className="size-4"/></Link>
    </div>
    {vaults===undefined?<p className="text-sm text-muted-foreground">Loading savings…</p>:vaults.length?<div className="space-y-5">{vaults.map(vault=><div key={vault.id} className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <Link to={`/vaults/${vault.id}`} className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg text-sm font-bold hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"><span className="min-w-0 break-words">{vault.name}</span><ArrowRight aria-hidden="true" className="size-4 shrink-0"/></Link>
      <VaultProgress balance={vault.balance} target={vault.targetPaise}/>
    </div>)}</div>:<p className="text-sm leading-6 text-muted-foreground">Give your savings a goal. <Link to="/vaults" className="font-semibold text-primary underline-offset-4 hover:underline">Create your first vault</Link>.</p>}
  </section>
}
