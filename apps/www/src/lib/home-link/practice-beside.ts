/**
 * What Practice shows of the other phone's reading aloud, read beside the
 * queue (`./beside`, HERD9): home's word paces and sentence tally
 * (`./korean-record`'s `readPaces`), as the app comes to the front.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"

import { createBeside } from "./beside"
import { readPaces } from "./korean-record"

const paces = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => readPaces(send),
])

/** Reads them while the app is in front, until the returned stop. */
export const watchPracticeReads = (): (() => void) => paces.watch()
