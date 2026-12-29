import { z } from "zod"

/**
 * The stretch of a program a compiler points at: 1-based, columns counted in
 * characters (code points), the end column exclusive. The phone's code card
 * takes the same shape.
 */
export const SpanSchema = z.strictObject({
  lineStart: z.int().positive(),
  columnStart: z.int().positive(),
  lineEnd: z.int().positive(),
  columnEnd: z.int().positive(),
})
