/**
 * Settings' readout of what this phone keeps on its paired home (LA15,
 * docs/learner-data-authority.md): one row per record, each kind it holds
 * and how much is on home, what waits on this phone, how the last send went
 * (its marks, `components/sharing-marks`, which a pull moves too, PULL3) and
 * Send now; what is never sent; and, for voice notes, what this phone
 * can't send and why (LA14). Its words are
 * `lib/home-link/words`'s alone, and it mounts no watch of its own: the app
 * shell drains every lane (`components/device-home-glyph.tsx`), and this
 * reads how that is going (`useLaneView`).
 *
 * The status page's rows for the same records come from here too
 * (`useLaneRows`), each row the one `laneRow` makes: LA8 lets only the
 * modules on its allowlist read the lanes, and this is one.
 */
import type { JSX, ReactNode } from "react"
import { Button, Label, Notice, RoomPageLink, Switch } from "@some-ui/shared"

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
import { rustRoundsLane } from "@/lib/home-link/rust-rounds"
import { useRefusals, useUnsendable, voiceLane } from "@/lib/home-link/voice"
import {
  KEPT_ON_HOME,
  REFUSED,
  refusedLine,
  SHEET,
  unsentLines,
} from "@/lib/home-link/words"
import { phoneJobs } from "@/lib/jobs"
import type { NoticeKind } from "@/lib/jobs/notice"
import { NOTICE_KINDS } from "@/lib/jobs/notice"
import { NOTICE_WORDS, noticeSaid } from "@/lib/jobs/words"
import type { BoardPage, BoardRow } from "@/lib/status-board"
import { BOARD_WORDS } from "@/lib/status-board/words"
import { useJobs } from "@/components/jobs/parts"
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
        {/* No room on this phone for what home lacks: its key (KEY1), in
          the status line itself so the rows below hold still (HS1). */}
        {row.mark.kind === "lane" && row.mark.how === "no-room" ? (
          <>
            {" "}
            <RoomPageLink page="phoneStorage" className="min-h-0" />
          </>
        ) : null}
      </p>
      <ul className="space-y-0.5">
        {reading.view.rows.map((r) => (
          <li key={r.label} className="text-muted-foreground text-xs">
            {r.label}: {r.text}
          </li>
        ))}
      </ul>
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

/** Nothing being asked: what the switch stands for, from the record alone. */
const STANDING = { asking: null, why: null } as const

/**
 * Whether home tells this phone of one kind of notice (RUN5; a reply that
 * waits on me, #3789), where this build can be told. Under the switch, what
 * it stands for, and an ask under way, or why it came to nothing.
 */
const JobsNotice = ({ kind }: { kind: NoticeKind }): JSX.Element => {
  const { state, notice } = useJobs()
  const failed = notice.why?.kinds.includes(kind) === true
  const asked =
    notice.asking === kind || failed
      ? noticeSaid(kind, state.home.notice, notice)
      : null
  const id = `jobs-notice-${kind}`
  return (
    <div className="flex items-start gap-3 rounded-md border p-3">
      <Switch
        id={id}
        checked={state.home.notice.kinds[kind].wanted}
        disabled={notice.asking === kind}
        onCheckedChange={(on) => phoneJobs().wantNotice(kind, on)}
      />
      <div className="space-y-1">
        <Label htmlFor={id} className="text-sm">
          {NOTICE_WORDS[kind].label}
        </Label>
        <p className="text-muted-foreground text-xs">
          {noticeSaid(kind, state.home.notice, STANDING)}
        </p>
      </div>
      {asked === null ? null : !failed ? (
        <Notice>{asked}</Notice>
      ) : (
        <Notice key={asked} role="alert" tone="warning" dismissible>
          {asked}
        </Notice>
      )}
    </div>
  )
}

/** Each kind of notice home can tell this phone of, where it can be told. */
const JobsNotices = (): JSX.Element | null => {
  const { notice } = useJobs()
  if (!notice.offered) return null
  return (
    <div className="space-y-2">
      {NOTICE_KINDS.map((kind) => (
        <JobsNotice key={kind} kind={kind} />
      ))}
    </div>
  )
}

const JobsRow = (): JSX.Element => (
  <Row id="jobs" reading={useLaneView(jobsLane)} lane={jobsLane}>
    <JobsNotices />
  </Row>
)

/**
 * Each voice note home will never take, why, and Try again where trying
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
            <span>{refusedLine(refusal)}</span>
            {refusal.because === "too-long" ? null : refusal.retrying ? (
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
