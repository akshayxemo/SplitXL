import { expect, it } from "vitest"
import { budgetBreakdown } from "@/lib/budget"
it("shows actual fill while under or exactly at budget", () => {
  expect(budgetBreakdown(600000, 1200000)).toMatchObject({ withinPercent: 50, overPercent: 0, remaining: 600000 })
  expect(budgetBreakdown(1200000, 1200000)).toMatchObject({ withinPercent: 100, overPercent: 0, excess: 0 })
})
it("keeps planned and excess spending as proportional, distinct segments", () => {
  expect(budgetBreakdown(1500000, 1200000)).toMatchObject({ withinPercent: 80, overPercent: 20, usedPercent: 125, excess: 300000 })
  const huge = budgetBreakdown(6000000, 1200000)!
  expect(huge.withinPercent + huge.overPercent).toBe(100)
  expect(budgetBreakdown(0, 1200000)?.withinPercent).toBe(0)
  expect(budgetBreakdown(100, 0)).toBeNull()
})
