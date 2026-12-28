/** A drain that carries read aloud's record alone, for the tests of KPT1. */
import type { KeyedStorage } from "@some-ui/core-utils"

import type { DrainPorts } from "@/lib/home-link/drain"
import type { koreanGoing } from "@/lib/home-link/going"
import type { joinKorean, koreanJoinDue } from "@/lib/home-link/korean-record"
import { NO_STUDIO } from "@/lib/home-link/studio-log"

/** One phone's own modules: what it has joined since it came to the front is theirs. */
type Korean = {
  readonly koreanGoing: typeof koreanGoing
  readonly koreanJoinDue: typeof koreanJoinDue
  readonly joinKorean: typeof joinKorean
}

export function koreanPorts(
  korean: Korean,
  pairing: string,
  storage: KeyedStorage,
  stands: () => boolean = () => true
): DrainPorts {
  const nothing = (): Promise<{ going: []; onPhone: () => boolean }> =>
    Promise.resolve({ going: [], onPhone: () => true })
  return {
    sendRemovals: () => Promise.resolve(),
    read: () => Promise.resolve({ local: [], kept: [], cached: [] }),
    logGoing: () => Promise.resolve([]),
    studioGoing: () => Promise.resolve(NO_STUDIO),
    reflectionsGoing: () => [],
    stands,
    letGoHeld: () => undefined,
    promptsGoing: () => [],
    letGoHeldPrompts: () => undefined,
    sessionNotesGoing: () => ({ going: [], onPhone: () => true }),
    letGoHeldSessionNotes: () => undefined,
    hunchesGoing: () => [],
    hunchesAnswered: () => undefined,
    notesGoing: nothing,
    holdNotes: () => undefined,
    lensGoing: nothing,
    koreanGoing: () => korean.koreanGoing(pairing, storage),
    ...(korean.koreanJoinDue(pairing)
      ? {
          joinKorean: (call, report, sent, still) =>
            korean.joinKorean(call, report, storage, sent, still),
        }
      : {}),
    pairing,
    storage,
  }
}
