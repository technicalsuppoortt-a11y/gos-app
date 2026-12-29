/** How far this device's clock runs ahead of the server's. A phone can be minutes off, and "5 minutes left" has to be true for everybody in the call. */
let ahead = 0;
/** Some answers from the server say what time it is there. */
export function hearTime<T>(answer: T): T {
  const now = (answer as { now?: unknown } | null)?.now;
  if (typeof now === 'number') ahead = Date.now() - now;
  return answer;
}
export const serverNow = () => Date.now() - ahead;
