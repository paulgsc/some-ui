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
  select: "Select",
  done: "Done",
  selectAll: "Select all",
  selectNone: "Select none",
  selected: (n: number): string =>
    n === 0 ? "None selected" : `${n} selected`,
  selectName: (name: string): string => `Select ${name}`,
  /** Said where the filter keeps none of the records. */
  noneMatch: "None of these here. Pick All to see every one.",
  /** Said once an act stopped partway, or didn't start. */
  failed: (label: string): string =>
    `${label} didn't finish. The list shows what changed.`,
  letGo: "Stop waiting",
} as const
