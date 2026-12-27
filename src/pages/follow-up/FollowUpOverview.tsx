import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ChevronRight,
  FilePlus2,
  Hexagon,
  Info,
  Layers,
  Lightbulb,
  MessageSquare,
  PlayCircle,
  PieChart,
  Sparkles,
  Timer,
  TrendingDown,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import {
  inboxMediaUrl,
  type FollowUpOverviewData,
  type FollowUpOverviewInsight,
  type FollowUpOverviewRecentConversation,
  type FollowUpOverviewTopic,
} from '../../backend/gosApi';
import { translateText, uiDirection, useUILanguage } from '../../i18n/display';
import './follow-up-overview.css';

type Props = {
  days: 7 | 14 | 30;
  onDaysChange: (days: 7 | 14 | 30) => void;
  overview: FollowUpOverviewData;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onOpenConversation: (conv: FollowUpOverviewRecentConversation) => void;
  onViewAllConversations: () => void;
  onQuickAction: (action: 'add-knowledge' | 'train' | 'test') => void;
};

const ChannelGlyph: React.FC<{ channel: string }> = React.memo(({ channel }) => {
  const ch = channel === 'website' ? 'webchat' : channel;
  if (ch === 'instagram') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="white" strokeWidth="2.1" />
        <circle cx="12" cy="12" r="4" fill="none" stroke="white" strokeWidth="2.1" />
        <circle cx="17.4" cy="6.8" r="1.2" fill="white" />
      </svg>
    );
  }
  if (ch === 'whatsapp') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="none"
          stroke="white"
          strokeWidth="2.1"
          d="M20 11.7a8 8 0 0 1-11.8 7L4 20l1.3-4A8 8 0 1 1 20 11.7Z"
        />
        <path
          fill="white"
          d="M16.2 14.1c-.2-.1-1.2-.6-1.4-.7-.2-.1-.3-.1-.4.1l-.7.8c-.1.1-.2.1-.4 0-.8-.4-1.6-1-2.2-1.8-.1-.2 0-.3.1-.4l.3-.3c.1-.1.1-.2 0-.3l-.6-1.4c-.2-.4-.3-.3-.5-.3h-.4c-.1 0-.3.1-.5.2-.7.7-.6 1.7.1 2.7 1.1 1.6 2.6 2.6 4.4 3.1.5.1.9.1 1.3-.1.4-.2 1-.6 1.1-1.1.1-.4.1-.8 0-.9Z"
        />
      </svg>
    );
  }
  if (ch === 'messenger') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="white"
          d="M12 3.2c-5.12 0-9.2 3.77-9.2 8.68 0 2.6 1.2 4.91 3.14 6.49.16.13.25.31.26.51l.06 1.67c.02.52.56.87 1.04.66l1.87-.83c.16-.07.33-.08.5-.04.74.21 1.52.32 2.33.32 5.12 0 9.2-3.77 9.2-8.68S17.12 3.2 12 3.2Zm4.5 6.5-2.7 4.3a1.3 1.3 0 0 1-2 .35l-1.9-1.4a.65.65 0 0 0-.8 0l-2.9 2.2c-.4.3-.9-.2-.6-.6l2.7-4.3a1.3 1.3 0 0 1 2-.35l1.9 1.4c.2.2.5.2.8 0l2.9-2.2c.4-.3.9.2.6.6Z"
        />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="white" strokeWidth="1.9" />
      <path d="M3.5 12h17M12 3c2.2 2.4 3.3 5.4 3.3 9s-1.1 6.6-3.3 9c-2.2-2.4-3.3-5.4-3.3-9S9.8 5.4 12 3Z" fill="none" stroke="white" strokeWidth="1.6" />
    </svg>
  );
});

const ContactAvatar: React.FC<{ name: string; avatarUrl?: string | null }> = React.memo(({ name, avatarUrl }) => {
  const [src, setSrc] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    setSrc(null);
    if (!avatarUrl) return undefined;
    if (avatarUrl.includes('/inbox/conversations/') && avatarUrl.endsWith('/avatar')) {
      inboxMediaUrl(avatarUrl)
        .then(blobUrl => {
          if (active) setSrc(blobUrl);
        })
        .catch(() => undefined);
    } else if (/^https?:\/\//i.test(avatarUrl) && !avatarUrl.includes('i.pravatar.cc')) {
      setSrc(avatarUrl);
    }
    return () => {
      active = false;
    };
  }, [avatarUrl]);

  const initials = React.useMemo(() => {
    const clean = (name || 'C').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }, [name]);

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="fu-recent-avatar"
        onError={() => setSrc(null)}
      />
    );
  }
  return <span className="fu-recent-avatar" aria-hidden="true">{initials}</span>;
});

const formatDuration = (seconds: number | null, isAr: boolean): string => {
  if (seconds === null || !Number.isFinite(seconds)) return '—';
  if (seconds < 60) return isAr ? `${seconds} ث` : `${seconds} sec`;
  const mins = Math.round((seconds / 60) * 10) / 10;
  return isAr ? `${mins} د` : `${mins} min`;
};

const formatShortTime = (iso: string, isAr: boolean): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const locale = isAr ? 'ar-EG' : 'en-US';
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) {
    return isAr ? 'أمس' : 'Yesterday';
  }
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
};

const formatAxisDate = (ymd: string, isAr: boolean): string => {
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString(isAr ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

const DeltaBadge: React.FC<{ value: number | null }> = React.memo(({ value }) => {
  if (value === null || !Number.isFinite(value)) return null;
  if (value > 0) {
    const label = value > 999 ? '+999%+' : `+${value}%`;
    return (
      <span className="fu-delta-pill" title={`+${value}%`}>
        <TrendingUp size={9.5} strokeWidth={2.5} />
        {label}
      </span>
    );
  }
  if (value < 0) {
    const label = value < -999 ? '-999%+' : `${value}%`;
    return (
      <span className="fu-delta-pill is-negative" title={`${value}%`}>
        <TrendingDown size={9.5} strokeWidth={2.5} />
        {label}
      </span>
    );
  }
  return <span className="fu-delta-pill is-flat">0%</span>;
});

const RadialRing: React.FC<{ percent: number | null }> = React.memo(({ percent }) => {
  const safe = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const r = 18;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (safe / 100) * c;
  return (
    <div className="fu-ring-wrap" aria-hidden="true">
      <svg width="44" height="44" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--fu-primary-soft)" strokeWidth="4.5" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--fu-primary)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 22 22)"
          style={{ transition: 'stroke-dashoffset 0.45s ease' }}
        />
      </svg>
    </div>
  );
});

const TrendChartCard: React.FC<{
  trend: FollowUpOverviewData['trend'];
  days: 7 | 14 | 30;
  onDaysChange: (days: 7 | 14 | 30) => void;
  isAr: boolean;
  t: (en: string, ar: string) => string;
}> = React.memo(({ trend, days, onDaysChange, isAr, t }) => {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const chartWrapRef = React.useRef<HTMLDivElement>(null);
  const [chartSize, setChartSize] = React.useState<{ w: number; h: number }>({ w: 540, h: 170 });

  React.useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return undefined;
    let frame = 0;
    const measureNow = () => {
      frame = 0;
      if (!el.isConnected) return;
      const rect = el.getBoundingClientRect();
      // Skip detached/collapsed keep-alive portal frames so tab switches never trigger SVG re-renders.
      if (rect.width < 1 || rect.height < 1) return;
      const nextW = Math.max(260, Math.round(rect.width));
      const nextH = Math.max(120, Math.round(rect.height));
      setChartSize(prev =>
        Math.abs(prev.w - nextW) >= 2 || Math.abs(prev.h - nextH) >= 2
          ? { w: nextW, h: nextH }
          : prev,
      );
    };
    const scheduleMeasure = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(measureNow);
    };
    measureNow();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(el);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  const svgW = chartSize.w;
  const svgH = chartSize.h;
  const padL = 28;
  const padR = 16;
  const padT = 26;
  const padB = 22;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const { yMax, yTicks, points, linePath, areaPath, xLabelStep } = React.useMemo(() => {
    const trendData = trend ?? [];
    const maxCount = Math.max(4, ...trendData.map(d => d.count));
    const max = Math.ceil(maxCount / 4) * 4;
    const ticks = [0, max * 0.25, max * 0.5, max * 0.75, max].map(v => Math.round(v));
    const pts = trendData.map((d, idx) => {
      const x = padL + (trendData.length <= 1 ? plotW / 2 : (idx / (trendData.length - 1)) * plotW);
      const y = padT + plotH - (d.count / max) * plotH;
      return { ...d, x, y };
    });
    const line = pts
      .map((pt, i) => {
        if (i === 0) return `M ${pt.x} ${pt.y}`;
        const prev = pts[i - 1];
        const cx = (prev.x + pt.x) / 2;
        return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
      })
      .join(' ');
    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${padT + plotH} Z`
        : '';
    const step = trendData.length <= 7 ? 1 : trendData.length <= 14 ? 2 : 5;
    return { yMax: max, yTicks: ticks, points: pts, linePath: line, areaPath: area, xLabelStep: step };
  }, [trend, plotW, plotH]);

  const activePointIdx = hoveredIdx !== null && points[hoveredIdx] ? hoveredIdx : points.length > 0 ? points.length - 1 : -1;
  const activePoint = activePointIdx >= 0 ? points[activePointIdx] : null;

  return (
    <article className="fu-card">
      <div className="fu-card-head">
        <h2 className="fu-card-title">
          <MessageSquare size={17} strokeWidth={2.2} />
          <span>{t('Conversations Trend', 'مؤشر المحادثات')}</span>
        </h2>
        <select
          className="fu-range-select"
          aria-label={t('Select time range', 'اختر الفترة الزمنية')}
          value={days}
          onChange={e => onDaysChange(Number(e.target.value) as 7 | 14 | 30)}
        >
          <option value={7}>{t('Last 7 days', 'آخر 7 أيام')}</option>
          <option value={14}>{t('Last 14 days', 'آخر 14 يوماً')}</option>
          <option value={30}>{t('Last 30 days', 'آخر 30 يوماً')}</option>
        </select>
      </div>

      <div className="fu-chart-wrap" dir="ltr" ref={chartWrapRef}>
        {points.length === 0 ? (
          <div className="fu-chart-empty">
            <MessageSquare size={22} />
            <span>{t('Conversations will appear here as messages arrive.', 'ستظهر المحادثات هنا بمجرد بدء التفاعل مع العملاء.')}</span>
          </div>
        ) : (
          <svg className="fu-chart-svg" viewBox={`0 0 ${svgW} ${svgH}`} role="img" aria-label={t('Conversations trend chart', 'مخطط تطور المحادثات')}>
            <defs>
              <linearGradient id="fuTrendAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7C3AED" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {yTicks.map(tick => {
              const y = padT + plotH - (tick / yMax) * plotH;
              return (
                <g key={tick}>
                  <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="var(--fu-border)" strokeWidth="1" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="var(--fu-muted-light)">
                    {tick}
                  </text>
                </g>
              );
            })}

            <path d={areaPath} fill="url(#fuTrendAreaGrad)" />
            <path d={linePath} fill="none" stroke="var(--fu-primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

            {points.map((pt, idx) => {
              const isActive = idx === activePointIdx;
              return (
                <g
                  key={pt.date}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  tabIndex={0}
                  aria-label={`${formatAxisDate(pt.date, isAr)}: ${pt.count}`}
                >
                  <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 5.5 : 3.8}
                    fill="var(--fu-surface)"
                    stroke="var(--fu-primary)"
                    strokeWidth={isActive ? 2.8 : 2}
                  />
                </g>
              );
            })}

            {activePoint && (
              <g transform={`translate(${Math.max(padL + 22, Math.min(svgW - padR - 22, activePoint.x))}, ${Math.max(13, activePoint.y - 22)})`}>
                <rect x="-22" y="-11" width="44" height="20" rx="6" fill="var(--fu-primary)" />
                <text x="0" y="3" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#ffffff">
                  {activePoint.count}
                </text>
              </g>
            )}

            {points.map((pt, idx) => {
              if (idx % xLabelStep !== 0 && idx !== points.length - 1) return null;
              return (
                <text key={`x-${pt.date}`} x={pt.x} y={svgH - 6} textAnchor="middle" fontSize="10.5" fill="var(--fu-muted-light)">
                  {formatAxisDate(pt.date, isAr)}
                </text>
              );
            })}
          </svg>
        )}
      </div>
    </article>
  );
});

export const FollowUpOverview: React.FC<Props> = React.memo(({
  days,
  onDaysChange,
  overview,
  loading = false,
  error = '',
  onRetry,
  onOpenConversation,
  onViewAllConversations,
  onQuickAction,
}) => {
  const lang = useUILanguage();
  const isAr = lang.startsWith('ar');
  const dir = uiDirection();
  const t = React.useCallback((en: string, ar: string) => (isAr ? ar : translateText(en)), [isAr, lang]);

  const topicLabel = (key: FollowUpOverviewTopic['key']): string => {
    switch (key) {
      case 'pricing':
        return t('Pricing & Packages', 'الأسعار والباقات');
      case 'products':
        return t('Products & Services', 'المنتجات والخدمات');
      case 'booking':
        return t('Booking & Availability', 'الحجوزات والمواعيد');
      case 'support':
        return t('Support & Policies', 'الدعم والسياسات');
      default:
        return t('General Questions', 'أسئلة عامة');
    }
  };

  const tagLabel = (tag: FollowUpOverviewRecentConversation['tag']): string => {
    switch (tag) {
      case 'sale':
        return t('Sale', 'مبيعات');
      case 'appointment':
        return t('Appointment', 'موعد');
      case 'lead':
        return t('Lead', 'عميل محتمل');
      case 'interested':
        return t('Interested', 'مهتم');
      case 'handoff':
        return t('Handoff', 'تحويل لموظف');
      default:
        return t('Question', 'استفسار');
    }
  };

  const renderInsightText = (insight: FollowUpOverviewInsight): string => {
    const p = insight.params || {};
    const pct = Number(p.percent ?? 0);
    const windowDays = Number(p.days ?? days);
    switch (insight.kind) {
      case 'sales_change':
        return pct >= 0
          ? t(`Sales increased by ${pct}% compared to the last ${windowDays} days.`, `زادت المبيعات بنسبة ${pct}% مقارنةً بآخر ${windowDays} أيام.`)
          : t(`Sales decreased by ${Math.abs(pct)}% compared to the last ${windowDays} days.`, `انخفضت المبيعات بنسبة ${Math.abs(pct)}% مقارنةً بآخر ${windowDays} أيام.`);
      case 'leads_change':
        return pct >= 0
          ? t(`New leads increased by ${pct}% compared to the last ${windowDays} days.`, `زاد العملاء المحتملون بنسبة ${pct}% مقارنةً بآخر ${windowDays} أيام.`)
          : t(`New leads decreased by ${Math.abs(pct)}% compared to the last ${windowDays} days.`, `انخفض العملاء المحتملون بنسبة ${Math.abs(pct)}% مقارنةً بآخر ${windowDays} أيام.`);
      case 'activity_summary':
        return t(
          `${Number(p.conversations ?? 0)} conversations and ${Number(p.leads ?? 0)} leads tracked in the last ${windowDays} days.`,
          `تم تسجيل ${Number(p.conversations ?? 0)} محادثة و${Number(p.leads ?? 0)} عميل محتمل خلال آخر ${windowDays} أيام.`,
        );
      case 'top_topic': {
        const label = topicLabel((String(p.topic || 'general') as FollowUpOverviewTopic['key']));
        const tPct = Number(p.percent ?? 0);
        return Number(p.count ?? 0) > 0
          ? t(`Most asked topic: ${label} (${tPct}%).`, `أكثر موضوع تكراراً: ${label} (${tPct}%).`)
          : t('No customer topics classified yet.', 'لم يتم تصنيف مواضيع المحادثات بعد.');
      }
      case 'response_time_delta': {
        const cur = p.seconds === null || p.seconds === undefined ? null : Number(p.seconds);
        const prev = p.prev_seconds === null || p.prev_seconds === undefined ? null : Number(p.prev_seconds);
        const imp = Number(p.improvement_percent ?? 0);
        if (cur === null || prev === null) {
          return t('Response time comparison will appear as more replies arrive.', 'ستظهر مقارنة سرعة الرد مع ورود المزيد من الرسائل.');
        }
        return imp >= 0
          ? t(
              `Response time improved by ${imp}% (from ${prev}s to ${cur}s).`,
              `تحسنت سرعة الرد بنسبة ${imp}% (من ${prev} ثانية إلى ${cur} ثانية).`,
            )
          : t(
              `Average response time shifted from ${prev}s to ${cur}s.`,
              `تغير متوسط وقت الرد من ${prev} ثانية إلى ${cur} ثانية.`,
            );
      }
      case 'response_time_avg': {
        const cur = p.seconds === null || p.seconds === undefined ? null : Number(p.seconds);
        return cur !== null
          ? t(`Average response time is ${formatDuration(cur, false)}.`, `متوسط سرعة الرد هو ${formatDuration(cur, true)}.`)
          : t('Waiting for assistant replies to measure response time.', 'بانتظار ردود المساعد لقياس سرعة الرد.');
      }
      case 'satisfaction_rate':
        return p.percent !== null && p.percent !== undefined
          ? t(`Your customer satisfaction is ${Number(p.percent)}%.`, `نسبة رضا العملاء لديك هي ${Number(p.percent)}%.`)
          : t('Grade test answers in Playground to track satisfaction.', 'قيّم ردود المساعد في ساحة التجربة لمتابعة نسبة الرضا.');
      default:
        return p.percent !== null && p.percent !== undefined
          ? t(`Your assistant response rate is ${Number(p.percent)}%.`, `نسبة رد المساعد الذكي هي ${Number(p.percent)}%.`)
          : t('Response rate will update automatically as messages arrive.', 'ستُحدّث نسبة الرد تلقائياً مع وصول المحادثات.');
    }
  };

  // Donut calculations
  const outcomes = overview.outcomes;
  const donutTotal = outcomes.total;
  const donutSegments = React.useMemo(
    () => [
      { key: 'leads', label: t('Leads', 'عملاء محتملون'), color: '#7C3AED', count: outcomes.leads.count, percent: outcomes.leads.percent },
      { key: 'appointments', label: t('Appointments', 'مواعيد'), color: '#A78BFA', count: outcomes.appointments.count, percent: outcomes.appointments.percent },
      { key: 'sales', label: t('Sales', 'مبيعات'), color: '#DDD6FE', count: outcomes.sales.count, percent: outcomes.sales.percent },
      { key: 'other', label: t('Other', 'أخرى'), color: 'var(--fu-border-strong)', count: outcomes.other.count, percent: outcomes.other.percent },
    ],
    [outcomes, t],
  );
  const topTopics = React.useMemo(() => overview.top_topics.slice(0, 5), [overview.top_topics]);
  const recentConversations = React.useMemo(
    () => overview.recent_conversations.slice(0, 5),
    [overview.recent_conversations],
  );
  const dR = 54;
  const dC = 2 * Math.PI * dR;
  let runningOffset = 0;

  return (
    <div dir={dir} className="fu-overview">
      {error && (
        <div className="fu-error-banner" role="alert">
          <span>{error}</span>
          {onRetry && (
            <button type="button" onClick={onRetry}>
              {t('Retry', 'إعادة المحاولة')}
            </button>
          )}
        </div>
      )}

      {/* Row 1: 6 KPI Cards */}
      <section className="fu-kpi-grid" aria-label={t('Key performance indicators', 'مؤشرات الأداء الرئيسية')}>
        <article className="fu-kpi-card">
          <span className="fu-kpi-icon is-violet" aria-hidden="true">
            <MessageSquare size={20} strokeWidth={2} />
          </span>
          <div className="fu-kpi-content">
            <div className="fu-kpi-top">
              <b className="fu-kpi-value tabular-nums" dir="ltr">
                {loading ? <span className="fu-skeleton inline-block h-6 w-12" /> : overview.kpis.conversations.toLocaleString('en-US')}
              </b>
              <DeltaBadge value={overview.kpis.conversations_delta} />
            </div>
            <span className="fu-kpi-label">{t('Conversations', 'المحادثات')}</span>
          </div>
        </article>

        <article className="fu-kpi-card">
          <span className="fu-kpi-icon is-purple" aria-hidden="true">
            <Users size={20} strokeWidth={2} />
          </span>
          <div className="fu-kpi-content">
            <div className="fu-kpi-top">
              <b className="fu-kpi-value tabular-nums" dir="ltr">
                {loading ? <span className="fu-skeleton inline-block h-6 w-12" /> : overview.kpis.leads.toLocaleString('en-US')}
              </b>
              <DeltaBadge value={overview.kpis.leads_delta} />
            </div>
            <span className="fu-kpi-label">{t('Leads', 'العملاء المحتملون')}</span>
          </div>
        </article>

        <article className="fu-kpi-card">
          <span className="fu-kpi-icon is-green" aria-hidden="true">
            <CalendarCheck size={20} strokeWidth={2} />
          </span>
          <div className="fu-kpi-content">
            <div className="fu-kpi-top">
              <b className="fu-kpi-value tabular-nums" dir="ltr">
                {loading ? <span className="fu-skeleton inline-block h-6 w-12" /> : overview.kpis.appointments.toLocaleString('en-US')}
              </b>
              <DeltaBadge value={overview.kpis.appointments_delta} />
            </div>
            <span className="fu-kpi-label">{t('Appointments', 'المواعيد')}</span>
          </div>
        </article>

        <article className="fu-kpi-card">
          <span className="fu-kpi-icon is-violet" aria-hidden="true">
            <Layers size={20} strokeWidth={2} />
          </span>
          <div className="fu-kpi-content">
            <div className="fu-kpi-top">
              <b className="fu-kpi-value tabular-nums" dir="ltr">
                {loading ? <span className="fu-skeleton inline-block h-6 w-12" /> : overview.kpis.sales.toLocaleString('en-US')}
              </b>
              <DeltaBadge value={overview.kpis.sales_delta} />
            </div>
            <span className="fu-kpi-label">{t('Sales', 'المبيعات')}</span>
          </div>
        </article>

        <article className="fu-kpi-card">
          <RadialRing percent={overview.kpis.response_rate} />
          <div className="fu-kpi-content">
            <b className="fu-kpi-value">
              {overview.kpis.response_rate !== null ? `${overview.kpis.response_rate}%` : '—'}
            </b>
            <span className="fu-kpi-label">{t('Response Rate', 'نسبة الرد')}</span>
          </div>
        </article>

        <article className="fu-kpi-card">
          <span className="fu-kpi-icon is-violet" aria-hidden="true">
            <Timer size={20} strokeWidth={2} />
          </span>
          <div className="fu-kpi-content">
            <b className="fu-kpi-value">
              {formatDuration(overview.kpis.avg_response_time_seconds, isAr)}
            </b>
            <span className="fu-kpi-label">{t('Avg. Response Time', 'متوسط وقت الرد')}</span>
          </div>
        </article>
      </section>

      {/* Row 2 & Row 3 wrapped so desktop single-viewport mode splits exact remaining height */}
      <div className="fu-overview-panels">
      {/* Row 2: Conversations Trend + Outcomes Donut + Top Topics */}
      <section className="fu-mid-grid">
        <TrendChartCard trend={overview.trend} days={days} onDaysChange={onDaysChange} isAr={isAr} t={t} />

        <article className="fu-card">
          <div className="fu-card-head">
            <h2 className="fu-card-title">
              <PieChart size={17} strokeWidth={2.2} />
              <span>{t('Conversation Outcomes', 'نتائج المحادثات')}</span>
            </h2>
          </div>

          <div className="fu-outcomes-body">
            <div className="fu-donut-wrap" dir="ltr">
              <svg width="148" height="148" viewBox="0 0 148 148" role="img" aria-label={t('Conversation outcomes chart', 'مخطط نتائج المحادثات')}>
                <circle cx="74" cy="74" r={dR} fill="none" stroke="var(--fu-surface-subtle)" strokeWidth="20" />
                {donutTotal > 0 &&
                  donutSegments.map(seg => {
                    if (seg.count <= 0) return null;
                    const len = (seg.count / donutTotal) * dC;
                    const offset = -runningOffset;
                    runningOffset += len;
                    return (
                      <circle
                        key={seg.key}
                        cx="74"
                        cy="74"
                        r={dR}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="20"
                        strokeDasharray={`${len} ${dC}`}
                        strokeDashoffset={offset}
                        transform="rotate(-90 74 74)"
                        style={{ transition: 'stroke-dasharray 0.45s ease' }}
                      />
                    );
                  })}
              </svg>
              <div className="fu-donut-center">
                <b className="tabular-nums">{donutTotal.toLocaleString('en-US')}</b>
                <span>{t('Total', 'الإجمالي')}</span>
              </div>
            </div>

            <div className="fu-outcomes-legend">
              {donutSegments.map(seg => (
                <div key={seg.key} className="fu-legend-row">
                  <span className="fu-legend-name">
                    <span className="fu-legend-dot" style={{ background: seg.color }} />
                    <span>{seg.label}</span>
                  </span>
                  <span className="fu-legend-val">
                    {seg.percent}%<small>({seg.count})</small>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>

        <article className="fu-card">
          <div className="fu-card-head">
            <h2 className="fu-card-title">
              <Hexagon size={17} strokeWidth={2.2} />
              <span>{t('Top Topics', 'أكثر المواضيع')}</span>
            </h2>
          </div>

          <div className="fu-topics-list">
            {topTopics.map(topic => (
              <div key={topic.key} className="fu-topic-row">
                <span className="fu-topic-label" title={topicLabel(topic.key)}>
                  {topicLabel(topic.key)}
                </span>
                <div className="fu-topic-track" role="progressbar" aria-valuenow={topic.percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="fu-topic-fill" style={{ width: `${Math.max(topic.percent, topic.count > 0 ? 4 : 0)}%` }} />
                </div>
                <span className="fu-topic-pct">{topic.percent}%</span>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* Row 3: Performance Insights + Recent Conversations + Quick Actions */}
      <section className="fu-bot-grid">
        <article className="fu-card">
          <div className="fu-card-head">
            <h2 className="fu-card-title">
              <Sparkles size={17} strokeWidth={2.2} />
              <span>{t('Performance Insights', 'ملخص الأداء الذكي')}</span>
            </h2>
          </div>

          <div className="fu-insights-list">
            {overview.insights.map(insight => {
              const Icon =
                insight.tone === 'amber'
                  ? Lightbulb
                  : insight.tone === 'violet'
                    ? Info
                    : insight.tone === 'neutral'
                      ? TrendingDown
                      : TrendingUp;
              return (
                <div key={insight.id} className="fu-insight-row">
                  <span className={`fu-insight-icon is-${insight.tone}`} aria-hidden="true">
                    <Icon size={15} strokeWidth={2.3} />
                  </span>
                  <p className="fu-insight-text">{renderInsightText(insight)}</p>
                </div>
              );
            })}
          </div>
        </article>

        <article className="fu-card">
          <div className="fu-card-head">
            <h2 className="fu-card-title">
              <MessageSquare size={17} strokeWidth={2.2} />
              <span>{t('Recent Conversations', 'أحدث المحادثات')}</span>
            </h2>
            <button type="button" className="fu-view-all" onClick={onViewAllConversations}>
              <span>{t('View All', 'عرض الكل')}</span>
              <ArrowRight size={13} style={isAr ? { transform: 'scaleX(-1)' } : undefined} />
            </button>
          </div>

          {overview.recent_conversations.length === 0 ? (
            <div className="fu-recent-empty">
              <MessageSquare size={22} />
              <span>{t('No recent conversations yet. Connect a channel to start replying automatically.', 'لا توجد محادثات حديثة بعد. اربط إحدى القنوات لبدء الرد التلقائي.')}</span>
            </div>
          ) : (
            <div className="fu-recent-list">
              {recentConversations.map(conv => {
                const chClass = conv.channel === 'website' ? 'is-webchat' : `is-${conv.channel}`;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    className="fu-recent-row"
                    onClick={() => onOpenConversation(conv)}
                  >
                    <span className={`fu-recent-ch ${chClass}`} aria-hidden="true">
                      <ChannelGlyph channel={conv.channel} />
                    </span>
                    <ContactAvatar name={conv.customer_name} avatarUrl={conv.avatar_url} />
                    <div className="fu-recent-copy">
                      <b>{conv.customer_name}</b>
                      <span>{conv.preview || t('New conversation', 'محادثة جديدة')}</span>
                    </div>
                    <div className="fu-recent-side">
                      <time>{formatShortTime(conv.updated_at, isAr)}</time>
                      <span className={`fu-tag-pill is-${conv.tag}`}>{tagLabel(conv.tag)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </article>

        <article className="fu-card">
          <div className="fu-card-head">
            <h2 className="fu-card-title">
              <Zap size={17} strokeWidth={2.2} />
              <span>{t('Quick Actions', 'إجراءات سريعة')}</span>
            </h2>
          </div>

          <div className="fu-actions-list">
            <button type="button" className="fu-action-card" onClick={() => onQuickAction('add-knowledge')}>
              <span className="fu-action-icon" aria-hidden="true">
                <FilePlus2 size={18} strokeWidth={2} />
              </span>
              <div className="fu-action-copy">
                <b>{t('Add Knowledge', 'إضافة معرفة')}</b>
                <span>{t('Teach new information to improve answers', 'أضف معلومات جديدة لتحسين دقة الردود')}</span>
              </div>
              <ChevronRight size={16} className="fu-action-chevron" aria-hidden="true" />
            </button>

            <button type="button" className="fu-action-card" onClick={() => onQuickAction('train')}>
              <span className="fu-action-icon" aria-hidden="true">
                <BookOpen size={18} strokeWidth={2} />
              </span>
              <div className="fu-action-copy">
                <b>{t('Train / Update', 'تدريب / تحديث')}</b>
                <span>{t('Improve responses and handle new use cases', 'طوّر ردود المساعد وأضف حالات استخدام جديدة')}</span>
              </div>
              <ChevronRight size={16} className="fu-action-chevron" aria-hidden="true" />
            </button>

            <button type="button" className="fu-action-card" onClick={() => onQuickAction('test')}>
              <span className="fu-action-icon" aria-hidden="true">
                <PlayCircle size={18} strokeWidth={2} />
              </span>
              <div className="fu-action-copy">
                <b>{t('Test Responses', 'اختبار الردود')}</b>
                <span>{t('Try real questions and review answers', 'جرّب أسئلة حقيقية وراجع إجابات المساعد')}</span>
              </div>
              <ChevronRight size={16} className="fu-action-chevron" aria-hidden="true" />
            </button>
          </div>
        </article>
      </section>
      </div>
    </div>
  );
});
