import { beforeEach, expect, it } from "vitest"
import { db } from "../db"
import { pruneRecoveryCopies, RECOVERY_COPY_MAX_AGE_MS } from "./recovery-retention"
import { createMigrationBackup, restoreMigrationBackup } from "./migration"
const now=Date.parse("2026-12-16T12:00:00.000Z")
beforeEach(async()=>{await db.delete();await db.open()})
it("keeps five recent copies per account and removes copies at least five days old",async()=>{
  const rows=Array.from({length:8},(_,i)=>({id:`copy-${i}`,accountId:"a",createdAt:new Date(now-i*1000).toISOString(),payload:{spaces:[]}}))
  await db.migrationBackups.bulkPut([...rows,{id:"expired",accountId:"a",createdAt:new Date(now-RECOVERY_COPY_MAX_AGE_MS).toISOString(),payload:{}},{id:"other",accountId:"b",createdAt:"2020-01-01T00:00:00.000Z",payload:{}}])
  await db.accounts.put({id:"a",displayName:"Alex",createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString()})
  await pruneRecoveryCopies("a",now)
  expect((await db.migrationBackups.where("accountId").equals("a").toArray()).map(c=>c.id).sort()).toEqual(rows.slice(0,5).map(c=>c.id).sort())
  expect(await db.migrationBackups.get("other")).toBeDefined()
  expect(await db.accounts.get("a")).toBeDefined()
  await pruneRecoveryCopies("a",now+RECOVERY_COPY_MAX_AGE_MS)
  expect(await db.migrationBackups.where("accountId").equals("a").count()).toBe(0)
})
it("prunes existing copies in the same transaction as creating a new safety copy",async()=>{
  const time=new Date().toISOString()
  await db.accounts.put({id:"a",displayName:"Alex",createdAt:time,updatedAt:time})
  await db.migrationBackups.bulkPut(Array.from({length:8},(_,i)=>({id:`old-${i}`,accountId:"a",createdAt:new Date(Date.now()-1000-i).toISOString(),payload:{spaces:[]}})))
  const id=await createMigrationBackup("a")
  expect(await db.migrationBackups.count()).toBe(5)
  expect(await db.migrationBackups.get(id)).toBeDefined()
})
it("does not restore an expired recovery copy",async()=>{
  await db.migrationBackups.put({id:"expired",accountId:"a",createdAt:"2020-01-01T00:00:00.000Z",payload:{spaces:[{records:[{table:"accounts",data:{id:"a",displayName:"Old"}}]}]}})
  await expect(restoreMigrationBackup("expired")).rejects.toThrow("not found")
  expect(await db.accounts.count()).toBe(0)
})
