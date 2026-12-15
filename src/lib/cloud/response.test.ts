// @vitest-environment node
import { expect, it } from "vitest"
import { readCloudResponse } from "./response"
it("explains a plain hosting crash without exposing its body",async()=>{
 const result=readCloudResponse(new Response("A server error has occurred. private details",{status:500}))
 await expect(result).rejects.toMatchObject({code:"server",message:expect.stringContaining("HTTP 500")})
 await expect(result).rejects.not.toThrow("private details")
})
it("identifies a protected preview instead of showing a JSON syntax error",async()=>{
 await expect(readCloudResponse(new Response("<html>Vercel Authentication</html>",{status:401}))).rejects.toMatchObject({code:"auth",message:expect.stringContaining("authorized Vercel preview")})
})
it("preserves structured financial errors and conflict details",async()=>{
 await expect(readCloudResponse(new Response(JSON.stringify({code:"conflict",message:"Review both versions",details:{version:2}}),{status:409}))).rejects.toMatchObject({code:"conflict",details:{version:2}})
})
it("keeps successful objects, lists and empty profile lookups",async()=>{
 for(const value of [{id:"a"},[{id:"a"}],null])expect(await readCloudResponse(new Response(JSON.stringify(value)))).toEqual(value)
})
