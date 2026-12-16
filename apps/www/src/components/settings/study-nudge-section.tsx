/**
 * The phone's settings for study reminders: the switch, the quiet-hours
 * window, a test, and a status line naming why it is currently silent
 * (`decideNudge`'s named reason). Reminders are the phone's alone (#3691), so
 * only the phone's settings render this.
 */

import type { ChangeEvent, JSX } from "react"
import { useSyncExternalStore } from "react"
import type { Intent } from "@some-ui/intent-kit"
import { matchIntent } from "@some-ui/intent-kit"
import { Input, Label, Notice, Separator, Switch } from "@some-ui/shared"
import { toast } from "sonner"

import { useAsyncIntent } from "@/lib/intent"
import { IntentButton, IntentFailure } from "@/lib/intent/render"
import {
  noteWords,
  PERMISSIONS_WORDS,
  waitWords,
} from "@/lib/phone-permissions/words"
import type { NudgePreferences } from "@/lib/study-nudge"
import { decideNudge, SILENT_REASON_LABEL } from "@/lib/study-nudge"
import { clockDayAt } from "@/lib/study-nudge/clock-source"
import { nativeNudgePermission } from "@/lib/study-nudge/nudge-record"
import {
  letGoOfNudgeAsk,
  nudgeAsking,
  requestNudgePermission,
  showTestNudge,
  subscribeNudgeAsking,
} from "@/lib/study-nudge/permission"
import { useSessions } from "@/lib/tenant"

function clampHour(raw: string, fallback: number): number {
  const value = Number.parseInt(raw, 10)
  if (Number.isNaN(value) || value < 0 || value > 23) return fallback
  return value
}

/** Named, not an inline arrow, for `react/no-unstable-nested-components`. */
function toggleFailure(state: Intent<void>): JSX.Element | null {
  return matchIntent(state, {
    idle: () => null,
    working: () => null,
    succeeded: () => null,
    failed: (error, retry) => <IntentFailure error={error} onRetry={retry} />,
  })
}

/**
 * What the policy would decide *if the app weren't on screen*: the real
 * `pageVisible` is always `true` here, which would hide the reason they came
 * to check.
 */
const StatusLine = ({
  preferences,
}: {
  preferences: NudgePreferences
}): JSX.Element => {
  const { data: sessions } = useSessions()

  // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
  const now = new Date()
  const decision = decideNudge({
    sessions: sessions ?? [],
    now,
    pageVisible: false,
    lastNudgeAt: null,
    preferences,
    // With Clock, its day decides, as it does for the scheduled nudge (CLK10).
    clock: clockDayAt(now),
  })

  return (
    <p className="text-muted-foreground text-sm">
      {decision.kind !== "nudge"
        ? SILENT_REASON_LABEL[decision.reason]
        : decision.for.k === "planned"
          ? `Ready to remind you: "${decision.title}" once you're away.`
          : `Ready to remind you about "${decision.body.split(" · ")[0]}" once you're away.`}
    </p>
  )
}

export const StudyNudgeSection = ({
  preferences,
  onChange,
}: {
  preferences: NudgePreferences
  onChange: (next: NudgePreferences) => void
}): JSX.Element => {
  const permission = nativeNudgePermission()
  const asking = useSyncExternalStore(subscribeNudgeAsking, nudgeAsking)

  // Enabling is the user gesture that earns the permission prompt. A refusal
  // leaves the switch off.
  const runToggle = async (enabled: boolean): Promise<void> => {
    if (!enabled) {
      onChange({ ...preferences, enabled: false })
      return
    }

    const granted = await requestNudgePermission()
    // Not now: the person let go, and the switch stays as it was.
    if (granted === "let-go") return
    if (granted === "failed") {
      toast("Reminders need notification permission", {
        description: noteWords({ kind: "failed", id: "notifications" }),
      })
      return
    }
    if (granted !== "granted") {
      toast("Reminders need notification permission", {
        description:
          granted === "denied"
            ? "Notifications are blocked for this app. Allow them in Android's app settings, then try again."
            : "Notifications stay off. Turn reminders on again whenever you want them.",
      })
      return
    }

    onChange({ ...preferences, enabled: true })
  }

  const toggleIntent = useAsyncIntent(runToggle, {
    presentation: "interactive",
  })

  const runTest = async (_trigger: undefined): Promise<void> => {
    const shown = await showTestNudge({
      kind: "nudge",
      for: { k: "session", sessionId: "test" },
      title: "Reminders are working",
      body: "This is what a study nudge looks like.",
    })
    if (!shown) toast("Could not show a notification - check permission.")
  }

  const testIntent = useAsyncIntent(runTest, { presentation: "interactive" })

  return (
    <div className="space-y-4">
      <Separator />

      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="study-reminders">Study reminders</Label>
          <p className="text-muted-foreground text-sm">
            Nudge me to come back when a session is prepared and I haven&apos;t
            studied today.
          </p>
        </div>
        <Switch
          id="study-reminders"
          checked={preferences.enabled}
          disabled={matchIntent(toggleIntent.state, {
            idle: () => false,
            working: () => true,
            succeeded: () => false,
            failed: () => false,
          })}
          onCheckedChange={(checked: boolean) => toggleIntent.start(checked)}
        />
      </div>

      {toggleFailure(toggleIntent.state)}

      {asking ? (
        <Notice
          action={{ label: PERMISSIONS_WORDS.notNow, onClick: letGoOfNudgeAsk }}
        >
          {waitWords({ id: "notifications", on: "ask" })}
        </Notice>
      ) : null}

      {preferences.enabled ? (
        <>
          <div className="flex items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="quiet-start">Quiet from</Label>
              <Input
                id="quiet-start"
                type="number"
                min={0}
                max={23}
                className="w-20"
                value={preferences.quietHoursStart}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  onChange({
                    ...preferences,
                    quietHoursStart: clampHour(
                      e.target.value,
                      preferences.quietHoursStart
                    ),
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="quiet-end">until</Label>
              <Input
                id="quiet-end"
                type="number"
                min={0}
                max={23}
                className="w-20"
                value={preferences.quietHoursEnd}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  onChange({
                    ...preferences,
                    quietHoursEnd: clampHour(
                      e.target.value,
                      preferences.quietHoursEnd
                    ),
                  })
                }
              />
            </div>
            <IntentButton
              state={testIntent.state}
              onPress={() => testIntent.start(undefined)}
              variant="outline"
              size="sm"
              disabled={permission !== "granted"}
              idleLabel="Send a test"
              workingLabel="Sending..."
            />
          </div>

          <StatusLine preferences={preferences} />

          <p className="text-muted-foreground text-xs">
            Reminders come from this phone as notifications, even with the app
            closed. Android may deliver one a few minutes late.
          </p>
        </>
      ) : null}
    </div>
  )
}
