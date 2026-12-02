import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { createMemoryRouter, RouterProvider } from "react-router-dom"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { GroupsPage } from "@/features/groups/GroupsPage"
import { db } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
let root: Root
let host: HTMLDivElement
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  await db.delete(); await db.open()
  useAuthStore.getState().setUser({ accountId: "test", displayName: "Tester", deviceId: "test" })
  host = document.createElement("div"); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals() })
it("consumes the new-split request so going back after creation does not reopen it", async () => {
  const router = createMemoryRouter([{ path: "/groups", element: <GroupsPage /> }, { path: "/groups/:id", element: <p>Split details</p> }], { initialEntries: ["/groups?new=1&status=active"] })
  await act(async () => root.render(<RouterProvider router={router} />))
  expect(router.state.location.search).toBe("?status=active")
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  const name = document.querySelector<HTMLInputElement>('input[placeholder="e.g. Weekend in Goa"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Weekend")
    name.dispatchEvent(new Event("input", { bubbles: true }))
  })
  await act(async () => {
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await new Promise(resolve => setTimeout(resolve, 50))
  })
  expect(router.state.location.pathname).toMatch(/^\/groups\/.+/)
  await act(async () => { await router.navigate(-1) })
  expect(router.state.location.search).toBe("?status=active")
  expect(document.querySelector('[role="dialog"]')).toBeNull()
})
it("does not restore a cancelled creation request after navigation", async () => {
  const router = createMemoryRouter([{ path: "/groups", element: <GroupsPage /> }, { path: "/away", element: <p>Away</p> }], { initialEntries: ["/groups?new=1"] })
  await act(async () => root.render(<RouterProvider router={router} />))
  const cancel = [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === "Cancel")!
  await act(async () => cancel.click())
  await act(async () => { await router.navigate("/away"); await router.navigate(-1) })
  expect(document.querySelector('[role="dialog"]')).toBeNull()
})
