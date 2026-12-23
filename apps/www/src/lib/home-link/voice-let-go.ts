/**
 * Lets go of this phone's copies of voice notes on home's word alone: those
 * home holds (`letGoHeld`) and those home deleted for good
 * (`letGoDeleted`). Where each store is told what home holds, so it may
 * make room at its cap, is `./voice-held`; Drive's word, read through home,
 * is the run's (`./voice-run`'s `letGoOnHomesWord`). LG1 governs all three.
 *
 * **LG1: nothing is let go on a third party's word** (HF1, #2176; the
 * owner's frame, `docs/learner-data-authority.md`, "The owner's deployment").
 *
 * - _Claim:_ no share, or share-sheet confirmation ("Did they arrive?",
 *   "They're in Drive"), of a kind the Family names removes an item from
 *   the phone; an
 *   item's audio or record leaves only once home has read it back (`held`,
 *   `letGoHeld`, the clear of finished sessions home holds, and a capped
 *   store making room with what home holds, the session budget's phone-full
 *   offer included: PF1), and a Drive copy is only ever a copy. A Studio take's audio leaves only once home holds it **and** the
 *   owner's choice allows it (HF11, #2401; soundbites' `lib/project/let-go`):
 *   none before they choose, every one under "Let takes go once home has
 *   them", and under "Keep each until Drive has it too" only the one they
 *   tap "Drive has it" on, or one home says Drive has
 *   (`./on-drive`: a Build Journal session's list of Drive's takes, which
 *   home matches by SHA-256; home never reaches Drive). The audio
 *   of a Rust Rounds note, of a take of Rust Rounds' week and of one of the
 *   interview week leaves only once home has answered that note's `PUT` with
 *   the SHA-256 of the very bytes this phone sent (`lib/voice-home/home.ts`'s
 *   `exchangeVoice`), under the pairing this phone holds now (HP1), its take
 *   staying listed and marked as heard from home first (RR6, #3997,
 *   `lib/takes-desk`'s `letGo`); a question's take of the interview week
 *   only once home has said it keeps the recording after the week closed
 *   (IA1, `./interview-audio`).
 * - _Family:_ every share kind (reflections; the study-context export with
 *   its soundbites, grammar-lens entries and takes, and LeetType answers and
 *   takes; Studio takes) and every cap that makes room (soundbites, lens
 *   takes, LeetType takes and answer notes, Studio idea takes, takes with
 *   no scene (ST32), scene notes, and the grammar-lens record, HF5 #2180;
 *   the session budget's offer of the oldest finished session, "Remove
 *   it", #2422), whether the phone
 *   stores the room it makes or not (RM1, `lib/takes-desk/runtime.ts`),
 *   and the audio of each Rust Rounds note (RR6) and of each take of either
 *   week (#3997) home holds, a take still waiting for its week's Send never
 *   among them,
 *   × every home state (held; waiting; unpaired; off the LAN, which the
 *   phone sees alike as not held; held only by the home of another
 *   pairing, a re-paired or reset one, which it sees as not held either:
 *   HP1, `lib/voice-home/model.ts`, which lets nothing go on that pairing's word; a game
 *   bite's own stamp still says it is on home, #2955); for Studio takes, × every
 *   choice (none yet, once home has them, until Drive has it too) × the
 *   owner's "Drive has it" on the take (tapped or not), home's word that
 *   Drive has it (said, not said, or not read) and the share sheet's
 *   "They're in Drive" (said or not), which lets nothing go.
 * - _Proof:_ `lib/jobs/__tests__/runtime.test.ts` ("LG1": home's word lets
 *   a note's audio go, and a file a run missed is filed again with the audio
 *   still on the phone), `lib/agent-export/index.test.ts`
 *   ("LG1": a hand-off marks the session shared and keeps every reflection;
 *   the export lets nothing go), topik's `generate-lesson/index.test.tsx`
 *   ("LG1": an ask removes no scene note), `lib/scene-voice`'s
 *   `runtime.test.ts` ("LG1": `letGo` removes the notes home holds that an
 *   ask home holds carried or that are out of the draft, and no other),
 *   soundbites' `project/__tests__/model.test.ts` ("LG1": a take kept by
 *   Drive stays on the phone; only `home` lets it go),
 *   `project/__tests__/home.test.ts` ("LG1": every choice, home holding the
 *   take; "LG1: on home's word…": none before the choice, and a take home
 *   does not hold never) and `studio/__tests__/studio.test.ts` ("LG1": a
 *   take kept by Drive stays on the phone; "a take home holds (HF11, LG1)":
 *   nothing before the choice, every one on "once home has them", only the
 *   tapped one on "until Drive has it too", none when the choice can't be
 *   kept), `lib/home-link/__tests__/voice-send.test.ts` ("LG1": home's word
 *   is asked for only under "until Drive has it too", and a read that fails
 *   lets nothing go) and `on-drive.test.ts` ("LG1": an answer that is not
 *   home's word is none), and for the caps (HF5) soundbites'
 *   `__tests__/policy.test.ts` and `components/soundbites/index.test.tsx`,
 *   `lib/takes-desk/__tests__/runtime.test.ts`,
 *   `lib/leetype-takes/index.test.ts` and topik's
 *   `adapter/lens-record-store/index.test.ts` (each "HF5": at the cap only
 *   one home holds makes room, and with none held the new one is refused),
 *   and for Rust Rounds' notes and both weeks' takes
 *   `lib/takes-desk/__tests__/audio-leaves.test.ts`
 *   ("LG1 (RR6)": only a note home holds lets its audio go, its take stays
 *   listed and plays from home, and a mark not stored lets nothing go) and
 *   `lib/home-link/__tests__/week-audio.test.ts` ("LG1 (#3997)": each week's
 *   desk, from home's word to a play from home),
 *   and for the session budget
 *   `components/settings/__tests__/device-storage.test.tsx` ("PF1": the
 *   offered session leaves on home's word alone, and stays when home can't
 *   keep it or the pairing moved or can't be read).
 * - _Tolerance:_ on a phone known to be unpaired, the session budget's
 *   offer deletes the session on the person's yes, after saying it can't be
 *   brought back: there is no home, so no one's word but theirs (PF1).
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { dayTakesDesk } from "@/lib/day-takes"
import { phoneGameBites } from "@/lib/game-bites"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { phoneJobs } from "@/lib/jobs"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { letGoDeletedReflections } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { phoneSceneVoice, sceneNotes } from "@/lib/scene-voice"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { studioKeeping } from "@/lib/studio-keeping"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceOf } from "@/lib/voice-home/model"

import { pairing } from "./index"
import { mayLeave } from "./interview-audio"
import { candidates } from "./voice-candidates"
import { heldIds } from "./voice-held"
import { oweMarks } from "./voice-marks-owed"
import { reported } from "./voice-report"

/** Lets go of this phone's copies of one kind's notes that `deleted` names. */
type LetsGoDeleted = (deleted: ReadonlySet<string>) => Promise<boolean>

/**
 * How this phone lets go of its own copy of each kind of note home deleted
 * for good (LA19, HEARD4): each kind's stores, each saying what it keeps.
 */
const DELETED_LETS_GO: Readonly<Record<VoiceOf, LetsGoDeleted>> = {
  studio: async (deleted) => {
    const studio = studioKeeping()
    if (studio === null) return false
    const [, ...desks] = await Promise.all([
      studio.letGoDeletedTakes(deleted),
      ideaTakesDesk.letGoDeleted(deleted),
      ideaBundleDesk.letGoDeleted(deleted),
      ideaRedoDesk.letGoDeleted(deleted),
      libraryTakesDesk.letGoDeleted(deleted),
    ])
    return desks.every(Boolean)
  },
  "rust-round": async (deleted) =>
    (
      await Promise.all([
        rustRoundsDesk.letGoDeleted(deleted),
        rustWeekDesk.letGoDeleted(deleted),
      ])
    ).every(Boolean),
  interview: (deleted) => interviewDesk.letGoDeleted(deleted),
  lens: (deleted) => lensTakesDesk.letGoDeleted(deleted),
  hunch: (deleted) => hunchTakesDesk.letGoDeleted(deleted),
  day: (deleted) => dayTakesDesk.letGoDeleted(deleted),
  leetype: (deleted) => leetypeTakesDesk.letGoDeleted(deleted),
  reflection: (deleted) =>
    Promise.resolve(letGoDeletedReflections([...deleted])),
  jobs: (deleted) => Promise.resolve(phoneJobs().letGo(deleted)),
  // A scene note goes whole, as home's word lets one go.
  scene: (deleted) =>
    Promise.resolve(
      phoneSceneVoice().remove(
        sceneNotes
          .read()
          .filter((note) => deleted.has(note.id))
          .map(({ id }) => id)
      )
    ),
  game: (deleted) => phoneGameBites().letGo(deleted),
  soundbite: async (deleted) => {
    const kept = soundbiteKeeping()
    if (kept === null) return false
    await kept.store.letGoDeleted([...deleted], new Date().toISOString())
    return true
  },
}

/**
 * Whether this launch can let go of its copies of kind `of`: Studio's and
 * the soundbites' once their page has handed its store in, every other
 * kind's at once (HEARD4). My data's `WAITS_ON_STORE` names the same kinds
 * (LA19).
 */
export function readyToLetGo(of: VoiceOf): boolean {
  if (of === "studio") return studioKeeping() !== null
  if (of === "soundbite") return soundbiteKeeping() !== null
  return true
}

/**
 * Lets go of this phone's own copies of the notes of kind `of` home deleted
 * for good, from My data or from Takes › Needs your attention (MY-DATA MD3,
 * #2477; HEARD4, #3079), each named by home's receipt, and of nothing else:
 * each kind as `DELETED_LETS_GO` says. A receipt is home's word that it held
 * the note, so once the kind's stores have let go, a copy still waiting for
 * an answer this phone never heard goes as a held one does, and any
 * set-aside mark still owed for one is dropped, since home holds no note to
 * mark now; until then the copy waits, so the voice run sends it again and
 * home's `deleted_for_good` brings it back here (LA8). Resolves false when
 * the kind's store isn't handed in (`readyToLetGo`), a store couldn't store
 * its mark, or the write failed (that said to the native log); never
 * rejects. Its callers are `lib/my-data`'s delete, on home's receipt, and
 * the voice run (`sendVoice`), on home's `deleted_for_good`, for an
 * interview take only once home says it is one (`./went-at-close`, IA2).
 */
export async function letGoDeleted(
  of: VoiceOf,
  ids: ReadonlyArray<string>
): Promise<boolean> {
  try {
    const gone = readyToLetGo(of) && (await DELETED_LETS_GO[of](new Set(ids)))
    if (gone) settleRefused(ids)
    return gone
  } catch (error) {
    reportFailure({
      port: "my data: this phone's copy of what home deleted",
      error: {
        ...toIntentError(error),
        summary:
          "Home deleted a recording for good, and this phone couldn't let its own copy go.",
      },
    })
    return false
  }
}

/**
 * Retires the voice record's copies of notes home deleted for good, or let
 * go of the recording of (`./went-at-close`, IA2): the
 * receipt is the word of the pairing the phone holds, or of `under`, the one
 * the answer came under (HP1). Unpaired, a
 * copy waits, and the next run's `deleted_for_good` retires it.
 */
export function settleRefused(
  ids: ReadonlyArray<string>,
  under: string | null = heldPairing()
): void {
  const home = phoneVoiceHome()
  if (under !== null) {
    for (const id of ids) {
      home.keeping.answered({ kind: "held", id, pairing: under })
    }
  }
  home.drop(ids)
}

/** The pairing this phone holds now; null while it holds none. */
function heldPairing(): string | null {
  const now = pairing()
  return now.kind === "paired" ? now.id : null
}

/** A store whose notes leave this phone once home holds them. */
type LetsGo = { letGo: (homeHolds: ReadonlySet<string>) => unknown }

/**
 * Hands what home now holds to each store of game bites (`lib/game-bites`),
 * Jobs voice notes, scene notes and Studio takes, whose `letGo` says which
 * of them leave this phone, and to Rust Rounds' notes and the takes of both
 * weeks, whose audio leaves while each stays listed (LG1). A note set aside before Let go owed its
 * mark is owed it first (`oweMarks`).
 */
export function letGoHeld(): void {
  const holds = heldIds()
  // Home holds nothing on a phone that never sent: build no store for it.
  if (holds.size === 0) return
  oweMarks(candidates())
  const stores: ReadonlyArray<LetsGo> = [
    phoneGameBites(),
    phoneJobs(),
    phoneSceneVoice(),
  ]
  for (const store of stores) void store.letGo(holds)
  rustRoundsDesk.letGo(holds).catch(reported)
  rustWeekDesk.letGo(holds).catch(reported)
  // Its questions' takes wait for the week to close (IA1).
  interviewDesk.letGo(mayLeave(interviewDesk.kept(), holds)).catch(reported)
  studioKeeping()?.letGoHeldTakes(holds).catch(reported)
}
