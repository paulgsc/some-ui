/**
 * The logs a phone reads back from every phone paired to the account
 * (HOME-STATE, #4050). Home lists two by session and gives one at a time
 * (HS4; paulgsc/server `routes::leetype_log`, `routes::rust_rounds`):
 * LeetType's sessions and the sittings of Rust Rounds' cards. Two it gives
 * whole, to a paired phone alone (HS5; `routes::routine`,
 * `routes::study_notes`): the written reflections and what the phone noted
 * beside each soundbite. One `GET` per ask, through the link's `keep`
 * (LA8), sending nothing of the phone's but the session home listed. What
 * is asked, and when, is `./leetype-copy`'s, `./round-log-copy`'s,
 * `./reflections-copy`'s and `./soundbite-notes`'s. And what home says was
 * played over all of the cards' sittings, for `./round-played-copy`.
 */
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

/** Asks home once for the written reflections it keeps, newest first; never rejects. */
export const askReflections = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/routine/reflections"), ON_ITS_OWN)
  )

/** Asks home once for what the phones noted beside each soundbite; never rejects. */
export const askSoundbiteNotes = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/study-notes/soundbite"), ON_ITS_OWN)
  )
