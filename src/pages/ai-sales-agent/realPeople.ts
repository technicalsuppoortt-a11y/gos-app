import type { MadeParts } from './AgentFace';

/** The realistic people that come with the platform. They are drawn by AI, nobody of them exists, and choosing one costs nothing. A new one also goes into `PEOPLE` in functions/sales-desk-agent.js. */
export type RealPerson = { id: string; name: string; arabic: string; woman: boolean };
export const REAL_PEOPLE: RealPerson[] = [{ arabic: 'سلمى', id: 'salma', name: 'Salma', woman: true }];
const pictures = import.meta.glob<string>('../../assets/sales-people/*.webp', { query: '?url', import: 'default', eager: true });
const at = (id: string, part: string) => pictures[`../../assets/sales-people/${id}-${part}.webp`];
/** The five pictures of one of them. Their addresses change with every new version of the site, so only the name is saved. */
export function partsOf(id: string): MadeParts | undefined {
  const [base, open, round, wide, blink] = ['base', 'open', 'round', 'wide', 'blink'].map(part => at(id, part));
  return base && open && round && wide && blink ? { base, open, round, wide, blink } : undefined;
}
