/** @vitest-environment node */
import type { Sorted } from "@soundbites/lib/library/compartments"
import {
  aboutBoth,
  aboutOfRef,
  compartmentCounts,
  holdsWords,
  kindsAsked,
  topicOf,
} from "@soundbites/lib/library/compartments"
import type { TakeTopic } from "@soundbites/lib/library/kinds"
import { LIBRARY_WORDS } from "@soundbites/lib/library/words"
import { describe, expect, it } from "vitest"

const TAKES: ReadonlyArray<Sorted> = [
  { kind: "note", place: "home", station: "Cooking" },
  { kind: "note", place: "home", station: "Canned" },
  { kind: "note", place: "phone", station: null },
  { kind: "scene", place: "home", station: "Cooking" },
  { kind: "idea", place: "home", station: null },
  { kind: "here", place: "phone", station: null },
  { kind: "here", place: "home", station: "In the oven" },
]

describe("what a take's ref alone says it was for (TAKES2)", () => {
  it("reads each kind the phone sends home", () => {
    expect(aboutOfRef("idea:i1:what")).toEqual({
      kind: "idea",
      idea: null,
      question: "What's the video?",
    })
    // A question asked back is the idea's own: its ref can't say it.
    expect(aboutOfRef("idea:i1:ask-1")).toMatchObject({ question: null })
    expect(aboutOfRef("ask:some-ui-2876")).toEqual({
      kind: "ask",
      ask: null,
      number: 2876,
    })
    expect(aboutOfRef("week-8:intro:1").kind).toBe("scene")
    // A spoken card's part, by its card and part (#3339).
    expect(aboutOfRef("spoken:scabc12.2")).toEqual({
      kind: "spoken",
      card: "scabc12",
      title: null,
      part: 2,
    })
    // A take recorded on Takes, and a note's spoken part, go home alike.
    expect(aboutOfRef("take:abc").kind).toBe("here")
    expect(aboutOfRef("something else").kind).toBe("here")
  })
})

describe("what the build knows over what the ref says (TAKES2)", () => {
  it("fills each field the build knows, and keeps the ref's where it doesn't", () => {
    expect(
      aboutBoth(aboutOfRef("idea:i1:what"), {
        kind: "idea",
        idea: "Typing rounds",
        question: null,
      })
    ).toEqual({
      kind: "idea",
      idea: "Typing rounds",
      question: "What's the video?",
    })
    expect(aboutBoth(aboutOfRef("take:n1"), null)).toEqual({ kind: "here" })
    expect(
      aboutBoth(aboutOfRef("spoken:scabc12.0"), {
        kind: "spoken",
        card: "scabc12",
        title: "How I built Rust Rounds",
        part: 0,
      })
    ).toEqual({
      kind: "spoken",
      card: "scabc12",
      title: "How I built Rust Rounds",
      part: 0,
    })
  })

  it("groups a spoken card's takes by their card, named by its title or by what it is (#3339)", () => {
    const of = (card: string, title: string | null): TakeTopic | null =>
      topicOf({ kind: "spoken", card, title, part: 0 })
    expect(of("sca", "Intro")).toEqual({ key: "spoken:sca", label: "Intro" })
    expect(of("sca", null)?.key).toBe(of("sca", "Intro")?.key)
    expect(of("scb", null)).toEqual({
      key: "spoken:scb",
      label: LIBRARY_WORDS.aSpokenCard,
    })
  })

  it("takes the build's kind where the ref can't tell it: a note's take", () => {
    const note = {
      kind: "note",
      feed: "The weekly call",
      episode: "Week of Nov 6",
      atMs: 0,
      picks: [],
    } as const
    expect(aboutBoth(aboutOfRef("take:n1"), note)).toBe(note)
  })
})

describe("the compartments (TAKES3)", () => {
  it("counts each compartment, and all of them", () => {
    expect(compartmentCounts(TAKES)).toEqual({
      note: 3,
      scene: 1,
      idea: 1,
      ask: 0,
      spoken: 0,
      here: 2,
      bite: 0,
      round: 0,
      interview: 0,
      reflection: 0,
      jobs: 0,
      drama: 0,
      soundbite: 0,
      lens: 0,
      hunch: 0,
      quickfire: 0,
      day: 0,
      answer: 0,
      leetype: 0,
      other: 0,
      all: 7,
    })
  })
})

describe("one home for every take: its topic and its search", () => {
  const GAME = { key: "401772", label: "49ers vs Rams" }

  it("finds a take by every word asked, in what home heard or what it is about", () => {
    expect(holdsWords(["49ers vs Rams", "Fourth down"], "rams fourth")).toBe(
      true
    )
    expect(holdsWords(["49ers vs Rams"], "rams punt")).toBe(false)
    expect(holdsWords([], "  ")).toBe(true)
  })

  it("names what each of Studio's kinds is about, for its chip", () => {
    expect(topicOf({ kind: "scene", video: "Week 8", scene: 1 })).toEqual({
      key: "Week 8",
      label: "Week 8",
    })
    expect(topicOf({ kind: "here" })).toBeNull()
    expect(topicOf({ kind: "bite", topic: GAME, parts: [] })).toBe(GAME)
  })
})

describe("what home is asked for, by compartment", () => {
  it("asks for Studio's kinds as one, each other kind as its own, and every kind in All", () => {
    expect(kindsAsked("note", null)).toEqual(["studio"])
    expect(kindsAsked("bite", null)).toEqual(["game"])
    expect(kindsAsked("interview", null)).toEqual(["interview"])
    expect(kindsAsked("round", null)).toEqual(["rust-round"])
    expect(kindsAsked("all", null)).toBeNull()
    expect(kindsAsked("all", "drama")).toEqual(["scene"])
    expect(kindsAsked("other", null)).toBeNull()
  })
})
