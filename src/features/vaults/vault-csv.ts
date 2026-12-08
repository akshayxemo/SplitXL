import { format } from "date-fns"
import type { Vault, VaultEntry, VaultMember } from "@/lib/db"
import { orderedEntries } from "./vault-ledger"
const cell = (text: string) => `"${(/^[\s]*[=+\-@\t\r]/.test(text)?"'":"") + text.replace(/"/g,'""')}"`
export function buildVaultCsv(vault:Vault,members:VaultMember[],entries:VaultEntry[],now=new Date()) {
  let balance=0
  const rows = orderedEntries(entries).map(e=>{
    balance += e.type==="deposit"?e.amountPaise:-e.amountPaise
    return [vault.name,e.type==="deposit"?"Savings added":"Savings spent",e.title,members.find(m=>m.id===e.memberId)?.displayName??"Former member",(e.amountPaise/100).toFixed(2),(balance/100).toFixed(2),format(new Date(e.transactionDateTime),"yyyy-MM-dd HH:mm:ss xxx"),e.notes??""].map(cell).join(",")
  })
  return {text:"\ufeff"+["Savings goal,Type,Title,Member,Amount (INR),Running balance (INR),Date and time,Notes",...rows].join("\r\n"),filename:`SplitXL-savings-goal-${vault.name.replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-|-$/g,"").slice(0,60)||"savings"}-${format(now,"yyyy-MM-dd-HHmmss")}.csv`}
}
export function downloadVaultCsv(vault:Vault,members:VaultMember[],entries:VaultEntry[]) {
  const csv=buildVaultCsv(vault,members,entries)
  const url=URL.createObjectURL(new Blob([csv.text],{type:"text/csv;charset=utf-8"}))
  const a=document.createElement("a");a.href=url;a.download=csv.filename;a.click();URL.revokeObjectURL(url)
}
