/**
 * The runtime behind `./model`: it owns the credential port, the transport,
 * the person's one operation and the drain's one run (what goes beside
 * what is `./model`'s), and the pace every request takes a turn on
 * (`./pace`), and decides which result is stale. Its ports and the link it
 * hands out are typed in `./contract`; what an answer says of home is read
 * by `./answers`, and a pairing's end by `./settle`. The
 * Home server block reads its snapshot and calls these methods; it holds no
 * request of its own.
 *
 * LA15 and LA22 (docs/learner-data-authority.md), as this module holds them:
 *
 * - **Nothing is sent but by a method a caller called:** a tap's (`sync`,
 *   `send`, pairing and Unpair), a screen's read (`keep`, or `read` beside them all), the lanes' drain
 *   (`drain`, which only `lib/home-link/lanes` calls, LA15), whether home
 *   serves this build (`look`, #2843) or still knows this phone (`check`,
 *   SIGNIN1). Creating the runtime and `load` read only the phone's own
 *   record.
 * - **No retry.** A failed request is said once and left; the next tap, or
 *   the drain's next ask (LA15), is the next try. One exception: a write of
 *   Ideas home calls late, having written nothing, goes again, twice at most
 *   (WRO1, `./write-order`).
 * - **Home's busy is kept** (AD3): the first `429` a sync or send hears,
 *   or home's overload (`503 service_overloaded` with a `Retry-After`,
 *   `overloaded`, HERD2), leaves nothing more to send until home's
 *   `Retry-After` has passed (`homeBusyFor`; both read in `./answers`);
 *   until then the link answers every request of every run busy itself, as
 *   home last did, so each says so in its own words and sends nothing. The end of the wait is an event (`cooled`) the drain's
 *   watches hear and ask once on (`./kept-watch`).
 * - **Stop ends a sync, a send or a keep, and the background those and a
 *   drain run,** after the request in flight: the `get` or `send` it is handed refuses to send once
 *   stopped. A run is over only once every request it started has settled.
 * - **Unpair forgets the credential on the phone** whether or not home was
 *   told, and says which; a phone that could not forget it stays paired and
 *   says so.
 * - **The credential goes only to the paired base, over https,** never on a
 *   sync read (`native-http` refuses a credentialed `http:` request): a
 *   send's `send` takes a path, and the base is the one stored with the
 *   token.
 *
 * HR1 (`__tests__/home-restart.test.ts`): a `502` or `504`, home's door
 * answering for a server restarting, is held as a silence and said as
 * itself (`./answers`' `fromHomesDoor`, read in `heard`), so the hold's tries ask again until home is back.
 *
 * AW1 (`./away`): a stretch away is told to `report` once; while its hold
 * lasts, a drain, `keep`'s `onItsOwn`, `read` and `look` send nothing
 * (`HomeAwayError`); sync, send, `keep`, pairing and Unpair still go;
 * `onNetwork` and `lookAgain` end the hold.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"

import { stringFieldOf } from "@/lib/device-backend/common"
import type { HomeGet } from "@/lib/device-backend/home-sync"
import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import type { HomeRequest } from "@/lib/device-backend/native-http"
import { HomeAwayError } from "@/lib/device-backend/native-http/no-answer"
import type { HomeBlockedError } from "@/lib/device-backend/native-http/no-answer"
import { ForeignCallError } from "@/lib/intent/foreign"

import {
  LET_GO,
  LetGoError,
  letGoNow,
  unlessLetGo,
} from "@/lib/intent/unless-let-go"
import {
  BLOCKED_SUMMARY,
  doorError,
  fromHomesDoor,
  HOME_BUSY,
  UNSENT_BUSY,
  unsent,
  homeBusyFor,
  overloaded,
  retryAfterMs,
} from "./answers"
import type { HomeLink, HomeLinkPorts } from "./contract"
import type {
  HomeLinkEvent,
  HomeLinkState,
  Pairing as LinkPairing,
  PairFailure,
  Refusal,
  Run,
  RunStart,
} from "./model"
import {
  awayHeld,
  homeBusy,
  INITIAL,
  pairingIn,
  refusalOf,
  releasedBy,
  step,
  working,
  writing,
} from "./model"
import { createPace } from "./pace"
import { scopeOf } from "./sent"
import type { PairingRecord } from "./settle"
import {
  blockedOf,
  pairRefusalOf,
  parsePairing,
  settleRead,
  thrownFailureOf,
  unanswered,
} from "./settle"

/**
 * The link says paired, but the record on the phone has gone (a key the
 * Keystore lost since the read): the run is turned away as `gone`.
 */
class PairingGoneError extends Error {
  override name = "PairingGoneError"
}

/** One run of the drain: whether something stopped it to go first. */
type DrainRun = { preempted: boolean }

/** The person's side of the link, or the drain's (`./model`). */
type Side = "person" | "drain"

export function createHomeLink(ports: HomeLinkPorts): HomeLink {
  let state = INITIAL
  let loading: Promise<void> | null = null
  // An Unpair that told home but could not forget the token: the retry
  // finds home no longer holds it, or finds no record left to send.
  let toldBefore = false
  const listeners = new Set<() => void>()
  const missingListeners = new Set<() => void>()

  /**
   * Whether trying the credential port again could help: false only for a
   * `ForeignCallError` its port classified so (`CredentialPort`).
   */
  const retryable = (error: unknown): boolean =>
    !(error instanceof ForeignCallError) || error.error.retryable

  /**
   * Reads the phone's own record, once: whatever the read comes to,
   * `./settle` makes it what the link's `read` finds.
   */
  const load = (): Promise<void> => {
    loading ??= ports.credential.read().then(
      ({ record, lost, keptBusyForMs }) => {
        const found = record === null ? null : parsePairing(record)
        if (found !== null) busyElsewhere(found.base, keptBusyForMs)
        if (found !== null) {
          ports.noteScope?.(found.id, scopeOf(found.base, found.account))
        }
        dispatch({
          type: "read",
          found: settleRead({ kind: "read", record, lost }),
        })
      },
      (error: unknown) => {
        dispatch({
          type: "read",
          found: settleRead({ kind: "failed", retryable: retryable(error) }),
        })
      }
    )
    return loading
  }

  // The runs waiting on the pairing record's read, by ticket (#3152).
  const parkedRuns = new Map<number, (to: LinkPairing) => void>()
  let nextTicket = 0

  const dispatch = (event: HomeLinkEvent): void => {
    const next = step(state, event)
    if (next === state) return
    const before = state
    state = next
    for (const { ticket, to } of releasedBy(before, next)) {
      const release = parkedRuns.get(ticket)
      parkedRuns.delete(ticket)
      release?.(to)
    }
    for (const listener of listeners) listener()
  }

  /**
   * Waits, as the link's state, for the pairing record's read (#3152): a
   * run asked for while it is read parks here, and the read's end releases
   * it with what the read found. Starts the read, should nothing have yet.
   */
  const parked = (): Promise<LinkPairing> =>
    new Promise((resolve) => {
      nextTicket += 1
      const ticket = nextTicket
      parkedRuns.set(ticket, resolve)
      dispatch({ type: "parked", ticket })
      void load()
    })

  /** Whether this phone is paired, once the record's read has ended. */
  const known = async (): Promise<LinkPairing> =>
    state.link.kind === "reading" ? parked() : pairingIn(state)

  /** A refusal said as a run's end. */
  const refused = (why: Refusal): Run<never> => ({ kind: "refused", why })

  const readPairing = async (): Promise<PairingRecord | null> => {
    const { record, busyForMs } = await ports.credential.read()
    const found = record === null ? null : parsePairing(record)
    if (found !== null) busyElsewhere(found.base, busyForMs)
    return found
  }

  const stopped = (side: Side): boolean =>
    side === "drain"
      ? state.drain.kind === "draining" && state.drain.stopping
      : working(state.activity) && state.activity.stopping

  const pace = createPace(ports, ports.paceMemory ?? null)

  // Home's busy (AD3): the cancel of the timer that ends it, while it lasts.
  let cancelCooling: (() => void) | null = null
  const cool = (): void => {
    cancelCooling?.()
    cancelCooling = null
    dispatch({ type: "cooled", at: ports.now() })
    armCooling()
  }
  /** The timer for the soonest end of a home's busy still under way. */
  const armCooling = (): void => {
    const ends = Object.values(state.busyHomes)
    if (ends.length === 0) return
    cancelCooling?.()
    cancelCooling = ports.after(
      Math.max(Math.min(...ends) - ports.now(), 0),
      cool
    )
  }
  /**
   * Whether home is still to be left alone; a wait already over ends here,
   * as well as on its timer, which a backgrounded WebView can hold back.
   */
  const homeBusyNow = (
    /** The home a request goes to; the link's own busy if none (#3127). */
    base?: string
  ): boolean => {
    const now = ports.now()
    const busy =
      base === undefined
        ? homeBusy(state, now)
        : (state.busyHomes[base] ?? now) > now
    if (busy) return true
    if (Object.values(state.busyHomes).some((until) => until <= now)) cool()
    return false
  }
  const heardBusy = (
    answer: HomeAnswer,
    /** The home that said it: the base its request went to (#3127). */
    base: string
  ): void => {
    // One lesson a busy stretch: requests already out when it began come
    // back busy too, and say nothing more of home's rate. Only a `429` is
    // home's limiter: an overload's `Retry-After` (`503`, HERD2) is how long
    // home has no room, as while it starts after a restart, and says nothing
    // of how fast its bucket refills, so the pace learns nothing from it
    // (HR2), and kept across page loads it would slow every request for a day.
    const learning =
      answer.status === 429 && !((state.busyHomes[base] ?? 0) > ports.now())
    pace.spend(learning ? retryAfterMs(answer.retryAfter) : null)
    const forMs = homeBusyFor(answer.retryAfter)
    dispatch({ type: "homeBusy", until: ports.now() + forMs, base })
    armCooling()
    // Ignored: its port reported it, and this page keeps the wait itself.
    ports.credential.busy?.(base, forMs).catch(() => undefined)
  }
  /**
   * Home asked the phone's native sender to leave it alone, for `forMs` more
   * (AD3): its bucket is empty for this page too. Read with the pairing, and
   * before a Sync, so before any run that sends.
   */
  const busyElsewhere = (base: string, forMs = 0): void => {
    if (forMs <= 0 || homeBusyNow(base)) return
    pace.spend(null)
    dispatch({ type: "homeBusy", until: ports.now() + forMs, base })
    armCooling()
  }

  // Every request each side's run started, until it settles: a caller can
  // give up on one (requestJSON's own deadline) that the native call still
  // completes, and the next tap must not race it.
  const inFlight: Record<Side, Set<Promise<void>>> = {
    person: new Set(),
    drain: new Set(),
  }
  const track = (
    side: Side,
    request: Promise<HomeAnswer>
  ): Promise<HomeAnswer> => {
    const settled = request.then(
      () => undefined,
      () => undefined
    )
    inFlight[side].add(settled)
    void settled.then(() => inFlight[side].delete(settled))
    return request
  }

  // Away from home (AW1): the cancel of the timer that ends the hold.
  let cancelLapse: (() => void) | null = null
  const lapse = (): void => {
    cancelLapse?.()
    cancelLapse = null
    dispatch({ type: "lapsed" })
  }
  /** Whether the hold away lasts; one already over ends here, as `homeBusyNow`'s. */
  const awayNow = (): boolean => {
    if (awayHeld(state, ports.now())) return true
    if (state.away?.heldUntil != null) lapse()
    return false
  }
  /**
   * Whether home answered `answered`, or `cause` found it silent; `summary`
   * is what the native log says as the stretch starts.
   */
  const reached = (
    answered: boolean,
    cause: unknown = null,
    summary = "Away from home: home didn't answer."
  ): void => {
    if (answered) {
      ports.onAnswer?.(ports.now())
      // Any answer ends a stretch away and what blocked a request (NA1).
      if (state.away === null && state.blocked === null) return
      cancelLapse?.()
      cancelLapse = null
      dispatch({ type: "answered" })
      return
    }
    const before = state.away
    dispatch({ type: "unanswered", now: ports.now() })
    const after = state.away
    if (after === before || after?.heldUntil == null) return
    if (before === null) {
      ports.report?.({
        port: "home server",
        error: {
          kind: "unreachable",
          retryable: true,
          summary,
          cause,
        },
      })
    }
    cancelLapse?.()
    cancelLapse = ports.after(Math.max(after.heldUntil - ports.now(), 0), lapse)
  }
  /**
   * `request` as sent, its answer or silence told to the away state (AW1),
   * and a failure before home could answer told as itself (NA1). An answer
   * from home's door, not home (`fromHomesDoor`, HR1), is held as a silence
   * and said as itself, as a name not found is: the hold's tries then ask
   * again what found home restarting, until home answers.
   */
  const heard = (request: Promise<HomeAnswer>): Promise<HomeAnswer> =>
    request.then(
      (answer) => {
        if (fromHomesDoor(answer)) {
          const error = doorError()
          reached(false, error, BLOCKED_SUMMARY.door)
          dispatch({ type: "blocked", reason: "door", at: ports.now() })
          throw error
        }
        reached(true)
        return answer
      },
      (error: unknown) => {
        const blocked = blockedOf(error)
        if (blocked !== null) {
          // Held as a silence is (C476), so the phone asks no more often
          // than away; said as itself (NA1), so never as away.
          reached(false, error, BLOCKED_SUMMARY[blocked])
          dispatch({ type: "blocked", reason: blocked, at: ports.now() })
        } else if (unanswered(error)) {
          reached(false, error)
        }
        throw error
      }
    )
  /**
   * What a request held by the hold away is turned away with: home's door
   * again while the stretch is one home's door began (HR1), so a screen's
   * read asks again as it did on the door's answer; otherwise away (AW1).
   */
  const heldError = (): HomeAwayError | HomeBlockedError =>
    unsent(state.blocked?.reason === "door" ? doorError() : new HomeAwayError())
  const lookAgain = (fresh: boolean): void => {
    cancelLapse?.()
    cancelLapse = null
    dispatch({ type: "lookAgain", fresh })
  }
  ports.onNetwork?.(() => lookAgain(true))

  /**
   * `call` sent at its turn on the pace and tracked, its `429` starting
   * home's busy; or, while that lasts, answered busy here with nothing sent
   * and no turn taken. Unless `tapped`, held away as busy is (AW1).
   */
  const ask = async (
    side: Side,
    /** The home `call` goes to, whose busy it hears (#3127). */
    base: string,
    call: HomeRequest,
    tapped: boolean,
    /** Told the moment the request goes, after its turn (SIGNIN1). */
    onSent?: (at: number) => void
  ): Promise<HomeAnswer> => {
    const away = (): boolean => !tapped && awayNow()
    if (away()) throw heldError()
    if (homeBusyNow(base)) return UNSENT_BUSY
    const went = await pace.turn(side === "person")
    if (!went || stopped(side)) throw new SyncStoppedError()
    if (away()) throw heldError()
    if (homeBusyNow(base)) return UNSENT_BUSY
    onSent?.(ports.now())
    const answer = await track(side, heard(ports.request(call)))
    if (answer.status === 429) heardBusy(answer, base)
    // Home's overload is its busy, said to the caller as the link says it.
    if (overloaded(answer)) {
      heardBusy(answer, base)
      return HOME_BUSY
    }
    return answer
  }

  /**
   * What an answer to pairing `id`'s key, sent at `sent`, says of home
   * knowing this phone (SIGNIN1): a refusal (`401`) that it doesn't, any
   * success that it does. Anything else (busy, a fault on home) says neither.
   */
  const heardKey = (id: string, answer: HomeAnswer, sent: number): void => {
    if (answer.status === 401) {
      dispatch({ type: "heard", id, known: false, at: sent })
    } else if (answer.status >= 200 && answer.status < 300) {
      dispatch({ type: "heard", id, known: true, at: sent })
    }
  }

  /**
   * `call` to the home at `base`, sent at its turn on the pace, as the
   * person's (pairing, Unpair).
   */
  const personal = async (
    call: HomeRequest,
    base: string,
    signal?: AbortSignal
  ): Promise<HomeAnswer> => {
    await pace.turn(true)
    // Let go while it waited its turn: nothing is sent (C2456).
    if (letGoNow(signal)) throw new LetGoError()
    const answer = await ports.request(call)
    // Home busy starts the link's wait for every other request (AD3, #3127);
    // a pairing or an Unpair still goes during one, so it never waits on it.
    if (answer.status === 429 || overloaded(answer)) heardBusy(answer, base)
    // An answer ends a stretch away; a silence here is a pairing's or an
    // Unpair's own to say, and starts none (AW1). Home's door answering for
    // it (HR1) is no answer from home, so it ends nothing either.
    if (!fromHomesDoor(answer)) reached(true)
    return answer
  }

  // The drain's run under way, until it has ended, and whether a send, an
  // Unpair or a lane that goes first (RGF1) stopped it to go first.
  let draining: Promise<void> | null = null
  let drainRun: DrainRun = { preempted: false }
  /** Whether the person is pairing, read afresh after a wait. */
  const pairingNow = (): boolean => state.activity.kind === "pairing"

  /** Whether the phone is signing out, read afresh after a wait. */
  const unpairingNow = (): boolean => state.activity.kind === "unpairing"

  /** Stops the drain's run, if one runs, and resolves once it has ended. */
  const drainGone = async (): Promise<void> => {
    if (draining === null) return
    drainRun.preempted = true
    dispatch({ type: "drainStopped" })
    pace.leave(false)
    await draining
  }

  /** Shared by every run; ends once its requests have settled. */
  const work = async <T>(
    side: Side,
    pressed: RunStart,
    run: () => Promise<T>,
    /** The drain's: told if something stops it to go first. */
    mine: DrainRun = { preempted: false }
  ): Promise<Run<T>> => {
    const why = refusalOf(state, pressed)
    if (why === "reading") {
      await known()
      return work(side, pressed, run, mine)
    }
    if (why !== null) return refused(why)
    let ended = (): void => undefined
    if (side === "drain") {
      // Before anyone hears it started: a lane that goes first may stop it
      // from there (RGF1).
      drainRun = mine
      draining = new Promise((resolve) => {
        ended = resolve
      })
    }
    dispatch(pressed)
    if (side === "person" && writing(state.activity)) {
      await drainGone()
    }
    const unsubscribe = ports.onHidden(() => {
      dispatch({ type: side === "drain" ? "drainStopped" : "stopPressed" })
      pace.leave(side === "person")
    })
    try {
      const value = await run()
      // A run that resolves either finished or kept its own progress (a
      // copy stopped part way); only one that rejects with the stop ended
      // with nothing to say.
      return { kind: "done", value }
    } catch (error) {
      if (error instanceof SyncStoppedError) return { kind: "stopped" }
      if (error instanceof PairingGoneError) return refused("gone")
      throw error
    } finally {
      unsubscribe()
      await Promise.all(inFlight[side])
      if (side === "drain") {
        draining = null
        dispatch({ type: "drainEnded" })
        ended()
      } else {
        dispatch({ type: "workEnded" })
      }
    }
  }

  /** Ends a session home made that this phone keeps nothing of. */
  const signOutUnkept = (base: string, token: string): Promise<void> =>
    personal({ method: "POST", url: `${base}/auth/sign-out`, token }, base)
      // Ignored: a sign-out home does not hear leaves that session to
      // expire on its own; this phone kept nothing of it either way.
      .then(
        () => undefined,
        () => undefined
      )

  /** Whether the phone holds pairing `id`, read back; `wrote` if unreadable. */
  const holds = async (id: string, wrote: boolean): Promise<boolean> => {
    try {
      return (await readPairing())?.id === id
    } catch {
      return wrote
    }
  }

  /** One pairing request, and the token kept; why not, when it was not. */
  const finishPairing = async (
    base: string,
    code: string,
    name: string | undefined,
    id: string,
    pairedAt: number,
    signal: AbortSignal | undefined
  ): Promise<PairFailure | null> => {
    // `pairingAddress` refuses http; this is the runtime's own guard.
    if (new URL(base).protocol !== "https:") return "other"
    if (letGoNow(signal)) return "stopped"
    const asked = personal(
      {
        method: "POST",
        url: `${base}/auth/pairing/finish`,
        body: name === undefined ? { code } : { code, label: name },
      },
      base,
      signal
    )
    let answer: HomeAnswer
    try {
      const heard = await unlessLetGo(asked, signal)
      if (heard === LET_GO) {
        // Let go before home answered: nothing is kept, and a session home
        // makes for this tap anyway is ended when its answer comes.
        asked.then(
          (late) => {
            const token =
              late.status === 200 ? stringFieldOf(late.body, "token") : null
            if (token !== null) void signOutUnkept(base, token)
          },
          () => undefined
        )
        return "stopped"
      }
      answer = heard
    } catch (error) {
      return thrownFailureOf(error)
    }
    // Home's overload is busy, not a pairing it can't do (AD3, #3127);
    // `pairRefusalOf` reads it by its code (#3099).
    if (answer.status !== 200) return pairRefusalOf(answer)
    const token = stringFieldOf(answer.body, "token")
    if (token === null) return "other"
    // Home's id for this phone, from a home that gives one (C496).
    const phoneId = stringFieldOf(answer.body, "phoneId")
    // Home's name for the account, the same for each phone it pairs (C751).
    const account = stringFieldOf(answer.body, "account")
    if (letGoNow(signal)) {
      void signOutUnkept(base, token)
      return "stopped"
    }
    // The keeping can't be stopped: a let go during it is said at once, and
    // what the phone holds once it ends is read back.
    const lettingGo = (): void => {
      dispatch({ type: "pairLettingGo" })
    }
    signal?.addEventListener("abort", lettingGo, { once: true })
    let wrote: boolean
    // A build with no way to keep a pairing says so, not "try again" (#3972).
    let cantKeep = false
    try {
      await ports.credential.write(
        JSON.stringify({
          base,
          token,
          id,
          pairedAt,
          phoneId,
          account,
          name: name ?? null,
        })
      )
      wrote = true
    } catch (error) {
      wrote = false
      cantKeep = !retryable(error)
    } finally {
      signal?.removeEventListener("abort", lettingGo)
    }
    const letGo = letGoNow(signal)
    const kept = letGo ? await holds(id, wrote) : wrote
    if (!kept) {
      // Home made a session this phone cannot keep: end it, in the same
      // tap, rather than leave it to expire. Its answer is not waited on:
      // the pairing has ended either way, and a wait on home here would
      // keep the form gray with nothing left to let go of.
      void signOutUnkept(base, token)
      return letGo ? "stopped" : cantKeep ? "cant-keep" : "not-kept"
    }
    // Outside the credential's try: the pairing is kept whatever the note does.
    ports.noteScope?.(id, scopeOf(base, account))
    return null
  }

  const written = (
    path: string,
    write: Promise<HomeAnswer>
  ): Promise<HomeAnswer> => {
    ports.onWrite?.(path)
    return write.finally(() => ports.onWrite?.(path))
  }

  /**
   * Home answers a route it doesn't have in plain words ("not found"); a
   * record it doesn't hold comes as its JSON error.
   */
  const heardMissing = ({ status, body }: HomeAnswer): void => {
    if (status !== 404 || body.trimStart().startsWith("{")) return
    for (const listener of missingListeners) listener()
  }

  /** A run with a `send` to the paired home, after `pressed` starts it. */
  const credentialed = <T>(
    side: Side,
    pressed: RunStart,
    tapped: boolean,
    run: (send: HomeCall) => Promise<T>,
    mine?: DrainRun
  ): Promise<Run<T>> => {
    const exchange = async (): Promise<T> => {
      const pairing = await readPairing()
      if (pairing === null) throw new PairingGoneError()
      const send: HomeCall = (method, path, body, range) => {
        if (!path.startsWith("/")) {
          return Promise.reject(new Error(`not a path: ${path}`))
        }
        const go = async (writeOrder: number | null): Promise<HomeAnswer> => {
          // Before its turn on the pace, which a stopped run is let go from once.
          if (stopped(side)) throw new SyncStoppedError()
          // When the request went; a busy answer sends nothing and says
          // nothing of the key.
          const went: { at: number | null } = { at: null }
          const answer = await ask(
            side,
            pairing.base,
            {
              method,
              url: `${pairing.base}${path}`,
              token: pairing.token,
              ...(body === undefined ? {} : { body }),
              ...(range === undefined ? {} : { range }),
              ...(writeOrder === null ? {} : { writeOrder }),
            },
            tapped,
            (at) => {
              went.at = at
            }
          )
          if (went.at !== null) heardKey(pairing.id, answer, went.at)
          heardMissing(answer)
          return answer
        }
        // Its place is the one it was asked at, not its turn on the pace: a
        // write that goes ahead of it holds the newer record (WRO1).
        const sent = ports.writeOrder?.inOrder(method, path, go) ?? go(null)
        return method === "GET" ? sent : written(path, sent)
      }
      return run(send)
    }
    return work(side, pressed, exchange, mine)
  }

  /**
   * One request with the credential on the drain's turn of the pace, or, for
   * what a screen brings (`isAhead`), the one ahead of it, holding no activity, so it goes beside whatever the person or a lane is doing.
   */
  const beside = async (
    method: "GET" | "PUT",
    path: string,
    body?: string,
    isAhead = false,
    /** Whether it is still to go once its turn comes. */
    wanted: () => boolean = () => true
  ): Promise<Run<HomeAnswer>> => {
    const { link } = state
    if (link.kind !== "paired" || link.standing.kind === "forgotten")
      return refused("unpaired")
    // Pairing again (SIGNIN3): the new pairing is known once made.
    if (pairingNow()) return refused("pairing")
    const pairing = await readPairing()
    if (pairing?.id !== link.id) return refused("gone")
    if (awayNow()) throw heldError()
    if (homeBusyNow()) return { kind: "done", value: UNSENT_BUSY }
    // An Unpair can still fail, so this says busy: asked again, it hears how.
    if (unpairingNow()) return refused("busy")
    const went = isAhead
      ? await pace.screenTurn().then(wanted)
      : await pace.turn(false)
    if (!went) return { kind: "stopped" }
    // Home may have asked to be left alone while this waited its turn, or
    // the person may have started pairing again, or unpaired.
    if (awayNow()) throw heldError()
    if (homeBusyNow()) return { kind: "done", value: UNSENT_BUSY }
    if (pairingNow()) return refused("pairing")
    if (unpairingNow()) return refused("busy")
    const now = pairingIn(state)
    if (now.kind !== "paired") return refused("unpaired")
    if (now.id !== pairing.id) return refused("gone")
    const sent = ports.now()
    const answer = await heard(
      ports.request({
        method,
        url: `${pairing.base}${path}`,
        token: pairing.token,
        ...(body === undefined ? {} : { body }),
      })
    )
    const over = overloaded(answer)
    if (answer.status === 429 || over) heardBusy(answer, pairing.base)
    heardKey(pairing.id, answer, sent)
    return { kind: "done", value: over ? HOME_BUSY : answer }
  }

  return {
    getSnapshot: (): HomeLinkState => state,

    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },

    load,

    async pair(address, code, name, signal): Promise<void> {
      const before = state
      dispatch({ type: "pairPressed", base: address.base })
      if (state === before) return
      // Over a pairing home forgot (SIGNIN3): no run under the old key goes
      // on beside the new pairing, nor a check waiting its turn. Its key is
      // not signed out; home refused it.
      if (before.link.kind === "paired") {
        pace.leave(false)
        if ((await unlessLetGo(drainGone(), signal)) === LET_GO) {
          dispatch({ type: "pairFailed", failure: "stopped" })
          return
        }
      }
      const { base } = address
      const id = crypto.randomUUID()
      const at = ports.now()
      const failure = await finishPairing(base, code, name, id, at, signal)
      dispatch(
        failure === null
          ? { type: "paired", base, id, at, name: name ?? null }
          : { type: "pairFailed", failure }
      )
    },

    async check(): Promise<boolean> {
      const { link } = state
      if (link.kind !== "paired" || link.standing.kind === "forgotten")
        return false
      // Ignored: a record the phone can't read just now is the read's own to say
      // (`load`), and a silence the away state's (`heard`): either way the
      // check asks again at its next moment.
      const run = await beside("GET", "/auth/session").catch(() => null)
      return run?.kind === "done" && run.value.status === 200
    },

    tell: (path, body) => beside("PUT", path, body),

    async read(path): Promise<Run<HomeAnswer>> {
      if ((await known()).kind !== "paired") return refused("unpaired")
      // As its turn comes: one left and back since still goes.
      const inFrontNow = (): boolean => {
        let isHidden = false
        ports.onHidden(() => {
          isHidden = true
        })()
        return !isHidden
      }
      const run = await beside("GET", path, undefined, true, inFrontNow)
      if (run.kind === "done") heardMissing(run.value)
      return run
    },

    async unpair(signal): Promise<void> {
      const before = state
      dispatch({ type: "unpairPressed" })
      if (state === before) return
      // Home told, unless the person stops waiting for it (C2456); a let go
      // never reads or sends under a key after it, which may by then be a
      // new pairing's.
      const tell = async (): Promise<boolean> => {
        await drainGone()
        if (letGoNow(signal)) return false
        const pairing = await readPairing()
        if (pairing === null || letGoNow(signal)) return false
        const answer = await personal(
          {
            method: "POST",
            url: `${pairing.base}/auth/sign-out`,
            token: pairing.token,
          },
          pairing.base,
          signal
        )
        return answer.status >= 200 && answer.status < 300
      }
      let told = false
      const telling = tell()
      try {
        const heard = await unlessLetGo(telling, signal)
        if (heard === LET_GO) {
          // Ignored: home heard or not, this phone forgets its key now.
          telling.catch(() => undefined)
        } else {
          told = heard
        }
      } catch {
        told = false
      }
      told ||= toldBefore
      try {
        await ports.credential.clear()
      } catch {
        toldBefore = told
        dispatch({ type: "unpairFailed" })
        return
      }
      toldBefore = false
      dispatch({ type: "unpaired", told })
    },

    sync<T>(base: string, run: (get: HomeGet) => Promise<T>): Promise<Run<T>> {
      const get: HomeGet = (url, etag) => {
        if (stopped("person")) return Promise.reject(new SyncStoppedError())
        return ask(
          "person",
          base,
          {
            method: "GET",
            url,
            ...(etag === undefined ? {} : { ifNoneMatch: etag }),
          },
          true
        )
      }
      return work("person", { type: "syncPressed" }, async () => {
        if (pairingIn(state).kind === "paired") {
          // For the paired home's busy, as native code heard it.
          await readPairing().catch(() => {
            // Ignored: a Sync needs no pairing, and the next run that does
            // says what went wrong.
          })
        }
        return run(get)
      })
    },

    send<T>(run: (send: HomeCall) => Promise<T>): Promise<Run<T>> {
      return credentialed("person", { type: "sendPressed" }, true, run)
    },

    keep<T>(
      run: (send: HomeCall) => Promise<T>,
      options?: { readonly onItsOwn?: boolean }
    ): Promise<Run<T>> {
      return credentialed(
        "person",
        { type: "keepStarted" },
        options?.onItsOwn !== true,
        run
      )
    },

    async look(path: string): Promise<Run<HomeAnswer>> {
      if (!path.startsWith("/")) throw new Error(`not a path: ${path}`)
      if ((await known()).kind !== "paired") return refused("unpaired")
      const pairing = await readPairing()
      if (pairing === null) return refused("gone")
      if (awayNow()) throw heldError()
      if (homeBusyNow()) return { kind: "done", value: UNSENT_BUSY }
      // Its turn let go: the app went to the background while it waited.
      if (!(await pace.turn(false))) return { kind: "stopped" }
      // Home may have asked to be left alone while this waited its turn.
      if (awayNow()) throw heldError()
      if (homeBusyNow()) return { kind: "done", value: UNSENT_BUSY }
      const answer = await heard(
        ports.request({
          method: "GET",
          url: `${pairing.base.replace(/\/api\/v1$/, "")}${path}`,
        })
      )
      if (answer.status === 429) heardBusy(answer, pairing.base)
      if (overloaded(answer)) {
        heardBusy(answer, pairing.base)
        return { kind: "done", value: HOME_BUSY }
      }
      return { kind: "done", value: answer }
    },

    onMissing(listener): () => void {
      missingListeners.add(listener)
      return (): void => {
        missingListeners.delete(listener)
      }
    },

    async drain<T>(
      run: (send: HomeCall) => Promise<T>,
      { first = false }: { readonly first?: boolean } = {}
    ): Promise<Run<T>> {
      const start = { type: "drainStarted", first } as const
      // Another lane's run steps aside at its next request, and goes on once
      // the link frees (`./kept-watch`), as it does for a tap (RGF1).
      if (first && draining !== null) {
        dispatch({ type: "firstWaits", waits: true })
        await drainGone()
      }
      const mine: DrainRun = { preempted: false }
      const going = credentialed("drain", start, false, run, mine)
      // Started, it waits no more; turned away, nothing waits on it. Another
      // lane turned away meanwhile leaves its wait as it is.
      if (first) dispatch({ type: "firstWaits", waits: false })
      const outcome = await going
      // Only a run that started was preempted: one the link turned away
      // says why itself.
      return mine.preempted && outcome.kind !== "refused"
        ? refused("preempted")
        : outcome
    },

    stop(): void {
      if (!working(state.activity)) return
      dispatch({ type: "stopPressed" })
      pace.leave(true)
    },

    lookAgain: (): void => lookAgain(false),

    answered(): void {
      reached(true)
    },
  }
}
