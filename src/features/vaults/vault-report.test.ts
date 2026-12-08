import { expect,it } from "vitest"
import { buildVaultReport } from "./vault-report"
import { reportFilename } from "@/features/reports/report-utils"
import type { Vault, VaultMember, VaultEntry } from "@/lib/db"
const date="2026-12-08T10:00:00.000Z"
const vault:Vault={id:"private-vault-id",ownerAccountId:"private-account-id",name:"Car 🚗",targetPaise:10000,isArchived:true,createdAt:date,updatedAt:date}
const members:VaultMember[]=[{id:"private-member-id",vaultId:vault.id,displayName:"Sam",isCreator:true,isActive:true,createdAt:date,updatedAt:date},{id:"former-member-id",vaultId:vault.id,displayName:"Alex",isCreator:false,isActive:false,createdAt:date,updatedAt:date}]
it("includes the goal, net savings, former-member deposits and full chronological details without internal IDs",()=>{
 const entries:VaultEntry[]=[{id:"private-entry-id",vaultId:vault.id,memberId:members[1].id,type:"deposit",title:"Initial savings",amountPaise:12001,notes:"Deposit receipt",transactionDateTime:date,createdAt:date,updatedAt:date},{id:"spend-id",vaultId:vault.id,memberId:members[0].id,type:"spend",title:"Purchase",amountPaise:2000,notes:"Purchase receipt",transactionDateTime:"2026-12-09T10:00:00.000Z",createdAt:date,updatedAt:date}]
 const data=buildVaultReport(vault,members,[...entries].reverse(),new Date(date))
 expect(data).toMatchObject({target:"₹100.00",balance:"₹100.01",added:"₹120.01",spent:"₹20.00",remaining:"₹0.00",excess:"₹0.01",progress:"100.0%",status:"Archived"})
 expect(data.members[1]).toMatchObject({name:"Alex (former member)",added:"₹120.01",portion:"100.0%"})
 expect(data.months).toHaveLength(6)
 expect(data.months[5]).toMatchObject({added:"₹120.01",spent:"₹20.00",net:"₹100.01"})
 expect(data.records.map(r=>r.title)).toEqual(["Initial savings","Purchase"])
 expect(data.records[1].details).toContainEqual({label:"Balance after",value:"₹100.01"})
 expect(data.records[0].details).toContainEqual({label:"Notes",value:"Deposit receipt"})
 expect(JSON.stringify(data)).not.toMatch(/private-|former-member-id|spend-id/)
 expect(reportFilename("vault",vault.name,new Date(2026,11,8,15,0,0))).toMatch(/^SplitXL-savings-goal-car-2026-12-08_15-00-00[+-]\d{4}\.pdf$/)
})
it("handles empty vaults without inventing contributions or balances",()=>{
 const data=buildVaultReport({...vault,isArchived:false},members,[])
 expect(data.balance).toBe("₹0.00");expect(data.remaining).toBe("₹100.00");expect(data.progress).toBe("0.0%")
 expect(data.members.every(m=>m.portion==="0.0%")).toBe(true);expect(data.records).toEqual([])
})
