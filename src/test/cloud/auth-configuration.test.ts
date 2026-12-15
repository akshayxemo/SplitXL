// @vitest-environment node
import {expect,it} from "vitest"
import {firebaseAuthFailure} from "../../../server/auth-errors"
import {parseServiceAccount} from "../../../server/credentials"
const account={type:"service_account",project_id:"preview",client_email:"test@example.test",private_key:"PRIVATE-secret\nkey"}
it("preserves service-account key newlines while rejecting project mismatches",()=>{
 expect(parseServiceAccount(JSON.stringify(account),"preview").privateKey).toBe(account.private_key)
 expect(()=>parseServiceAccount(JSON.stringify(account),"other")).toThrow("does not match")
})
it("explains invalid, double-encoded and incomplete credentials without echoing them",()=>{
 for(const value of ['{private-secret',JSON.stringify(JSON.stringify(account)),JSON.stringify({type:"service_account"})]){
  try{parseServiceAccount(value,"preview");throw new Error("should fail")}catch(error){expect(String(error)).not.toContain("PRIVATE-secret");expect(error).toMatchObject({code:"configuration"})}
 }
})
it("distinguishes an audience mismatch from a session expiry",()=>{
 expect(firebaseAuthFailure(Object.assign(new Error('Firebase ID token has incorrect aud claim PRIVATE-secret'),{code:"auth/argument-error"}))).toMatchObject({status:503,code:"configuration"})
 expect(firebaseAuthFailure({code:"auth/id-token-expired"})).toMatchObject({status:401,code:"auth"})
})
it("does not request another login for invalid server credentials or permissions",()=>{
 for(const code of ["auth/invalid-credential","auth/insufficient-permission","auth/project-not-found"])expect(firebaseAuthFailure({code})).toMatchObject({status:503,code:"configuration"})
 expect(firebaseAuthFailure({code:"auth/internal-error"})).toMatchObject({status:503,code:"server"})
 expect(firebaseAuthFailure({code:"unrelated"})).toBeNull()
})
