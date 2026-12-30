import { useState } from 'react';
import { ArrowUp, ExternalLink, LoaderCircle, Sparkles } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { gosApi } from '../../backend/gosApi';
import { localizePair, useUILanguage } from '../../i18n/display';
import { AskUpklickBrainPanel } from './AskUpklickBrainPanel';
import './ask-upklick-brain.css';

export function AskUpklickGlobalDrawer() {
  const language = useUILanguage();
  const isAr = language.startsWith('ar');
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [badge, setBadge] = useState(0);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickReply, setQuickReply] = useState<{ text: string; citations?: Array<{ title: string; url: string }> } | null>(null);

  if (location.pathname.startsWith('/dashboard/copilot')) {
    return null;
  }

  const sendQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickPrompt.trim();
    if (!text || quickBusy) return;
    setQuickBusy(true);
    try {
      const res = await gosApi.copilot({ text, uiLanguage: language });
      setQuickReply({
        text: String((res as any)?.text || ''),
        citations: Array.isArray((res as any)?.citations) ? (res as any).citations : undefined,
      });
      setQuickPrompt('');
    } catch (err: any) {
      setQuickReply({ text: err?.message || localizePair(['Could not reach Ask UpKlick right now.', 'تعذر الاتصال بـ Ask UpKlick الآن.'], language) });
    } finally {
      setQuickBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="au-global-fab" onClick={() => setOpen(true)}>
        <Sparkles size={15} />
        <span>{localizePair(['Ask UpKlick', 'اسأل UpKlick'], language)}</span>
        {badge > 0 && <span className="au-brain-badge" style={{ background: '#fff', color: '#6d28d9' }}>{badge}</span>}
      </button>

      {open && (
        <div className="au-global-drawer-backdrop" onClick={() => setOpen(false)} dir={isAr ? 'rtl' : 'ltr'}>
          <div className="au-global-drawer" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid rgba(148,163,184,.2)' }}>
              <button
                type="button"
                className="au-brain-btn is-primary"
                onClick={() => {
                  setOpen(false);
                  navigate('/dashboard/copilot');
                }}
              >
                <ExternalLink size={12} /> {localizePair(['Open full Ask UpKlick', 'فتح Ask UpKlick بالكامل'], language)}
              </button>
            </div>
            <form className="au-quick-chat" onSubmit={e => void sendQuick(e)}>
              <div className="au-quick-chat-row">
                <input
                  value={quickPrompt}
                  onChange={e => setQuickPrompt(e.target.value)}
                  placeholder={localizePair(['Ask anything or trigger an action…', 'اسأل أي شيء أو اطلب تنفيذ مهمة…'], language)}
                  disabled={quickBusy}
                />
                <button type="submit" className="au-brain-btn is-primary" disabled={quickBusy || !quickPrompt.trim()} aria-label="Send">
                  {quickBusy ? <LoaderCircle size={13} className="ai-spinner" /> : <ArrowUp size={13} />}
                </button>
              </div>
              {quickReply && (
                <div className="au-quick-reply">
                  <p>{quickReply.text}</p>
                  {quickReply.citations && quickReply.citations.length > 0 && (
                    <div className="au-inline-citations">
                      {quickReply.citations.slice(0, 4).map((c, idx) => (
                        <a key={idx} href={c.url} target="_blank" rel="noopener noreferrer" className="au-citation-chip">
                          {c.title || c.url}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </form>
            <AskUpklickBrainPanel onClose={() => setOpen(false)} onBadgeChange={setBadge} />
          </div>
        </div>
      )}
    </>
  );
}
