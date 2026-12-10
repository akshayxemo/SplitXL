import { Document } from "@react-pdf/renderer"
import { ReportPage, ReportSummary, ReportTable, ReportText, ReportRecords } from "@/features/reports/ReportLayout"
import type { ReportRecord } from "./report-data"
import { pdfText } from "@/features/reports/report-utils"
interface GroupReportData {
  title: string
  groupName: string
  total: string
  expenseCount: number
  refundCount?: number
  budget: string
  needsReview?: boolean
  categoryBreakdown?: { name: string; amount: string }[]
  settlements: { from: string; to: string; amount: string }[]
  settlementHistory?: { from: string; to: string; amount: string; date: string; kind?: string }[]
  expenses: { title: string; date: string; amount: string; paidBy: string; category?: string }[]
  refunds?: { title: string; date: string; amount: string }[]
  records?: ReportRecord[]
  metadata?: { label: string; value: string }[]
  members?: { name: string; paid: string; share: string; balance: string; sent: string; received: string; refunds: string; calculation?: string }[]
  refundTotal?: string
  paymentTotal?: string
  tripPaymentTotal?: string
  finalPaymentTotal?: string
  paymentChecks?: { name: string; calculation: string }[]
  remainingCredit?: { total: string; members: { name: string; amount: string }[] }
}
export function GroupReportDocument({ data, generatedAt = new Date().toISOString() }: { data: GroupReportData; generatedAt?: string }) {
  return <Document title={pdfText(data.title)} author="SplitXL" creator="SplitXL" subject="Shared split expense report">
    <ReportPage reportType="SHARED SPLIT REPORT" title={data.groupName} subtitle="Full history" generatedAt={generatedAt}>
      <ReportSummary items={[{ label: "TOTAL SPENDING", value: data.total }, { label: "BUDGET", value: data.budget }, { label: "EXPENSES / REFUNDS", value: `${data.expenseCount} / ${data.refundCount ?? 0}` }]} />
      {data.remainingCredit && <ReportSummary items={[{ label: "REPAYMENTS / ADVANCES", value: data.tripPaymentTotal ?? data.paymentTotal ?? "₹0.00" }, { label: "FINAL SETTLEMENT PAID", value: data.finalPaymentTotal ?? "₹0.00" }, { label: "REMAINING NET CREDIT", value: data.remainingCredit.total }]} />}
      {(data.metadata ?? []).map(item => <ReportText key={item.label} style={{ fontSize: 8, marginBottom: 5 }}>{item.label}: {item.value}</ReportText>)}
      {data.paymentTotal && <ReportText style={{ fontSize: 8, color: "#727589", marginTop: 7, marginBottom: 12 }}>Member payments (repayments and advances): {data.paymentTotal} | Expense refunds: {data.refundTotal ?? "-"}. Member payments are transfers, not expenses or budget use. Shares account for expense refunds; balances also include all payments.</ReportText>}
      {data.needsReview && <ReportText style={{ color: "#9a4d00", backgroundColor: "#fff5e5", padding: 10, marginBottom: 12 }}>Some historical shares need review. Outstanding balances below are provisional until those expenses are corrected.</ReportText>}
      {data.remainingCredit && <>
        <ReportTable title="Remaining credit by member" empty={data.needsReview ? "Review flagged shares to confirm remaining credit." : "No remaining credit. All member balances are even."} columns={[{ label: "Member", width: 65 },{ label: "Credit owed back", width: 35, align: "right" }]} rows={data.remainingCredit.members.map(m => [m.name,m.amount])} />
        <ReportText style={{ fontSize: 8, color: "#727589", marginBottom: 12 }}>Net credit is what a member is currently owed after all expenses, refunds and payments. It includes unused advances and expenses paid for others, rather than a separate savings balance. Later expenses can reduce it; outstanding settlements show who should pay it back.</ReportText>
      </>}
      {data.members && <>
        <ReportTable title="Member contributions and balances" columns={[{ label: "Member", width: 31 },{ label: "Expenses paid", width: 22, align: "right" },{ label: "Own share", width: 22, align: "right" },{ label: "Current balance", width: 25, align: "right" }]} rows={data.members.map(m => [m.name,m.paid,m.share,m.balance])} />
        <ReportTable title="Member payment activity" columns={[{ label: "Member", width: 31 },{ label: "Payments sent", width: 23, align: "right" },{ label: "Received", width: 23, align: "right" },{ label: "Expense refunds", width: 23, align: "right" }]} rows={data.members.map(m => [m.name,m.sent,m.received,m.refunds])} />
      </>}
      {data.members?.some(m => m.calculation) && <>
        <ReportTable title="How member balances are calculated" columns={[{ label: "Member", width: 25 },{ label: "Calculation", width: 50 },{ label: "Result", width: 25, align: "right" }]} rows={data.members.map(m => [m.name,m.calculation ?? "Not available",m.balance])} />
        <ReportText style={{ fontSize: 8, color: "#727589", marginBottom: 12 }}>Own net share includes expense refunds. Positive results are credit owed to that member; negative results are money they owe. Payments affect only the sender and recipient.</ReportText>
      </>}
      <ReportTable title="Category breakdown" columns={[{ label: "Category", width: 70 }, { label: "Amount", width: 30, align: "right" }]} rows={(data.categoryBreakdown ?? []).map(c => [c.name,c.amount])} />
      <ReportTable title="Suggested net settlements" empty={data.needsReview ? "Review flagged shares to confirm outstanding payments." : "All settled up."} columns={[{ label: "From", width: 35 },{ label: "To", width: 35 },{ label: "Amount", width: 30, align: "right" }]} rows={data.needsReview ? [] : data.settlements.map(s => [s.from,s.to,s.amount])} />
      {(data.paymentChecks ?? []).map((check,i) => <ReportText key={i} style={{ fontSize: 9, marginBottom: 7 }}>{check.name}: {check.calculation}</ReportText>)}
      <ReportText style={{ fontSize: 8, color: "#727589", marginBottom: 12 }}>Settlement suggestions combine net balances and may route payment through another member. Actual repayments and advances below affect only their sender and recipient; they do not change anyone else’s expense share.</ReportText>
      <ReportTable title="Member payment history" columns={[{ label: "Date & time", width: 22 },{ label: "From", width: 18 },{ label: "To", width: 18 },{ label: "Type", width: 24 },{ label: "Amount", width: 18, align: "right" }]} rows={(data.settlementHistory ?? []).map(s => [s.date,s.from,s.to,s.kind ?? "Member payment",s.amount])} />
      {data.records ? <ReportRecords records={data.records} /> : <>
        <ReportTable title="Expense records" columns={[{ label: "Date & time", width: 21 },{ label: "Description", width: 29 },{ label: "Category", width: 18 },{ label: "Paid by", width: 16 },{ label: "Amount", width: 16, align: "right" }]} rows={data.expenses.map(e => [e.date,e.title,e.category ?? "Uncategorized",e.paidBy,e.amount])} />
        {(data.refunds ?? []).length > 0 && <ReportTable title="Refunds" columns={[{ label: "Date & time", width: 25 },{ label: "Description", width: 50 },{ label: "Amount", width: 25, align: "right" }]} rows={data.refunds!.map(r => [r.date,r.title,r.amount])} />}
      </>}
    </ReportPage>
  </Document>
}
