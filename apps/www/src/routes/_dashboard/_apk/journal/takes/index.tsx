import type { JSX, ReactNode } from "react"
import { useEffect } from "react"
import { ABOUT_STORES } from "@/routes/_dashboard/_apk/-about-stores"
import type { Compartment } from "@some-ui/soundbites"
import {
  AttentionWayIn,
  phoneSoundbiteKeeping,
  STUDIO_WORDS,
  TakeLibrary,
} from "@some-ui/soundbites"
import { createFileRoute } from "@tanstack/react-router"

import { keepSoundbites } from "@/lib/soundbite-keeping"
import { KIND_WORDS, STUDIO_INDEX_WORDS } from "@/lib/studio-index"
import { takePorts } from "@/lib/take-library/ports"
import { reconcilePorts } from "@/lib/take-reconcile/ports"
import { CardRoute } from "@/components/card-route"
import { PairHomeLink } from "@/components/pair-home-link"
import { StudioPage, TileBody } from "@/components/studio/layout"

/** The page's ports, in the Android app alone (`build.paths.ts`). */
const ATTENTION =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? reconcilePorts() : null

const WORDS = STUDIO_INDEX_WORDS.takes

/** Takes' ports, in the Android app alone (`build.paths.ts`). */
const PORTS =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? takePorts(ABOUT_STORES)
    : null

const attentionTile = (body: ReactNode): JSX.Element => (
  <CardRoute to="/journal/takes/attention">{body}</CardRoute>
)

/** A compartment's tile: the way to its page (`./$kind`). */
const kindTile = (compartment: Compartment, body: ReactNode): JSX.Element => (
  <CardRoute to="/journal/takes/$kind" params={{ kind: compartment }}>
    {body}
  </CardRoute>
)

/**
 * Studio's Takes (SFEED1, #2731; TAKES3, #3069): a tile per kind of take,
 * each with how many there are, and one for all of them, each opening that
 * compartment's list (`./$kind`); the way to the conveyor page (CONVEYOR2),
 * where takes are moved; and the way to Studio's recordings in My data
 * (C2651), where one can be let go; and, while home lists any, the way to the
 * takes it couldn't hear well (HEARD3, `./attention`). The tiles are
 * the Android app's alone, so no other build carries the link
 * (`build.paths.ts`).
 */
const Takes = (): JSX.Element => {
  // Soundbites not on home yet are among the takes, from their store, which the
  // app's start hands in (`_apk/-phone-stores.ts`), and a page does too.
  useEffect(() => {
    if (PORTS !== null) keepSoundbites(phoneSoundbiteKeeping())
  }, [])
  return (
    <StudioPage heading={KIND_WORDS.takes.name} back="index">
      {PORTS !== null && (
        <TakeLibrary
          ports={PORTS}
          pair={<PairHomeLink>{STUDIO_WORDS.pair.pair}</PairHomeLink>}
          compartment={null}
          tile={kindTile}
        />
      )}
      <CardRoute to="/journal/takes/conveyor">
        <TileBody title={WORDS.conveyor} line={WORDS.conveyorLine} />
      </CardRoute>
      {/* Studio's recordings are My data's list of them (C2651). */}
      <CardRoute to="/settings/data/$kind" params={{ kind: "studio" }}>
        <TileBody title={WORDS.kept} line={WORDS.keptLine} />
      </CardRoute>
      {/* Last, so nothing above moves when it appears (HS1). */}
      {ATTENTION !== null && (
        <AttentionWayIn ports={ATTENTION} wayIn={attentionTile} />
      )}
    </StudioPage>
  )
}

export const Route = createFileRoute("/_dashboard/_apk/journal/takes/")({
  component: Takes,
})
