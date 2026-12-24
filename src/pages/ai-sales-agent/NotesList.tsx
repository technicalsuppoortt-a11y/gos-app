import { useCopy } from './copy';
import type { AgentNotes, CallRecord } from './desk';

/** What the AI assistant found out, for the person who takes over. Shows only what it really learned. */
export function NotesList({ notes = {}, seen = [] }: { notes?: AgentNotes & { name?: string; phone?: string; email?: string }; seen?: string[] }) {
  const { t } = useCopy();
  const interest = notes.interest && { high: t('High', 'مرتفع'), medium: t('Medium', 'متوسط'), low: t('Low', 'منخفض') }[notes.interest];
  const rows = ([
    [t('Name', 'الاسم'), notes.name], [t('Phone', 'الهاتف'), notes.phone], [t('Email', 'البريد الإلكتروني'), notes.email],
    [t('Why a person', 'سبب طلب شخص'), notes.reason], [t('Needs', 'يحتاج'), notes.need], [t('Budget', 'الميزانية'), notes.budget], [t('Doubts', 'اعتراضات'), notes.objections],
    [t('Interest', 'الاهتمام'), interest], [t('Already shown', 'ما عُرض عليه'), seen.join(', ')], [t('Next step', 'الخطوة التالية'), notes.nextStep],
  ] as [string, string | undefined][]).filter(([, value]) => value);
  return rows.length ? <dl className="sdk-notes">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value}</dd></div>)}</dl> : null;
}

/** What the assistant and the visitor said, as the visitor's own browser heard it. */
export function AgentTalk({ call, open }: { call: CallRecord; open?: boolean }) {
  const { t } = useCopy();
  if (!call.talk?.length) return null;
  return <details className="sdk-talk" open={open}><summary>{t('Read what they said', 'اقرأ ما قيل')}</summary><div className="sdk-chat-log">{call.talk.map((line, index) => <p key={index} dir="auto"><b>{line.from === 'agent' ? call.agentName : t('Customer', 'العميل')}</b> {line.text}</p>)}</div></details>;
}
