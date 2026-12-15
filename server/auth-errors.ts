/** Only fixed explanations leave the server; token/error bodies may contain private data. */
export function firebaseAuthFailure(error: unknown) {
  const code = String((error as {code?:unknown})?.code ?? "")
  if (!code.startsWith("auth/")) return null
  const message = error instanceof Error ? error.message : ""
  const projectMismatch = code === "auth/argument-error" && /incorrect.*(?:aud|iss)|audience|issuer/i.test(message)
  if (projectMismatch) return {status:503,code:"configuration",message:"The Firebase client and server use different projects. Match VITE_FIREBASE_PROJECT_ID, FIREBASE_PROJECT_ID and the service-account JSON in this Vercel environment, then redeploy. Signing in again will not fix this configuration."}
  if (["auth/invalid-credential","auth/insufficient-permission","auth/project-not-found"].includes(code)) return {status:503,code:"configuration",message:"Firebase server credentials or permissions are invalid. Check FIREBASE_SERVICE_ACCOUNT_JSON and FIREBASE_PROJECT_ID in this deployment's Vercel environment. Your local records are unchanged."}
  if (code === "auth/internal-error") return {status:503,code:"server",message:"Firebase could not validate this session because its server request failed. Check the Vercel function logs and Firebase server configuration. Your local records are unchanged."}
  return {status:401,code:"auth",message:"Your cloud session needs a fresh sign-in. Your local records are unchanged."}
}
