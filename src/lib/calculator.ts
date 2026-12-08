import { parseINR } from "@/lib/money"
type Fraction = { n: bigint; d: bigint; percent?: boolean }

/** Arithmetic and contextual percentages only; never evaluates JavaScript. Round once to paise. */
export function calculateAmount(expression: string): { paise: number; value: string } {
  const input = expression.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s/g, "")
  if (!input || expression.length > 120 || /\d\s+[\d.]|\.\s+\d/.test(expression) || !/^[\d.%+*/()-]+$/.test(input)) throw new Error("Enter a calculation using numbers, +, −, ×, ÷, % and parentheses.")
  let position = 0
  function primary(): Fraction {
    const char = input[position]
    if (char === "+" || char === "-") { position++; const value = primary(); return { ...value, n: char === "-" ? -value.n : value.n } }
    let value: Fraction
    if (char === "(") {
      position++
      value = sum()
      if (input[position++] !== ")") throw new Error("Close each parenthesis.")
    } else {
      const number = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(input.slice(position))?.[0]
      if (!number) throw new Error("Complete the calculation before applying it.")
      position += number.length
      const [whole, decimal = ""] = number.split(".")
      value = { n: BigInt((whole || "0") + decimal), d: 10n ** BigInt(decimal.length) }
    }
    if (input[position] === "%") {
      if (value.percent) throw new Error("Use one percentage sign per value.")
      position++
      value = { n: value.n, d: value.d * 100n, percent: true }
    }
    return value
  }
  function product(): Fraction {
    let value = primary()
    while (input[position] === "*" || input[position] === "/") {
      const operator = input[position++]
      const next = primary()
      if (operator === "/" && next.n === 0n) throw new Error("Cannot divide by zero.")
      value = operator === "*" ? { n: value.n * next.n, d: value.d * next.d } : { n: value.n * next.d, d: value.d * next.n }
      if (value.d < 0n) value = { n: -value.n, d: -value.d }
    }
    return value
  }
  function sum(): Fraction {
    let value = product()
    while (input[position] === "+" || input[position] === "-") {
      const operator = input[position++]
      let next = product()
      // A standalone percentage after + or - applies to the running subtotal.
      // Multiplication/division consume percentages as ordinary fractions.
      if (next.percent) next = { n: value.n * next.n, d: value.d * next.d }
      value = { n: value.n * next.d + (operator === "+" ? next.n : -next.n) * value.d, d: value.d * next.d }
    }
    return value
  }
  const result = sum()
  if (position !== input.length) throw new Error("Check the operators and parentheses.")
  if (result.n < 0n) throw new Error("The amount must be zero or more.")
  const paise = (result.n * 200n + result.d) / (result.d * 2n)
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("This amount is too large.")
  const value = `${paise / 100n}.${(paise % 100n).toString().padStart(2,"0")}`
  if (parseINR(value) !== Number(paise)) throw new Error("This amount is too large to enter precisely.")
  return { paise: Number(paise), value }
}
