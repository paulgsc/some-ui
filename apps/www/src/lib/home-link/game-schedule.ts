/**
 * The NFL season of each team home follows (CLK8, paulgsc/server#1346;
 * `handlers/games.rs`), through the link (LA8): one `GET /games/schedule`
 * each time Clock opens, and as the app comes back to it (`lib/clock/season-home`). Nothing of the phone's is sent. What Clock makes of
 * the answer is `lib/clock/season`'s.
 */
import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

/** Asks home once for the followed teams' seasons; never rejects. */
export function askGameSchedule(): Promise<Asked> {
  return asked(() =>
    homeLink().keep((send) => send("GET", "/games/schedule"), {
      onItsOwn: true,
    })
  )
}
