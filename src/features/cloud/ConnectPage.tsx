import { useParams, Link, useNavigate } from "react-router-dom"
import { useState } from "react"
import { LogIn, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuthStore } from "@/stores/auth.store"
import { IdentityDialog } from "./IdentityDialog"
import { CloudLoginDialog } from "./CloudLoginDialog"
export function ConnectPage() {
  const { publicId } = useParams(),
    user = useAuthStore((s) => s.user),
    navigate = useNavigate(),
    [login, setLogin] = useState(false),
    [open, setOpen] = useState(true)
  return (
    <main className="mx-auto max-w-xl space-y-5 p-6">
      <h1 className="text-2xl font-bold">Connect on SplitXL</h1>
      <p className="text-muted-foreground">
        Confirm the profile and send a friend request. This link never grants access to a split.
      </p>
      {user?.mode === "cloud" ? (
        <IdentityDialog
          open={open}
          initialValue={publicId ?? ""}
          onClose={() => {
            setOpen(false)
            navigate("/friends")
          }}
        />
      ) : (
        <>
          <Button onClick={() => setLogin(true)}>
            <LogIn />
            Sign in to find this account
          </Button>
          <CloudLoginDialog
            open={login}
            onClose={() => setLogin(false)}
            localId={user?.accountId}
            onSuccess={() => setLogin(false)}
          />
        </>
      )}
      <p>
        <Link
          to={user ? "/dashboard" : "/"}
          className="inline-flex items-center gap-2 text-sm font-semibold text-primary"
        >
          <ArrowLeft className="size-4" />
          Back to home
        </Link>
      </p>
    </main>
  )
}
