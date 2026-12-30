/**
 * What Today has shown me of what waits (JC4), so nothing on it moves for
 * news (HS1, C1961) and none is lost: a pure value the screen keeps for its
 * visit.
 *
 * JT2: every ask that waits is on Today's list, said over the screen as new,
 * or, once I let that go, counted at the foot of the picks (`tidings`).
 */
import type { Ask, Level } from "./concerns"
import { asksAt } from "./concerns"

export type Listing = {
  /** What Today lists, each where it stood as it was; with none, the picks are up. */
  readonly listed: ReadonlyArray<Ask>
  /** New ones I was told of while the picks were up, and let go, by id. */
  readonly putOff: ReadonlySet<string>
}

/** Today as it opens: what waits, or the picks when nothing does. */
export const opened = (asks: ReadonlyArray<Ask>): Listing => ({
  listed: asks,
  putOff: new Set(),
})

const newOf = (
  { listed }: Listing,
  asks: ReadonlyArray<Ask>
): ReadonlyArray<Ask> => {
  const known = new Set(listed.map((a) => a.id))
  return asks.filter((a) => !known.has(a.id))
}

/**
 * `listing` now that `asks` wait and I am at `level`: one of `mine` (answered
 * or begun) leaves it, so it is news if it waits again; one that ended
 * without me stays where it stood until I come back; and a level left with none
 * takes what is new for it, where no row moves, and with it any I had let
 * go, since a list is up again. The same value when neither.
 */
export function followed(
  listing: Listing,
  asks: ReadonlyArray<Ask>,
  level: Level,
  mine: ReadonlySet<string>
): Listing {
  const { putOff } = listing
  const waits = new Set(asks.map((a) => a.id))
  const listed = listing.listed.filter(
    (a) => waits.has(a.id) || !mine.has(a.id)
  )
  const isLeft = level.at !== "concerns" && asksAt(listed, level).length === 0
  const news = newOf({ listed, putOff }, asks)
  if (isLeft && asksAt(news, level).length > 0) {
    const here = new Set(asksAt(news, level).map((a) => a.id))
    const taken = news.filter((a) => here.has(a.id) || putOff.has(a.id))
    return { listed: [...listed, ...taken], putOff: new Set() }
  }
  return listed.length === listing.listed.length ? listing : { listed, putOff }
}

/** What waits and isn't listed: how many to say over the screen, and how many I let go. */
export function tidings(
  listing: Listing,
  asks: ReadonlyArray<Ask>
): { readonly fresh: number; readonly putOff: number } {
  const news = newOf(listing, asks)
  const putOff = news.filter((a) => listing.putOff.has(a.id)).length
  return { fresh: news.length - putOff, putOff }
}

/** The news let go: listed after the rest where a list is up, none of it moving, else put off. */
export const letGo = (listing: Listing, asks: ReadonlyArray<Ask>): Listing =>
  listing.listed.length > 0
    ? { ...listing, listed: [...listing.listed, ...newOf(listing, asks)] }
    : { ...listing, putOff: new Set(asks.map((a) => a.id)) }
