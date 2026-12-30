/**
 * When a record this phone drains to home asks for a run (LA15,
 * docs/learner-data-authority.md): only while the phone is paired and the
 * app is in the foreground, at the moments that invariant names, a pull
 * among them (`pullKept`, PULL3). Never on a timer.
 *
 * The one wiring (`./lanes`) hands in each lane's record and its runtime
 * (`./kept-runtime`); this module names no record.
 *
 * **LF1 (promise): a lane turned away is asked again once it could go.**
 * - _Claim:_ a lane `watchKept` watches whose run was turned away is asked for
 *   one again, while the phone is paired and the app in front: turned away for
 *   another's, once no run goes over the link; turned away by home being busy,
 *   once its busy and any hold away from home are over too.
 * - _Family:_ what turned it away, another's run or home being busy × whether
 *   that was over before the lane's own run ended or after, at each step
 *   between × which lane was watched first × how many were turned away at once.
 * - _Proof:_ `__tests__/herd.test.ts`, "LF1", a change on this phone at each
 *   step in which another's run ends; `__tests__/home-busy.test.ts`, "LF1", a
 *   run that takes from no time to longer than home's busy to end; both over
 *   the real link.
 * - _Tolerance:_ behind another app nothing is asked: coming back asks.
 */
import { justRead } from "@/lib/pull-refresh/policy"

import { homeLink, LINK_CLOCK, pairing } from "./index"
import type { KeptRun } from "./kept-model"
import type { Kept } from "./kept-runtime"
import { drainFree, linkOpen, pairingIn } from "./model"

/** A record as the watch sees it. */
export type KeptRecord = {
  /** Moves with each change on this phone that the record hears of. */
  revision: () => number
  subscribe: (listener: () => void) => () => void
  /**
   * All the lane would send, as one value: read as its run starts and as the
   * app or the network comes back, where the same one says that nothing waits
   * since. A lane without it holds something nothing here tells of, so it runs
   * on each return, however lately it was in step.
   */
  readonly whole?: () => string | number
}

/** The document as an ask reads it: whether the app is in front. */
export type Front = Pick<Document, "visibilityState">

/**
 * Whether a run may be asked for: the phone is known to be paired (not
 * while its record is read) and the app is in front.
 */
export const mayAsk = (doc: Front): boolean =>
  pairing().kind === "paired" && doc.visibilityState === "visible"

/** When the link's pairing was made: a lane's run before it was another home's. */
export function pairedSince(): number | null {
  const { link } = homeLink().getSnapshot()
  return link.kind === "paired" ? link.since : null
}

/**
 * `home`'s last run where it still answers for the lane: none runs now, and
 * it got in step with this home moments ago (`FRESH_MS`, HERD5).
 */
export function inStepNow(
  home: Pick<Kept, "getSnapshot">,
  now: number,
  paired: number | null
): KeptRun | null {
  const { running, last } = home.getSnapshot()
  if (running || last?.kind !== "synced") return null
  // Paired later than now: the clock was set back since, and tells nothing.
  const isOtherHomes = paired !== null && paired <= now && last.at <= paired
  return !isOtherHomes && justRead(last.at, now) ? last : null
}

/** Asks for a run when the phone is paired and the app is in front. */
export function askKept(home: Kept, doc: Document): void {
  if (mayAsk(doc)) home.want()
}

/** As `askKept`, through `Kept.nudge`: for a moment that changed nothing on this phone. */
export function nudgeKept(home: Kept, doc: Document): void {
  if (mayAsk(doc)) home.nudge()
}

/**
 * A pull's ask (`./pull`): as `askKept`, resolving to how the run that
 * answers it ended, or to null when nothing was asked.
 */
export function pullKept(home: Kept, doc: Front): Promise<KeptRun | null> {
  return mayAsk(doc) ? home.pull() : Promise.resolve(null)
}

/**
 * Who turned `run` away, if anyone: the link, busy with another run, or
 * home being busy (AD3), which the link also answers for while it waits.
 */
function turnedAwayBy(run: KeptRun | null): "link" | "home" | null {
  if (run?.kind === "busy") return "link"
  return run?.kind === "failed" && run.why === "busy" ? "home" : null
}

/**
 * Asks once now; when the record changes on this phone, the app comes back to
 * the foreground or the network comes back (but not a lane with `whole`, in
 * step moments ago), the phone is paired, or the link
 * opens again after turning a run away (it frees up, home's busy ends, or
 * the hold away from home ends: one ask however many moments came while it
 * waited, AD3, AW1); until the returned unsubscribe is called.
 */
export function watchKept(
  record: KeptRecord,
  home: Kept,
  doc: Document = document,
  win: Window = window
): () => void {
  const link = homeLink()
  let revision = record.revision()
  let wasPaired = pairingIn(link.getSnapshot()).kind === "paired"
  let idle = drainFree(link.getSnapshot())
  let open = linkOpen(link.getSnapshot(), LINK_CLOCK.now())
  // Who turned the lane's last run away, while it has not been asked since:
  // read off its runs as they end, since the link frees (a run's own end)
  // before that run's end reaches the lane.
  let owed: "link" | "home" | null = null
  // The link's releases of a hold away seen, and as the lane's run started
  // (AW1): each asks once a lane whose last run found no answer.
  let releases = link.getSnapshot().awayReleases
  let releasesAtStart = releases
  // The record as the lane's last run began: what it says for the lane now.
  let sent: string | number | null = null
  // It changed while nothing could be asked, the app being away; a change
  // back to what it was counts, since what waits may be another thing.
  let isUnheard = false
  let running = home.getSnapshot().running
  let lastEnd = home.getSnapshot().last
  let stopped = false

  /** Whether what turned the last run away is over, and no ask has followed. */
  const mayGoAgain = (): boolean => {
    const state = link.getSnapshot()
    if (owed === "link") return drainFree(state)
    return owed === "home" && linkOpen(state, LINK_CLOCK.now())
  }

  const onRecord = (): void => {
    const now = record.revision()
    if (now === revision) return
    revision = now
    isUnheard ||= !mayAsk(doc)
    askKept(home, doc)
  }
  const onRun = (): void => {
    const run = home.getSnapshot()
    // A run starts as the lane begins running, or as one goes on into the
    // next (a new end while still running).
    const started = run.running && (!running || run.last !== lastEnd)
    running = run.running
    lastEnd = run.last
    if (started) {
      releasesAtStart = link.getSnapshot().awayReleases
      sent = record.whole?.() ?? null
      isUnheard = false
    }
    if (run.running) return
    owed = turnedAwayBy(run.last)
    // What turned it away is over already: the link's notice of that came
    // before this one, so `onLink` won't ask (LF1).
    if (mayGoAgain()) {
      queueMicrotask(() => {
        if (stopped || home.getSnapshot().running || !mayGoAgain()) return
        owed = null
        askKept(home, doc)
      })
    }
    // Found no answer while a release came: asked once, after this run's
    // end has settled (asking inside it would start a second loop).
    if (
      run.last?.kind === "unreachable" &&
      link.getSnapshot().awayReleases > releasesAtStart
    ) {
      releasesAtStart = link.getSnapshot().awayReleases
      queueMicrotask(() => {
        // Gone, or asked meanwhile by the release's own notice.
        if (!stopped && !home.getSnapshot().running) askKept(home, doc)
      })
    }
  }
  const onLink = (): void => {
    const state = link.getSnapshot()
    const nowPaired = pairingIn(state).kind === "paired"
    const nowIdle = drainFree(state)
    const nowOpen = linkOpen(state, LINK_CLOCK.now())
    const run = home.getSnapshot()
    const released =
      state.awayReleases > releases &&
      !run.running &&
      run.last?.kind === "unreachable"
    // Turned away by another run: asked once that run ends, even while home
    // is busy, when the run only says so (it sends nothing). Turned away by
    // home: asked once home's busy or the hold away ends, and not before.
    const again =
      (owed === "link" && nowIdle && !idle) ||
      (owed !== null && nowOpen && !open)
    if (again) owed = null
    const ask = (nowPaired && !wasPaired) || again || released
    wasPaired = nowPaired
    idle = nowIdle
    open = nowOpen
    releases = state.awayReleases
    if (ask) askKept(home, doc)
  }
  const onBack = (): void => {
    // In step moments ago, with nothing changed here since that run began,
    // while the app was away too: coming back again and again reads home
    // about once (HERD5, #4572).
    if (
      !isUnheard &&
      sent !== null &&
      sent === record.whole?.() &&
      inStepNow(home, LINK_CLOCK.now(), pairedSince()) !== null
    )
      return
    nudgeKept(home, doc)
  }

  const unsubscribeRecord = record.subscribe(onRecord)
  const unsubscribeRun = home.subscribe(onRun)
  const unsubscribeLink = link.subscribe(onLink)
  doc.addEventListener("visibilitychange", onBack)
  win.addEventListener("online", onBack)
  nudgeKept(home, doc)
  return () => {
    stopped = true
    unsubscribeRecord()
    unsubscribeRun()
    unsubscribeLink()
    doc.removeEventListener("visibilitychange", onBack)
    win.removeEventListener("online", onBack)
  }
}
