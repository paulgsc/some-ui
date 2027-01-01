import { isSameName, type NameForms, nameForms } from "./company-name"
import { folded } from "./fingerprint"

/** A title's words but for those that say how, or from where, it is worked. */
const titleWords = (title: string): string =>
  folded(title)
    .replace(/\bon site\b/g, "onsite")
    .split(" ")
    .filter((word) => !/^(?:remote|hybrid|onsite|fully|100|us|usa)$/.test(word))
    .join(" ")

/** A fingerprint's company, which lost its marks: "quill ai" may have been "Quill.ai". */
const formsOf = (company: string): NameForms =>
  new Set([
    ...nameForms(company),
    ...nameForms(
      company.replace(
        / (ai|app|co|com|dev|io|net|org)$/,
        (_, end) => `.${String(end)}`
      )
    ),
  ])

/**
 * Whether `print`, a fingerprint my record holds, may be of `job`, leaning to
 * yes: a job that turned me down is never named (C1896), so here the harm is a
 * match missed. What the run reads or settles asks for a surer one
 * (`./same-job`).
 */
export function mayBeRole(
  print: string,
  job: { readonly company: string; readonly title: string }
): boolean {
  const [company = "", title = ""] = print.split("|")
  return (
    isSameName(formsOf(company), nameForms(job.company)) &&
    titleWords(title) === titleWords(job.title)
  )
}
