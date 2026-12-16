import { Bell } from "lucide-react"
import { Link } from "react-router-dom"
import { useNotifications } from "@/lib/cloud/use-notifications"
import { useAuthStore } from "@/stores/auth.store"
import { buttonVariants } from "@/components/ui/button"
export function NotificationDot({count}:{count:number}) {
  return count>0?<span aria-label={`${count} notifications`} className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">{count>99?"99+":count}</span>:null
}
export function Notifications({showLabel=false,onNavigate}:{showLabel?:boolean;onNavigate?:()=>void}) {
  const summary=useNotifications(),user=useAuthStore(s=>s.user)
  if(user?.mode!=="cloud")return null
  return <Link to="/notifications" onClick={onNavigate} className={buttonVariants({variant:"ghost",size:"sm"})} aria-label={`Notifications${summary?.count?`, ${summary.count} unread`:""}`}><Bell/>{showLabel&&<span>Notifications</span>}<NotificationDot count={summary?.count??0}/></Link>
}
