import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { CategoriesPage } from "@/features/categories/CategoriesPage"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
let root: Root
let host: HTMLDivElement
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === text)!
  expect(button).toBeTruthy()
  await act(async () => button.click())
}
async function fill(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  await db.delete(); await db.open()
  useAuthStore.getState().setUser({ accountId: "test", deviceId: "test", displayName: "Tester" })
  await db.categories.add({ id: "c", name: "Existing", scope: "personal", ownerAccountId: "test", isArchived: false, createdAt: "2026", updatedAt: "2026" })
  host = document.createElement("div"); document.body.append(host); root = createRoot(host)
  await act(async () => { root.render(<CategoriesPage />); await new Promise(resolve => setTimeout(resolve, 30)) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals() })
it("shows categories first and resets a cancelled creation draft", async () => {
  expect(document.body.textContent).toContain("Existing")
  expect(document.querySelector("form")).toBeNull()
  await click("Add category")
  await fill("category-name", "Unsaved")
  await click("Cancel")
  await click("Add category")
  expect((document.getElementById("category-name") as HTMLInputElement).value).toBe("")
  expect(await db.categories.count()).toBe(1)
})
it("edits in a separate dialog and saves only on submission", async () => {
  await click("Edit")
  await fill("edit-category-name", "Renamed")
  await click("Cancel")
  expect((await db.categories.get("c"))?.name).toBe("Existing")
  await click("Edit")
  await fill("edit-category-name", "Renamed")
  await act(async () => {
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 50))
  })
  expect((await db.categories.get("c"))?.name).toBe("Renamed")
  await vi.waitFor(async()=>{await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))});expect(document.querySelector('[role="dialog"]')).toBeNull()})
})
