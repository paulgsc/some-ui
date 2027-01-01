/**
 * What each folder takes: the names a file may carry there, the schema its
 * body carries, and any deeper check (`shapes.ts`, `index-shapes.ts`), with
 * MB2's backfill and the other kinds a folder also takes.
 *
 * - MB2: `FOLDERS`' `backfill` and `also` are the only kinds a folder takes
 *   beyond its own (full text: README.md, "Gray-area invariants").
 */

import {
  RUST_ANSWER_NAME,
  RUST_PASTE_NAME,
  rustAnswerRefusal,
  rustPasteRefusal,
} from "./ask-companions"
import { RUST_ASK_NAME, rustAskRefusal } from "./ask-shapes"
import { JOB_BRIEF_NAME, jobBriefRefusal } from "./brief-shapes"
import {
  DEPLOY_NAME,
  deployAppliedRefusal,
  DEPLOYED_NAME,
  deployWantedRefusal,
} from "./deploy-shapes"
import { indexRefusal } from "./index-shapes"
import {
  applicationRefusal,
  APPLIED_NAME,
  OUTCOME_NAME,
  BOOKING_NAME,
  bookingRefusal,
  outcomeRefusal,
  STEP_NAME,
  SUGGESTION_NAME,
  suggestionRefusal,
  stepRefusal,
  GOING_ON_NAME,
  goingOnRefusal,
  TIES_NAME,
  tiesRefusal,
  WAITING_NAME,
  waitingRefusal,
} from "./outcome-shapes"
import { quickfireKeyRefusal, quickfireSetRefusal } from "./quickfire-shapes"
import { READING_NAME, readingRefusal } from "./reading-shapes"
import { DECISIONS_NAME, isCalendarDay } from "./shape-checks"
import {
  CARDS_ESSAY_NAME,
  cardsEssayRefusal,
  driveTakesRefusal,
  essayRefusal,
  feedbackRefusal,
  interviewWeekRefusal,
  pickedRefusal,
  pickupRefusal,
  promptRefusal,
  reflectionRefusal,
  rustWeekRefusal,
  snipsRefusal,
  stepSessionRefusal,
  transcriptRefusal,
} from "./shapes"
import { spokenRefusal } from "./spoken-shapes"
import type { Folder } from "./store"

/**
 * MB2's backfill (owner, 2026-10-31, paulgsc/server#509, widened 2026-11-01,
 * paulgsc/some-ui#2393) takes a Jobs file only Drive holds only under a name
 * for a day from `FIRST_SHARED` up to, not including, `DRIVE_ONLY_ENDED`, so
 * the files it can take are a closed set. `FIRST_SHARED` is the day the phone
 * could first share one: paulgsc/some-ui#1884 (the Jobs wing,
 * `decisionsFileName` and `scoutsFileName`) landed on 2026-10-17 at 21:06 in
 * America/Los_Angeles, and the phone names a file for its own day.
 * `DRIVE_ONLY_ENDED` is the first day the phone files every Jobs file home:
 * the APK carrying HF2 (paulgsc/some-ui#2394), built and installed by then,
 * stops sharing one that names a voice note to Drive alone.
 * `@some-ui/job-desk`'s `home-index.ts` holds the same day for the routine,
 * which cannot import this Worker.
 */
const FIRST_SHARED = "2026-10-17"
const DRIVE_ONLY_ENDED = "2026-11-04"

/**
 * The names of a Jobs decisions or scouts file exactly as the phone writes
 * them, with the day each is for: `decisions-<day>.json`, then
 * `decisions-<day>-<n>.json` from `-2` for a later share that day, two
 * digits at most (a share needs something new to say, so a day has a
 * handful), and `scouts-<YYYYMMDD>T<HHMMSS>.json` at a time on the clock.
 */
const SHARED_NAMES: ReadonlyArray<RegExp> = [
  /^decisions-(\d{4})-(\d{2})-(\d{2})(?:-(?:[2-9]|[1-9]\d))?\.json$/,
  /^scouts-(\d{4})(\d{2})(\d{2})T(?:[01]\d|2[0-3])[0-5]\d[0-5]\d\.json$/,
]

/** The calendar day a decisions or scouts file the phone wrote is for, or `null`. */
function sharedDay(name: string): string | null {
  for (const pattern of SHARED_NAMES) {
    const [, y, m, d] = pattern.exec(name) ?? []
    if (y === undefined) continue
    const day = `${y}-${m ?? ""}-${d ?? ""}`
    return isCalendarDay(day) ? day : null
  }
  return null
}

/** What a name in a folder must carry: its schema, and any deeper check. */
export type FolderRules = {
  readonly folder: Folder
  /** Audio files match none, on purpose: the mailbox carries text. */
  readonly name: RegExp
  /** The schema a body carries; one of several where a format kept its earlier version readable. */
  readonly schema: string | readonly [string, ...Array<string>]
  /**
   * Checks deeper than the schema, for a folder whose shape the mailbox
   * itself must hold: why the body is refused, or `null`.
   */
  readonly refuses?: (
    body: Readonly<Record<string, unknown>>,
    text: string,
    name: string
  ) => string | null
  /**
   * MB2's backfill: the folders whose files this one also takes, under each
   * one's name and schema, once each, and only as `sharedDay` reads the name,
   * for a day from `FIRST_SHARED` to before `DRIVE_ONLY_ENDED`.
   */
  readonly backfill?: ReadonlyArray<FolderRules>
  /**
   * MB2: the other kinds of file this folder takes, each under its own
   * name, schema and deeper check, so a reader that lists the folder anyway
   * finds them with no listing of its own (MI6).
   */
  readonly also?: ReadonlyArray<FolderRules>
}

/** The rules `name` is held to in `rules`' folder, or `null` for a name it does not take. */
export function kindOf(rules: FolderRules, name: string): FolderRules | null {
  if (rules.name.test(name)) return rules
  const also = rules.also?.find((kind) => kind.name.test(name))
  if (also !== undefined) return also
  const day = sharedDay(name)
  if (day === null || day < FIRST_SHARED || day >= DRIVE_ONLY_ENDED) return null
  return rules.backfill?.find((kind) => kind.name.test(name)) ?? null
}

const DECISIONS: FolderRules & { readonly folder: "decisions" } = {
  folder: "decisions",
  name: DECISIONS_NAME,
  schema: "some-ui.job-decisions/1",
}

const SCOUT: FolderRules & { readonly folder: "scout" } = {
  folder: "scout",
  name: /^scouts-\d{8}T\d{6}\.json$/,
  schema: "some-ui.job-scouts/1",
}

/**
 * Every folder's rules, one entry per `Folder`, so a folder with none does
 * not compile.
 */
const FOLDERS: {
  readonly [F in Folder]: FolderRules & { readonly folder: F }
} = {
  brief: {
    folder: "brief",
    name: /^digest-\d{4}-\d{2}-\d{2}\.json$/,
    schema: "some-ui.job-digest/1",
    // The Jobs decisions and scouts files only Drive holds, put back once under
    // their Drive names so home counts them in its index (MB2, owner,
    // 2026-10-31, widened 2026-11-01, paulgsc/some-ui#2393).
    backfill: [DECISIONS, SCOUT],
    // The build-journal session's list of the Studio takes Drive holds, by
    // SHA-256, for home to match against the takes it holds (MB2, the
    // owner's route a, paulgsc/some-ui#2401).
    also: [
      {
        folder: "brief",
        name: /^drive-takes-\d{8}T\d{6}Z\.json$/,
        schema: "some-ui.drive-takes/1",
        refuses: driveTakesRefusal,
      },
      // A week of Rust Rounds the Monday routine writes, for home to keep
      // and record its programs (RR12, paulgsc/some-ui#2687). The second
      // version carries each ticket's forks and academy (RR25, RR29); home
      // reads it from paulgsc/server#1001. `-r2` on is the week revised to
      // fold a focus in, its started tickets unchanged (RR34, C2564).
      {
        folder: "brief",
        name: /^rust-week-\d{4}-w\d{2}(-r(?:[2-9]|[1-9]\d+))?\.json$/,
        schema: ["some-ui.rust-week/2", "some-ui.rust-week/1"],
        refuses: rustWeekRefusal,
      },
      // A week of mock interview the interview week's routine writes, for
      // home to keep and serve to the phone (IW4, paulgsc/some-ui#2935).
      {
        folder: "brief",
        name: /^interview-week-\d{4}-w\d{2}\.json$/,
        // The second version carries each question's ready answer (IW8,
        // paulgsc/some-ui#3175); the first is the weeks written before it.
        schema: ["some-ui.interview-week/2", "some-ui.interview-week/1"],
        refuses: interviewWeekRefusal,
      },
      // A mock interview session for a real step a reply asked of the owner,
      // ahead of its day, from the same routine (paulgsc/some-ui#3844).
      {
        folder: "brief",
        name: /^interview-week-step-[A-Za-z0-9_-]{1,64}\.json$/,
        schema: "some-ui.interview-week/3",
        refuses: stepSessionRefusal,
      },
      // The routine's answer to a Rust Rounds ask, put last once the ask is
      // answered, so home stops starting the routine for it (C2561).
      {
        folder: "brief",
        name: RUST_ANSWER_NAME,
        schema: "some-ui.rust-answer/1",
        refuses: rustAnswerRefusal,
      },
      // The script of the essay that answers a week, for home to keep and
      // render; `-r2` on is a correction (RR16, paulgsc/some-ui#2691; the
      // owner's answer on #2684: home and the mailbox only).
      {
        folder: "brief",
        name: /^rust-essay-\d{4}-w\d{2}(-r(?:[2-9]|[1-9]\d+))?\.json$/,
        schema: "some-ui.rust-essay/1",
        refuses: essayRefusal("rust-essay"),
      },
      // The script of the interview essay that answers a week, for home to
      // keep and render, as the Rust essay's (IW6, paulgsc/some-ui#2937).
      {
        folder: "brief",
        name: /^interview-essay-\d{4}-w\d{2}(-r(?:[2-9]|[1-9]\d+))?\.json$/,
        schema: "some-ui.interview-essay/1",
        refuses: essayRefusal("interview-essay"),
      },
      // A round of a week's Quickfire cards on one topic, without their
      // answers, for home to keep and serve to the phone (QF3,
      // paulgsc/some-ui#4472; its rounds past the first, #4696).
      {
        folder: "brief",
        name: /^quickfire-set-\d{4}-w\d{2}-[a-z]{1,20}(-[2-7])?\.json$/,
        schema: "some-ui.quickfire-set/1",
        refuses: quickfireSetRefusal,
      },
      // What came of something the owner said, and the reading they asked for
      // in it, for home to keep and show (QF8, paulgsc/some-ui#4697).
      {
        folder: "brief",
        name: READING_NAME,
        schema: "some-ui.reading/1",
        refuses: readingRefusal,
      },
      // A cards essay's cut list, for home to keep and render: the one that
      // tells a week's Quickfire answers plays the owner's own takes, so it
      // can't go through the public repository's `cards/` (QF4,
      // paulgsc/some-ui#4473).
      {
        folder: "brief",
        name: CARDS_ESSAY_NAME,
        schema: "some-ui.cut-list/2",
        refuses: cardsEssayRefusal,
      },
      // The deck for a next step a reply asks of the owner, from the mail
      // pass, for home to keep and serve to the phone (JOBMAIL-STEP, the
      // owner's words of 2026-12-09 on paulgsc/some-ui#3789: "the routine
      // that finds that job already has done that preparation and has
      // already set up those cards").
      {
        folder: "brief",
        name: JOB_BRIEF_NAME,
        // #4550: /4 adds the exact request and the application as saved; /3 and /2 stay.
        schema: [
          "some-ui.job-brief/4",
          "some-ui.job-brief/3",
          "some-ui.job-brief/2",
        ],
        refuses: jobBriefRefusal,
      },
    ],
  },
  decisions: DECISIONS,
  scout: SCOUT,
  scene: {
    // The routine's answer to a study reflection (`<date>_<session>_<id>`),
    // `-2` and on for a second reflection under one name.
    folder: "scene",
    name: /^scene-\d{4}-\d{2}-\d{2}_[a-z0-9-]{1,40}_[0-9A-Za-z-]{1,8}(-\d+)?\.json$/,
    schema: "some-ui.routine-scene/1",
  },
  drama: {
    // The routine's answer to a drama prompt, named as the prompt is.
    folder: "drama",
    name: /^drama-\d{8}T\d{9}Z\.json$/,
    schema: "some-ui.routine-drama/1",
  },
  run: {
    // What one run of a routine did, named for the routine and when it
    // started (UTC): what it found, what it added, and what went wrong.
    folder: "run",
    name: /^run-[a-z]{1,20}-\d{8}T\d{6}Z\.json$/,
    schema: "some-ui.routine-run/1",
  },
  opened: {
    // Which of the routine's lessons any of the phones has opened, names only, as
    // home filed them.
    folder: "opened",
    name: /^opened-\d{8}T\d{9}Z\.json$/,
    schema: "some-ui.routine-opened/1",
  },
  leetype: {
    // A LeetType session file, under the name the phone holds it by
    // (`t<thread>-<NN>-<slug>.json`, the Drive SOP's), wrapped with its schema.
    folder: "leetype",
    name: /^t\d{1,3}-\d{2}(-[a-z0-9]{1,30}){1,12}\.json$/,
    schema: "some-ui.leetype-session/1",
  },
  "leetype-log": {
    // One finished LeetType session, as home holds it, named for the
    // phone's id for it; `.r<n>` and on if home holds more of it later.
    folder: "leetype-log",
    name: /^log-[A-Za-z0-9_-]{1,64}(\.r\d{1,4})?\.json$/,
    schema: "some-ui.leetype-log/1",
  },
  index: {
    // Home's bookkeeping for one routine, computed from what home holds after
    // a pass, named for the routine and when home filed it: a new name each
    // time it changes, so the newest is the greatest name.
    folder: "index",
    name: /^index-[a-z]{1,20}-\d{8}T\d{9}Z\.json$/,
    schema: "some-ui.routine-index/1",
    refuses: indexRefusal,
  },
  transcript: {
    // What home heard in one voice note, named for the note's id and home's
    // number for the transcript, so a better model's goes under a new name.
    folder: "transcript",
    name: /^transcript-[A-Za-z0-9_.:-]{1,64}-[1-9]\d{0,18}\.json$/,
    schema: "some-ui.voice-transcript/1",
    refuses: transcriptRefusal,
  },
  spoken: {
    // What home heard in a note said with Speak, numbered as a transcript is:
    // one said again to be about the app, or not, goes under the next number.
    folder: "spoken",
    name: /^spoken-[A-Za-z0-9_.:-]{1,64}-[1-9]\d{0,18}\.json$/,
    schema: "some-ui.voice-transcript/1",
    refuses: spokenRefusal,
  },
  reflection: {
    // One written reflection, as home keeps it, named for the phone's id.
    folder: "reflection",
    name: /^reflection-[A-Za-z0-9_-]{1,64}\.json$/,
    schema: "some-ui.reflection/1",
    refuses: reflectionRefusal,
  },
  prompt: {
    // The next scene's prompt, as home keeps it, named for its stamp as the
    // drama that answers it is.
    folder: "prompt",
    name: /^drama-\d{8}T\d{9}Z\.prompt\.json$/,
    schema: "some-ui.drama-prompt/1",
    refuses: promptRefusal,
    // MB2: the rest of the family of asks for a routine (C2561), each named
    // for its stamp, so the routine it is for finds it in the listing it
    // reads anyway: a Rust Rounds ask (RR36, RR34).
    also: [
      {
        folder: "prompt",
        name: RUST_ASK_NAME,
        schema: "some-ui.rust-ask/1",
        refuses: rustAskRefusal,
      },
      // The paste a `try` ask is about, put by home with the ask (C2561).
      {
        folder: "prompt",
        name: RUST_PASTE_NAME,
        schema: "some-ui.rust-paste/1",
        refuses: rustPasteRefusal,
      },
    ],
  },
  feedback: {
    // A note on an episode, as home keeps it (SFEED6).
    folder: "feedback",
    name: /^feedback-[A-Za-z0-9_-]{1,64}\.json$/,
    schema: "some-ui.episode-note/1",
    refuses: feedbackRefusal,
  },
  pickup: {
    // A Studio take the owner moved to ready for pickup, as home files it,
    // named for the take's id and that move's number (CONVEYOR3).
    folder: "pickup",
    name: /^pickup-[A-Za-z0-9_.:-]{1,64}-[1-9]\d{0,18}\.json$/,
    schema: "some-ui.take-pickup/1",
    refuses: pickupRefusal,
  },
  picked: {
    // The routine's answer to a pickup: the issue it filed the take as,
    // named as the pickup it answers is (CONVEYOR3).
    folder: "picked",
    name: /^picked-[A-Za-z0-9_.:-]{1,64}-[1-9]\d{0,18}\.json$/,
    schema: "some-ui.take-picked/1",
    refuses: pickedRefusal,
  },
  snips: {
    // A capture's list of snips, its manifest as home fetched it with the
    // bundle, named for the commit and the run that captured it: records, never a picture (SNIPS2, #3116).
    folder: "snips",
    name: /^snips-[0-9a-f]{40}-[1-9]\d{0,19}\.json$/,
    schema: "some-ui.snips/1",
    refuses: snipsRefusal,
  },
  deploy: {
    // An ask that home deploy a release (README, "The deploy relay").
    folder: "deploy",
    name: DEPLOY_NAME,
    schema: "some-ui.deploy-wanted/1",
    refuses: deployWantedRefusal,
  },
  deployed: {
    // Home's word on a deploy it ran.
    folder: "deployed",
    name: DEPLOYED_NAME,
    schema: "some-ui.deploy-applied/1",
    refuses: deployAppliedRefusal,
  },
  "quickfire-key": {
    // The answers of a Quickfire set, which the routine alone reads until the
    // set's week is over (`roles.ts`; paulgsc/some-ui#4469).
    folder: "quickfire-key",
    name: /^quickfire-key-\d{4}-w\d{2}-[a-z]{1,20}(-[2-7])?\.json$/,
    schema: "some-ui.quickfire-key/1",
    refuses: quickfireKeyRefusal,
  },
  outcome: {
    // What the mail pass read of one reply to an application,
    // named for its event id, for home to add to the application's record
    // (#3789).
    folder: "outcome",
    name: OUTCOME_NAME,
    schema: "some-ui.job-outcome/1",
    refuses: outcomeRefusal,
    // MB2: the rest of the family of jobs events read from mail (C1940),
    // each a file per message: an application a board's confirmation
    // records, and a reply that waits but answers none the pass can name;
    // and one per step, what the owner's mail showed of a step past its day.
    also: [
      {
        folder: "outcome",
        name: APPLIED_NAME,
        schema: "some-ui.job-application/1",
        refuses: applicationRefusal,
      },
      {
        folder: "outcome",
        name: WAITING_NAME,
        schema: "some-ui.job-waiting/1",
        refuses: waitingRefusal,
      },
      {
        // JOBMAIL-ACT: a step the owner left owed past its day, settled from their mail.
        folder: "outcome",
        name: STEP_NAME,
        schema: "some-ui.job-step/1",
        refuses: stepRefusal,
      },
      {
        // What a message says of an appointment an ask led to (#4550).
        folder: "outcome",
        name: BOOKING_NAME,
        schema: "some-ui.job-booking/1",
        refuses: bookingRefusal,
      },
      {
        // News that an application goes on, asking nothing (#4607, C3099).
        folder: "outcome",
        name: GOING_ON_NAME,
        schema: "some-ui.job-going-on/1",
        refuses: goingOnRefusal,
      },
      {
        // What ties an email to others, as codes (#4720, C3178).
        folder: "outcome",
        name: TIES_NAME,
        schema: "some-ui.job-ties/1",
        refuses: tiesRefusal,
      },
      {
        // A job a board suggested by email, not applied to (#4721).
        folder: "outcome",
        name: SUGGESTION_NAME,
        schema: "some-ui.job-suggestion/1",
        refuses: suggestionRefusal,
      },
    ],
  },
}

/** The rules of the folder a path names, or `null` for one there is not. */
export function rulesOf(folder: string | undefined): FolderRules | null {
  return isFolder(folder) ? FOLDERS[folder] : null
}

function isFolder(text: string | undefined): text is Folder {
  return text !== undefined && Object.hasOwn(FOLDERS, text)
}
