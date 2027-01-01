/**
 * How a route sits in the shell, declared on the route (`routes/_dashboard.tsx`
 * reads it). On the route, not a path list in the shell, so a gated route
 * needn't be named publicly.
 *
 * - `page` (the default): the route scrolls as a page, sized to its content.
 * - `fills`: still a page, under the phone's bar and the drag down to check
 *   again, but its body is a column the route's root can grow to fill, so a
 *   short screen reaches the foot of what is visible (a step's deck, C2050).
 *   Every layout between the body and the route passes the growth on by
 *   growing itself (`flex-1` on a column) when `useDeclaredFit()` says
 *   `fills`; today that is the Jobs wing's (`routes/_dashboard/_apk/jobs.tsx`)
 *   and Self's (`aph.tsx`, whose keypad takes what room is left).
 *   A route that fills under a layout that doesn't is drawn as a page.
 * - `bounded`: the shell hands it the window's height and never lets the
 *   page scroll behind it; the bar and the drag down step aside. A bounded
 *   route fits its own content (docs/ui-fit).
 *
 * The composer and live player are still bounded by path in the shell (the
 * player's depends on runtime state); the composer could declare `bounded` here.
 */

import { useMatches } from "@tanstack/react-router"

export type RouteFit = "page" | "fills" | "bounded"

declare module "@tanstack/react-router" {
  // An interface, not a type: declaration merging - how a router's static
  // data is typed - only merges into interfaces.
  // oxlint-disable-next-line typescript/consistent-type-definitions
  interface StaticDataRouteOption {
    /** See `lib/route-bounds`; `page` when unsaid. */
    fit?: Exclude<RouteFit, "page">
  }
}

/** The fit the matched routes declare: `bounded` over `fills` over `page`. */
export function useDeclaredFit(): RouteFit {
  return useMatches({
    select: (matches): RouteFit => {
      const fits = matches.map((match) => match.staticData.fit)
      if (fits.includes("bounded")) return "bounded"
      return fits.includes("fills") ? "fills" : "page"
    },
  })
}
