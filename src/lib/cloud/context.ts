export interface LocalCloudActor {
  accountId: string
  uid: string
}
let actor: LocalCloudActor | null = null
export function setCloudActor(value: LocalCloudActor | null) {
  actor = value
}
export function getCloudActor() {
  return actor
}
