/** Shared data contracts; keep browser storage and runtime imports out of this file. */
export interface Vault {
  id: string
  ownerAccountId: string
  name: string
  description?: string
  targetPaise: number
  isArchived: boolean
  createdAt: string
  updatedAt: string
}
export interface VaultMember {
  linkedRemoteUid?: string
  linkedFriendId?: string
  id: string
  vaultId: string
  displayName: string
  isCreator: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
}
export interface VaultEntry {
  createdByUid?: string
  updatedByUid?: string
  id: string
  vaultId: string
  memberId: string
  type: "deposit" | "spend"
  title: string
  amountPaise: number
  transactionDateTime: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface AuthUser {
  accountId: string
  deviceId: string
  displayName: string
  mode?: "guest" | "cloud"
  remoteUid?: string
  email?: string
  /** @deprecated use accountId */
  userId?: string
}

export interface Account {
  id: string
  displayName: string
  email?: string
  phone?: string
  createdAt: string
  updatedAt: string
}

export interface Friend {
  linkedRemoteUid?: string
  publicId?: string
  id: string
  ownerAccountId: string
  displayName: string
  email?: string
  phone?: string
  avatar?: string
  notes?: string
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

export type CategoryScope = "global" | "group" | "personal"

export interface Category {
  id: string
  name: string
  emoji?: string
  icon?: string
  color?: string
  scope: CategoryScope
  groupId?: string
  ownerAccountId?: string
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

export interface PersonalExpense {
  id: string
  ownerAccountId: string
  title: string
  amountPaise: number
  categoryId: string
  date: string
  transactionDateTime: string
  notes?: string
  budgetPaise?: number
  createdAt: string
  updatedAt: string
}

export type GroupStatus = "active" | "settlement_in_progress" | "settled" | "archived"

export type ProjectType = "travel" | "dining" | "party" | "other"

export interface Group {
  id: string
  name: string
  projectType?: ProjectType
  description?: string
  budgetPaise?: number
  createdByAccountId: string
  status: GroupStatus
  settlementStartedAt?: string
  settledAt?: string
  createdAt: string
  updatedAt: string
}

export interface GroupMember {
  linkedRemoteUid?: string
  id: string
  groupId: string
  displayName: string
  email?: string
  phone?: string
  linkedFriendId?: string
  linkedAccountId?: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type SplitMethod = "equal_all" | "equal_selected" | "manual" | "percentage"

export type SplitData =
  | { method: "equal_all" }
  | { method: "equal_selected"; memberIds: string[] }
  | { method: "manual"; shares: Record<string, number> }
  | { method: "percentage"; shares: Record<string, number> }

export type TransactionType = "expense" | "refund" | "settlement_payment"

export interface Transaction {
  id: string
  groupId: string
  type: TransactionType
  title: string
  amountPaise: number
  categoryId?: string
  paidByMemberId: string
  splitMethod?: SplitMethod
  splitData?: SplitData
  allocatedShares?: Record<string, number>
  needsSplitReview?: boolean
  refundOfTransactionId?: string
  settlementFromMemberId?: string
  settlementToMemberId?: string
  paymentPhase?: "trip" | "settlement"
  createdByUid?: string
  updatedByUid?: string
  notes?: string
  transactionDateTime: string
  createdAt: string
  updatedAt: string
}

export interface AppSettings {
  id: string
  theme?: "light" | "dark" | "system"
  updatedAt: string
}

export interface AppMeta {
  id: "meta"
  schemaVersion: number
  lastExportAt?: string
}

export interface SimplifiedDebt {
  fromMemberId: string
  toMemberId: string
  amountPaise: number
}

/** @deprecated v1 legacy — cleared after v3 migration */
export interface LegacyGroupExpense {
  id: string
  groupId: string
  title: string
  amountPaise: number
  categoryId: string
  date: string
  notes?: string
  paidByUserId: string
  splitMethod: SplitMethod
  splitData: SplitData
  createdAt: string
  updatedAt: string
}

/** @deprecated v1 legacy — cleared after v3 migration */
export interface LegacySettlementRecord {
  id: string
  groupId: string
  fromUserId: string
  toUserId: string
  amountPaise: number
  status: "pending" | "paid"
  paidAt?: string
  note?: string
  createdAt: string
}

