/**
 * A kind's recordings as a collection (EDGES, #3981; C2642): My data's list
 * of one kind, declared once for `@some-ui/shared`'s `Collection`. It orders
 * by when, size and length, filters what isn't on home yet and what home
 * didn't take, sends many home again at once (GWB23's Try again, on a
 * selection), and opens My data's one delete path (`./deleting`, MD3) on a
 * selection of what it offers to delete. A take's up edge is the video, the
 * episode or the spoken card it was said for (C2701). Each recording's preview (Play) and
 * its own acts are the page's, which holds the runtime. Every word is
 * `./words`'.
 */
import type { CollectionKind } from "@some-ui/shared"
import { declareKind } from "@some-ui/shared"

import type { SaidForPage } from "@/lib/take-about/model"

import { offersDelete } from "./deleting"
import type { KindItem, Of } from "./model"
import { DELETING, itemName, MY_DATA } from "./words"

const WORDS = MY_DATA.collection

/** Whether home took it but this phone can send it again (GWB23). */
export const sendsAgain = (item: KindItem): boolean =>
  item.refused?.retry === true

/** Whether this phone knows it isn't on home: only here, going, or refused. */
const notHome = (item: KindItem): boolean =>
  item.wentAt === null &&
  (item.where === "phone" || item.where === "going" || item.where === "refused")

/** When it was recorded, as an instant: ISO times may carry any offset. */
const recordedAt = (item: KindItem): number => Date.parse(item.at)

export type RecordingsKind = CollectionKind<
  KindItem,
  SaidForPage,
  "newest" | "oldest" | "largest" | "longest",
  "notHome" | "refused",
  "again"
>

/**
 * Kind `of`'s recordings, offering the delete path on what `offersDelete`
 * passes with `unread`, the stores not handed in (null while this phone's
 * read isn't in), where the page `deletes`, and Send again where it `sends`.
 */
export const recordingsOf = (
  of: Of,
  unread: ReadonlyArray<string> | null,
  offers: { readonly sends: boolean; readonly deletes: boolean } = {
    sends: true,
    deletes: true,
  }
): RecordingsKind =>
  declareKind<KindItem>()({
    id: (item) => item.id,
    name: (item) => WORDS.name(itemName(item.at)),
    orders: {
      newest: { label: WORDS.newest, by: recordedAt, desc: true },
      oldest: { label: WORDS.oldest, by: recordedAt, desc: false },
      largest: { label: WORDS.largest, by: (item) => item.bytes, desc: true },
      longest: {
        label: WORDS.longest,
        by: (item) => item.durationMs ?? -1,
        desc: true,
      },
    },
    order: "newest",
    filters: {
      notHome: { label: WORDS.notHome, keeps: notHome },
      refused: { label: WORDS.refused, keeps: (item) => item.refused !== null },
    },
    edges: {
      up: ({ saidFor }) => (saidFor === null ? [] : [saidFor]),
    },
    acts: {
      again: {
        does: "sendHome",
        label: WORDS.again,
        applies: (item) => offers.sends && sendsAgain(item),
        doing: WORDS.sending,
        done: WORDS.sent,
      },
    },
    ...(offers.deletes
      ? {
          deletes: {
            applies: (item: KindItem) => offersDelete(of, item, unread),
            label: DELETING.deleteSelected,
          },
        }
      : {}),
  })
