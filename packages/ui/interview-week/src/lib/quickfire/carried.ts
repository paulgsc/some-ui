/**
 * What the mailbox refuses a Quickfire file for carrying, whatever its shape
 * (`carriesRefusal` in `apps/mailbox/src/shape-checks.ts`, which this package
 * can't import; `__tests__/routine.test.ts` holds the two the same). Asked
 * before a put: a set refused after its key went in would leave its subject
 * with no cards all week.
 */
const DATA_URI = /\bdata:[\w.+-]+\/[\w.+-]+[;,]/i
const DRIVE_LINK = /drive\.google\.com|docs\.google\.com\/(uc|open|file)/i
const ENCODED_RUN = /[A-Za-z0-9+/=_-]{256,}/

/** Each rule as the mailbox's module writes it, for the test. */
export const CARRIED_RULES = { DATA_URI, DRIVE_LINK, ENCODED_RUN }

/** Why the mailbox would refuse `body` for what it carries, or null. */
export function carriedRefusal(body: unknown): string | null {
  // The bytes a put sends (`put` in `@some-ui/video-render`'s `mailbox.ts`).
  const text = `${JSON.stringify(body, null, 2)}\n`
  const flat = text.replace(/\\[nr]|[\r\n]/g, "").replaceAll("\\/", "/")
  if (DATA_URI.test(text)) return "it has a data: address, like data:image/png;"
  if (ENCODED_RUN.test(flat)) return "it has 256 letters in a row with no space"
  return DRIVE_LINK.test(text) ? "it links Google Drive" : null
}
