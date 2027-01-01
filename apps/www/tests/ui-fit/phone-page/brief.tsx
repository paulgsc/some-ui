/**
 * A next step's deck (JOBMAIL-STEP), as the phone draws it, for
 * `../brief-fit.spec.ts`: its first card and its last, where I answer, in a
 * column at least the body's height, as its route that fills gets
 * (`lib/route-bounds`), on the app's own record over this page's
 * `localStorage`, seeded with the sample brief. Beside it, Today while one
 * job asks for three things: two that wait and one I scheduled (C3078).
 */
import type { JSX } from "react"
import { sampleBrief, sampleDigest } from "@some-ui/job-desk/sample"

import {
  REPLACED,
  REPLACED_BOOKING,
  seedAppointments,
  seedRequests,
} from "@/test-support/jobs-asks"
import { COMPANY_ASKS, seedCompany } from "@/test-support/jobs-company"
import { UNPAIRED } from "@/lib/home-link/model"
import { phoneJobs } from "@/lib/jobs"
import type { Level } from "@/lib/jobs/concerns"
import { isFile } from "@/lib/jobs/files"
import { askOwner } from "@/lib/jobs/voice-forms"
import { BriefScreen } from "@/components/jobs/brief"
import { ComingUp } from "@/components/jobs/brief-links"
import { CompanyScreen } from "@/components/jobs/company"
import { EarlierAsks } from "@/components/jobs/earlier-asks"
import { KeptOnHome } from "@/components/jobs/parts"
import { JobsToday } from "@/components/jobs/today"

import { routed } from "./my-data"

const FP = "acme|data analyst|remote"

/** The screen reply the sample brief is for, seeded once per page. */
let seeded: string | null = null

function seed(): string {
  if (seeded !== null) return seeded
  const jobs = phoneJobs()
  jobs.addOutcome(FP, "screen")
  const id = jobs.getSnapshot().state.log.at(-1)?.id
  if (id === undefined) throw new Error("no reply kept")
  const name = `job-brief-${id}.json`
  jobs.keeping.briefsFetched(
    [{ name, file: { ...sampleBrief(), outcomeId: id, fingerprint: FP } }],
    name,
    []
  )
  seeded = id
  return id
}

const noop = (): void => undefined

/** One application read from mail, and three asks of it, seeded once per page. */
let asked = false

function seedAsks(): void {
  if (asked) return
  asked = true
  const jobs = phoneJobs()
  const mail = { source: "mail", note: "", fingerprint: FP } as const
  jobs.keeping.merged(
    [
      {
        ...mail,
        id: "mail-a0",
        at: "2026-12-01T18:00:00Z",
        type: "applied",
        company: "Acme",
        title: "Data Analyst",
        location: "Remote",
        board: "indeed",
        on: "2026-12-01",
      },
    ],
    false,
    0
  )
  const ask = (
    id: string,
    event: "screen" | "interview",
    on: string
  ): boolean =>
    jobs.keeping.merged(
      [{ ...mail, id, at: `${on}T18:00:00Z`, type: "outcome", event, on }],
      false,
      0
    )
  ask("mail-a1", "screen", "2026-12-07")
  ask("mail-a2", "interview", "2026-12-08")
  jobs.answerOutcome("mail-a2", { answer: "scheduled", on: "2026-12-18" })
  ask("mail-a3", "interview", "2026-12-09")
  const name = "job-brief-mail-a1.json"
  const file = { ...sampleBrief(), outcomeId: "mail-a1", fingerprint: FP }
  jobs.keeping.briefsFetched([{ name, file }], name, [])
}

let inbox = false

function seedInbox(): void {
  if (inbox) return
  inbox = true
  seedRequests(phoneJobs())
  // As a phone that has read home's record; `jobs-asks` is one that hasn't.
  phoneJobs().keeping.merged([], true, 0)
}

const Asks = (): JSX.Element => {
  seedAsks()
  return (
    <KeptOnHome value={UNPAIRED}>
      <JobsToday level={{ at: "concerns" }} onToday={noop} />
    </KeptOnHome>
  )
}

/** Today over the fictional inbox, a job in every concern, at `level` (JC4). */
const concerns = (level: Level): (() => JSX.Element) => {
  const At = (): JSX.Element => {
    seedInbox()
    return (
      <KeptOnHome value={UNPAIRED}>
        <JobsToday level={level} onToday={noop} />
      </KeptOnHome>
    )
  }
  return At
}

let company = false
function seedOneCompany(): void {
  if (company) return
  company = true
  seedCompany(phoneJobs())
}

/** One company that asks several things, some late (JC19). */
const Company = (): JSX.Element => {
  seedOneCompany()
  return (
    <KeptOnHome value={UNPAIRED}>
      <CompanyScreen askId={COMPANY_ASKS.test} />
    </KeptOnHome>
  )
}

/** Today with the card of it. */
const Several = (): JSX.Element => {
  seedOneCompany()
  return (
    <KeptOnHome value={UNPAIRED}>
      <JobsToday level={{ at: "concerns" }} onToday={noop} />
    </KeptOnHome>
  )
}

let answered = false
const seedAnswered = (): void => {
  seedInbox()
  if (answered) return
  answered = true
  const jobs = phoneJobs()
  for (const n of ["04", "13"])
    jobs.answerOutcome(`mail-18f00000000000${n}`, {
      answer: "no-go",
      reason: "timing",
    })
  jobs.answerOutcome("mail-18f0000000000006", { answer: "done" })
}

/** Record's way back to what I answered (#4642). */
const Answered = (): JSX.Element => {
  seedAnswered()
  return <EarlierAsks />
}

/** The sample's last card, where I answer: past every page there is. */
const LAST = Number.MAX_SAFE_INTEGER

/** The same inbox once I began one ask, put one aside and booked one (JC4). */
const Work = (): JSX.Element => {
  seedInbox()
  const jobs = phoneJobs()
  jobs.draft(askOwner("mail-18f0000000000004"), {
    form: "ask",
    open: null,
    day: "",
    note: "",
    wholeJob: false,
    openedOn: "2026-12-29",
    asks: null,
  })
  jobs.answerOutcome("mail-18f0000000000008", { answer: "later" })
  jobs.answerOutcome("mail-18f0000000000005", { answer: "scheduled" })
  return (
    <KeptOnHome value={UNPAIRED}>
      <JobsToday level={{ at: "concerns" }} onToday={noop} />
    </KeptOnHome>
  )
}

let booked = false
const seedBooked = (): void => {
  if (booked) return
  booked = true
  seedAppointments(phoneJobs())
}

/** What is booked, moved, called off and gone by, over Interview's practice (JC4). */
const Appointments = (): JSX.Element => {
  seedBooked()
  return (
    <div className="flex flex-col gap-6">
      <ComingUp only="appointments" />
    </div>
  )
}

/** One ask of the fictional inbox at slide `card` (JC4). */
const slide = (message: string, card: number): (() => JSX.Element) => {
  const At = (): JSX.Element => {
    seedInbox()
    return (
      <div
        style={{ display: "flex", flexDirection: "column", minHeight: "100%" }}
      >
        <BriefScreen
          outcomeId={`mail-18f00000000000${message}`}
          card={card}
          onCard={noop}
        />
      </div>
    )
  }
  return At
}

/** A call my mail says is booked, where I say what I did about it. */
const Booked = (): JSX.Element => {
  seedBooked()
  return <BookedSlide />
}

const BookedSlide = slide("09", 3)

let moved = false
const seedMoved = (): void => {
  seedInbox()
  if (moved) return
  moved = true
  phoneJobs().keeping.merged([REPLACED, REPLACED_BOOKING], false, 0)
}

/** An interview they moved, whose first time my mail had booked (#4640). */
const Moved = (): JSX.Element => {
  seedMoved()
  return <MovedSlide />
}

const MovedSlide = slide("09", 0)

const PassSlide = slide("04", 3)

/** Letting one pass, of a job that asked two things. */
const Pass = (): JSX.Element => {
  seedInbox()
  phoneJobs().draft(askOwner("mail-18f0000000000004"), {
    form: "ask",
    open: "no-go",
    day: "",
    note: "",
    wholeJob: true,
    openedOn: "2026-12-29",
    asks: null,
  })
  return <PassSlide />
}

const BoardSlide = slide("13", 3)
const BOARD_ASK = "mail-18f0000000000013"

/** A message on a job board: what I typed of it, kept on this phone (#4715). */
const BoardPaste = (): JSX.Element => {
  seedInbox()
  phoneJobs().draft(askOwner(BOARD_ASK), {
    form: "ask",
    open: null,
    day: "",
    note: "",
    wholeJob: false,
    openedOn: "2026-12-29",
    asks: BOARD_ASKS,
  })
  return <BoardSlide />
}

const BOARD_ASKS =
  "Thanks for applying! Before we go on, could you tell us:\n\n1. When could you start?\n2. Have you run a weekly report end to end?\n3. What pay are you looking for?"

let read = false
const seedRead = (): void => {
  seedInbox()
  if (read) return
  read = true
  phoneJobs().readMessage(BOARD_ASK, BOARD_ASKS)
}

/** The same once I pasted it, before home has it. */
const BoardUnsent = (): JSX.Element => {
  seedRead()
  return <BoardSlide />
}

/** And once home does, its draft on its way. */
const BoardAsked = (): JSX.Element => {
  seedRead()
  const { keeping } = phoneJobs()
  const file = keeping.outgoing("decisions")
  if (isFile(file)) keeping.filed("decisions", file)
  return <BoardSlide />
}

/** And once the morning run drafted an answer, with what it lacks. */
const BoardDrafted = (): JSX.Element => {
  seedRead()
  const jobs = phoneJobs()
  const from = jobs
    .getSnapshot()
    .state.log.find((e) => e.type === "message-read")?.id
  if (from === undefined) throw new Error("no message kept")
  jobs.keeping.fetched(
    [
      {
        ...sampleDigest(),
        day: "2026-12-29",
        replies: [
          {
            outcomeId: BOARD_ASK,
            from,
            draft:
              "Hi, and thanks for getting back to me.\n\nYes: at my last job I owned a weekly sales report end to end, from the SQL that gathered it to the summary the team read on Mondays.\n\nI’d be glad to walk you through how it was built.",
            lacks: ["The day you could start", "The pay you’re looking for"],
          },
        ],
      },
    ],
    undefined
  )
  return <BoardSlide />
}

/** An ask no brief has come for, where I answer it. */
const AskBare = (): JSX.Element => {
  seedAsks()
  return <BriefScreen outcomeId="mail-a3" card={0} onCard={noop} />
}

/** The deck at `card`, in a column at least the body's height, as a route that fills gets. */
const brief = (card: number): (() => JSX.Element) => {
  const Brief = (): JSX.Element => (
    <div
      style={{ display: "flex", flexDirection: "column", minHeight: "100%" }}
    >
      <BriefScreen outcomeId={seed()} card={card} onCard={noop} />
    </div>
  )
  return Brief
}

export const BRIEF_FIXTURES = {
  "brief-first": routed(brief(0), "/jobs/brief/x"),
  "brief-last": routed(brief(LAST), "/jobs/brief/x"),
  "jobs-asks": routed(Asks, "/jobs"),
  "jobs-concerns": routed(concerns({ at: "concerns" }), "/jobs"),
  "jobs-steps": routed(
    concerns({ at: "steps", concern: "interview" }),
    "/jobs"
  ),
  "jobs-choose": routed(concerns({ at: "asks", step: "choose-time" }), "/jobs"),
  "jobs-appointments": routed(Appointments, "/jobs"),
  "jobs-answered": routed(Answered, "/jobs/record"),
  "jobs-work": routed(Work, "/jobs"),
  "jobs-several": routed(Several, "/jobs"),
  "jobs-company": routed(Company, "/jobs/company/x"),
  "ask-pass": routed(Pass, "/jobs/brief/x"),
  "ask-exact": routed(slide("04", 0), "/jobs/brief/x"),
  "ask-times": routed(slide("05", 0), "/jobs/brief/x"),
  "ask-applied": routed(slide("05", 1), "/jobs/brief/x"),
  "ask-company": routed(slide("05", 2), "/jobs/brief/x"),
  "ask-action": routed(slide("09", 3), "/jobs/brief/x"),
  "ask-booked": routed(Booked, "/jobs/brief/x"),
  "ask-moved": routed(Moved, "/jobs/brief/x"),
  "ask-notice": routed(slide("13", 0), "/jobs/brief/x"),
  "ask-board": routed(slide("13", 3), "/jobs/brief/x"),
  "ask-board-paste": routed(BoardPaste, "/jobs/brief/x"),
  "ask-board-unsent": routed(BoardUnsent, "/jobs/brief/x"),
  "ask-board-asked": routed(BoardAsked, "/jobs/brief/x"),
  "ask-board-drafted": routed(BoardDrafted, "/jobs/brief/x"),
  "ask-bare": routed(AskBare, "/jobs/brief/x"),
}

export type BriefId = keyof typeof BRIEF_FIXTURES
