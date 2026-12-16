import { firebaseAuthFailure } from "../server/auth-errors.js"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { z } from "zod"
import { adminAuth, firestoreStore } from "../server/firebase.js"
import { syncService } from "../server/sync-service.js"
import { socialService } from "../server/social-service.js"
import { CloudError, type SpaceKind } from "../src/lib/cloud/protocol.js"

const sync = syncService(firestoreStore),
  social = socialService(firestoreStore)
const safeId = z.string().regex(/^[A-Za-z0-9_:.-]{1,180}$/)
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store")
  if (req.method !== "POST") return res.status(405).json({ code: "method", message: "Use POST." })
  let stage="configuration"
  try {
    if (
      !process.env.FIREBASE_PROJECT_ID ||
      (!process.env.CONTACT_INDEX_SECRET && !process.env.FIRESTORE_EMULATOR_HOST)
    )
      throw new CloudError(
        "unconfigured",
        "Cloud accounts have not been configured on this deployment."
      )
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1]
    if (!token) throw new CloudError("auth", "Sign in to use cloud features.")
    stage="verify-token"
    const decoded = await adminAuth().verifyIdToken(token, true)
    if (!decoded.email_verified || !decoded.email)
      throw new CloudError("verification", "Verify your email before enabling cloud features.")
    const uid = decoded.uid,
      body = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) ?? {},
      action = String(req.query.action ?? "")
    const id = (key: string) => safeId.parse(body[key])
    stage=action
    let result: unknown
    switch (action) {
      case "profile.ensure":
        result = await social.ensure(
          { uid, email: decoded.email, name: decoded.name },
          String(body.displayName ?? decoded.name ?? "Member")
        )
        break
      case "profile.update":
        result = await social.profile(
          uid,
          z
            .object({ displayName: z.string().optional(), discoverable: z.boolean().optional() })
            .parse(body)
        )
        break
      case "notifications.list":
        result = await social.notifications(uid)
        break
      case "notifications.read":
        result = await social.notifications(uid, true)
        break
      case "people.lookup":
        result = await social.lookup(
          uid,
          z.object({ email: z.string().optional(), publicId: z.string().optional() }).parse(body)
        )
        break
      case "friends.request":
        result = await social.request(uid, id("publicId"))
        break
      case "friends.list":
        result = await social.friends(uid)
        break
      case "friends.respond":
        result = await social.relationship(
          uid,
          id("id"),
          z.enum(["accept", "decline", "cancel", "unfriend"]).parse(body.action)
        )
        break
      case "spaces.create":
        result = await sync.create(uid, {
          id: id("id"),
          ownerAccountId: id("ownerAccountId"),
          entityId: id("entityId"),
          kind: z.enum(["personal", "group", "savings"]).parse(body.kind) as SpaceKind,
          name: z.string().trim().min(1).max(200).parse(body.name)
        })
        break
      case "spaces.list":
        result = await sync.list(uid)
        break
      case "spaces.finish":
        result = await sync.finish(uid, id("spaceId"))
        break
      case "sync.push":
        result = await sync.push(uid, body.operation)
        break
      case "sync.pull":
        result = await sync.pull(
          uid,
          id("spaceId"),
          z
            .number()
            .int()
            .nonnegative()
            .parse(body.cursor ?? 0),
          z
            .number()
            .int()
            .nonnegative()
            .parse(body.epoch ?? 0),
          body.after ? safeId.parse(body.after) : undefined,
          body.generation ? z.string().uuid().parse(body.generation) : undefined
        )
        break
      case "spaces.collaborate":
        result = await social.collaborate(uid, id("spaceId"), z.boolean().parse(body.enabled))
        break
      case "spaces.invite":
        result = await social.invite(uid, id("spaceId"), id("memberId"), id("publicId"))
        break
      case "invitations.list":
        result = await social.invitations(uid)
        break
      case "invitations.respond":
        result = await social.respondInvite(uid, id("id"), z.boolean().parse(body.accept))
        break
      case "storage.purge":
        result = await sync.purge(uid, id("spaceId"))
        break
      case "storage.usage":
        result = await sync.usage(uid)
        break
      case "storage.remove":
        result = await sync.cleanup(uid, id("spaceId"))
        break
      case "account.delete":
        await social.deleteProfile(uid)
        await adminAuth().deleteUser(uid)
        result = { ok: true }
        break
      default:
        throw new CloudError("invalid", "Unknown cloud action.")
    }
    return res.status(200).json(result)
  } catch (error) {
    if (error instanceof CloudError)
      return res
        .status(
          error.code === "configuration"
            ? 503
            : error.code === "auth"
            ? 401
            : error.code === "forbidden"
              ? 403
              : error.code === "conflict" || error.code === "reset"
                ? 409
                : error.code === "full"
                  ? 507
                  : error.code === "rate"
                    ? 429
                    : 400
        )
        .json({ code: error.code, message: error.message, details: error.details })
    if (error instanceof z.ZodError)
      return res
        .status(400)
        .json({ code: "invalid", message: error.issues[0]?.message ?? "Invalid request." })
    const code = String((error as { code?: string | number })?.code ?? "")
    const authFailure=firebaseAuthFailure(error)
    if(authFailure){console.error("Firebase cloud request failed",{stage,code});return res.status(authFailure.status).json({code:authFailure.code,message:authFailure.message})}
    if (code === "resource-exhausted" || code === "8")
      return res.status(429).json({
        code: "provider-quota",
        message:
          "The service's request allowance is temporarily exhausted. Local changes are safe; retry later. Deleting records does not reset this limit."
      })
    console.error("Cloud request failed", error instanceof Error ? error.name : "UnknownError")
    return res.status(503).json({
      code: "server",
      message: "Cloud service is temporarily unavailable. Your local changes are safe."
    })
  }
}
