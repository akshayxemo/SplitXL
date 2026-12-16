import { useNotifications } from "@/lib/cloud/use-notifications"
import { useState } from "react"
import { Bell, CheckCheck, Users } from "lucide-react"
import { Link } from "react-router-dom"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { cloudRequest } from "@/lib/cloud/transport"
import type { CloudNotification } from "@/lib/cloud/protocol"
import { FocusDialog } from "@/components/FocusDialog"
import { Button } from "@/components/ui/button"

export function NotificationDot({ count }: { count: number }) {
  return count > 0 ? <span aria-label={`${count} notifications`} className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">{count > 99 ? "99+" : count}</span> : null
}
export function Notifications({ showLabel = false, onNavigate }: { showLabel?: boolean; onNavigate?: () => void }) {
  const summary = useNotifications(), user = useAuthStore(s => s.user)
  const [open, setOpen] = useState(false), [error, setError] = useState("")
  if (user?.mode !== "cloud") return null
  return <>
    <Button variant="ghost" size="sm" aria-label={`Notifications${summary?.count ? `, ${summary.count} unread` : ""}`} onClick={() => setOpen(true)}><Bell />{showLabel && <span>Notifications</span>}<NotificationDot count={summary?.count ?? 0} /></Button>
    <FocusDialog open={open} onOpenChange={setOpen} title="Notifications">
      <div className="space-y-4">
        <Button variant="outline" render={<Link to="/friends" onClick={() => {setOpen(false);onNavigate?.()}} />}><Users />Review requests & invitations</Button>
        <p className="text-sm text-muted-foreground">{summary?.requests ?? 0} friend requests · {summary?.invites ?? 0} split / savings invitations awaiting your response.</p>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {!summary?.events.length && <p className="text-sm text-muted-foreground">You’re all caught up.</p>}
          {summary?.events.slice().reverse().map(event => <div key={event.id} className={`rounded-xl border p-3 ${event.read ? "" : "border-primary/30 bg-primary/5"}`}><p className="text-sm">{event.message}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(event.createdAt).toLocaleString()}</p></div>)}
        </div>
        <Button variant="outline" onClick={async () => {
          try {
            const events = await cloudRequest<CloudNotification[]>("notifications.read")
            if (useAuthStore.getState().user?.remoteUid === user.remoteUid) await db.accountBindings.update(user.accountId, { notifications: events })
          } catch (e) { setError(e instanceof Error ? e.message : "Could not mark notifications read.") }
        }}><CheckCheck />Mark updates read</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </FocusDialog>
  </>
}
