import { ConfirmationModal } from "@/components/ConfirmationModal"
import { useEffect, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Check, RefreshCw, Search, UserPlus, X, UserRoundCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { db, type Friend } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { listInvitations, refreshConnections, respondFriend } from "@/lib/cloud/social"
import { cloudRequest } from "@/lib/cloud/transport"
import { synchronize } from "@/lib/cloud/sync"
import type { FriendConnection } from "@/lib/cloud/protocol"
import { IdentityDialog } from "./IdentityDialog"

export function FriendAccountAction({ friend, display = "actions" }: { friend: Friend; display?: "status" | "actions" }) {
  const user = useAuthStore((s) => s.user),
    [open, setOpen] = useState(false), [remove,setRemove] = useState(false), [error,setError] = useState("")
  const connection = useLiveQuery(
    () =>
      user?.mode === "cloud"
        ? db.friendConnections
            .where("accountId")
            .equals(user.accountId)
            .filter((c) => c.peerUid === friend.linkedRemoteUid || c.publicId === friend.publicId)
            .first()
        : undefined,
    [friend.linkedRemoteUid, friend.publicId, user?.accountId, user?.mode]
  )
  const connected = connection?.status === "accepted",
    pending = connection?.status === "outgoing"
  if(display === "status") return <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold ${connected ? "border-emerald-500/30 text-emerald-800 dark:text-emerald-200" : "text-muted-foreground"}`}
      >
        {connected && <UserRoundCheck className="size-3" />}
        {connected ? "Connected account" : pending ? "Request sent" : friend.publicId ? "Account found" : "Local contact"}
      </span>
  return (
    <div className="flex flex-wrap items-center gap-2">
      {user?.mode === "cloud" && !connected && !pending && (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Search />
          {friend.email ? "Check for account" : "Link an account"}
        </Button>
      )}
      {connected&&<Button variant="outline" size="sm" onClick={()=>setRemove(true)}><X/>Disconnect</Button>}
      {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
      <ConfirmationModal open={remove} onOpenChange={setRemove} title="Disconnect this friend?" description="Keeps the local contact, notes and historical entries. Existing shared-space invitations and membership are separate." confirmLabel="Disconnect" onConfirm={async()=>{try{if(connection)await respondFriend(connection,"unfriend")}catch(e){setError(e instanceof Error?e.message:"Could not disconnect.");throw e}}}/>
      <IdentityDialog
        open={open}
        onClose={() => setOpen(false)}
        friendId={friend.id}
        initialValue={friend.publicId ?? friend.email ?? ""}
      />
    </div>
  )
}
export function FriendsCloudPanel() {
  const user = useAuthStore((s) => s.user)!,
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  const connections = useLiveQuery(
    () => db.friendConnections.where("accountId").equals(user.accountId).toArray(),
    [user.accountId]
  )
  const invitations =
    useLiveQuery(
      () => db.splitInvitations.where("accountId").equals(user.accountId).toArray(),
      [user.accountId]
    ) ?? []
  const contacts = useLiveQuery(
    () =>
      db.friends
        .where("ownerAccountId")
        .equals(user.accountId)
        .filter((f) => !f.isArchived)
        .toArray(),
    [user.accountId]
  )
  const [linkTo, setLinkTo] = useState<Record<string, string>>({})
  async function refresh() {
    await refreshConnections()
    await listInvitations()
  }
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError("")
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not finish this action.")
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (user.mode === "cloud" && navigator.onLine) void refresh().catch(() => {})
  }, [user.accountId, user.mode])
  if (user.mode !== "cloud")
    return (
      <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
        Local friends work offline. Set up an account in Settings to find registered friends and
        accept shared-split invitations.
      </p>
    )
  const requests = connections?.filter((c) => c.status !== "accepted") ?? []
  async function response(
    connection: FriendConnection,
    action: "accept" | "decline" | "cancel" | "unfriend"
  ) {
    await respondFriend(connection, action, linkTo[connection.id] || undefined)
    await refresh()
  }
  return (
    <Card size="sm">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <CardTitle>Requests & invitations</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run(refresh)}>
            <RefreshCw />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            <UserPlus />
            Find account / scan QR
          </Button>
        </div>
      </CardHeader>
      <CardContent className="max-h-[32rem] space-y-3 overflow-y-auto">
        {requests.length === 0 && !invitations.some((i) => i.status === "pending") && (
          <p className="text-sm text-muted-foreground">
            No pending requests. Finding an account never shares your expense history.
          </p>
        )}
        {requests.map((connection) => (
          <div key={connection.id} className="space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <p className="font-semibold">{connection.displayName}</p>
              <span className="text-xs text-muted-foreground">
                {connection.status === "incoming" ? "Friend request" : "Request sent"}
              </span>
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">
              {connection.publicId}
            </p>
            {connection.status === "incoming" && (
              <label className="block space-y-2 text-sm">
                Link to a saved contact (optional)
                <Select
                  value={linkTo[connection.id] ?? ""}
                  onChange={(e) => setLinkTo({ ...linkTo, [connection.id]: e.target.value })}
                >
                  <option value="">Create a new connected contact</option>
                  {contacts
                    ?.filter((c) => !c.linkedRemoteUid)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.displayName}
                      </option>
                    ))}
                </Select>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {connection.status === "incoming" ? (
                <>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => run(() => response(connection, "accept"))}
                  >
                    <Check />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => run(() => response(connection, "decline"))}
                  >
                    <X />
                    Decline
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(() => response(connection, "cancel"))}
                >
                  <X />
                  Cancel request
                </Button>
              )}
            </div>
          </div>
        ))}
        {invitations
          .filter((i) => i.status === "pending")
          .map((invitation) => (
            <div
              key={invitation.id}
              className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4"
            >
              <p className="font-semibold">{invitation.name}</p>
              <p className="text-sm text-muted-foreground">
                {invitation.from} invited you to view this {invitation.kind === "savings" ? "savings goal’s" : "split’s"} full history and participate when
                collaboration is on.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await cloudRequest("invitations.respond", { id: invitation.id, accept: true })
                      await synchronize()
                      await refresh()
                    })
                  }
                >
                  <Check />
                  Accept invitation
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await cloudRequest("invitations.respond", {
                        id: invitation.id,
                        accept: false
                      })
                      await refresh()
                    })
                  }
                >
                  <X />
                  Decline
                </Button>
              </div>
            </div>
          ))}
        <p className="text-xs text-muted-foreground">Accepted accounts appear in your friends list below, ready to select as members. Disconnect an account from its contact card; historical entries remain.</p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <IdentityDialog
          open={open}
          onClose={() => setOpen(false)}
          onRequested={() => {
            void refresh().catch(() => {})
          }}
        />
      </CardContent>
    </Card>
  )
}
