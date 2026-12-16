import { getCloudActor } from "@/lib/cloud/context"
import { db, type Vault, type VaultEntry, type VaultMember } from "@/lib/db"
import { validateVaultLedger, vaultTotals } from "./vault-ledger"
import { vaultSchema, vaultEntrySchema, vaultMemberSchema } from "./vaults.schema"

const tables = [db.vaults, db.vaultMembers, db.vaultEntries, db.syncSpaces]
async function owned(id: string, accountId: string, editable = true) {
  const vault = await db.vaults.get(id)
  if (!vault || vault.ownerAccountId !== accountId) throw new Error("Savings goal not found.")
  if (editable && vault.isArchived) throw new Error("Restore this savings goal before making changes.")
  return vault
}
async function editableLedger(id: string, accountId: string, entry?: VaultEntry) {
  const vault = await db.vaults.get(id)
  if (!vault) throw new Error("Savings goal not found.")
  if (vault.isArchived) throw new Error("Restore this savings goal before making changes.")
  if (vault.ownerAccountId !== accountId) {
    const actor = getCloudActor()
    const space = await db.syncSpaces.where("entityId").equals(id).filter(s => s.enabled && s.accountId === accountId && s.uid === actor?.uid).first()
    if (!space || actor?.accountId !== accountId) throw new Error("Savings goal not found.")
    if (!space.collaborative || space.role !== "participant" || (entry && entry.createdByUid !== actor?.uid))
      throw new Error("Only the owner or the author of this entry can make this change while collaboration is on.")
  }
  return vault
}
export async function createVault(accountId: string, displayName: string, input: Pick<Vault,"name"|"targetPaise"|"description">) {
  return db.transaction("rw", [...tables,db.accounts], async () => {
    if (!await db.accounts.get(accountId)) throw new Error("Account not found.")
    const now = new Date().toISOString(), id = crypto.randomUUID()
    const vault = vaultSchema.parse({...input, id, ownerAccountId:accountId, isArchived:false, createdAt:now, updatedAt:now})
    const member = vaultMemberSchema.parse({id:crypto.randomUUID(),vaultId:id,displayName,isCreator:true,isActive:true,createdAt:now,updatedAt:now})
    await db.vaults.add(vault); await db.vaultMembers.add(member)
    return id
  })
}
export async function updateVault(id: string, accountId: string, input: Pick<Vault,"name"|"targetPaise"|"description">) {
  await db.transaction("rw", tables, async () => {
    const vault = await owned(id,accountId)
    await db.vaults.put(vaultSchema.parse({...vault,...input,updatedAt:new Date().toISOString()}))
  })
}
export async function setVaultArchived(id:string,accountId:string,isArchived:boolean) {
  await db.transaction("rw", tables, async () => { await owned(id,accountId,false); await db.vaults.update(id,{isArchived,updatedAt:new Date().toISOString()}) })
}
export async function deleteVault(id:string,accountId:string) {
  const synced=await db.syncSpaces.where("entityId").equals(id).filter(space=>space.enabled&&space.accountId===accountId).first()
  if(synced)await (await import("@/lib/cloud/sync")).removeCloudSpace(synced)
  await db.transaction("rw",tables,async()=>{
    await owned(id,accountId,false)
    await db.vaultEntries.where("vaultId").equals(id).delete()
    await db.vaultMembers.where("vaultId").equals(id).delete()
    await db.vaults.delete(id)
  })
}
export async function saveVaultMember(vaultId:string,accountId:string,displayName:string,id?:string,isActive=true, links?: Pick<VaultMember,"linkedFriendId"|"linkedRemoteUid">) {
  return db.transaction("rw",tables,async()=>{
    await owned(vaultId,accountId)
    const previous = id ? await db.vaultMembers.get(id) : undefined
    if (id && (!previous || previous.vaultId !== vaultId)) throw new Error("Member not found.")
    if (previous?.isCreator && !isActive) throw new Error("The goal creator must stay active.")
    const now = new Date().toISOString()
    const member:VaultMember = vaultMemberSchema.parse({...previous,...links,id:id??crypto.randomUUID(),vaultId,displayName,isCreator:previous?.isCreator??false,isActive,createdAt:previous?.createdAt??now,updatedAt:now})
    await db.vaultMembers.put(member)
    return member
  })
}
export async function saveVaultEntry(vaultId:string,accountId:string,input:Pick<VaultEntry,"type"|"title"|"memberId"|"amountPaise"|"transactionDateTime"|"notes">,id?:string) {
  return db.transaction("rw",tables,async()=>{
    const vault = await editableLedger(vaultId,accountId)
    const entries = await db.vaultEntries.where("vaultId").equals(vaultId).toArray()
    const members = await db.vaultMembers.where("vaultId").equals(vaultId).toArray()
    const previous = id ? entries.find(e=>e.id===id) : undefined
    if (id && !previous) throw new Error("Entry not found.")
    if (previous) await editableLedger(vaultId, accountId, previous)
    const member = members.find(m=>m.id===input.memberId)
    if (!member || (!member.isActive && previous?.memberId !== member.id)) throw new Error("Choose an active member.")
    const now = new Date().toISOString()
    const entry = vaultEntrySchema.parse({...input,createdByUid:previous?.createdByUid??getCloudActor()?.uid,updatedByUid:getCloudActor()?.uid,id:id??crypto.randomUUID(),vaultId,createdAt:previous?.createdAt??now,updatedAt:now})
    const before = vaultTotals(entries).balance
    const after = validateVaultLedger(vault,members,[...entries.filter(e=>e.id!==id),entry]).balance
    await db.vaultEntries.put(entry)
    if (vault.ownerAccountId === accountId) await db.vaults.update(vaultId,{updatedAt:now})
    return {reachedGoal:before<vault.targetPaise && after>=vault.targetPaise}
  })
}
export async function deleteVaultEntry(vaultId:string,accountId:string,id:string) {
  return db.transaction("rw",tables,async()=>{
    const vault = await editableLedger(vaultId,accountId)
    const entries = await db.vaultEntries.where("vaultId").equals(vaultId).toArray()
    const previous = entries.find(e=>e.id===id)
    if (!previous) throw new Error("Entry not found.")
    await editableLedger(vaultId,accountId,previous)
    const before = vaultTotals(entries).balance
    const after = validateVaultLedger(vault,await db.vaultMembers.where("vaultId").equals(vaultId).toArray(),entries.filter(e=>e.id!==id)).balance
    await db.vaultEntries.delete(id)
    if (vault.ownerAccountId === accountId) await db.vaults.update(vaultId,{updatedAt:new Date().toISOString()})
    return {reachedGoal:before<vault.targetPaise && after>=vault.targetPaise}
  })
}
