/**
 * The phone's wake alarm switch (Clock epic #3703, C2254): while on, the
 * alarm set on this phone is when Clock plans for the owner to wake, on each
 * of their phones. Off by default, and turned on only on the phone they set
 * their alarm on. It says when the phone last got an alarm to home with the
 * app closed, so the owner can tell that it does. The phone's alone, so only
 * the phone's settings render this (device build). It reads
 * `lib/clock/alarm-phone`'s snapshot and dispatches; the calls are the
 * runtime's, and while one waits, `WaitingNotice` says so (WT1).
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { Button, Notice, WaitingNotice } from "@some-ui/shared"

import {
  alarmWaiting,
  readWakeAlarm,
  subscribeWakeAlarm,
  turnWakeAlarm,
  wakeAlarmSwitch,
} from "@/lib/clock/alarm-phone"
import { DEVICE_SIGNALS_WORDS as W } from "@/lib/device-signals/words"
import { SettingsBlock } from "@/components/settings/settings-page"

export const WakeAlarm = (): JSX.Element => {
  const at = useSyncExternalStore(subscribeWakeAlarm, wakeAlarmSwitch)
  useEffect(() => {
    void readWakeAlarm()
  }, [])
  return (
    <SettingsBlock title={W.title}>
      <p className="text-muted-foreground text-sm">{W.about}</p>
      <WaitingNotice waiting={alarmWaiting(at)} />
      {at.at === "reading" ? null : at.at === "unread" ? (
        <p className="text-sm">{at.problem}</p>
      ) : (
        <>
          <p className="text-sm">{at.on ? W.on : W.off}</p>
          {at.on ? (
            <p className="text-muted-foreground text-sm">
              {at.sentClosedAt === null
                ? W.neverClosed
                : W.sentClosed(at.sentClosedAt)}
            </p>
          ) : null}
          <Button
            variant={at.on ? "outline" : "default"}
            className="h-11"
            disabled={at.at === "turning"}
            onClick={() => void turnWakeAlarm(!at.on)}
          >
            {at.on ? W.turnOff : W.turnOn}
          </Button>
          {at.at === "shown" && at.problem !== null ? (
            <Notice key={at.problem} role="alert" tone="warning" dismissible>
              {at.problem}
            </Notice>
          ) : null}
        </>
      )}
    </SettingsBlock>
  )
}
