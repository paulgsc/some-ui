/**
 * @module server-routes
 *
 * Re-exports `paulgsc/server`'s HTTP route surface, generated verbatim into
 * `./generated/routes.ts` by that repo's `dump-routes -- --ts` (server#266),
 * and its payload types, generated into `./generated/types.ts` by its
 * `dump-types` (ts-rs). This file is the only hand-written source in the
 * package; everything it re-exports comes from those generated siblings,
 * untouched.
 *
 * See this package's README for why it exists as its own dependency-free
 * package rather than living inside `fetch-kit` or `contract-harness`
 * (some-ui#1040).
 */

export { API_BASE_PATH, SERVER_CONTRACT_EPOCH } from "./generated/routes"
export type { ServerRoute, UnversionedRoute } from "./generated/routes"
export type {
  JsonValue,
  LayoutMode,
  SessionOrigin,
  SessionRecord,
  SessionStatus,
} from "./generated/types"
