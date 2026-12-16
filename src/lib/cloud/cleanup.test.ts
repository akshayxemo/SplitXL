import { beforeEach, expect, it, vi } from "vitest"
import { db } from "../db"
import { setCloudActor } from "./context"
import { detachCloudMetadata, pruneDetachedSyncMetadata } from "./cleanup"
import { removeCloudSpace, applyRemoteRecords } from "./sync"
import { resumeMigration } from "./migration"
import type { SyncSpace, CloudHead } from "./protocol"
const request=vi.hoisted(()=>vi.fn())
vi.mock("./transport",()=>({cloudRequest:request}))
const now="2026-12-16T00:00:00.000Z"
const space:SyncSpace={id:"group-g",accountId:"a",uid:"owner",ownerUid:"owner",ownerAccountId:"a",kind:"group",entityId:"g",name:"Trip",enabled:true,collaborative:false,role:"owner",revision:1,epoch:1,status:"pending",migrationId:"upload"}
const head:CloudHead={id:space.id,ownerUid:"owner",ownerAccountId:"a",kind:"group",entityId:"g",name:"Trip",revision:2,epoch:1,minRevision:0,ready:true,collaborative:false,readers:["owner"],members:{},memberUids:{},balances:{},reviewCount:0,bytes:0,entries:0,updatedAt:now}
beforeEach(async()=>{
  setCloudActor(null);await db.delete();await db.open();request.mockReset()
  await db.groups.put({id:"g",name:"Device history",createdByAccountId:"a",status:"active",createdAt:now,updatedAt:now})
  await db.syncSpaces.put(space)
  await db.migrationCheckpoints.put({id:"upload",spaceId:space.id,accountId:"a",uid:"owner",snapshot:[{table:"groups",id:"g",baseVersion:0,data:{id:"g",name:"Old cloud title"}}],next:0,complete:false,createdAt:now})
  await db.syncOutbox.put({id:"draft",spaceId:space.id,accountId:"a",uid:"owner",epoch:1,createdAt:now,status:"pending",changes:[{table:"groups",id:"g",baseVersion:1,data:{id:"g"}}]})
  await db.syncRecords.put({id:"meta",spaceId:space.id,table:"groups",recordId:"g",version:1})
  setCloudActor({accountId:"a",uid:"owner"})
})
it("detaches uploads after server removal even if physical cleanup fails, and retries without losing device records",async()=>{
  request.mockImplementation(async(action:string)=>{if(action==="storage.purge")throw new Error("Temporary network failure");return {}})
  await expect(removeCloudSpace(space)).rejects.toThrow("Cloud copy removed")
  expect(await db.syncSpaces.get(space.id)).toMatchObject({enabled:false,cleanupPending:true})
  expect((await db.syncSpaces.get(space.id))?.migrationId).toBeUndefined()
  expect(await db.syncOutbox.count()).toBe(0)
  expect(await db.syncRecords.count()).toBe(0)
  expect(await db.migrationCheckpoints.count()).toBe(0)
  await applyRemoteRecords(space,[{id:"groups:g",table:"groups",recordId:"g",version:2,revision:2,changedAt:Date.now(),data:{id:"g",name:"Stale cloud title"}}],head,false)
  expect((await db.groups.get("g"))?.name).toBe("Device history")
  request.mockResolvedValue({more:false})
  await removeCloudSpace((await db.syncSpaces.get(space.id))!)
  expect(await db.syncSpaces.get(space.id)).toMatchObject({enabled:false,cleanupPending:false})
  expect(await db.groups.get("g")).toBeDefined()
})
it("repairs leftover metadata for disabled spaces without deleting local domain records",async()=>{
  await db.syncSpaces.update(space.id,{enabled:false})
  await pruneDetachedSyncMetadata("a")
  expect(await db.syncOutbox.count()).toBe(0)
  expect(await db.migrationCheckpoints.count()).toBe(0)
  expect(await db.groups.get("g")).toBeDefined()
  expect(request).not.toHaveBeenCalled()
})
it("does not resurrect an upload checkpoint when its in-flight batch finishes after removal",async()=>{
  request.mockImplementation(async()=>{
    await detachCloudMetadata(space.id)
    return {head,records:[]}
  })
  await expect(resumeMigration("upload")).rejects.toThrow("cancelled")
  expect(await db.migrationCheckpoints.get("upload")).toBeUndefined()
  expect((await db.syncSpaces.get(space.id))?.enabled).toBe(false)
  expect((await db.groups.get("g"))?.name).toBe("Device history")
})
