/**
 * Home lists every name this phone can send of how it is running
 * (paulgsc/server#1777); one it doesn't list, it leaves out of the report and
 * only counts. `phone-names.snapshot.json` is what the server's
 * `dump-phone-names` prints, and the server's `check_client_fixtures.py` fails
 * a copy holding a name home doesn't list. So a new name is home's first, then
 * this copy's and the phone's.
 *
 * Each table names every member of its type, so a name added to the type and
 * not here fails the typecheck. Home also lists four kinds no phone sends:
 * conversations, feedVideos, ideaLists and routineOpened.
 */
import { describe, expect, it } from "vitest"

import type {
  PhoneRunning,
  RunningKind,
  RunningPermission,
} from "@/lib/phone-running/model"

import home from "./phone-names.snapshot.json"

const KINDS: Readonly<Record<RunningKind, true>> = {
  aph: true,
  appEvents: true,
  clock: true,
  episodeNotes: true,
  hunches: true,
  ideas: true,
  interviewWeekSends: true,
  jobs: true,
  korean: true,
  leetype: true,
  practiceSessions: true,
  prompts: true,
  quickfirePicks: true,
  reflections: true,
  roundLog: true,
  rustPastes: true,
  rustRounds: true,
  rustWeekSends: true,
  sessionNotes: true,
  shelf: true,
  studioFriction: true,
  studioSittings: true,
  studioVideos: true,
  studyNotes: true,
  workSpans: true,
  "voiceNotes:reflection": true,
  "voiceNotes:jobs": true,
  "voiceNotes:jobs-answer": true,
  "voiceNotes:scene": true,
  "voiceNotes:game": true,
  "voiceNotes:studio": true,
  "voiceNotes:soundbite": true,
  "voiceNotes:lens": true,
  "voiceNotes:leetype": true,
  "voiceNotes:rust-round": true,
  "voiceNotes:interview": true,
  "voiceNotes:hunch": true,
  "voiceNotes:quickfire": true,
  "voiceNotes:day": true,
}

const NOT_KEPT: Readonly<
  Record<PhoneRunning["room"]["notKept"][number], true>
> = {
  choice: true,
  drama: true,
  dramaReview: true,
  gameBite: true,
  homeAddress: true,
  opened: true,
  readAloud: true,
  shared: true,
  stopEnd: true,
  stopLapsed: true,
  stopLeft: true,
  stopReason: true,
  take: true,
  typingSpeed: true,
  usage: true,
  welcome: true,
}

const OFF: Readonly<Record<RunningPermission, true>> = {
  microphone: true,
  nearby: true,
  notifications: true,
  usage: true,
}

const FAILURES: Readonly<Record<keyof PhoneRunning["failures"], true>> = {
  rejected: true,
  unavailable: true,
  unknown: true,
  unreachable: true,
}

describe.each([
  { list: "kinds", sent: KINDS, listed: home.kinds },
  { list: "notKept", sent: NOT_KEPT, listed: home.notKept },
  { list: "off", sent: OFF, listed: home.off },
  { list: "failures", sent: FAILURES, listed: home.failures },
])("the names home lists as $list", ({ sent, listed }) => {
  it.each(Object.keys(sent))("hold %s", (name) => {
    expect(listed).toContain(name)
  })
})
