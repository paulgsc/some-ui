/**
 * How much the quiz card (`./quiz`) holds, in characters (code in lines and
 * columns): policy, moved with the design. Plain values, which the packages
 * that write its cards read through `@some-ui/burn-ins/contract`, so what
 * they write is never too long to draw (QZ1).
 */
export const QUIZ_MOST = {
  kicker: 40,
  title: 140,
  choices: 6,
  choice: 80,
  note: 70,
  proof: 90,
  codeLines: 12,
  codeColumns: 40,
} as const
