/**
 * The study sessions home keeps for the account (paulgsc/server
 * `handlers::db::session`, `GET /sessions`): every phone's copied to it. The
 * study screens read them (`lib/study-sessions/home`), so a session finished
 * on one phone shows on another (HOME-STATE HS3, #4050). Nothing of the
 * phone's is sent. The list is the screen's own read, so it asks nothing while
 * the link is held away from home (AW1); an older one is asked for by the
 * person opening it, or as the network comes back to its page, held or not.
 */
import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

/** Asks home once for its study sessions; never rejects. */
export function askStudySessions(): Promise<Asked> {
  return asked(() =>
    homeLink().keep((send) => send("GET", "/sessions"), { onItsOwn: true })
  )
}

/** Asks home once for the session it has under `id` (`GET /sessions/:id`), as an older one is opened; never rejects. */
export function askStudySession(id: string): Promise<Asked> {
  return asked(() =>
    homeLink().keep((send) =>
      send("GET", `/sessions/${encodeURIComponent(id)}`)
    )
  )
}
