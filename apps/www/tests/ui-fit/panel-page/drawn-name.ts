import { useSyncExternalStore } from "react"

const subscribe = (tell: () => void): (() => void) => {
  window.addEventListener("hashchange", tell)
  return (): void => window.removeEventListener("hashchange", tell)
}

const read = (): string | null => {
  const name = decodeURIComponent(window.location.hash.slice(1))
  return name === "" ? null : name
}

/**
 * What a frame fixture is asked to draw: the page's `#<name>`. A spec that
 * draws many (`limit-1`, `limit-2`, …) moves the hash, so the page stays
 * loaded and the inputs it generated (`once`, `./grown`) are generated once,
 * not again for each. The fixture says which it has drawn (`data-drawn`),
 * keyed by it, so each is mounted afresh and a spec never measures the one
 * before.
 */
export const useDrawnName = (): string | null =>
  useSyncExternalStore(subscribe, read)
