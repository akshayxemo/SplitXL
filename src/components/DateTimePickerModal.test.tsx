import { act, useState } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { FocusDialog } from "@/components/FocusDialog"
import { DateTimePickerModal } from "@/components/DateTimePickerModal"

let root: Root
let host: HTMLDivElement
function Fixture() {
  const [expenseOpen, setExpenseOpen] = useState(true)
  const [dateOpen, setDateOpen] = useState(false)
  const [value, setValue] = useState("2026-12-02T10:00:00.000Z")
  const [title, setTitle] = useState("Dinner draft")
  return <FocusDialog open={expenseOpen} onOpenChange={setExpenseOpen} title="Expense draft">
    <form onSubmit={e => { e.preventDefault(); setExpenseOpen(false) }}>
      <input aria-label="Expense title" value={title} onChange={e => setTitle(e.target.value)} />
      <button type="button" onClick={() => setDateOpen(true)}>Choose date</button>
      <output data-testid="date-value">{value}</output>
    </form>
    <DateTimePickerModal open={dateOpen} onOpenChange={setDateOpen} value={value} onChange={setValue} />
  </FocusDialog>
}
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === text)
  expect(button).toBeTruthy()
  await act(async () => button!.click())
}
async function setInput(type: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[type="${type}"]`)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  host = document.createElement("div"); document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<Fixture />))
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals() })
it("applies the child date without dismissing or submitting its expense draft", async () => {
  await click("Choose date")
  await setInput("date", "2026-12-10")
  await setInput("time", "14:30")
  await click("Apply")
  expect(document.querySelector('[role="alertdialog"]')).toBeNull()
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  expect(document.querySelector<HTMLInputElement>('[aria-label="Expense title"]')?.value).toBe("Dinner draft")
  const value = new Date(document.querySelector('[data-testid="date-value"]')!.textContent!)
  expect(value.getDate()).toBe(10)
  expect(value.getHours()).toBe(14)
  await click("Choose date")
  expect(document.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe("2026-12-10")
})
it("discards cancelled changes and initializes the next opening from the saved value", async () => {
  const saved = document.querySelector('[data-testid="date-value"]')!.textContent
  await click("Choose date")
  const original = document.querySelector<HTMLInputElement>('input[type="date"]')!.value
  await setInput("date", "2026-12-15")
  await click("Cancel")
  expect(document.querySelector('[data-testid="date-value"]')!.textContent).toBe(saved)
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  await click("Choose date")
  expect(document.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe(original)
})
it("keeps the picker open on incomplete input", async () => {
  await click("Choose date")
  await setInput("date", "")
  await click("Apply")
  expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("valid date")
})
