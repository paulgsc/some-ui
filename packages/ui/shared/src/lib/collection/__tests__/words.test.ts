/** A collection's own words, in the person's terms. */
import { describe, expect, it } from "vitest"

import { COLLECTION_WORDS } from "../words"

const MACHINERY =
  /\b(grant|scope|sync\w*|server|request|response|status|error|api|http\w*|token|queue|retry|null|undefined|row|table|column|state|id)\b/i

const W = COLLECTION_WORDS

const said = (): Array<string> => [
  W.all,
  W.orders,
  W.filters,
  W.select,
  W.done,
  W.selectAll,
  W.selectAllShown,
  W.selectNone,
  W.selected(0),
  W.selected(3),
  W.selectName("the take of 3 May"),
  W.noneMatch,
  W.noneUnder,
  W.groups,
  W.search,
  W.newest,
  W.more,
  W.moreReading,
  W.moreAway,
  W.changed,
  W.readAgain,
  W.failed("Send again"),
  W.letGo,
  W.stop,
  W.stopping,
  W.stopped(null, 1),
  W.stopped("2 kept.", 3),
]

describe("COLLECTION_WORDS", () => {
  it("never says the machinery", () => {
    for (const line of said()) expect(line).not.toMatch(MACHINERY)
  })

  it("says how many are selected", () => {
    expect(COLLECTION_WORDS.selected(0)).toBe("None selected")
    expect(COLLECTION_WORDS.selected(3)).toBe("3 selected")
  })
})
