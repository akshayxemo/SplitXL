import { LocalRecovery } from "@/features/cloud/LocalRecovery"
import { useLiveQuery } from "dexie-react-hooks"
import { disconnectCloudSession } from "@/lib/cloud/accounts"
import { AccountSyncPanel } from "@/features/cloud/AccountSyncPanel"
import { AppUpdateSettings } from "@/components/AppUpdateNotice"
import { Save as ActionSave } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Download, Trash2, Upload, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select } from "@/components/ui/select"
import { ConfirmationModal } from "@/components/ConfirmationModal"
import { getAccountId } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { applyTheme, useUIStore } from "@/stores/ui.store"
import { normalizeAuthUser, updateDisplayName } from "@/features/auth/auth"
import { deleteAccountData, updateAccount } from "@/features/accounts/accounts.db"
import {
  buildImportPreview,
  downloadExport,
  exportAllData,
  exportAccountData,
  exportExpensesCsv,
  importAllData,
  importPrivateWorkspace,
  parseImportFile,
  type ExportPayload,
  type ImportPreview,
} from "@/lib/export-import"
import { db } from "@/lib/db"
import { getAccount } from "@/features/accounts/accounts.db"

export function SettingsPage() {
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const binding=useLiveQuery(()=>db.accountBindings.get(accountId),[accountId])
  const cloudImport=useLiveQuery(async()=>user.mode==="cloud"||Boolean(await db.syncSpaces.filter(space=>space.enabled).count()),[user.mode])??user.mode==="cloud"
  const setUser = useAuthStore((s) => s.setUser)
  const logout = useAuthStore((s) => s.logout)
  const navigate = useNavigate()
  const theme = useUIStore((s) => s.theme)
  const setTheme = useUIStore((s) => s.setTheme)
  const [displayName, setDisplayName] = useState(user.displayName)
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [importPayload, setImportPayload] = useState<ExportPayload | null>(null)
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null)
  const [importMode, setImportMode] = useState<"replace" | "merge">(user.mode==="cloud"?"merge":"replace")
  const [showImportModal, setShowImportModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteStep, setDeleteStep] = useState<"choose" | "confirm">("choose")

  useEffect(() => {
    void getAccount(accountId).then((acc) => {
      setEmail(user.mode === "cloud" ? binding?.email ?? user.email ?? acc?.email ?? "" : acc?.email ?? "")
      setPhone(acc?.phone ?? "")
      setDisplayName(acc?.displayName ?? user.displayName)
    })
  }, [accountId, binding?.email, user.mode, user.email, user.displayName])

  async function handleExportJson() {
    const account = await getAccount(accountId)
    const payload = await exportAllData(account)
    downloadExport(payload)
    setMessage("Backup downloaded.")
  }

  async function handleExportCsv() {
    const expenses = await db.personalExpenses.where("ownerAccountId").equals(accountId).toArray()
    const categories = await db.categories.toArray()
    const categoryMap = Object.fromEntries(categories.map((c) => [c.id, `${c.emoji ?? ""} ${c.name}`]))
    exportExpensesCsv(expenses, categoryMap)
    setMessage("CSV exported.")
  }

  async function handleImportFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setMessage(null)
    try {
      const content = await file.text()
      const payload = parseImportFile(content)
      setImportPayload(payload)
      setImportPreview(buildImportPreview(payload))
      setShowImportModal(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.")
    }
    e.target.value = ""
  }

  async function executeImport() {
    if (!importPayload) return
    try {
      if(user.mode==="cloud"||await db.syncSpaces.filter(space=>space.enabled).count()){
        const imported=await importPrivateWorkspace(importPayload)
        await disconnectCloudSession();setUser(imported);setMessage("Imported into a separate offline workspace. Existing cloud data was left intact.");setShowImportModal(false);return
      }
      await importAllData(importPayload, {
        mode: importMode,
        newUser: normalizeAuthUser(user),
      })
      if (importPayload.account) {
        setUser(normalizeAuthUser({ ...user, accountId: importPayload.account.id, displayName: importPayload.account.displayName }))
      }
      setMessage("Data imported successfully.")
      setShowImportModal(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.")
    }
  }

  async function handleSaveProfile(e?: React.FormEvent) {
    e?.preventDefault()
    setMessage(null)
    setError(null)
    try {
      const updated = await updateDisplayName(displayName)
      if (updated) {
        setUser(updated)
        await updateAccount(accountId, { displayName, email: email || undefined, phone: phone || undefined })
        setMessage("Profile updated.")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.")
    }
  }

  async function handleDeleteAccount(exportFirst: boolean) {
    if (exportFirst) await handleExportJson()
    await deleteAccountData(accountId)
    logout()
    navigate("/login", { replace: true })
  }

  function handleThemeChange(value: string) {
    const newTheme = value as "light" | "dark" | "system"
    setTheme(newTheme)
    applyTheme(newTheme)
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-muted-foreground">Account, theme, and data management</p>
      </div>

      {message && <p className="text-sm text-primary">{message}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>{user.mode === "cloud" ? "Display name and phone are editable profile details. Your verified sign-in email is managed by your cloud account." : "Local account profile"}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div>
              <Label htmlFor="profile-name">Display name</Label>
              <Input id="profile-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="profile-email">{user.mode === "cloud" ? "Verified sign-in email" : "Email (optional)"}</Label>
                <Input id="profile-email" readOnly={user.mode === "cloud"} value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="profile-phone">Phone (optional)</Label>
                <Input id="profile-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Account ID: {accountId}</p>
            <Button type="submit"><ActionSave /> Update Profile</Button>
          </form>
        </CardContent>
      </Card>

      <AccountSyncPanel />
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          <Label>Theme</Label>
          <Select value={theme} onChange={(e) => handleThemeChange(e.target.value)} className="bg-background text-foreground">
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data Export</CardTitle>
          <CardDescription>Whole device includes every local account and cached history. This account includes only owned records and dependencies. Neither backup contains sign-in secrets or grants shared access.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4"><div className="min-w-0 flex-1 basis-48"><p className="font-semibold">Whole device backup</p><p className="mt-1 text-sm text-muted-foreground">A restorable JSON file with every local account, saved ledger and cached shared history on this browser. Use it when moving or backing up this device.</p></div><Button onClick={handleExportJson}><Download className="size-4"/>Back up whole device</Button></div>
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4"><div className="min-w-0 flex-1 basis-48"><p className="font-semibold">This account’s backup</p><p className="mt-1 text-sm text-muted-foreground">A restorable JSON file for {user.displayName}: owned splits, savings goals, personal expenses, contacts and categories. Other accounts and spaces owned by someone else are excluded.</p></div><Button variant="outline" onClick={async()=>{downloadExport(await exportAccountData(accountId));setMessage("Account backup downloaded.")}}><Download className="size-4"/>Back up this account</Button></div>
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4"><div className="min-w-0 flex-1 basis-48"><p className="font-semibold">Personal expenses spreadsheet</p><p className="mt-1 text-sm text-muted-foreground">CSV of this account’s personal expenses for Excel or Sheets. Excludes split and savings activity. For viewing and analysis; it cannot be restored through Data Import.</p></div><Button variant="outline" onClick={handleExportCsv}><Download className="size-4"/>Personal expenses CSV</Button></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data Import</CardTitle>
          <CardDescription>Import a SplitXL JSON backup downloaded using either backup button above, including supported older backups. CSV and PDF reports cannot be imported.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm text-muted-foreground">{cloudImport ? "With cloud data enabled, import creates a separate offline workspace and keeps your current cloud records intact. Imported copies do not restore shared access or sign-in." : "Review the file before choosing Merge or Replace. Merge keeps existing data and adds the imported records; Replace removes the device’s existing local data and loads the backup. Sign-in and cloud access are never restored from a backup."}</p>
          <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleImportFileSelect} />
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" />
            Import JSON backup
          </Button>
          <LocalRecovery key={accountId} accountId={accountId}/>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>App updates</CardTitle><CardDescription>Keep SplitXL current without reinstalling.</CardDescription></CardHeader>
        <CardContent><AppUpdateSettings /></CardContent>
      </Card>

      <Card className="bg-destructive/5 ring-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive"><TriangleAlert className="size-5 shrink-0" /> Danger Zone</CardTitle>
          <CardDescription>Deleting your account permanently removes its local data from this device. Export a backup before continuing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <AccountSyncPanel dangerZone />
          <div className="space-y-2 border-t pt-4"><p className="font-semibold">Delete local workspace</p><p className="text-sm text-muted-foreground">Deletes this account’s device data only. Remove cloud copies first if you want them deleted too.</p>
          <Button variant="destructive" onClick={() => { setDeleteStep("choose"); setShowDeleteModal(true) }}>
            <Trash2 className="size-4" />
            Delete local workspace
          </Button>
          </div><ConfirmationModal
            open={showDeleteModal && deleteStep === "choose"}
            onOpenChange={setShowDeleteModal}
            title="Delete your account?"
            description="Deleting your account will permanently remove all local data from this device."
            confirmLabel="Export & Delete"
            cancelLabel="Cancel"
            variant="destructive"
            onConfirm={async () => {
              await handleDeleteAccount(true)
              setShowDeleteModal(false)
            }}
          />
        </CardContent>
      </Card>

      <ConfirmationModal
        open={showImportModal}
        onOpenChange={setShowImportModal}
        title={cloudImport?"Import an offline copy":"Import data"}
        description={cloudImport?"This backup will open in a separate offline workspace. Existing accounts and cloud history remain intact. Registered links and shared access are not imported.":
          importPreview
            ? `Account: ${importPreview.accountName}. Will import ${importPreview.groups} groups, ${importPreview.transactions} transactions, ${importPreview.categories} categories, ${importPreview.friends} friends, ${importPreview.vaults} savings goals and ${importPreview.vaultEntries} savings entries.`
            : "Importing data may replace or merge with your existing data."
        }
        confirmLabel={cloudImport?"Create offline copy":importMode === "replace" ? "Replace Existing Data" : "Merge Data"}
        onConfirm={executeImport}
      />

      {showImportModal && importPreview && !cloudImport && (
        <Card>
          <CardContent className="pt-6 space-y-3">
            <Label>Import mode</Label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  checked={importMode === "replace"}
                  onChange={() => setImportMode("replace")}
                />
                Replace Existing Data
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  checked={importMode === "merge"}
                  onChange={() => setImportMode("merge")}
                />
                Merge Data
              </label>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
