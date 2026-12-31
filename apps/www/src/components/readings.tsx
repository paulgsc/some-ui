import type { JSX } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { briefWait } from "@some-ui/intent-kit"
import { Button, Card, WaitingNotice } from "@some-ui/shared"

import { homeDesk } from "@/lib/auth/desk/home"
import { createDesk } from "@/lib/auth/desk/runtime"
import { DESK } from "@/lib/auth/desk/words"
import type { FileHostTransport } from "@/lib/file-host-config/client"
import { createFileHostTransport } from "@/lib/file-host-config/client"
import { openingOf, READINGS, READINGS_WORDS } from "@/lib/readings"
import { CopyButton } from "@/components/copy-button"

/** Where this page has no home to ask, home didn't say (`homeDesk`). */
const noHome: FileHostTransport = () =>
  Promise.reject(new Error("no home to ask"))

/** Said while home is asked again, for as long as it is waited for (`lib/file-host-config/client`). */
const ASKING = briefWait(DESK.checking, 10_000)

/** What there is to read at the computer, each with its command (RR46, #4684). */
export const Readings = (): JSX.Element => {
  const [runtime] = useState(() =>
    createDesk(homeDesk(createFileHostTransport("account") ?? noHome))
  )
  useEffect(() => {
    runtime.open()
  }, [runtime])
  const { desk, doing } = useSyncExternalStore(
    runtime.subscribe,
    runtime.getSnapshot
  )
  return (
    <section className="flex max-w-3xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">{READINGS_WORDS.title}</h1>
        <p className="text-muted-foreground text-sm">{READINGS_WORDS.intro}</p>
      </div>
      <ul className="grid grid-cols-1 gap-3">
        {READINGS.map((reading) => {
          const opening = openingOf(reading, desk)
          return (
            <li key={reading.title}>
              <Card className="flex flex-col gap-3 p-4">
                <div className="space-y-1">
                  <h2 className="font-medium">{reading.title}</h2>
                  <p className="text-muted-foreground text-sm">
                    {reading.covers}
                  </p>
                </div>
                {opening.kind === "command" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="bg-muted min-w-0 flex-1 rounded-md px-3 py-2 font-mono text-sm overflow-x-auto whitespace-pre select-all">
                      {opening.command}
                    </code>
                    <CopyButton
                      text={opening.command}
                      what={READINGS_WORDS.copy(reading.title)}
                      said={READINGS_WORDS.copied}
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm">{opening.says}</p>
                    {desk.kind === "unread" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={runtime.check}
                      >
                        {DESK.tryAgain}
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            </li>
          )
        })}
      </ul>
      <WaitingNotice waiting={doing === "checking" ? ASKING : null} />
    </section>
  )
}
