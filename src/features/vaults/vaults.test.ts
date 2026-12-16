import { beforeEach, expect, it } from "vitest"
import Dexie from "dexie"
import { db, type VaultEntry } from "@/lib/db"
import { createVault, saveVaultEntry, saveVaultMember, deleteVaultEntry, setVaultArchived, updateVault, deleteVault } from "./vaults.db"
import { memberTotals, monthlyTotals, vaultTotals } from "./vault-ledger"
import { exportAllData, importAllData, importPrivateWorkspace, parseImportFile } from "@/lib/export-import"
import { createDatabaseSnapshot, validateDatabaseIntegrity } from "@/lib/db-integrity"
import { deleteAccountData } from "@/features/accounts/accounts.db"
import { buildVaultCsv } from "./vault-csv"
const now="2026-12-01T00:00:00.000Z"
let id:string,memberId:string
beforeEach(async()=>{
  await db.delete();await db.open()
  await db.accounts.add({id:"a",displayName:"Alex",createdAt:now,updatedAt:now})
  id=await createVault("a","Alex",{name:"Car",targetPaise:10000})
  memberId=(await db.vaultMembers.where("vaultId").equals(id).first())!.id
})
const input=(amountPaise:number,type:VaultEntry["type"]="deposit",date=now)=>({title:"Savings",memberId,amountPaise,type,transactionDateTime:date})
it("tracks solo and shared contributions, uneven paise, spending and target crossings independently",async()=>{
  expect((await saveVaultEntry(id,"a",input(10001))).reachedGoal).toBe(true)
  expect((await saveVaultEntry(id,"a",input(500))).reachedGoal).toBe(false)
  await saveVaultMember(id,"a","Sam")
  const sam=(await db.vaultMembers.where("vaultId").equals(id).toArray()).find(m=>!m.isCreator)!
  await saveVaultEntry(id,"a",{...input(101),memberId:sam.id})
  await saveVaultEntry(id,"a",input(2000,"spend","2026-12-02T00:00:00.000Z"))
  const entries=await db.vaultEntries.toArray()
  expect(vaultTotals(entries)).toEqual({added:10602,spent:2000,balance:8602})
  await saveVaultMember(id,"a","Sam",sam.id,false)
  const totals=memberTotals(await db.vaultMembers.toArray(),entries)
  expect(totals.find(m=>m.id===sam.id)?.added).toBe(101)
  expect(totals.find(m=>m.id===memberId)?.spent).toBe(2000)
  await expect(saveVaultEntry(id,"a",{...input(1),memberId:sam.id})).rejects.toThrow("active member")
  expect(await db.transactions.count()).toBe(0);expect(await db.personalExpenses.count()).toBe(0)
})
it("blocks overdrafts, backdating, dependent deposit edits and deletes atomically",async()=>{
  await saveVaultEntry(id,"a",input(1000))
  const deposit=(await db.vaultEntries.toArray())[0]
  await saveVaultEntry(id,"a",input(800,"spend","2026-12-03T00:00:00.000Z"))
  await expect(saveVaultEntry(id,"a",input(300,"spend","2026-12-04T00:00:00.000Z"))).rejects.toThrow("available savings")
  await expect(saveVaultEntry(id,"a",input(1,"spend","2026-11-01T00:00:00.000Z"))).rejects.toThrow("available savings")
  await expect(saveVaultEntry(id,"a",input(700),deposit.id)).rejects.toThrow("available savings")
  await expect(deleteVaultEntry(id,"a",deposit.id)).rejects.toThrow("available savings")
  expect(await db.vaultEntries.count()).toBe(2)
  expect((await db.vaultEntries.get(deposit.id))?.amountPaise).toBe(1000)
})
it("serializes simultaneous spends so only one can use the remaining balance",async()=>{
  await saveVaultEntry(id,"a",input(1000))
  const results=await Promise.allSettled([saveVaultEntry(id,"a",input(700,"spend","2026-12-02T00:00:00.000Z")),saveVaultEntry(id,"a",input(700,"spend","2026-12-02T00:00:00.000Z"))])
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1)
  expect(vaultTotals(await db.vaultEntries.toArray()).balance).toBe(300)
})
it("validates amounts, identities, creator rules and archive guards in helpers",async()=>{
  for(const amount of [0,-1,1.1,NaN,Number.MAX_SAFE_INTEGER+1]) await expect(saveVaultEntry(id,"a",input(amount))).rejects.toThrow()
  await expect(saveVaultMember(id,"a","Alex",memberId,false)).rejects.toThrow("creator")
  await expect(saveVaultEntry(id,"wrong",input(100))).rejects.toThrow("not found")
  await expect(saveVaultEntry(id,"a",{...input(100),memberId:"missing"})).rejects.toThrow("active member")
  await setVaultArchived(id,"a",true)
  await expect(saveVaultEntry(id,"a",input(100))).rejects.toThrow("Restore")
  await expect(saveVaultMember(id,"a","New")).rejects.toThrow("Restore")
  await expect(updateVault(id,"a",{name:"X",targetPaise:100})).rejects.toThrow("Restore")
  await setVaultArchived(id,"a",false)
  await saveVaultEntry(id,"a",input(100))
  await deleteVault(id,"a")
  expect(await db.vaultMembers.count()).toBe(0);expect(await db.vaultEntries.count()).toBe(0)
})
it("handles corrections and deletion reaching a goal without rewriting member histories",async()=>{
  await saveVaultEntry(id,"a",input(9999))
  const e=(await db.vaultEntries.toArray())[0]
  expect((await saveVaultEntry(id,"a",input(10001),e.id)).reachedGoal).toBe(true)
  await saveVaultEntry(id,"a",input(2,"spend","2026-12-02T00:00:00.000Z"))
  const spend=(await db.vaultEntries.toArray()).find(e=>e.type==="spend")!
  expect((await deleteVaultEntry(id,"a",spend.id)).reachedGoal).toBe(true)
})
it("round-trips vault backups, remaps merge collisions and rolls back invalid imports",async()=>{
  await saveVaultEntry(id,"a",input(100))
  const payload=parseImportFile(JSON.stringify(await exportAllData()))
  expect(payload.exportVersion).toBe(5)
  await importAllData(payload,{mode:"replace"})
  expect(vaultTotals(await db.vaultEntries.toArray()).balance).toBe(100)
  await importAllData(payload,{mode:"merge",newUser:{accountId:"a",deviceId:"d",displayName:"Alex"}})
  expect(await db.vaults.count()).toBe(2)
  expect(await db.vaultMembers.count()).toBe(2)
  expect(await db.vaultEntries.count()).toBe(2)
  expect((await validateDatabaseIntegrity()).valid).toBe(true)
  const snapshot=await createDatabaseSnapshot()
  const broken=structuredClone(payload)
  broken.data.vaultEntries![0].memberId="missing"
  await expect(importAllData(broken,{mode:"replace"})).rejects.toThrow("missing member")
  expect(await createDatabaseSnapshot()).toEqual(snapshot)
  const negative=structuredClone(payload);negative.data.vaultEntries![0].type="spend"
  await expect(importAllData(negative,{mode:"merge",newUser:{accountId:"a",deviceId:"d",displayName:"Alex"}})).rejects.toThrow("available savings")
  expect(await createDatabaseSnapshot()).toEqual(snapshot)
  const duplicate=structuredClone(payload);duplicate.data.vaults!.push(duplicate.data.vaults![0])
  expect(()=>parseImportFile(JSON.stringify(duplicate))).toThrow("Duplicate")
})
it("imports old backups without vaults and deletes owned vault data with the account",async()=>{
  const old=await exportAllData();old.exportVersion=3;old.schemaVersion=6
  delete old.data.vaults;delete old.data.vaultMembers;delete old.data.vaultEntries
  await importAllData(parseImportFile(JSON.stringify(old)),{mode:"merge",newUser:{accountId:"a",deviceId:"d",displayName:"Alex"}})
  expect(await db.vaults.count()).toBe(1)
  await deleteAccountData("a")
  expect(await db.vaults.count()).toBe(0);expect(await db.vaultMembers.count()).toBe(0);expect(await db.vaultEntries.count()).toBe(0)
})
it("exports safe chronological CSV without internal identifiers and builds six-month trends",async()=>{
  await saveVaultEntry(id,"a",{...input(10001),title:'=SUM(1,2)',notes:'Line one\n"Line two"'})
  await saveVaultEntry(id,"a",input(1,"spend","2026-12-02T00:00:00.000Z"))
  const vault=(await db.vaults.get(id))!,entries=await db.vaultEntries.toArray()
  const csv=buildVaultCsv(vault,await db.vaultMembers.toArray(),entries,new Date(2026,11,8,14,30,0))
  expect(csv.filename).toBe("SplitXL-savings-goal-Car-2026-12-08-143000.csv")
  expect(csv.text).toContain("'=SUM(1,2)");expect(csv.text).toContain('100.01');expect(csv.text).toContain('100.00');expect(csv.text).not.toContain(id);expect(csv.text).not.toContain(memberId)
  const trend=monthlyTotals(entries,new Date(2026,11,8))
  expect(trend).toHaveLength(6);expect(trend[5]).toMatchObject({added:10001,spent:1})
})
it("upgrades an existing version-six database without changing its records",async()=>{
  await db.close()
  await Dexie.delete("splitxl_db")
  const legacy=new Dexie("splitxl_db")
  // Copy the shipped v6 schema to model an actual existing installation.
  const schema:Record<string,string>={}
  for(const table of db.tables.filter(t=>!t.name.startsWith("vault"))) {
    const s=table.schema
    schema[table.name]=[s.primKey.src,...s.indexes.map(i=>i.src)].join(",")
  }
  legacy.version(6).stores(schema)
  await legacy.open()
  await legacy.table("accounts").add({id:"existing",displayName:"Existing",createdAt:now,updatedAt:now})
  legacy.close();await db.open()
  expect((await db.accounts.get("existing"))?.displayName).toBe("Existing")
  expect(await db.vaults.count()).toBe(0);expect(db.verno).toBe(8)
})

it("preserves tied entry order when merge collisions require new IDs",async()=>{
  await db.vaultEntries.bulkAdd([
    {...input(100),id:"a-deposit",vaultId:id,createdAt:now,updatedAt:now},
    {...input(20,"spend"),id:"b-spend",vaultId:id,createdAt:now,updatedAt:now},
  ])
  const backup=parseImportFile(JSON.stringify(await exportAllData()))
  await importAllData(backup,{mode:"merge",newUser:{accountId:"a",deviceId:"d",displayName:"Alex"}})
  expect(await db.vaults.count()).toBe(2)
  for(const v of await db.vaults.toArray()) expect(vaultTotals(await db.vaultEntries.where("vaultId").equals(v.id).toArray()).balance).toBe(80)
})

it("queues only a participant's own savings entry and rejects edits when collaboration stops",async()=>{
  const {setCloudActor}=await import("@/lib/cloud/context")
  await saveVaultEntry(id,"a",input(10000))
  await db.syncSpaces.put({id:`savings-${id}`,entityId:id,kind:"savings",accountId:"b",uid:"sam",ownerUid:"owner",ownerAccountId:"a",name:"Car",enabled:true,collaborative:true,role:"participant",revision:1,epoch:1,status:"synced"})
  setCloudActor({accountId:"b",uid:"sam"})
  try {
    await saveVaultEntry(id,"b",input(123,"spend","2026-12-02T00:00:00.000Z"))
    const own=(await db.vaultEntries.toArray()).find(e=>e.createdByUid==="sam")!
    const queue=await db.syncOutbox.toArray()
    expect(queue).toHaveLength(1)
    expect(queue[0].changes.map(c=>c.table)).toEqual(["vaultEntries"])
    await saveVaultEntry(id,"b",{...input(100,"spend","2026-12-02T00:00:00.000Z")},own.id)
    const ownerEntry=(await db.vaultEntries.toArray()).find(e=>e.id!==own.id)!
    await expect(deleteVaultEntry(id,"b",ownerEntry.id)).rejects.toThrow("author")
    await expect(saveVaultMember(id,"b","Intruder")).rejects.toThrow("not found")
    await db.syncSpaces.update(`savings-${id}`,{collaborative:false})
    await expect(saveVaultEntry(id,"b",input(1))).rejects.toThrow("collaboration")
  } finally {setCloudActor(null)}
})

it("preserves savings backup history while stripping cloud authority from imported offline copies",async()=>{
  await db.vaultMembers.update(memberId,{linkedRemoteUid:"owner"})
  await saveVaultEntry(id,"a",input(40401))
  const entry=(await db.vaultEntries.toArray())[0]
  await db.vaultEntries.update(entry.id,{createdByUid:"owner",updatedByUid:"owner"})
  const backup=parseImportFile(JSON.stringify(await exportAllData(await db.accounts.get("a"))))
  expect(backup.data.vaultMembers?.[0].linkedRemoteUid).toBe("owner")
  const imported=await importPrivateWorkspace(backup)
  const goal=(await db.vaults.where("ownerAccountId").equals(imported.accountId).toArray())[0]
  const members=await db.vaultMembers.where("vaultId").equals(goal.id).toArray()
  const entries=await db.vaultEntries.where("vaultId").equals(goal.id).toArray()
  expect(members.every(m=>!m.linkedRemoteUid&&!m.linkedFriendId)).toBe(true)
  expect(entries.every(e=>!e.createdByUid&&!e.updatedByUid)).toBe(true)
  expect(vaultTotals(entries).balance).toBe(40401)
})
