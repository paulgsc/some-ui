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
  // My data, which lists each kind of recording this phone keeps, with what
  // home doesn't hold yet and the owner's delete, until #3976's breakdown of
  // what fills the phone.
  phoneStorage: "/settings/data",
  sendHome: "/settings/home",
  reflections: "/sessions",
  videoNotes: "/journal/video-notes",
}

/** `page`'s route, or `null` where this build has no such page. */
export const roomPageRoute = (page: RoomPage): keyof FileRoutesByTo | null =>
  hasAudience("apk") ? ROUTES[page] : null
