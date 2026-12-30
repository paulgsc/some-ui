/**
 * LA15 and LA22 as the runtime holds them: a request goes only when one of
 * the link's methods is called, once, with no retry; the credential goes only to the paired https base;
 * unpair forgets it on the phone whether or not home heard; Stop and the
 * background end a sync before its next request.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer } from "@some-ui/core-utils"
import { describe, expect, it, vi } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import { homeBusyFor } from "@/lib/home-link/answers"
import type { CredentialPort, HomeLink } from "@/lib/home-link/contract"
import type { HomeLinkState } from "@/lib/home-link/model"
import { BURST, MS_PER_REQUEST } from "@/lib/home-link/pace"
import { createHomeLink } from "@/lib/home-link/runtime"
import { ForeignCallError } from "@/lib/intent/foreign"

const HOME = { base: "https://home.example/api/v1", host: "home.example" }

type Options = {
  record?: string | null
  lost?: boolean
  answer?: (call: HomeRequest) => HomeAnswer | Promise<HomeAnswer>
  onWrite?: (path: string) => void
  write?: CredentialPort["write"]
  clear?: CredentialPort["clear"]
  read?: CredentialPort["read"]
}

type Home = {
  link: HomeLink
  sent: Array<HomeRequest>
  record: () => string | null
  hide: () => void
  /**
   * Moves the clock on by `ms`, running each timer that falls due, unless
   * they are held back (a WebView in the background).
   */
  pass: (ms: number, timersRun?: boolean) => void
}

function setup(options: Options = {}): Home {
  let record = options.record ?? null
  const sent: Array<HomeRequest> = []
  let hide: () => void = () => undefined
  const clock = fakeClock()
  const credential: CredentialPort = {
    read:
      options.read ??
      ((): Promise<{ record: string | null; lost: boolean }> =>
        Promise.resolve({ record, lost: options.lost ?? false })),
    write:
      options.write ??
      ((next): Promise<void> => {
        record = next
        return Promise.resolve()
      }),
    clear:
      options.clear ??
      ((): Promise<void> => {
        record = null
        return Promise.resolve()
      }),
  }
  const link = createHomeLink({
    credential,
    request: (call): Promise<HomeAnswer> => {
      sent.push(call)
      return Promise.resolve(
        options.answer?.(call) ?? { status: 200, body: "{}" }
      )
    },
    onHidden: (listener): (() => void) => {
      hide = listener
      return (): void => {
        hide = (): void => undefined
      }
    },
    now: clock.now,
    after: clock.after,
    ...(options.onWrite === undefined ? {} : { onWrite: options.onWrite }),
  })
  return {
    link,
    sent,
    record: (): string | null => record,
    hide: (): void => hide(),
    pass: clock.pass,
  }
}

/** Runs the clock a turn of the pace at a time until `work` settles. */
async function drive<T>(home: Home, work: Promise<T>): Promise<T> {
  const waiting = Symbol("waiting")
  for (let turn = 0; turn < 10; turn += 1) {
    const now = await Promise.race([
      work,
      new Promise<typeof waiting>((resolve) =>
        setTimeout(() => resolve(waiting), 0)
      ),
    ])
    if (now !== waiting) return now
    home.pass(MS_PER_REQUEST)
  }
  return work
}

/** The credential port's rejection in a build without its plugin (`./credential`). */
const missingPlugin = (): ForeignCallError =>
  new ForeignCallError({
    kind: "unavailable",
    retryable: false,
    summary: "This build of the app can't keep a pairing.",
    cause: null,
  })

describe("the home link", () => {
  it("reads the phone's own record and sends nothing", async () => {
    const paired = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
    })
    await paired.link.load()
    // A pairing kept before pairings had an id is known by its base.
    expect(paired.link.getSnapshot().link).toEqual({
      kind: "paired",
      base: HOME.base,
      id: HOME.base,
      notForgotten: false,
      since: null,
      name: null,
      standing: { kind: "unchecked" },
    })
    expect(paired.sent).toEqual([])

    const lost = setup({ lost: true })
    await lost.link.load()
    expect(lost.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "lost",
    })

    const unreadable = setup({
      read: () => Promise.reject(new Error("keystore busy")),
    })
    await unreadable.link.load()
    expect(unreadable.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unreadable",
    })
    expect(unreadable.sent).toEqual([])
  })

  it("pairs with one request carrying only the code, and keeps the token it is given", async () => {
    const home = setup({
      answer: () => ({
        status: 200,
        body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
      }),
    })
    await home.link.load()
    await home.link.pair(HOME, "K7QF2M9X")

    expect(home.sent).toEqual([
      {
        method: "POST",
        url: "https://home.example/api/v1/auth/pairing/finish",
        body: { code: "K7QF2M9X" },
      },
    ])
    const idOf = (): string | null => {
      const { link } = home.link.getSnapshot()
      return link.kind === "paired" ? link.id : null
    }
    const first = idOf()
    expect(first).toEqual(expect.any(String))
    expect(JSON.parse(home.record() ?? "null")).toEqual({
      base: HOME.base,
      token: "phone-token",
      id: first,
      pairedAt: 0,
      // A home that gives no id for the phone nor the account, and no
      // name typed.
      phoneId: null,
      account: null,
      name: null,
    })

    // Paired again to the same address, it is a new pairing.
    await home.link.unpair()
    await home.link.pair(HOME, "K7QF2M9X")
    expect(idOf()).toEqual(expect.any(String))
    expect(idOf()).not.toBe(first)
  })

  it("keeps home's id for the phone and the name it paired with, and reads them back (SIGNIN7)", async () => {
    const home = setup({
      answer: () => ({
        status: 200,
        body: JSON.stringify({
          token: "phone-token",
          expiresAt: 1,
          phoneId: "q1w2e3r4t5y6u7i8o9p0aa",
        }),
      }),
    })
    await home.link.load()
    await home.link.pair(HOME, "K7QF2M9X", "Kitchen")
    const record = home.record()
    expect(JSON.parse(record ?? "null")).toMatchObject({
      phoneId: "q1w2e3r4t5y6u7i8o9p0aa",
      name: "Kitchen",
    })
    expect(home.link.getSnapshot().link).toMatchObject({
      kind: "paired",
      name: "Kitchen",
    })

    // The next time the app starts, the record says the same.
    const again = setup({ record: record ?? "" })
    await again.link.load()
    expect(again.link.getSnapshot().link).toMatchObject({
      kind: "paired",
      name: "Kitchen",
    })
  })

  it("says why a pairing failed, once, and keeps nothing", async () => {
    const cases: Array<[Options, string]> = [
      [{ answer: () => ({ status: 422, body: "{}" }) }, "bad-code"],
      [{ answer: () => ({ status: 429, body: "{}" }) }, "too-many"],
      [{ answer: () => ({ status: 503, body: "{}" }) }, "not-set-up"],
      [
        {
          answer: () => ({
            status: 503,
            body: JSON.stringify({ error: { code: "service_overloaded" } }),
            retryAfter: "5",
          }),
        },
        "busy",
      ],
      [{ answer: () => ({ status: 404, body: "" }) }, "not-home"],
      [{ answer: () => ({ status: 200, body: "<html>" }) }, "other"],
      [
        {
          answer: () =>
            Promise.reject(
              new Error("couldn't", {
                // A certificate failure, not a TLS connection dropped (NA1).
                cause: new Error(
                  "javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found."
                ),
              })
            ),
        },
        "untrusted",
      ],
      [{ answer: () => Promise.reject(new Error("timeout")) }, "unreachable"],
    ]
    for (const [options, failure] of cases) {
      const home = setup(options)
      await home.link.load()
      await home.link.pair(HOME, "K7QF2M9X")
      expect(home.link.getSnapshot(), failure).toMatchObject({
        link: { kind: "unpaired" },
        activity: { kind: "idle" },
        pairFailure: { failure, base: HOME.base },
      })
      expect(home.sent, failure).toHaveLength(1)
    }
  })

  it("ends the session home made when the phone cannot keep it", async () => {
    const home = setup({
      answer: () => ({ status: 200, body: '{"token":"t"}' }),
      write: () => Promise.reject(new Error("keystore")),
    })
    await home.link.load()
    await home.link.pair(HOME, "K7QF2M9X")
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "unpaired" },
      pairFailure: { failure: "not-kept", base: HOME.base },
    })
    expect(home.sent.map((call) => call.url)).toEqual([
      `${HOME.base}/auth/pairing/finish`,
      `${HOME.base}/auth/sign-out`,
    ])
    expect(home.sent[1]).toMatchObject({ token: "t" })
  })

  it("reads a build with no way to keep a pairing as such, and a read that may work again as unreadable", async () => {
    const cantPair = setup({ read: () => Promise.reject(missingPlugin()) })
    await cantPair.link.load()
    expect(cantPair.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "cant-pair",
    })
    const slow = setup({ read: () => Promise.reject(new Error("deadline")) })
    await slow.link.load()
    expect(slow.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unreadable",
    })
  })

  it("says a build that can't keep a pairing, not try again, and ends home's session", async () => {
    const missing = missingPlugin()
    const home = setup({
      answer: () => ({ status: 200, body: '{"token":"t"}' }),
      write: () => Promise.reject(missing),
    })
    await home.link.load()
    await home.link.pair(HOME, "K7QF2M9X")
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "unpaired" },
      pairFailure: { failure: "cant-keep", base: HOME.base },
    })
    expect(home.sent.map((call) => call.url)).toEqual([
      `${HOME.base}/auth/pairing/finish`,
      `${HOME.base}/auth/sign-out`,
    ])
  })

  it("never pairs to an http address", async () => {
    const home = setup()
    await home.link.load()
    await home.link.pair(
      { base: "http://192.168.1.10:3000/api/v1", host: "192.168.1.10:3000" },
      "K7QF2M9X"
    )
    expect(home.sent).toEqual([])
    expect(home.link.getSnapshot().pairFailure?.failure).toBe("other")
  })

  it("unpairs with the token, and forgets it on the phone even when home can't be told", async () => {
    const told = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
    })
    await told.link.load()
    await told.link.unpair()
    expect(told.sent).toEqual([
      {
        method: "POST",
        url: "https://home.example/api/v1/auth/sign-out",
        token: "t",
      },
    ])
    expect(told.record()).toBeNull()
    expect(told.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unpaired",
    })

    const offline = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      answer: () => Promise.reject(new Error("unreachable")),
    })
    await offline.link.load()
    await offline.link.unpair()
    expect(offline.record()).toBeNull()
    expect(offline.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unpaired-offline",
    })
  })

  it("stays paired, and says so, when the phone cannot forget the token", async () => {
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      clear: () => Promise.reject(new Error("disk")),
    })
    await home.link.load()
    await home.link.unpair()
    expect(home.record()).not.toBeNull()
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "paired", base: HOME.base, notForgotten: true },
      activity: { kind: "idle" },
    })
  })

  it("remembers that home was told when a retry finds nothing left to send", async () => {
    let record: string | null = JSON.stringify({ base: HOME.base, token: "t" })
    const home = setup({
      read: () => Promise.resolve({ record, lost: false }),
      // The first clear's answer is lost, though the record did go.
      clear: (): Promise<void> => {
        const first = record !== null
        record = null
        return first ? Promise.reject(new Error("deadline")) : Promise.resolve()
      },
    })
    await home.link.load()
    await home.link.unpair()
    await home.link.unpair()
    expect(home.sent).toHaveLength(1)
    expect(home.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unpaired",
    })
  })

  it("stops a sync before its next request, on Stop or in the background, and sends no credential, only the tag it is given", async () => {
    for (const stop of ["tap", "background"] as const) {
      const home = setup({
        record: JSON.stringify({ base: HOME.base, token: "t" }),
      })
      await home.link.load()
      const outcome = await home.link.sync(HOME.base, async (get) => {
        await get(`${HOME.base}/curriculum/manifest.json`, '"v1"')
        if (stop === "tap") home.link.stop()
        else home.hide()
        await get(`${HOME.base}/curriculum/a`)
        return "finished"
      })
      expect(outcome, stop).toEqual({ kind: "stopped" })
      expect(home.sent, stop).toEqual([
        {
          method: "GET",
          url: `${HOME.base}/curriculum/manifest.json`,
          ifNoneMatch: '"v1"',
        },
      ])
      expect(home.link.getSnapshot().activity.kind).toBe("idle")
    }
  })

  it("sends with the key only to the paired base, and stops like a sync", async () => {
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
    })
    await home.link.load()
    const outcome = await home.link.send(async (send) => {
      await send("PUT", "/shelf/topik/a", "{}")
      home.hide()
      await send("PUT", "/shelf/topik/b", "{}")
      return "finished"
    })
    expect(outcome).toEqual({ kind: "stopped" })
    expect(home.sent).toEqual([
      {
        method: "PUT",
        url: `${HOME.base}/shelf/topik/a`,
        token: "t",
        body: "{}",
      },
    ])
    expect(home.link.getSnapshot().activity.kind).toBe("idle")
  })

  it("keeps what a run reports when it resolves after Stop", async () => {
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
    })
    await home.link.load()
    const outcome = await home.link.send(async (send) => {
      await send("POST", "/sessions", "{}")
      home.link.stop()
      // A copy that caught the stop and kept count of what it did.
      await send("POST", "/sessions", "{}").catch(() => undefined)
      return "copied 1"
    })
    expect(outcome).toEqual({ kind: "done", value: "copied 1" })
    expect(home.sent).toHaveLength(1)
  })

  it("stays busy until a request its run gave up on has settled", async () => {
    let settle: (answer: HomeAnswer) => void = () => undefined
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      answer: () =>
        new Promise<HomeAnswer>((resolve) => {
          settle = resolve
        }),
    })
    await home.link.load()
    let ended = false
    const sending = home.link
      .send((send) => {
        // A caller whose own deadline fired first.
        void send("POST", "/sessions", "{}")
        return Promise.resolve("gave up")
      })
      .then((outcome) => {
        ended = true
        return outcome
      })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ended).toBe(false)
    expect(home.link.getSnapshot().activity.kind).toBe("sending")

    settle({ status: 201, body: "{}" })
    await expect(sending).resolves.toEqual({ kind: "done", value: "gave up" })
    expect(home.link.getSnapshot().activity.kind).toBe("idle")
  })

  it("sends nothing while unpaired", async () => {
    const home = setup()
    await home.link.load()
    const outcome = await home.link.send(async (send) => {
      await send("PUT", "/shelf/topik/a", "{}")
      return "finished"
    })
    expect(outcome).toEqual({ kind: "refused", why: "unpaired" })
    expect(home.sent).toEqual([])
  })

  it("says a drain stopped for an Unpair was preempted, and the next one unpaired (#3155)", async () => {
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
    })
    await home.link.load()
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const draining = home.link.drain(async () => {
      await held
      return "drained"
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    const unpairing = drive(home, home.link.unpair())
    await new Promise((resolve) => setTimeout(resolve, 0))
    release()
    await expect(draining).resolves.toEqual({
      kind: "refused",
      why: "preempted",
    })
    await unpairing
    expect(home.link.getSnapshot().link.kind).toBe("unpaired")
    // The link turned the next away itself: not left at the last one's.
    await expect(home.link.drain(() => Promise.resolve("x"))).resolves.toEqual({
      kind: "refused",
      why: "unpaired",
    })
  })

  it("holds a run asked for while the record is read, then runs it as the read found (#3152)", async () => {
    for (const found of ["paired", "unpaired"] as const) {
      let end: (record: string | null) => void = () => undefined
      const read = new Promise<{ record: string | null; lost: boolean }>(
        (resolve) => {
          end = (record): void => resolve({ record, lost: false })
        }
      )
      const home = setup({ read: () => read })
      let settled = false
      const keeping = home.link
        .keep((send) => send("GET", "/kept"))
        .then((outcome) => {
          settled = true
          return outcome
        })
      // A sync needs no pairing: once the read ends, it runs either way.
      const syncing = home.link.sync(HOME.base, () => Promise.resolve("synced"))
      await new Promise((resolve) => setTimeout(resolve, 0))
      // Waiting as the link's state, nothing sent, nothing said.
      expect(home.link.getSnapshot().parked).toHaveLength(2)
      expect(settled).toBe(false)
      expect(home.sent).toEqual([])
      end(
        found === "paired"
          ? JSON.stringify({ base: HOME.base, token: "t" })
          : null
      )
      if (found === "paired") {
        await expect(keeping).resolves.toEqual({
          kind: "done",
          value: { status: 200, body: "{}" },
        })
        expect(home.sent.map((call) => call.url)).toEqual([`${HOME.base}/kept`])
        // The sync waited its turn behind the read: the link was busy.
        await expect(syncing).resolves.toEqual({
          kind: "refused",
          why: "busy",
        })
      } else {
        await expect(keeping).resolves.toEqual({
          kind: "refused",
          why: "unpaired",
        })
        await expect(syncing).resolves.toEqual({
          kind: "done",
          value: "synced",
        })
        expect(home.sent).toEqual([])
      }
      expect(home.link.getSnapshot().parked).toEqual([])
    }
  })

  it("after home says busy, sends nothing until its Retry-After has passed, answering busy itself (AD3)", async () => {
    let busy = true
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      answer: () => {
        if (!busy) return { status: 200, body: "{}" }
        busy = false
        return { status: 429, body: "", retryAfter: "30" }
      },
    })
    await home.link.load()
    const statuses = async (): Promise<Array<number>> => {
      const outcome = await home.link.keep(async (send) => [
        (await send("GET", "/aph")).status,
        (await send("GET", "/aph")).status,
      ])
      return outcome.kind === "done" ? outcome.value : []
    }

    // Home's 429 ends the run's sending; the next request is answered here.
    expect(await statuses()).toEqual([429, 429])
    expect(home.sent).toHaveLength(1)
    expect(home.link.getSnapshot().homeBusyUntil).toBe(30_000)
    // The sync too, while it lasts (the lanes' runs: home-busy.test.ts).
    home.pass(29_999)
    const synced = await home.link.sync(
      HOME.base,
      async (get) => (await get(`${HOME.base}/curriculum/manifest.json`)).status
    )
    expect(synced).toEqual({ kind: "done", value: 429 })
    expect(home.sent).toHaveLength(1)
    home.pass(1)
    expect(home.link.getSnapshot().homeBusyUntil).toBeNull()
  })

  it("tells each write to home, the person's and a lane's, as it is asked and as it ends however it ends, and no read (HERD5)", async () => {
    const told: Array<string> = []
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      onWrite: (path) => told.push(path),
      answer: ({ url }) => {
        told.push("sent")
        return url.endsWith("/lost")
          ? Promise.reject(new Error("no answer"))
          : { status: 200, body: "{}" }
      },
    })
    await home.link.load()
    for (const run of [home.link.keep, home.link.send, home.link.drain]) {
      await run((send) => send("GET", "/read"))
      expect(told.splice(0)).toEqual(["sent"])
      await run((send) => send("PUT", "/kept"))
      expect(told.splice(0)).toEqual(["/kept", "sent", "/kept"])
      await run((send) =>
        send("POST", "/lost").then(
          () => undefined,
          () => undefined
        )
      )
      expect(told.splice(0)).toEqual(["/lost", "sent", "/lost"])
    }
  })

  it("learns home's rate once a busy stretch: requests already out that come back busy too teach nothing more (HERD1)", async () => {
    const clock = fakeClock()
    const out: Array<(answer: HomeAnswer) => void> = []
    const link = createHomeLink({
      credential: {
        read: () =>
          Promise.resolve({
            record: JSON.stringify({ base: HOME.base, token: "t" }),
            lost: false,
          }),
        write: () => Promise.resolve(),
        clear: () => Promise.resolve(),
      },
      // Every request waits until the test answers it.
      request: () => new Promise((resolve) => out.push(resolve)),
      onHidden: () => (): void => undefined,
      now: clock.now,
      after: clock.after,
    })
    await link.load()
    const reads = link.keep((send) =>
      Promise.all([0, 1, 2].map(() => send("GET", "/aph")))
    )
    await vi.waitFor(() => expect(out).toHaveLength(3))
    for (const answer of out) answer({ status: 429, body: "", retryAfter: "6" })
    await reads
    clock.pass(6_000)
    const ask = (): Promise<unknown> => link.keep((send) => send("GET", "/aph"))
    const first = ask()
    await vi.waitFor(() => expect(out).toHaveLength(4))
    out[3]?.({ status: 200, body: "{}" })
    await first
    // Learned once: a 4 s pace (2 s + 2 s) left half a turn after the 6 s
    // wait, so the next goes 2 s on. Unlearned (2 s) it would go at once;
    // doubled three times (16 s) the one before would not have gone.
    void ask()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(out).toHaveLength(4)
    clock.pass(2_000)
    await vi.waitFor(() => expect(out).toHaveLength(5))
  })

  it("hears home's overload, 503 service_overloaded with a Retry-After, as busy: answered busy, nothing sent until it has passed (HERD2)", async () => {
    let busy = true
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      answer: () => {
        if (!busy) return { status: 200, body: "{}" }
        busy = false
        return {
          status: 503,
          body: JSON.stringify({ error: { code: "service_overloaded" } }),
          retryAfter: "5",
        }
      },
    })
    await home.link.load()
    const statuses = async (): Promise<Array<number>> => {
      const outcome = await home.link.keep(async (send) => [
        (await send("GET", "/aph")).status,
        (await send("GET", "/aph")).status,
      ])
      return outcome.kind === "done" ? outcome.value : []
    }
    expect(await statuses()).toEqual([429, 429])
    expect(home.sent).toHaveLength(1)
    expect(home.link.getSnapshot().homeBusyUntil).toBe(5_000)
    // Nothing found home silent: an overload is an answer.
    expect(home.link.getSnapshot().away).toBeNull()
    home.pass(5_000)
    expect(home.link.getSnapshot().homeBusyUntil).toBeNull()
  })

  it("starts home's busy from a pairing's 429, and still sends an Unpair during it (AD3, #3127)", async () => {
    let busy = true
    const home = setup({
      answer: (call) => {
        if (call.url.endsWith("/auth/pairing/finish") && busy) {
          busy = false
          return { status: 429, body: "", retryAfter: "30" }
        }
        return {
          status: 200,
          body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
        }
      },
    })
    await home.link.load()
    await home.link.pair(HOME, "K7QF2M9X")
    expect(home.link.getSnapshot()).toMatchObject({
      pairFailure: { failure: "too-many" },
      homeBusyUntil: 30_000,
    })
    // A pairing is the person's own, and goes during the wait, at the
    // pace's next turn (the 429 spent its burst, HERD1).
    await drive(home, home.link.pair(HOME, "K7QF2M9X"))
    expect(home.link.getSnapshot().link.kind).toBe("paired")
    await drive(home, home.link.unpair())
    expect(home.link.getSnapshot().homeBusyUntil).toBe(30_000)
    expect(home.sent.map((call) => call.url)).toEqual([
      `${HOME.base}/auth/pairing/finish`,
      `${HOME.base}/auth/pairing/finish`,
      `${HOME.base}/auth/sign-out`,
    ])
    expect(home.link.getSnapshot().link).toMatchObject({
      kind: "unpaired",
      note: "unpaired",
    })
  })

  it("starts home's busy from every request the person sends, on a 429 and on home's overload (AD3, #3127)", async () => {
    const busyAnswers: ReadonlyArray<[string, HomeAnswer]> = [
      ["429", { status: 429, body: "", retryAfter: "30" }],
      [
        "overload",
        {
          status: 503,
          body: JSON.stringify({ error: { code: "service_overloaded" } }),
          retryAfter: "30",
        },
      ],
    ]
    const TOKEN = {
      status: 200,
      body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
    }
    const paths: ReadonlyArray<
      [string, (busy: HomeAnswer) => Promise<HomeLinkState>]
    > = [
      [
        "a pairing",
        async (busy): Promise<HomeLinkState> => {
          const home = setup({ answer: () => busy })
          await home.link.load()
          await home.link.pair(HOME, "K7QF2M9X")
          return home.link.getSnapshot()
        },
      ],
      [
        "the sign-out of a pairing the phone could not keep",
        async (busy): Promise<HomeLinkState> => {
          const home = setup({
            answer: (call) =>
              call.url.endsWith("/auth/sign-out") ? busy : TOKEN,
            write: () => Promise.reject(new Error("keystore")),
          })
          await home.link.load()
          await home.link.pair(HOME, "K7QF2M9X")
          return home.link.getSnapshot()
        },
      ],
      [
        "an Unpair's sign-out",
        async (busy): Promise<HomeLinkState> => {
          const home = setup({
            record: JSON.stringify({ base: HOME.base, token: "t", id: "p1" }),
            answer: () => busy,
          })
          await home.link.load()
          await home.link.unpair()
          return home.link.getSnapshot()
        },
      ],
    ]
    for (const [path, run] of paths) {
      for (const [kind, busy] of busyAnswers) {
        const snapshot = await run(busy)
        expect(snapshot.homeBusyUntil, `${path}, ${kind}`).toBe(30_000)
        expect(snapshot.busyHomes, `${path}, ${kind}`).toEqual({
          [HOME.base]: 30_000,
        })
      }
    }
  })

  it("starts home's busy from an Unpair's sign-out, and keeps none of it for the next home paired (#3127)", async () => {
    const OTHER = {
      base: "https://other.example/api/v1",
      host: "other.example",
    }
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t", id: "p1" }),
      answer: (call) =>
        call.url.endsWith("/auth/sign-out")
          ? { status: 429, body: "", retryAfter: "600" }
          : {
              status: 200,
              body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
            },
    })
    await home.link.load()
    await home.link.unpair()
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "unpaired" },
      homeBusyUntil: 600_000,
    })
    await drive(home, home.link.pair(OTHER, "K7QF2M9X"))
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "paired", base: OTHER.base },
      homeBusyUntil: null,
    })
  })

  it("keeps none of a busy a failed pairing heard for the home then paired (#3127)", async () => {
    const OTHER = {
      base: "https://other.example/api/v1",
      host: "other.example",
    }
    const home = setup({
      answer: (call) =>
        call.url.startsWith(OTHER.base)
          ? { status: 429, body: "", retryAfter: "600" }
          : {
              status: 200,
              body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
            },
    })
    await home.link.load()
    await home.link.pair(OTHER, "K7QF2M9X")
    expect(home.link.getSnapshot().homeBusyUntil).toBe(600_000)
    await drive(home, home.link.pair(HOME, "K7QF2M9X"))
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "paired", base: HOME.base },
      homeBusyUntil: null,
    })
  })

  it("puts a busy that comes back after an Unpair on the home that said it, never the home paired since (#3127)", async () => {
    const OTHER = {
      base: "https://other.example/api/v1",
      host: "other.example",
    }
    const late: Array<(answer: HomeAnswer) => void> = []
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t", id: "p1" }),
      answer: (call) => {
        if (call.url === `${HOME.base}/auth/session`) {
          return new Promise<HomeAnswer>((resolve) => {
            late.push(resolve)
          })
        }
        return {
          status: 200,
          body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
        }
      },
    })
    await home.link.load()
    const checked = home.link.check()
    // Gone before the Unpair: one still waiting its turn then never goes.
    await vi.waitFor(() => expect(late).toHaveLength(1))
    await drive(home, home.link.unpair())
    await drive(home, home.link.pair(OTHER, "K7QF2M9X"))
    late[0]?.({ status: 429, body: "", retryAfter: "600" })
    await checked
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "paired", base: OTHER.base },
      homeBusyUntil: null,
    })
    expect(Object.keys(home.link.getSnapshot().busyHomes)).toEqual([HOME.base])
  })

  it("keeps an unpaired Sync's busy for the home it read from: paired with it, the wait still holds, and a Sync elsewhere never waits on it (#3127)", async () => {
    const OTHER = {
      base: "https://other.example/api/v1",
      host: "other.example",
    }
    let busy = true
    const home = setup({
      answer: (call) => {
        if (call.url.endsWith("/auth/pairing/finish")) {
          return {
            status: 200,
            body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
          }
        }
        if (call.url.startsWith(HOME.base) && busy) {
          busy = false
          return { status: 429, body: "", retryAfter: "600" }
        }
        return { status: 200, body: "{}" }
      },
    })
    await home.link.load()
    const manifest = (base: string): Promise<unknown> =>
      home.link.sync(
        base,
        async (get) => (await get(`${base}/curriculum/manifest.json`)).status
      )
    expect(await manifest(HOME.base)).toEqual({ kind: "done", value: 429 })
    expect(home.link.getSnapshot().busyHomes).toEqual({
      [HOME.base]: 600_000,
    })
    // Another home said nothing: its Sync goes.
    const sent = home.sent.length
    expect(await drive(home, manifest(OTHER.base))).toEqual({
      kind: "done",
      value: 200,
    })
    expect(home.sent).toHaveLength(sent + 1)
    // Paired with the busy home, its wait holds for every lane.
    await drive(home, home.link.pair(HOME, "K7QF2M9X"))
    expect(home.link.getSnapshot()).toMatchObject({
      link: { kind: "paired", base: HOME.base },
      homeBusyUntil: 600_000,
    })
  })

  it("passes on a 503 that is one of home's caps (no Retry-After) or not its overload, and is not busy for it (HERD2)", async () => {
    const answers: Array<HomeAnswer> = [
      {
        status: 503,
        body: JSON.stringify({ error: { code: "service_overloaded" } }),
      },
      {
        status: 503,
        body: JSON.stringify({ error: { code: "feature_not_configured" } }),
        retryAfter: "5",
      },
      { status: 503, body: "Service Unavailable", retryAfter: "5" },
    ]
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      answer: () => answers.shift() ?? { status: 200, body: "{}" },
    })
    await home.link.load()
    const outcome = await home.link.keep(async (send) => [
      (await send("GET", "/aph")).status,
      (await send("GET", "/aph")).status,
      (await send("GET", "/aph")).status,
    ])
    expect(outcome).toEqual({ kind: "done", value: [503, 503, 503] })
    expect(home.sent).toHaveLength(3)
    expect(home.link.getSnapshot().homeBusyUntil).toBeNull()
  })

  it("ends home's busy once its time has passed, even when the timer is held back", async () => {
    let busy = true
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t" }),
      answer: () => {
        if (!busy) return { status: 200, body: "{}" }
        busy = false
        return { status: 429, body: "", retryAfter: "5" }
      },
    })
    await home.link.load()
    await home.link.keep((send) => send("GET", "/aph"))
    expect(home.link.getSnapshot().homeBusyUntil).toBe(5_000)
    home.pass(5_000, false)
    const outcome = await home.link.keep((send) => send("GET", "/aph"))
    expect(outcome).toEqual({
      kind: "done",
      value: { status: 200, body: "{}" },
    })
    expect(home.sent).toHaveLength(2)
    expect(home.link.getSnapshot().homeBusyUntil).toBeNull()
  })

  it("waits home's Retry-After, held between 1 s and 10 minutes, or a minute when it can't be read", () => {
    expect(homeBusyFor("30")).toBe(30_000)
    expect(homeBusyFor(" 2 ")).toBe(2_000)
    expect(homeBusyFor("0")).toBe(1_000)
    expect(homeBusyFor("86400")).toBe(600_000)
    for (const unread of [
      undefined,
      "",
      "soon",
      "-5",
      "1.5",
      "Wed, 21 Oct 2026 07:28:00 GMT",
    ]) {
      expect(homeBusyFor(unread), String(unread)).toBe(60_000)
    }
  })

  it("does one thing at a time", async () => {
    const home = setup()
    await home.link.load()
    let release: () => void = () => undefined
    const syncing = home.link.sync(
      HOME.base,
      () =>
        new Promise<string>((resolve) => {
          release = (): void => resolve("ok")
        })
    )
    await home.link.pair(HOME, "K7QF2M9X")
    expect(home.sent).toEqual([])
    release()
    await expect(syncing).resolves.toEqual({ kind: "done", value: "ok" })
  })
})

describe("a look at home's word on itself (#2843)", () => {
  it("asks home's own address, under any path the pairing has, without the credential or the person's activity", async () => {
    const home = setup({
      record: JSON.stringify({
        base: "https://home.example/under/api/v1",
        token: "t",
        id: "p1",
      }),
    })
    await home.link.load()
    const outcome = await home.link.look("/compat?needs=2")
    expect(outcome).toEqual({
      kind: "done",
      value: { status: 200, body: "{}" },
    })
    expect(home.sent).toEqual([
      { method: "GET", url: "https://home.example/under/compat?needs=2" },
    ])
    expect(home.link.getSnapshot().activity).toEqual({ kind: "idle" })
  })

  it("sends nothing once home asked to be left alone while it waited its turn (AD3)", async () => {
    let next: HomeAnswer = { status: 200, body: "{}" }
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t", id: "p1" }),
      answer: () => next,
    })
    await home.link.load()
    // Use up the pace's burst, so the next asks wait their turns.
    for (let i = 0; i < BURST; i += 1) {
      await home.link.keep((send) => send("GET", "/aph"))
    }
    next = { status: 429, body: "", retryAfter: "60" }
    const looked = home.link.look("/compat?needs=2")
    // The person's read goes first, and hears home's busy.
    const kept = home.link.keep((send) => send("GET", "/aph"))
    const settle = (): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, 0))
    await settle()
    home.pass(2_000)
    await kept
    await settle()
    // Home's 429 spent the burst and doubled the pace (HERD1): the look's
    // turn comes 4 s on.
    home.pass(4_000)
    expect(await looked).toEqual({
      kind: "done",
      value: { status: 429, body: "" },
    })
    expect(home.sent.filter((call) => call.url.includes("/compat"))).toEqual([])
  })

  it("asks nothing unpaired", async () => {
    const home = setup()
    await home.link.load()
    expect(await home.link.look("/compat?needs=2")).toEqual({
      kind: "refused",
      why: "unpaired",
    })
    expect(home.sent).toEqual([])
  })

  it("hears only the not-found home gives a route it lacks, never its error for a record it doesn't hold", async () => {
    const home = setup({
      record: JSON.stringify({ base: HOME.base, token: "t", id: "p1" }),
      answer: (call) =>
        call.url.endsWith("/gone")
          ? { status: 404, body: "not found" }
          : {
              status: 404,
              body: '{"error":{"code":"not_found","message":"not found"}}',
            },
    })
    await home.link.load()
    let heard = 0
    const stop = home.link.onMissing(() => {
      heard += 1
    })
    await home.link.keep((send) => send("GET", "/voice-notes/1/heard"))
    expect(heard).toBe(0)
    await home.link.keep((send) => send("GET", "/gone"))
    expect(heard).toBe(1)
    stop()
  })
})

describe("pairing with a name (SIGNIN2)", () => {
  const finish = (home: Home): unknown =>
    home.sent.find((call) => call.url.endsWith("/auth/pairing/finish"))?.body
  const answered = (): HomeAnswer => ({
    status: 200,
    body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
  })

  it("sends the name the owner typed beside the code", async () => {
    const home = setup({ answer: answered })
    await home.link.load()
    await home.link.pair(HOME, "K7QF2M9X", "Pixel at home")
    expect(finish(home)).toEqual({ code: "K7QF2M9X", label: "Pixel at home" })
  })
})
