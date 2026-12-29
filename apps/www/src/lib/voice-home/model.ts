/**
 * Voice notes on their way to the paired home (LA13,
 * docs/learner-data-authority.md): which this phone has copied for home,
 * which home holds, and which it refused for good. Pure; `./runtime` keeps
 * the copies' audio and this record, `./home` sends them.
 *
 * A note's audio is copied here while the phone is paired with home,
 * so letting it go from the screen it was recorded on never loses it before
 * home has it. The copy goes once home holds the note; `held` loses a note
 * only once home answers it has no sound for it (HLS1),
 * and `refused` loses a note only once the owner asked to try it again
 * (`retried`) and its store offered it again (`copied`), or, with no room
 * for a copy, home answered it sent straight (VO3), so a note is never
 * sent twice unasked, but once home is another version (VO4). A copy pass says
 * what it could not copy (`CopyPass`), and the run after it says why
 * (`runEnd`, LA14).
 *
 * **VO2 (promise): a note home refused is never stuck unseen.**
 * - _Claim:_ every note in `refused` keeps why, and, refused by this build,
 *   what kind of refusal it was and the note as it waited; Settings lists
 *   each (`components/settings/device-kept-on-home.tsx`, `REFUSED`), and
 *   nothing here forgets it. `retried` marks it to go again: it stays
 *   refused, its copy here kept, until its store offers it again, as it is
 *   now, and only then waits, or, with no room for a copy, goes straight
 *   from its store and stays refused until home answers it, that answer
 *   replacing it (VO3); a copy already here is the copy only for the
 *   same audio, kept as it is (never written again, nor taken away when
 *   the record of it waiting can't be kept), and other audio, a store with
 *   no recording of it, or one that lists it no more, leaves it refused.
 * - _Family:_ each refusal kind (`REFUSAL_KINDS`) × a refusal an earlier
 *   build kept (no kind, no note), or one whose kind or note a newer build
 *   wrote × tried again twice, with other audio offered under its id, or
 *   with no recording its store can give × a store that lists it only once
 *   read (Studio or the soundbites before their stores are handed in, a
 *   Rust week point or opening line while home hasn't said it serves this
 *   build), or never again (deleted where it was recorded) × storage that
 *   won't keep the record of it waiting × a shelf with no room.
 * - _Proof:_ `__tests__/model.test.ts` "a refusal tried again",
 *   `__tests__/runtime.test.ts` "a note home refused, tried again",
 *   `lib/home-link/__tests__/voice-send.test.ts` "VO2" (through the copy
 *   pass: kept while its store lists it not, tried again, tried again with
 *   no recording, and tried again while no store lists it),
 *   `__tests__/home.test.ts`'s refusals (each carries its kind and note),
 *   `lib/home-link/__tests__/words.test.ts` and
 *   `components/settings/__tests__/device-kept-on-home.test.tsx`; and, of a
 *   store not read yet, `lib/home-link/__tests__/voice-home-changed.test.tsx`
 *   ("HP1").
 * - _Tolerance:_ a note longer than home keeps is listed with no Try
 *   again, since it would be refused again; one refused by an earlier build
 *   is said only as "a voice note"; a refusal stays listed after its note
 *   is deleted where it was recorded (a way to clear it is the owner's);
 *   Try again on a note no longer in its store is set back at the next
 *   send. One in a store that hasn't said all it has (Studio or the
 *   soundbites before their stores are handed in, a Rust week point or
 *   opening line while home hasn't said it serves this build) waits to go
 *   until it has, however long that is, and its row says it goes with the next
 *   send meanwhile.
 *
 * **VO3 (promise): a phone too full for a copy still sends home (#3975).**
 * - _Claim:_ a note the copy pass could not copy for want of room, or as
 *   storage won't keep the record of its copy (#4250; `roomless`), whichever store lists it, is sent home in the same run
 *   straight from that store (`./runtime`'s `goStraight`), reads as going
 *   home on a paired phone, and leaves `roomless` for `held` (then its
 *   store lets it go, LG1), `refused` (its row says home didn't take it,
 *   why where this build knows, and Try again where that could change it),
 *   a copy once there is room, its store having no recording of it, or a
 *   Try again set back; never failing the run for room, since room is what
 *   sending it frees, and asking for a run as a copy waiting does.
 * - _Family:_ the room for a copy (none, or some) × storage for its
 *   record (none, or some) × each store the lane
 *   lists, once it lists the note (every `VoiceOf`: the pass and the
 *   exchange never read the kind; when each store is listed is
 *   `lib/home-link/voice-candidates`' own, and VO2's Tolerance)
 *   × home's answer to the note sent straight (held, refused, failing,
 *   unreachable) × a refusal tried again with no room × a later pass that
 *   doesn't reach the note × home's word heard under another pairing × its
 *   store listing it with no recording, or no longer listing it × a Try
 *   again set back before it went (VO2's store not read yet).
 * - _Proof:_ `lib/home-link/__tests__/voice-send.test.ts` "VO3", through
 *   the Jobs store (no room: every note held; some room: copies and straight
 *   notes both held; a refusal tried again on a full phone held, its
 *   refusal gone; home unreachable, then a later pass reaching none, still
 *   sends it; a store with no recording, or one that deleted it meanwhile,
 *   leaves it on the phone with no refusal kept; the lane asks for a run
 *   for a note going straight, as for a copy waiting; home failing
 *   leaves it going, and refusing it says so) and `__tests__/model.test.ts`
 *   "VO3" and "VO2, VO3" (home's word settles a note sent straight, under
 *   this pairing only; a new refusal replaces the one tried again, and one
 *   set back reads refused; where each reads).
 * - _Tolerance:_ a note sent straight is read from its store at the send,
 *   so one its store no longer has then (deleted where it was recorded) is
 *   not sent, and no refusal is kept for it; and until a copy pass has
 *   listed its store in this launch, a note with no room reads as going
 *   home but is not sent (Studio's and the soundbites' notes wait for their
 *   stores to be handed in as the app starts); and a Try again a pass sets back while
 *   the note is going straight drops home's held answer to that send, so
 *   its row says home didn't take it, though home holds it, until the next
 *   Try again, which home answers as held. Home's held word settles only a
 *   note sent to it again, never a refusal alone (a delete's receipt sends
 *   that word too).
 *
 * **VO4 (promise): a note home couldn't read goes again once home changes
 * (#4250).**
 * - _Claim:_ a note home refused for its fields (`because: "fields"`, or no
 *   kind, from an earlier build), of any `VoiceOf`, is tried again without
 *   being asked (`home-is`) when this phone hears home run another version
 *   than the one last heard as it refused, once for each change heard; a
 *   refusal for any other reason is not. As with Try again, it stays refused
 *   until its store offers it, and its copy here is kept throughout. The
 *   app says once, for each note home didn't take, that it didn't: once
 *   put away, not again though another home refuses it (HP1).
 * - _Family:_ the refusal's kind (each of `REFUSAL_KINDS`, none) × the
 *   version that refused it (the one heard now, another, none noted) ×
 *   home's answer to the new try (held, refused again, none) × a store that
 *   lists the note, only once read, or no longer × room for a copy or none
 *   × the app closed in between.
 * - _Proof:_ `__tests__/model.test.ts` "VO4", and through the lane's own run
 *   `lib/home-link/__tests__/voice-home-changed.test.tsx`.
 * - _Tolerance:_ the version is the contract epoch home answers `/compat`
 *   with, asked as the app starts, comes back or is pulled, and again once
 *   home is back when that ask found no answer (HR1): a home changed
 *   without a new epoch is not noticed, and Try again is then the way. One
 *   whose store hasn't said all it has at that moment goes once it has (VO2). A
 *   home that still can't read a note costs one send of it per change; so
 *   does one refused before any version was heard, or by a home that changed
 *   since it was last heard. One refused by a home put back to an older
 *   version, unheard, waits for the next new one. With storage too full to
 *   keep the record of one going, it goes straight (VO3), and is sent again
 *   after a restart if home's answer couldn't be kept either.
 *
 * A note the owner let go where it was recorded (D3, epic #2368) owes home
 * its set-aside mark (`aside`, MIC2 #2372): owed at Let go, before the
 * standing is written (`lib/voice-marks`), with when, and kept even after
 * the note leaves this phone, until home takes the mark or never can. Home
 * takes it only for a note it holds (`marksDue`), and is asked again while it
 * doesn't, for one whose audio has left this phone and can't be sent anew.
 *
 * **HP1: home's word that it holds a note, or won't take it, counts only
 * under the pairing that said it.**
 *
 * - _Claim:_ in this record, a note reads as held (`held`, `heldAt`,
 *   `settled`, `keptIn`, `marksDue` but for a note whose audio has left
 *   this phone, which this home may hold all the same, and through them every store that lets
 *   audio go on what home holds, LG1) only if home said it holds that note
 *   under the pairing this phone holds now; while the phone is unpaired none
 *   reads as held, and what an earlier pairing's home said is kept, never
 *   deleted, and read again only if that pairing comes back. A pairing id
 *   is made at each pairing, so it comes back only when the phone could not
 *   read its pairing for a while; Unpair and pair again, even with the same
 *   home, is a new pairing, which reads nothing held and is sent again what
 *   is still on the phone. A note a home refused by its own word
 *   (`other-recording`, `fields`, or an earlier build's with no kind) goes
 *   again, once, to each other home the phone is paired with, as Try again
 *   does; one this phone can't send (its recording gone, or longer than home
 *   keeps) stays as it is. And the game week says a bite is on home, and since
 *   when, by this record, not by the stamp of the first home that took it.
 * - _Family:_ every sequence of pairing changes (paired with one home, then
 *   unpaired, paired with another home or with a reset one, or the first
 *   pairing's id back) × where each note was when it changed (waiting,
 *   held, refused, not copied) × an answer from home heard after the
 *   pairing changed under its run × a record written before this was
 *   noted, first seen paired or unpaired × each store that lets audio go:
 *   those that read this record, and the two with a mark of their own.
 * - _Proof:_ `__tests__/model.test.ts` ("HP1": every pairing change from
 *   every holding, a late answer, and an earlier build's record) and
 *   `__tests__/runtime.test.ts` ("HP1": the store follows the pairing it is
 *   handed, steps nothing while it is read, and keeps each home's word
 *   across a relaunch; a word heard late keeps the copy's audio). The desks
 *   read where a take is through `keptIn`
 *   (`lib/takes-desk/__tests__/runtime.test.ts`'s "MIC3" test), so none
 *   another pairing's home holds makes room at a cap. The two stores with a mark
 *   of their own that a home held a take, Studio's projects and the game
 *   bites, let its audio go only while this pairing's home holds it, and offer
 *   it to that home until then (#4300): soundbites' `studio/__tests__/studio.test.ts`
 *   and `project/__tests__/home.test.ts`, and `lib/game-bites/__tests__/store.test.ts`
 *   ("HP1"). A refusal under another pairing: `__tests__/model.test.ts`
 *   ("HP1": each kind, over each change of pairing) and
 *   `lib/home-link/__tests__/voice-held-bites.test.ts` (through the lane, with
 *   what the game week then says) and `voice-home-changed.test.tsx` there (a
 *   store that lists the note only once home says what it serves).
 * - _Tolerance:_ a record written before HP1 noted no pairing: what it says
 *   home holds is taken as the word of the first pairing this phone is seen
 *   under after it, or, when it is first seen unpaired, kept as no
 *   pairing's word (C288); while the link is still read
 *   the record reads as held, which no store may let go on
 *   (`lib/home-link/voice-held`'s `wordStands`). A phone re-paired
 *   with another home before that build reads the old home's word as the
 *   new one's. Until the voice lane hands the record the
 *   home link's pairing (`follow`: at the app shell's mount, or a run), it
 *   reads under the pairing it last followed, as stored. A refusal offered to
 *   a new home whose store lists the note no more is set back, and reads as
 *   refused (VO2). A build
 *   before HP1, installed over this one, reads no `others` and its first
 *   write drops them.
 *
 * **HLS1: a recording home answered it has no sound for is not held, so
 * nothing lets this phone's copy go, and it goes home again.**
 *
 * - _Claim:_ once the home paired with now, asked for the sound of a note it
 *   held, answers that it has none, the note reads as not held here (`held`,
 *   `settled`, `keptIn`, `marksDue`), across a restart, until that home
 *   gives the sound or takes the note again (one it refused when sent again
 *   stays refused, whatever sound it gives). So a copy still on this phone
 *   is offered and sent as any other is, its set-aside mark too, and every
 *   way a sound leaves on "home has it" passes it by: each reads `held`, and
 *   a let-go under way stops at its next look (`voice-let-go`'s `stands`).
 * - _Family:_ every way a sound, or a row with one, leaves on home's word
 *   (every kind's own let-go, Studio's choice, its change, "Drive has it" tapped
 *   or heard from home, a cap that makes room) × home's answers in order
 *   (none, given, none given at all; held again, refused) × the pairing
 *   changing × a restart.
 * - _Proof:_ `__tests__/model.test.ts` and `runtime.test.ts` ("HLS1"): the
 *   record over the answers, the pairings and a restart;
 *   `lib/home-link/__tests__/voice-send.test.ts` ("HLS1"): what every
 *   kind's let-go, a cap and Studio are told home holds, and the second send;
 *   `once-home-holds-it.test.ts` ("HLS1"): a let-go under way, over the
 *   desks' own stores;
 *   `studio.test.ts` in soundbites ("HP1") and `once-home-holds-it.test.ts`
 *   hold that each store lets go by what this record says.
 * - _Why a second send is enough:_ home stores a note and its sound in one
 *   write and never the one alone (paulgsc/server `voice_repo::put_note`), so
 *   one it has no sound for it doesn't have (put back from an older backup),
 *   and it stores it anew. The two it let go of on purpose, one deleted for
 *   good and a closed week's middle take, it answers `deleted_for_good`,
 *   which leaves as before (LA23, IA2).
 * - _Tolerance:_ home isn't asked before a sound leaves: one lost and never
 *   asked for since still reads as held (C2921). The answer is remembered for
 *   the launch alone while storage takes no write; a home asked again
 *   says so again. An earlier build installed over this one reads what is
 *   lost as not held either. A let-go past its last look as the answer comes
 *   still ends. And a home put back from a backup older than a "Delete for
 *   good" has lost that receipt too, so a copy that deletion hadn't yet
 *   reached is stored there again, to be deleted anew.
 */
import type { HomeExchanged } from "@some-ui/core-utils"
import { assertNever, isRecord } from "@some-ui/core-utils"
import type { TakeKept } from "@some-ui/voice-capture"

/**
 * What a note is said for, as home's `PUT /voice-notes/:id` takes `of`, in
 * home's order (`voice_repo::Of`).
 */
export const VOICE_OFS = [
  "reflection",
  "jobs",
  "scene",
  "game",
  "studio",
  "soundbite",
  "lens",
  "leetype",
  "rust-round",
  "interview",
  "hunch",
  "day",
] as const

/** A voice note's kind, as home is told it. */
export type VoiceOf = (typeof VOICE_OFS)[number]

/** One note as home is told it: what it belongs to, and when it was recorded. */
export type VoiceOut = {
  readonly id: string
  readonly of: VoiceOf
  /**
   * The reflection's session, the Jobs pick or scout, `next-scene` for the
   * drama's next scene said aloud (before HF2, the prompt's stamp), the
   * game's ESPN id, the Studio take (`<project>:<shot>:<take>`, or an idea
   * answer's `idea:<idea>:<question>`), how a
   * soundbite came to be recorded (its `context.source`), the grammar-lens
   * line read aloud, LeetType's session file and screen (`<file>:<screen>`),
   * the Rust Rounds card (`@some-ui/rust-rounds`' `homeRef`), the interview
   * week's question (`<week>:<question>`) or teleprompter read
   * (`<week>:read:<card>`).
   */
  readonly ref: string
  /** When it was recorded, ISO 8601. */
  readonly at: string
  readonly contentType: string
  /**
   * A game bite's own fields, by the names home reads them
   * (`@some-ui/game-week`'s `biteFields`): sent beside `of`, `ref` and `at`.
   */
  readonly fields?: Readonly<Record<string, string>>
}

/**
 * Why home will never hold a note, as the phone tells it apart (GWB23):
 * its recording gone from this phone, longer than home keeps, other audio
 * home holds under its id, or fields home won't take.
 */
export const REFUSAL_KINDS = [
  "gone",
  "too-long",
  "other-recording",
  "fields",
] as const
export type RefusalKind = (typeof REFUSAL_KINDS)[number]

/**
 * A note home will never hold, with why: home's words (`why`), and, from
 * this build on, which kind of refusal it was and the note as it waited,
 * so it can be tried again (`retried`). A refusal an earlier build kept has
 * neither.
 */
export type VoiceRefusal = {
  readonly id: string
  readonly why: string
  readonly because?: RefusalKind
  readonly note?: VoiceOut
  /**
   * The owner asked to try it again (`retried`): no longer settled, so its
   * store offers it again, and it waits once copied. The phone asks too,
   * once home changes (VO4).
   */
  readonly retrying?: true
  /**
   * The version of home that refused it, as this phone had last heard it
   * (VO4); none when it had heard none, or an earlier build kept it.
   */
  readonly by?: string
  /**
   * The pairing whose home it was last put to (HP1): one that refused it, or
   * the one it was offered to anew as the phone was paired with it. None on
   * one an earlier build kept, which is offered to the next pairing heard.
   */
  readonly to?: string
}

/**
 * A set-aside mark home is owed: the note, when it was let go (ISO 8601),
 * and the store it is kept in (`lib/voice-marks`' `MarkFrom`; none on a
 * mark an earlier build owed), which says whether the voice lane has read
 * where the note would be listed.
 */
export type AsideMark = {
  readonly id: string
  readonly at: string
  readonly from?: string
}

/**
 * How many answered marks this phone remembers, newest kept. A take still
 * set aside on this phone past them is owed its mark again, and home's
 * answer to a repeat is the same `204`, the first mark's time standing: so
 * forgetting one costs one request, never a mark.
 */
export const ASIDE_ANSWERED_MAX = 1000

/**
 * How many owed marks the voice lane keeps once their notes have left the
 * phone (`lib/home-link/voice-marks-owed`'s `settleMarks`): past it the oldest of
 * those is dropped. A home without the set-aside route answers every mark
 * `404`, so until it runs one that takes them, marks of notes home holds
 * and the phone let go would otherwise grow for good. A mark whose note is
 * still on the phone is never dropped; those are bounded by the stores'
 * own caps.
 */
export const ASIDE_OWED_MAX = 500

/** Set-aside marks on their way home, and those home answered for good. */
export type AsideState = {
  /** Owed, oldest first: each sent once home holds its note. */
  readonly owed: ReadonlyArray<AsideMark>
  /**
   * The notes whose mark home answered for good, oldest first, at most
   * `ASIDE_ANSWERED_MAX`: it took the mark, or never will (a time it can't
   * read), so neither is owed again.
   */
  readonly answered: ReadonlyArray<string>
}

export const NO_ASIDE: AsideState = { owed: [], answered: [] }

/** What one pairing's home holds, as this phone heard it (HP1). */
type Holding = {
  readonly held: ReadonlyArray<string>
  readonly heldAt: Readonly<Record<string, string>>
  /**
   * What that home held once, and answered since that it has no sound for
   * (HLS1), each with when it was first heard held, or null: no longer in
   * `held`, until home gives the sound or takes the note again.
   */
  readonly lost?: Readonly<Record<string, string | null>>
}

export type VoiceHomeState = {
  /** Copied for home and not held there yet, oldest first. */
  readonly waiting: ReadonlyArray<VoiceOut>
  /**
   * The pairing whose home's word `held` and `heldAt` are (HP1): the one this
   * phone holds now, or null while it holds none.
   */
  readonly pairing: string | null
  /** What the home of `pairing` holds, in the order it said so. */
  readonly held: ReadonlyArray<string>
  /**
   * When this phone heard home say it holds each note, ISO 8601 (MIC3): what
   * a take's row says "since". A note held before the phone noted when has
   * none, and nothing here guesses one.
   */
  readonly heldAt: Readonly<Record<string, string>>
  /** What the home of `pairing` held once and has no sound for now (HLS1). */
  readonly lost?: Holding["lost"]
  /** What each other pairing's home holds, by pairing id (HP1). */
  readonly others: Readonly<Record<string, Holding>>
  /** What home will never hold, with why. */
  readonly refused: ReadonlyArray<VoiceRefusal>
  /**
   * Notes this phone had no room to copy: each goes home straight from the
   * store that holds it (VO3), and is copied instead once there is room.
   */
  readonly roomless: ReadonlyArray<string>
  /** Set-aside marks owed to home, and those it took (MIC2). */
  readonly aside: AsideState
  /** The version of home last heard (`home-is`, VO4); null before any. */
  readonly home: string | null
  /**
   * The notes whose notice that home didn't take them the person put away
   * (VO4), kept while one goes again; dropped once home holds it.
   */
  readonly told: ReadonlyArray<string>
}

export const INITIAL_VOICE_HOME: VoiceHomeState = {
  waiting: [],
  pairing: null,
  held: [],
  heldAt: {},
  others: {},
  refused: [],
  roomless: [],
  aside: NO_ASIDE,
  home: null,
  told: [],
}

/** What home said of a note: it holds it, under `pairing` (HP1), or it never will. */
export type NoteAnswered =
  | {
      readonly kind: "held"
      readonly id: string
      readonly pairing: string
      /** Settled by home's receipt that it is deleted for good, not stored. */
      readonly deleted?: true
    }
  /**
   * This phone has its audio nowhere, and home lists it (VO5): its copy waits
   * no more. Not held: a list names no SHA-256, so nothing leaves on it.
   */
  | { readonly kind: "listed"; readonly id: string; readonly pairing: string }
  | {
      readonly kind: "refused"
      readonly id: string
      readonly why: string
      readonly because: RefusalKind
      /** The pairing it was sent under (HP1). */
      readonly pairing: string
      /** The note as it was sent: one sent straight from its store has no copy waiting to name it (VO3). */
      readonly note?: VoiceOut
    }

export type VoiceHomeEvent =
  | { readonly kind: "copied"; readonly note: VoiceOut }
  | { readonly kind: "roomless"; readonly id: string }
  /**
   * A note with no room for a copy whose store has no recording of it now:
   * it no longer goes straight, nor reads as going home (VO3).
   */
  | { readonly kind: "unsendable"; readonly id: string }
  /** The home of `pairing` lists a note whose audio this phone has nowhere (VO5). */
  | { readonly kind: "listed"; readonly id: string; readonly pairing: string }
  /**
   * Home holds it, as this phone heard at `at` (ISO 8601), under `pairing`
   * (HP1).
   */
  | {
      readonly kind: "held"
      readonly id: string
      readonly at: string
      readonly pairing: string
      readonly deleted?: true
    }
  /**
   * The home of `pairing`, asked for the sound of a note it held, answered
   * that it has none, or gave it (HLS1).
   */
  | {
      readonly kind: "no-sound" | "sound"
      readonly id: string
      readonly pairing: string
    }
  /** The phone holds this pairing now, or none (HP1). */
  | { readonly kind: "paired"; readonly pairing: string | null }
  | {
      readonly kind: "refused"
      readonly id: string
      readonly why: string
      readonly because: RefusalKind
      /** The pairing it was sent under (HP1). */
      readonly pairing: string
      readonly note?: VoiceOut
    }
  /**
   * The owner asks to try a refused note again (GWB23): its store offers it
   * again, and it waits once copied (`copied`).
   */
  | { readonly kind: "retried"; readonly id: string }
  /**
   * A note tried again could not be copied (other audio is kept under its
   * id, or its store has no recording of it): it stays refused, as before
   * the ask.
   */
  | { readonly kind: "unretried"; readonly id: string }
  /** Home said which version it runs (VO4). */
  | { readonly kind: "home-is"; readonly version: string }
  /** The person put away the notice that home didn't take these notes. */
  | { readonly kind: "told"; readonly ids: ReadonlyArray<string> }
  /** The owner set this note aside at `at`, kept in `from`. */
  | {
      readonly kind: "aside"
      readonly id: string
      readonly at: string
      readonly from?: string
    }
  /** Home took the note's set-aside mark. */
  | { readonly kind: "marked"; readonly id: string }
  /** Home will never take the note's mark (a time it can't read). */
  | { readonly kind: "unmarkable"; readonly id: string }
  /**
   * The set-aside write the mark was owed for did not happen, or the note
   * reads as current where it is kept.
   */
  | { readonly kind: "unowed"; readonly id: string }
  /**
   * These notes are listed nowhere they could be, and their copy neither
   * waits nor is held: they left the phone before home had them, so no mark
   * of theirs can ever be taken.
   */
  | { readonly kind: "gone"; readonly ids: ReadonlyArray<string> }
  /** These marks are dropped past `ASIDE_OWED_MAX`, held or not. */
  | { readonly kind: "overflow"; readonly ids: ReadonlyArray<string> }

/**
 * What home's set-aside marks are read and answered through
 * (`lib/home-link/set-aside`): the marks due, and home's answer for good.
 */
export type AsidePort = {
  /** Those due, and those owed for the notes `away` names. */
  readonly due: (away?: ReadonlySet<string>) => ReadonlyArray<AsideMark>
  readonly answered: (kind: "marked" | "unmarkable", id: string) => void
}

/**
 * The notes that wait for home no more, though their store may keep them
 * (the game bites' outbox and limit, GWR1): home holds them, or refused them
 * and nobody asked to try again. One tried again waits again.
 */
export function doneWaiting(
  state: Pick<VoiceHomeState, "held" | "refused">
): ReadonlySet<string> {
  return new Set([
    ...state.held,
    ...state.refused
      .filter((refusal) => refusal.retrying !== true)
      .map(({ id }) => id),
  ])
}

/**
 * Whether Try again could change a refusal (GWB23): any but one longer
 * than home keeps, which would be refused again.
 */
export const retryable = (refusal: VoiceRefusal): boolean =>
  refusal.because !== "too-long"

/** Said of a note whose recording is gone (`./home`), kind or none. */
export const GONE_WHY = "its recording is gone from this phone"

/** Whether `refusal`'s recording is gone from this phone, as either build kept it. */
export const isGone = (refusal: VoiceRefusal): boolean =>
  refusal.because === "gone" || refusal.why === GONE_WHY

/**
 * Whether another version of home could take a note this one refused (VO4):
 * one refused for its fields, or by an earlier build that kept no kind.
 */
const homeCouldLearn = (refusal: VoiceRefusal): boolean =>
  refusal.because === "fields" ||
  (refusal.because === undefined && !isGone(refusal))

/**
 * Whether a refusal is home's word, not this phone's own fact (HP1): another
 * home may take the note. One an earlier build kept with no kind may be.
 */
const homesWord = (refusal: VoiceRefusal): boolean =>
  refusal.because === "other-recording" || homeCouldLearn(refusal)

/**
 * `state` with each note another home refused going again, to the one paired
 * with now (HP1): once for each pairing, as `retried` does.
 */
function offeredAnew(state: VoiceHomeState): VoiceHomeState {
  const { pairing } = state
  if (pairing === null) return state
  const goes = (each: VoiceRefusal): boolean =>
    each.to !== pairing && homesWord(each)
  const going = new Set(state.refused.filter(goes).map(({ id }) => id))
  if (going.size === 0) return state
  return {
    ...state,
    // One this home held before another refused it is home's already.
    refused: state.refused
      .filter(({ id }) => !going.has(id) || !state.held.includes(id))
      .map((each) =>
        goes(each) ? { ...each, retrying: true, to: pairing } : each
      ),
  }
}

/**
 * The notes going home straight from their own store (VO3): no room for a
 * copy, and not copied, held or refused since.
 */
export function goingStraight(state: VoiceHomeState): ReadonlyArray<string> {
  return state.roomless.filter((id) => !settled(state, id))
}

/** `id` is copied, held or refused: nothing more to do for it here. */
export function settled(state: VoiceHomeState, id: string): boolean {
  return (
    state.waiting.some((note) => note.id === id) ||
    state.held.includes(id) ||
    state.refused.some(
      (refusal) => refusal.id === id && refusal.retrying !== true
    )
  )
}

/**
 * Where each note is kept, by what home has told this phone (MIC3): on home
 * once home said it holds it, since when this phone heard so; going home
 * while its copy waits, or while it goes straight from its own store for
 * want of room for a copy (VO3); on this phone, home having refused it,
 * until it is tried again; on this phone alone otherwise. Made once per
 * record, for a screen's rows.
 */
export function keptIn(state: VoiceHomeState): (id: string) => TakeKept {
  const held = new Set(state.held)
  // A note with no room for a copy goes straight from its own store (VO3),
  // and one tried again goes with the next send.
  const going = new Set([
    ...state.waiting.map((note) => note.id),
    ...goingStraight(state),
    ...state.refused
      .filter((refusal) => refusal.retrying === true)
      .map(({ id }) => id),
  ])
  const refused = new Set(state.refused.map(({ id }) => id))
  return (id): TakeKept => {
    if (held.has(id)) return { place: "home", since: state.heldAt[id] ?? null }
    if (going.has(id)) return { place: "going" }
    return refused.has(id) ? { place: "refused" } : { place: "phone" }
  }
}

/**
 * The marks home can take now: those owed for a note it holds, or whose
 * audio is on this phone no more (`away`), so that home can't come to hold
 * it from here; oldest first. A mark for a note home does not hold yet waits
 * for it.
 */
export function marksDue(
  state: VoiceHomeState,
  away: ReadonlySet<string> = new Set()
): ReadonlyArray<AsideMark> {
  const held = new Set(state.held)
  return state.aside.owed.filter(({ id }) => held.has(id) || away.has(id))
}

/** `aside` with the mark for `id` no longer owed. */
const unowed = (aside: AsideState, id: string): ReadonlyArray<AsideMark> =>
  aside.owed.filter((mark) => mark.id !== id)

const without = (
  ids: ReadonlyArray<string>,
  id: string
): ReadonlyArray<string> => ids.filter((other) => other !== id)

/** `a` with what `b` holds after it, each note once, its first time kept. */
function merged(a: Holding, b: Holding): Holding {
  const seen = new Set(a.held)
  const held = [...a.held, ...b.held.filter((id) => !seen.has(id))]
  return {
    held,
    heldAt: { ...b.heldAt, ...a.heldAt },
    ...lostBut({ ...b.lost, ...a.lost }, new Set(held)),
  }
}

/** `lost` without `ids`, or nothing when that leaves none. */
function lostBut(
  lost: NonNullable<Holding["lost"]>,
  ids: ReadonlySet<string>
): Pick<Holding, "lost"> {
  const left = Object.entries(lost).filter(([id]) => !ids.has(id))
  return left.length === 0 ? {} : { lost: Object.fromEntries(left) }
}

/** What the home of `state.pairing` holds, as one value. */
const holdingNow = ({ held, heldAt, lost }: Holding): Holding =>
  lost === undefined ? { held, heldAt } : { held, heldAt, lost }

/** `state` with `holding` in place of what it held. */
function withHolding(state: VoiceHomeState, holding: Holding): VoiceHomeState {
  const { lost: _was, ...rest } = state
  return { ...rest, ...holding }
}

const holdsNone = ({ held, lost }: Holding): boolean =>
  held.length === 0 && lost === undefined

/**
 * Where an earlier build's word goes when the first pairing this phone is
 * seen under is none (C288): a key no pairing id takes (they are UUIDs), so
 * it is kept and never read as held.
 */
export const UNKNOWN_PAIRING = ""

/**
 * The record under `pairing` (HP1): what the pairing it was under holds goes
 * to `others`, and what `pairing`'s home was heard to hold comes back (an
 * earlier build's word: `UNKNOWN_PAIRING`).
 */
function repaired(
  state: VoiceHomeState,
  pairing: string | null
): VoiceHomeState {
  if (pairing === null && state.pairing === null) {
    if (holdsNone(state)) return state
    return {
      ...withHolding(state, { held: [], heldAt: {} }),
      others: {
        ...state.others,
        [UNKNOWN_PAIRING]: merged(
          state.others[UNKNOWN_PAIRING] ?? { held: [], heldAt: {} },
          holdingNow(state)
        ),
      },
    }
  }
  if (pairing === state.pairing) return state
  const current = holdingNow(state)
  const others: Record<string, Holding> = { ...state.others }
  let next: Holding = { held: [], heldAt: {} }
  if (state.pairing === null) {
    next = current
  } else if (!holdsNone(current)) {
    others[state.pairing] = Object.hasOwn(others, state.pairing)
      ? merged(others[state.pairing], current)
      : current
  }
  if (pairing !== null && Object.hasOwn(others, pairing)) {
    next = merged(others[pairing], next)
    delete others[pairing]
  }
  return { ...withHolding(state, next), pairing, others }
}

export function stepVoiceHome(
  state: VoiceHomeState,
  event: VoiceHomeEvent
): VoiceHomeState {
  switch (event.kind) {
    case "copied": {
      if (settled(state, event.note.id)) return state
      return {
        ...state,
        // A note tried again waits as its store offered it now.
        refused: state.refused.filter(({ id }) => id !== event.note.id),
        waiting: [...state.waiting, event.note],
        roomless: without(state.roomless, event.note.id),
      }
    }
    case "roomless": {
      if (settled(state, event.id) || state.roomless.includes(event.id)) {
        return state
      }
      return { ...state, roomless: [...state.roomless, event.id] }
    }
    case "listed": {
      // Another home's word says nothing of this one's (HP1).
      if (event.pairing !== state.pairing) return state
      // Its set-aside mark goes first: a copy that waits is what keeps a mark
      // from being forgotten once no store lists the note (MIC2, #4322).
      if (state.aside.owed.some(({ id }) => id === event.id)) return state
      const waiting = state.waiting.filter(({ id }) => id !== event.id)
      const roomless = without(state.roomless, event.id)
      return waiting.length === state.waiting.length &&
        roomless.length === state.roomless.length
        ? state
        : { ...state, waiting, roomless }
    }
    case "unsendable": {
      return state.roomless.includes(event.id)
        ? { ...state, roomless: without(state.roomless, event.id) }
        : state
    }
    case "paired": {
      return offeredAnew(repaired(state, event.pairing))
    }
    case "no-sound": {
      if (event.pairing !== state.pairing || !state.held.includes(event.id))
        return state
      const { [event.id]: _since, ...heldAt } = state.heldAt
      return {
        ...state,
        held: without(state.held, event.id),
        heldAt,
        lost: { ...state.lost, [event.id]: state.heldAt[event.id] ?? null },
      }
    }
    case "sound": {
      const since = state.lost?.[event.id]
      if (event.pairing !== state.pairing || since === undefined) return state
      // Sent again and refused: the sound home gives isn't this copy's.
      if (state.refused.some(({ id }) => id === event.id)) return state
      return withHolding(
        state,
        merged(holdingNow(state), {
          held: [event.id],
          heldAt: since === null ? {} : { [event.id]: since },
        })
      )
    }
    case "held":
    case "refused": {
      const copied = state.waiting.find((note) => note.id === event.id)
      // Sent straight from its own store, for want of room for a copy (VO3).
      const straight = state.roomless.includes(event.id)
      if (copied === undefined && !straight) return state
      // A word heard after the pairing changed is another home's: the copy
      // waits, and goes to this one (HP1).
      if (
        event.pairing !== state.pairing &&
        (event.kind === "held" || homesWord(event))
      ) {
        return state
      }
      const waiting = state.waiting.filter((note) => note.id !== event.id)
      const roomless = without(state.roomless, event.id)
      // A refusal tried again and sent straight, with no copy to offer it
      // again (VO2, VO3): home's new word replaces it.
      const earlier = state.refused.filter(({ id }) => id !== event.id)
      // Stored anew, home has no mark on it, whatever it took before (HLS1);
      // one deleted for good takes none.
      const anew =
        event.kind === "held" &&
        event.deleted !== true &&
        Object.hasOwn(state.lost ?? {}, event.id)
      return event.kind === "held"
        ? {
            ...withHolding(
              state,
              merged(holdingNow(state), {
                held: [event.id],
                heldAt: { [event.id]: event.at },
              })
            ),
            waiting,
            roomless,
            refused: earlier,
            told: without(state.told, event.id),
            aside: anew
              ? {
                  ...state.aside,
                  answered: without(state.aside.answered, event.id),
                }
              : state.aside,
          }
        : {
            ...state,
            waiting,
            roomless,
            refused: [
              ...earlier,
              {
                id: event.id,
                why: event.why,
                because: event.because,
                note: copied ?? event.note,
                to: event.pairing,
                ...(state.home === null ? {} : { by: state.home }),
              },
            ],
            // A note home will never hold can never take its mark.
            aside: { ...state.aside, owed: unowed(state.aside, event.id) },
          }
    }
    case "retried": {
      const refusal = state.refused.find((each) => each.id === event.id)
      // Longer than home keeps, it would be refused again.
      if (
        refusal === undefined ||
        refusal.retrying === true ||
        !retryable(refusal)
      ) {
        return state
      }
      // It stays refused, its copy named, until its store offers it again.
      return {
        ...state,
        refused: state.refused.map((each) =>
          each === refusal ? { ...each, retrying: true } : each
        ),
      }
    }
    case "unretried": {
      const refusal = state.refused.find((each) => each.id === event.id)
      if (refusal?.retrying !== true) return state
      const { retrying: _retrying, ...kept } = refusal
      return {
        ...state,
        refused: state.refused.map((each) => (each === refusal ? kept : each)),
        // Refused again as it was: nothing goes straight for it (VO3).
        roomless: without(state.roomless, event.id),
      }
    }
    case "home-is": {
      const { version } = event
      const goes = (each: VoiceRefusal): boolean =>
        each.retrying !== true && each.by !== version && homeCouldLearn(each)
      if (state.home === version && !state.refused.some(goes)) return state
      return {
        ...state,
        home: version,
        // As `retried`: each stays refused until its store offers it again.
        refused: state.refused.map((each) =>
          goes(each) ? { ...each, retrying: true } : each
        ),
      }
    }
    case "told": {
      const news = event.ids.filter((id) => !state.told.includes(id))
      return news.length === 0
        ? state
        : { ...state, told: [...state.told, ...news] }
    }
    case "aside": {
      const { owed, answered } = state.aside
      if (
        owed.some((mark) => mark.id === event.id) ||
        answered.includes(event.id) ||
        state.refused.some((refusal) => refusal.id === event.id)
      ) {
        return state
      }
      return {
        ...state,
        aside: {
          owed: [
            ...owed,
            event.from === undefined
              ? { id: event.id, at: event.at }
              : { id: event.id, at: event.at, from: event.from },
          ],
          answered,
        },
      }
    }
    case "gone": {
      const gone = new Set(event.ids)
      // A mark is owed to whichever home holds its note, this pairing's or
      // not, or held it: it may give the sound after all.
      const held = new Set(
        [holdingNow(state), ...Object.values(state.others)].flatMap(
          (holding) => [...holding.held, ...Object.keys(holding.lost ?? {})]
        )
      )
      const waiting = new Set(state.waiting.map((note) => note.id))
      const owed = state.aside.owed.filter(
        (mark) =>
          !gone.has(mark.id) || held.has(mark.id) || waiting.has(mark.id)
      )
      if (owed.length === state.aside.owed.length) return state
      return { ...state, aside: { ...state.aside, owed } }
    }
    case "overflow": {
      const dropped = new Set(event.ids)
      const owed = state.aside.owed.filter((mark) => !dropped.has(mark.id))
      if (owed.length === state.aside.owed.length) return state
      return { ...state, aside: { ...state.aside, owed } }
    }
    case "unowed": {
      if (!state.aside.owed.some((mark) => mark.id === event.id)) return state
      return {
        ...state,
        aside: { ...state.aside, owed: unowed(state.aside, event.id) },
      }
    }
    case "marked":
    case "unmarkable": {
      if (!state.aside.owed.some((mark) => mark.id === event.id)) return state
      return {
        ...state,
        aside: {
          owed: unowed(state.aside, event.id),
          answered: [...state.aside.answered, event.id].slice(
            -ASIDE_ANSWERED_MAX
          ),
        },
      }
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * How copying one note for home ended (`./runtime`'s `copy`): copied (or
 * already), no room for the copy or for the record naming it, so it goes
 * straight from its own store (VO3), or refused still, other audio being
 * kept under its id (VO2).
 */
export type CopyEnd = "copied" | "roomless" | "unkept"

/** What one copy pass (`lib/home-link/voice-copy`) could not copy, and why. */
export type CopyPass = {
  /** Notes whose audio is gone from this phone: they can never go home. */
  readonly gone: ReadonlySet<string>
  /** Notes this phone failed to copy: other audio under its id, or an error. */
  readonly faults: number
}

/** What this phone holds and can't send home, by why (LA14). */
export type Unsendable = {
  /** Notes the last copy pass found no audio for. */
  readonly gone: number
}

export const NO_PASS: CopyPass = { gone: new Set(), faults: 0 }

/** `pass` with one note's end counted. */
export function passWith(pass: CopyPass, end: CopyEnd | "fault"): CopyPass {
  switch (end) {
    // One with no room for a copy goes straight from its own store (VO3).
    case "copied":
    case "roomless": {
      return pass
    }
    case "unkept":
    case "fault": {
      return { ...pass, faults: pass.faults + 1 }
    }
    default: {
      return assertNever(end)
    }
  }
}

/**
 * How the voice lane's run ends: as its exchange did, unless that sent all
 * it had and the pass before it left notes it could still copy uncopied:
 * then the run fails as this phone's fault. One with no room for a copy
 * went straight from its own store (VO3), and one whose audio is gone fails
 * nothing, since no run could send it; Settings names it instead.
 */
export function runEnd(
  pass: CopyPass,
  exchanged: HomeExchanged
): HomeExchanged {
  if (exchanged.kind !== "synced") return exchanged
  if (pass.faults > 0) return { kind: "failed", why: "fault" }
  return exchanged
}

const isString = (value: unknown): value is string => typeof value === "string"

const OFS: ReadonlySet<unknown> = new Set(VOICE_OFS)

/** Extra fields a note's own query carries, never one of `of`, `ref` or `at`. */
function isFields(value: unknown): boolean {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([key, field]) => !["of", "ref", "at"].includes(key) && isString(field)
    )
  )
}

function isOut(value: unknown): value is VoiceOut {
  return (
    isRecord(value) &&
    isString(value.id) &&
    OFS.has(value.of) &&
    isString(value.ref) &&
    isString(value.at) &&
    isString(value.contentType) &&
    (value.fields === undefined || isFields(value.fields))
  )
}

/** The record's `heldAt`, or `{}` for one written before it was noted. */
function heldAtOf(value: unknown): Record<string, string> | null {
  if (value === undefined) return {}
  if (!isRecord(value)) return null
  const heldAt: Record<string, string> = {}
  for (const [id, at] of Object.entries(value)) {
    if (!isString(at)) return null
    heldAt[id] = at
  }
  return heldAt
}

/** One pairing's word as stored, or null for one this build cannot read. */
function holdingOf(value: unknown): Holding | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.held) ||
    !value.held.every(isString)
  ) {
    return null
  }
  const heldAt = heldAtOf(value.heldAt)
  if (heldAt === null) return null
  // A record kept before home could be heard to lose one says none lost.
  const lost = isRecord(value.lost)
    ? Object.entries(value.lost).flatMap(([id, since]) =>
        since === null || isString(since) ? [[id, since] as const] : []
      )
    : []
  return {
    held: value.held,
    heldAt,
    ...lostBut(Object.fromEntries(lost), new Set(value.held)),
  }
}

/** The record's `others`, or none for one written before HP1. */
function othersOf(value: unknown): Record<string, Holding> | null {
  if (value === undefined) return {}
  if (!isRecord(value)) return null
  const others: Record<string, Holding> = {}
  for (const [pairing, stored] of Object.entries(value)) {
    const holding = holdingOf(stored)
    if (holding === null) return null
    others[pairing] = holding
  }
  return others
}

const KINDS: ReadonlySet<unknown> = new Set(REFUSAL_KINDS)
const isKind = (value: unknown): value is RefusalKind => KINDS.has(value)

/** A refusal as kept: `because` any word, so a newer build's kind reads. */
type KeptRefusal = Omit<VoiceRefusal, "because" | "note"> & {
  readonly because?: string
  readonly note?: unknown
}

function isRefusal(value: unknown): value is KeptRefusal {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.why) &&
    (value.because === undefined || isString(value.because)) &&
    (value.retrying === undefined || value.retrying === true) &&
    (value.by === undefined || isString(value.by)) &&
    (value.to === undefined || isString(value.to))
  )
}

/**
 * A kept refusal as this build reads it: a kind, or a note, it doesn't know
 * (a newer build's) is dropped, the refusal kept, so one word never makes
 * the record unreadable. Written back as read, so the word goes from this phone's
 * copy, never from home.
 */
function refusalOf({ because, note, ...rest }: KeptRefusal): VoiceRefusal {
  return {
    ...rest,
    ...(isKind(because) ? { because } : {}),
    ...(isOut(note) ? { note } : {}),
  }
}

const isMark = (value: unknown): value is AsideMark =>
  isRecord(value) &&
  isString(value.id) &&
  isString(value.at) &&
  (value.from === undefined || isString(value.from))

/** The record's `aside`, or none owed for one written before MIC2. */
function asideOf(value: unknown): AsideState | null {
  if (value === undefined) return NO_ASIDE
  if (
    !isRecord(value) ||
    !Array.isArray(value.owed) ||
    !value.owed.every(isMark) ||
    !Array.isArray(value.answered) ||
    !value.answered.every(isString)
  ) {
    return null
  }
  // A record an earlier build wrote may carry more (a count of runs home
  // found no note, marks given up): only the mark and its time are read.
  return {
    owed: value.owed.map(({ id, at, from }) =>
      from === undefined ? { id, at } : { id, at, from }
    ),
    answered: value.answered,
  }
}

/** The stored record, or null for one this build cannot read. */
export function parseVoiceHome(raw: string): VoiceHomeState | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (
    !isRecord(value) ||
    !Array.isArray(value.waiting) ||
    !value.waiting.every(isOut) ||
    !Array.isArray(value.refused) ||
    !value.refused.every(isRefusal) ||
    !Array.isArray(value.roomless) ||
    !value.roomless.every(isString)
  ) {
    return null
  }
  const holding = holdingOf(value)
  const others = othersOf(value.others)
  const aside = asideOf(value.aside)
  if (holding === null || others === null || aside === null) return null
  const pairing = value.pairing ?? null
  if (pairing !== null && !isString(pairing)) return null
  return {
    waiting: value.waiting,
    pairing,
    ...holding,
    others,
    refused: value.refused.map(refusalOf),
    roomless: value.roomless,
    aside,
    home: isString(value.home) ? value.home : null,
    told: Array.isArray(value.told) ? value.told.filter(isString) : [],
  }
}
