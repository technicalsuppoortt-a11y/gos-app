import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Award, CheckCircle2, Clock3, FileText, Search, Star, TrendingUp, X } from 'lucide-react';
import type { AdminConversationThread, ConversationEvaluationReport, EvaluationVerdict } from '../../backend/adminConversations';
import { useUILanguage } from '../../i18n/display';
import { safeDate } from '../../utils/safeDate';
import { AdminCustomSelect } from './AdminDashboardControls';
import { resolveLocaleCode } from './AdminConversationsTab';

type Copy = readonly [string, string, string, string];
const copy = (lang: string, values: Copy) => values[lang.startsWith('ar') ? 1 : lang.startsWith('nl') ? 2 : lang.startsWith('de') ? 3 : 0];
const sentReportsLabel = (lang: string) => copy(lang, ['Sent Reports', 'التقارير المرسلة', 'Verzonden rapporten', 'Gesendete Berichte']);
export const SentReportsLabel: React.FC = () => <>{sentReportsLabel(useUILanguage())}</>;
const verdicts: Record<EvaluationVerdict, Copy> = {
  excellent: ['Excellent performance', 'أداء ممتاز', 'Uitstekende prestaties', 'Ausgezeichnete Leistung'],
  good: ['Good quality', 'جودة جيدة', 'Goede kwaliteit', 'Gute Qualität'],
  needs_improvement: ['Needs improvement', 'يحتاج إلى تحسين', 'Verbetering nodig', 'Verbesserung erforderlich'],
  critical: ['Urgent follow-up required', 'يتطلب متابعة عاجلة', 'Dringende opvolging nodig', 'Dringende Nachverfolgung erforderlich'],
};
const reportKey = (report: ConversationEvaluationReport) => `${report.tenantId}::${report.id}`;

export const AdminSentReportsTab: React.FC<{
  reports: ConversationEvaluationReport[];
  threads: AdminConversationThread[];
  workspaceFilter: string;
  loading: boolean;
  onOpenConversation: (thread: AdminConversationThread) => void;
}> = ({ reports, threads, workspaceFilter, loading, onOpenConversation }) => {
  const lang = useUILanguage();
  const t = (...values: Copy) => copy(lang, values);
  const [search, setSearch] = useState('');
  const [verdict, setVerdict] = useState('');
  const [period, setPeriod] = useState('');
  const [filterNow, setFilterNow] = useState(() => Date.now());
  const [selectedKey, setSelectedKey] = useState('');
  const [mobileDetail, setMobileDetail] = useState(false);
  const detailsRef = useRef<HTMLElement>(null);
  const scopedReports = useMemo(() => reports.filter(report => !workspaceFilter || report.tenantId === workspaceFilter), [reports, workspaceFilter]);
  const reviewedCount = scopedReports.filter(report => report.acknowledgedAt || report.acknowledgedBy.length).length;
  const averageScore = scopedReports.length
    ? (scopedReports.reduce((total, report) => total + report.overallRating, 0) / scopedReports.length).toFixed(1) : '—';
  const hasFilters = Boolean(search || verdict || period);
  const resetFilters = () => { setSearch(''); setVerdict(''); setPeriod(''); };
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const cutoff = period ? filterNow - Number(period) * 86400000 : 0;
    return reports.filter(report =>
      (!workspaceFilter || report.tenantId === workspaceFilter) &&
      (!verdict || report.verdict === verdict) &&
      (!cutoff || (safeDate(report.createdAt)?.getTime() ?? 0) >= cutoff) &&
      (!query || [report.title, report.customerName, report.workspaceName, report.targetUserName,
        report.assignedAgentName, report.conversationId, report.leadId, report.executiveSummary]
        .join(' ').toLocaleLowerCase().includes(query)),
    );
  }, [reports, workspaceFilter, search, verdict, period, filterNow]);
  const selected = filtered.find(report => reportKey(report) === selectedKey) ?? filtered[0];
  useEffect(() => {
    if (detailsRef.current) detailsRef.current.scrollTop = 0;
  }, [selected?.tenantId, selected?.id]);
  const thread = selected && threads.find(item => item.workspaceId === selected.tenantId && item.conversationId === selected.conversationId);
  const date = (value?: string) => (value && safeDate(value)?.toLocaleString(resolveLocaleCode(lang), {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })) || '—';
  const empty = loading && !reports.length
    ? t('Loading reports…', 'جارٍ تحميل التقارير…', 'Rapporten laden…', 'Berichte werden geladen…')
    : hasFilters
      ? t('No reports match these filters.', 'لا توجد تقارير تطابق هذه الفلاتر.', 'Geen rapporten voor deze filters.', 'Keine Berichte für diese Filter.')
      : t('No sent reports yet.', 'لا توجد تقارير مرسلة بعد.', 'Nog geen verzonden rapporten.', 'Noch keine gesendeten Berichte.');

  return (
    <div className="adm-sent-reports" dir={lang.startsWith('ar') ? 'rtl' : 'ltr'}>
      <div className="adm-sent-overview">
        <div className="adm-sent-intro"><span className="adm-sent-intro-icon"><FileText size={21} /></span><div>
          <h2>{sentReportsLabel(lang)}</h2>
          <p>{t('Conversation quality, documented and shared.', 'جودة المحادثات، موثّقة ومشاركة مع فريقك.', 'Gesprekskwaliteit, vastgelegd en gedeeld.', 'Gesprächsqualität, dokumentiert und geteilt.')}</p>
        </div></div>
        <div className="adm-sent-metrics">
          <div><FileText size={16} /><span>{t('Sent', 'المرسلة', 'Verzonden', 'Gesendet')}</span><strong>{scopedReports.length}</strong></div>
          <div><TrendingUp size={16} /><span>{t('Average score', 'متوسط التقييم', 'Gemiddelde score', 'Durchschnittswert')}</span><strong dir="ltr">{averageScore}<small> / 5</small></strong></div>
          <div><CheckCircle2 size={16} /><span>{t('Reviewed', 'تم الاطلاع', 'Bekeken', 'Gelesen')}</span><strong>{reviewedCount}</strong></div>
        </div>
      </div>
      <div className="adm-sent-filters">
        <label className="adm-conv-search">
          <Search size={16} aria-hidden="true" />
          <input value={search} onChange={event => setSearch(event.target.value)}
            placeholder={t('Search reports, leads or users…', 'ابحث في التقارير والعملاء والمستخدمين…', 'Zoek rapporten, leads of gebruikers…', 'Berichte, Leads oder Nutzer suchen…')}
            aria-label={t('Search sent reports', 'البحث في التقارير المرسلة', 'Verzonden rapporten zoeken', 'Gesendete Berichte durchsuchen')} />
        </label>
        <AdminCustomSelect value={verdict} onChange={setVerdict}
          ariaLabel={t('Classification', 'التصنيف', 'Classificatie', 'Einstufung')}
          options={[{ value: '', label: t('All classifications', 'جميع التصنيفات', 'Alle classificaties', 'Alle Einstufungen') },
            ...Object.entries(verdicts).map(([value, label]) => ({ value, label: copy(lang, label) }))]} />
        <AdminCustomSelect value={period} onChange={value => { setPeriod(value); setFilterNow(Date.now()); }}
          ariaLabel={t('Sent date', 'تاريخ الإرسال', 'Verzenddatum', 'Versanddatum')}
          options={[
            { value: '', label: t('All dates', 'جميع التواريخ', 'Alle datums', 'Alle Zeiträume') },
            { value: '7', label: t('Last 7 days', 'آخر ٧ أيام', 'Afgelopen 7 dagen', 'Letzte 7 Tage') },
            { value: '30', label: t('Last 30 days', 'آخر ٣٠ يومًا', 'Afgelopen 30 dagen', 'Letzte 30 Tage') },
            { value: '90', label: t('Last 90 days', 'آخر ٩٠ يومًا', 'Afgelopen 90 dagen', 'Letzte 90 Tage') },
          ]} />
        {hasFilters && <button className="adm-sent-reset" type="button" onClick={resetFilters}><X size={14} />{t('Clear filters', 'مسح الفلاتر', 'Filters wissen', 'Filter zurücksetzen')}</button>}
      </div>

      <div className={`adm-sent-layout${mobileDetail && selected ? ' is-detail-open' : ''}`}>
        <section className="adm-sent-list" aria-label={sentReportsLabel(lang)} aria-busy={loading}>
          <div className="adm-sent-list-head"><h3>{t('Report library', 'مكتبة التقارير', 'Rapportbibliotheek', 'Berichtsbibliothek')}</h3><span className="adm-sent-count" role="status">{filtered.length} / {scopedReports.length}</span></div>
          <div className="adm-sent-list-items">
          {filtered.length ? filtered.map(report => (
            <button key={reportKey(report)} type="button"
              className={`adm-sent-row${selected === report ? ' is-selected' : ''}`}
              aria-pressed={selected === report} aria-controls="adm-sent-details"
              onClick={() => { setSelectedKey(reportKey(report)); setMobileDetail(true); }}>
              <span className="adm-sent-row-top"><span className="adm-sent-document"><FileText size={17} /></span><strong dir="auto">{report.title || sentReportsLabel(lang)}</strong></span>
              <span className="adm-sent-row-context" dir="auto">{report.customerName} · {report.workspaceName}</span>
              <span className="adm-sent-row-meta">
                <span className={`adm-conv-verdict-pill is-${report.verdict}`}>{copy(lang, verdicts[report.verdict])}</span>
                <span className="adm-conv-score-pill is-sm" dir="ltr"><Star size={12} fill="currentColor" />{report.overallRating.toFixed(1)}/5</span>
              </span>
              <span className="adm-sent-row-bottom"><time dateTime={report.createdAt}>{date(report.createdAt)}</time>
                <span className={`adm-sent-read-state${report.acknowledgedBy.length || report.acknowledgedAt ? ' is-reviewed' : ''}`}>
                  {report.acknowledgedBy.length || report.acknowledgedAt ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}
                  {report.acknowledgedBy.length || report.acknowledgedAt
                    ? t('Reviewed', 'تم الاطلاع', 'Bekeken', 'Gelesen')
                    : t('Awaiting review', 'بانتظار الاطلاع', 'Wacht op beoordeling', 'Wartet auf Prüfung')}
                </span>
              </span>
            </button>
          )) : <div className="adm-sent-empty" role="status"><span><Search size={24} /></span><h3>{empty}</h3>
            {hasFilters && <button type="button" className="adm-conv-action-btn" onClick={resetFilters}>{t('Clear filters', 'مسح الفلاتر', 'Filters wissen', 'Filter zurücksetzen')}</button>}
          </div>}
          </div>
        </section>

        <section ref={detailsRef} id="adm-sent-details" className="adm-sent-details" aria-label={t('Report details', 'تفاصيل التقرير', 'Rapportdetails', 'Berichtsdetails')}>
          {selected ? <>
            <button className="adm-conv-action-btn adm-sent-back" type="button" onClick={() => setMobileDetail(false)}>
              {lang.startsWith('ar') ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}{sentReportsLabel(lang)}
            </button>
            <header className="adm-sent-detail-head">
              <div><small className="adm-sent-eyebrow"><Award size={14} />{t('Conversation evaluation', 'تقييم جودة المحادثة', 'Gespreksbeoordeling', 'Gesprächsbewertung')}</small>
                <h2 dir="auto">{selected.title || sentReportsLabel(lang)}</h2>
                <span className={`adm-conv-verdict-pill is-${selected.verdict}`}>{copy(lang, verdicts[selected.verdict])}</span>
                <p className="adm-sent-detail-byline"><span dir="auto">{selected.customerName}</span><span aria-hidden="true">·</span><time dateTime={selected.createdAt}>{date(selected.createdAt)}</time></p>
              </div>
              <div className="adm-sent-overall"><div className="adm-sent-score-ring" style={{ '--report-score': `${selected.overallRating / 5 * 100}%` } as React.CSSProperties}><div><Star size={15} fill="currentColor" /><strong dir="ltr">{selected.overallRating.toFixed(1)}<small> / 5</small></strong></div></div>
                <small>{t('Overall score', 'التقييم العام', 'Totaalscore', 'Gesamtbewertung')}</small></div>
            </header>
            <h3 className="adm-sent-section-title">{t('Performance breakdown', 'تفاصيل الأداء', 'Prestatieoverzicht', 'Leistungsübersicht')}</h3>
            <div className="adm-sent-criteria">
              {([
                ['responseSpeed', t('Response speed', 'سرعة الاستجابة', 'Reactiesnelheid', 'Reaktionsgeschwindigkeit')],
                ['communicationTone', t('Communication & tone', 'التواصل والأسلوب', 'Communicatie en toon', 'Kommunikation und Ton')],
                ['accuracyResolution', t('Accuracy & resolution', 'الدقة وحل الاستفسار', 'Nauwkeurigheid en oplossing', 'Genauigkeit und Lösung')],
                ['followUpConversion', t('Follow-up & conversion', 'المتابعة والتحويل', 'Opvolging en conversie', 'Nachverfolgung und Konversion')],
              ] as const).map(([key, label]) => <div key={key} className="adm-sent-criterion">
                <div><span>{label}</span><b dir="ltr">{selected.criteria[key]}/5</b></div>
                <meter min={0} max={5} value={selected.criteria[key]} aria-label={label} />
              </div>)}
            </div>
            <div className="adm-sent-narratives">
              {([
                [t('Executive summary', 'الملخص التنفيذي', 'Managementsamenvatting', 'Zusammenfassung'), selected.executiveSummary],
                [t('Strengths', 'نقاط القوة', 'Sterke punten', 'Stärken'), selected.strengths],
                [t('Improvement opportunities', 'فرص التحسين', 'Verbeterpunten', 'Verbesserungsmöglichkeiten'), selected.improvements],
                [t('Recommendations', 'التوصيات', 'Aanbevelingen', 'Empfehlungen'), selected.recommendations],
              ]).map(([label, value], index) => <section key={label} className={`adm-sent-narrative is-section-${index}`}><h3><span className="adm-sent-section-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{label}</h3><p dir="auto">{value || t('No notes provided.', 'لم تُضَف ملاحظات.', 'Geen opmerkingen toegevoegd.', 'Keine Anmerkungen vorhanden.')}</p></section>)}
            </div>
            <section className="adm-sent-context"><h3>{t('Conversation context', 'سياق المحادثة', 'Gesprekscontext', 'Gesprächskontext')}</h3>
              <dl>{([
                [t('Workspace', 'مساحة العمل', 'Werkruimte', 'Arbeitsbereich'), selected.workspaceName],
                [t('Lead', 'العميل المحتمل', 'Lead', 'Lead'), selected.customerName],
                [t('Lead ID', 'معرّف العميل', 'Lead-ID', 'Lead-ID'), selected.leadId],
                [t('Assigned agent', 'الموظف المعيّن', 'Toegewezen medewerker', 'Zugewiesener Mitarbeiter'), selected.assignedAgentName],
                [t('Recipient', 'المستلم', 'Ontvanger', 'Empfänger'), selected.targetUserName || selected.targetUserEmail],
                [t('Evaluated by', 'التقييم بواسطة', 'Beoordeeld door', 'Bewertet von'), selected.createdByName],
                [t('Channel', 'القناة', 'Kanaal', 'Kanal'), selected.channel],
                [t('Conversation ID', 'معرّف المحادثة', 'Gespreks-ID', 'Gesprächs-ID'), selected.conversationId],
              ]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd dir="auto">{value || '—'}</dd></div>)}</dl>
              {thread && <button type="button" className="adm-conv-action-btn" onClick={() => onOpenConversation(thread)}>
                {t('Open conversation', 'فتح المحادثة', 'Gesprek openen', 'Gespräch öffnen')}
                {lang.startsWith('ar') ? <ArrowLeft size={14} /> : <ArrowRight size={14} />}
              </button>}
            </section>
            <section className="adm-sent-delivery"><CheckCircle2 size={20} /><div>
              <h3>{selected.acknowledgedBy.length || selected.acknowledgedAt
                ? t('Reviewed by workspace user', 'اطّلع عليه مستخدم مساحة العمل', 'Bekeken door werkruimtegebruiker', 'Vom Nutzer des Arbeitsbereichs gelesen')
                : t('Saved to workspace · awaiting review', 'محفوظ في مساحة العمل · بانتظار الاطلاع', 'Opgeslagen in werkruimte · wacht op beoordeling', 'Im Arbeitsbereich gespeichert · wartet auf Prüfung')}</h3>
              <p>{t('Sent', 'أُرسل', 'Verzonden', 'Gesendet')}: <time dateTime={selected.createdAt}>{date(selected.createdAt)}</time></p>
              {selected.acknowledgedAt && <p>{t('Reviewed', 'تم الاطلاع', 'Bekeken', 'Gelesen')}: <time dateTime={selected.acknowledgedAt}>{date(selected.acknowledgedAt)}</time></p>}
            </div></section>
          </> : <div className="adm-sent-empty"><span><FileText size={24} /></span><h3>{t('Report details will appear here.', 'ستظهر تفاصيل التقرير هنا.', 'Rapportdetails verschijnen hier.', 'Berichtsdetails werden hier angezeigt.')}</h3></div>}
        </section>
      </div>
    </div>
  );
};
