/**
 * What fills this phone, in the person's terms (#3976): one pure table, so a
 * test can hold every line to `CLAUDE.md`'s "State in the person's terms".
 * Sizes and counts arrive formatted.
 */

export const PHONE_ROOM = {
  title: "What fills this phone",
  /**
   * What the figure is measured against: the app's own budget, set to the
   * room Android backs up for one app.
   */
  lead: (limit: string): string =>
    `Android backs this app up to your Google account, up to ${limit} for one app, and past that stops backing it up without saying so. So the app keeps everything on this phone under ${limit}. This is what holds that room.`,
  using: (used: string, limit: string): string => `Using ${used} of ${limit}`,
  /** That the parts add up to the figure, and why only nearly. */
  adds: "The parts below add up to it. The phone rounds what its browser holds, so the last part is close, not exact.",
  reading: "Reading what this phone holds…",
  unread: "Couldn't read what this phone holds just now.",
  /** What a pull reads again. */
  pull: "what fills this phone",
  database: {
    name: "Sessions and records",
    line: "Your study sessions, lessons and the other records the app keeps for itself. A finished session leaves this phone from your study list once home has it.",
    open: "Open your sessions",
  },
  homeToo: (count: number, size: string): string =>
    `${String(count)} home has too: ${size}`,
  onlyHere: (count: number, size: string): string =>
    `${String(count)} only on this phone: ${size}`,
  /** A kind's own page in My data, where each can be played or deleted. */
  open: "See them",
  letGo: "Let go of the copies home has",
  lettingGo: "Letting go…",
  /** A kind whose copies stay after home has them, until its own room fills. */
  keeps:
    "This phone keeps its copies after home has them, until its own room for them is full. Then the oldest home has makes room.",
  other: {
    name: "Everything else",
    line: "Lists, notes, and copies on their way home. The phone rounds this part.",
  },
  /** My data's way to this page. */
  row: "What fills this phone",
  rowLine: "Everything on this phone, by what holds it",
} as const
