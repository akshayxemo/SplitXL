import { db } from "../db"
import { suppressTransactionSync } from "./middleware"
import type { CloudRecord, SyncSpace } from "./protocol"
const sameRoot=(a:CloudRecord,b:CloudRecord)=>[...new Set([...Object.keys(a),...Object.keys(b)])].every(key=>key==="updatedAt"||JSON.stringify(a[key])===JSON.stringify(b[key]))
/** Repair only redundant recency writes and unused, never-uploaded duplicate member slots.
 * Financial entries and any member referenced by history are never rewritten here. */
export async function repairBenignQueuedChanges(space:SyncSpace){
  if(space.role!=="owner"||!space.enabled)return
  await db.transaction("rw",db.tables,async()=>{
    suppressTransactionSync()
    const metadata=await db.syncRecords.where("spaceId").equals(space.id).toArray()
    const operations=await db.syncOutbox.where("spaceId").equals(space.id).toArray()
    const duplicates=new Set<string>()
    if(space.kind!=="personal"){
      const table=space.kind==="group"?"groupMembers":"vaultMembers"
      const parent=space.kind==="group"?"groupId":"vaultId"
      const members=await db.table<CloudRecord>(table).where(parent).equals(space.entityId).toArray()
      const history=space.kind==="group"?await db.transactions.where("groupId").equals(space.entityId).toArray():await db.vaultEntries.where("vaultId").equals(space.entityId).toArray()
      for(const member of members){
        if(!member.linkedRemoteUid||metadata.some(m=>m.table===table&&m.recordId===member.id&&m.version>0))continue
        const canonical=metadata.find(m=>m.table===table&&m.recordId!==member.id&&!m.deleted&&m.serverData?.linkedRemoteUid===member.linkedRemoteUid)
        const queued=operations.some(op=>op.changes.some(c=>c.table===table&&c.id===member.id&&c.baseVersion===0))
        if(canonical&&queued&&!history.some(entry=>JSON.stringify(entry).includes(JSON.stringify(member.id)))){
          duplicates.add(member.id)
          await db.table(table).delete(member.id)
        }
      }
    }
    for(const op of operations){
      if(op.status==="pending"&&(op.attempts??0)>0)continue // An unacknowledged operation must retain its idempotency fingerprint.
      const removed=new Set<string>()
      const changes=op.changes.filter(change=>{
        const root=metadata.find(m=>m.table===change.table&&m.recordId===change.id)?.serverData
        const drop=duplicates.has(change.id)||(["groups","vaults"].includes(change.table)&&change.data&&root&&sameRoot(change.data as CloudRecord,root))
        if(drop)removed.add(change.id)
        return !drop
      })
      if(changes.length===op.changes.length)continue
      await db.syncOutbox.delete(op.id)
      if(changes.length){
        const recoverable=!!(op.conflict&&removed.has(op.conflict.id))||!!(duplicates.size&&op.error?.includes("already linked"))
        await db.syncOutbox.put({...op,id:crypto.randomUUID(),changes,...(recoverable?{status:"pending" as const,error:undefined,conflict:undefined,retryAt:undefined,attempts:0}:{})})
      }
    }
  })
}
