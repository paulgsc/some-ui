import { createServer, type Server } from "node:http"
import { gzipSync } from "node:zlib"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const SCRIPT = new URL("../../scripts/fetch-up-to.mjs", import.meta.url)
  .pathname
type FetchUpTo = (
  url: string,
  how: { redirect: "manual"; max: number; isWhole?: boolean; ms?: number }
) => Promise<{ status: number; body: string; location: string | null }>

describe("one GET, to a size and a time", () => {
  let server: Server
  let at = ""
  beforeAll(async () => {
    const packed = gzipSync(Buffer.alloc(20_000_000, "a"))
    server = createServer((request, response) => {
      if (request.url === "/never") return
      if (request.url === "/on") {
        response.writeHead(302, { location: "/" }).end()
        return
      }
      response.writeHead(200, { "content-encoding": "gzip" }).end(packed)
    })
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
    const address = server.address()
    at = `http://127.0.0.1:${String(typeof address === "object" ? address?.port : "")}`
  })
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })

  it("cuts a body as it unpacks, fails one wanted whole, follows nothing and waits no longer", async () => {
    const { fetchUpTo }: { fetchUpTo: FetchUpTo } = await import(SCRIPT)
    const how = { redirect: "manual", max: 1000 } as const
    expect((await fetchUpTo(at, how)).body).toBe("a".repeat(1000))
    await expect(fetchUpTo(at, { ...how, isWhole: true })).rejects.toThrow(
      "longer than 1000"
    )
    expect(await fetchUpTo(`${at}/on`, how)).toMatchObject({
      status: 302,
      location: "/",
    })
    await expect(
      fetchUpTo(`${at}/never`, { ...how, ms: 100 })
    ).rejects.toThrow()
  })
})
