import { db } from "../db"
export const RECOVERY_COPY_LIMIT = 5
export const RECOVERY_COPY_MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000
/** Only temporary recovery copies are pruned, never ledger records or downloaded files. */
export async function pruneRecoveryCopies(accountId: string, now = Date.now()) {
  await db.transaction("rw", db.migrationBackups, async () => {
    const rows = await db.migrationBackups.where("accountId").equals(accountId).toArray()
    rows.sort((a,b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    let kept = 0
    const expired = rows.filter(row => {
      const created = Date.parse(row.createdAt)
      return !Number.isFinite(created) || created <= now - RECOVERY_COPY_MAX_AGE_MS || ++kept > RECOVERY_COPY_LIMIT
    })
    await db.migrationBackups.bulkDelete(expired.map(row => row.id))
  })
}
