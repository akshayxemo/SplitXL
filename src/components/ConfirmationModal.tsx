import { useState } from "react"
import { TriangleAlert, X, Check, Trash2, LoaderCircle } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface ConfirmationModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: "default" | "destructive"
  onConfirm: () => void | Promise<void>
}

export function ConfirmationModal({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  onConfirm,
}: ConfirmationModalProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!pending) { setError(null); onOpenChange(next) } }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className={variant === "destructive" ? "flex items-center gap-2 text-destructive" : undefined}>{variant === "destructive" && <TriangleAlert className="size-5 shrink-0" />}{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}><X />{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            className={variant === "destructive" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
            disabled={pending}
            onClick={async (event) => {
              event.preventDefault()
              if (pending) return
              setPending(true)
              setError(null)
              try { await onConfirm(); onOpenChange(false) }
              catch (err) { setError(err instanceof Error ? err.message : "Could not complete this action. Please try again.") }
              finally { setPending(false) }
            }}
          >
            {pending ? <LoaderCircle className="animate-spin" /> : variant === "destructive" ? <Trash2 /> : <Check />}
            {pending ? "Please wait…" : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
