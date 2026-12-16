/**
 * A refusal because something is full, said over the screen with its key
 * (KEY1, `lib/refusal`): what is full, then the step that makes room as the
 * notice's button. An `open` key opens through the host's `RoomPagesProvider`;
 * under none (a test, a build with no such page), the notice names where that
 * page is instead. A `none` key says why nothing lifts it.
 */
import type { HTMLAttributes, JSX, ReactNode } from "react"
import { createContext, useContext } from "react"
import { assertNever } from "@some-ui/core-utils"

import type { Refusal, RoomPage } from "../../../lib/refusal"
import { elsewhere, ROOM_PAGE_WORDS } from "../../../lib/refusal"
import { cn } from "../../../lib/utils"
import type { NoticeAction, NoticeProps } from "../notice"
import { Notice } from "../notice"

/** Opens a page that makes room; `null` where the host opens none. */
const RoomPagesContext = createContext<((page: RoomPage) => void) | null>(null)

/** The host's way to a page that makes room; `null` where it opens none. */
export const useRoomPage = (): ((page: RoomPage) => void) | null =>
  useContext(RoomPagesContext)

/** The host's way to each page that makes room. */
export const RoomPagesProvider = ({
  open,
  children,
}: {
  open: (page: RoomPage) => void
  children: ReactNode
}): JSX.Element => (
  <RoomPagesContext.Provider value={open}>{children}</RoomPagesContext.Provider>
)

/**
 * The way `refusal` names, as a button where there is one to press, which
 * calls `pressed` after its step (a prompt that closes once its key is used).
 */
function useKey(
  refusal: Refusal,
  pressed: (() => void) | undefined
): {
  action?: NoticeAction
  line?: string
} {
  const open = useRoomPage()
  const { wayOut } = refusal
  switch (wayOut.kind) {
    case "act": {
      return {
        action: {
          label: wayOut.label,
          onClick: (): void => {
            wayOut.run()
            pressed?.()
          },
        },
      }
    }
    case "open": {
      const words = ROOM_PAGE_WORDS[wayOut.page]
      return open === null
        ? { line: elsewhere(wayOut.page) }
        : {
            action: {
              label: words.label,
              onClick: (): void => {
                open(wayOut.page)
                pressed?.()
              },
            },
          }
    }
    case "none": {
      return { line: wayOut.why }
    }
    default: {
      return assertNever(wayOut)
    }
  }
}

/**
 * A page that makes room, as a link in a screen's own line: for a refusal
 * said in place (a control the line stands in for), not over the screen.
 */
export const RoomPageLink = ({
  page,
  className,
}: {
  page: RoomPage
  className?: string
}): JSX.Element => {
  const open = useRoomPage()
  const words = ROOM_PAGE_WORDS[page]
  return open === null ? (
    <span className={className}>{elsewhere(page)}</span>
  ) : (
    <button
      type="button"
      onClick={() => open(page)}
      className={cn("min-h-11 underline underline-offset-2", className)}
    >
      {words.label}
    </button>
  )
}

export type RefusalNoticeProps = {
  refusal: Refusal
  /** Attributes on what is said, for a screen that marks it (a take's seq). */
  saidProps?: HTMLAttributes<HTMLSpanElement> &
    Record<`data-${string}`, unknown>
  /** Called once its key is pressed, after its step: a prompt that then closes. */
  onKey?: () => void
  /** What is said, drawn the screen's way (an icon, a title); `refusal.said` otherwise. */
  children?: ReactNode
} & Pick<
  NoticeProps,
  "role" | "tone" | "dismissible" | "onDismiss" | "className"
>

export const RefusalNotice = ({
  refusal,
  tone = "warning",
  dismissible,
  onDismiss,
  role,
  className,
  saidProps,
  onKey,
  children,
}: RefusalNoticeProps): JSX.Element => {
  const { action, line } = useKey(refusal, onKey)
  return (
    <Notice
      key={refusal.said}
      tone={tone}
      role={role}
      dismissible={dismissible ?? onDismiss === undefined}
      onDismiss={onDismiss}
      action={action}
      className={className}
    >
      <span data-refusal="" {...saidProps}>
        {children ?? refusal.said}
      </span>
      {line === undefined ? null : (
        <span className="text-muted-foreground mt-1 block">{line}</span>
      )}
    </Notice>
  )
}
