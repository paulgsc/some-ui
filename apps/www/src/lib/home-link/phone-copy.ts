/**
 * What every kind's copy of home's on this phone is told of the phone
 * itself (`./home-copy`): its page's storage, whether the app is in front,
 * and the pairing it is under, by the link.
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import type { CopySpec } from "./home-copy"
import { homeLink, pairing } from "./index"
import { inFront } from "./visibility"

export const PHONE_COPY: Pick<
  CopySpec<never, never>,
  "storage" | "inFront" | "pairing" | "watchPairing"
> = {
  storage: localStorageOrNull,
  inFront,
  pairing,
  watchPairing: (listener) => homeLink().subscribe(listener),
}
