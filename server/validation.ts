import { z } from "zod"
import type { CloudRecord, CloudTable, CloudHead } from "../src/lib/cloud/protocol.js"
import { CloudError } from "../src/lib/cloud/protocol.js"
import {
  computeNetBalances,
  computeShares,
  validateSplitData,
  simplifyDebts
} from "../src/lib/settlement.js"
import type { Transaction, GroupMember } from "../src/lib/domain-types.js"
import { isTripRepayment } from "../src/lib/member-payments.js"

const id = z
  .string()
  .min(1)
  .max(150)
  .regex(/^[A-Za-z0-9_:.-]+$/)
const text = z.string().max(16000)
const stamp = z.string().refine((value) => Number.isFinite(Date.parse(value)), "Invalid date/time")
const paise = z.number().int().safe().nonnegative()
const common = { id, createdAt: stamp, updatedAt: stamp }
const person = {
  displayName: z.string().trim().min(1).max(100),
  email: z.string().max(320).optional(),
  phone: z.string().max(80).optional()
}
export const recordSchemas = {
  accounts: z.object({ ...common, ...person }),
  friends: z.object({
    ...common,
    ...person,
    ownerAccountId: id,
    notes: text.optional(),
    avatar: text.optional(),
    isArchived: z.boolean(),
    linkedRemoteUid: id.optional(),
    publicId: id.optional()
  }),
  categories: z.object({
    ...common,
    name: z.string().trim().min(1).max(100),
    scope: z.enum(["global", "personal", "group"]),
    ownerAccountId: id.optional(),
    groupId: id.optional(),
    emoji: z.string().max(30).optional(),
    icon: z.string().max(100).optional(),
    color: z.string().max(30).optional(),
    isArchived: z.boolean()
  }),
  personalExpenses: z.object({
    ...common,
    ownerAccountId: id,
    title: z.string().trim().min(1).max(1000),
    amountPaise: paise.positive(),
    categoryId: z.string().max(150),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    transactionDateTime: stamp,
    notes: text.optional(),
    budgetPaise: paise.optional()
  }),
  groups: z.object({
    ...common,
    name: z.string().trim().min(1).max(200),
    createdByAccountId: id,
    status: z.enum(["active", "settlement_in_progress", "settled", "archived"]),
    projectType: z.enum(["travel", "dining", "party", "other"]).optional(),
    description: text.optional(),
    budgetPaise: paise.optional(),
    settlementStartedAt: stamp.optional(),
    settledAt: stamp.optional()
  }),
  groupMembers: z.object({
    ...common,
    ...person,
    groupId: id,
    linkedFriendId: id.optional(),
    linkedAccountId: id.optional(),
    linkedRemoteUid: id.optional(),
    isActive: z.boolean()
  }),
  transactions: z.object({
    ...common,
    groupId: id,
    type: z.enum(["expense", "refund", "settlement_payment"]),
    title: z.string().trim().min(1).max(1000),
    amountPaise: paise,
    paidByMemberId: id,
    categoryId: z.string().max(150).optional(),
    splitMethod: z.enum(["equal_all", "equal_selected", "manual", "percentage"]).optional(),
    splitData: z
      .discriminatedUnion("method", [
        z.object({ method: z.literal("equal_all") }),
        z.object({ method: z.literal("equal_selected"), memberIds: z.array(id) }),
        z.object({ method: z.literal("manual"), shares: z.record(id, paise) }),
        z.object({
          method: z.literal("percentage"),
          shares: z.record(id, z.number().min(0).max(100))
        })
      ])
      .optional(),
    allocatedShares: z.record(id, paise).optional(),
    needsSplitReview: z.boolean().optional(),
    refundOfTransactionId: id.optional(),
    settlementFromMemberId: id.optional(),
    settlementToMemberId: id.optional(),
    paymentPhase: z.enum(["trip", "settlement"]).optional(),
    createdByUid: id.optional(),
    updatedByUid: id.optional(),
    notes: text.optional(),
    transactionDateTime: stamp
  }),
  vaults: z.object({
    ...common,
    ownerAccountId: id,
    name: z.string().trim().min(1).max(200),
    description: text.optional(),
    targetPaise: paise.positive(),
    isArchived: z.boolean()
  }),
  vaultMembers: z.object({
    linkedRemoteUid: id.optional(),
    linkedFriendId: id.optional(),
    ...common,
    vaultId: id,
    displayName: z.string().trim().min(1).max(100),
    isCreator: z.boolean(),
    isActive: z.boolean()
  }),
  vaultEntries: z.object({
    createdByUid: id.optional(),
    updatedByUid: id.optional(),
    ...common,
    vaultId: id,
    memberId: id,
    type: z.enum(["deposit", "spend"]),
    title: z.string().trim().min(1).max(1000),
    amountPaise: paise.positive(),
    transactionDateTime: stamp,
    notes: text.optional()
  })
}
export function validateRecord(table: CloudTable, data: CloudRecord): CloudRecord {
  const parsed = recordSchemas[table].safeParse(data)
  if (!parsed.success)
    throw new CloudError("invalid", parsed.error.issues[0]?.message ?? "Invalid record")
  return parsed.data as CloudRecord
}
export function assertRecordScope(head: CloudHead, table: CloudTable, row: CloudRecord) {
  const valid =
    head.kind === "group"
      ? table === "groups"
        ? row.id === head.entityId && row.createdByAccountId === head.ownerAccountId
        : ["groupMembers", "transactions"].includes(table)
          ? row.groupId === head.entityId
          : table === "categories" &&
            (row.scope === "global" ||
              (row.scope === "group" && row.groupId === head.entityId) ||
              (row.scope === "personal" && row.ownerAccountId === head.ownerAccountId))
      : head.kind === "savings"
        ? table === "vaults"
          ? row.id === head.entityId && row.ownerAccountId === head.ownerAccountId
          : ["vaultMembers", "vaultEntries"].includes(table) && row.vaultId === head.entityId
        : table === "accounts"
          ? row.id === head.ownerAccountId
          : ["friends", "personalExpenses"].includes(table)
            ? row.ownerAccountId === head.ownerAccountId
            : table === "categories" &&
              (row.scope === "global" ||
                (row.scope === "personal" && row.ownerAccountId === head.ownerAccountId))
  if (!valid) throw new CloudError("forbidden", "This record does not belong to this sync space.")
}
export function transactionDelta(row: CloudRecord, head: CloudHead): Record<string, number> {
  if (row.needsSplitReview) return {}
  return computeNetBalances(
    [row as unknown as Transaction],
    Object.values(head.members) as unknown as GroupMember[]
  )
}
export function validateSplitRecord(
  row: CloudRecord,
  head: CloudHead,
  old: CloudRecord | null,
  bootstrap: boolean,
  group: CloudRecord,
  owner: boolean
) {
  const tx = row as unknown as Transaction
  if (!head.members[tx.paidByMemberId])
    throw new CloudError("invalid", "The payer is not a member of this split.")
  if (!bootstrap && !old && tx.amountPaise <= 0)
    throw new CloudError("invalid", "Enter a positive amount.")
  if (tx.type === "settlement_payment") {
    const from = tx.settlementFromMemberId ?? tx.paidByMemberId,
      to = tx.settlementToMemberId
    if (!to || !head.members[from] || !head.members[to] || from === to || tx.amountPaise <= 0)
      throw new CloudError("invalid", "Choose two distinct split members and a positive payment.")
    if (!bootstrap && group.status === "settlement_in_progress") {
      if (!owner || tx.paymentPhase !== "settlement" || old)
        throw new CloudError("forbidden", "Only the owner can record a final settlement payment.")
      const debt = simplifyDebts(head.balances).find(
        (d) => d.fromMemberId === from && d.toMemberId === to
      )
      if (!debt || tx.amountPaise > debt.amountPaise)
        throw new CloudError("invalid", "Payment exceeds the remaining settlement balance.")
    } else if (!bootstrap && (tx.paymentPhase !== "trip" || group.status !== "active"))
      throw new CloudError("locked", "Trip repayments require an active split.")
    if (head.reviewCount && !bootstrap)
      throw new CloudError("review", "Review older allocations before recording payments.")
  } else {
    if (tx.needsSplitReview) {
      if (!bootstrap) throw new CloudError("invalid", "New entries must have resolved allocations.")
      return
    }
    if (
      !tx.allocatedShares ||
      Object.values(tx.allocatedShares).reduce((a, b) => a + b, 0) !== tx.amountPaise ||
      Object.keys(tx.allocatedShares).some((member) => !head.members[member])
    )
      throw new CloudError("invalid", "Saved participant shares must sum exactly to the amount.")
    if (
      !bootstrap &&
      !old &&
      Object.keys(tx.allocatedShares).some((member) => !head.members[member].isActive)
    )
      throw new CloudError(
        "conflict",
        "Membership changed. Review participants before syncing this draft."
      )
    if (!bootstrap && !old?.needsSplitReview && tx.splitData) {
      const ids = Object.keys(tx.allocatedShares)
      const participants =
        !old && tx.splitData.method === "equal_all"
          ? Object.values(head.members).filter((m) => m.isActive)
          : ids.map((id) => ({ ...head.members[id], isActive: true }))
      const error = validateSplitData(tx.amountPaise, tx.splitData, ids)
      if (error) throw new CloudError("invalid", error)
      const expected = computeShares(
        { ...tx, allocatedShares: undefined },
        participants as unknown as GroupMember[]
      )
      if (
        [...new Set([...ids, ...Object.keys(expected)])].some(
          (id) => (expected[id] ?? 0) !== (tx.allocatedShares![id] ?? 0)
        )
      )
        throw new CloudError(
          "invalid",
          "Saved shares do not match the selected split instructions."
        )
    }
    if (!bootstrap && group.status !== "active" && !(old?.needsSplitReview && owner))
      throw new CloudError(
        "locked",
        "This split is read-only during settlement or after archiving."
      )
    if (
      old?.needsSplitReview &&
      group.status !== "active" &&
      [
        "amountPaise",
        "title",
        "notes",
        "transactionDateTime",
        "type",
        "refundOfTransactionId"
      ].some((key) => JSON.stringify(old[key]) !== JSON.stringify(row[key]))
    )
      throw new CloudError(
        "forbidden",
        "Historical review may only correct the payer and saved allocation."
      )
  }
  if (
    old?.type === "settlement_payment" &&
    !isTripRepayment(old as unknown as Transaction) &&
    !bootstrap
  )
    throw new CloudError("protected", "Final settlement payments cannot be edited.")
}
