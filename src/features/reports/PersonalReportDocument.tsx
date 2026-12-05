import { Document } from "@react-pdf/renderer"
import { ReportPage, ReportSummary, ReportTable } from "@/features/reports/ReportLayout"
import { pdfText } from "@/features/reports/report-utils"

interface PersonalReportData {
  title: string
  total: string
  expenseCount: number
  categoryBreakdown: { name: string; amount: string }[]
  expenses: { title: string; date: string; category: string; amount: string }[]
}
export function PersonalReportDocument({ data, userName, generatedAt = new Date().toISOString() }: { data: PersonalReportData; userName: string; generatedAt?: string }) {
  return <Document title={pdfText(data.title)} author="SplitXL" creator="SplitXL" subject="Personal expense report">
    <ReportPage title={data.title} subtitle={`Prepared for ${userName}`} generatedAt={generatedAt}>
      <ReportSummary items={[{ label: "TOTAL SPENDING", value: data.total }, { label: "EXPENSES", value: String(data.expenseCount) }]} />
      <ReportTable title="Category breakdown" columns={[{ label: "Category", width: 70 }, { label: "Amount", width: 30, align: "right" }]} rows={data.categoryBreakdown.map(c => [c.name,c.amount])} />
      <ReportTable title="Expense records" columns={[{ label: "Date & time", width: 23 }, { label: "Description", width: 32 }, { label: "Category", width: 25 }, { label: "Amount", width: 20, align: "right" }]} rows={data.expenses.map(e => [e.date,e.title,e.category,e.amount])} />
    </ReportPage>
  </Document>
}
