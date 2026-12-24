/**
 * The recordings home deleted for good whose copy on this phone hasn't gone
 * yet (DLO1, #4286): noted in this device's storage before `./voice-let-go`
 * tries, and forgotten once it has.
 */
import {
  localStorageOrNull,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"

import type { VoiceOf } from "@/lib/voice-home/model"
import { VOICE_OFS } from "@/lib/voice-home/model"

const KEY = "some-ui:deleted-let-go"

type Owed = { readonly of: VoiceOf; readonly id: string }

const OFS: ReadonlySet<unknown> = new Set(VOICE_OFS)

const owedList = onJson(
  salvageList(
    (value: unknown): value is Owed =>
      typeof value === "object" &&
      value !== null &&
      typeof Reflect.get(value, "id") === "string" &&
      OFS.has(Reflect.get(value, "of"))
  )
)

const read = (): ReadonlyArray<Owed> =>
  openKept(localStorageOrNull(), KEY, owedList, []).value

const write = (next: ReadonlyArray<Owed>): void => {
  writeKept(localStorageOrNull(), KEY, next, owedList)
}

const isAmong =
  (of: VoiceOf, ids: ReadonlyArray<string>) =>
  (owed: Owed): boolean =>
    owed.of === of && ids.includes(owed.id)

/** Notes that this phone's copies of these are to go. */
export function oweDeleted(of: VoiceOf, ids: ReadonlyArray<string>): void {
  const was = read()
  const more = ids.filter((id) => !was.some(isAmong(of, [id])))
  if (more.length > 0) write([...was, ...more.map((id) => ({ of, id }))])
}

/** They have gone. */
export function forgetDeleted(of: VoiceOf, ids: ReadonlyArray<string>): void {
  const was = read()
  const left = was.filter((owed) => !isAmong(of, ids)(owed))
  if (left.length < was.length) write(left)
}

/** Those still to go, of each kind that has any. */
export function deletedOwed(): ReadonlyMap<VoiceOf, ReadonlyArray<string>> {
  const owed = new Map<VoiceOf, ReadonlyArray<string>>()
  for (const { of, id } of read()) owed.set(of, [...(owed.get(of) ?? []), id])
  return owed
}
