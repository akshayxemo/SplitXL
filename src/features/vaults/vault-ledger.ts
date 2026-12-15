import type { VaultEntry, VaultMember, Vault } from "../../lib/domain-types.js"

export function positivePaise(value: number) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Enter a positive amount with no more than two decimal places.")
}
export function orderedEntries(entries: VaultEntry[]) {
  return [...entries].sort((a,b) => a.transactionDateTime.localeCompare(b.transactionDateTime) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}
export function vaultTotals(entries: VaultEntry[]) {
  let added = 0, spent = 0
  for (const e of orderedEntries(entries)) {
    positivePaise(e.amountPaise)
    if (e.type !== "deposit" && e.type !== "spend") throw new Error("Choose a valid entry type.")
    if (e.type === "deposit") added += e.amountPaise
    else spent += e.amountPaise
    if (!Number.isSafeInteger(added) || !Number.isSafeInteger(spent)) throw new Error("The savings goal total is too large to track precisely.")
    if (spent > added) throw new Error("This change would spend more than the available savings at that point in time. Check earlier entries and dates.")
  }
  return { added, spent, balance: added - spent }
}
export function validateVaultLedger(vault: Vault, members: VaultMember[], entries: VaultEntry[]) {
  positivePaise(vault.targetPaise)
  if (!vault.name.trim()) throw new Error("Goal name is required.")
  const creators = members.filter(m => m.isCreator)
  if (creators.length !== 1 || !creators[0].isActive) throw new Error("A savings goal must have one active creator.")
  for (const m of members) if (m.vaultId !== vault.id || !m.displayName.trim()) throw new Error("Invalid savings goal member.")
  for (const e of entries) {
    if (e.vaultId !== vault.id || !members.some(m => m.id === e.memberId)) throw new Error("A savings entry references a missing member.")
    if (!e.title.trim() || !Number.isFinite(Date.parse(e.transactionDateTime)) || new Date(e.transactionDateTime).toISOString() !== e.transactionDateTime || !Number.isFinite(Date.parse(e.createdAt))) throw new Error("A savings entry has an invalid title or date.")
  }
  return vaultTotals(entries)
}
export function memberTotals(members: VaultMember[], entries: VaultEntry[]) {
  return members.map(m => ({ ...m,
    added: entries.filter(e => e.memberId === m.id && e.type === "deposit").reduce((n,e) => n+e.amountPaise,0),
    spent: entries.filter(e => e.memberId === m.id && e.type === "spend").reduce((n,e) => n+e.amountPaise,0),
  }))
}
export function monthlyTotals(entries: VaultEntry[], now = new Date()) {
  return Array.from({length:6},(_,i) => {
    const start = new Date(now.getFullYear(),now.getMonth()-5+i,1)
    const end = new Date(start.getFullYear(),start.getMonth()+1,1)
    const inMonth = entries.filter(e => new Date(e.transactionDateTime) >= start && new Date(e.transactionDateTime) < end)
    return { label: start.toLocaleDateString("en-IN",{month:"short",year:"numeric"}), added: inMonth.filter(e=>e.type==="deposit").reduce((n,e)=>n+e.amountPaise,0), spent: inMonth.filter(e=>e.type==="spend").reduce((n,e)=>n+e.amountPaise,0) }
  })
}
