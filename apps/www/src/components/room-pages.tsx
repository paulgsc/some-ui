/**
 * Opens the page a refusal's key names (KEY1): `RefusalNotice` and
 * `RoomPageLink` (`@some-ui/shared`) under it open `roomPageRoute`'s route.
 * A build with none of those pages opens none: each says where it is.
 */
import type { JSX, ReactNode } from "react"
import { RoomPagesProvider } from "@some-ui/shared"
import { useNavigate } from "@tanstack/react-router"

import { roomPageRoute } from "@/lib/room-pages"

export const RoomPages = ({
  children,
}: {
  children: ReactNode
}): JSX.Element => {
  const navigate = useNavigate()
  if (roomPageRoute("phoneStorage") === null) return <>{children}</>
  return (
    <RoomPagesProvider
      open={(page) => {
        const to = roomPageRoute(page)
        if (to !== null) void navigate({ to })
      }}
    >
      {children}
    </RoomPagesProvider>
  )
}
