// @vitest-environment node
import { beforeAll,expect,it } from "vitest"
import { Font,renderToBuffer } from "@react-pdf/renderer"
import { mkdirSync,writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { VaultReportDocument } from "./VaultReportDocument"
import { buildVaultReport } from "./vault-report"
import type { VaultEntry } from "@/lib/db"
const date="2026-12-08T10:00:00.000Z"
const vault={id:"private-vault-id",ownerAccountId:"private-owner",name:"Family car 🚗 savings",description:"A shared goal for our next family car.",targetPaise:1200000,isArchived:false,createdAt:date,updatedAt:date}
const members=[{id:"sam",vaultId:vault.id,displayName:"Sam",isCreator:true,isActive:true,createdAt:date,updatedAt:date},{id:"alex",vaultId:vault.id,displayName:"Alex",isCreator:false,isActive:false,createdAt:date,updatedAt:date}]
beforeAll(()=>{Font.clear();Font.register({family:"Helvetica",fonts:[{src:"Helvetica",fontWeight:400},{src:"Helvetica-Bold",fontWeight:700}]});Font.register({family:"ReportSans",fonts:[{src:resolve("src/assets/fonts/NotoSans-Regular.ttf"),fontWeight:400},{src:resolve("src/assets/fonts/NotoSans-Bold.ttf"),fontWeight:700}]})})
it("renders currency-safe full-history and empty vault PDFs with long notes and member names",async()=>{
 const target=process.env.SPLITXL_PDF_QA_DIR??"/tmp/splitxl-vault-pdf-qa";mkdirSync(target,{recursive:true})
 const entries:VaultEntry[]=Array.from({length:12},(_,i)=>({id:`private-entry-${i}`,vaultId:vault.id,memberId:i%2?"sam":"alex",type:i%2?"spend":"deposit",title:i%2?`Purchase ${i} 🛍️`:`Savings contribution ${i} 💰`,amountPaise:i%2?10001:200001,transactionDateTime:new Date(Date.parse(date)+i*60000).toISOString(),createdAt:date,updatedAt:date,notes:i===0?`${"Receipt details remain part of this savings record. ".repeat(120)}LONG_NOTE_END`:i===11?"FINAL_RECORD_PRESENT":"Saved receipt details"}))
 for(const [name,rows] of [["vault-full-history",entries],["vault-empty",[]]] as const){
  const buffer=await renderToBuffer(<VaultReportDocument data={buildVaultReport(vault,members,[...rows],new Date(date))} generatedAt={date}/>)
  expect(buffer.subarray(0,4).toString()).toBe("%PDF");expect(buffer.length).toBeGreaterThan(5000)
  writeFileSync(`${target}/${name}.pdf`,buffer)
 }
},20000)
