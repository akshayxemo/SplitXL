import { beforeEach, expect, it, vi } from "vitest"
import { db } from "../db"
import { setCloudActor } from "./context"
import { refreshConnections } from "./social"
const request=vi.hoisted(()=>vi.fn())
vi.mock("./transport",()=>({cloudRequest:request}))
beforeEach(async()=>{setCloudActor(null);await db.delete();await db.open();setCloudActor({accountId:"a",uid:"owner"});request.mockReset()})
it("creates a selectable accepted contact on the sender, without duplicating it on refresh",async()=>{
  request.mockResolvedValue([{id:"owner:peer",peerUid:"peer",publicId:"SXL-012345ABCDEF",displayName:"Sam",status:"accepted"}])
  await refreshConnections()
  const first=await db.friends.toArray()
  expect(first).toHaveLength(1)
  expect(first[0].linkedRemoteUid).toBe("peer")
  await refreshConnections()
  expect(await db.friends.toArray()).toEqual(first)
})
it("preserves linked contact identity and notes and disconnects without removing history",async()=>{
  const now=new Date().toISOString()
  await db.friends.put({id:"existing",ownerAccountId:"a",displayName:"My Sam",publicId:"SXL-012345ABCDEF",notes:"Keep notes",isArchived:false,createdAt:now,updatedAt:now})
  request.mockResolvedValue([{id:"owner:peer",peerUid:"peer",publicId:"SXL-012345ABCDEF",displayName:"Sam",status:"accepted"}])
  await refreshConnections()
  expect(await db.friends.count()).toBe(1)
  expect(await db.friends.get("existing")).toMatchObject({displayName:"My Sam",notes:"Keep notes",linkedRemoteUid:"peer"})
  request.mockResolvedValue([])
  await refreshConnections()
  expect((await db.friends.get("existing"))?.linkedRemoteUid).toBeUndefined()
  expect((await db.friends.get("existing"))?.notes).toBe("Keep notes")
})
it("serializes simultaneous acceptance refreshes without creating duplicate contacts",async()=>{
  request.mockResolvedValue([{id:"owner:peer",peerUid:"peer",publicId:"SXL-012345ABCDEF",displayName:"Sam",status:"accepted"}])
  await Promise.all([refreshConnections(),refreshConnections()])
  expect(await db.friends.count()).toBe(1)
})
