import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bot, CheckCircle2, FileText, Landmark, Megaphone, MessageCircle, PanelsTopLeft, PlugZap, RefreshCw, Save, ShieldCheck, Sparkles, Workflow } from 'lucide-react';
import { gosRequest } from '../../backend/gosApi';
import { translateText as t, localizePair, useUILanguage } from '../../i18n/display';
import './admin-workspace.css';
import './ai-agents.css';

const AGENTS = {
  finance: { icon: Landmark, title: 'AI Accountant', about: 'Finance reports, plans and drafts.' },
  assistant: { icon: Sparkles, title: 'System assistant', about: 'The Ask Upklick chat.' },
  followup: { icon: MessageCircle, title: 'Customer replies and follow-up', about: 'Answers customers and writes follow-up messages.' },
  content: { icon: FileText, title: 'Content agent', about: 'Plans and writes Facebook and Instagram posts.' },
  funnels: { icon: PanelsTopLeft, title: 'Funnel and website builder', about: 'Designs pages from a description.' },
  flows: { icon: Workflow, title: 'Automation builder', about: 'Drafts automation flows.' },
  ads: { icon: Megaphone, title: 'Ads agent', about: 'Manages Meta ad campaigns.' },
} as const;

const RESULTS: Record<string, string> = {
  ok: 'Connected. The key works and the model is available.',
  key_rejected: 'OpenAI rejected the key.',
  model_unavailable: 'This key cannot use this model.',
  ai_disabled: 'This agent is switched off.',
  ai_not_configured: 'There is no usable key.',
  ai_unavailable: 'OpenAI did not respond. Try again.',
};

type Agent = {
  id: keyof typeof AGENTS;
  enabled: boolean;
  ready: boolean;
  model: string | null;
  default_model: string;
  effective_model?: string;
  deprecated_model?: boolean;
  instructions: string;
  has_key: boolean;
  key_unreadable: boolean;
};
type Settings = { agents: Agent[]; server_key: boolean };
type Message = { ok: boolean; text: string };

const PATH = '/platform/ai-agents';

function AgentCard({ agent, serverKey, onSaved }: { agent: Agent; serverKey: boolean; onSaved: (next: Settings) => void }) {
  const { icon: Icon, title, about } = AGENTS[agent.id];
  const [enabled, setEnabled] = useState(agent.enabled);
  const [model, setModel] = useState(agent.model ?? '');
  const [instructions, setInstructions] = useState(agent.instructions);
  const [key, setKey] = useState('');
  const [removeKey, setRemoveKey] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'test'>('');
  const [message, setMessage] = useState<Message | null>(null);
  const dirty = enabled !== agent.enabled || model.trim() !== (agent.model ?? '') || instructions.trim() !== agent.instructions || key.trim() !== '' || removeKey;
  const state = !agent.enabled ? 'Off' : agent.ready ? 'Key added' : 'Needs a key';

  const run = async (kind: 'save' | 'test', work: () => Promise<Message>) => {
    setBusy(kind);
    setMessage(null);
    try {
      setMessage(await work());
    } catch (error) {
      setMessage({ ok: false, text: (error as Error).message });
    } finally {
      setBusy('');
    }
  };
  const save = () => run('save', async () => {
    const body = { enabled, model: model.trim(), instructions: instructions.trim(), key: key.trim(), remove_key: removeKey };
    onSaved(await gosRequest<Settings>(`${PATH}/${agent.id}`, { method: 'PUT', body }));
    setKey('');
    setRemoveKey(false);
    return { ok: true, text: 'Saved. It applies to the next message.' };
  });
  const test = () => run('test', async () => {
    const { result } = await gosRequest<{ result: string }>(`${PATH}/${agent.id}/test`, { method: 'POST' });
    return { ok: result === 'ok', text: RESULTS[result] ?? RESULTS.ai_unavailable };
  });

  return (
    <form className="saw-panel saw-meta-panel aia-card" aria-label={t(title)} onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className="saw-meta-panel-head">
        <div className="saw-meta-title-group">
          <span className="saw-meta-icon"><Icon size={19} /></span>
          <div className="saw-meta-title-copy">
            <h2>{t(title)}</h2>
            <p>{t(about)}</p>
          </div>
        </div>
        <span className={`saw-badge ${agent.enabled && agent.ready ? 'saw-connected' : agent.enabled ? 'saw-pending' : ''}`}>{t(state)}</span>
      </div>

      <label className="saw-switch-row aia-switch">
        <span><b>{t('Agent is on')}</b><small>{t('When it is off, nothing is sent to the AI.')}</small></span>
        <input type="checkbox" role="switch" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
      </label>
      <label className="saw-meta-field">
        <span className="saw-meta-field-label">{t('AI model')}</span>
        <input dir="ltr" autoComplete="off" maxLength={80} placeholder={agent.default_model} value={model} onChange={event => setModel(event.target.value)} />
        <span className="saw-meta-field-hint">
          {localizePair([
            'Leave empty to use default. Recommended GPT-6 tiers: gpt-6-luna (fast), gpt-6.1-terra (balanced), gpt-6.2-sol (deep).',
            'اتركه فارغاً لاستخدام النموذج الافتراضي. فئات GPT-6 الموصى بها: gpt-6-luna (سريع)، gpt-6.1-terra (متوازن)، gpt-6.2-sol (عميق).',
          ])}
        </span>
        {agent.deprecated_model && agent.effective_model && (
          <div className="saw-warning" role="status">
            <AlertTriangle size={15} />
            <span>
              {localizePair([
                `This legacy model is retired by OpenAI on Jan 14, 2027. Requests are automatically routed to ${agent.effective_model}.`,
                `سيتم إيقاف هذا النموذج القديم من OpenAI في 14 يناير 2027. يتم توجيه الطلبات تلقائياً إلى ${agent.effective_model}.`,
              ])}
            </span>
          </div>
        )}
      </label>
      <div className="saw-meta-field">
        <label className="saw-meta-field-label" htmlFor={`aia-key-${agent.id}`}>{t('Its own OpenAI key')}</label>
        <input id={`aia-key-${agent.id}`} dir="ltr" type="password" autoComplete="new-password" maxLength={255} disabled={removeKey} placeholder={agent.has_key ? '••••••••' : ''} value={key} onChange={event => setKey(event.target.value)} />
        <span className={agent.key_unreadable ? 'saw-meta-field-hint aia-bad' : 'saw-meta-field-hint'}>
          {t(agent.key_unreadable ? 'The saved key cannot be read. Enter it again.' : agent.has_key ? 'A key is saved. Leave it empty to keep it.' : serverKey ? 'Empty: it uses the server key.' : 'Empty: the server has no key either.')}
        </span>
        {agent.has_key && (
          <label className="aia-check">
            <input type="checkbox" checked={removeKey} onChange={event => { setRemoveKey(event.target.checked); setKey(''); }} />
            {t('Remove this key when I save')}
          </label>
        )}
      </div>
      <label className="saw-meta-field">
        <span className="saw-meta-field-label">{t('Extra instructions')}</span>
        <textarea dir="auto" rows={3} maxLength={2000} value={instructions} onChange={event => setInstructions(event.target.value)} />
      </label>

      {message && (
        <div className={message.ok ? 'saw-notice' : 'saw-warning'} role={message.ok ? 'status' : 'alert'}>
          {message.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{t(message.text)}</span>
        </div>
      )}
      <div className="saw-actions aia-actions">
        <button type="submit" className="saw-primary" disabled={!dirty || busy !== ''}><Save size={15} />{t(busy === 'save' ? 'Saving…' : 'Save')}</button>
        <button type="button" disabled={dirty || busy !== ''} title={dirty ? t('Save first') : undefined} onClick={() => void test()}><PlugZap size={15} />{t(busy === 'test' ? 'Checking…' : 'Test connection')}</button>
      </div>
    </form>
  );
}

/** Model, key and instructions of every AI agent. Only the super admin sees this page. */
export function AiAgentsPage() {
  useUILanguage();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setSettings(await gosRequest<Settings>(PATH, { method: 'GET' }));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <main className="saw-workspace">
      <header className="saw-heading">
        <div>
          <h1>{t('AI agents')}</h1>
          <p>{t('Each agent has its own model, key and instructions. Changing one never changes another.')}</p>
        </div>
      </header>
      {error && (
        <div className="saw-warning" role="alert">
          <AlertTriangle size={16} /><span>{t(error)}</span>
          <button type="button" onClick={() => void load()}><RefreshCw size={13} />{t('Try again')}</button>
        </div>
      )}
      {!settings && !error && <p role="status"><Bot size={16} /> {t('Loading…')}</p>}
      {settings && (
        <>
          <section className="saw-panel aia-privacy">
            <ShieldCheck size={22} />
            <div>
              <h2>{t('Personal data is hidden before it is sent')}</h2>
              <p>{t('Emails, phone numbers, bank cards and IBANs are replaced with codes for every agent below except the ads agent. The accountant, the system assistant and follow-up messages also hide the names already on record. The real values return in the answer.')}</p>
              <p>{t('Still sent as they are: a new name typed in a chat, names inside customer conversations, and voice recordings.')}</p>
            </div>
          </section>
          <div className="saw-meta-channels-grid">
            {settings.agents.filter(agent => agent.id in AGENTS).map(agent => (
              <AgentCard key={agent.id} agent={agent} serverKey={settings.server_key} onSaved={setSettings} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
