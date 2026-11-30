/** For a switch that has handled every case the types allow. */
export function unreachable(value: never): never {
  throw new Error(`unhandled case: ${String(value)}`)
}
