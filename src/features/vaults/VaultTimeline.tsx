import { useState } from "react"
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react"
import type { VaultEntry, VaultMember } from "@/lib/db"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/money"
import { formatDateTime } from "@/components/DateTimePickerModal"
import { orderedEntries } from "./vault-ledger"

export function VaultTimeline({entries,members,readOnly,canEdit,onEdit,onDelete}:{entries:VaultEntry[];members:VaultMember[];readOnly:boolean;canEdit?:(entry:VaultEntry)=>boolean;onEdit:(entry:VaultEntry)=>void;onDelete:(entry:VaultEntry)=>void}) {
  const [expandedId,setExpandedId]=useState<string>()
  return <div className="space-y-3">{orderedEntries(entries).reverse().map(entry=>{
    const expanded=expandedId===entry.id,deposit=entry.type==="deposit"
    return <Card key={entry.id} size="sm" className={deposit?"border border-emerald-500/30 bg-emerald-500/5 ring-emerald-500/20":undefined}><CardContent className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <button type="button" aria-expanded={expanded} className="flex min-w-0 flex-1 basis-48 items-start gap-3 text-left" onClick={()=>setExpandedId(expanded?undefined:entry.id)}>
          <span className={`rounded-lg p-2 ${deposit?"bg-emerald-500/10 text-emerald-700 dark:text-emerald-300":"bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>{deposit?<ArrowDownLeft className="size-5"/>:<ArrowUpRight className="size-5"/>}</span>
          <span className="min-w-0 break-words"><span className="block font-medium">{entry.title}</span><span className="text-sm text-muted-foreground">{formatDateTime(entry.transactionDateTime)} · {deposit?"Added by":"Spent by"} {members.find(m=>m.id===entry.memberId)?.displayName}</span></span>
        </button>
        <div className="flex items-center gap-2"><Badge className={deposit?"border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200":undefined}>{deposit?"Savings":"Spending"} · {formatINR(entry.amountPaise)}</Badge><Button variant="ghost" size="icon-sm" aria-label={expanded?"Collapse activity":"Expand activity"} onClick={()=>setExpandedId(expanded?undefined:entry.id)}>{expanded?<ChevronUp className="size-4"/>:<ChevronDown className="size-4"/>}</Button></div>
      </div>
      {expanded&&<div className="mt-4 space-y-2 border-t border-border pt-4 text-sm"><p><span className="text-muted-foreground">Type:</span> {deposit?"Savings added":"Savings spent"}</p>{entry.notes&&<p className="whitespace-pre-wrap break-words"><span className="text-muted-foreground">Notes:</span> {entry.notes}</p>}<p><span className="text-muted-foreground">Date & time:</span> {formatDateTime(entry.transactionDateTime)}</p>{!readOnly&&(canEdit?.(entry)??true)&&<div className="flex gap-2 pt-2"><Button variant="outline" size="sm" onClick={()=>onEdit(entry)}><Pencil className="size-4"/>Edit</Button><Button variant="destructive" size="sm" onClick={()=>onDelete(entry)}><Trash2 className="size-4"/>Delete</Button></div>}</div>}
    </CardContent></Card>
  })}</div>
}
