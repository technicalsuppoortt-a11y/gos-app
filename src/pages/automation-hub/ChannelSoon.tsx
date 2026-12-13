import React from 'react'
import { CheckCircle2, Eye, Mail, MessageSquareText, MousePointerClick, Plus, Send, Target, MessageCircle } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import { BarsCard, KpiRow, SectionHead, SubTabs, TopList } from './SectionKit'
import { automationCopy } from './copy'

/** Email Marketing and SMS: the screens are laid out, but sending is not connected yet, so every number is empty. */
export function ChannelSoon({ kind }: { kind: 'email' | 'sms' }) {
  const language = useUILanguage()
  const email = kind === 'email'
  const tabs = (email ? ['Overview', 'Campaigns', 'Templates', 'Automations'] : ['Overview', 'Campaigns', 'Templates']) as string[]
  const [tab, setTab] = React.useState('Overview')
  const kpis = email
    ? [
        { label: 'Emails Sent', value: '—', icon: Mail },
        { label: 'Open Rate', value: '—', icon: Eye },
        { label: 'Click Rate', value: '—', icon: MousePointerClick },
        { label: 'Conversions', value: '—', icon: Target },
      ]
    : [
        { label: 'Messages Sent', value: '—', icon: Send },
        { label: 'Delivery Rate', value: '—', icon: CheckCircle2 },
        { label: 'Response Rate', value: '—', icon: MessageCircle },
        { label: 'Conversions', value: '—', icon: Target },
      ]
  const note = email ? 'Email sending is coming soon. Numbers will appear here once it is connected.' : 'SMS sending is coming soon. Numbers will appear here once it is connected.'
  const highlights = email ? ['emailCampaigns', 'emailTemplates', 'emailFlows'] as const : ['smsCampaigns', 'smsTemplates', 'smsFlows'] as const

  return (
    <div className="ak-section">
      <SectionHead
        icon={email ? <Mail size={34} strokeWidth={1.8} color="#2563EB" /> : <MessageSquareText size={34} strokeWidth={1.8} color="#EA580C" />}
        title={email ? 'Email Marketing' : 'SMS'}
        subtitle={email ? 'Create and send email campaigns, newsletters and automated emails.' : 'Send text messages and automated SMS sequences.'}>
        <button type="button" className="ak-btn" disabled aria-disabled="true" title={t('Coming soon')}><Plus size={16} />{t(email ? 'Create Campaign' : 'Create SMS')}</button>
      </SectionHead>
      <SubTabs tabs={tabs} value={tab} onChange={setTab} />
      <p className="ak-note" role="status">{t(note)}</p>
      {tab === 'Overview' ? (
        <>
          <KpiRow items={kpis} />
          <div className="ak-row">
            <BarsCard title={email ? 'Email Performance' : 'SMS Performance'} legend={[email ? 'Emails Sent' : 'Messages Sent']} rows={[]} empty="No data yet." />
            <TopList title={email ? 'Open Rate' : 'Recent Campaigns'} items={[]} empty="No campaigns yet." />
          </div>
        </>
      ) : (
        <section className="ak-card ak-soon-panel" aria-label={t(tab)}>
          <div className="ak-soon-intro">
            <span className="ak-kpi-ic" aria-hidden="true">{email ? <Mail size={28} /> : <MessageSquareText size={28} />}</span>
            <span className="ak-soon-badge">{t('Coming soon')}</span>
            <h3>{t(tab)} · {t(email ? 'Email Marketing' : 'SMS')}</h3>
            <p>{t(note)}</p>
          </div>
          <div className="ak-soon-features">
            <h4>{automationCopy('planned', language)}</h4>
            {highlights.map(key => <div key={key}><CheckCircle2 size={18} aria-hidden="true" /><span>{automationCopy(key, language)}</span></div>)}
          </div>
        </section>
      )}
    </div>
  )
}
