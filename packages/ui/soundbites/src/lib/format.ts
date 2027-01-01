import type { SoundbiteNoted } from "./types"

const DAY_MS = 86_400_000

/**
 * The context line under a soundbite: what the app noted, in the words the
 * person would use. "From a reminder · 3 days since a session · 2 open".
 */
export function describeContext(
  context: SoundbiteNoted["context"],
  recordedAt: string
): string {
  const parts: Array<string> = []
  if (context.source === "reminder") parts.push("From a reminder")
  if (context.source === "wrap") parts.push("After a session")
  if (context.lastSessionAt === null) {
    parts.push("No sessions yet")
  } else {
    const days = Math.floor(
      (new Date(recordedAt).getTime() -
        new Date(context.lastSessionAt).getTime()) /
        DAY_MS
    )
    parts.push(
      days < 1
        ? "Under a day since a session"
        : `${days} day${days === 1 ? "" : "s"} since a session`
    )
  }
  if (context.openSessions > 0) parts.push(`${context.openSessions} open`)
  return parts.join(" · ")
}
