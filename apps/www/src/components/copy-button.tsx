/**
 * One press copies `text` (`lib/clipboard`): "Copy", then "Copied", or the
 * failure and its retry. `what` names it for the button's title. While it
 * copies, the wait is said over the screen, brief and with no way out (WT1).
 * `said`, when given, is said over the screen too once it has copied.
 */
import type { JSX } from "react"
import { Notice } from "@some-ui/shared"

import { COPY_DEADLINE_MS, copyText } from "@/lib/clipboard"
import { useAsyncIntent } from "@/lib/intent"
import { IntentButton } from "@/lib/intent/render"

export const CopyButton = ({
  text,
  what,
  said,
}: {
  text: string
  what: string
  said?: string
}): JSX.Element => {
  const copy = useAsyncIntent(() => copyText(text), {
    presentation: "interactive",
  })
  return (
    <>
      <IntentButton
        state={copy.state}
        onPress={() => copy.start(undefined)}
        variant="outline"
        size="sm"
        idleLabel="Copy"
        workingLabel="Copying…"
        succeededLabel="Copied"
        title={`Copy ${what}`}
        wait={{ briefMs: COPY_DEADLINE_MS }}
      />
      {said !== undefined && copy.state.status === "succeeded" && (
        <Notice key={copy.attempt} dismissible passing>
          {said}
        </Notice>
      )}
    </>
  )
}
