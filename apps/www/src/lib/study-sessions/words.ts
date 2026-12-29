/**
 * What the study list and a session's page say of the older sessions home
 * keeps (C2940), in the person's terms (`./__tests__/again.test.ts`).
 */
export const OLDER = {
  /** The page of one home hasn't given yet. */
  title: (isOnHome: boolean): string =>
    isOnHome ? "This session is on home" : "This session isn't listed here",
  why: (name: string | null): string =>
    name === null
      ? "This phone doesn't list this session. It may be one of your older ones, kept on home, and couldn't be read there just now."
      : `This phone keeps your newest sessions. “${name}” is an older one, so it opens from home, and couldn't be read there just now.`,
  /** One that left this phone for its home, which the list hasn't now. */
  left: "It is one of your older sessions, on the home this phone sent it to, and couldn't be read there just now.",
  /** The same, on a phone paired with none, where there is nothing to try. */
  unpaired:
    "It is one of your older sessions, on the home this phone sent it to. It opens once this phone is paired with that home and reaches it.",
  again: "Try again",
  back: "Back to sessions",
  /** A copy of one asked for, which needs all of it. */
  notCopied: (name: string): string =>
    `“${name}” is an older session, kept on home, and couldn't be read there just now. Try again when home answers.`,
  gone: "Home no longer has this session.",
  /** Under the list, where home has more than the phone can list. */
  past: "Some of your older sessions are on home, and aren't listed on this phone.",
  /** Under the list, where some of this phone's older ones aren't in it just now. */
  missing:
    "Some of your older sessions aren't listed here now. They are on the home this phone sent them to, and show again once this phone is paired with it and reaches it.",
} as const
