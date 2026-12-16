import { Pagination } from "@/components/Pagination"
import { FriendAccountAction, FriendsCloudPanel } from "@/features/cloud/FriendsCloudPanel"
import { Archive as ActionArchive, ArchiveRestore as ActionArchiveRestore, Save as ActionSave, UserPlus as ActionUserPlus, X as ActionX } from "lucide-react"
import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Archive, Edit2, Eye, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { StatusBadge } from "@/components/StatusBadge"
import { FocusDialog } from "@/components/FocusDialog"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { getAccountId } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import {
  addFriend,
  archiveFriend,
  deleteFriend,
  getFriends,
  restoreFriend,
  updateFriend,
} from "@/features/friends/friends.db"
import type { Friend } from "@/lib/db"

interface EditState {
  id: string
  displayName: string
  email: string
  phone: string
  notes: string
}

export function FriendsPage() {
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const [page,setPage]=useState(0)
  const [showArchived, setShowArchived] = useState(false)

  const [showAdd, setShowAdd] = useState(false)
  const [adding, setAdding] = useState(false)

  // Add form state
  const [displayName, setDisplayName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [notes, setNotes] = useState("")
  const [addError, setAddError] = useState<string | null>(null)

  // Edit state
  const [editState, setEditState] = useState<EditState | null>(null)
  const [editError, setEditError] = useState<string | null>(null)

  // View state
  const [viewFriend, setViewFriend] = useState<Friend | null>(null)

  // Delete state
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const friends = useLiveQuery(() => getFriends(accountId, showArchived), [accountId, showArchived])

  const currentPage=Math.min(page,Math.max(0,Math.ceil((friends?.length??0)/10)-1))

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (adding) return
    setAdding(true)
    setAddError(null)
    try {
      await addFriend({ ownerAccountId: accountId, displayName, email, phone, notes })
      setDisplayName("")
      setEmail("")
      setPhone("")
      setNotes("")
      setShowAdd(false)
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Failed to add friend.")
    } finally { setAdding(false) }
  }

  function startEdit(friend: Friend) {
    setEditState({
      id: friend.id,
      displayName: friend.displayName,
      email: friend.email ?? "",
      phone: friend.phone ?? "",
      notes: friend.notes ?? "",
    })
    setEditError(null)
    setViewFriend(null)
  }

  async function handleEditSave(e: React.FormEvent) {
    e.preventDefault()
    if (!editState) return
    setEditError(null)
    try {
      await updateFriend(editState.id, {
        displayName: editState.displayName,
        email: editState.email,
        phone: editState.phone,
        notes: editState.notes,
      })
      setEditState(null)
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to update friend.")
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="text-2xl font-semibold">Friends</h1>
          <p className="text-muted-foreground">Global contact list for group members</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setShowArchived((v) => !v)}>
          <ActionArchive /> {showArchived ? "Hide Archived" : "Show Archived"}
        </Button>
        <Button onClick={() => { setDisplayName(""); setEmail(""); setPhone(""); setNotes(""); setAddError(null); setViewFriend(null); setEditState(null); setShowAdd(true) }}><ActionUserPlus />Add friend</Button>
        </div>
      </div>

      <FriendsCloudPanel />
      <FocusDialog open={showAdd} onOpenChange={open => { if (!adding) setShowAdd(open) }} title="Add friend">
          <p className="mb-4 text-sm text-muted-foreground">Add a name and at least one contact method: email or phone.</p>
          <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="friend-displayName">Name</Label>
              <Input id="friend-displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </div>
            <div>
              <Label htmlFor="friend-email">Email</Label>
              <Input id="friend-email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="friend-phone">Phone</Label>
              <Input id="friend-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="friend-notes">Notes</Label>
              <Textarea id="friend-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            {addError && <p className="text-sm text-destructive sm:col-span-2">{addError}</p>}
            <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" disabled={adding} onClick={() => setShowAdd(false)}><ActionX />Cancel</Button>
              <Button type="submit" disabled={adding}><ActionUserPlus />{adding ? "Adding…" : "Add friend"}</Button>
            </div>
          </form>
      </FocusDialog>

      <div className="space-y-2">
        {(friends ?? []).slice(currentPage*10,currentPage*10+10).map((friend) => (
          <div key={friend.id} className="space-y-0">
            <Card size="sm">
              <CardContent className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 py-4">
                <div className="min-w-0 flex-1 basis-40 break-words">
                  <p className="font-medium">{friend.displayName}</p><FriendAccountAction friend={friend} display="status" />
                  <p className="text-sm text-muted-foreground">
                    {[friend.email, friend.phone].filter(Boolean).join(" · ") || "No contact info"}
                  </p>
                  {friend.notes && <p className="text-xs text-muted-foreground mt-1">{friend.notes}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <FriendAccountAction friend={friend}/>
                  {friend.isArchived && <StatusBadge status="archived" />}
                  <Button size="icon-sm" variant="ghost" aria-label="View friend" onClick={() => setViewFriend(viewFriend?.id === friend.id ? null : friend)}>
                    <Eye className="size-4" />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Edit friend" onClick={() => startEdit(friend)}>
                    <Edit2 className="size-4" />
                  </Button>
                  {friend.isArchived ? (
                    <Button size="sm" variant="outline" onClick={() => restoreFriend(friend.id)}><ActionArchiveRestore /> Restore</Button>
                  ) : (
                    <Button size="icon-sm" variant="ghost" aria-label="Archive friend" onClick={() => archiveFriend(friend.id)}>
                      <Archive className="size-4" />
                    </Button>
                  )}
                  <Button size="icon-sm" variant="destructive" aria-label="Delete friend" onClick={() => setDeleteId(friend.id)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* View detail panel */}
            {viewFriend?.id === friend.id && (
              <Card size="sm" className="border-t-0 rounded-t-none bg-muted/40">
                <CardContent className="py-4 grid gap-1 text-sm">
                  <p className="font-semibold mb-1">Friend Details</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                    <span className="text-muted-foreground">Name</span>
                    <span>{friend.displayName}</span>
                    <span className="text-muted-foreground">Email</span>
                    <span>{friend.email || "—"}</span>
                    <span className="text-muted-foreground">Phone</span>
                    <span>{friend.phone || "—"}</span>
                    <span className="text-muted-foreground">Notes</span>
                    <span>{friend.notes || "—"}</span>
                    <span className="text-muted-foreground">Status</span>
                    <span>{friend.isArchived ? "Archived" : "Active"}</span>
                    <span className="text-muted-foreground">Created</span>
                    <span>{new Date(friend.createdAt).toLocaleDateString()}</span>
                  </div>
                  <Button size="sm" variant="ghost" className="w-fit mt-2" onClick={() => setViewFriend(null)}>
                    <ActionX /> Close
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Editing stays separate from the list and the add-friend draft. */}
            {editState?.id === friend.id && (
              <FocusDialog open={!!editState} onOpenChange={open => { if (!open) setEditState(null) }} title="Edit friend">
                  <form onSubmit={handleEditSave} className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label>Name</Label>
                      <Input
                        value={editState.displayName}
                        onChange={(e) => setEditState({ ...editState, displayName: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <Label>Email</Label>
                      <Input
                        value={editState.email}
                        onChange={(e) => setEditState({ ...editState, email: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>Phone</Label>
                      <Input
                        value={editState.phone}
                        onChange={(e) => setEditState({ ...editState, phone: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label>Notes</Label>
                      <Textarea
                        value={editState.notes}
                        onChange={(e) => setEditState({ ...editState, notes: e.target.value })}
                      />
                    </div>
                    {editError && <p className="text-sm text-destructive sm:col-span-2">{editError}</p>}
                    <div className="flex gap-2 sm:col-span-2">
                      <Button type="submit" size="sm"><ActionSave /> Save</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditState(null)}><ActionX /> Cancel</Button>
                    </div>
                  </form>
              </FocusDialog>
            )}
          </div>
        ))}
      </div>

      <Pagination page={currentPage} total={friends?.length??0} size={10} onChange={setPage} label="friends"/>
      <ConfirmationModal
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete friend?"
        description="This contact will be removed and any connected friendship disconnected. Historical split and savings members and entries stay in place."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (deleteId) await deleteFriend(deleteId)
          setDeleteId(null)
        }}
      />
    </div>
  )
}
