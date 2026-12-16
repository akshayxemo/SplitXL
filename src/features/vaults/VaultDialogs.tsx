import { IdentityDialog } from "@/features/cloud/IdentityDialog"
import { useLiveQuery } from "dexie-react-hooks"
import { db } from "@/lib/db"
import { prepareSharedSpace, inviteConnectedMember } from "@/lib/cloud/sharing"
import { useState } from "react"
import { ZodError } from "zod"
import { CalendarDays, Check, X, ScanLine } from "lucide-react"
import type { Vault, VaultEntry, VaultMember } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { FocusDialog } from "@/components/FocusDialog"
import { AmountInput } from "@/components/AmountInput"
import { DateTimePickerModal, formatDateTime } from "@/components/DateTimePickerModal"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { parseINR } from "@/lib/money"
import { createVault, updateVault, saveVaultMember, saveVaultEntry } from "./vaults.db"

function FormActions({pending,onClose}:{pending:boolean;onClose:()=>void}) {
  return <div className="flex flex-wrap justify-end gap-3 pt-2"><Button type="button" variant="outline" disabled={pending} onClick={onClose}><X />Cancel</Button><Button type="submit" disabled={pending}><Check />{pending?"Saving…":"Save"}</Button></div>
}
function useSave(onClose:()=>void) {
  const [pending,setPending]=useState(false),[error,setError]=useState("")
  async function save(action:()=>Promise<void>) {
    if(pending)return
    setPending(true);setError("")
    try{await action();onClose()}catch(e){setError(e instanceof ZodError?e.issues[0]?.message??"Check the entry fields.":e instanceof Error?e.message:"Could not save. Try again.")}finally{setPending(false)}
  }
  return {pending,error,save}
}
export function VaultForm({vault,onClose,onCreated}:{vault?:Vault;onClose:()=>void;onCreated?:(id:string)=>void}) {
  const user=useAuthStore(s=>s.user)!
  const [name,setName]=useState(vault?.name??""),[target,setTarget]=useState(vault?(vault.targetPaise/100).toFixed(2):""),[description,setDescription]=useState(vault?.description??"")
  const {pending,error,save}=useSave(onClose)
  return <FocusDialog open onOpenChange={open=>{if(!open&&!pending)onClose()}} title={vault?"Edit savings goal":"New savings goal"}><form className="space-y-5" onSubmit={e=>{e.preventDefault();void save(async()=>{
    const input={name:name.trim(),targetPaise:parseINR(target),description:description.trim()}
    if(vault)await updateVault(vault.id,user.accountId,input)
    else{const id=await createVault(user.accountId,user.displayName,input);onCreated?.(id)}
  })}}>
    <div className="space-y-2"><Label htmlFor="vault-name">Goal name</Label><Input id="vault-name" maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="A new car, a big adventure…" required /></div>
    <div className="space-y-2"><Label htmlFor="vault-target">Savings target (₹)</Label><AmountInput id="vault-target" label="savings target" value={target} onValueChange={setTarget} required /></div>
    <div className="space-y-2"><Label htmlFor="vault-description">Description (optional)</Label><Textarea id="vault-description" value={description} onChange={e=>setDescription(e.target.value)} /></div>
    <p className="text-sm text-muted-foreground">Track money saved outside SplitXL. You can save alone or add people later.</p>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<FormActions pending={pending} onClose={onClose}/>
  </form></FocusDialog>
}
export function MemberForm({vaultId,member,onClose}:{vaultId:string;member?:VaultMember;onClose:()=>void}) {
  const user=useAuthStore(s=>s.user)!
  const accountId=user.accountId
  const [lookup,setLookup]=useState(false)
  const [name,setName]=useState(member?.displayName??""),[friendId,setFriendId]=useState("")
  const friends=useLiveQuery(()=>db.friends.where("ownerAccountId").equals(accountId).filter(f=>!f.isArchived).toArray(),[accountId])
  const {pending,error,save}=useSave(onClose)
  return <FocusDialog open onOpenChange={open=>{if(!open&&!pending)onClose()}} title={member?"Rename member":"Add member"}><form className="space-y-5" onSubmit={e=>{e.preventDefault();void save(async()=>{
      const friend = friendId ? await db.friends.get(friendId) : undefined
      if (friend?.linkedRemoteUid) await prepareSharedSpace("savings", vaultId)
      const previous = friend?.linkedRemoteUid ? await db.vaultMembers.where("vaultId").equals(vaultId).filter(m=>m.linkedRemoteUid===friend.linkedRemoteUid).first() : undefined
      const saved = previous?.isActive ? previous : await saveVaultMember(vaultId,accountId,friend?.displayName??name,previous?.id??member?.id,previous?true:member?.isActive??true,friend?{linkedFriendId:friend.id,linkedRemoteUid:friend.linkedRemoteUid}:undefined)
      if (friend?.linkedRemoteUid && friend.publicId) await inviteConnectedMember("savings",vaultId,saved.id,friend.publicId)
    })}}>
    {!member&&user.mode==="cloud"&&<Button type="button" variant="outline" onClick={()=>setLookup(true)}><ScanLine/>Find account / scan QR</Button>}
    {!member&&<div className="space-y-2"><Label htmlFor="savings-friend">Saved friend (optional)</Label><Select id="savings-friend" value={friendId} onChange={e=>{setFriendId(e.target.value);const friend=friends?.find(f=>f.id===e.target.value);setName(friend?.displayName??"")}}><option value="">Name-only member</option>{friends?.map(f=><option key={f.id} value={f.id}>{f.displayName} · {f.linkedRemoteUid?"Connected account":"Local contact"}</option>)}</Select></div>}
    <div className="space-y-2"><Label htmlFor="vault-member-name">Display name</Label><Input id="vault-member-name" value={name} onChange={e=>setName(e.target.value)} maxLength={120} required /></div>
    <p className="text-sm text-muted-foreground">Named members need no account. Choosing a connected friend publishes this goal’s full history and sends an invitation. Access starts after acceptance.</p>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<FormActions pending={pending} onClose={onClose}/>
  </form><IdentityDialog open={lookup} onClose={()=>setLookup(false)}/></FocusDialog>
}
export function EntryForm({vault,members,entry,type,onClose,onSaved}:{vault:Vault;members:VaultMember[];entry?:VaultEntry;type:VaultEntry["type"];onClose:()=>void;onSaved:(reached:boolean)=>void}) {
  const user=useAuthStore(s=>s.user)!
  const accountId=user.accountId
  const [amount,setAmount]=useState(entry?(entry.amountPaise/100).toFixed(2):"")
  const [title,setTitle]=useState(entry?.title??""),[memberId,setMember]=useState(entry?.memberId??members.find(m=>m.isActive&&m.linkedRemoteUid===user.remoteUid&&!!user.remoteUid)?.id??members.find(m=>m.isCreator&&m.isActive)?.id??"")
  const [date,setDate]=useState(entry?.transactionDateTime??new Date().toISOString()),[notes,setNotes]=useState(entry?.notes??""),[dateOpen,setDateOpen]=useState(false)
  const {pending,error,save}=useSave(onClose)
  const verb=type==="deposit"?"Add savings":"Spend savings"
  return <FocusDialog open onOpenChange={open=>{if(!open&&!pending)onClose()}} title={entry?`Edit ${type==="deposit"?"savings":"spending"}`:verb}><form className="space-y-5" onSubmit={e=>{e.preventDefault();void save(async()=>{
    const result=await saveVaultEntry(vault.id,accountId,{type,title:title.trim(),amountPaise:parseINR(amount),memberId,transactionDateTime:date,notes:notes.trim()},entry?.id)
    onSaved(result.reachedGoal)
  })}}>
    <div className="space-y-2"><Label htmlFor="vault-entry-amount">Amount (₹)</Label><AmountInput id="vault-entry-amount" label="savings entry amount" value={amount} onValueChange={setAmount} required /></div>
    <div className="space-y-2"><Label htmlFor="vault-entry-title">{type==="deposit"?"What are you saving?":"What was it spent on?"}</Label><Input id="vault-entry-title" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder={type==="deposit"?"Monthly savings":"Booking deposit"} required /></div>
    <div className="space-y-2"><Label htmlFor="vault-entry-member">{type==="deposit"?"Contributed by":"Spent by"}</Label><Select id="vault-entry-member" value={memberId} onChange={e=>setMember(e.target.value)}>{members.filter(m=>m.isActive||m.id===entry?.memberId).map(m=><option key={m.id} value={m.id}>{m.displayName}{m.isActive?"":" (former member)"}</option>)}</Select></div>
    <div className="space-y-2"><Label>Date & time</Label><Button type="button" variant="outline" className="w-full justify-start whitespace-normal text-left" onClick={()=>setDateOpen(true)}><CalendarDays />{formatDateTime(date)}</Button></div>
    <div className="space-y-2"><Label htmlFor="vault-entry-notes">Notes (optional)</Label><Textarea id="vault-entry-notes" value={notes} onChange={e=>setNotes(e.target.value)}/></div>
    {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<FormActions pending={pending} onClose={onClose}/>
  </form><DateTimePickerModal open={dateOpen} onOpenChange={setDateOpen} value={date} onChange={setDate} title="Entry date & time" description="Choose when this savings goal activity happened. Apply updates the date; save the entry separately." /></FocusDialog>
}
