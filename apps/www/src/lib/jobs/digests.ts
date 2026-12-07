/**
 * The digests the Jobs log (`./model`) keeps, as the screens read them: the
 * one Today shows, one by day, the newest, whether its run found every place
 * held, a pick's kit with its newest redraft in place, and the set-aside
 * postings I said I'd have picked.
 */
import type { Digest, Kit, Pick } from "@some-ui/job-desk"
import { freeSlots, TRACKS } from "@some-ui/job-desk"

import type { JobsState } from "./model"

export function currentDigest(state: JobsState): Digest | null {
  return state.digests.find((d) => d.day === state.current) ?? null
}

export function digestOf(state: JobsState, day: string): Digest | null {
  return state.digests.find((d) => d.day === day) ?? null
}

/** The day of the newest digest the phone holds, or null while it holds none. */
export function newestDay(state: JobsState): string | null {
  return state.digests.at(-1)?.day ?? null
}

/** Whether every place was held when `digest`'s run began, so it could pick none. */
export function placesFull(digest: Digest): boolean {
  if (digest.queue === null) return false
  const room = freeSlots(digest.queue.open)
  return TRACKS.every((track) => room[track] === 0)
}

/**
 * A pick's kit with the newest redraft of its drafts (ROUTINE.md §2) in
 * place of its own, draft by draft, and the day of the digest that wrote
 * it, or null.
 */
export function kitOf(
  state: JobsState,
  day: string,
  pick: Pick
): { kit: Kit; redraftedOn: string | null } {
  for (const digest of [...state.digests].reverse()) {
    if (digest.day <= day) break
    const redraft = digest.redrafts.find(
      (r) => r.day === day && r.pickId === pick.id
    )
    if (!redraft) continue
    const asked = new Set(pick.kit.questions.map((q) => q.label))
    const questions = [
      ...pick.kit.questions.map((q) => {
        const draft = redraft.questions.find(
          (r) => r.label === q.label && r.draft
        )?.draft
        return draft && draft !== q.draft ? { ...q, draft } : q
      }),
      ...redraft.questions.filter((r) => !asked.has(r.label) && r.draft),
    ]
    const coverLetter = redraft.coverLetter ?? pick.kit.coverLetter
    const changed =
      coverLetter !== pick.kit.coverLetter ||
      questions.some((q, i) => q !== pick.kit.questions[i])
    if (!changed) break
    return {
      kit: { ...pick.kit, coverLetter, questions },
      redraftedOn: digest.day,
    }
  }
  return { kit: pick.kit, redraftedOn: null }
}

/** Fingerprints of set-aside postings I said I'd have picked. */
export function disagreed(state: JobsState): ReadonlySet<string> {
  return new Set(
    state.log.flatMap((e) => (e.type === "disagree" ? [e.fingerprint] : []))
  )
}
