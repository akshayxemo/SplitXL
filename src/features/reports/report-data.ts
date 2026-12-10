import type { Category, Group, GroupMember, PersonalExpense, Transaction } from "@/lib/db"
import { computeNetBalances, computeShares, simplifyDebts } from "@/lib/settlement"
import { isTripRepayment } from "@/lib/member-payments"
import { formatINR } from "@/lib/money"
import { statusLabel } from "@/lib/group-guards"
import { reportDateTime } from "./report-utils"
import { formatCategoryLabel } from "@/features/categories/categories.db"

export interface ReportRecord {
  title: string
  date: string
  amount: string
  details: { label: string; value: string }[]
}
const splitLabels = { equal_all: "Equal - everyone", equal_selected: "Equal - selected members", manual: "Exact amounts", percentage: "Percentage" }
const splitLabel = (method: Transaction["splitMethod"]) => method ? splitLabels[method] : "Not specified"
const sum = (transactions: Transaction[]) => transactions.reduce((total, tx) => total + tx.amountPaise, 0)
const categoryName = (id: string | undefined, categories: Record<string, Category>) => id && categories[id] ? formatCategoryLabel(categories[id]) : "Uncategorized"


export function buildPersonalReport(expenses: PersonalExpense[], categories: Record<string, Category>, period: string) {
  const categoryTotals: Record<string, number> = {}
  for (const expense of expenses) categoryTotals[expense.categoryId] = (categoryTotals[expense.categoryId] ?? 0) + expense.amountPaise
  const ordered = [...expenses].sort((a,b) => a.transactionDateTime.localeCompare(b.transactionDateTime))
  return {
    type: "personal" as const, title: `Personal Report - ${period}`,
    total: formatINR(expenses.reduce((total,e) => total + e.amountPaise, 0)), expenseCount: expenses.length,
    categoryBreakdown: Object.entries(categoryTotals).map(([id,amount]) => ({ name: categoryName(id,categories), amount: formatINR(amount) })),
    expenses: ordered.map(e => ({ title: e.title, date: reportDateTime(e.transactionDateTime), amount: formatINR(e.amountPaise), category: categoryName(e.categoryId,categories) })),
    records: ordered.map(e => ({ title: e.title, date: reportDateTime(e.transactionDateTime), amount: formatINR(e.amountPaise), details: [
      { label: "Category", value: categoryName(e.categoryId,categories) },
      ...(e.budgetPaise != null ? [{ label: "Expense budget", value: formatINR(e.budgetPaise) }] : []),
      ...(e.notes ? [{ label: "Notes", value: e.notes }] : []),
    ] })),
  }
}

export function buildGroupReport(group: Group, members: GroupMember[], transactions: Transaction[], categories: Record<string, Category>) {
  const name = (id: string) => members.find(member => member.id === id)?.displayName ?? "Unknown member"
  const expenses = transactions.filter(t => t.type === "expense")
  const refunds = transactions.filter(t => t.type === "refund")
  const ordered = [...transactions].sort((a,b) => a.transactionDateTime.localeCompare(b.transactionDateTime) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  const payments = ordered.filter(t => t.type === "settlement_payment")
  const needsReview = transactions.some(t => t.needsSplitReview)
  const balances = computeNetBalances(transactions, members)
  const categoryTotals: Record<string, number> = {}
  for (const tx of expenses) { const id = tx.categoryId ?? ""; categoryTotals[id] = (categoryTotals[id] ?? 0) + tx.amountPaise }
  const shareTotals: Record<string, number> = {}
  for (const tx of [...expenses,...refunds]) {
    if (tx.needsSplitReview) continue
    for (const [id,amount] of Object.entries(computeShares(tx,members))) shareTotals[id] = (shareTotals[id] ?? 0) + amount * (tx.type === "refund" ? -1 : 1)
  }
  const debts = simplifyDebts(balances)
  const paymentChecks = needsReview ? [] : Object.entries(balances).filter(([,balance]) => balance < 0).map(([id,balance]) => ({
    name: name(id),
    calculation: `${debts.filter(d => d.fromMemberId === id).map(d => formatINR(d.amountPaise)).join(" + ")} = ${formatINR(-balance)} total to pay`,
  }))
  return {
    type: "group" as const, title: `Split Report - ${group.name} (Full History)`, groupName: group.name,
    needsReview, total: formatINR(sum(expenses)),
    expenseCount: expenses.length, refundCount: refunds.length, budget: group.budgetPaise != null ? formatINR(group.budgetPaise) : "Not set",
    metadata: [
      { label: "Status", value: statusLabel(group.status) }, { label: "Type", value: group.projectType ?? "other" },
      ...(group.description ? [{ label: "Description", value: group.description }] : []),
      { label: "Created", value: reportDateTime(group.createdAt) },
      ...(group.settlementStartedAt ? [{ label: "Settlement started", value: reportDateTime(group.settlementStartedAt) }] : []),
      ...(group.settledAt ? [{ label: "Settled", value: reportDateTime(group.settledAt) }] : []),
    ],
    refundTotal: formatINR(sum(refunds)), paymentTotal: formatINR(sum(payments)),
    tripPaymentTotal: formatINR(sum(payments.filter(isTripRepayment))),
    finalPaymentTotal: formatINR(sum(payments.filter(t => !isTripRepayment(t)))),
    paymentChecks,
    remainingCredit: {
      total: needsReview ? "Needs review" : formatINR(Object.values(balances).reduce((total,balance) => total + Math.max(balance,0),0)),
      members: needsReview ? [] : Object.entries(balances).filter(([,balance]) => balance > 0).map(([id,balance]) => ({
        name: `${name(id)}${members.find(m => m.id === id)?.isActive === false ? " (former member)" : ""}`,
        amount: formatINR(balance),
      })),
    },
    categoryBreakdown: Object.entries(categoryTotals).map(([id,amount]) => ({ name: categoryName(id,categories), amount: formatINR(amount) })),
    members: members.map(m => {
      const paid = sum(expenses.filter(t => t.paidByMemberId === m.id))
      const sent = sum(payments.filter(t => (t.settlementFromMemberId ?? t.paidByMemberId) === m.id))
      const received = sum(payments.filter(t => t.settlementToMemberId === m.id))
      const refunded = sum(refunds.filter(t => t.paidByMemberId === m.id))
      const share = shareTotals[m.id] ?? 0
      const balance = balances[m.id] ?? 0
      return {
        name: `${m.displayName}${m.isActive ? "" : " (former member)"}`,
        paid: formatINR(paid), share: needsReview ? "Needs review" : formatINR(share),
        balance: needsReview ? "Needs review" : balance > 0 ? `Owed ${formatINR(balance)}` : balance < 0 ? `Owes ${formatINR(-balance)}` : "Even",
        sent: formatINR(sent), received: formatINR(received), refunds: formatINR(refunded),
        calculation: needsReview ? "Review saved shares before confirming this calculation." : [
          `Expenses paid ${formatINR(paid)}`,
          `- Own net share ${formatINR(share)}`,
          ...(sent ? [`+ Payments sent ${formatINR(sent)}`] : []),
          ...(received ? [`- Payments received ${formatINR(received)}`] : []),
          ...(refunded ? [`- Expense refunds received ${formatINR(refunded)}`] : []),
        ].join("\n"),
      }
    }),
    settlements: debts.map(d => ({ from: name(d.fromMemberId), to: name(d.toMemberId), amount: formatINR(d.amountPaise) })),
    settlementHistory: payments.map(t => ({ from: name(t.settlementFromMemberId ?? t.paidByMemberId), to: name(t.settlementToMemberId ?? ""), amount: formatINR(t.amountPaise), date: reportDateTime(t.transactionDateTime), kind: isTripRepayment(t) ? "Repayment / advance" : "Final settlement", notes: t.notes })),
    expenses: expenses.map(t => ({ title: t.title, date: reportDateTime(t.transactionDateTime), amount: formatINR(t.amountPaise), paidBy: name(t.paidByMemberId), category: categoryName(t.categoryId,categories) })),
    refunds: refunds.map(t => ({ title: t.title, date: reportDateTime(t.transactionDateTime), amount: formatINR(t.amountPaise) })),
    records: ordered.map(t => {
      const details = t.type === "settlement_payment" ? [
        { label: "Type", value: isTripRepayment(t) ? "Repayment / advance" : "Settlement payment" },
        { label: "From / to", value: `${name(t.settlementFromMemberId ?? t.paidByMemberId)} to ${name(t.settlementToMemberId ?? "")}` },
        { label: "Spending impact", value: "None - balance transfer only" },
      ] : [
        { label: "Type", value: t.type === "refund" ? "Expense refund" : "Expense" },
        { label: t.type === "refund" ? "Received by" : "Paid by", value: name(t.paidByMemberId) },
        { label: "Category", value: categoryName(t.categoryId,categories) },
        { label: "Split", value: splitLabel(t.splitData?.method ?? t.splitMethod) },
        { label: "Allocated shares", value: t.needsSplitReview ? "Needs review - saved allocation is unresolved" : Object.entries(computeShares(t,members)).map(([id,amount]) => `${name(id)}: ${formatINR(amount)}`).join("; ") || "No allocated amount" },
        ...(t.splitData?.method === "equal_selected" ? [{ label: "Selected members", value: t.splitData.memberIds.map(name).join("; ") }] : []),
        ...(t.splitData?.method === "percentage" ? [{ label: "Percentages", value: Object.entries(t.splitData.shares).map(([id,pct]) => `${name(id)}: ${pct}%`).join("; ") }] : []),
        ...(t.refundOfTransactionId ? [{ label: "Refund of", value: transactions.find(tx => tx.id === t.refundOfTransactionId)?.title ?? "Original expense unavailable" }] : []),
      ]
      return { title: t.title, date: reportDateTime(t.transactionDateTime), amount: formatINR(t.amountPaise), details: [...details, ...(t.notes ? [{ label: "Notes", value: t.notes }] : [])] }
    }),
  }
}
