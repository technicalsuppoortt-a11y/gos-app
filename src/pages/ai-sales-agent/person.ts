/**
 * One drawn salesperson, as plain shapes on a 400 × 500 sheet. The page shows them as a moving drawing, the short film
 * paints them on its canvas. A drawing can never be taken for a real employee who is live right now.
 */
export type Shape = { part: 'hair' | 'skin' | 'shade' | 'jacket' | 'collar' | 'dark' | 'light'; path: string; /** What moves with it. */ of?: 'head' };

export const PERSON: Shape[] = [
  { part: 'hair', of: 'head', path: 'M118 218C96 78 304 78 282 218C284 262 300 292 304 330C306 356 262 366 200 366C138 366 94 356 96 330C100 292 116 262 118 218Z' },
  { part: 'shade', path: 'M170 270H230V346C230 366 170 366 170 346Z' },
  { part: 'jacket', path: 'M24 500C26 404 96 372 166 344C178 374 222 374 234 344C304 372 374 404 376 500Z' },
  { part: 'collar', path: 'M166 342C176 372 188 404 200 432C212 404 224 372 234 342C222 366 178 366 166 342Z' },
  { part: 'dark', path: 'M160 346C164 392 184 440 200 470C188 470 178 468 172 462L132 384L118 366C132 358 146 352 160 346Z' },
  { part: 'dark', path: 'M240 346C236 392 216 440 200 470C212 470 222 468 228 462L268 384L282 366C268 358 254 352 240 346Z' },
  { part: 'skin', of: 'head', path: 'M134 196C134 136 162 116 200 116C238 116 266 136 266 196C266 252 236 292 200 292C164 292 134 252 134 196Z' },
  { part: 'hair', of: 'head', path: 'M128 206C120 128 158 98 206 98C256 98 284 134 272 206C266 180 250 158 226 146C204 172 164 184 128 206Z' },
];
/** The headset sits over the hair: the band, the ear piece, the arm of the microphone and its tip. */
export const HEADSET = { band: 'M124 206C116 70 284 70 276 206', cup: { x: 112, y: 188, width: 26, height: 50, radius: 12 }, arm: 'M126 236C130 270 152 282 176 270', tip: { x: 178, y: 268, radius: 7 } };
export const FACE = { eyes: [{ x: 172, y: 206 }, { x: 228, y: 206 }], brows: ['M158 184C166 177 178 177 186 182', 'M214 182C222 177 234 177 242 184'], nose: 'M200 212C197 224 196 232 203 235', mouth: { x: 200, y: 256 }, cheeks: [{ x: 156, y: 236 }, { x: 244, y: 236 }] };
export const PERSON_COLORS = { hair: '#2A1A35', skin: '#EDB991', shade: '#D99C73', collar: '#FFF8EF', dark: '#2B1A66', light: '#FFFFFF', set: '#120F33', lips: '#8E2F3F', blush: '#E98B78' } as const;
