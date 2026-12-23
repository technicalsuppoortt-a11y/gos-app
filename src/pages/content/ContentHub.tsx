import React from 'react'
import { useSearchParams } from 'react-router-dom'
import { BarChart3, Bot, CalendarDays, Layers, MessageCircle, Pause, Play, Plug, Plus } from 'lucide-react'
import { useUILanguage, translateText as t } from '../../i18n/display'
import { useWorkspaceAccess } from '../settings/useModuleAccess'
import '../ads/ads.css'
import './content.css'
import { PagePlaceholder } from '../../components/common/PagePlaceholder'
import { contentApi } from './api'
import { contentNotDeployed } from './http'
import { postStatus } from './logic'
import { ContentContext, type ContentState } from './context'
import { LoadError, Loading, PLATFORM_NAME, PlatformMark, useLoad } from './ui'
import { AccountsTab } from './AccountsTab'
import { AgentDrawer, MODES, PauseDialog } from './AgentDrawer'
import { AnalyticsTab } from './AnalyticsTab'
import { CalendarTab } from './CalendarTab'
import { CommentsTab } from './CommentsTab'
import { Composer } from './Composer'
import { HeroScene } from './HeroScene'
import { PostDetails } from './PostDetails'
import { PostsTab } from './PostsTab'
import type { Platform, PostDraft } from './types'

const TABS = [
  { id: 'calendar', icon: CalendarDays, label: 'Calendar', view: CalendarTab },
  { id: 'posts', icon: Layers, label: 'Content', view: PostsTab },
  { id: 'comments', icon: MessageCircle, label: 'Comments and replies', view: CommentsTab },
  { id: 'accounts', icon: Plug, label: 'Accounts', view: AccountsTab },
  { id: 'analytics', icon: BarChart3, label: 'Analytics', view: AnalyticsTab },
] as const

export function ContentHub() {
  useUILanguage()
  const { isViewer } = useWorkspaceAccess()
  const [params, setParams] = useSearchParams()
  const tab = TABS.find(x => x.id === params.get('tab')) ?? TABS[0]
  const goTo = React.useCallback((id: string) => setParams(p => { p.set('tab', id); return p }, { replace: true }), [setParams])

  const workspace = useLoad(contentApi.workspace)
  const accounts = useLoad(contentApi.accounts)
  const posts = useLoad(contentApi.posts)
  const agent = useLoad(contentApi.agent)
  const [postId, setPostId] = React.useState('')
  const [draft, setDraft] = React.useState<Partial<PostDraft> | null>(null)
  const [chat, setChat] = React.useState<{ prompt: string } | null>(null)
  const [pausing, setPausing] = React.useState(false)

  // A post stays "publishing" until the platform confirms it, so ask again while one is on its way.
  const { reload: reloadPosts, setData: setPostsData } = posts
  const upsertPost = React.useCallback((savedPost: import('./types').Post) => {
    setPostsData(current => {
      const list = current ?? []
      return [savedPost, ...list.filter(p => p.id !== savedPost.id)]
    })
  }, [setPostsData])
  const sending = (posts.data ?? []).some(p => postStatus(p) === 'publishing')
  React.useEffect(() => {
    if (!sending) return
    // Every 10 seconds: the server publishes within a minute of the time, and the API allows 60 requests a minute.
    const timer = setInterval(reloadPosts, 10000)
    return () => clearInterval(timer)
  }, [sending, reloadPosts])

  const failed = [workspace, accounts, posts, agent].find(x => x.error && !x.data)
  const state: ContentState | null = workspace.data && accounts.data && posts.data && agent.data ? {
    timeZone: workspace.data.timezone, accounts: accounts.data, posts: posts.data, agent: agent.data,
    accountOf: id => accounts.data?.find(a => a.id === id),
    reloadAccounts: accounts.reload, reloadPosts, upsertPost, setAgent: agent.setData,
    openPost: setPostId, compose: (d = {}) => { setPostId(''); setDraft(d) }, askAgent: (prompt = '') => setChat({ prompt }), goTo,
  } : null
  const opened = posts.data?.find(p => p.id === postId)
  const waiting = (posts.data ?? []).filter(p => p.stage === 'needs_approval').length
  const View = tab.view
  // A server without the content API yet (not deployed) answers 404: customers keep the "coming soon" page until it is.
  if (accounts.error && contentNotDeployed()) return <PagePlaceholder title="Content management and scheduling" />

  return (
    <div className="ad-root cn-root">
      <div className="ad-stack">
        <header className="ad-hero cn-hero">
          <HeroScene />
          <span className="ad-hero-icon" aria-hidden="true"><CalendarDays size={38} strokeWidth={1.7} /></span>
          <div className="ad-grow"><h1>{t('Content management and scheduling')}</h1><p>{t('Create your content, schedule it and talk to your audience from one place.')}</p></div>
          <div className="cn-hero-marks">{(Object.keys(PLATFORM_NAME) as Platform[]).map(p => <span key={p}><PlatformMark platform={p} size={26} /></span>)}</div>
        </header>

        <div className="cn-bar">
          <div className="cn-tabs" role="tablist" aria-label={t('Content sections')}>
            {TABS.map(x => <button key={x.id} type="button" role="tab" className="ad-tab" aria-selected={tab.id === x.id} onClick={() => goTo(x.id)}><x.icon size={18} aria-hidden="true" />{t(x.label)}</button>)}
          </div>
          {state && (
            <div className="ad-row cn-bar-end">
              <div className={`cn-agent ${state.agent.paused ? 'is-paused' : ''}`}>
                <button type="button" className="cn-agent-open" onClick={() => state.askAgent()} aria-haspopup="dialog">
                  <Bot size={20} aria-hidden="true" />
                  <span><b>{t('AI agent')}</b><small>{t(state.agent.paused ? 'Paused' : MODES.find(m => m.value === state.agent.mode)!.title)}</small></span>
                  {waiting > 0 && <i className="cn-count" aria-label={t('Waiting for your approval')}>{waiting}</i>}
                </button>
                <button type="button" className="cn-agent-pause" onClick={() => setPausing(true)} aria-label={t(state.agent.paused ? 'Resume the agent' : 'Pause the agent')} title={t(state.agent.paused ? 'Resume the agent' : 'Pause the agent')}>
                  {state.agent.paused ? <Play size={17} /> : <Pause size={17} />}
                </button>
              </div>
              {!isViewer && <button type="button" className="ad-btn ad-btn-primary" onClick={() => state.compose()}><Plus size={18} />{t('Create post')}</button>}
            </div>
          )}
        </div>

        {failed ? <LoadError error={failed.error} onRetry={failed.reload} /> : !state ? <Loading rows={4} /> : (
          <ContentContext.Provider value={state}>
            <View />
            {opened && <PostDetails key={opened.id} post={opened} onClose={() => setPostId('')} />}
            {draft && <Composer initial={draft} onClose={() => setDraft(null)} />}
            {chat && <AgentDrawer seed={chat.prompt} onPause={() => setPausing(true)} onClose={() => setChat(null)} />}
            {pausing && <PauseDialog onClose={() => setPausing(false)} />}
          </ContentContext.Provider>
        )}
      </div>
    </div>
  )
}
