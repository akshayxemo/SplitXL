import { CloudError } from "./protocol"

/** Hosting failures may be plain text/HTML; never render their raw body or credentials. */
export async function readCloudResponse<T>(response: Response): Promise<T> {
  let data: unknown
  try {
    data = JSON.parse(await response.text())
  } catch {
    const protectedPreview = response.status === 401 || response.status === 403
    throw new CloudError(
      protectedPreview ? "auth" : "server",
      protectedPreview
        ? `The hosting service blocked cloud access (HTTP ${response.status}). Open the authorized Vercel preview link and sign in again. Your device data is safe.`
        : `The cloud API returned an unexpected response (HTTP ${response.status}). Check this deployment's Vercel function logs for /api/cloud. Your device data is safe.`
    )
  }
  if (!response.ok) {
    const error = data && typeof data === "object" ? data as Record<string, unknown> : {}
    throw new CloudError(
      typeof error.code === "string" ? error.code : "server",
      typeof error.message === "string" ? error.message : `Cloud service failed (HTTP ${response.status}). Your device data is safe.`,
      error.details
    )
  }
  return data as T
}
