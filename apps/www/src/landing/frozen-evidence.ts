import capture from "./investigations/page-filter-capture.json" with { type: "json" }

export const PAGE_FILTER_CAPTURE = capture
export const PAGE_FILTER_ROOT = "investigations/page-filter/"
export const PAGE_FILTER_CAPTURE_DIR = `${PAGE_FILTER_ROOT}${capture.id}/`

export const pageFilterFigureKey = (name: keyof typeof capture.files): string =>
  `${PAGE_FILTER_CAPTURE_DIR}${name}`

/** A matching extension pin would not prove the live site was in the same
 * state. A historical asset must be the exact reviewed bytes. */
export function frozenFigureMatches(
  key: string,
  byteLength: number,
  sha256: string
): boolean {
  if (!key.startsWith(PAGE_FILTER_CAPTURE_DIR)) return false
  const name = key.slice(PAGE_FILTER_CAPTURE_DIR.length)
  const expected = Object.entries(capture.files).find(
    ([file]) => file === name
  )?.[1]
  return (
    expected !== undefined &&
    expected.bytes === byteLength &&
    expected.sha256 === sha256
  )
}
