import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, Sparkles, Trash2 } from 'lucide-react';
import type { MadeParts } from './AgentFace';
import { useCopy } from './copy';
import { askDesk } from './desk';
import { deskError } from './deskText';

type Made = { id: string; about: string; parts: Partial<MadeParts>; ready: boolean };
const REST: (keyof MadeParts)[] = ['open', 'round', 'wide', 'blink'];
const ask = <T,>(act: string, data: object = {}) => askDesk<T>('faces', { act, ...data });

/** Faces of people who do not exist, drawn with OpenAI from a description. First one picture; only when it is liked, the four with the other mouths and the closed eyes. */
export function MadeFaces({ chosen, onChoose, onGone }: { /** The one the assistant wears now. */ chosen: string; onChoose: (made: { id: string; parts: MadeParts }) => void; onGone: (id: string) => void }) {
  const { t } = useCopy();
  const [faces, setFaces] = useState<Made[] | null>(null), [open, setOpen] = useState(false), [about, setAbout] = useState('');
  const [busy, setBusy] = useState(''), [done, setDone] = useState(0), [error, setError] = useState('');
  useEffect(() => { let current = true; ask<{ open: boolean; faces: Made[] }>('list').then(answer => { if (current) { setFaces(answer.faces); setOpen(answer.open); } }).catch(failure => { if (current) { setFaces([]); setError(deskError(failure, t)); } }); return () => { current = false; }; }, [t]);
  const change = (face: Made) => setFaces(rows => (rows ?? []).some(row => row.id === face.id) ? (rows ?? []).map(row => (row.id === face.id ? face : row)) : [face, ...(rows ?? [])]);
  const run = async (what: string, action: () => Promise<void>) => { setBusy(what); setError(''); try { await action(); } catch (failure) { setError(deskError(failure, t)); } finally { setBusy(''); } };

  const draw = (event: FormEvent) => { event.preventDefault(); event.stopPropagation(); void run('draw', async () => { change((await ask<{ face: Made }>('draw', { about })).face); setAbout(''); }); };
  const finish = (face: Made) => run(face.id, async () => {
    const missing = REST.filter(part => !face.parts[part]);
    let parts = face.parts;
    setDone(REST.length - missing.length);
    // Side by side, because each one takes its time. What is ready stays ready when another one fails.
    const results = await Promise.allSettled(missing.map(async part => { const { face: next } = await ask<{ face: Made }>('part', { id: face.id, part }); parts = { ...parts, [part]: next.parts[part] }; setDone(count => count + 1); }));
    const ready = REST.every(part => parts[part]);
    change({ ...face, parts, ready });
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
    onChoose({ id: face.id, parts: parts as MadeParts });
  });
  const remove = (face: Made) => run(face.id, async () => { await ask('delete', { id: face.id }); setFaces(rows => (rows ?? []).filter(row => row.id !== face.id)); onGone(face.id); });

  if (!faces) return <p className="sdk-look-made" role="status"><Loader2 size={18} className="sac-spin" aria-label={t('Loading', 'جارٍ التحميل')} /></p>;
  return (
    <div role="tabpanel" className="sdk-look-made">
      <p>{t('Describe a person who does not exist. OpenAI draws the face, and it talks and blinks during the call.', 'صف شخصًا غير حقيقي. يرسم OpenAI الوجه، ويتحدث ويرمش أثناء المكالمة.')}</p>
      {open ? <form onSubmit={draw}>
        <label><span className="sdk-hidden">{t('Describe the person', 'صف الشخص')}</span><textarea rows={2} required minLength={5} maxLength={400} dir="auto" placeholder={t('A woman of about 30 with a warm smile, a beige hijab and a navy blazer', 'سيدة في الثلاثين تقريبًا، ابتسامة دافئة، حجاب بيج وجاكيت كحلي')} value={about} onChange={event => setAbout(event.target.value)} /></label>
        <button type="submit" className="sac-secondary" disabled={Boolean(busy)}>{busy === 'draw' ? <Loader2 size={16} className="sac-spin" /> : <Sparkles size={16} />}{busy === 'draw' ? t('Drawing, about half a minute', 'جارٍ الرسم، حوالي نصف دقيقة') : t('Draw a face', 'ارسم وجهًا')}</button>
      </form> : <p className="sdk-info">{t('This is off. The super admin switches it on under "Paid AI extras", because it uses the OpenAI key of the platform. The 3D people are free and work now.', 'هذه الميزة مغلقة. يفعّلها السوبر أدمن من «إضافات الذكاء الاصطناعي المدفوعة» لأنها تستخدم مفتاح OpenAI الخاص بالمنصة. أما أشخاص 3D فمجانيون ويعملون الآن.')}</p>}
      {error && <p className="sac-error" role="alert">{error}</p>}
      {faces.length > 0 && <ul className="sdk-look-list">{faces.map(face => <li key={face.id}>
        <button type="button" aria-pressed={chosen === face.id} aria-label={face.about} disabled={Boolean(busy)} onClick={() => (face.ready ? onChoose({ id: face.id, parts: face.parts as MadeParts }) : void finish(face))}><img src={face.parts.base} alt="" /><b>{busy === face.id && !face.ready ? t('{done} of 4 pictures', '{done} من 4 صور', { done }) : face.ready ? <><Check size={14} />{t('Ready', 'جاهز')}</> : t('Use this face', 'استخدم هذا الوجه')}</b></button>
        <button type="button" className="sdk-look-bin" aria-label={t('Delete this face', 'احذف هذا الوجه')} disabled={Boolean(busy)} onClick={() => void remove(face)}><Trash2 size={15} /></button>
      </li>)}</ul>}
    </div>
  );
}
