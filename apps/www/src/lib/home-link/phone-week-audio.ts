/**
 * The two weeks' let-go (`./week-audio`, IA1) over this phone's own desks:
 * what each week's lane runs once its sends are home.
 */
import type { HomeCall } from "@some-ui/core-utils"

import { interviewDesk, phoneInterviews } from "@/lib/interview-week"
import { rustWeekDesk } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { heldIds } from "./voice-held"
import type { WeekAudio } from "./week-audio"
import { letGoWeek, questionWaits } from "./week-audio"

/** The takes home didn't name in this launch, by the pairing it was asked under. */
const unnamed = new Map<string, Set<string>>()

function run(
  week: Pick<WeekAudio, "of" | "desk" | "waitsFor">,
  send: HomeCall,
  pairing: string
): Promise<void> {
  const passed = unnamed.get(pairing) ?? new Set<string>()
  unnamed.set(pairing, passed)
  return letGoWeek(
    {
      ...week,
      holds: heldIds(),
      storage: browserLocalStorage,
      passed,
    },
    send
  )
}

/** The interview week's (`./interview`). */
export const letGoInterviewWeek = (
  send: HomeCall,
  pairing: string
): Promise<void> =>
  run(
    {
      of: "interview",
      desk: interviewDesk,
      waitsFor: questionWaits(phoneInterviews().held(), Date.now()),
    },
    send,
    pairing
  )

/** Rust Rounds' week's (`./rust-kept`), whose takes home never lets go by itself. */
export const letGoRustWeek = (send: HomeCall, pairing: string): Promise<void> =>
  run(
    { of: "rust-round", desk: rustWeekDesk, waitsFor: () => null },
    send,
    pairing
  )
