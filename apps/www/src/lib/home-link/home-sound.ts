/**
 * What the home paired with now has answered of a recording's sound, for this
 * launch (OHS1, `@some-ui/voice-capture`'s `isSoundless`): kept here from each
 * ask (`./voice-audio`), whichever screen made it, and read by where a take is
 * kept (`./voice-held`).
 */
import { createListeners } from "@some-ui/core-utils"

import { phoneVoiceHome } from "@/lib/voice-home"

import { pairing } from "./index"

/**
 * What a row says of it (OHS1): each note the home of `pairing` answered it
 * has no sound for, until that home gives it. An ask that ends unanswered
 * leaves it as it was.
 */
let lacked: { readonly pairing: string; readonly ids: ReadonlySet<string> } = {
  pairing: "",
  ids: new Set(),
}
const lackedMoved = createListeners()

/** Tells `listener` each time home's word on a note's sound moves. */
export const onHomeSound = lackedMoved.add

/** The pairing this phone is known to hold; null when none is. */
export function pairedAs(): string | null {
  const now = pairing()
  return now.kind === "paired" ? now.id : null
}

/** Whether the home paired with now answered it has no sound for `id`. */
export function homeLacksSound(id: string): boolean {
  return (
    lacked.ids.has(id) &&
    lacked.pairing === pairedAs() &&
    // Sent again from this phone, it has it once more (HLS1).
    !phoneVoiceHome().getSnapshot().held.includes(id)
  )
}

const NONE: ReadonlySet<string> = new Set()
let read: {
  readonly from: typeof lacked
  readonly held: ReadonlyArray<string>
  readonly ids: ReadonlySet<string>
} | null = null

/**
 * Each note the home paired with now answered it has no sound for, as
 * `homeLacksSound` says it: the same set until one moves.
 */
export function lackedNow(): ReadonlySet<string> {
  if (lacked.ids.size === 0 || lacked.pairing !== pairedAs()) return NONE
  const { held } = phoneVoiceHome().getSnapshot()
  if (read?.from !== lacked || read.held !== held) {
    const again = new Set(held)
    const ids = new Set([...lacked.ids].filter((id) => !again.has(id)))
    read = { from: lacked, held, ids }
  }
  return read.ids
}

/** Whether the voice record says the home of `asked` holds `id`, or held it. */
function holds(asked: string, id: string): boolean {
  const { pairing: under, held, lost = {} } = phoneVoiceHome().getSnapshot()
  return under === asked && (held.includes(id) || Object.hasOwn(lost, id))
}

/** Notes what the home of `asked` answered of `id`'s sound. */
export function heardOfSound(
  asked: string | null,
  id: string,
  has: boolean
): void {
  // Paired anew as it answered: another home's word (HP1).
  if (asked === null || asked !== pairedAs()) return
  // One it isn't known to hold yet (its copy still waits here) it answers so
  // of too, and has once it is sent.
  if (!has && !holds(asked, id)) return
  const moves = homeLacksSound(id) === has
  if (moves) {
    const ids = new Set(lacked.pairing === asked ? lacked.ids : [])
    if (has) ids.delete(id)
    else ids.add(id)
    lacked = { pairing: asked, ids }
  }
  // The record outlasts this launch: nothing here goes on that home's word (HLS1).
  phoneVoiceHome().heardSound(id, asked, has)
  if (moves) lackedMoved.notify()
}
