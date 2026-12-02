import { Pencil as ActionPencil, Plus as ActionPlus, Save as ActionSave, X as ActionX } from "lucide-react"
import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Archive, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { FocusDialog } from "@/components/FocusDialog"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { getAccountId, type CategoryScope } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import {
  addCategory,
  archiveCategory,
  deleteCategory,
  formatCategoryLabel,
  getCategoriesForUser,
  updateCategory,
} from "@/features/categories/categories.db"

export function CategoriesPage() {
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState("")
  const [emoji, setEmoji] = useState("📁")
  const [scope, setScope] = useState<CategoryScope>("personal")
  const [error, setError] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editEmoji, setEditEmoji] = useState("")

  const categories = useLiveQuery(() => getCategoriesForUser(accountId), [accountId])

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setError("Name is required.")
      return
    }
    if (saving) return
    setError(null)
    setSaving(true)
    try {
    await addCategory({ name, emoji, scope, ownerAccountId: scope === "personal" ? accountId : undefined })
    setName("")
    setEmoji("📁")
    setShowAdd(false)
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create category.") }
    finally { setSaving(false) }
  }

  function handleEditOpen(id: string, currentName: string, currentEmoji: string) {
    setError(null)
    setShowAdd(false)
    setEditId(id)
    setEditName(currentName)
    setEditEmoji(currentEmoji)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-48"><h1 className="text-2xl font-semibold">Categories</h1>
        <p className="text-muted-foreground">Manage global and personal categories</p></div>
        <Button onClick={() => { setName(""); setEmoji("📁"); setScope("personal"); setError(null); setEditId(null); setShowAdd(true) }}><ActionPlus />Add category</Button>
      </div>

      <FocusDialog open={showAdd} onOpenChange={open => { if (!saving) setShowAdd(open) }} title="Add category">
          <form onSubmit={handleAdd} className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="category-emoji">Emoji</Label>
              <Input id="category-emoji" value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={4} />
            </div>
            <div>
              <Label htmlFor="category-name">Name</Label>
              <Input id="category-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="category-scope">Scope</Label>
              <Select id="category-scope" value={scope} onChange={(e) => setScope(e.target.value as CategoryScope)}>
                <option value="personal">Personal</option>
                <option value="global">Global</option>
              </Select>
            </div>
            {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setShowAdd(false)}><ActionX />Cancel</Button>
              <Button type="submit" disabled={saving}><ActionPlus />{saving ? "Adding…" : "Add category"}</Button>
            </div>
          </form>
      </FocusDialog>

      <div className="space-y-2">
        {!categories ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : (
          categories.map((cat) => (
            <Card key={cat.id} size="sm">
              <CardContent className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 py-4">
                <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-3 break-words">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{formatCategoryLabel(cat)}</span><Badge variant="outline">{cat.scope}</Badge></div>
                    {cat.scope === "global" && <p className="mt-1 text-xs text-muted-foreground">System category</p>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEditOpen(cat.id, cat.name, cat.emoji ?? "📁")}
                  >
                    <ActionPencil /> Edit
                  </Button>
                  {cat.scope !== "global" ? (
                    <>
                      <Button variant="ghost" size="icon-sm" aria-label="Archive category" onClick={() => archiveCategory(cat.id)}>
                        <Archive className="size-4" />
                      </Button>
                      <Button
                        variant="destructive"
                        size="icon-sm"
                        aria-label="Delete category"
                        onClick={() => setDeleteId(cat.id)}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <FocusDialog open={!!editId} onOpenChange={open => { if (!saving && !open) setEditId(null) }} title="Edit category">
        {editId && <form className="grid gap-4 sm:grid-cols-2" onSubmit={async e => {
          e.preventDefault()
          if (!editName.trim()) { setError("Name is required."); return }
          if (saving) return
          setSaving(true)
          setError(null)
          try { await updateCategory(editId, { name: editName.trim(), emoji: editEmoji }); setEditId(null) }
          catch (err) { setError(err instanceof Error ? err.message : "Could not save category.") }
          finally { setSaving(false) }
        }}>
          <div><Label htmlFor="edit-category-emoji">Emoji</Label><Input id="edit-category-emoji" value={editEmoji} onChange={e => setEditEmoji(e.target.value)} maxLength={4} /></div>
          <div><Label htmlFor="edit-category-name">Name</Label><Input id="edit-category-name" value={editName} onChange={e => setEditName(e.target.value)} required /></div>
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setEditId(null)}><ActionX />Cancel</Button>
            <Button type="submit" disabled={saving}><ActionSave />{saving ? "Saving…" : "Save"}</Button>
          </div>
        </form>}
      </FocusDialog>

      <ConfirmationModal
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete category?"
        description="This category will be permanently removed."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (deleteId) await deleteCategory(deleteId)
          setDeleteId(null)
        }}
      />
    </div>
  )
}
