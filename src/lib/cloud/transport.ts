import { readCloudResponse } from "./response"
import { CloudError } from "./protocol"
import { getCloudActor } from "./context"
import { restoredCloudUser } from "./firebase"
export async function cloudRequest<T>(
  action: string,
  body: Record<string, unknown> = {}
): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine)
    throw new CloudError(
      "offline",
      "You are offline. Your local records are safe; connect to sync."
    )
  const user = await restoredCloudUser()
  if (!user)
    throw new CloudError(
      "auth",
      "Sign in to reconnect your cloud account. Local records are unchanged."
    )
  if (action !== "profile.ensure" && getCloudActor()?.uid !== user.uid)
    throw new CloudError("auth", "Sign in to the matching account before syncing this workspace.")
  const token = await user.getIdToken()
  const response = await fetch(`/api/cloud?action=${encodeURIComponent(action)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000)
  })
  return readCloudResponse<T>(response)
}
