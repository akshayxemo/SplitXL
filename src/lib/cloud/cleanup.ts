import { db } from "../db"
/** Detach synchronization without deleting device ledger data. Keep a disabled tombstone against stale downloads. */
export async function detachCloudMetadata(spaceId: string, cleanupPending = false) {
  await db.transaction("rw", db.syncSpaces, db.syncRecords, db.syncOutbox, db.migrationCheckpoints, async()=>{
    await db.syncSpaces.update(spaceId,{enabled:false,collaborative:false,migrationId:undefined,status:"synced",cleanupPending,error:undefined})
    await db.syncOutbox.where("spaceId").equals(spaceId).delete()
    await db.syncRecords.where("spaceId").equals(spaceId).delete()
    await db.migrationCheckpoints.where("spaceId").equals(spaceId).delete()
  })
}
/** Repair older disabled spaces whose upload metadata was left behind. */
export async function pruneDetachedSyncMetadata(accountId: string) {
  const spaces=await db.syncSpaces.where("accountId").equals(accountId).filter(s=>!s.enabled&&!s.cleanupPending).toArray()
  for(const space of spaces)await detachCloudMetadata(space.id)
}
