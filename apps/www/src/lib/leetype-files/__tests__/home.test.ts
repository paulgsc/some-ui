/** What LeetType's picker makes of home's answers (#1916). */
import type { HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const home = vi.hoisted(
  (): {
    asked: Array<string>
    answers: Array<{ status: number; body: string } | "unpaired">
    /** The pairing this phone holds. */
    id: string
  } => ({ asked: [], answers: [], id: "pairing-1" })
)

vi.mock("@/lib/home-link/index", () => ({
  homeLink: (): {
    keep: (run: (send: HomeCall) => Promise<unknown>) => Promise<unknown>
    getSnapshot: () => { link: { kind: "paired"; id: string } }
  } => ({
    getSnapshot: () => ({ link: { kind: "paired", id: home.id } }),
    keep: async (run): Promise<unknown> => {
      const answer = home.answers.shift()
      if (answer === undefined || answer === "unpaired") {
        return { kind: "refused", why: "unpaired" }
      }
      const value = await run((method, path) => {
        home.asked.push(`${method} ${path}`)
        return Promise.resolve(answer)
      })
      return { kind: "done", value }
    },
  }),
}))

const { homeSessionFiles } = await import("@/lib/leetype-files/home")

const FILE = {
  name: "t1-01-power cut.json",
  title: "A power cut",
  oneLine: "What survives it.",
  sha256: "abc",
  keptAt: "2026-12-01T00:00:00.000Z",
}

const wanted = (): boolean => true

beforeEach(() => {
  home.asked = []
  home.answers = []
  home.id = "pairing-1"
})

describe("home's session files", () => {
  it("lists what home answers, and says a home too old or unreadable as itself", async () => {
    const files = homeSessionFiles("pairing-1")
    home.answers = [
      { status: 200, body: JSON.stringify({ files: [FILE] }) },
      { status: 404, body: "" },
      { status: 200, body: "{}" },
      "unpaired",
    ]
    await expect(files.list(wanted)).resolves.toMatchObject({
      kind: "read",
      value: [{ name: FILE.name, title: FILE.title }],
    })
    await expect(files.list(wanted)).resolves.toEqual({ kind: "older" })
    await expect(files.list(wanted)).resolves.toEqual({ kind: "unreadable" })
    await expect(files.list(wanted)).resolves.toEqual({ kind: "unpaired" })
    expect(new Set(home.asked)).toEqual(new Set(["GET /leetype/session-files"]))
  })

  it("reads one file by its name, and says one home lost as gone and a busy home as busy", async () => {
    const files = homeSessionFiles("pairing-1")
    const body = '{ "title":  "kept to the byte" }'
    home.answers = [
      { status: 200, body },
      { status: 404, body: "" },
      { status: 500, body: "" },
      { status: 503, body: "" },
    ]
    await expect(files.read(FILE.name, wanted)).resolves.toEqual({
      kind: "read",
      value: body,
    })
    await expect(files.read(FILE.name, wanted)).resolves.toEqual({
      kind: "gone",
    })
    await expect(files.read(FILE.name, wanted)).resolves.toEqual({
      kind: "unreadable",
    })
    await expect(files.read(FILE.name, wanted)).resolves.toEqual({
      kind: "busy",
    })
    expect(home.asked[0]).toBe(
      "GET /leetype/session-files/t1-01-power%20cut.json"
    )
  })

  it("asks no other home for a file listed under an earlier pairing, nor for one let go", async () => {
    const files = homeSessionFiles("pairing-1")
    home.answers = [{ status: 200, body: "{}" }]
    await expect(files.read(FILE.name, () => false)).resolves.toEqual({
      kind: "busy",
    })
    home.id = "pairing-2"
    await expect(files.read(FILE.name, wanted)).resolves.toEqual({
      kind: "unpaired",
    })
    expect(home.asked).toEqual([])
  })
})
