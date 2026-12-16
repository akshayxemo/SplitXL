/** Only authentication failures should offer re-sign-in, not offline/provider/configuration errors. */
export function needsCloudSignIn(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : ""
  return ["auth", "verification", "auth/user-token-expired", "auth/invalid-user-token", "auth/user-disabled"].includes(code)
}
