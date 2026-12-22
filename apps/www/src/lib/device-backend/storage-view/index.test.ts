/** What the app offers once a save is refused, until it is settled. */
import { beforeEach, expect, it, vi } from "vitest"

const phone = vi.hoisted(
  (): { refuse: (spare: string) => void; fails: boolean } => ({
    refuse: () => undefined,
    fails: false,
  })
)

vi.mock("@/lib/device-backend/boot", () => ({
  deviceBackend: (): Promise<unknown> =>
    phone.fails
      ? Promise.reject(new Error("no database"))
      : Promise.resolve({ context: { db: null, now: () => 0 } }),
}))
vi.mock("@/lib/device-backend/storage", () => ({
  storageUse: (): Promise<unknown> => Promise.resolve({ quotaBytes: 4 }),
  onSaveRefused: (listener: (spare: string) => void): void => {
    phone.refuse = listener
  },
}))
vi.mock("@/lib/device-backend/handlers/sessions", () => ({
  oldestRemovable: (
    _db: unknown,
    _now: number,
    spare: string
  ): Promise<unknown> => Promise.resolve({ id: `oldest but ${spare}` }),
}))

const { deviceStorage } = await import("@/lib/device-backend/storage-view")

beforeEach(() => {
  phone.fails = false
  deviceStorage.settle()
})

it("offers the session that makes room, and tells its readers, until settled", async () => {
  const told = vi.fn()
  const stop = deviceStorage.subscribe(told)
  phone.refuse("the one being saved")
  await vi.waitFor(() =>
    expect(deviceStorage.getSnapshot()).toEqual({
      removable: { id: "oldest but the one being saved" },
    })
  )
  deviceStorage.settle()
  expect(deviceStorage.getSnapshot()).toBeNull()
  expect(told).toHaveBeenCalledTimes(2)
  stop()
})

it("still says the phone is full when no session can be found to offer", async () => {
  phone.fails = true
  phone.refuse("the one being saved")
  await vi.waitFor(() =>
    expect(deviceStorage.getSnapshot()).toEqual({ removable: null })
  )
})

it("measures the room when asked, and rejects when it can't be read", async () => {
  await expect(deviceStorage.measure()).resolves.toEqual({ quotaBytes: 4 })
  phone.fails = true
  await expect(deviceStorage.measure()).rejects.toThrow("no database")
})
