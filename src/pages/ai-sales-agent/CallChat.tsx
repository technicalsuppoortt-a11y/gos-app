import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Languages, Loader2, Send } from 'lucide-react';
import type { ChatMessage } from './callStore';
import { useCopy } from './copy';
import type { ChatTranslation } from './chatTranslation';
import { secureUrl } from './format';
import { COMPANY } from './voiceLine';

function withLinks(text: string) {
  return text.split(/(https:\/\/[^\s<>"']+)/g).map((part, index) => {
    const address = index % 2 ? secureUrl(part) : '';
    return address ? <a key={index} href={address} target="_blank" rel="noopener noreferrer">{part}</a> : part;
  });
}

/** Which way the reader gets the other language, with the choice to see only what was written. */
function TranslationBar({ translation }: { translation: ChatTranslation }) {
  const { t } = useCopy();
  const { state, by, percent } = translation;
  if (state === 'none') return null;
  const company = by === 'device' ? '' : COMPANY[by];
  return (
    <div className="slv-translate" role="status">
      <Languages size={16} aria-hidden="true" />
      {state === 'loading' ? <span>{t('Getting the language ready… {percent}%', 'جارٍ تجهيز اللغة… {percent}%', { percent })}</span>
        : state === 'on' ? <span>{company ? t('Translated by {company}. Check prices in the original.', 'الترجمة بواسطة {company}. راجع الأسعار في النص الأصلي.', { company }) : t('Translated on this device. Check prices in the original.', 'الترجمة على هذا الجهاز. راجع الأسعار في النص الأصلي.')}</span>
          : <span>{state === 'hidden' ? t('Showing only the original', 'يظهر النص الأصلي فقط') : company ? t('Read this in your language. {company} translates the messages.', 'اقرأها بلغتك. تترجم {company} الرسائل.', { company }) : t('Read this in your language. Your browser translates it on this device.', 'اقرأها بلغتك. يترجمها متصفحك على هذا الجهاز.')}</span>}
      {state === 'loading' ? <Loader2 size={16} className="sac-spin" /> : <button type="button" onClick={state === 'on' ? translation.hide : translation.start}>{state === 'on' ? t('Original only', 'الأصل فقط') : t('Translate', 'ترجمة')}</button>}
    </div>
  );
}

export function CallChat({ messages, me, otherName, onSend, autoFocus, translation }: { messages: ChatMessage[]; me: ChatMessage['from']; otherName: string; onSend: (text: string) => Promise<unknown>; autoFocus?: boolean; translation?: ChatTranslation }) {
  const { t } = useCopy();
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const read = messages.filter(message => translation?.of(message)).length;
  useEffect(() => { const box = list.current; if (box) box.scrollTop = box.scrollHeight; }, [messages, read]);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const words = text.trim();
    if (!words) return;
    setText('');
    setFailed(false);
    try { await onSend(words); } catch { setText(words); setFailed(true); }
  };
  return (
    <div className="slv-chat">
      <div className="slv-messages" ref={list} role="log" aria-label={t('Chat', 'المحادثة')}>
        {!messages.length && <p className="slv-empty">{t('Write to {name} here.', 'اكتب إلى {name} هنا.', { name: otherName })}</p>}
        {messages.map(message => { const inMine = translation?.of(message); return inMine && inMine !== message.text
          ? <p key={message.id} data-translated="true"><span dir="auto">{withLinks(inMine)}</span><small dir="auto">{withLinks(message.text)}</small></p>
          : <p key={message.id} data-mine={message.from === me} dir="auto">{withLinks(message.text)}{inMine === '' && <small>{t('Not translated, because a number or link could change.', 'لم تُترجم لأن رقمًا أو رابطًا قد يتغير.')}</small>}</p>; })}
      </div>
      {translation && <TranslationBar translation={translation} />}
      {failed && <p className="sac-error" role="alert">{t('The message was not sent. Try again.', 'لم تُرسل الرسالة. حاول مرة أخرى.')}</p>}
      <form onSubmit={event => void send(event)}>
        <input value={text} maxLength={1000} autoFocus={autoFocus} dir="auto" placeholder={t('Write a message', 'اكتب رسالة')} aria-label={t('Write a message', 'اكتب رسالة')} onChange={event => setText(event.target.value)} />
        <button type="submit" aria-label={t('Send', 'إرسال')} disabled={!text.trim()}><Send size={18} className="slv-flip" /></button>
      </form>
    </div>
  );
}
