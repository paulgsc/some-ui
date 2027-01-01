/**
 * The study export (`lib/agent-export`): everything the phone keeps about
 * studying, out through the share sheet as a copy. On Settings › This phone
 * since the Soundbites page went (#4724). Phone-only.
 */
import type { JSX } from "react"
import { useState } from "react"
import { Notice, useConfirmSheet } from "@some-ui/shared"
import { missingSaid, NONE_MISSING } from "@some-ui/voice-capture"

import { handOff, shareAgentExport } from "@/lib/agent-export"
import { useIntentEffect } from "@/lib/intent"
import { IntentButton } from "@/lib/intent/render"
import { useShareIntent } from "@/lib/share-intent"
import { arrived, goingOut } from "@/components/reflection/copy"

/** Said once a copy went without what home didn't give of the sessions' notes (SEX1). */
const LACKS_NOTES =
  "Home didn't give all it keeps of these sessions, so some reflections, stops and quick answers may not be in this copy. If home was out of reach, share again once it's back."

export const ShareWithAgent = (): JSX.Element => {
  const [missing, setMissing] = useState(NONE_MISSING)
  const [lacksNotes, setLacksNotes] = useState(false)
  const without = [missingSaid(missing), lacksNotes ? LACKS_NOTES : null]
    .filter((line) => line !== null)
    .join(" ")
  const share = useShareIntent((_: undefined, wait) => {
    // What the last copy went without is not said of this one.
    setMissing(NONE_MISSING)
    setLacksNotes(false)
    return shareAgentExport(undefined, wait, (gone, isLacking) => {
      setMissing(gone)
      setLacksNotes(isLacking)
    })
  })
  const { ask, sheet } = useConfirmSheet()
  useIntentEffect(share, (result) => {
    const going = goingOut({
      reflections: result.sent.length,
      lensAnswers: result.lens.length,
      lensTakes: result.takes.length,
      leetypeAnswers: result.leetype.notes.length,
      leetypeTakes: result.leetype.takes.length,
    })
    if (result.outcome !== "shared" || going === "") return
    ask(arrived(`the ${going}`, "Not yet", () => handOff(result.sent)))
  })
  return (
    <section className="space-y-2" aria-labelledby="share-agent-heading">
      <h2 id="share-agent-heading" className="text-sm font-semibold">
        Your studying, for an agent
      </h2>
      <p className="text-muted-foreground text-sm">
        Your sessions with their reflections, stop reasons, grammar-lens answers
        and takes, and LeetType answers and takes, as files for an agent to
        read, with the recordings home has fetched from there. You pick where
        they go. It&apos;s a copy: nothing leaves this phone for it.
      </p>
      <IntentButton
        state={share.state}
        onPress={() => {
          setMissing(NONE_MISSING)
          setLacksNotes(false)
          share.start(undefined)
        }}
        variant="outline"
        size="sm"
        idleLabel="Share with an agent"
        workingLabel="Preparing..."
        wait={{ letGo: share.letGo, said: share.waitingSaid("Preparing...") }}
      />
      {share.said}
      {without !== "" && (
        <Notice tone="warning" dismissible>
          {without}
        </Notice>
      )}
      {sheet}
    </section>
  )
}
