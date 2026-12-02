import { db, type Transaction, type SplitData } from "@/lib/db"
import { assertGroupAllowsExpenseMutations } from "@/lib/group-guards"
import { computeNetBalances, computeShares, simplifyDebts, validateSplitData } from "@/lib/settlement"
import { getGroupMembers } from "@/features/groups/groups.db"

export async function getGroupTransactions(groupId: string): Promise<Transaction[]> {
  return db.transactions
    .where("groupId")
    .equals(groupId)
    .sortBy("transactionDateTime")
}

export async function getGroupExpenses(groupId: string): Promise<Transaction[]> {
  const all = await getGroupTransactions(groupId)
  return all.filter((t) => t.type === "expense" || t.type === "refund")
}

export async function addGroupExpense(input: {
  groupId: string
  title: string
  amountPaise: number
  categoryId?: string
  transactionDateTime: string
  notes?: string
  paidByMemberId: string
  splitData: SplitData
}): Promise<Transaction> {
  await assertGroupAllowsExpenseMutations(input.groupId)
  const members = await getGroupMembers(input.groupId)
  const memberIds = members.filter((m) => m.isActive).map((m) => m.id)
  if (!input.title.trim() || !memberIds.includes(input.paidByMemberId)) throw new Error("Enter a description and select a valid payer.")
  const error = validateSplitData(input.amountPaise, input.splitData, memberIds)
  if (error) throw new Error(error)

  const now = new Date().toISOString()
  const transaction: Transaction = {
    id: crypto.randomUUID(),
    groupId: input.groupId,
    type: "expense",
    title: input.title.trim(),
    amountPaise: input.amountPaise,
    categoryId: input.categoryId || undefined,
    paidByMemberId: input.paidByMemberId,
    splitMethod: input.splitData.method,
    splitData: input.splitData,
    allocatedShares: computeShares({ type: "expense", amountPaise: input.amountPaise, splitData: input.splitData } as Transaction, members),
    notes: input.notes?.trim(),
    transactionDateTime: input.transactionDateTime,
    createdAt: now,
    updatedAt: now,
  }
  await db.transactions.add(transaction)
  return transaction
}

export async function addRefund(input: {
  groupId: string
  refundOfTransactionId: string
  title: string
  amountPaise: number
  categoryId?: string
  paidByMemberId: string
  splitData: SplitData
  transactionDateTime: string
  notes?: string
}): Promise<Transaction> {
  await assertGroupAllowsExpenseMutations(input.groupId)
  const members = await getGroupMembers(input.groupId)
  const memberIds = members.filter((m) => m.isActive).map((m) => m.id)
  if (!input.title.trim() || !memberIds.includes(input.paidByMemberId)) throw new Error("Enter a description and select a valid payer.")
  const error = validateSplitData(input.amountPaise, input.splitData, memberIds)
  if (error) throw new Error(error)

  const now = new Date().toISOString()
  const transaction: Transaction = {
    id: crypto.randomUUID(),
    groupId: input.groupId,
    type: "refund",
    title: input.title.trim(),
    amountPaise: input.amountPaise,
    categoryId: input.categoryId || undefined,
    paidByMemberId: input.paidByMemberId,
    splitMethod: input.splitData.method,
    splitData: input.splitData,
    allocatedShares: computeShares({ type: "expense", amountPaise: input.amountPaise, splitData: input.splitData } as Transaction, members),
    refundOfTransactionId: input.refundOfTransactionId,
    notes: input.notes?.trim(),
    transactionDateTime: input.transactionDateTime,
    createdAt: now,
    updatedAt: now,
  }
  await db.transactions.add(transaction)
  return transaction
}

export async function updateTransaction(
  id: string,
  changes: Partial<Omit<Transaction, "id" | "groupId" | "type" | "createdAt">>
): Promise<void> {
  const existing = await db.transactions.get(id)
  if (!existing) throw new Error("Transaction not found.")
  if (existing.type === "settlement_payment") {
    throw new Error("Settlement payments cannot be edited.")
  }
  await assertGroupAllowsExpenseMutations(existing.groupId)

  const members = await getGroupMembers(existing.groupId)
  const memberIds = members.filter(m => m.isActive).map(m => m.id)
  const splitData = changes.splitData ?? existing.splitData
  const amountPaise = changes.amountPaise ?? existing.amountPaise
  const payer = changes.paidByMemberId ?? existing.paidByMemberId
  if (!splitData || !memberIds.includes(payer) || !(changes.title ?? existing.title).trim()) throw new Error("Enter a description and select a valid payer.")
  const error = validateSplitData(amountPaise, splitData, memberIds)
  if (error) throw new Error(error)
  const allocatedShares = computeShares({ ...existing, ...changes, amountPaise, splitData, allocatedShares: undefined }, members)

  await db.transactions.update(id, {
    ...changes,
    allocatedShares,
    needsSplitReview: false,
    splitMethod: changes.splitData?.method ?? changes.splitMethod,
    updatedAt: new Date().toISOString(),
  })
}

export async function deleteTransaction(id: string): Promise<void> {
  const existing = await db.transactions.get(id)
  if (!existing) return
  if (existing.type === "settlement_payment") {
    throw new Error("Settlement payments cannot be deleted individually during settlement.")
  }
  await assertGroupAllowsExpenseMutations(existing.groupId)
  await db.transactions.delete(id)
}

export function sumGroupExpenses(transactions: Transaction[]): number {
  return transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amountPaise, 0)
}

/** Correct only a flagged allocation, without opening up a locked split for ordinary edits. */
export async function reviewTransactionAllocation(id: string, paidByMemberId: string, shares: Record<string, number>): Promise<void> {
  await db.transaction("rw", db.transactions, db.groups, db.groupMembers, async () => {
    const tx = await db.transactions.get(id)
    if (!tx || !tx.needsSplitReview || tx.type === "settlement_payment") throw new Error("This expense no longer needs review.")
    const group = await db.groups.get(tx.groupId)
    if (!group) throw new Error("Split not found.")
    const members = await db.groupMembers.where("groupId").equals(tx.groupId).toArray()
    const memberIds = members.map(m => m.id)
    if (!memberIds.includes(paidByMemberId)) throw new Error("Choose who paid.")
    const splitData: SplitData = { method: "manual", shares }
    const error = tx.amountPaise === 0 && Object.values(shares).every(value => value === 0) && Object.keys(shares).every(id => memberIds.includes(id))
      ? null : validateSplitData(tx.amountPaise, splitData, memberIds)
    if (error) throw new Error(error)
    await db.transactions.update(id, { paidByMemberId, splitData, splitMethod: "manual", allocatedShares: shares, needsSplitReview: false, updatedAt: new Date().toISOString() })
    const transactions = await db.transactions.where("groupId").equals(tx.groupId).toArray()
    // A formerly settled split must be reopened if the corrected history has a balance.
    // Wait until all flagged records have been corrected before deciding its status.
    if (group.status === "settled" && !transactions.some(t => t.needsSplitReview) && simplifyDebts(computeNetBalances(transactions, members)).length > 0) {
      await db.groups.update(group.id, { status: "settlement_in_progress", settledAt: undefined, updatedAt: new Date().toISOString() })
    }
  })
}

/** Add a missing person solely to identify historical shares in a flagged split. */
export async function addHistoricalMemberForReview(groupId: string, displayName: string): Promise<void> {
  const name = displayName.trim()
  if (!name) throw new Error("Enter a name.")
  await db.transaction("rw", db.groups, db.groupMembers, db.transactions, async () => {
    if (!await db.groups.get(groupId)) throw new Error("Split not found.")
    if (!await db.transactions.where("groupId").equals(groupId).filter(t => !!t.needsSplitReview).count()) throw new Error("No expenses need review.")
    const now = new Date().toISOString()
    await db.groupMembers.add({ id: crypto.randomUUID(), groupId, displayName: name, isActive: false, createdAt: now, updatedAt: now })
  })
}
