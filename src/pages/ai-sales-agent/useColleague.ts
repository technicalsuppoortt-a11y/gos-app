import { useCallback, useEffect, useRef, useState } from 'react';
import { GuestSession } from './callSession';
import { randomKey } from './callStore';
import { teamThere, type CallRecord } from './desk';
import { readDevice } from './device';
import { SoundMix } from './soundMix';

const AGAIN_MS = 2_000, MOST_TRIES = 5;

/**
 * The line to a manager who came onto the call. It has a room of its own next to the call, so the call itself never
 * stops for it. `local`: what the manager gets to see and hear from here.
 */
export function useColleague(room: string, local: () => MediaStream | null) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraOff, setCameraOff] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const session = useRef<GuestSession | null>(null), source = useRef(local);
  useEffect(() => { source.current = local; });
  useEffect(() => { setAttempt(0); }, [room]);
  useEffect(() => {
    if (!room) return;
    let current = true, again = 0;
    const next = new GuestSession(room, randomKey(), readDevice().label, source.current(), {
      onPhase: phase => { if (current && phase === 'failed' && attempt < MOST_TRIES) again = window.setTimeout(() => setAttempt(value => value + 1), AGAIN_MS); },
      onRemote: value => { if (current) setStream(value); },
      onShow: show => { if (current) setCameraOff(Boolean(show.cameraOff)); },
      onError: () => undefined,
    });
    session.current = next;
    next.start().catch(() => undefined);
    return () => { current = false; window.clearTimeout(again); next.leave(); setStream(null); if (session.current === next) session.current = null; };
  }, [room, attempt]);
  /** Their own camera or microphone went on or off. */
  const send = useCallback(async (kind: 'audio' | 'video', track: MediaStreamTrack | null) => { await session.current?.send(kind, track); }, []);
  return { stream, cameraOff, send };
}

/**
 * The salesperson's side of a manager on the call. A manager who joined gets their camera and microphone and hears the
 * visitor over a line of their own. One who listens gets one line of sound with both voices in it.
 */
export function useManager(call: CallRecord | null | undefined, over: boolean, media: MediaStream, visitor: MediaStream | null) {
  const team = !over && call && teamThere(call) ? call.team! : null, listening = team?.mode === 'listen' ? team.room : '';
  const mix = useRef<SoundMix | null>(null);
  useEffect(() => {
    if (!listening) return;
    const own = mix.current = new SoundMix();
    return () => { own.close(); if (mix.current === own) mix.current = null; };
  }, [listening]);
  useEffect(() => { mix.current?.put('us', media); mix.current?.put('them', visitor); });
  const line = useColleague(team?.room ?? '', () => mix.current?.stream ?? media);
  const joined = team?.mode === 'join', { send } = line;
  const sendDevice = useCallback(async (kind: 'audio' | 'video', track: MediaStreamTrack | null) => { if (joined) await send(kind, track); }, [joined, send]);
  return { team, ...line, send: sendDevice };
}
