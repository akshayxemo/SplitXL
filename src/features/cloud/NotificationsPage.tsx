import { useEffect, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Link } from "react-router-dom"
import { Bell, Check, X, CheckCheck, RefreshCw, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { listInvitations, refreshConnections, refreshNotifications, respondFriend } from "@/lib/cloud/social"
import { synchronize } from "@/lib/cloud/sync"
import { cloudRequest } from "@/lib/cloud/transport"
import { notificationFeed } from "@/lib/cloud/notification-feed"
import type { CloudNotification } from "@/lib/cloud/protocol"

export function NotificationsPage(){
  const user=useAuthStore(s=>s.user)!,[busy,setBusy]=useState(false),[error,setError]=useState("")
  const feed=useLiveQuery(async()=>{
    const [binding,invitations,friends]=await Promise.all([db.accountBindings.get(user.accountId),db.splitInvitations.where("accountId").equals(user.accountId).toArray(),db.friendConnections.where("accountId").equals(user.accountId).toArray()])
    return notificationFeed(binding?.uid===user.remoteUid?binding?.notifications??[]:[],invitations.filter(i=>i.uid===user.remoteUid),friends.filter(f=>f.uid===user.remoteUid))
  },[user.accountId,user.remoteUid])
  async function refresh(){await Promise.all([refreshConnections(),listInvitations(),refreshNotifications()])}
  async function run(action:()=>Promise<unknown>){setBusy(true);setError("");try{await action()}catch(e){setError(e instanceof Error?e.message:"Could not complete this action. Try again online.")}finally{setBusy(false)}}
  useEffect(()=>{if(user.mode==="cloud"&&navigator.onLine)void refresh().catch(()=>{})},[user.accountId,user.mode])
  return <div className="mx-auto max-w-3xl space-y-6"><header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="flex items-center gap-2 text-3xl font-black"><Bell/>Notifications</h1><p className="mt-2 text-sm text-muted-foreground">Your latest 15 updates and requests. Older update messages are removed automatically.</p></div>{user.mode==="cloud"&&<div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={busy} onClick={()=>run(refresh)}><RefreshCw/>Refresh</Button><Button variant="outline" size="sm" disabled={busy} onClick={()=>run(async()=>{const events=await cloudRequest<CloudNotification[]>("notifications.read");if(useAuthStore.getState().user?.accountId===user.accountId)await db.accountBindings.update(user.accountId,{notifications:events})})}><CheckCheck/>Mark updates read</Button></div>}</header>
    {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
    {user.mode!=="cloud"?<p className="rounded-2xl border bg-card p-6 text-muted-foreground">Cloud notifications are available after account sign-in. Your offline workspace remains available.</p>:!feed?.length?<p className="rounded-2xl border bg-card p-6 text-muted-foreground">You’re all caught up.</p>:<div className="space-y-3">{feed.map(item=><article key={item.id} className={`space-y-3 rounded-2xl border bg-card p-5 ${item.read?"":"border-primary/30"}`}><p className="break-words font-semibold">{item.kind==="invitation"?item.message.replace("Review it in Friends.","Review the invitation here."):item.message}</p>{item.createdAt&&<time className="block text-xs text-muted-foreground" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>}
      {item.invitation&&<><p className="text-sm text-muted-foreground">Accept to see this {item.invitation.kind==="savings"?"savings goal’s":"split’s"} full history. Existing entries and shares remain unchanged. Declining removes your member slot while retaining its history.</p><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>run(async()=>{await cloudRequest("invitations.respond",{id:item.invitation!.id,accept:true});await synchronize();await refresh()})}><Check/>Accept invitation</Button><Button variant="outline" disabled={busy} onClick={()=>run(async()=>{await cloudRequest("invitations.respond",{id:item.invitation!.id,accept:false});await refresh()})}><X/>Decline</Button></div></>}
      {item.friend&&<div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>run(async()=>{await respondFriend(item.friend!,"accept");await refresh()})}><Check/>Accept friend</Button><Button variant="outline" disabled={busy} onClick={()=>run(async()=>{await respondFriend(item.friend!,"decline");await refresh()})}><X/>Decline</Button></div>}
      {!item.invitation&&item.spaceId&&<Link to={item.kind==="invitation"&&item.message.includes("savings goal")?"/vaults":"/groups"} className="inline-flex items-center gap-2 text-sm font-semibold text-primary">View your spaces<ArrowRight className="size-4"/></Link>}
    </article>)}</div>}
  </div>
}
