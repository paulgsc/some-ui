/** Each state's name by its postal letters, as a posting may give either. */
const STATES =
  "AL alabama,AK alaska,AZ arizona,AR arkansas,CA california,CO colorado,CT connecticut,DE delaware,DC district of columbia,FL florida,GA georgia,HI hawaii,ID idaho,IL illinois,IN indiana,IA iowa,KS kansas,KY kentucky,LA louisiana,ME maine,MD maryland,MA massachusetts,MI michigan,MN minnesota,MS mississippi,MO missouri,MT montana,NE nebraska,NV nevada,NH new hampshire,NJ new jersey,NM new mexico,NY new york,NC north carolina,ND north dakota,OH ohio,OK oklahoma,OR oregon,PA pennsylvania,RI rhode island,SC south carolina,SD south dakota,TN tennessee,TX texas,UT utah,VT vermont,VA virginia,WA washington,WV west virginia,WI wisconsin,WY wyoming"

const NAMES: ReadonlyMap<string, string> = new Map(
  STATES.split(",").flatMap((state) => {
    const [code, name] = [state.slice(0, 2).toLowerCase(), state.slice(3)]
    return [
      [code, name],
      [name, name],
    ]
  })
)

/** A state's name from its name or postal letters, any case, or null for neither. */
export const stateName = (said: string): string | null =>
  NAMES.get(said.trim().toLowerCase()) ?? null

const COUNTRIES = new Intl.DisplayNames(["en"], {
  type: "region",
  fallback: "none",
})
/** A country's name by its two letters, or undefined for letters that are none's. */
const byCode = (code: string): string | undefined =>
  /^[a-z]{2}$/i.test(code) ? COUNTRIES.of(code.toUpperCase()) : undefined

const LETTERS = Array.from({ length: 26 }, (_, i) =>
  String.fromCodePoint(65 + i)
)
const COUNTRY_NAMES: ReadonlySet<string> = new Set(
  LETTERS.flatMap((a) => LETTERS.map((b) => byCode(a + b)?.toLowerCase()))
    .filter((name) => name !== undefined)
    // ICU names a few groups and placeholders too; those are no one's state.
    .concat("uk", "england", "scotland", "wales")
)

/**
 * The country a name or two letters may mean, or null. Some are a state's too:
 * CA is Canada and California, and Georgia is both.
 */
export const countryNamed = (said: string): string | null =>
  byCode(said.trim()) ??
  (COUNTRY_NAMES.has(said.trim().toLowerCase()) ? said.trim() : null)
