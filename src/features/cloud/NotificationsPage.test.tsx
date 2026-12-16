import { act } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { expect,it,vi } from "vitest"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { NotificationsPage } from "./NotificationsPage"
const mocks=vi.hoisted(()=>({request:vi.fn(),sync:vi.fn()}))
vi.mock("@/lib/cloud/transport",()=>({cloudRequest:mocks.request}))
vi.mock("@/lib/cloud/sync",()=>({synchronize:mocks.sync}))
vi.mock("@/lib/cloud/social",()=>({listInvitations:vi.fn(),refreshConnections:vi.fn(),refreshNotifications:vi.fn(),respondFriend:vi.fn()}))
it("offers invitation responses on a full page without routing through Friends",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  await db.delete();await db.open()
  useAuthStore.getState().setUser({accountId:"a",deviceId:"d",displayName:"Sam",mode:"cloud",remoteUid:"peer"})
  const invitation={id:"invite",accountId:"a",uid:"peer",spaceId:"group-g",name:"Trip",from:"Owner",toUid:"peer",status:"pending" as const,createdAt:new Date().toISOString()}
  await db.splitInvitations.put(invitation)
  mocks.request.mockImplementation(async(_action:string,body:{id:string;accept:boolean})=>{await db.splitInvitations.update(body.id,{status:body.accept?"accepted":"declined"})})
  const host=document.createElement("div");document.body.append(host);const root=createRoot(host)
  try{
    await act(async()=>root.render(<MemoryRouter><NotificationsPage/></MemoryRouter>))
    await vi.waitFor(async()=>{await act(async()=>{});expect(host.textContent).toContain("Accept invitation")})
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    const decline=[...host.querySelectorAll("button")].find(b=>b.textContent==="Decline")!
    await act(async()=>decline.click())
    expect(mocks.request).toHaveBeenCalledWith("invitations.respond",{id:"invite",accept:false})
    await act(async()=>{await db.splitInvitations.put({...invitation,id:"retry"})})
    await vi.waitFor(async()=>{await act(async()=>{});expect(host.textContent).toContain("Accept invitation")})
    const accept=[...host.querySelectorAll("button")].find(b=>b.textContent==="Accept invitation")!
    await act(async()=>accept.click())
    expect(mocks.request).toHaveBeenCalledWith("invitations.respond",{id:"retry",accept:true})
    await vi.waitFor(async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))});expect(mocks.sync).toHaveBeenCalled()})
  }finally{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()}
})
