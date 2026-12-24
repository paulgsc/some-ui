/**
 * @vitest-environment node
 *
 * My data's delete through the link (MD3, #2477): one tap's `send`, one
 * `DELETE` per note named, in order, home's answers handed back as they
 * came; a request that fails on the way ends the run there.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

let pairedNow = true
let busy = false
/** The home paired with; the phone is paired anew while the first answers. */
let pairedWith = "home-a"
let answers: Array<HomeAnswer | Error> = []
const asked: Array<[string, string]> = []
/** Whether the tap's run holds the link. */
let inRun = false
/** What `settle` heard, and whether the run held the link then. */
const heard: Array<{ kind: string; inRun: boolean }> = []
const settled = (said: { kind: string }): Promise<void> => {
  heard.push({ kind: said.kind, inRun })
  return Promise.resolve()
}

vi.mock("@/lib/home-link", () => ({
  homeLink: (): unknown => ({
    send: async (
      run: (send: HomeCall) => Promise<unknown>
    ): Promise<
      { kind: "done"; value: unknown } | { kind: "refused"; why: string }
    > => {
      if (!pairedNow) return { kind: "refused", why: "unpaired" }
      if (busy) return { kind: "refused", why: "busy" }
      inRun = true
      try {
        const value = await run((method, path) => {
          asked.push([method, path])
          pairedWith = "home-b"
          const next = answers.shift() ?? new Error("no answer")
          return next instanceof Error
            ? Promise.reject(next)
            : Promise.resolve(next)
        })
        return { kind: "done", value }
      } finally {
        inRun = false
      }
    },
  }),
  pairing: (): unknown => ({ kind: "paired", id: pairedWith }),
}))

const { deleteNotes, deletePath } = await import("@/lib/home-link/delete-note")

beforeEach(() => {
  pairedNow = true
  busy = false
  pairedWith = "home-a"
  answers = []
  asked.length = 0
  came.length = 0
  heard.length = 0
})

/** Each answer as it came, and how many had been asked by then. */
const came: Array<readonly [string, number, string | null]> = []
const hear = (id: string, _answer: unknown, under: string | null): void => {
  came.push([id, asked.length, under])
}

describe("My data's delete through the link (MD3)", () => {
  it("names the note in the path", () => {
    expect(deletePath("a b")).toBe("/voice-notes/a%20b")
  })

  it("sends one DELETE per note, in order, and hands back each answer", async () => {
    const gone = { status: 200, body: "{}" }
    const kept = { status: 409, body: "{}" }
    answers = [gone, kept]
    await expect(deleteNotes(["t1", "t2"], settled, hear)).resolves.toEqual({
      kind: "answered",
      answers: [
        { id: "t1", answer: gone },
        { id: "t2", answer: kept },
      ],
    })
    expect(asked).toEqual([
      ["DELETE", "/voice-notes/t1"],
      ["DELETE", "/voice-notes/t2"],
    ])
    // Heard inside the run, so the phone lets go before a drain run could
    // send one of them again.
    expect(heard).toEqual([{ kind: "answered", inRun: true }])
  })

  it("ends the run at a request that fails, sending none after it", async () => {
    const gone = { status: 200, body: "{}" }
    answers = [gone, new Error("no answer"), gone]
    await expect(
      deleteNotes(["t1", "t2", "t3"], settled, hear)
    ).resolves.toEqual({
      kind: "answered",
      answers: [
        { id: "t1", answer: gone },
        { id: "t2", answer: null },
        { id: "t3", answer: null },
      ],
    })
    expect(asked).toHaveLength(2)
    // Each is heard before the next is asked, so an app closed part way
    // knows what home had deleted (DHG1).
    expect(came).toEqual([["t1", 1, "home-a"]])
  })

  it("sends nothing unpaired or busy, and says unreachable when nothing answers", async () => {
    pairedNow = false
    await expect(deleteNotes(["t1"], settled, hear)).resolves.toEqual({
      kind: "unpaired",
    })
    pairedNow = true
    busy = true
    await expect(deleteNotes(["t1"], settled, hear)).resolves.toEqual({
      kind: "busy",
    })
    expect(asked).toEqual([])
    busy = false
    answers = [new Error("no answer")]
    await expect(deleteNotes(["t1"], settled, hear)).resolves.toEqual({
      kind: "unreachable",
    })
    expect(heard.map((each) => each.kind)).toEqual([
      "unpaired",
      "busy",
      "unreachable",
    ])
  })
})
