/**
 * Studio › Renders (SFEED13, #2761): the query that reads home's render jobs,
 * and what the screen says of them. The read is `./read`, over the ask in
 * `lib/home-link/renders`; the answer's shape is `./model`; the words are
 * `./words`.
 */
import { queryOptions } from "@tanstack/react-query"

import { phoneWasBusy } from "@/lib/phone-busy"

import { againWhileUnderWay, underWay, WHILE_UNDER_WAY_MS } from "./model"
import type { RendersOutcome } from "./read"
import { readRenders, RendersUnanswered } from "./read"

export * from "./model"
export * from "./conveyor"
export * from "./subject"
export type { RendersOutcome } from "./read"
export * from "./words"

/**
 * When the board is read again on its own: every half minute while home has
 * something under way or this phone was busy with home (#3155), never
 * otherwise, and not once home gave no answer (away from home; AW1,
 * lib/home-link/away): a pull or Try again reads again.
 */
export function rendersAgainIn(state: {
  readonly error: unknown
  readonly data: RendersOutcome | undefined
}): number | false {
  if (state.error instanceof RendersUnanswered) return false
  if (phoneWasBusy(state.error)) return WHILE_UNDER_WAY_MS
  return againWhileUnderWay(
    state.data?.kind === "read" && underWay(state.data.board)
  )
}

export const rendersQuery = queryOptions({
  queryKey: ["home", "renders"],
  queryFn: readRenders,
  networkMode: "online",
  staleTime: 15_000,
  retry: false,
  refetchInterval: (query): number | false => rendersAgainIn(query.state),
})
