import { createServer } from "node:http"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import handler from "../api/cloud.js"
const port = Number(process.env.SPLITXL_API_PORT ?? 8788)
createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
  if (url.pathname !== "/api/cloud") {
    res.writeHead(404)
    res.end()
    return
  }
  let body = ""
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1_000_000) {
      res.writeHead(413)
      res.end()
      return
    }
  }
  const request = Object.assign(req, {
    query: Object.fromEntries(url.searchParams),
    body
  }) as VercelRequest
  const response = Object.assign(res, {
    status(code: number) {
      res.statusCode = code
      return response
    },
    json(value: unknown) {
      res.setHeader("Content-Type", "application/json")
      res.end(JSON.stringify(value))
      return response
    }
  }) as VercelResponse
  await handler(request, response)
}).listen(port, "127.0.0.1", () => console.log(`SplitXL local API: http://127.0.0.1:${port}`))
