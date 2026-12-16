import { act } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { GroupCollaboration } from "./GroupCollaboration"
const mocks=vi.hoisted(()=>({choices:vi.fn(),upload:vi.fn(),request:vi.fn()}))
vi.mock("@/lib/cloud/migration",()=>({migrationChoices:mocks.choices,beginMigration:mocks.upload,resumeMigration:vi.fn()}))
vi.mock("@/lib/cloud/sync",()=>({synchronize:vi.fn()}))
vi.mock("@/lib/cloud/transport",()=>({cloudRequest:mocks.request}))
vi.mock("./IdentityDialog",()=>({IdentityDialog:()=>null}))
it("uploads only the current split privately from its direct action",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  await db.delete();await db.open()
  useAuthStore.getState().setUser({accountId:"a",deviceId:"d",displayName:"Alex",mode:"cloud",remoteUid:"remote"})
  const selected={id:"group-g",kind:"group",entityId:"g",name:"Trip",records:[],bytes:0,entries:0}
  mocks.choices.mockResolvedValue([{id:"personal-a",kind:"personal",entityId:"a"},selected])
  const host=document.createElement("div");document.body.append(host)
  const root=createRoot(host)
  try{
    await act(async()=>{root.render(<MemoryRouter><GroupCollaboration group={{id:"g",name:"Trip",status:"active",createdByAccountId:"a",createdAt:"2026-12-01",updatedAt:"2026-12-01"}} members={[]}/></MemoryRouter>)})
    const button=[...host.querySelectorAll("button")].find(b=>b.textContent?.trim()==="Sync this split")!
    expect(button).toBeDefined()
    await act(async()=>button.click())
    expect(mocks.upload).toHaveBeenCalledWith("a",[selected])
    expect(mocks.request).not.toHaveBeenCalled()
    expect(host.textContent).toContain("synced privately")
  }finally{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()}
})
