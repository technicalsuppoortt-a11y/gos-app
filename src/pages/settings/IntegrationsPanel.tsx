import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  HelpCircle,
  Info,
  Layers,
  Link2,
  MessageCircleMore,
  Plug,
  Search,
  Settings2,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import type { RootState } from '../../store';
import { auth, db } from '../../backend/firebase';
import { integrationState } from '../../backend/settings';
import { profileSettingsRef } from '../../backend/workspacePreferences';
import { InstagramIcon, FacebookIcon, WhatsAppIcon } from '../inbox/ChannelIcons';
import { GmailIcon, GoogleCalendarIcon, LinkedInIcon, PinterestIcon, TikTokIcon, YouTubeIcon } from './ProviderIcons';
import { Badge, Field, Modal, Toggle } from './kit';
import { friendlyError, safeExternalUrl, settingsApiEnabled, settingsRequest } from './data';
import type { IntegrationState, SettingsData } from './data';
import { useMetaChannels, type MetaChannel } from '../flow-builder/Channels';
import type { Channel, ChannelPage } from '../flow-builder/api';
import { localDemoEnabled, useDemoState } from '../../backend/localDemo';
import './integrations.css';

type GuideStep = {
  step: string;
  title: string;
  detail: string;
};

const allProviders = [
  {
    id: 'meta',
    connectionId: 'meta',
    channel: 'messenger' as MetaChannel,
    name: 'Facebook Messenger',
    category: 'Communication',
    accountLabel: 'Connected Facebook Page',
    accountPlaceholder: 'e.g. Upklick Official Page',
    description: 'Manage Facebook Page messages in your unified inbox and automations.',
    capabilities: ['Unified Inbox DMs', 'AI Auto-Responder'],
    scopes: [
      'Read the Facebook Pages you manage',
      'Receive and reply to Page messages in real time',
    ],
    prerequisites: [
      'Admin access to a Facebook Business Page',
      'Messaging turned on for the Page',
    ],
    guideSteps: [
      {
        step: '01',
        title: 'Make Sure You Are a Page Admin',
        detail: 'Open your Facebook Page → Settings → Page access and confirm your account has full control of the Page.',
      },
      {
        step: '02',
        title: 'Turn On Page Messaging',
        detail: 'In your Page settings, make sure people can message your Page so new conversations can reach your Inbox.',
      },
      {
        step: '03',
        title: 'Authorize via Meta Business Login',
        detail: 'Click "Connect", sign in with your Meta business account, choose the Page you want to connect, and approve every requested permission.',
      },
      {
        step: '04',
        title: 'Test & Enable Automatic Sync',
        detail: 'Send a test message to your Page and check that it appears in your Inbox.',
      },
    ] as GuideStep[],
    proTip: 'Once connected, you can receive and manage customer messages from your Facebook Page inside the system.',
    icon: FacebookIcon,
    color: 'blue',
    status: 'https://metastatus.com/',
  },
  {
    id: 'instagram',
    // Instagram connects through the same Meta login as Messenger, so it shares that connection.
    connectionId: 'meta',
    channel: 'instagram' as MetaChannel,
    name: 'Instagram',
    category: 'Communication',
    accountLabel: 'Connected Instagram Handle',
    accountPlaceholder: 'e.g. @upclick.app',
    description: 'Manage Instagram Business DMs in your unified inbox.',
    capabilities: ['Instagram DMs', 'AI Auto-Responder'],
    scopes: [
      'Read linked Instagram Business accounts',
      'Receive and reply to Instagram direct messages in real time',
    ],
    prerequisites: [
      'An Instagram Professional (Business or Creator) account linked to your Facebook Page',
      'Message control ("Allow access to messages") enabled in Instagram Advanced Messaging settings',
    ],
    guideSteps: [
      { step: '01', title: 'Link Instagram to Your Facebook Page', detail: 'Open your Facebook Page Settings → Linked Accounts → Instagram and ensure your Instagram Business profile is connected.' },
      { step: '02', title: 'Enable Connected Tools in Instagram', detail: 'In the Instagram mobile app, go to Settings & Privacy → Messages and story replies → Message controls and turn on "Allow access to messages".' },
      { step: '03', title: 'Authorize via Meta Business Login', detail: 'Click "Connect" below, sign in with your Facebook Admin account, and select the Instagram account you want to sync.' },
    ] as GuideStep[],
    proTip: 'Instagram uses the same Meta login as Facebook Messenger; connecting either one connects both.',
    icon: InstagramIcon,
    color: 'pink',
    status: 'https://metastatus.com/',
  },
  {
    id: 'whatsapp',
    connectionId: 'whatsapp',
    channel: 'whatsapp' as MetaChannel,
    name: 'WhatsApp Business',
    category: 'Communication',
    accountLabel: 'WhatsApp Business Phone Number / WABA Name',
    accountPlaceholder: 'e.g. +20 100 000 0000 · Upklick Support',
    description: 'Connect WhatsApp Cloud API for customer messaging, broadcasts, and automated AI follow-ups.',
    capabilities: ['WhatsApp Cloud API', 'Automated Follow-ups', 'Approved Templates'],
    scopes: [
      'Access your verified WhatsApp Business Account (WABA) and phone number',
      'Send approved template messages and receive customer replies in real time',
    ],
    prerequisites: [
      'A Meta Business Portfolio (Business Manager) account',
      'A phone number that can receive an SMS or call code and is not active on the regular WhatsApp app',
      'For manual setup: your own Meta app with the WhatsApp product added',
    ],
    guideSteps: [
      {
        step: '01',
        title: 'Prepare Your Phone Number',
        detail: 'Use a number that is not registered on the regular WhatsApp or WhatsApp Business app, or delete that account from the app first.',
      },
      {
        step: '02',
        title: 'Option 1: Connect with Meta',
        detail: 'Click "Connect with Meta", log in to your Meta Business Portfolio, then create or pick your WhatsApp Business profile and verify the number with the 6-digit code.',
      },
      {
        step: '03',
        title: 'Option 2: Connect Manually',
        detail: 'Click "Connect manually", add the Callback URL and Verify token shown to your Meta app webhook and subscribe to "messages", then paste your Phone number ID, permanent access token and App Secret.',
      },
      {
        step: '04',
        title: 'Send a Test Message',
        detail: 'Message your WhatsApp number from another phone and check that the conversation appears in your Inbox.',
      },
    ] as GuideStep[],
    proTip: 'Use Connect with Meta if you are not sure. Choose manual setup only if you already run your own Meta app and have a permanent System User token.',
    icon: WhatsAppIcon,
    color: 'green',
    status: 'https://metastatus.com/',
  },
  {
    id: 'gmail',
    connectionId: 'gmail',
    comingSoon: true,
    name: 'Gmail',
    category: 'Communication',
    accountLabel: 'Connected Gmail / Google Workspace Address',
    accountPlaceholder: 'e.g. support@yourbusiness.com',
    description: 'Send and receive customer emails directly from your connected Gmail or Google Workspace account.',
    capabilities: ['2-Way Email Sync', 'Follow-Up Sequences', 'Custom Sender Identity'],
    scopes: [
      'Read and send business emails on behalf of your connected address',
      'Identify the connected Google Workspace or Gmail account profile',
    ],
    prerequisites: [
      'An active Gmail or Google Workspace business email account',
      'Pop-ups allowed in your browser for Google OAuth sign-in',
      'Admin approval for third-party OAuth apps if using a restricted Google Workspace organization',
    ],
    guideSteps: [
      {
        step: '01',
        title: 'Click Connect on the Gmail Card',
        detail: 'Open the Gmail connection modal and review the email read/send permissions required for unified inbox syncing.',
      },
      {
        step: '02',
        title: 'Select Your Google Account',
        detail: 'Choose your preferred business Gmail or Google Workspace address in the secure Google sign-in window.',
      },
      {
        step: '03',
        title: 'Approve Gmail Workspace Scopes',
        detail: 'Check the permission boxes to allow Upklick to send follow-up emails and sync incoming customer replies.',
      },
      {
        step: '04',
        title: 'Confirm Sender Address & Sync',
        detail: 'Run the connection test to verify SMTP/API readiness and save your preferences to start emailing leads from CRM and Inbox.',
      },
    ] as GuideStep[],
    proTip: 'Connecting a custom domain Google Workspace address (e.g., hello@yourdomain.com) significantly improves email deliverability and customer trust.',
    icon: GmailIcon,
    color: 'red',
    status: 'https://www.google.com/appsstatus/dashboard/',
  },
  {
    id: 'google-calendar',
    connectionId: 'google-calendar',
    comingSoon: true,
    name: 'Google Calendar',
    category: 'Scheduling',
    accountLabel: 'Connected Google Calendar Account',
    accountPlaceholder: 'e.g. bookings@yourbusiness.com (Primary Calendar)',
    description: 'Sync bookings in real time, check live availability, and prevent double bookings automatically.',
    capabilities: ['Real-Time Availability', 'Two-Way Event Sync', 'Conflict Prevention'],
    scopes: [
      'Read calendar busy/free availability blocks in real time',
      'Create, reschedule, and cancel booking events automatically',
    ],
    prerequisites: [
      'A Google account with Google Calendar active',
      'Your primary calendar timezone configured to match your business operating hours',
      'Edit permissions ("Make changes to events") on the target calendar',
    ],
    guideSteps: [
      {
        step: '01',
        title: 'Open the Google Calendar Connection Flow',
        detail: 'Click "Connect" on the Google Calendar card to start linking your scheduling calendar.',
      },
      {
        step: '02',
        title: 'Sign In with Your Google Account',
        detail: 'Select the Google account that hosts the main calendar where you manage your daily appointments.',
      },
      {
        step: '03',
        title: 'Grant Calendar Read & Write Access',
        detail: 'Approve calendar availability and event creation permissions so Upklick can block busy slots and add new client bookings.',
      },
      {
        step: '04',
        title: 'Verify Two-Way Sync',
        detail: 'Click "Test Connection" and enable "Automatic sync" so every appointment booked on your Booking Pages appears on your calendar instantly.',
      },
    ] as GuideStep[],
    proTip: 'Mark personal appointments as "Busy" in your Google Calendar—Upklick automatically hides those time slots on your public booking pages.',
    icon: GoogleCalendarIcon,
    color: 'blue',
    status: 'https://www.google.com/appsstatus/dashboard/',
  },
];

type Provider = typeof allProviders[number];

/** Remove `comingSoon` from a provider above to open its connection again. */
const providers = allProviders.filter(p => !p.comingSoon);

/** Announced only: these have no connect button and are not counted. */
const upcomingProviders = [
  ...allProviders.filter(p => p.comingSoon),
  { name: 'TikTok', category: 'Communication', icon: TikTokIcon },
  { name: 'LinkedIn', category: 'Communication', icon: LinkedInIcon },
  { name: 'YouTube', category: 'Communication', icon: YouTubeIcon },
  { name: 'Pinterest', category: 'Communication', icon: PinterestIcon },
];

const CATEGORIES = [
  { id: 'All integrations', icon: Layers },
  { id: 'Communication', icon: MessageCircleMore },
  { id: 'Scheduling', icon: CalendarDays },
];

export function IntegrationsPanel({ data, refresh }: { data: SettingsData; refresh: () => Promise<void> }) {
  useUILanguage();
  const [demoConnections] = useDemoState<Record<string, IntegrationState>>('integrations', {});
  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id ?? '');
  const uid = useSelector((s: RootState) => s.auth.user?.id ?? '');
  const [liveSavedMap, setLiveSavedMap] = useState<Record<string, IntegrationState>>({});
  const [liveCollectionMap, setLiveCollectionMap] = useState<Record<string, IntegrationState>>({});

  useEffect(() => {
    if (!tenantId || !uid || !auth.currentUser) {
      setLiveSavedMap({});
      setLiveCollectionMap({});
      return;
    }
    const unsubProfile = onSnapshot(
      profileSettingsRef(tenantId, uid),
      snap => {
        const raw = (snap.data()?.value?.integrations ?? {}) as Record<string, Record<string, unknown>>;
        setLiveSavedMap(
          Object.fromEntries(Object.entries(raw).map(([id, item]) => [id, integrationState(item ?? {})]))
        );
      },
      () => {}
    );
    const unsubCol = onSnapshot(
      collection(db, 'tenants', tenantId, 'integrations'),
      snap => {
        const next: Record<string, IntegrationState> = {};
        snap.docs.forEach(d => {
          next[d.id] = integrationState(d.data() as Record<string, unknown>);
        });
        setLiveCollectionMap(next);
      },
      () => {}
    );
    return () => {
      unsubProfile();
      unsubCol();
    };
  }, [tenantId, uid]);

  const mergedIntegrations: Record<string, IntegrationState> = {
    ...data.integrations,
    ...(!auth.currentUser && localDemoEnabled ? demoConnections : {}),
    ...liveSavedMap,
    ...liveCollectionMap,
  };
  data = { ...data, integrations: mergedIntegrations };

  const [category, setCategory] = useState('All integrations');
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Provider | null>(providers.find(p => p.id === params.get('provider') && !p.channel) ?? null);
  const [activeGuideId, setActiveGuideId] = useState<string>(providers.find(p => p.id === params.get('provider'))?.id ?? providers[0].id);
  const [logs, setLogs] = useState<string[] | null>(null);
  const [logError, setLogError] = useState('');
  const guideRef = useRef<HTMLDivElement>(null);
  const role = useSelector((s: RootState) => s.auth.role);

  const close = useCallback(() => {
    setSelected(null);
    setParams(p => {
      p.delete('provider');
      p.delete('connection');
      return p;
    }, { replace: true });
  }, [setParams]);

  const list = providers.filter(
    p =>
      (category === 'All integrations' || p.category === category) &&
      `${p.name} ${p.description} ${p.capabilities.join(' ')} ${translateText(p.name)} ${translateText(p.description)} ${p.capabilities.map(c => translateText(c)).join(' ')}`.toLowerCase().includes(search.toLowerCase()),
  );

  const upcoming = upcomingProviders.filter(
    p =>
      (category === 'All integrations' || p.category === category) &&
      `${p.name} ${translateText(p.name)}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  // Messenger, Instagram and WhatsApp use the real channel connection (the same one the AI and flows reply on) and mirror status to Firebase.
  const meta = useMetaChannels();
  useEffect(() => {
    if (!tenantId || !uid || !auth.currentUser || !Array.isArray(meta.channels)) return;
    const nowIso = new Date().toISOString();
    meta.channels.forEach(ch => {
      const hasLinked = Boolean(ch.external_id || ch.name || (Array.isArray(ch.pages) && ch.pages.length > 0));
      const connected = ch.status === 'connected' && hasLinked;
      const docId = ch.channel === 'messenger' ? 'meta' : ch.channel;
      void setDoc(
        doc(db, 'tenants', tenantId, 'integrations', docId),
        {
          provider: docId,
          channel: ch.channel,
          name: ch.channel === 'messenger' ? 'Facebook Messenger' : ch.channel === 'instagram' ? 'Instagram' : 'WhatsApp Business',
          category: 'Communication',
          status: connected ? 'CONNECTED' : 'NOT_CONNECTED',
          account: connected ? String(ch.name || ch.external_id || ch.pages?.[0]?.name || '') : '',
          providerStatus: connected ? 'operational' : '',
          sync: connected,
          updatedAt: nowIso,
          updatedBy: uid,
        },
        { merge: true }
      ).catch(() => {});
    });
  }, [meta.channels, tenantId, uid]);

  const pagesOf = (c: Channel): ChannelPage[] =>
    c.pages?.length ? c.pages : [{ id: c.external_id ?? '', external_id: c.external_id ?? '', name: c.name }];
  const stateOf = (p: Provider): IntegrationState => {
    if (!p.channel) {
      const saved = data.integrations[p.connectionId];
      if (!saved || (saved.status !== 'Connected' && saved.status !== 'Needs Attention') || !saved.account) {
        return { status: 'Not connected' };
      }
      return saved;
    }
    const c = meta.channels?.find(x => x.channel === p.channel);
    const hasLinked = Boolean(c && (c.external_id || c.name || (Array.isArray(c.pages) && c.pages.length > 0)));
    if (c?.status !== 'connected' || !hasLinked) return { status: 'Not connected' };
    const pages = pagesOf(c);
    // Messenger / Instagram list their Pages under the card, so the summary only counts them.
    const account = p.channel !== 'whatsapp' && pages.length > 1
      ? `${pages.length} ${translateText(p.channel === 'instagram' ? 'accounts' : 'pages')}`
      : c.name ?? c.external_id ?? undefined;
    return { status: 'Connected', account, providerStatus: 'operational' };
  };
  const connectedCount = providers.filter(p => stateOf(p).status === 'Connected').length;
  // The guide always belongs to a card that is on screen, whatever the filters are.
  const activeGuide = list.find(p => p.id === activeGuideId) ?? list[0];

  const openProviderGuide = (providerId: string) => {
    setActiveGuideId(providerId);
    requestAnimationFrame(() => guideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const startConnect = (p: Provider) => {
    setActiveGuideId(p.id);
    if (p.channel) meta.connect(p.channel);
    else setSelected(p);
  };
  // Channels are managed inside the guide panel; Gmail and Calendar have their own dialog.
  const manage = (p: Provider) => {
    if (p.channel) openProviderGuide(p.id);
    else startConnect(p);
  };
  const openManualWhatsApp = () => {
    meta.setManual({ external_id: '', access_token: '', app_secret: '' });
    openProviderGuide('whatsapp');
  };
  const channelsLocked = meta.busy !== null || meta.channels === null;

  const renderChannelManagement = (p: Provider) => {
    const connected = stateOf(p).status === 'Connected';
    const channel = meta.channels?.find(x => x.channel === p.channel);
    return (
      <>
        {meta.picking && meta.picking.channel === p.channel && (
          <div className="intg-block" role="status">
            <h4>{translateText(p.channel === 'instagram' ? 'Choose an Instagram account' : 'Choose a page')}</h4>
            {meta.picking.pages.length === 0 && (
              <p>{translateText(p.channel === 'instagram'
                ? 'No Instagram account found. Link a professional Instagram account to your Facebook Page, then allow it in the Meta window.'
                : 'No pages found. You need to manage the page, and allow it in the Meta window.')}</p>
            )}
            <div className="intg-block-actions">
              <button type="button" className="st-secondary" onClick={() => meta.setPicking(null)}>{translateText('Close')}</button>
            </div>
          </div>
        )}
        {connected && channel && (
          <div className="intg-block">
            <h4>{translateText('Connected accounts')}</h4>
            <ul>
              {pagesOf(channel).map(page => (
                <li key={page.id}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span><bdi>{page.name ?? page.external_id}</bdi></span>
                  {p.channel !== 'whatsapp' && pagesOf(channel).length > 1 && (
                    <button type="button" className="st-secondary" disabled={meta.busy !== null} onClick={() => meta.disconnectPage(channel, page.id, page.name ?? page.external_id)}>
                      {translateText(meta.busy === page.id ? 'Disconnecting…' : 'Disconnect')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <div className="intg-block-actions">
              {p.channel !== 'whatsapp' && (
                <button type="button" className="st-secondary" disabled={meta.busy !== null} onClick={() => meta.connect(p.channel!)}>
                  {translateText(p.channel === 'instagram' ? 'Add another account' : 'Add another page')}
                </button>
              )}
              <button type="button" className="st-secondary" disabled={meta.busy !== null} onClick={() => meta.disconnect(channel, p.name)}>
                {translateText(meta.busy === p.channel ? 'Disconnecting…' : pagesOf(channel).length > 1 ? 'Disconnect all' : 'Disconnect')}
              </button>
              <button type="button" className="st-danger" disabled={meta.busy !== null} onClick={() => meta.deleteData(channel, p.name)}>
                {translateText(meta.busy === `delete:${p.channel}` ? 'Deleting…' : 'Delete data')}
              </button>
            </div>
            {meta.deleted === p.channel && <p role="status">{translateText("Deleting this channel's data. It can take a few minutes.")}</p>}
          </div>
        )}
        {p.channel === 'whatsapp' && !connected && meta.manual && (
          <form className="intg-block" onSubmit={meta.connectManual}>
            <h4>{translateText('Connect with your own Meta app')}</h4>
            <p>{translateText('First add this webhook to your app in Meta, and subscribe to the messages field.')}</p>
            <Field label={translateText("Callback URL")}><input readOnly value={meta.config?.webhook_url ?? ''} /></Field>
            <Field label={translateText("Verify token")}><input readOnly value={meta.config?.verify_token ?? ''} /></Field>
            <Field label={translateText("Phone number ID")}><input required inputMode="numeric" value={meta.manual.external_id} onChange={e => meta.setManual({ ...meta.manual!, external_id: e.target.value })} /></Field>
            <Field label={translateText("Permanent access token")}><input required type="password" autoComplete="off" value={meta.manual.access_token} onChange={e => meta.setManual({ ...meta.manual!, access_token: e.target.value })} /></Field>
            <Field label={translateText("App Secret")}><input required type="password" autoComplete="off" value={meta.manual.app_secret} onChange={e => meta.setManual({ ...meta.manual!, app_secret: e.target.value })} /></Field>
            <div className="st-modal-actions">
              <button type="button" className="st-secondary" onClick={() => meta.setManual(null)}>{translateText('Cancel')}</button>
              <button type="submit" className="st-primary" disabled={meta.busy !== null}>{localizeNode(meta.busy === 'whatsapp' ? 'Connecting…' : 'Connect')}</button>
            </div>
          </form>
        )}
      </>
    );
  };

  const renderGuide = (p: Provider) => {
    const state = stateOf(p);
    const connected = state.status === 'Connected';
    return (
      <section ref={guideRef} className="intg-guide" aria-labelledby="intg-guide-title">
        <header className="intg-guide-head">
          <span className="intg-guide-icon"><BookOpen size={24} /></span>
          <h3 id="intg-guide-title">{translateText(`How to connect ${p.name}`)}</h3>
          <span className="intg-guide-tag">{translateText('Step-by-step guide')}</span>
        </header>

        {state.status === 'Needs Attention' && (
          <p className="intg-alert" role="alert">
            <AlertCircle size={17} />
            <span>{translateText(state.problem || 'Your access needs to be renewed. Reconnect to resume syncing.')}</span>
          </p>
        )}
        {p.channel && renderChannelManagement(p)}

        <div className="intg-guide-body">
          <div className="intg-panel intg-prerequisites">
            <h4><CheckCircle2 size={24} />{translateText('Before You Begin (Prerequisites)')}</h4>
            <ul>
              {p.prerequisites.map(item => (
                <li key={item}><span aria-hidden="true"><Check size={15} strokeWidth={3} /></span>{translateText(item)}</li>
              ))}
            </ul>
          </div>
          <ol className="intg-steps">
            {p.guideSteps.map(gs => (
              <li key={gs.step} className="intg-panel">
                <span className="intg-step-num" aria-hidden="true">{gs.step}</span>
                <div>
                  <h4>{translateText(gs.title)}</h4>
                  <p>{translateText(gs.detail)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="intg-note">
          <Info size={26} />
          <div className="intg-note-text">
            <b>{translateText('Important note')}</b>
            <p>{translateText(p.proTip)}</p>
          </div>
          <div className="intg-note-actions">
            {p.channel === 'instagram' && !connected && meta.config?.instagram_page && (
              <button type="button" className="st-secondary" disabled={channelsLocked} onClick={() => meta.connect('instagram', true)}>
                {translateText('Connect through a Facebook Page instead')}
              </button>
            )}
            {p.channel === 'whatsapp' && !connected && !meta.manual && (
              <button type="button" className="st-secondary" onClick={openManualWhatsApp}>{translateText('Connect manually')}</button>
            )}
            {!(p.channel && connected) && (
              <button type="button" className="st-primary" disabled={!!p.channel && channelsLocked} onClick={() => startConnect(p)}>
                {connected ? <Settings2 size={18} /> : <Link2 size={18} />}
                {translateText(
                  connected ? `Manage ${p.name}`
                    : p.channel && meta.busy === p.channel ? 'Opening Meta…'
                    : p.channel === 'whatsapp' ? 'Connect with Meta'
                    : `Connect ${p.name}`,
                )}
              </button>
            )}
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="intg">
      <header className="intg-head">
        <span className="intg-head-icon"><Plug size={38} /></span>
        <div>
          <h2>{translateText('Integrations')}</h2>
          <p>{translateText('Connect your core communication and scheduling channels in one place to run your business seamlessly.')}</p>
        </div>
      </header>

      <div className="intg-toolbar">
        <div className="intg-tabs" role="group" aria-label={translateText('Integration categories')}>
          {CATEGORIES.map(c => (
            <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
              <c.icon size={20} />
              {translateText(c.id)}
            </button>
          ))}
        </div>
        <div className="intg-toolbar-end">
          <span className="intg-count">
            <CheckCircle2 size={18} />
            <span><bdi dir="ltr">{connectedCount} / {providers.length}</bdi> {translateText('Connected')}</span>
          </span>
          <label className="st-search intg-search">
            <input
              aria-label={translateText('Search integrations')}
              placeholder={translateText('Search for an integration…')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <Search size={18} />
          </label>
        </div>
      </div>

      {list.length > 0 && (
        <div className="intg-cards">
          {list.map(p => {
            const state = stateOf(p);
            const connected = state.status === 'Connected';
            const attention = state.status === 'Needs Attention';
            return (
              <article key={p.id} id={`integration-${p.id}`} className={`intg-card${p.id === activeGuide?.id ? ' is-active' : ''}`}>
                <p.icon size={54} />
                <h3>
                  {/* Stretched over the whole card, so clicking anywhere opens that provider's guide. */}
                  <button type="button" className="intg-card-select" aria-pressed={p.id === activeGuide?.id} onClick={() => setActiveGuideId(p.id)}>
                    {translateText(p.name)}
                  </button>
                </h3>
                <span className={`intg-status${connected ? ' is-on' : attention ? ' is-warning' : ''}`}>
                  {connected ? <CheckCircle2 size={18} /> : attention ? <AlertCircle size={18} /> : <Circle size={16} />}
                  {translateText(connected ? 'Connected' : attention ? 'Needs attention' : 'Not connected')}
                </span>
                <button
                  type="button"
                  className={`intg-card-action ${connected ? 'st-secondary' : 'st-primary'}`}
                  disabled={!!p.channel && !connected && channelsLocked}
                  onClick={() => (connected ? manage(p) : startConnect(p))}
                >
                  {connected ? <Settings2 size={18} /> : <Link2 size={18} />}
                  {translateText(
                    connected ? 'Manage'
                      : attention ? 'Fix connection'
                      : p.channel && meta.busy === p.channel ? 'Opening Meta…'
                      : 'Connect',
                  )}
                </button>
              </article>
            );
          })}
        </div>
      )}

      {upcoming.length > 0 && (
        <ul className="intg-upcoming" aria-label={translateText('Coming soon')}>
          {upcoming.map(p => (
            <li key={p.name}>
              <p.icon size={34} />
              <b>{p.name}</b>
              <span>{translateText('Coming soon')}</span>
            </li>
          ))}
        </ul>
      )}

      {meta.error && meta.busy === null && (
        <p className="intg-alert" role="alert"><AlertCircle size={17} /><span>{translateText(meta.error)}</span></p>
      )}

      {activeGuide ? renderGuide(activeGuide) : upcoming.length === 0 && (
        <div className="st-empty">
          <Search size={30} />
          <h3>{translateText('No integrations found')}</h3>
          <p>{translateText('Try a different search or category.')}</p>
          <button type="button" className="st-secondary" onClick={() => { setSearch(''); setCategory('All integrations'); }}>
            {translateText('Clear filters')}
          </button>
        </div>
      )}

      {(role === 'ADMIN' || role === 'SUPER_ADMIN') && (
        <button
          type="button"
          className="st-link"
          onClick={async () => {
            setLogs([]);
            setLogError('');
            try {
              const result = await settingsRequest<{ entries: string[] }>('/integrations/logs');
              setLogs(result.entries);
            } catch (e) {
              setLogError(friendlyError(e));
            }
          }}
        >
          {translateText('Admin logs ')}
          <ArrowRight size={14} />
        </button>
      )}

      {localizeNode(
        selected && (
          <ConnectionModal
            provider={selected}
            state={data.integrations[selected.connectionId]}
            returned={params.get('connection') === 'return'}
            close={close}
            refresh={refresh}
          />
        ),
      )}

      {localizeNode(
        logs && (
          <Modal title={translateText('Integration activity logs')} close={() => setLogs(null)}>
            {localizeNode(
              logError ? (
                <p className="st-error" role="alert">
                  {localizeNode(logError)}
                </p>
              ) : logs.length ? (
                <ul className="st-log-list">
                  {localizeNode(logs.map((l, i) => <li key={i}>{localizeNode(l)}</li>))}
                </ul>
              ) : (
                <p>{translateText('No activity has been recorded.')}</p>
              ),
            )}
          </Modal>
        ),
      )}
    </div>
  );
}

function ConnectionModal({
  provider,
  state,
  returned,
  close,
  refresh,
}: {
  provider: Provider;
  state?: IntegrationState;
  returned: boolean;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  useUILanguage();
  const userEmail = useSelector((s: RootState) => s.auth.user?.email ?? '');
  const [step, setStep] = useState(state?.status === 'Connected' || returned ? 1 : 0);
  const [connection, setConnection] = useState(state);
  const [accountInput, setAccountInput] = useState(state?.account ?? userEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tested, setTested] = useState(false);
  const [sync, setSync] = useState(state?.sync ?? true);
  const [disconnect, setDisconnect] = useState(false);

  const validate = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const result = await settingsRequest<IntegrationState>(`/integrations/${provider.connectionId}`);
      if (result.status !== 'Connected') {
        throw new Error(
          result.problem ||
            'Authorization is not complete. Return to the provider and approve the requested access.',
        );
      }
      setConnection(result);
      if (result.account) setAccountInput(result.account);
      setStep(1);
      await refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }, [provider.connectionId, refresh]);

  useEffect(() => {
    if (returned) void validate();
  }, [returned, validate]);

  async function authorize() {
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...(accountInput.trim() ? { account: accountInput.trim() } : {}),
        returnUrl: `${window.location.origin}/dashboard/settings/integrations?provider=${provider.id}&connection=return`,
      };
      const result = await settingsRequest<IntegrationState & { authorizeUrl?: string }>(
        `/integrations/${provider.connectionId}/authorize`,
        payload,
      );
      if (result && typeof result.authorizeUrl === 'string' && result.authorizeUrl) {
        window.location.assign(safeExternalUrl(result.authorizeUrl));
        return;
      }
      setConnection(result);
      if (result?.account) setAccountInput(result.account);
      setStep(1);
      await refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={translateText(`Connect ${provider.name}`)} close={close}>
      <ol className="st-steps">
        {localizeNode(
          ['Permissions', 'Validate connection', 'Preferences'].map((s, i) => (
            <li className={i <= step ? 'active' : ''} key={s}>
              <span>{localizeNode(i < step ? <CheckCircle2 size={14} /> : i + 1)}</span>
              {localizeNode(s)}
            </li>
          )),
        )}
      </ol>

      {localizeNode(
        step === 0 && (
          <>
            <div className="st-empty compact">
              <span className={`st-service-icon ${provider.color}`}>
                <provider.icon size={29} />
              </span>
              <h3>
                {translateText('Bring ')}
                {localizeNode(provider.name)}
                {translateText(' into your workspace')}
              </h3>
              <p>{localizeNode(provider.description)}</p>
            </div>

            <div className="st-modal-guide-box">
              <h4>
                <HelpCircle size={14} />
                <span>{translateText('Quick Connection Steps')}</span>
              </h4>
              <ol className="st-modal-guide-list">
                {provider.guideSteps.map(gs => (
                  <li key={gs.step}>
                    <b>{localizeNode(gs.title)}:</b> {localizeNode(gs.detail)}
                  </li>
                ))}
              </ol>
            </div>

            <Field label={translateText(provider.accountLabel)}>
              <input
                value={accountInput}
                onChange={e => setAccountInput(e.target.value)}
                placeholder={translateText(provider.accountPlaceholder)}
              />
            </Field>

            <h3 style={{ marginTop: 16 }}>{translateText('Permissions you’ll review')}</h3>
            <ul className="st-scope-list">
              {localizeNode(
                provider.scopes.map(s => (
                  <li key={s}>
                    <ShieldCheck size={17} />
                    {localizeNode(s)}
                  </li>
                )),
              )}
            </ul>
            <p className="st-note">
              {translateText(
                'You’ll authorize access securely and sync your connection state in the cloud. You can disconnect at any time.',
              )}
            </p>
            <button
              type="button"
              className="st-primary st-full"
              disabled={busy}
              onClick={() => void authorize()}
            >
              <ExternalLink size={16} />
              {localizeNode(busy ? 'Connecting…' : 'Connect / Authorize')}
            </button>
          </>
        ),
      )}

      {localizeNode(
        step === 1 && (
          <>
            <div className="st-connection-account">
              <CheckCircle2 size={25} />
              <div>
                <b>
                  {localizeNode(
                    connection?.status === 'Connected' ? 'Connected account' : 'Validate your connection',
                  )}
                </b>
                <p>
                  {localizeNode(
                    connection?.account || 'We’ll verify your authorization with the provider.',
                  )}
                </p>
              </div>
              {localizeNode(
                connection?.status === 'Connected' && <Badge>{translateText('Connected')}</Badge>,
              )}
            </div>
            <p>{translateText('Test your connection before enabling automatic syncing.')}</p>
            {localizeNode(
              tested && (
                <p className="st-success" role="status">
                  <CheckCircle2 size={17} />
                  {translateText('Connection test passed.')}
                </p>
              ),
            )}
            <div className="st-modal-actions">
              <button
                type="button"
                className="st-secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setTested(false);
                  setError('');
                  try {
                    const result = await settingsRequest<{ ok: boolean; problem?: string }>(
                      `/integrations/${provider.connectionId}/test`,
                      {},
                    );
                    if (!result.ok) {
                      throw new Error(
                        result.problem ||
                          'The provider could not complete the test. Reauthorize access and try again.',
                      );
                    }
                    setTested(true);
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Plug size={15} />
                {localizeNode(busy ? 'Testing…' : 'Test Connection')}
              </button>
              <button
                type="button"
                className="st-primary"
                disabled={connection?.status !== 'Connected' || busy}
                onClick={() => setStep(2)}
              >
                {translateText('Continue ')}
                <ArrowRight size={15} />
              </button>
            </div>
            <button type="button" className="st-link" disabled={busy} onClick={() => void validate()}>
              {translateText('Validate authorization again')}
            </button>
          </>
        ),
      )}

      {localizeNode(
        step === 2 && (
          <>
            <h3>{translateText('Connection preferences')}</h3>
            <div className="st-preference">
              <span>
                <b>{translateText('Automatic sync')}</b>
                <small>{translateText('Keep your connected account and Upklick up to date.')}</small>
              </span>
              <Toggle label="Automatic sync" checked={sync} onChange={setSync} />
            </div>
            <Field label={translateText("Connected account")}>
              <input
                value={accountInput || (connection?.account ?? '')}
                onChange={e => setAccountInput(e.target.value)}
                placeholder={translateText(provider.accountPlaceholder)}
              />
            </Field>
            <div className="st-modal-actions">
              <button
                type="button"
                className="st-danger"
                onClick={() => setDisconnect(true)}
                disabled={busy}
              >
                <Unplug size={15} />
                {translateText('Disconnect')}
              </button>
              <button
                type="button"
                className="st-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const trimmedAccount = accountInput.trim() || connection?.account;
                    await settingsRequest(
                      `/integrations/${provider.connectionId}/settings`,
                      { sync, ...(trimmedAccount ? { account: trimmedAccount } : {}) },
                      'PATCH',
                    );
                    await refresh();
                    close();
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {localizeNode(busy ? 'Saving…' : 'Save connection')}
              </button>
            </div>
          </>
        ),
      )}

      {localizeNode(
        disconnect && (
          <div className="st-disconnect-confirm">
            <p>
              {translateText('Disconnect ')}
              {localizeNode(provider.name)}
              {translateText('? Syncing will stop. Your historical records will be kept.')}
            </p>
            <div className="st-modal-actions">
              <button type="button" className="st-secondary" onClick={() => setDisconnect(false)}>
                {translateText('Keep connected')}
              </button>
              <button
                type="button"
                className="st-danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    await settingsRequest(`/integrations/${provider.connectionId}`, undefined, 'DELETE');
                    await refresh();
                    close();
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {translateText('Confirm disconnect')}
              </button>
            </div>
          </div>
        ),
      )}

      {localizeNode(
        error && (
          <div className="st-error-box" role="alert">
            <AlertCircle size={18} />
            <div>
              <b>{translateText('Connection needs attention')}</b>
              <p>{localizeNode(error)}</p>
              <button
                type="button"
                className="st-link"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setStep(0);
                }}
              >
                {translateText('Fix: review connection setup ')}
                <ArrowRight size={14} />
              </button>
              {localizeNode(
                provider.status && (
                  <a href={provider.status} target="_blank" rel="noreferrer">
                    {translateText('Check provider status ')}
                    <ExternalLink size={13} />
                  </a>
                ),
              )}
            </div>
          </div>
        ),
      )}

      {localizeNode(
        !settingsApiEnabled && (
          <p className="st-note">
            {translateText(
              'Provider connections will be available once your workspace administrator connects the integration service.',
            )}
          </p>
        ),
      )}
    </Modal>
  );
}
