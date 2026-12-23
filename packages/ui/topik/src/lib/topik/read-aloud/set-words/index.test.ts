import { MACHINERY } from "@topik/lib/topik/read-aloud/__tests__/machinery"
import type { SetsAdded } from "@topik/lib/topik/read-aloud/set-words"
import { SET_WORDS } from "@topik/lib/topik/read-aloud/set-words"
import { describe, expect, it } from "vitest"

const ADDED: SetsAdded = {
  titles: ["Plans"],
  unread: 0,
  room: [],
  setAside: [],
  pacesGone: 0,
}

describe("SET_WORDS", () => {
  it("says only what was added when nothing left and no pace went", () => {
    expect(SET_WORDS.added(ADDED)).toBe('Added "Plans".')
    expect(SET_WORDS.added({ ...ADDED, titles: ["A", "B"], unread: 2 })).toBe(
      'Added "A" and "B". 2 lines couldn\'t be read.'
    )
  })

  it("names one set that left to make room, and what stays", () => {
    expect(SET_WORDS.added({ ...ADDED, room: ["Cafe"] })).toBe(
      'Added "Plans". To make room, "Cafe" left this phone. Home has a copy of it, and your counts and the pace of its words stay on this phone.'
    )
  })

  it("counts several that left, archived ones apart, and says each", () => {
    expect(
      SET_WORDS.added({ ...ADDED, room: ["A", "B"], setAside: ["C"] })
    ).toBe(
      'Added "Plans". To make room, 2 older word sets left this phone. "C", which you\'d archived, left this phone. Home has a copy of each, and your counts and the pace of their words stay on this phone.'
    )
    expect(SET_WORDS.added({ ...ADDED, setAside: ["C", "D"] })).toBe(
      'Added "Plans". 2 word sets you\'d archived left this phone. Home has a copy of each, and your counts and the pace of their words stay on this phone.'
    )
  })

  it("says a pace went only when one did, and how many", () => {
    expect(SET_WORDS.added({ ...ADDED, pacesGone: 0 })).not.toContain("pace")
    expect(SET_WORDS.added({ ...ADDED, pacesGone: 1 })).toContain(
      "The set you picked again dropped or changed one word you'd read, so its pace is gone."
    )
    expect(SET_WORDS.added({ ...ADDED, pacesGone: 3 })).toContain(
      "The set you picked again dropped or changed 3 words you'd read, so their pace is gone."
    )
  })

  it("never reaches for the machinery's terms", () => {
    const words = [
      SET_WORDS.added({
        titles: ["A", "B"],
        unread: 2,
        room: ["C", "D"],
        setAside: ["E", "F"],
        pacesGone: 2,
      }),
      SET_WORDS.added({ ...ADDED, room: ["C"], pacesGone: 1 }),
      SET_WORDS.noRoom.untilHome(50),
      SET_WORDS.noRoom.checking(50),
      SET_WORDS.notKept,
      SET_WORDS.keptOnHome,
      SET_WORDS.keptOnHomeDetail,
      SET_WORDS.onThisPhone,
      SET_WORDS.onPhone(12, 50),
      SET_WORDS.away,
    ]
    for (const said of words) expect(said.match(MACHINERY)).toBeNull()
  })
})
