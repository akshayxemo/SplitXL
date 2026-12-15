import { ClipboardCheck as ActionClipboardCheck } from "lucide-react"
import { useState } from "react"
import { ChevronDown, ChevronUp, Pencil, Trash2, ArrowLeftRight, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { formatDateTime } from "@/components/DateTimePickerModal"
import type { Category, GroupMember, Transaction } from "@/lib/db"
import { isTripRepayment } from "@/lib/member-payments"
import { formatINR } from "@/lib/money"
import { computeShares, getMemberDisplayName } from "@/lib/settlement"
import { formatCategoryLabel } from "@/features/categories/categories.db"

interface TransactionTimelineProps {
  transactions: Transaction[]
  members: GroupMember[]
  categories: Category[]
  groupReadOnly: boolean
  canEditTransaction?: (transaction:Transaction)=>boolean
  onReview?: (transaction: Transaction) => void
  onEdit?: (transaction: Transaction) => void
  onDelete?: (transaction: Transaction) => void
}

export function TransactionTimeline({
  transactions,
  members,
  categories,
  groupReadOnly,
  canEditTransaction,
  onReview,
  onEdit,
  onDelete,
}: TransactionTimelineProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null)

  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]))
  const sorted = [...transactions].sort((a, b) =>
    b.transactionDateTime.localeCompare(a.transactionDateTime) || b.createdAt.localeCompare(a.createdAt)
  )

  return (
    <div className="space-y-3">
      {sorted.map((tx) => {
        const expanded = expandedId === tx.id
        const category = tx.categoryId ? categoryMap[tx.categoryId] : undefined
        const emoji =
          tx.type === "settlement_payment" ? "💸" : tx.type === "refund" ? "↩️" : category?.emoji ?? "📁"

        return (
          <Card key={tx.id} size="sm" className={tx.type !== "expense" ? "border border-emerald-500/30 bg-emerald-500/5 ring-emerald-500/20" : undefined}>
            <CardContent className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 basis-48 items-start gap-3 text-left"
                  onClick={() => setExpandedId(expanded ? null : tx.id)}
                >
                  <span className={tx.type !== "expense" ? "rounded-lg bg-emerald-500/10 p-2 text-emerald-700 dark:text-emerald-300" : "text-xl"}>{tx.type === "settlement_payment" ? <ArrowLeftRight className="size-5" /> : tx.type === "refund" ? <Undo2 className="size-5" /> : emoji}</span>
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{tx.title} {tx.needsSplitReview && <span className="text-amber-800 dark:text-amber-300">· Needs split review</span>}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(tx.transactionDateTime)} · {tx.type === "settlement_payment" ? `${getMemberDisplayName(members, tx.settlementFromMemberId ?? tx.paidByMemberId)} → ${getMemberDisplayName(members, tx.settlementToMemberId ?? "")}` : `${tx.type === "refund" ? "Received by" : "Paid by"} ${getMemberDisplayName(members, tx.paidByMemberId)}` }
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <Badge className={tx.type !== "expense" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200" : undefined}>{tx.type === "settlement_payment" ? isTripRepayment(tx) ? "Repayment / advance · " : "Settlement · " : tx.type === "refund" ? "Refund · " : ""}{formatINR(tx.amountPaise)}</Badge>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={expanded ? "Collapse transaction" : "Expand transaction"}
                    onClick={() => setExpandedId(expanded ? null : tx.id)}
                  >
                    {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </Button>
                </div>
              </div>

              {expanded && (
                <div className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                  {tx.createdByUid && <p className="text-muted-foreground">Recorded by {members.find(m=>m.linkedRemoteUid===tx.createdByUid)?.displayName??"a former participant"}{tx.updatedByUid&&tx.updatedByUid!==tx.createdByUid?` · Last edited by ${members.find(m=>m.linkedRemoteUid===tx.updatedByUid)?.displayName??"a former participant"}`:""}</p>}
                  {tx.notes && (
                    <p>
                      <span className="text-muted-foreground">Notes:</span> {tx.notes}
                    </p>
                  )}
                  {category && (
                    <p>
                      <span className="text-muted-foreground">Category:</span>{" "}
                      {formatCategoryLabel(category)}
                    </p>
                  )}
                  {tx.splitMethod && (
                    <p>
                      <span className="text-muted-foreground">Split:</span>{" "}
                      {tx.splitMethod.replace(/_/g, " ")}
                    </p>
                  )}
                  {(tx.type === "expense" || tx.type === "refund") && tx.splitData && (() => {
                    const shares = computeShares(tx, members)
                    const participants = members.filter((m) => {
                      return (shares[m.id] ?? 0) > 0
                    })
                    if (participants.length === 0) return null
                    return (
                      <div>
                        <p className="text-muted-foreground mb-1">Split breakdown:</p>
                        <table className="w-full text-xs">
                          <tbody>
                            {participants.map((m) => (
                              <tr key={m.id}>
                                <td className="pr-2">{m.displayName}</td>
                                <td className="text-right">{formatINR(shares[m.id] ?? 0)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  })()}
                  <p>
                    <span className="text-muted-foreground">Type:</span> {tx.type === "settlement_payment" ? isTripRepayment(tx) ? "Repayment / advance" : "Final settlement payment" : tx.type.replace(/_/g, " ")}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Date & time:</span>{" "}
                    {formatDateTime(tx.transactionDateTime)}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Created:</span>{" "}
                    {formatDateTime(tx.createdAt)}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Updated:</span>{" "}
                    {formatDateTime(tx.updatedAt)}
                  </p>
                  {tx.refundOfTransactionId && (
                    <p>
                      <span className="text-muted-foreground">Refund of:</span>{" "}
                      {tx.refundOfTransactionId}
                    </p>
                  )}
                  {tx.type === "settlement_payment" && (
                    <p>
                      <span className="text-muted-foreground">Transfer:</span>{" "}
                      {getMemberDisplayName(members, tx.settlementFromMemberId ?? tx.paidByMemberId)} →{" "}
                      {getMemberDisplayName(members, tx.settlementToMemberId ?? "")}
                    </p>
                  )}
                  {tx.needsSplitReview && onReview && <Button size="sm" onClick={() => onReview(tx)}><ActionClipboardCheck /> Review shares</Button>}
                  {!groupReadOnly && (!canEditTransaction || canEditTransaction(tx)) && !tx.needsSplitReview && (tx.type !== "settlement_payment" || isTripRepayment(tx)) && (
                    <div className="flex gap-2 pt-2">
                      {onEdit && (
                        <Button variant="outline" size="sm" onClick={() => onEdit(tx)}>
                          <Pencil className="size-4" /> Edit
                        </Button>
                      )}
                      {onDelete && (
                        <Button variant="destructive" size="sm" onClick={() => setDeleteTarget(tx)}>
                          <Trash2 className="size-3 mr-1 text-destructive" /> Delete
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )
      })}

      <ConfirmationModal
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={deleteTarget?.type === "settlement_payment" ? "Delete repayment / advance?" : "Delete transaction?"}
        description={deleteTarget?.type === "settlement_payment" ? "Remove this recorded transfer and recalculate member balances. Expenses and their shares stay unchanged. This cannot be undone." : "This action cannot be undone."}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (deleteTarget && onDelete) await onDelete(deleteTarget)
          setDeleteTarget(null)
        }}
      />
    </div>
  )
}
