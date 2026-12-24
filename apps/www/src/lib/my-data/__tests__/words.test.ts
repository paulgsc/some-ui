/**
 * @vitest-environment node
 *
 * Everything My data says is in the person's terms (CLAUDE.md, "State in
 * the person's terms"): none of it names the machinery behind it.
 */
import { placeWhy } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { LET_GO_FEEDS } from "@/lib/feeds"
import { lengthOf } from "@/lib/format"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import { KINDS } from "@/lib/my-data/model"
import {
  CALL_DELETING,
  DELETABLE_NAMES,
  DELETING,
  figureLine,
  heardLine,
  homeLine,
  itemLine,
  itemName,
  itemWent,
  itemWhere,
  itemWhy,
  KEPT_FOR_GOOD,
  KEPT_WAY_WORDS,
  keptLine,
  keptNote,
  KIND_NAMES,
  kindLine,
  MY_DATA,
  onDay,
  receiptKind,
  receiptParts,
  RECEIPTS,
  receiptsLine,
  unreadLine,
  wentAtClose,
  WORD_SETS,
} from "@/lib/my-data/words"

import { PLACE } from "./places"

/** Every string in `value`, however deep. */
function strings(value: unknown): Array<string> {
  if (typeof value === "string") return [value]
  if (typeof value === "function") return []
  if (typeof value === "object" && value !== null)
    return Object.values(value).flatMap(strings)
  return []
}

const AT = "2026-10-20T09:00:00.000Z"

describe("My data's words", () => {
  it("name every kind of recording home keeps", () => {
    expect(Object.keys(KIND_NAMES).sort()).toEqual([...KINDS].sort())
  })

  it("name a game's recordings as the owner asked (2026-11-17)", () => {
    expect(KIND_NAMES.game).toBe("Recordings from a game")
  })

  it("never name the machinery", () => {
    const said = [
      ...strings(MY_DATA),
      ...strings(WORD_SETS),
      WORD_SETS.lead(50),
      WORD_SETS.kept(3, 50),
      WORD_SETS.added(AT),
      WORD_SETS.opened(AT),
      WORD_SETS.opened(null),
      WORD_SETS.sentences(1),
      ...strings(KIND_NAMES),
      ...Object.values(KEPT_FOR_GOOD),
      ...strings(KEPT_WAY_WORDS),
      ...strings(RECEIPTS.collection),
      keptLine({ count: 12, since: AT }),
      keptLine(undefined),
      ...(["older", "unreachable"] as const)
        .map((kind) => keptNote({ kind }))
        .filter((line): line is string => line !== null),
      ...(["reading", "unpaired", "unreachable", "older", "read"] as const)
        .flatMap((home) => [
          homeLine(home),
          homeLine(home, "what's on this phone"),
        ])
        .filter((line): line is string => line !== null),
      MY_DATA.kind.play(itemName(AT)),
      MY_DATA.kind.stop(itemName(AT)),
      MY_DATA.kind.fetching(itemName(AT)),
      MY_DATA.kind.newest(5, 8),
      MY_DATA.kind.tryAgainName(itemName(AT)),
      ...[unreadLine(["studio"]), unreadLine(["studio", "soundbite"])].filter(
        (line): line is string => line !== null
      ),
      kindLine(4, AT, true),
      figureLine(4, AT),
      MY_DATA.figure.week("14 Sep"),
      MY_DATA.figure.partly(5, 12),
      itemLine(AT, null),
      itemLine(AT, 42_000),
      itemWhere({ place: PLACE.home, aside: true, bytes: 2_048 }),
      itemWent(AT, false, false),
      itemWent(AT, true, true),
      RECEIPTS.closedLine(itemName(AT)),
      RECEIPTS.stayedLine(receiptParts(["note", "words"])),
      ...([PLACE.home, PLACE.phone] as const).flatMap((place) =>
        (
          [
            { kind: "silent" },
            { kind: "notYet" },
            { kind: "words", text: "a word", cut: false },
          ] as const
        ).map((heard) => heardLine({ heard, place, arrivedAt: null }) ?? "")
      ),
    ]
    expect(said.filter((text) => MACHINERY.test(text))).toEqual([])
  })

  it("say when a recording was made apart from how long it is (MD8, MDL1)", () => {
    expect(lengthOf(0)).toBe("1 s")
    expect(lengthOf(42_400)).toBe("42 s")
    expect(lengthOf(60_000)).toBe("1 min")
    expect(lengthOf(185_000)).toBe("3 min 5 s")
    expect(itemLine(AT, null)).toMatch(/^Recorded 20 Oct at \d\d:\d\d$/)
    expect(itemLine(AT, 42_000)).toMatch(
      /^Recorded 20 Oct at \d\d:\d\d · 42 s long$/
    )
  })

  it("say what home heard only of a recording home holds (MD8, MDL1)", () => {
    expect(
      heardLine({
        heard: { kind: "words", text: "hello there", cut: false },
        place: PLACE.home,
        arrivedAt: AT,
      })
    ).toBe("“hello there”")
    expect(
      heardLine({
        heard: { kind: "words", text: "hello there", cut: true },
        place: PLACE.home,
        arrivedAt: AT,
      })
    ).toBe("“hello there…”")
    expect(
      heardLine({ heard: { kind: "notYet" }, place: PLACE.home, arrivedAt: AT })
    ).toBe("Home hasn't heard it yet.")
    expect(
      heardLine({
        heard: { kind: "notYet" },
        place: PLACE.phone,
        arrivedAt: null,
      })
    ).toBeNull()
    expect(
      heardLine({
        heard: { kind: "notYet" },
        place: PLACE.going,
        arrivedAt: null,
      })
    ).toBeNull()
    expect(
      heardLine({ heard: { kind: "unsaid" }, place: PLACE.home, arrivedAt: AT })
    ).toBeNull()
  })

  it("never name the machinery when deleting, nor on a receipt (MD3)", () => {
    const said = [
      ...strings(DELETING),
      ...strings(DELETABLE_NAMES),
      ...strings(RECEIPTS),
      ...[1, 3].flatMap((n) => [
        ...KINDS.flatMap((of) => [
          DELETING.title(of, n),
          ...DELETING.stays(of, n),
        ]),
        ...DELETING.goes(n),
        DELETING.keep(n),
        DELETING.confirm(n),
        DELETING.gone(n),
        DELETING.kept(1, n),
        DELETING.notHeld(1, n),
        DELETING.unanswered(1, n),
        DELETING.unreachable(n),
        DELETING.deleteSelected(n),
      ]),
      DELETING.waitsOn("studio"),
      DELETING.waitsOn("soundbite"),
      DELETING.rowName(itemName(AT)),
      MY_DATA.collection.name(itemName(AT)),
      MY_DATA.collection.sending(1),
      MY_DATA.collection.sending(3),
      MY_DATA.collection.sent(1),
      MY_DATA.collection.sent(3),
      ...(["reading", "unpaired", "unreachable", "older", "read"] as const)
        .map(receiptsLine)
        .filter((line): line is string => line !== null),
      receiptParts(["recording", "words", "set-aside mark"]),
      receiptParts(["recording", "conveyor history"]),
      receiptParts(["verdict"]),
      receiptParts(["verdict", "reconciliation"]),
      receiptParts(["recording", "game bite"]),
      receiptParts(["mailbox copy", "drive copy", "a newer part"]),
      receiptParts([]),
      receiptKind("studio"),
      receiptKind("a newer kind"),
      RECEIPTS.line(receiptKind("studio"), itemName(AT)),
      RECEIPTS.deletedLine(itemName(AT)),
      RECEIPTS.wentLine(receiptParts(["recording"])),
    ]
    expect(said.filter((text) => MACHINERY.test(text))).toEqual([])
    // Home's fixed words never reach the screen as they are.
    expect(
      said.filter((text) =>
        /set-aside mark|mailbox copy|drive copy|conveyor history|verdict|reconciliation|game bite/.test(
          text
        )
      )
    ).toEqual([])
  })

  it("never name the machinery when letting a feed's episode go", () => {
    const said = [
      ...strings(CALL_DELETING),
      CALL_DELETING.episode("call", "2026-10-30"),
      CALL_DELETING.episode("playoff-delta", "2026-SF-08"),
      CALL_DELETING.episode("playoff-delta", "2026-SF-00"),
      CALL_DELETING.video("95 MB"),
      CALL_DELETING.rest("1.2 GB"),
      CALL_DELETING.goes.video("95 MB"),
      ...LET_GO_FEEDS.flatMap((feed) => [
        CALL_DELETING.goes.rest("1.2 GB", feed),
        CALL_DELETING.stays(feed),
        CALL_DELETING.episode(feed, "2026-W46"),
      ]),
      CALL_DELETING.gone(itemName(AT)),
    ]
    expect(said.filter((text) => MACHINERY.test(text))).toEqual([])
    // A key the feed can't read is named by the feed alone, never the key.
    expect(CALL_DELETING.episode("playoff-delta", "2026-10-30")).toBe(
      "Playoff Delta"
    )
  })

  it("say a delete takes any essay video that plays it, never its YouTube copy (rule (d))", () => {
    for (const n of [1, 3]) {
      const essay = DELETING.goes(n).find((line) => /essay video/.test(line))
      expect(essay).toMatch(/a cards essay's included/)
      expect(essay).toMatch(/won't make that essay again/)
      expect(essay).toMatch(
        /A copy you uploaded to YouTube is yours to take down/
      )
      const talk = DELETING.goes(n).find((line) => /conversation/.test(line))
      expect(talk).toMatch(/podcast and video on home/)
      expect(talk).toMatch(/won't make that version again/)
    }
  })

  it("say when a week's middle take's recording went, what stayed, and where it still plays (IW14)", () => {
    const at = "2026-11-23T08:00:00.000Z"
    const went = `Its recording went when its week closed, on ${onDay(at)}. What home heard in it stays.`
    expect(itemWent(at, false, false)).toBe(went)
    expect(itemWent(at, true, true)).toBe(
      `${went} You'd set it aside. It still plays from this phone.`
    )
  })

  it("tell a week's closing from the owner's delete on a receipt, and name what stayed (IW14)", () => {
    expect(wentAtClose({ stayed: ["note", "words"] })).toBe(true)
    expect(wentAtClose({ stayed: ["drive copy"] })).toBe(false)
    expect(wentAtClose({ stayed: [] })).toBe(false)
    expect(receiptParts(["note", "words"])).not.toMatch(/something else/i)
  })

  it("say what went and stayed as a sentence", () => {
    expect(receiptParts(["recording", "words"])).toBe(
      "The recording and home's words for it"
    )
    expect(receiptParts(["recording", "conveyor history"])).toBe(
      "The recording and each move it made along the conveyor"
    )
    // Home's verdict on a take outlives it (HEARD1, server#911).
    expect(receiptParts(["verdict"])).toBe("Whether home could make it out")
    // A game note's moment stays after its recording goes (server#912).
    expect(receiptParts(["recording", "game bite"])).toBe(
      "The recording and the game moment it was about"
    )
    // What the owner chose on Needs your attention outlives it too (HEARD3).
    expect(receiptParts(["verdict", "reconciliation"])).toBe(
      "Whether home could make it out and what you chose to do with it after home couldn't hear it well"
    )
    // The whole receipt home sends for a take heard, let go and moved.
    expect(
      receiptParts(["recording", "words", "set-aside mark", "conveyor history"])
    ).toBe(
      "The recording, home's words for it, its Let go mark and each move it made along the conveyor"
    )
    expect(receiptParts([])).toBe("Nothing else")
  })

  it("say where home's numbers are missing, and say nothing once they're in", () => {
    expect(homeLine("read")).toBeNull()
    expect(homeLine("unpaired")).toContain("isn't paired")
  })
})

describe("a receipt's kind (HEARD4)", () => {
  it("names every kind home can delete, and says Recording for one it doesn't know", () => {
    expect(receiptKind("reflection")).toBe("Spoken reflection")
    expect(receiptKind("a newer kind")).toBe("Recording")
  })

  it("says why a recording is where it is, under its place (#4348)", () => {
    expect(itemWhy({ place: PLACE.both, plays: "here" })).toBe(
      placeWhy(PLACE.both)
    )
    // One home gives no sound back for isn't said to be a reach away.
    expect(itemWhy({ place: PLACE.home, plays: "none" })).toBe(
      MY_DATA.kind.noPlay
    )
    expect(itemWhere({ place: PLACE.both, aside: true, bytes: 2_048 })).toBe(
      "On home and this phone · Set aside · 2.0 KB"
    )
  })
})
