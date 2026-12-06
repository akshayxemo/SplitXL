import { expect, it } from "vitest"
import { pdfText, reportFilename, reportDateTime } from "@/features/reports/report-utils"
it("removes decorative emoji while preserving currency and readable names", () => {
  expect(pdfText("🍔 Food 👨‍👩‍👦" )).toBe("Food")
  expect(pdfText("🇮🇳 Travel — ₹1,200.50")).toBe("Travel - ₹1,200.50")
  expect(pdfText("Café · José")).toBe("Café · José")
  expect(pdfText(": ", false)).toBe(": ")
  expect(pdfText(" ₹1,200.50 | ", false)).toBe(" ₹1,200.50 | ")
})
it("names downloads by brand, type, subject and local timestamp with offset", () => {
  const now = new Date(2026, 11, 5, 15, 4, 2)
  expect(reportFilename("group", "Goa / Trip 🏖️", now)).toMatch(/^SplitXL-split-goa-trip-2026-12-05_15-04-02[+-]\d{4}\.pdf$/)
  expect(reportFilename("personal", "2026-12", now)).toContain("SplitXL-personal-2026-12-")
  expect(reportDateTime("2026-12-05T12:00:00Z")).toContain("05 Dec 2026")
})
