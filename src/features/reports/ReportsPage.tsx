import { reportFilename } from "@/features/reports/report-utils"
import { Input } from "@/components/ui/input"
import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { format, startOfMonth, endOfMonth } from "date-fns"
import { pdf } from "@react-pdf/renderer"
import { Download, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { db, getAccountId } from "@/lib/db"
import { useAuthStore } from "@/stores/auth.store"
import { getCategoryMap } from "@/features/categories/categories.db"
import { getGroupsForAccount } from "@/features/groups/groups.db"
import { buildPersonalReport, buildGroupReport } from "./report-data"
import { getGroupTransactions } from "@/features/transactions/transactions.db"
import { PersonalReportDocument } from "@/features/reports/PersonalReportDocument"
import { GroupReportDocument } from "@/features/reports/GroupReportDocument"

export function ReportsPage() {
  const user = useAuthStore((s) => s.user)!
  const accountId = getAccountId(user)
  const [downloading, setDownloading] = useState(false)
  const [exportError, setExportError] = useState("")
  const [reportType, setReportType] = useState<"personal" | "group">("personal")
  const [selectedGroupId, setSelectedGroupId] = useState("")
  const [personalPeriod, setPersonalPeriod] = useState<"month" | "all">("month")
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"))

  const groups = useLiveQuery(() => getGroupsForAccount(accountId), [accountId])

  const reportData = useLiveQuery(async () => {
    if (reportType === "personal") {
      const [y, m] = month.split("-").map(Number)
      if (personalPeriod === "month" && (!y || !m || m < 1 || m > 12)) return null
      const start = personalPeriod === "month" ? format(startOfMonth(new Date(y, m - 1)), "yyyy-MM-dd") : ""
      const end = personalPeriod === "month" ? format(endOfMonth(new Date(y, m - 1)), "yyyy-MM-dd") : ""

      const expenses = await db.personalExpenses
        .where("ownerAccountId")
        .equals(accountId)
        .filter((e) => personalPeriod === "all" || (e.date >= start && e.date <= end))
        .toArray()
      const categoryMap = await getCategoryMap()
      return buildPersonalReport(expenses, categoryMap, personalPeriod === "all" ? "All history" : month)
    }

    if (!selectedGroupId) return null

    const group = await db.groups.get(selectedGroupId)
    if (!group) return null

    const [members, transactions, categoryMap] = await Promise.all([
      db.groupMembers.where("groupId").equals(selectedGroupId).toArray(),
      getGroupTransactions(selectedGroupId),
      getCategoryMap(),
    ])

    return buildGroupReport(group, members, transactions, categoryMap)
  }, [reportType, selectedGroupId, month, accountId, personalPeriod])

  async function downloadPdf() {
    if (!reportData || downloading) return
    setDownloading(true)
    setExportError("")
    try {
      const generated = new Date()
      const doc = reportData.type === "personal"
        ? <PersonalReportDocument data={reportData} userName={user.displayName} generatedAt={generated.toISOString()} />
        : <GroupReportDocument data={reportData} generatedAt={generated.toISOString()} />
      const blob = await pdf(doc).toBlob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = reportFilename(reportData.type, reportData.type === "personal" ? personalPeriod === "all" ? "all-history" : month : reportData.groupName, generated)
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { setExportError("Could not generate the PDF. Please try again. Your records have not changed.") }
    finally { setDownloading(false) }
  }

  function handlePrint() {
    window.print()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="text-2xl font-semibold">Reports</h1>
          <p className="text-muted-foreground">Generate and export spending reports</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={handlePrint}>
            <Printer className="size-4" />
            Print
          </Button>
          <Button onClick={downloadPdf} disabled={!reportData || downloading}>
            <Download className="size-4" />
            {downloading ? "Preparing PDF…" : "Download PDF"}
          </Button>
        </div>
      </div>

      {exportError && <p role="alert" className="text-sm text-destructive">{exportError}</p>}
      <Card size="sm">
        <CardContent className="grid gap-3 py-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="report-type">Report Type</Label>
            <Select id="report-type" value={reportType} onChange={(e) => setReportType(e.target.value as "personal" | "group")} className="bg-background">
              <option value="personal">Personal</option>
              <option value="group">Split (Full History)</option>
            </Select>
          </div>
          {reportType === "personal" && <div><Label htmlFor="report-period">Period</Label><Select id="report-period" value={personalPeriod} onChange={e => setPersonalPeriod(e.target.value as "month" | "all")}><option value="month">Selected month</option><option value="all">All history</option></Select></div>}
          {reportType === "personal" && personalPeriod === "month" && (
            <div>
              <Label htmlFor="report-month">Month</Label>
              <Input
                id="report-month"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </div>
          )}
          {reportType === "group" && (
            <div>
              <Label htmlFor="report-split">Split</Label>
              <Select id="report-split" value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)} className="bg-background">
                <option value="">Select split...</option>
                {(groups ?? []).map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      <div id="report-preview" className="print:block">
        {!reportData ? (
          <p className="text-muted-foreground">Select options to preview report.</p>
        ) : reportData.type === "personal" ? (
          <Card>
            <CardHeader>
              <CardTitle>{reportData.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p>User: {user.displayName}</p>
              <p>Total: {reportData.total} ({reportData.expenseCount} expenses)</p>
              <div>
                <h3 className="font-medium mb-2">Category Breakdown</h3>
                {reportData.categoryBreakdown.map((c) => (
                  <p key={c.name} className="text-sm">{c.name}: {c.amount}</p>
                ))}
              </div>
              <RecordPreview records={reportData.records} />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{reportData.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p>Total spending: {reportData.total} · Budget: {reportData.budget}</p>
              <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
                <h3 className="mb-2 font-semibold">Repayments, advances and remaining credit</h3>
                <p>Repayments / advances: {reportData.tripPaymentTotal} · Final settlement payments: {reportData.finalPaymentTotal} · Remaining net credit: {reportData.remainingCredit.total}</p>
                <p className="mt-2 text-muted-foreground">Payments are transfers, not expenses or budget use. Net credit is what a member is owed after all expenses, refunds and payments, including unused advances and expenses paid for others.</p>
                {reportData.needsReview ? <p className="mt-2 text-destructive">Review flagged shares to confirm remaining credit.</p> : reportData.remainingCredit.members.length ? <ul className="mt-2 space-y-1">{reportData.remainingCredit.members.map((m,i) => <li key={i}>{m.name}: {m.amount} credit owed back</li>)}</ul> : <p className="mt-2 text-muted-foreground">No remaining credit. All member balances are even.</p>}
              </section>
              {reportData.metadata.map(item => <p key={item.label} className="text-sm"><span className="text-muted-foreground">{item.label}:</span> {item.value}</p>)}
              <div><h3 className="mb-2 font-medium">Members</h3>{reportData.members.map((m,i) => <div key={i} className="border-b py-2 text-sm"><p className="font-semibold">{m.name}</p><p>Paid: {m.paid} · Own share: {m.share} · {m.balance}</p><p className="text-muted-foreground">Payments sent: {m.sent} · Received: {m.received} · Expense refunds: {m.refunds}</p></div>)}</div>
              <section><h3 className="mb-2 font-medium">How member balances are calculated</h3><div className="grid gap-3 sm:grid-cols-2">{reportData.members.map((m,i) => <div key={i} className="rounded-xl border p-3 text-sm"><p className="font-semibold">{m.name}</p><p className="my-2 whitespace-pre-line text-muted-foreground">{m.calculation}</p><p className="font-medium">Result: {m.balance}</p></div>)}</div><p className="mt-2 text-sm text-muted-foreground">Own net share includes expense refunds. Payments affect only their sender and recipient.</p></section>
              <p>{reportData.expenseCount} expenses · {reportData.refundCount} refunds</p>
              <div>
                <h3 className="font-medium mb-2">Category Analysis</h3>
                {reportData.categoryBreakdown.map((c) => (
                  <p key={c.name} className="text-sm">{c.name}: {c.amount}</p>
                ))}
              </div>
              <div>
                <h3 className="font-medium mb-2">Suggested net settlements</h3>
                <p className="mb-2 text-sm text-muted-foreground">Suggestions combine net balances and may route payment through another member. Actual payments affect only the sender and recipient, without changing expense shares.</p>
                {reportData.needsReview ? <p className="text-sm text-destructive">Review flagged shares to confirm balances.</p> : reportData.settlements.length === 0 ? (
                  <p className="text-sm text-muted-foreground">All settled</p>
                ) : (
                  reportData.settlements.map((s, i) => (
                    <p key={i} className="text-sm">{s.from} owes {s.to}: {s.amount}</p>
                  ))
                )}
              </div>
              {reportData.paymentChecks.map((check,i) => <p key={i} className="text-sm">{check.name}: {check.calculation}</p>)}
              <div>
                <h3 className="font-medium mb-2">Member payment history</h3>
                {reportData.settlementHistory.map((s, i) => (
                  <p key={i} className="text-sm">{s.date}: {s.from} → {s.to}: {s.amount} · {s.kind}</p>
                ))}
              </div>
              <RecordPreview records={reportData.records} />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

function RecordPreview({ records }: { records: import("./report-data").ReportRecord[] }) {
  return <section><h3 className="mb-3 font-semibold">Chronological records</h3><div className="space-y-4">{records.length === 0 && <p className="text-sm text-muted-foreground">No records in this period.</p>}{records.map((record,i) => <article key={i} className="break-words rounded-xl border p-4 text-sm"><div className="flex flex-wrap justify-between gap-2 font-semibold"><span>{record.title}</span><span>{record.amount}</span></div><p className="my-2 text-muted-foreground">{record.date}</p><dl className="space-y-1">{record.details.map(detail => <div key={detail.label} className="grid gap-1 sm:grid-cols-[7rem_1fr]"><dt className="text-muted-foreground">{detail.label}</dt><dd className="min-w-0 whitespace-pre-wrap">{detail.value}</dd></div>)}</dl></article>)}</div></section>
}
