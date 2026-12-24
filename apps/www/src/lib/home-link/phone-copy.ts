/**
 * What a kind's copy of home's on this phone is told of the phone itself
 * (`./home-copy`): where it is kept (`./copy-keys`), its page's storage,
 * whether the app is in front, and the pairing it is under, by the link.
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import type { CopyId } from "./copy-keys"
import { COPIES } from "./copy-keys"
import type { CopySpec } from "./home-copy"
import { homeLink, pairing } from "./index"
import { inFront } from "./visibility"

export const phoneCopy = (
  kind: CopyId
): Pick<
  CopySpec<never, never>,
  "key" | "storage" | "inFront" | "pairing" | "watchPairing"
> => ({
  key: COPIES[kind].key,
  storage: localStorageOrNull,
  inFront,
  pairing,
  watchPairing: (listener) => homeLink().subscribe(listener),
})
