/**
 * What Jobs' Today and its scout form say is said in the person's terms, and
 * none of it names the machinery. Every word in the table is sampled here, so
 * a new one cannot skip the check.
 */
import { formatDay } from "@some-ui/core-utils"
import { NEXT_STEP_KINDS } from "@some-ui/job-desk"
import { describe, expect, it } from "vitest"

import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import type { Course } from "@/lib/jobs/course"
import { waitsOnYou } from "@/lib/jobs/course"
import type { NoticeState } from "@/lib/jobs/notice"
import { NO_NOTICE, NOTICE_KINDS } from "@/lib/jobs/notice"
import { PIVOTS } from "@/lib/jobs/record-view"
import type { Standing } from "@/lib/jobs/standing"
import * as words from "@/lib/jobs/words"

const DAY = "2026-10-18"

const OFF = NO_NOTICE
const on = (filed: string | null, unoffered = false): NoticeState => ({
  token: "t",
  kinds: {
    run: { wanted: true, filed, unoffered },
    reply: { wanted: true, filed, unoffered },
  },
})
const IDLE = { asking: null, why: null }

const COURSES: ReadonlyArray<Course> = [
  { kind: "applying" },
  { kind: "unsent", result: "gave-up" },
  { kind: "unsent", result: "closed" },
  { kind: "waiting", since: DAY, reached: null, next: [], owed: null },
  {
    kind: "waiting",
    since: DAY,
    reached: "screen",
    next: [],
    owed: { id: "o-screen", event: "screen" },
  },
  {
    kind: "waiting",
    since: DAY,
    reached: "reply",
    next: [],
    owed: { id: "o-reply", event: "reply" },
  },
  {
    kind: "waiting",
    since: DAY,
    reached: "interview",
    next: [],
    owed: { id: "o-interview", event: "interview" },
  },
  { kind: "waiting", since: DAY, reached: "viewed", next: [], owed: null },
  {
    kind: "ended",
    since: DAY,
    by: "offer",
    on: DAY,
    reached: "offer",
    next: [],
    owed: { id: "o-offer", event: "offer" },
  },
  {
    kind: "ended",
    since: DAY,
    by: "rejected",
    on: DAY,
    reached: null,
    next: [],
    owed: null,
  },
]

const SAID: Readonly<Record<keyof typeof words, ReadonlyArray<string>>> = {
  NOTICE_WORDS: Object.values(words.NOTICE_WORDS).flatMap((kind) =>
    Object.values(kind)
  ),
  NOTICE_ASKED: Object.values(words.NOTICE_ASKED),
  noticeSaid: NOTICE_KINDS.flatMap((kind) => [
    words.noticeSaid(kind, OFF, IDLE),
    words.noticeSaid(kind, on("t"), IDLE),
    words.noticeSaid(kind, on(null), IDLE),
    words.noticeSaid(kind, on(null, true), IDLE),
    words.noticeSaid(
      kind,
      {
        token: "t",
        kinds: {
          ...NO_NOTICE.kinds,
          [kind]: { wanted: false, filed: null, unoffered: true },
        },
      },
      IDLE
    ),
    words.noticeSaid(kind, OFF, { asking: kind, why: null }),
    words.noticeSaid(kind, OFF, {
      asking: null,
      why: { kinds: [kind], reason: "not-allowed" },
    }),
    words.noticeSaid(kind, OFF, {
      asking: null,
      why: { kinds: [kind], reason: "failed" },
    }),
  ]),
  boardNoticeBadge: (["indeed", "linkedin"] as const).map(
    words.boardNoticeBadge
  ),
  boardNoticeSays: (["indeed", "linkedin"] as const).map(words.boardNoticeSays),
  notToday: [words.notToday(DAY)],
  newerHeld: [words.newerHeld(DAY)],
  openFromDrive: [words.openFromDrive],
  PULL_CHECKS: [words.PULL_CHECKS],
  FILE_NAMES: Object.values(words.FILE_NAMES),
  doneToday: [1, 4].map(words.doneToday),
  pickedForYou: [words.pickedForYou],
  fitWord: [0.9, 0.6, 0.3].map(words.fitWord),
  readyHeading: [words.readyHeading],
  resumeInHand: [words.resumeInHand("backend")],
  resumeToBuild: [words.resumeToBuild("backend")],
  coverLetterDrafted: [words.coverLetterDrafted],
  answersDrafted: [1, 3].map(words.answersDrafted),
  detailsToPaste: [1, 4].map(words.detailsToPaste),
  openIt: [words.openIt],
  seeAll: [true, false].map(words.seeAll),
  howPicked: [words.howPicked],
  pickedFrom: [
    words.pickedFrom(DAY, DAY, 42, 5, 14),
    words.pickedFrom(DAY, "2026-10-19", 7, 0, 7),
  ],
  holdsPlace: [words.holdsPlace],
  openOfTrack: [
    words.openOfTrack("software", 2, 3),
    words.openOfTrack("adjacent", 1, 2),
  ],
  stillOpen: [words.stillOpen(["2 of 3 software roles"])],
  leftOut: [words.leftOut(true, 14), words.leftOut(false, 14)],
  trackHeading: Object.values(words.trackHeading),
  pickState: (
    [
      { kind: "open", step: 0 },
      { kind: "open", step: 3 },
      { kind: "passed" },
      { kind: "archived" },
      { kind: "done", result: "submitted" },
      { kind: "done", result: "gave-up" },
      { kind: "lapsed", on: DAY },
    ] satisfies ReadonlyArray<Standing>
  ).map((progress) => words.pickState(progress)),
  breaksRules: [words.breaksRules(1, "a pick has no link to apply")],
  heldOver: [words.heldOver(1, false), words.heldOver(3, true)],
  lapsedEarlier: [1, 3].map(words.lapsedEarlier),
  lapsedOn: [words.lapsedOn(DAY)],
  lapsedBeforeHeard: [1, 2].map(words.lapsedBeforeHeard),
  lapsedList: [words.lapsedList(true, 4), words.lapsedList(false, 4)],
  wouldHavePicked: [words.wouldHavePicked],
  saidWouldHavePicked: [words.saidWouldHavePicked],
  whyItFits: [words.whyItFits],
  keepWhy: [words.keepWhy],
  readIt: [words.readIt],
  sendIt: [words.sendIt],
  notForMe: [words.notForMe],
  steps: [...words.steps],
  whatTheyWant: [words.whatTheyWant],
  whereIFit: [words.whereIFit],
  dontClaim: [words.dontClaim],
  onToDecide: [words.onToDecide],
  passLabels: Object.values(words.passLabels),
  passedIt: [words.passedIt],
  sendAfterAll: [words.sendAfterAll],
  archivedIt: [words.archivedIt],
  decideHint: [words.decideHint],
  sayWhyNot: [words.sayWhyNot],
  whyNot: [words.whyNot],
  inAFewWords: [words.inAFewWords],
  sayWhyAloud: [words.sayWhyAloud],
  notForMeWithWhy: [words.notForMeWithWhy],
  endingLabels: Object.values(words.endingLabels),
  howDidItEnd: [words.howDidItEnd],
  addHowItWent: [words.addHowItWent],
  howItWentHint: [words.howItWentHint],
  howLong: [words.howLong],
  minutesRange: [words.minutesRange(600)],
  frictionHeading: [words.frictionHeading],
  frictionScale: [words.frictionScale],
  whatGotInTheWay: [words.whatGotInTheWay],
  frictionLabels: Object.values(words.frictionLabels),
  whatHappened: [words.whatHappened],
  sayItAloud: [words.sayItAloud],
  voiceGoesHome: [words.voiceGoesHome],
  pickVoiceGoesHome: [words.pickVoiceGoesHome],
  endedAs: (["submitted", "gave-up", "closed"] as const).map(words.endedAs),
  outcomeLabels: Object.values(words.outcomeLabels),
  outcomeOn: [words.outcomeOn("rejected", DAY)],
  recordedOutcomes: [words.recordedOutcomes],
  takeBackAsk: [words.takeBackAsk(words.outcomeOn("rejected", DAY))],
  takeBackWhy: [words.takeBackWhy],
  takeBack: [words.takeBack],
  boardLabels: Object.values(words.boardLabels),
  applicationLine: [
    words.applicationLine({
      via: "mail",
      key: "mail/mail-1",
      day: DAY,
      fingerprint: "acme|analyst|remote",
      company: "Acme",
      title: "Analyst",
      location: "Remote",
      board: "indeed",
      outcomes: [],
    }),
  ],
  inboxWaitsWhy: [words.inboxWaitsWhy],
  inboxWaitSays: [
    ...(["reply", "screen", "interview", "offer"] as const).map((e) =>
      words.inboxWaitSays("Acme", e, DAY, null)
    ),
    ...NEXT_STEP_KINDS.map((k) =>
      words.inboxWaitSays("Acme", "screen", DAY, k)
    ),
  ],
  recordLacking: [
    words.recordLacking(1, true) ?? "",
    words.recordLacking(1, false) ?? "",
  ],
  didMyPart: [words.didMyPart],
  didMyPartAsk: [words.didMyPartAsk("Acme")],
  didMyPartWhy: [words.didMyPartWhy],
  waitsOnYouHeading: [words.waitsOnYouHeading],
  waitsOnYouFirst: [
    words.waitsOnYouFirst(1, 0),
    words.waitsOnYouFirst(0, 2),
    words.waitsOnYouFirst(1, 1),
  ],
  onToNewPicks: [true, false].map(words.onToNewPicks),
  waitsOnYouNow: [
    words.waitsOnYouNow(1, 0),
    words.waitsOnYouNow(0, 1),
    words.waitsOnYouNow(2, 1),
  ],
  showWaiting: [1, 2].map(words.showWaiting),
  courseBadge: COURSES.map(words.courseBadge),
  courseSays: [
    ...COURSES.flatMap((c) => words.courseSays(c) ?? []),
    ...NEXT_STEP_KINDS.flatMap((k) =>
      COURSES.flatMap((c) => words.courseSays(c, k) ?? [])
    ),
  ],
  heardSince: [true, false].map(words.heardSince),
  standLabels: Object.values(words.standLabels),
  allStands: [words.allStands],
  outlookSwitch: [true, false].map(words.outlookSwitch),
  standFilter: [words.standFilter],
  sortHeading: [words.sortHeading],
  sortLabels: Object.values(words.sortLabels),
  pivotHeading: [words.pivotHeading],
  pivotLabels: Object.values(words.pivotLabels),
  pivotKey: PIVOTS.flatMap((p) => [
    words.pivotKey(p, null),
    words.pivotKey(p, p === "month" ? "2026-10" : DAY),
  ]),
  pivotSays: [
    words.pivotSays("Oct 26", {
      waiting: 1,
      heard: 0,
      offer: 0,
      rejected: 0,
      silent: 2,
      applying: 0,
      unsent: 0,
    }),
  ],
  whatHappenedSince: [words.whatHappenedSince],
  showAs: [true, false].map(words.showAs),
  findApplication: [words.findApplication],
  noneMatch: [words.noneMatch],
  nothingAhead: [words.nothingAhead],
  cantOpenLink: [words.cantOpenLink],
  postingTextLabel: [true, false].map(words.postingTextLabel),
  postingTextHint: [words.postingTextHint],
  postedWords: [words.postedWords(DAY), words.postedWords(null)],
  SCOUT_FIELD_WORDS: Object.values(words.SCOUT_FIELD_WORDS),
}

describe("Jobs' words", () => {
  it("say plainly when the next step of an application is mine", () => {
    expect(COURSES.map((c) => [waitsOnYou(c), words.courseSays(c)])).toEqual([
      [null, null],
      [null, "Never sent, so nothing to wait for."],
      [null, "Never sent, so nothing to wait for."],
      [null, `Sent ${formatDay(DAY)}. Waiting to hear.`],
      ["screen", `Sent ${formatDay(DAY)}. A next step waits on you.`],
      [
        "reply",
        `Sent ${formatDay(DAY)}. They wrote back, and the next step is yours.`,
      ],
      ["interview", `Sent ${formatDay(DAY)}. An interview waits on you.`],
      [null, `Sent ${formatDay(DAY)}. Waiting to hear.`],
      ["offer", `Sent ${formatDay(DAY)}. An offer waits on your answer.`],
      [null, "Nothing more to wait for."],
    ])
  })

  it("name one kind of step and never two (JOBMAIL-ACT)", () => {
    const screen = COURSES.find((c) => waitsOnYou(c) === "screen")
    if (screen === undefined) throw new Error("a course that waits on a screen")
    expect(words.courseSays(screen, "phone-screen")).toBe(
      `Sent ${formatDay(DAY)}. A phone screen waits on you.`
    )
    expect(words.inboxWaitSays("Acme", "screen", DAY, "assessment")).toBe(
      `Acme asked you to take an assessment, ${formatDay(DAY)}`
    )
    const said = Object.values(SAID).flat()
    expect(
      said.filter(
        (text) => / or an? /.test(text) && /screen|assessment/.test(text)
      )
    ).toEqual([])
  })

  it("never name the machinery", () => {
    const said = Object.values(SAID).flat()
    expect(said.filter((text) => MACHINERY.test(text))).toEqual([])
  })

  it("say when a posting went up, and that one is undated", () => {
    expect(SAID.postedWords).toEqual(["Posted Oct 18", "Undated"])
  })

  it("say a fit in words, from a strong fit down to a stretch", () => {
    expect(SAID.fitWord).toEqual(["Strong fit", "Good fit", "A stretch"])
  })
})
