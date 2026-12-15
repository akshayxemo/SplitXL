import { useEffect, useRef, useState } from "react"
import QRCode from "qrcode"
import { Camera, Copy, Search, Send, StopCircle } from "lucide-react"
import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser"
import { FocusDialog } from "@/components/FocusDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { findProfile, requestFriend } from "@/lib/cloud/social"
import { parseProfileCode, profileLink, type RemoteProfile } from "@/lib/cloud/protocol"

export function AccountQRDialog({
  publicId,
  displayName,
  open,
  onClose
}: {
  publicId: string
  displayName: string
  open: boolean
  onClose: () => void
}) {
  const [image, setImage] = useState("")
  useEffect(() => {
    let active = true
    if (open)
      void QRCode.toDataURL(profileLink(publicId, location.origin), {
        width: 320,
        margin: 2,
        color: { dark: "#5034d5", light: "#ffffff" }
      }).then((value) => {
        if (active) setImage(value)
      })
    return () => {
      active = false
    }
  }, [open, publicId])
  return (
    <FocusDialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose()
      }}
      title="Your SplitXL QR"
    >
      <div className="space-y-4 text-center">
        {image && (
          <img
            src={image}
            alt={`SplitXL account QR for ${displayName}`}
            className="mx-auto w-full max-w-72 rounded-2xl border bg-white p-3"
          />
        )}
        <p className="font-semibold">{displayName}</p>
        <p className="break-all font-mono text-sm">{publicId}</p>
        <p className="text-sm text-muted-foreground">
          Scanning lets someone find your profile and request friendship. It does not sign them in
          or share your splits.
        </p>
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(publicId)}>
          <Copy />
          Copy account ID
        </Button>
      </div>
    </FocusDialog>
  )
}
type IdentityDialogProps = {
  open: boolean
  onClose: () => void
  friendId?: string
  initialValue?: string
  onRequested?: () => void
}
export function IdentityDialog(props: IdentityDialogProps) {
  return props.open ? <IdentityDialogContent {...props} /> : null
}
function IdentityDialogContent({
  open,
  onClose,
  friendId,
  initialValue = "",
  onRequested
}: IdentityDialogProps) {
  const [value, setValue] = useState(initialValue),
    [profile, setProfile] = useState<RemoteProfile | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [scanning, setScanning] = useState(false),
    [sent, setSent] = useState(false)
  const video = useRef<HTMLVideoElement>(null),
    controls = useRef<IScannerControls | null>(null)
  useEffect(() => {
    if (!open || !scanning || !video.current) return
    let cancelled = false
    const timeout = setTimeout(() => {
      if (!controls.current && !cancelled) {
        setError(
          "Camera unavailable. Enter the account ID below or try again after allowing camera access."
        )
        setScanning(false)
      }
    }, 15000)
    const reader = new BrowserQRCodeReader()
    void reader
      .decodeFromVideoDevice(undefined, video.current, (result) => {
        if (result && !cancelled) {
          try {
            const id = parseProfileCode(result.getText(), location.origin)
            setValue(id)
            setProfile(null)
            setScanning(false)
          } catch {
            setError("This is not a SplitXL profile QR.")
          }
        }
      })
      .then((control) => {
        if (cancelled) control.stop()
        else controls.current = control
      })
      .catch(() => {
        setError("Camera unavailable. Allow camera access or enter the account ID below.")
        setScanning(false)
      })
    return () => {
      cancelled = true
      clearTimeout(timeout)
      controls.current?.stop()
      controls.current = null
    }
  }, [open, scanning])
  async function find() {
    setBusy(true)
    setError("")
    setProfile(null)
    try {
      const found = await findProfile(
        value.includes("@")
          ? { email: value.trim() }
          : { publicId: parseProfileCode(value, location.origin) }
      )
      setProfile(found)
      if (!found) setError("No discoverable account found. Ask for their account ID or QR instead.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not find this account.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <FocusDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setScanning(false)
          onClose()
        }
      }}
      title="Find a SplitXL account"
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Use an exact verified email, account ID or profile QR. Confirm the person before sending a
          request.
        </p>
        <Button type="button" variant="outline" onClick={() => setScanning(!scanning)}>
          {scanning ? <StopCircle /> : <Camera />}
          {scanning ? "Stop camera" : "Scan QR"}
        </Button>
        {scanning && (
          <video
            ref={video}
            className="aspect-video max-h-64 w-full rounded-2xl bg-black object-cover"
            onError={() => {
              setError("Camera unavailable. Enter the account ID below.")
              setScanning(false)
            }}
            muted
            playsInline
            aria-label="QR scanner camera"
          />
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void find()
          }}
        >
          <Label htmlFor="account-lookup">Email or account ID</Label>
          <Input
            id="account-lookup"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setProfile(null)
              setSent(false)
            }}
            autoComplete="off"
            required
          />
          <Button type="submit" disabled={busy}>
            <Search />
            {busy ? "Finding…" : "Find account"}
          </Button>
        </form>
        {profile && (
          <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Account found
            </p>
            <p className="font-semibold">{profile.displayName}</p>
            <p className="break-all font-mono text-xs">{profile.publicId}</p>
            <Button
              disabled={busy || sent}
              onClick={async () => {
                setBusy(true)
                setError("")
                try {
                  await requestFriend(profile, friendId)
                  setSent(true)
                  onRequested?.()
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Could not send request.")
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Send />
              {sent ? "Request sent" : "Send friend request"}
            </Button>
            <p className="text-xs text-muted-foreground">
              They must accept before becoming a connected friend. Split invitations are separate.
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </FocusDialog>
  )
}
