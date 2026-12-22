/** The session files home holds, as the picker lists them (#1916). */
import type { HomeSessionFile } from "@leetype/lib/leetype/home-files"
import {
  HOME_FILE_KIND,
  notOnPhone,
  placeOf,
} from "@leetype/lib/leetype/home-files"
import type { Keep } from "@leetype/lib/leetype/home-files/keeps"
import { asking, ended, reportOf } from "@leetype/lib/leetype/home-files/keeps"
import { HOME_FILES_WORDS } from "@leetype/lib/leetype/home-files/words"
import { openingView, shownOf, toPage } from "@some-ui/shared"
import { describe, expect, it } from "vitest"

const file = (name: string, keptAt: string): HomeSessionFile => ({
  name,
  title: `Title of ${name}`,
  oneLine: "One line.",
  keptAt,
})

const FILES = [
  file("t10-01-late.json", "2026-12-03T00:00:00.000Z"),
  file("t2-10-tenth.json", "2026-12-02T00:00:00.000Z"),
  file("t2-09-ninth.json", "2026-12-04T00:00:00.000Z"),
]

describe("home's files the phone doesn't hold", () => {
  it("leaves out each one held by its name, whatever home's copy says", () => {
    const held = {
      name: "t2-10-tenth",
      title: "Another title",
      oneLine: "",
      pickedAt: "2026-11-01T00:00:00.000Z",
    }
    expect(notOnPhone(FILES, [held]).map((one) => one.name)).toEqual([
      "t10-01-late.json",
      "t2-09-ninth.json",
    ])
  })

  it("lists them thread by thread, each in its order, or newest first", () => {
    const names = (order: "inOrder" | "newest"): Array<string> =>
      shownOf(
        HOME_FILE_KIND,
        FILES,
        { ...openingView(HOME_FILE_KIND), order },
        new Set()
      ).rows.map((row) => row.id)
    expect(names(openingView(HOME_FILE_KIND).order)).toEqual([
      "t2-09-ninth.json",
      "t2-10-tenth.json",
      "t10-01-late.json",
    ])
    expect(names("newest")[0]).toBe("t2-09-ninth.json")
  })

  it("reads a file's thread and place from its name, or neither", () => {
    expect(placeOf(file("t10-01-late.json", ""))).toEqual({
      thread: 10,
      nth: 1,
    })
    expect(placeOf(file("a-spare-one.json", ""))).toBeNull()
  })
})

describe("what the list says", () => {
  it("names no machinery", () => {
    const { notListed, notRead } = HOME_FILES_WORDS
    const said = [
      ...Object.values(HOME_FILES_WORDS).filter(
        (entry) => typeof entry === "string"
      ),
      ...Object.values(notListed),
      ...Object.values(notRead).map((line) => line("Title")),
      HOME_FILES_WORDS.keptOne("Title"),
      HOME_FILES_WORDS.alreadyHere("Title"),
      HOME_FILES_WORDS.noRoom("Title"),
      ...[0, 1, 3].flatMap((n) => [
        HOME_FILES_WORDS.keeping(n),
        HOME_FILES_WORDS.kept(n),
        HOME_FILES_WORDS.moreLeft(n),
        HOME_FILES_WORDS.getting(Array.from({ length: n }, () => "Title")),
      ]),
    ]
    for (const line of said) {
      expect(line).not.toMatch(
        /\b(?:request|status|server|sync|fetch|download|json|file name|404|4\d\d|5\d\d|unlisted|mailbox)\b/i
      )
    }
  })
})

describe("what the keeps came to", () => {
  const FULL = {
    kind: "full",
    refusal: toPage("Full.", "phoneStorage"),
  } as const
  const FINDING = {
    code: "round-without-abstention",
    screen: "r1",
    message: "None.",
  } as const
  const kept = (
    name: string,
    already = false,
    findings: ReadonlyArray<typeof FINDING> = []
  ): NonNullable<Keep["end"]> => ({
    kind: "kept",
    name,
    title: name,
    already,
    findings,
  })
  const refused = (reason: string): NonNullable<Keep["end"]> => ({
    kind: "refused",
    reason,
  })
  const report = (
    ends: ReadonlyArray<Keep["end"]>,
    many = false
  ): ReturnType<typeof reportOf> =>
    reportOf(
      ends.map((end, i) => ({
        file: file(`t1-0${String(i + 1)}.json`, ""),
        many,
        end,
      }))
    )

  it("says nothing until the last of them ended", () => {
    expect(report([kept("A"), null])).toBeNull()
  })

  it("tells those kept from those here already, and why each left one isn't", () => {
    expect(
      report([kept("A"), kept("B"), kept("C", true), FULL, refused("Why.")])
    ).toMatchObject({
      kept: [
        "Kept 2 sessions on this phone. They play offline.",
        "C is already on this phone.",
      ],
      left: ["Title of t1-04.json wasn't kept: this phone is full.", "Why."],
      full: FULL.refusal,
    })
  })

  it("says why for the first few left, and counts the rest", () => {
    expect(
      report([
        ...["1", "2", "3", "4"].map((n) => refused(`Why ${n}.`)),
        { kind: "skipped" },
      ])?.left
    ).toEqual(["Why 1.", "Why 2.", "Why 3.", "2 more weren't kept."])
  })

  it("leaves how many were kept together to the list, but not what the lint found", () => {
    expect(report([kept("A")], true)).toBeNull()
    expect(report([kept("A", false, [FINDING]), kept("B")], true)).toEqual({
      kept: [],
      left: [],
      full: null,
      noted: [{ name: "A", title: "A", findings: [FINDING] }],
    })
  })

  it("counts a file asked for twice by its last keep, and starts afresh after a report", () => {
    const [a, b] = FILES
    if (a === undefined || b === undefined) throw new Error("no files")
    const first = asking([], [a, b], false)
    const [keepA] = first.added
    if (keepA === undefined) throw new Error("nothing added")
    const refusedOnce = ended(first.keeps, keepA, refused("Why."))
    const again = asking(refusedOnce, [a, b], false)
    expect(again.added.map((keep) => keep.file)).toEqual([a])
    expect(again.keeps).toHaveLength(2)
    const done = again.keeps.reduce(
      (keeps, keep) => ended(keeps, keep, kept(keep.file.name)),
      again.keeps
    )
    expect(reportOf(done)).toMatchObject({ left: [] })
    expect(asking(done, [a], false).keeps).toHaveLength(1)
  })
})
