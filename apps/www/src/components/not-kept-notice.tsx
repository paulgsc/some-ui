import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import type { NotKept } from "@some-ui/intent-kit"
import { Notice, RefusalNotice, RoomPageLink, toPage } from "@some-ui/shared"
import { heldTakes, tryHeldAgain } from "@some-ui/voice-capture"
import type { HeldTake } from "@some-ui/voice-capture"

import { closeNotKept, notKeptSaid } from "@/lib/not-kept"
import {
  HELD_WORDS,
  heldWords,
  NOT_KEPT_NO_ROOM,
  NOT_KEPT_WORDS,
  roomFor,
  takeScreenOf,
} from "@/lib/not-kept/words"

/**
 * A take this device refused and still holds (#4224): Try again, the way to
 * make room when there was none, and that it is kept once a try kept it.
 */
const HeldNotice = ({
  thing,
  take,
  onTry,
  onClose,
}: {
  thing: NotKept
  take: HeldTake
  onTry: () => void
  onClose: () => void
}): JSX.Element =>
  take.at === "kept" ? (
    <Notice onDismiss={onClose}>{HELD_WORDS.kept}</Notice>
  ) : (
    <Notice
      tone="warning"
      onDismiss={onClose}
      action={{
        // Pressed again while it tries, it does nothing (`tryHeldAgain`).
        label: take.at === "trying" ? HELD_WORDS.trying : HELD_WORDS.tryAgain,
        onClick: onTry,
      }}
    >
      <span className="block">{heldWords(thing, take)}</span>
      {take.why === "full" ? <RoomPageLink page={roomFor(thing)} /> : null}
    </Notice>
  )

/**
 * Says, over whatever screen is open, each thing this device didn't keep; one
 * there was no room for comes with the way to make some (KEY1), and a take
 * still held with Try again.
 */
export const NotKeptNotice = (): JSX.Element => {
  const said = useSyncExternalStore(
    notKeptSaid.subscribe,
    notKeptSaid.getSnapshot
  )
  const held = useSyncExternalStore(heldTakes.subscribe, heldTakes.getSnapshot)
  return (
    <>
      {said.map(({ thing, why }) => {
        const close = (): void => closeNotKept(thing)
        const screen = takeScreenOf(thing)
        const take = screen === null ? undefined : held.get(screen)
        if (screen !== null && take !== undefined && take.at !== "dropped")
          return (
            <HeldNotice
              key={thing}
              thing={thing}
              take={take}
              onTry={() => tryHeldAgain(screen)}
              onClose={close}
            />
          )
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
      })}
    </>
  )
}
