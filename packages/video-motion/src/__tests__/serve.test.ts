import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { serve } from "@video-motion/walk/stage-sandbox"
import type {
  ServedRoute,
  ServingContext,
} from "@video-motion/walk/stage-sandbox"
import { beforeAll, describe, expect, it } from "vitest"

let root = ""
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "served-"))
  await writeFile(join(root, "index.html"), "the page")
})

/** What a build served as one page does with one request, and what it is told. */
async function asked(
  url: string,
  method = "GET"
): Promise<{ readonly did: string; readonly foreign: ReadonlyArray<string> }> {
  const foreign: Array<string> = []
  const handlers: Array<(route: ServedRoute) => Promise<void>> = []
  let sockets = "open"
  const context: ServingContext = {
    routeWebSocket: (_, h): Promise<void> => {
      h({ close: () => (sockets = "closed") })
      return Promise.resolve()
    },
    route: (_, h): Promise<void> => {
      handlers.push(h)
      return Promise.resolve()
    },
  }
  await serve(context, {
    root,
    origin: "https://localhost",
    onePage: true,
    missing: () => undefined,
    foreign: (to) => foreign.push(to.origin),
  })
  let did = ""
  const route: ServedRoute = {
    request: () => ({ url: () => url, method: () => method }),
    abort: (): Promise<void> => {
      did = "refused"
      return Promise.resolve()
    },
    fulfill: ({ status, body }): Promise<void> => {
      did = `${String(status ?? 200)} ${body.toString()}`
      return Promise.resolve()
    },
  }
  await handlers[0]?.(route)
  expect(sockets).toBe("closed")
  return { did, foreign }
}

describe("a stage's build, served in place of the network (C2741)", () => {
  it("refuses every other origin, and says so", async () => {
    expect(await asked("https://home.example/api/v1/jobs")).toEqual({
      did: "refused",
      foreign: ["https://home.example"],
    })
  })

  it("answers any route with the one page, and nothing but a GET", async () => {
    expect((await asked("https://localhost/practice")).did).toBe("200 the page")
    expect((await asked("https://localhost/api/x", "POST")).did).toBe("404 ")
  })
})
