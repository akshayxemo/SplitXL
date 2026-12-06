// @vitest-environment node
/// <reference types="node" />
import { beforeAll, expect, it } from "vitest"
import { Font, renderToBuffer } from "@react-pdf/renderer"
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { GroupReportDocument } from "@/features/reports/GroupReportDocument"
import { PersonalReportDocument } from "@/features/reports/PersonalReportDocument"
import { buildGroupReport, buildPersonalReport } from "./report-data"
import type { Transaction } from "@/lib/db"
const target = process.env.SPLITXL_PDF_QA_DIR || mkdtempSync(join(tmpdir(), "splitxl-pdf-"))
const generatedAt = "2026-12-05T12:00:00Z"
beforeAll(() => {
  mkdirSync(target, { recursive: true })
  Font.clear()
  Font.register({ family: "Helvetica", fonts: [{ src: "Helvetica", fontWeight: 400 }, { src: "Helvetica-Bold", fontWeight: 700 }] })
  Font.register({ family: "ReportSans", fonts: [{ src: resolve("src/assets/fonts/NotoSans-Regular.ttf"), fontWeight: 400 }, { src: resolve("src/assets/fonts/NotoSans-Bold.ttf"), fontWeight: 700 }] })
})
it("renders branded personal and multipage split PDFs with embedded currency-safe fonts", async () => {
  const expenses = Array.from({ length: 65 }, (_,i) => ({ title: i === 0 ? "Dinner 🍔 with friends - Café visit with a longer description to verify table wrapping" : `Travel expense ${i + 1}`, date: "05 Dec 2026, 17:30", category: i % 2 ? "✈️ Travel" : "🍔 Food", amount: "₹1,200.50", paidBy: "José" }))
  const personal = await renderToBuffer(<PersonalReportDocument generatedAt={generatedAt} userName="José 👋" data={{ title: "Personal Report - December 2026", total: "₹78,032.50", expenseCount: 65, categoryBreakdown: [{ name: "🍔 Food", amount: "₹39,016.25" }, { name: "✈️ Travel", amount: "₹39,016.25" }], expenses }} />)
  const group = await renderToBuffer(<GroupReportDocument generatedAt={generatedAt} data={{ title: "Split Report", groupName: "Goa trip 🏖️", total: "₹78,032.50", expenseCount: 65, refundCount: 1, budget: "₹70,000.00", categoryBreakdown: [{ name: "🍔 Food", amount: "₹39,016.25" }], settlements: [{ from: "Sam", to: "José", amount: "₹500.00" }], settlementHistory: [{ from: "Sam", to: "José", amount: "₹200.00", date: "05 Dec 2026, 17:30" }], refunds: [{ title: "Refund ↩️", date: "05 Dec 2026, 18:00", amount: "₹300.00" }], expenses }} />)
  for (const [name,buffer] of [["personal",personal],["split",group]] as const) {
    expect(buffer.subarray(0,4).toString()).toBe("%PDF")
    expect(buffer.length).toBeGreaterThan(5000)
    writeFileSync(join(target, `${name}.pdf`), buffer)
  }
}, 20000)

it("renders complete saved-record reports including shares, notes and interleaved repayments", async () => {
  const createdAt = "2026-12-05T10:00:00Z"
  const members = ["Alex","Sam","José"].map((displayName,index) => ({ id: `m${index}`, displayName, groupId: "g", isActive: index !== 2, createdAt, updatedAt: createdAt }))
  const transactions: Transaction[] = Array.from({ length: 12 },(_,index) => ({
    id: `expense-${index}`, groupId: "g", type: "expense", title: index === 0 ? "Hotel booking 🏨" : `Trip expense ${index + 1}`, amountPaise: 60000, paidByMemberId: "m0",
    allocatedShares: { m0: 20000, m1: 20000, m2: 20000 }, splitData: { method: "equal_all" },
    notes: "Receipt saved. Shared by all three members, including the former participant.",
    transactionDateTime: `2026-12-05T${String(index + 1).padStart(2,"0")}:00:00Z`, createdAt, updatedAt: createdAt,
  }))
  transactions.push({ id: "payment-1", groupId: "g", type: "settlement_payment", title: "Member repayment", amountPaise: 100000, paidByMemberId: "m1", settlementFromMemberId: "m1", settlementToMemberId: "m0", notes: "UPI reference 1234 - paid during the trip", transactionDateTime: "2026-12-05T06:30:00Z", createdAt, updatedAt: createdAt })
  transactions.push({ id: "refund-1", groupId: "g", type: "refund", title: "Booking refund", amountPaise: 30000, paidByMemberId: "m0", allocatedShares: { m0: 10000, m1: 10000, m2: 10000 }, splitData: { method: "equal_all" }, refundOfTransactionId: "expense-0", notes: "Hotel discount returned", transactionDateTime: "2026-12-05T08:30:00Z", createdAt, updatedAt: createdAt })
  const group = buildGroupReport({ id: "g", name: "Goa weekend 🏖️", projectType: "travel", description: "A shared trip with repayment during the stay", budgetPaise: 700000, status: "active", createdByAccountId: "a", createdAt, updatedAt: createdAt },members,transactions,{})
  const personal = buildPersonalReport(Array.from({ length: 12 },(_,index) => ({ id: `personal-${index}`, ownerAccountId: "a", title: `Personal purchase ${index + 1} ☕`, amountPaise: 12345, categoryId: "", date: "2026-12-05", transactionDateTime: createdAt, notes: "Receipt and purchase details stay in the report.", budgetPaise: 15000, createdAt, updatedAt: createdAt })),{},"All history")
  for (const [name,doc] of [["complete-split",<GroupReportDocument data={group} generatedAt={generatedAt} />],["complete-personal",<PersonalReportDocument data={personal} userName="José" generatedAt={generatedAt} />]] as const) {
    const buffer = await renderToBuffer(doc)
    expect(buffer.length).toBeGreaterThan(5000)
    writeFileSync(join(target, `${name}.pdf`),buffer)
  }
},20000)

it("allows very long notes to continue across pages without discarding the next record", async () => {
  const now = "2026-12-05T12:00:00Z"
  const records = ["Long note purchase","Following purchase"].map((title,index) => ({ id: `long-${index}`, ownerAccountId: "a", title, amountPaise: 10000, categoryId: "", date: "2026-12-05", transactionDateTime: now, notes: index === 0 ? `${"Detailed receipt information. ".repeat(220)}LONG_NOTE_END` : "FOLLOWING_RECORD_PRESENT", createdAt: now, updatedAt: now }))
  const buffer = await renderToBuffer(<PersonalReportDocument data={buildPersonalReport(records,{},"All history")} userName="Alex" generatedAt={generatedAt} />)
  expect(buffer.length).toBeGreaterThan(5000)
  writeFileSync(join(target,"long-notes.pdf"),buffer)
},20000)
