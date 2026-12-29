/**
 * The pairing a screen hears, set by a test: `vi.mock("@/lib/home-link", …)`
 * with `withPairing(actual)`, then `heard.pairing`. Null hears the phone's own.
 */
import type * as HomeLink from "@/lib/home-link"
import type { Pairing } from "@/lib/home-link/model"

export const heard: { pairing: Pairing | null } = { pairing: null }

export const withPairing = (actual: typeof HomeLink): typeof HomeLink => ({
  ...actual,
  usePairing: (): Pairing => {
    const own = actual.usePairing()
    return heard.pairing ?? own
  },
})
