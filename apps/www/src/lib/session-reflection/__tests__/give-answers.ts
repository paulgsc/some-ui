import type { Answers } from "@/lib/session-reflection"
import { answersOf, QUESTIONS, reflections } from "@/lib/session-reflection"

/**
 * Taps until `sessionId`'s one-tap answers are `answers`, none being all
 * taken back; `failed` once one tap is.
 */
export function giveAnswers(
  sessionId: string,
  answers: Answers,
  atMs: number | null,
  now?: Date
): ReturnType<typeof reflections.answer> {
  for (const { key } of QUESTIONS) {
    const { kept } = reflections.getSnapshot()
    const was = answersOf(kept, sessionId)?.answers[key] ?? null
    const next = answers[key] ?? null
    if (next === was) continue
    const said = reflections.answer(sessionId, key, next, atMs, now)
    if (said === "failed") return said
  }
  return "kept"
}
