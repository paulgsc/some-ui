import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import type { TakeScreen } from "@some-ui/intent-kit"
import { Notice, RefusalNotice, RoomPageLink, toPage } from "@some-ui/shared"
import type { HeldTakes } from "@some-ui/voice-capture"
import { heldTakes, letHeldGo, tryHeldAgain } from "@some-ui/voice-capture"

import { closeNotKept, notKeptSaid } from "@/lib/not-kept"
import {
  HELD_WORDS,
  heldWords,
  NOT_KEPT_NO_ROOM,
  NOT_KEPT_WORDS,
  roomFor,
} from "@/lib/not-kept/words"

/**
 * The takes this device refused on one screen and holds (#4224): Try again
 * while any is held, the way to make room when there was none, and that they
 * are kept once a try kept them. Closing it lets what is held go.
 */
const HeldNotice = ({
  screen,
  takes,
}: {
  screen: TakeScreen
  takes: HeldTakes
}): JSX.Element => (
  <Notice
    tone={takes.held + takes.dropped > 0 ? "warning" : "neutral"}
    onDismiss={() => letHeldGo(screen)}
    action={
      takes.held === 0
        ? undefined
        : {
            // Pressed again while it tries, it does nothing (`tryHeldAgain`).
            label: takes.trying ? HELD_WORDS.trying : HELD_WORDS.tryAgain,
            onClick: (): void => void tryHeldAgain(screen),
          }
    }
  >
    <span className="block">{heldWords(screen, takes)}</span>
    {takes.held > 0 && takes.why === "full" ? (
      <RoomPageLink page={roomFor(`take:${screen}`)} />
    ) : null}
  </Notice>
)

/**
 * Says, over whatever screen is open, each thing this device didn't keep; one
 * there was no room for comes with the way to make some (KEY1), and the takes
 * it still holds with Try again.
 */
export const NotKeptNotice = (): JSX.Element => {
  const held = useSyncExternalStore(heldTakes.subscribe, heldTakes.getSnapshot)
  return (
    <>
      {useSyncExternalStore(notKeptSaid.subscribe, notKeptSaid.getSnapshot).map(
        ({ thing, why }) => {
          const close = (): void => closeNotKept(thing)
          const words = NOT_KEPT_WORDS[thing]
          return why === "full" ? (
            <RefusalNotice
              key={thing}
              refusal={toPage(`${words} ${NOT_KEPT_NO_ROOM}`, roomFor(thing))}
              onDismiss={close}
            />
          ) : (
            <Notice key={thing} tone="warning" onDismiss={close}>
              {words}
            </Notice>
          )
        }
      )}
      {[...held].map(([screen, takes]) => (
        <HeldNotice key={`held ${screen}`} screen={screen} takes={takes} />
      ))}
    </>
  )
}
