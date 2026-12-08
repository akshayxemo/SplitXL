import { Document, View } from "@react-pdf/renderer"
import { ReportPage, ReportSummary, ReportTable, ReportText, ReportRecords } from "@/features/reports/ReportLayout"
import { pdfText } from "@/features/reports/report-utils"
import type { buildVaultReport } from "./vault-report"

export function VaultReportDocument({data,generatedAt}:{data:ReturnType<typeof buildVaultReport>;generatedAt:string}) {
  return <Document title={pdfText(`Savings Goal Report - ${data.name}`)} author="SplitXL" creator="SplitXL" subject="Savings goal full history">
    <ReportPage reportType="SAVINGS GOAL REPORT" title={data.name} subtitle={`${data.status} savings goal · Full savings and spending history`} generatedAt={generatedAt} footerLabel="Private savings records">
      <ReportSummary items={[{label:"SAVINGS GOAL",value:data.target},{label:"SAVED BALANCE",value:data.balance},{label:"GOAL PROGRESS",value:data.progress}]}/>
      <ReportSummary items={[{label:"TOTAL ADDED",value:data.added},{label:"TOTAL SPENT",value:data.spent},{label:"REMAINING TO GOAL",value:data.remaining}]}/>
      {data.description&&<ReportText style={{fontSize:9,marginBottom:12}}>{data.description}</ReportText>}
      {data.excess&&<ReportText style={{fontSize:9,color:"#168364",marginBottom:12}}>Goal reached. Above target: {data.excess}</ReportText>}
      <ReportText style={{fontSize:8,color:"#727589",marginBottom:12}}>Records of money held outside SplitXL. Contributions are total deposits, not ownership of the remaining balance. Spending comes from the shared savings balance.</ReportText>
      <ReportTable title="Member contributions" columns={[{label:"Member",width:34},{label:"Added",width:23,align:"right"},{label:"Of deposits",width:19,align:"right"},{label:"Spending recorded",width:24,align:"right"}]} rows={data.members.map(m=>[m.name,m.added,m.portion,m.spent])}/>
      <View wrap={false}><ReportTable empty="No savings or spending in the last six months." title="Savings and spending - last six months" columns={[{label:"Month",width:28},{label:"Added",width:24,align:"right"},{label:"Spent",width:24,align:"right"},{label:"Net change",width:24,align:"right"}]} rows={data.months.some(m=>m.added!=="₹0.00"||m.spent!=="₹0.00")?data.months.map(m=>[m.label,m.added,m.spent,m.net]):[]}/></View>
      <ReportRecords records={data.records}/>
    </ReportPage>
  </Document>
}
