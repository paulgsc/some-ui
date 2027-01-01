/**
 * How a recording leaves this phone, on home's word alone: those home holds
 * (`letGoHeld`), those it deleted for good (`letGoDeleted`), and an interview
 * take's it let go of itself (`letGoWentAtClose`). One rule, with a member
 * for every kind (`LETS_GO`, #4276; the owner, C2920: "It's on home, so we
 * can let it go"). Where each store is told what home holds, so a row may
 * make room at its cap, is `./voice-held`; Drive's word, read through home,
 * is the run's (`./voice-run`'s `letGoOnHomesWord`).
 *
 * **LG1: a recording leaves once home holds it, and on no one else's word**
 * (HF1, #2176; #4276; the owner's frame, `docs/learner-data-authority.md`,
 * "The owner's deployment").
 *
 * - _Claim:_ this phone lets go of every recording home holds, the whole
 *   backlog at the app's start and each as home's word comes, by the one
 *   total map over the kinds; nothing is asked of home first. Home holds one
 *   once it has answered that note's `PUT` with the SHA-256 of the very bytes
 *   this phone sent (`lib/voice-home/home.ts`'s `exchangeVoice`), under the
 *   pairing this phone holds now (HP1). Paired anew
 *   before the audio went, it stays. A take waiting for its Send never
 *   leaves. Of most kinds the audio goes and the row stays, playing from
 *   home (`lib/audio-leaves`, AUL1); a Jobs note, a game bite and a scene note
 *   out of its draft go whole; the audio of a soundbite from the Soundbites
 *   page waits for home to hold its record too, and a note said on a screen
 *   has none to wait for. A Studio project's take stays where the owner chose "Keep
 *   each until Drive has it too" (HF11, #2401), and leaves then on their
 *   "Drive has it" or on home saying Drive has it (`./on-drive`: a Build
 *   Journal session's list of Drive's takes, which home matches by SHA-256;
 *   home never reaches Drive); where that choice can't be read, it stays until
 *   they choose (#4304). No share, or share-sheet confirmation ("Did
 *   they arrive?", "They're in Drive"), removes anything: a Drive copy is
 *   only ever a copy. A row, or a record that isn't a recording, leaves only
 *   on home's word too: at a store's cap, the oldest home holds, and a new
 *   one is refused while home holds none; the clear of finished sessions; the
 *   session budget's phone-full offer (PF1).
 * - _Family:_ every kind of `VoiceOf`, and every store of each × every home
 *   state (held; held once and its sound lost since, seen as not held, HLS1 in
 *   `lib/voice-home/model.ts`; waiting; refused; unpaired; off the LAN, which the phone sees
 *   alike as not held; held only by the home of another pairing, a re-paired
 *   or reset one, seen as not held either: HP1, `lib/voice-home/model.ts`; none
 *   goes on a game bite's own stamp or on a Studio take's mark, neither of
 *   which says which home) × this device's
 *   storage and the audio's room (some, none) × how many go at once × for
 *   Studio's projects, the choice (none made, once home has them, until Drive
 *   has it too, one kept that can't be read, on which none goes: #4304), the owner's "Drive has it", home's word that Drive has it
 *   and the share sheet's; every share kind (reflections; the study-context
 *   export with its grammar-lens entries and takes, and LeetType
 *   answers and takes; Studio takes); and every cap that makes room, whether
 *   the phone stores the room it makes or not (RM1,
 *   `lib/takes-desk/runtime.ts`).
 * - _Proof:_ the map's type (`Record<VoiceOf, …>`), and
 *   `__tests__/once-home-holds-it.test.ts` (over 500 recordings in every
 *   desk, the reflections and a scene's draft, with room and with none,
 *   nothing asked of home; and nothing held, nothing gone). Each store's own:
 *   `lib/takes-desk/__tests__/audio-leaves.test.ts`,
 *   `lib/reflection-voice/__tests__`, `lib/scene-voice/runtime.test.ts`,
 *   `lib/jobs/__tests__/runtime.test.ts`. Studio's choices: its
 *   `project/__tests__/{model,home}.test.ts`, `studio/__tests__/studio.test.ts`,
 *   `__tests__/phone-studio-keeping.test.ts`,
 *   and `__tests__/voice-send.test.ts` and `on-drive.test.ts` here (Drive's
 *   word is asked for only under "until Drive has it too", and an answer that
 *   is not home's word is none). Shares: `lib/agent-export/index.test.ts`,
 *   and topik's `generate-lesson/index.test.tsx`. An old soundbite's, with its record:
 *   `__tests__/soundbite-place.test.tsx`. Caps ("HF5"): `lib/takes-desk/__tests__/runtime.test.ts`,
 *   `lib/leetype-takes/index.test.ts`, topik's
 *   `adapter/lens-record-store/index.test.ts`; and the session budget's,
 *   `components/settings/__tests__/device-storage.test.tsx` ("PF1").
 * - _Tolerance:_ on a phone known to be unpaired, the session budget's
 *   offer deletes the session on the person's yes, after saying it can't be
 *   brought back: there is no home, so no one's word but theirs (PF1). Home's
 *   word is remembered, not asked for again: no one read of home says all it
 *   holds. Home put back from a backup older than a recording no longer has
 *   it, and the phone doesn't either, the backlog's first pass included
 *   (C2921); once home is asked for a sound and says it has none, what is
 *   still here stays and goes again (HLS1). A recording can't be played out of home's
 *   reach, and its Play says so.
 *
 * **IA1 (retired): a week's take leaves this phone only while home keeps its
 * recording for good.**
 * _Retired:_ the owner ended the exception (2026-12-23, #4276, C2920): an
 * interview take leaves as every recording does, open week or closed, and one
 * home let go of at its week's close leaves too (IA2, `./went-at-close`).
 */
import type { Keeps } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { Stands } from "@/lib/audio-leaves"
import { dayTakesDesk } from "@/lib/day-takes"
import { phoneGameBites } from "@/lib/game-bites"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { phoneJobs } from "@/lib/jobs"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { quickfireDesk } from "@/lib/quickfire"
import { reflectionsLeaving } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { letGoDeletedScene, phoneSceneVoice } from "@/lib/scene-voice"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { speakDesk } from "@/lib/speak"
import { saidAbout } from "@/lib/speak/said-about"
import { studioKeeping } from "@/lib/studio-keeping"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceOf } from "@/lib/voice-home/model"
import { VOICE_OFS } from "@/lib/voice-home/model"

import { deletedHere, forgetDeleted, noteDeleted } from "./deleted-here"
import { pairing } from "./index"
import { notesAtHome } from "./notes"
import { candidates } from "./voice-candidates"
import { heldIds } from "./voice-held"
import { oweMarks } from "./voice-marks-owed"
import { reported } from "./voice-report"

/** A store that lets its recordings' audio go, by id: a desk, the reflections. */
type Leaving = {
  readonly letGo: (
    homeHolds: ReadonlySet<string>,
    stands?: Stands
  ) => Promise<void>
  readonly letGoDeleted: (deleted: ReadonlySet<string>) => Promise<void>
}

/** The stores of each kind whose rows stay once their audio has left. */
const LEAVING = {
  studio: [ideaTakesDesk, ideaBundleDesk, ideaRedoDesk, libraryTakesDesk],
  "rust-round": [rustRoundsDesk, rustWeekDesk],
  interview: [interviewDesk],
  lens: [lensTakesDesk],
  hunch: [hunchTakesDesk],
  quickfire: [quickfireDesk],
  day: [dayTakesDesk],
  leetype: [leetypeTakesDesk],
  reflection: [reflectionsLeaving],
} as const satisfies Partial<Record<VoiceOf, ReadonlyArray<Leaving>>>

/** `act` on every store, each tried whatever became of the others. */
async function onEach(
  stores: ReadonlyArray<Leaving>,
  act: (store: Leaving) => Promise<void>
): Promise<void> {
  const ended = await Promise.allSettled(stores.map(act))
  for (const each of ended) if (each.status === "rejected") throw each.reason
}

const eachLetsGo =
  (of: keyof typeof LEAVING): LetsGo =>
  (homeHolds, stands) =>
    onEach(LEAVING[of], (store) => store.letGo(homeHolds, stands))

/** Lets go of this phone's copies of one kind's notes home holds, while that word stands. */
type LetsGo = (
  homeHolds: ReadonlySet<string>,
  stands: Stands
) => Promise<unknown>

/**
 * How each kind's recordings leave this phone once home holds them (LG1,
 * #4276): one rule, and a member for every kind, so a new one can't be left
 * out. Of most, the audio goes and the row stays, playing from home. A Jobs
 * note, a game bite, and a scene note out of its draft go whole, as home
 * keeps all they say.
 */
const LETS_GO: Readonly<Record<VoiceOf, LetsGo>> = {
  // A project's takes as the owner chose in Studio's settings, if they did.
  studio: async (homeHolds, stands) => {
    await studioKeeping()?.letGoHeldTakes(homeHolds, stands)
    await eachLetsGo("studio")(homeHolds, stands)
  },
  "rust-round": eachLetsGo("rust-round"),
  interview: eachLetsGo("interview"),
  lens: eachLetsGo("lens"),
  hunch: eachLetsGo("hunch"),
  quickfire: eachLetsGo("quickfire"),
  day: eachLetsGo("day"),
  leetype: eachLetsGo("leetype"),
  reflection: eachLetsGo("reflection"),
  // A note said on a screen has no record beside it, so home's word on the
  // recording is all it waits for. One the Soundbites page left waits for
  // its record as well (C3202). Side by side, so a store that can't be read
  // never holds up the other.
  soundbite: async (homeHolds, stands) => {
    const record = notesAtHome("soundbite")
    const both = [...homeHolds].filter((id) => record(id) === "held")
    await Promise.all([
      soundbiteKeeping()?.store.letGoOnHome(both, stands),
      speakDesk.letGo(homeHolds, stands),
    ])
  },
  jobs: (homeHolds) => Promise.resolve(phoneJobs().letGo(homeHolds)),
  // Kept with the Jobs notes, and let go as they are.
  "jobs-answer": (homeHolds) => Promise.resolve(phoneJobs().letGo(homeHolds)),
  scene: (homeHolds, stands) => phoneSceneVoice().letGo(homeHolds, stands),
  game: (homeHolds, stands) => phoneGameBites().letGo(homeHolds, stands),
}

/** Lets go of this phone's copies of one kind's notes that `deleted` names. */
type LetsGoDeleted = (deleted: ReadonlySet<string>) => Promise<boolean>

const eachDeleted =
  (of: keyof typeof LEAVING): LetsGoDeleted =>
  async (deleted) => {
    await onEach(LEAVING[of], (store) => store.letGoDeleted(deleted))
    return true
  }

/**
 * How this phone lets go of its own copy of each kind of note home deleted
 * for good (LA19, HEARD4): each kind's stores, each saying what it keeps.
 */
const DELETED_LETS_GO: Readonly<Record<VoiceOf, LetsGoDeleted>> = {
  studio: async (deleted) => {
    const studio = studioKeeping()
    if (studio === null) return false
    // One whose sound is still here, or can't be told, for a project this
    // build can't read, stays noted until it is let go (#4422).
    const all = await studio.letGoDeletedTakes(deleted)
    return (await eachDeleted("studio")(deleted)) && all
  },
  "rust-round": eachDeleted("rust-round"),
  interview: eachDeleted("interview"),
  lens: eachDeleted("lens"),
  hunch: eachDeleted("hunch"),
  quickfire: eachDeleted("quickfire"),
  day: eachDeleted("day"),
  leetype: eachDeleted("leetype"),
  reflection: eachDeleted("reflection"),
  jobs: (deleted) => phoneJobs().letGoDeleted(deleted),
  "jobs-answer": (deleted) => phoneJobs().letGoDeleted(deleted),
  // A scene note goes whole, as home's word lets one go.
  scene: (deleted) => letGoDeletedScene(deleted),
  game: (deleted) => phoneGameBites().letGoDeleted(deleted),
  soundbite: async (deleted) => {
    const kept = soundbiteKeeping()
    await Promise.all([
      speakDesk.letGoDeleted(deleted),
      kept?.store.letGoDeleted([...deleted], new Date().toISOString()),
    ])
    return kept !== null
  },
}

/**
 * Whether this launch can let go of its copies of kind `of`: Studio's and
 * the soundbites' once their stores are handed in, as the app starts, every
 * other kind's at once (HEARD4). My data's `WAITS_ON_STORE` names the same kinds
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
 * an answer this phone never heard goes as a held one does, and any set-aside
 * mark still owed for one is dropped, since home holds no note to mark now;
 * until then the copy waits, so the voice run sends it again and home's
 * `deleted_for_good` brings it back here (LA23). Resolves false when the
 * kind's store isn't handed in (`readyToLetGo`), a store couldn't store its
 * mark or read its shelf, one is here still in a Studio project this build
 * can't read (#4422), or the write failed (that said to the native log);
 * never rejects. Its callers are `lib/my-data`'s delete, on home's receipt,
 * and the voice run (`sendVoice`), on home's `deleted_for_good`, for an
 * interview take only once home says it is one (`./went-at-close`, IA2).
 */
export async function letGoDeleted(
  of: VoiceOf,
  ids: ReadonlyArray<string>,
  /** The pairing the receipt came under: the phone can be paired anew since (DHG1). */
  under: string | null = heldPairing()
): Promise<boolean> {
  noteDeleted(of, ids, under)
  try {
    const gone = readyToLetGo(of) && (await DELETED_LETS_GO[of](new Set(ids)))
    if (gone) {
      saidAbout.forget(ids)
      settleRefused(ids)
      // Unpaired, a copy may wait still: noted until the next pairing (DHG1).
      if (heldPairing() !== null) forgetDeleted(ids)
    }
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
 * Tries again to let go of each copy here of a recording home deleted for
 * good, that its store couldn't let go of when home said so (DHG1).
 */
export async function letGoDeletedHere(): Promise<void> {
  const here = deletedHere()
  for (const of of VOICE_OFS) {
    // Each by itself, so one that can't go yet keeps none of the others.
    for (const { id } of here.filter((each) => each.of === of))
      await letGoDeleted(of, [id])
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
      home.keeping.answered({
        kind: "held",
        id,
        pairing: under,
        deleted: true,
      })
    }
  }
  home.drop(ids)
}

/** The pairing this phone holds now; null while it holds none. */
function heldPairing(): string | null {
  const now = pairing()
  return now.kind === "paired" ? now.id : null
}

/**
 * Lets go of every recording home now holds (`LETS_GO`), under the pairing
 * this phone holds (HP1): at the app's start, all that home came to hold
 * before, and each time home's word moves. It asks home nothing. A note set
 * aside before Let go owed its mark is owed it first (`oweMarks`).
 */
export function letGoHeld(): void {
  const holds = heldIds()
  // Home holds nothing on a phone that never sent: build no store for it.
  if (holds.size === 0) return
  oweMarks(candidates())
  const under = heldPairing()
  // Nor once home says it has no sound for one of them (HLS1): the move that
  // makes of the record starts this again, without it.
  const stands = (): boolean =>
    heldPairing() === under &&
    !Object.keys(phoneVoiceHome().getSnapshot().lost ?? {}).some((id) =>
      holds.has(id)
    )
  for (const of of VOICE_OFS) {
    // Not of a kind with a store still to open: its copies weren't tried.
    const all = readyToLetGo(of)
    // Read as this starts: one whose record home gets meanwhile isn't said to
    // have stayed.
    const waits = of === "soundbite" ? waitsForRecord() : null
    void LETS_GO[of](holds, stands)
      .catch(reported)
      .then(() => {
        if (all && stands())
          ended.set(
            of,
            waits === null
              ? holds
              : new Set([...holds].filter((id) => !waits(id)))
          )
      })
  }
}

/**
 * Whether a soundbite waits for home to have its record too (SBP1), as read
 * now: one from the Soundbites page, and never a note said on a screen,
 * which has none.
 */
function waitsForRecord(): (id: string) => boolean {
  const spoken = new Set(speakDesk.kept().map(({ id }) => id))
  const record = notesAtHome("soundbite")
  return (id) => !spoken.has(id) && record(id) !== "held"
}

/** What home held whole as each kind's last let-go began, once it has ended. */
const ended = new Map<VoiceOf, ReadonlySet<string>>()

/**
 * The rule that keeps a copy of a recording home has on this phone (#4348):
 * `keeps`, where its store has one; a soundbite's record, until home has that
 * too (SBP1); else none, since it leaves on its own (LG1). Null once a let-go that knew home had it has ended, as read here,
 * before the copies are: one listed after that should have left.
 */
export function keptHereBy(): (note: {
  readonly of: VoiceOf
  readonly id: string
  readonly keeps?: Keeps
}) => Keeps | null {
  const over = new Map(ended)
  let waits: ReturnType<typeof waitsForRecord> | null = null
  return ({ of, id, keeps }) => {
    if (keeps !== undefined) return keeps
    if (of === "soundbite") {
      waits ??= waitsForRecord()
      if (waits(id)) return "noted"
    }
    return over.get(of)?.has(id) === true ? null : "leaving"
  }
}

/**
 * Lets go of the interview takes `ids`, whose recording home says it let go
 * of itself as their week closed (C560, C2920; `./went-at-close`, IA2), while
 * that home's word `stands`: paired with another since, they stay for it to
 * be sent. False when they couldn't be let go.
 */
export async function letGoWentAtClose(
  ids: ReadonlyArray<string>,
  stands: Stands
): Promise<boolean> {
  try {
    await onEach(LEAVING.interview, (store) =>
      store.letGo(new Set(ids), stands)
    )
    // Its sound is on neither now: its row says so, and offers no Play.
    if (stands()) interviewDesk.soundless(ids)
    return true
  } catch (error) {
    reported(error)
    return false
  }
}
