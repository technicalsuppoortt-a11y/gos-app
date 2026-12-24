import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, FolderOpen, Kanban, Loader2, Settings2, Sparkles, Video, Wifi } from 'lucide-react';
import type { RootState } from '../../store';
import { useWorkspaceAccess } from '../settings/useModuleAccess';
import { AgentTab } from './AgentTab';
import { ConnectionTest } from './ConnectionTest';
import { useCopy } from './copy';
import { joinDesk, me, setStatus, useDesk, type DeskUsage, type RepStatus } from './desk';
import { deskError } from './deskText';
import { DeskTab } from './DeskTab';
import { FolderTab } from './FolderTab';
import { PipelineTab } from './PipelineTab';
import { ResultsTab } from './ResultsTab';
import { SettingsTab } from './SettingsTab';
import './ai-sales-agent.css';
import './live.css';
import './desk.css';

type Tab = 'desk' | 'pipeline' | 'results' | 'folder' | 'agent' | 'settings' | 'test';

/** The call centre page. The ringing, the call itself and "I am here" live in SalesDeskHost, on every dashboard page. */
export function AISalesAgentPage() {
  const { t } = useCopy();
  const [params, setParams] = useSearchParams();
  const user = useSelector((state: RootState) => state.auth.user), visiting = useSelector((state: RootState) => Boolean(state.auth.impersonation));
  const { canAccess, canWrite } = useWorkspaceAccess(), canManage = canAccess('settings'), canSeeCustomers = canAccess('crm') || canAccess('contacts');
  const state = useDesk(), mine = me();
  const [joined, setJoined] = useState(false);
  const [full, setFull] = useState(false);
  const [usage, setUsage] = useState<DeskUsage | null>(null);
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(false);

  const deskId = state.deskId, name = user?.name ?? '';
  useEffect(() => {
    if (!deskId) return;
    let open = true;
    setJoined(false);
    setError('');
    joinDesk(name).then(answer => { if (open) { setFull(answer.full); setUsage(answer.usage); setJoined(true); } }).catch(failure => { if (open) setError(deskError(failure, t)); });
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
  const tabs = ([
    ['desk', t('Calls', 'المكالمات'), Video],
    ['pipeline', t('Pipeline', 'مسار المبيعات'), Kanban],
    ['results', t('Results', 'النتائج'), BarChart3],
    ['folder', t('Sales folder', 'مجلد المبيعات'), FolderOpen],
    ['agent', t('AI assistant', 'المساعد الذكي'), Sparkles],
    ['settings', t('Settings', 'الإعدادات'), Settings2],
    ['test', t('Connection test', 'اختبار الاتصال'), Wifi],
  ] as [Tab, string, typeof Video][]).filter(([key]) => (key === 'pipeline' ? canSeeCustomers : canManage || key === 'desk' || key === 'test'));
  const asked = params.get('tab') as Tab, tab = tabs.some(([key]) => key === asked) ? asked : 'desk';
  const taking = mine?.receiving !== false && !full;
  const statuses: [RepStatus, string][] = [['available', t('Available', 'متاح')], ['break', t('Break', 'استراحة')], ['offline', t('Off', 'غير متاح')]];

  return (
    <div className="sac-page sdk-page">
      <header className="sac-head">
        <div>
          <h1>AI Sales Agent</h1>
          <p>{t('Answer visitors the moment they press your button.', 'رد على الزوار لحظة ضغطهم على الزر.')}</p>
        </div>
        {mine && taking && <div className="sdk-status" role="radiogroup" aria-label={t('Your status', 'حالتك')}>
          {statuses.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={mine.status === key} data-status={key} disabled={changing} onClick={() => void change(key)}>{label}</button>)}
        </div>}
      </header>
      <nav className="sdk-nav" aria-label="AI Sales Agent">
        {tabs.map(([key, label, Icon]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => setParams(key === 'desk' ? {} : { tab: key }, { replace: true })}><Icon size={16} />{label}</button>)}
      </nav>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {state.problem && !error && <p className="sac-error" role="alert">{t('The call desk could not load. Reload the page.', 'تعذر تحميل مكتب المكالمات. أعد تحميل الصفحة.')}</p>}
      {mine && !taking && <p className="sdk-info">{full && !canManage ? t('This account has no more salesperson places, so calls do not ring for you.', 'لا توجد أماكن أخرى لموظفي المبيعات في هذا الحساب، لذلك لا ترن المكالمات لديك.') : t('Calls do not ring for you. A manager can turn them on in Settings, under Sales team.', 'المكالمات لا ترن لديك. يمكن للمدير تفعيلها من الإعدادات، في فريق المبيعات.')}</p>}
      {usage?.stop && <p className="sac-error" role="alert">{usage.stop === 'minutes' ? t('This month\'s minutes are used up, so visitors only see the other ways to reach you. Ask your admin for more.', 'انتهت دقائق هذا الشهر، لذلك يرى الزوار الطرق الأخرى للتواصل فقط. اطلب المزيد من المسؤول.') : t('The Communication Wallet is empty, so visitors only see the other ways to reach you. Top it up in Settings, Billing.', 'محفظة الاتصالات فارغة، لذلك يرى الزوار الطرق الأخرى للتواصل فقط. اشحنها من الإعدادات، الفواتير.')}</p>}
      {tab === 'test' ? <ConnectionTest /> : state.desk && (joined || mine) ? (
        tab === 'pipeline' ? <PipelineTab desk={state.desk} canMove={canWrite('crm')} /> : tab === 'folder' ? <FolderTab desk={state.desk} /> : tab === 'results' ? <ResultsTab desk={state.desk} /> : tab === 'agent' ? <AgentTab desk={state.desk} usage={usage} /> : tab === 'settings' ? <SettingsTab desk={state.desk} reps={state.reps} usage={usage} /> : <DeskTab canManage={canManage} />
      ) : visiting ? <p className="sdk-info">{t('You are looking at this account as an admin. Calls and settings open only for its own team.', 'أنت تتصفح هذا الحساب كمسؤول. المكالمات والإعدادات تفتح لفريق الحساب فقط.')}</p> : !error && !state.problem && <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p>}
    </div>
  );
}
