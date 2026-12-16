import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "./ui/button"
export function Pagination({page,total,size,onChange,label}:{page:number;total:number;size:number;onChange:(page:number)=>void;label:string}) {
  if(total<=size)return null
  return <nav aria-label={`${label} pages`} className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p aria-live="polite" className="text-xs text-muted-foreground">{page*size+1}–{Math.min((page+1)*size,total)} of {total} {label}</p><div className="flex gap-2"><Button size="icon-sm" variant="outline" aria-label={`Previous ${label}`} disabled={page===0} onClick={()=>onChange(page-1)}><ChevronLeft/></Button><Button size="icon-sm" variant="outline" aria-label={`Next ${label}`} disabled={(page+1)*size>=total} onClick={()=>onChange(page+1)}><ChevronRight/></Button></div></nav>
}
