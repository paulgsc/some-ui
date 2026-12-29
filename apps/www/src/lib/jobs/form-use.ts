/**
 * When each pick's form was last used on this phone, so its notes are taken
 * as given up on only once nobody has been in it for days (`abandonedVoice`,
 * #2443): typed in, opened or left. What was said is dated by its own note.
 *
 * Kept under a key of its own, since Android ends the app at any time and
 * its drafts bring the form back: it is no record, and an entry goes once it
 * is old enough to say nothing. It is read as it is asked, so what another
 * open copy of the app wrote counts too; one left open there, untouched for
 * days, doesn't.
 *
 * It errs to in use. A draft with no entry (an older build's, or one whose
 * time couldn't be kept) is taken as typed when it is found, and a time that
 * can't be kept takes the older ones with it, so none stands for it.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  onJson,
  openKept,
  salvageEntries,
  writeKept,
} from "@some-ui/core-utils"
import { hasLapsed, pacificDay } from "@some-ui/job-desk"

export const FORM_USE_KEY = "some-ui:jobs:forms-used"

type Used = Readonly<Record<string, string>>

const readUsed = onJson(
  salvageEntries((value): string | null =>
    typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null
  )
)

export type FormUse = {
  /** `owner`'s form was used now. */
  readonly used: (owner: string) => void
  /** Its form is on the screen until the function this gives is called. */
  readonly open: (owner: string) => () => void
  /** The forms open now, or used too lately to be given up on. */
  readonly inUse: () => ReadonlySet<string>
}

/** `drafts`: the owners of the forms with something typed as the app opened. */
export function formUse(
  storage: KeyedStorage,
  now: () => Date,
  drafts: ReadonlyArray<string>
): FormUse {
  /** This run's own, which hold whether or not the phone kept them. */
  let mine: Used = {}
  const opened: Array<string> = []

  const stored = (): Used => openKept(storage, FORM_USE_KEY, readUsed, {}).value
  const isLate = (at: string): boolean =>
    !hasLapsed(pacificDay(new Date(at)), pacificDay(now()))
  const all = (): Array<[string, string]> => [
    ...Object.entries(stored()),
    ...Object.entries(mine),
  ]

  const used = (...owners: ReadonlyArray<string>): void => {
    const at = now().toISOString()
    mine = {
      ...mine,
      ...Object.fromEntries(owners.map((owner) => [owner, at])),
    }
    const next = Object.fromEntries(all().filter(([, each]) => isLate(each)))
    if (writeKept(storage, FORM_USE_KEY, next, readUsed)) return
    try {
      storage.removeItem(FORM_USE_KEY)
    } catch {
      // Ignored: storage that lets nothing change keeps no new draft either.
    }
  }

  const known = stored()
  const undated = drafts.filter((owner) => !Object.hasOwn(known, owner))
  if (undated.length > 0) used(...undated)

  return {
    used: (owner) => used(owner),
    open: (owner) => {
      opened.push(owner)
      used(owner)
      let isOpen = true
      return (): void => {
        if (!isOpen) return
        isOpen = false
        opened.splice(opened.indexOf(owner), 1)
        used(owner)
      }
    },
    inUse: () =>
      new Set([
        ...opened,
        ...all()
          .filter(([, at]) => isLate(at))
          .map(([owner]) => owner),
      ]),
  }
}
