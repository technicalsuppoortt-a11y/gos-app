type Notes = { notes: readonly number[]; gap: number; volume: number };
function play(context: AudioContext, { notes, gap, volume }: Notes) {
  // Without a tap or click on the page first, the browser keeps the sound off. It starts at the next one.
  if (context.state === 'suspended') { void context.resume().catch(() => undefined); }
  notes.forEach((frequency, index) => {
    const tone = context.createOscillator(), level = context.createGain(), at = context.currentTime + index * gap;
    tone.type = 'sine';
    tone.frequency.value = frequency;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(volume, at + 0.03);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    tone.connect(level).connect(context.destination);
    tone.start(at);
    tone.stop(at + 0.45);
  });
}
/** A short, soft sound, once: something in the call needs a look. */
export function chime() {
  try {
    const context = new AudioContext();
    play(context, { notes: [783.99, 659.25, 523.25], gap: 0.2, volume: 0.07 });
    window.setTimeout(() => void context.close().catch(() => undefined), 2000);
  } catch { /* No sound on this device. The reminder is on the screen as well. */ }
}
/** Two soft notes, repeated until stopped. Made in the browser, so there is no sound file to load. */
export function ring(kind: 'incoming' | 'waiting'): () => void {
  let context: AudioContext;
  try { context = new AudioContext(); } catch { return () => undefined; }
  const [pause, tune] = kind === 'incoming' ? [2600, { notes: [659.25, 880, 659.25, 880], gap: 0.22, volume: 0.16 }] as const : [3600, { notes: [440, 523.25], gap: 0.22, volume: 0.035 }] as const;
  play(context, tune);
  const timer = window.setInterval(() => play(context, tune), pause);
  return () => { window.clearInterval(timer); void context.close().catch(() => undefined); };
}
