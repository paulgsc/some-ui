// The essay's cast frames, from the brand cast (packages/some-styles) as it stands:
// - tin-{bare,presenter}-{0..3}.svg: Tin Bird bare and in the presenter costume, at four beak openings;
// - tin-sparrow-analyst-{0..3}.svg: Tin Sparrow in the analyst costume (tie, clipboard), the same four;
// - mochi-<prop>.svg: Mochi holding each prop host-role.ts has (the football among them), for an essay
//   whose essay.json "cast" names one; the stage swaps it in for VOICE-LAB's bare Mochi.
// Usage: node cast.mjs <repo> <out-dir>
const [repo, out] = process.argv.slice(2)
const { createJiti } = await import(
  `${repo}/packages/some-styles/node_modules/jiti/lib/jiti.mjs`
)
const j = createJiti(import.meta.url)
const cast = await j.import(`${repo}/packages/some-styles/src/brand/cast.ts`)
const role = await j.import(
  `${repo}/packages/some-styles/src/brand/host-role.ts`
)
const fs = await import("fs")
const svgOf = (nodes, size = 160) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cast.CAST_VIEW_BOX}" width="${size}" height="${size}">${cast.nodesText(nodes, { ground: "none", glow: false })}</svg>`
// Each speaker's beak: its lower half drops and the mouth behind it opens, about the mouth's centre.
const MOUTH = { "tin-owlet": [48, 51.3], "tin-sparrow": [48.5, 54.6] }
const beak = (who, svg, open) =>
  svg
    .replace(
      'data-part="beak-low"',
      `data-part="beak-low" transform="translate(0 ${(5 * open).toFixed(2)})"`
    )
    .replace(
      'data-part="mouth"',
      `data-part="mouth" transform="translate(${MOUTH[who][0]} ${MOUTH[who][1]}) scale(${(1 + 0.9 * open).toFixed(3)} ${(1 + 3.8 * open).toFixed(3)}) translate(${-MOUTH[who][0]} ${-MOUTH[who][1]})"`
    )
const speaker = (who, r) => {
  const bare = cast.castNodes(who, (name) => `${who}-${name}`)
  return r === null
    ? bare
    : role.dressed(who, bare, role.roleLookOf(who, r), null)
}
for (const [name, who, r] of [
  ["tin-bare", "tin-owlet", null],
  ["tin-presenter", "tin-owlet", "presenter"],
  ["tin-sparrow-analyst", "tin-sparrow", "analyst"],
]) {
  const s = svgOf(speaker(who, r))
  if (!s.includes('data-part="beak-low"') || !s.includes('data-part="mouth"'))
    throw new Error(`no beak in ${name}`)
  for (const k of [0, 1, 2, 3])
    fs.writeFileSync(`${out}/${name}-${k}.svg`, beak(who, s, k / 3))
}
// Mochi with a prop and no costume, in its own colours, the same size as VOICE-LAB's mochi.svg.
for (const prop of role.PROPS) {
  const nodes = role.dressed(
    "mochi",
    cast.castNodes("mochi", (name) => `mochi-${name}`),
    { theme: "honey", costume: [], prop },
    null
  )
  fs.writeFileSync(`${out}/mochi-${prop}.svg`, svgOf(nodes))
}
process.stdout.write("ok\n")
