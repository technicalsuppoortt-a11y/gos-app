/** ISO time -> the value of a datetime-local input, in the browser's own time zone. */
export function toLocalInput(iso?: string): string {
  const date = iso ? new Date(iso) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  // toISOString writes UTC, so shift by the offset of that very day (summer time included).
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** The value of a datetime-local input -> ISO time. */
export const fromLocalInput = (value: string): string => new Date(value).toISOString()
