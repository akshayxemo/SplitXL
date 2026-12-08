import { AmountInput } from "@/components/AmountInput"
import { useId, useState } from "react"
import { format } from "date-fns"
import { Check, X } from "lucide-react"
import { FocusDialog } from "@/components/FocusDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { GroupMember, SimplifiedDebt, Transaction } from "@/lib/db"
import { computeNetBalances, getMemberDisplayName } from "@/lib/settlement"
import { formatINR, parseINR } from "@/lib/money"
import { markSettlementPaid } from "@/features/settlements/settlements.db"

/** Mounted for each action so an old payment draft cannot leak into the next. */
export function PaymentDialog({ groupId, members, transactions, debt, onClose }: {
  groupId: string; members: GroupMember[]; transactions: Transaction[]; debt?: SimplifiedDebt; onClose: () => void
}) {
  const id = useId()
  const balances = computeNetBalances(transactions, members)
  const [from, setFrom] = useState(debt?.fromMemberId ?? "")
  const [to, setTo] = useState(debt?.toMemberId ?? "")
  const [amount, setAmount] = useState(debt ? String(debt.amountPaise / 100) : "")
  const [dateTime, setDateTime] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm:ss"))
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const limit = debt ? debt.amountPaise : Math.max(0, Math.min(-(balances[from] ?? 0), balances[to] ?? 0))
  return <FocusDialog open onOpenChange={open => { if (!open && !saving) onClose() }} title={debt ? "Record payment" : "Record repayment"}>
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault()
      if (saving) return
      setError("")
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) || !dateTime || Number.isNaN(new Date(dateTime).getTime())) { setError("Enter a valid amount and payment date/time."); return }
      setSaving(true)
      try { await markSettlementPaid({ groupId, fromMemberId: from, toMemberId: to, amountPaise: parseINR(amount), transactionDateTime: new Date(dateTime).toISOString(), note }); onClose() }
      catch (err) { setError(err instanceof Error ? err.message : "Could not record payment.") }
      finally { setSaving(false) }
    }}>
      <p className="text-sm text-muted-foreground">Record money already returned by a member. This reduces balances without adding spending or using the budget. Active splits stay open for expenses.</p>
      {!debt && !members.some(m => (balances[m.id] ?? 0) < 0) && <p role="status" className="rounded-xl border p-3 text-sm">Everyone is currently even. Add shared expenses before recording a repayment.</p>}
      {debt ? <p className="text-sm font-semibold">{getMemberDisplayName(members, from)} pays {getMemberDisplayName(members, to)}</p> : <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-from`} className="space-y-2 text-sm font-semibold">Who paid?<Select id={`${id}-from`} value={from} onChange={e => setFrom(e.target.value)} required><option value="">Choose member</option>{members.filter(m => (balances[m.id] ?? 0) < 0).map(m => <option key={m.id} value={m.id}>{m.displayName}{!m.isActive ? " (former member)" : ""}</option>)}</Select></label>
        <label htmlFor={`${id}-to`} className="space-y-2 text-sm font-semibold">Who received it?<Select id={`${id}-to`} value={to} onChange={e => setTo(e.target.value)} required><option value="">Choose member</option>{members.filter(m => (balances[m.id] ?? 0) > 0).map(m => <option key={m.id} value={m.id}>{m.displayName}{!m.isActive ? " (former member)" : ""}</option>)}</Select></label>
      </div>}
      {from && to && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">Up to {formatINR(limit)} can be recorded between these members.</p>}
      <label htmlFor={`${id}-amount`} className="block space-y-2 text-sm font-semibold">Amount (₹)<AmountInput label="payment amount" id={`${id}-amount`} value={amount} onValueChange={setAmount} required /></label>
      <label htmlFor={`${id}-date`} className="block space-y-2 text-sm font-semibold">Paid on<Input id={`${id}-date`} type="datetime-local" step="1" value={dateTime} onChange={e => setDateTime(e.target.value)} required /></label>
      <label htmlFor={`${id}-note`} className="block space-y-2 text-sm font-semibold">Note (optional)<Textarea id={`${id}-note`} value={note} onChange={e => setNote(e.target.value)} placeholder="Cash, UPI reference, or other details" /></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={onClose}><X />Cancel</Button><Button type="submit" disabled={saving || !from || !to || limit <= 0}><Check />{saving ? "Saving…" : "Save payment"}</Button></div>
    </form>
  </FocusDialog>
}
