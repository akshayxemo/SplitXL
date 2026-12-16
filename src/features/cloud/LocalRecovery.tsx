import { useEffect, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { DatabaseBackup } from "lucide-react"
import { db } from "@/lib/db"
import { pruneRecoveryCopies } from "@/lib/cloud/recovery-retention"
import { restoreMigrationBackup } from "@/lib/cloud/migration"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { Button } from "@/components/ui/button"

export function LocalRecovery({accountId}:{accountId:string}) {
  const [selected,setSelected]=useState<string|null>(null),[error,setError]=useState(""),[message,setMessage]=useState("")
  useEffect(()=>{
    const clean=()=>{void pruneRecoveryCopies(accountId).catch(()=>setError("Could not clean up old recovery copies. Try reopening Settings."))}
    clean()
    const timer=setInterval(clean,60_000)
    return ()=>clearInterval(timer)
  },[accountId])
  const copies=useLiveQuery(()=>db.migrationBackups.where("accountId").equals(accountId).reverse().sortBy("createdAt"),[accountId])
  return <section className="space-y-3 border-t pt-5" aria-labelledby="local-recovery-title">
    <h3 id="local-recovery-title" className="flex items-center gap-2 font-semibold"><DatabaseBackup className="size-4"/>Automatic local recovery</h3>
    <p className="text-sm text-muted-foreground">Safety copies created on this device before cloud uploads or when replacing a conflicting local draft with the server version. Use one to recover earlier saved records without a downloaded file.</p>
    <p className="text-xs text-muted-foreground">Keeps up to 5 copies for this account, for up to 5 days. Older copies are automatically removed while the app is open or on your next visit. Downloaded JSON backups are kept until you delete those files.</p>
    {!copies?.length&&<p className="text-sm text-muted-foreground">No recent recovery copies on this device.</p>}
    {copies?.map(copy=><div key={copy.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><time className="text-sm" dateTime={copy.createdAt}>{new Date(copy.createdAt).toLocaleString()}</time><Button size="sm" variant="outline" onClick={()=>{setMessage("");setSelected(copy.id)}}><DatabaseBackup/>Restore saved records</Button></div>)}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {message&&<p role="status" className="text-sm text-primary">{message}</p>}
    <ConfirmationModal open={!!selected} onOpenChange={open=>{if(!open)setSelected(null)}} title="Restore earlier local records?" description="Restores the saved versions of this account’s owned records. Records added afterward are kept. Remove this account’s enabled cloud copies first to avoid overwriting shared history. Download a JSON backup before continuing." confirmLabel="Restore records" onConfirm={async()=>{
      if(await db.syncSpaces.where("accountId").equals(accountId).filter(s=>s.enabled).count())throw new Error("Remove enabled cloud copies in Account & Sync before restoring local recovery records.")
      const copy=selected?await db.migrationBackups.get(selected):undefined
      if(!copy||copy.accountId!==accountId)throw new Error("This recovery copy is no longer available.")
      await restoreMigrationBackup(copy.id)
      setSelected(null);setMessage("Saved local records restored. Later records were kept.")
    }}/>
  </section>
}
