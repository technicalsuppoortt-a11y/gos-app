import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Brain,
  Check,
  Globe,
  Pause,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { gosApi } from '../../backend/gosApi';
import { localizePair, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import './ask-upklick-brain.css';

type BrainTab = 'tasks' | 'insights' | 'memory' | 'integrations';

export function AskUpklickBrainPanel({
  onClose,
  onBadgeChange,
}: {
  onClose?: () => void;
  onBadgeChange?: (count: number) => void;
}) {
  const language = useUILanguage();
  const isAr = language.startsWith('ar');
  const [tab, setTab] = useState<BrainTab>('tasks');
  const [loading, setLoading] = useState(false);

  const [tasks, setTasks] = useState<any[]>([]);
  const [insights, setInsights] = useState<any[]>([]);
  const [memories, setMemories] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<Record<string, any>>({});
  const [sessions, setSessions] = useState<any[]>([]);

  const [memLayer, setMemLayer] = useState<'business' | 'personal' | 'project' | 'operational'>('business');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [browserUrl, setBrowserUrl] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, iRes, mRes, intRes, bRes] = await Promise.allSettled([
        gosApi.brainTasks(),
        gosApi.brainInsights(),
        gosApi.brainMemories(),
        gosApi.aiIntegrations(),
        gosApi.brainBrowserSessions(),
      ]);
      const nextTasks = tRes.status === 'fulfilled' ? (tRes.value.tasks || []) : [];
      const nextInsights = iRes.status === 'fulfilled' ? (iRes.value.insights || []) : [];
      setTasks(nextTasks);
      setInsights(nextInsights);
      if (mRes.status === 'fulfilled') setMemories(mRes.value.memories || []);
      if (intRes.status === 'fulfilled') setIntegrations(intRes.value.integrations || {});
      if (bRes.status === 'fulfilled') setSessions(bRes.value.sessions || []);

      const pendingApprovals = nextTasks.reduce(
        (acc: number, t: any) => acc + (t.approvals || []).filter((a: any) => a.status === 'pending').length,
        0,
      );
      const unreadInsights = nextInsights.filter((i: any) => i.status === 'unread').length;
      onBadgeChange?.(pendingApprovals + unreadInsights);
    } finally {
      setLoading(false);
    }
  }, [onBadgeChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAction = async (fn: () => Promise<unknown>, okMsg: string) => {
    try {
      await fn();
      showToast.success(okMsg);
      await loadAll();
    } catch (err: any) {
      showToast.error(err?.message || localizePair(['Action failed', 'فشل تنفيذ الإجراء'], language));
    }
  };

  const pendingApprovalsCount = tasks.reduce(
    (acc, t) => acc + (t.approvals || []).filter((a: any) => a.status === 'pending').length,
    0,
  );
  const unreadInsightsCount = insights.filter(i => i.status === 'unread').length;

  return (
    <aside className="au-brain-panel" dir={isAr ? 'rtl' : 'ltr'}>
      <header className="au-brain-head">
        <h3>
          <Brain size={16} />
          {localizePair(['Ask UpKlick Control', 'مركز تحكم Ask UpKlick'], language)}
        </h3>
        <div className="au-brain-actions">
          <button type="button" className="au-brain-btn" onClick={() => void loadAll()} disabled={loading} aria-label="Refresh">
            <RefreshCw size={13} />
          </button>
          {onClose && (
            <button type="button" className="au-brain-btn" onClick={onClose} aria-label="Close">
              <X size={13} />
            </button>
          )}
        </div>
      </header>

      <nav className="au-brain-tabs">
        <button type="button" className={`au-brain-tab${tab === 'tasks' ? ' is-active' : ''}`} onClick={() => setTab('tasks')}>
          <Activity size={14} />
          <span>{localizePair(['Tasks', 'المهام'], language)}{pendingApprovalsCount > 0 ? ` (${pendingApprovalsCount})` : ''}</span>
        </button>
        <button type="button" className={`au-brain-tab${tab === 'insights' ? ' is-active' : ''}`} onClick={() => setTab('insights')}>
          <ShieldAlert size={14} />
          <span>{localizePair(['Alerts', 'التنبيهات'], language)}{unreadInsightsCount > 0 ? ` (${unreadInsightsCount})` : ''}</span>
        </button>
        <button type="button" className={`au-brain-tab${tab === 'memory' ? ' is-active' : ''}`} onClick={() => setTab('memory')}>
          <Brain size={14} />
          <span>{localizePair(['Memory', 'الذاكرة'], language)}</span>
        </button>
        <button type="button" className={`au-brain-tab${tab === 'integrations' ? ' is-active' : ''}`} onClick={() => setTab('integrations')}>
          <PlugZap size={14} />
          <span>{localizePair(['Links', 'الربط'], language)}</span>
        </button>
      </nav>

      <div className="au-brain-body">
        {tab === 'tasks' && (
          <>
            {tasks.length === 0 && (
              <div className="au-brain-empty">
                {localizePair(['No multi-step tasks yet.', 'لا توجد مهام متعددة الخطوات بعد.'], language)}
              </div>
            )}
            {tasks.map(task => (
              <div key={task.id} className="au-brain-card">
                <div className="au-brain-card-head">
                  <strong style={{ fontSize: 12 }}>{task.title}</strong>
                  <span className={`au-brain-badge${task.status === 'waiting_for_approval' ? ' is-warn' : task.status === 'completed' ? ' is-ok' : task.status === 'failed' ? ' is-danger' : ''}`}>
                    {task.status} · {task.progress ?? 0}%
                  </span>
                </div>
                <div className="au-brain-progress"><span style={{ width: `${Math.min(100, Number(task.progress) || 0)}%` }} /></div>
                {(task.approvals || []).filter((a: any) => a.status === 'pending').map((approval: any) => (
                  <div key={approval.id} style={{ borderTop: '1px solid rgba(148,163,184,.2)', paddingTop: 6 }}>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>{approval.title}</div>
                    <div style={{ fontSize: 11, opacity: 0.78, marginBottom: 6 }}>{approval.summary}</div>
                    <div className="au-brain-actions">
                      <button
                        type="button"
                        className="au-brain-btn is-primary"
                        onClick={() => void handleAction(() => gosApi.approveBrainTaskStep(task.id, approval.id), localizePair(['Approved and resumed', 'تمت الموافقة والاستئناف'], language))}
                      >
                        <Check size={12} /> {localizePair(['Approve', 'موافقة'], language)}
                      </button>
                      <button
                        type="button"
                        className="au-brain-btn is-danger"
                        onClick={() => void handleAction(() => gosApi.rejectBrainTaskStep(task.id, approval.id), localizePair(['Rejected', 'تم الرفض'], language))}
                      >
                        <X size={12} /> {localizePair(['Reject', 'رفض'], language)}
                      </button>
                    </div>
                  </div>
                ))}
                {!['completed', 'cancelled'].includes(task.status) && (
                  <div className="au-brain-actions">
                    {task.paused_at ? (
                      <button type="button" className="au-brain-btn" onClick={() => void handleAction(() => gosApi.resumeBrainTask(task.id), localizePair(['Task resumed', 'تم استئناف المهمة'], language))}>
                        <Play size={12} /> {localizePair(['Resume', 'استئناف'], language)}
                      </button>
                    ) : (
                      <button type="button" className="au-brain-btn" onClick={() => void handleAction(() => gosApi.pauseBrainTask(task.id), localizePair(['Task paused', 'تم إيقاف المهمة مؤقتاً'], language))}>
                        <Pause size={12} /> {localizePair(['Pause', 'إيقاف مؤقت'], language)}
                      </button>
                    )}
                    <button type="button" className="au-brain-btn is-danger" onClick={() => void handleAction(() => gosApi.cancelBrainTask(task.id), localizePair(['Task cancelled', 'تم إلغاء المهمة'], language))}>
                      <Square size={12} /> {localizePair(['Stop', 'إيقاف'], language)}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </>
        )}

        {tab === 'insights' && (
          <>
            <div className="au-brain-actions">
              <button type="button" className="au-brain-btn is-primary" onClick={() => void handleAction(() => gosApi.runBrainReview('daily'), localizePair(['Daily review updated', 'تم تحديث المراجعة اليومية'], language))}>
                <RefreshCw size={12} /> {localizePair(['Run Daily Review', 'مراجعة يومية'], language)}
              </button>
              <button type="button" className="au-brain-btn" onClick={() => void handleAction(() => gosApi.runBrainReview('weekly'), localizePair(['Weekly review updated', 'تم تحديث المراجعة الأسبوعية'], language))}>
                {localizePair(['Weekly Review', 'مراجعة أسبوعية'], language)}
              </button>
            </div>
            {insights.length === 0 && (
              <div className="au-brain-empty">
                {localizePair(['Run a review to discover actionable business insights.', 'شغّل المراجعة لاكتشاف فرص ومشكلات حقيقية في بياناتك.'], language)}
              </div>
            )}
            {insights.map(ins => (
              <div key={ins.id} className="au-brain-card">
                <div className="au-brain-card-head">
                  <strong style={{ fontSize: 12 }}>{isAr ? ins.title_ar : ins.title_en}</strong>
                  <span className={`au-brain-badge${ins.severity === 'critical' ? ' is-danger' : ins.severity === 'warning' ? ' is-warn' : ''}`}>{ins.severity}</span>
                </div>
                <div style={{ fontSize: 11, opacity: 0.85 }}>{isAr ? ins.problem_ar : ins.problem_en}</div>
                <div style={{ fontSize: 11, opacity: 0.7 }}>{isAr ? ins.expected_impact_ar : ins.expected_impact_en}</div>
                {ins.status !== 'acted' && ins.status !== 'dismissed' && (
                  <div className="au-brain-actions">
                    <button type="button" className="au-brain-btn is-primary" onClick={() => void handleAction(() => gosApi.actOnBrainInsight(ins.id), localizePair(['Task created from insight', 'تم تحويل التنبيه إلى مهمة'], language))}>
                      <Check size={12} /> {localizePair(['Create Task', 'نفّذ كمهمة'], language)}
                    </button>
                    <button type="button" className="au-brain-btn" onClick={() => void handleAction(() => gosApi.dismissBrainInsight(ins.id), localizePair(['Dismissed', 'تم التجاهل'], language))}>
                      {localizePair(['Dismiss', 'تجاهل'], language)}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </>
        )}

        {tab === 'memory' && (
          <>
            <form
              className="au-brain-card au-brain-form"
              onSubmit={e => {
                e.preventDefault();
                if (!memTitle.trim() || !memContent.trim()) return;
                void handleAction(
                  async () => {
                    await gosApi.saveBrainMemory({ layer: memLayer, title: memTitle.trim(), content: memContent.trim() });
                    setMemTitle('');
                    setMemContent('');
                  },
                  localizePair(['Memory saved', 'تم حفظ الذاكرة'], language),
                );
              }}
            >
              <select value={memLayer} onChange={e => setMemLayer(e.target.value as any)}>
                <option value="business">{localizePair(['Business Memory', 'ذاكرة البيزنس'], language)}</option>
                <option value="personal">{localizePair(['Personal Memory', 'الذاكرة الشخصية'], language)}</option>
                <option value="project">{localizePair(['Project Memory', 'ذاكرة المشاريع'], language)}</option>
                <option value="operational">{localizePair(['Operational Memory', 'الذاكرة التشغيلية'], language)}</option>
              </select>
              <input placeholder={localizePair(['Title', 'العنوان'], language)} value={memTitle} onChange={e => setMemTitle(e.target.value)} />
              <textarea rows={2} placeholder={localizePair(['Fact, brand rule, or preference…', 'معلومة أو قاعدة براند أو تفضيل…'], language)} value={memContent} onChange={e => setMemContent(e.target.value)} />
              <button type="submit" className="au-brain-btn is-primary">
                <Plus size={12} /> {localizePair(['Save Memory', 'حفظ'], language)}
              </button>
            </form>
            {memories.map(m => (
              <div key={m.id} className="au-brain-card">
                <div className="au-brain-card-head">
                  <strong style={{ fontSize: 12 }}>{m.title}</strong>
                  <span className="au-brain-badge">{m.layer}</span>
                </div>
                <div style={{ fontSize: 11, opacity: 0.85 }}>{m.content}</div>
                <div className="au-brain-actions">
                  <button type="button" className="au-brain-btn is-danger" onClick={() => void handleAction(() => gosApi.deleteBrainMemory(m.id), localizePair(['Memory removed', 'تم الحذف'], language))}>
                    <Trash2 size={12} /> {localizePair(['Delete', 'حذف'], language)}
                  </button>
                </div>
              </div>
            ))}
          </>
        )}

        {tab === 'integrations' && (
          <>
            <div className="au-brain-card">
              <div className="au-brain-card-head">
                <strong style={{ fontSize: 12 }}>Google Workspace (Gmail · Calendar · Drive)</strong>
                <span className={`au-brain-badge${integrations.google_workspace?.connected ? ' is-ok' : ' is-warn'}`}>
                  {integrations.google_workspace?.status || 'disconnected'}
                </span>
              </div>
              <div className="au-brain-actions">
                {!integrations.google_workspace?.connected ? (
                  <button
                    type="button"
                    className="au-brain-btn is-primary"
                    onClick={() => void handleAction(async () => {
                      const res = await gosApi.startGoogleIntegration();
                      if (res.url) window.location.assign(res.url);
                    }, localizePair(['Opening Google sign-in…', 'جاري فتح ربط Google…'], language))}
                  >
                    <PlugZap size={12} /> {localizePair(['Connect Google', 'ربط Google'], language)}
                  </button>
                ) : (
                  <>
                    <button type="button" className="au-brain-btn" onClick={() => void handleAction(() => gosApi.testAiIntegration('google_workspace'), localizePair(['Connection verified', 'تم التحقق من الربط'], language))}>
                      {localizePair(['Test', 'اختبار'], language)}
                    </button>
                    <button type="button" className="au-brain-btn is-danger" onClick={() => void handleAction(() => gosApi.disconnectAiIntegration('google_workspace'), localizePair(['Disconnected', 'تم فصل الربط'], language))}>
                      {localizePair(['Disconnect', 'فصل'], language)}
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="au-brain-card">
              <div className="au-brain-card-head">
                <strong style={{ fontSize: 12 }}>Meta Ads</strong>
                <span className={`au-brain-badge${integrations.meta_ads?.connected ? ' is-ok' : ' is-warn'}`}>
                  {integrations.meta_ads?.status || 'disconnected'}
                </span>
              </div>
              <div style={{ fontSize: 11, opacity: 0.78 }}>
                {localizePair(['Accounts linked:', 'الحسابات المربوطة:'], language)} {integrations.meta_ads?.accounts_count ?? 0}
              </div>
            </div>

            <div className="au-brain-card au-brain-form">
              <div className="au-brain-card-head">
                <strong style={{ fontSize: 12 }}><Globe size={13} style={{ verticalAlign: 'middle' }} /> {localizePair(['Cloud Browser & Computer Use', 'المتصفح السحابي والتحكم'], language)}</strong>
              </div>
              <input placeholder="https://example.com" value={browserUrl} onChange={e => setBrowserUrl(e.target.value)} />
              <div className="au-brain-actions">
                <button type="button" className="au-brain-btn is-primary" onClick={() => void handleAction(() => gosApi.createBrowserSession({ mode: 'cloud_browser', target_url: browserUrl || undefined }), localizePair(['Cloud browser session started', 'تم تشغيل جلسة المتصفح السحابي'], language))}>
                  {localizePair(['Cloud Browser', 'متصفح سحابي'], language)}
                </button>
                <button type="button" className="au-brain-btn" onClick={() => void handleAction(() => gosApi.createBrowserSession({ mode: 'user_computer', target_url: browserUrl || undefined }), localizePair(['Requested computer permission', 'تم طلب صلاحية الجهاز'], language))}>
                  {localizePair(['User Computer', 'جهازي'], language)}
                </button>
              </div>
              {sessions.map(s => (
                <div key={s.id} style={{ borderTop: '1px solid rgba(148,163,184,.2)', paddingTop: 6, fontSize: 11 }}>
                  <div className="au-brain-card-head">
                    <span>{s.mode} · {s.current_step}</span>
                    <span className="au-brain-badge">{s.status}</span>
                  </div>
                  <div className="au-brain-actions" style={{ marginTop: 4 }}>
                    {s.status === 'pending_permission' && (
                      <button type="button" className="au-brain-btn is-primary" onClick={() => void handleAction(() => gosApi.grantBrowserSession(s.id), localizePair(['Permission granted', 'تم منح الصلاحية'], language))}>
                        {localizePair(['Grant', 'منح الصلاحية'], language)}
                      </button>
                    )}
                    {!['stopped', 'revoked', 'completed'].includes(s.status) && (
                      <button type="button" className="au-brain-btn is-danger" onClick={() => void handleAction(() => gosApi.stopBrowserSession(s.id), localizePair(['Stopped', 'تم الإيقاف'], language))}>
                        {localizePair(['Stop', 'إيقاف'], language)}
                      </button>
                    )}
                    {s.permission_granted && s.status !== 'revoked' && (
                      <button type="button" className="au-brain-btn is-danger" onClick={() => void handleAction(() => gosApi.revokeBrowserSession(s.id), localizePair(['Revoked', 'تم إلغاء الصلاحية'], language))}>
                        {localizePair(['Revoke', 'إلغاء الصلاحية'], language)}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
