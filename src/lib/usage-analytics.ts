/** Only route labels leave the app; strip local record IDs and query/hash values. */
export function usagePath(pathname:string) {
  if (/^\/groups\/[^/]+\/?$/.test(pathname)) return "/groups/:id"
  if (/^\/connect\/[^/]+\/?$/.test(pathname)) return "/connect/:id"
  if (/^\/vaults\/[^/]+\/?$/.test(pathname)) return "/vaults/:id"
  return ["/","/login","/dashboard","/groups","/vaults","/expenses","/settings","/friends","/categories","/reports","/insights"].includes(pathname)?pathname:"/other"
}
export function sanitizeUsageEvent<T extends {url:string}>(event:T):T|null {
  try {
    const url=new URL(event.url)
    url.pathname=usagePath(url.pathname);url.search="";url.hash=""
    return {...event,url:url.toString()}
  }catch{return null}
}
