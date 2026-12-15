import { db, type Vault, type VaultEntry, type VaultMember } from "@/lib/db"
import { validateVaultLedger, vaultTotals } from "./vault-ledger"
import { vaultSchema, vaultEntrySchema, vaultMemberSchema } from "./vaults.schema"

const tables = [db.vaults, db.vaultMembers, db.vaultEntries]
async function owned(id: string, accountId: string, editable = true) {
  const vault = await db.vaults.get(id)
  if (!vault || vault.ownerAccountId !== accountId) throw new Error("Savings goal not found.")
  if (editable && vault.isArchived) throw new Error("Restore this savings goal before making changes.")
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
export async function saveVaultMember(vaultId:string,accountId:string,displayName:string,id?:string,isActive=true) {
  await db.transaction("rw",tables,async()=>{
    await owned(vaultId,accountId)
    const previous = id ? await db.vaultMembers.get(id) : undefined
    if (id && (!previous || previous.vaultId !== vaultId)) throw new Error("Member not found.")
    if (previous?.isCreator && !isActive) throw new Error("The goal creator must stay active.")
    const now = new Date().toISOString()
    const member:VaultMember = vaultMemberSchema.parse({...previous,id:id??crypto.randomUUID(),vaultId,displayName,isCreator:previous?.isCreator??false,isActive,createdAt:previous?.createdAt??now,updatedAt:now})
    await db.vaultMembers.put(member)
  })
}
export async function saveVaultEntry(vaultId:string,accountId:string,input:Pick<VaultEntry,"type"|"title"|"memberId"|"amountPaise"|"transactionDateTime"|"notes">,id?:string) {
  return db.transaction("rw",tables,async()=>{
    const vault = await owned(vaultId,accountId)
    const entries = await db.vaultEntries.where("vaultId").equals(vaultId).toArray()
    const members = await db.vaultMembers.where("vaultId").equals(vaultId).toArray()
    const previous = id ? entries.find(e=>e.id===id) : undefined
    if (id && !previous) throw new Error("Entry not found.")
    const member = members.find(m=>m.id===input.memberId)
    if (!member || (!member.isActive && previous?.memberId !== member.id)) throw new Error("Choose an active member.")
    const now = new Date().toISOString()
    const entry = vaultEntrySchema.parse({...input,id:id??crypto.randomUUID(),vaultId,createdAt:previous?.createdAt??now,updatedAt:now})
    const before = vaultTotals(entries).balance
    const after = validateVaultLedger(vault,members,[...entries.filter(e=>e.id!==id),entry]).balance
    await db.vaultEntries.put(entry)
    await db.vaults.update(vaultId,{updatedAt:now})
    return {reachedGoal:before<vault.targetPaise && after>=vault.targetPaise}
  })
}
export async function deleteVaultEntry(vaultId:string,accountId:string,id:string) {
  return db.transaction("rw",tables,async()=>{
    const vault = await owned(vaultId,accountId)
    const entries = await db.vaultEntries.where("vaultId").equals(vaultId).toArray()
    if (!entries.some(e=>e.id===id)) throw new Error("Entry not found.")
    const before = vaultTotals(entries).balance
    const after = vaultTotals(entries.filter(e=>e.id!==id)).balance
    await db.vaultEntries.delete(id)
    await db.vaults.update(vaultId,{updatedAt:new Date().toISOString()})
    return {reachedGoal:before<vault.targetPaise && after>=vault.targetPaise}
  })
}
