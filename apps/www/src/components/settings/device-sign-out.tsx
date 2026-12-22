/**
 * Settings › Home's sign out (SIGNIN3), asked a second time before it
 * goes: what each place keeps, then Yes, sign out. It tells home before the
 * phone forgets its key, and home can take a while to answer, so the
 * question stays up while it waits, with "Don't wait for home" (WT1,
 * C2456, C2457): the phone forgets its key anyway, and says home may not
 * have heard. What is left after that is the phone's own forgetting, brief,
 * and said until it ends. `lib/home-link` does
 * the work.
 */
import type { JSX } from "react"
import { briefWait, isIntentWorking } from "@some-ui/intent-kit"
import { Button, WaitingNotice } from "@some-ui/shared"
import type { HomeLinkState } from "@/lib/home-link"

import { homeLink } from "@/lib/home-link"
import { CREDENTIAL_DEADLINE_MS } from "@/lib/home-link/contract"
import { rememberSeen } from "@/lib/home-link/first-run"
import { SIGN_OUT } from "@/lib/home-link/sign-in-words"
import { useAsyncIntent } from "@/lib/intent"
import { IntentButton } from "@/lib/intent/render"

/**
 * A let go's remainder: the forgetting, held to the Keystore's deadline. A
 * read of the key already under way runs alongside it, not before.
 */
const FORGETTING_MS = CREDENTIAL_DEADLINE_MS

export const SignOutQuestion = ({
  activity,
  host,
  asking,
  onClose,
}: {
  activity: HomeLinkState["activity"]
  host: string
  /** Whether the person asked to sign out and hasn't answered yet. */
  asking: boolean
  /** Closes the question: answered either way. */
  onClose: () => void
}): JSX.Element => {
  const unpair = useAsyncIntent(
    (_: undefined, signal: AbortSignal) => homeLink().unpair(signal),
    { presentation: "interactive" }
  )
  const waitingOnHome = isIntentWorking(unpair.state)
  // Home let go of, the phone still forgets its key.
  const forgetting = activity.kind === "unpairing" && !waitingOnHome
  return (
    <>
      {asking || waitingOnHome ? (
        <div className="space-y-2">
          <p className="text-sm">{SIGN_OUT.ask(host)}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {SIGN_OUT.keeps.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <IntentButton
              state={unpair.state}
              onPress={() => {
                onClose()
                // The person signed out on purpose: the first run's
                // welcome is not for this phone again (SIGNIN2).
                rememberSeen("unpaired")
                unpair.start(undefined)
              }}
              variant="destructive"
              size="sm"
              idleLabel={SIGN_OUT.yes}
              workingLabel={SIGN_OUT.signingOut}
              wait={{ letGo: unpair.letGo, letGoLabel: SIGN_OUT.dontWait }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={waitingOnHome}
              onClick={onClose}
            >
              {SIGN_OUT.stay}
            </Button>
          </div>
        </div>
      ) : null}
      <WaitingNotice
        waiting={
          forgetting ? briefWait(SIGN_OUT.signingOut, FORGETTING_MS) : null
        }
      />
    </>
  )
}
