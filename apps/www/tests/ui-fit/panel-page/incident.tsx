import type { JSX } from "react"
import type {
  HomeSessionFiles,
  SessionFileStore,
  SpokenTakes,
} from "@some-ui/leetype"
import { simulatedPattern } from "@some-ui/voice-capture/testing"

import { PANELS } from "@/lib/playable"

import { STRESS_SESSION } from "./incident-session"

const Leetype = PANELS.leetype.Component

const NAME = "t1-99-fit-stress"

/** The phone's session files: the stress session alone, already held. */
export const STRESS_FILES: SessionFileStore = {
  list: () =>
    Promise.resolve([
      {
        name: NAME,
        title: STRESS_SESSION.title,
        oneLine: STRESS_SESSION.oneLine,
        pickedAt: "2026-10-19T00:00:00.000Z",
      },
    ]),
  keep: () => Promise.resolve("already-held"),
  read: () => Promise.resolve(JSON.stringify(STRESS_SESSION)),
}

/** Home's session files, their words as long as a file's get; the second is gone by the time it is asked for. */
const HOME: HomeSessionFiles = {
  key: "fit",
  list: () =>
    Promise.resolve({
      kind: "read",
      value: [1, 2, 3].map((nth) => ({
        name: `t12-0${String(nth)}-fit.json`,
        title: `${STRESS_SESSION.title}, part ${String(nth)}`,
        oneLine: STRESS_SESSION.oneLine,
        keptAt: "2026-12-01T00:00:00.000Z",
      })),
    }),
  read: (name) =>
    Promise.resolve(
      name.includes("-02-")
        ? { kind: "gone" }
        : { kind: "read", value: JSON.stringify(STRESS_SESSION) }
    ),
}

const ROOM = { takes: [], noRoom: null, noNoteRoom: null }

/**
 * A microphone that is there and idle, so the record screen shows its
 * button: the take pattern over the simulated microphone, nothing kept.
 */
const takes: SpokenTakes = {
  pattern: simulatedPattern().pattern,
  getSnapshot: () => ROOM,
  subscribe: () => (): void => undefined,
  note: (): boolean => true,
}

/**
 * LeetType on the phone holding one session file, through the card and its
 * Play button; `../incident-fit.spec.ts` plays it. `surface` is forced so the
 * card shows at every size the sweep takes: on the phone held sideways (780
 * wide, past the 768 breakpoint) a real phone opens the typing surface
 * instead. The session screens are true to it, since LeetType keeps a session
 * open through the turn.
 */
export const IncidentFixture = (): JSX.Element => (
  <Leetype
    surface="rounds"
    sessionFiles={{ store: STRESS_FILES, home: HOME }}
    takes={takes}
  />
)
