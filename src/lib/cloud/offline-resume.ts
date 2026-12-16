import { db } from "../db"
import { CLOUD_TABLES, cleanRecord, recordKey, type CloudRecord, type CloudTable, type CloudChange } from "./protocol"
import { suppressTransactionSync } from "./middleware"
import { toWire, localId } from "./wire"
const equivalent=(a:CloudRecord|null|undefined,b:CloudRecord|null|undefined)=>{
  if(!a||!b)return !a&&!b
  const ignored=new Set(["updatedAt","createdByUid","updatedByUid"])
  return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>!ignored.has(k)).every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]))
}
/** The offline rollback build marks cloud spaces before allowing local-only editing.
 * Rebuild the missing queue atomically before any downloads can overwrite that work. */
export async function captureOfflineReleaseEdits(accountId:string,uid:string){
  await db.transaction("rw",db.tables,async()=>{
    suppressTransactionSync()
    const spaces=await db.syncSpaces.where("accountId").equals(accountId).filter(s=>s.uid===uid&&s.enabled&&!!s.offlineReleasePaused).toArray()
    for(const space of spaces){
      const rootTable=space.kind==="group"?"groups":space.kind==="savings"?"vaults":"accounts"
      const root=await db.table(rootTable).get(space.entityId)
      if(!root){
        await db.syncSpaces.update(space.id,{status:"attention",error:"This space was deleted in the offline release. Remove its cloud copy here, or restore local records before reconnecting it."})
        continue
      }
      const metadata=await db.syncRecords.where("spaceId").equals(space.id).toArray()
      const pending=(await db.syncOutbox.where("spaceId").equals(space.id).toArray()).sort((a,b)=>(a.sequence??0)-(b.sequence??0))
      const rows=new Map<string,{table:CloudTable;data:CloudRecord}>()
      const categories=new Set<string>()
      for(const table of CLOUD_TABLES){
        for(const row of await db.table<CloudRecord>(table).toArray()){
          const matches=space.kind==="group"?(table==="groups"?row.id===space.entityId:row.groupId===space.entityId):space.kind==="savings"?(table==="vaults"?row.id===space.entityId:row.vaultId===space.entityId):["accounts","friends","categories","personalExpenses"].includes(table)&&(table==="accounts"?row.id===accountId:row.ownerAccountId===accountId&&!row.groupId)
          if(matches){rows.set(recordKey(table,row.id),{table,data:row});if(row.categoryId)categories.add(String(row.categoryId))}
        }
      }
      for(const id of categories){const row=await db.categories.get(id);if(row)rows.set(recordKey("categories",id),{table:"categories",data:row as unknown as CloudRecord})}
      for(const meta of metadata){
        const key=recordKey(meta.table,meta.recordId)
        if(!rows.has(key)){const row=await db.table(meta.table).get(meta.recordId);if(row)rows.set(key,{table:meta.table,data:row})}
      }
      const keys=new Set([...rows.keys(),...metadata.map(m=>recordKey(m.table,m.recordId))])
      const changes:CloudChange[]=[]
      for(const key of keys){
        const meta=metadata.find(m=>recordKey(m.table,m.recordId)===key)
        const saved=rows.get(key)
        const table=saved?.table??meta!.table,id=saved?.data.id??meta!.recordId
        const ahead=pending.flatMap(op=>op.changes).filter(c=>c.table===table&&localId(space,table,c.id)===id)
        const baseline=ahead.length?ahead.at(-1)!.data:meta?.serverData
        let row=saved?.data?{...saved.data}:null
        if(row&&meta?.serverData){
          for(const field of ["linkedRemoteUid","createdByUid"])if(meta.serverData[field]!==undefined)row[field]=meta.serverData[field]
        }
        const wire=row?toWire(space,table,row):null
        const expected=ahead.length?baseline:baseline?toWire(space,table,baseline as CloudRecord):null
        if(equivalent(wire,expected as CloudRecord|null))continue
        if(row&&["transactions","vaultEntries"].includes(table)){
          row={...row,createdByUid:row.createdByUid??uid,updatedByUid:uid}
          await db.table(table).put(row)
        }
        changes.push({table,id:toWire(space,table,{id}).id,baseVersion:(meta?.version??0)+ahead.length,data:row?cleanRecord(toWire(space,table,row)):null})
      }
      let sequence=Math.max(0,...pending.map(op=>op.sequence??0))
      for(let index=0;index<changes.length;index+=80)await db.syncOutbox.put({id:crypto.randomUUID(),spaceId:space.id,accountId,uid,epoch:space.epoch,generation:space.generation,sequence:++sequence,createdAt:new Date().toISOString(),status:"pending",changes:changes.slice(index,index+80)})
      await db.syncSpaces.update(space.id,{offlineReleasePaused:false,status:changes.length?"pending":space.status,error:undefined})
    }
  })
}
