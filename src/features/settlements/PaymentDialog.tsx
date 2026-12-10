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
export function PaymentDialog({ groupId, members, transactions, debt, repayment, allowAdvance = false, onClose }: {
  groupId: string; members: GroupMember[]; transactions: Transaction[]; debt?: SimplifiedDebt; repayment?: Transaction; allowAdvance?: boolean; onClose: () => void
}) {
  const id = useId()
  const balances = computeNetBalances(transactions.filter(t => t.id !== repayment?.id), members)
  const [from, setFrom] = useState(repayment?.settlementFromMemberId ?? repayment?.paidByMemberId ?? debt?.fromMemberId ?? "")
  const [to, setTo] = useState(repayment?.settlementToMemberId ?? debt?.toMemberId ?? "")
  const [amount, setAmount] = useState(repayment ? String(repayment.amountPaise / 100) : debt ? String(debt.amountPaise / 100) : "")
  const [dateTime, setDateTime] = useState(format(repayment ? new Date(repayment.transactionDateTime) : new Date(), "yyyy-MM-dd'T'HH:mm:ss"))
  const [note, setNote] = useState(repayment?.notes ?? "")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const limit = debt ? debt.amountPaise : Math.max(0, Math.min(-(balances[from] ?? 0), balances[to] ?? 0))
  const amountPaise = parseINR(amount)
  const standing = (balance: number) => balance > 0 ? `is owed ${formatINR(balance)}` : balance < 0 ? `owes ${formatINR(-balance)}` : "is all square"
  return <FocusDialog open onOpenChange={open => { if (!open && !saving) onClose() }} title={repayment ? "Edit repayment / advance" : allowAdvance ? "Record repayment or advance" : "Record payment"}>
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault()
      if (saving) return
      setError("")
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) || !dateTime || Number.isNaN(new Date(dateTime).getTime())) { setError("Enter a valid amount and payment date/time."); return }
      setSaving(true)
      try { await markSettlementPaid({ groupId, ...(repayment ? { repaymentId: repayment.id } : {}), fromMemberId: from, toMemberId: to, amountPaise: parseINR(amount), transactionDateTime: new Date(dateTime).toISOString(), note }); onClose() }
      catch (err) { setError(err instanceof Error ? err.message : "Could not record payment.") }
      finally { setSaving(false) }
    }}>
      <p className="text-sm text-muted-foreground">{allowAdvance ? "Record money already exchanged, even before expenses or above current debt. Extra money becomes credit toward later expenses. The split stays open; spending and the budget stay unchanged." : "Record money already paid between these members. It adjusts balances without adding spending or using the budget."}</p>
      {!allowAdvance && debt ? <p className="text-sm font-semibold">{getMemberDisplayName(members, from)} pays {getMemberDisplayName(members, to)}</p> : <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-from`} className="space-y-2 text-sm font-semibold">Who paid?<Select id={`${id}-from`} value={from} onChange={e => { setFrom(e.target.value); if (to === e.target.value) setTo("") }} required><option value="">Choose member</option>{members.filter(m => allowAdvance || (balances[m.id] ?? 0) < 0).map(m => <option key={m.id} value={m.id}>{m.displayName}{!m.isActive ? " (former member)" : ""}</option>)}</Select></label>
        <label htmlFor={`${id}-to`} className="space-y-2 text-sm font-semibold">Who received it?<Select id={`${id}-to`} value={to} onChange={e => setTo(e.target.value)} required><option value="">Choose member</option>{members.filter(m => m.id !== from && (allowAdvance || (balances[m.id] ?? 0) > 0)).map(m => <option key={m.id} value={m.id}>{m.displayName}{!m.isActive ? " (former member)" : ""}</option>)}</Select></label>
      </div>}
      {!allowAdvance && from && to && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">Up to {formatINR(limit)} can be recorded between these members.</p>}
      {allowAdvance && from && to && from !== to && Number.isSafeInteger(amountPaise) && amountPaise > 0 && <p aria-live="polite" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">After this payment: {getMemberDisplayName(members, from)} {standing((balances[from] ?? 0) + amountPaise)}; {getMemberDisplayName(members, to)} {standing((balances[to] ?? 0) - amountPaise)}. These are net balances across the split.</p>}
      <label htmlFor={`${id}-amount`} className="block space-y-2 text-sm font-semibold">Amount (₹)<AmountInput label="payment amount" id={`${id}-amount`} value={amount} onValueChange={setAmount} required /></label>
      <label htmlFor={`${id}-date`} className="block space-y-2 text-sm font-semibold">Paid on<Input id={`${id}-date`} type="datetime-local" step="1" value={dateTime} onChange={e => setDateTime(e.target.value)} required /></label>
      <label htmlFor={`${id}-note`} className="block space-y-2 text-sm font-semibold">Note (optional)<Textarea id={`${id}-note`} value={note} onChange={e => setNote(e.target.value)} placeholder="Cash, UPI reference, or other details" /></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={onClose}><X />Cancel</Button><Button type="submit" disabled={saving || !from || !to || from === to || (!allowAdvance && limit <= 0)}><Check />{saving ? "Saving…" : repayment ? "Save changes" : "Save payment"}</Button></div>
    </form>
  </FocusDialog>
}
