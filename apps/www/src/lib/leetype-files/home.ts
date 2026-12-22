/**
 * The paired home's LeetType session files as the picker asks for them
 * (`@some-ui/leetype`'s `HomeSessionFiles`, #1916), over the link's one
 * request per tap (`lib/home-link/leetype-files`), each asked again only
 * while the link is busy with another send. Phone-only (`build.paths.ts`).
 */
import type { HomeFileRead, HomeSessionFiles } from "@some-ui/leetype"
import { z } from "zod"

import { homeLink } from "@/lib/home-link"
import { askHome, readHome } from "@/lib/home-link/home-read"
import { askSessionFile, askSessionFiles } from "@/lib/home-link/leetype-files"
import { BUSY } from "@/lib/home-link/while-busy"

/** `GET /leetype/session-files`, as paulgsc/server's `SessionFiles`. */
const ListSchema = z.object({
  files: z.array(
    z.object({
      name: z.string().min(1),
      title: z.string().min(1),
      oneLine: z.string().min(1),
      keptAt: z.iso.datetime({ offset: true }),
    })
  ),
})

const listAll: HomeSessionFiles["list"] = async (wanted) => {
  const read = await readHome(askSessionFiles, ListSchema, wanted)
  return read.kind === "read" ? { kind: "read", value: read.value.files } : read
}

/** The phone is paired as it was when `key`'s list was read. */
function stillPaired(key: string): boolean {
  const { link } = homeLink().getSnapshot()
  return link.kind === "paired" && link.id === key
}

async function readOne(
  key: string,
  name: string,
  wanted: () => boolean
): Promise<HomeFileRead> {
  // A file asked for under one pairing never comes from another home.
  if (!stillPaired(key)) return { kind: "unpaired" }
  const asked = await askHome(
    () => askSessionFile(name),
    () => wanted() && stillPaired(key)
  )
  if (asked.kind !== "answered") return asked
  const { status, body } = asked.answer
  // Here a 404 is the file's: the list that named it came from this home.
  if (status === 404) return { kind: "gone" }
  if (BUSY.has(status)) return { kind: "busy" }
  // The session home sent, as text; the phone's native request may have laid
  // it out again (`device-backend/native-http`).
  return status === 200 ? { kind: "read", value: body } : { kind: "unreadable" }
}

/** Home's session files under the pairing named `key`. */
export const homeSessionFiles = (key: string): HomeSessionFiles => ({
  key,
  list: listAll,
  read: (name, wanted) => readOne(key, name, wanted),
})
