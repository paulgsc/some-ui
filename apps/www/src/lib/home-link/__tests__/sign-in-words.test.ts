/**
 * SIGNIN1's words: each look of the sign-in mark says where the phone is
 * signed in and since when, in the person's terms, never the machinery.
 */
import { describe, expect, it } from "vitest"

import type {
  HomeLinkEvent,
  HomeLinkState,
  PairFailure,
} from "@/lib/home-link/model"
import { INITIAL, step } from "@/lib/home-link/model"
import {
  PAIR_FORM,
  pairFailureLine,
  SIGN_IN,
  SIGN_OUT,
  signInView,
  UNPAIRED_NOTES,
  WELCOME,
} from "@/lib/home-link/sign-in-words"

import type { Seen } from "@/lib/home-link/first-run"
import { MACHINERY } from "./machinery"

const BASE = "https://home.example/api/v1"
const WHEN = {
  day: (): string => "17 Nov 2026",
  moment: (): string => "17 Nov, 9:30",
}

const run = (...events: ReadonlyArray<HomeLinkEvent>): HomeLinkState =>
  events.reduce(step, INITIAL)
const READ = (
  since: number | null,
  name: string | null = null
): HomeLinkEvent => ({
  type: "read",
  found: { base: BASE, id: "p1", since, name },
})

const LOOKS: Record<string, HomeLinkState> = {
  reading: INITIAL,
  out: run({ type: "read", found: null }),
  outLost: run({ type: "read", found: "lost" }),
  in: run(READ(1), { type: "heard", id: "p1", known: true, at: 2 }),
  inBefore: run(READ(null)),
  away: run(READ(1), { type: "unanswered", now: 3 }),
  lost: run(READ(1), { type: "heard", id: "p1", known: false, at: 4 }),
}

describe("the sign-in mark's words", () => {
  it("say signed in at home's host, and since the day it paired", () => {
    expect(signInView(LOOKS.in, WHEN)).toMatchObject({
      signedIn: "in",
      line: "Signed in to home at home.example, since 17 Nov 2026.",
    })
    // A pairing kept before the day was kept says no day.
    expect(signInView(LOOKS.inBefore, WHEN).line).toBe(
      "Signed in to home at home.example."
    )
    // A phone named as it paired says the name it paired with (SIGNIN7, C478).
    const named = run(READ(1, "Kitchen"), {
      type: "heard",
      id: "p1",
      known: true,
      at: 2,
    })
    expect(signInView(named, WHEN).line).toBe(
      "Signed in to home at home.example, paired as Kitchen, since 17 Nov 2026."
    )
  })

  it("say what stays on the phone when not signed in, or no longer", () => {
    const out = signInView(LOOKS.out, WHEN)
    expect(out).toMatchObject({ signedIn: "out", action: SIGN_IN.pair })
    expect(out.notes).toContain("What you do stays on this phone.")
    expect(signInView(LOOKS.outLost, WHEN).notes).toContain(UNPAIRED_NOTES.lost)
    const lost = signInView(LOOKS.lost, WHEN)
    expect(lost).toMatchObject({
      signedIn: "lost",
      line: "Home didn't know this phone when the phone last asked, on 17 Nov, 9:30.",
      action: SIGN_IN.pairAgain,
    })
  })

  it("say after a restore, which leaves no note, that the lessons missing here come back", () => {
    const lessons = /Any Korean lesson missing from your shelf shows again/
    const says = (state: HomeLinkState, seen?: Seen): number =>
      signInView(state, WHEN, seen).notes.filter((note) => lessons.test(note))
        .length
    for (const seen of ["paired", "restored", "unpaired"] as const)
      expect(says(LOOKS.out, seen), seen).toBe(1)
    // A phone never paired has none, and a note that says so says it once.
    for (const seen of ["", "welcome"] as const)
      expect(says(LOOKS.out, seen), seen).toBe(0)
    expect(says(LOOKS.outLost, "paired")).toBe(1)
    expect(says(run({ type: "read", found: "cant-pair" }), "paired")).toBe(1)
    // The welcome a restore opens on, and the line under its "Not now".
    expect(WELCOME.restored).toMatch(lessons)
    expect(WELCOME.notNowNote).toMatch(/^Everything stays on this phone/)
  })

  it("say home isn't answering, and still signed in, while away", () => {
    expect(signInView(LOOKS.away, WHEN)).toMatchObject({
      signedIn: "away",
      line: "Signed in to home at home.example, since 17 Nov 2026.",
    })
  })

  it("never name the machinery", () => {
    for (const state of Object.values(LOOKS)) {
      const view = signInView(state, WHEN)
      for (const words of [view.label, view.line, view.action, ...view.notes]) {
        expect(words).not.toMatch(MACHINERY)
      }
    }
    for (const words of [
      ...Object.values(SIGN_IN),
      ...Object.values(UNPAIRED_NOTES),
    ]) {
      expect(words).not.toMatch(MACHINERY)
    }
  })

  it("say a build that can't keep a pairing as no retry, with what to do instead (#3972)", () => {
    const cantKeep = pairFailureLine("cant-keep", "home.example")
    expect(cantKeep).not.toBe(pairFailureLine("not-kept", "home.example"))
    expect(UNPAIRED_NOTES["cant-pair"]).toBe(cantKeep)
    expect(cantKeep).not.toMatch(/try again|get a new code/i)
    expect(cantKeep).toMatch(/install/i)
    const cantPair = signInView(
      step(INITIAL, { type: "read", found: "cant-pair" })
    )
    expect(cantPair.notes).toContain(cantKeep)
    expect(cantPair.action).toBe(SIGN_IN.settings)
    // Each sentence once: the note doesn't repeat the sheet's own lines.
    const sentences = cantPair.notes.flatMap((note) => note.split(/(?<=\.) /))
    expect(new Set(sentences).size).toBe(sentences.length)
  })

  it("say pairing's failures, the form and the welcome in the person's terms", () => {
    const failures: ReadonlyArray<PairFailure> = [
      "unreachable",
      "untrusted",
      "bad-code",
      "too-many",
      "busy",
      "not-set-up",
      "not-home",
      "not-kept",
      "cant-keep",
      "other",
    ]
    const words = [
      ...failures.map((failure) => pairFailureLine(failure, "home.example")),
      ...Object.values(PAIR_FORM).map((word) =>
        typeof word === "function" ? word("home.example") : word
      ),
      WELCOME.title,
      WELCOME.lead,
      WELCOME.restored,
      WELCOME.notNow,
      WELCOME.notNowNote,
      ...WELCOME.steps,
    ]
    for (const word of words) {
      expect(word.replace(/home\.example/g, "home")).not.toMatch(MACHINERY)
    }
  })

  it("say signing out and pairing again by what each place keeps (SIGNIN3)", () => {
    const words = [
      SIGN_OUT.button,
      SIGN_OUT.ask("home.example"),
      ...SIGN_OUT.keeps,
      SIGN_OUT.yes,
      SIGN_OUT.signingOut,
      SIGN_OUT.stay,
      SIGN_OUT.notForgotten,
      SIGN_OUT.pairAgain,
      SIGN_OUT.pairAgainLead,
    ]
    for (const word of words) {
      expect(word.replace(/home\.example/g, "home")).not.toMatch(MACHINERY)
      // Neither deletes anything, so neither says it does.
      expect(word).not.toMatch(/\bdelet|\berase|\bremov|\bwipe/i)
    }
    expect(SIGN_OUT.keeps.join(" ")).toMatch(
      /this phone keeps what you made on it/i
    )
    expect(SIGN_OUT.keeps.join(" ")).toMatch(/home keeps everything/i)
  })
})
