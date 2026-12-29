/**
 * The elements whose text a browser never draws, whatever a reader does: code,
 * names for a screen reader, and what stands in for a picture, a frame or a
 * player. So no word in one is a word the page says. `desc` and `metadata` are
 * SVG's, and the annotations MathML's. An `<object>` isn't here, since its text
 * is drawn when its data can't be; nor is what a reader can open, a
 * `<dialog>` or a `<details>`; nor a drawing's loose text outside `<text>` or
 * in its `<defs>`, nor MathML's `mphantom`, which go undrawn by where they sit.
 */
export const UNDRAWN: ReadonlyArray<string> = [
  "annotation",
  "annotation-xml",
  "audio",
  "canvas",
  "datalist",
  "desc",
  "iframe",
  "metadata",
  "meter",
  "noembed",
  "noframes",
  "noscript",
  "progress",
  "rp",
  "script",
  "style",
  "template",
  "title",
  "video",
]
