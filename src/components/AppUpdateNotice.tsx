import { useState } from "react"
import { RefreshCw, Clock3 } from "lucide-react"
import { useAppUpdate, applyAppUpdate, checkForAppUpdate, APP_BUILD_TIME } from "@/lib/app-update"
import { Button } from "@/components/ui/button"
import { ConfirmationModal } from "@/components/ConfirmationModal"

function UpdateButton() {
  const applying = useAppUpdate(s => s.applying)
  const [confirm, setConfirm] = useState(false)
  return <><Button size="sm" disabled={applying} onClick={() => setConfirm(true)}><RefreshCw className={applying ? "animate-spin" : ""} />{applying ? "Updating…" : "Update now"}</Button><ConfirmationModal open={confirm} onOpenChange={setConfirm} title="Update SplitXL?" description="Save any open forms in all SplitXL windows first. The app will reload to install the new version. Your saved expenses, splits, and preferences stay on this device." confirmLabel="Update and reload" onConfirm={applyAppUpdate} /></>
}
export function AppUpdateNotice() {
  const state = useAppUpdate()
  if (!state.available || state.dismissed) return null
  return <aside aria-label="App update" className="fixed inset-x-4 bottom-24 z-30 rounded-2xl border border-primary/30 bg-card p-4 shadow-xl sm:left-auto sm:right-6 sm:max-w-sm md:bottom-6">
    <p className="font-bold">A new SplitXL is ready</p><p className="mt-1 text-sm text-muted-foreground">Update when you’re ready. Saved records stay on your device.</p>
    <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={() => useAppUpdate.setState({ dismissed: true })}><Clock3 />Later</Button><UpdateButton /></div>
    {state.message && state.message !== "A new version is ready." && <p role="status" className="mt-2 text-sm">{state.message}</p>}
  </aside>
}
export function AppUpdateSettings() {
  const state = useAppUpdate()
  return <div className="space-y-4">
    <p className="text-xs text-muted-foreground">Installed build: {new Date(APP_BUILD_TIME).toLocaleString()}</p>
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={state.checking || state.applying} onClick={() => void checkForAppUpdate()}><RefreshCw className={state.checking ? "animate-spin" : ""} />{state.checking ? "Checking…" : "Check for updates"}</Button>{state.available && <UpdateButton />}</div>
    {state.message && <p role="status" className="text-sm text-muted-foreground">{state.message}</p>}
    <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground"><li>Connect to the internet and open SplitXL.</li><li>When an update is ready, save your open forms, then choose Update now.</li><li>Confirm Update and reload. Reopen the app normally; your saved records remain.</li></ol>
    <p className="text-xs text-muted-foreground">No reinstallation or data clearing is needed for app updates. Home Screen icon changes are handled separately by your browser. Use Export JSON for a backup before clearing browser storage or moving devices.</p>
  </div>
}
