import { create } from "zustand"
import { registerSW } from "virtual:pwa-register"

interface UpdateState {
  supported: boolean
  available: boolean
  dismissed: boolean
  checking: boolean
  applying: boolean
  message: string
}
export const useAppUpdate = create<UpdateState>(() => ({ supported: false, available: false, dismissed: false, checking: false, applying: false, message: "" }))
export const APP_BUILD_TIME = __APP_BUILD_TIME__
let registration: ServiceWorkerRegistration | undefined
let applyUpdate: (() => Promise<void>) | undefined
let started = false
let lastCheck = 0

export function initializeAppUpdates() {
  if (started || !import.meta.env.PROD || !("serviceWorker" in navigator)) return
  started = true
  applyUpdate = registerSW({
    immediate: true,
    onNeedRefresh() { useAppUpdate.setState({ available: true, dismissed: false, checking: false, message: "A new version is ready." }) },
    onRegisteredSW(_url, value) {
      registration = value
      useAppUpdate.setState({ supported: !!value })
    },
    onRegisterError() { useAppUpdate.setState({ message: "Update check unavailable. Try again when online." }) },
  })
  const checkWhenVisible = () => {
    if (document.visibilityState === "visible" && Date.now() - lastCheck > 60 * 60 * 1000) void checkForAppUpdate(true)
  }
  document.addEventListener("visibilitychange", checkWhenVisible)
  window.addEventListener("online", checkWhenVisible)
}

export async function checkForAppUpdate(silent = false) {
  if (useAppUpdate.getState().checking) return
  if (!navigator.onLine) { if (!silent) useAppUpdate.setState({ message: "Connect to the internet to check for updates." }); return }
  if (!registration) { if (!silent) useAppUpdate.setState({ message: "Updates are available in the published app after its first load." }); return }
  lastCheck = Date.now()
  useAppUpdate.setState({ checking: true, message: silent ? "" : "Checking for updates…" })
  try {
    await registration.update()
    const worker = registration.installing
    if (worker && worker.state !== "installed" && worker.state !== "redundant") {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => { cleanup(); reject(new Error("timeout")) }, 20000)
        function cleanup() { window.clearTimeout(timeout); worker!.removeEventListener("statechange", changed) }
        function changed() { if (worker!.state === "installed") { cleanup(); resolve() } else if (worker!.state === "redundant") { cleanup(); reject(new Error("installation failed")) } }
        worker.addEventListener("statechange", changed)
        changed()
      })
    }
    const available = !!registration.waiting || useAppUpdate.getState().available
    useAppUpdate.setState({ available, dismissed: available ? false : useAppUpdate.getState().dismissed, message: available ? "A new version is ready." : silent ? "" : "You’re up to date." })
  } catch { useAppUpdate.setState({ message: "Could not check for updates. Check your connection and try again." }) }
  finally { useAppUpdate.setState({ checking: false }) }
}

export async function applyAppUpdate() {
  if (!useAppUpdate.getState().available || !applyUpdate || useAppUpdate.getState().applying) return
  useAppUpdate.setState({ applying: true, message: "Updating the app…" })
  try { await applyUpdate() }
  catch { useAppUpdate.setState({ applying: false, message: "Update could not be applied. Your saved data is still here. Please try again." }) }
}
