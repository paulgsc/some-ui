/** Each issue of a file's schema as a line: where in it, or `what` for the file itself, then why. */
import type { z } from "zod"

export const issueLines = (error: z.ZodError, what: string): Array<string> =>
  error.issues.map(
    ({ path, message }) => `${path.join(".") || what}: ${message}`
  )
