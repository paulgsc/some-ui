/**
 * The audio of many takes for one share or export: this phone's where it is
 * still here, home's where it has left (LG1, #4276), asked for one at a time
 * since home answers one ask of this phone's at once. After two in a row
 * home didn't answer for, no more are asked: it is out of reach, and each ask
 * would wait for it. One home answers it has no sound for is no such miss.
 * What wasn't given is counted (`missing`), so the screen can say so.
 */

const GIVES_UP_AFTER = 2

export type Gathered = {
  /** `here`, or home's for one whose audio `left`; null for neither. */
  readonly audio: (
    id: string,
    here: Blob | null,
    left: boolean
  ) => Promise<Blob | null>
  /** How many that left this phone home didn't give. */
  readonly missing: () => Missing
}

/** What a share went without. */
export type Missing = {
  /** Home didn't answer for these. */
  readonly unreached: number
  /** Home answered that it has no sound for these. */
  readonly none: number
}

/** A share that went without nothing. */
export const NONE_MISSING: Missing = { unreached: 0, none: 0 }

export function gathered(
  fromHome: (id: string) => Promise<Blob | null>,
  /** Whether home's answer, when last asked, was that it has no sound for it. */
  answeredNone: (id: string) => boolean = () => false
): Gathered {
  let missing = NONE_MISSING
  let inARow = 0
  return {
    audio: async (id, here, left): Promise<Blob | null> => {
      if (here !== null || !left) return here
      const asked = inARow < GIVES_UP_AFTER
      const audio = asked ? await fromHome(id) : null
      if (audio !== null) inARow = 0
      else if (asked && answeredNone(id)) {
        inARow = 0
        missing = { ...missing, none: missing.none + 1 }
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
export function missingSaid({ unreached, none }: Missing): string | null {
  const lines = [
    ...(unreached === 0
      ? []
      : [
          `${unreached === 1 ? "1 recording is on home and" : `${String(unreached)} recordings are on home and`} couldn't be fetched, so ${unreached === 1 ? "it isn't" : "they aren't"} in this copy. Share again when this phone can reach home.`,
        ]),
    ...(none === 0
      ? []
      : [
          `Home has no sound for ${none === 1 ? "1 recording" : `${String(none)} recordings`} that left this phone, so ${none === 1 ? "it isn't" : "they aren't"} in this copy.`,
        ]),
  ]
  return lines.length === 0 ? null : lines.join(" ")
}
