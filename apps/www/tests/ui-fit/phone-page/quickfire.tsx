/**
 * Quickfire's screens (QF2, #4471), for `../quickfire-fit.spec.ts`: the
 * week's sets and a card of each, on the simulated microphone.
 */
import type { JSX } from "react"
import { useState } from "react"
import { inMemoryStorage } from "@some-ui/core-utils"
import { microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone } from "@some-ui/voice-capture/testing"

import {
  NO_HOME,
  NOW,
  REACT,
  TYPESCRIPT,
} from "@/lib/quickfire/__tests__/fixture"
import { withReasons } from "@/lib/quickfire/reasons"
import { createQuickfire } from "@/lib/quickfire/runtime"
import { quickfireStore } from "@/lib/quickfire/store"
import { patternPort } from "@/lib/takes-desk"
import { testDesk } from "@/lib/takes-desk/__tests__/desk"
import { QuickfireScreen } from "@/components/quickfire"

const Quickfire = (): JSX.Element => {
  const [{ quickfire, takes }] = useState(() => {
    const store = quickfireStore(inMemoryStorage())
    store.hold(TYPESCRIPT)
    store.hold(REACT)
    // A round answered, and the one after it still to answer.
    store.hold({ ...REACT, id: `${REACT.id}-2` })
    for (const { id } of REACT.cards)
      store.pick({
        set: REACT.id,
        card: id,
        choice: "A",
        at: new Date(NOW).toISOString(),
      })
    // Two seconds on each look, so a reason stopped at once is long enough to keep.
    let spoken = NOW
    const desk = testDesk(
      simulatedMicrophone({ now: () => (spoken += 2_000) }),
      microphoneOwner(),
      { max: 60, maxMs: 60_000 }
    )
    return {
      // A clipboard that refuses, so the copy's text is on the screen.
      quickfire: createQuickfire({
        ...NO_HOME,
        // As long as a minute's reason runs, once the spec says it is heard.
        hear: () =>
          new Promise((resolve) => {
            addEventListener("fit:heard", () =>
              resolve({
                kind: "heard",
                text: "It starts each one and never waits. ".repeat(20),
              })
            )
          }),
        came: () =>
          new Promise((resolve) => {
            addEventListener("fit:came", () =>
              resolve({
                kind: "listed",
                came: {
                  at: new Date(NOW).toISOString(),
                  outcome: "refused",
                  about: "how a sourdough starter keeps",
                  why: "Readings are on the four subjects the cards ask about. ".repeat(
                    6
                  ),
                },
              })
            )
          }),
        store,
        write: () => Promise.reject(new Error("refused")),
        now: () => NOW,
      }),
      takes: withReasons(
        patternPort({ phone: () => desk.phone }),
        store,
        () => NOW
      ),
    }
  })
  const [open, setOpen] = useState<string | null>(null)
  return (
    <QuickfireScreen
      quickfire={quickfire}
      takes={takes}
      open={open}
      onOpen={setOpen}
    />
  )
}

export const QUICKFIRE_FIXTURES = {
  quickfire: Quickfire,
} satisfies Record<string, () => JSX.Element>
