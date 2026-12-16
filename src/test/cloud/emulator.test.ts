// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest"
import { initializeApp, deleteApp, type FirebaseApp } from "firebase/app"
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth"
import { doc, getDoc, setDoc, getFirestore, connectFirestoreEmulator } from "firebase/firestore"
import { adminAuth, adminDatabase, firestoreStore } from "../../../server/firebase"
import { syncService } from "../../../server/sync-service"
import handler from "../../../api/cloud"
import type { VercelRequest, VercelResponse } from "@vercel/node"
const enabled = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST
)
const now = "2026-12-01T00:00:00.000Z",
  suffix = crypto.randomUUID().slice(0, 8),
  uid = `owner-${suffix}`
describe.skipIf(!enabled)("Firebase emulator integration", () => {
  let token: string
  const apps: FirebaseApp[] = []
  beforeAll(async () => {
    process.env.FIREBASE_PROJECT_ID = "demo-splitxl"
    await adminAuth().createUser({
      uid,
      email: `${uid}@example.test`,
      password: "Test-password-123!",
      emailVerified: true,
      displayName: "Alex"
    })
    const response = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: `${uid}@example.test`,
          password: "Test-password-123!",
          returnSecureToken: true
        })
      }
    )
    const body = (await response.json()) as { idToken: string }
    token = body.idToken
    expect(token).toBeTruthy()
  }, 30000)
  afterAll(async () => {
    await adminAuth().deleteUser(uid)
    await Promise.all(apps.map((app) => deleteApp(app)))
  })
  async function request(action: string, body: Record<string, unknown>, authorization = token) {
    let status = 200,
      result: Record<string, unknown> = {}
    if(action==="sync.push"&&body.operation){
      const operation=body.operation as {spaceId:string;generation?:string}
      const head=(await adminDatabase().doc(`spaces/${operation.spaceId}`).get()).data()
      body={...body,operation:{...operation,generation:operation.generation??head?.generation}}
    }
    const req = {
      method: "POST",
      query: { action },
      body,
      headers: authorization ? { authorization: `Bearer ${authorization}` } : {}
    } as unknown as VercelRequest
    const res = {
      setHeader() {},
      status(value: number) {
        status = value
        return this
      },
      json(value: Record<string, unknown>) {
        result = value
        return this
      }
    } as unknown as VercelResponse
    await handler(req, res)
    return { status, result }
  }
  it("verifies real emulator ID tokens and rejects unauthenticated API requests", async () => {
    const signed = await request("profile.ensure", { displayName: "Alex" })
    expect(signed.status).toBe(200)
    expect(signed.result.uid).toBe(uid)
    const missing = await request("spaces.list", {}, "")
    expect(missing.status).toBe(401)
    const forged = await request("spaces.list", {}, "not-a-token")
    expect(forged.status).toBe(401)
  })
  it("allows only authorized head reads and denies all direct ledger/profile writes and reads", async () => {
    const id = `rules-${suffix}`
    await adminDatabase()
      .doc(`spaces/${id}`)
      .set({ ownerUid: uid, readers: [uid], name: "Private", revision: 1 })
    await adminDatabase().doc(`spaces/${id}/records/private`).set({ notes: "Private ledger" })
    async function client(name: string, email?: string) {
      const app = initializeApp(
        { projectId: "demo-splitxl", apiKey: "demo-key", authDomain: "localhost" },
        name + suffix
      )
      apps.push(app)
      const auth = getAuth(app)
      connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, {
        disableWarnings: true
      })
      if (email) await signInWithEmailAndPassword(auth, email, "Test-password-123!")
      const firestore = getFirestore(app),
        [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(":")
      connectFirestoreEmulator(firestore, host, Number(port))
      return firestore
    }
    const self = await client("self", `${uid}@example.test`),
      other = await client("other")
    expect((await getDoc(doc(self, `spaces/${id}`))).exists()).toBe(true)
    await expect(getDoc(doc(other, `spaces/${id}`))).rejects.toThrow()
    await expect(getDoc(doc(self, `spaces/${id}/records/private`))).rejects.toThrow()
    await expect(
      setDoc(doc(self, `spaces/${id}`), { readers: [uid, "stranger"] })
    ).rejects.toThrow()
    await expect(getDoc(doc(self, `profiles/${uid}`))).rejects.toThrow()
    await expect(getDoc(doc(other, `spaces/${id}`))).rejects.toThrow()
  })
  it("enforces friendship and separate split consent for two authenticated clients", async () => {
    const peerUid = `peer-${suffix}`
    await adminAuth().createUser({
      uid: peerUid,
      email: `${peerUid}@example.test`,
      password: "Test-password-123!",
      emailVerified: true
    })
    try {
      const signed = await fetch(
        `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: `${peerUid}@example.test`,
            password: "Test-password-123!",
            returnSecureToken: true
          })
        }
      )
      const peerToken = ((await signed.json()) as { idToken: string }).idToken
      const ownerProfile = await request("profile.ensure", { displayName: "Alex" }),
        peerProfile = await request("profile.ensure", { displayName: "Sam" }, peerToken)
      const spaceId = `shared-${suffix}`,
        base = { createdAt: now, updatedAt: now }
      await request("spaces.create", {
        id: spaceId,
        ownerAccountId: "local",
        entityId: "g",
        kind: "group",
        name: "Trip"
      })
      const seed = [
        {
          table: "groups",
          id: "g",
          baseVersion: 0,
          data: { id: "g", createdByAccountId: "local", name: "Trip", status: "active", ...base }
        },
        {
          table: "groupMembers",
          id: "m0",
          baseVersion: 0,
          data: {
            id: "m0",
            groupId: "g",
            displayName: "Alex",
            linkedAccountId: "local",
            linkedRemoteUid: uid,
            isActive: true,
            ...base
          }
        },
        {
          table: "groupMembers",
          id: "m1",
          baseVersion: 0,
          data: { id: "m1", groupId: "g", displayName: "Sam", isActive: true, ...base }
        }
      ]
      expect(
        (
          await request("sync.push", {
            operation: { id: "seed", spaceId, epoch: 1, bootstrap: true, changes: seed }
          })
        ).status
      ).toBe(200)
      await request("spaces.finish", { spaceId })
      await request("friends.request", { publicId: peerProfile.result.publicId })
      const friends = await request("friends.list", {}, peerToken)
      const relationship = (friends.result as unknown as { id: string }[])[0]
      await request("friends.respond", { id: relationship.id, action: "accept" }, peerToken)
      expect((await request("sync.pull", { spaceId, cursor: 0, epoch: 0 }, peerToken)).status).toBe(
        403
      )
      await request("spaces.collaborate", { spaceId, enabled: true })
      const invitation = await request("spaces.invite", {
        spaceId,
        memberId: "m1",
        publicId: peerProfile.result.publicId
      })
      expect(invitation.status).toBe(200)
      expect((await request("sync.pull", { spaceId, cursor: 0, epoch: 0 }, peerToken)).status).toBe(
        403
      )
      await request("invitations.respond", { id: invitation.result.id, accept: true }, peerToken)
      const expense = {
        id: "expense",
        groupId: "g",
        type: "expense",
        title: "Gift",
        paidByMemberId: "m0",
        amountPaise: 40400,
        allocatedShares: { m0: 20200, m1: 20200 },
        splitData: { method: "equal_all" },
        transactionDateTime: now,
        ...base
      }
      const added = await request(
        "sync.push",
        {
          operation: {
            id: "peer-entry",
            spaceId,
            epoch: 1,
            changes: [{ table: "transactions", id: "expense", baseVersion: 0, data: expense }]
          }
        },
        peerToken
      )
      expect(added.status).toBe(200)
      const pulled = await request("sync.pull", { spaceId, cursor: 0, epoch: 0 })
      const records = pulled.result.records as { table: string; data?: Record<string, unknown> }[]
      expect(records.find((r) => r.table === "transactions")?.data).toMatchObject({
        amountPaise: 40400,
        paidByMemberId: "m0",
        createdByUid: peerUid
      })
      expect(ownerProfile.result.uid).toBe(uid)
      const parallel=await Promise.all([token,peerToken].map((authorization,index)=>request("sync.push",{operation:{id:`parallel-${index}`,spaceId,epoch:1,changes:[{table:"transactions",id:`parallel-${index}`,baseVersion:0,data:{...expense,id:`parallel-${index}`,amountPaise:100,allocatedShares:{m0:50,m1:50}}}]}},authorization)))
      expect(parallel.map(response=>response.status)).toEqual([200,200])
      const activeMembers=async()=>{
        const snapshot=await request("sync.pull",{spaceId,cursor:0,epoch:0})
        return (snapshot.result.records as {table:string;recordId:string;version:number;data:Record<string,unknown>}[]).find(row=>row.table==="groupMembers"&&row.recordId==="m1")!
      }
      const setActive=async(isActive:boolean)=>{
        const member=await activeMembers()
        expect((await request("sync.push",{operation:{id:crypto.randomUUID(),spaceId,epoch:1,changes:[{table:"groupMembers",id:"m1",baseVersion:member.version,data:{...member.data,isActive}}]}})).status).toBe(200)
      }
      await setActive(false)
      await setActive(true)
      const retryInvite=await request("spaces.invite",{spaceId,memberId:"m1",publicId:peerProfile.result.publicId})
      expect((await request("invitations.respond",{id:retryInvite.result.id,accept:false},peerToken)).status).toBe(200)
      expect((await activeMembers()).data.isActive).toBe(false)
      await setActive(true)
      const reinvite=await request("spaces.invite",{spaceId,memberId:"m1",publicId:peerProfile.result.publicId})
      expect(reinvite.status).toBe(200)
      expect((await request("invitations.respond",{id:reinvite.result.id,accept:true},peerToken)).status).toBe(200)
      expect((await activeMembers()).data.isActive).toBe(true)
      await request("spaces.collaborate", { spaceId, enabled: false })
      expect((await request("sync.pull", { spaceId, cursor: 0, epoch: 0 }, peerToken)).status).toBe(
        200
      )
      expect(
        (
          await request(
            "sync.push",
            {
              operation: {
                id: "off-entry",
                spaceId,
                epoch: 1,
                changes: [
                  {
                    table: "transactions",
                    id: "expense-2",
                    baseVersion: 0,
                    data: { ...expense, id: "expense-2" }
                  }
                ]
              }
            },
            peerToken
          )
        ).status
      ).toBe(403)
      // The same consent and author permissions apply to a shared savings ledger.
      const savingsId = `shared-savings-${suffix}`
      await request("spaces.create", {id:savingsId,ownerAccountId:"local",entityId:"goal",kind:"savings",name:"Shared goal"})
      const savingsChanges = [
        {table:"vaults",id:"goal",baseVersion:0,data:{id:"goal",ownerAccountId:"local",name:"Shared goal",targetPaise:10000,isArchived:false,...base}},
        {table:"vaultMembers",id:"creator",baseVersion:0,data:{id:"creator",vaultId:"goal",displayName:"Alex",isCreator:true,isActive:true,linkedRemoteUid:uid,...base}},
        {table:"vaultMembers",id:"contributor",baseVersion:0,data:{id:"contributor",vaultId:"goal",displayName:"Sam",isCreator:false,isActive:true,...base}}
      ]
      expect((await request("sync.push",{operation:{id:"savings-bootstrap",spaceId:savingsId,epoch:1,bootstrap:true,changes:savingsChanges}})).status).toBe(200)
      await request("spaces.finish",{spaceId:savingsId})
      await request("spaces.collaborate",{spaceId:savingsId,enabled:true})
      const savingsInvite=await request("spaces.invite",{spaceId:savingsId,memberId:"contributor",publicId:peerProfile.result.publicId})
      expect(savingsInvite.status).toBe(200)
      expect((await request("sync.pull",{spaceId:savingsId,cursor:0,epoch:0},peerToken)).status).toBe(403)
      expect((await request("invitations.respond",{id:savingsInvite.result.id,accept:true},peerToken)).status).toBe(200)
      const entry={id:"saving",vaultId:"goal",memberId:"contributor",type:"deposit",title:"Contribution",amountPaise:1234,transactionDateTime:now,...base}
      expect((await request("sync.push",{operation:{id:"peer-saving",spaceId:savingsId,epoch:1,changes:[{table:"vaultEntries",id:"saving",baseVersion:0,data:entry}]}},peerToken)).status).toBe(200)
      const savingsPull=await request("sync.pull",{spaceId:savingsId,cursor:0,epoch:0})
      expect((savingsPull.result.records as {table:string;data:Record<string,unknown>}[]).find(r=>r.table==="vaultEntries")?.data).toMatchObject({amountPaise:1234,createdByUid:peerUid})
      expect((await request("sync.push",{operation:{id:"peer-target-edit",spaceId:savingsId,epoch:1,changes:[{...savingsChanges[0],baseVersion:1,data:{...savingsChanges[0].data,targetPaise:1}}]}},peerToken)).status).toBe(403)
      const notifications=await request("notifications.list",{})
      expect((notifications.result as unknown as {message:string}[]).some(n=>n.message.includes("accepted"))).toBe(true)
      expect((await request("notifications.read",{})).status).toBe(200)
    } finally {
      await adminAuth().deleteUser(peerUid)
    }
  }, 30000)
  it("uses real Firestore transactions for idempotency and rejects stale concurrent edits", async () => {
    const service=syncService(firestoreStore)
    const sync={...service,push:async(uid:string,input:unknown)=>{
      const op=input as {spaceId:string;generation?:string}
      const head=(await adminDatabase().doc(`spaces/${op.spaceId}`).get()).data()
      return service.push(uid,{...op,generation:op.generation??head?.generation})
    }},
      spaceId = `personal-${suffix}`
    await sync.create(uid, {
      id: spaceId,
      ownerAccountId: "local",
      kind: "personal",
      entityId: "local",
      name: "Personal"
    })
    const row = {
      id: "expense",
      ownerAccountId: "local",
      title: "Lunch",
      amountPaise: 12345,
      categoryId: "",
      date: "2026-12-01",
      transactionDateTime: now,
      createdAt: now,
      updatedAt: now
    }
    const seed = {
      id: "initial",
      spaceId,
      epoch: 1,
      bootstrap: true,
      changes: [{ table: "personalExpenses", id: "expense", baseVersion: 0, data: row }]
    }
    await sync.push(uid, seed)
    await sync.push(uid, seed)
    await sync.finish(uid, spaceId)
    const outcomes = await Promise.allSettled([
      sync.push(uid, {
        id: "edit-a",
        spaceId,
        epoch: 1,
        changes: [
          { table: "personalExpenses", id: "expense", baseVersion: 1, data: { ...row, title: "A" } }
        ]
      }),
      sync.push(uid, {
        id: "edit-b",
        spaceId,
        epoch: 1,
        changes: [
          { table: "personalExpenses", id: "expense", baseVersion: 1, data: { ...row, title: "B" } }
        ]
      })
    ])
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    const pulled = await sync.pull(uid, spaceId, 0, 0)
    expect(pulled.records).toHaveLength(1)
    expect(pulled.records[0].version).toBe(2)
    expect(pulled.records[0].data?.amountPaise).toBe(12345)
  }, 20000)
})
