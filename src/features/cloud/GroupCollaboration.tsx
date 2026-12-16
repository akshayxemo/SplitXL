import { useEffect, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { CloudUpload, Settings2, UserPlus, RefreshCw, Users, ScanLine } from "lucide-react"
import { Link } from "react-router-dom"
import { FocusDialog } from "@/components/FocusDialog"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { db, type Group, type GroupMember, type Vault, type VaultMember } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { beginMigration, migrationChoices, resumeMigration } from "@/lib/cloud/migration"
import { synchronize } from "@/lib/cloud/sync"
import { cloudRequest } from "@/lib/cloud/transport"
import type { CloudHead } from "@/lib/cloud/protocol"
import { SpaceSyncBadge } from "./SyncStatus"
import { IdentityDialog } from "./IdentityDialog"

export function GroupCollaboration({ group, members, savings = false }: { group: Group | Vault; members: (GroupMember | VaultMember)[]; savings?: boolean }) {
  const label = savings ? "savings goal" : "split"
  const active = "status" in group ? group.status === "active" : !group.isArchived
  const ownerAccountId = "createdByAccountId" in group ? group.createdByAccountId : group.ownerAccountId
  const user = useAuthStore((s) => s.user)!,
    [open, setOpen] = useState(false),
    [lookup, setLookup] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("")
  const [memberId, setMemberId] = useState(""),
    [friendPublicId, setFriendPublicId] = useState("")
  const space = useLiveQuery(
    () =>
      db.syncSpaces
        .where("entityId")
        .equals(group.id)
        .filter((s) => s.accountId === user.accountId)
        .first(),
    [group.id, user.accountId]
  )
  const friends = useLiveQuery(
    () =>
      db.friendConnections
        .where("accountId")
        .equals(user.accountId)
        .filter((c) => c.status === "accepted")
        .toArray(),
    [user.accountId]
  )
  useEffect(()=>{
    if(user.mode==="cloud"&&space?.enabled&&navigator.onLine)void synchronize().catch(()=>{})
  },[group.id,user.mode,user.accountId,space?.enabled])
  const owner = space?.role === "owner" || (!space && ownerAccountId === user.accountId)
  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      await action()
      if (success) setMessage(success)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update sharing.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SpaceSyncBadge space={space} />
      {user.mode === "cloud" && owner && (!space?.enabled || space.migrationId) && <Button size="sm" variant="outline" disabled={busy} onClick={()=>run(async()=>{
        if(space?.migrationId){await resumeMigration(space.migrationId);return}
        const choice=(await migrationChoices(user.accountId)).find(c=>c.kind===(savings?"savings":"group")&&c.entityId===group.id)
        if(!choice)throw new Error("Only the owner can upload this space.")
        await beginMigration(user.accountId,[choice])
      },`This ${label} is synced privately. Future changes sync automatically; members are not invited by this action.`)}><CloudUpload/>{busy?"Uploading…":space?.migrationId?"Resume upload":`Sync this ${label}`}</Button>}
      {!open&&(message||error)&&<p role={error?"alert":"status"} className={`basis-full text-sm ${error?"text-destructive":"text-primary"}`}>{error||message}</p>}
      {space?.enabled && (
        <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          <Users className="size-3.5" />
          {space.collaborative ? "Collaboration on" : "Owner-only editing"}
        </span>
      )}
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Settings2 />
        Sharing
      </Button>
      <FocusDialog open={open} onOpenChange={setOpen} title={savings ? "Savings goal sharing" : "Split sharing"}>
        <div className="space-y-4">
          {user.mode !== "cloud" ? (
            <>
              <p className="text-sm text-muted-foreground">
                This is a device-only {label}. Named members and all offline features remain
                available. Set up an account to share it with registered users.
              </p>
              <Button render={<Link to="/settings#account-sync" />}>
                <CloudUpload />
                Set up account and sync
              </Button>
            </>
          ) : !space?.enabled ? (
            <>
              <p className="text-sm text-muted-foreground">
                Upload this {label} privately before inviting anyone. All existing member IDs, saved
                shares and payment history are preserved.
              </p>
              {owner && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const choice = (await migrationChoices(user.accountId)).find(
                        (c) => c.kind === (savings ? "savings" : "group") && c.entityId === group.id
                      )
                      if (!choice) throw new Error("Only the split owner can publish this split.")
                      await beginMigration(user.accountId, [choice])
                    }, "Private cloud copy ready. You can now enable collaboration.")
                  }
                >
                  <CloudUpload />
                  Enable cloud sync for this {label}
                </Button>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {owner
                  ? `You own this ${label}. Participants can add entries and correct only their own entries. You manage membership and settings.`
                  : "The owner manages membership and settings. While collaboration is on, you can add entries and correct those you created."}
              </p>
              {space.error && (
                <p className="text-sm text-amber-800 dark:text-amber-200">{space.error}</p>
              )}
              {owner && (
                <label className="block space-y-2 text-sm font-semibold">
                  Participant editing
                  <Select
                    value={space.collaborative ? "on" : "off"}
                    disabled={busy || !active}
                    onChange={(e) => {
                      const enabled = e.target.value === "on"
                      void run(async () => {
                        await synchronize()
                        const head = await cloudRequest<CloudHead>("spaces.collaborate", {
                          spaceId: space.id,
                          enabled
                        })
                        await db.syncSpaces.update(space.id, { collaborative: head.collaborative })
                      })
                    }}
                  >
                    <option value="off">Off — owner-only editing</option>
                    <option value="on">On — accepted participants can contribute</option>
                  </Select>
                  <span className="block text-xs font-normal text-muted-foreground">
                    Turning editing off keeps accepted members' read access. Remove a member to
                    revoke their server access.
                  </span>
                </label>
              )}
              {owner && space.collaborative && active && (
                <div className="space-y-3 rounded-xl border p-4">
                  <p className="text-sm font-semibold">Invite an accepted friend</p>
                  <p className="text-xs text-muted-foreground">
                    Link their existing member slot to preserve its history. They must accept a
                    separate invitation before seeing this {label}.
                  </p>
                  <label className="block space-y-2 text-sm">
                    Existing member
                    <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                      <option value="">Choose member</option>
                      {members
                        .filter((m) => m.isActive && m.linkedRemoteUid !== user.remoteUid)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName}
                            {m.linkedRemoteUid ? " · account linked" : " · name-only"}
                          </option>
                        ))}
                    </Select>
                  </label>
                  <label className="block space-y-2 text-sm">
                    Connected friend
                    <Select
                      value={friendPublicId}
                      onChange={(e) => setFriendPublicId(e.target.value)}
                    >
                      <option value="">Choose accepted friend</option>
                      {friends?.map((f) => (
                        <option key={f.id} value={f.publicId}>
                          {f.displayName} · {f.publicId}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={busy || !memberId || !friendPublicId}
                      onClick={() =>
                        run(async () => {
                          await synchronize()
                          await cloudRequest("spaces.invite", {
                            spaceId: space.id,
                            memberId,
                            publicId: friendPublicId
                          })
                          await synchronize()
                        }, "Split invitation sent. Their access starts only after acceptance.")
                      }
                    >
                      <UserPlus />
                      Send invitation
                    </Button>
                    <Button variant="outline" onClick={() => setLookup(true)}>
                      <ScanLine />
                      Find account / scan QR
                    </Button>
                  </div>
                </div>
              )}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => run(synchronize, "Sync checked.")}
              >
                <RefreshCw />
                Refresh {label}
              </Button>
            </>
          )}
          {message && (
            <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </FocusDialog>
      <IdentityDialog open={lookup} onClose={() => setLookup(false)} />
    </div>
  )
}
export function MemberAccountBadge({ member }: { member: { linkedRemoteUid?: string } }) {
  return (
    <span
      className={`ml-2 inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${member.linkedRemoteUid ? "border-emerald-500/30 text-emerald-800 dark:text-emerald-200" : "text-muted-foreground"}`}
    >
      {member.linkedRemoteUid ? "Account linked" : "Name-only"}
    </span>
  )
}
