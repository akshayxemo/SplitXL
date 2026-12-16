import { beforeEach, expect, it } from "vitest"
import { db } from "../db"
import { setCloudActor } from "./context"
import { repairBenignQueuedChanges } from "./repair-queue"
import { addGroupMemberFromFriend } from "@/features/groups/groups.db"
import type { SyncSpace } from "./protocol"
const now="2026-12-16T00:00:00.000Z"
const space:SyncSpace={id:"group-g",entityId:"g",accountId:"a",uid:"owner",ownerUid:"owner",ownerAccountId:"a",kind:"group",name:"Trip",enabled:true,collaborative:true,role:"owner",revision:2,epoch:1,status:"attention"}
beforeEach(async()=>{setCloudActor(null);await db.delete();await db.open()})
it("reuses a declined person's historical member slot when invited again",async()=>{
  await db.groups.put({id:"g",name:"Trip",createdByAccountId:"a",status:"active",createdAt:now,updatedAt:now})
  await db.friends.put({id:"f",ownerAccountId:"a",displayName:"Sam",isArchived:false,linkedRemoteUid:"peer",createdAt:now,updatedAt:now})
  await db.groupMembers.put({id:"historical",groupId:"g",displayName:"Sam",isActive:false,linkedRemoteUid:"peer",linkedFriendId:"f",createdAt:now,updatedAt:now})
  expect((await addGroupMemberFromFriend({groupId:"g",friendId:"f"})).id).toBe("historical")
  expect(await db.groupMembers.count()).toBe(1)
})
it("repairs only unused unsent duplicate slots and does not rewrite financial history",async()=>{
  await db.syncSpaces.put(space)
  const member={id:"historical",groupId:"g",displayName:"Sam",isActive:false,linkedRemoteUid:"peer",createdAt:now,updatedAt:now}
  await db.groupMembers.bulkPut([member,{...member,id:"duplicate",isActive:true}])
  await db.syncRecords.put({id:"meta",spaceId:space.id,table:"groupMembers",recordId:member.id,version:2,serverData:member})
  await db.syncOutbox.put({id:"failed",spaceId:space.id,accountId:"a",uid:"owner",epoch:1,status:"attention",createdAt:now,error:"This account is already linked",changes:[{table:"groupMembers",id:"duplicate",baseVersion:0,data:{...member,id:"duplicate",isActive:true}}]})
  await repairBenignQueuedChanges(space)
  expect(await db.groupMembers.get("historical")).toEqual(member)
  expect(await db.groupMembers.get("duplicate")).toBeUndefined()
  expect(await db.syncOutbox.count()).toBe(0)
})
