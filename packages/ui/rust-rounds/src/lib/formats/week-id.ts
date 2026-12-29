/**
 * A week's id and its number, apart from the week's schema (`./week`) so a
 * light reader (Practice Home's card, Studio's essay names) loads no schema.
 */

/** A week's id: its ISO year and week, like `2026-w46`. One week per id, never reused. */
export const WEEK_ID = /^\d{4}-w(?:0[1-9]|[1-4]\d|5[0-3])$/

/** A week's number, as the owner knows it: `2026-w46` is week 46. */
export { weekNumber } from "@some-ui/core-utils"

/**
 * The first week set in the owner's own code (RR32, #4054): its tickets
 * read real code (C2541), it names no company (C2543), and it opens on the
 * opening's second version (C2544). Each waits for this week so no week
 * reaches a phone that would refuse it, and each week says what is true of
 * it. Policy (C771), moved with the story.
 */
export const REAL_CODE_FROM = "2026-w53"

/**
 * The first week whose academies may hold a tour or a what-if (RR38,
 * #4060), so no week reaches a home that refuses an academy item with no
 * starter, or a phone that can't read one, before both are out: home's
 * week reader takes them once paulgsc/server's half of RR38 lands. Policy
 * (C771), moved with the story (C2612).
 */
export const ACADEMY_ON_CODE_FROM = "2027-w02"

/**
 * The first week whose tickets point at readings (RR39, #4153): a phone
 * from before them refuses a week that holds one, so no week does until an
 * APK that reads them is out. Policy (C771), moved with the story (C2751).
 */
export const READINGS_FROM = "2027-w02"

/**
 * The first week with a TypeScript ticket (RR41, #4475), and from it every
 * week has one: a phone from before them refuses a week that holds one, and
 * home would give its program to rustc, so no week does until an APK that
 * reads them and home's half are both out: before Monday 2027-01-04, whose
 * run writes this week, or it moves to 2027-w02. Policy (C771), moved with
 * the story (C3036).
 */
export const TYPESCRIPT_FROM = "2027-w01"
