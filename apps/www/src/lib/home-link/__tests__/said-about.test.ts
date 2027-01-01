/**
 * @vitest-environment jsdom
 *
 * What the owner said a note is about, kept on the phone until home has it
 * and sent once (#4724): home's every answer, a word said again meanwhile,
 * and a phone that can't store it.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { sendSaidAbout } from "@/lib/home-link/said-about"
import type { Word } from "@/lib/speak/said-about"
import { saidAbout } from "@/lib/speak/said-about"

const AT = new Date("2027-01-04T10:00:00.000Z")
const LATER = new Date("2027-01-04T10:05:00.000Z")

/** A run over what is owed, home answering `status` of each path. */
async function run(
  status: (path: string) => number,
  takes = true
): Promise<{ asked: Array<string>; ended: string }> {
  const asked: Array<string> = []
  const send: HomeCall = (method, path) => {
    asked.push(`${method} ${path}`)
    return Promise.resolve({ status: status(path), body: "" })
  }
  const { kind } = await sendSaidAbout(
    { due: () => [...saidAbout.owed()].reverse(), took: saidAbout.took },
    send,
    () => takes
  )
  return { asked, ended: kind }
}

const owed = (): ReadonlyArray<readonly [string, string]> =>
  saidAbout.owed().map(({ id, is }) => [id, is])

beforeEach(() => {
  localStorage.clear()
})

describe("what a note is about", () => {
  it("is kept until home takes it, sent once, and still said after", async () => {
    expect(saidAbout.say("n1", "app", AT)).toBe(true)
    expect(saidAbout.of("n1")).toBe("app")
    expect((await run(() => 204, false)).asked, "an older home").toEqual([])
    expect(owed()).toEqual([["n1", "app"]])
    expect(await run(() => 204)).toEqual({
      asked: [
        "PUT /voice-notes/n1/about?is=app&at=2027-01-04T10%3A00%3A00.000Z",
      ],
      ended: "synced",
    })
    expect(owed()).toEqual([])
    expect(saidAbout.of("n1")).toBe("app")
    expect((await run(() => 204)).asked).toEqual([])
  })

  it("is the word said last, one said while the last was on its way kept", () => {
    saidAbout.say("n2", "app", AT)
    saidAbout.say("n2", "this", LATER)
    expect(owed()).toEqual([["n2", "this"]])
    const first: Word = { id: "n2", is: "app", at: AT.toISOString() }
    saidAbout.took(first)
    expect(owed()).toEqual([["n2", "this"]])
    expect(saidAbout.of("n2")).toBe("this")
  })

  it.each([404, 422, 500])(
    "stays owed where home answers %i of one, and the others go",
    async (status) => {
      saidAbout.say("n3", "app", AT)
      saidAbout.say("n4", "this", LATER)
      const { asked } = await run((path) =>
        path.includes("n3") ? status : 204
      )
      expect(asked).toHaveLength(2)
      expect(owed()).toEqual([["n3", "app"]])
    }
  )

  it("stays owed, the run over, where home no longer knows this phone", async () => {
    saidAbout.say("n5", "app", AT)
    saidAbout.say("n6", "app", LATER)
    expect((await run(() => 401)).asked).toHaveLength(1)
    expect(owed()).toHaveLength(2)
  })

  it("is the word said last, two said in one moment", () => {
    saidAbout.say("n8", "app", AT)
    saidAbout.say("n8", "this", AT)
    saidAbout.took({ id: "n8", is: "app", at: AT.toISOString() })
    expect(owed()).toEqual([["n8", "this"]])
  })

  it("is home's to say once its list, asked for since, says the note", () => {
    const took = (id: string): void =>
      saidAbout.took({ id, is: "app", at: AT.toISOString() })
    took("n9")
    const since = saidAbout.takings()
    took("n10")
    saidAbout.listed(["n9", "n10"], since)
    expect([saidAbout.of("n9"), saidAbout.of("n10")]).toEqual([null, "app"])
  })

  it("refuses one more than the phone keeps, and drops none for it", () => {
    for (let n = 0; n < 500; n += 1) saidAbout.say(`m${n}`, "app", AT)
    expect(saidAbout.say("one-more", "app", AT)).toBe(false)
    expect(saidAbout.say("m0", "this", LATER)).toBe(true)
    expect(saidAbout.owed()).toHaveLength(500)
  })

  it("says so where the phone can't store it, and keeps what was said before", () => {
    saidAbout.say("n7", "this", AT)
    const full = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError")
      })
    expect(saidAbout.say("n7", "app", LATER)).toBe(false)
    full.mockRestore()
    expect(saidAbout.of("n7")).toBe("this")
  })
})
