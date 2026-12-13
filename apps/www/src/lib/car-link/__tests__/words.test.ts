/**
 * The car's Bluetooth words say what is kept where, never the machinery
 * behind it (#3907; CLAUDE.md, "State in the person's terms").
 */
import { describe, expect, it } from "vitest"

import { CAR_LINK_WORDS } from "@/lib/car-link/words"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"

/** Bluetooth's own words a person never needs. */
const RADIO_MACHINERY =
  /\b(acl|bonded|a2dp|mac|address|permission|broadcast)\b/i

describe("the car's Bluetooth words", () => {
  it("never name the machinery", () => {
    const all = [...strings(CAR_LINK_WORDS), CAR_LINK_WORDS.chosen("Car radio")]
    for (const words of all) {
      expect(words).not.toMatch(MACHINERY)
      expect(words).not.toMatch(RADIO_MACHINERY)
    }
  })
})
