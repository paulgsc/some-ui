/**
 * The Readings page's reads of home (`./asked`), each time a page opens and
 * when the owner asks again. Offline each fails at once and says so, so the
 * readings on the machine never wait on it.
 */
import { queryOptions } from "@tanstack/react-query"

import { readAsked, readReading } from "./asked"

export const askedQuery = queryOptions({
  queryKey: ["home", "readings", "asked"],
  queryFn: readAsked,
  networkMode: "always",
  retry: false,
  // Whatever its age: an answer may have come since.
  refetchOnMount: "always",
  refetchOnWindowFocus: false,
})

// oxlint-disable-next-line typescript/explicit-function-return-type -- the key's type is `queryOptions`' own
export const askedReadingQuery = (note: string) =>
  queryOptions({
    queryKey: ["home", "readings", "asked", note],
    queryFn: () => readReading(note),
    networkMode: "always",
    retry: false,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    // One written is never corrected; none may be written yet.
    staleTime: ({ state }) =>
      typeof state.data === "object" && state.data !== null ? Infinity : 0,
  })
