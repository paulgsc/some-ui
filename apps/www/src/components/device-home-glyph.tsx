/**
 * The drain of what this phone keeps to its paired home, and its marks
 * (LA15, docs/learner-data-authority.md). `HomeLanes`, mounted by the app
 * shell on every screen of the Android app, runs every lane's watch
 * (`useLaneHome`), so Practice's record, the Jobs record, voice notes and
 * Rust Rounds' rounds go
 * from any wing, and aph's once its screens hand its store in. A record's
 * mark, in the header while its wing shows, says where it is kept, at a
 * glance, and opens a sheet with what is on home, each opening its own page
 * (EDGES, C2791), what waits and Send now;
 * it sends nothing of its own. The mark is a fixed-size icon, so the gear
 * beside it never moves as the lane's state changes (HS1); a send that
 * didn't go is said in a `Notice`, and the rest shows on the mark's tone
 * and in its sheet. Its words are `lib/home-link/words`'s alone.
 * It draws `laneView`'s `where` and `how` marks (`./sharing-marks`), and
 * the sheet's legend draws each (`__tests__/device-home-glyph.test.tsx`).
 */
import type { JSX } from "react"
import { useEffect, useState } from "react"
import { cn } from "@some-ui/core-utils"
import type { PageLink } from "@some-ui/shared"
import {
  Button,
  Notice,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { pageOf } from "@/lib/front-desk"
import type { Pairing } from "@/lib/home-link"
import { usePairing } from "@/lib/home-link"
import { appEventsLane } from "@/lib/home-link/app-events"
import { clockLane } from "@/lib/home-link/clock"
import { jobsLane } from "@/lib/home-link/jobs"
import { watchJobsReads } from "@/lib/home-link/jobs-reads"
import type { Lane } from "@/lib/home-link/lanes"
import {
  askLane,
  useHandedLane,
  useHomePull,
  useHomeServes,
  useLaneHome,
  useLaneView,
} from "@/lib/home-link/lanes"
import { practiceLane } from "@/lib/home-link/practice"
import { watchPracticeReads } from "@/lib/home-link/practice-beside"
import { quickfireLane } from "@/lib/home-link/quickfire"
import { watchRunning } from "@/lib/home-link/running"
import { watchRustWeeks } from "@/lib/home-link/rust-reads"
import { rustRoundsLane } from "@/lib/home-link/rust-rounds"
import { useVoiceHome } from "@/lib/home-link/voice"
import { SHEET, WORDS } from "@/lib/home-link/words"
import type { KeptPage } from "@/lib/my-data/kept-ways"
import { HOW_TROUBLE } from "@/lib/sharing-marks"
import type { WingId } from "@/lib/wings"
import { KeptLink } from "@/components/settings/device-kept-link"
import { LaneFigures } from "@/components/settings/device-lane-figures"
import {
  HowMark,
  SharingLegend,
  toneOf,
  WHERE_TONE,
  WhereMark,
} from "@/components/sharing-marks"

const BIG = "h-12 rounded-2xl text-base"

/** A kind's page, opened as the sheet closes: the header outlives the page under it. */
const SheetKeptLink: PageLink<KeptPage> = (props) => (
  <SheetClose asChild>
    <KeptLink {...props} />
  </SheetClose>
)

const LaneMark = ({ lane }: { lane: Lane }): JSX.Element => {
  const { run, pairing, view, sendNow } = useLaneView(lane)
  const [open, setOpen] = useState(false)
  const words = WORDS[lane.id]
  // Warned of only as a send ends so. What stays refused after, or in a send
  // that ends well around it (aph's), is on the mark alone (C2977).
  const settled = view.how === "refused" && run.last?.kind !== "failed"
  const trouble =
    view.how !== null && HOW_TROUBLE.has(view.how) && !settled
      ? view.line
      : null

  return (
    <>
      <button
        type="button"
        aria-label={`${words.markLabel}: ${view.line}`}
        onClick={() => setOpen(true)}
        className={cn(
          "hover:bg-accent relative flex size-10 shrink-0 items-center justify-center rounded-md",
          toneOf(view.where, view.how)
        )}
      >
        <WhereMark
          where={view.where}
          className={cn(
            "size-5 shrink-0",
            WHERE_TONE[view.where],
            run.running && "motion-safe:animate-pulse"
          )}
        />
        {view.how !== null ? (
          <HowMark
            how={view.how}
            className="bg-background absolute right-0.5 bottom-0.5 size-3.5 rounded-full"
          />
        ) : null}
      </button>
      {/* Hidden while the sheet is open, which says it first. */}
      {trouble !== null && (
        <Notice
          key={trouble}
          tone="warning"
          dismissible
          className={open ? "hidden" : undefined}
        >
          {trouble}
        </Notice>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          data-scroll-intent="long-form"
          className={
            // scroll-intent: long-form — the rows and the legend outgrow a
            // phone, held sideways most of all, so the sheet scrolls.
            "max-h-[85dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
          }
        >
          <SheetHeader className="px-0 text-left">
            <SheetTitle className="text-xl">{words.title}</SheetTitle>
            <SheetDescription
              className={cn(
                "text-base break-words",
                toneOf(view.where, view.how)
              )}
            >
              {view.line}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 flex flex-col gap-3">
            <LaneFigures rows={view.rows} Link={SheetKeptLink} />
            {view.notes.map((note) => (
              <p key={note} className="text-muted-foreground text-sm">
                {note}
              </p>
            ))}
            {/* Kept while paired, off when there is nothing to send or a
                send is under way: the sheet grows up from the bottom, so a
                button that went would move everything above it (HS1). */}
            {pairing.kind === "paired" ? (
              <Button
                size="lg"
                className={BIG}
                disabled={!sendNow}
                onClick={() => askLane(lane)}
              >
                {SHEET.sendNow}
              </Button>
            ) : null}
            {/* Said only once it is known: never while the record is read
                (#3157). */}
            {pairing.kind === "unpaired" ? (
              <p className="text-muted-foreground text-sm">{SHEET.pairFirst}</p>
            ) : null}
            <p className="text-muted-foreground text-sm">{words.footnote}</p>
            <SharingLegend className="rounded-2xl border p-3" />
            <Link
              to={pageOf("home")}
              onClick={() => setOpen(false)}
              className="text-sm font-medium underline"
            >
              {SHEET.settings}
            </Link>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

/**
 * Whether this phone is paired with home (#3152), for a screen that doesn't
 * read the link itself: the Jobs wing's cards, which say where their
 * files are, and nothing of it while the pairing record is read (#3157).
 */
export function useHomePairing(): Pairing {
  return usePairing()
}

/**
 * The mark of the wing that shows: Practice's and the Jobs record's lanes
 * here, aph's once its screens hand it in. Nothing for another wing.
 */
export const DeviceHomeGlyph = ({
  wing,
}: {
  wing: WingId
}): JSX.Element | null => {
  const aph = useHandedLane("aph")
  const lane =
    wing === "practice"
      ? practiceLane
      : wing === "jobs"
        ? jobsLane
        : wing === "self"
          ? aph
          : null
  // Keyed: each lane's counts are its own hooks.
  return lane === null ? null : <LaneMark key={lane.id} lane={lane} />
}

/** One lane's watch, for as long as it is mounted. */
const LaneWatch = ({ lane }: { lane: Lane }): null => {
  useLaneHome(lane)
  return null
}

/** The voice lane's watch, which also copies each new note (`useVoiceHome`). */
const VoiceWatch = (): null => {
  useVoiceHome()
  return null
}

/**
 * The drain: every lane's watch, mounted by the app shell on every screen,
 * so what this phone keeps goes home from any wing while the app is open
 * and the phone is paired (LA15), and on a pull (`useHomePull`, PULL3).
 * aph's lane runs while aph's screens are mounted, since only they may hand
 * its store in. It also asks whether home works with this build
 * (`useHomeServes`, #2843), which every lane's mark then says first, and
 * tells home how this phone is running (`watchRunning`, #4345).
 */
export const HomeLanes = (): JSX.Element => {
  useHomePull()
  useHomeServes()
  useEffect(() => watchRunning(), [])
  // On the phone before its screen opens, so the picks and the week are there away from home.
  useEffect(watchJobsReads, [])
  useEffect(watchRustWeeks, [])
  // The other phone's reading aloud, before a lesson opens.
  useEffect(watchPracticeReads, [])
  const aph = useHandedLane("aph")
  return (
    <>
      {/* Asked in this order: what a screen waits for first, usage last (CBU1). */}
      <LaneWatch lane={quickfireLane} />
      <LaneWatch lane={practiceLane} />
      <LaneWatch lane={jobsLane} />
      <LaneWatch lane={rustRoundsLane} />
      <LaneWatch lane={clockLane} />
      <VoiceWatch />
      {aph === null ? null : <LaneWatch key={aph.id} lane={aph} />}
      <LaneWatch lane={appEventsLane} />
    </>
  )
}
