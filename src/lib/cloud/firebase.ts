import { initializeApp, getApps } from "firebase/app"
import {
  getAuth,
  connectAuthEmulator,
  browserLocalPersistence,
  setPersistence,
  onAuthStateChanged,
  type Auth
} from "firebase/auth"
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore"

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID
export const firebaseConfigured = Boolean(
  projectId && import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
)
let auth: Auth | undefined
export function cloudAuth() {
  if (!firebaseConfigured)
    throw new Error(
      "Cloud accounts are not configured on this installation. Guest mode and local data are available."
    )
  if (!auth) {
    const app =
      getApps()[0] ??
      initializeApp({
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId,
        appId: import.meta.env.VITE_FIREBASE_APP_ID
      })
    auth = getAuth(app)
    if (import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL)
      connectAuthEmulator(auth, import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL, {
        disableWarnings: true
      })
    void setPersistence(auth, browserLocalPersistence)
  }
  return auth
}
let firestore: ReturnType<typeof getFirestore> | undefined
export function cloudDatabase() {
  const a = cloudAuth()
  if (!firestore) {
    firestore = getFirestore(a.app)
    if (import.meta.env.VITE_FIRESTORE_EMULATOR_HOST) {
      const [host, port] = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST.split(":")
      connectFirestoreEmulator(firestore, host, Number(port))
    }
  }
  return firestore
}
export async function restoredCloudUser() {
  const a = cloudAuth()
  await a.authStateReady()
  return a.currentUser
}
export function observeCloudAuth(callback: Parameters<typeof onAuthStateChanged>[1]) {
  return onAuthStateChanged(cloudAuth(), callback)
}
