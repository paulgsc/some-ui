import { MOBILE_APP } from "@/lib/build-profile"

/**
 * How the router keeps each page's scroll. On the phone a page opens where it
 * was left with no glide there (the stylesheet's `scroll-smooth`): the wing
 * bar would read one as a person scrolling down, and leave
 * (components/mobile-shell).
 */
export const PAGE_SCROLL = {
  scrollRestoration: true,
  scrollRestorationBehavior: MOBILE_APP ? "instant" : "auto",
} as const
