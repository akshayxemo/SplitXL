import { EntitySyncBadge } from "@/features/cloud/SyncStatus"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Link } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { ArrowRight, ChevronLeft, ChevronRight, PiggyBank } from "lucide-react"
import { db } from "@/lib/db"
import { VaultProgress } from "@/features/vaults/VaultProgress"
import { vaultTotals } from "@/features/vaults/vault-ledger"

export function DashboardVaultSummary({accountId}:{accountId:string}) {
  const [requestedPage,setPage]=useState({accountId,index:0})
  const vaults=useLiveQuery(async()=>{
    const spaces=await db.syncSpaces.where("accountId").equals(accountId).filter(s=>s.kind==="savings"&&s.enabled).toArray()
    const ids=new Set(spaces.map(s=>s.entityId))
    const active=(await db.vaults.filter(v=>v.ownerAccountId===accountId||ids.has(v.id)).toArray())
      .filter(v=>!v.isArchived)
      .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id))

    return Promise.all(active.map(async vault=>({
      ...vault,
      balance:vaultTotals(await db.vaultEntries.where("vaultId").equals(vault.id).toArray()).balance,
    })))
  },[accountId])
  const page=Math.min(requestedPage.accountId===accountId?requestedPage.index:0,Math.max(0,Math.ceil((vaults?.length??0)/2)-1))
  const visible=vaults?.slice(page*2,page*2+2)
  return <section aria-labelledby="home-vaults-title" className="min-w-0 rounded-2xl border bg-card p-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h2 id="home-vaults-title" className="flex items-center gap-2 text-xl font-bold"><PiggyBank aria-hidden="true" className="size-5 text-primary"/>Savings goals</h2>
      <Link to="/vaults" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-primary">See all<ArrowRight aria-hidden="true" className="size-4"/></Link>
    </div>
    {vaults===undefined?<p className="text-sm text-muted-foreground">Loading savings…</p>:vaults.length?<div className="space-y-5">{visible!.map(vault=><div key={vault.id} className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <Link to={`/vaults/${vault.id}`} className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg text-sm font-bold hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"><span className="min-w-0 break-words">{vault.name}</span><ArrowRight aria-hidden="true" className="size-4 shrink-0"/></Link>
      <div><EntitySyncBadge kind="savings" entityId={vault.id}/></div>
      <VaultProgress balance={vault.balance} target={vault.targetPaise}/>
    </div>)}</div>:<p className="text-sm leading-6 text-muted-foreground">Give your savings a goal. <Link to="/vaults" className="font-semibold text-primary underline-offset-4 hover:underline">Create your first savings goal</Link>.</p>}
    {vaults&&vaults.length>2&&<div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4"><p aria-live="polite" className="text-xs text-muted-foreground">Showing {page*2+1}–{Math.min(page*2+2,vaults.length)} of {vaults.length} goals</p><div className="flex gap-1"><Button variant="outline" size="icon-sm" aria-label="Previous savings goals" disabled={page===0} onClick={()=>setPage({accountId,index:page-1})}><ChevronLeft/></Button><Button variant="outline" size="icon-sm" aria-label="Next savings goals" disabled={(page+1)*2>=vaults.length} onClick={()=>setPage({accountId,index:page+1})}><ChevronRight/></Button></div></div>}
  </section>
}
