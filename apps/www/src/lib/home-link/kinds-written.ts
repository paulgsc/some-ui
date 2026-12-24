/**
 * Which home-owned kinds a write went to, by `./kinds`' `writes`: what
 * `./moved` asks when home says which routes another phone wrote by.
 */
import type { HomeKind } from "./kinds"
import { HOME_KINDS } from "./kinds"

export type KindId = keyof typeof HOME_KINDS

const KINDS: ReadonlyArray<readonly [string, HomeKind]> =
  Object.entries(HOME_KINDS)

const isKind = (id: string): id is KindId => Object.hasOwn(HOME_KINDS, id)

/** The kinds `routes` write; a route no kind writes by (a retired one, a newer home's) moves none. */
export const kindsWrittenBy = (
  routes: ReadonlyArray<string>
): ReadonlySet<KindId> =>
  new Set(
    KINDS.filter(([, { writes }]) =>
      writes.some((route) => routes.includes(route))
    )
      .map(([id]) => id)
      .filter(isKind)
  )
