import { z } from "zod"
const money = z.number().int("Use an amount with no more than two decimal places.").positive("Enter an amount greater than zero.").max(Number.MAX_SAFE_INTEGER,"This amount is too large to track precisely.")
const timestamp = z.string().datetime()
export const vaultSchema = z.object({ id:z.string().min(1), ownerAccountId:z.string().min(1), name:z.string().trim().min(1,"Vault name is required."), description:z.string().optional(), targetPaise:money, isArchived:z.boolean(), createdAt:timestamp, updatedAt:timestamp })
export const vaultMemberSchema = z.object({ id:z.string().min(1), vaultId:z.string().min(1), displayName:z.string().trim().min(1,"Member name is required."), isCreator:z.boolean(), isActive:z.boolean(), createdAt:timestamp, updatedAt:timestamp })
export const vaultEntrySchema = z.object({ id:z.string().min(1), vaultId:z.string().min(1), memberId:z.string().min(1), type:z.enum(["deposit","spend"]), title:z.string().trim().min(1,"A short description is required."), amountPaise:money, transactionDateTime:timestamp, notes:z.string().optional(), createdAt:timestamp, updatedAt:timestamp })
