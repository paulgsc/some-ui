/**
 * @vitest-environment jsdom
 *
 * `study-nudge-section.tsx`'s two async handlers on `useAsyncIntent`: the
 * paths that already signalled (the denied-permission and failed-test
 * toasts) keep their copy, plus a working state and the
 * thundering-herd guard on a rapid double-toggle.
 */

import { fakeQueryResult, withQueryClient } from "@/test-support/query-client"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { PERMISSIONS_WORDS, waitWords } from "@/lib/phone-permissions/words"
import type { NudgePreferences } from "@/lib/study-nudge"
import {
  DEFAULT_NUDGE_PREFERENCES,
  SILENT_REASON_LABEL,
} from "@/lib/study-nudge"
import type * as NudgeRecordModule from "@/lib/study-nudge/nudge-record"
import type * as PermissionModule from "@/lib/study-nudge/permission"
import type { NudgeAsk } from "@/lib/study-nudge/permission"
import type * as TenantModule from "@/lib/tenant"
import type { SessionRecord } from "@/lib/tenant"

const NO_SESSIONS: Array<SessionRecord> = []

const toastSpy = vi.fn()
const requestNudgePermission = vi.fn<() => Promise<NudgeAsk>>()
const asking = vi.hoisted(() => ({ now: false }))
const letGoOfNudgeAsk = vi.fn<() => void>()
const showTestNudge = vi.fn<() => Promise<boolean>>()

vi.mock("sonner", () => ({
  toast: (...args: Array<unknown>): void => {
    toastSpy(...args)
  },
}))

vi.mock(
  "@/lib/study-nudge/nudge-record",
  async (importOriginal): Promise<typeof NudgeRecordModule> => ({
    ...(await importOriginal<typeof NudgeRecordModule>()),
    nativeNudgePermission: () => "granted",
  })
)

vi.mock("@/lib/study-nudge/permission", (): typeof PermissionModule => ({
  requestNudgePermission: () => requestNudgePermission(),
  showTestNudge: () => showTestNudge(),
  nudgeAsking: () => asking.now,
  subscribeNudgeAsking: () => (): void => undefined,
  letGoOfNudgeAsk: () => letGoOfNudgeAsk(),
}))

vi.mock(
  "@/lib/tenant",
  async (importOriginal): Promise<typeof TenantModule> => {
    const actual = await importOriginal<typeof TenantModule>()
    return {
      ...actual,
      useSessions: () =>
        fakeQueryResult({ data: NO_SESSIONS, isLoading: false }),
    }
  }
)

const { StudyNudgeSection } =
  await import("@/components/settings/study-nudge-section")

function renderSection(enabled: boolean): {
  onChange: ReturnType<typeof vi.fn>
} {
  const onChange = vi.fn()
  const preferences: NudgePreferences = {
    ...DEFAULT_NUDGE_PREFERENCES,
    enabled,
  }
  render(
    withQueryClient(
      <StudyNudgeSection preferences={preferences} onChange={onChange} />
    )
  )
  return { onChange }
}

const toggle = (): HTMLElement =>
  screen.getByRole("switch", { name: /study reminders/i })
const sendTest = (): HTMLElement =>
  screen.getByRole("button", { name: /send a test/i })

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

async function clickAndSettle(element: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(element)
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

beforeEach(() => {
  toastSpy.mockClear()
  requestNudgePermission.mockReset().mockResolvedValue("granted")
  showTestNudge.mockReset().mockResolvedValue(true)
  asking.now = false
  letGoOfNudgeAsk.mockClear()
})

afterEach(() => {
  cleanup()
})

describe("study-nudge-section: enabling reminders", () => {
  it("a declined permission shows the permission toast, and does not call onChange", async () => {
    requestNudgePermission.mockResolvedValue("denied")
    const { onChange } = renderSection(false)

    await clickAndSettle(toggle())

    expect(toastSpy).toHaveBeenCalledWith(
      "Reminders need notification permission",
      expect.objectContaining({
        description:
          "Notifications are blocked for this app. Allow them in Android's app settings, then try again.",
      })
    )
    expect(onChange).not.toHaveBeenCalled()
    expect(toggle().hasAttribute("disabled")).toBe(false)
  })

  it("a granted permission calls onChange with enabled: true", async () => {
    const { onChange } = renderSection(false)

    await clickAndSettle(toggle())

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true })
    )
  })

  it("double-clicking the switch in the same burst requests permission exactly once (thundering-herd regression)", async () => {
    const { onChange } = renderSection(false)

    const toggleSwitch = toggle()
    act(() => {
      fireEvent.click(toggleSwitch)
      fireEvent.click(toggleSwitch)
    })

    await settle()

    expect(requestNudgePermission.mock.calls).toHaveLength(1)
    expect(onChange.mock.calls).toHaveLength(1)
  })
})

describe("study-nudge-section: waiting on Android (CBT1)", () => {
  it("says what it waits on while asking, and Not now lets go", async () => {
    asking.now = true
    renderSection(false)
    expect(screen.getByRole("status").textContent).toContain(
      waitWords({ id: "notifications", on: "ask" })
    )
    await clickAndSettle(
      screen.getByRole("button", { name: PERMISSIONS_WORDS.notNow })
    )
    expect(letGoOfNudgeAsk).toHaveBeenCalledTimes(1)
  })

  it("a let-go ask changes nothing and says nothing", async () => {
    requestNudgePermission.mockResolvedValue("let-go")
    const { onChange } = renderSection(false)
    await clickAndSettle(toggle())
    expect(onChange).not.toHaveBeenCalled()
    expect(toastSpy).not.toHaveBeenCalled()
  })

  it("a failed ask says so", async () => {
    requestNudgePermission.mockResolvedValue("failed")
    const { onChange } = renderSection(false)
    await clickAndSettle(toggle())
    expect(onChange).not.toHaveBeenCalled()
    expect(toastSpy).toHaveBeenCalledWith(
      "Reminders need notification permission",
      expect.objectContaining({
        description: expect.stringContaining("Couldn't turn on notifications"),
      })
    )
  })
})

describe("study-nudge-section: Send a test", () => {
  it("a failed test notification shows the check-permission toast", async () => {
    showTestNudge.mockResolvedValue(false)
    renderSection(true)

    await clickAndSettle(sendTest())

    expect(toastSpy).toHaveBeenCalledWith(
      "Could not show a notification - check permission."
    )
  })

  it("a successful test notification shows no toast - the notification is the confirmation", async () => {
    showTestNudge.mockResolvedValue(true)
    renderSection(true)

    await clickAndSettle(sendTest())

    expect(toastSpy).not.toHaveBeenCalled()
  })
})

describe("CLN3: with Clock, the status line says what Clock's day decides", () => {
  afterEach(async () => {
    const { setClockDaySource } = await import("@/lib/study-nudge/clock-source")
    setClockDaySource(() => null)
  })

  it("says when nothing is planned now, and names a planned practice as it starts", async () => {
    const { setClockDaySource } = await import("@/lib/study-nudge/clock-source")
    // Begun a minute ago: inside its first minutes, whenever the test runs.
    const hour = new Date(Date.now() - 60_000)
    setClockDaySource(() => ({ planned: [], asleep: [] }))
    renderSection(true)
    expect(
      screen.getByText(SILENT_REASON_LABEL["not-planned-now"])
    ).toBeTruthy()
    cleanup()
    setClockDaySource(() => ({
      planned: [{ at: hour, practice: "rust-rounds", done: false }],
      asleep: [],
    }))
    renderSection(true)
    expect(screen.getByText(/Rust Rounds is planned now/)).toBeTruthy()
  })
})
