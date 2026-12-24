/** Two soft notes, repeated until stopped. Made in the browser, so there is no sound file to load. */
export function ring(kind: 'incoming' | 'waiting'): () => void {
  let context: AudioContext;
  try { context = new AudioContext(); } catch { return () => undefined; }
  const [notes, gap, volume] = kind === 'incoming' ? [[659.25, 880, 659.25, 880], 2600, 0.16] as const : [[440, 523.25], 3600, 0.035] as const;
  const play = () => {
    // Without a tap or click on the page first, the browser keeps the sound off. It starts at the next one.
    if (context.state === 'suspended') { void context.resume().catch(() => undefined); }
    notes.forEach((frequency, index) => {
      const tone = context.createOscillator(), level = context.createGain(), at = context.currentTime + index * 0.22;
      tone.type = 'sine';
      tone.frequency.value = frequency;
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(volume, at + 0.03);
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
      tone.connect(level).connect(context.destination);
      tone.start(at);
      tone.stop(at + 0.45);
    });
  };
  play();
  const timer = window.setInterval(play, gap);
  return () => { window.clearInterval(timer); void context.close().catch(() => undefined); };
}
