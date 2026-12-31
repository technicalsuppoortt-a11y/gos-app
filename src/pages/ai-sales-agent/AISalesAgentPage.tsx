import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import type { RootState } from '../../store';
import { useWorkspaceAccess } from '../settings/useModuleAccess';
import { AgentTab } from './AgentTab';
import { AiOpen } from './aiOpen';
import { useFileReader } from './useFileReader';
import { CoachingTab } from './CoachingTab';
import { ConnectionTest } from './ConnectionTest';
import { useCopy } from './copy';
import { joinDesk, me, myCall, ringingForMe, setStatus, useDesk, type DeskUsage, type RepStatus } from './desk';
import { deskError } from './deskText';
import { DeskTab } from './DeskTab';
import { FolderTab } from './FolderTab';
import { Icon3D } from './Icon3D';
import { PipelineTab } from './PipelineTab';
import { ResultsTab } from './ResultsTab';
import { SettingsTab } from './SettingsTab';
import { StatusButtons, StatusSign } from './StatusButtons';
import { COMPANY } from './voiceLine';
import { ownDesk } from './ownDesk';
import './ai-sales-agent.css';
import './live.css';
import './desk.css';

type Tab = 'desk' | 'pipeline' | 'results' | 'coaching' | 'folder' | 'agent' | 'settings' | 'test';

/** The call centre page. The ringing, the call itself and "I am here" live in SalesDeskHost, on every dashboard page. */
export function AISalesAgentPage() {
  const { t } = useCopy();
  const [params, setParams] = useSearchParams();
  const user = useSelector((state: RootState) => state.auth.user), visiting = useSelector((state: RootState) => !ownDesk(state.auth)), agency = user?.accountType === 'agency';
  const { canAccess, canWrite } = useWorkspaceAccess(), canManage = canAccess('settings'), canSeeCustomers = canAccess('crm') || canAccess('contacts');
  const state = useDesk(), mine = me();
  const [joined, setJoined] = useState(false);
  const [full, setFull] = useState(false);
  const [usage, setUsage] = useState<DeskUsage | null>(null);
  const [closed, setClosed] = useState<string[]>([]);
  const [texts, setTexts] = useState(false);
  const [video, setVideo] = useState(false);
  const [translator, setTranslator] = useState('');
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(false);

  const deskId = state.deskId, name = user?.name ?? '';
  useEffect(() => {
    if (!deskId) return;
    let open = true;
    setJoined(false);
    setError('');
    joinDesk(name).then(answer => { if (open) { setFull(answer.full); setClosed(answer.closed ?? []); setUsage(answer.usage); setTexts(answer.texts); setVideo(answer.video); setTranslator(answer.translator ? COMPANY[answer.translator] : ''); setJoined(true); } }).catch(failure => { if (open) setError(deskError(failure, t)); });
    return () => { open = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each account
  }, [deskId]);

  const change = async (status: RepStatus) => {
    setChanging(true);
    setError('');
    // Asked here, on a click, because browsers ignore the question otherwise.
    if (status === 'available' && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
    try { await setStatus(status); } catch (failure) { setError(deskError(failure, t)); } finally { setChanging(false); }
  };
  // Until the server has answered, nobody knows whether the AI is open for this account. A link to its page waits for that.
  const asked = params.get('tab') as Tab, withAi = usage !== null && usage.ai.stop !== 'closed';
  const tabs = ([
    ['desk', t('Calls', 'المكالمات')],
    ['pipeline', t('Pipeline', 'مسار المبيعات')],
    ['results', t('Results', 'النتائج')],
    ['coaching', t('Coaching', 'التدريب')],
    ['folder', t('Sales folder', 'مجلد المبيعات')],
    ['agent', t('AI assistant', 'المساعد الذكي')],
    ['settings', t('Settings', 'الإعدادات')],
    ['test', t('Connection test', 'اختبار الاتصال')],
  ] as [Tab, string][]).filter(([key]) => (key === 'agent' ? canManage && (withAi || !usage && asked === 'agent') : key === 'pipeline' ? canSeeCustomers : key === 'coaching' ? canManage || Boolean(state.desk?.recording.on) : canManage || key === 'desk' || key === 'test'));
  const tab = tabs.some(([key]) => key === asked) ? asked : 'desk';
  // Without an assistant nobody needs the text of a file, so nothing is read then.
  const reading = useFileReader(state.desk, canManage && withAi && usage.ai.stop !== 'off' && (tab === 'agent' || tab === 'folder' && Boolean(state.desk?.agent.on)));
  // On a phone the row of tabs is wider than the screen.
  const row = useRef<HTMLElement>(null);
  useEffect(() => { row.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [tab]);
  // Opened from an alert on a phone. The call can be over by the time the page is there.
  const alerted = params.get('call'), [late, setLate] = useState(false);
  const caught = Boolean(alerted) && (ringingForMe(state)?.id === alerted || myCall(state)?.id === alerted), ready = Boolean(mine) && state.desk !== undefined;
  useEffect(() => {
    if (!alerted || !ready) return;
    if (caught) { setLate(false); setParams({}, { replace: true }); return; }
    const timer = window.setTimeout(() => { setLate(true); setParams({}, { replace: true }); }, 2500);
    return () => window.clearTimeout(timer);
  }, [alerted, caught, ready, setParams]);
  const taking = mine?.receiving !== false && !full;
  const go = (key: Tab, part?: string) => setParams(key === 'desk' ? {} : { tab: key, ...(part && { part }) }, { replace: true });

  return (
    <div className="sac-page sdk-page sdk-main">
      <header className="sac-head">
        <div>
          <h1>AI Sales Agent</h1>
          <p>{t('Answer visitors the moment they press your button.', 'رد على الزوار لحظة ضغطهم على الزر.')}</p>
        </div>
        {mine && taking && tab !== 'desk' && <StatusSign status={mine.status} onOpen={() => go('desk')} />}
      </header>
      <nav ref={row} className="sdk-nav" aria-label="AI Sales Agent">
        {tabs.map(([key, label]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => go(key)}><Icon3D name={key === 'desk' ? 'calls' : key} size={30} />{label}</button>)}
      </nav>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {state.problem && !error && <p className="sac-error" role="alert">{t('The call desk could not load. Reload the page.', 'تعذر تحميل مكتب المكالمات. أعد تحميل الصفحة.')}</p>}
      {late && <p className="sdk-info" role="status">{t('This call is no longer waiting for you. You can see it in the list below.', 'هذه المكالمة لم تعد في انتظارك. يمكنك رؤيتها في القائمة أدناه.')}</p>}
      {mine && !taking && <p className="sdk-info">{full && !canManage ? t('This account has no more salesperson places, so calls do not ring for you.', 'لا توجد أماكن أخرى لموظفي المبيعات في هذا الحساب، لذلك لا ترن المكالمات لديك.') : t('Calls do not ring for you. A manager can turn them on in Settings, under Sales team.', 'المكالمات لا ترن لديك. يمكن للمدير تفعيلها من الإعدادات، في فريق المبيعات.')}</p>}
      {usage?.stop && <p className="sac-error" role="alert">{usage.stop === 'minutes' ? t('This month\'s minutes are used up, so visitors only see the other ways to reach you. Ask your admin for more.', 'انتهت دقائق هذا الشهر، لذلك يرى الزوار الطرق الأخرى للتواصل فقط. اطلب المزيد من المسؤول.') : t('The Communication Wallet is empty, so visitors only see the other ways to reach you. Top it up in Settings, Billing.', 'محفظة الاتصالات فارغة، لذلك يرى الزوار الطرق الأخرى للتواصل فقط. اشحنها من الإعدادات، الفواتير.')}</p>}
      {tab === 'test' ? <ConnectionTest /> : state.desk && (joined || mine) && (tab !== 'agent' || usage) ? <AiOpen value={withAi}>{
        tab === 'pipeline' ? <PipelineTab desk={state.desk} canMove={canWrite('crm')} /> : tab === 'folder' ? <FolderTab desk={state.desk} /> : tab === 'results' ? <ResultsTab desk={state.desk} /> : tab === 'coaching' ? <CoachingTab desk={state.desk} canManage={canManage} /> : tab === 'agent' ? <AgentTab desk={state.desk} usage={usage} reading={reading} onTests={(tryUsed, tryTimes) => setUsage(now => now && { ...now, ai: { ...now.ai, tryUsed, tryTimes } })} /> : tab === 'settings' ? <SettingsTab desk={state.desk} reps={state.reps} closed={closed} usage={usage} texts={texts} video={video} translator={translator} /> : <DeskTab canManage={canManage} onSettings={part => go('settings', part)} status={mine && taking && <StatusButtons status={mine.status} busy={changing} onChange={status => void change(status)} />} />
      }</AiOpen> : visiting ? <p className="sdk-info">{agency ? t('The switch to this account is not complete. Go back to your admin account and switch again.', 'لم يكتمل التبديل إلى هذا الحساب. ارجع إلى حساب المسؤول ثم بدّل مرة أخرى.') : t('You are looking at this account as an admin. Calls and settings open only for its own team.', 'أنت تتصفح هذا الحساب كمسؤول. المكالمات والإعدادات تفتح لفريق الحساب فقط.')}</p> : !error && !state.problem && <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p>}
    </div>
  );
}
