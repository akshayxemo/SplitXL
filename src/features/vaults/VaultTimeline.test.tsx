import { act } from "react"
import { createRoot,type Root } from "react-dom/client"
import { afterEach,beforeEach,expect,it,vi } from "vitest"
import { VaultTimeline } from "./VaultTimeline"
const now="2026-12-08T10:00:00.000Z"
const entry={id:"e",vaultId:"v",memberId:"m",title:"Savings",type:"deposit" as const,amountPaise:10000,transactionDateTime:now,createdAt:now,updatedAt:now,notes:"Receipt note"}
const member={id:"m",vaultId:"v",displayName:"Sam",isCreator:true,isActive:true,createdAt:now,updatedAt:now}
let root:Root,host:HTMLDivElement
beforeEach(()=>{vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);host=document.createElement("div");document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()})
it.each([false,true])("expands activity details and respects archive state: %s",async(readOnly)=>{
 const edit=vi.fn(),remove=vi.fn()
 await act(async()=>root.render(<VaultTimeline entries={[entry]} members={[member]} readOnly={readOnly} onEdit={edit} onDelete={remove}/>))
 expect(host.textContent).not.toContain("Receipt note")
 const expand=host.querySelector<HTMLButtonElement>('[aria-label="Expand activity"]')!
 await act(async()=>expand.click())
 expect(host.textContent).toContain("Receipt note")
 const buttons=[...host.querySelectorAll("button")]
 const editButton=buttons.find(b=>b.textContent==="Edit"),deleteButton=buttons.find(b=>b.textContent==="Delete")
 if(readOnly){expect(editButton).toBeUndefined();expect(deleteButton).toBeUndefined()}
 else{await act(async()=>editButton!.click());await act(async()=>deleteButton!.click());expect(edit).toHaveBeenCalledWith(entry);expect(remove).toHaveBeenCalledWith(entry)}
})
