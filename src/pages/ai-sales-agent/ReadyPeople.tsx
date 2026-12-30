import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { MadeParts } from './AgentFace';
import { useCopy } from './copy';
import { askDesk } from './desk';
import { deskError } from './deskText';
import { partsOf, REAL_PEOPLE, type RealPerson } from './realPeople';

/** A face the account once had drawn itself. */
type OwnFace = { id: string; about: string; parts: MadeParts };

/** The realistic people that come with the platform, and faces the account made before there were any. Choosing one costs nothing. */
export function ReadyPeople({ chosen, onChoose, onChooseOwn, onGone }: { /** The one the assistant wears now. */ chosen: string; onChoose: (person: RealPerson, name: string) => void; onChooseOwn: (id: string, parts: MadeParts) => void; onGone: (id: string) => void }) {
  const { t, language } = useCopy();
  const [own, setOwn] = useState<OwnFace[]>([]), [error, setError] = useState('');
  // The ready people do not need the server, so they are there also when this fails.
  useEffect(() => { let current = true; askDesk<{ own: OwnFace[] }>('faces', { act: 'list' }).then(answer => { if (current) setOwn(answer.own ?? []); }).catch(() => undefined); return () => { current = false; }; }, []);
  const remove = async (id: string) => { setError(''); try { await askDesk('faces', { act: 'delete', id }); setOwn(now => now.filter(row => row.id !== id)); onGone(id); } catch (failure) { setError(deskError(failure, t)); } };
  return (
    <div role="tabpanel" className="sdk-look-made">
      <p>{t('A realistic person who talks and blinks during the call. She is drawn by AI, so she does not exist. She costs nothing extra.', 'شخصية بشكل حقيقي تتحدث وترمش أثناء المكالمة. رسمها الذكاء الاصطناعي، فهي غير موجودة في الواقع. ولا تكلف شيئًا إضافيًا.')}</p>
      {error && <p className="sac-error" role="alert">{error}</p>}
      <ul className="sdk-look-list">
        {REAL_PEOPLE.map(row => { const name = language === 'ar' ? row.arabic : row.name; return <li key={row.id}><button type="button" aria-pressed={chosen === row.id} onClick={() => onChoose(row, name)}><img src={partsOf(row.id)?.base} alt="" loading="lazy" /><b>{name}</b></button></li>; })}
        {own.map(row => <li key={row.id}>
          <button type="button" aria-pressed={chosen === row.id} aria-label={row.about} title={row.about} onClick={() => onChooseOwn(row.id, row.parts)}><img src={row.parts.base} alt="" loading="lazy" /></button>
          <button type="button" className="sdk-look-bin" aria-label={t('Delete this face', 'احذف هذا الوجه')} onClick={() => void remove(row.id)}><Trash2 size={15} /></button>
        </li>)}
      </ul>
    </div>
  );
}
