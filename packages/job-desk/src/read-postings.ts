import { assertNever } from "@some-ui/core-utils"

import type { PostingRef, Reading } from "./boards"
import {
  ashby,
  ashbyJob,
  greenhouse,
  hackerNews,
  isHiringThread,
  jsonUrl,
  lever,
  postingRef,
  storyOf,
  storyUrl,
  unreadable,
} from "./boards"

/** One HTTPS GET, its body whole. It rejects when nothing answered. */
export type Get = (url: string) => Promise<{ status: number; body: string }>

export type LinkReading = { link: string } & Reading

/** How many postings are read at once. */
const AT_ONCE = 6

/** Each address fetched once, however many postings share it: an Ashby board, a thread. */
function once(get: Get): Get {
  const got = new Map<string, ReturnType<Get>>()
  return (url) => {
    const held = got.get(url) ?? get(url)
    got.set(url, held)
    return held
  }
}

/** A failed or unexpected answer, thrown so one posting's trouble is its own reading. */
class NoAnswer extends Error {}

async function ok(get: Get, url: string): Promise<string> {
  const { status, body } = await get(url)
  if (status !== 200) {
    throw new NoAnswer(`${new URL(url).hostname} answered ${status}`)
  }
  return body
}

function parsed(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    throw new NoAnswer("its source's answer isn't JSON")
  }
}

async function read(ref: PostingRef, get: Get): Promise<Reading> {
  const url = jsonUrl(ref)
  switch (ref.source) {
    case "greenhouse": {
      if ((await get(url)).status === 404) return { kind: "closed" }
      return greenhouse(parsed(await ok(get, url)), ref)
    }
    case "lever": {
      if ((await get(url)).status === 404) return { kind: "closed" }
      const job = parsed(await ok(get, url))
      return lever(
        job,
        await ok(get, `https://jobs.lever.co/${ref.company}/${ref.id}`)
      )
    }
    case "ashby": {
      // A board that isn't there says nothing of the posting, so only a
      // board without it closes it.
      const job = ashbyJob(parsed(await ok(get, url)), ref.id)
      if (job === undefined) return unreadable("its board isn't one")
      if (job === null) return { kind: "closed" }
      return ashby(
        job,
        await ok(get, `https://jobs.ashbyhq.com/${ref.org}/${ref.id}`)
      )
    }
    case "hackerNews": {
      const item = parsed(await ok(get, url))
      const story = storyOf(item)
      if (
        story === null ||
        !isHiringThread(parsed(await ok(get, storyUrl(story))))
      ) {
        return unreadable(`it isn't a post of its own in "Who is hiring?"`)
      }
      return hackerNews(item)
    }
    default: {
      return assertNever(ref)
    }
  }
}

async function readLink(link: string, get: Get): Promise<LinkReading> {
  const ref = postingRef(link)
  if (ref === null) {
    return { link, ...unreadable("no posting on a source the run reads") }
  }
  try {
    return { link, ...(await read(ref, get)) }
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    return { link, ...unreadable(why) }
  }
}

/** Every link's posting, in the links' order (ROUTINE.md §3). One that can't be read never stops the rest. */
export async function readPostings(
  links: ReadonlyArray<string>,
  get: Get
): Promise<ReadonlyArray<LinkReading>> {
  const shared = once(get)
  const readings: Array<LinkReading> = []
  for (let i = 0; i < links.length; i += AT_ONCE) {
    const batch = links.slice(i, i + AT_ONCE)
    readings.push(
      ...(await Promise.all(batch.map((link) => readLink(link, shared))))
    )
  }
  return readings
}
