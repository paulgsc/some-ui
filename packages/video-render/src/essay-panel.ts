/**
 * Whether a stranger would keep watching an essay (#4611, C3123).
 *
 * - **The opening** is read, unlabelled and in a shuffled order, among
 *   openings the owner has already judged. The judged ones are the ruler: a
 *   run that doesn't put every one they liked above every one they rejected
 *   measured nothing, and is void.
 * - **A stretch** is about 15 seconds from anywhere in the script, read alone:
 *   whoever lands on it should take something away. One that fails is a
 *   finding to answer: no whole script has been judged by strangers yet, so
 *   there is no ruler to refuse one by.
 *
 * `docs/conversation-essays.md`, "Would anyone keep watching", is the method
 * and its limits.
 */
import { z } from "zod"

/** What the viewers read and what passes. Policy, moved with the story (C771). */
export const ESSAY_PANEL_POLICY = {
  /**
   * The model the judged openings were told apart on in every run. A smaller
   * one wanted a rejected opening as much as a liked one in some.
   */
  model: "sonnet",
  /** Ten, since with five a run in ten let through an opening the owner had walked away from. */
  viewers: 10,
  /** How many of them make a finding. */
  most: 6,
  /** About half a minute of speech. */
  openingWords: 100,
  /** About ten seconds, which decide whether anyone stays: kept word for word once read. */
  firstWords: 25,
  stretches: 5,
  /** About 15 seconds of speech. */
  stretchWords: 45,
  /** How many judged openings of each kind make a ruler. */
  judgedLeast: 2,
} as const

const text = z.string().trim().min(1)

/** The openings the owner has judged, kept in Drive (`podcast/reference/openings.json`). */
export const JudgedOpeningsSchema = z.strictObject({
  schema: z.literal("podcast.openings/1"),
  openings: z
    .array(
      z.strictObject({
        name: text,
        liked: z.boolean(),
        /** The owner's verdict, in their words, and where they gave it. */
        verdict: text,
        words: text,
      })
    )
    .refine(
      (all) =>
        [true, false].every(
          (liked) =>
            all.filter((o) => o.liked === liked).length >=
            ESSAY_PANEL_POLICY.judgedLeast
        ),
      `it needs at least ${String(ESSAY_PANEL_POLICY.judgedLeast)} openings the owner liked, and as many they didn't`
    ),
})
export type JudgedOpening = z.infer<
  typeof JudgedOpeningsSchema
>["openings"][number]

/** What one viewer made of one opening, by its number in the order they read it. */
export const ViewedOpeningSchema = z.object({
  number: z.number().int(),
  stays: z.boolean(),
  /** The words they left at, where they left. */
  leftAt: z.string().nullable(),
  /** How much they want the next minute. */
  wants: z.number().min(0).max(10),
})
export type ViewedOpening = z.infer<typeof ViewedOpeningSchema>

/** What one viewer made of one stretch. */
export const ViewedStretchSchema = z.object({
  /** What they take away: null for nothing, however a viewer writes it. */
  takes: z
    .string()
    .nullable()
    .transform((said) =>
      said === null ||
      /^[^\p{L}\p{N}]*(?:null|none|nothing|n\/a)?[^\p{L}\p{N}]*$/iu.test(said)
        ? null
        : said
    ),
  stops: z.boolean(),
})
export type ViewedStretch = z.infer<typeof ViewedStretchSchema>

const count = z.number().int().nonnegative()
const wants = z.number().min(0).max(10)

export const EssayPanelSchema = z.strictObject({
  opening: z.strictObject({
    stayed: count,
    /** How much they want the next minute, their keenest left out. */
    wants,
    /** What that had to reach, from this run's judged openings. */
    bar: wants,
    leftAt: z.array(z.string()),
    judged: z.array(
      z.strictObject({ name: text, liked: z.boolean(), stayed: count, wants })
    ),
  }),
  stretches: z
    .array(z.strictObject({ words: text, nothing: count, stopped: count }))
    .min(1),
})
export type EssayPanel = z.infer<typeof EssayPanelSchema>

const split = (words: string): Array<string> => words.trim().split(/\s+/u)

/** What a viewer reads of an opening. */
export const openingOf = (words: string): string =>
  split(words).slice(0, ESSAY_PANEL_POLICY.openingWords).join(" ")

/** Each opening's view, in the openings' own order, where `order` is the one they were read in. */
export const inOwnOrder = (
  order: ReadonlyArray<number>,
  viewed: ReadonlyArray<ViewedOpening>
): Array<ViewedOpening | undefined> =>
  order.map((_, opening) => viewed.find((v) => order[v.number - 1] === opening))

/** Stretches of a script, one from a random place in each equal part of it. */
export function stretchesOf(
  words: string,
  random: () => number
): Array<string> {
  const { stretches, stretchWords } = ESSAY_PANEL_POLICY
  const all = split(words)
  const starts = Math.max(1, all.length - stretchWords + 1)
  const from = Array.from({ length: stretches }, (_, i) =>
    Math.floor(((i + random()) * starts) / stretches)
  )
  return [...new Set(from)].map((at) =>
    all.slice(at, at + stretchWords).join(" ")
  )
}

/** The keenest viewer is left out: one already sold on the subject hides a weak opening. */
const tally = (
  viewed: ReadonlyArray<ViewedOpening>
): { stayed: number; wants: number } => {
  const scores = viewed.map((v) => v.wants).sort((a, b) => a - b)
  const kept = scores.slice(0, -1)
  return {
    stayed: viewed.filter((v) => v.stays).length,
    wants: kept.reduce((sum, w) => sum + w, 0) / kept.length,
  }
}

/**
 * What the viewers made of the opening beside the judged ones. Its bar is
 * halfway between the least wanted opening the owner liked and the most
 * wanted one they rejected; null, a void run, where those two are out of order.
 */
export function openingVerdict(
  own: ReadonlyArray<ViewedOpening>,
  judged: ReadonlyArray<{
    readonly opening: JudgedOpening
    readonly viewed: ReadonlyArray<ViewedOpening>
  }>
): Omit<EssayPanel["opening"], "bar"> & { readonly bar: number | null } {
  const ruler = judged.map(({ opening: { name, liked }, viewed }) => ({
    name,
    liked,
    ...tally(viewed),
  }))
  const of = (liked: boolean): Array<number> =>
    ruler.filter((o) => o.liked === liked).map((o) => o.wants)
  const least = Math.min(...of(true))
  const most = Math.max(...of(false))
  return {
    ...tally(own),
    bar: least <= most ? null : (least + most) / 2,
    leftAt: own.flatMap((v) =>
      v.stays || v.leftAt === null ? [] : [v.leftAt]
    ),
    judged: ruler,
  }
}

export const stretchVerdict = (
  words: string,
  viewed: ReadonlyArray<ViewedStretch>
): EssayPanel["stretches"][number] => ({
  words,
  nothing: viewed.filter((v) => v.takes === null).length,
  stopped: viewed.filter((v) => v.stops).length,
})

/** Why the opening can't be voiced, or null where it clears its bar. */
export const openingProblem = ({
  opening: { stayed, wants: wanted, bar, leftAt },
}: EssayPanel): string | null =>
  wanted >= bar
    ? null
    : `strangers want the opening's next minute ${wanted.toFixed(2)} of 10, under the ${bar.toFixed(2)} that openings the owner has judged set; ${String(stayed)} of ${String(ESSAY_PANEL_POLICY.viewers)} stayed${leftAt.length === 0 ? "" : `, and the others left at ${leftAt.map((w) => `"${w}"`).join(", ")}`}. Change it and review it again`

/** What is wrong with each stretch that fails a stranger who lands on it. */
export const stretchProblems = ({ stretches }: EssayPanel): Array<string> =>
  stretches.flatMap(({ words, nothing, stopped }) =>
    nothing < ESSAY_PANEL_POLICY.most && stopped > 0
      ? []
      : [
          `${nothing >= ESSAY_PANEL_POLICY.most ? `${String(nothing)} of ${String(ESSAY_PANEL_POLICY.viewers)} take nothing from it` : "nobody would stop for it"}: "${words}"`,
        ]
  )
