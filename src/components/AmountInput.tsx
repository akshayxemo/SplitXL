import { useId, useRef, useState, type ComponentProps, type SetStateAction } from "react"
import { Delete, Calculator, Check, RotateCcw, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { calculateAmount } from "@/lib/calculator"
import { formatINR } from "@/lib/money"
import { cn } from "@/lib/utils"

type AmountInputProps = Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string
  onValueChange: (value: string) => void
  label: string
}

export function AmountInput({ value, onValueChange, label, disabled, readOnly, className, ...props }: AmountInputProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  return <span className="flex min-w-0 items-center gap-2">
    <span className="relative min-w-0 flex-1">
      <Input {...props} className={cn(className, value && !disabled && !readOnly && "pr-12")} aria-label={props["aria-label"] ?? label} inputMode="decimal" value={value} disabled={disabled} readOnly={readOnly} onChange={event => onValueChange(event.target.value)} />
      {value && !disabled && !readOnly && <Button type="button" variant="ghost" size="icon-sm" className="absolute right-1 top-1 text-muted-foreground" aria-label={`Clear ${label}`} title={`Clear ${label}`} onClick={event => {
        onValueChange("")
        event.currentTarget.parentElement?.querySelector("input")?.focus()
      }}><X className="size-4" /></Button>}
    </span>
    <Button ref={triggerRef} type="button" variant="outline" className="size-12 shrink-0 px-0" aria-label={`Calculate ${label}`} title={`Calculate ${label}`} disabled={disabled || readOnly} onClick={() => setOpen(true)}><Calculator className="size-5" /></Button>
    <AlertDialog open={open} onOpenChange={setOpen}>
      {open && <CalculatorDraft initial={value} label={label} onReturnFocus={() => triggerRef.current?.focus()} onCancel={() => setOpen(false)} onApply={amount => { onValueChange(amount); setOpen(false) }} />}
    </AlertDialog>
  </span>
}

function CalculatorDraft({ initial, label, onApply, onCancel, onReturnFocus }: { initial: string; label: string; onApply: (value: string) => void; onCancel: () => void; onReturnFocus: () => void }) {
  const id = useId()
  const clearRef = useRef<HTMLButtonElement>(null)
  const [expression, setDraft] = useState(initial)
  const [inputError, setInputError] = useState("")
  function setExpression(next: SetStateAction<string>) {
    setInputError("")
    setDraft(next)
  }
  let result: ReturnType<typeof calculateAmount> | undefined
  let error = ""
  try { result = calculateAmount(expression) } catch (err) { error = err instanceof Error ? err.message : "Check the calculation." }
  const apply = () => { if (result && !inputError) onApply(result.value) }
  const keys = ["7","8","9","÷","4","5","6","×","1","2","3","−","0",".","=","+"]
  const names: Record<string,string> = { "÷": "Divide", "×": "Multiply", "−": "Subtract", "+": "Add", "=": "Equals", ".": "Decimal point" }
  return <AlertDialogContent className="max-h-[92dvh] max-w-sm overflow-y-auto p-5" onOpenAutoFocus={event => { event.preventDefault(); clearRef.current?.focus() }} onCloseAutoFocus={event => { event.preventDefault(); onReturnFocus() }} onKeyDown={event => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); event.stopPropagation(); apply() }
  }}>
    <AlertDialogHeader><AlertDialogTitle>Calculator</AlertDialogTitle><AlertDialogDescription>For {label}. Apply fills this field; save the record separately.</AlertDialogDescription></AlertDialogHeader>
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold">Calculation</label>
      <div className="flex min-w-0 gap-2"><span className="relative min-w-0 flex-1"><Input className={cn((expression || inputError) && "pr-12")} id={id} value={expression} inputMode="none" spellCheck={false} onChange={event => {
        const next = event.target.value
        if (/^[0-9.\s%+*/()×÷−-]*$/.test(next)) setExpression(next)
        else setInputError("Use numbers, +, −, ×, ÷, %, decimals and parentheses only.")
      }} placeholder="e.g. (120 + 80) ÷ 2" maxLength={120} autoComplete="off" aria-invalid={!!inputError} aria-describedby={`${id}-hint ${id}-result`} />
        {(expression || inputError) && <Button type="button" variant="ghost" size="icon-sm" className="absolute right-1 top-1 text-muted-foreground" aria-label="Clear calculation input" title="Clear calculation" onClick={() => {
          setExpression("")
          clearRef.current?.focus()
        }}><X className="size-4" /></Button>}
      </span><Button type="button" variant="outline" className="size-12 shrink-0 px-0 text-lg" aria-label="Percent" title="Percentage" onClick={() => setExpression(value => (value + "%").slice(0,120))}>%</Button></div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">Discount: 1000 − 10% · Tax: 1000 + 18%</p>
    </div>
    <div id={`${id}-result`} aria-live="polite" className="min-h-16 break-words rounded-xl border border-primary/20 bg-primary/5 p-3">
      {inputError ? <p role="alert" className="text-sm text-destructive">{inputError}</p> : result ? <><p className="text-xl font-bold tabular-nums text-primary">{formatINR(result.paise)}</p><p className="text-xs text-muted-foreground">Rounded to the nearest paise</p></> : <p className="text-sm text-muted-foreground">{expression ? error : "Enter a calculation to see the result."}</p>}
    </div>
    <div className="grid grid-cols-4 gap-2">
      <Button type="button" variant="outline" aria-label="Open parenthesis" onClick={() => setExpression(value => (value + "(").slice(0,120))}>(</Button>
      <Button type="button" variant="outline" aria-label="Close parenthesis" onClick={() => setExpression(value => (value + ")").slice(0,120))}>)</Button>
      <Button type="button" variant="outline" ref={clearRef} aria-label="Clear calculation" onClick={() => setExpression("")}><RotateCcw className="size-4" /></Button>
      <Button type="button" variant="outline" aria-label="Delete last character" onClick={() => setExpression(value => value.slice(0,-1))}><Delete className="size-4" /></Button>
      {keys.map(key => <Button key={key} type="button" variant="outline" className="text-lg" aria-label={names[key] ?? key} disabled={key === "=" && !result} onClick={() => setExpression(value => key === "=" ? result!.value : (value + key).slice(0,120))}>{key}</Button>)}
    </div>
    <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" onClick={onCancel}><X />Cancel</Button><Button type="button" aria-label="Apply amount" disabled={!result || !!inputError} onClick={apply}><Check />Apply</Button></div>
  </AlertDialogContent>
}
