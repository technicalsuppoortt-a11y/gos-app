import { useCallback, useEffect, useRef, useState } from 'react';
import { CallRecorder, type RecorderState } from './callRecorder';

/** `ask`: the visitor has not answered yet. `no`: they said no, or took their yes back. */
export type Recording = '' | 'ask' | 'no' | RecorderState;

/**
 * Records while the visitor's yes stands, and stops with the call. `voices`: who is heard. `team` is a manager who
 * joined for everyone; one who only listens is never recorded.
 */
export function useCallRecorder(callId: string, record: 'ask' | 'yes' | 'no' | undefined, over: boolean, voices: Record<'us' | 'team' | 'them', MediaStream | null>) {
  const [state, setState] = useState<RecorderState | ''>('');
  const recorder = useRef<CallRecorder | null>(null);
  useEffect(() => {
    if (over) { void recorder.current?.stop(); return; }
    if (record === 'yes') recorder.current ??= new CallRecorder(callId, setState);
    else if (recorder.current) { recorder.current.cancel(); recorder.current = null; setState(''); }
  }, [callId, record, over]);
  // The last part still leaves after the call screen is gone.
  useEffect(() => () => { void recorder.current?.stop(); recorder.current = null; }, []);
  // Everyone's sound can start late or come back on a new line. Putting the same one in twice changes nothing.
  useEffect(() => { for (const name of ['us', 'team', 'them'] as const) recorder.current?.put(name, voices[name]); });
  const stop = useCallback(() => { void recorder.current?.stop(); }, []);
  const recording: Recording = record === 'yes' ? state : record ?? '';
  return { recording, stop };
}
