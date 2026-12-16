import { act } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { CloudError } from "@/lib/cloud/protocol"
import { AccountSyncPanel } from "./AccountSyncPanel"
const mocks=vi.hoisted(()=>({listener:null as null|((value:{uid:string;emailVerified:boolean}|null)=>void),request:vi.fn()}))
vi.mock("@/lib/cloud/firebase",()=>({firebaseConfigured:true,observeCloudAuth:(listener:typeof mocks.listener)=>{mocks.listener=listener;listener?.({uid:"remote",emailVerified:true});return ()=>{mocks.listener=null}},cloudAuth:vi.fn(),restoredCloudUser:vi.fn()}))
vi.mock("@/lib/cloud/transport",()=>({cloudRequest:mocks.request}))
vi.mock("@/lib/cloud/sync",()=>({retryCloudSync:vi.fn(),removeCloudSpace:vi.fn(),resolveOperation:vi.fn()}))
vi.mock("./CloudLoginDialog",()=>({CloudLoginDialog:()=>null}))
vi.mock("./IdentityDialog",()=>({AccountQRDialog:()=>null}))
it("hides reconnect for a valid account and offers it for missing or rejected authentication",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  await db.delete();await db.open()
  useAuthStore.getState().setUser({accountId:"a",deviceId:"device",displayName:"Alex",mode:"cloud",remoteUid:"remote"})
  mocks.request.mockResolvedValue({bytes:0,entries:0,byteLimit:5000000,entryLimit:null})
  const host=document.createElement("div");document.body.append(host)
  const root=createRoot(host)
  const reconnect=()=>[...host.querySelectorAll("button")].find(b=>b.textContent?.trim()==="Reconnect account")
  try {
    await act(async()=>{root.render(<MemoryRouter><AccountSyncPanel/></MemoryRouter>)})
    expect(host.textContent).toContain("Connected · offline access retained")
    expect(reconnect()).toBeUndefined()
    await act(async()=>{mocks.listener?.(null)})
    expect(reconnect()).toBeDefined()
    await act(async()=>{mocks.listener?.({uid:"remote",emailVerified:true})})
    expect(reconnect()).toBeUndefined()
    mocks.request.mockRejectedValue(new CloudError("auth","Sign in again"))
    const sync=[...host.querySelectorAll("button")].find(b=>b.textContent?.trim()==="Sync now")!
    await act(async()=>{sync.click()})
    expect(reconnect()).toBeDefined()
  } finally {
    await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()
  }
})
