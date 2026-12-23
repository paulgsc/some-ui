/**
 * The phone's storage, said plainly (`lib/device-backend/storage`). Device
 * build only, like this module (`build.paths.ts`): render each behind an
 * inline `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 *
 * When a save is refused, the offer to remove the oldest finished session
 * is the study list's let-go asked in its own words (`useSessionLetGo`,
 * LA23): on a paired phone "Remove it" copies the session home and lets it
 * go only once home holds it as it is, and otherwise it stays, said in the
 * offer (PF1, `__tests__/device-storage.test.tsx`). On a phone known to be
 * unpaired it is deleted, after an offer that says it can't be brought back.
 */
import type { JSX, ReactNode } from "react"
import { useSyncExternalStore } from "react"
import type { Intent } from "@some-ui/intent-kit"
import { matchIntent } from "@some-ui/intent-kit"
import { Button, Notice, RefusalNotice, toPage } from "@some-ui/shared"
import { HardDrive } from "lucide-react"

import type { RemovableSession } from "@/lib/device-backend/handlers/sessions"
import type { PhoneFull } from "@/lib/device-backend/storage-view"
import { deviceStorage } from "@/lib/device-backend/storage-view"
import type { LetGoEnd, LetGoRun } from "@/lib/home-link/study-let-go"
import { leftPhone } from "@/lib/home-link/study-let-go"
import { LET_GO } from "@/lib/home-link/words"
import { useIntentEffect } from "@/lib/intent"
import { IntentButton } from "@/lib/intent/render"
import type { SessionLetGo } from "@/components/sessions/device-let-go"
import { useSessionLetGo } from "@/components/sessions/device-let-go"

const PHONE_FULL = toPage(
  `${LET_GO.room.full} ${LET_GO.room.make}`,
  "phoneStorage"
)

const finishedOn = (stamp: string): string =>
  new Date(stamp).toLocaleDateString()

/**
 * Whether the offer is done once a let-go ended so: the session left this
 * phone, or was no longer on it, so there is nothing left to offer.
 */
const closes = (end: LetGoEnd): boolean =>
  leftPhone(end) || end.kind === "missing"

/**
 * Why the offered session is still here, once a let-go ended with it
 * staying, naming the host the offer asked about. A failure is said by the
 * button's own, with its retry.
 */
function stayedLine(state: Intent<LetGoRun>): string | null {
  return matchIntent(state, {
    idle: () => null,
    working: () => null,
    succeeded: ({ end, host }) =>
      closes(end) ? null : LET_GO.ended(end, host),
    failed: () => null,
  })
}

/**
 * One offer per refusal: keyed by the session it names. It closes once the
 * session is off this phone; while it stays, the offer says why and asks
 * again. "Try again" after a failure re-runs the same promise. Drawn from
 * `letGo`, so the phone page can draw it on a fake
 * (`tests/ui-fit/phone-page/www.tsx`).
 */
export const RemoveOffer = ({
  session,
  letGo,
  onSettle,
}: {
  session: RemovableSession
  letGo: Pick<SessionLetGo, "host" | "promise" | "state" | "start" | "letGo">
  onSettle: () => void
}): JSX.Element => {
  const { host, promise } = letGo
  const stayed = stayedLine(letGo.state)
  return (
    <>
      <p>
        {LET_GO.room.question(
          session.name,
          finishedOn(session.finishedAt),
          promise,
          host
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <IntentButton
          state={letGo.state}
          // What this offer says is what runs: the promise and the host it
          // rendered with.
          onPress={() => letGo.start(session.id, promise, host)}
          size="sm"
          variant="destructive"
          idleLabel={LET_GO.room.confirm}
          workingLabel={LET_GO.room.working}
          wait={{ letGo: letGo.letGo, letGoLabel: LET_GO.keepHere }}
        />
        <Button size="sm" variant="outline" onClick={onSettle}>
          Not now
        </Button>
      </div>
      {/* Inside the prompt's own notice, which announces it. */}
      {stayed === null ? null : (
        <p className="text-destructive break-words">{stayed}</p>
      )}
    </>
  )
}

/** The offer on this phone's own let-go, which settles the prompt once it closes. */
const LiveRemoveOffer = ({
  session,
}: {
  session: RemovableSession
}): JSX.Element => {
  const letGo = useSessionLetGo()
  useIntentEffect(letGo, ({ end }) => {
    if (closes(end)) deviceStorage.settle()
  })
  return (
    <RemoveOffer
      session={session}
      letGo={letGo}
      onSettle={deviceStorage.settle}
    />
  )
}

/**
 * The prompt as drawn from `full`: what was refused, and the offer that
 * makes room (`renderOffer`).
 */
export const StoragePrompt = ({
  full,
  renderOffer,
  onSettle,
}: {
  full: PhoneFull | null
  renderOffer: (session: RemovableSession) => ReactNode
  onSettle: () => void
}): JSX.Element | null => {
  if (full === null) return null
  // No session to offer: the key is the page of what fills the phone (KEY1).
  if (full.removable === null)
    return (
      <RefusalNotice
        role="alert"
        refusal={PHONE_FULL}
        onDismiss={onSettle}
        // Its page opens, and the prompt goes rather than cover it.
        onKey={onSettle}
      >
        <span className="flex items-center gap-2 font-medium">
          <HardDrive aria-hidden className="size-4 shrink-0" />
          {LET_GO.room.full}
        </span>
        <span className="block">{LET_GO.room.make}</span>
      </RefusalNotice>
    )
  return (
    <Notice role="alert" tone="warning">
      <div className="space-y-2">
        <p className="flex items-center gap-2 font-medium">
          <HardDrive aria-hidden className="size-4 shrink-0" />
          {LET_GO.room.full}
        </p>
        {renderOffer(full.removable)}
      </div>
    </Notice>
  )
}

export const DeviceStoragePrompt = (): JSX.Element | null => (
  <StoragePrompt
    full={useSyncExternalStore(
      deviceStorage.subscribe,
      deviceStorage.getSnapshot
    )}
    renderOffer={(session) => (
      <LiveRemoveOffer key={session.id} session={session} />
    )}
    onSettle={deviceStorage.settle}
  />
)
