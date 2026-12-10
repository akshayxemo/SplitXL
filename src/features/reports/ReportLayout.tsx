import { Children, type ComponentProps, type ReactNode } from "react"
import { Font, Page, Text, View, StyleSheet, Svg, Rect, Path } from "@react-pdf/renderer"
import regularFont from "@/assets/fonts/NotoSans-Regular.ttf?url"
import boldFont from "@/assets/fonts/NotoSans-Bold.ttf?url"
import { generatedTime, pdfText } from "@/features/reports/report-utils"
import type { ReportRecord } from "./report-data"

Font.register({ family: "ReportSans", fonts: [{ src: regularFont, fontWeight: 400 }, { src: boldFont, fontWeight: 700 }] })
const styles = StyleSheet.create({
  page: { paddingTop: 111, paddingBottom: 57, paddingHorizontal: 36, fontFamily: "ReportSans", fontSize: 9, color: "#222638", backgroundColor: "#ffffff" },
  header: { position: "absolute", top: 30, left: 36, right: 36, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: "#e5e2f0", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9 },
  wordmark: { fontSize: 18, fontWeight: 700, color: "#5034d5" },
  subtitle: { fontSize: 8, color: "#727589" },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, borderTopWidth: 1, borderTopColor: "#e5e2f0", paddingTop: 9, flexDirection: "row", justifyContent: "space-between", color: "#727589", fontSize: 7 },
  identity: { backgroundColor: "#f6f3ff", borderLeftWidth: 4, borderLeftColor: "#5034d5", borderRadius: 7, padding: 16, marginBottom: 18 },
  reportType: { fontSize: 8, fontWeight: 700, letterSpacing: 1, color: "#5034d5", marginBottom: 8 },
  title: { fontSize: 26, fontWeight: 700, color: "#28223e", marginBottom: 6 },
  description: { color: "#51466e", fontSize: 10 },
  summary: { flexDirection: "row", gap: 9, marginBottom: 20 },
  stat: { flex: 1, borderRadius: 8, padding: 12, backgroundColor: "#f3f0ff" },
  label: { color: "#6d6486", fontSize: 8, marginBottom: 5 },
  value: { color: "#5034d5", fontWeight: 700, fontSize: 15 },
  section: { fontSize: 12, fontWeight: 700, color: "#5034d5", marginTop: 10, marginBottom: 9 },
  table: { marginBottom: 15 },
  tableHead: { flexDirection: "row", backgroundColor: "#eeebfa", borderRadius: 4, paddingVertical: 8, paddingHorizontal: 7, fontWeight: 700, fontSize: 8, color: "#51466e" },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e9e7ef", paddingVertical: 9, paddingHorizontal: 7 },
  cell: { paddingRight: 8 },
  empty: { color: "#727589", paddingVertical: 10, marginBottom: 10 },
})
export function ReportText({ children, ...props }: ComponentProps<typeof Text> & { children?: ReactNode }) {
  return <Text {...props}>{Children.map(children, child => typeof child === "string" ? pdfText(child, false) : child)}</Text>
}
export function ReportPage({ reportType, title, subtitle, generatedAt, children, footerLabel = "Private expense records" }: { footerLabel?: string; reportType: string; title: string; subtitle: string; generatedAt: string; children: ReactNode }) {
  return <Page size="A4" style={styles.page} wrap>
    <View style={styles.header} fixed>
      <View style={styles.brand}><Svg width={32} height={32} viewBox="0 0 512 512"><Rect width={512} height={512} rx={105} fill="#5034d5" /><Path d="M332 164H216c-31 0-52 18-52 44s21 44 52 44h24" fill="none" stroke="#ffffff" strokeWidth={34} strokeLinecap="round" /><Path d="M180 348h116c31 0 52-18 52-44s-21-44-52-44h-24" fill="none" stroke="#b5f3df" strokeWidth={34} strokeLinecap="round" /></Svg><View><Text style={styles.wordmark}>SplitXL</Text><Text style={styles.subtitle}>Clear records. Easy splits.</Text></View></View>
      <View style={{ maxWidth: 230, alignItems: "flex-end" }}><Text style={styles.subtitle}>GENERATED</Text><ReportText style={{ fontSize: 8, marginTop: 4 }}>{generatedTime(generatedAt)}</ReportText></View>
    </View>
    <View style={styles.identity} wrap={false}>
      <ReportText style={styles.reportType}>{reportType}</ReportText>
      <ReportText style={styles.title}>{title}</ReportText>
      <ReportText style={styles.description}>{subtitle}</ReportText>
    </View>
    {children}
    <View style={styles.footer} fixed><Text>SplitXL | {footerLabel}</Text><Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} /></View>
  </Page>
}
export function ReportSummary({ items }: { items: { label: string; value: string }[] }) {
  return <View style={styles.summary} wrap={false}>{items.map(item => <View style={styles.stat} key={item.label}><ReportText style={styles.label}>{item.label}</ReportText><ReportText style={styles.value}>{item.value}</ReportText></View>)}</View>
}
export function ReportTable({ title, columns, rows, empty = "No records to show." }: { title: string; columns: { label: string; width: number; align?: "right" }[]; rows: string[][]; empty?: string }) {
  const row = (values: string[], index: number) => <View key={index} style={[styles.tableRow, index % 2 ? { backgroundColor: "#faf9fd" } : {}]} wrap={false}>{columns.map((c,j) => <View key={c.label} style={{ ...styles.cell, width: `${c.width}%` }}>{(values[j] ?? "-").split("\n").map((line,k) => <ReportText key={k} style={{ textAlign: c.align ?? "left" }}>{line || " "}</ReportText>)}</View>)}</View>
  return <View style={styles.table}>
    <View wrap={false}>
      <ReportText style={styles.section}>{title}</ReportText>
      {rows.length ? <>
        <View style={styles.tableHead}>{columns.map(c => <ReportText key={c.label} style={{ ...styles.cell, width: `${c.width}%`, textAlign: c.align ?? "left" }}>{c.label}</ReportText>)}</View>
        {row(rows[0], 0)}
      </> : <ReportText style={styles.empty}>{empty}</ReportText>}
    </View>
    {rows.slice(1).map((values,index) => row(values,index + 1))}
  </View>
}

export function ReportRecords({ records }: { records: ReportRecord[] }) {
  return <View>
    {records.length === 0 && <View wrap={false}><ReportText style={styles.section}>Chronological records</ReportText><ReportText style={styles.empty}>No records in this period.</ReportText></View>}
    {records.map((record,index) => {
      const type = record.details.find(detail => detail.label === "Type")?.value
      const details = record.details.filter(detail => detail.label !== "Type")
      const isReturn = type === "Repayment" || type === "Repayment / advance" || type === "Settlement payment" || type === "Expense refund" || type === "Savings added"
      const longRecord = record.title.length + details.reduce((length,d) => length + d.label.length + d.value.length,0) > 1500
      return <View key={index} wrap={longRecord}>
        {index === 0 && <ReportText style={styles.section} minPresenceAhead={110}>Chronological records</ReportText>}
        <View wrap={longRecord} style={{ borderWidth: 0.5, borderColor: "#e5e2f0", borderLeftWidth: 3, borderLeftColor: isReturn ? "#168364" : "#5034d5", borderRadius: 6, padding: 12, marginBottom: 12 }}>
        <View wrap={false}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <ReportText style={{ fontWeight: 700, fontSize: 11, flex: 1 }}>{record.title}</ReportText>
            <ReportText style={{ fontWeight: 700, fontSize: 11, color: isReturn ? "#168364" : "#5034d5" }}>{record.amount}</ReportText>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, marginBottom: 7 }}>
            {type && <ReportText style={{ fontSize: 8, color: isReturn ? "#11654e" : "#5034d5", backgroundColor: isReturn ? "#eaf7f1" : "#f3f0ff", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 3 }}>{type}</ReportText>}
            <ReportText style={{ fontSize: 8, color: "#727589" }}>{record.date}</ReportText>
          </View>
          {details.slice(0,1).map(detail => <RecordDetail key={detail.label} {...detail} />)}
        </View>
        {details.slice(1).map(detail => <RecordDetail key={detail.label} {...detail} />)}
        </View>
      </View>
    })}
  </View>
}
function RecordDetail({ label, value }: { label: string; value: string }) {
  return <View style={{ flexDirection: "row", gap: 10, marginTop: 5 }}>
    <ReportText style={{ fontSize: 8, color: "#727589", width: 80 }}>{label}</ReportText>
    <ReportText style={{ fontSize: 9, flex: 1 }}>{value}</ReportText>
  </View>
}
