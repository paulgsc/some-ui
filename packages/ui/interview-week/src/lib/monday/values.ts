/**
 * What the model writes for the interview week (IW4, #2935) and each real
 * step's session (#3844), and nothing else: the company and role (the
 * week's invented, a step's from its deck), each question's prompt,
 * guidelines and ready answer (IW8), and each card's script. Ids, families, sources, situations,
 * dates and targets are the bundle's (`bundle.ts`), so the model decides
 * nothing about the week's shape (LEVERS, #2162). Every object is strict.
 */
import { ReadySchema, RESEARCH_MAX, TextSchema } from "@interview-week/lib/week"
import { z } from "zod"

export const VALUES_SCHEMA = "some-ui.interview-monday-values/3"

const QuestionsValues = z.array(
  z.strictObject({
    id: z.string(),
    prompt: TextSchema,
    guidelines: z.array(TextSchema),
    ready: ReadySchema,
  })
)
const CardsValues = z.array(
  z.strictObject({ id: z.string(), script: TextSchema })
)

const WeekValuesSchema = z.strictObject({
  company: z.strictObject({ name: TextSchema, about: TextSchema }),
  role: z.strictObject({ title: TextSchema, about: TextSchema }),
  questions: QuestionsValues,
  cards: CardsValues,
})
export type WeekValues = z.infer<typeof WeekValuesSchema>

/**
 * A real step's session's words (#3844): the company is the deck's, so only
 * what it does; the role's title only when the deck names none; and each
 * public page read about how the company interviews.
 */
const StepValuesSchema = z.strictObject({
  outcomeId: z.string(),
  company: z.strictObject({ about: TextSchema }),
  role: z.strictObject({ title: TextSchema.optional(), about: TextSchema }),
  research: z
    .array(
      z.strictObject({
        url: z.url({ protocol: /^https$/ }).max(2048),
        title: TextSchema,
      })
    )
    .max(RESEARCH_MAX),
  questions: QuestionsValues,
  cards: CardsValues,
})
export type StepValues = z.infer<typeof StepValuesSchema>

export const ValuesSchema = z.strictObject({
  schema: z.literal(VALUES_SCHEMA),
  /** Next week's words; null when the bundle's `next` is null. */
  week: WeekValuesSchema.nullable(),
  /** One for each of the bundle's `steps`, by its `outcomeId`. */
  steps: z.array(StepValuesSchema),
})
export type Values = z.infer<typeof ValuesSchema>
