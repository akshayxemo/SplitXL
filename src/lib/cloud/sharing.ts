import { repairBenignQueuedChanges } from "./repair-queue"
import { db } from "../db"
import { getCloudActor } from "./context"
import { beginMigration, migrationChoices, resumeMigration } from "./migration"
import { synchronize } from "./sync"
import { cloudRequest } from "./transport"
import type { CloudHead } from "./protocol"

/** Adding a connected person explicitly opts this space into sharing; acceptance still gates access. */
export async function prepareSharedSpace(kind: "group" | "savings", entityId: string) {
  const actor = getCloudActor()
  if (!actor || !navigator.onLine) throw new Error("Connect your verified account and go online to invite a registered friend. Name-only members still work offline.")
  let space = await db.syncSpaces.where("entityId").equals(entityId).filter(s => s.accountId === actor.accountId && s.uid === actor.uid && s.enabled).first()
  if (!space) {
    const choice = (await migrationChoices(actor.accountId)).find(c => c.kind === kind && c.entityId === entityId)
    if (!choice) throw new Error("Only the owner can share this space.")
    await beginMigration(actor.accountId, [choice])
    space = await db.syncSpaces.get(choice.id)
  }
  if (!space || space.role !== "owner") throw new Error("Only the owner can invite members.")
  await repairBenignQueuedChanges(space)
  if(space.migrationId)await resumeMigration(space.migrationId)
  await synchronize()
  space=(await db.syncSpaces.get(space.id))!
  const pending = await db.syncOutbox.where("spaceId").equals(space.id).count()
  if (pending || space.migrationId) throw new Error("Finish or resolve this space’s pending upload in Account & Sync, then retry the invitation.")
  if (!space.collaborative) {
    const head = await cloudRequest<CloudHead>("spaces.collaborate", { spaceId: space.id, enabled: true })
    await db.syncSpaces.update(space.id, { collaborative: head.collaborative })
  }
  return space.id
}
export async function inviteConnectedMember(kind: "group" | "savings", entityId: string, memberId: string, publicId: string) {
  const spaceId = await prepareSharedSpace(kind, entityId)
  await cloudRequest("spaces.invite", { spaceId, memberId, publicId })
  await synchronize()
}
