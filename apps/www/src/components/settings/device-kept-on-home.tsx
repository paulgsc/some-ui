/**
 * Settings' readout of what this phone keeps on its paired home (LA15,
 * docs/learner-data-authority.md): one row per record, each kind it holds
 * and how much is on home, opening the page that reads them (EDGES, C2791;
 * `lib/my-data/lane-ways`), what waits on this phone, how the last send went
 * (its marks, `components/sharing-marks`, which a pull moves too, PULL3) and
 * Send now; what is never sent; and, for voice notes, what this phone
 * can't send and why (LA14). Its words are
 * `lib/home-link/words`'s alone, and it mounts no watch of its own: the app
 * shell drains every lane (`components/device-home-glyph.tsx`), and this
 * reads how that is going (`useLaneView`).
 *
 * The status page's rows for the same records come from here too
 * (`useLaneRows`), each row the one `laneRow` makes.
 */
import type { JSX, ReactNode } from "react"
import { Button, Label } from "@some-ui/shared"

import { hasAudience } from "@/lib/build-profile"
import { dayAndTime } from "@/lib/format"
import type { Pairing } from "@/lib/home-link"
import { useHomeLink } from "@/lib/home-link"
import { appEventsLane } from "@/lib/home-link/app-events"
import { clockLane } from "@/lib/home-link/clock"
import { jobsLane } from "@/lib/home-link/jobs"
import { INITIAL_KEPT } from "@/lib/home-link/kept-model"
import type {
  Lane,
  LaneCounts,
  LaneId,
  LaneReading,
} from "@/lib/home-link/lanes"
import {
  askLane,
  laneReading,
  useLaneView,
  useServes,
} from "@/lib/home-link/lanes"
import { practiceLane } from "@/lib/home-link/practice"
import { quickfireLane } from "@/lib/home-link/quickfire"
import { rustRoundsLane } from "@/lib/home-link/rust-rounds"
import { useRefusals, useUnsendable, voiceLane } from "@/lib/home-link/voice"
import {
  KEPT_ON_HOME,
  REFUSED,
  refusedLine,
  SHEET,
  unsentLines,
} from "@/lib/home-link/words"
import type { BoardPage, BoardRow } from "@/lib/status-board"
import { BOARD_WORDS } from "@/lib/status-board/words"
import type { VoiceRefusal } from "@/lib/voice-home/model"
import { retryable } from "@/lib/voice-home/model"
import { JobsNotices } from "@/components/settings/device-jobs-notice"
import { LaneFigures } from "@/components/settings/device-lane-figures"
import { RecordingsRoute } from "@/components/settings/device-recordings-link"
import { LaneMarks } from "@/components/sharing-marks"

const NO_COUNTS: LaneCounts = {
  held: {},
  refused: {},
  waiting: 0,
  hidden: 0,
  pulled: true,
}

/** Each record's own screen, for its row on the status page. */
const PAGES: Readonly<Record<LaneId, BoardPage>> = {
  practice: "practice",
  aph: "aph",
  jobs: "jobs",
  voice: "home-settings",
  "rust-rounds": "practice",
  "app-events": "home-settings",
  clock: "home-settings",
  quickfire: "practice",
}

/**
 * aph as Settings and the status page read it: it drains only while its
 * own screens are open, so there is no run here to tell.
 */
function useAphReading(): LaneReading {
  return laneReading("aph", NO_COUNTS, INITIAL_KEPT, useHomeLink(), useServes())
}

/**
 * One record this phone keeps on home, as Settings and the status page show
 * it. aph's row says where it is kept, and that how its last send went shows
 * on its own screen; `more` adds lines under it (what this phone can't send).
 */
function laneRow(
  id: LaneId,
  { run, pairing, view }: LaneReading,
  more: ReadonlyArray<string> = []
): BoardRow {
  const unseen = id === "aph" && pairing.kind === "paired"
  const last = run.last
  return {
    id,
    group: "home",
    name: KEPT_ON_HOME.names[id],
    word: view.word,
    line: unseen ? BOARD_WORDS.unseen(KEPT_ON_HOME.opens[id]) : view.line,
    more:
      last?.kind === "synced"
        ? [BOARD_WORDS.lastWent(dayAndTime(last.at)), ...more]
        : more,
    mark: { kind: "lane", where: view.where, how: unseen ? null : view.how },
    page: PAGES[id],
  }
}

const Row = ({
  id,
  reading,
  lane,
  more,
  children,
}: {
  id: LaneId
  reading: LaneReading
  /** The lane Send now asks, or `null` where only its own screens drain it (aph). */
  lane: Lane | null
  /** Lines under the rows: what this phone can't send (voice notes). */
  more?: ReadonlyArray<string>
  children?: ReactNode
}): JSX.Element => {
  const row = laneRow(id, reading, more)
  return (
    <li className="space-y-2 py-3">
      <div className="flex items-center gap-2">
        {row.mark.kind === "lane" ? (
          <LaneMarks where={row.mark.where} how={row.mark.how} />
        ) : null}
        <p className="text-sm font-medium">{row.name}</p>
      </div>
      <p className="text-muted-foreground text-xs" role="status">
        {row.line}
      </p>
      <LaneFigures rows={reading.view.rows} />
      {[...reading.view.notes, ...row.more].map((note) => (
        <p key={note} className="text-muted-foreground text-xs">
          {note}
        </p>
      ))}
      {children}
      {lane !== null ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!reading.sendNow}
          onClick={() => askLane(lane)}
        >
          {SHEET.sendNow}
        </Button>
      ) : null}
    </li>
  )
}

const PracticeRow = (): JSX.Element => (
  <Row id="practice" reading={useLaneView(practiceLane)} lane={practiceLane} />
)

const AphRow = (): JSX.Element => (
  <Row id="aph" reading={useAphReading()} lane={null} />
)

const JobsRow = (): JSX.Element => (
  <Row id="jobs" reading={useLaneView(jobsLane)} lane={jobsLane}>
    <JobsNotices />
  </Row>
)

/**
 * A refused note's line, opening it among its kind's in My data (EDGES,
 * #4171): those home didn't take, or the kind's whole page for one that may
 * not be among those: tried again, its copy gone, or one home keeps another
 * recording for. A recording deleted where it was made stays listed here and
 * is in neither. Plain for one an earlier build kept without saying what it
 * was, and in a build without the page (A3).
 */
const RefusedLine = ({ refusal }: { refusal: VoiceRefusal }): JSX.Element => {
  const { note, because, retrying } = refusal
  if (note === undefined || !hasAudience("apk"))
    return <span>{refusedLine(refusal)}</span>
  const among =
    retrying !== true && because !== "gone" && because !== "other-recording"
  return (
    <RecordingsRoute
      view={{
        filter: among ? "refused" : null,
        picks: { kind: note.of },
      }}
      className="flex min-h-11 min-w-0 items-center underline underline-offset-2"
    >
      {refusedLine(refusal)}
    </RecordingsRoute>
  )
}

/**
 * Each voice note home didn't take, why, and Try again where trying
 * again can change the answer (GWB23). Nothing here deletes: a note home
 * never held is deleted where it was recorded.
 */
const RefusedNotes = (): JSX.Element | null => {
  const { refused, retry } = useRefusals()
  if (refused.length === 0) return null
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium">{REFUSED.title}</p>
      <ul className="space-y-1">
        {refused.map((refusal) => (
          <li
            key={refusal.id}
            className="text-muted-foreground flex items-center justify-between gap-2 text-xs"
          >
            <RefusedLine refusal={refusal} />
            {!retryable(refusal) ? null : refusal.retrying ? (
              <span>{REFUSED.retrying}</span>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => retry(refusal.id)}
              >
                {REFUSED.tryAgain}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">{REFUSED.remove}</p>
    </div>
  )
}

const VoiceRow = (): JSX.Element => (
  <Row
    id="voice"
    reading={useLaneView(voiceLane)}
    lane={voiceLane}
    more={unsentLines(useUnsendable())}
  >
    <RefusedNotes />
  </Row>
)

const RustRoundsRow = (): JSX.Element => (
  <Row
    id="rust-rounds"
    reading={useLaneView(rustRoundsLane)}
    lane={rustRoundsLane}
  />
)

const AppEventsRow = (): JSX.Element => (
  <Row
    id="app-events"
    reading={useLaneView(appEventsLane)}
    lane={appEventsLane}
  />
)

const ClockRow = (): JSX.Element => (
  <Row id="clock" reading={useLaneView(clockLane)} lane={clockLane} />
)

const QuickfireRow = (): JSX.Element => (
  <Row
    id="quickfire"
    reading={useLaneView(quickfireLane)}
    lane={quickfireLane}
  />
)

/**
 * Each record kept on home as the status page shows it (#2165): where it is
 * kept and how its last send went, read without a watch of its own
 * (`useLaneView`), so nothing is sent from the page. Voice notes add what
 * this phone can't send (LA14). `pairing`: whether this phone is paired with
 * home, so the Jobs record goes there, as the morning run's words need it,
 * with `reading` while its record is read (#3157).
 */
export function useLaneRows(): {
  rows: ReadonlyArray<BoardRow>
  pairing: Pairing
} {
  const practice = useLaneView(practiceLane)
  return {
    rows: [
      laneRow("practice", practice),
      laneRow("aph", useAphReading()),
      laneRow("jobs", useLaneView(jobsLane)),
      laneRow("voice", useLaneView(voiceLane), unsentLines(useUnsendable())),
      laneRow("rust-rounds", useLaneView(rustRoundsLane)),
      laneRow("app-events", useLaneView(appEventsLane)),
      laneRow("clock", useLaneView(clockLane)),
      laneRow("quickfire", useLaneView(quickfireLane)),
    ],
    pairing: practice.pairing,
  }
}

export const KeptOnHome = (): JSX.Element => (
  <section className="space-y-3" aria-labelledby="kept-heading">
    <div className="space-y-1">
      <Label id="kept-heading">{KEPT_ON_HOME.title}</Label>
      <p className="text-muted-foreground text-xs">{KEPT_ON_HOME.lead}</p>
    </div>
    <ul className="divide-y rounded-md border px-3">
      <PracticeRow />
      <AphRow />
      <JobsRow />
      <VoiceRow />
      <RustRoundsRow />
      <AppEventsRow />
      <ClockRow />
      <QuickfireRow />
    </ul>
    <div className="space-y-1">
      <p className="text-sm font-medium">{KEPT_ON_HOME.neverTitle}</p>
      <ul className="space-y-1">
        {KEPT_ON_HOME.never.map((item) => (
          <li key={item.label} className="text-muted-foreground text-xs">
            <span className="text-foreground">{item.label}</span>: {item.text}
          </li>
        ))}
      </ul>
    </div>
  </section>
)
