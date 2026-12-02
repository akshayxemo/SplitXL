import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { FriendsPage } from "@/features/friends/FriendsPage"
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
  host = document.createElement("div"); document.body.append(host); root = createRoot(host)
  await act(async () => root.render(<FriendsPage />))
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals() })
it("shows the list first and discards a cancelled add draft on the next opening", async () => {
  expect(document.querySelector("form")).toBeNull()
  await click("Add friend")
  await fill("friend-displayName", "Cancelled")
  await click("Cancel")
  expect(document.querySelector("form")).toBeNull()
  await click("Add friend")
  expect((document.getElementById("friend-displayName") as HTMLInputElement).value).toBe("")
  expect(await db.friends.count()).toBe(0)
})
it("closes the add dialog only after a successful save", async () => {
  await click("Add friend")
  await fill("friend-displayName", "Sam")
  await act(async () => {
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 30))
  })
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  await fill("friend-email", "sam@example.test")
  await act(async () => {
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 50))
  })
  expect(await db.friends.count()).toBe(1)
  expect(document.querySelector('[role="dialog"]')).toBeNull()
})
