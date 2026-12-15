import { useState } from "react"
import { Mail, KeyRound, BadgeCheck, Send, LogIn, UserRoundPlus } from "lucide-react"
import { FocusDialog } from "@/components/FocusDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { firebaseConfigured } from "@/lib/cloud/firebase"
import {
  bindSignedInAccount,
  loginCloud,
  resendVerification,
  resetCloudPassword
} from "@/lib/cloud/accounts"

type CloudLoginProps = {
  open: boolean
  onClose: () => void
  onSuccess: () => void
  localId?: string
}
export function CloudLoginDialog(props: CloudLoginProps) {
  return props.open ? <CloudLoginContent {...props} /> : null
}
function CloudLoginContent({ open, onClose, onSuccess, localId }: CloudLoginProps) {
  const [register, setRegister] = useState(false),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("")
  async function run(action: () => Promise<unknown>, success = false) {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const result = await action()
      if (result && typeof result === "object" && "verificationSent" in result)
        setMessage(
          "Verification email sent. Open its link, then choose ‘I verified my email’ here."
        )
      else if (success) onSuccess()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in could not finish.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <FocusDialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose()
      }}
      title={register ? "Create your SplitXL account" : "Sign in to SplitXL"}
    >
      {!firebaseConfigured ? (
        <p className="rounded-xl bg-muted p-4 text-sm">
          Account sign-in is unavailable on this installation. Your offline workspace and backups
          remain available.
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Your device data stays here. After sign-in, choose what to sync. An internet connection
            is needed for sign-in.
          </p>
          <Button
            type="button"
            variant="outline"
            className="w-full gap-2.5 border-[#747775] bg-white text-[#1f1f1f] hover:bg-[#f2f2f2] dark:border-[#8e918f] dark:bg-white dark:text-[#1f1f1f] dark:hover:bg-[#f2f2f2]"
            disabled={busy}
            onClick={() => run(() => loginCloud({ method: "google", localId }), true)}
          >
            {/* Official Google Identity logo: https://developers.google.com/identity/branding-guidelines */}
            <img src="/google-g.png" alt="" aria-hidden="true" width={18} height={18} className="size-[18px] shrink-0 object-contain" />
            Continue with Google
          </Button>
          <p className="text-xs text-muted-foreground">
            Verified accounts can be found by exact email. Others see only your public name and
            account ID; they must request friendship. You can disable email discovery in Account &
            Sync.
          </p>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void run(
                () =>
                  loginCloud({
                    method: "email",
                    email,
                    password,
                    displayName: name,
                    register,
                    localId
                  }),
                true
              )
            }}
          >
            {register && (
              <div className="space-y-2">
                <Label htmlFor="cloud-name">Display name</Label>
                <Input
                  id="cloud-name"
                  autoComplete="nickname"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={2}
                  maxLength={32}
                  required
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="cloud-email">Email</Label>
              <Input
                id="cloud-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cloud-password">Password</Label>
              <Input
                id="cloud-password"
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {register && (
              <p className="text-xs text-muted-foreground">
                After email verification, people who know your exact email can find your public name
                and send a friend request. You can turn discovery off in Account & Sync. Email
                addresses are not publicly listed.
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {register ? <UserRoundPlus /> : <Mail />}
              {busy ? "Please wait…" : register ? "Create account" : "Sign in with email"}
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRegister(!register)
                setError("")
                setMessage("")
              }}
            >
              {register ? <LogIn /> : <UserRoundPlus />}
              {register ? "I already have an account" : "Create an email account"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await resetCloudPassword(email)
                  setMessage(
                    "If this account can receive a password reset, an email will arrive shortly."
                  )
                })
              }
            >
              <KeyRound />
              Reset password
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => run(() => bindSignedInAccount(localId), true)}
            >
              <BadgeCheck />I verified my email
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await resendVerification()
                  setMessage("Verification email sent.")
                })
              }
            >
              <Send />
              Resend verification
            </Button>
          </div>
          {message && (
            <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </FocusDialog>
  )
}
