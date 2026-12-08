import { expect, it } from "vitest"
import { calculateAmount } from "@/lib/calculator"
import { parseINR } from "@/lib/money"

it.each([
  ["120 + 80 * 2", "280.00"], ["(120 + 80) ÷ 2", "100.00"],
  ["0.1 + 0.2", "0.30"], ["1.005", "1.01"], ["10 / 3", "3.33"],
  ["2 / 3", "0.67"], [".5 × 3", "1.50"], ["10 - 10", "0.00"],
  ["-2 * -3", "6.00"], ["12 / -3 + 5", "1.00"], ["10. + 1", "11.00"],
  ["1 / 3 * 3", "1.00"], ["0.004 + 0.004", "0.01"], ["1000000 + 0.01", "1000000.01"],
])("calculates %s and rounds once to paise", (expression,value) => {
  const result = calculateAmount(expression)
  expect(result.value).toBe(value)
  expect(result.paise).toBe(parseINR(value))
})
it.each(["", "1+", "()", "(1+2", "1+2)", "2(3)", "1/0", "1/(2-2)", "2-3", "1e3", "Infinity", "1 2", "1 .2", "1. 2", "1,000", "Math.random()", "alert(1)", "1;2", "9".repeat(121), "99999999999999999", "90071992547409.90"])("rejects unsafe or incomplete expressions: %s", expression => {
  expect(() => calculateAmount(expression)).toThrow()
})
