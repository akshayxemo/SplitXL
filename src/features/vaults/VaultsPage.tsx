import { EntitySyncBadge } from "@/features/cloud/SyncStatus"
import { Pagination } from "@/components/Pagination"
import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { Plus, PiggyBank, Users, ArrowRight, Archive, RotateCcw } from "lucide-react"
import { db, type Vault } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/StatusBadge"
import { ActionMenu } from "@/components/ActionMenu"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { VaultForm } from "./VaultDialogs"
import { VaultProgress } from "./VaultProgress"
import { vaultTotals } from "./vault-ledger"
import { setVaultArchived } from "./vaults.db"

export function VaultsPage() {
  const accountId=useAuthStore(s=>s.user!.accountId),navigate=useNavigate()
  const [page,setPage]=useState(0)
  const [create,setCreate]=useState(false),[archived,setArchived]=useState(false),[archive,setArchive]=useState<Vault>()
  const data=useLiveQuery(async()=>{
    const spaces=await db.syncSpaces.where("accountId").equals(accountId).filter(s=>s.enabled&&s.kind==="savings").toArray()
    const ids=new Set(spaces.map(s=>s.entityId))
    const vaults=await db.vaults.filter(v=>v.ownerAccountId===accountId||ids.has(v.id)).toArray()
    const [members,entries]=await Promise.all([db.vaultMembers.toArray(),db.vaultEntries.toArray()])
    return vaults.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(v=>({...v,memberCount:members.filter(m=>m.vaultId===v.id&&m.isActive).length,...vaultTotals(entries.filter(e=>e.vaultId===v.id))}))
  },[accountId])
  const filtered=data?.filter(v=>v.isArchived===archived)??[]
  const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/9)-1))
  return <div className="space-y-7"><header className="flex flex-wrap items-start justify-between gap-4"><div><p className="mb-2 text-sm font-bold text-primary">A LITTLE TODAY. SOMETHING BIG TOMORROW.</p><h1 className="text-3xl font-black tracking-tight">Savings goals</h1><p className="mt-2 max-w-xl text-muted-foreground">Give your savings a goal. Track what goes in and what comes out, alone or together.</p></div><Button onClick={()=>setCreate(true)}><Plus/>New savings goal</Button></header>
    <div className="flex gap-2" aria-label="Savings goal filter">{[false,true].map(value=><Button key={String(value)} size="sm" variant={archived===value?"secondary":"ghost"} aria-pressed={archived===value} onClick={()=>{setArchived(value);setPage(0)}}>{value?<Archive/>:<PiggyBank/>}{value?"Archived":"Active"}</Button>)}</div>
    {!data?<p>Loading savings goals…</p>:data.filter(v=>v.isArchived===archived).length===0?<section className="rounded-2xl border border-dashed bg-card p-8 text-center"><PiggyBank className="mx-auto mb-4 size-10 text-primary"/><h2 className="text-xl font-bold">{archived?"No archived goals":"Your next goal starts here"}</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{archived?"Archived goals will stay here with their history.":"A car, an emergency fund, or a trip together. Create a savings goal and log your first savings."}</p>{!archived&&<Button className="mt-5" onClick={()=>setCreate(true)}><Plus/>Create your first savings goal</Button>}</section>:<div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{filtered.slice(currentPage*9,currentPage*9+9).map(v=><article key={v.id} className="min-w-0 space-y-5 rounded-2xl border bg-card p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link to={`/vaults/${v.id}`} className="break-words text-xl font-bold hover:text-primary">{v.name}</Link><div className="mt-2 flex flex-wrap items-center gap-3 text-xs"><StatusBadge status={v.isArchived?"archived":"active"}/><EntitySyncBadge kind="savings" entityId={v.id}/><span className="inline-flex items-center gap-1.5 text-muted-foreground"><Users className="size-3.5"/>{v.memberCount} {v.memberCount===1?"member":"members"}</span></div></div><ActionMenu label={`Actions for ${v.name}`} actions={[{label:v.isArchived?"Restore savings goal":"Archive savings goal",icon:v.isArchived?RotateCcw:Archive,disabled:v.ownerAccountId!==accountId,onSelect:()=>setArchive(v)}]}/></div><VaultProgress balance={v.balance} target={v.targetPaise}/><Link to={`/vaults/${v.id}`} className="inline-flex min-h-10 items-center gap-2 text-sm font-bold text-primary">Open goal<ArrowRight className="size-4"/></Link></article>)}</div>}
    <Pagination page={currentPage} total={filtered.length} size={9} onChange={setPage} label="savings goals"/>
    {create&&<VaultForm onClose={()=>setCreate(false)} onCreated={id=>navigate(`/vaults/${id}`)}/>}
    <ConfirmationModal open={!!archive} onOpenChange={open=>{if(!open)setArchive(undefined)}} title={archive?.isArchived?"Restore savings goal?":"Archive savings goal?"} description={archive?.isArchived?"You can add savings and spending again.":"Keep the full history and pause changes. You can restore this savings goal anytime."} confirmLabel={archive?.isArchived?"Restore":"Archive"} onConfirm={async()=>{if(archive)await setVaultArchived(archive.id,accountId,!archive.isArchived)}}/>
  </div>
}
