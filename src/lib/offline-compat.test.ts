import Dexie from "dexie"
import { expect, it } from "vitest"
import { db } from "./db"
import { initializeDatabase } from "./db-migrate"
it("opens an existing hybrid version-eight database and marks offline changes for safe future sync",async()=>{
  await db.delete()
  const stores=Object.fromEntries(db.tables.map(t=>[t.name,[t.schema.primKey.src,...t.schema.indexes.map(i=>i.src)].join(",")]))
  const hybrid=new Dexie(db.name)
  hybrid.version(8).stores(stores)
  await hybrid.open()
  const expense={id:"saved",ownerAccountId:"a",title:"Saved expense",amountPaise:5678,categoryId:"",date:"2026-12-16",createdAt:"2026-12-16",updatedAt:"2026-12-16"}
  await hybrid.table("personalExpenses").put(expense)
  await hybrid.table("syncSpaces").put({id:"personal-a",accountId:"a",enabled:true,uid:"remote",status:"synced"})
  await hybrid.table("syncOutbox").put({id:"pending",spaceId:"personal-a",changes:[{id:"saved"}]})
  hybrid.close()
  await db.open()
  await initializeDatabase()
  expect(await db.personalExpenses.get("saved")).toEqual(expense)
  expect((await db.table("syncSpaces").get("personal-a")).offlineReleasePaused).toBe(true)
  expect(await db.table("syncOutbox").get("pending")).toBeDefined()
  await db.personalExpenses.update("saved",{amountPaise:6789})
  db.close();await db.open()
  expect((await db.personalExpenses.get("saved"))?.amountPaise).toBe(6789)
})
