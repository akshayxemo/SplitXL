import { EntitySyncBadge } from "@/features/cloud/SyncStatus"
import { AmountInput } from "@/components/AmountInput"
import { ChevronLeft as ActionChevronLeft, ChevronRight as ActionChevronRight, Plus as ActionPlus, Save as ActionSave, X as ActionX } from "lucide-react"
import { Archive, ArchiveRestore, Pencil, Trash2, Users, ReceiptText } from "lucide-react"
import { ActionMenu } from "@/components/ActionMenu"
import { StatusBadge } from "@/components/StatusBadge"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { BudgetMeter } from "@/components/BudgetMeter"
import { FocusDialog } from "@/components/FocusDialog"
import { Select } from "@/components/ui/select"
import type { ProjectType } from "@/lib/db"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { formatINR, parseINR } from "@/lib/money"
import { getAccountId, type Group, type GroupStatus } from "@/lib/db"
import { statusLabel } from "@/lib/group-guards"
import { useAuthStore } from "@/stores/auth.store"
import {
  addGroup,
  archiveGroup,
  deleteGroup,
  getArchivedGroups,
  getGroupsForAccount,
  getGroupMembers,
  restoreGroup,
  sumGroupExpenses,
  updateGroup,
} from "@/features/groups/groups.db"
import { getGroupTransactions } from "@/features/transactions/transactions.db"

const PAGE_SIZE = 6

export function GroupsPage() {
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const statusFilter = (searchParams.get("status") as GroupStatus | "all" | "archived") ?? "all"
  const [page, setPage] = useState(0)
  const [showForm, setShowForm] = useState(searchParams.get("new") === "1")
  // The dashboard's creation link is a one-time request, not restorable modal state.
  useEffect(() => {
    if (searchParams.get("new") !== "1") return
    const next = new URLSearchParams(searchParams)
    next.delete("new")
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])
  const [editGroup, setEditGroup] = useState<Group | null>(null)
  const [confirm, setConfirm] = useState<{ type: "archive" | "delete" | "restore"; group: Group } | null>(null)
  const [name, setName] = useState("")
  const [projectType, setProjectType] = useState<ProjectType>("other")
  const [description, setDescription] = useState("")
  const [budget, setBudget] = useState("")
  const [error, setError] = useState<string | null>(null)

  const groupsData = useLiveQuery(async () => {
    const groups =
      statusFilter === "archived"
        ? await getArchivedGroups(accountId)
        : await getGroupsForAccount(accountId, statusFilter === "all" ? undefined : statusFilter)

    return Promise.all(
      groups.map(async (g) => {
        const [transactions, members] = await Promise.all([getGroupTransactions(g.id), getGroupMembers(g.id)])
        return {
          ...g,
          spentPaise: sumGroupExpenses(transactions),
          memberCount: members.filter(m => m.isActive).length,
          expenseCount: transactions.filter(t => t.type === "expense").length,
        }
      })
    )
  }, [accountId, statusFilter])

  const pagedGroups = useMemo(() => {
    if (!groupsData) return []
    const start = page * PAGE_SIZE
    return groupsData.slice(start, start + PAGE_SIZE)
  }, [groupsData, page])

  const totalPages = groupsData ? Math.ceil(groupsData.length / PAGE_SIZE) : 0

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setError("Split name is required.")
      return
    }
    setError(null)
    try {
    const created = await addGroup({
      name,
      projectType,
      description,
      budgetPaise: budget ? parseINR(budget) : undefined,
      createdByAccountId: accountId,
      creatorDisplayName: user.displayName,
    })
    setName("")
    setDescription("")
    setBudget("")
    setShowForm(false)
    navigate(`/groups/${created.id}`)
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create split.") }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault()
    if (!editGroup) return
    setError(null)
    try {
    await updateGroup(editGroup.id, {
      name: name.trim(),
      projectType,
      description: description.trim() || undefined,
      budgetPaise: budget ? parseINR(budget) : undefined,
    })
    setEditGroup(null)
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save split.") }
  }

  async function handleConfirmAction() {
    if (!confirm) return
    if (confirm.type === "archive") await archiveGroup(confirm.group.id)
    if (confirm.type === "delete") await deleteGroup(confirm.group.id)
    if (confirm.type === "restore") await restoreGroup(confirm.group.id)
    setConfirm(null)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="text-2xl font-semibold">Splits</h1>
          <p className="text-muted-foreground">Make plans, share costs, settle easily</p>
        </div>
        <Button onClick={() => { setProjectType("other"); setName(""); setDescription(""); setBudget(""); setShowForm(true) }}><ActionPlus /> New split</Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["all", "active", "settlement_in_progress", "settled", "archived"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={statusFilter === s ? "default" : "outline"}
            onClick={() => {
              setSearchParams(s === "all" ? {} : { status: s })
              setPage(0)
            }}
          >
            {s === "all" ? "All splits" : statusLabel(s)}
          </Button>
        ))}
      </div>

      {(showForm || editGroup) && (
        <FocusDialog open={!!(showForm || editGroup)} onOpenChange={(open) => { if (!open) { setShowForm(false); setEditGroup(null) } }} title={editGroup ? "Edit split" : "New split"}>
            <form onSubmit={editGroup ? handleUpdate : handleCreate} className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Name</Label>
                <Input placeholder="e.g. Weekend in Goa" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <Label>Split type</Label>
                <Select value={projectType} onChange={e => setProjectType(e.target.value as ProjectType)}>
                  <option value="travel">✈️ Travel</option><option value="dining">🍽️ Dining</option><option value="party">🎉 Party</option><option value="other">✨ Other</option>
                </Select>
              </div>
              <div>
                <Label>Budget (₹, optional)</Label>
                <AmountInput label="split budget" placeholder="Optional" value={budget} onValueChange={setBudget} />
              </div>
              <div className="sm:col-span-2">
                <Label>Description</Label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit"><ActionSave /> {editGroup ? "Save" : "Create"}</Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowForm(false)
                    setEditGroup(null)
                  }}
                >
                  <ActionX /> Cancel
                </Button>
              </div>
            </form>
        </FocusDialog>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {!groupsData ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : pagedGroups.length === 0 ? (
          <p className="text-muted-foreground">No splits here yet. Start one for your next shared plan.</p>
        ) : (
          pagedGroups.map((group) => (
            <Card key={group.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 break-words">
                    <CardTitle><Link to={`/groups/${group.id}`} className="hover:text-primary">{({travel: "✈️", dining: "🍽️", party: "🎉", other: "✨"})[group.projectType ?? "other"]} {group.name}</Link></CardTitle>
                  </div>
                  {group.createdByAccountId===accountId && <ActionMenu label={`Actions for ${group.name}`} actions={[
                    ...(group.status === "active" ? [{ label: "Edit split", icon: Pencil, onSelect: () => { setEditGroup(group); setName(group.name); setProjectType(group.projectType ?? "other"); setDescription(group.description ?? ""); setBudget(group.budgetPaise ? String(group.budgetPaise / 100) : "") } }] : []),
                    group.status === "archived"
                      ? { label: "Restore split", icon: ArchiveRestore, onSelect: () => setConfirm({ type: "restore", group }) }
                      : { label: "Archive split", icon: Archive, disabled: group.status === "settlement_in_progress", onSelect: () => setConfirm({ type: "archive", group }) },
                    { label: "Delete split", icon: Trash2, destructive: true, disabled: group.status === "settlement_in_progress", onSelect: () => setConfirm({ type: "delete", group }) },
                  ]} />}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <StatusBadge status={group.status} /><EntitySyncBadge kind="group" entityId={group.id} />
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Users aria-hidden="true" className="size-3.5" /><span className="tabular-nums">{group.memberCount}</span> {group.memberCount === 1 ? "member" : "members"}</span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><ReceiptText aria-hidden="true" className="size-3.5" /><span className="tabular-nums">{group.expenseCount}</span> {group.expenseCount === 1 ? "expense" : "expenses"}</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {group.description && (
                  <p className="text-sm text-muted-foreground">{group.description}</p>
                )}
                <Badge>{formatINR(group.spentPaise)} spent</Badge>
                {group.budgetPaise != null && (
                  <BudgetMeter spent={group.spentPaise} budget={group.budgetPaise} />
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            <ActionChevronLeft /> Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page + 1} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages - 1}
            onClick={() => setPage((p) => p + 1)}
          >
            <ActionChevronRight /> Next
          </Button>
        </div>
      )}

      <ConfirmationModal
        open={!!confirm}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={
          confirm?.type === "delete"
            ? "Delete split?"
            : confirm?.type === "archive"
              ? "Archive split?"
              : "Restore split?"
        }
        description={
          confirm?.type === "delete"
            ? "This will permanently delete the split and all its transactions."
            : confirm?.type === "archive"
              ? "The split will be hidden from active lists but can be restored later."
              : "This split will return to your active list."
        }
        confirmLabel={confirm?.type === "delete" ? "Delete" : confirm?.type === "archive" ? "Archive" : "Restore"}
        variant={confirm?.type === "delete" ? "destructive" : "default"}
        onConfirm={handleConfirmAction}
      />
    </div>
  )
}
