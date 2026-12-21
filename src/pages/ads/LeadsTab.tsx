import React from 'react'
import { translateText as t } from '../../i18n/display'
import { adsApi, type Account, type AdLead, type Page } from './api'
import { EmptyState, ErrorNote, Modal, errorText, formatDate, useIsMobile } from './shared'

function answers(lead: AdLead) {
  return Object.entries(lead.fields).map(([key, value]) => (
    <div key={key}><bdi>{key.replaceAll('_', ' ')}</bdi> · <bdi>{value}</bdi></div>
  ))
}

function contact(lead: AdLead) {
  const { full_name, name, email, phone_number, phone } = lead.fields
  const values = [full_name || name, email, phone_number || phone].filter(Boolean)
  if (!values.length) return Object.keys(lead.fields).length ? answers(lead) : lead.meta_id
  return values.map((value, i) => <div key={i}><bdi>{value}</bdi></div>)
}

export function LeadsTab({ account }: { account: Account }) {
  const mobile = useIsMobile()
  const [pages, setPages] = React.useState<Page[]>([])
  const [pageError, setPageError] = React.useState('')
  const [pageId, setPageId] = React.useState('')
  const [page, setPage] = React.useState(1)
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof adsApi.leads>> | null>(null)
  const [error, setError] = React.useState('')
  const [selected, setSelected] = React.useState<AdLead | null>(null)

  const [campaigns, setCampaigns] = React.useState<Record<string, string>>({})
  React.useEffect(() => {
    adsApi.pages().then(setPages).catch(e => setPageError(errorText(e)))
  }, [])
  React.useEffect(() => {
    // Names only; a lead from another ad account keeps showing its campaign id.
    adsApi.structure(account.id, 'campaign', 'last_30d')
      .then(s => setCampaigns(Object.fromEntries(s.rows.map(row => [row.id, row.name]))))
      .catch(() => setCampaigns({}))
  }, [account.id])
  React.useEffect(() => {
    let active = true
    setResult(null)
    setError('')
    adsApi.leads({ page_id: pageId || undefined, page })
      .then(data => { if (active) setResult(data) })
      .catch(e => { if (active) setError(errorText(e)) })
    return () => { active = false }
  }, [pageId, page])

  const labels = ['Date', 'Contact', 'Page', 'Form ID', 'Campaign', 'Platform']
  const cells = (lead: AdLead) => [
    formatDate(lead.meta_created_at), contact(lead),
    pages.find(p => p.meta_id === lead.page_meta_id)?.name || lead.page_meta_id,
    lead.form_meta_id, (lead.campaign_meta_id && campaigns[lead.campaign_meta_id]) || lead.campaign_meta_id, lead.platform,
  ]
  const details = (lead: AdLead) => cells(lead).map((value, i) => (
    <div key={labels[i]}><strong>{t(labels[i])}</strong> {value ?? '—'}</div>
  ))
  const open = (lead: AdLead) => <button className="ad-link" onClick={() => setSelected(lead)}>{t('View details')}</button>
  const last = result?.last_page ?? 1
  const first = Math.max(1, Math.min(page - 2, last - 4))

  return (
    <section className="ad-card ad-stack-sm ad-leads">
      <div className="ad-row ad-row-between ad-wrap">
        <h3>{t('Leads')} {result?.total}</h3>
        <label className="ad-select">
          <select aria-label={t('Page')} value={pageId} onChange={e => { setPageId(e.target.value); setPage(1) }}>
            <option value="">{t('All Pages')}</option>
            {pages.map(p => <option key={p.id} value={p.meta_id}>{p.name || p.meta_id}</option>)}
          </select>
        </label>
      </div>
      <ErrorNote error={pageError} />
      <ErrorNote error={error} />
      {!result && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {result && (result.leads.length === 0 ? (
        <EmptyState title={t('No leads yet. Turn on Receive leads for a Page in Settings.')} />
      ) : mobile ? (
        <ul className="ad-mcards">
          {result.leads.map(lead => (
            <li key={lead.id} className="ad-mcard ad-stack-sm" onClick={() => setSelected(lead)}>
              {details(lead)}
              {open(lead)}
            </li>
          ))}
        </ul>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr>{labels.map(label => <th key={label}>{t(label)}</th>)}<th /></tr></thead>
            <tbody>{result.leads.map(lead => (
              <tr key={lead.id} onClick={() => setSelected(lead)}>
                {cells(lead).map((value, i) => <td key={labels[i]}>{value ?? '—'}</td>)}
                <td>{open(lead)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      {last > 1 && (
        <div className="ad-row ad-wrap">
          {Array.from({ length: Math.min(last, 5) }, (_, i) => first + i).map(n => (
            <button key={n} className="ad-btn ad-btn-sm" disabled={page === n} aria-current={page === n ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
          ))}
        </div>
      )}
      {selected && (
        <Modal title={t('Lead details')} onClose={() => setSelected(null)}>
          <div className="ad-stack-sm ad-lead-details">
            {details(selected)}
            <div>{t('Lead ID')} · {selected.meta_id}</div>
            <div>{t('Page ID')} · {selected.page_meta_id}</div>
            <div>{t('Ad set ID')} · {selected.ad_set_meta_id ?? '—'}</div>
            <div>{t('Ad ID')} · {selected.ad_meta_id ?? '—'}</div>
            <div>{t('Organic')} · {t(selected.is_organic ? 'Yes' : 'No')}</div>
            <h3>{t('Form answers')}</h3>
            {answers(selected)}
          </div>
        </Modal>
      )}
    </section>
  )
}
