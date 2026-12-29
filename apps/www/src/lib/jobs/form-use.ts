/**
 * The last day each pick's form was used on this phone, so its notes are
 * taken as given up on only once nobody has been in it for days
 * (`abandonedVoice`, #2443): typed in, or on the screen. What was said is
 * dated by its own note.
 *
 * Kept under a key of its own, since Android ends the app at any time and
 * its drafts bring the form back. It is no record. It counts in Pacific days,
 * as a pick's lapse does, so a form is noted once a day however much it is
 * used. An older day goes at the next write, but for a form with something
 * typed: with none, a draft is taken as typed when it is found (an older
 * build's, or one whose day couldn't be kept), and dropping it would make an
 * abandoned form look used again and again.
 *
 * Every open copy of the app reads and adds to the one list, the later day
 * standing. A day that can't be kept takes the list with it, so no older one
 * stands for it. Then a form opened with nothing typed counts as unused once
 * the app closes, and one with something typed as used at each start, so its
 * notes wait until there is room.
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

/** Each form's last day, `YYYY-MM-DD`, by owner. */
type Days = ReadonlyMap<string, string>

const readDays = onJson(
  salvageEntries((value): string | null =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value
      : null
  )
)

export type FormUse = {
  /** `owner`'s form was used now. */
  readonly used: (owner: string) => void
  /** Its form is on the screen until the function this gives is called. */
  readonly open: (owner: string) => () => void
  /** The app is in use now, and so is each form on the screen. */
  readonly seen: () => void
  /** The forms open now, or used too lately to be given up on. */
  readonly inUse: () => ReadonlySet<string>
}

/** `drafts`: the owners of the forms with something typed, now. */
export function formUse(
  storage: KeyedStorage,
  now: () => Date,
  drafts: () => ReadonlyArray<string>
): FormUse {
  /** This run's own, which hold whether or not the phone kept them. */
  let mine: Days = new Map()
  let isKept = true
  const opened: Array<string> = []

  /**
   * Each form's last day by `today`, over this run and every copy. A later one
   * was noted by a clock then ahead, and says nothing.
   */
  const daysBy = (today: string): Days => {
    const days = new Map<string, string>()
    const kept = openKept(storage, FORM_USE_KEY, readDays, {}).value
    for (const [owner, day] of [...Object.entries(kept), ...mine]) {
      if (day <= today && day > (days.get(owner) ?? "")) days.set(owner, day)
    }
    return days
  }

  const noteDay = (owners: ReadonlyArray<string>): void => {
    if (owners.length === 0) return
    const today = pacificDay(now())
    if (isKept && owners.every((owner) => mine.get(owner) === today)) return
    mine = new Map([
      ...mine,
      ...owners.map((owner): [string, string] => [owner, today]),
    ])
    const typed = new Set(drafts())
    const next = [...daysBy(today)].filter(
      ([owner, day]) => typed.has(owner) || !hasLapsed(day, today)
    )
    isKept = writeKept(
      storage,
      FORM_USE_KEY,
      Object.fromEntries(next),
      readDays
    )
    if (isKept) return
    try {
      storage.removeItem(FORM_USE_KEY)
    } catch {
      // Ignored: storage that lets nothing change keeps no new draft either.
    }
  }

  const known = daysBy(pacificDay(now()))
  noteDay(drafts().filter((owner) => !known.has(owner)))

  return {
    used: (owner) => noteDay([owner]),
    seen: () => noteDay(opened),
    open: (owner) => {
      opened.push(owner)
      noteDay([owner])
      let isOpen = true
      return (): void => {
        if (!isOpen) return
        isOpen = false
        opened.splice(opened.indexOf(owner), 1)
        noteDay([owner])
      }
    },
    inUse: (): ReadonlySet<string> => {
      noteDay(opened)
      const today = pacificDay(now())
      const days = [...daysBy(today)]
      return new Set([
        ...opened,
        ...days
          .filter(([, day]) => !hasLapsed(day, today))
          .map(([owner]) => owner),
      ])
    },
  }
}
