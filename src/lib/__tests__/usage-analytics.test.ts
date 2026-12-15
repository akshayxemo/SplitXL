import { expect, it } from "vitest"
import { sanitizeUsageEvent, usagePath } from "../usage-analytics"
it("separates dashboard usage from welcome views and groups record paths without exposing IDs",()=>{
  expect(usagePath("/connect/SXL-PRIVATE00000")).toBe("/connect/:id")
  expect(usagePath("/dashboard")).toBe("/dashboard")
  expect(usagePath("/login")).toBe("/login")
  expect(usagePath("/vaults/private-vault-id")).toBe("/vaults/:id")
  expect(usagePath("/groups/private-group-id")).toBe("/groups/:id")
  expect(usagePath("/unknown-private-text")).toBe("/other")
  expect(sanitizeUsageEvent({type:"pageview",url:"https://split-xl.vercel.app/groups/secret-id?name=Sam#balance"})).toEqual({type:"pageview",url:"https://split-xl.vercel.app/groups/:id"})
  expect(sanitizeUsageEvent({url:"not a URL"})).toBeNull()
})
