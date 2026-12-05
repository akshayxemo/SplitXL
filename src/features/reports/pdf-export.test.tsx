// @vitest-environment node
/// <reference types="node" />
import { beforeAll, expect, it } from "vitest"
import { Font, renderToBuffer } from "@react-pdf/renderer"
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { GroupReportDocument } from "@/features/reports/GroupReportDocument"
import { PersonalReportDocument } from "@/features/reports/PersonalReportDocument"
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
