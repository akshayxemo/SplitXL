import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { IdentityDialog } from "./IdentityDialog"
const mock=vi.hoisted(()=>({image:vi.fn(),stream:vi.fn()}))
vi.mock("@zxing/browser",()=>({BrowserQRCodeReader:class{decodeFromImageUrl=mock.image;decodeFromStream=mock.stream}}))
it("reads portable QR images and distinguishes unrelated QR content from image decoding failure",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  const OriginalURL=URL
  vi.stubGlobal("URL",class extends OriginalURL{static createObjectURL(){return "blob:test"}static revokeObjectURL(){}})
  const host=document.createElement("div");document.body.append(host)
  const root=createRoot(host)
  async function upload(){
    const input=document.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input,"files",{value:[new File(["test"],"qr.png",{type:"image/png"})],configurable:true})
    await act(async()=>{input.dispatchEvent(new Event("change",{bubbles:true}))})
  }
  try{
    await act(async()=>{root.render(<IdentityDialog open onClose={()=>{}}/>)})
    mock.image.mockResolvedValue({getText:()=>"https://different-preview.vercel.app/connect/SXL-012345ABCDEF"})
    await upload()
    expect((document.getElementById("account-lookup") as HTMLInputElement).value).toBe("SXL-012345ABCDEF")
    expect(document.querySelector('[role="alert"]')).toBeNull()
    mock.image.mockResolvedValue({getText:()=>"Not a profile"})
    await upload()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("profile QR")
    mock.image.mockRejectedValue(new Error("Cannot decode pixels"))
    await upload()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Could not read a QR")
  }finally{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()}
})
it("requests camera permission from Scan and reports phone/browser denial separately",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  vi.stubGlobal("isSecureContext",true)
  const previous=Object.getOwnPropertyDescriptor(navigator,"mediaDevices")
  const denied=Object.assign(new Error("Denied"),{name:"NotAllowedError"})
  const camera=vi.fn().mockRejectedValue(denied)
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:camera}})
  const host=document.createElement("div");document.body.append(host);const root=createRoot(host)
  try{
    await act(async()=>root.render(<IdentityDialog open onClose={()=>{}}/>))
    const scan=[...document.querySelectorAll("button")].find(b=>b.textContent?.trim()==="Scan QR")!
    await act(async()=>scan.click())
    expect(camera).toHaveBeenCalledWith({audio:false,video:{facingMode:{ideal:"environment"}}})
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("permission was denied by the browser or phone")
  }finally{
    await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals()
    if(previous)Object.defineProperty(navigator,"mediaDevices",previous)
    else Reflect.deleteProperty(navigator,"mediaDevices")
  }
})
