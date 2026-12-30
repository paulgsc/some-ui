/**
 * The owner's `left` events home keeps (CLK15, paulgsc/some-ui#3761;
 * paulgsc/server `handlers/app_events.rs` `get_lefts`), through the link
 * (LA8): one `GET /app-events/lefts` per window Clock reads. It sends only
 * the window and which affordances, each `<pipeline>.<affordance>.<surface>`;
 * nothing of the phone's. What Clock makes of the answer is
 * `lib/clock/sittings-home`'s.
 */
import { homeLink } from "./index"
import type { Asked } from "./while-busy"
import { asked } from "./while-busy"

/** What one read asks: `at` from `from` through `to` (ISO 8601, UTC, both included). */
export type LeftsAsk = {
  readonly from: string
  readonly to: string
  readonly affordances: ReadonlyArray<{
    readonly pipeline: string
    readonly affordance: string
    readonly surface: string
  }>
}

/** The read's path, as home takes it: `affordance` once for each asked. */
export function leftsPath(ask: LeftsAsk): string {
  const query = new URLSearchParams({ from: ask.from, to: ask.to })
  for (const a of ask.affordances)
    query.append("affordance", `${a.pipeline}.${a.affordance}.${a.surface}`)
  return `/app-events/lefts?${query.toString()}`
}

/** Asks home once for the `left`s `ask` names; never rejects. */
export function askLefts(ask: LeftsAsk): Promise<Asked> {
  return asked(() =>
    homeLink().keep((send) => send("GET", leftsPath(ask)), { onItsOwn: true })
  )
}
