/**
 * The files the render command reads from a shell, read or refused
 * (`cli.ts`): a JSON file as a schema reads it, a folder of JSON files, and
 * the shapes `compare-hearings` and `pending` read.
 */

import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { z } from "zod"

import { problemsOf } from "./cut-list"
import { fail, readJson } from "./node"
import { FiledSchema } from "./pending"

/** The JSON files directly in `dir`, by name. */
export async function readJsonFolder(
  dir: string
): Promise<Map<string, unknown>> {
  const files = new Map<string, unknown>()
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".json")))
    files.set(name, await readJson(join(dir, name)))
  return files
}

/** A hearing's words: a list, or an object holding one as `words`. */
const WordsSchema = z.array(
  z.object({
    text: z.string(),
    startMs: z.number().nonnegative(),
    endMs: z.number().nonnegative(),
    p: z.number().min(0).max(1).optional(),
  })
)
export const HeardSchema = z.union([
  WordsSchema,
  z.object({ words: WordsSchema }).transform(({ words }) => words),
])

/** The issues already filed (`pending.ts`' `FiledSchema`). */
export const FiledListSchema = z.array(FiledSchema)

export async function readAs<T>(
  schema: z.ZodType<T>,
  file: string
): Promise<T> {
  const parsed = schema.safeParse(await readJson(file))
  if (!parsed.success)
    fail([`${file} can't be read:`, ...problemsOf(parsed.error, file)])
  return parsed.data
}
