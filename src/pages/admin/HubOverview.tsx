import { memo, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useUILanguage, translateText, translateTextForLanguage } from '../../i18n/display';
import { AdminSelect } from './AdminSelect';
import { useHubCopy } from './hub-copy';
import './template-hub.css';
import type { TemplateUsageEvent } from '../../backend/templateOrders';

export type HubDatum = { id: string; name: string; category: string; status: string; workspace?: string; workspaceId?: string; assetId?: string; date?: string; usage?: number };
export type HubEngagement = { assetId: string; workspaceId: string; type: string; date: string };
const Bars = memo(function Bars({ title, items }: { title: string; items: [string, number][] }) {
  const c = useHubCopy(), language = useUILanguage(), reduce = useReducedMotion();
  const max = Math.max(1, ...items.map(([, value]) => value));
  return <section className="hub-chart"><h3>{title}</h3>{items.length ? items.map(([name, value]) => <div className="hub-bar" key={name} title={`${name}: ${value}`}>
    <span>{name}</span><strong>{value.toLocaleString(language)}</strong>
    <div><motion.i initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: value / max }} viewport={{ once: true, amount: "some" }} transition={{ duration: reduce ? 0 : .28 }} /></div>
  </div>) : <p>{c('empty')}</p>}</section>;
});
export function HubOverview({ rows, templates = false, events, activityEvents, loading = false }: { loading?: boolean; rows: HubDatum[]; templates?: boolean; events?: TemplateUsageEvent[]; activityEvents?: HubEngagement[] }) {
  const c = useHubCopy(), language = useUILanguage(), reduce = useReducedMotion();
  const [selected, setSelected] = useState<number | null>(null);
  const [today] = useState(() => new Date());
  const [period, setPeriod] = useState('30');
  const [start, setStart] = useState(''), [end, setEnd] = useState('');
  const range = useMemo(() => {
    const last = period === 'custom' && end ? new Date(end + 'T00:00:00') : new Date(today);
    last.setHours(0, 0, 0, 0);
    const first = period === 'custom' && start ? new Date(start + 'T00:00:00') : new Date(last);
    if (period === 'month') first.setDate(1);
    else if (period !== 'custom') first.setDate(first.getDate() - Number(period) + 1);
    const valid = Number.isFinite(+first) && Number.isFinite(+last) && first <= last && (+last - +first) / 86400000 < 366;
    return { first, last, valid, count: valid ? Math.round((+last - +first) / 86400000) + 1 : 1 };
  }, [period, start, end, today]);
  const scopedRows = useMemo(() => rows.filter(row => { const date = Date.parse(row.date || ''); return range.valid && date >= +range.first && date < +range.last + 86400000; }), [rows, range]);
  const data = useMemo(() => {
    const group = (key: 'category' | 'status' | 'workspace') => {
      const groups = new Map<string, number>();
      for (const row of scopedRows) { const name = row[key] || '—'; groups.set(name, (groups.get(name) || 0) + 1); }
      return [...groups].sort((a, b) => b[1] - a[1]);
    };
    const days = Array.from({ length: range.count }, (_, i) => { const date = new Date(range.first); date.setDate(date.getDate() + i); return { date, count: 0, views: 0, conversions: 0 }; });
    const rowIds = new Set(rows.map(row => row.id));
    const assets = new Map(rows.map(row => [JSON.stringify([row.workspaceId, row.assetId]), row]));
    const dayIndex = new Map(days.map((day, index) => [new Date(day.date).setHours(0,0,0,0), index]));
    const indexFor = (date: string) => dayIndex.get(new Date(date).setHours(0,0,0,0));
    const usage = new Map<string, number>();
    if (events) {
      for (const event of events) {
        if (!rowIds.has(event.templateId)) continue;
        const index = indexFor(event.createdAt);
        if (index === undefined) continue;
        days[index].count++;
        usage.set(event.templateId, (usage.get(event.templateId) || 0) + 1);
      }
    } else for (const row of scopedRows) { const index = indexFor(row.date || ''); if (index !== undefined) days[index].count++; }
    const comparison = new Map<string, { views: number; conversions: number }>();
    for (const event of activityEvents || []) {
      const row = assets.get(JSON.stringify([event.workspaceId, event.assetId]));
      const key = ['page.viewed', 'funnel.viewed', 'asset.viewed'].includes(event.type) ? 'views' : ['lead.captured', 'form.submitted'].includes(event.type) ? 'conversions' : null;
      const index = indexFor(event.date);
      if (!row || !key || index === undefined) continue;
      days[index][key]++;
      const counts = comparison.get(row.category) || { views: 0, conversions: 0 }; counts[key]++; comparison.set(row.category, counts);
    }
    const usedRows = events ? rows.map(row => ({ ...row, usage: usage.get(row.id) || 0 })).filter(row => row.usage > 0) : scopedRows;
    return { categories: group('category'), statuses: group('status'), workspaces: group('workspace').slice(0, 8), days, comparison, used: [...usedRows].sort((a, b) => (b.usage || 0) - (a.usage || 0)).slice(0, 8).map(row => [row.name, row.usage || 0] as [string, number]) };
  }, [rows, scopedRows, range, events, activityEvents]);
  const max = Math.max(1, ...data.days.map(day => day.count));
  const engagementMax = Math.max(1, ...data.days.flatMap(day => [day.views, day.conversions]));
  const paths = useMemo(() => Object.fromEntries((['views', 'conversions'] as const).map(key => [key, data.days.map((day, i) => `${20 + i * 660 / Math.max(1, data.days.length - 1)},${150 - day[key] / engagementMax * 130}`).join(' ')])), [data.days, engagementMax]);
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(language), [language]);
  const shortFormatter = useMemo(() => new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' }), [language]);
  const categoryItems = useMemo(() => data.categories.map(([name, value]) => [translateTextForLanguage(name, language), value] as [string, number]), [data.categories, language]);
  const statusItems = useMemo(() => data.statuses.map(([name, value]) => [translateTextForLanguage(name, language), value] as [string, number]), [data.statuses, language]);
  const comparisonItems = useMemo(() => [...data.comparison].flatMap(([category, values]) => [[`${translateText(category)} · ${c('views')}`, values.views], [`${translateText(category)} · ${c('conversions')}`, values.conversions]] as [string, number][]), [data.comparison, c]);
  return <motion.div className="hub-overview" initial={reduce ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}>
    <div className="hub-date-toolbar"><h2>{c('overview')}</h2><AdminSelect label={c('dateFilter')} value={period} onChange={value => { setPeriod(value); setSelected(null); }} options={['7', '30', '90', 'month', 'custom'].map(value => ({ value, label: c(value === '7' ? 'days7' : value === '30' ? 'days30' : value === '90' ? 'days90' : value === 'month' ? 'thisMonth' : 'customRange') }))}/>{period === 'custom' && <><input type="date" aria-label={c('startDate')} value={start} onChange={e => { setStart(e.target.value); setSelected(null); }}/><input type="date" aria-label={c('endDate')} value={end} onChange={e => { setEnd(e.target.value); setSelected(null); }}/></>}</div>
    {!range.valid && <p role="alert">{c('invalidRange')}</p>}
    <div className="hub-kpis">{[ [c('records'), scopedRows.length], [c('workspaces'), new Set(scopedRows.map(row => row.workspace)).size], [c('usage'), events ? data.days.reduce((sum, day) => sum + day.count, 0) : scopedRows.filter(row => /published|active|completed/i.test(row.status)).length] ].map(([label, value]) => <div key={label}><small>{label}</small><strong>{loading ? '…' : Number(value).toLocaleString(language)}</strong></div>)}</div>
    {loading && <div className="hub-skeleton-grid" role="status" aria-label={c('loading')}>{[0,1,2].map(value => <div key={value} className="hub-skeleton"/>)}</div>}
    <p className="hub-note">{c(templates ? events ? 'usageNote' : 'templateNote' : 'activityNote')}</p>
    <section className="hub-chart hub-timeline"><h3>{c(events ? 'usage' : 'activities')}</h3>
      <div className="hub-timeline-bars" role="group" aria-label={c('trend')}>
        {data.days.map((day, index) => {
          const label = `${shortFormatter.format(day.date)}: ${day.count.toLocaleString(language)}`;
          return <button key={day.date.getTime()} aria-label={label} title={label} onFocus={() => setSelected(index)} onMouseEnter={() => setSelected(index)} onMouseLeave={() => setSelected(null)} onClick={() => setSelected(index)}><i style={{ transformOrigin: "bottom", height: `${Math.max(2, day.count / max * 100)}%` }}/></button>;
        })}
      </div><output aria-live="polite">{selected === null ? `${dateFormatter.format(data.days[0].date)} — ${dateFormatter.format(data.days[data.days.length - 1].date)}` : `${dateFormatter.format(data.days[selected].date)} · ${data.days[selected].count.toLocaleString(language)}`}</output>
    </section>
    {activityEvents && <><Bars title={c('comparison')} items={comparisonItems}/>
      <section className="hub-chart"><h3>{c('comparison')}</h3>{data.comparison.size ? <><div className="hub-actions"><span style={{ color: '#8b5cf6' }}>● {c('views')}</span><span style={{ color: '#10b981' }}>● {c('conversions')}</span></div><svg className="hub-line-chart" viewBox="0 0 700 180" role="img" aria-label={c('comparison')}><line x1="20" x2="680" y1="150" y2="150" stroke="currentColor" opacity=".15"/><motion.polyline initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, amount: "some" }} transition={{ duration: reduce ? 0 : .9 }} points={paths.views} fill="none" stroke="#8b5cf6" strokeWidth="3"/><motion.polyline initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, amount: "some" }} transition={{ duration: reduce ? 0 : .9 }} points={paths.conversions} fill="none" stroke="#10b981" strokeWidth="3"/>{data.days.map((day, i) => <rect key={i} x={10 + i * 660 / Math.max(1, data.days.length - 1)} y="0" width="22" height="170" fill="transparent" tabIndex={0} onFocus={() => setSelected(i)} onMouseEnter={() => setSelected(i)} aria-label={`${dateFormatter.format(day.date)} · ${c('views')}: ${day.views} · ${c('conversions')}: ${day.conversions}`}><title>{dateFormatter.format(day.date)} · {c('views')}: {day.views} · {c('conversions')}: {day.conversions}</title></rect>)}</svg><output aria-live="polite">{selected !== null && `${dateFormatter.format(data.days[selected].date)} · ${c('views')}: ${data.days[selected].views} · ${c('conversions')}: ${data.days[selected].conversions}`}</output></> : <p>{c('empty')}</p>}</section></>}
    <Bars title={c(templates ? 'distribution' : 'activities')} items={categoryItems}/>
    <Bars title={c(templates ? 'mostUsed' : 'status')} items={templates ? data.used : statusItems}/>
    {!templates && <Bars title={c('workspaces')} items={data.workspaces}/>} 
  </motion.div>;
}
