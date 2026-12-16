import { NOTIFICATION_LIMIT, type CloudNotification, type SplitInvitation, type FriendConnection } from "./protocol"
export interface NotificationItem extends CloudNotification { invitation?: SplitInvitation; friend?: FriendConnection }
/** Pending consent is workflow state; trimming old update messages must never silently decline it. */
export function notificationFeed(events:CloudNotification[], invitations:SplitInvitation[], friends:FriendConnection[]):NotificationItem[] {
  const pending=invitations.filter(i=>i.status==="pending")
  const incoming=friends.filter(f=>f.status==="incoming")
  const refs=new Set([...pending.map(i=>i.id),...incoming.map(f=>f.id)])
  const feed:NotificationItem[]=events.filter(e=>(!e.referenceId||!refs.has(e.referenceId))&&!(e.kind==="invitation"&&!e.referenceId&&pending.some(i=>e.message.includes(`“${i.name}”`))))
  for(const invitation of pending){
    const event=events.find(e=>e.referenceId===invitation.id)
    feed.push({id:`invitation:${invitation.id}`,kind:"invitation",spaceId:invitation.spaceId,referenceId:invitation.id,message:`${invitation.from} invited you to ${invitation.kind==="savings"?"savings goal":"split"} “${invitation.name}”.`,createdAt:invitation.createdAt??event?.createdAt??"",invitation})
  }
  for(const friend of incoming){
    const event=events.find(e=>e.referenceId===friend.id)
    feed.push({id:`friend:${friend.id}`,kind:"friend-request",referenceId:friend.id,message:`${friend.displayName} sent you a friend request.`,createdAt:friend.updatedAt??event?.createdAt??"",friend})
  }
  return feed.sort((a,b)=>Number(!!b.invitation||!!b.friend)-Number(!!a.invitation||!!a.friend)||b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id)).slice(0,NOTIFICATION_LIMIT)
}
