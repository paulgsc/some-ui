/**
 * The logs a phone reads back from every phone paired to the account
 * (HOME-STATE, #4050). Home lists two by session and gives one at a time
 * (HS4; paulgsc/server `routes::leetype_log`, `routes::rust_rounds`):
 * LeetType's sessions and the sittings of Rust Rounds' cards. Two it gives
 * whole, to a paired phone alone (HS5; `routes::routine`,
 * `routes::study_notes`): the written reflections and what the phone noted
 * beside each soundbite. One it gives from where the last read left off: what
 * was noted around the study sessions. And one answer over a whole log: what was played in
 * all of the cards' sittings (HS8, #4277). One `GET` per ask, through the
 * link's `keep` (LA8), sending nothing of the phone's but the session home
 * listed. What is asked, and when, is `./leetype-copy`'s,
 * `./round-log-copy`'s, `./round-played-copy`'s, `./reflections-copy`'s,
 * `./session-notes-copy`'s and `./soundbite-notes`'s.
 */
import { recordPath } from "@/lib/quickfire/home"

import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

/** Asked as a screen opens, not by the person: held while home is away (AW1). */
const ON_ITS_OWN = { onItsOwn: true } as const

const sessionPath = (session: string): string =>
  `/leetype/sessions/${encodeURIComponent(session)}/events`

const sittingPath = (id: string): string =>
  `/rust-round-log/sessions/${encodeURIComponent(id)}`

/** Asks home once for its list of LeetType's sessions; never rejects. */
export const askLeetypeSessions = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/leetype/sessions"), ON_ITS_OWN)
  )

/** Asks home once for one LeetType session; never rejects. */
export const askLeetypeSession = (session: string): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", sessionPath(session)), ON_ITS_OWN)
  )

/** Asks home once for its list of the cards' sittings; never rejects. */
export const askRoundSittings = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep(
      (send) => send("GET", "/rust-round-log/sessions"),
      ON_ITS_OWN
    )
  )

/** Asks home once for what was played over every sitting; never rejects. */
export const askRoundPlayed = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/rust-round-log/played"), ON_ITS_OWN)
  )

/** Asks home once for one sitting; never rejects. */
export const askRoundSitting = (id: string): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", sittingPath(id)), ON_ITS_OWN)
  )

/** Asks home once for a Quickfire set's record; never rejects. */
export const askQuickfireRecord = (set: string): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", recordPath(set)), ON_ITS_OWN)
  )

/** Asks home once for the written reflections it keeps, newest first; never rejects. */
export const askReflections = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/routine/reflections"), ON_ITS_OWN)
  )

/**
 * Asks home once for the notes of `kind` around the study sessions
 * (`routes::session_notes`) written after `after`; never rejects.
 */
export const askSessionNotes = (
  kind: "stop" | "answers" | "paths",
  after: number
): Promise<Asked> =>
  asked(() =>
    homeLink().keep(
      (send) => send("GET", `/session-notes/${kind}?after=${String(after)}`),
      ON_ITS_OWN
    )
  )

/** Asks home once for what the phones noted beside each soundbite; never rejects. */
export const askSoundbiteNotes = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/study-notes/soundbite"), ON_ITS_OWN)
  )
