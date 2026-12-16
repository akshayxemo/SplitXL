import { GroupCollaboration, MemberAccountBadge } from "@/features/cloud/GroupCollaboration"
import { useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { ArrowLeft, FileDown, UserPlus, ArrowUpRight, Plus, Pencil, Trash2, Archive, RotateCcw, Download, Users, Sparkles, X, ShieldAlert } from "lucide-react"
import { db, type VaultEntry, type VaultMember } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { formatINR } from "@/lib/money"
import { Button, buttonVariants } from "@/components/ui/button"
import { StatusBadge } from "@/components/StatusBadge"
import { ActionMenu } from "@/components/ActionMenu"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { reportFilename } from "@/features/reports/report-utils"
import { buildVaultReport } from "./vault-report"
import { VaultTimeline } from "./VaultTimeline"
import { EntryForm, MemberForm, VaultForm } from "./VaultDialogs"
import { VaultProgress } from "./VaultProgress"
import { VaultAnalytics } from "./VaultAnalytics"
import { vaultTotals } from "./vault-ledger"
import { deleteVault, deleteVaultEntry, saveVaultMember, setVaultArchived } from "./vaults.db"
import { downloadVaultCsv } from "./vault-csv"

type Dialog = {type:"vault"}|{type:"member";member?:VaultMember}|{type:"entry";kind:VaultEntry["type"];entry?:VaultEntry}
type Confirm = {type:"archive"}|{type:"delete"}|{type:"entry";entry:VaultEntry}|{type:"member";member:VaultMember}
export function VaultDetailPage() {
  const {id=""}=useParams(),navigate=useNavigate(),accountId=useAuthStore(s=>s.user!.accountId)
  const [tab,setTab]=useState("activity"),[dialog,setDialog]=useState<Dialog>(),[confirm,setConfirm]=useState<Confirm>(),[celebrate,setCelebrate]=useState(false)
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState("")
  const data=useLiveQuery(async()=>{
    const vault=await db.vaults.get(id)
    const space=await db.syncSpaces.where("entityId").equals(id).filter(s=>s.accountId===accountId&&s.enabled).first()
    if(!vault||(vault.ownerAccountId!==accountId&&!space))return null
    const [members,entries]=await Promise.all([db.vaultMembers.where("vaultId").equals(id).toArray(),db.vaultEntries.where("vaultId").equals(id).toArray()])
    return {vault,members,entries,space,totals:vaultTotals(entries)}
  },[id,accountId])
  if(data===undefined)return <p>Loading savings goal…</p>
  if(!data)return <div className="space-y-4"><h1 className="text-2xl font-bold">Savings goal not found</h1><Link to="/vaults" className={buttonVariants({variant:"outline"})}><ArrowLeft/>Back to savings goals</Link></div>
  const {vault,members,entries,totals}=data,activeCount=members.filter(m=>m.isActive).length
  const owner = vault.ownerAccountId===accountId
  const editable = !vault.isArchived && (owner || !!data.space?.collaborative)
  const depositCount=entries.filter(e=>e.type==="deposit").length,spendCount=entries.filter(e=>e.type==="spend").length
  const saved=(reached:boolean)=>setCelebrate(reached)
  async function exportPdf() {
    if(exporting)return
    setExporting(true);setExportError("")
    try {
      const [{pdf},{VaultReportDocument}]=await Promise.all([import("@react-pdf/renderer"),import("./VaultReportDocument")])
      const generated=new Date()
      const blob=await pdf(<VaultReportDocument data={buildVaultReport(vault,members,entries,generated)} generatedAt={generated.toISOString()}/>).toBlob()
      const url=URL.createObjectURL(blob),anchor=document.createElement("a")
      anchor.href=url;anchor.download=reportFilename("vault",vault.name,generated);anchor.click()
      window.setTimeout(()=>URL.revokeObjectURL(url),1000)
    }catch{setExportError("Could not generate the PDF. Please try again. Your records have not changed.")}
    finally{setExporting(false)}
  }
  return <div className="space-y-6"><Link to="/vaults" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"><ArrowLeft className="size-4"/>All savings goals</Link>
    <header className="flex items-start justify-between gap-3"><div className="min-w-0"><h1 className="break-words text-3xl font-black tracking-tight">{vault.name}</h1><div className="mt-3 flex flex-wrap items-center gap-3 text-xs"><StatusBadge status={vault.isArchived?"archived":"active"}/><span className="inline-flex items-center gap-1 text-muted-foreground"><Users className="size-3.5"/>{activeCount} {activeCount===1?"member":"members"}</span></div>{vault.description&&<p className="mt-3 whitespace-pre-wrap break-words text-muted-foreground">{vault.description}</p>}</div><ActionMenu label="Savings goal actions" actions={[{label:"Edit savings goal",icon:Pencil,disabled:vault.isArchived||!owner,onSelect:()=>setDialog({type:"vault"})},{label:exporting?"Preparing PDF…":"Export PDF",icon:FileDown,disabled:exporting,onSelect:()=>{void exportPdf()}},{label:"Export CSV",icon:Download,onSelect:()=>downloadVaultCsv(vault,members,entries)},{label:vault.isArchived?"Restore savings goal":"Archive savings goal",icon:vault.isArchived?RotateCcw:Archive,disabled:!owner,onSelect:()=>setConfirm({type:"archive"})}]}/></header>
    <GroupCollaboration group={vault} members={members} savings />
    {celebrate&&<div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-800 dark:text-emerald-200"><Sparkles className="mt-1 size-6 shrink-0 motion-safe:animate-bounce" style={{animationIterationCount:2}}/><div className="flex-1"><p className="font-bold">You reached your savings goal!</p><p className="mt-1 text-sm">Every contribution helped. Keep saving or put your savings to use.</p></div><Button variant="ghost" size="icon-sm" aria-label="Dismiss celebration" onClick={()=>setCelebrate(false)}><X/></Button></div>}
    <section className="rounded-2xl border bg-card p-5 sm:p-7"><VaultProgress balance={totals.balance} target={vault.targetPaise}/><div className="mt-6 grid grid-cols-2 gap-4 border-t pt-5"><div><p className="text-sm text-muted-foreground">Total added</p><strong className="mt-1 block break-words text-lg tabular-nums">{formatINR(totals.added)}</strong></div><div><p className="text-sm text-muted-foreground">Total spent</p><strong className="mt-1 block break-words text-lg tabular-nums">{formatINR(totals.spent)}</strong></div></div></section>
    {exportError&&<p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{exportError}</p>}
    {exporting&&<p role="status" className="text-sm text-muted-foreground">Preparing PDF…</p>}
    {vault.isArchived&&<p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">This savings goal is archived. Restore it from Savings goal actions to make changes.</p>}
    <nav aria-label="Savings goal sections" className="flex gap-1 overflow-x-auto border-b border-border">{[{id:"activity",label:"Activity",count:entries.length},{id:"members",label:"Members",count:activeCount},{id:"analytics",label:"Analytics"}].map(t=><button key={t.id} type="button" aria-label={t.count!==undefined?`${t.label} (${t.count})`:t.label} aria-pressed={tab===t.id} onClick={()=>setTab(t.id)} className={`shrink-0 px-3 py-3 text-sm ${tab===t.id?"border-b-2 border-primary font-medium":"text-muted-foreground"}`}>{t.label}{t.count!==undefined&&<span aria-hidden="true" className={`ml-2 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${tab===t.id?"bg-primary/10 text-primary":"bg-muted text-muted-foreground"}`}>{t.count}</span>}</button>)}</nav>
    {tab==="activity"&&<section aria-label="Savings activity" className="space-y-4"><p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"><Download aria-hidden="true" className="size-4"/><span>{depositCount} savings {depositCount===1?"entry":"entries"}</span><span>· {spendCount} spending {spendCount===1?"entry":"entries"}</span></p>
      {editable&&<div className="flex flex-wrap gap-2"><Button onClick={()=>setDialog({type:"entry",kind:"deposit"})}><Plus/>Add savings</Button><Button variant="outline" onClick={()=>setDialog({type:"entry",kind:"spend"})}><ArrowUpRight/>Spend savings</Button></div>}
      {!entries.length?<p className="rounded-2xl border border-dashed p-7 text-sm text-muted-foreground">No activity yet. Add savings to take the first step toward your goal.</p>:<VaultTimeline entries={entries} members={members} readOnly={!editable} canEdit={entry=>owner||entry.createdByUid===useAuthStore.getState().user?.remoteUid} onEdit={entry=>setDialog({type:"entry",kind:entry.type,entry})} onDelete={entry=>setConfirm({type:"entry",entry})}/>}
    </section>}
    {tab==="members"&&<section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Users aria-hidden="true" className="size-4"/>{activeCount} {activeCount===1?"member":"members"}</p>{owner&&!vault.isArchived&&<Button onClick={()=>setDialog({type:"member"})}><UserPlus/>Add member</Button>}</div>{members.map(m=><div key={m.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4"><div className="min-w-0"><p className="break-words font-bold">{m.displayName}<MemberAccountBadge member={m}/></p><p className="mt-1 text-xs text-muted-foreground">{m.isCreator?"Goal creator":m.isActive?"Active member":"Former member · history retained"}</p></div>{owner&&!vault.isArchived&&<ActionMenu label={`Actions for ${m.displayName}`} actions={[{label:"Rename member",icon:Pencil,onSelect:()=>setDialog({type:"member",member:m})},...(!m.isCreator?[{label:m.isActive?"Remove member":"Restore member",icon:m.isActive?Archive:RotateCcw,onSelect:()=>setConfirm({type:"member",member:m})}]:[])]}/>}</div>)}</section>}
    {tab==="analytics"&&<div className="space-y-4"><div className="flex justify-end"><Button variant="outline" disabled={exporting} onClick={()=>{void exportPdf()}}><FileDown/>{exporting?"Preparing PDF…":"Export analytics PDF"}</Button></div><VaultAnalytics members={members} entries={entries}/></div>}
    <p className="text-xs text-muted-foreground">A record of savings held outside SplitXL. Savings activity does not affect expenses or settlement balances.</p>
    {owner&&<section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5"><h2 className="flex items-center gap-2 font-bold text-destructive"><ShieldAlert className="size-4"/>Danger zone</h2><div className="mt-3 flex flex-wrap items-center justify-between gap-4"><p className="max-w-lg text-sm text-muted-foreground">Permanently delete this savings goal, its members, and all activity. Export a backup first if you need its history.</p><Button variant="destructive" onClick={()=>setConfirm({type:"delete"})}><Trash2/>Delete savings goal</Button></div></section>}
    {dialog?.type==="vault"&&<VaultForm vault={vault} onClose={()=>setDialog(undefined)}/>}
    {dialog?.type==="member"&&<MemberForm vaultId={id} member={dialog.member} onClose={()=>setDialog(undefined)}/>}
    {dialog?.type==="entry"&&<EntryForm vault={vault} members={members} entry={dialog.entry} type={dialog.kind} onClose={()=>setDialog(undefined)} onSaved={saved}/>}
    <ConfirmationModal open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(undefined)}} title={confirm?.type==="delete"?"Delete this savings goal permanently?":confirm?.type==="entry"?"Delete this entry?":confirm?.type==="member"?`${confirm.member.isActive?"Remove":"Restore"} member?`:vault.isArchived?"Restore savings goal?":"Archive savings goal?"} description={confirm?.type==="delete"?"All savings history will be permanently deleted. This cannot be undone.":confirm?.type==="entry"?"The balance will be recalculated. Deletion is blocked if it would leave an earlier balance negative.":confirm?.type==="member"?"Existing contributions and spending will stay in the history.":"Your full savings history will be retained."} variant={confirm?.type==="delete"||confirm?.type==="entry"?"destructive":"default"} confirmLabel={confirm?.type==="delete"||confirm?.type==="entry"?"Delete":"Confirm"} onConfirm={async()=>{
      if(confirm?.type==="delete"){await deleteVault(id,accountId);navigate("/vaults",{replace:true})}
      else if(confirm?.type==="archive"){await setVaultArchived(id,accountId,!vault.isArchived);setCelebrate(false)}
      else if(confirm?.type==="entry"){saved((await deleteVaultEntry(id,accountId,confirm.entry.id)).reachedGoal)}
      else if(confirm?.type==="member"){const m=confirm.member;await saveVaultMember(id,accountId,m.displayName,m.id,!m.isActive)}
    }}/>
  </div>
}
