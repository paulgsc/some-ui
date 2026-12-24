import { Suspense } from "react"
import type { JSX } from "react"
import { interviewEssayFit } from "@some-ui/video-render"

import { InterviewEssaySceneFrame } from "@/lib/web-surface"

import { useDrawnName } from "./drawn-name"
import { accepted, atTheLimit, interviewEssayNamed } from "./interview-essays"

/**
 * Every scene of the interview essay the page names (`./drawn-name`,
 * `./interview-essays`)
 * that its model sets (EF2), each in the stage's frame as the recorder
 * draws it, with what the model says of it (`data-model`, its card's
 * content height in px) and whether the model accepts the essay
 * (`data-essay-fit`).
 */
export const InterviewEssayStageFixture = (): JSX.Element => {
  const name = useDrawnName()
  const essay = interviewEssayNamed(name)
  if (essay === null)
    return <p data-essay-fit-limits={atTheLimit().length}>no such essay</p>
  const fit = interviewEssayFit(essay)
  return (
    <Suspense fallback={null}>
      <div
        key={name}
        data-drawn={name}
        data-essay-fit={accepted(essay) ? "accepted" : "refused"}
      >
        {fit.scenes.map((scene) => (
          <div key={scene.id} data-model={scene.h}>
            <InterviewEssaySceneFrame essay={essay} scene={scene.id} record />
          </div>
        ))}
      </div>
    </Suspense>
  )
}
