/**
 * The pairing a screen hears, set by a test: `vi.mock("@/lib/home-link", …)`
 * with `withPairing(actual)`, then `heard.pairing`. Null hears the phone's own.
 */
import { assertNever } from "@some-ui/core-utils"

import type * as HomeLink from "@/lib/home-link"
import type { HomeLinkState, Pairing } from "@/lib/home-link/model"
import { pairingIn } from "@/lib/home-link/model"

export const heard: { pairing: Pairing | null } = { pairing: null }

function linkOf(pairing: Pairing): HomeLinkState["link"] {
  switch (pairing.kind) {
    case "reading": {
      return { kind: "reading" }
    }
    case "unpaired": {
      return { kind: "unpaired", note: null }
    }
    case "paired": {
      return {
        kind: "paired",
        base: "https://home.example/api/v1",
        id: pairing.id,
        notForgotten: false,
        since: null,
        name: null,
        standing: { kind: "known" },
      }
    }
    default: {
      return assertNever(pairing)
    }
  }
}

export const withPairing = (actual: typeof HomeLink): typeof HomeLink => {
  const useHomeLink = (): HomeLinkState => {
    const own = actual.useHomeLink()
    return heard.pairing === null
      ? own
      : { ...own, link: linkOf(heard.pairing) }
  }
  return {
    ...actual,
    useHomeLink,
    usePairing: (): Pairing => pairingIn(useHomeLink()),
  }
}
