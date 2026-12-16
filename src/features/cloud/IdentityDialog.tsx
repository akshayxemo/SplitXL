import { useEffect, useRef, useState } from "react"
import QRCode from "qrcode"
import { Camera, Copy, Search, Send, StopCircle, ImagePlus } from "lucide-react"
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
    let stream: MediaStream | undefined
    const reader = new BrowserQRCodeReader()
    const read = (text: string) => {
      if (cancelled) return
      try {
        setValue(parseProfileCode(text, location.origin))
        setProfile(null)
        setSent(false)
        setError("")
        setScanning(false)
      } catch { setError("This is not a SplitXL profile QR.") }
    }
    void (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error("Camera access needs HTTPS and a supported browser. Use a QR image or account ID instead.")
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } })
      if (cancelled) { stream.getTracks().forEach(track => track.stop()); return }
      const control = await reader.decodeFromStream(stream, video.current!, result => { if (result) read(result.getText()) })
      if (cancelled) control.stop()
      else controls.current = control
    })().catch(error => {
      if (cancelled) return
      const name = error instanceof Error ? error.name : ""
      setError(name === "NotAllowedError" || name === "SecurityError"
        ? "Camera blocked. In Chrome, open this site's settings → Camera → Allow, then reload. For an installed app, open its site in Chrome to update the permission. You can also upload a QR image or enter an account ID."
        : name === "NotReadableError" ? "The camera is busy. Close other camera apps and try again, or upload a QR image."
        : name === "NotFoundError" ? "No camera found. Upload a QR image or enter an account ID."
        : error instanceof Error ? error.message : "Could not start the camera. Use a QR image or account ID.")
      setScanning(false)
    })
    return () => {
      cancelled = true
      controls.current?.stop()
      controls.current = null
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [open, scanning])
  async function readImage(file: File) {
    const url = URL.createObjectURL(file)
    setScanning(false)
    setError("")
    try {
      const result = await new BrowserQRCodeReader().decodeFromImageUrl(url)
      setValue(parseProfileCode(result.getText(), location.origin))
      setProfile(null)
      setSent(false)
    } catch { setError("No SplitXL QR found in that image. Try a clearer image or enter the account ID.") }
    finally { URL.revokeObjectURL(url) }
  }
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
        <Button type="button" variant="outline" onClick={() => { setError(""); setScanning(!scanning) }}>
          {scanning ? <StopCircle /> : <Camera />}
          {scanning ? "Stop camera" : "Scan QR"}
        </Button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">
          <ImagePlus className="size-4" /> Upload QR image
          <input className="sr-only" type="file" accept="image/*" onChange={event => {
            const file = event.target.files?.[0]
            if (file) void readImage(file)
            event.target.value = ""
          }} />
        </label>
        {scanning && (
          <video
            ref={video}
            className="aspect-video max-h-64 w-full rounded-2xl bg-black object-cover"
            autoPlay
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
