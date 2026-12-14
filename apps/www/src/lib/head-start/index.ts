/**
 * A route loader's head start: reads a query into the cache before its screen mounts, skipping
 * one still fresh and joining one already on its way. It never rejects, since the screen's own
 * read shows a failure. What `queryClient.prefetchQuery` did, which TanStack Query 5.108
 * deprecates for `queryClient.query`.
 */
import type {
  DefaultError,
  QueryClient,
  QueryExecuteOptions,
  QueryKey,
} from "@tanstack/react-query"
import { noop } from "@tanstack/react-query"

/** Reads `options` into `queryClient`'s cache; resolves once settled, never rejects. */
export function headStart<
  TQueryFnData,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
>(
  queryClient: QueryClient,
  options: QueryExecuteOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey,
    TPageParam
  >
): Promise<void> {
  return queryClient.query(options).then(noop, noop)
}
