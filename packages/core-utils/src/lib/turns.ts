/**
 * Whose turn it is to be asked for, when a read may ask for only so many
 * things and some can't be had (TRN1, #4333): weeks, rounds or sessions home
 * lists and then gives one by one.
 *
 * One asked for that is still to be had gives its place to one not asked for
 * yet, so however many can't be had, none behind them waits for good. That
 * holds for each its caller says was `asked`: `listed-copy` in www says so only
 * once home answers, so a session home never answers for keeps its place. One
 * asked for isn't forgotten: every pick has a place for one of them, the one asked for
 * longest ago, and more (up to `again`) while fewer new ones want a place.
 *
 * `most` is at least 2: with one place, it would be the one asked for before.
 * The memory is a page load's, held by whoever asks.
 */
export type Turns = {
  /** Who to ask for now, of `wanted` (the first first): the new ones, then those asked for before. */
  readonly next: (wanted: ReadonlyArray<string>) => Array<string>
  /** `id` is asked for: until it is had, it is the last to be asked for again. */
  readonly asked: (id: string) => void
  /** `id` was had, so the next time it is wanted it is new. */
  readonly had: (id: string) => void
  /** Whether `id` was asked for and not had. */
  readonly isWaiting: (id: string) => boolean
}

export function createTurns(most: number, again: number = most): Turns {
  /** Those asked for and not had, the one asked for longest ago first. */
  const before = new Set<string>()
  return {
    next: (wanted): Array<string> => {
      const now = new Set(wanted)
      for (const id of [...before]) if (!now.has(id)) before.delete(id)
      const fresh = [...now].filter((id) => !before.has(id))
      const places = Math.min(
        before.size,
        again,
        Math.max(1, most - fresh.length)
      )
      return [...fresh.slice(0, most - places), ...[...before].slice(0, places)]
    },
    asked: (id): void => {
      before.delete(id)
      before.add(id)
    },
    had: (id): void => {
      before.delete(id)
    },
    isWaiting: (id) => before.has(id),
  }
}

/** One `Turns` for each owner (a store), made when it is first asked for. */
export function turnsByOwner(most: number): (owner: object) => Turns {
  const kept = new WeakMap<object, Turns>()
  return (owner) => {
    const held = kept.get(owner)
    if (held !== undefined) return held
    const made = createTurns(most)
    kept.set(owner, made)
    return made
  }
}
