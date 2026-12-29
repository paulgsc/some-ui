/**
 * What the phone knows about how studying is going, as files for an agent
 * (Claude, ChatGPT) to read, handed to Android's share sheet so the person
 * picks where they go (Drive, say); nothing here sends anything anywhere.
 *
 * One share, `shareAgentExport`: everything, as one `context.json` (this
 * phone's sessions, those that left it for home among them, each with its
 * reflections and path counts, stops, soundbites and the read-aloud practice
 * record) and every recording beside it. The
 * reflections that went out read as shared once the person says they arrived
 * (`handOff`). On a paired phone, what home holds of these sessions' notes is
 * read first and goes beside this phone's own (`home-link/notes-for-export`,
 * C3016): what left the phone since, and what the other phone noted of them.
 * Written reflections reach the routine from home through the
 * Jobs mailbox (LA24).
 *
 * The `agent` case of the hand-off family (`HandOff`, `@some-ui/core-utils`,
 * RR35), whose return is "it arrived" (`handOff`), not which model read it.
 *
 * SEX1 (promise, Change-Kind: defect, #4465):
 * - Claim: each stop, written reflection, session's quick answers and count
 *   of a session the export lists that this phone or its paired home holds is
 *   in it once, under that session, or the export and the screen say home
 *   didn't give all it has (`fromHome`).
 * - Family: what it is × where it is (this phone, home alone, both, leaving as
 *   the export is made) × which phone noted it × the id it names its session by
 *   × home answering, failing, away or held away, or none paired × the app in
 *   front or gone to the background as the export is made.
 * - Tolerance: of what home holds, the stops, answers and reflections written
 *   first, past what this phone's copies have room for (`COPIES`) or home gives
 *   (its newest 1,000 reflections), aren't in it, nor is a note under an id
 *   neither it nor this phone names the session by; the file says so. A
 *   session's quick answers are the set NRB1 shows, but that on a phone too full
 *   to note home's id for the session, those taken back here can be in it as the
 *   other phone gave them. Of a session's counts it has this phone's, the last
 *   counted where it has them under two ids, else the last to reach home. What
 *   its person let go on this phone isn't in it.
 * - Proof: `index.test.ts`, and `lib/home-link/__tests__/session-notes-shown.test.tsx`
 *   through the app's own wiring.
 *
 * Phone-only: rendered only in the device build, so no other profile ships it
 * (`build.paths.ts`).
 */
import {
  extensionOf,
  jsonOf,
  localStorageOrNull,
  openKept,
  handOffTitle,
} from "@some-ui/core-utils"
import type { SessionSummary } from "@some-ui/leetype"
import type { Soundbite, SoundbiteStore } from "@some-ui/soundbites"
import type {
  LensRecordExport,
  PracticeRecord,
  ReadAloudFeedback,
} from "@some-ui/topik"
import type { Missing } from "@some-ui/voice-capture"
import { gathered } from "@some-ui/voice-capture"

import { readNotesForExport } from "@/lib/home-link/notes-for-export"
import type { NamedSession } from "@/lib/home-link/session-notes"
import { homeIdsHere, nameSessionNotes } from "@/lib/home-link/session-notes"
import { askAudio, homeHasNoSound } from "@/lib/home-link/voice-audio"
import { foreignValue } from "@/lib/intent/foreign"
import type { LeetypeTake, LeetypeTakeNote } from "@/lib/leetype-takes"
import { leetypeTakesForExport } from "@/lib/leetype-takes"
import type { LensTake } from "@/lib/lens-takes"
import { lensTakesForExport } from "@/lib/lens-takes"
import { reflectionAudio } from "@/lib/reflection-voice"
import type { Reflection } from "@/lib/session-reflection"
import {
  inOrder,
  inView,
  QUESTIONS,
  reflections,
} from "@/lib/session-reflection"
import type { PathCounts, Stop } from "@/lib/session-stop"
import {
  allPathCounts,
  allStops,
  pathCountsIn,
  REASONS,
  stopsAtHome,
} from "@/lib/session-stop"
import type { SharedFile, ShareWait } from "@/lib/share-files"
import { atSheet, shareFiles } from "@/lib/share-files"
import { atHomeAs } from "@/lib/study-sessions/at-home"
import { ownStudySessions } from "@/lib/study-sessions/own"
import type { SessionRecord } from "@/lib/tenant"

import type { Note, OfSession } from "./of-session"
import { ofSession } from "./of-session"

type Gathered = ReturnType<typeof gathered>

type SoundbiteReader = Pick<SoundbiteStore, "list" | "audio">

const READ_ALOUD_PRACTICE =
  "`readAloudPractice` is the read-aloud drill's practice record: for each of the 60 most recent days that had any (a day without practice has no entry, and an old day stays until 60 newer ones replace it), and in `totals` for all time, the reps read to the end, the sets finished and the practice they are credited with (a nominal time per rep, not the clock). All zeros means nothing was recorded or the stored record could not be read, which the app cannot tell apart; null means the app could not load the drill at all."

const READ_ALOUD_FEEDBACK =
  "`readAloudFeedback` is what the learner said at the end of read-aloud sittings, as two separate answers: `tooEasy` (they want harder sentences) and `tooManyRepeats` (they want more variety), each with `at`, when they gave it (ISO), or null if they have not. They can give either, both or neither. An answer stays on the phone until they take it back, so read its `at` against the date of the session it comes with. The whole field is null when they gave neither, or the app could not read them. Neither answer moves their level, and a stuck report is not one of them."

const GRAMMAR_LENS = [
  "`grammarLens` is the grammar-lens session's record (`grammarLens.entries`): one entry per item, most recent last. The entries stay on the phone: this file is a copy.",
  "An item asked about one `line` of a read-aloud set (its id; the line itself is in the set) by showing a pick (choose the word's form), a judge with a misform in place (find the wrong word), or a judge as written (nothing wrong). `session` is when its grammar-lens session began, `shownAt` and `closedAt` when the item was shown and closed (ISO).",
  '`cue` is how the line it answered was given: "glyph" read (also a cue meant to be heard that could not be), "audio" heard, "both", or null for none. `answer` is the form picked, the word tapped as it was shown, or "looks right"; `shown` names the mistake-catalogue entries the item showed, `chosen` the one picked if the learner fell for it, and `expired` an item left unanswered for two minutes.',
  "`answerMs` is the time from its showing to its answer, its pauses left out, and `rushed` whether that was faster than reading the line, and the cue when it was read, at twice the level's rate. `racing` means three of five answers in the session were rushed by then; it stays so, and `grammarLens.sessions` says it per session. Weigh a racing session's entries less.",
  'After a miss, `stepDown` lists easier questions on the same line, each with its `rung` (4 tense, 3 subject or object, 2 where the ending starts, 1 the verb), `kind`, the `word` it named if any, the `answer` as text (a word, a cut such as 가|요, or a tense) and whether it was right; `end` says how it stopped ("right", "ran-out", "skipped", "expired", or "left" when the session ended during it) and `floor` the rung that came right first (0 when it ran out, else null). `situation` is the optional "when would someone say this" pick and whether it matched the author\'s.',
  "`take` is the learner's recordings of the line after its reveal (`lensTakes`): how many were kept, the last one's length (`lastMs`), and whether they heard the line before the first (`heardFirst`); null when they made none.",
  "Use it to choose the next deck's misforms, cues and level. Null means the app could not load the record; no entries, that the phone held none it could read.",
].join(" ")

const LENS_TAKES =
  "`lensTakes` are the learner's own recordings of a grammar-lens line read aloud, made after its reveal, newest first, those they kept as their reading (one they recorded again or set aside is not here): which `line`, when (`takenAt`, ms since the epoch), how long, and the audio as the file named in `file` (null: the audio could not be read, here or from the learner's home server). Nothing graded them. On a phone paired with that server, each goes there to be kept, and its audio then leaves the phone. The phone lists at most 40, each at most 30 seconds. This file is a copy. Listen for how the line is read, beside its `grammarLens` entries. Null means the app could not read them."

const LEETYPE_ANSWERS =
  "`leetypeAnswers` are the learner's spoken answers in LeetType's phone sessions (Def. 9.5 of docs/canon/complexity-witness-canon.typ), newest first: for each, the session file and its record screen (`file`, `screen`), the one-sentence `prompt`, the `rubric` shown only after answering, the points the learner ticked (`ticks`: their own reading of it, never a grade), and either the take's audio as the file named in `audio` (null: no take, or its audio could not be read, here or from the learner's home server) or, where they could not speak, the `typed` answer. `leetypeTakes` lists every take kept as an answer's, with or without an answer noted (the app closed before the ticks); one the learner recorded again or set aside is not here, nor is the note of what it answered. On a phone paired with that server, each goes there to be kept, and a take's audio then leaves the phone. The phone lists at most 40 of each, each take at most 60 seconds. This file is a copy. The weekly review reads them: what the learner can now explain, what they still cannot, and which readings to place. Null means the app could not read them."

const LEETYPE_SESSIONS =
  "`leetypeSessions` says how each LeetType session went, in the order they started, derived from the phone's session log (Prop. 9.4 of docs/canon/complexity-witness-canon.typ) and carrying none of its events: the log itself stays on the phone, which sends a copy of each finished session to a paired home, and is never here. For each: the session file (`file`), the `form` (full, or short: one incident and its take), when it started, and how it `ended` (\"declared\": it reached its end; \"left\": the learner left at a round boundary; null: neither yet). `rounds` are the rounds first picked in that session, each with its whole funnel so far, later sessions included: the first `picked` answer (correct, incorrect or abstained), whether that was a struggle (`struggled`: not correct, or slow), the readings `placed` for it after a struggle, what was done with them (`reading`: opened, saved, read or skipped, each with its reading), the returns played (`returned`, each answer with whether it was slow and whether it was `assisted`: the round's answer was shown since its last struggle, by a take's rubric, the round's worked confirmation, or the reveal of a correct, unhurried pick or return of it), and whether the round is `solved`: a correct, unhurried pick, or such a return unassisted, since its last struggle, replays included (as the phone's end screen counts parked rounds, except that an assisted return takes a round off the end screen and is still unsolved here, and a struggle left on its reveal when the app closed is unsolved here). `replays` are rounds played again after their first pick; a replay's own answer changes nothing, and the readings and returns after it join the round's funnel. `spoken` lists the spoken answers: passed, recorded or typed, and `strong` when the ticks reached what the screen asks. Null means the app could not read the log."

const LEETYPE_ROUND_LEDGER =
  "`leetypeRoundLedger` is what an earlier build kept about Def. 1.7 rounds (the round ledger, retired with those rounds in some-ui #1941), exactly as stored and still on the phone so that it is not lost; null when the phone holds none or could not read it."

const STOPS =
  "`stops` are the times a session was stopped before its end, each with when (`stoppedAt`), how far in (`elapsedMs` of `plannedMs`, in `scene`), `via` a tap on \"Got to go\" or leaving (`left`: the app went to the background, or Android's back button or a link in the app closed the session's screen), the optional `reason` (`legend` reads it) and where it was given (`reasonFrom`), and `outcome` (open, resumed, done or lapsed, as of `settledAt`). Not every departure is a stop: one the learner was back from within a minute (a glance), and a tap taken back before leaving (\"Oops, keep going\"), are deleted, and `paths` counts them instead. A phone once kept only its newest 20 stops, so an old session can show none; and on a phone paired with the learner's home server each goes there to be kept, and the stops of sessions no longer on the phone then leave it past the newest 50; those of the sessions listed here are the phone's and that server's together (`fromHome`). `sessionCreatedAt` is when its session was made and `homeSessionIds` that server's ids for it, when known."

const PATHS =
  '`paths` counts, for one session, what the stops cannot show: `opens`, how many times the session\'s screen opened while it was unfinished, the first time included, or, of a scheduled one with no stop to pick up or close, its first Play (more than one means it was left and reopened); `glances`, departures the learner was back from within a minute; `takenBack`, "Got to go" taps taken back before leaving ("Oops, keep going"); and `pickUps`, stops picked up again (each also reads `resumed`). They are counted from the first app version that counted them; null means none were counted for that session, or, for an old one, that it was dropped when a phone kept only the 20 sessions counted most recently. Those of a session no longer on the phone can have left it once the learner\'s home server had them, and are then read from there (`fromHome`); of a session counted on two phones, those are one phone\'s. A departure the app could not see (the app crashing while on screen) leaves no stop and no glance, only one more `opens` once the session is reopened, and it then starts from the beginning.'

const FROM_HOME =
  "`fromHome` says which of these the learner's home server, which keeps what each of their phones noted, gave whole for this export: `reflections`, the written ones; `stopsAndAnswers`; and `counts`, the `paths`. Where true, what had left this phone, or another phone noted of a session listed here, is here too, but for the oldest past what that server gives at once and this phone has room to read back, and a note that server keeps under an id this phone doesn't know for the session. Where false, some may be missing. The whole field is null when there is no such server."

const ABOUT = [
  "Exported from the some-ui study app on the learner's phone, for an agent helping them.",
  "Use it to answer two questions:",
  "1. How should the next lesson be shaped, given the sessions, how they went (each session's reflections) and why they stopped early (stops)?",
  "2. Where does the app get in the way on the phone: friction, blockers, anything that kept a session from happening or finishing? Soundbites are the learner speaking, often about exactly that.",
  "Each soundbite's and voice reflection's audio is a separate file, named in its `file`; a soundbite's `context.source` says what the learner tapped to record it.",
  "A recording with no file isn't in this export: neither this phone nor the learner's home server gave its audio just then. With `onHome: true` it had left the phone for that server, which keeps it unless it was deleted (`deletedAt`) or that server has lost its audio.",
  STOPS,
  PATHS,
  "The counts of a session this phone doesn't list are in `pathsWithoutSession`.",
  FROM_HOME,
  READ_ALOUD_PRACTICE,
  READ_ALOUD_FEEDBACK,
  GRAMMAR_LENS,
  LENS_TAKES,
  LEETYPE_ANSWERS,
  LEETYPE_SESSIONS,
  LEETYPE_ROUND_LEDGER,
].join("\n")

/** Said only where some are left out. */
const SESSIONS_LACKING =
  "`sessionsLacking` is how many finished sessions had left the phone for the learner's home server and are not in `sessions`, since that server didn't give them just then, or the phone is no longer paired with it; one deleted there since may be counted. What the phone still keeps about them is in `reflectionsWithoutSession`, `pathsWithoutSession` and `stops`."

function soundbiteFile(bite: Soundbite): string {
  return `soundbite-${bite.id}.${extensionOf(bite.mimeType)}`
}

/**
 * The take's file, named for its line, cut short: a line id has no length
 * bound, and a name past the filesystem's would fail the whole share.
 * `context.json` carries the full id.
 */
function lensTakeFile(take: LensTake): string {
  const line = take.line.slice(0, 48)
  return `lens-take-${line}-${take.id.slice(0, 8)}.${extensionOf(take.mimeType)}`
}

/** A LeetType take's file, named as a lens take's is: its prompt, cut short. */
function leetypeTakeFile(take: LeetypeTake): string {
  const about = take.line.replace(/[^\w.-]+/g, "-").slice(0, 48)
  return `leetype-take-${about}-${take.id.slice(0, 8)}.${extensionOf(take.mimeType)}`
}

/** Without `scenes` and `layout`: playback wiring, not what was studied. */
function summary(
  session: SessionRecord
): Omit<SessionRecord, "scenes" | "layout"> {
  const { scenes: _scenes, layout: _layout, ...rest } = session
  return rest
}

/**
 * `2026-10-10_morning-drama_e7b06a1f`: findable in a folder of them. The id
 * part is the session id's last 8 letters, digits or `-`, its random part
 * (`newSessionId`); AE1 (`index.test.ts`) holds it.
 */
function reflectionsBase(
  sessionId: string,
  session: SessionRecord | undefined,
  fallbackDate: string
): string {
  const date = (
    session?.completedAt ??
    session?.updatedAt ??
    fallbackDate
  ).slice(0, 10)
  const name = (session?.name ?? "session")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
  const id = sessionId.replace(/[^A-Za-z0-9-]/g, "").slice(-8)
  return `${date}_${name || "session"}_${id}`
}

/** A voice note's file, named for where in the session it was said. */
function voiceFile(
  base: string,
  reflection: Reflection,
  mimeType: string
): string {
  const at =
    reflection.atMs === null
      ? "after"
      : `${String(Math.floor(reflection.atMs / 60_000)).padStart(2, "0")}m${String(
          Math.floor(reflection.atMs / 1000) % 60
        ).padStart(2, "0")}s`
  return `${base}_voice-${at}-${reflection.id.slice(0, 6)}.${extensionOf(mimeType)}`
}

/** One reflection as written out; `file` only for a voice note with its audio. */
function written(
  reflection: Reflection,
  file: string | null
): Record<string, unknown> {
  // How home tells the session is home's to read alone.
  const {
    body,
    sessionCreatedAt: _made,
    homeSessionIds: _ids,
    ...rest
  } = reflection
  return body.kind === "voice"
    ? { ...rest, ...body, file }
    : { ...rest, ...body }
}

type Written = {
  /** Each session's reflections as written out, by session ID. */
  bySession: Map<
    string,
    { base: string; entries: Array<Record<string, unknown>> }
  >
  /** The voice notes' audio, named as their entries say. */
  files: Array<SharedFile>
  /** The reflections that went out whole: the ones a hand-off may let go. */
  sent: Array<string>
}

/**
 * `kept` as written out, per session, with the voice notes' audio beside
 * them, home's where this phone has none. A voice note whose audio neither
 * gives is written with `file: null` and is not in `sent`, so it never counts
 * as gone out (SHL1).
 */
async function writeOut(
  kept: ReadonlyArray<Reflection>,
  sessions: ReadonlyArray<SessionRecord>,
  exportedAt: string,
  home: Gathered
): Promise<Written> {
  const out: Written = { bySession: new Map(), files: [], sent: [] }
  for (const reflection of inOrder(kept)) {
    // Recorded again or set aside: kept on the phone and home, not shared
    // as the session's (D2, D3), so a hand-off never lets it go either.
    if (!inView(reflection)) continue
    const { sessionId } = reflection
    let group = out.bySession.get(sessionId)
    if (!group) {
      group = {
        base: reflectionsBase(
          sessionId,
          sessions.find((s) => s.id === sessionId),
          exportedAt
        ),
        entries: [],
      }
      out.bySession.set(sessionId, group)
    }
    let file: string | null = null
    let whole = true
    if (reflection.body.kind === "voice") {
      const gone = reflection.body.deletedAt !== undefined
      const audio = gone
        ? null
        : await home.audio(reflection.id, reflectionAudio().get(reflection.id))
      whole = audio !== null
      if (audio !== null) {
        file = voiceFile(group.base, reflection, reflection.body.mimeType)
        out.files.push({ name: file, data: audio })
      }
    }
    group.entries.push(written(reflection, file))
    if (whole) out.sent.push(reflection.id)
  }
  return out
}

/**
 * The read-aloud practice record, loaded only when a share asks for it so
 * the applet stays out of the main bundle; null if it can't be.
 */
async function readAloudPractice(): Promise<PracticeRecord | null> {
  try {
    const { readAloudPracticeRecord } = await import("@some-ui/topik")
    return readAloudPracticeRecord()
  } catch {
    return null
  }
}

async function readAloudFeedback(): Promise<ReadAloudFeedback | null> {
  try {
    const { readAloudFeedbackForExport } = await import("@some-ui/topik")
    return readAloudFeedbackForExport()
  } catch {
    return null
  }
}

/** The learner's takes of lens lines, and a read of each one's audio; null if unreadable. */
function lensTakes(): ReturnType<typeof lensTakesForExport> | null {
  try {
    return lensTakesForExport()
  } catch {
    return null
  }
}

/** LeetType's answer notes and takes, and a read of each take's audio; null if unreadable. */
function leetypeTakes(): ReturnType<typeof leetypeTakesForExport> | null {
  try {
    return leetypeTakesForExport()
  } catch {
    return null
  }
}

/** How each LeetType session went, from the phone's session log; null if unreadable. */
async function leetypeSessions(): Promise<Array<SessionSummary> | null> {
  try {
    const { createSessionLogStore, summariesOf } =
      await import("@some-ui/leetype")
    const store = createSessionLogStore()
    return store.readOnly ? null : summariesOf(store.getSnapshot().log)
  } catch {
    return null
  }
}

const ROUND_LEDGER_KEY = "leetype:ledger"

/** The retired round ledger's stored value, as stored, so it is not lost (#1941). */
function leetypeRoundLedger(): unknown {
  // Read whatever it holds: JSON as JSON, anything else as the text.
  return openKept<unknown>(
    localStorageOrNull(),
    ROUND_LEDGER_KEY,
    (raw) => {
      const stored = jsonOf(raw)
      return { value: stored === undefined ? raw : stored, whole: true }
    },
    null
  ).value
}

/** The grammar lens's record, loaded as the practice record is; null if it can't be. */
async function grammarLens(): Promise<LensRecordExport | null> {
  try {
    const { lensRecordForExport } = await import("@some-ui/topik")
    return lensRecordForExport()
  } catch {
    return null
  }
}

function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/**
 * What a share put in front of the share sheet. `shared` is only what the
 * sheet says: Android reports it once the person picks an app, even if they
 * then back out of it, so the sessions of the reflections in `sent` read as
 * shared only once the person says they arrived (`handOff`).
 */
type ShareResult = {
  outcome: "shared" | "cancelled"
  sent: ReadonlyArray<string>
}

/**
 * What the whole export put in front of the share sheet: `soundbites` are
 * those that went out, `lens` the grammar-lens entries, `takes` the
 * grammar-lens takes and `leetype` LeetType's answer notes and takes, so
 * the question after it can say what went.
 */
export type AgentExportResult = ShareResult & {
  soundbites: ReadonlyArray<string>
  lens: LensRecordExport["entries"]
  takes: ReadonlyArray<string>
  leetype: {
    notes: ReadonlyArray<string>
    takes: ReadonlyArray<string>
  }
}

/**
 * The person says these arrived: each session whose every reflection in view
 * is among them reads as shared (SHL1). One that went without a recording, or
 * was added to since, doesn't: the mark is the session's, and would say the
 * one left out went too. One home deleted for good has none to go, and holds
 * no session back.
 */
export function handOff(ids: ReadonlyArray<string>, at = new Date()): void {
  const sent = new Set(ids)
  const kept = oncePerSet(reflections.getSnapshot().read).filter(inView)
  const heldBack = new Set(
    kept
      .filter(
        ({ id, body }) =>
          !sent.has(id) &&
          (body.kind !== "voice" || body.deletedAt === undefined)
      )
      .map(({ sessionId }) => sessionId)
  )
  const sessionIds = kept
    .filter(({ id, sessionId }) => sent.has(id) && !heldBack.has(sessionId))
    .map(({ sessionId }) => sessionId)
  if (sessionIds.length > 0) reflections.markShared(sessionIds, at)
}

/** `takes` with their audio, home's where this phone gives none; null where neither does. */
async function withHome<T extends { id: string; deletedAt?: number }>(
  takes: ReadonlyArray<{
    take: T
    audio: () => Promise<Blob | null>
  }>,
  home: Gathered
): Promise<Array<{ take: T; audio: Blob | null }>> {
  const out: Array<{ take: T; audio: Blob | null }> = []
  for (const { take, audio } of takes)
    out.push({
      take,
      audio:
        take.deletedAt === undefined
          ? await home.audio(take.id, audio())
          : null,
    })
  return out
}

/** Each set of answers in `read` once: a session known by two ids shows its set under both. */
function oncePerSet(
  read: ReadonlyArray<Reflection>
): ReadonlyArray<Reflection> {
  const ids = new Set<string>()
  return read.filter(({ id }) => !ids.has(id) && ids.add(id).has(id))
}

/**
 * `read` under the ids its sessions are listed by (`of`), with one set of
 * answers a session: the one that shows under that very id, before one home
 * keeps under another that no set names yet.
 */
function asListedOnce(
  { asListed }: OfSession,
  read: ReadonlyArray<Reflection>
): ReadonlyArray<Reflection> {
  const isSet = ({ body }: Reflection): boolean => body.kind === "answers"
  const answered = new Set(read.filter(isSet).map(({ sessionId }) => sessionId))
  return read.flatMap((each) => {
    const listed = asListed(each)
    if (listed === each || !isSet(each)) return [listed]
    if (answered.has(listed.sessionId)) return []
    answered.add(listed.sessionId)
    return [listed]
  })
}

/**
 * What this phone knows of home's ids for its sessions: by its own notes, its
 * copy receipt, and, of one that left it for home, the id it left under.
 */
function namesHere(sessions: ReadonlyArray<NamedSession>): Array<Note> {
  const homeIds = homeIdsHere(localStorageOrNull(), sessions)
  return [
    ...sessions.map(({ id }) => ({
      sessionId: id,
      homeSessionIds: homeIds(id),
    })),
    ...allStops(),
    ...allPathCounts(),
    ...reflections.getSnapshot().kept,
  ]
}

/**
 * The reflections there are to read of the listed sessions (`of`), home's
 * beside this phone's own, each under the id its session is listed by, and
 * this phone's own on any other. `before` are its own before home was asked:
 * a written one that has left since, home holding it, is in neither the list
 * nor home's copy of what the list lacks.
 */
function reflectionsOf(
  of: OfSession,
  before: ReadonlyArray<Reflection>
): ReadonlyArray<Reflection> {
  const { listedAs } = of
  const { kept, read, letGo } = reflections.getSnapshot()
  const ids = new Set(read.map(({ id }) => id))
  const left = before.filter(
    ({ id, body }) => body.kind === "text" && !ids.has(id) && !letGo.has(id)
  )
  // On another, this phone's own even where home's stands in its place.
  const own = new Set(kept.filter((each) => listedAs(each) === null))
  const shown = [...read, ...left].filter(
    (each) => listedAs(each) !== null || own.delete(each) || left.includes(each)
  )
  return oncePerSet(asListedOnce(of, [...shown, ...own]))
}

/** Every stop of a listed session (`of`), home's beside this phone's own, and its own of any other, newest first. */
const stopsOf = ({ listedAs, asListed }: OfSession): ReadonlyArray<Stop> =>
  [...allStops(), ...stopsAtHome().filter((stop) => listedAs(stop) !== null)]
    .map(asListed)
    .sort((a, b) => b.stoppedAt.localeCompare(a.stoppedAt))

/**
 * One count a listed session (`of`), this phone's own before the last of
 * `atHome`, home's; and this phone's own of any other.
 */
function countsOf(
  { listedAs, asListed }: OfSession,
  atHome: ReadonlyArray<unknown>
): ReadonlyArray<PathCounts> {
  const theirs = pathCountsIn(atHome).filter((each) => listedAs(each) !== null)
  const by = new Map(
    // Home gives them oldest first and this phone newest; the last here stands.
    [...theirs, ...allPathCounts().reverse()]
      .map(asListed)
      .map((each) => [each.sessionId, each])
  )
  return [...by.values()]
}

/** Opens the share sheet with everything, reflections nested per session. */
export async function shareAgentExport(
  soundbites: SoundbiteReader,
  now: () => Date = () => new Date(),
  wait?: ShareWait,
  /** Told what it goes without as its sheet opens, however that then ends (SHL1). */
  opening?: (missing: Missing, lacksNotes: boolean) => void
): Promise<AgentExportResult> {
  const audio = new Map<string, Blob>()
  const home = gathered(askAudio, homeHasNoSound)
  // One let go (D3) is kept, but out of what an agent reads.
  const bites = (await soundbites.list()).filter(
    (bite) => bite.standing !== "set-aside"
  )
  for (const bite of bites) {
    if (bite.deletedAt !== undefined) continue
    const blob = await home.audio(bite.id, soundbites.audio(bite.id))
    if (blob) audio.set(bite.id, blob)
  }
  const before = reflections.getSnapshot().kept
  const notes = await readNotesForExport()
  const { sessions, lacking } = await ownStudySessions()
  // First, so a set given just now is one with home's of its session (NRB1).
  const named = sessions.map((session): NamedSession => ({
    id: session.id,
    createdAt: session.createdAt,
    homeId: atHomeAs(session)?.homeId,
  }))
  nameSessionNotes(localStorageOrNull(), named)
  const of = ofSession(
    sessions.map(({ id }) => id),
    namesHere(named)
  )
  const counts = countsOf(of, notes?.counts ?? [])
  // The record before the takes: a take kept in between is then exported
  // without its count, and its entry, rewritten, differs from the one sent
  // and stays for the next export; the other way round, the entry would go
  // and the take would stay behind.
  const lens = await grammarLens()
  const spoken = lensTakes()
  const takes = spoken === null ? null : await withHome(spoken, home)
  const answers = leetypeTakes()
  const leetype =
    answers === null
      ? null
      : { ...answers, takes: await withHome(answers.takes, home) }
  const leetypeAudio = new Map(
    (leetype?.takes ?? []).flatMap(({ take, audio: blob }) =>
      blob ? [[take.id, leetypeTakeFile(take)] as const] : []
    )
  )
  const exportedAt = now().toISOString()
  const { bySession, files, sent } = await writeOut(
    reflectionsOf(of, before),
    sessions,
    exportedAt,
    home
  )
  const context = JSON.stringify(
    {
      about: lacking === 0 ? ABOUT : `${ABOUT}\n${SESSIONS_LACKING}`,
      exportedAt,
      timeZone: timeZone(),
      // How the codes below read on screen.
      legend: { reflectionQuestions: QUESTIONS, stopReasons: REASONS },
      sessions: sessions.map((session) => ({
        ...summary(session),
        reflections: bySession.get(session.id)?.entries ?? [],
        paths: counts.find((each) => each.sessionId === session.id) ?? null,
      })),
      ...(lacking === 0 ? {} : { sessionsLacking: lacking }),
      // Reflections on a session this phone holds none of: deleted or let
      // go, or another phone's, under home's id for it.
      reflectionsWithoutSession: [...bySession]
        .filter(([id]) => !sessions.some((s) => s.id === id))
        .flatMap(([sessionId, { entries }]) =>
          entries.map((entry) => ({ sessionId, ...entry }))
        ),
      pathsWithoutSession: counts.filter(
        (each) => !sessions.some((s) => s.id === each.sessionId)
      ),
      stops: stopsOf(of),
      fromHome: notes === null ? null : notes.gave,
      readAloudPractice: await readAloudPractice(),
      readAloudFeedback: await readAloudFeedback(),
      grammarLens: lens,
      lensTakes:
        takes?.map(({ take, audio: blob }) => ({
          ...take,
          file: blob ? lensTakeFile(take) : null,
        })) ?? null,
      leetypeAnswers:
        leetype?.notes.map((note: LeetypeTakeNote) => ({
          ...note,
          audio:
            note.take === null ? null : (leetypeAudio.get(note.take) ?? null),
        })) ?? null,
      leetypeTakes:
        leetype?.takes.map(({ take }) => ({
          ...take,
          audio: leetypeAudio.get(take.id) ?? null,
        })) ?? null,
      leetypeSessions: await leetypeSessions(),
      leetypeRoundLedger: leetypeRoundLedger(),
      // `file: null`: neither this phone nor home gave its audio (SHL1).
      soundbites: bites.map((bite) => ({
        ...bite,
        file: audio.has(bite.id) ? soundbiteFile(bite) : null,
      })),
    },
    null,
    2
  )
  const outcome = await foreignValue({
    outcome: shareFiles(
      "agent-export",
      handOffTitle({ purpose: "agent" }),
      [
        { name: "context.json", data: context },
        ...bites.flatMap((bite) => {
          const blob = audio.get(bite.id)
          return blob ? [{ name: soundbiteFile(bite), data: blob }] : []
        }),
        ...(takes ?? []).flatMap(({ take, audio: blob }) =>
          blob ? [{ name: lensTakeFile(take), data: blob }] : []
        ),
        ...(leetype?.takes ?? []).flatMap(({ take, audio: blob }) =>
          blob ? [{ name: leetypeTakeFile(take), data: blob }] : []
        ),
        ...files,
      ],
      atSheet(wait, () =>
        opening?.(
          home.missing(),
          notes !== null && Object.values(notes.gave).includes(false)
        )
      )
    ),
  })
  // Only those that went with their audio (SHL1).
  return {
    outcome,
    sent,
    soundbites: bites.flatMap(({ id }) => (audio.has(id) ? [id] : [])),
    lens: lens?.entries ?? [],
    takes: (takes ?? []).flatMap(({ take, audio: blob }) =>
      blob ? [take.id] : []
    ),
    leetype: {
      notes: (leetype?.notes ?? []).map(({ id }) => id),
      takes: (leetype?.takes ?? []).flatMap(({ take, audio: blob }) =>
        blob ? [take.id] : []
      ),
    },
  }
}
