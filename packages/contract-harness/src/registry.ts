/**
 * @module registry
 *
 * Every contract the harness knows about, in one list.
 *
 * Contracts are enumerated explicitly rather than discovered by globbing the
 * directory. Globbing would mean a contract file that fails to load simply
 * vanishes from the run, and the report would show a smaller, entirely green
 * suite — the worst possible failure mode for a tool whose only job is to tell
 * you when something is missing.
 */

import { contracts as activityContracts } from "../contracts/activities.contract"
import { contracts as adminSettingContracts } from "../contracts/admin-settings.contract"
import { contracts as aphContracts } from "../contracts/aph.contract"
import { contracts as appEventContracts } from "../contracts/app-events.contract"
import { contracts as authContracts } from "../contracts/auth.contract"
import { contracts as cardsEssayContracts } from "../contracts/cards-essays.contract"
import { contracts as clipContracts } from "../contracts/clips.contract"
import { contracts as clockContracts } from "../contracts/clock.contract"
import { contracts as compatContracts } from "../contracts/compat.contract"
import { contracts as conversationContracts } from "../contracts/conversations.contract"
import { contracts as curriculumOperatorContracts } from "../contracts/curriculum-operator.contract"
import { contracts as curriculumContracts } from "../contracts/curriculum.contract"
import { contracts as episodeNoteContracts } from "../contracts/episode-notes.contract"
import { contracts as feedVideoContracts } from "../contracts/feed-videos.contract"
import { contracts as gameWeekLiveContracts } from "../contracts/game-week-live.contract"
import { contracts as gameContracts } from "../contracts/games.contract"
import { contracts as healthContracts } from "../contracts/health.contract"
import { contracts as ideaContracts } from "../contracts/ideas.contract"
import { contracts as interviewWeekContracts } from "../contracts/interview-weeks.contract"
import { contracts as jobsContracts } from "../contracts/jobs.contract"
import { contracts as koreanContracts } from "../contracts/korean.contract"
import { contracts as leetypeFileContracts } from "../contracts/leetype-files.contract"
import { contracts as leetypeLogContracts } from "../contracts/leetype-log.contract"
import { contracts as phraseContracts } from "../contracts/phrases.contract"
import { contracts as previewContracts } from "../contracts/previews.contract"
import { contracts as renderContracts } from "../contracts/renders.contract"
import { contracts as routineContracts } from "../contracts/routine.contract"
import { contracts as rustKeptContracts } from "../contracts/rust-kept.contract"
import { contracts as rustRoundContracts } from "../contracts/rust-rounds.contract"
import { contracts as rustWorkSpanContracts } from "../contracts/rust-work-spans.contract"
import { contracts as sessionContracts } from "../contracts/sessions.contract"
import { contracts as shelfContracts } from "../contracts/shelf.contract"
import { contracts as studioVideoContracts } from "../contracts/studio-videos.contract"
import { contracts as subjectContracts } from "../contracts/subjects.contract"
import { contracts as tabContracts } from "../contracts/tabs.contract"
import { contracts as voiceContracts } from "../contracts/voice.contract"
import type { Contract } from "./contract"

export const allContracts: ReadonlyArray<Contract> = [
  ...activityContracts,
  ...adminSettingContracts,
  ...appEventContracts,
  ...aphContracts,
  ...authContracts,
  ...cardsEssayContracts,
  ...clipContracts,
  ...clockContracts,
  ...compatContracts,
  ...conversationContracts,
  ...curriculumContracts,
  ...curriculumOperatorContracts,
  ...episodeNoteContracts,
  ...feedVideoContracts,
  ...gameContracts,
  ...gameWeekLiveContracts,
  ...healthContracts,
  ...ideaContracts,
  ...interviewWeekContracts,
  ...jobsContracts,
  ...koreanContracts,
  ...leetypeFileContracts,
  ...leetypeLogContracts,
  ...phraseContracts,
  ...previewContracts,
  ...renderContracts,
  ...routineContracts,
  ...rustKeptContracts,
  ...rustWorkSpanContracts,
  ...rustRoundContracts,
  ...sessionContracts,
  ...shelfContracts,
  ...studioVideoContracts,
  ...subjectContracts,
  ...tabContracts,
  ...voiceContracts,
]

/** Fails loudly on duplicate ids — two contracts sharing one id would make the
 * report ambiguous and `--only` non-deterministic. */
export function assertUniqueIds(contracts: ReadonlyArray<Contract>): void {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const contract of contracts) {
    if (seen.has(contract.id)) duplicates.add(contract.id)
    seen.add(contract.id)
  }
  if (duplicates.size > 0) {
    throw new Error(`duplicate contract id(s): ${[...duplicates].join(", ")}`)
  }
}

/** Selects by exact contract id or by module name. */
export function selectContracts(
  contracts: ReadonlyArray<Contract>,
  selector: string | undefined
): ReadonlyArray<Contract> {
  if (selector === undefined || selector === "") return contracts
  const wanted = new Set(selector.split(",").map((part) => part.trim()))
  return contracts.filter(
    (contract) => wanted.has(contract.id) || wanted.has(contract.module)
  )
}
