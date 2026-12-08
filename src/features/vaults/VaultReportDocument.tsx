import { Document } from "@react-pdf/renderer"
import { ReportPage, ReportSummary, ReportTable, ReportText, ReportRecords } from "@/features/reports/ReportLayout"
import { pdfText } from "@/features/reports/report-utils"
import type { buildVaultReport } from "./vault-report"

export function VaultReportDocument({data,generatedAt}:{data:ReturnType<typeof buildVaultReport>;generatedAt:string}) {
  return <Document title={pdfText(`Vault Report - ${data.name}`)} author="SplitXL" creator="SplitXL" subject="Savings vault full history">
    <ReportPage reportType="SAVINGS VAULT REPORT" title={data.name} subtitle={`${data.status} vault · Full savings and spending history`} generatedAt={generatedAt} footerLabel="Private savings records">
      <ReportSummary items={[{label:"SAVINGS GOAL",value:data.target},{label:"SAVED BALANCE",value:data.balance},{label:"GOAL PROGRESS",value:data.progress}]}/>
      <ReportSummary items={[{label:"TOTAL ADDED",value:data.added},{label:"TOTAL SPENT",value:data.spent},{label:"REMAINING TO GOAL",value:data.remaining}]}/>
      {data.description&&<ReportText style={{fontSize:9,marginBottom:12}}>{data.description}</ReportText>}
      {data.excess&&<ReportText style={{fontSize:9,color:"#168364",marginBottom:12}}>Goal reached. Above target: {data.excess}</ReportText>}
      <ReportText style={{fontSize:8,color:"#727589",marginBottom:12}}>Records of money held outside SplitXL. Contributions are total deposits, not ownership of the remaining balance. Spending comes from the shared vault.</ReportText>
      <ReportTable title="Member contributions" columns={[{label:"Member",width:34},{label:"Added",width:23,align:"right"},{label:"Of deposits",width:19,align:"right"},{label:"Spending recorded",width:24,align:"right"}]} rows={data.members.map(m=>[m.name,m.added,m.portion,m.spent])}/>
      <ReportRecords records={data.records}/>
    </ReportPage>
  </Document>
}
