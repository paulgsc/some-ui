/**
 * The phone's ways into a wing whose cards open something (#3234), as the
 * phone draws them, for `../wings-fit.spec.ts`: the foyer's wings and
 * Practice Home, each the route's own component under a router of its own,
 * and Clock's headline the foyer opens on in the Android app (#3942), in
 * each of its kinds.
 */
import type { JSX } from "react"

import { Route as Foyer } from "@/routes/_dashboard/_apk/foyer"
import { Route as Practice } from "@/routes/_dashboard/_apk/practice/index"
import { routeComponent } from "@/test-support/router-stubs"
import { SEED_TREE } from "@/lib/clock/modes"
import { HeadlineView } from "@/components/clock/headline"

import { routed } from "./my-data"

/** A Wednesday, as Clock counts days. */
const WED = (2 + 7 * 4) * 24 * 60

/** Clock's headline in each of its kinds, the longest names included. */
const Headlines = (): JSX.Element => (
  <div className="mx-auto flex w-full max-w-md flex-col gap-4">
    <HeadlineView
      modes={SEED_TREE}
      now={WED + 9 * 60 + 42}
      headline={{
        k: "doing",
        what: "TOPIK",
        since: WED + 9 * 60 + 5,
        source: "said",
      }}
      nudge={{ practice: "rust-rounds", now: false, at: WED + 16 * 60 }}
    />
    <HeadlineView
      modes={SEED_TREE}
      now={WED + 7 * 60 + 12}
      headline={{ k: "guess", task: "home/sleep/prepare/teeth" }}
      nudge={{ practice: "interview", now: true, at: WED + 7 * 60 }}
    />
    <HeadlineView
      modes={SEED_TREE}
      now={WED + 22 * 60}
      headline={{ k: "nothing" }}
      nudge={null}
    />
  </div>
)

export const WINGS_FIXTURES = {
  "wings-headline": routed(Headlines, "/foyer"),
  "wings-foyer": routed(routeComponent(Foyer), "/foyer"),
  "wings-practice": routed(routeComponent(Practice), "/practice"),
}

export type WingsId = keyof typeof WINGS_FIXTURES
