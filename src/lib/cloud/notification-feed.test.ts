import { expect, it } from "vitest"
import { notificationFeed } from "./notification-feed"
it("shows at most fifteen items and presents one actionable invitation rather than a duplicate message",()=>{
  const events=Array.from({length:20},(_,i)=>({id:`e${i}`,message:`Update ${i}`,createdAt:new Date(2026,0,i+1).toISOString(),read:true}))
  const invitation={id:"invite",spaceId:"space",name:"Trip",from:"Owner",toUid:"peer",status:"pending" as const,createdAt:"2026-12-01T00:00:00.000Z"}
  const feed=notificationFeed([...events,{id:"message",referenceId:"invite",message:"Invited",createdAt:invitation.createdAt}], [invitation],[])
  expect(feed).toHaveLength(15)
  expect(feed[0].invitation?.id).toBe("invite")
  expect(feed.some(item=>item.id==="message")).toBe(false)
})
