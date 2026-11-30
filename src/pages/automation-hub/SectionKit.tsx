import React from 'react'
import { translateText as t } from '../../i18n/display'
import './automationHub.css'

/** Shared look for the Automation section screens (title row, KPI cards, charts, top lists). */

export function SectionHead({ icon, title, subtitle, children }: { icon: React.ReactNode; title: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <header className="ak-head">
      <div className="ak-title">
        <span className="ak-title-ic" aria-hidden="true">{icon}</span>
        <div><h2>{t(title)}</h2><p>{t(subtitle)}</p></div>
      </div>
      {children && <div className="ak-actions">{children}</div>}
    </header>
  )
}

export type KpiItem = { label: string; value: string; hint?: string; icon: React.ElementType }

export function KpiRow({ items }: { items: KpiItem[] }) {
  return (
    <section className="ak-kpis" aria-label={t('Key numbers')}>
      {items.map(k => (
        <div key={k.label} className="ak-card ak-kpi">
          <span className="ak-kpi-ic" aria-hidden="true"><k.icon size={22} /></span>
          <div><span>{t(k.label)}</span><b>{k.value}</b>{k.hint && <small>{k.hint}</small>}</div>
        </div>
      ))}
    </section>
  )
}

/** Grouped bars per item (real per-item numbers, not a time series). */
export function BarsCard({ title, legend, rows, empty }: {
  title: string
  legend: [string, string?]
  rows: { label: string; a: number; b?: number }[]
  empty: string
}) {
  const peak = Math.max(1, ...rows.flatMap(r => [r.a, r.b ?? 0]))
  return (
    <div className="ak-card ak-panel ak-wide">
      <div className="ak-panel-head">
        <h3>{t(title)}</h3>
        <div className="ak-legend">
          <span><i className="is-a" />{t(legend[0])}</span>
          {legend[1] && <span><i className="is-b" />{t(legend[1])}</span>}
        </div>
      </div>
      {rows.length === 0 ? <p className="ak-empty">{t(empty)}</p> : (
        <div className="ak-bars" role="img" aria-label={rows.map(r => `${r.label}: ${r.a}${r.b !== undefined ? ` / ${r.b}` : ''}`).join(', ')}>
          {rows.map((r, i) => (
            <div key={i} className="ak-bar-col">
              <div className="ak-bar-pair">
                <span className="ak-bar is-a" style={{ height: `${(r.a / peak) * 100}%` }} />
                {r.b !== undefined && <span className="ak-bar is-b" style={{ height: `${(r.b / peak) * 100}%` }} />}
              </div>
              <small dir="auto" title={r.label}>{r.label}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function TopList({ title, items, empty }: { title: string; items: { name: string; value: string }[]; empty: string }) {
  return (
    <div className="ak-card ak-panel">
      <div className="ak-panel-head"><h3>{t(title)}</h3></div>
      {items.length === 0 ? <p className="ak-empty">{t(empty)}</p> : (
        <ul className="ak-top">
          {items.map(i => <li key={i.name}><i aria-hidden="true" /><b dir="auto">{i.name}</b><span>{i.value}</span></li>)}
        </ul>
      )}
    </div>
  )
}

/** Official WhatsApp mark. */
export function WhatsAppLogo({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="#25D366" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  )
}

/** "Automation › Section" line at the top of every section; the first part goes back to the overview. */
export function Crumb({ label, onHome }: { label: string; onHome: () => void }) {
  return (
    <nav className="ak-crumb" aria-label={t('Breadcrumb')}>
      <button type="button" onClick={onHome}>{t('Automation')}</button>
      <span aria-hidden="true">›</span>
      <b aria-current="page">{t(label)}</b>
    </nav>
  )
}

export function SubTabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="ak-subtabs" role="tablist">
      {tabs.map(tab => (
        <button key={tab} type="button" role="tab" aria-selected={value === tab} className={value === tab ? 'is-on' : ''} onClick={() => onChange(tab)}>{t(tab)}</button>
      ))}
    </div>
  )
}
