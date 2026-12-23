import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { Notice } from "@some-ui/shared"

import { closeNotKept, notKeptSaid } from "@/lib/not-kept"
import { SAID_WORDS } from "@/lib/not-kept/words"

/**
 * Says, over whatever screen is open, each thing this device wouldn't keep,
 * and each list whose oldest goes next.
 */
export const NotKeptNotice = (): JSX.Element => (
  <>
    {useSyncExternalStore(notKeptSaid.subscribe, notKeptSaid.getSnapshot).map(
      (thing) => (
        <Notice
          key={thing}
          tone="warning"
          onDismiss={(): void => closeNotKept(thing)}
        >
          {SAID_WORDS[thing]}
        </Notice>
      )
    )}
  </>
)
