import { assertNever } from "@some-ui/core-utils"
import { z } from "zod"

import {
  applicationFileName,
  applicationFindings,
  JobApplicationSchema,
} from "./application"
import { askIdFindings } from "./ask-id"
import { bookingFileName, bookingFindings, JobBookingSchema } from "./booking"
import { goingOnFileName, goingOnFindings, JobGoingOnSchema } from "./going-on"
import { JobOutcomeSchema, outcomeFileName, outcomeFindings } from "./outcome"
import { parseWith, type Parsed } from "./shared"
import { JobStepSchema, stepFileName, stepFindings } from "./step"
import { JobWaitingSchema, waitingFileName, waitingFindings } from "./waiting"

/**
 * The family of jobs events the mail pass (MAIL.md) reads from the owner's
 * mail (C1940): one file per Gmail message in the mailbox's `outcome`
 * folder, id `mail-<message id>`, which home takes into the Jobs record as
 * one event under that id, so a message read twice is one event. Its
 * members, told apart by `schema`:
 *
 * - `some-ui.job-outcome/1` (`./outcome`): a reply about an application;
 *   home's `outcome` event.
 * - `some-ui.job-application/1` (`./application`): a board's confirmation of
 *   an application the phone never saw; home's `applied` event.
 * - `some-ui.job-waiting/1` (`./waiting`): a reply that waits on the owner
 *   but answers no application the pass can name; home's `mail-waiting` event.
 * - `some-ui.job-step/1` (`./step`): what my mail showed of a step I left
 *   owed past its day (JOBMAIL-ACT); home's `step-settled` event. Its id is
 *   `step-<the reply's id>`: one per step, not per message.
 * - `some-ui.job-booking/1` (`./booking`): what a message says of an
 *   appointment an ask led to: booked, or cancelled; home's `step-booking`
 *   event.
 * - `some-ui.job-going-on/1` (`./going-on`): news that an application goes
 *   on, asking nothing; home's `going-on` event.
 *
 * A new kind of mail event is a new member here, never a pipeline of its
 * own: the Worker (`apps/mailbox/src/outcome-shapes.ts`) and home
 * (paulgsc/server `mailbox::pass`) mirror this union by hand.
 */
export const MailEventSchema = z.discriminatedUnion("schema", [
  JobOutcomeSchema,
  JobApplicationSchema,
  JobWaitingSchema,
  JobStepSchema,
  JobBookingSchema,
  JobGoingOnSchema,
])

export type MailEvent = z.infer<typeof MailEventSchema>

/** The family's schemas, in the union's order. */
export const MAIL_SCHEMAS: ReadonlyArray<MailEvent["schema"]> =
  MailEventSchema.options.map((member) =>
    "shape" in member
      ? member.shape.schema.value
      : member.options[0].shape.schema.value
  )

export function parseMailEvent(raw: string): Parsed<MailEvent> {
  return parseWith(MailEventSchema, "a jobs event read from mail", raw)
}

/** The mailbox name `event` goes under in the `outcome` folder. */
export function mailFileName(event: MailEvent): string {
  switch (event.schema) {
    case "some-ui.job-outcome/1": {
      return outcomeFileName(event.id)
    }
    case "some-ui.job-application/1": {
      return applicationFileName(event.id)
    }
    case "some-ui.job-waiting/1": {
      return waitingFileName(event.id)
    }
    case "some-ui.job-step/1": {
      return stepFileName(event.outcomeId)
    }
    case "some-ui.job-booking/1": {
      return bookingFileName(event.id)
    }
    case "some-ui.job-going-on/1": {
      return goingOnFileName(event.id)
    }
    default: {
      return assertNever(event)
    }
  }
}

/** What is wrong with `event`, about to be put as `name`, beyond its schema. */
export function mailFindings(
  event: MailEvent,
  name: string
): ReadonlyArray<string> {
  switch (event.schema) {
    case "some-ui.job-outcome/1": {
      return [...askIdFindings(event.id), ...outcomeFindings(event, name)]
    }
    case "some-ui.job-application/1": {
      return [...askIdFindings(event.id), ...applicationFindings(event, name)]
    }
    case "some-ui.job-waiting/1": {
      return [...askIdFindings(event.id), ...waitingFindings(event, name)]
    }
    case "some-ui.job-step/1": {
      return stepFindings(event, name)
    }
    case "some-ui.job-booking/1": {
      return bookingFindings(event, name)
    }
    case "some-ui.job-going-on/1": {
      return [...askIdFindings(event.id), ...goingOnFindings(event, name)]
    }
    default: {
      return assertNever(event)
    }
  }
}
