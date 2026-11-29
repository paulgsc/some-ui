/**
 * The Studio machine's write queue (`machine.ts`, "A write is an
 * operation, never a copy" and "Writes don't wait on reads"): writes wait
 * in order, held behind a Done for now's close while a take is under way,
 * start one at a time as a pure change (`operation.ts`), and once they have
 * all landed the store is read back, answering a pull that waits on it.
 */
import type { Step } from "./events"
import { stay } from "./events"
import type { Pending } from "./operation"
import { applied } from "./operation"
import { isTaking } from "./selectors"
import type { StudioState } from "./state"

/** Whether Studio's own writes have all landed, and may be read back. */
export function writesSettled(state: StudioState): boolean {
  return (
    state.inFlight === null &&
    state.queue.length === 0 &&
    state.held.length === 0 &&
    state.ready
  )
}

export function read(state: StudioState): Step {
  const seq = state.readSeq + 1
  // The first read once our writes landed is the one a waiting pull counts;
  // one asked before then leaves the pull waiting on another after them.
  const waiting = state.checking?.from === null
  const settled = writesSettled(state)
  const checking = waiting && settled ? { from: seq } : state.checking
  const stale = waiting && !settled ? true : state.stale
  return {
    state: { ...state, readSeq: seq, checking, stale },
    effects: [{ type: "read", seq }],
  }
}

/** Whether the read that landed as `seq` answers a waiting pull. */
export function answers(state: StudioState, seq: number): boolean {
  const from = state.checking?.from ?? null
  return from !== null && seq >= from
}

/**
 * Starts the next write if none is in flight: the first pending one that
 * changes the project as kept. Held writes (a Done for now and all asked
 * for after it) join the queue once no take is under way.
 */
export function pump(state: StudioState): Step {
  let at = state
  if (at.held.length > 0 && !isTaking(at.activity))
    at = { ...at, queue: [...at.queue, ...at.held], held: [] }
  if (at.inFlight !== null || !at.ready) return stay(at)
  const [pending, ...queue] = at.queue
  if (pending === undefined) {
    // Ours are all done: now read what another screen wrote meanwhile.
    return at.stale ? read({ ...at, stale: false }) : stay(at)
  }
  return {
    state: { ...at, queue, inFlight: pending },
    effects: [
      {
        type: "write",
        project: pending.project,
        change: (held) => applied(held, pending),
        ...(pending.kind === "keep"
          ? { audio: { take: pending.take.id, blob: pending.audio } }
          : {}),
      },
    ],
  }
}

/** Queues `pending`; behind any held close unless it keeps the take that close waits on. */
export function enqueue(state: StudioState, pending: Pending): Step {
  if (state.held.length > 0 && pending.kind !== "keep")
    return pump({ ...state, held: [...state.held, pending] })
  return pump({ ...state, queue: [...state.queue, pending] })
}
