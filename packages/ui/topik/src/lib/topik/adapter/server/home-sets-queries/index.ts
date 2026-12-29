/**
 * The TanStack Query hook for the word sets home's Korean record holds
 * (`adapter/home-sets`). Only the handheld calls it.
 */

import type { UseQueryResult } from "@tanstack/react-query"
import { useQuery } from "@tanstack/react-query"
import type { HomeSetsFeed } from "@topik/lib/topik/adapter/home-sets"
import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"

/** Home's sets; idle where the host reaches no home. */
export function useHomeSets(
  feed: HomeSetsFeed | undefined
): UseQueryResult<ReadonlyArray<AddedSet>> {
  return useQuery({
    // Keyed on which home, so no answer outlives its pairing.
    queryKey: ["home-sets", feed?.key ?? null],
    queryFn: () => (feed ? feed.list() : []),
    // Read from home: it waits for a network.
    networkMode: "online",
    enabled: feed !== undefined,
    // Asked as the lesson opens and the app comes back to the front, as the
    // routine's files are (LA12): never on an interval, a reconnect or a
    // retry.
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: false,
    retry: false,
    gcTime: 30 * 60 * 1000,
  })
}
