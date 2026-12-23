/**
 * This phone's ideas and videos, for what each take was said for
 * (`lib/take-about`): one hand-in for Takes' pages and My data's kind and
 * Deleted pages.
 * Under `_apk/`, the only place that may load Studio's package, as
 * `./-studio-use-stores.ts` is.
 */
import { keptIdeaStore, phoneProjectStore } from "@some-ui/soundbites"

import type { AboutStores } from "@/lib/take-about"

export const ABOUT_STORES: AboutStores = {
  ideas: () => keptIdeaStore().list() ?? [],
  videos: () => phoneProjectStore().list(),
}
