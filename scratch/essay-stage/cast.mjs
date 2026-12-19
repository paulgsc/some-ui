// Tin Bird bare and in the presenter costume, each at four beak openings (host-tin-owlet's own
// beak-low and mouth transforms). Usage: node cast2.mjs <repo> <out-dir>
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
const id = (name) => `tin-owlet-${name}`
const bare = cast.castNodes("tin-owlet", id)
const dressedNodes = role.dressed(
  "tin-owlet",
  bare,
  role.roleLookOf("tin-owlet", "presenter"),
  null
)
const svgOf = (nodes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cast.CAST_VIEW_BOX}" width="160" height="160">${cast.nodesText(nodes, { ground: "none", glow: false })}</svg>`
const beak = (svg, open) =>
  svg
    .replace(
      'data-part="beak-low"',
      `data-part="beak-low" transform="translate(0 ${(5 * open).toFixed(2)})"`
    )
    .replace(
      'data-part="mouth"',
      `data-part="mouth" transform="translate(48 51.3) scale(${(1 + 0.9 * open).toFixed(3)} ${(1 + 3.8 * open).toFixed(3)}) translate(-48 -51.3)"`
    )
for (const [name, nodes] of [
  ["bare", bare],
  ["presenter", dressedNodes],
]) {
  const s = svgOf(nodes)
  if (!s.includes('data-part="beak-low"') || !s.includes('data-part="mouth"'))
    throw new Error(`no beak in ${name}`)
  for (const k of [0, 1, 2, 3])
    fs.writeFileSync(`${out}/tin-${name}-${k}.svg`, beak(s, k / 3))
}
process.stdout.write("ok\n")
