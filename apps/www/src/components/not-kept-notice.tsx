import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { Notice, RefusalNotice, toPage } from "@some-ui/shared"

import { closeNotKept, notKeptSaid } from "@/lib/not-kept"
import { NOT_KEPT_NO_ROOM, NOT_KEPT_WORDS, roomFor } from "@/lib/not-kept/words"

/**
 * Says, over whatever screen is open, each thing this device didn't keep; one
 * there was no room for comes with the way to make some (KEY1).
 */
export const NotKeptNotice = (): JSX.Element => (
  <>
    {useSyncExternalStore(notKeptSaid.subscribe, notKeptSaid.getSnapshot).map(
      ({ thing, why }) => {
        const close = (): void => closeNotKept(thing)
        const words = NOT_KEPT_WORDS[thing]
        return why === "full" ? (
          <RefusalNotice
            key={thing}
            refusal={toPage(`${words} ${NOT_KEPT_NO_ROOM}`, roomFor(thing))}
            onDismiss={close}
          />
        ) : (
          <Notice key={thing} tone="warning" onDismiss={close}>
            {words}
          </Notice>
        )
      }
    )}
  </>
)
