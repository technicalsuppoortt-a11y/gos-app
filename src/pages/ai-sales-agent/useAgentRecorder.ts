import { useEffect, useRef, useState } from 'react';
import type { CallRecorder, RecorderState } from './callRecorder';
import { useCopy } from './copy';
import { recordCall } from './liveApi';
import type { Scene } from './meetingPicture';
import type { VisitorCall } from './useVisitorCall';

/**
 * Records a call with the AI assistant. Nobody of the team is there, so the visitor's own browser does it, and only after
 * they were told or said yes. It stops when a person takes over: from then on that person's page records.
 */
export function useAgentRecorder(call: VisitorCall): false | true | 'video' {
  const { t } = useCopy(), { voice, local, live } = call, id = call.call?.callId ?? '';
  const [state, setState] = useState<RecorderState | ''>(''), recorder = useRef<CallRecorder | null>(null);
  const name = live.hostName || t('AI assistant', 'مساعد ذكي');
  const scene: Scene = {
    show: live.show, screen: null, people: [{ who: 'us', name, stream: voice?.face ?? null }, { who: 'them', name: t('Visitor', 'الزائر') }],
    words: { font: 'Tajawal, system-ui, sans-serif', now: t('Now', 'الآن'), withUs: t('With us', 'معنا'), onThisCall: t('On this call', 'سعر هذه المكالمة'), folder: t('Shared folder', 'مجلد مشترك'), film: t('Video', 'فيديو'), file: t('File', 'ملف'), link: t('Link', 'الرابط'), agreement: t('Agreement', 'اتفاق') },
  };
  const latest = useRef({ call: call.call, scene, sound: voice?.sound ?? null, local });
  useEffect(() => { latest.current = { call: call.call, scene, sound: voice?.sound ?? null, local }; });

  const on = call.stage === 'agent' && Boolean(voice) && live.record === 'yes' && Boolean(live.recordAi);
  useEffect(() => {
    if (!on || !id) return;
    let open = true;
    void import('./callRecorder').then(({ CallRecorder }) => {
      const now = latest.current;
      if (!open || !now.call) return;
      const saved = now.call, next = recorder.current = new CallRecorder(now.scene, state => { if (recorder.current === next) setState(state); }, (act, data) => recordCall(saved, act, data));
      next.put('us', now.sound);
      next.put('them', now.local);
    }).catch(() => undefined);
    return () => { open = false; void recorder.current?.stop(); recorder.current = null; setState(''); };
  }, [on, id]);
  // The microphone can come later, and what is on the screen changes.
  useEffect(() => { recorder.current?.put('us', voice?.sound ?? null); recorder.current?.put('them', local); recorder.current?.show(scene); });
  return state === 'film' ? 'video' : state === 'on';
}
