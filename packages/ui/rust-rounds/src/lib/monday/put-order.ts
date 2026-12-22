/**
 * The order the routine's files go into `brief`: a week first, an ask's
 * answer last. An answer tells home the ask is done, so none goes once a week
 * or an essay was refused; one answer refused holds back no other.
 */
const isAnswer = (name: string): boolean => name.startsWith("rust-answer-")

const rank = (name: string): number =>
  name.startsWith("rust-week-") ? 0 : isAnswer(name) ? 2 : 1

/** `files` in the order they are put. */
export const inPutOrder = <T extends { readonly name: string }>(
  files: ReadonlyArray<T>
): ReadonlyArray<T> => [...files].sort((a, b) => rank(a.name) - rank(b.name))

/** Whether `name` is held back, `refused` being the names refused before it. */
export const heldBack = (
  name: string,
  refused: ReadonlyArray<string>
): boolean => isAnswer(name) && refused.some((each) => !isAnswer(each))
