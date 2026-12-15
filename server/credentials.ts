import { CloudError } from "../src/lib/cloud/protocol.js"
export function parseServiceAccount(raw:string,projectId:string|undefined) {
  let data:unknown
  try{data=JSON.parse(raw)}catch{throw new CloudError("configuration","FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON. Paste the complete service-account object without surrounding quotes, then redeploy.")}
  if(!data||typeof data!=="object"||Array.isArray(data))throw new CloudError("configuration","FIREBASE_SERVICE_ACCOUNT_JSON must contain the service-account JSON object, not an encoded string.")
  const account=data as Record<string,unknown>
  if(account.type!=="service_account"||typeof account.project_id!=="string"||typeof account.client_email!=="string"||typeof account.private_key!=="string")throw new CloudError("configuration","The Firebase service-account JSON is incomplete. Use the full JSON key downloaded from Firebase Project settings → Service accounts.")
  if(account.project_id!==projectId)throw new CloudError("configuration","FIREBASE_PROJECT_ID does not match the project_id in FIREBASE_SERVICE_ACCOUNT_JSON. Use credentials from the same Firebase project, then redeploy.")
  return {projectId:account.project_id,clientEmail:account.client_email,privateKey:account.private_key}
}
