/**
 * Opens the page a refusal's key names (KEY1): `RefusalNotice` and
 * `RoomPageLink` (`@some-ui/shared`) under it open `ROOM_PAGE_ROUTES`' route.
 * A build with none of those pages opens none: each says where it is.
 */
import type { JSX, ReactNode } from "react"
import { RoomPagesProvider } from "@some-ui/shared"
import { useNavigate } from "@tanstack/react-router"

import { HAS_ROOM_PAGES, ROOM_PAGE_ROUTES } from "@/lib/room-pages"

export const RoomPages = ({
  children,
}: {
  children: ReactNode
}): JSX.Element => {
  const navigate = useNavigate()
  if (!HAS_ROOM_PAGES) return <>{children}</>
  return (
    <RoomPagesProvider
      open={(page) => void navigate({ to: ROOM_PAGE_ROUTES[page] })}
    >
      {children}
    </RoomPagesProvider>
  )
}
