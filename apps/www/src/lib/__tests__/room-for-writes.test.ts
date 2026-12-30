/**
 * @vitest-environment jsdom
 *
 * KR2 (`packages/core-utils/src/lib/storage.ts`, #4274): on a phone full but
 * for the copies of what home keeps, values written as plain text land, and
 * the copies go: those a call can reach. The rest (the resume's choices, the
 * scheduled nudge) write through the same function. The records kept through `writeKept` are core-utils' own
 * test's; that nothing writes another way is `kept-record/no-raw-write`'s.
 */
import { givesWay } from "@some-ui/core-utils"
import { toIntentError } from "@some-ui/intent-kit"
import { writeStoredPreference } from "@some-ui/styles/theme"
import { afterEach, expect, it, vi } from "vitest"

import { countFailure } from "@/lib/failure-log"
import { COPIES } from "@/lib/home-link/copy-keys"
import { HOME_ADDRESS_KEY, remember } from "@/lib/home-link/remembered"
import { notePairingScope } from "@/lib/home-link/sent"
import { reportOf } from "@/lib/phone-running/model"
import { createRunning } from "@/lib/phone-running/runtime"
import { recordNudgeShown } from "@/lib/study-nudge/nudge-record"

const ROOM = 1_000

/** The page's storage, with room for `ROOM` characters of values in all. */
function fillWithCopies(): void {
  // As the app's shell names them (`home-link/lanes`).
  givesWay(Object.values(COPIES).map(({ key }) => key))
  localStorage.setItem(COPIES.clock.key, "c".repeat(ROOM))
  const set = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    let held = value.length
    for (let n = 0; n < this.length; n += 1) {
      const other = this.key(n)
      if (other !== null && other !== key)
        held += this.getItem(other)?.length ?? 0
    }
    if (held > ROOM) throw new DOMException("full", "QuotaExceededError")
    set.call(this, key, value)
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

/** Tells home how this phone runs, and notes what home kept. */
const tellHome = (): Promise<void> =>
  createRunning({
    read: () =>
      Promise.resolve(
        reportOf({
          build: null,
          builtAt: null,
          waiting: {},
          refused: {},
          uncounted: [],
          room: { usedPercent: 100, notKept: [] },
          off: [],
          failures: {},
        })
      ),
    send: () => Promise.resolve({ kind: "answered", status: 204 }),
    pairing: () => "p1",
    version: () => null,
    storage: () => localStorage,
    now: () => 0,
  }).tell()

const WRITES: ReadonlyArray<[string, () => unknown]> = [
  [
    "home's address",
    (): boolean => remember(HOME_ADDRESS_KEY, "http://home.local"),
  ],
  ["the theme", (): boolean => writeStoredPreference("mochi")],
  [
    "the pairing's scope",
    (): void => notePairingScope(localStorage, "p1", "a#1"),
  ],
  [
    "when the nudge was shown",
    (): void => recordNudgeShown(new Date("2026-12-23T09:00:00.000Z")),
  ],
  [
    "how many failures it counted",
    (): void =>
      countFailure({
        port: "test",
        error: toIntentError(new Error("refused")),
      }),
  ],
  ["what home last kept of how it runs", tellHome],
]

it.each(WRITES)(
  "keeps %s on a phone full of home's copies",
  async (_name, write) => {
    fillWithCopies()
    expect(await write()).not.toBe(false)
    expect(localStorage).toHaveLength(1)
    expect(localStorage.getItem(COPIES.clock.key)).toBeNull()
  }
)
