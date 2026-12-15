import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { Pencil, Trash2 } from "lucide-react"
import { isTripRepayment } from "@/lib/member-payments"
import { Handshake as ActionHandshake, Undo2 as ActionUndo2, Wallet as ActionWallet } from "lucide-react"
import { useLiveQuery } from "dexie-react-hooks"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatusBadge } from "@/components/StatusBadge"
import { Badge } from "@/components/ui/badge"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import type { GroupMember, Transaction } from "@/lib/db"
import { getGroupOrThrow } from "@/lib/group-guards"
import { formatINR } from "@/lib/money"
import {
  computeNetBalances,
  getMemberDisplayName,
  simplifyDebts,
} from "@/lib/settlement"
import { cancelSettlement, startSettlement } from "@/features/groups/groups.db"
import { deleteTripRepayment, getSettlementHistory } from "@/features/settlements/settlements.db"
import { useState } from "react"
import { PaymentDialog } from "@/features/settlements/PaymentDialog"
import { formatDateTime } from "@/components/DateTimePickerModal"

interface SettlementsPanelProps {
  groupId: string
  members: GroupMember[]
  transactions: Transaction[]
}

export function SettlementsPanel({ groupId, members, transactions }: SettlementsPanelProps) {
  const user=useAuthStore(s=>s.user)
  const space=useLiveQuery(()=>db.syncSpaces.where("entityId").equals(groupId).filter(s=>s.accountId===user?.accountId).first(),[groupId,user?.accountId])
  const participant=space?.enabled&&space.role==="participant"
  const [payment, setPayment] = useState<{ fromMemberId: string; toMemberId: string; amountPaise: number } | null>(null)
  const [showAdvance, setShowAdvance] = useState(false)
  const [editingRepayment, setEditingRepayment] = useState<Transaction | null>(null)
  const [deleteRepayment, setDeleteRepayment] = useState<Transaction | null>(null)
  const [confirmStart, setConfirmStart] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)

  const settlementData = useLiveQuery(async () => {
    const [group, history] = await Promise.all([
      getGroupOrThrow(groupId),
      getSettlementHistory(groupId),
    ])
    const balances = computeNetBalances(transactions, members)
    const outstanding = simplifyDebts(balances)
    return { outstanding, history, group }
  }, [groupId, transactions, members])

  if (!settlementData) return <p className="text-muted-foreground">Loading settlements...</p>

  const { group } = settlementData

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {group.status === "active" && !participant && (
          <Button disabled={transactions.some(t => t.needsSplitReview)} onClick={() => setConfirmStart(true)}><ActionHandshake /> Start settlement</Button>
        )}
        {group.status === "settlement_in_progress" && !participant && (
          <Button variant="outline" onClick={() => setConfirmCancel(true)}>
            <ActionUndo2 /> Cancel Settlement
          </Button>
        )}
        {group.status === "settled" && (
          <StatusBadge status="settled" />
        )}
      </div>

      {group.status === "active" && (!participant||space?.collaborative) && <Button variant="outline" className="border-emerald-500/40 bg-emerald-500/5 text-emerald-800 hover:bg-emerald-500/10 dark:text-emerald-200" disabled={transactions.some(t => t.needsSplitReview)} onClick={() => setShowAdvance(true)}><ActionWallet />Repayment / advance</Button>}
      {group.status === "active" && <p className="text-sm text-muted-foreground">Record a repayment or advance at any time and keep adding expenses. Start settlement only when the split is finished.</p>}
      <Card>
        <CardHeader>
          <CardTitle>Suggested net settlements</CardTitle>
          <p className="text-sm text-muted-foreground">Suggestions combine everyone’s net balances and may route payment through another member. A recorded repayment or advance affects only its sender and recipient; expense shares stay unchanged.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          {transactions.some(t => t.needsSplitReview) ? (
            <p className="text-sm text-destructive">Review the flagged expenses before using these balances.</p>
          ) : settlementData.outstanding.length === 0 ? (
            <p className="text-sm text-muted-foreground">All settled up!</p>
          ) : (
            settlementData.outstanding.map((debt) => (
              <div
                key={`${debt.fromMemberId}-${debt.toMemberId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3"
              >
                <p className="text-sm">
                  <span className="font-medium">
                    {getMemberDisplayName(members, debt.fromMemberId)}
                  </span>
                  {" owes "}
                  <span className="font-medium">
                    {getMemberDisplayName(members, debt.toMemberId)}
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  <Badge>{formatINR(debt.amountPaise)}</Badge>
                  {((group.status === "active"&&(!participant||space?.collaborative)) || (group.status === "settlement_in_progress"&&!participant)) && (
                    <Button
                      size="sm"
                      onClick={() => setPayment(debt)}
                    >
                      <ActionWallet /> Record payment
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payment history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {settlementData.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            settlementData.history.map((record) => (
              <div key={record.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 text-sm border-b border-border pb-2">
                <span>
                  {getMemberDisplayName(members, record.settlementFromMemberId ?? record.paidByMemberId)}{" "}
                  → {getMemberDisplayName(members, record.settlementToMemberId ?? "")}
                </span>
                <span className="text-muted-foreground">
                  {formatINR(record.amountPaise)} · {formatDateTime(record.transactionDateTime)}
                </span>
                {group.status === "active" && (!participant||space?.collaborative&&record.createdByUid===user?.remoteUid) && isTripRepayment(record) && <div className="flex w-full gap-2 pt-1">
                  <Button variant="outline" size="sm" disabled={transactions.some(t => t.needsSplitReview)} onClick={() => setEditingRepayment(record)}><Pencil />Edit</Button>
                  <Button variant="destructive" size="sm" onClick={() => setDeleteRepayment(record)}><Trash2 />Delete</Button>
                </div>}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {(payment || showAdvance || editingRepayment) && <PaymentDialog repayment={editingRepayment ?? undefined} groupId={groupId} members={members} transactions={transactions} debt={payment ?? undefined} allowAdvance={group.status === "active"} onClose={() => { setPayment(null); setShowAdvance(false); setEditingRepayment(null) }} />}
      <ConfirmationModal open={!!deleteRepayment} onOpenChange={open => { if (!open) setDeleteRepayment(null) }} title="Delete repayment / advance?" description="Remove this recorded transfer and recalculate member balances. Expenses and their shares stay unchanged. This cannot be undone." confirmLabel="Delete repayment" variant="destructive" onConfirm={async () => { if (deleteRepayment) await deleteTripRepayment(deleteRepayment.id); setDeleteRepayment(null) }} />
      <ConfirmationModal
        open={confirmStart}
        onOpenChange={setConfirmStart}
        title="Start settlement?"
        description="This action will lock the split and prevent any future expense, refund, member, or group modifications. Settlement records remain allowed."
        confirmLabel="Start Settlement"
        onConfirm={async () => {
          await startSettlement(groupId)
          setConfirmStart(false)
        }}
      />

      <ConfirmationModal
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel settlement?"
        description="Return the split to active state. Earlier repayments stay recorded. This is only allowed if no new payments were recorded after settlement started."
        confirmLabel="Cancel Settlement"
        onConfirm={async () => {
          await cancelSettlement(groupId)
          setConfirmCancel(false)
        }}
      />
    </div>
  )
}
