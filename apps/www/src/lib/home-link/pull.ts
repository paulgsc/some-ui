/**
 * A pull resyncs with home (PULL3, the owner's D1 on #2456): every lane the
 * app shell drains (`./lanes`) is asked for a run, as Send now asks, so what
 * waits goes and home's record is read again, and the pull hears how each
 * run ended. Unpaired, or with the app not in front, nothing is asked and
 * the pull has nothing to say of home (`pullKept`; LA15).
 *
 * The lanes share the link, which runs one of them at a time and turns the
 * rest away, so they are asked one after another; a lane turned away all
 * the same (its watch, or a tap in Settings, had the link) is asked once
 * more when the link frees up, the moment its watch asks it again too. Once
 * home is busy (AD3, `./runtime`), every lane after that one says so: the
 * pull stops reaching home there. Away from home (AW1, `./away`), a pull
 * lets the link's hold go first: the person asked to check again.
 *
 * A lane in step moments ago isn't asked again (HERD5): what this phone
 * changes in its record runs the lane by itself (`./kept-watch`), so its
 * last run still answers, unless the phone was paired anew after it.
 *
 * Each run ends in its lane's runtime (`./kept-runtime`), so the marks that
 * read it (the header's, Settings') show how the pull went, lane by lane;
 * the pull itself says only whether all of them got in step.
 */
import { CHECK_MS, justRead } from "@/lib/pull-refresh/policy"
import type { Refresher } from "@/lib/pull-refresh/refreshers"

import { homeLink, LINK_CLOCK } from "./index"
import type { KeptRun } from "./kept-model"
import { resynced } from "./kept-model"
import type { Kept } from "./kept-runtime"
import type { Front } from "./kept-watch"
import { mayAsk, pullKept } from "./kept-watch"
import { drainFree } from "./model"
import { PULL_HOME } from "./words"

export type HomePullPorts = {
  /** The lanes `useLaneHome` watches now. */
  readonly watched: () => ReadonlySet<Kept>
  readonly doc: Front
  /** Resolves once the link would start a drain run. */
  readonly free?: () => Promise<void>
  /** Ends the link's hold away from home, so the pull's asks go (AW1). */
  readonly lookAgain?: () => void
  /** Epoch ms, for how long the pull under way has been out (HERD2). */
  readonly now?: () => number
  /** When the phone was paired, epoch ms; null where it isn't known. */
  readonly pairedAt?: () => number | null
}

/** When the link's pairing was made: a lane's run before it was another home's. */
function pairedSince(): number | null {
  const { link } = homeLink().getSnapshot()
  return link.kind === "paired" ? link.since : null
}

/** Resolves once the home link would start a drain run. */
function linkFree(): Promise<void> {
  const link = homeLink()
  return new Promise((resolve) => {
    const idle = (): boolean => drainFree(link.getSnapshot())
    if (idle()) {
      resolve()
      return
    }
    const stop = link.subscribe(() => {
      if (!idle()) return
      stop()
      resolve()
    })
  })
}

/** Home as a pull reads it again: every lane `watched` names, one at a time. */
export function homeRefresher({
  watched,
  doc,
  free = linkFree,
  lookAgain = (): void => homeLink().lookAgain(),
  now = LINK_CLOCK.now,
  pairedAt = pairedSince,
}: HomePullPorts): Refresher {
  /**
   * The run that already answers a pull sent at `since`: the lane's last, if
   * it got in step since then or moments before (HERD5), and none runs now
   * (HERD4). The watch reads a lane the pull hasn't reached yet as the
   * drain frees, and that run joins the pull as one under way would (HERD1).
   */
  const answered = (lane: Kept, since: number): KeptRun | null => {
    const { running, last } = lane.getSnapshot()
    if (running || last?.kind !== "synced") return null
    if (last.at > since) return last
    const paired = pairedAt()
    // Paired later than now: the clock was set back since, and tells nothing.
    const isOtherHomes = paired !== null && paired <= now() && last.at <= paired
    return !isOtherHomes && justRead(last.at, now()) ? last : null
  }
  const pullLane = async (
    lane: Kept,
    since: number
  ): Promise<KeptRun | null> => {
    // A pull that could ask nothing (hidden, unpaired) is answered by nothing.
    if (!mayAsk(doc)) return null
    const already = answered(lane, since)
    if (already !== null) return already
    const end = await pullKept(lane, doc)
    if (end?.kind !== "busy") return end
    await free()
    // Its screens may have gone while it waited (aph's).
    if (!watched().has(lane)) return null
    return answered(lane, since) ?? pullKept(lane, doc)
  }
  /**
   * Each lane's end in the pull still out, and when it went out; null once
   * it is done. One out longer than a pull may take (`CHECK_MS`) no longer
   * holds the pulls after it (HERD2): the next asks every lane afresh, which
   * joins a run still under way rather than asking another (HERD1).
   */
  let out: {
    readonly ends: ReadonlyArray<Promise<KeptRun | null>>
    readonly at: number
  } | null = null
  const pull = (): ReadonlyArray<Promise<KeptRun | null>> => {
    if (out !== null && now() - out.at < CHECK_MS) return out.ends
    lookAgain()
    const since = now()
    const ends: Array<Promise<KeptRun | null>> = []
    let turn: Promise<void> = Promise.resolve()
    for (const lane of Array.from(watched())) {
      const end = turn.then(() =>
        watched().has(lane) ? pullLane(lane, since) : null
      )
      ends.push(end)
      turn = end.then(
        () => undefined,
        () => undefined
      )
    }
    const sent = { ends, at: since }
    out = sent
    void turn.then(() => {
      if (out === sent) out = null
    })
    return ends
  }
  return {
    what: PULL_HOME.what,
    before: lookAgain,
    checkAgain: async (): Promise<void> => {
      const ends = await Promise.all(pull())
      if (ends.some((end) => end !== null && !resynced(end))) {
        throw new Error("a lane did not get in step with home")
      }
    },
  }
}
