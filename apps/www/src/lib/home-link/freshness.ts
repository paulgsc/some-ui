/**
 * How long what one reader last read of home still answers for it, as the app
 * comes back to the front again and again (#4572): `FRESH_MS` from the end of a read
 * that heard all it asked for, under the pairing held now, as a pull's does
 * (HERD5, C3103). A read that failed answers for nothing.
 */
import { FRESH_MS, justRead } from "@/lib/pull-refresh/policy"

import type { Pairing } from "./model"
import { onFront } from "./visibility"

export type Fresh = {
  /** A read begun under the pairing `of` ended, having heard all it asked for or not. */
  readonly ended: (isWhole: boolean, of: string | null) => void
  /** How much longer it answers, in ms; 0 when home is to be asked. */
  readonly left: () => number
}

/** What a reader is told of the phone. */
export type FreshPorts = {
  readonly pairing: () => Pairing
  /** Epoch ms; the wall clock's, absent. */
  readonly now?: () => number
}

export function createFresh({
  pairing,
  now = (): number => Date.now(),
}: FreshPorts): Fresh {
  let last: { readonly of: string; readonly at: number } | null = null
  return {
    ended: (isWhole, of): void => {
      last = isWhole && of !== null ? { of, at: now() } : null
    },
    left: (): number => {
      const under = pairing()
      if (under.kind !== "paired" || last?.of !== under.id) return 0
      const at = now()
      return justRead(last.at, at) ? FRESH_MS - (at - last.at) : 0
    },
  }
}

/** Runs a reader's look while a screen shows what it reads; returns the stop. */
export type Shown = (onLook?: () => void) => () => void

/**
 * One reader's looks at home, for however many screens show it: as one opens
 * and each time the app comes back to the front. While its last whole read
 * still answers (`left`), it looks once as that read stops answering, however
 * often the app came back and however many screens there are, so what moved
 * since is read while one stays open; and so after a whole one under way as
 * it came, which may have been asked before that moved. `look` settles as its
 * read ends, and `left` then says how it did. Each screen's `onLook` is told
 * as each look goes.
 */
export function createShown(
  look: () => Promise<void>,
  left: () => number,
  {
    isOut = (): boolean => false,
    opensAsking = false,
  }: {
    /** Whether a read asked for elsewhere is under way, which `look` joins. */
    readonly isOut?: () => boolean
    /** Whether a screen opening asks however lately the last read was. */
    readonly opensAsking?: boolean
  } = {}
): Shown {
  const screens = new Set<{ readonly onLook: (() => void) | undefined }>()
  let stopFront: (() => void) | null = null
  let later: ReturnType<typeof setTimeout> | null = null
  let isLooking = false
  let hasComeBack = false
  /** A screen that must ask opened during the look: what it asks may have changed since. */
  let mustAgain = false
  /** Looks as `ms` have passed; false where that is now. */
  const lookIn = (ms: number): boolean => {
    if (later !== null) clearTimeout(later)
    later = ms > 0 ? setTimeout(() => shown(), ms) : null
    return later !== null
  }
  /**
   * `isAgain`: for a return, or a screen opened, during the last look, whose
   * end asks for one more at most. `mustAsk`: however lately it was read.
   */
  function shown(isAgain = false, mustAsk = false): void {
    if (isLooking) {
      hasComeBack = true
      mustAgain ||= mustAsk
      return
    }
    if (lookIn(mustAsk ? 0 : left())) return
    isLooking = true
    hasComeBack = false
    mustAgain = false
    const hasJoined = !isAgain && isOut()
    for (const { onLook } of screens) onLook?.()
    void look().finally(() => {
      isLooking = false
      if (screens.size === 0) return
      if (hasComeBack) shown(true, mustAgain)
      else if (hasJoined) lookIn(left())
    })
  }
  return (onLook) => {
    const screen = { onLook }
    screens.add(screen)
    stopFront ??= onFront(() => {
      shown()
    })
    shown(false, opensAsking)
    return () => {
      screens.delete(screen)
      if (screens.size > 0) return
      stopFront?.()
      stopFront = null
      if (later !== null) clearTimeout(later)
      later = null
    }
  }
}
