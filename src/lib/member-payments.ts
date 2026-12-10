import type { Transaction } from "./db"

/** Legacy trip records used this fixed title before paymentPhase was persisted. */
export function isTripRepayment(transaction: Transaction): boolean {
  return transaction.type === "settlement_payment" && (
    transaction.paymentPhase === "trip" ||
    (transaction.paymentPhase == null && transaction.title === "Member repayment")
  )
}
