/**
 * What the study list and a session's page say of the older sessions home
 * keeps (C2940), in the person's terms (`./__tests__/again.test.ts`).
 */
export const OLDER = {
  /** The page of one home hasn't given yet. */
  title: "This session is on home",
  why: (name: string): string =>
    `This phone keeps your newest sessions. “${name}” is an older one, so it opens from home, and couldn't be read there just now.`,
  again: "Try again",
  back: "Back to sessions",
  /** A copy of one asked for, which needs all of it. */
  notCopied: (name: string): string =>
    `“${name}” is an older session, kept on home, and couldn't be read there just now. Try again when home answers.`,
  gone: "Home no longer has this session.",
  /** Under the list, where home has more than the phone can list. */
  past: "Your oldest sessions are on home, and aren't listed on this phone.",
} as const
