import { db, type Transaction } from "@/lib/db"
import { getGroupOrThrow } from "@/lib/group-guards"
import { computeNetBalances, simplifyDebts } from "@/lib/settlement"
import { isTripRepayment } from "@/lib/member-payments"
import { checkAndCompleteSettlement } from "@/lib/settlement-lifecycle"

export async function markSettlementPaid(input: {
  groupId: string
  repaymentId?: string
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
  const previous = input.repaymentId ? await db.transactions.get(input.repaymentId) : undefined
  if (input.repaymentId && (!previous || previous.groupId !== input.groupId || !isTripRepayment(previous) || group.status !== "active")) throw new Error("Only trip repayments in an active split can be edited. Final settlement payments stay protected.")
  const [members, savedTransactions] = await Promise.all([db.groupMembers.where("groupId").equals(input.groupId).toArray(), db.transactions.where("groupId").equals(input.groupId).toArray()])
  const transactions = savedTransactions.filter(t => t.id !== previous?.id)
  if (transactions.some(t => t.needsSplitReview)) throw new Error("Review older splits before recording a payment.")
  if (!members.some(m => m.id === input.fromMemberId) || !members.some(m => m.id === input.toMemberId)) throw new Error("Choose members from this split.")
  const balances = computeNetBalances(transactions, members)
  // Active splits record actual money exchanged, including advance credit.
  // Final settlement still caps each payment at the current suggested debt.
  if (group.status === "settlement_in_progress") {
    const remaining = simplifyDebts(balances).find(d => d.fromMemberId === input.fromMemberId && d.toMemberId === input.toMemberId)?.amountPaise ?? 0
    if (remaining <= 0 || input.amountPaise > remaining) throw new Error("Payment exceeds the remaining balance. Check who owes and who is owed.")
  }
  const nextBalances = { ...balances, [input.fromMemberId]: (balances[input.fromMemberId] ?? 0) + input.amountPaise, [input.toMemberId]: (balances[input.toMemberId] ?? 0) - input.amountPaise }
  if (Object.values(nextBalances).some(balance => !Number.isSafeInteger(balance))) throw new Error("This payment would make the balance too large to track precisely.")
  const now = new Date().toISOString()
  const paidAt = input.transactionDateTime ?? now
  if (Number.isNaN(new Date(paidAt).getTime()) || new Date(paidAt).getTime() > Date.now() + 60000) throw new Error("Choose a valid payment date and time, no later than now.")
  const record: Transaction = {
    id: previous?.id ?? crypto.randomUUID(),
    groupId: input.groupId,
    type: "settlement_payment",
    title: group.status === "active" ? "Member repayment" : "Settlement payment",
    paymentPhase: group.status === "active" ? "trip" : "settlement",
    amountPaise: input.amountPaise,
    paidByMemberId: input.fromMemberId,
    settlementFromMemberId: input.fromMemberId,
    settlementToMemberId: input.toMemberId,
    notes: input.note?.trim(),
    transactionDateTime: new Date(paidAt).toISOString(),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  }
  if (previous) await db.transactions.put(record)
  else await db.transactions.add(record)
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

/** Remove a mistaken trip payment; final-settlement history is immutable here. */
export async function deleteTripRepayment(id: string): Promise<void> {
  await db.transaction("rw", db.groups, db.groupMembers, db.transactions, async () => {
    const payment = await db.transactions.get(id)
    if (!payment) throw new Error("Repayment not found.")
    const group = await getGroupOrThrow(payment.groupId)
    if (group.status !== "active" || !isTripRepayment(payment)) throw new Error("Only trip repayments in an active split can be deleted. Final settlement payments stay protected.")
    const members = await db.groupMembers.where("groupId").equals(group.id).toArray()
    const transactions = await db.transactions.where("groupId").equals(group.id).toArray()
    const balances = computeNetBalances(transactions.filter(t => t.id !== id), members)
    if (Object.values(balances).some(balance => !Number.isSafeInteger(balance))) throw new Error("Removing this payment would make a balance too large to track precisely.")
    await db.transactions.delete(id)
  })
}
