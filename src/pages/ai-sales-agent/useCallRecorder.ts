import { useCallback, useEffect, useRef, useState } from 'react';
import { CallRecorder, type RecorderState } from './callRecorder';
import { askRecording } from './desk';
import type { Scene } from './meetingPicture';

/** `ask`: the visitor has not answered yet. `no`: they said no, or took their yes back. */
export type Recording = '' | 'ask' | 'no' | RecorderState;

/**
 * Records while the visitor's yes stands, and stops with the call. `voices`: who is heard. `team` is a manager who
 * joined for everyone; one who only listens is never recorded. `scene`: what a recording with a picture shows.
 */
export function useCallRecorder(callId: string, record: 'ask' | 'yes' | 'no' | undefined, over: boolean, voices: Record<'us' | 'team' | 'them', MediaStream | null>, scene: Scene) {
  const [state, setState] = useState<RecorderState | ''>('');
  const recorder = useRef<CallRecorder | null>(null), latest = useRef(scene);
  useEffect(() => { latest.current = scene; });
  useEffect(() => {
    if (over) { void recorder.current?.stop(); return; }
    if (record === 'yes') recorder.current ??= new CallRecorder(latest.current, setState, (act, data) => askRecording(act, callId, data));
    else if (recorder.current) { recorder.current.cancel(); recorder.current = null; setState(''); }
  }, [callId, record, over]);
  // The last part still leaves after the call screen is gone.
  useEffect(() => () => { void recorder.current?.stop(); recorder.current = null; }, []);
  // Everyone's sound can start late or come back on a new line. Putting the same one in twice changes nothing.
  useEffect(() => { for (const name of ['us', 'team', 'them'] as const) recorder.current?.put(name, voices[name]); recorder.current?.show(scene); });
  const stop = useCallback(() => { void recorder.current?.stop(); }, []);
  const recording: Recording = record === 'yes' ? state : record ?? '';
  return { recording, stop };
}
