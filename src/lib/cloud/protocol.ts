import { z } from "zod"

export const NOTIFICATION_LIMIT = 15
export const CLOUD_BYTES = 5_000_000
export const LOCAL_CLOUD_TABLES = [
  "accountBindings",
  "syncSpaces",
  "syncRecords",
  "syncOutbox",
  "migrationCheckpoints",
  "migrationBackups",
  "friendConnections",
  "splitInvitations"
] as const
export const PROTOCOL_VERSION = 1
export const CLOUD_TABLES = [
  "accounts",
  "friends",
  "categories",
  "personalExpenses",
  "groups",
  "groupMembers",
  "transactions",
  "vaults",
  "vaultMembers",
  "vaultEntries"
] as const
export type CloudTable = (typeof CLOUD_TABLES)[number]
export type CloudRecord = { id: string; [key: string]: unknown }
export type SpaceKind = "personal" | "group" | "savings"
export type SyncStatus = "synced" | "pending" | "syncing" | "attention" | "full"
export interface AccountBinding {
  id: string
  accountId: string
  uid: string
  publicId: string
  email: string
  displayName: string
  discoverable: boolean
  notifications?: CloudNotification[]
  syncWarning?: string
  updatedAt: string
}
export interface SyncSpace {
  offlineReleasePaused?: boolean
  generation?: string
  cleanupPending?: boolean
  id: string
  accountId: string
  uid: string
  ownerUid: string
  ownerAccountId: string
  kind: SpaceKind
  entityId: string
  name: string
  enabled: boolean
  collaborative: boolean
  role: "owner" | "participant"
  revision: number
  epoch: number
  status: SyncStatus
  lastSyncedAt?: string
  error?: string
  migrationId?: string
}
export interface SyncRecord {
  id: string
  spaceId: string
  table: CloudTable
  recordId: string
  version: number
  serverData?: CloudRecord
  deleted?: boolean
}
export const changeSchema = z.object({
  table: z.enum(CLOUD_TABLES),
  id: z.string().min(1).max(150),
  baseVersion: z.number().int().nonnegative(),
  data: z.record(z.string(), z.unknown()).nullable()
})
export type CloudChange = z.infer<typeof changeSchema>
export const operationSchema = z.object({
  id: z.string().min(1).max(180),
  spaceId: z.string().min(1).max(150),
  epoch: z.number().int().nonnegative(),
  changes: z.array(changeSchema).min(1).max(100),
  generation: z.string().uuid().optional(),
  bootstrap: z.boolean().optional()
})
export type CloudOperation = z.infer<typeof operationSchema>
export interface OutboxOperation extends CloudOperation {
  accountId: string
  uid: string
  createdAt: string
  sequence?: number
  attempts?: number
  retryAt?: number
  status: "pending" | "attention" | "full"
  error?: string
  conflict?: { table: CloudTable; id: string; version: number; data: CloudRecord | null }
}
export interface MigrationCheckpoint {
  id: string
  accountId: string
  uid: string
  spaceId: string
  snapshot: CloudChange[]
  next: number
  complete: boolean
  createdAt: string
}
export interface MigrationBackup {
  id: string
  accountId: string
  createdAt: string
  payload: unknown
}
export interface RemoteProfile {
  publicId: string
  displayName: string
}
export interface FriendConnection {
  id: string
  accountId: string
  uid: string
  peerUid: string
  publicId: string
  displayName: string
  status: "incoming" | "outgoing" | "accepted"
  friendId?: string
  updatedAt?: string
}
export interface CloudNotification {
  referenceId?: string
  spaceId?: string
  kind?: "friend-request" | "invitation" | "update"
  id: string
  message: string
  createdAt: string
  read?: boolean
}
export interface SplitInvitation {
  createdAt?: string
  kind?: "group" | "savings"
  accountId?: string
  uid?: string
  id: string
  spaceId: string
  name: string
  from: string
  toUid: string
  status: "pending" | "accepted" | "declined"
}
export interface StoredRecord {
  id: string
  table: CloudTable
  recordId: string
  version: number
  revision: number
  data: CloudRecord | null
  changedAt: number
}
export interface CloudHead {
  generation?: string
  id: string
  ownerUid: string
  ownerAccountId: string
  kind: SpaceKind
  entityId: string
  name: string
  revision: number
  epoch: number
  minRevision: number
  ready: boolean
  deleted?: boolean
  collaborative: boolean
  readers: string[]
  memberUids: Record<string, string>
  members: Record<string, CloudRecord>
  balances: Record<string, number>
  reviewCount: number
  settlementPaymentsRecorded?: boolean
  bytes: number
  entries: number
  updatedAt: string
}
export interface Usage {
  bytes: number
  entries: number
  byteLimit: number
  /** null means no entry-count limit; old stored usage may still contain a legacy number. */
  entryLimit: number | null
}
export interface PullResult {
  head: CloudHead
  records: StoredRecord[]
  cursor: number
  more: boolean
  after?: string
  reset: boolean
}
export class CloudError extends Error {
  code: string
  details?: unknown
  constructor(code: string, message: string, details?: unknown) {
    super(message)
    this.name = "CloudError"
    this.code = code
    this.details = details
  }
}
export const recordKey = (table: string, id: string) => `${table}:${id}`
export const cleanRecord = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
export function dataBytes(data: unknown): number {
  return new TextEncoder().encode(JSON.stringify(data)).length
}
export const financialTable = (table: CloudTable) =>
  ["personalExpenses", "transactions", "vaultEntries"].includes(table)
export function profileLink(publicId: string, origin: string) {
  return `${origin}/connect/${encodeURIComponent(publicId)}`
}
export function parseProfileCode(value: string, _origin: string): string {
  void _origin // Kept for compatibility with existing callers; IDs are portable between deployments.
  const trimmed = value.trim()
  if (/^SXL-[A-Z0-9]{12}$/.test(trimmed)) return trimmed
  try {
    const url = new URL(trimmed)
    const match = /^\/connect\/(SXL-[A-Z0-9]{12})$/.exec(url.pathname)
    // Extract only the public ID. Never navigate to or fetch the QR's host.
    // Profile confirmation and server lookup in the active Firebase project still gate requests.
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password && match && !url.search && !url.hash) return match[1]
  } catch {
    /* Fall through to the validation message. */
  }
  throw new Error("Use a SplitXL profile QR or an account ID such as SXL-XXXXXXXXXXXX.")
}
