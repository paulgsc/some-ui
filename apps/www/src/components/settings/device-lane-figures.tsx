/**
 * What a record this phone sends home holds there, a kind a row, each opening
 * the page that reads it (EDGES, #4171; C2791, `lib/my-data/lane-ways`):
 * Settings › Home's readout and the sheet of a wing's sharing mark.
 */
import type { JSX } from "react"
import type { PageLink } from "@some-ui/shared"
import { FigureCard } from "@some-ui/shared"

import { hasAudience } from "@/lib/build-profile"
import type { LaneRow } from "@/lib/home-link/words"
import type { KeptPage } from "@/lib/my-data/kept-ways"
import { laneFigure } from "@/lib/my-data/lane-ways"

import { KeptLink } from "./device-kept-link"

export const LaneFigures = ({
  rows,
  Link = KeptLink,
}: {
  rows: ReadonlyArray<LaneRow>
  /** The host's link, where opening one closes something first. */
  Link?: PageLink<KeptPage>
}): JSX.Element => (
  <ul className="flex flex-col gap-2">
    {rows.map((row) => (
      <li key={row.kind}>
        {/* The pages are the Android app's (A3): elsewhere, plain. */}
        <FigureCard
          Link={hasAudience("apk") ? Link : undefined}
          figure={laneFigure(row)}
        />
      </li>
    ))}
  </ul>
)
