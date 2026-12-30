/**
 * The owner's desk on the lan web's Settings › Account (RR43): the code that
 * pairs it, until when it is paired, and Unpair, which asks first. What is
 * shown, and which answer counts, is `lib/auth/desk`'s; this draws it.
 * Nothing shows until home answers, nor over a home from before desks.
 */
import type { JSX } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { briefWait } from "@some-ui/intent-kit"
import {
  Button,
  Label,
  Notice,
  Separator,
  WaitingNotice,
} from "@some-ui/shared"

import type { Desk } from "@/lib/auth/desk/runtime"
import { DESK, DESK_SAID } from "@/lib/auth/desk/words"

import { PairingCode } from "./pairing-code"

/** The longest home is waited for (`lib/file-host-config/client`). */
const HOME_MS = 10_000

const WAITS = {
  checking: briefWait(DESK.checking, HOME_MS),
  gettingCode: briefWait(DESK.gettingCode, HOME_MS),
  unpairing: briefWait(DESK.unpairing, HOME_MS),
} as const

export const AccountDesk = ({
  make,
}: {
  /** Makes the runtime; called once per mount. */
  make: () => Desk
}): JSX.Element | null => {
  /* oxlint-disable owner-guard/no-mount-snapshot -- the runtime is created once per mount */
  const [runtime] = useState(make)
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useEffect(() => {
    runtime.open()
  }, [runtime])
  const { desk, code, doing, said } = useSyncExternalStore(
    runtime.subscribe,
    runtime.getSnapshot
  )
  if (desk.kind === "none-here" || desk.kind === "reading") return null
  const isAsking = doing === "confirming" || doing === "unpairing"
  return (
    <>
      <Separator />
      <div className="space-y-2">
        <Label>{DESK.heading}</Label>
        <p className="text-muted-foreground text-sm">{DESK.lead}</p>
        {desk.kind === "unread" ? (
          <div className="space-y-2">
            <p className="text-sm">{DESK.unread}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={runtime.check}
            >
              {DESK.tryAgain}
            </Button>
          </div>
        ) : null}
        {desk.kind === "unpaired" ? (
          <p className="text-sm">{DESK.unpaired}</p>
        ) : null}
        {desk.kind === "paired" ? (
          <>
            <p className="text-sm">{DESK.paired(desk.expiresAt)}</p>
            <p className="text-muted-foreground text-sm">{DESK.risk}</p>
          </>
        ) : null}
        {code === null ? null : (
          <PairingCode code={code} title={DESK.codeFor}>
            {DESK.onTheDesk} <code className="select-all">{DESK.command}</code>,{" "}
            {DESK.thenType} {DESK.replaces}
          </PairingCode>
        )}
        {isAsking ? (
          <div className="space-y-2">
            <p className="text-sm">{DESK.confirm}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={doing === "unpairing"}
                onClick={runtime.confirm}
              >
                {DESK.confirmYes}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={doing === "unpairing"}
                onClick={runtime.keep}
              >
                {DESK.confirmNo}
              </Button>
            </div>
          </div>
        ) : desk.kind === "unpaired" || desk.kind === "paired" ? (
          <div className="flex flex-wrap gap-2">
            {code === null ? null : (
              <Button type="button" size="sm" onClick={runtime.typedIt}>
                {DESK.typed}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={doing !== "idle"}
              onClick={runtime.getCode}
            >
              {code !== null
                ? DESK.newCode
                : desk.kind === "paired"
                  ? DESK.pairAgain
                  : DESK.pair}
            </Button>
            {desk.kind === "paired" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={runtime.unpairPressed}
              >
                {DESK.unpair}
              </Button>
            ) : null}
          </div>
        ) : null}
        <WaitingNotice
          waiting={
            doing === "idle" || doing === "confirming" ? null : WAITS[doing]
          }
        />
        {said === null ? null : (
          <Notice
            key={said}
            tone={
              said === "unpaired" || said === "askTheDesk"
                ? "neutral"
                : "warning"
            }
            onDismiss={runtime.dismiss}
          >
            {DESK_SAID[said]}
          </Notice>
        )}
      </div>
    </>
  )
}
