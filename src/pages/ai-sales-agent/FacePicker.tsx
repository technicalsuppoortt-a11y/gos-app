import { useState } from 'react';
import { ImagePlus, MessageCircle, Square } from 'lucide-react';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import { AgentFace, type FaceLook } from './AgentFace';
import { AVATARS, avatarPicture, type AvatarGroup } from './avatars';
import { useCopy } from './copy';
import type { AgentFaceSetting, AgentSettings, AgentVoiceName } from './desk';
import { ReadyPeople } from './ReadyPeople';
import { partsOf } from './realPeople';
import { Row, Switch } from './SettingsParts';

const WOMEN: AgentVoiceName[] = ['Kore', 'Aoede', 'Leda', 'Sulafat'];
type Filter = 'all' | 'women' | 'men' | AvatarGroup;

export const lookOf = ({ on, kind, id, url, parts }: AgentFaceSetting): FaceLook | undefined => (on ? { kind, id, url, parts } : undefined);

/** How the assistant looks on a call: a free 3D person, a realistic person who does not exist, or a picture of the account's own. With a place to see it move first. */
export function FacePicker({ value, onChange }: { value: AgentSettings; onChange: (patch: Partial<AgentSettings>) => void }) {
  const { t, language } = useCopy(), { face } = value;
  const [tab, setTab] = useState(face.kind), [filter, setFilter] = useState<Filter>('all'), [saying, setSaying] = useState('');
  const set = (patch: Partial<AgentFaceSetting>) => onChange({ face: { ...face, ...patch } });
  const nameOf = (avatar: typeof AVATARS[number]) => (language === 'ar' ? avatar.arabic : avatar.name);
  // A man's face with a woman's voice is confusing, so the voice changes along. It can be changed back below.
  const voiceFor = (woman: boolean) => (WOMEN.includes(value.voice) === woman ? {} : { voice: (woman ? 'Kore' : 'Charon') as AgentVoiceName });
  const choose = (avatar: typeof AVATARS[number]) => onChange({ face: { ...face, on: true, kind: '3d', id: avatar.id }, ...(value.name ? {} : { name: nameOf(avatar) }), ...voiceFor(avatar.woman) });
  const filters: [Filter, string][] = [['all', t('All', 'الكل')], ['women', t('Women', 'نساء')], ['men', t('Men', 'رجال')], ['office', t('Office', 'مكتب')], ['everyday', t('Everyday', 'ملابس عادية')], ['doctor', t('Doctors', 'أطباء')]];
  const shown = AVATARS.filter(avatar => filter === 'all' || (filter === 'women' ? avatar.woman : filter === 'men' ? !avatar.woman : avatar.group === filter));
  const tabs: [AgentFaceSetting['kind'], string][] = [['3d', 'AI Avatar'], ['made', t('Realistic people', 'أشخاص بشكل حقيقي')], ['photo', t('Your own picture', 'صورتك الخاصة')]];
  const look = lookOf({ ...face, on: true }), complete = face.kind === '3d' ? Boolean(face.id) : face.kind === 'photo' ? Boolean(face.url) : Boolean(face.parts ?? partsOf(face.id)), moving = complete && face.kind !== 'photo';
  const sentence = value.opening.trim() || t('Hello! I am here to help you. What would you like to know?', 'أهلًا بك! أنا هنا لمساعدتك. ماذا تحب أن تعرف؟');

  return (
    <section className="sac-card sdk-look">
      <h2>{t('How it looks', 'شكل المساعد')}</h2>
      <Row title={t('Show a face in the call', 'إظهار وجه في المكالمة')} text={face.on ? t('Visitors see this face, and its lips move with the voice.', 'يرى الزوار هذا الوجه، وتتحرك شفتاه مع الصوت.') : t('Off: visitors see a circle with the first letter of its name.', 'مغلق: يرى الزوار دائرة فيها أول حرف من اسمه.')}><Switch on={face.on} label={t('Show a face in the call', 'إظهار وجه في المكالمة')} onChange={on => set(on && !complete ? { on, kind: '3d', id: 'noor' } : { on })} /></Row>
      <div className="sdk-look-room">
        <div className="sdk-look-side"><div className="sdk-look-stage" data-off={!face.on}>
          <span className="slv-eyebrow">{t('Preview', 'معاينة')}</span>
          {complete ? <AgentFace look={look} voice={null} phase="listening" name={value.name || 'AI'} say={saying} onSaid={() => setSaying('')} /> : <p>{t('Choose a face.', 'اختر وجهًا.')}</p>}
          {moving && <button type="button" onClick={() => setSaying(saying ? '' : sentence)}>{saying ? <Square size={15} /> : <MessageCircle size={16} />}{saying ? t('Stop', 'إيقاف') : t('See it talk', 'شاهده يتحدث')}</button>}
        </div>
          {saying && <p dir="auto" role="status">{sentence}</p>}
        </div>
        <div className="sdk-look-choice">
          <div className="sdk-look-tabs" role="tablist" aria-label={t('Kind of face', 'نوع الوجه')}>{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
          {tab === '3d' && <div role="tabpanel">
            <div className="sdk-look-filters" role="group" aria-label={t('Show', 'عرض')}>{filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
            <ul className="sdk-look-list">{shown.map(avatar => <li key={avatar.id}><button type="button" aria-pressed={face.kind === '3d' && face.id === avatar.id} onClick={() => choose(avatar)}><img src={avatarPicture(avatar.id)} alt="" loading="lazy" /><b>{nameOf(avatar)}</b></button></li>)}</ul>
            <small>{t('{count} people. They cost nothing and need no key.', '{count} شخصًا. لا يكلفون شيئًا ولا يحتاجون إلى مفتاح.', { count: AVATARS.length })}</small>
          </div>}
          {tab === 'made' && <ReadyPeople chosen={face.kind === 'made' ? face.id : ''} onChoose={({ id, woman }, name) => onChange({ face: { on: true, kind: 'made', id, url: '' }, ...(value.name ? {} : { name }), ...voiceFor(woman) })} onChooseOwn={(id, parts) => set({ on: true, kind: 'made', id, parts })} onGone={id => { if (face.kind === 'made' && face.id === id) onChange({ face: { on: false, kind: '3d', id: '', url: '' } }); }} />}
          {tab === 'photo' && <div role="tabpanel" className="sdk-look-photo">
            <p>{t('A picture from your Media Storage. It stays still, and a ring around it moves with the voice.', 'صورة من مكتبة الوسائط. تبقى الصورة ثابتة، وتتحرك حولها دائرة مع الصوت.')}</p>
            <WorkspaceMediaPickerButton accept={['image']} className="sac-secondary" label={t('Choose a picture', 'اختر صورة')} onSelectItem={item => { if (item.url) set({ on: true, kind: 'photo', id: '', url: item.url }); }} />
            <small><ImagePlus size={15} aria-hidden="true" />{t('Use a picture of a person only when they agreed to it. Visitors are always told that they talk to an AI.', 'لا تستخدم صورة شخص إلا بموافقته. ويُخبر الزائر دائمًا أنه يتحدث مع ذكاء اصطناعي.')}</small>
          </div>}
        </div>
      </div>
    </section>
  );
}
