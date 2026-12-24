/**
 * The version home last said it runs, this page load (`./serves-now` hears
 * it): what `./sent` reads a refusal under, since one another version of
 * home made is worth offering again (RFA1). Null before home has said.
 */
let heard: string | null = null

export const homeVersion = (): string | null => heard

export function homeIs(version: string): void {
  heard = version
}
