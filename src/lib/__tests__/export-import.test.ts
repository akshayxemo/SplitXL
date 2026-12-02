import { describe, it, expect } from "vitest"
import { migrateExportToCurrent, buildImportPreview } from "@/lib/export-import"

describe("export-import", () => {
  it("migrates v1 export format", () => {
    const v1 = {
      schemaVersion: 1,
      exportedAt: "2024-01-01T00:00:00.000Z",
      data: {
        categories: [
          {
            id: "c1",
            name: "Food",
            scope: "global" as const,
            isArchived: false,
            createdAt: "2024-01-01T00:00:00.000Z",
          },
        ],
        personalExpenses: [],
        groups: [],
        groupMembers: [],
        groupExpenses: [],
        settlements: [],
      },
    }
    const migrated = migrateExportToCurrent(v1)
    expect(migrated.data.categories[0].scope).toBe("global")
    expect(migrated.data.transactions).toEqual([])
  })

  it("builds import preview", () => {
    const preview = buildImportPreview({
      exportVersion: 2,
      schemaVersion: 5,
      exportedAt: "2024-01-01T00:00:00.000Z",
      account: {
        id: "a1",
        displayName: "Akshay",
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-01T00:00:00.000Z",
      },
      data: {
        categories: [],
        personalExpenses: [],
        groups: [{ id: "g1", name: "Trip", createdByAccountId: "a1", status: "active", createdAt: "", updatedAt: "" }],
        groupMembers: [],
        transactions: [],
      },
    })
    expect(preview.accountName).toBe("Akshay")
    expect(preview.groups).toBe(1)
  })
})

it("round-trips project types and frozen shares and upgrades old backups", async () => {
  const { db } = await import("@/lib/db")
  const { exportAllData, importAllData, parseImportFile } = await import("@/lib/export-import")
  await db.delete()
  await db.open()
  const now = "2024-01-01T00:00:00.000Z"
  await db.accounts.add({ id: "a", displayName: "Alex", createdAt: now, updatedAt: now })
  await db.groups.add({ id: "g", name: "Trip", projectType: "travel", createdByAccountId: "a", status: "active", createdAt: now, updatedAt: now })
  await db.groupMembers.bulkAdd(["a", "b"].map(id => ({ id, groupId: "g", displayName: id, linkedAccountId: id === "a" ? "a" : undefined, isActive: true, createdAt: now, updatedAt: now })))
  await db.transactions.add({ id: "t", groupId: "g", type: "expense", title: "Food", amountPaise: 101, paidByMemberId: "a", splitData: { method: "equal_all" }, allocatedShares: { a: 51, b: 50 }, transactionDateTime: now, createdAt: now, updatedAt: now })
  const backup = parseImportFile(JSON.stringify(await exportAllData()))
  await importAllData(backup, { mode: "replace" })
  expect((await db.groups.get("g"))?.projectType).toBe("travel")
  expect((await db.transactions.get("t"))?.allocatedShares).toEqual({ a: 51, b: 50 })
  const old = JSON.parse(JSON.stringify(backup))
  old.schemaVersion = 5
  delete old.data.transactions[0].allocatedShares
  await importAllData(parseImportFile(JSON.stringify(old)), { mode: "replace" })
  expect((await db.transactions.get("t"))?.allocatedShares).toEqual({ a: 51, b: 50 })
})
