import { beforeEach, expect, it } from "vitest"
import { db } from "../db"
import { captureOfflineReleaseEdits } from "./offline-resume"
import { setCloudActor } from "./context"
const now="2026-12-16T00:00:00.000Z"
beforeEach(async()=>{setCloudActor(null);await db.delete();await db.open()})
it("queues offline-release edits before downloads, preserving paise, IDs, and existing pending work",async()=>{
  await db.accounts.put({id:"a",displayName:"Alex",createdAt:now,updatedAt:now})
  await db.syncSpaces.put({id:"personal-a",accountId:"a",uid:"owner",ownerUid:"owner",ownerAccountId:"a",entityId:"a",kind:"personal",name:"Personal",enabled:true,collaborative:false,role:"owner",revision:1,epoch:1,status:"synced",offlineReleasePaused:true})
  const original={id:"e",ownerAccountId:"a",title:"Lunch",categoryId:"",amountPaise:1234,date:"2026-12-16",transactionDateTime:now,createdAt:now,updatedAt:now}
  await db.syncRecords.put({id:"meta",spaceId:"personal-a",table:"personalExpenses",recordId:"e",version:2,serverData:original})
  await db.personalExpenses.put({...original,amountPaise:5678})
  await db.personalExpenses.put({...original,id:"new",amountPaise:101})
  await captureOfflineReleaseEdits("a","owner")
  const changes=(await db.syncOutbox.toArray()).flatMap(op=>op.changes)
  expect(changes.find(c=>c.id==="e")).toMatchObject({baseVersion:2,data:{amountPaise:5678}})
  expect(changes.find(c=>c.id==="new")).toMatchObject({baseVersion:0,data:{amountPaise:101}})
  expect((await db.syncSpaces.get("personal-a"))?.offlineReleasePaused).toBe(false)
  const count=await db.syncOutbox.count()
  await captureOfflineReleaseEdits("a","owner")
  expect(await db.syncOutbox.count()).toBe(count)
})
