/** When a form was last used, over a phone that can't always keep it (#2443). */
import { inMemoryStorage } from "@some-ui/core-utils"
import { expect, it, vi } from "vitest"

import { FORM_USE_KEY, formUse } from "@/lib/jobs/form-use"

const day = (n: number) => (): Date => new Date(Date.UTC(2026, 9, n, 19))
const used = (form: ReturnType<typeof formUse>): Array<string> => [
  ...form.inUse(),
]

it("forgets a form three days after its last use, here and on the phone", () => {
  const storage = inMemoryStorage()
  const now = vi.fn(day(1))
  const forms = formUse(storage, now, () => [])
  forms.used("a")
  now.mockImplementation(day(3))
  forms.used("b")
  expect(used(forms)).toEqual(expect.arrayContaining(["a", "b"]))
  now.mockImplementation(day(4))
  expect(used(forms)).toEqual(expect.not.arrayContaining(["a"]))
  forms.used("c")
  const kept: unknown = JSON.parse(storage.getItem(FORM_USE_KEY) ?? "null")
  expect(Object.keys(kept ?? {})).toEqual(["b", "c"])
})

it("holds a form for as long as any of its places on the screen is open", () => {
  const now = vi.fn(day(1))
  const forms = formUse(inMemoryStorage(), now, () => [])
  const [one, two] = [forms.open("a"), forms.open("a")]
  now.mockImplementation(day(9))
  one()
  now.mockImplementation(day(20))
  one()
  expect(used(forms)).toEqual(["a"])
  two()
  now.mockImplementation(day(23))
  expect(used(forms)).toEqual([])
})

it("leaves no older time standing for one the phone couldn't keep, and reads one it can't as none", () => {
  const storage = inMemoryStorage()
  formUse(storage, day(1), () => []).used("a")
  const full = {
    ...storage,
    getItem: storage.getItem,
    removeItem: storage.removeItem,
    setItem: (): void => {
      throw new Error("full")
    },
  }
  const forms = formUse(full, day(5), () => ["a"])
  forms.used("a")
  expect(used(forms)).toEqual(["a"])
  // The app closed, its draft still there: taken as typed when it opens.
  expect(used(formUse(storage, day(6), () => ["a"]))).toEqual(["a"])

  storage.setItem(FORM_USE_KEY, '{"b":"no day","c":7')
  expect(used(formUse(storage, day(6), () => ["b"]))).toEqual(["b"])
})

it("counts a form on the screen as used each day the app is, and keeps an abandoned draft's last day", () => {
  const storage = inMemoryStorage()
  const now = vi.fn(day(1))
  const forms = formUse(storage, now, () => ["typed"])
  forms.open("a")
  now.mockImplementation(day(9))
  forms.seen()
  // The app ended with it open: it was last used on the 9th, not the 1st.
  now.mockImplementation(day(10))
  const next = formUse(storage, now, () => ["typed"])
  expect(used(next)).toEqual(["a"])
  next.used("b")
  expect(used(formUse(storage, now, () => ["typed"]))).toEqual(["a", "b"])
})

it("ignores a day noted by a clock that was ahead, here or on the phone, and notes the day it is", () => {
  const storage = inMemoryStorage()
  const now = vi.fn(day(400))
  const forms = formUse(storage, now, () => ["typed"])
  forms.used("a")
  now.mockImplementation(day(1))
  expect(used(forms)).toEqual([])
  forms.used("b")
  // Its draft is there, so it counts as typed when the app next opens.
  const next = formUse(storage, now, () => ["typed"])
  expect(used(next).sort()).toEqual(["b", "typed"])
  now.mockImplementation(day(4))
  expect(used(next)).toEqual([])
})
