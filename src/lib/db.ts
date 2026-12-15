import type { AccountBinding, SyncSpace, SyncRecord, OutboxOperation, MigrationCheckpoint, MigrationBackup, FriendConnection, SplitInvitation } from "./cloud/protocol"
import { installSyncMiddleware } from "./cloud/middleware"
import Dexie, { type EntityTable } from "dexie"
import { freezeLegacyTransaction } from "@/lib/settlement"

export const SCHEMA_VERSION = 8
export const EXPORT_VERSION = 5

import type { Vault, VaultMember, VaultEntry, AuthUser, Account, Friend, Category, PersonalExpense, Group, GroupMember, Transaction, AppSettings, AppMeta, LegacyGroupExpense, LegacySettlementRecord } from "./domain-types"
export type * from "./domain-types"

export class AppDatabase extends Dexie {
  accountBindings!: EntityTable<AccountBinding, "id">
  syncSpaces!: EntityTable<SyncSpace, "id">
  syncRecords!: EntityTable<SyncRecord, "id">
  syncOutbox!: EntityTable<OutboxOperation, "id">
  migrationCheckpoints!: EntityTable<MigrationCheckpoint, "id">
  migrationBackups!: EntityTable<MigrationBackup, "id">
  friendConnections!: EntityTable<FriendConnection, "id">
  splitInvitations!: EntityTable<SplitInvitation, "id">
  vaults!: EntityTable<Vault, "id">
  vaultMembers!: EntityTable<VaultMember, "id">
  vaultEntries!: EntityTable<VaultEntry, "id">
  accounts!: EntityTable<Account, "id">
  friends!: EntityTable<Friend, "id">
  categories!: EntityTable<Category, "id">
  personalExpenses!: EntityTable<PersonalExpense, "id">
  groups!: EntityTable<Group, "id">
  groupMembers!: EntityTable<GroupMember, "id">
  transactions!: EntityTable<Transaction, "id">
  settings!: EntityTable<AppSettings, "id">
  groupExpenses!: EntityTable<LegacyGroupExpense, "id">
  settlements!: EntityTable<LegacySettlementRecord, "id">
  appMeta!: EntityTable<AppMeta, "id">

  constructor(name="splitxl_db") {
    super(name)

    this.version(1).stores({
      categories: "id, scope, groupId, ownerUserId, isArchived",
      personalExpenses: "id, ownerUserId, categoryId, date, [ownerUserId+date]",
      groups: "id, createdByUserId, isArchived",
      groupMembers: "id, groupId, userId, [groupId+userId]",
      groupExpenses: "id, groupId, paidByUserId, categoryId, date, [groupId+date]",
      settlements: "id, groupId, fromUserId, toUserId, status",
      appMeta: "id",
    })

    this.version(2)
      .stores({
        accounts: "id, email, phone, createdAt",
        friends: "id, ownerAccountId, email, phone, isArchived, [ownerAccountId+isArchived]",
        categories: "id, scope, groupId, ownerUserId, isArchived",
        personalExpenses: "id, ownerUserId, categoryId, date, [ownerUserId+date]",
        groups: "id, createdByUserId, isArchived",
        groupMembers: "id, groupId, linkedAccountId, linkedFriendId, [groupId+linkedAccountId]",
        groupExpenses: "id, groupId, paidByUserId, categoryId, date, [groupId+date]",
        settlements: "id, groupId, fromUserId, toUserId, status",
        appMeta: "id",
      })
      .upgrade(async (tx) => {
        const { migrateV2 } = await import("@/lib/migrations/v2-members-accounts")
        await migrateV2(tx)
      })

    this.version(3)
      .stores({
        accounts: "id, email, phone, createdAt",
        friends: "id, ownerAccountId, email, phone, isArchived, [ownerAccountId+isArchived]",
        categories: "id, scope, groupId, ownerUserId, isArchived",
        personalExpenses: "id, ownerUserId, categoryId, date, [ownerUserId+date]",
        groups: "id, createdByUserId, isArchived",
        groupMembers: "id, groupId, linkedAccountId, linkedFriendId, [groupId+linkedAccountId]",
        transactions:
          "id, groupId, type, paidByMemberId, categoryId, transactionDateTime, [groupId+type], [groupId+transactionDateTime]",
        groupExpenses: "id, groupId, paidByUserId, categoryId, date, [groupId+date]",
        settlements: "id, groupId, fromUserId, toUserId, status",
        appMeta: "id",
      })
      .upgrade(async (tx) => {
        const { migrateV3 } = await import("@/lib/migrations/v3-transactions")
        await migrateV3(tx)
      })

    this.version(4)
      .stores({
        accounts: "id, email, phone, createdAt",
        friends: "id, ownerAccountId, email, phone, isArchived, [ownerAccountId+isArchived]",
        categories: "id, scope, groupId, ownerAccountId, isArchived",
        personalExpenses: "id, ownerAccountId, categoryId, date, [ownerAccountId+date]",
        groups: "id, createdByAccountId, status",
        groupMembers: "id, groupId, linkedAccountId, linkedFriendId, [groupId+linkedAccountId]",
        transactions:
          "id, groupId, type, paidByMemberId, categoryId, transactionDateTime, [groupId+type], [groupId+transactionDateTime]",
        groupExpenses: "id",
        settlements: "id",
        appMeta: "id",
      })
      .upgrade(async (tx) => {
        const { migrateV4 } = await import("@/lib/migrations/v4-lifecycle-categories")
        await migrateV4(tx)
      })

    this.version(5)
      .stores({
        accounts: "id, email, phone, createdAt",
        friends: "id, ownerAccountId, email, phone, isArchived, [ownerAccountId+isArchived]",
        categories: "id, scope, groupId, ownerAccountId, isArchived",
        personalExpenses:
          "id, ownerAccountId, categoryId, date, transactionDateTime, [ownerAccountId+date]",
        groups: "id, createdByAccountId, status",
        groupMembers: "id, groupId, linkedAccountId, linkedFriendId, [groupId+linkedAccountId]",
        transactions:
          "id, groupId, type, paidByMemberId, categoryId, transactionDateTime, [groupId+type], [groupId+transactionDateTime]",
        settings: "id",
        groupExpenses: "id",
        settlements: "id",
        appMeta: "id",
      })
      .upgrade(async (tx) => {
        const { migrateV5 } = await import("@/lib/migrations/v5-datetime-settings")
        await migrateV5(tx)
      })

    this.version(6).stores({}).upgrade(async (tx) => {
      const members = await tx.table("groupMembers").toArray() as GroupMember[]
      await tx.table("transactions").toCollection().modify((transaction: Transaction) => {
        Object.assign(transaction, freezeLegacyTransaction(transaction, members.filter(m => m.groupId === transaction.groupId)))
      })
    })
    this.version(7).stores({
      vaults: "id, ownerAccountId",
      vaultMembers: "id, vaultId",
      vaultEntries: "id, vaultId, [vaultId+transactionDateTime]",
    })
    this.version(8).stores({
      accountBindings: "id, &uid, accountId",
      syncSpaces: "id, accountId, uid, entityId",
      syncRecords: "id, spaceId, [table+recordId]",
      syncOutbox: "id, accountId, uid, spaceId, createdAt",
      migrationCheckpoints: "id, accountId, uid, spaceId",
      migrationBackups: "id, accountId",
      friendConnections: "id, accountId, peerUid",
      splitInvitations: "id, accountId",
    })
    installSyncMiddleware(this)
  }
}

export const db = new AppDatabase()

export function getAccountId(user: AuthUser): string {
  return user.accountId ?? user.userId ?? ""
}
