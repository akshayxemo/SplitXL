import { AmountInput } from "@/components/AmountInput"
import { CalendarDays as ActionCalendarDays, Check as ActionCheck, Plus as ActionPlus, RotateCcw as ActionRotateCcw, Save as ActionSave, X as ActionX } from "lucide-react"
import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Pencil, Trash2, SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { FocusDialog } from "@/components/FocusDialog"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { DateTimePickerModal, formatDateTime, isoToDateString } from "@/components/DateTimePickerModal"
import { db, getAccountId } from "@/lib/db"
import { formatINR, parseINR } from "@/lib/money"
import { useAuthStore } from "@/stores/auth.store"
import { getCategoriesForUser } from "@/features/categories/categories.db"
import {
  addPersonalExpense,
  deletePersonalExpense,
  updatePersonalExpense,
  type ExpenseFilters,
} from "@/features/expenses/expenses.db"
import { formatCategoryLabel } from "@/features/categories/categories.db"

const emptyForm = {
  title: "",
  amount: "",
  categoryId: "",
  notes: "",
}

export function ExpensesPage() {
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const [filters, setFilters] = useState<ExpenseFilters>({})
  const [draftFilters, setDraftFilters] = useState<ExpenseFilters>({})
  const [showFilters, setShowFilters] = useState(false)
  const [dateFilterMode, setDateFilterMode] = useState("all")
  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const [form, setForm] = useState(emptyForm)
  const [editId, setEditId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [showDateTimePicker, setShowDateTimePicker] = useState(false)
  const [transactionDateTime, setTransactionDateTime] = useState(new Date().toISOString())

  const categories = useLiveQuery(() => getCategoriesForUser(accountId), [accountId])

  const expenses = useLiveQuery(async () => {
    let list = await db.personalExpenses.where("ownerAccountId").equals(accountId).toArray()

    if (filters.categoryId) list = list.filter((e) => e.categoryId === filters.categoryId)
    if (filters.month) {
      const [y, m] = filters.month.split("-").map(Number)
      const start = `${y}-${String(m).padStart(2, "0")}-01`
      const endDay = new Date(y, m, 0).getDate()
      const end = `${y}-${String(m).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`
      list = list.filter((e) => e.date >= start && e.date <= end)
    }
    if (filters.year) list = list.filter((e) => e.date.startsWith(`${filters.year}-`))
    if (filters.startDate) list = list.filter((e) => e.date >= filters.startDate!)
    if (filters.endDate) list = list.filter((e) => e.date <= filters.endDate!)

    return list.sort((a, b) => b.date.localeCompare(a.date))
  }, [accountId, filters])

  const categoryMap = Object.fromEntries((categories ?? []).map((c) => [c.id, formatCategoryLabel(c)]))
  const total = (expenses ?? []).reduce((s, e) => s + e.amountPaise, 0)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!form.title.trim()) {
      setError("Title is required.")
      return
    }
    if (!form.categoryId) {
      setError("Category is required.")
      return
    }

    const amountPaise = parseINR(form.amount)
    if (amountPaise <= 0) {
      setError("Enter a valid amount.")
      return
    }

    try {
      if (editId) {
        await updatePersonalExpense(editId, {
          title: form.title.trim(),
          amountPaise,
          categoryId: form.categoryId,
          date: isoToDateString(transactionDateTime),
          transactionDateTime,
          notes: form.notes.trim() || undefined,
        })
      } else {
        await addPersonalExpense({
          ownerAccountId: accountId,
          title: form.title.trim(),
          amountPaise,
          categoryId: form.categoryId,
          date: isoToDateString(transactionDateTime),
          transactionDateTime,
          notes: form.notes.trim() || undefined,
        })
      }
      setForm(emptyForm)
      setEditId(null)
      setShowForm(false)
    } catch {
      setError("Failed to save expense.")
    }
  }

  function startEdit(expense: NonNullable<typeof expenses>[number]) {
    setEditId(expense.id)
    setForm({
      title: expense.title,
      amount: (expense.amountPaise / 100).toFixed(2),
      categoryId: expense.categoryId,
      notes: expense.notes ?? "",
    })
    setTransactionDateTime(expense.transactionDateTime)
    setShowForm(true)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="text-2xl font-semibold">Personal Expenses</h1>
          <p className="text-muted-foreground">Total: {formatINR(total)}</p>
        </div>
        <Button onClick={() => { setShowForm(true); setEditId(null); setForm(emptyForm); setTransactionDateTime(new Date().toISOString()); setError(null) }}>
          <ActionPlus /> Add Expense
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{expenses?.length ?? 0} expenses{activeFilterCount ? " · Filtered results" : " · All time"}</p>
        <div className="flex items-center gap-2">
          {activeFilterCount > 0 && <Button variant="ghost" size="sm" onClick={() => setFilters({})}><ActionX /> Clear filters</Button>}
          <Button variant="outline" size="sm" onClick={() => { setDraftFilters({ ...filters }); setDateFilterMode(filters.month ? "month" : filters.year ? "year" : filters.startDate || filters.endDate ? "range" : "all"); setShowFilters(true) }}><SlidersHorizontal className="size-4" />Filters{activeFilterCount > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{activeFilterCount}</span>}</Button>
        </div>
      </div>
      <FocusDialog open={showFilters} onOpenChange={setShowFilters} title="Filter personal expenses">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); setFilters(draftFilters); setShowFilters(false) }}>
          <div>
            <Label>Category</Label>
            <Select
              value={draftFilters.categoryId ?? ""}
              onChange={(e) =>
                setDraftFilters((f) => ({ ...f, categoryId: e.target.value || undefined }))
              }
            >
              <option value="">All</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>{formatCategoryLabel(c)}</option>
              ))}
            </Select>
          </div>
          <div><Label>Date period</Label><Select value={dateFilterMode} onChange={e => { setDateFilterMode(e.target.value); setDraftFilters(f => ({ categoryId: f.categoryId })) }}><option value="all">All time</option><option value="month">Specific month</option><option value="year">Specific year</option><option value="range">Date range</option></Select></div>
          {dateFilterMode === "month" && (<>
          <div>
            <Label>Month</Label>
            <Input
              type="month"
              value={draftFilters.month ?? ""}
              onChange={(e) => setDraftFilters((f) => ({ ...f, month: e.target.value || undefined }))}
            />
          </div>
          </>)}
          {dateFilterMode === "year" && (<>
          <div>
            <Label>Year</Label>
            <Input
              type="number"
              placeholder="e.g. 2026"
              value={draftFilters.year ?? ""}
              onChange={(e) => setDraftFilters((f) => ({ ...f, year: e.target.value || undefined }))}
            />
          </div>
          </>)}
          {dateFilterMode === "range" && (<>
          <div>
            <Label>From</Label>
            <Input
              type="date"
              value={draftFilters.startDate ?? ""}
              onChange={(e) => setDraftFilters((f) => ({ ...f, startDate: e.target.value || undefined }))}
            />
          </div>
          <div>
            <Label>To</Label>
            <Input
              type="date"
              min={draftFilters.startDate}
              value={draftFilters.endDate ?? ""}
              onChange={(e) => setDraftFilters((f) => ({ ...f, endDate: e.target.value || undefined }))}
            />
          </div>

          </>)}
          <div className="grid grid-cols-2 gap-2 border-t pt-4 sm:col-span-2 sm:flex sm:justify-end">
            <Button type="button" variant="ghost" onClick={() => { setDraftFilters({}); setDateFilterMode("all") }}><ActionRotateCcw /> Reset</Button>
            <Button type="button" variant="outline" onClick={() => setShowFilters(false)}><ActionX /> Cancel</Button>
            <Button className="col-span-2" type="submit"><ActionCheck /> Apply filters</Button>
          </div>
        </form>
      </FocusDialog>

      {showForm && (
        <FocusDialog open={showForm} onOpenChange={setShowForm} title={editId ? "Edit expense" : "Add personal expense"}>
            <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Title</Label>
                <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <Label>Amount (₹)</Label>
                <AmountInput label="personal expense amount" value={form.amount} onValueChange={amount => setForm({ ...form, amount })} />
              </div>
              <div>
                <Label>Category</Label>
                <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="">Select...</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>{formatCategoryLabel(c)}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Date & Time</Label>
            <Button type="button" variant="outline" className="w-full justify-start" onClick={() => setShowDateTimePicker(true)}>
              <ActionCalendarDays /> {formatDateTime(transactionDateTime)}
            </Button>
          </div>
              <div className="sm:col-span-2">
                <Label>Notes</Label>
                <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
              {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit"><ActionSave /> {editId ? "Update" : "Save"}</Button>
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}><ActionX /> Cancel</Button>
              </div>
            </form>
      <DateTimePickerModal
        open={showDateTimePicker}
        onOpenChange={setShowDateTimePicker}
        value={transactionDateTime}
        onChange={setTransactionDateTime}
      />
        </FocusDialog>
      )}

      <div className="space-y-2">
        {!expenses ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : expenses.length === 0 ? (
          <p className="text-muted-foreground">No expenses found.</p>
        ) : (
          expenses.map((expense) => (
            <Card key={expense.id} size="sm">
              <CardContent className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-40 break-words">
                  <p className="font-medium">{expense.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {expense.date} · {categoryMap[expense.categoryId] ?? "Unknown"}
                  </p>
                  {expense.notes && <p className="text-xs text-muted-foreground">{expense.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{formatINR(expense.amountPaise)}</Badge>
                  <Button variant="ghost" size="icon-sm" aria-label="Edit expense" onClick={() => startEdit(expense)}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="destructive" size="icon-sm" aria-label="Delete expense" onClick={() => setDeleteId(expense.id)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <ConfirmationModal
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete expense?"
        description="This expense will be permanently removed."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (deleteId) await deletePersonalExpense(deleteId)
          setDeleteId(null)
        }}
      />


    </div>
  )
}
