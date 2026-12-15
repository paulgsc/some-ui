import { describe, expect, it } from "vitest"

import type { Card, DeckAnswer } from "@/lib/clock/deck"
import type { CardEvent, CardState } from "@/lib/clock/deck-card"
import { cardStart, cardStep } from "@/lib/clock/deck-card"
import { SEED_TREE } from "@/lib/clock/modes"

import { at, said } from "./world"

const D = 30

const unsaid: Card = {
  kind: "unsaid",
  from: at(D, 14),
  until: at(D, 15, 30),
  guess: "home/wind-down",
}

const stuck: Card = {
  kind: "stuck",
  from: at(D, 17, 30),
  until: at(D, 21, 30),
  checkIn: said({
    from: at(D, 17, 30),
    kind: "drive",
    via: "dial",
    mode: "car",
  }),
  task: "car",
  endGuess: at(D, 18),
}

/** Runs `events` from the card's start: the last state and the answer, if one came. */
function run(
  card: Card,
  events: ReadonlyArray<CardEvent>
): { state: CardState; answer: DeckAnswer | null } {
  let state = cardStart(card)
  let answer: DeckAnswer | null = null
  for (const e of events) {
    const next = cardStep(card, state, e, SEED_TREE)
    state = next.state
    answer ??= next.answer
  }
  return { state, answer }
}

describe("CLD6: an unsaid card is answered on the ring, Clock's guess first", () => {
  it("opens on the guess, so one tap on the middle takes it over the gap", () => {
    expect(cardStart(unsaid)).toMatchObject({
      at: "ring",
      marked: "home/wind-down",
    })
    expect(run(unsaid, [{ type: "hub" }]).answer).toEqual({
      case: "task",
      task: "home/wind-down",
      from: unsaid.from,
      until: unsaid.until,
    })
  })

  it("goes up and into another ring before choosing", () => {
    const { answer } = run(unsaid, [
      { type: "up" },
      { type: "up" },
      { type: "turn", mode: "work" },
      { type: "hub" },
      { type: "hub" },
    ])
    expect(answer).toMatchObject({ case: "task", task: "work/working" })
  })

  it("keeps Don't remember over the whole gap", () => {
    expect(run(unsaid, [{ type: "forgot" }]).answer).toEqual({
      case: "unrecalled",
      from: unsaid.from,
      until: unsaid.until,
    })
  })
})

describe("CLD7: a stuck card asks when it really ended, then what came after", () => {
  it("turns to the end, then the ring takes what followed from there to the cap", () => {
    const { answer } = run(stuck, [
      { type: "drag", minutes: 40 },
      { type: "settle" },
      { type: "hub" },
      { type: "turn", mode: "home" },
      { type: "hub" },
      { type: "turn", mode: "home/eat" },
      { type: "hub" },
    ])
    expect(answer).toEqual({
      case: "task",
      task: "home/eat",
      from: at(D, 18, 45),
      until: stuck.until,
    })
  })

  it("keeps the hand inside the stretch, and at the cap's end says it really ran that long", () => {
    const back = run(stuck, [
      { type: "drag", minutes: -600 },
      { type: "settle" },
    ])
    expect(back.state).toEqual({ at: "end", hand: at(D, 17, 35) })
    const really = run(stuck, [{ type: "drag", minutes: 900 }, { type: "hub" }])
    expect(really.answer).toEqual({
      case: "task",
      task: "car",
      from: stuck.from,
      until: stuck.until,
    })
  })

  it("says a check-in said before the dial really ran that long, as its own kind", () => {
    const sleep = said({ from: at(D, 23), kind: "sleep" })
    const old: Card = {
      kind: "stuck",
      from: sleep.from,
      until: sleep.from + 480,
      checkIn: sleep,
      task: null,
      endGuess: sleep.from + 60,
    }
    const { answer } = run(old, [
      { type: "drag", minutes: 900 },
      { type: "hub" },
    ])
    expect(answer).toEqual({
      case: "really",
      checkIn: sleep,
      from: old.from,
      until: old.until,
    })
  })

  it("keeps Don't remember from where the hand is to the cap's end", () => {
    expect(run(stuck, [{ type: "forgot" }]).answer).toEqual({
      case: "unrecalled",
      from: at(D, 18),
      until: stuck.until,
    })
  })
})

describe("CLD10: an unended card asks when they left, from the last known minute (C2243)", () => {
  const unended: Card = {
    kind: "unended",
    place: "car",
    task: "car",
    from: at(D, 17, 40),
    known: at(D, 18, 10),
    until: at(D, 21, 40),
    endGuess: at(D, 18, 15),
  }

  it("opens on the time face just past the last known, and says the car from there to the hand", () => {
    expect(cardStart(unended)).toEqual({ at: "end", hand: unended.endGuess })
    expect(
      run(unended, [
        { type: "drag", minutes: 45 },
        { type: "settle" },
        { type: "hub" },
      ]).answer
    ).toEqual({
      case: "task",
      task: "car",
      from: unended.known,
      until: at(D, 19),
    })
  })

  it("never turns the hand to before the last known minute, nor past its end", () => {
    expect(run(unended, [{ type: "drag", minutes: -600 }]).state).toEqual({
      at: "end",
      hand: unended.known + 5,
    })
    expect(run(unended, [{ type: "drag", minutes: 6000 }]).state).toEqual({
      at: "end",
      hand: unended.until,
    })
  })

  it("Don't remember keeps only what follows the last known as forgotten", () => {
    expect(run(unended, [{ type: "forgot" }]).answer).toEqual({
      case: "unrecalled",
      from: unended.known,
      until: unended.until,
    })
  })
})
