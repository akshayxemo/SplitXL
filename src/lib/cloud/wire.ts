import type { CloudRecord, CloudTable, SyncSpace } from "./protocol"
/** Local workspace IDs are browser-specific; cloud authorization always uses the Firebase UID. */
export function wireId(space: SyncSpace, table: CloudTable, id: string) {
  return table === "accounts" && space.ownerUid === space.uid && id === space.accountId
    ? space.ownerAccountId
    : id
}
export function localId(space: SyncSpace, table: CloudTable, id: string) {
  return table === "accounts" && space.ownerUid === space.uid && id === space.ownerAccountId
    ? space.accountId
    : id
}
export function toWire(space: SyncSpace, table: CloudTable, data: CloudRecord): CloudRecord {
  const row: CloudRecord = { ...data, id: wireId(space, table, data.id) }
  if (space.ownerUid === space.uid) {
    if (row.ownerAccountId === space.accountId) row.ownerAccountId = space.ownerAccountId
    if (row.createdByAccountId === space.accountId) row.createdByAccountId = space.ownerAccountId
    if (table === "groupMembers" && row.linkedAccountId === space.accountId)
      row.linkedAccountId = space.ownerAccountId
  }
  return row
}
export function fromWire(space: SyncSpace, table: CloudTable, data: CloudRecord): CloudRecord {
  const row: CloudRecord = { ...data, id: localId(space, table, data.id) }
  if (space.ownerUid === space.uid) {
    if (row.ownerAccountId === space.ownerAccountId) row.ownerAccountId = space.accountId
    if (row.createdByAccountId === space.ownerAccountId) row.createdByAccountId = space.accountId
  }
  if (table === "groupMembers") {
    row.linkedAccountId =
      row.linkedRemoteUid === space.uid ||
      (space.ownerUid === space.uid && row.linkedAccountId === space.ownerAccountId)
        ? space.accountId
        : undefined
    if (space.role !== "owner") {
      delete row.email
      delete row.phone
      delete row.linkedFriendId
    }
  }
  if (table === "vaultMembers" && space.role !== "owner") delete row.linkedFriendId
  if (
    table === "categories" &&
    space.kind === "group" &&
    space.role !== "owner" &&
    row.scope === "personal"
  ) {
    row.scope = "group"
    row.groupId = space.entityId
    delete row.ownerAccountId
  }
  return row
}
