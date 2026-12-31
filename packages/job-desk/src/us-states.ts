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
