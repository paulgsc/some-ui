import { createServer } from "node:http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { nativeHalf } from "@video-motion/walk/native-half"

const asked: Array<string> = []
const home = createServer((req, res) => {
  asked.push(`${req.method ?? ""} ${req.url ?? ""}`)
  res.writeHead(200, { "Content-Type": "application/json" })
  res.end(JSON.stringify({ weeks: [] }))
})
let at = ""

beforeAll(async () => {
  await new Promise<void>((done) => home.listen(0, "127.0.0.1", done))
  const address = home.address()
  if (address === null || typeof address === "string")
    throw new Error("no port")
  at = `http://127.0.0.1:${String(address.port)}`
})
afterAll(() => {
  home.close()
})

describe("the app's native half, played by stand-ins (C2741)", () => {
  it("runs the app's own SQL, and gives a refusal back as one", async () => {
    const { call } = nativeHalf(at, {})
    await call("CapacitorSQLite", "execute", {
      statements: "CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER)",
    })
    const put = { statement: "INSERT INTO t VALUES (?, ?)", values: ["a", 1] }
    expect(await call("CapacitorSQLite", "run", put)).toMatchObject({
      ok: true,
      value: { changes: { changes: 1 } },
    })
    expect(
      await call("CapacitorSQLite", "query", { statement: "SELECT * FROM t" })
    ).toMatchObject({ ok: true, value: { values: [{ id: "a", n: 1 }] } })
    expect(await call("CapacitorSQLite", "run", put)).toMatchObject({
      ok: false,
      code: "FAILED",
    })
  })

  it("asks the stand-in home, whatever address the page was paired with", async () => {
    const { call } = nativeHalf(at, {})
    expect(
      await call("CapacitorHttp", "request", {
        method: "GET",
        url: "https://home.example/api/v1/rust-weeks?week=1",
      })
    ).toMatchObject({ ok: true, value: { status: 200, data: { weeks: [] } } })
    expect(asked.at(-1)).toBe("GET /api/v1/rust-weeks?week=1")
  })

  it("never leaves the stand-in, whatever path is asked", async () => {
    const { call } = nativeHalf(at, {})
    await call("CapacitorHttp", "request", {
      url: "https://home.example//elsewhere.invalid/api",
    })
    expect(asked.at(-1)).toBe("GET //elsewhere.invalid/api")
  })

  it("keeps the pairing while the walk runs", async () => {
    const { call } = nativeHalf(at, {})
    await call("HomeCredential", "write", { record: "sealed" })
    expect(await call("HomeCredential", "read", {})).toEqual({
      ok: true,
      value: { record: "sealed", lost: false },
    })
  })

  it("answers a plugin from the sample, and refuses a method nothing answers", async () => {
    const { call } = nativeHalf(at, { CarLink: { chosen: { device: null } } })
    expect(await call("CarLink", "chosen", {})).toEqual({
      ok: true,
      value: { device: null },
    })
    expect(await call("Share", "share", {})).toMatchObject({
      ok: false,
      code: "UNIMPLEMENTED",
    })
  })
})
