import type { Transaction, GroupMember, SplitData } from "@/lib/db"
import { sumPaise } from "@/lib/money"

export function computeShares(
  transaction: Transaction,
  members: GroupMember[]
): Record<string, number> {
  if (transaction.allocatedShares) return { ...transaction.allocatedShares }
  const activeMembers = members.filter((m) => m.isActive)
  const shares: Record<string, number> = {}

  for (const member of activeMembers) {
    shares[member.id] = 0
  }

  if (transaction.type === "settlement_payment" || !transaction.splitData) {
    return shares
  }

  const { amountPaise, splitData } = transaction

  switch (splitData.method) {
    case "equal_all": {
      if (activeMembers.length === 0) return shares
      const perPerson = Math.floor(amountPaise / activeMembers.length)
      let remainder = amountPaise - perPerson * activeMembers.length
      for (const member of activeMembers) {
        shares[member.id] = perPerson + (remainder > 0 ? 1 : 0)
        if (remainder > 0) remainder--
      }
      break
    }
    case "equal_selected": {
      const selected = activeMembers.filter((m) => splitData.memberIds.includes(m.id))
      if (selected.length === 0) return shares
      const perPerson = Math.floor(amountPaise / selected.length)
      let remainder = amountPaise - perPerson * selected.length
      for (const member of selected) {
        shares[member.id] = perPerson + (remainder > 0 ? 1 : 0)
        if (remainder > 0) remainder--
      }
      break
    }
    case "manual": {
      for (const [memberId, amount] of Object.entries(splitData.shares)) {
        if (memberId in shares) shares[memberId] = amount
      }
      break
    }
    case "percentage": {
      const entries = Object.entries(splitData.shares).filter(([id]) => id in shares)
      const portions = entries.map(([id, pct]) => ({ id, raw: amountPaise * pct / 100 }))
      for (const part of portions) shares[part.id] = Math.floor(part.raw)
      let remainder = amountPaise - portions.reduce((sum, part) => sum + shares[part.id], 0)
      portions.sort((a, b) => (b.raw % 1) - (a.raw % 1))
      for (const part of portions) {
        if (remainder <= 0) break
        shares[part.id]++
        remainder--
      }
      break
    }
  }

  return shares
}

/** Freeze only allocations that can be reconciled using the currently available membership. */
export function freezeLegacyTransaction(transaction: Transaction, members: GroupMember[]): Transaction {
  if (transaction.type === "settlement_payment") return transaction
  if (transaction.allocatedShares) {
    const memberIds = new Set(members.map(m => m.id))
    const values = Object.entries(transaction.allocatedShares)
    const valid = values.length > 0 && values.every(([id, value]) => memberIds.has(id) && Number.isSafeInteger(value) && value >= 0) && sumPaise(values.map(([, value]) => value)) === transaction.amountPaise
    return valid ? transaction : { ...transaction, needsSplitReview: true }
  }
  const activeIds = members.filter(m => m.isActive).map(m => m.id)
  if (!members.some(m => m.id === transaction.paidByMemberId) || !transaction.splitData || validateSplitData(transaction.amountPaise, transaction.splitData, activeIds)) {
    return { ...transaction, needsSplitReview: true }
  }
  const shares = computeShares(transaction, members)
  if (transaction.splitData.method === "percentage") {
    let allocated = 0
    const entries = Object.entries(transaction.splitData.shares)
    for (let i = 0; i < entries.length; i++) {
      const [id, percentage] = entries[i]
      const share = i === entries.length - 1 ? transaction.amountPaise - allocated : Math.round(transaction.amountPaise * percentage / 100)
      shares[id] = share
      allocated += share
    }
  }
  if (Object.values(shares).some(value => value < 0) || sumPaise(Object.values(shares)) !== transaction.amountPaise) return { ...transaction, needsSplitReview: true }
  return { ...transaction, allocatedShares: shares, needsSplitReview: false }
}

function applyTransactionToBalances(
  transaction: Transaction,
  members: GroupMember[],
  balances: Record<string, number>
): void {
  if (transaction.type === "settlement_payment") {
    const from = transaction.settlementFromMemberId ?? transaction.paidByMemberId
    const to = transaction.settlementToMemberId
    if (from && to) {
      balances[from] = (balances[from] ?? 0) + transaction.amountPaise
      balances[to] = (balances[to] ?? 0) - transaction.amountPaise
    }
    return
  }

  const shares = computeShares(transaction, members)
  const sign = transaction.type === "refund" ? -1 : 1
  const amount = transaction.amountPaise * sign

  balances[transaction.paidByMemberId] =
    (balances[transaction.paidByMemberId] ?? 0) + amount

  for (const [memberId, share] of Object.entries(shares)) {
    balances[memberId] = (balances[memberId] ?? 0) - share * sign
  }
}

export function computeNetBalances(
  transactions: Transaction[],
  members: GroupMember[]
): Record<string, number> {
  const balances: Record<string, number> = {}

  for (const member of members) {
    balances[member.id] = 0
  }

  for (const transaction of transactions) {
    applyTransactionToBalances(transaction, members, balances)
  }

  return balances
}

export function simplifyDebts(
  balances: Record<string, number>
): { fromMemberId: string; toMemberId: string; amountPaise: number }[] {
  const creditors: { memberId: string; amount: number }[] = []
  const debtors: { memberId: string; amount: number }[] = []

  for (const [memberId, balance] of Object.entries(balances)) {
    if (balance > 0) creditors.push({ memberId, amount: balance })
    else if (balance < 0) debtors.push({ memberId, amount: -balance })
  }

  creditors.sort((a, b) => b.amount - a.amount)
  debtors.sort((a, b) => b.amount - a.amount)

  const debts: { fromMemberId: string; toMemberId: string; amountPaise: number }[] = []
  let i = 0
  let j = 0

  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].amount, creditors[j].amount)
    if (amount > 0) {
      debts.push({
        fromMemberId: debtors[i].memberId,
        toMemberId: creditors[j].memberId,
        amountPaise: amount,
      })
    }
    debtors[i].amount -= amount
    creditors[j].amount -= amount
    if (debtors[i].amount === 0) i++
    if (creditors[j].amount === 0) j++
  }

  return debts
}

export function validateSplitData(
  amountPaise: number,
  splitData: SplitData,
  memberIds: string[]
): string | null {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return "Enter a valid positive amount."
  if (!memberIds.length) return "Add at least one participant."
  if (splitData.method === "equal_all") return null
  if (splitData.method === "equal_selected") {
    if (!splitData.memberIds.length) return "Select at least one participant."
    if (new Set(splitData.memberIds).size !== splitData.memberIds.length || splitData.memberIds.some(id => !memberIds.includes(id))) return "Select valid participants."
    return null
  }
  const entries = Object.entries(splitData.shares)
  if (!entries.length || entries.some(([id, value]) => !memberIds.includes(id) || !Number.isFinite(value) || value < 0)) return "Enter valid shares for split participants."
  if (splitData.method === "manual") {
    if (entries.some(([, value]) => !Number.isSafeInteger(value))) return "Amounts must be in whole paise."
    if (sumPaise(entries.map(([, value]) => value)) !== amountPaise) return `Exact amounts must add up to ${amountPaise / 100}.`
  } else {
    if (entries.some(([, value]) => value > 100) || Math.abs(entries.reduce((sum, [, value]) => sum + value, 0) - 100) > 0.000001) return "Percentages must add up to 100%."
  }
  return null
}

export interface SettlementProgress {
  totalDebt: number
  settledAmount: number
  remainingAmount: number
  completionPct: number
}

export function computeSettlementProgress(
  transactions: Transaction[],
  members: GroupMember[]
): SettlementProgress {
  // Total debt = sum of all simplified debts derived from balances (before settlements)
  const expenseAndRefundTx = transactions.filter(
    (t) => t.type === "expense" || t.type === "refund"
  )
  const balancesBeforeSettlements = computeNetBalances(expenseAndRefundTx, members)
  const debts = simplifyDebts(balancesBeforeSettlements)
  const totalDebt = debts.reduce((s, d) => s + d.amountPaise, 0)

  // Settled amount = sum of all settlement_payment transactions
  const settledAmount = transactions
    .filter((t) => t.type === "settlement_payment")
    .reduce((s, t) => s + t.amountPaise, 0)

  const remainingAmount = Math.max(0, totalDebt - settledAmount)
  const completionPct = totalDebt === 0 ? 100 : Math.min(100, (settledAmount / totalDebt) * 100)

  return { totalDebt, settledAmount, remainingAmount, completionPct }
}

export function getMemberDisplayName(members: GroupMember[], memberId: string): string {
  return members.find((m) => m.id === memberId)?.displayName ?? memberId
}

export function sumExpenseTransactions(transactions: Transaction[]): number {
  return transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amountPaise, 0)
}
