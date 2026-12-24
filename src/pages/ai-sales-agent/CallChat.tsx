import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage } from './callStore';
import { useCopy } from './copy';
import { secureUrl } from './format';

function withLinks(text: string) {
  return text.split(/(https:\/\/[^\s<>"']+)/g).map((part, index) => {
    const address = index % 2 ? secureUrl(part) : '';
    return address ? <a key={index} href={address} target="_blank" rel="noopener noreferrer">{part}</a> : part;
  });
}

export function CallChat({ messages, me, otherName, onSend, autoFocus }: { messages: ChatMessage[]; me: ChatMessage['from']; otherName: string; onSend: (text: string) => Promise<unknown>; autoFocus?: boolean }) {
  const { t } = useCopy();
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = list.current; if (box) box.scrollTop = box.scrollHeight; }, [messages]);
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
        {messages.map(message => <p key={message.id} data-mine={message.from === me} dir="auto">{withLinks(message.text)}</p>)}
      </div>
      {failed && <p className="sac-error" role="alert">{t('The message was not sent. Try again.', 'لم تُرسل الرسالة. حاول مرة أخرى.')}</p>}
      <form onSubmit={event => void send(event)}>
        <input value={text} maxLength={1000} autoFocus={autoFocus} dir="auto" placeholder={t('Write a message', 'اكتب رسالة')} aria-label={t('Write a message', 'اكتب رسالة')} onChange={event => setText(event.target.value)} />
        <button type="submit" aria-label={t('Send', 'إرسال')} disabled={!text.trim()}><Send size={18} className="slv-flip" /></button>
      </form>
    </div>
  );
}
