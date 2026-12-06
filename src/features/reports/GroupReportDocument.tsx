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
  settlementHistory?: { from: string; to: string; amount: string; date: string }[]
  expenses: { title: string; date: string; amount: string; paidBy: string; category?: string }[]
  refunds?: { title: string; date: string; amount: string }[]
  records?: ReportRecord[]
  metadata?: { label: string; value: string }[]
  members?: { name: string; paid: string; share: string; balance: string; sent: string; received: string; refunds: string }[]
  refundTotal?: string
  paymentTotal?: string
}
export function GroupReportDocument({ data, generatedAt = new Date().toISOString() }: { data: GroupReportData; generatedAt?: string }) {
  return <Document title={pdfText(data.title)} author="SplitXL" creator="SplitXL" subject="Shared split expense report">
    <ReportPage reportType="SHARED SPLIT REPORT" title={data.groupName} subtitle="Full history" generatedAt={generatedAt}>
      <ReportSummary items={[{ label: "TOTAL SPENDING", value: data.total }, { label: "BUDGET", value: data.budget }, { label: "EXPENSES / REFUNDS", value: `${data.expenseCount} / ${data.refundCount ?? 0}` }]} />
      {(data.metadata ?? []).map(item => <ReportText key={item.label} style={{ fontSize: 8, marginBottom: 5 }}>{item.label}: {item.value}</ReportText>)}
      {data.paymentTotal && <ReportText style={{ fontSize: 8, color: "#727589", marginTop: 7, marginBottom: 12 }}>Member repayments: {data.paymentTotal} | Expense refunds: {data.refundTotal ?? "-"}. These are separate from total spending and budget use. Member shares below account for expense refunds; balances also include repayments.</ReportText>}
      {data.needsReview && <ReportText style={{ color: "#9a4d00", backgroundColor: "#fff5e5", padding: 10, marginBottom: 12 }}>Some historical shares need review. Outstanding balances below are provisional until those expenses are corrected.</ReportText>}
      {data.members && <>
        <ReportTable title="Member contributions and balances" columns={[{ label: "Member", width: 31 },{ label: "Expenses paid", width: 22, align: "right" },{ label: "Own share", width: 22, align: "right" },{ label: "Current balance", width: 25, align: "right" }]} rows={data.members.map(m => [m.name,m.paid,m.share,m.balance])} />
        <ReportTable title="Member payment activity" columns={[{ label: "Member", width: 31 },{ label: "Repayments sent", width: 23, align: "right" },{ label: "Received", width: 23, align: "right" },{ label: "Expense refunds", width: 23, align: "right" }]} rows={data.members.map(m => [m.name,m.sent,m.received,m.refunds])} />
      </>}
      <ReportTable title="Category breakdown" columns={[{ label: "Category", width: 70 }, { label: "Amount", width: 30, align: "right" }]} rows={(data.categoryBreakdown ?? []).map(c => [c.name,c.amount])} />
      <ReportTable title="Outstanding settlements" empty={data.needsReview ? "Review flagged shares to confirm outstanding payments." : "All settled up."} columns={[{ label: "From", width: 35 },{ label: "To", width: 35 },{ label: "Amount", width: 30, align: "right" }]} rows={data.settlements.map(s => [s.from,s.to,s.amount])} />
      <ReportTable title="Recorded payments" columns={[{ label: "Date & time", width: 25 },{ label: "From", width: 25 },{ label: "To", width: 25 },{ label: "Amount", width: 25, align: "right" }]} rows={(data.settlementHistory ?? []).map(s => [s.date,s.from,s.to,s.amount])} />
      {data.records ? <ReportRecords records={data.records} /> : <>
        <ReportTable title="Expense records" columns={[{ label: "Date & time", width: 21 },{ label: "Description", width: 29 },{ label: "Category", width: 18 },{ label: "Paid by", width: 16 },{ label: "Amount", width: 16, align: "right" }]} rows={data.expenses.map(e => [e.date,e.title,e.category ?? "Uncategorized",e.paidBy,e.amount])} />
        {(data.refunds ?? []).length > 0 && <ReportTable title="Refunds" columns={[{ label: "Date & time", width: 25 },{ label: "Description", width: 50 },{ label: "Amount", width: 25, align: "right" }]} rows={data.refunds!.map(r => [r.date,r.title,r.amount])} />}
      </>}
    </ReportPage>
  </Document>
}
