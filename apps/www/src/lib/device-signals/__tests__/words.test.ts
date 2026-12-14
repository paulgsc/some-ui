/**
 * The phone's signal words never name the machinery behind them (CLAUDE.md,
 * "State in the person's terms").
 */
import { describe, expect, it } from "vitest"

import { DEVICE_SIGNALS_WORDS } from "@/lib/device-signals/words"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"

/** Android's own words a person never needs. */
const ANDROID_MACHINERY = /\b(alarmmanager|broadcast|plugin|package|intent)\b/i

describe("the phone's signal words", () => {
  it("never name the machinery", () => {
    for (const words of strings(DEVICE_SIGNALS_WORDS)) {
      expect(words).not.toMatch(MACHINERY)
      expect(words).not.toMatch(ANDROID_MACHINERY)
    }
  })
})
