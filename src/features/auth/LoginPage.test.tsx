import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LoginPage } from "@/features/auth/LoginPage"
import { useAuthStore } from "@/stores/auth.store"

let root: Root
let host: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  useAuthStore.setState({ user: null, lastAccount: null })
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useAuthStore.setState({ user: null, lastAccount: null })
  vi.unstubAllGlobals()
})

async function renderLogin() {
  await act(async () => root.render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<h1>Home page</h1>} />
      </Routes>
    </MemoryRouter>,
  ))
}

it.each(["SplitXL home", "Back to home"])("returns home through %s without creating an account", async (name) => {
  await renderLogin()
  const link = name === "SplitXL home"
    ? document.querySelector<HTMLAnchorElement>('a[aria-label="SplitXL home"]')
    : [...document.querySelectorAll<HTMLAnchorElement>("a")].find(a => a.textContent?.includes(name))
  expect(link?.getAttribute("href")).toBe("/")
  await act(async () => link!.click())
  expect(host.textContent).toBe("Home page")
  expect(useAuthStore.getState().user).toBeNull()
  expect(useAuthStore.getState().lastAccount).toBeNull()
})

it("keeps home navigation available across returning-account screens without changing the saved account", async () => {
  const lastAccount = { accountId: "saved-account", displayName: "Sam" }
  useAuthStore.setState({ lastAccount })
  await renderLogin()
  function expectHomeLinks() {
    expect(document.querySelector('a[aria-label="SplitXL home"]')?.getAttribute("href")).toBe("/")
    expect([...document.querySelectorAll("a")].find(a => a.textContent?.includes("Back to home"))?.getAttribute("href")).toBe("/")
  }
  async function clickButton(text: string) {
    const button = [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === text)
    expect(button).toBeTruthy()
    await act(async () => button!.click())
  }
  expectHomeLinks()
  await clickButton("Create New Account")
  expect(host.textContent).toContain("Welcome to SplitXL")
  expectHomeLinks()
  await clickButton("Back")
  await clickButton("Forget This Account")
  expect(host.textContent).toContain("Forget this account?")
  expectHomeLinks()
  await act(async () => document.querySelector<HTMLAnchorElement>('a[aria-label="SplitXL home"]')!.click())
  expect(host.textContent).toBe("Home page")
  expect(useAuthStore.getState().lastAccount).toEqual(lastAccount)
  expect(useAuthStore.getState().user).toBeNull()
})
