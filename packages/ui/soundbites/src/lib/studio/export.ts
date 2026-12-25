/**
 * A Studio project as files for Claude: `project.json` (the project file,
 * from which any session resumes), `takes.json` (the scenes in order, each
 * with its chosen take's file, the shape the Build Journal's splicer reads),
 * and the audio of every take on the phone or on home, each named as the cut list
 * names it (`takeFile`).
 */
import { sha256Hex } from "@some-ui/core-utils"
import type { Missing } from "@some-ui/voice-capture"
import { gathered } from "@some-ui/voice-capture"
import { audioFromHome, homeHasNone } from "@soundbites/lib/home-held"
import { projectFile } from "@soundbites/lib/project/file"
import type { Project, ProjectTake } from "@soundbites/lib/project/model"
import { canHear, latest } from "@soundbites/lib/project/model"
import { chosenTake, scriptOf, takeFile } from "@soundbites/lib/project/script"
import type { ProjectStore } from "@soundbites/lib/project/store"

type StudioFile = {
  readonly name: string
  readonly data: string | Blob
}

/** `takes.json`'s text: the latest revision's scenes, in order. */
function takesManifest(
  project: Project,
  exportedAt: string,
  timeZone: string,
  hashes: ReadonlyMap<string, string>
): string {
  const { primer, scenes } = scriptOf(project)
  return JSON.stringify(
    {
      kind: "build-journal-takes",
      version: 1,
      about:
        "Voice takes for one Build Journal video, recorded on the phone in Studio. Cuts play in this order; each chosen take's audio is the file named in `take.file` (sent with this share, or with an earlier one), and a cut with `take: null` was not recorded. `take.sha256` is the SHA-256 of the file sent with this share (null when this share doesn't carry it: it went with an earlier one, or its audio couldn't be had this time), and `take.homeNote` the voice note home keeps it as. project.json holds every revision, note, take and sitting.",
      title: latest(project).cutList.title,
      project: project.id,
      rev: latest(project).rev,
      exportedAt,
      timeZone,
      budgetMs: primer?.budgetMs ?? null,
      voice: latest(project).cutList.voice,
      cuts: scenes.map(({ shot, cut }) => {
        const take = chosenTake(project, shot.id)
        return {
          id: shot.id,
          artifact: cut?.artifact ?? null,
          prompt: cut?.prompt ?? null,
          point: cut?.point ?? null,
          line: cut?.line ?? null,
          keep: cut?.keep ?? [],
          voice: cut?.voice ?? null,
          targetMs: shot.durationMs,
          take:
            take === null
              ? null
              : {
                  file: takeFile(take),
                  recordedAt: take.recordedAt,
                  durationMs: take.durationMs,
                  mimeType: take.mimeType,
                  sha256: hashes.get(take.id) ?? null,
                  homeNote: take.id,
                },
        }
      }),
    },
    null,
    2
  )
}

/**
 * The project as files, and the takes they carry (for "they arrived"). A
 * take whose audio has left for home is read from there (`fromHome`, LG1); one
 * neither gives is listed, not sent.
 */
export async function studioFiles(
  store: Pick<ProjectStore, "audio">,
  project: Project,
  exportedAt: string,
  timeZone: string,
  fromHome: (id: string) => Promise<Blob | null> = audioFromHome
): Promise<{
  files: Array<StudioFile>
  sent: Array<string>
  /** What neither the phone nor home gave (SHL1): said on the screen. */
  missing: Missing
}> {
  const home = gathered(fromHome, homeHasNone)
  const audio: Array<{ take: ProjectTake; blob: Blob | null }> = []
  // One at a time: home answers one ask of this phone's at once.
  for (const take of project.takes.filter(canHear)) {
    const blob = await home.audio(take.id, store.audio(project.id, take.id))
    audio.push({ take, blob })
  }
  const sending = audio.filter(
    (each): each is { take: ProjectTake; blob: Blob } => each.blob !== null
  )
  const hashes = new Map(
    await Promise.all(
      sending.map(
        async ({ take, blob }) =>
          [take.id, await sha256Hex(await blob.arrayBuffer())] as const
      )
    )
  )
  return {
    files: [
      { name: "project.json", data: projectFile(project) },
      {
        name: "takes.json",
        data: takesManifest(project, exportedAt, timeZone, hashes),
      },
      ...sending.map((each) => ({
        name: takeFile(each.take),
        data: each.blob,
      })),
    ],
    sent: sending.map((each) => each.take.id),
    missing: home.missing(),
  }
}
