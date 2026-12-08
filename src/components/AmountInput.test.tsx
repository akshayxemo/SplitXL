import { act, useState } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { AmountInput } from "@/components/AmountInput"
import { FocusDialog } from "@/components/FocusDialog"
let root: Root
let host: HTMLDivElement
function Fixture() {
  const [open,setOpen] = useState(true)
  const [amount,setAmount] = useState("100")
  const [alice,setAlice] = useState("40")
  const [bob,setBob] = useState("60")
  const [saved,setSaved] = useState(0)
  return <FocusDialog open={open} onOpenChange={setOpen} title="Expense draft"><form onSubmit={event => { event.preventDefault(); setSaved(value => value+1) }}>
    <input aria-label="Description" defaultValue="Dinner draft" />
    <AmountInput label="expense amount" value={amount} onValueChange={setAmount} />
    <AmountInput label="Alice's share" value={alice} onValueChange={setAlice} />
    <AmountInput label="Bob's share" value={bob} onValueChange={setBob} />
    <button type="submit">Save expense</button><output id="saved">{saved}</output>
  </form></FocusDialog>
}
function input(label: string) { return document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)! }
async function fill(element: HTMLInputElement, value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(element,value); element.dispatchEvent(new Event("input",{ bubbles: true })) })
}
async function click(label: string) {
  const button = [...document.querySelectorAll("button")].find(button => button.getAttribute("aria-label") === label || button.textContent?.trim() === label)
  expect(button).toBeTruthy()
  await act(async () => button!.click())
}
const expression = () => document.querySelector<HTMLInputElement>('[role="alertdialog"] input')!
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  host=document.createElement("div");document.body.append(host);root=createRoot(host)
  await act(async () => root.render(<Fixture />))
})
afterEach(async () => { await act(async () => root.unmount());host.remove();vi.unstubAllGlobals() })
it("preserves ordinary typing and only applies to the chosen field without submitting the expense", async () => {
  await fill(input("expense amount"),"120.50")
  expect(input("expense amount").value).toBe("120.50")
  await click("Calculate Alice's share")
  expect(expression().value).toBe("40")
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Clear calculation")
  expect(expression().inputMode).toBe("none")
  await fill(expression(),"(15 + 10) * 2")
  await click("Apply amount")
  expect(document.querySelector('[role="alertdialog"]')).toBeNull()
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  expect(input("Alice's share").value).toBe("50.00")
  expect(input("Bob's share").value).toBe("60")
  expect(input("expense amount").value).toBe("120.50")
  expect(input("Description").value).toBe("Dinner draft")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
  await click("Save expense")
  expect(document.querySelector("#saved")?.textContent).toBe("1")
})
it("discards cancelled drafts and starts each opening from its own current value", async () => {
  await click("Calculate expense amount");await fill(expression(),"999+1");await click("Cancel")
  expect(input("expense amount").value).toBe("100")
  await click("Calculate Bob's share");expect(expression().value).toBe("60");await click("Cancel")
  await fill(input("expense amount"),"80")
  await click("Calculate expense amount");expect(expression().value).toBe("80")
})
it("blocks invalid calculations, supports keypad editing, and applies Enter without submitting the parent", async () => {
  await click("Calculate expense amount");await fill(expression(),"1/0")
  const apply = document.querySelector<HTMLButtonElement>('button[aria-label="Apply amount"]')!
  expect(apply.disabled).toBe(true)
  await act(async () => expression().dispatchEvent(new KeyboardEvent("keydown",{ key: "Enter",bubbles: true,cancelable: true })))
  expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()
  await click("Clear calculation");await click("7");await click("Add");await click("3");await click("Delete last character");await click("2")
  expect(expression().value).toBe("7+2")
  await act(async () => expression().dispatchEvent(new KeyboardEvent("keydown",{ key: "Enter",bubbles: true,cancelable: true })))
  expect(input("expense amount").value).toBe("9.00")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
})
it("closes only the calculator on Escape and leaves the amount unchanged", async () => {
  await click("Calculate expense amount")
  await fill(expression(),"100+50")
  await act(async () => expression().dispatchEvent(new KeyboardEvent("keydown",{ key: "Escape",bubbles: true,cancelable: true })))
  expect(document.querySelector('[role="alertdialog"]')).toBeNull()
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  expect(input("expense amount").value).toBe("100")
})
it("applies a keypad discount only to the selected field and leaves the expense draft open", async () => {
  await click("Calculate expense amount")
  await fill(expression(),"1000")
  await click("Subtract");await click("1");await click("0");await click("Percent")
  expect(expression().value).toBe("1000−10%")
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain("₹900.00")
  await click("Apply amount")
  expect(input("expense amount").value).toBe("900.00")
  expect(input("Alice's share").value).toBe("40")
  expect(input("Bob's share").value).toBe("60")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
})
it("supports tax percentages in a member calculator and discards cancelled percentage drafts", async () => {
  await click("Calculate Alice's share");await fill(expression(),"1000+18%")
  await click("Cancel")
  expect(input("Alice's share").value).toBe("40")
  await click("Calculate Bob's share");await fill(expression(),"1000+18%")
  await click("Apply amount")
  expect(input("Bob's share").value).toBe("1180.00")
  expect(input("Alice's share").value).toBe("40")
  expect(input("expense amount").value).toBe("100")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
})

it("rejects unsupported typed or pasted characters without altering the draft or parent amount", async () => {
  await click("Calculate expense amount")
  await fill(expression(), "100+20")
  await fill(expression(), "100+20abc")
  expect(expression().value).toBe("100+20")
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Use numbers")
  expect(document.querySelector<HTMLButtonElement>('button[aria-label="Apply amount"]')?.disabled).toBe(true)
  await act(async () => expression().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })))
  expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()
  expect(input("expense amount").value).toBe("100")
  await click("Percent")
  expect(expression().value).toBe("100+20%")
  expect(document.querySelector('[role="alert"]')).toBeNull()
  await click("Apply amount")
  expect(input("expense amount").value).toBe("120.00")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
})

it("clears only the chosen amount and keeps manual entry and cancelled calculator drafts intact", async () => {
  await click("Clear Alice's share")
  expect(input("Alice's share").value).toBe("")
  expect(document.activeElement).toBe(input("Alice's share"))
  expect(input("Alice's share").inputMode).toBe("decimal")
  expect(input("expense amount").value).toBe("100")
  expect(input("Bob's share").value).toBe("60")
  expect([...document.querySelectorAll("button")].some(button => button.getAttribute("aria-label") === "Clear Alice's share")).toBe(false)
  await fill(input("Alice's share"), "25.50")
  expect(input("Alice's share").value).toBe("25.50")
  await click("Clear expense amount")
  await click("Calculate expense amount")
  expect(expression().value).toBe("")
  await click("7")
  await click("Cancel")
  expect(input("expense amount").value).toBe("")
  expect(input("Alice's share").value).toBe("25.50")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
})

it.each([{ disabled: true }, { readOnly: true }])("does not offer clear or calculate actions for a locked amount: %o", async (props) => {
  await act(async () => root.render(<AmountInput label="locked amount" value="100" onValueChange={vi.fn()} {...props} />))
  expect(document.querySelector('[aria-label="Clear locked amount"]')).toBeNull()
  expect(document.querySelector<HTMLButtonElement>('[aria-label="Calculate locked amount"]')?.disabled).toBe(true)
  expect(input("locked amount").value).toBe("100")
})


it("clears the calculation and input errors inline without changing any expense fields", async () => {
  await click("Calculate Alice's share")
  await fill(expression(), "40+10")
  await fill(expression(), "unsupported")
  expect(document.querySelector('[role="alert"]')).not.toBeNull()
  await click("Clear calculation input")
  expect(expression().value).toBe("")
  expect(document.querySelector('[role="alert"]')).toBeNull()
  expect(document.querySelector('[aria-label="Clear calculation input"]')).toBeNull()
  expect(document.querySelector<HTMLButtonElement>('[aria-label="Apply amount"]')?.disabled).toBe(true)
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Clear calculation")
  expect(expression().inputMode).toBe("none")
  expect(input("Alice's share").value).toBe("40")
  expect(input("expense amount").value).toBe("100")
  expect(input("Bob's share").value).toBe("60")
  expect(document.querySelector("#saved")?.textContent).toBe("0")
  await click("7")
  expect(expression().value).toBe("7")
  await click("Apply amount")
  expect(input("Alice's share").value).toBe("7.00")
  expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  expect(document.querySelector("#saved")?.textContent).toBe("0")
})
