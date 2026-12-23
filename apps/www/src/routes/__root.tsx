import { lazy, Suspense } from "react"
import type { QueryClient } from "@tanstack/react-query"
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router"

import { keepToMobileSurface } from "@/lib/app-surface"
import { resolveSessionIfChosen } from "@/lib/auth"
import { AccountRouteGuard } from "@/components/auth/account-route-guard"

/**
 * What every route's `loader` is handed: the app's single `queryClient`
 * (`providers/tanstack-query.tsx`), so loaders prefetch into the cache the
 * components read.
 */
export type RouterContext = {
  queryClient: QueryClient
}

/**
 * The devtools, on a dev server only. Imported inside the guard: a static
 * import's code would be stripped from a production build, but the fonts
 * its modules name would still be written to the output (#3828).
 */
const Devtools = import.meta.env.DEV
  ? lazy(() => import("@/components/devtools"))
  : null

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: ({ location }) => {
    // The Android app is sessions only; first, so no other page's own guard
    // (sign-in, an audience gate) runs for a path the phone never shows.
    keepToMobileSurface(location.pathname)
    // No route waits for a session: a returning account user's is checked
    // in the background (once per load), and account-only pages check it
    // themselves (`requireAccount`, `routes/_dashboard/_lan.tsx`).
    void resolveSessionIfChosen()
  },
  component: () => (
    <>
      <AccountRouteGuard />
      <Outlet />
      {Devtools && (
        <Suspense>
          <Devtools />
        </Suspense>
      )}
    </>
  ),
})
