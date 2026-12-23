/**
 * My data's receipts as a collection (EDGES, #3981, #4159; C2778): the
 * Deleted page's list, declared once for `@some-ui/shared`'s `Collection`.
 * It orders by when each went and how big it was, and filters the owner's
 * own deletes from the middle takes a closed week let go (IW14).
 *
 * The recording is gone, so a receipt opens nothing of its own. It leads up
 * to its kind's list, and to what the recording was said for where a record
 * on this phone still names it, as a take's row does (C2701). Nothing runs
 * on many: a receipt is kept for good. Every word is `./words`'.
 */
import type { CollectionKind } from "@some-ui/shared"
import { declareKind } from "@some-ui/shared"

import type { SaidFor, SaidForPage } from "@/lib/take-about/model"

import type { Receipt } from "./deleting"
import type { Of } from "./model"
import { isKind } from "./model"
import { itemName, KIND_NAMES, RECEIPTS, wentAtClose } from "./words"

const WORDS = RECEIPTS.collection
const KIND_PAGE = "kind:"

/** Where a receipt or a recording leads: its kind's list, or what its recording was said for. */
export type ReceiptPage = SaidForPage | `${typeof KIND_PAGE}${Of}`

/** A receipt, and what its recording was said for, as this phone knows it. */
export type ReceiptRow = Receipt & { readonly saidFor: SaidFor | null }

/** Kind `of`'s page in My data, as an edge opens it. */
export const kindPage = (of: Of): `${typeof KIND_PAGE}${Of}` =>
  `${KIND_PAGE}${of}`

/** Whether `page` is a kind's list. */
const isKindPage = (page: ReceiptPage): page is `${typeof KIND_PAGE}${Of}` =>
  page.startsWith(KIND_PAGE)

/** Which of the two `page` is, for the host's link. */
export function kindOfPage(
  page: ReceiptPage
):
  | { readonly kind: "list"; readonly of: string }
  | { readonly kind: "saidFor"; readonly page: SaidForPage } {
  return isKindPage(page)
    ? { kind: "list", of: page.slice(KIND_PAGE.length) }
    : { kind: "saidFor", page }
}

export const RECEIPT_KIND: CollectionKind<
  ReceiptRow,
  ReceiptPage,
  "newest" | "oldest" | "largest",
  "byYou" | "atClose",
  never
> = declareKind<ReceiptRow>()({
  id: (receipt) => receipt.id,
  name: (receipt) => itemName(receipt.recordedAt),
  orders: {
    newest: {
      label: WORDS.newest,
      by: (receipt) => Date.parse(receipt.deletedAt),
      desc: true,
    },
    oldest: {
      label: WORDS.oldest,
      by: (receipt) => Date.parse(receipt.deletedAt),
      desc: false,
    },
    largest: {
      label: WORDS.largest,
      by: (receipt) => receipt.size,
      desc: true,
    },
  },
  order: "newest",
  filters: {
    byYou: { label: WORDS.byYou, keeps: (receipt) => !wentAtClose(receipt) },
    atClose: { label: WORDS.atClose, keeps: wentAtClose },
  },
  edges: {
    up: ({ of, saidFor }) => [
      ...(saidFor === null ? [] : [saidFor]),
      // A kind only a newer home knows has no list here.
      ...(isKind(of) ? [{ label: KIND_NAMES[of], page: kindPage(of) }] : []),
    ],
  },
  acts: {},
})
