import { useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, Plus, Pencil, Trash2, Archive, RotateCcw, Download, Users, List, ChartNoAxesCombined, Sparkles, X, ShieldAlert } from "lucide-react"
import { db, type VaultEntry, type VaultMember } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { formatINR } from "@/lib/money"
import { Button, buttonVariants } from "@/components/ui/button"
import { StatusBadge } from "@/components/StatusBadge"
import { ActionMenu } from "@/components/ActionMenu"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { formatDateTime } from "@/components/DateTimePickerModal"
import { EntryForm, MemberForm, VaultForm } from "./VaultDialogs"
import { VaultProgress } from "./VaultProgress"
import { VaultAnalytics } from "./VaultAnalytics"
import { orderedEntries, vaultTotals } from "./vault-ledger"
import { deleteVault, deleteVaultEntry, saveVaultMember, setVaultArchived } from "./vaults.db"
import { downloadVaultCsv } from "./vault-csv"

type Dialog = {type:"vault"}|{type:"member";member?:VaultMember}|{type:"entry";kind:VaultEntry["type"];entry?:VaultEntry}
type Confirm = {type:"archive"}|{type:"delete"}|{type:"entry";entry:VaultEntry}|{type:"member";member:VaultMember}
export function VaultDetailPage() {
  const {id=""}=useParams(),navigate=useNavigate(),accountId=useAuthStore(s=>s.user!.accountId)
  const [tab,setTab]=useState("activity"),[dialog,setDialog]=useState<Dialog>(),[confirm,setConfirm]=useState<Confirm>(),[celebrate,setCelebrate]=useState(false)
  const data=useLiveQuery(async()=>{
    const vault=await db.vaults.get(id)
    if(!vault||vault.ownerAccountId!==accountId)return null
    const [members,entries]=await Promise.all([db.vaultMembers.where("vaultId").equals(id).toArray(),db.vaultEntries.where("vaultId").equals(id).toArray()])
    return {vault,members,entries,totals:vaultTotals(entries)}
  },[id,accountId])
  if(data===undefined)return <p>Loading vault…</p>
  if(!data)return <div className="space-y-4"><h1 className="text-2xl font-bold">Vault not found</h1><Link to="/vaults" className={buttonVariants({variant:"outline"})}><ArrowLeft/>Back to vaults</Link></div>
  const {vault,members,entries,totals}=data,activeCount=members.filter(m=>m.isActive).length
  const saved=(reached:boolean)=>setCelebrate(reached)
  return <div className="space-y-6"><Link to="/vaults" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"><ArrowLeft className="size-4"/>All vaults</Link>
    <header className="flex items-start justify-between gap-3"><div className="min-w-0"><h1 className="break-words text-3xl font-black tracking-tight">{vault.name}</h1><div className="mt-3 flex flex-wrap items-center gap-3 text-xs"><StatusBadge status={vault.isArchived?"archived":"active"}/><span className="inline-flex items-center gap-1 text-muted-foreground"><Users className="size-3.5"/>{activeCount} {activeCount===1?"member":"members"}</span></div>{vault.description&&<p className="mt-3 whitespace-pre-wrap break-words text-muted-foreground">{vault.description}</p>}</div><ActionMenu label="Vault actions" actions={[{label:"Edit vault",icon:Pencil,disabled:vault.isArchived,onSelect:()=>setDialog({type:"vault"})},{label:"Export CSV",icon:Download,onSelect:()=>downloadVaultCsv(vault,members,entries)},{label:vault.isArchived?"Restore vault":"Archive vault",icon:vault.isArchived?RotateCcw:Archive,onSelect:()=>setConfirm({type:"archive"})}]}/></header>
    {celebrate&&<div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-800 dark:text-emerald-200"><Sparkles className="mt-1 size-6 shrink-0 motion-safe:animate-bounce" style={{animationIterationCount:2}}/><div className="flex-1"><p className="font-bold">You reached your savings goal!</p><p className="mt-1 text-sm">Every contribution helped. Keep saving or put your savings to use.</p></div><Button variant="ghost" size="icon-sm" aria-label="Dismiss celebration" onClick={()=>setCelebrate(false)}><X/></Button></div>}
    <section className="rounded-2xl border bg-card p-5 sm:p-7"><VaultProgress balance={totals.balance} target={vault.targetPaise}/><div className="mt-6 grid grid-cols-2 gap-4 border-t pt-5"><div><p className="text-sm text-muted-foreground">Total added</p><strong className="mt-1 block break-words text-lg tabular-nums">{formatINR(totals.added)}</strong></div><div><p className="text-sm text-muted-foreground">Total spent</p><strong className="mt-1 block break-words text-lg tabular-nums">{formatINR(totals.spent)}</strong></div></div></section>
    {vault.isArchived?<p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">This vault is archived. Restore it from Vault actions to make changes.</p>:<div className="flex flex-wrap gap-3"><Button onClick={()=>setDialog({type:"entry",kind:"deposit"})}><Plus/>Add savings</Button><Button variant="outline" onClick={()=>setDialog({type:"entry",kind:"spend"})}><ArrowUpRight/>Spend from vault</Button></div>}
    <nav aria-label="Vault sections" className="flex flex-wrap gap-2 border-b pb-3">{[{id:"activity",label:`Activity (${entries.length})`,icon:List},{id:"members",label:`Members (${activeCount})`,icon:Users},{id:"analytics",label:"Analytics",icon:ChartNoAxesCombined}].map(t=><Button key={t.id} size="sm" variant={tab===t.id?"secondary":"ghost"} aria-pressed={tab===t.id} onClick={()=>setTab(t.id)}><t.icon/>{t.label}</Button>)}</nav>
    {tab==="activity"&&<section className="space-y-3"><h2 className="text-xl font-bold">Savings activity</h2>{!entries.length?<p className="rounded-2xl border border-dashed p-7 text-sm text-muted-foreground">No activity yet. Add savings to take the first step toward your goal.</p>:orderedEntries(entries).reverse().map(e=><article key={e.id} className={`flex items-start gap-3 rounded-2xl border p-4 sm:p-5 ${e.type==="deposit"?"border-emerald-500/25 bg-emerald-500/5":"bg-card"}`}><span className={`mt-1 rounded-xl p-2 ${e.type==="deposit"?"bg-emerald-500/10 text-emerald-700 dark:text-emerald-300":"bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>{e.type==="deposit"?<ArrowDownLeft className="size-5"/>:<ArrowUpRight className="size-5"/>}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap justify-between gap-2"><h3 className="min-w-0 break-words font-bold">{e.title}</h3><strong className="tabular-nums">{e.type==="deposit"?"+":"−"}{formatINR(e.amountPaise)}</strong></div><p className="mt-1 break-words text-sm text-muted-foreground">{e.type==="deposit"?"Added by":"Spent by"} {members.find(m=>m.id===e.memberId)?.displayName} · {formatDateTime(e.transactionDateTime)}</p>{e.notes&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{e.notes}</p>}</div>{!vault.isArchived&&<ActionMenu label={`Actions for ${e.title}`} actions={[{label:"Edit entry",icon:Pencil,onSelect:()=>setDialog({type:"entry",kind:e.type,entry:e})},{label:"Delete entry",icon:Trash2,destructive:true,onSelect:()=>setConfirm({type:"entry",entry:e})}]}/>}</article>)}</section>}
    {tab==="members"&&<section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">{activeCount} {activeCount===1?"member":"members"}</h2>{!vault.isArchived&&<Button size="sm" onClick={()=>setDialog({type:"member"})}><Plus/>Add member</Button>}</div>{members.map(m=><div key={m.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4"><div className="min-w-0"><p className="break-words font-bold">{m.displayName}</p><p className="mt-1 text-xs text-muted-foreground">{m.isCreator?"Vault creator":m.isActive?"Active member":"Former member · history retained"}</p></div>{!vault.isArchived&&<ActionMenu label={`Actions for ${m.displayName}`} actions={[{label:"Rename member",icon:Pencil,onSelect:()=>setDialog({type:"member",member:m})},...(!m.isCreator?[{label:m.isActive?"Remove member":"Restore member",icon:m.isActive?Archive:RotateCcw,onSelect:()=>setConfirm({type:"member",member:m})}]:[])]}/>}</div>)}</section>}
    {tab==="analytics"&&<VaultAnalytics members={members} entries={entries}/>}
    <p className="text-xs text-muted-foreground">A record of savings held outside SplitXL. Vault activity does not affect expenses or settlement balances.</p>
    <section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5"><h2 className="flex items-center gap-2 font-bold text-destructive"><ShieldAlert className="size-4"/>Danger zone</h2><div className="mt-3 flex flex-wrap items-center justify-between gap-4"><p className="max-w-lg text-sm text-muted-foreground">Permanently delete this vault, its members, and all activity. Export a backup first if you need its history.</p><Button variant="destructive" onClick={()=>setConfirm({type:"delete"})}><Trash2/>Delete vault</Button></div></section>
    {dialog?.type==="vault"&&<VaultForm vault={vault} onClose={()=>setDialog(undefined)}/>}
    {dialog?.type==="member"&&<MemberForm vaultId={id} member={dialog.member} onClose={()=>setDialog(undefined)}/>}
    {dialog?.type==="entry"&&<EntryForm vault={vault} members={members} entry={dialog.entry} type={dialog.kind} onClose={()=>setDialog(undefined)} onSaved={saved}/>}
    <ConfirmationModal open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(undefined)}} title={confirm?.type==="delete"?"Delete this vault permanently?":confirm?.type==="entry"?"Delete this entry?":confirm?.type==="member"?`${confirm.member.isActive?"Remove":"Restore"} member?`:vault.isArchived?"Restore vault?":"Archive vault?"} description={confirm?.type==="delete"?"All vault history will be permanently deleted. This cannot be undone.":confirm?.type==="entry"?"The balance will be recalculated. Deletion is blocked if it would leave an earlier balance negative.":confirm?.type==="member"?"Existing contributions and spending will stay in the history.":"Your full savings history will be retained."} variant={confirm?.type==="delete"||confirm?.type==="entry"?"destructive":"default"} confirmLabel={confirm?.type==="delete"||confirm?.type==="entry"?"Delete":"Confirm"} onConfirm={async()=>{
      if(confirm?.type==="delete"){await deleteVault(id,accountId);navigate("/vaults",{replace:true})}
      else if(confirm?.type==="archive"){await setVaultArchived(id,accountId,!vault.isArchived);setCelebrate(false)}
      else if(confirm?.type==="entry"){saved((await deleteVaultEntry(id,accountId,confirm.entry.id)).reachedGoal)}
      else if(confirm?.type==="member"){const m=confirm.member;await saveVaultMember(id,accountId,m.displayName,m.id,!m.isActive)}
    }}/>
  </div>
}
