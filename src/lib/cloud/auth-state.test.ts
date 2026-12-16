import { expect, it } from "vitest"
import { needsCloudSignIn } from "./auth-state"
it("offers reconnect only for missing, rejected or expired authentication",()=>{
  for(const code of ["auth","verification","auth/user-token-expired","auth/invalid-user-token","auth/user-disabled"])expect(needsCloudSignIn({code})).toBe(true)
  for(const code of ["offline","provider-quota","configuration","unconfigured","server","full"])expect(needsCloudSignIn({code})).toBe(false)
  expect(needsCloudSignIn(new Error("Network failed"))).toBe(false)
  expect(needsCloudSignIn(null)).toBe(false)
})
