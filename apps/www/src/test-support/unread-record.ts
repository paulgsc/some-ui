import type { KeyedStorage } from "@some-ui/core-utils"

/**
 * The states in which a record in storage may not name everything it was
 * given (SWP1): what each leaves under `key`, or beside it under `aside`, for
 * a test of a sweep that must then remove nothing.
 */
type Spoil = (storage: KeyedStorage, key: string, aside: string) => void

export const UNREAD_RECORDS: ReadonlyArray<readonly [string, Spoil]> = [
  ["isn't JSON", (storage, key): void => storage.setItem(key, "{not json")],
  [
    "is of a shape this build can't read",
    (storage, key): void => storage.setItem(key, JSON.stringify({ odd: 1 })),
  ],
  ["is gone", (storage, key): void => storage.removeItem(key)],
  [
    "was moved aside at an earlier start, and begun again",
    (storage, _key, aside): void => storage.setItem(`${aside}1`, "{not json"),
  ],
]
