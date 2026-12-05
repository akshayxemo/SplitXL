import { beforeEach, afterEach, expect, it, vi } from "vitest"
import type { RegisterSWOptions } from "vite-plugin-pwa/types"
import { db } from "@/lib/db"
const mocks = vi.hoisted(() => ({ register: vi.fn(), apply: vi.fn() }))
vi.mock("virtual:pwa-register", () => ({ registerSW: mocks.register }))
let callbacks: RegisterSWOptions
let api: typeof import("@/lib/app-update")
const registration = { update: vi.fn(), waiting: null as object | null, installing: null }
beforeEach(async () => {
  vi.resetModules(); mocks.register.mockReset(); mocks.apply.mockReset(); mocks.apply.mockResolvedValue(undefined)
  registration.update.mockReset(); registration.update.mockResolvedValue(registration); registration.waiting = null
  vi.stubEnv("PROD", true)
  vi.stubGlobal("navigator", { onLine: true, serviceWorker: {} })
  mocks.register.mockImplementation((options: RegisterSWOptions) => { callbacks = options; return mocks.apply })
  api = await import("@/lib/app-update")
  api.initializeAppUpdates()
  callbacks.onRegisteredSW?.("/sw.js", registration as unknown as ServiceWorkerRegistration)
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
it("notifies without applying an update or clearing saved records", async () => {
  await db.settings.put({ id: "update-test", updatedAt: "saved" })
  localStorage.setItem("update-test", "saved preference")
  callbacks.onNeedRefresh?.()
  expect(api.useAppUpdate.getState().available).toBe(true)
  expect(mocks.apply).not.toHaveBeenCalled()
  api.useAppUpdate.setState({ dismissed: true })
  expect(api.useAppUpdate.getState().available).toBe(true)
  await api.applyAppUpdate()
  expect(mocks.apply).toHaveBeenCalledTimes(1)
  expect((await db.settings.get("update-test"))?.updatedAt).toBe("saved")
  expect(localStorage.getItem("update-test")).toBe("saved preference")
})
it("reports current, waiting, offline and failed checks", async () => {
  await api.checkForAppUpdate()
  expect(api.useAppUpdate.getState().message).toContain("up to date")
  registration.waiting = {}
  await api.checkForAppUpdate()
  expect(api.useAppUpdate.getState().available).toBe(true)
  vi.stubGlobal("navigator", { onLine: false, serviceWorker: {} })
  await api.checkForAppUpdate()
  expect(api.useAppUpdate.getState().message).toContain("internet")
  vi.stubGlobal("navigator", { onLine: true, serviceWorker: {} })
  registration.update.mockRejectedValueOnce(new Error("offline"))
  await api.checkForAppUpdate()
  expect(api.useAppUpdate.getState().checking).toBe(false)
  expect(api.useAppUpdate.getState().message).toContain("Could not check")
})
it("allows retry after a failed activation and registers once", async () => {
  api.initializeAppUpdates()
  expect(mocks.register).toHaveBeenCalledTimes(1)
  callbacks.onNeedRefresh?.()
  mocks.apply.mockRejectedValueOnce(new Error("failed"))
  await api.applyAppUpdate()
  expect(api.useAppUpdate.getState().applying).toBe(false)
  expect(api.useAppUpdate.getState().available).toBe(true)
})
