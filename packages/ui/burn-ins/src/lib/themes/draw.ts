/** A length, to a tenth of a px. */
export const f = (n: number): string => n.toFixed(1)
/** The same numbers for the same seed, so every frame of a theme agrees. */
export const rng = (s: number) => {
  let a = s
  return (): number => {
    a = (a * 1664525 + 1013904223) >>> 0
    return a / 4294967296
  }
}
export const heart = (
  x: number,
  y: number,
  s: number,
  c: string,
  o = 1
): string =>
  `<path transform="translate(${f(x)} ${f(y)}) scale(${s})" d="M0 9C-14 -1 -9 -12 0 -5C9 -12 14 -1 0 9z" fill="${c}" opacity="${o}"/>`
export const star = (
  x: number,
  y: number,
  s: number,
  c: string,
  o = 1
): string =>
  `<path transform="translate(${f(x)} ${f(y)}) scale(${s.toFixed(2)})" d="M0 -10Q1.5 -1.5 10 0Q1.5 1.5 0 10Q-1.5 1.5 -10 0Q-1.5 -1.5 0 -10z" fill="${c}" opacity="${o.toFixed(2)}"/>`

/** The `i`th of a few, going round. */
export const pick = <T>(few: readonly [T, ...ReadonlyArray<T>], i: number): T =>
  few[i % few.length] ?? few[0]
