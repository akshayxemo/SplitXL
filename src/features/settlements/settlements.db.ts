import { db, type Transaction } from "@/lib/db"
import { getGroupOrThrow } from "@/lib/group-guards"
import { computeNetBalances, simplifyDebts } from "@/lib/settlement"
import { checkAndCompleteSettlement } from "@/lib/settlement-lifecycle"

export async function markSettlementPaid(input: {
  groupId: string
  fromMemberId: string
  toMemberId: string
  amountPaise: number
  note?: string
  transactionDateTime?: string
}): Promise<Transaction> {
  return db.transaction("rw", db.groups, db.groupMembers, db.transactions, async () => {
  const group = await getGroupOrThrow(input.groupId)
  if (group.status !== "settlement_in_progress" && group.status !== "active") {
    throw new Error("Settlements can only be recorded on active or settling groups.")
  }

  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0 || input.fromMemberId === input.toMemberId) throw new Error("Enter a valid payment.")
  const [members, transactions] = await Promise.all([db.groupMembers.where("groupId").equals(input.groupId).toArray(), db.transactions.where("groupId").equals(input.groupId).toArray()])
  if (transactions.some(t => t.needsSplitReview)) throw new Error("Review older splits before recording a payment.")
  if (!members.some(m => m.id === input.fromMemberId) || !members.some(m => m.id === input.toMemberId)) throw new Error("Choose members from this split.")
  const balances = computeNetBalances(transactions, members)
  // Active splits record actual money exchanged, including advance credit.
  // Final settlement still caps each payment at the current suggested debt.
  if (group.status === "settlement_in_progress") {
    const remaining = simplifyDebts(balances).find(d => d.fromMemberId === input.fromMemberId && d.toMemberId === input.toMemberId)?.amountPaise ?? 0
    if (remaining <= 0 || input.amountPaise > remaining) throw new Error("Payment exceeds the remaining balance. Check who owes and who is owed.")
  }
  if (!Number.isSafeInteger((balances[input.fromMemberId] ?? 0) + input.amountPaise) || !Number.isSafeInteger((balances[input.toMemberId] ?? 0) - input.amountPaise)) throw new Error("This payment would make the balance too large to track precisely.")
  const now = new Date().toISOString()
  const paidAt = input.transactionDateTime ?? now
  if (Number.isNaN(new Date(paidAt).getTime()) || new Date(paidAt).getTime() > Date.now() + 60000) throw new Error("Choose a valid payment date and time, no later than now.")
  const record: Transaction = {
    id: crypto.randomUUID(),
    groupId: input.groupId,
    type: "settlement_payment",
    title: group.status === "active" ? "Member repayment" : "Settlement payment",
    amountPaise: input.amountPaise,
    paidByMemberId: input.fromMemberId,
    settlementFromMemberId: input.fromMemberId,
    settlementToMemberId: input.toMemberId,
    notes: input.note?.trim(),
    transactionDateTime: new Date(paidAt).toISOString(),
    createdAt: now,
    updatedAt: now,
  }
  await db.transactions.add(record)
  await checkAndCompleteSettlement(input.groupId)
  return record
  })
}

export async function getSettlementHistory(groupId: string): Promise<Transaction[]> {
  const records = await db.transactions
    .where("groupId")
    .equals(groupId)
    .filter((t) => t.type === "settlement_payment")
    .toArray()
  return records.sort((a, b) => b.transactionDateTime.localeCompare(a.transactionDateTime))
}

export async function getSettlementPayments(groupId: string): Promise<Transaction[]> {
  return getSettlementHistory(groupId)
}

export async function hasSettlementPayments(groupId: string): Promise<boolean> {
  const count = await db.transactions
    .where("groupId")
    .equals(groupId)
    .filter((t) => t.type === "settlement_payment")
    .count()
  return count > 0
}
