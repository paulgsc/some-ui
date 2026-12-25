/**
 * **SHL1 (promise): a share says each recording it goes without.**
 *
 * - _Claim:_ in the study export and Studio's share, a recording listed goes
 *   with its audio, this phone's or home's, or is counted (`missing`) and
 *   said on the screen as the sheet opens, and never counts as one that went,
 *   nor its session as shared. One deleted for good goes in the list alone,
 *   and is neither.
 * - _Family:_ each store shared from (reflections, soundbites, the grammar
 *   lens's takes, LeetType's, Studio's projects) × where the audio is when it
 *   is read (here, gone before the list was read, gone between the list and
 *   the shelf, unreadable, deleted) × home's answer (given, no sound, none)
 *   × how the share ends (shared, put away, let go of once its sheet is open,
 *   never heard back from; let go of before its sheet, or its files not
 *   written, where no copy went and nothing is said) × what else its session
 *   holds (all of it went, some was left out, added since, deleted).
 * - _Proof:_ `__tests__/gathered.test.ts` (home's answers), and each share's
 *   own: www's `lib/agent-export/index.test.ts` and
 *   `lib/journal-share/index.test.ts`, soundbites'
 *   `studio/__tests__/export.test.ts`.
 * - _Tolerance:_ a reflection still being saved as the export runs is left
 *   out unsaid, and so is a Studio take whose audio was already gone when
 *   it was carried from the old Journal tab.
 *
 * The audio of many takes for one share or export: this phone's where it is
 * still here, home's where it has left (LG1, #4276), asked for one at a time
 * since home answers one ask of this phone's at once. After two in a row
 * home didn't answer for, no more are asked: it is out of reach, and each ask
 * would wait for it. One home answers it has no sound for is no such miss.
 * What wasn't given is counted (`missing`), so the screen can say so.
 */

const GIVES_UP_AFTER = 2

export type Gathered = {
  /**
   * `here`, or home's where this phone has none now, whatever its row said
   * as it was listed: audio can leave between the two. Null for neither.
   */
  readonly audio: (
    id: string,
    /** This phone's read of it: one that fails is none, and home is asked. */
    here: Promise<Blob | null> | Blob | null
  ) => Promise<Blob | null>
  /** How many neither gave. */
  readonly missing: () => Missing
}

/** What a share went without. */
export type Missing = {
  /** Home didn't answer for these. */
  readonly unreached: number
  /** This phone has none of these, and home answered that it has none either. */
  readonly none: number
  /**
   * This phone couldn't read these, and home answered that it has none: they
   * can still be here, and only here.
   */
  readonly unread: number
}

/** A share that went without nothing. */
export const NONE_MISSING: Missing = { unreached: 0, none: 0, unread: 0 }

export function gathered(
  fromHome: (id: string) => Promise<Blob | null>,
  /** Whether home's answer, when last asked, was that it has no sound for it. */
  answeredNone: (id: string) => boolean = () => false
): Gathered {
  let missing = NONE_MISSING
  let inARow = 0
  return {
    audio: async (id, read): Promise<Blob | null> => {
      // Unreadable here, home is asked, and it is counted if none gives it.
      const { here, isUnread } = await Promise.resolve(read).then(
        (blob) => ({ here: blob, isUnread: false }),
        () => ({ here: null, isUnread: true })
      )
      if (here !== null) return here
      const asked = inARow < GIVES_UP_AFTER
      const audio = asked ? await fromHome(id) : null
      if (audio !== null) inARow = 0
      else if (asked && answeredNone(id)) {
        inARow = 0
        missing = isUnread
          ? { ...missing, unread: missing.unread + 1 }
          : { ...missing, none: missing.none + 1 }
      } else {
        inARow += 1
        missing = { ...missing, unreached: missing.unreached + 1 }
      }
      return audio
    },
    missing: () => missing,
  }
}

/** What the screen says of what a share went without; null for nothing. */
export function missingSaid({
  unreached,
  none,
  unread,
}: Missing): string | null {
  const lines = [
    ...(unreached === 0
      ? []
      : [
          `${unreached === 1 ? "1 recording" : `${String(unreached)} recordings`} couldn't be read on this phone or fetched from home, so ${unreached === 1 ? "it isn't" : "they aren't"} in this copy. If this phone is paired with home, share again once home is in reach.`,
        ]),
    ...(unread === 0
      ? []
      : [
          `${unread === 1 ? "1 recording" : `${String(unread)} recordings`} couldn't be read on this phone just now, and home doesn't have ${unread === 1 ? "it, so it isn't" : "them, so they aren't"} in this copy.`,
        ]),
    ...(none === 0
      ? []
      : [
          `${none === 1 ? "1 recording isn't on this phone, and home has no sound for it, so it isn't" : `${String(none)} recordings aren't on this phone, and home has no sound for them, so they aren't`} in this copy.`,
        ]),
  ]
  return lines.length === 0 ? null : lines.join(" ")
}
