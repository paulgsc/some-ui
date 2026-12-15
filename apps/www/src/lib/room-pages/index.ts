/**
 * Where each page that makes room is on the phone (KEY1, #3977): the host's
 * side of `RoomPage` (`@some-ui/shared`). The table is total, so a page a
 * refusal can name and this app cannot open does not compile. A build
 * without the phone's pages opens none, and a refusal there says where the
 * page is instead.
 */
import type { RoomPage } from "@some-ui/shared"

import type { FileRoutesByTo } from "@/routeTree.gen"
import { hasAudience } from "@/lib/build-profile"

const ROUTES: Readonly<Record<RoomPage, keyof FileRoutesByTo>> = {
  wordSets: "/settings/data/word-sets",
  phoneStorage: "/settings/phone",
  sendHome: "/settings/home",
  reflections: "/sessions",
  videoNotes: "/journal/video-notes",
}

/** `page`'s route, or `null` where this build has no such page. */
export const roomPageRoute = (page: RoomPage): keyof FileRoutesByTo | null =>
  hasAudience("apk") ? ROUTES[page] : null
