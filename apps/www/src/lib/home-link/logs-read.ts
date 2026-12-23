/**
 * The logs home lists by session and gives one at a time (HOME-STATE HS4,
 * #4050; paulgsc/server `routes::leetype_log`, `routes::rust_rounds`):
 * LeetType's sessions and the sittings of Rust Rounds' cards, from every
 * phone paired to the account. One `GET` per ask, through the link's `keep`
 * (LA8), sending nothing of the phone's but the session home listed. What
 * is asked, and when, is `./leetype-copy`'s and `./round-log-copy`'s.
 */
import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

const sessionPath = (session: string): string =>
  `/leetype/sessions/${encodeURIComponent(session)}/events`

const sittingPath = (id: string): string =>
  `/rust-round-log/sessions/${encodeURIComponent(id)}`

/** Asks home once for its list of LeetType's sessions; never rejects. */
export const askLeetypeSessions = (): Promise<Asked> =>
  asked(() => homeLink().keep((send) => send("GET", "/leetype/sessions")))

/** Asks home once for one LeetType session; never rejects. */
export const askLeetypeSession = (session: string): Promise<Asked> =>
  asked(() => homeLink().keep((send) => send("GET", sessionPath(session))))

/** Asks home once for its list of the cards' sittings; never rejects. */
export const askRoundSittings = (): Promise<Asked> =>
  asked(() =>
    homeLink().keep((send) => send("GET", "/rust-round-log/sessions"))
  )

/** Asks home once for one sitting; never rejects. */
export const askRoundSitting = (id: string): Promise<Asked> =>
  asked(() => homeLink().keep((send) => send("GET", sittingPath(id))))
