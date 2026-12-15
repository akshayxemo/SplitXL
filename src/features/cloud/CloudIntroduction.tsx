import { useState } from "react"
import { CloudUpload, Check } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { useAuthStore } from "@/stores/auth.store"
export function CloudIntroduction() {
  const user = useAuthStore((s) => s.user)!
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem(`splitxl-offline-choice:${user.accountId}`) === "1"
  )
  if (user.mode === "cloud" || dismissed) return null
  return (
    <aside className="mb-5 space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
      <div>
        <p className="font-semibold">Your offline workspace is still here</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Keep using SplitXL on this device, or set up an account to choose cloud data and
          collaborate. Updating never uploads your history automatically.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            localStorage.setItem(`splitxl-offline-choice:${user.accountId}`, "1")
            setDismissed(true)
          }}
        >
          <Check />
          Continue offline
        </Button>
        <Button size="sm" render={<Link to="/settings#account-sync" />}>
          <CloudUpload />
          Set up account and sync
        </Button>
      </div>
    </aside>
  )
}
