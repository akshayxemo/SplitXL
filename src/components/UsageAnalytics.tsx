import { Analytics } from "@vercel/analytics/react"
import { useLocation } from "react-router-dom"
import { sanitizeUsageEvent, usagePath } from "@/lib/usage-analytics"

/** Explicit SPA route tracking uses page views, available without paid custom events. */
export function UsageAnalytics() {
  const {pathname}=useLocation()
  const path=usagePath(pathname)
  return <Analytics route={path} path={path} beforeSend={sanitizeUsageEvent}/>
}
