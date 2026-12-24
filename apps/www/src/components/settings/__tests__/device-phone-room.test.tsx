/**
 * @vitest-environment jsdom
 *
 * What fills this phone (#3976) as the phone draws it: the figure and its
 * parts, each kind with what home has too and what is only here, and each
 * row's ways on: its My data page, and Settings, Home for what is only here.
 */
import { PLACE_WORDS } from "@some-ui/core-utils"
import { RoomPagesProvider, ROOM_PAGE_WORDS } from "@some-ui/shared"
import type * as ReactRouterModule from "@tanstack/react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { WORD } from "@/lib/my-data/__tests__/places"
import { KIND_NAMES } from "@/lib/my-data/words"
import { breakdownOf } from "@/lib/phone-room/model"
import type { PhoneRoom, RoomSnapshot } from "@/lib/phone-room/runtime"
import { LEAVES, PHONE_ROOM, UNCOUNTED } from "@/lib/phone-room/words"
import { DevicePhoneRoom } from "@/components/settings/device-phone-room"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withReadableLink } = await import("@/test-support/router-stubs")
    return withReadableLink(await importOriginal<typeof ReactRouterModule>())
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
      {
        notes: [
          {
            id: "g",
            of: "game",
            at: AT,
            bytes: 4096,
            word: WORD.has,
            keeps: "leaving",
          },
          {
            id: "h",
            of: "lens",
            at: AT,
            bytes: 1024,
            word: WORD.has,
            keeps: "leaving",
          },
          {
            id: "l",
            of: "lens",
            at: AT,
            bytes: 1024,
            word: WORD.phone,
            keeps: null,
          },
          {
            id: "r",
            of: "lens",
            at: AT,
            bytes: 512,
            word: WORD.refused,
            keeps: null,
          },
        ],
        unread: ["studio"],
      }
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

  // Each kind opens just the copies counted: kept in one place, that place's.
  const way = (name: string): Array<string | null | undefined> => {
    const card = screen.getByText(name).closest("a")
    return [card?.getAttribute("params"), card?.getAttribute("search")]
  }
  expect(way(KIND_NAMES.game)).toEqual([
    '{"kind":"game"}',
    '{"place":"both","copy":"here"}',
  ])
  expect(way(KIND_NAMES.lens)).toEqual(['{"kind":"lens"}', '{"copy":"here"}'])
  expect(way(PLACE_WORDS.phone)).toEqual([
    '{"kind":"lens"}',
    '{"place":"phone"}',
  ])
  expect(screen.getByText(new RegExp(PHONE_ROOM.refused(1)))).toBeTruthy()

  // What is only here opens Settings, Home, where it is sent.
  fireEvent.click(
    screen.getByRole("button", { name: ROOM_PAGE_WORDS.sendHome.label })
  )
  expect(open).toHaveBeenCalledWith("sendHome")

  // Copies home has too are said, with how that kind's leave.
  expect(
    screen.getByText(new RegExp(`${PLACE_WORDS.both}.*${LEAVES.game}`))
  ).toBeTruthy()
  // A store not open yet is said to be in the last row.
  expect(screen.getByText(new RegExp(UNCOUNTED.studio))).toBeTruthy()
})

it("says a read that failed", () => {
  render(<DevicePhoneRoom room={fakeRoom({ reading: { kind: "unread" } })} />)
  expect(screen.getByText(PHONE_ROOM.unread)).toBeTruthy()
})
