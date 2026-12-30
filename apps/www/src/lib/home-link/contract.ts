/**
 * The home link's contract, types only: the ports `./runtime`'s
 * `createHomeLink` is handed (`HomeLinkPorts`, the credential's among them)
 * and the link it hands out (`HomeLink`), whose methods' comments say what
 * each may send (LA15 and LA22, docs/learner-data-authority.md). The runtime is the
 * one implementation; nothing here sends.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import type { ForeignFailure } from "@some-ui/intent-kit"

import type { HomeGet } from "@/lib/device-backend/home-sync"
import type { HomeRequest } from "@/lib/device-backend/native-http"

import type { HomeAddress } from "./address"
import type { HomeLinkState, Run } from "./model"
import type { PaceMemory } from "./pace"
import type { WriteOrder } from "./write-order"

/** How long the Keystore is given to answer a read, keep or forget. */
export const CREDENTIAL_DEADLINE_MS = 5_000

/**
 * The phone's sealed record (`HomeCredentialPlugin`): read, kept, forgotten.
 * Each rejects with a `ForeignCallError` (`@/lib/intent/foreign`), whose
 * `error.retryable` says whether trying again could help; `retryable` in
 * `./runtime` reads it, and anything else it rejects with counts as
 * retryable.
 */
export type CredentialPort = {
  read: () => Promise<{
    record: string | null
    lost: boolean
    /**
     * How long the paired home still asked the phone's native sender to leave it alone
     * (AD3, `NativeSends.java`); absent or 0 when it didn't.
     */
    busyForMs?: number
    /** As `busyForMs`, with what a page before this one told: for a page as it opens. */
    keptBusyForMs?: number
  }>
  /** The home at `base` asked this page to leave it alone for `forMs`, which native code keeps too (AD3). */
  busy?: (base: string, forMs: number) => Promise<void>
  write: (record: string) => Promise<void>
  clear: () => Promise<void>
}

export type HomeLinkPorts = {
  credential: CredentialPort
  request: (call: HomeRequest) => Promise<HomeAnswer>
  /**
   * Calls `listener` when the app goes to the background, and at once if it
   * already is; returns an unsubscribe.
   */
  onHidden: (listener: () => void) => () => void
  now: () => number
  /**
   * A clock that only moves forward, from 0 at the page's load: what the
   * pace measures its waits by (HERD1), where the wall clock (`now`) can be
   * frozen, set back or jump. `now` stands in when absent.
   */
  since?: () => number
  /** Runs `run` once, `ms` from now; returns the cancel. */
  after: (ms: number, run: () => void) => () => void
  /** Where a stretch away from home is told, once as it starts (AW1). */
  report?: (failure: ForeignFailure) => void
  /**
   * Calls `listener` when the phone's network comes back or changes;
   * returns an unsubscribe. Held for the page's life.
   */
  onNetwork?: (listener: () => void) => () => void
  /** Where the pace is kept between page loads (HERD1, `./pace`). */
  paceMemory?: PaceMemory | null
  /**
   * Told each pairing's scope (MP1, `./sent`'s `notePairingScope`): as the
   * phone's record is read, and as a pairing is made.
   */
  noteScope?: (id: string, scope: string | null) => void
  /** Numbers each write of a kind the last to arrive stands of (WRO1, `./write-order`). */
  writeOrder?: WriteOrder
  /** Told each time home answers, at `now()` (C2133, `./answered`). */
  onAnswer?: (at: number) => void
  /**
   * Told the path of a write to home, the person's or a lane's, as it is
   * asked for and as it ends: what was read before it may have changed (HERD5).
   */
  onWrite?: (path: string) => void
}

export type HomeLink = {
  getSnapshot: () => HomeLinkState
  subscribe: (listener: () => void) => () => void
  /** Reads the phone's own record, once. Sends nothing. */
  load: () => Promise<void>
  /**
   * Asks home once whether it still knows this phone (SIGNIN1): one
   * `GET /auth/session` with the key, on the drain's turn of the pace and
   * holding no activity, so it goes beside anything else. Nothing while
   * unpaired, already forgotten, held away (AW1) or while home is busy
   * (AD3). Whether home said it does. Only `./standing`'s watch calls it.
   */
  check: () => Promise<boolean>
  /**
   * Pairs with `address` by `code`, sending `name` too when the owner typed
   * one (SIGNIN2; only where home takes one, `./naming`): unpaired, or over
   * a pairing home has forgotten, which it replaces (SIGNIN3, `mayPair`).
   */
  /**
   * Pairs with home. `signal` lets the pairing go (C2456): before home
   * answers, nothing is kept and a session home makes late is signed out;
   * once the phone is keeping it, that can't stop, so what the phone holds
   * is read back and the link says that. Either way `pairFailed: stopped`
   * or `paired` ends it.
   */
  pair: (
    address: HomeAddress,
    code: string,
    name?: string,
    signal?: AbortSignal
  ) => Promise<void>
  /**
   * Signs out. `signal` stops waiting on home to hear it (C2456): the phone
   * forgets its key anyway, and says home may not have heard.
   */
  unpair: (signal?: AbortSignal) => Promise<void>
  /**
   * Runs `run` with a `get` that stops sending once `stop` is pressed or the
   * app goes to the background. Credential-free: the sync reads published
   * content only.
   */
  sync: <T>(
    /** The API base the sync reads from, whose busy it keeps (#3127). */
    base: string,
    run: (get: HomeGet) => Promise<T>
  ) => Promise<Run<T>>
  /**
   * Runs `run` with a `send` to the paired home; `refused` when unpaired or
   * busy (`./model`'s `Refusal`).
   */
  send: <T>(run: (send: HomeCall) => Promise<T>) => Promise<Run<T>>
  /**
   * As `send`, for a screen's read (Korean's look at the routine's files,
   * `./routine`; an idea answer's words, `./heard`; My data), which goes
   * beside a drain run. `onItsOwn`: a read the screen makes without the
   * person asking just then, held away from home as a drain is (AW1).
   */
  keep: <T>(
    run: (send: HomeCall) => Promise<T>,
    options?: { readonly onItsOwn?: boolean }
  ) => Promise<Run<T>>
  /**
   * As `send`, for one lane's run of the drain (`./lanes`, LA15);
   * `refused: preempted` also when a send, a pairing, an Unpair or a lane
   * that goes first stopped it to go first (`./model`). `first`: this lane
   * holds recordings home doesn't (RGF1), so a run under way steps aside at
   * its next request, and no other lane starts before this one.
   */
  drain: <T>(
    run: (send: HomeCall) => Promise<T>,
    options?: { readonly first?: boolean }
  ) => Promise<Run<T>>
  /**
   * One `GET` of `path` at the paired home's own address, outside the API
   * and without the credential: home's word on itself, which it answers
   * anyone (`/compat`, `./compat-read`). It takes the drain's turn on the
   * pace and holds no activity, so it goes beside anything the person or a
   * lane is doing; `refused` when unpaired or its record is gone, and
   * `stopped` when its turn was let go.
   */
  look: (path: string) => Promise<Run<HomeAnswer>>
  /**
   * One `PUT` of `body` to the paired home with the key, on the drain's turn
   * of the pace and holding no activity, so it goes beside a lane that is
   * stuck and takes no screen's or tap's place (#4345). Only `./running`
   * calls it. `refused` when unpaired, forgotten or pairing; `stopped` when
   * its turn was let go; throws when home doesn't answer or is held away.
   */
  tell: (path: string, body: string) => Promise<Run<HomeAnswer>>
  /**
   * One `GET` of `path` at the paired home with the key, at a turn of the
   * pace ahead of what the lanes send and behind a tap's, and holding no
   * activity, so it takes no screen's or tap's place. Only `./beside` calls
   * it, one at a time. Ends as `tell` does, and `stopped` too where the app is
   * not in front as its turn comes.
   */
  read: (path: string) => Promise<Run<HomeAnswer>>
  /**
   * Calls `listener` each time a request with the credential is answered
   * not found other than as home's JSON error, which is how home answers a
   * route it doesn't have (`./serves`); returns an unsubscribe.
   */
  onMissing: (listener: () => void) => () => void
  /** Stops the person's sync, send or read. */
  stop: () => void
  /**
   * Ends a hold away from home (AW1), so the next ask goes at once: the
   * person pulled to check again, or asked for an export (`AwayEvent`'s
   * `lookAgain`).
   */
  lookAgain: () => void
  /**
   * Tells the link home answered a way to it other than a request (Game
   * day's live socket, or the one that says what another phone wrote, LA21), ending a stretch away as an answer would.
   */
  answered: () => void
}
