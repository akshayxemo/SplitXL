/** A bounded bar scales to spending once it exceeds the original budget. */
export function budgetBreakdown(spent: number, budget: number) {
  if (!Number.isFinite(budget) || budget <= 0) return null
  const actual = Math.max(0, Number.isFinite(spent) ? spent : 0)
  const scale = Math.max(actual, budget)
  return {
    withinPercent: Math.min(actual, budget) / scale * 100,
    overPercent: Math.max(0, actual - budget) / scale * 100,
    budgetPosition: budget / scale * 100,
    usedPercent: actual / budget * 100,
    remaining: Math.max(0, budget - actual),
    excess: Math.max(0, actual - budget),
  }
}
