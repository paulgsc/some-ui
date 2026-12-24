import { Suspense } from "react"
import type { JSX } from "react"
import { essayFit, essayScenes } from "@some-ui/video-render"
import type { Essay } from "@some-ui/video-render"

import { EssaySceneFrame } from "@/lib/web-surface"

import { useDrawnName } from "./drawn-name"
import {
  accepted,
  atTheLimit,
  byPoints,
  hf202,
  sample,
  withForks,
} from "./essays"

/**
 * Every question, best, beside and deep dive scene of the essay the page
 * names (`./drawn-name`, `./essays`), each in the stage's frame as the recorder draws it, with
 * what the model says of it (`data-model`, its card's content height in px)
 * and whether the model accepts the essay (`data-essay-fit`).
 */

function essayNamed(name: string | null): Essay | null {
  if (name === "sample") return sample()
  if (name === "by-points") return byPoints()
  if (name === "forks") return withForks()
  if (name === "hf-202") return hf202()
  const limit = /^limit-(\d+)$/.exec(name ?? "")
  return limit ? (atTheLimit()[Number(limit[1]) - 1] ?? null) : null
}

export const EssayStageFixture = (): JSX.Element => {
  const name = useDrawnName()
  const essay = essayNamed(name)
  if (essay === null)
    return <p data-essay-fit-limits={atTheLimit().length}>no such essay</p>
  const fit = essayFit(essay)
  return (
    <Suspense fallback={null}>
      <div
        key={name}
        data-drawn={name}
        data-essay-fit={accepted(essay) ? "accepted" : "refused"}
      >
        {fit.scenes.map((scene) => (
          <div key={scene.id} data-model={scene.h}>
            <EssaySceneFrame essay={essay} scene={scene.id} record />
          </div>
        ))}
        {/* Fork scenes (RR29) are outside EF1's model: drawn for the overflow check alone. */}
        {essayScenes(essay)
          .filter((scene) => scene.section === "fork")
          .map((scene) => (
            <div key={scene.id} data-fork>
              <EssaySceneFrame essay={essay} scene={scene.id} record />
            </div>
          ))}
      </div>
    </Suspense>
  )
}
