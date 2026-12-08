import { Check as ActionCheck, X } from "lucide-react"
import { useId, useState } from "react"
import { format } from "date-fns"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface DateTimePickerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  value?: string
  onChange: (isoDateTime: string) => void
  title?: string
  description?: string
}

export function DateTimePickerModal({
  open,
  onOpenChange,
  value,
  onChange,
  title = "Select date & time",
  description,
}: DateTimePickerModalProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {open && <DateTimeDraft value={value} title={title} description={description} onChange={onChange} onOpenChange={onOpenChange} />}
    </AlertDialog>
  )
}

function DateTimeDraft({ value, title, description, onChange, onOpenChange }: Omit<DateTimePickerModalProps, "open">) {
  const initial = value ? new Date(value) : new Date()
  const [date, setDate] = useState(format(initial, "yyyy-MM-dd"))
  const [time, setTime] = useState(format(initial, "HH:mm"))
  const [error, setError] = useState("")
  const dateId = useId()
  const timeId = useId()

  function handleApply() {
    const selected = new Date(`${date}T${time}:00`)
    if (!date || !time || Number.isNaN(selected.getTime())) {
      setError("Choose a valid date and time.")
      return
    }
    onChange(selected.toISOString())
    onOpenChange(false)
  }

  return (
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description ?? "Choose when this expense happened. Apply updates the date; save the expense separately."}</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor={dateId}>Date</Label><Input id={dateId} type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        <div><Label htmlFor={timeId}>Time</Label><Input id={timeId} type="time" value={time} onChange={e => setTime(e.target.value)} /></div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <AlertDialogFooter>
        <AlertDialogCancel type="button"><X />Cancel</AlertDialogCancel>
        <Button type="button" onClick={handleApply}><ActionCheck />Apply</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  return `${format(d, "MMM d, yyyy")} · ${format(d, "h:mm a")}`
}

// eslint-disable-next-line react-refresh/only-export-components
export function isoToDateString(iso: string): string {
  return format(new Date(iso), "yyyy-MM-dd")
}
