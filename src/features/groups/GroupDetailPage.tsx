import { prepareSharedSpace, inviteConnectedMember } from "@/lib/cloud/sharing"
import { GroupCollaboration, MemberAccountBadge } from "@/features/cloud/GroupCollaboration"
import { IdentityDialog } from "@/features/cloud/IdentityDialog"
import { ScanLine } from "lucide-react"
import { AmountInput } from "@/components/AmountInput"
import { deleteTripRepayment } from "@/features/settlements/settlements.db"
import { PaymentDialog } from "@/features/settlements/PaymentDialog"
import { SplitAnalytics } from "@/features/insights/SplitAnalytics"
import { CalendarDays as ActionCalendarDays, Check as ActionCheck, Eye as ActionEye, Pencil as ActionPencil, Plus as ActionPlus, Save as ActionSave, UserMinus as ActionUserMinus, UserPlus as ActionUserPlus, X as ActionX } from "lucide-react"
import { useState } from "react"
import { useParams, Link } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { ArrowLeft, ArrowLeftRight, Users, ReceiptText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { BudgetMeter } from "@/components/BudgetMeter"
import { StatusBadge } from "@/components/StatusBadge"
import { FocusDialog } from "@/components/FocusDialog"
import { computeShares, validateSplitData } from "@/lib/settlement"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { DateTimePickerModal, formatDateTime } from "@/components/DateTimePickerModal"
import { TransactionTimeline } from "@/components/TransactionTimeline"
import { db, getAccountId, type SplitData, type Transaction } from "@/lib/db"
import { isGroupLocked } from "@/lib/group-guards"
import { formatINR, parseINR } from "@/lib/money"
import { useAuthStore } from "@/stores/auth.store"
import { formatCategoryLabel, getCategoriesForUser } from "@/features/categories/categories.db"
import {
  addGroupExpense,
  addGroupMember,
  addGroupMemberFromFriend,
  deleteGroupExpense,
  getGroupMembers,
  removeGroupMember,
  sumGroupExpenses,
  updateGroupExpense,
  updateGroupMember,
} from "@/features/groups/groups.db"
import { getFriends } from "@/features/friends/friends.db"
import { getGroupTransactions, reviewTransactionAllocation, addHistoricalMemberForReview } from "@/features/transactions/transactions.db"
import { SettlementsPanel } from "@/features/settlements/SettlementsPanel"

type SplitMode = SplitData["method"]
type MemberAddMode = "friend" | "new" | "save_friend"

export function GroupDetailPage() {
  const { id: groupId } = useParams<{ id: string }>()
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const [addingMember,setAddingMember]=useState(false)
  const [tab, setTab] = useState<"expenses" | "members" | "settlements" | "analytics">("expenses")
  const [showPaymentForm, setShowPaymentForm] = useState(false)
  const [editingRepayment, setEditingRepayment] = useState<Transaction | null>(null)
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [showMemberForm, setShowMemberForm] = useState(false)
  const [showAccountLookup,setShowAccountLookup] = useState(false)
  const cloudSpace = useLiveQuery(()=>groupId?db.syncSpaces.where("entityId").equals(groupId).filter(s=>s.accountId===accountId).first():undefined,[groupId,accountId])
  const [reviewTx, setReviewTx] = useState<Transaction | null>(null)
  const [reviewPayer, setReviewPayer] = useState("")
  const [reviewShares, setReviewShares] = useState<Record<string, string>>({})
  const [reviewError, setReviewError] = useState("")
  const [historicalName, setHistoricalName] = useState("")
  const [showDateTimePicker, setShowDateTimePicker] = useState(false)
  const [memberMode, setMemberMode] = useState<MemberAddMode>("new")
  const [memberName, setMemberName] = useState("")
  const [memberEmail, setMemberEmail] = useState("")
  const [memberPhone, setMemberPhone] = useState("")
  const [selectedFriendId, setSelectedFriendId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [editingTxId, setEditingTxId] = useState<string | null>(null)

  // Member view/edit/remove state
  const [viewMemberId, setViewMemberId] = useState<string | null>(null)
  const [editMemberId, setEditMemberId] = useState<string | null>(null)
  const [editMemberName, setEditMemberName] = useState("")
  const [editMemberEmail, setEditMemberEmail] = useState("")
  const [editMemberPhone, setEditMemberPhone] = useState("")
  const [editMemberError, setEditMemberError] = useState<string | null>(null)
  const [removeMemberId, setRemoveMemberId] = useState<string | null>(null)

  const emptyExpenseForm = {
    title: "",
    amount: "",
    categoryId: "",
    transactionDateTime: new Date().toISOString(),
    notes: "",
    paidByMemberId: "",
    splitMode: "equal_all" as SplitMode,
    selectedMembers: [] as string[],
    manualShares: {} as Record<string, string>,
    percentageShares: {} as Record<string, string>,
  }

  const [expenseForm, setExpenseForm] = useState(emptyExpenseForm)

  const data = useLiveQuery(async () => {
    if (!groupId) return null
    const [group, members, transactions] = await Promise.all([
      db.groups.get(groupId),
      getGroupMembers(groupId),
      getGroupTransactions(groupId),
    ])
    if(group&&group.createdByAccountId!==accountId&&!members.some(m=>m.linkedAccountId===accountId&&m.isActive))return {group:undefined,members:[],transactions:[],spent:0}
    return { group, members, transactions, spent: sumGroupExpenses(transactions) }
  }, [groupId,accountId])

  const categories = useLiveQuery(
    () => (groupId ? getCategoriesForUser(accountId, groupId) : []),
    [accountId, groupId]
  )

  const friends = useLiveQuery(() => getFriends(accountId), [accountId])

  if (!groupId || !data) return <p className="text-muted-foreground">Loading...</p>
  if (!data.group) return <p className="text-destructive">Split not found.</p>

  const { group } = data
  const participant = cloudSpace?.enabled && cloudSpace.role === "participant"
  const participantReadOnly = participant && !cloudSpace.collaborative
  const activeMembers = data.members.filter((m) => m.isActive)
  const expenseCount = data.transactions.filter(t => t.type === "expense").length
  const repaymentCount = data.transactions.filter(t => t.type === "settlement_payment").length
  const refundCount = data.transactions.filter(t => t.type === "refund").length
  const locked = isGroupLocked(group)
  const creatorMember = activeMembers.find((m) => m.linkedAccountId === accountId)

  function buildSplitData(): SplitData {
    switch (expenseForm.splitMode) {
      case "equal_all":
        return { method: "equal_all" }
      case "equal_selected":
        return { method: "equal_selected", memberIds: expenseForm.selectedMembers }
      case "manual": {
        const shares: Record<string, number> = {}
        for (const [mid, val] of Object.entries(expenseForm.manualShares)) {
          shares[mid] = val.trim() === "" ? 0 : /^\d+(?:\.\d{1,2})?$/.test(val.trim()) ? parseINR(val) : Number.NaN
        }
        return { method: "manual", shares }
      }
      case "percentage": {
        const shares: Record<string, number> = {}
        for (const [mid, val] of Object.entries(expenseForm.percentageShares)) {
          shares[mid] = val.trim() === "" ? 0 : Number(val)
        }
        return { method: "percentage", shares }
      }
    }
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const amountPaise = parseINR(expenseForm.amount)
    const paidByMemberId = expenseForm.paidByMemberId || creatorMember?.id || activeMembers[0]?.id
    if (!expenseForm.title.trim() || amountPaise <= 0 || !paidByMemberId) {
      setError("Fill in a description, amount, and payer.")
      return
    }
    try {
      const payload = {
        groupId: groupId!,
        title: expenseForm.title,
        amountPaise,
        categoryId: expenseForm.categoryId || undefined,
        transactionDateTime: expenseForm.transactionDateTime,
        notes: expenseForm.notes,
        paidByMemberId,
        splitData: buildSplitData(),
      }
      if (editingTxId) {
        await updateGroupExpense(editingTxId, payload)
        setEditingTxId(null)
      } else {
        await addGroupExpense(payload)
      }
      setShowExpenseForm(false)
      setExpenseForm(emptyExpenseForm)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expense.")
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault()
    if (addingMember) return
    setAddingMember(true)
    setError(null)
    try {
      if (memberMode === "friend") {
        if (!selectedFriendId) throw new Error("Select a friend.")
        const friend = await db.friends.get(selectedFriendId)
        if (friend?.linkedRemoteUid) await prepareSharedSpace("group", groupId!)
        const previous = friend?.linkedRemoteUid ? await db.groupMembers.where("groupId").equals(groupId!).filter(m => m.isActive && m.linkedRemoteUid === friend.linkedRemoteUid).first() : undefined
        const member = previous ?? await addGroupMemberFromFriend({ groupId: groupId!, friendId: selectedFriendId })
        if (friend?.linkedRemoteUid && friend.publicId) await inviteConnectedMember("group", groupId!, member.id, friend.publicId)
      } else {
        await addGroupMember({
          groupId: groupId!,
          displayName: memberName,
          email: memberEmail || undefined,
          phone: memberPhone || undefined,
          saveAsFriend: memberMode === "save_friend",
          ownerAccountId: accountId,
        })
      }
      setMemberName("")
      setMemberEmail("")
      setMemberPhone("")
      setSelectedFriendId("")
      setShowMemberForm(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add member.")
    } finally { setAddingMember(false) }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Link to="/groups" aria-label="Back to splits" className="inline-flex size-10 shrink-0 items-center justify-center rounded-md hover:bg-muted">
          <ArrowLeft className="size-4" />
        </Link>
        <div className="min-w-0 flex-1 break-words">
          <h1 className="text-2xl font-semibold">{group.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {group.description && <p className="text-muted-foreground">{group.description}</p>}
            <StatusBadge status={group.status} />
          </div>
        </div>
      </div>

      <Card size="sm">
        <CardContent className="py-4">
          <div className="flex flex-wrap gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Total Spent</p>
              <p className="text-lg font-semibold">{formatINR(data.spent)}</p>
            </div>
            {group.budgetPaise != null && (
              <div className="flex-1 min-w-[200px]">
                <BudgetMeter spent={data.spent} budget={group.budgetPaise} />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <GroupCollaboration group={group} members={data.members} />
      <div className="flex gap-1 overflow-x-auto border-b border-border">
        {(["expenses", "members", "settlements", "analytics"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-label={t === "expenses" ? `Expenses (${expenseCount})` : t === "members" ? `Members (${activeMembers.length})` : undefined}
            onClick={() => setTab(t)}
            className={`shrink-0 px-3 py-3 text-sm capitalize ${tab === t ? "border-b-2 border-primary font-medium" : "text-muted-foreground"}`}
          >
            {t}
            {(t === "expenses" || t === "members") && <span aria-hidden="true" className={`ml-2 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${tab === t ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{t === "expenses" ? expenseCount : activeMembers.length}</span>}
          </button>
        ))}
      </div>

      {data.transactions.some(t => t.needsSplitReview) && <p role="alert" className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">Some older expenses need their shares reviewed. Expand each flagged expense and select “Review shares” before relying on these balances.</p>}

      {tab === "expenses" && (
        <div className="space-y-4">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"><ReceiptText aria-hidden="true" className="size-4" /><span>{expenseCount} {expenseCount === 1 ? "expense" : "expenses"}</span>{repaymentCount > 0 && <span>· {repaymentCount} {repaymentCount === 1 ? "repayment" : "repayments"}</span>}{refundCount > 0 && <span>· {refundCount} {refundCount === 1 ? "refund" : "refunds"}</span>}</p>
          {!locked && group.status !== "archived" && !participantReadOnly && (
            <div className="flex flex-wrap gap-2"><Button
              onClick={() => {
                setError(null)
                setShowExpenseForm(true)
                setEditingTxId(null)
                setExpenseForm({
                  ...emptyExpenseForm,
                  paidByMemberId: creatorMember?.id ?? "",
                })
              }}
            >
              <ActionPlus /> Add expense
            </Button><Button variant="outline" className="border-emerald-500/40 bg-emerald-500/5 text-emerald-800 hover:bg-emerald-500/10 dark:text-emerald-200" disabled={data.transactions.some(t => t.needsSplitReview)} onClick={() => setShowPaymentForm(true)}><ArrowLeftRight />Repayment / advance</Button></div>
          )}

          {(showPaymentForm || editingRepayment) && <PaymentDialog repayment={editingRepayment ?? undefined} allowAdvance groupId={groupId} members={data.members} transactions={data.transactions} onClose={() => { setShowPaymentForm(false); setEditingRepayment(null) }} />}
          {showExpenseForm && (
            <FocusDialog open={showExpenseForm} onOpenChange={setShowExpenseForm} title={editingTxId ? "Edit expense" : "Add an expense"}>
                <form onSubmit={handleAddExpense} className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Description</Label>
                    <Input placeholder="e.g. Dinner" value={expenseForm.title} onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })} />
                  </div>
                  <div>
                    <Label>Amount (₹)</Label>
                    <AmountInput label="expense amount" placeholder="0.00" value={expenseForm.amount} onValueChange={amount => setExpenseForm({ ...expenseForm, amount })} />
                  </div>
                  <div>
                    <Label>Paid By</Label>
                    <Select
                      value={expenseForm.paidByMemberId}
                      onChange={(e) => setExpenseForm({ ...expenseForm, paidByMemberId: e.target.value })}
                    >
                      {activeMembers.map((m) => (
                        <option key={m.id} value={m.id}>{m.displayName}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Split Method</Label>
                    <Select
                      value={expenseForm.splitMode}
                      onChange={(e) => setExpenseForm({ ...expenseForm, splitMode: e.target.value as SplitMode })}
                    >
                      <option value="equal_all">Equal (All Members)</option>
                      <option value="equal_selected">Equal (Selected)</option>
                      <option value="manual">Manual</option>
                      <option value="percentage">Percentage</option>
                    </Select>
                  </div>
                  {expenseForm.splitMode === "equal_selected" && (
                    <div className="sm:col-span-2 space-y-2">
                      <Label>Select Members</Label>
                      {activeMembers.map((m) => (
                        <label key={m.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={expenseForm.selectedMembers.includes(m.id)}
                            onChange={(e) => {
                              const ids = e.target.checked
                                ? [...expenseForm.selectedMembers, m.id]
                                : expenseForm.selectedMembers.filter((id) => id !== m.id)
                              setExpenseForm({ ...expenseForm, selectedMembers: ids })
                            }}
                          />
                          {m.displayName}
                        </label>
                      ))}
                    </div>
                  )}
                  {expenseForm.splitMode === "manual" && (
                    <div className="sm:col-span-2 grid gap-2 sm:grid-cols-2">
                      {activeMembers.map((m) => (
                        <div key={m.id}>
                          <Label>{m.displayName} (₹)</Label>
                          <AmountInput
                            label={`${m.displayName}'s share`}
                            value={expenseForm.manualShares[m.id] ?? ""}
                            onValueChange={(value) =>
                              setExpenseForm({
                                ...expenseForm,
                                manualShares: { ...expenseForm.manualShares, [m.id]: value },
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  {expenseForm.splitMode === "percentage" && (
                    <div className="sm:col-span-2 grid gap-2 sm:grid-cols-2">
                      {activeMembers.map((m) => (
                        <div key={m.id}>
                          <Label>{m.displayName} (%)</Label>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            value={expenseForm.percentageShares[m.id] ?? ""}
                            onChange={(e) =>
                              setExpenseForm({
                                ...expenseForm,
                                percentageShares: { ...expenseForm.percentageShares, [m.id]: e.target.value },
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <div>
                    <Label>Category (optional)</Label>
                    <Select value={expenseForm.categoryId} onChange={(e) => setExpenseForm({ ...expenseForm, categoryId: e.target.value })}>
                      <option value="">Select...</option>
                      {(categories ?? []).map((c) => (
                        <option key={c.id} value={c.id}>{formatCategoryLabel(c)}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Date & Time</Label>
                    <Button type="button" variant="outline" className="w-full justify-start" onClick={() => setShowDateTimePicker(true)}>
                      <ActionCalendarDays /> {formatDateTime(expenseForm.transactionDateTime)}
                    </Button>
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Notes (optional)</Label>
                    <Textarea value={expenseForm.notes} onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })} />
                  </div>
                  {(() => {
                    const amount = parseINR(expenseForm.amount)
                    const split = buildSplitData()
                    const issue = validateSplitData(amount, split, activeMembers.map(m => m.id))
                    if (issue) return <p className="text-sm text-muted-foreground sm:col-span-2">{expenseForm.amount ? issue : "Enter an amount to preview everyone’s share."}</p>
                    const shares = computeShares({ type: "expense", amountPaise: amount, splitData: split } as import("@/lib/db").Transaction, activeMembers)
                    return <div className="rounded-xl bg-muted p-4 sm:col-span-2"><p className="mb-2 text-sm font-bold">Each person’s share</p>{activeMembers.filter(m => shares[m.id] > 0).map(m => <div className="flex justify-between text-sm" key={m.id}><span>{m.displayName}</span><strong>{formatINR(shares[m.id])}</strong></div>)}</div>
                  })()}
                  {group.budgetPaise != null && parseINR(expenseForm.amount) > 0 && <div className="sm:col-span-2"><BudgetMeter label="Budget after saving" budget={group.budgetPaise} spent={data.spent + (editingTxId && data.transactions.find(t => t.id === editingTxId)?.type === "refund" ? 0 : parseINR(expenseForm.amount) - (data.transactions.find(t => t.id === editingTxId)?.amountPaise ?? 0))} /></div>}
                  {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
                  <div className="flex gap-2 sm:col-span-2">
                    <Button type="submit"><ActionSave /> Save</Button>
                    <Button type="button" variant="outline" onClick={() => setShowExpenseForm(false)}><ActionX /> Cancel</Button>
                  </div>
                </form>
      <DateTimePickerModal
        open={showDateTimePicker}
        onOpenChange={setShowDateTimePicker}
        value={expenseForm.transactionDateTime}
        onChange={(iso) =>
          setExpenseForm({ ...expenseForm, transactionDateTime: iso })
        }
      />
            </FocusDialog>
          )}

          <TransactionTimeline
            transactions={data.transactions}
            members={data.members}
            categories={categories ?? []}
            groupReadOnly={locked || group.status === "archived" || group.status === "settled" || Boolean(participantReadOnly)}
            canEditTransaction={tx=>!participant||tx.createdByUid===user.remoteUid}
            onReview={(tx) => { setReviewTx(tx); setReviewPayer(data.members.some(m => m.id === tx.paidByMemberId) ? tx.paidByMemberId : ""); setReviewShares({}); setReviewError(""); setHistoricalName("") }}
            onEdit={(tx) => {
              if (tx.type === "settlement_payment") { setEditingRepayment(tx); return }
              setError(null)
              setEditingTxId(tx.id)
              setShowExpenseForm(true)
              setExpenseForm({
                title: tx.title,
                amount: String(tx.amountPaise / 100),
                categoryId: tx.categoryId ?? "",
                transactionDateTime: tx.transactionDateTime,
                notes: tx.notes ?? "",
                paidByMemberId: tx.paidByMemberId,
                splitMode: tx.splitMethod ?? "equal_all",
                selectedMembers: tx.splitData?.method === "equal_selected" ? tx.splitData.memberIds : [],
                manualShares:
                  tx.splitData?.method === "manual"
                    ? Object.fromEntries(Object.entries(tx.splitData.shares).map(([k, v]) => [k, String(v / 100)]))
                    : {},
                percentageShares:
                  tx.splitData?.method === "percentage"
                    ? Object.fromEntries(Object.entries(tx.splitData.shares).map(([k, v]) => [k, String(v)]))
                    : {},
              })
            }}
            onDelete={(tx) => tx.type === "settlement_payment" ? deleteTripRepayment(tx.id) : deleteGroupExpense(tx.id)}
          />
        </div>
      )}

      <IdentityDialog open={showAccountLookup} onClose={()=>setShowAccountLookup(false)} />
      {tab === "members" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Users aria-hidden="true" className="size-4" /><span>{activeMembers.length} {activeMembers.length === 1 ? "member" : "members"}</span></p>
            {!locked && group.status !== "archived" && !participant && <Button onClick={() => { setError(null); setShowMemberForm(true) }}><ActionUserPlus /> Add person</Button>}
          </div>
          <FocusDialog open={showMemberForm} onOpenChange={setShowMemberForm} title="Add a person">
                <form onSubmit={handleAddMember} className="space-y-3"><p className="text-xs text-muted-foreground">A connected friend triggers cloud sharing and an invitation to this split’s full history. They must accept before accessing it. Named members stay offline.</p>
                  {user.mode==="cloud"&&<Button type="button" variant="outline" onClick={()=>setShowAccountLookup(true)}><ScanLine />Find account / scan QR</Button>}
                  <div className="flex flex-wrap gap-2">
                    {(["friend", "new", "save_friend"] as const).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        size="sm"
                        variant={memberMode === mode ? "default" : "outline"}
                        onClick={() => setMemberMode(mode)}
                      >
                        {mode === "friend" ? "Select Friend" : mode === "new" ? "New Member" : "New + Save as Friend"}
                      </Button>
                    ))}
                  </div>
                  {memberMode === "friend" ? (
                    <div className="space-y-2 max-h-64 overflow-y-auto rounded-md border border-border p-2">
                      {(friends ?? []).length === 0 ? (
                        <p className="text-sm text-muted-foreground px-2 py-1">No friends found. Add friends first.</p>
                      ) : (
                        (friends ?? []).map((f) => {
                          const contactLine = [f.email, f.phone].filter(Boolean).join(" · ")
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setSelectedFriendId(f.id)}
                              className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors border ${
                                selectedFriendId === f.id
                                  ? "border-primary bg-primary/10"
                                  : "border-transparent hover:bg-muted"
                              }`}
                            >
                              <span className="font-medium">{f.displayName}{f.linkedRemoteUid?" · Connected account":" · Local contact"}</span>
                              {contactLine && (
                                <span className="block text-xs text-muted-foreground">{contactLine}</span>
                              )}
                            </button>
                          )
                        })
                      )}
                    </div>
                  ) : (
                    <>
                      <Input placeholder="Name" value={memberName} onChange={(e) => setMemberName(e.target.value)} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input placeholder="Email (optional)" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} />
                        <Input placeholder="Phone (optional)" value={memberPhone} onChange={(e) => setMemberPhone(e.target.value)} />
                      </div>
                    </>
                  )}
                  {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                  <Button type="submit" disabled={addingMember}><ActionUserPlus />{addingMember?"Adding…":"Add person"}</Button>
                </form>
          </FocusDialog>
          {activeMembers.map((m) => {
            const linkedFriend = friends?.find((f) => f.id === m.linkedFriendId)
            return (
              <Card key={m.id} size="sm">
                <CardContent className="py-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                    <div className="min-w-0 flex-1 basis-36 break-words">
                      <span className="font-medium">{m.displayName}</span><MemberAccountBadge member={m} />
                      {(m.email || m.phone) && (
                        <p className="text-xs text-muted-foreground">{[m.email, m.phone].filter(Boolean).join(" · ")}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setViewMemberId(viewMemberId === m.id ? null : m.id)
                          setEditMemberId(null)
                        }}
                      >
                        <ActionEye /> {viewMemberId === m.id ? "Hide" : "View"}
                      </Button>
                      {!locked && group.status !== "archived" && !participant && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditMemberId(m.id)
                            setEditMemberName(m.displayName)
                            setEditMemberEmail(m.email ?? "")
                            setEditMemberPhone(m.phone ?? "")
                            setEditMemberError(null)
                            setViewMemberId(null)
                          }}
                        >
                          <ActionPencil /> Edit
                        </Button>
                      )}
                      {m.linkedAccountId !== accountId && !locked && group.status !== "archived" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setRemoveMemberId(m.id)}
                        >
                          <ActionUserMinus /> Remove
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* View detail panel */}
                  {viewMemberId === m.id && editMemberId !== m.id && (
                    <div className="border-t border-border pt-3 grid gap-1 text-sm">
                      <div className="grid grid-cols-[120px_1fr] gap-1">
                        <span className="text-muted-foreground">Name</span>
                        <span>{m.displayName}</span>
                      </div>
                      <div className="grid grid-cols-[120px_1fr] gap-1">
                        <span className="text-muted-foreground">Email</span>
                        <span>{m.email ?? <span className="italic text-muted-foreground">—</span>}</span>
                      </div>
                      <div className="grid grid-cols-[120px_1fr] gap-1">
                        <span className="text-muted-foreground">Phone</span>
                        <span>{m.phone ?? <span className="italic text-muted-foreground">—</span>}</span>
                      </div>
                      <div className="grid grid-cols-[120px_1fr] gap-1">
                        <span className="text-muted-foreground">Linked Friend</span>
                        <span>
                          {linkedFriend
                            ? linkedFriend.displayName
                            : <span className="italic text-muted-foreground">Not linked</span>}
                        </span>
                      </div>
                      <div className="grid grid-cols-[120px_1fr] gap-1">
                        <span className="text-muted-foreground">Added</span>
                        <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  )}

                  {/* Inline edit form */}
                  {editMemberId === m.id && (
                    <form
                      className="border-t border-border pt-3 space-y-2"
                      onSubmit={async (e) => {
                        e.preventDefault()
                        setEditMemberError(null)
                        try {
                          await updateGroupMember(m.id, {
                            displayName: editMemberName.trim(),
                            email: editMemberEmail.trim() || undefined,
                            phone: editMemberPhone.trim() || undefined,
                          })
                          setEditMemberId(null)
                        } catch (err) {
                          setEditMemberError(err instanceof Error ? err.message : "Failed to update member.")
                        }
                      }}
                    >
                      <div className="grid gap-2 sm:grid-cols-3">
                        <div>
                          <Label>Name</Label>
                          <Input
                            value={editMemberName}
                            onChange={(e) => setEditMemberName(e.target.value)}
                            required
                          />
                        </div>
                        <div>
                          <Label>Email</Label>
                          <Input
                            value={editMemberEmail}
                            onChange={(e) => setEditMemberEmail(e.target.value)}
                            placeholder="optional"
                          />
                        </div>
                        <div>
                          <Label>Phone</Label>
                          <Input
                            value={editMemberPhone}
                            onChange={(e) => setEditMemberPhone(e.target.value)}
                            placeholder="optional"
                          />
                        </div>
                      </div>
                      {editMemberError && <p className="text-sm text-destructive">{editMemberError}</p>}
                      <div className="flex gap-2">
                        <Button type="submit" size="sm"><ActionSave /> Save</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditMemberId(null)}><ActionX /> Cancel</Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {tab === "analytics" && <SplitAnalytics group={group} members={data.members} transactions={data.transactions} categories={categories ?? []} />}

      {tab === "settlements" && (
        <SettlementsPanel groupId={groupId} members={data.members} transactions={data.transactions} />
      )}

      <FocusDialog open={!!reviewTx} onOpenChange={open => { if (!open) setReviewTx(null) }} title="Review expense shares">
        {reviewTx && <form className="space-y-4" onSubmit={async e => {
          e.preventDefault()
          const shares = Object.fromEntries(data.members.map(m => {
            const value = (reviewShares[m.id] ?? "").trim()
            return [m.id, value === "" ? 0 : /^\d+(?:\.\d{1,2})?$/.test(value) ? parseINR(value) : Number.NaN]
          }))
          try { await reviewTransactionAllocation(reviewTx.id, reviewPayer, shares); setReviewTx(null) }
          catch (err) { setReviewError(err instanceof Error ? err.message : "Could not save shares.") }
        }}>
          <p className="text-sm text-muted-foreground">{reviewTx.title} · {formatINR(reviewTx.amountPaise)}. Enter the original amount each person owed, including people who have since left. The amounts must add up to the expense total.</p>
          <p className="text-sm text-muted-foreground">This may change balances. A settled split with a remaining balance will return to settlement; an archived split stays archived until restored.</p>
          <label className="block text-sm font-medium">Paid by<Select value={reviewPayer} onChange={e => setReviewPayer(e.target.value)}><option value="">Choose a person</option>{data.members.map(m => <option value={m.id} key={m.id}>{m.displayName}{m.isActive ? "" : " (former member)"}</option>)}</Select></label>
          {data.members.map(m => <label key={m.id} className="block text-sm font-medium">{m.displayName}{m.isActive ? "" : " (former member)"} · share (₹)<AmountInput label={`${m.displayName}'s reviewed share`} value={reviewShares[m.id] ?? ""} onValueChange={value => setReviewShares({ ...reviewShares, [m.id]: value })} /></label>)}
          <div className="rounded-xl bg-muted p-3"><label className="block text-sm font-medium">Missing a person?<Input value={historicalName} onChange={e => setHistoricalName(e.target.value)} placeholder="Person’s name" /></label><Button type="button" variant="outline" className="mt-2" onClick={async () => { try { await addHistoricalMemberForReview(groupId, historicalName); setHistoricalName(""); setReviewError("") } catch (err) { setReviewError(err instanceof Error ? err.message : "Could not add person.") } }}><ActionUserPlus /> Add former member</Button><p className="mt-2 text-xs text-muted-foreground">Added for historical records only.</p></div>
          {reviewError && <p role="alert" className="text-sm text-destructive">{reviewError}</p>}
          <Button type="submit"><ActionCheck /> Save reviewed shares</Button>
        </form>}
      </FocusDialog>



      {/* Remove member confirmation modal */}
      <ConfirmationModal
        open={!!removeMemberId}
        onOpenChange={(open) => !open && setRemoveMemberId(null)}
        title="Remove member?"
        description="This will remove the member from the split. Their expenses will remain."
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={async () => {
          if (removeMemberId) await removeGroupMember(removeMemberId)
          setRemoveMemberId(null)
        }}
      />
    </div>
  )
}
