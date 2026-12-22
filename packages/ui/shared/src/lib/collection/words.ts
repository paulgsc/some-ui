/**
 * Every word a collection says of its own (EDGES, #3981): its chips, its
 * selection and how an act went. A kind's own words (each order, filter and
 * act) are its declaration's. In the person's terms, never the machinery's
 * (`./__tests__/words.test.ts`).
 */
export const COLLECTION_WORDS = {
  /** The filter chip that keeps every record. */
  all: "All",
  orders: "Order",
  filters: "Show",
  /** The bar of the kind's groups, where a chip from each can be picked. */
  groups: "Show only",
  select: "Select",
  done: "Done",
  selectAll: "Select all",
  /** In place of it while home keeps more than the list shows. */
  selectAllShown: "Select all shown",
  selectNone: "Select none",
  selected: (n: number): string =>
    n === 0 ? "None selected" : `${n} selected`,
  selectName: (name: string): string => `Select ${name}`,
  /** Said where the filter keeps none of the records. */
  noneMatch: "None of these here. Pick All to see every one.",
  /** The same, where a chip is picked in each group and let go by a tap. */
  noneUnder: "None of these here. Tap a chip again to see the rest.",
  search: "Search",
  newest: "Show the newest",
  more: "Show more",
  moreReading: "Asking home for more…",
  moreAway: "Home couldn't be reached just then. Try again in a moment.",
  /** The list changed on home since it was read: only reading it again helps. */
  changed:
    "The list changed on home since it was read. Read it again to see more.",
  readAgain: "Read it again",
  /** Said once an act stopped partway, or didn't start. */
  failed: (label: string): string =>
    `${label} didn't finish. The list shows what changed.`,
  letGo: "Stop waiting",
} as const
