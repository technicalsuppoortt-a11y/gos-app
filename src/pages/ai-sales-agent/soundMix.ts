/** Mixes the voices of a call into one line of sound. A voice can be put in or taken out while it runs, for example when somebody reconnects. */
export class SoundMix {
  readonly context = new AudioContext();
  private readonly target: MediaStreamAudioDestinationNode;
  private readonly voices = new Map<string, { track: MediaStreamTrack; source: MediaStreamAudioSourceNode }>();
  /** `side`: something that also wants to hear one voice by itself. */
  private readonly side?: (name: string) => AudioNode | null;

  constructor(side?: (name: string) => AudioNode | null) {
    this.side = side;
    this.target = this.context.createMediaStreamDestination();
    void this.context.resume().catch(() => undefined);
  }

  get stream() { return this.target.stream; }

  put(name: string, stream: MediaStream | null | undefined) {
    const track = stream?.getAudioTracks()[0], old = this.voices.get(name);
    if (old?.track === track) return;
    old?.source.disconnect();
    this.voices.delete(name);
    if (!track || this.context.state === 'closed') return;
    const source = this.context.createMediaStreamSource(new MediaStream([track])), extra = this.side?.(name);
    source.connect(this.target);
    if (extra) source.connect(extra);
    this.voices.set(name, { track, source });
  }

  close() {
    this.voices.forEach(({ source }) => source.disconnect());
    this.voices.clear();
    if (this.context.state !== 'closed') void this.context.close().catch(() => undefined);
  }
}
