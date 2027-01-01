/**
 * A tapped study reminder opens what it named, in the app, through `go` (the
 * router); `./native` listens. On the Android app only: `main.tsx` guards the
 * call, so the other builds drop this module.
 */
import { markReminder } from "@/lib/practice-entry"

export function openTappedReminders(go: (href: string) => void): void {
  void import("./native").then(({ listenForNudgeTaps }) => {
    listenForNudgeTaps((href) => {
      markReminder(href)
      go(href)
    })
  })
}
