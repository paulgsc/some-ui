import { readFileSync } from "node:fs"
import { digestFindings } from "@job-desk/findings"
import { sampleDigest } from "@job-desk/sample"
import type { Fetched, SpokenReader } from "@job-desk/spoken"
import { spokenFor, spokenOf, standingAfter } from "@job-desk/spoken"
import { describe, expect, it } from "vitest"
import { z } from "zod"

type Copy = {
  readonly note?: string
  readonly n?: number | string
  readonly seq?: number
  readonly ref?: string
  readonly about?: "this" | "app"
  readonly text?: string
  readonly at?: string
  readonly readBy?: ReadonlyArray<string>
  readonly sha?: string
  readonly raw?: string
}

function folder(...copies: ReadonlyArray<Copy>): {
  listing: Parameters<typeof spokenOf>[1]
  files: Map<string, Fetched>
} {
  const files = new Map<string, Fetched>()
  const listing = copies.map((copy, i) => {
    const { note = "n1", n = i + 1, seq = i + 1 } = copy
    const name = `spoken-${note}-${n}.json`
    const body = {
      schema: "some-ui.voice-transcript/1",
      note,
      of: "soundbite",
      ref: copy.ref ?? "jobs",
      at: copy.at ?? "2026-10-21T14:40:00.000Z",
      text: copy.text ?? "Made-up words.",
      language: "en",
      model: "m",
      heardAt: "2026-10-21T14:41:00.000Z",
      ...(copy.about === undefined ? {} : { about: copy.about }),
    }
    files.set(name, {
      text: copy.raw ?? JSON.stringify(body),
      sha256: copy.sha ?? name,
    })
    return { seq, name, sha256: name, readBy: copy.readBy ?? [] }
  })
  return { listing, files }
}
const read = (
  by: SpokenReader,
  ...copies: ReadonlyArray<Copy>
): ReturnType<typeof spokenOf> => {
  const { listing, files } = folder(...copies)
  return spokenOf(by, listing, files)
}
const signed = (
  notes: ReadonlyArray<{ sign: ReadonlyArray<{ seq: number }> }>
): ReadonlyArray<ReadonlyArray<number>> =>
  notes.map(({ sign }) => sign.map(({ seq }) => seq))

describe("who a note said with Speak is for", () => {
  const cases = z
    .array(
      z.object({
        ref: z.string(),
        about: z.enum(["this", "app"]).optional(),
        for: z.array(z.string()),
      })
    )
    .parse(
      JSON.parse(
        readFileSync(new URL("../sample.spoken.json", import.meta.url), "utf8")
      )
    )
  it("is as the mailbox holds it, case by case (apps/mailbox's own test reads the same table)", () => {
    expect(cases).toHaveLength(8)
    for (const one of cases)
      expect([one, spokenFor(one.ref, one.about)]).toEqual([one, one.for])
  })
})

describe("what a run has to read of them", () => {
  it("takes one in by its newest copy, and signs that and each older one it can", () => {
    const { take, drop, left } = read(
      "jobs",
      { n: 2, text: "As first heard." },
      { n: 10, text: "As heard again." },
      { n: 9, text: "In between.", readBy: ["jobs"] }
    )
    expect(take).toMatchObject([
      { note: "n1", ref: "jobs", about: null, heard: "As heard again." },
    ])
    expect(signed(take)).toEqual([[1, 2]])
    expect([drop, left]).toEqual([[], []])
  })

  it("puts copies in order past what a number holds exactly", () => {
    const { take } = read(
      "jobs",
      { n: "9007199254740993", text: "Newest." },
      { n: "9007199254740992", text: "Older." }
    )
    expect(take[0]?.heard).toBe("Newest.")
  })

  it.each([
    // [by, ref, about, taken in, dropped]
    ["jobs", "jobs:pick:2026-10-21:tid-7f2a", undefined, 1, 0],
    ["jobs", "jobs", "this", 1, 0],
    ["jobs", "jobs", "app", 0, 1],
    ["jobs", "practice", undefined, 0, 0],
    ["jobs", "practice", "app", 0, 0],
    ["reflections", "jobs", undefined, 0, 0],
    ["reflections", "jobs", "this", 0, 1],
    ["reflections", "jobs", "app", 1, 0],
    ["reflections", "practice", undefined, 1, 0],
    ["reflections", "self", "app", 1, 0],
  ] as const)(
    "the %s run, of one begun in %s and said to be about %s: %i taken in, %i dropped",
    (by, ref, about, takes, drops) => {
      const { take, drop } = read(by, { ref, about })
      expect([take.length, drop.length]).toEqual([takes, drops])
      // The words of one dropped never reach the run.
      expect(JSON.stringify(drop)).not.toContain("Made-up")
      expect(signed([...take, ...drop])).toEqual(takes + drops ? [[1]] : [])
    }
  )

  it("drops one I took back, which carries no words, and signs the copy that had them", () => {
    const { take, drop } = read(
      "reflections",
      { ref: "self:history", about: "app" },
      { ref: "self:history", about: "this", text: "" }
    )
    expect(take).toEqual([])
    expect(signed(drop)).toEqual([[1, 2]])
  })

  it("only signs what is left of one it has read, and takes nothing in again", () => {
    expect(
      read("jobs", { n: 1 }, { n: 2, about: "app", readBy: ["jobs"] })
    ).toEqual({
      take: [],
      drop: [],
      left: [{ name: "spoken-n1-1.json", seq: 1 }],
      skipped: [],
    })
    expect(read("jobs", { readBy: ["jobs", "reflections"] })).toEqual({
      take: [],
      drop: [],
      left: [],
      skipped: [],
    })
  })

  it("takes them in the order I said them", () => {
    const { take } = read(
      "jobs",
      { note: "b", at: "2026-10-21T09:00:00.000Z" },
      { note: "a", at: "2026-10-21T10:00:00.000+02:00" }
    )
    expect(take.map(({ note }) => note)).toEqual(["a", "b"])
  })

  it.each([1, 2])(
    "takes in and signs nothing of a note whose copy %i can't be read: it may take the other back",
    (unread) => {
      const { listing, files } = folder(
        { ref: "self:history", about: "app" },
        { ref: "self:history", about: "this", text: "" },
        { note: "n2", ref: "practice" }
      )
      files.delete(`spoken-n1-${String(unread)}.json`)
      const { take, drop, left, skipped } = spokenOf(
        "reflections",
        listing,
        files
      )
      expect(take.map(({ note }) => note)).toEqual(["n2"])
      expect([drop, left, skipped.length]).toEqual([[], [], 1])
    }
  )

  it("lets none be filed once I said it is about what was on the screen", () => {
    const may = (about?: "this" | "app"): unknown =>
      read("reflections", { ref: "practice", about }).take[0]?.mayBeFiled
    expect([may(), may("app"), may("this")]).toEqual([true, true, false])
  })

  it("signs nothing it couldn't read, and says why", () => {
    const { listing, files } = folder(
      { note: "gone" },
      { note: "other", sha: "x" },
      { note: "text", raw: "no" },
      { note: "swapped", raw: JSON.stringify({ note: "n1" }) }
    )
    files.delete("spoken-gone-1.json")
    const spoken = spokenOf(
      "jobs",
      [...listing, { seq: 9, name: "../x.json", sha256: "", readBy: [] }],
      files
    )
    expect(spoken.take).toEqual([])
    expect(spoken.skipped.map(({ why }) => why)).toEqual([
      "it wasn't fetched",
      "its bytes aren't the ones listed",
      "That file isn’t JSON.",
      expect.stringContaining("Not a note said with Speak"),
      "it isn't named as a note",
    ])
  })
})

describe("what I asked to go on from now on", () => {
  const standing = [
    { note: "n1", says: "Nothing that asks for travel." },
    { note: "n2", says: "Smaller companies first." },
  ]
  it("is carried on from the digest before, less a note since dropped", () => {
    const digest = { ...sampleDigest(), spoken: { took: [], standing } }
    expect(standingAfter(digest, read("jobs", { note: "n3" }))).toEqual(
      standing
    )
    expect(
      standingAfter(digest, read("jobs", { note: "n1", about: "app" }))
    ).toEqual([standing[1]])
    expect(
      standingAfter({ ...sampleDigest(), spoken: undefined }, read("jobs"))
    ).toEqual([])
    expect(standingAfter(null, read("jobs"))).toEqual([])
  })

  it("is one line a note, as is what was done with each", () => {
    const twice = [...standing, { note: "n1", says: "Again." }]
    const found = digestFindings({
      ...sampleDigest(),
      spoken: { took: [], standing: twice },
    })
    expect(found).toEqual([
      { path: "spoken.standing.2.note", message: "n1 is listed twice" },
    ])
  })
})
