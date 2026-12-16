import {
  GoogleAuthProvider,
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut
} from "firebase/auth"
import { db, type AuthUser } from "../db"
import { useAuthStore } from "@/stores/auth.store"
import { syncAuthAccount } from "../db-migrate"
import { cloudAuth, firebaseConfigured } from "./firebase"
import { cloudRequest } from "./transport"
import type { AccountBinding } from "./protocol"
import { setCloudActor } from "./context"

export async function bindSignedInAccount(preferredLocalId?: string) {
  const auth = cloudAuth()
  await auth.authStateReady()
  const remote = auth.currentUser
  if (!remote) throw new Error("Sign in first.")
  await remote.reload()
  if (!remote.emailVerified)
    throw new Error(
      "Verify your email first, then choose ‘I verified my email’. Your device data is unchanged."
    )
  await remote.getIdToken(true)
  const profile = await cloudRequest<{
    uid: string
    publicId: string
    displayName: string
    email: string
    discoverable: boolean
  }>("profile.ensure", {
    displayName:
      remote.displayName ??
      useAuthStore.getState().user?.displayName ??
      remote.email?.split("@")[0] ??
      "Member"
  })
  const previous = await db.accountBindings.where("uid").equals(profile.uid).first()
  const localId = previous?.accountId ?? preferredLocalId ?? crypto.randomUUID()
  const boundElsewhere = await db.accountBindings.get(localId)
  if (boundElsewhere && boundElsewhere.uid !== profile.uid)
    throw new Error(
      "This local workspace belongs to another account. Log out and sign in separately to keep its data isolated."
    )
  await syncAuthAccount(localId, profile.displayName)
  const binding: AccountBinding = {
    id: localId,
    accountId: localId,
    ...profile,
    updatedAt: new Date().toISOString()
  }
  await db.accountBindings.put({ ...binding, notifications: boundElsewhere?.notifications })
  await db.accounts.update(localId, {email: profile.email, displayName: profile.displayName, updatedAt: binding.updatedAt})
  const user: AuthUser = {
    accountId: localId,
    deviceId: localStorage.getItem("splitxl-installation") ?? crypto.randomUUID(),
    displayName: profile.displayName,
    mode: "cloud",
    remoteUid: profile.uid,
    email: profile.email
  }
  localStorage.setItem("splitxl-installation", user.deviceId)
  useAuthStore.getState().setUser(user)
  setCloudActor({ accountId: localId, uid: profile.uid })
  void import("./sync").then((module) => module.retryCloudSync(localId)).catch(() => {})
  return user
}
export async function loginCloud(input: {
  method: "google" | "email"
  email?: string
  password?: string
  displayName?: string
  register?: boolean
  localId?: string
}) {
  const a = cloudAuth()
  if (input.method === "google") await signInWithPopup(a, new GoogleAuthProvider())
  else if (input.register) {
    const result = await createUserWithEmailAndPassword(a, input.email!.trim(), input.password!)
    if (input.displayName?.trim())
      await updateProfile(result.user, { displayName: input.displayName.trim() })
    await sendEmailVerification(result.user)
    return { verificationSent: true as const }
  } else await signInWithEmailAndPassword(a, input.email!.trim(), input.password!)
  return bindSignedInAccount(input.localId)
}
export async function resetCloudPassword(email: string) {
  if (!email.trim()) throw new Error("Enter your email address first.")
  await sendPasswordResetEmail(cloudAuth(), email.trim())
}
export async function resendVerification() {
  const user = cloudAuth().currentUser
  if (!user) throw new Error("Sign in first.")
  await sendEmailVerification(user)
}
export async function disconnectCloudSession() {
  setCloudActor(null)
  if (firebaseConfigured) await signOut(cloudAuth())
}
