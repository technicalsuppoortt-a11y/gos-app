/** What a call with the AI assistant needs from the company that gives it its voice. Google and OpenAI each have their own. */
export type VoiceName = 'google' | 'openai';
export const COMPANY: Record<VoiceName, string> = { google: 'Google', openai: 'OpenAI' };
export type VoiceAsk = { id: string; name: string; args?: Record<string, unknown> };
/** What our server answers when the page wants to talk: an address to open, or the other half of a direct connection. */
export type VoiceWay = { voice?: VoiceName; url?: string; answer?: string };

export type VoiceLineEvents = {
  onReady: () => void;
  onLost: () => void;
  /** The connection is fine, but the service gives no answers, for example because its credit is used up. */
  onSilent: () => void;
  /** The service will close this connection soon, so a new one is needed. */
  onLeaving: () => void;
  onSpeaking: (on: boolean) => void;
  /** Keeps a place in the text for words that come later. */
  onPlace: (from: 'agent' | 'guest', id: string) => void;
  /** The next words of a line. Without an id they belong to the last line. */
  onWords: (from: 'agent' | 'guest', text: string, id?: string) => void;
  onWordsDone: (id?: string) => void;
  /** The assistant wants something done, or no longer wants it. */
  onAsk: (asks: VoiceAsk[]) => void;
  onCancel: (id: string) => void;
};

/** One voice for one call. It can connect more than once, when the line drops. */
export interface VoiceLine {
  /** Only for a direct connection: the browser's half of it. */
  offer?: () => Promise<string>;
  open: (way: VoiceWay) => Promise<void>;
  /** Text for the assistant, from the visitor or from this page. */
  tell: (text: string, fromPage: boolean) => void;
  /** What came of something it asked for. `need`: whether it should speak about it, only finish what it is saying, or stay silent. */
  reply: (ask: VoiceAsk, reply: unknown, need: 'answer' | 'goodbye' | 'nothing') => void;
  /** Stops what it is saying. */
  hush: () => void;
  /** It is speaking, or about to. */
  busy: () => boolean;
  /** How loud it is right now, from 0 to 1. */
  level: () => number;
  /** Ends the connection. `stop` also lets go of the sound. */
  close: () => void;
  stop: () => void;
}

export function loudness(meter: AnalyserNode | null): number {
  if (!meter) return 0;
  const data = new Uint8Array(meter.fftSize);
  meter.getByteTimeDomainData(data);
  let most = 0;
  for (const value of data) most = Math.max(most, Math.abs(value - 128));
  return Math.min(1, most / 90);
}
