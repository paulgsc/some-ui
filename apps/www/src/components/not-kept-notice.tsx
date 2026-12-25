import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { Notice } from "@some-ui/shared"

import { closeNotKept, notKeptSaid } from "@/lib/not-kept"
import { NOT_KEPT_WORDS } from "@/lib/not-kept/words"

/** Says, over whatever screen is open, each thing this device wouldn't keep. */
export const NotKeptNotice = (): JSX.Element => (
  <>
    {useSyncExternalStore(notKeptSaid.subscribe, notKeptSaid.getSnapshot).map(
      (thing) => (
        <Notice
          key={thing}
          tone="warning"
          onDismiss={(): void => closeNotKept(thing)}
        >
          {NOT_KEPT_WORDS[thing]}
        </Notice>
      )
    )}
  </>
)
