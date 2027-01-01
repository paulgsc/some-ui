import { useSyncExternalStore } from "react"

/** Input types that bring up no keyboard. */
const TAPPED = new Set([
  "button",
  "checkbox",
  "color",
  "date",
  "datetime-local",
  "file",
  "month",
  "radio",
  "range",
  "reset",
  "submit",
  "time",
  "week",
])

const takesText = (element: Element | null): boolean =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && !TAPPED.has(element.type)) ||
  (element instanceof HTMLElement && element.isContentEditable === true)

/** The tallest the window has been, at each width. */
const tallest = new Map<number, number>()
let lastWidth: number | null = null

/** The window's height as it can be seen: less while a keyboard stands over it. */
const heightNow = (): number =>
  Math.min(window.innerHeight, window.visualViewport?.height ?? Infinity)

/**
 * A keyboard takes a third of a phone's height or more; the browser's own
 * bars, which come and go as a page scrolls, take less than a fifth.
 */
const LEFT = 0.8

/**
 * How long a field's blur is not yet believed. A tap on a button moves the
 * focus as it lands, before the tap is over: whatever came back then would
 * come back under the finger and take it.
 */
const HELD_MS = 600
let heldUntil = 0
let wasUp = false

function isUp(): boolean {
  const { innerWidth: width } = window
  const height = heightNow()
  // A phone turned with its keyboard up shows a width not seen whole: about
  // as tall, then, as it was wide.
  const known = tallest.get(width) ?? lastWidth ?? 0
  lastWidth = width
  tallest.set(width, Math.max(known, height))
  const isShort = height < Math.max(known, height) * LEFT
  if (isShort && takesText(document.activeElement)) wasUp = true
  else if (!isShort || performance.now() >= heldUntil) wasUp = false
  return wasUp
}

function subscribe(listener: () => void): () => void {
  isUp()
  let held: ReturnType<typeof setTimeout> | undefined
  const left = (): void => {
    heldUntil = performance.now() + HELD_MS
    clearTimeout(held)
    held = setTimeout(listener, HELD_MS + 50)
    listener()
  }
  window.addEventListener("resize", listener)
  window.visualViewport?.addEventListener("resize", listener)
  document.addEventListener("focusin", listener)
  document.addEventListener("focusout", left)
  return (): void => {
    clearTimeout(held)
    window.removeEventListener("resize", listener)
    window.visualViewport?.removeEventListener("resize", listener)
    document.removeEventListener("focusin", listener)
    document.removeEventListener("focusout", left)
  }
}

/**
 * Whether the phone's keyboard is up: a field that takes text has the focus
 * and the window has lost the room a keyboard takes. Android says neither to
 * a page; put away with the field still focused, the room is back, and so is
 * the answer.
 */
export const useKeyboardUp = (): boolean =>
  useSyncExternalStore(subscribe, isUp, () => false)
