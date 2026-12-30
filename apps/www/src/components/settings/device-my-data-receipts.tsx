/**
 * My data's Deleted page (MD3, #2477): a receipt for each recording deleted
 * for good, opening its kind's page and what it was said for (C2778).
 * `MyDataReceipts` draws a snapshot and `DeviceMyDataReceipts` reads it.
 * Phone build only (`device-*`): render it behind an inline
 * `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { Collection } from "@some-ui/shared"
import type { Receipt, ReceiptsState } from "@/lib/my-data"
import { phoneReceipts } from "@/lib/my-data"
import { RECEIPT_KIND } from "@/lib/my-data/receipt-kind"
import {
  itemName,
  MY_DATA,
  receiptKind,
  receiptParts,
  RECEIPTS,
  receiptsLine,
  wentAtClose,
} from "@/lib/my-data/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import type { TakesAbout } from "@/lib/take-about"
import type { AboutSources } from "@/lib/take-about/model"
import { NO_SOURCES, saidFor } from "@/lib/take-about/model"
import { ReceiptLink } from "@/components/said-for-link"
import { Status, MyDataHeading } from "./device-my-data-parts"

/** A receipt's words: what it was, when it went, and what went or stayed. */
function receiptBody(receipt: Receipt): JSX.Element {
  const closed = wentAtClose(receipt)
  return (
    <span className="flex flex-col gap-0.5 text-sm">
      <span className="font-medium">
        {RECEIPTS.line(receiptKind(receipt.of), itemName(receipt.recordedAt))}
      </span>
      <span className="text-muted-foreground text-xs">
        {closed
          ? RECEIPTS.closedLine(itemName(receipt.deletedAt))
          : RECEIPTS.deletedLine(itemName(receipt.deletedAt))}
      </span>
      <span className="text-muted-foreground text-xs">
        {RECEIPTS.wentLine(receiptParts(receipt.went))}
      </span>
      {closed ? (
        <span className="text-muted-foreground text-xs">
          {RECEIPTS.stayedLine(receiptParts(receipt.stayed))}
        </span>
      ) : null}
    </span>
  )
}

/**
 * The Deleted page's list: each receipt, newest first, leading to its kind's
 * list and to what its recording was said for, where this phone knows it.
 */
export const MyDataReceipts = ({
  state,
  about = NO_SOURCES,
}: {
  state: ReceiptsState
  /** What each take was said for, as this phone knows it. */
  about?: AboutSources
}): JSX.Element => {
  const { reading } = state
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{RECEIPTS.lead}</p>
      <Status line={receiptsLine(reading.kind)} />
      {reading.kind === "read" ? (
        <Collection
          kind={RECEIPT_KIND}
          Link={ReceiptLink}
          records={reading.receipts.map((receipt) => ({
            ...receipt,
            saidFor: saidFor(receipt.id, about),
          }))}
          body={receiptBody}
          runs={{}}
          empty={RECEIPTS.empty}
        />
      ) : null}
      {reading.kind === "read" && reading.receipts.length < reading.total ? (
        <p className="text-muted-foreground text-xs">
          {MY_DATA.kind.newest(reading.receipts.length, reading.total)}
        </p>
      ) : null}
    </div>
  )
}

/** The Deleted page, read on mount and on a drag down. */
export const DeviceMyDataReceipts = ({
  about,
}: {
  about: TakesAbout
}): JSX.Element => {
  const receipts = phoneReceipts()
  const sources = useSyncExternalStore(about.subscribe, about.getSnapshot)
  const state = useSyncExternalStore(receipts.subscribe, receipts.getSnapshot)
  useEffect(() => {
    receipts.open()
    return screenRefreshers.register({
      what: RECEIPTS.pullWhat,
      checkAgain: receipts.checkAgain,
      stands: () => receipts.getSnapshot().reading.kind === "read",
    })
  }, [receipts])
  return (
    <>
      <MyDataHeading title={RECEIPTS.title} />
      <MyDataReceipts state={state} about={sources} />
    </>
  )
}
