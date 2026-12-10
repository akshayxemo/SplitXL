# Repayments and complete reports

## Money returned during a trip

Open a split's **Expenses** tab and choose **Repayment / advance**. Select the member who paid, the member who received it, the amount, and when the payment happened. Add an optional cash/UPI reference or note, then save. The repayment appears in green alongside expenses, ordered by its payment date/time. You can also record a suggested payment from **Settlements** while the split is active.

Example: Alex pays ₹4,000 for a hotel shared equally with Sam. Sam owes Alex ₹2,000. Sam returns ₹1,000 during the trip. Record that repayment: Sam now owes ₹1,000, spending remains ₹4,000, and the split stays active for more expenses. Future expenses and recorded repayments update the remaining balances automatically.

Payments can be partial, cover the remaining debt, or include an advance—even before any expenses exist. Choose any two distinct members. A fully repaid active split stays active until you explicitly start final settlement. Former members remain available. The dialog previews both members' resulting net balances. Invalid amounts, unsafe integer balances, future dates, and unresolved allocation reviews are blocked. Final settlement still caps payments at the remaining suggested amount.

Advance example: Sam owes Alex ₹200 and sends ₹2,000. Sam now has ₹1,800 credit, so Alex owes Sam ₹1,800. If Alex pays another ₹2,400 shared equally, Sam's ₹1,200 share reduces that credit to ₹600. If the trip ends there, Alex returns ₹600 to Sam. If Sam's cumulative shares use up the advance and go ₹200 beyond it, Sam owes Alex ₹200 instead. Settlement suggestions simplify the group’s net balances, so they may suggest a different payment route. The actual advance affects only its sender and recipient; it is never split among other members and does not change their expense shares. Do not add a second expense for the advance; it is already accounted for by the payment ledger. Payment records are retained in JSON backups and reports.

Use **Start settlement** when the trip is finished and you want to lock ordinary expense/member changes. Cancellation is allowed before any new payments are recorded in that settlement phase; earlier trip repayments remain in the ledger. Recording payments only logs money already exchanged; the app does not transfer money.

An expense refund from a merchant uses the existing expense-refund allocation rules. A member repayment uses the existing payment ledger: it changes the member balances, with no spending or budget impact.

## Correcting a repayment

While a split is active, expand a repayment/advance in Expenses or use its actions in Settlement payment history. **Edit** corrects the amount, sender, recipient, date/time or note; **Delete** asks for confirmation and removes the mistaken record. Both recalculate balances without changing expense allocations, spending or budgets. Cancel discards only the correction draft.

Final-settlement payments remain protected, including after an archived split is restored. Repayment corrections are locked while settling, settled or archived. New records retain their original payment phase; older records created by the trip repayment flow remain supported. Unrecognized legacy payments stay protected.

## Reports

The PDF and on-screen report include the selected saved records without reducing detail to achieve a minimal layout.

Shared split reports cover full history:

- Split name, type, description, status, creation/settlement dates, shared budget, spending totals, and category totals.
- Current and former members: expenses paid, allocated own shares (net of expense refunds), repayments sent/received, expense refunds received, and current balances.
- Per-member arithmetic showing expenses paid minus own net share, plus payments sent, minus payments and merchant refunds received. Suggested-payment checks show how individual transfers sum to each debtor’s total.
- Who should pay whom next, plus dated **Repayments and advances** history. Payments remain separate from spending and budget totals.
- A prominent **Remaining net credit** total and member breakdown after all expenses, refunds and payments. This is the ledger amount currently owed to each creditor, including unused advances and expenses paid for others, not an advance-only wallet. When historical shares need review, credit stays unconfirmed.
- A chronological record of every expense, expense refund, and repayment: amount, payer or sender/recipient, category, split method, saved allocated shares (including zero shares), percentage/selected-member instructions where present, notes, original refunded expense by title, and transaction date/time.

Personal reports offer **Selected month** or **All history** and include totals, categories, every expense, notes, saved per-expense budgets, and transaction date/time. Member/settlement sections apply only to shared splits. Shared budgets are the existing split budget; there is no separate per-member budget model.

Reports show the records currently retained in local storage. The app does not retain deleted transactions or previous edited versions, so a report cannot reconstruct those. Flagged allocations remain visibly unresolved rather than being presented as confirmed balances. Decorative emoji are removed only in PDF presentation; saved descriptions and notes remain unchanged.

Shareable reports omit internal record/member identifiers and per-record creation/edit timestamps. Each record shows the transaction date/time, people, amount, allocation and any saved notes. User-entered notes remain included.
