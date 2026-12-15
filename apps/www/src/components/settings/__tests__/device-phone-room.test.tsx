/**
 * @vitest-environment jsdom
 *
 * What fills this phone (#3976) as the phone draws it: the figure and its
 * parts, each kind with what home has too and what is only here, and each
 * row's ways on: its My data page, and Settings, Home for what is only here.
 */
import { RoomPagesProvider, ROOM_PAGE_WORDS } from "@some-ui/shared"
import type * as ReactRouterModule from "@tanstack/react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { KIND_NAMES } from "@/lib/my-data/words"
import { breakdownOf } from "@/lib/phone-room/model"
import type { PhoneRoom, RoomSnapshot } from "@/lib/phone-room/runtime"
import { PHONE_ROOM } from "@/lib/phone-room/words"
import { DevicePhoneRoom } from "@/components/settings/device-phone-room"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return withPlainLink(await importOriginal<typeof ReactRouterModule>())
  }
)

afterEach(cleanup)

const AT = "2026-12-15T09:00:00.000Z"

const fakeRoom = (snapshot: RoomSnapshot): PhoneRoom => ({
  subscribe: () => () => undefined,
  getSnapshot: () => snapshot,
  refresh: () => Promise.resolve(),
  check: () => Promise.resolve(),
})

const READ: RoomSnapshot = {
  reading: {
    kind: "read",
    breakdown: breakdownOf(
      { databaseBytes: 2048, webViewBytes: 8192, quotaBytes: 25 * 1024 * 1024 },
      [
        { id: "g", of: "game", at: AT, bytes: 4096, place: "home" },
        { id: "l", of: "lens", at: AT, bytes: 1024, place: "phone" },
      ],
      ["studio"]
    ),
  },
}

it("breaks the figure down, each kind with its ways on", () => {
  const room = fakeRoom(READ)
  const open = vi.fn()
  render(
    <RoomPagesProvider open={open}>
      <DevicePhoneRoom room={room} />
    </RoomPagesProvider>
  )
  expect(screen.getByText(PHONE_ROOM.database.name)).toBeTruthy()
  expect(screen.getByText(KIND_NAMES.game)).toBeTruthy()
  expect(screen.getByText(KIND_NAMES.lens)).toBeTruthy()
  expect(screen.getByText(PHONE_ROOM.other.name)).toBeTruthy()
  expect(screen.getAllByText(PHONE_ROOM.open)).toHaveLength(2)

  // What is only here opens Settings, Home, where it is sent.
  fireEvent.click(
    screen.getByRole("button", { name: ROOM_PAGE_WORDS.sendHome.label })
  )
  expect(open).toHaveBeenCalledWith("sendHome")

  // Copies home has too are said, with how they leave; nothing here lets go.
  expect(screen.getByText(PHONE_ROOM.keeps)).toBeTruthy()
  expect(screen.queryByRole("button", { name: /let go/i })).toBeNull()
  // A store not open yet is said to be in the last row.
  expect(
    screen.getByText(PHONE_ROOM.other.uncounted(KIND_NAMES.studio))
  ).toBeTruthy()
})

it("says a read that failed", () => {
  render(<DevicePhoneRoom room={fakeRoom({ reading: { kind: "unread" } })} />)
  expect(screen.getByText(PHONE_ROOM.unread)).toBeTruthy()
})
