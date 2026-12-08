import type { Vault, VaultEntry, VaultMember } from "@/lib/db"
import { formatINR } from "@/lib/money"
import { reportDateTime } from "@/features/reports/report-utils"
import type { ReportRecord } from "@/features/reports/report-data"
import { monthlyTotals, memberTotals, orderedEntries, vaultTotals } from "./vault-ledger"

export function buildVaultReport(vault:Vault,members:VaultMember[],entries:VaultEntry[],now=new Date()) {
  const totals=vaultTotals(entries)
  let balance=0
  const records:ReportRecord[]=orderedEntries(entries).map(entry=>{
    balance+=entry.type==="deposit"?entry.amountPaise:-entry.amountPaise
    const member=members.find(m=>m.id===entry.memberId)
    return {title:entry.title,date:reportDateTime(entry.transactionDateTime),amount:`${entry.type==="deposit"?"+":"-"}${formatINR(entry.amountPaise)}`,details:[
      {label:"Type",value:entry.type==="deposit"?"Savings added":"Savings spent"},
      {label:entry.type==="deposit"?"Contributed by":"Spent by",value:`${member?.displayName??"Former member"}${member&&!member.isActive?" (former member)":""}`},
      {label:"Balance after",value:formatINR(balance)},
      ...(entry.notes?[{label:"Notes",value:entry.notes}]:[]),
    ]}
  })
  return {name:vault.name,description:vault.description,status:vault.isArchived?"Archived":"Active",target:formatINR(vault.targetPaise),balance:formatINR(totals.balance),added:formatINR(totals.added),spent:formatINR(totals.spent),remaining:formatINR(Math.max(0,vault.targetPaise-totals.balance)),excess:totals.balance>vault.targetPaise?formatINR(totals.balance-vault.targetPaise):undefined,progress:`${(totals.balance/vault.targetPaise*100).toFixed(1)}%`,records,
    months:monthlyTotals(entries,now).map(m=>({label:m.label,added:formatINR(m.added),spent:formatINR(m.spent),net:formatINR(m.added-m.spent)})),
    members:memberTotals(members,entries).map(m=>({name:`${m.displayName}${!m.isActive?" (former member)":""}`,added:formatINR(m.added),spent:formatINR(m.spent),portion:`${(totals.added?m.added/totals.added*100:0).toFixed(1)}%`}))}
}
