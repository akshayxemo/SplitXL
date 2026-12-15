import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { createVault } from "./vaults.db"
import { EntryForm } from "./VaultDialogs"
let root:Root,host:HTMLDivElement
const close=vi.fn(),saved=vi.fn()
async function click(label:string){
  const scope=document.querySelector('[role="alertdialog"]')??document
  const button=[...scope.querySelectorAll("button")].find(b=>b.getAttribute("aria-label")===label||b.textContent?.trim()===label)!
  expect(button).toBeTruthy();await act(async()=>button.click())
}
async function fill(element:HTMLInputElement,value:string){await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(element,value);element.dispatchEvent(new Event("input",{bubbles:true}))})}
beforeEach(async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);close.mockClear();saved.mockClear()
  await db.delete();await db.open()
  const now=new Date().toISOString()
  await db.accounts.add({id:"a",displayName:"Alex",createdAt:now,updatedAt:now})
  useAuthStore.setState({user:{accountId:"a",deviceId:"d",displayName:"Alex"}})
  const id=await createVault("a","Alex",{name:"Car",targetPaise:10000})
  const vault=(await db.vaults.get(id))!,members=await db.vaultMembers.toArray()
  host=document.createElement("div");document.body.append(host);root=createRoot(host)
  await act(async()=>root.render(<EntryForm vault={vault} members={members} type="deposit" onClose={close} onSaved={saved}/>))
})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();useAuthStore.setState({user:null});vi.unstubAllGlobals()})
it("keeps the savings goal draft intact while nested date and calculator dialogs apply or cancel",async()=>{
  await fill(document.getElementById("vault-entry-title") as HTMLInputElement,"Monthly savings")
  await fill(document.getElementById("vault-entry-amount") as HTMLInputElement,"1000")
  await click("Calculate savings entry amount")
  await fill(document.querySelector('[role="alertdialog"] input')!,"1000-10%")
  await click("Apply amount")
  expect((document.getElementById("vault-entry-amount") as HTMLInputElement).value).toBe("900.00")
  const dateButton=[...document.querySelectorAll("button")].find(b=>b.textContent?.includes("·"))!
  await act(async()=>dateButton.click())
  await fill(document.querySelector<HTMLInputElement>('input[type="date"]')!,"2026-12-12")
  await click("Apply")
  expect(document.querySelector('[role="alertdialog"]')).toBeNull()
  expect(dateButton.textContent).toContain("Dec 12, 2026")
  await act(async()=>dateButton.click())
  await fill(document.querySelector<HTMLInputElement>('input[type="date"]')!,"2026-12-13")
  await click("Cancel")
  expect(dateButton.textContent).toContain("Dec 12, 2026")
  expect((document.getElementById("vault-entry-title") as HTMLInputElement).value).toBe("Monthly savings")
  expect(close).not.toHaveBeenCalled();expect(await db.vaultEntries.count()).toBe(0)
  await act(async()=>{document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));await new Promise(resolve=>setTimeout(resolve,40))})
  await vi.waitFor(async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))});expect(close).toHaveBeenCalledTimes(1)})
  expect(saved).toHaveBeenCalledWith(true)
  const entry=(await db.vaultEntries.toArray())[0]
  expect(entry.amountPaise).toBe(90000);expect([new Date(entry.transactionDateTime).getFullYear(),new Date(entry.transactionDateTime).getMonth()+1,new Date(entry.transactionDateTime).getDate()]).toEqual([2026,12,12])
})
it("does not save or dismiss an incomplete entry",async()=>{
  await act(async()=>{document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));await new Promise(resolve=>setTimeout(resolve,20))})
  await vi.waitFor(async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))});expect(document.querySelector('[role="alert"]')?.textContent).toBe("A short description is required.")})
  expect(close).not.toHaveBeenCalled();expect(saved).not.toHaveBeenCalled()
  expect(await db.vaultEntries.count()).toBe(0)
})
