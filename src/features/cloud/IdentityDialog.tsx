import { useCallback, useEffect, useRef, useState } from "react"
import QRCode from "qrcode"
import { Camera, Copy, Search, Send, StopCircle, ImagePlus } from "lucide-react"
import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser"
import { FocusDialog } from "@/components/FocusDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { findProfile, requestFriend } from "@/lib/cloud/social"
import { parseProfileCode, type RemoteProfile } from "@/lib/cloud/protocol"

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
      void QRCode.toDataURL(publicId, {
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
    controls = useRef<IScannerControls | null>(null),
    media = useRef<MediaStream | null>(null),
    generation = useRef(0)
  const [requestingCamera, setRequestingCamera] = useState(false)
  const stopCamera = useCallback(() => {
    generation.current++
    controls.current?.stop()
    controls.current = null
    media.current?.getTracks().forEach(track => track.stop())
    media.current = null
    setScanning(false)
    setRequestingCamera(false)
  }, [])
  useEffect(() => () => {
    generation.current++
    controls.current?.stop()
    media.current?.getTracks().forEach(track => track.stop())
  }, [])
  async function startCamera() {
    const attempt = ++generation.current
    setError("")
    setRequestingCamera(true)
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error("Camera scanning needs HTTPS and a supported browser. Open SplitXL directly in Chrome or Safari, or upload a QR image.")
      // Invoke permission directly in the tap handler, before asynchronous rendering.
      const stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"}}})
      if (generation.current !== attempt) {stream.getTracks().forEach(track=>track.stop());return}
      media.current = stream
      setRequestingCamera(false)
      setScanning(true)
    } catch (error) {
      if (generation.current !== attempt) return
      setRequestingCamera(false)
      const name = error instanceof Error ? error.name : ""
      setError(name === "NotAllowedError" || name === "SecurityError"
        ? "Camera permission was denied by the browser or phone. Allow Camera in this site's Chrome settings AND your phone’s Settings → Apps → Chrome → Permissions. Then tap Scan QR again. If using a built-in browser, open SplitXL directly in Chrome/Safari. QR image upload and account ID work without camera permission."
        : name === "NotReadableError" ? "Camera is busy. Close other camera apps and try again, or upload a QR image."
        : name === "NotFoundError" ? "No camera found. Upload a QR image or enter the account ID."
        : error instanceof Error ? error.message : "Could not open the camera. Upload a QR image or enter an account ID.")
    }
  }
  useEffect(() => {
    if (!open || !scanning || !video.current || !media.current) return
    let cancelled = false
    const stream = media.current
    void new BrowserQRCodeReader().decodeFromStream(stream, video.current, result => {
      if (!result || cancelled) return
      try {
        setValue(parseProfileCode(result.getText(), location.origin))
        setProfile(null);setSent(false);setError("")
        stopCamera()
      } catch (error) {setError(error instanceof Error ? error.message : "This QR does not contain a SplitXL account ID.")}
    }).then(control => {
      if (cancelled) control.stop()
      else controls.current = control
    }).catch(() => {
      if (!cancelled) {stopCamera();setError("The camera opened, but the scanner could not start. Try again or upload a QR image.")}
    })
    return () => {
      cancelled = true
      controls.current?.stop()
      controls.current = null
      stream.getTracks().forEach(track => track.stop())
      if (media.current === stream) media.current = null
    }
  }, [open, scanning, stopCamera])
  async function readImage(file: File) {
    stopCamera()
    setError("")
    setProfile(null)
    setBusy(true)
    const url = URL.createObjectURL(file)
    try {
      let text: string
      try {text = (await new BrowserQRCodeReader().decodeFromImageUrl(url)).getText()}
      catch {throw new Error("Could not read a QR from this image. Upload the original QR image with all four corners visible, or enter the account ID.")}
      // A successfully decoded image can still contain unrelated text. Keep that error distinct.
      setValue(parseProfileCode(text, location.origin))
      setSent(false)
    } catch (error) {setError(error instanceof Error ? error.message : "Could not read this image.")}
    finally {URL.revokeObjectURL(url);setBusy(false)}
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
          stopCamera()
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
        <Button type="button" variant="outline" disabled={busy} onClick={() => { if(scanning || requestingCamera) stopCamera(); else void startCamera() }}>
          {scanning || requestingCamera ? <StopCircle /> : <Camera />}
          {scanning ? "Stop camera" : requestingCamera ? "Cancel camera request" : "Scan QR"}
        </Button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">
          <ImagePlus className="size-4" /> Upload QR image
          <input className="sr-only" type="file" accept="image/*" disabled={busy} onChange={event => {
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
