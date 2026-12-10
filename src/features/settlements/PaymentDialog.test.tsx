import { act } from "react"
import { createRoot,type Root } from "react-dom/client"
import { afterEach,beforeEach,expect,it,vi } from "vitest"
import { PaymentDialog } from "./PaymentDialog"
import { markSettlementPaid } from "./settlements.db"
vi.mock("./settlements.db",()=>({markSettlementPaid:vi.fn().mockResolvedValue({})}))
const now="2026-12-01T00:00:00.000Z"
const members=["a","b"].map(id=>({id,groupId:"g",displayName:id==="a"?"Alex":"Sam",isActive:true,createdAt:now,updatedAt:now}))
let root:Root,host:HTMLDivElement
beforeEach(()=>{vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);vi.mocked(markSettlementPaid).mockClear();host=document.createElement("div");document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()})
async function change(el:HTMLInputElement|HTMLSelectElement,value:string){await act(async()=>{Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,"value")!.set!.call(el,value);el.dispatchEvent(new Event(el instanceof HTMLSelectElement?"change":"input",{bubbles:true}))})}
it.each([false,true])("accepts an advance with no debt, including when launched from a suggested payment: %s",async(suggested)=>{
 const close=vi.fn()
 await act(async()=>root.render(<PaymentDialog groupId="g" members={members} transactions={[]} allowAdvance debt={suggested?{fromMemberId:"b",toMemberId:"a",amountPaise:20000}:undefined} onClose={close}/>))
 const selects=[...document.querySelectorAll("select")]
 expect(selects).toHaveLength(2)
 await change(selects[0],"b");await change(selects[1],"a")
 await change(document.querySelector<HTMLInputElement>('[aria-label="payment amount"]')!,"2000")
 expect(document.body.textContent).toContain("Sam is owed ₹2,000.00")
 expect(document.body.textContent).not.toContain("Up to")
 const save=[...document.querySelectorAll("button")].find(b=>b.textContent==="Save payment")!
 expect(save.disabled).toBe(false)
 await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})))
 expect(markSettlementPaid).toHaveBeenCalledWith(expect.objectContaining({fromMemberId:"b",toMemberId:"a",amountPaise:200000}))
 expect(close).toHaveBeenCalledOnce()
})
it("keeps final settlement payment directions and limit visible",async()=>{
 await act(async()=>root.render(<PaymentDialog groupId="g" members={members} transactions={[]} debt={{fromMemberId:"b",toMemberId:"a",amountPaise:20000}} onClose={vi.fn()}/>))
 expect(document.querySelectorAll("select")).toHaveLength(0)
 expect(document.body.textContent).toContain("Up to ₹200.00")
 expect(document.body.textContent).not.toContain("After this payment")
})
it("prefills a repayment correction and previews its replacement instead of counting it twice",async()=>{
 const close=vi.fn()
 const repayment={id:"p",groupId:"g",type:"settlement_payment" as const,title:"Member repayment",paymentPhase:"trip" as const,amountPaise:200000,paidByMemberId:"b",settlementFromMemberId:"b",settlementToMemberId:"a",transactionDateTime:now,notes:"Original note",createdAt:now,updatedAt:now}
 await act(async()=>root.render(<PaymentDialog groupId="g" members={members} transactions={[repayment]} repayment={repayment} allowAdvance onClose={close}/>))
 expect(document.body.textContent).toContain("Sam is owed ₹2,000.00")
 expect(document.querySelector("textarea")?.value).toBe("Original note")
 await change(document.querySelector<HTMLInputElement>('[aria-label="payment amount"]')!,"1000")
 expect(document.body.textContent).toContain("Sam is owed ₹1,000.00")
 await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})))
 expect(markSettlementPaid).toHaveBeenCalledWith(expect.objectContaining({repaymentId:"p",amountPaise:100000,note:"Original note",fromMemberId:"b",toMemberId:"a"}))
 expect(close).toHaveBeenCalledOnce()
})
it("cancels a repayment edit without writing changes",async()=>{
 const close=vi.fn()
 const repayment={id:"p",groupId:"g",type:"settlement_payment" as const,title:"Member repayment",amountPaise:200000,paidByMemberId:"b",settlementToMemberId:"a",transactionDateTime:now,createdAt:now,updatedAt:now}
 await act(async()=>root.render(<PaymentDialog groupId="g" members={members} transactions={[repayment]} repayment={repayment} allowAdvance onClose={close}/>))
 await change(document.querySelector<HTMLInputElement>('[aria-label="payment amount"]')!,"1")
 await act(async()=>[...document.querySelectorAll("button")].find(b=>b.textContent==="Cancel")!.click())
 expect(close).toHaveBeenCalledOnce()
 expect(markSettlementPaid).not.toHaveBeenCalled()
})
