/**
 * Settings › Permissions on the phone (#3908): every permission the app can
 * hold, what each is for, whether it is on, and one tap to turn it on. The
 * runtime (`lib/phone-permissions`) reads them, and reads again whenever the
 * app comes back to the front; this only shows its snapshot. While a tap
 * waits on Android, a Notice says what it waits on and offers "Not now"
 * (CBT1, #3959), as every such wait does (`WaitingNotice`, WT1).
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { waiting } from "@some-ui/intent-kit"
import { Button, Notice, WaitingNotice } from "@some-ui/shared"

import { phonePermissions } from "@/lib/phone-permissions"
import type {
  Note,
  PermissionsState,
  SwitchableId,
} from "@/lib/phone-permissions/model"
import { ASKED, SPECIAL } from "@/lib/phone-permissions/model"
import type { PermissionsRuntime } from "@/lib/phone-permissions/runtime"
import type { PhonePermissionId } from "@/lib/phone-permissions/table"
import {
  PHONE_PERMISSION_IDS,
  PHONE_PERMISSIONS,
} from "@/lib/phone-permissions/table"
import {
  noteWords,
  PERMISSIONS_WORDS,
  phoneWords,
  readingWords,
  ROW_WORDS,
  waitWords,
} from "@/lib/phone-permissions/words"
import { SettingsBlock } from "@/components/settings/settings-page"

const INSTALLED: ReadonlyArray<PhonePermissionId> = PHONE_PERMISSION_IDS.filter(
  (id) => PHONE_PERMISSIONS[id].kind === "install"
)

const Asks = ({
  id,
  state,
  onTurnOn,
}: {
  id: SwitchableId
  state: PermissionsState
  onTurnOn: (id: SwitchableId) => void
}): JSX.Element => {
  const words = ROW_WORDS[id]
  const reading = state.readings[id]
  const canTurnOn =
    state.phase !== "unavailable" && reading !== undefined && reading !== "on"
  return (
    <li className="space-y-1" data-permission={id}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{words.name}</span>
        <span
          className={
            reading === "on" ? "text-sm" : "text-muted-foreground text-sm"
          }
        >
          {state.phase === "unavailable" ? "" : readingWords(reading)}
        </span>
      </div>
      <p className="text-muted-foreground text-sm">{words.for}</p>
      {canTurnOn ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            disabled={state.busy !== null}
            onClick={() => onTurnOn(id)}
          >
            {state.busy?.id === id
              ? PERMISSIONS_WORDS.turningOn
              : PERMISSIONS_WORDS.turnOn}
          </Button>
        </div>
      ) : null}
    </li>
  )
}

/** A note's one button: Android's settings when offered or disclosed, else OK. */
const noticeAction = (
  note: Note,
  dispatch: PermissionsRuntime["dispatch"]
): { label: string; onClick: () => void } =>
  note.kind === "offer-screen" || note.kind === "disclose"
    ? {
        label:
          note.kind === "disclose"
            ? PERMISSIONS_WORDS.continue
            : PERMISSIONS_WORDS.openSettings,
        onClick: () => dispatch({ type: "open-screen", id: note.id }),
      }
    : {
        label: PERMISSIONS_WORDS.ok,
        onClick: () => dispatch({ type: "dismiss" }),
      }

export const PhonePermissions = (): JSX.Element => {
  const runtime = phonePermissions()
  const state = useSyncExternalStore(runtime.subscribe, runtime.snapshot)
  useEffect(() => runtime.start(), [runtime])
  const turnOn = (id: SwitchableId): void =>
    runtime.dispatch({ type: "turn-on", id })
  return (
    <>
      <SettingsBlock title={PERMISSIONS_WORDS.asks}>
        {state.phone === null ? null : (
          <p className="text-sm font-medium" data-phone="">
            {phoneWords(state.phone)}
          </p>
        )}
        <p className="text-muted-foreground text-sm">
          {state.phase === "unavailable"
            ? PERMISSIONS_WORDS.unavailable
            : PERMISSIONS_WORDS.asksLead}
        </p>
        <ul className="space-y-4">
          {ASKED.map((id) => (
            <Asks key={id} id={id} state={state} onTurnOn={turnOn} />
          ))}
        </ul>
      </SettingsBlock>
      <SettingsBlock title={PERMISSIONS_WORDS.turnedOnInSettings}>
        <p className="text-muted-foreground text-sm">
          {PERMISSIONS_WORDS.turnedOnInSettingsLead}
        </p>
        <ul className="space-y-4">
          {SPECIAL.map((id) => (
            <Asks key={id} id={id} state={state} onTurnOn={turnOn} />
          ))}
        </ul>
      </SettingsBlock>
      <SettingsBlock title={PERMISSIONS_WORDS.installed}>
        <p className="text-muted-foreground text-sm">
          {PERMISSIONS_WORDS.installedLead}
        </p>
        <ul className="space-y-4">
          {INSTALLED.map((id) => (
            <li key={id} className="space-y-1" data-permission={id}>
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{ROW_WORDS[id].name}</span>
                <span className="text-muted-foreground text-sm">
                  {PERMISSIONS_WORDS.always}
                </span>
              </div>
              <p className="text-muted-foreground text-sm">
                {ROW_WORDS[id].for}
              </p>
            </li>
          ))}
        </ul>
      </SettingsBlock>
      <WaitingNotice
        waiting={
          state.busy === null
            ? null
            : waiting(waitWords(state.busy), () =>
                runtime.dispatch({ type: "let-go" })
              )
        }
        letGoLabel={PERMISSIONS_WORDS.notNow}
      />
      {state.note === null ? null : (
        <Notice
          tone={state.note.kind === "failed" ? "warning" : "neutral"}
          action={noticeAction(state.note, runtime.dispatch)}
          onDismiss={
            state.note.kind === "offer-screen" || state.note.kind === "disclose"
              ? (): void => runtime.dispatch({ type: "dismiss" })
              : undefined
          }
        >
          {noteWords(state.note)}
        </Notice>
      )}
    </>
  )
}
