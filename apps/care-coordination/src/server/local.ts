import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import type { IncomingMessage, ServerResponse } from "node:http"
import { resolve, extname, sep } from "node:path"
import { handleApi } from "@/server/api"
import { localStore } from "@/server/sqlite"

const { store } = localStore(process.env.CARE_DB ?? "demo.sqlite")
const root = resolve("dist/client")
const mime: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  try {
    const url = new URL(req.url ?? "/", "http://localhost")
    if (url.pathname.startsWith("/api/")) {
      let chunks = ""
      for await (const chunk of req) {
        chunks += String(chunk)
        if (chunks.length > 8192) {
          res.writeHead(413)
          res.end()
          return
        }
      }
      const response = await handleApi(
        new Request(url, {
          method: req.method,
          headers: { "content-type": req.headers["content-type"] ?? "" },
          body: chunks || undefined,
        }),
        store
      )
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(await response.text())
      return
    }
    const file = resolve(
      root,
      `.${url.pathname === "/" ? "/index.html" : url.pathname}`
    )
    if (!file.startsWith(root + sep)) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      "content-type": mime[extname(file)] ?? "application/octet-stream",
    })
    res.end(await readFile(file))
  } catch {
    if (!res.headersSent) res.writeHead(404)
    res.end("Build the client first, then open the demo.")
  }
}
createServer((req, res) => {
  void handle(req, res)
}).listen(Number(process.env.PORT ?? 4381), "127.0.0.1")
