import { checkEvent, PIPELINES } from "@some-ui/engagement"
import {
  offerOfSet,
  placesOfSet,
  readySetOffer,
  routineOffer,
  routineOffers,
  routinePlaces,
} from "@topik/lib/topik/core/lesson-engagement"
import type { LessonItem } from "@topik/lib/topik/core/lesson-feed"
import { describe, expect, it } from "vitest"

const AT = "2026-11-07T09:00:00.000Z"

const scene = (key: string): LessonItem => ({
  key,
  kind: "scene",
  name: key,
  level: 1,
  genre: undefined,
  premise: undefined,
  opened: false,
  sessions: [
    { practice: "read-aloud", id: `${key}-r`, size: "12 words", opened: false },
    { practice: "lens", id: `${key}-l`, size: "8 lines", opened: false },
  ],
})

const drama = (key: string): LessonItem => ({
  ...scene(key),
  kind: "drama",
  sessions: [],
})

describe("what the lesson list offers (ENG3)", () => {
  it("offers each shown scene's two sets apart, and a drama as itself", () => {
    const items = [scene("scene/a"), drama("drama/b")]
    expect(routineOffers(items).map((offer) => offer.key)).toEqual([
      "routine-read-aloud:scene/a",
      "routine-lens:scene/a",
      "routine-drama:drama/b",
    ])
  })

  it("takes a set as the list offers it, its card's once a card holds it", () => {
    const a = scene("scene/a")
    const listed = [...routineOffers([a]), readySetOffer("set-9")]
    expect(routineOffer(a, "lens")).toEqual(listed[1])
    expect(offerOfSet([a], "scene/a-l")).toEqual(listed[1])
    expect(offerOfSet([a], "set-9")).toEqual(listed[2])
    for (const { key: _key, ...stamp } of listed)
      expect(
        checkEvent({ ...stamp, kind: "offered", at: AT }, PIPELINES)
      ).toMatchObject({ ok: true })
  })
})

describe("CLP1: a set is read in the places of what it is offered as", () => {
  const items = [scene("scene/a")]

  it("reads a routine scene's read-aloud set, and a set ready for you, in their own", () => {
    expect(placesOfSet(items, "scene/a-r")).toEqual({
      pipeline: "topik",
      affordance: "routine-read-aloud",
      surface: "apk",
    })
    expect(routinePlaces("read-aloud")).toEqual(placesOfSet(items, "scene/a-r"))
    expect(routinePlaces(undefined)).toEqual(placesOfSet(items, "scene/a-r"))
    expect(placesOfSet(items, "picked")).toEqual({
      pipeline: "topik",
      affordance: "ready-set",
      surface: "apk",
    })
  })

  it("names the same affordance as the offer it is taken as", () => {
    for (const id of ["scene/a-r", "picked"]) {
      expect(placesOfSet(items, id)?.affordance).toBe(
        offerOfSet(items, id).affordance
      )
    }
  })

  it("gives the grammar lens none: its session runs no set machine", () => {
    expect(placesOfSet(items, "scene/a-l")).toBeNull()
    expect(routinePlaces("lens")).toBeNull()
  })
})
