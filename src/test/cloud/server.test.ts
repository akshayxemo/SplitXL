// @vitest-environment node
import { beforeEach, expect, it } from "vitest"
import { syncService, entryPath } from "../../../server/sync-service"
import { socialService } from "../../../server/social-service"
import { MemoryCloudStore } from "./memory-store"
import type { CloudChange, CloudHead, StoredRecord, Usage } from "../../lib/cloud/protocol"
const now = "2026-12-01T00:00:00.000Z"
const base = { createdAt: now, updatedAt: now }
let store: MemoryCloudStore,
  sync: ReturnType<typeof syncService>,
  social: ReturnType<typeof socialService>
beforeEach(() => {
  store = new MemoryCloudStore()
  const service=syncService(store)
  sync = {...service,push:(uid,input)=>{
    const op=input as {spaceId:string;generation?:string}
    const head=store.data.get(`spaces/${op.spaceId}`) as CloudHead|undefined
    return service.push(uid,{...op,generation:op.generation??head?.generation})
  }}
  social = socialService(store)
})
const change = (
  table: CloudChange["table"],
  id: string,
  data: Record<string, unknown> | null,
  baseVersion = 0
): CloudChange => ({ table, id, data, baseVersion })
async function group() {
  await sync.create("owner", {
    id: "group-g",
    ownerAccountId: "a",
    kind: "group",
    entityId: "g",
    name: "Trip"
  })
  await sync.push("owner", {
    id: "seed",
    spaceId: "group-g",
    epoch: 1,
    bootstrap: true,
    changes: [
      change("groups", "g", {
        id: "g",
        name: "Trip",
        createdByAccountId: "a",
        status: "active",
        ...base
      }),
      change("groupMembers", "m0", {
        id: "m0",
        groupId: "g",
        displayName: "Alex",
        linkedAccountId: "a",
        linkedRemoteUid: "owner",
        isActive: true,
        ...base
      }),
      change("groupMembers", "m1", {
        id: "m1",
        groupId: "g",
        displayName: "Sam",
        isActive: true,
        ...base
      })
    ]
  })
  await sync.finish("owner", "group-g")
}
const expense = (id = "e", amount = 40000) => ({
  id,
  groupId: "g",
  type: "expense",
  title: "Gift",
  paidByMemberId: "m0",
  amountPaise: amount,
  allocatedShares: { m0: amount / 2, m1: amount / 2 },
  splitData: { method: "equal_all" },
  transactionDateTime: now,
  ...base
})
async function push(changes: CloudChange[], uid = "owner", id = crypto.randomUUID()) {
  return sync.push(uid, { id, spaceId: "group-g", epoch: 1, changes })
}
it("validates paise and shares, applies idempotent transfers, and never counts advance money as another expense", async () => {
  await group()
  await push([change("transactions", "e", expense())])
  const payment = {
    id: "p",
    groupId: "g",
    type: "settlement_payment",
    title: "Member repayment",
    paidByMemberId: "m1",
    settlementFromMemberId: "m1",
    settlementToMemberId: "m0",
    amountPaise: 200000,
    transactionDateTime: now,
    ...base
  }
  const op = {
    id: "advance",
    spaceId: "group-g",
    epoch: 1,
    changes: [change("transactions", "p", payment)]
  }
  await sync.push("owner", op)
  await sync.push("owner", op)
  const head = store.data.get("spaces/group-g") as CloudHead
  expect(head.balances).toEqual({ m0: -180000, m1: 180000 })
  expect(head.entries).toBe(2)
  await expect(
    push([change("transactions", "bad", { ...expense("bad"), amountPaise: 1.5 })])
  ).rejects.toThrow()
  await expect(
    push([change("transactions", "bad", { ...expense("bad"), allocatedShares: { m0: 1, m1: 1 } })])
  ).rejects.toThrow("sum")
  await expect(
    sync.push("owner", {
      ...op,
      changes: [change("transactions", "p", { ...payment, amountPaise: 1 })]
    })
  ).rejects.toThrow("reused")
  expect((store.data.get("spaces/group-g") as CloudHead).entries).toBe(2)
})
it("keeps invitation acceptance separate from friendship and enforces contributor ownership", async () => {
  await group()
  const owner = await social.ensure({ uid: "owner", email: "owner@example.test" }, "Alex"),
    sam = await social.ensure({ uid: "sam", email: "sam@example.test" }, "Sam")
  await social.request("owner", sam.publicId)
  const incoming = await social.friends("sam")
  await expect(social.relationship("owner", incoming[0].id, "accept")).rejects.toThrow("recipient")
  await social.relationship("sam", incoming[0].id, "accept")
  await expect(sync.pull("sam", "group-g", 0, 0)).rejects.toThrow("access")
  await social.collaborate("owner", "group-g", true)
  const invitation = await social.invite("owner", "group-g", "m1", sam.publicId)
  await expect(sync.pull("sam", "group-g", 0, 0)).rejects.toThrow("access")
  await social.respondInvite("sam", invitation.id, true)
  await push([change("transactions", "by-sam", expense("by-sam"))], "sam")
  await push([change("transactions", "by-owner", expense("by-owner"))])
  await expect(
    push(
      [change("transactions", "by-owner", { ...expense("by-owner"), title: "Hacked" }, 1)],
      "sam"
    )
  ).rejects.toThrow("created")
  await push(
    [change("transactions", "by-sam", { ...expense("by-sam"), title: "Corrected" }, 1)],
    "sam"
  )
  await social.collaborate("owner", "group-g", false)
  await expect(
    push([change("transactions", "another", expense("another"))], "sam")
  ).rejects.toThrow("off")
  expect((await sync.pull("sam", "group-g", 0, 0)).records.length).toBeGreaterThan(0)
  expect(owner.publicId).toMatch(/^SXL-/)
})
it("detects edit conflicts and makes failed writes/quota checks atomic while allowing cleanup", async () => {
  await group()
  await push([change("transactions", "e", expense())])
  await push([change("transactions", "e", { ...expense(), title: "First edit" }, 1)])
  await expect(
    push([change("transactions", "e", { ...expense(), title: "Stale edit" }, 1)])
  ).rejects.toThrow("another device")
  store.data.set("usage/owner", {
    bytes: 5_000_000,
    entries: 5000,
    byteLimit: 5_000_000,
    entryLimit: 5000
  } satisfies Usage)
  await expect(push([change("transactions", "new", expense("new"))])).rejects.toThrow("allowance")
  expect(store.data.has(entryPath("group-g", "transactions", "new"))).toBe(false)
  await push([change("transactions", "e", null, 2)])
  expect((store.data.get("usage/owner") as Usage).entries).toBe(4999)
  await sync.cleanup("owner", "group-g")
  await expect(sync.pull("owner", "group-g", 0, 0)).rejects.toThrow("unavailable")
  while ((await sync.purge("owner", "group-g")).more) {
    /* Paginated cleanup. */
  }
  expect([...store.data.keys()].some((key) => key.startsWith("spaces/group-g/records/"))).toBe(
    false
  )
  await expect(
    sync.push("owner", {
      id: "old-draft",
      spaceId: "group-g",
      epoch: 1,
      changes: [change("transactions", "new", expense("new"))]
    })
  ).rejects.toThrow()
})
it("protects final payments and validates concurrent final settlement against current balances", async () => {
  await group()
  await push([change("transactions", "e", expense())])
  const original = (store.data.get(entryPath("group-g", "groups", "g")) as StoredRecord).data!
  await push([
    change(
      "groups",
      "g",
      { ...original, status: "settlement_in_progress", settlementStartedAt: now },
      1
    )
  ])
  const payment = {
    id: "p",
    groupId: "g",
    type: "settlement_payment",
    title: "Settlement payment",
    paidByMemberId: "m1",
    settlementFromMemberId: "m1",
    settlementToMemberId: "m0",
    amountPaise: 20000,
    transactionDateTime: now,
    ...base
  }
  const results = await Promise.allSettled([
    push([change("transactions", "p", payment)]),
    push([change("transactions", "p2", { ...payment, id: "p2" })])
  ])
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
  const head = store.data.get("spaces/group-g") as CloudHead
  expect(head.balances).toEqual({ m0: 0, m1: 0 })
  await expect(push([change("groups", "g", { ...original, status: "active" }, 2)])).rejects.toThrow(
    "already"
  )
  await expect(push([change("transactions", "p", null, 1)])).rejects.toThrow("cannot be edited")
})
it("migrates flagged historical records and payments privately without claiming confirmed allocations", async () => {
  await group()
  const privateHead = store.data.get("spaces/group-g") as CloudHead
  privateHead.ready = false
  store.data.set("spaces/group-g", privateHead)
  await sync.push("owner", {
    id: "legacy",
    spaceId: "group-g",
    epoch: 1,
    bootstrap: true,
    changes: [
      change("transactions", "flagged", {
        ...expense("flagged"),
        allocatedShares: undefined,
        needsSplitReview: true
      }),
      change("transactions", "repayment", {
        id: "repayment",
        groupId: "g",
        type: "settlement_payment",
        title: "Member repayment",
        paidByMemberId: "m1",
        settlementFromMemberId: "m1",
        settlementToMemberId: "m0",
        amountPaise: 10000,
        transactionDateTime: now,
        ...base
      })
    ]
  })
  await sync.finish("owner", "group-g")
  await expect(social.collaborate("owner", "group-g", true)).rejects.toThrow("Review")
  expect((store.data.get("spaces/group-g") as CloudHead).reviewCount).toBe(1)
})
it("performs exact email discovery with opt-out and preserves the invitation consent boundary", async () => {
  const profile = await social.ensure({ uid: "sam", email: "Sam@Example.test" }, "Sam")
  await social.ensure({ uid: "owner", email: "owner@example.test" }, "Alex")
  expect(await social.lookup("owner", { email: "sam@example.test" })).toEqual({
    publicId: profile.publicId,
    displayName: "Sam"
  })
  await social.profile("sam", { discoverable: false })
  expect(await social.lookup("owner", { email: "sam@example.test" })).toBeNull()
  expect(await social.lookup("owner", { publicId: profile.publicId })).toEqual({
    publicId: profile.publicId,
    displayName: "Sam"
  })
  expect(
    JSON.stringify(await social.lookup("owner", { publicId: profile.publicId }))
  ).not.toContain("example.test")
})
it("paginates a revision containing many records without dropping tied records", async () => {
  await sync.create("owner", {
    id: "personal-large",
    ownerAccountId: "a",
    kind: "personal",
    entityId: "a",
    name: "Personal"
  })
  for (let batch = 0; batch < 3; batch++)
    await sync.push("owner", {
      id: `batch-${batch}`,
      spaceId: "personal-large",
      epoch: 1,
      bootstrap: true,
      changes: Array.from({ length: 80 }, (_, i) => {
        const id = `e-${String(batch * 80 + i).padStart(3, "0")}`
        return change("personalExpenses", id, {
          id,
          ownerAccountId: "a",
          title: "Lunch",
          amountPaise: 100,
          categoryId: "",
          date: "2026-12-01",
          transactionDateTime: now,
          ...base
        })
      })
    })
  await sync.finish("owner", "personal-large")
  let page = await sync.pull("owner", "personal-large", 0, 0)
  const records = [...page.records]
  expect(page.more).toBe(true)
  while (page.more) {
    page = await sync.pull("owner", "personal-large", page.cursor, page.head.epoch, page.after)
    records.push(...page.records)
  }
  expect(new Set(records.map((r) => r.id)).size).toBe(240)
})
it("keeps a removed participant's offline draft from reaching the live ledger", async () => {
  await group()
  const sam = await social.ensure({ uid: "sam", email: "sam@example.test" }, "Sam")
  await social.request("owner", sam.publicId)
  await social.relationship("sam", (await social.friends("sam"))[0].id, "accept")
  await social.collaborate("owner", "group-g", true)
  const invite = await social.invite("owner", "group-g", "m1", sam.publicId)
  await social.respondInvite("sam", invite.id, true)
  const member = store.data.get(entryPath("group-g", "groupMembers", "m1")) as StoredRecord
  await push([change("groupMembers", "m1", { ...member.data, isActive: false }, member.version)])
  await expect(
    push([change("transactions", "offline", expense("offline"))], "sam")
  ).rejects.toThrow("access")
  expect(store.data.has(entryPath("group-g", "transactions", "offline"))).toBe(false)
  expect((store.data.get("spaces/group-g") as CloudHead).members.m1.displayName).toBe("Sam")
})
it("validates the entire savings chronology for backdated changes, deletions and concurrent spending", async () => {
  const spaceId = "savings-v",
    entry = (id: string, type: string, amountPaise: number, date = now) => ({
      id,
      vaultId: "v",
      memberId: "creator",
      type,
      title: id,
      amountPaise,
      transactionDateTime: date,
      ...base
    })
  await sync.create("owner", {
    id: spaceId,
    kind: "savings",
    ownerAccountId: "a",
    entityId: "v",
    name: "Car"
  })
  await sync.push("owner", {
    id: "savings-seed",
    spaceId,
    epoch: 1,
    bootstrap: true,
    changes: [
      change("vaults", "v", {
        id: "v",
        ownerAccountId: "a",
        name: "Car",
        targetPaise: 50000,
        isArchived: false,
        ...base
      }),
      change("vaultMembers", "creator", {
        id: "creator",
        vaultId: "v",
        displayName: "Alex",
        isCreator: true,
        isActive: true,
        ...base
      }),
      change("vaultEntries", "deposit", entry("deposit", "deposit", 10001))
    ]
  })
  await sync.finish("owner", spaceId)
  const submit = (id: string, changes: CloudChange[]) =>
    sync.push("owner", { id, spaceId, epoch: 1, changes })
  const concurrent = await Promise.allSettled([
    submit("spend-a", [change("vaultEntries", "spend-a", entry("spend-a", "spend", 6000))]),
    submit("spend-b", [change("vaultEntries", "spend-b", entry("spend-b", "spend", 6000))])
  ])
  expect(concurrent.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  await expect(
    submit("backdated", [
      change(
        "vaultEntries",
        "backdated",
        entry("backdated", "spend", 1, "2026-11-30T00:00:00.000Z")
      )
    ])
  ).rejects.toThrow("point in time")
  await expect(
    submit("delete-deposit", [change("vaultEntries", "deposit", null, 1)])
  ).rejects.toThrow("point in time")
  const saved = (store.data.get(entryPath(spaceId, "vaultEntries", "deposit")) as StoredRecord).data
  expect(saved?.amountPaise).toBe(10001)
})

it("allows more than 5,000 entries while below the byte allowance", async () => {
  await group()
  store.data.set("usage/owner", { bytes: 10000, entries: 5000, byteLimit: 5000000, entryLimit: 5000 })
  await push([change("transactions", "beyond-count", expense("beyond-count"))])
  expect((store.data.get("usage/owner") as Usage).entries).toBe(5001)
})

it("notifies senders and softly removes declined split members even when the split is archived", async () => {
  await group()
  await social.ensure({uid:"owner",email:"owner@example.test"},"Alex")
  const sam=await social.ensure({uid:"sam",email:"sam@example.test"},"Sam")
  const request=await social.request("owner",sam.publicId)
  await social.relationship("sam",request.id,"accept")
  expect((await social.notifications("owner"))[0].message).toContain("accepted your friend request")
  await social.collaborate("owner","group-g",true)
  const invitation=await social.invite("owner","group-g","m1",sam.publicId)
  await push([change("transactions","history",expense("history"))])
  await push([change("groups","g",{id:"g",name:"Trip",createdByAccountId:"a",status:"archived",...base},1)])
  await social.respondInvite("sam",invitation.id,false)
  const head=store.data.get("spaces/group-g") as CloudHead
  expect(head.members.m1.isActive).toBe(false)
  expect((store.data.get(entryPath("group-g","transactions","history")) as StoredRecord).data?.allocatedShares).toEqual({m0:20000,m1:20000})
  expect((await social.notifications("owner")).at(-1)?.message).toContain("declined")
  await expect(sync.pull("sam","group-g",0,0)).rejects.toThrow("access")
  await social.notifications("owner",true)
  expect((await social.notifications("owner")).every(n=>n.read)).toBe(true)
})

it("shares savings by invitation, guards entry authorship and keeps full chronological validation", async () => {
  const spaceId="savings-shared"
  await social.ensure({uid:"owner",email:"owner@example.test"},"Alex")
  const sam=await social.ensure({uid:"sam",email:"sam@example.test"},"Sam")
  const request=await social.request("owner",sam.publicId)
  await social.relationship("sam",request.id,"accept")
  await sync.create("owner",{id:spaceId,kind:"savings",ownerAccountId:"a",entityId:"v",name:"Car"})
  const vault={id:"v",ownerAccountId:"a",name:"Car",targetPaise:50000,isArchived:false,...base}
  const member={id:"sam-member",vaultId:"v",displayName:"Sam",isCreator:false,isActive:true,...base}
  const entry=(id:string,type:string,amountPaise:number,date="2026-12-02T00:00:00.000Z")=>({id,vaultId:"v",memberId:"sam-member",type,title:id,amountPaise,transactionDateTime:date,...base})
  const submit=(uid:string,changes:CloudChange[])=>sync.push(uid,{id:crypto.randomUUID(),spaceId,epoch:1,changes})
  await sync.push("owner",{id:"seed-saving",spaceId,epoch:1,bootstrap:true,changes:[change("vaults","v",vault),change("vaultMembers","creator",{id:"creator",vaultId:"v",displayName:"Alex",isCreator:true,isActive:true,linkedRemoteUid:"owner",...base}),change("vaultMembers",member.id,member),change("vaultEntries","funding",entry("funding","deposit",10000,now))]})
  await sync.finish("owner",spaceId)
  await social.collaborate("owner",spaceId,true)
  const invitation=await social.invite("owner",spaceId,member.id,sam.publicId)
  expect(invitation.kind).toBe("savings")
  await expect(sync.pull("sam",spaceId,0,0)).rejects.toThrow("access")
  await social.respondInvite("sam",invitation.id,true)
  await submit("sam",[change("vaultEntries","by-sam",entry("by-sam","spend",1000))])
  expect((store.data.get(entryPath(spaceId,"vaultEntries","by-sam")) as StoredRecord).data?.createdByUid).toBe("sam")
  await expect(submit("sam",[change("vaultEntries","funding",null,1)])).rejects.toThrow("created")
  await expect(submit("sam",[change("vaults","v",{...vault,targetPaise:1},1)])).rejects.toThrow("created")
  await expect(submit("sam",[change("vaultEntries","early",entry("early","spend",1,"2026-11-01T00:00:00.000Z"))])).rejects.toThrow("point in time")
  await expect(submit("sam",[change("vaultEntries","overdraw",entry("overdraw","spend",10000))])).rejects.toThrow("point in time")
  await submit("sam",[change("vaultEntries","by-sam",{...entry("by-sam","spend",500),createdByUid:"owner"},1)])
  expect((store.data.get(entryPath(spaceId,"vaultEntries","by-sam")) as StoredRecord).data?.createdByUid).toBe("sam")
  await social.collaborate("owner",spaceId,false)
  await expect(submit("sam",[change("vaultEntries","off",entry("off","deposit",100))])).rejects.toThrow("off")
  await social.collaborate("owner",spaceId,true)
  const record=store.data.get(entryPath(spaceId,"vaultMembers",member.id)) as StoredRecord
  await submit("owner",[change("vaultMembers",member.id,{...record.data,isActive:false},record.version)])
  await expect(submit("sam",[change("vaultEntries","removed",entry("removed","deposit",100))])).rejects.toThrow("access")
  const removed=store.data.get(entryPath(spaceId,"vaultMembers",member.id)) as StoredRecord
  await submit("owner",[change("vaultMembers",member.id,{...removed.data,isActive:true},removed.version)])
  const renewed=await social.invite("owner",spaceId,member.id,sam.publicId)
  expect(renewed.status).toBe("pending")
  await submit("owner",[change("vaults","v",{...vault,isArchived:true},1)])
  await social.respondInvite("sam",renewed.id,false)
  expect((store.data.get(entryPath(spaceId,"vaultMembers",member.id)) as StoredRecord).data?.isActive).toBe(false)
  expect((store.data.get(entryPath(spaceId,"vaultEntries","by-sam")) as StoredRecord).data?.amountPaise).toBe(500)
})

it("bounds server notification history to fifteen and cleans up older stored messages",async()=>{
  store.data.set("notifications/owner",{events:Array.from({length:30},(_,i)=>({id:String(i),message:"Update",createdAt:now}))})
  expect((await social.notifications("owner")).map(e=>e.id)).toEqual(Array.from({length:15},(_,i)=>String(i+15)))
  expect((store.data.get("notifications/owner") as {events:unknown[]}).events).toHaveLength(15)
})
it("fully purges a cloud space and rejects an old offline operation after re-publication",async()=>{
  await group()
  const original=store.data.get("spaces/group-g") as CloudHead
  const stale={id:"old-offline",spaceId:original.id,epoch:original.epoch,generation:original.generation,changes:[change("transactions","stale",expense("stale"))]}
  store.data.set("notifications/owner",{events:[{id:"related",spaceId:original.id,message:"Trip",createdAt:now},{id:"unrelated",message:"Friend accepted",createdAt:now}]})
  store.data.set("invitations/old",{id:"old",spaceId:original.id,toUid:"peer",status:"pending"})
  await sync.cleanup("owner",original.id)
  while((await sync.purge("owner",original.id)).more){ /* bounded batches */ }
  expect([...store.data.keys()].some(key=>key===`spaces/${original.id}`||key.startsWith(`spaces/${original.id}/`))).toBe(false)
  expect(store.data.has("invitations/old")).toBe(false)
  expect((await social.notifications("owner")).map(e=>e.id)).toEqual(["unrelated"])
  await group()
  const replacement=store.data.get("spaces/group-g") as CloudHead
  expect(replacement.generation).not.toBe(original.generation)
  await expect(syncService(store).push("owner",stale)).rejects.toThrow("earlier cloud copy")
})
