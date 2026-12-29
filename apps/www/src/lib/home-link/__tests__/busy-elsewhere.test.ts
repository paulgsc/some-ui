/**
 * HERD7 (#4574; declared in `NativeSendsTest.java`), the page's half: the
 * wait home asked of the phone's native sender holds this page's first
 * request too, and one this page hears is told to native code.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer } from "@some-ui/core-utils"
import { describe, expect, it, vi } from "vitest"

import type { CredentialPort, HomeLink } from "@/lib/home-link/contract"
import { MS_PER_REQUEST } from "@/lib/home-link/pace"
import { createHomeLink } from "@/lib/home-link/runtime"

function phone(answer: HomeAnswer): {
  link: HomeLink
  native: { busyForMs: number }
  told: ReturnType<typeof vi.fn<NonNullable<CredentialPort["busy"]>>>
  sent: Array<number>
  clock: ReturnType<typeof fakeClock>
} {
  const clock = fakeClock()
  const native = { busyForMs: 0 }
  const told = vi.fn(() => Promise.resolve())
  const sent: Array<number> = []
  const link = createHomeLink({
    credential: {
      read: () =>
        Promise.resolve({
          record: JSON.stringify({
            base: "https://home.example/api/v1",
            token: "t",
            id: "p",
          }),
          lost: false,
          busyForMs: native.busyForMs,
        }),
      busy: told,
      write: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    },
    request: () => {
      sent.push(clock.now())
      return Promise.resolve(answer)
    },
    onHidden: () => (): void => undefined,
    now: clock.now,
    after: clock.after,
  })
  return { link, native, told, sent, clock }
}

const read = (link: HomeLink): Promise<unknown> =>
  link.keep(async (send) => (await send("GET", "/aph")).status)

describe("home's busy, heard by the phone's native sender or this page (HERD7)", () => {
  it.each(["as the app opens", "while its page was hidden"] as const)(
    "holds this page for the wait native code heard %s, then goes at the pace with no burst",
    async (when) => {
      const { link, native, sent, clock } = phone({ status: 200, body: "{}" })
      if (when === "as the app opens") native.busyForMs = 7_000
      await link.load()
      native.busyForMs = 7_000
      expect(await read(link)).toEqual({ kind: "done", value: 429 })
      expect(sent).toEqual([])
      native.busyForMs = 0
      clock.pass(7_000)
      for (let n = 0; n < 5; n += 1) {
        const next = read(link)
        await vi.waitFor(() => {
          clock.pass(100)
          expect(sent).toHaveLength(n + 1)
        })
        await next
      }
      const last = sent.at(-1) ?? 0
      expect(last - (sent[0] ?? 0)).toBeGreaterThanOrEqual(MS_PER_REQUEST)
      expect(Math.min(...sent)).toBeGreaterThanOrEqual(7_000)
    }
  )

  it("tells native code how long home asked this page to wait", async () => {
    const { link, told } = phone({ status: 429, body: "", retryAfter: "30" })
    await link.load()
    await read(link)
    expect(told).toHaveBeenCalledExactlyOnceWith(30_000)
  })
})
