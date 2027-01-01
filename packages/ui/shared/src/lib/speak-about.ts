/**
 * What is open on a screen that its address doesn't name (a card of a round,
 * what a sheet is about), for a note said there (paulgsc/some-ui#4724): the
 * screen says it with `useSpeakAbout` while it shows it, and the phone's
 * menu reads it as the note starts (`speakAbout`). The innermost one that
 * says so is the one in front, so a sheet's stands over its page's.
 *
 * SAB1 (docs/monorepo-boundaries.md): `pnpm check:speak-about` counts the
 * phone's sources that open something like it and don't say.
 */
import { useEffect, useMemo } from "react"

const open = new Map<number, string>()
/**
 * Each screen's place, taken as it draws with something open: one inside
 * another draws after it, and a sheet drawn all along takes its place as it
 * opens. What is open turning to another keeps it.
 */
let places = 0
const nextPlace = (): number => (places += 1)

/** Says that `item` is open here, until it isn't; null says nothing. */
export function useSpeakAbout(item: string | null): void {
  const isOpen = item !== null
  const place = useMemo(() => (isOpen ? nextPlace() : 0), [isOpen])
  useEffect(() => {
    if (item === null) return
    open.set(place, item)
    return (): void => {
      open.delete(place)
    }
  }, [item, place])
}

/** What is open in front now, as its screen names it; null when nothing says. */
export const speakAbout = (): string | null =>
  open.get(Math.max(...open.keys())) ?? null
