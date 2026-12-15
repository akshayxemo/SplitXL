import { parseServiceAccount } from "./credentials.js"
import { CloudError } from "../src/lib/cloud/protocol.js"
import { getApps, initializeApp, cert } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getFirestore, type Transaction } from "firebase-admin/firestore"
import type { CloudStore, StoreTransaction, Filter } from "./store.js"

function app() {
  if(!getApps().length&&!process.env.FIREBASE_SERVICE_ACCOUNT_JSON&&!process.env.FIREBASE_AUTH_EMULATOR_HOST&&!process.env.FIRESTORE_EMULATOR_HOST)throw new CloudError("configuration","FIREBASE_SERVICE_ACCOUNT_JSON is missing from this Vercel environment. Add the server credential and redeploy.")
  return (
    getApps()[0] ??
    initializeApp(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON
        ? {
            credential: cert(parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON,process.env.FIREBASE_PROJECT_ID)),
            projectId: process.env.FIREBASE_PROJECT_ID
          }
        : { projectId: process.env.FIREBASE_PROJECT_ID ?? "demo-splitxl" }
    )
  )
}
export function adminAuth() {
  return getAuth(app())
}
export function adminDatabase() {
  return getFirestore(app())
}
export const firestoreStore: CloudStore = {
  async transaction(body) {
    const db = adminDatabase()
    return db.runTransaction(async (transaction: Transaction) => {
      const writes = new Map<string, unknown | null>()
      const matches = (row: Record<string, unknown>, filters: Filter[]) =>
        filters.every((f) =>
          f.op === "array-contains"
            ? Array.isArray(row[f.field]) && (row[f.field] as unknown[]).includes(f.value)
            : f.op === ">"
              ? Number(row[f.field]) > Number(f.value)
              : f.op === ">="
                ? Number(row[f.field]) >= Number(f.value)
                : f.op === "<="
                  ? Number(row[f.field]) <= Number(f.value)
                  : row[f.field] === f.value
        )
      const adapter: StoreTransaction = {
        async get<T>(path: string) {
          if (writes.has(path)) return (writes.get(path) ?? undefined) as T | undefined
          const doc = await transaction.get(db.doc(path))
          return doc.exists ? (doc.data() as T) : undefined
        },
        async list<T>(
          path: string,
          filters: Filter[] = [],
          limit = 50000,
          options?: { orderBy?: string[]; after?: unknown[] }
        ) {
          let query: FirebaseFirestore.Query = db.collection(path)
          for (const filter of filters)
            query = query.where(filter.field, filter.op ?? "==", filter.value)
          for (const key of options?.orderBy ?? []) query = query.orderBy(key)
          if (options?.after) query = query.startAfter(...options.after)
          const docs = await transaction.get(query.limit(limit))
          const rows = new Map(docs.docs.map((doc) => [doc.ref.path, doc.data()]))
          for (const [key, value] of writes)
            if (key.startsWith(path + "/") && key.slice(path.length + 1).indexOf("/") < 0) {
              if (value == null) rows.delete(key)
              else if (matches(value as Record<string, unknown>, filters))
                rows.set(key, value as FirebaseFirestore.DocumentData)
              else rows.delete(key)
            }
          return [...rows.values()].slice(0, limit) as T[]
        },
        set(path, value) {
          writes.set(path, JSON.parse(JSON.stringify(value)))
        },
        delete(path) {
          writes.set(path, null)
        }
      }
      const result = await body(adapter)
      for (const [path, value] of writes) {
        if (value == null) transaction.delete(db.doc(path))
        else transaction.set(db.doc(path), value as FirebaseFirestore.DocumentData)
      }
      return result
    })
  }
}
