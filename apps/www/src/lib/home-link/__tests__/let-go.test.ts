/**
 * Letting go of a pairing or a sign out (C2456, WT1): each ordering of the
 * let go against home's answer and the phone's keeping or forgetting of its
 * key. A let go never leaves a half-done write looking done or undone: a
 * pairing let go ends in what the phone holds, read back once its keeping
 * began, and a session home makes for a let-go pairing is signed out; a
 * sign out let go still forgets the key, and says home may not have heard.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { CredentialPort, HomeLink } from "@/lib/home-link/contract"
import { createHomeLink } from "@/lib/home-link/runtime"

const HOME = { base: "https://home.example/api/v1", host: "home.example" }
const FINISH = `${HOME.base}/auth/pairing/finish`
const SIGN_OUT = `${HOME.base}/auth/sign-out`
const TOKEN_ANSWER: HomeAnswer = {
  status: 200,
  body: JSON.stringify({ token: "phone-token", expiresAt: 1 }),
}

type Held<T> = {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
  readonly reject: (error: unknown) => void
}

function held<T>(): Held<T> {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

type Ports = {
  /** Answers a request; a held one waits for the test. */
  answer?: (call: HomeRequest) => Promise<HomeAnswer>
  write?: CredentialPort["write"]
  read?: CredentialPort["read"]
  clear?: CredentialPort["clear"]
  record?: string | null
}

type Phone = {
  link: HomeLink
  sent: Array<HomeRequest>
  record: () => string | null
}

function phone(ports: Ports = {}): Phone {
  let record = ports.record ?? null
  const sent: Array<HomeRequest> = []
  const clock = fakeClock()
  const link = createHomeLink({
    credential: {
      read:
        ports.read ??
        ((): Promise<{ record: string | null; lost: boolean }> =>
          Promise.resolve({ record, lost: false })),
      write:
        ports.write ??
        ((next): Promise<void> => {
          record = next
          return Promise.resolve()
        }),
      clear:
        ports.clear ??
        ((): Promise<void> => {
          record = null
          return Promise.resolve()
        }),
    },
    request: (call): Promise<HomeAnswer> => {
      sent.push(call)
      return ports.answer?.(call) ?? Promise.resolve(TOKEN_ANSWER)
    },
    onHidden: (): (() => void) => () => undefined,
    now: clock.now,
    after: clock.after,
  })
  return { link, sent, record: (): string | null => record }
}

/** Lets every settled promise's callbacks run. */
const settled = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

const urls = (sent: ReadonlyArray<HomeRequest>): Array<string> =>
  sent.map((call) => call.url)

const failureOf = (link: HomeLink): string | null =>
  link.getSnapshot().pairFailure?.failure ?? null

describe("letting go of a pairing", () => {
  it("let go before anything is sent: nothing reaches home and nothing is kept", async () => {
    const it = phone()
    await it.link.load()
    const controller = new AbortController()
    controller.abort()
    await it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    expect(it.sent).toEqual([])
    expect(it.record()).toBeNull()
    expect(it.link.getSnapshot().activity.kind).toBe("idle")
    expect(it.link.getSnapshot().link.kind).toBe("unpaired")
    expect(failureOf(it.link)).toBe("stopped")
  })

  it("let go while home hasn't answered: stops at once, and a session home makes late is signed out, never kept", async () => {
    const finish = held<HomeAnswer>()
    const it = phone({
      answer: (call) =>
        call.url === FINISH
          ? finish.promise
          : Promise.resolve({ status: 200, body: "{}" }),
    })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    expect(urls(it.sent)).toEqual([FINISH])
    controller.abort()
    await pairing
    // Ended before home answered.
    expect(it.link.getSnapshot().activity.kind).toBe("idle")
    expect(failureOf(it.link)).toBe("stopped")
    finish.resolve(TOKEN_ANSWER)
    await settled()
    expect(it.record()).toBeNull()
    expect(it.link.getSnapshot().link.kind).toBe("unpaired")
    expect(it.sent.at(-1)).toMatchObject({
      url: SIGN_OUT,
      token: "phone-token",
    })
  })

  it("let go while home hasn't answered, and home refuses late: nothing more is sent", async () => {
    const finish = held<HomeAnswer>()
    const it = phone({ answer: () => finish.promise })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    await pairing
    finish.resolve({ status: 400, body: JSON.stringify({ code: "bad_code" }) })
    await settled()
    expect(urls(it.sent)).toEqual([FINISH])
    expect(failureOf(it.link)).toBe("stopped")
  })

  it("let go while home's answer fails late: the failure never replaces the stop", async () => {
    const finish = held<HomeAnswer>()
    const it = phone({ answer: () => finish.promise })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    await pairing
    finish.reject(new Error("no answer"))
    await settled()
    expect(failureOf(it.link)).toBe("stopped")
    expect(urls(it.sent)).toEqual([FINISH])
  })

  it("let go while the phone keeps it, and it was kept: says it is checking, then paired, and signs nothing out", async () => {
    const write = held<undefined>()
    let record: string | null = null
    const it = phone({
      write: (next): Promise<void> => {
        record = next
        return write.promise
      },
      read: () => Promise.resolve({ record, lost: false }),
    })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    expect(it.link.getSnapshot().activity).toMatchObject({
      kind: "pairing",
      lettingGo: true,
    })
    write.resolve(undefined)
    await pairing
    expect(it.link.getSnapshot().link.kind).toBe("paired")
    expect(it.link.getSnapshot().activity.kind).toBe("idle")
    expect(failureOf(it.link)).toBeNull()
    expect(urls(it.sent)).toEqual([FINISH])
  })

  it("let go while the phone keeps it, and the keeping failed: not paired, and home's session is signed out", async () => {
    const write = held<undefined>()
    const it = phone({ write: () => write.promise })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    write.reject(new Error("keystore"))
    await pairing
    expect(it.link.getSnapshot().link.kind).toBe("unpaired")
    expect(failureOf(it.link)).toBe("stopped")
    expect(it.sent.at(-1)).toMatchObject({
      url: SIGN_OUT,
      token: "phone-token",
    })
  })

  it("let go while the phone keeps it, and it wasn't kept: ends stopped without waiting on home to hear the sign out", async () => {
    const write = held<undefined>()
    const signOut = held<HomeAnswer>()
    const it = phone({
      write: () => write.promise,
      answer: (call) =>
        call.url === SIGN_OUT ? signOut.promise : Promise.resolve(TOKEN_ANSWER),
    })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    write.reject(new Error("keystore"))
    // Home hasn't answered the sign out, and the pairing has ended.
    await pairing
    expect(it.link.getSnapshot().activity.kind).toBe("idle")
    expect(failureOf(it.link)).toBe("stopped")
    expect(it.sent.at(-1)).toMatchObject({
      url: SIGN_OUT,
      token: "phone-token",
    })
    signOut.resolve({ status: 204, body: "" })
  })

  it("the phone couldn't keep it: ends at once, not waiting on home to hear the sign out (Codex on #4042)", async () => {
    const signOut = held<HomeAnswer>()
    const it = phone({
      write: () => Promise.reject(new Error("keystore")),
      answer: (call) =>
        call.url === SIGN_OUT ? signOut.promise : Promise.resolve(TOKEN_ANSWER),
    })
    await it.link.load()
    await it.link.pair(
      HOME,
      "K7QF2M9X",
      undefined,
      new AbortController().signal
    )
    expect(it.link.getSnapshot().activity.kind).toBe("idle")
    expect(failureOf(it.link)).toBe("not-kept")
    expect(it.sent.at(-1)).toMatchObject({
      url: SIGN_OUT,
      token: "phone-token",
    })
    signOut.resolve({ status: 204, body: "" })
  })

  it("a second pairing while a let go's read-back is under way is refused, and the first ends as the phone holds", async () => {
    const write = held<undefined>()
    let record: string | null = null
    const it = phone({
      write: (next): Promise<void> => {
        record = next
        return write.promise
      },
      read: () => Promise.resolve({ record, lost: false }),
    })
    await it.link.load()
    const controller = new AbortController()
    const first = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    await it.link.pair(HOME, "AAAA2222")
    expect(urls(it.sent)).toEqual([FINISH])
    write.resolve(undefined)
    await first
    expect(it.link.getSnapshot().link.kind).toBe("paired")
    // Kept with the first pairing's token; the second sent nothing.
    expect(urls(it.sent)).toEqual([FINISH])
  })

  it("let go while the phone keeps it, the keeping reported a failure but the phone holds it: paired, as the phone holds", async () => {
    const write = held<undefined>()
    let record: string | null = null
    const it = phone({
      write: (next): Promise<void> => {
        record = next
        return write.promise
      },
      read: () => Promise.resolve({ record, lost: false }),
    })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    // A deadline passed, but the Keystore kept it after all.
    write.reject(new Error("deadline"))
    await pairing
    expect(it.link.getSnapshot().link.kind).toBe("paired")
    expect(urls(it.sent)).toEqual([FINISH])
  })

  it("let go while the phone keeps it, and the read-back fails: the keeping's own outcome stands", async () => {
    const write = held<undefined>()
    let reads = 0
    const it = phone({
      write: () => write.promise,
      read: (): Promise<{ record: string | null; lost: boolean }> => {
        reads += 1
        // The first read is the load's; the read-back fails.
        return reads === 1
          ? Promise.resolve({ record: null, lost: false })
          : Promise.reject(new Error("keystore busy"))
      },
    })
    await it.link.load()
    const controller = new AbortController()
    const pairing = it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    await settled()
    controller.abort()
    write.resolve(undefined)
    await pairing
    expect(reads).toBe(2)
    expect(it.link.getSnapshot().link.kind).toBe("paired")
  })

  it("let go after the pairing ended: changes nothing", async () => {
    const it = phone()
    await it.link.load()
    const controller = new AbortController()
    await it.link.pair(HOME, "K7QF2M9X", undefined, controller.signal)
    controller.abort()
    await settled()
    expect(it.link.getSnapshot().link.kind).toBe("paired")
    expect(it.record()).not.toBeNull()
    expect(urls(it.sent)).toEqual([FINISH])
  })
})

describe("letting go of a sign out", () => {
  const PAIRED = JSON.stringify({
    base: HOME.base,
    token: "t",
    id: "p1",
    pairedAt: 1,
  })

  it("let go while home hasn't answered: the phone forgets its key anyway, and says home didn't answer", async () => {
    const signOut = held<HomeAnswer>()
    const it = phone({ record: PAIRED, answer: () => signOut.promise })
    await it.link.load()
    const controller = new AbortController()
    const out = it.link.unpair(controller.signal)
    await settled()
    expect(urls(it.sent)).toEqual([SIGN_OUT])
    controller.abort()
    await out
    expect(it.record()).toBeNull()
    expect(it.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unpaired-offline",
    })
    signOut.resolve({ status: 204, body: "" })
    await settled()
    expect(it.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unpaired-offline",
    })
  })

  it("let go before the key is read: nothing is sent under it, and it is forgotten", async () => {
    const read = held<{ record: string | null; lost: boolean }>()
    let reads = 0
    let record: string | null = PAIRED
    const it = phone({
      read: (): Promise<{ record: string | null; lost: boolean }> => {
        reads += 1
        return reads === 1
          ? Promise.resolve({ record, lost: false })
          : read.promise
      },
      clear: (): Promise<void> => {
        record = null
        return Promise.resolve()
      },
    })
    await it.link.load()
    const controller = new AbortController()
    const out = it.link.unpair(controller.signal)
    await settled()
    controller.abort()
    await out
    expect(record).toBeNull()
    // The read lands after: it sends nothing under a key now forgotten.
    read.resolve({ record: PAIRED, lost: false })
    await settled()
    expect(it.sent).toEqual([])
    expect(it.link.getSnapshot().link.kind).toBe("unpaired")
  })

  it("let go while the phone forgets its key: the forgetting ends it, and home's answer stands", async () => {
    const clear = held<undefined>()
    const it = phone({ record: PAIRED, clear: () => clear.promise })
    await it.link.load()
    const controller = new AbortController()
    const out = it.link.unpair(controller.signal)
    await settled()
    expect(urls(it.sent)).toEqual([SIGN_OUT])
    controller.abort()
    clear.resolve(undefined)
    await out
    expect(it.link.getSnapshot().link).toEqual({
      kind: "unpaired",
      note: "unpaired",
    })
  })
})
