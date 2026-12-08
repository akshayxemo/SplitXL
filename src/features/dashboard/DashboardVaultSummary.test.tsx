import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { createVault, saveVaultEntry, setVaultArchived } from "@/features/vaults/vaults.db"
import { DashboardVaultSummary } from "./DashboardVaultSummary"
let root:Root,host:HTMLDivElement
const now="2026-12-08T10:00:00.000Z"
beforeEach(async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  await db.delete();await db.open()
  await db.accounts.bulkAdd(["a","b"].map(id=>({id,displayName:id,createdAt:now,updatedAt:now})))
  host=document.createElement("div");document.body.append(host);root=createRoot(host)
})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()})
async function render(){await act(async()=>root.render(<MemoryRouter><DashboardVaultSummary accountId="a"/></MemoryRouter>))}
async function eventually(check:()=>void){await vi.waitFor(async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))});check()})}
it("shows only the two latest active owned vaults and reacts to spending without including other accounts",async()=>{
  const first=await createVault("a","Alex",{name:"Car",targetPaise:100000})
  const memberId=(await db.vaultMembers.where("vaultId").equals(first).first())!.id
  await saveVaultEntry(first,"a",{type:"deposit",title:"Savings",amountPaise:80000,memberId,transactionDateTime:now})
  const second=await createVault("a","Alex",{name:"Travel",targetPaise:200000})
  const older=await createVault("a","Alex",{name:"Older goal",targetPaise:100})
  await db.vaults.update(first,{updatedAt:"2026-12-08T12:00:00.000Z"})
  await db.vaults.update(second,{updatedAt:"2026-12-08T11:00:00.000Z"})
  await db.vaults.update(older,{updatedAt:"2026-12-01T00:00:00.000Z"})
  const archived=await createVault("a","Alex",{name:"Archived goal",targetPaise:100})
  await setVaultArchived(archived,"a",true)
  await createVault("b","Blair",{name:"Private goal",targetPaise:100})
  await render()
  await eventually(()=>expect(host.textContent).toContain("₹800.00"))
  expect(host.textContent).toContain("₹1,000.00")
  expect(host.textContent).toContain("80.0% saved")
  expect(host.textContent).toContain("Travel")
  for(const name of ["Older goal","Archived goal","Private goal"])expect(host.textContent).not.toContain(name)
  expect(host.querySelector(`a[href="/vaults/${first}"]`)).not.toBeNull()
  expect(host.querySelector('a[href="/vaults"]')?.textContent).toContain("See all")
  await act(async()=>{await saveVaultEntry(first,"a",{type:"spend",title:"Purchase",amountPaise:20000,memberId,transactionDateTime:"2026-12-09T10:00:00.000Z"})})
  await eventually(()=>expect(host.textContent).toContain("₹600.00"))
  expect(host.textContent).toContain("60.0% saved")
  expect(host.textContent).toContain("of 3 goals")
  await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="Next savings goals"]')!.click())
  expect(host.textContent).toContain("Older goal")
  expect(host.textContent).not.toContain("Private goal")
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Next savings goals"]')!.disabled).toBe(true)
  await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="Previous savings goals"]')!.click())
  expect(host.textContent).toContain("Car")
  await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="Next savings goals"]')!.click())
  await act(async()=>{await setVaultArchived(older,"a",true)})
  await eventually(()=>expect(host.textContent).toContain("Car"))
  expect(host.querySelector('[aria-label="Next savings goals"]')).toBeNull()
})
it("offers a clear empty state when no active vaults exist",async()=>{
  await render()
  await eventually(()=>expect(host.textContent).toContain("Create your first savings goal"))
  expect(host.querySelector('[role="progressbar"]')).toBeNull()
})
