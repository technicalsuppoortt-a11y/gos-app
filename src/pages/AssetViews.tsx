import { useActiveBrandKit, brandKitCssVars } from '../branding/activeBrandKit';
import { applyFunnelBrand } from '../branding/funnelBrand';
import '../branding/funnel-brand.css';
import { thumbnailImageProps } from '../utils/thumbnailImages';
import { CRMRouting } from './CRMRouting';
import { listPageLeadCaptureElements } from './funnel-systeme-model';
import { changeSection } from './funnel-tree';
import { executeButtonAction } from './button-actions';
import { SUPPORTED_CURRENCIES } from '../utils/currency';
import { PublishedAssetLink } from './PublishedAssetLink';
import { motion } from 'framer-motion';
import { useActiveLine, useWorkspaceMotion } from './WorkspaceMotion';
import { AssetAsyncButton } from './AssetAsyncButton';
import { formatDisplayMessage, useUILanguage, localizeNode, translateText } from '../i18n/display';
import {OrderedElementParts} from './element-reordering';
import type {BuilderSection} from './BuilderWorkspace';
import {usePageTemplateCatalog} from '../backend/pageTemplateCatalog';
import type {PageTemplate} from './page-templates';
import { DomainExportDialog } from './DomainExportDialog';
import { AssetSelect, AssetSearch, FilterChips } from './AssetControls';
import { Suspense, memo, useCallback, useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Dispatch, SetStateAction, ReactNode } from 'react';
import { preloadableLazy } from '../router/preloadableLazy';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, backendError } from '../backend/firebase';
import { flushAssetWrites } from '../backend/workspace';
import { unpublishWorkspaceAsset } from '../backend/hosting';
import { encodeFirestoreValue } from '../backend/firestoreCodec';
import { PUBLISHED_SITES, SITE_DOMAINS, mapFirestoreDomainToModel, normalizeHost, updateSiteDomain, deleteSiteDomain, toggleSiteDomainStatus } from '../backend/siteDomains';
import { Modal } from './settings/kit';
import { AlertCircle, ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, Download, ExternalLink, Eye, Filter, Globe, GripVertical, LayoutGrid, Layers, Link2, List, LoaderCircle, LockKeyhole, Monitor, Pencil, Plus, Save, Settings, ShieldCheck, Smartphone, Sparkles, Tablet, Trash2 } from 'lucide-react';
import { AssetOptionsMenu as OptionsMenu } from './AssetOptionsMenu';
import {
  formatAbsoluteUpdated,
  formatRelativeUpdated,
  funnelNeedsAttention,
  getFunnelDisplayUrl,
  getFunnelStepHealth,
  isFunnelPaused,
} from './funnel-health';
import { showToast } from '../utils/toast';
import type { BuilderPage } from './BuilderWorkspace';
import type { Asset, BuilderMode, Dialog, Domain, Workspace } from './asset-model';

const FunnelStepWorkspace = preloadableLazy(() => import('./FunnelStepWorkspace').then(m => ({ default: m.FunnelStepWorkspace })));
const PageTemplateCards = preloadableLazy(() => import('./PageTemplateLibrary').then(m => ({ default: m.PageTemplateCards })));
const PublishedPage = preloadableLazy(() => import('./PublishedPage').then(m => ({ default: m.PublishedPage })));
const SectionPreview = preloadableLazy(() => import('./BuilderWorkspace').then(m => ({ default: m.SectionPreview })));
type Actions = {
    label: string;
    onSelect: () => void;
}[];
type Open = (dialog: Dialog) => void;
type Go = (path: string) => void;
export function Status({ value }: {
    value: string;
}) {
  useUILanguage(); return <span className={`aw-badge ${['Published', 'Connected', 'Active'].includes(value) ? 'green' : value === 'Pending' ? 'orange' : ['Disconnected', 'Inactive'].includes(value) ? 'red' : 'gray'}`}><i />{localizeNode(value)}</span>; }
export function Empty({ title, description, action }: {
    title: string;
    description: string;
    action?: ReactNode;
}) {
  useUILanguage(); return <div className="aw-empty"><Layers size={30}/><h3>{localizeNode(title)}</h3><p>{localizeNode(description)}</p>{localizeNode(action)}</div>; }
function Devices({ device, setDevice }: {
    device: string;
    setDevice: (value: string) => void;
}) {
  useUILanguage(); return <div className="aw-devices">{localizeNode([{ name: 'Desktop', Icon: Monitor }, { name: 'Tablet', Icon: Tablet }, { name: 'Mobile', Icon: Smartphone }].map(({ name, Icon }) => <button key={name} aria-label={translateText(name)} title={translateText(name)} aria-pressed={device === name} className={device === name ? 'active' : ''} onClick={() => setDevice(name)}><Icon size={16}/></button>))}</div>; }

const WebsiteTemplatesSection = memo(function WebsiteTemplatesSection({
  section,
  go,
  open,
  installTemplate,
}: {
  section: string;
  go: Go;
  open: Open;
  installTemplate: (template: PageTemplate) => void | Promise<unknown>;
}) {
  useUILanguage();
  const pageTemplates = usePageTemplateCatalog();
  const websiteTemplates = useMemo(
    () => pageTemplates.filter(template => template.mode === 'website'),
    [pageTemplates],
  );
  return (
    <section className="aw-panel aw-template-section">
      <header>
        <span className="aw-heading-icon"><Layers size={22}/></span>
        <div>
          <h3>{translateText('Website Templates')}</h3>
          <p>{translateText('Choose from starter templates or personalize your business website.')}</p>
        </div>
        <button className="aw-text-button" onClick={() => go(section + '?tab=templates')}>
          {translateText('View All Templates ')}<ArrowRight size={14}/>
        </button>
      </header>
      <div className="aw-templates" id="aw-templates">
        <article className="aw-ai-template bg-gradient-to-br from-indigo-50 via-purple-50 to-indigo-100/60 border border-indigo-200/60">
          <span className="aw-ai-spark"><Sparkles size={28}/></span>
          <h3>{translateText('Build with AI')}</h3>
          <p>{translateText('Your business. Your brand. A head start in minutes.')}</p>
          <ul className="aw-ai-features">
            <li><Check size={13}/>{translateText('Personalized page content')}</li>
            <li><Check size={13}/>{translateText('Your goals and brand colors')}</li>
            <li><Check size={13}/>{translateText('Fully editable layouts')}</li>
          </ul>
          <button className="aw-primary" onClick={() => open({ type: 'ai' })}>{translateText('Create with AI ✨')}</button>
        </article>
        <Suspense fallback={null}>
          <PageTemplateCards templates={websiteTemplates} install={installTemplate}/>
        </Suspense>
      </div>
    </section>
  );
});

function resolveFunnelRowStatus(item: Asset) {
  if (item.archived) return { label: 'Archived', cls: 'is-archived' };
  if (isFunnelPaused(item)) return { label: 'Paused', cls: 'is-paused' };
  if (funnelNeedsAttention(item)) return { label: 'Needs attention', cls: 'is-attention' };
  if (item.document.funnel.status === 'Published') return { label: 'Live', cls: 'is-live' };
  return { label: 'Draft', cls: 'is-draft' };
}

const FunnelTableRow = memo(function FunnelTableRow({
  item,
  section,
  language,
  renderedAt,
  isViewer,
  onOpenAsset,
  onOpenDomain,
  getRowMenuActions,
}: {
  item: Asset;
  section: string;
  language: string;
  renderedAt: number;
  isViewer?: boolean;
  onOpenAsset: (path: string) => void;
  onOpenDomain: (assetId: string) => void;
  getRowMenuActions: (item: Asset) => Actions;
}) {
  const rowStatus = resolveFunnelRowStatus(item);
  const stepHealth = getFunnelStepHealth(item);
  const segCount = Math.min(6, Math.max(1, stepHealth.total || 1));
  const filledSegs = stepHealth.total === 0
    ? 0
    : Math.round((stepHealth.ready / stepHealth.total) * segCount);
  const displayUrl = getFunnelDisplayUrl(item);
  const relative = formatRelativeUpdated(item.updated, language, renderedAt);
  const absolute = formatAbsoluteUpdated(item.updated, language);

  return (
    <tr className="fn-table-row">
      <td>
        <div className="fn-funnel-cell">
          <span className="fn-funnel-icon" aria-hidden="true">
            <Filter size={16}/>
          </span>
          <div className="fn-funnel-copy">
            <button
              type="button"
              className="fn-funnel-name"
              title={item.name}
              onClick={() => onOpenAsset(`${section}/${item.id}`)}
            >
              {item.name}
            </button>
            {displayUrl ? (
              isViewer ? (
                <span className="fn-funnel-url" dir="ltr">{displayUrl}</span>
              ) : (
                <button
                  type="button"
                  className="fn-funnel-url"
                  dir="ltr"
                  aria-label={formatDisplayMessage('Change domain for {{0}}', item.name)}
                  onClick={() => onOpenDomain(item.id)}
                >
                  {displayUrl}
                </button>
              )
            ) : !isViewer ? (
              <button
                type="button"
                className="fn-funnel-url is-unconnected"
                onClick={() => onOpenDomain(item.id)}
              >
                {translateText('Connect domain')}
              </button>
            ) : null}
          </div>
        </div>
      </td>
      <td data-label={translateText('Status')}>
        <span className={`fn-status-pill ${rowStatus.cls}`}>
          <i aria-hidden="true"/>
          <span>{translateText(rowStatus.label)}</span>
        </span>
      </td>
      <td data-label={translateText('Updated')}>
        <div className="fn-updated-cell">
          <strong>{relative || absolute}</strong>
          {relative && absolute && <small>{absolute}</small>}
        </div>
      </td>
      <td data-label={translateText('Steps')}>
        <div
          className="fn-steps-cell"
          aria-label={formatDisplayMessage('{{0}} of {{1}} steps ready', stepHealth.ready.toLocaleString(language), stepHealth.total.toLocaleString(language))}
        >
          <div className="fn-step-bars" aria-hidden="true">
            {Array.from({ length: segCount }, (_, idx) => (
              <span
                key={idx}
                className={`fn-step-seg${idx < filledSegs ? ' is-filled' : ''}`}
              />
            ))}
          </div>
          <span className="fn-steps-ratio" dir="ltr">
            {stepHealth.ready.toLocaleString(language)} / {stepHealth.total.toLocaleString(language)}
          </span>
        </div>
      </td>
      <td className="is-actions" data-label={translateText('Actions')}>
        <div className="fn-actions-cell">
          <button
            type="button"
            className="fn-open-btn"
            onClick={() => onOpenAsset(`${section}/${item.id}`)}
          >
            <span>{translateText('Open')}</span>
            <ArrowRight size={13}/>
          </button>
          <OptionsMenu
            label={formatDisplayMessage('Options for {{0}}', item.name)}
            actions={getRowMenuActions(item)}
          />
        </div>
      </td>
    </tr>
  );
});

const FunnelGridCard = memo(function FunnelGridCard({
  item,
  section,
  language,
  isViewer,
  onOpenAsset,
  onOpenDomain,
  onPreview,
  getActions,
}: {
  item: Asset;
  section: string;
  language: string;
  isViewer?: boolean;
  onOpenAsset: (path: string) => void;
  onOpenDomain: (assetId: string) => void;
  onPreview: (assetId: string) => void;
  getActions: (item: Asset) => Actions;
}) {
  return (
    <article className="aw-asset-card">
      <div
        role="button"
        tabIndex={0}
        className="aw-asset-image"
        aria-label={formatDisplayMessage('Open {{0}}', item.name)}
        onClick={() => onOpenAsset(`${section}/${item.id}`)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenAsset(`${section}/${item.id}`);
          }
        }}
      >
        <AssetThumbnail asset={item}/>
      </div>
      <div className="aw-card-body">
        <div className="aw-card-title-row">
          <h3 title={item.name}>{item.name}</h3>
          <Status value={item.document.funnel.status}/>
        </div>
        <div className="aw-card-meta">
          <span><Layers size={12}/>{localizeNode(item.document.pages.length)} {translateText('Steps')}</span>
          {item.domain ? (
            isViewer ? (
              <span className="aw-text-button fn-domain-badge">
                <Link2 size={12}/>{localizeNode(item.domain)}
              </span>
            ) : (
              <button
                type="button"
                className="aw-text-button fn-domain-badge"
                aria-label={formatDisplayMessage('Change domain for {{0}}', item.name)}
                onClick={() => onOpenDomain(item.id)}
              >
                <Link2 size={12}/>{localizeNode(item.domain)}<ChevronDown size={10}/>
              </button>
            )
          ) : !isViewer ? (
            <button
              type="button"
              className="aw-text-button fn-connect-domain-btn"
              onClick={() => onOpenDomain(item.id)}
            >
              <Link2 size={12}/>{translateText('Connect domain')}
            </button>
          ) : null}
          <small className="aw-updated">
            <CalendarDays size={11}/>
            {formatAbsoluteUpdated(item.updated, language)}
          </small>
        </div>
        <PublishedAssetLink asset={item} showUrl/>
        <footer>
          {!isViewer && (
            <button type="button" className="aw-edit" onClick={() => onOpenAsset(`${section}/${item.id}`)}>
              <Pencil size={12.5}/>{translateText('Edit')}
            </button>
          )}
          <button type="button" className="aw-secondary" onClick={() => onPreview(item.id)}>
            <Eye size={12.5}/>{translateText('Preview')}
          </button>
          {!isViewer && <OptionsMenu label={formatDisplayMessage('Options for {{0}}', item.name)} actions={getActions(item)}/>}
        </footer>
      </div>
    </article>
  );
});
export function AssetHub({ installTemplate, library, loading, assets, kind, section, query, setQuery, status, setStatus, sort, setSort, list, setList, archived, setArchived, open, go, actions, workspaceName, isViewer, onOpenTemplates, onCreate, createOptions }: {
    installTemplate: (template:PageTemplate)=>void | Promise<unknown>;
    library: Asset[];
    loading: boolean;
    assets: Asset[];
    kind: BuilderMode;
    section: string;
    query: string;
    setQuery: (v: string) => void;
    status: string;
    setStatus: (v: string) => void;
    sort: string;
    setSort: (v: string) => void;
    list: boolean;
    setList: (v: boolean) => void;
    archived: boolean;
    setArchived: (v: boolean) => void;
    open: Open;
    go: Go;
    actions: (asset: Asset) => Actions;
    workspaceName?: string;
    isViewer?: boolean;
    onOpenTemplates?: () => void;
    onCreate?: () => void;
    createOptions?: Actions;
}) {
  const language = useUILanguage();
  const { reveal, card } = useWorkspaceMotion();
  const funnelFilterLine = useActiveLine('funnel-status-segment');
  const [renderedAt] = useState(() => Date.now());
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const [page, setPage] = useState(1);

  const {
    activeCount,
    archivedCount,
    totalStepPages,
    liveCount,
    publishedCount,
    draftCount,
    attentionCount,
    livePercent,
  } = useMemo(() => {
    let active = 0;
    let pages = 0;
    let live = 0;
    let published = 0;
    let draft = 0;
    let attention = 0;
    for (const item of library) {
      if (item.archived) continue;
      active += 1;
      pages += item.document.pages?.length ?? 0;
      const st = item.document.funnel.status;
      if (st === 'Published') {
        published += 1;
        if (!isFunnelPaused(item)) live += 1;
      } else if (st === 'Draft') {
        draft += 1;
      }
      if (funnelNeedsAttention(item)) attention += 1;
    }
    return {
      activeCount: active,
      archivedCount: library.length - active,
      totalStepPages: pages,
      liveCount: live,
      publishedCount: published,
      draftCount: draft,
      attentionCount: attention,
      livePercent: active ? Math.round((live / active) * 100) : 0,
    };
  }, [library]);

  const websiteCounts = useMemo(
    () => [
      { label: 'All', count: activeCount, status: 'All Status' },
      { label: 'Published', count: publishedCount, status: 'Published' },
      { label: 'Draft', count: draftCount, status: 'Draft' },
      { label: 'Archived', count: archivedCount, status: 'All Status', archived: true },
    ],
    [activeCount, publishedCount, draftCount, archivedCount],
  );

  const totalTablePages = Math.max(1, Math.ceil(assets.length / rowsPerPage));
  const currentPage = Math.min(Math.max(1, page), totalTablePages);
  const pagedAssets = useMemo(
    () => assets.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage),
    [assets, currentPage, rowsPerPage],
  );

  const filters = useMemo(
    () => [
      ...(query ? [{ label: `Search: ${query}`, remove: () => setQuery('') }] : []),
      ...(status !== 'All Status' ? [{ label: status, remove: () => setStatus('All Status') }] : []),
      ...(sort !== 'Last Updated' ? [{ label: `Sort: ${sort}`, remove: () => setSort('Last Updated') }] : []),
      ...(archived ? [{ label: 'Archived', remove: () => setArchived(false) }] : []),
    ],
    [query, status, sort, archived, setQuery, setStatus, setSort, setArchived],
  );

  const clearAllFilters = useCallback(() => {
    setQuery('');
    setStatus('All Status');
    setSort('Last Updated');
    setArchived(false);
    setPage(1);
  }, [setQuery, setStatus, setSort, setArchived]);

  const goRef = useRef(go);
  goRef.current = go;
  const openRef = useRef(open);
  openRef.current = open;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const handleOpenAsset = useCallback((path: string) => goRef.current(path), []);
  const handleOpenDomain = useCallback((assetId: string) => openRef.current({ type: 'domain-select', assetId }), []);
  const handlePreviewAsset = useCallback((assetId: string) => openRef.current({ type: 'preview', assetId }), []);
  const getGridActions = useCallback((item: Asset) => actionsRef.current(item), []);
  const getRowMenuActions = useCallback(
    (item: Asset): Actions =>
      isViewer
        ? [{ label: 'Preview', onSelect: () => openRef.current({ type: 'preview', assetId: item.id }) }]
        : [
            { label: 'Preview', onSelect: () => openRef.current({ type: 'preview', assetId: item.id }) },
            {
              label: item.domain ? 'Manage domain' : 'Connect domain',
              onSelect: () => openRef.current({ type: 'domain-select', assetId: item.id }),
            },
            ...actionsRef.current(item),
          ],
    [isViewer],
  );

  if (kind === 'funnel') {
    const kpiCards = [
      {
        key: 'total',
        tone: 'is-total',
        label: translateText('TOTAL FUNNELS'),
        value: activeCount,
        sub: formatDisplayMessage('{{0}} pages in total', totalStepPages.toLocaleString(language)),
        targetStatus: 'All Status',
      },
      {
        key: 'live',
        tone: 'is-live',
        label: translateText('LIVE'),
        value: liveCount,
        sub: formatDisplayMessage('{{0}}% of your funnels', livePercent.toLocaleString(language)),
        targetStatus: 'Published',
      },
      {
        key: 'draft',
        tone: 'is-draft',
        label: translateText('DRAFTS'),
        value: draftCount,
        sub: translateText('Not published yet'),
        targetStatus: 'Draft',
      },
      {
        key: 'attention',
        tone: 'is-attention',
        label: translateText('NEEDS ATTENTION'),
        value: attentionCount,
        sub: translateText(attentionCount > 0 ? 'A step needs setup' : 'All steps look good'),
        targetStatus: 'Needs attention',
      },
    ];
    const segmentTabs = [
      { label: 'All', value: 'All Status' },
      { label: 'Live', value: 'Published' },
      { label: 'Draft', value: 'Draft' },
      { label: 'Needs attention', value: 'Needs attention' },
    ];
    const summaryText = sort === 'Name'
      ? formatDisplayMessage(
          assets.length === 1 ? '{{0}} funnel, A–Z' : '{{0}} funnels, A–Z',
          assets.length.toLocaleString(language),
        )
      : formatDisplayMessage(
          assets.length === 1 ? '{{0}} funnel, newest first' : '{{0}} funnels, newest first',
          assets.length.toLocaleString(language),
        );

    const pageNumbers = Array.from({ length: totalTablePages }, (_, idx) => idx + 1).slice(
      Math.max(0, currentPage - 3),
      Math.max(5, currentPage + 2),
    );

    return (
      <div className="fn-hub">
        {/* 1. Outside-card Page Header */}
        <motion.header {...reveal} className="fn-page-header">
          <div className="fn-page-title-block">
            <div className="fn-page-eyebrow">
              <span>{workspaceName || 'Upklick Workspace'}</span>
              <span aria-hidden="true">/</span>
              <span>{translateText('Funnels')}</span>
            </div>
            <h1>{translateText('Funnels')}</h1>
            <p>{translateText('Every funnel, its health, and what it needs next.')}</p>
          </div>
          <div className="fn-page-header-actions">
            {onOpenTemplates && (
              <button type="button" className="aw-secondary fn-templates-btn" onClick={onOpenTemplates}>
                <Layers size={15}/>
                <span>{translateText('Templates')}</span>
              </button>
            )}
            {!isViewer && (
              <div className="aw-split fn-create-split">
                <button type="button" className="aw-primary" onClick={onCreate ?? (() => open({ type: 'create' }))}>
                  <Plus size={16}/>
                  <span>{translateText('Create funnel')}</span>
                </button>
                {createOptions && createOptions.length > 0 && (
                  <OptionsMenu label="Creation options" actions={createOptions}/>
                )}
              </div>
            )}
          </div>
        </motion.header>

        {/* 2. AI Studio Banner */}
        <motion.section {...reveal} className="aw-ai-banner fn-ai-banner" aria-label={translateText('Build with AI')}>
          <div className="aw-ai-banner-copy">
            <span className="aw-ai-banner-icon" aria-hidden="true"><Sparkles size={20}/></span>
            <div>
              <h2>{translateText('Describe your business, get a funnel')}</h2>
              <p>{translateText('AI Studio writes the pages, the copy and the order for you.')}</p>
            </div>
          </div>
          {!isViewer && (
            <button type="button" className="aw-secondary fn-ai-cta" onClick={() => open({ type: 'ai' })}>
              <span>{translateText('Start building')}</span>
              <ArrowRight size={14}/>
            </button>
          )}
        </motion.section>

        {/* 3. 4-Card Health KPI Row */}
        <motion.section {...reveal} className="fn-kpi-grid" aria-label={translateText('Funnel health summary')}>
          {kpiCards.map(entry => {
            const active = !archived && status === entry.targetStatus;
            return (
              <motion.button
                {...card}
                type="button"
                key={entry.key}
                className={`fn-kpi-card ${entry.tone}${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  setArchived(false);
                  setStatus(entry.targetStatus);
                  setPage(1);
                }}
              >
                <span className="fn-kpi-label">{entry.label}</span>
                <strong className="fn-kpi-value">
                  {loading ? '—' : entry.value.toLocaleString(language)}
                </strong>
                <span className="fn-kpi-sub">{entry.sub}</span>
              </motion.button>
            );
          })}
        </motion.section>

        {/* 4. Filter Toolbar + Data Table Card */}
        <motion.section {...reveal} className="fn-table-card">
          <div className="fn-table-toolbar">
            <div className="fn-toolbar-start">
              <div className="fn-segmented-tabs" role="tablist" aria-label={translateText('Filter funnels by status')}>
                {segmentTabs.map(tab => {
                  const selected = !archived && status === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={`fn-seg-btn${selected ? ' is-active' : ''}`}
                      onClick={() => {
                        setArchived(false);
                        setStatus(tab.value);
                        setPage(1);
                      }}
                    >
                      {selected && funnelFilterLine}
                      <span>{translateText(tab.label)}</span>
                    </button>
                  );
                })}
              </div>
              {(archivedCount > 0 || archived) && (
                <button
                  type="button"
                  className={`fn-archived-pill${archived ? ' is-active' : ''}`}
                  aria-pressed={archived}
                  onClick={() => {
                    setArchived(!archived);
                    setPage(1);
                  }}
                >
                  {translateText(archived ? 'View active' : 'Archived')}
                  {!archived && archivedCount > 0 && (
                    <span className="fn-archived-count">{archivedCount.toLocaleString(language)}</span>
                  )}
                </button>
              )}
            </div>

            <div className="fn-toolbar-end">
              <AssetSearch
                value={query}
                onChange={v => {
                  setQuery(v);
                  setPage(1);
                }}
                placeholder={translateText('Search funnels...')}
                shortcut
              />
              <AssetSelect
                value={sort}
                onChange={v => {
                  setSort(v);
                  setPage(1);
                }}
                label="Sort assets"
                options={[
                  { value: 'Last Updated', label: 'Last Updated' },
                  { value: 'Name', label: 'Name' },
                ]}
              />
              <div className="aw-view-switch fn-view-switch">
                <button
                  type="button"
                  className={!list ? 'active' : ''}
                  aria-label={translateText('List view')}
                  aria-pressed={!list}
                  onClick={() => setList(false)}
                >
                  <List size={16}/>
                </button>
                <button
                  type="button"
                  className={list ? 'active' : ''}
                  aria-label={translateText('Grid view')}
                  aria-pressed={list}
                  onClick={() => setList(true)}
                >
                  <LayoutGrid size={16}/>
                </button>
              </div>
            </div>
          </div>

          <FilterChips
            filters={filters}
            clear={clearAllFilters}
          />

          {loading && (
            <div className="aw-loading" role="status">
              <LoaderCircle size={18} className="animate-spin"/>
              {translateText('Syncing the latest workspace data.')}
            </div>
          )}

          {!loading && assets.length === 0 ? (
            <div className="fn-table-empty">
              <Empty
                title={translateText(archived ? 'No archived assets' : 'No matching funnels')}
                description={translateText('Choose a different filter or create an asset to get started.')}
                action={!isViewer ? (
                  <button type="button" className="aw-primary" onClick={onCreate ?? (() => open({ type: 'create' }))}>
                    <Plus size={14}/>
                    {translateText('Create funnel')}
                  </button>
                ) : undefined}
              />
            </div>
          ) : !list ? (
            <div className="fn-table-wrap">
              <table className="fn-data-table">
                <thead>
                  <tr>
                    <th>{translateText('FUNNEL')}</th>
                    <th>{translateText('STATUS')}</th>
                    <th>{translateText('UPDATED')}</th>
                    <th>{translateText('STEPS')}</th>
                    <th className="is-actions">{translateText('ACTIONS')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedAssets.map(item => (
                    <FunnelTableRow
                      key={item.id}
                      item={item}
                      section={section}
                      language={language}
                      renderedAt={renderedAt}
                      isViewer={isViewer}
                      onOpenAsset={handleOpenAsset}
                      onOpenDomain={handleOpenDomain}
                      getRowMenuActions={getRowMenuActions}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="aw-asset-grid fn-grid-fallback">
              {pagedAssets.map(item => (
                <FunnelGridCard
                  key={item.id}
                  item={item}
                  section={section}
                  language={language}
                  isViewer={isViewer}
                  onOpenAsset={handleOpenAsset}
                  onOpenDomain={handleOpenDomain}
                  onPreview={handlePreviewAsset}
                  getActions={getGridActions}
                />
              ))}
            </div>
          )}

          {/* 5. Footer Pagination Bar */}
          {!loading && assets.length > 0 && (
            <footer className="fn-table-footer">
              <span className="fn-footer-summary">{summaryText}</span>
              <div className="fn-pagination">
                <div className="fn-rows-per-page">
                  <span>{translateText('Rows per page')}</span>
                  <AssetSelect
                    label="Rows per page"
                    value={String(rowsPerPage)}
                    onChange={val => {
                      setRowsPerPage(Number(val) || 15);
                      setPage(1);
                    }}
                    options={[
                      { value: '10', label: '10', preserveLabel: true },
                      { value: '15', label: '15', preserveLabel: true },
                      { value: '25', label: '25', preserveLabel: true },
                      { value: '50', label: '50', preserveLabel: true },
                    ]}
                  />
                </div>
                <div className="fn-page-controls">
                  <button
                    type="button"
                    className="fn-page-nav"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                  >
                    {translateText('Previous')}
                  </button>
                  {pageNumbers.map(num => (
                    <button
                      key={num}
                      type="button"
                      className={`fn-page-num${num === currentPage ? ' is-active' : ''}`}
                      aria-current={num === currentPage ? 'page' : undefined}
                      onClick={() => setPage(num)}
                    >
                      {num.toLocaleString(language)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="fn-page-nav"
                    disabled={currentPage >= totalTablePages}
                    onClick={() => setPage(p => Math.min(totalTablePages, p + 1))}
                  >
                    {translateText('Next')}
                  </button>
                </div>
              </div>
            </footer>
          )}
        </motion.section>
      </div>
    );
  }

  return <>
 {kind === 'website' && <motion.header {...reveal} className="aw-library-heading">
   <div className="aw-library-heading-copy">
     <h1>{translateText('Websites')}</h1>
     <p>{translateText('Create and manage your websites. Choose a template or build your own.')}</p>
   </div>
   {!loading && <div className="aw-library-counts">
     {websiteCounts.map(entry => (
       <motion.button {...card} type="button" key={entry.label} aria-pressed={archived === !!entry.archived && (archived || status === entry.status)}
         onClick={() => { setArchived(!!entry.archived); setStatus(entry.status); }}>
         <span>{translateText(entry.label)}</span>
         <strong>{entry.count.toLocaleString(language)}</strong>
       </motion.button>
     ))}
   </div>}
 </motion.header>}
 {kind === 'website' && <WebsiteTemplatesSection section={section} go={go} open={open} installTemplate={installTemplate}/>}
 <section className={kind === 'website' ? 'aw-panel aw-my-websites' : 'aw-panel aw-my-funnels'}><div className="aw-controls">{localizeNode(kind === 'website' && <h3><LayoutGrid size={19}/>{translateText("My Websites ")}<span>({localizeNode(assets.length)})</span></h3>)}<AssetSearch value={query} onChange={setQuery} placeholder={translateText(`Search ${section}...`)} shortcut/><AssetSelect value={status} onChange={e => setStatus(e)} label={"Asset status"} options={[...['All Status', 'Published', 'Draft'].map(item => ({value:item,label:item}))]}/><AssetSelect value={sort} onChange={e => setSort(e)} label={"Sort assets"} options={[{value:"Last Updated",label:"Last Updated"},{value:"Name",label:"Name"}]}/><button className="aw-text-button" onClick={() => setArchived(!archived)}>{localizeNode(archived ? 'View active' : 'Archived')}</button><div className="aw-view-switch"><button className={!list ? 'active' : ''} aria-label={translateText("Grid view")} aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={17}/></button><button className={list ? 'active' : ''} aria-label={translateText("List view")} aria-pressed={list} onClick={() => setList(true)}><List size={17}/></button></div></div>
 <FilterChips filters={filters} clear={()=>{setQuery('');setStatus('All Status');setSort('Last Updated');setArchived(false);}}/>
 {loading && <div className="aw-loading" role="status"><LoaderCircle size={18} className="animate-spin" />{translateText('Syncing the latest workspace data.')}</div>}
 <div className={`aw-asset-grid ${kind === 'website' ? 'websites' : ''} ${list ? 'list' : ''}`}>{localizeNode(assets.map(item => <motion.article {...card} className="aw-asset-card" key={item.id}><div role="button" tabIndex={0} className="aw-asset-image" aria-label={formatDisplayMessage('Open {{0}}', item.name)} onClick={() => go(`${section}/${item.id}`)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(`${section}/${item.id}`); } }}><AssetThumbnail asset={item}/></div><div className="aw-card-body"><div className="aw-card-title-row"><h3 title={item.name}>{item.name}</h3><Status value={item.document.funnel.status}/></div><div className="aw-card-meta"><span><Layers size={12}/>{localizeNode(item.document.pages.length)} {localizeNode('Pages')}</span>{localizeNode(item.domain ? <button className="aw-text-button fn-domain-badge" aria-label={formatDisplayMessage('Change domain for {{0}}', item.name)} onClick={() => open({ type: 'domain-select', assetId: item.id })}><Link2 size={12}/>{localizeNode(item.domain)}<ChevronDown size={10}/></button> : <button className="aw-text-button fn-connect-domain-btn" onClick={() => open({ type: 'domain-select', assetId: item.id })}><Link2 size={12}/>{translateText("Connect domain")}</button>)}<small className="aw-updated"><CalendarDays size={11}/>{localizeNode(new Date(item.updated).toLocaleDateString(language, { month: 'short', day: 'numeric' }))}</small></div><PublishedAssetLink asset={item} showUrl/><footer><button className="aw-edit" onClick={() => go(`${section}/${item.id}`)}><Pencil size={12.5}/>{translateText("Edit")}</button><button className="aw-secondary" onClick={() => open({ type: 'preview', assetId: item.id })}><Eye size={12.5}/>{translateText("Preview")}</button><OptionsMenu label={formatDisplayMessage('Options for {{0}}', item.name)} actions={actions(item)}/></footer></div></motion.article>))}</div>{localizeNode(!loading && !assets.length && <Empty title={translateText(archived ? 'No archived assets' : 'No matching ' + section)} description={translateText("Choose a different filter or create an asset to get started.")} action={<button className="aw-primary" onClick={() => open({ type: 'create' })}><Plus size={14}/>{translateText('Create Website')}</button>}/>)}</section>
 </>;
}
export function DomainsView({ workspace, setWorkspace, query, setQuery, status, setStatus, go, open }: {
    workspace: Workspace;
    setWorkspace: Dispatch<SetStateAction<Workspace>>;
    query: string;
    setQuery: (v: string) => void;
    status: string;
    setStatus: (v: string) => void;
    go: Go;
    open: Open;
}) {
  useUILanguage();
    const [connection, setConnection] = useState('All Connections'), [selected, setSelected] = useState<string[]>([]), [exportOpen,setExportOpen]=useState(false);
    const [liveDomains, setLiveDomains] = useState<Domain[]>([]);

    const [editingDomain, setEditingDomain] = useState<Domain | null>(null);
    const [editTargetAssetId, setEditTargetAssetId] = useState<string>('');
    const [editStatus, setEditStatus] = useState<string>('Connected');
    const [editDefault, setEditDefault] = useState<boolean>(false);
    const [editSaving, setEditSaving] = useState(false);
    const [editError, setEditError] = useState('');

    const [deletingDomain, setDeletingDomain] = useState<Domain | null>(null);
    const [deleteSaving, setDeleteSaving] = useState(false);
    const [deleteError, setDeleteError] = useState('');

    const [togglingId, setTogglingId] = useState<string>('');

    useEffect(() => {
      const unsub = onSnapshot(collection(db, SITE_DOMAINS), snapshot => {
        const live: Domain[] = [];
        snapshot.forEach(docSnap => {
          live.push(mapFirestoreDomainToModel(docSnap.id, docSnap.data()));
        });
        setLiveDomains(live);
      }, err => {
        console.warn('[DomainsView] site_domains sync note:', err);
      });
      return () => unsub();
    }, []);

    const allDomains = useMemo(() => {
      const map = new Map<string, Domain>();
      (workspace?.domains || []).forEach(d => {
        if (d && d.name) map.set(normalizeHost(d.name), d);
      });
      liveDomains.forEach(ld => {
        const clean = normalizeHost(ld.name);
        const existing = map.get(clean);
        map.set(clean, {
          ...existing,
          ...ld,
          id: existing?.id || ld.id,
          assetId: ld.assetId || existing?.assetId || '',
          default: existing?.default ?? ld.default
        });
      });
      return Array.from(map.values());
    }, [workspace?.domains, liveDomains]);

    const handleSetDefault = async (domainId: string, domainName: string) => {
      if (workspace && Array.isArray(workspace.domains)) {
        setWorkspace(current => ({
          ...current,
          domains: current.domains.map(item => ({ ...item, default: item.id === domainId }))
        }));
      }
      try {
        await setDoc(doc(db, SITE_DOMAINS, normalizeHost(domainName)), { default: true }, { merge: true });
        showToast.success(`Set ${domainName} as default domain.`);
      } catch (err) {
        showToast.error(backendError(err));
      }
    };

    const handleToggleStatus = async (domain: Domain) => {
      if (togglingId) return;
      setTogglingId(domain.id);
      try {
        const nextStatus = await toggleSiteDomainStatus(domain.name, domain.status, domain.assetId);
        setWorkspace(current => ({
          ...current,
          domains: (current.domains || []).map(d =>
            d.id === domain.id || normalizeHost(d.name) === normalizeHost(domain.name)
              ? { ...d, status: nextStatus, ssl: nextStatus === 'Connected' ? 'Active' : 'Inactive' }
              : d
          )
        }));
        setLiveDomains(current =>
          current.map(d =>
            d.id === domain.id || normalizeHost(d.name) === normalizeHost(domain.name)
              ? { ...d, status: nextStatus, ssl: nextStatus === 'Connected' ? 'Active' : 'Inactive' }
              : d
          )
        );
        showToast.success(nextStatus === 'Connected' ? `Domain ${domain.name} activated successfully.` : `Domain ${domain.name} deactivated.`);
      } catch (err) {
        showToast.error(backendError(err));
      } finally {
        setTogglingId('');
      }
    };

    const openEditModal = (domain: Domain) => {
      setEditingDomain(domain);
      setEditTargetAssetId(domain.assetId || '');
      setEditStatus(domain.status === 'Connected' ? 'Connected' : 'Disconnected');
      setEditDefault(Boolean(domain.default));
      setEditError('');
    };

    const handleSaveEdit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingDomain || editSaving) return;
      setEditSaving(true);
      setEditError('');
      try {
        const prevAssetId = editingDomain.assetId;
        const newStatus = editStatus as 'Connected' | 'Pending' | 'Disconnected';
        await updateSiteDomain(
          editingDomain.name,
          {
            funnelId: editTargetAssetId,
            status: newStatus,
            default: editDefault,
          },
          prevAssetId
        );

        setWorkspace(current => ({
          ...current,
          domains: (current.domains || []).map(d => {
            const isTarget = d.id === editingDomain.id || normalizeHost(d.name) === normalizeHost(editingDomain.name);
            if (isTarget) {
              return {
                ...d,
                assetId: editTargetAssetId,
                status: newStatus,
                ssl: newStatus === 'Connected' ? 'Active' : 'Inactive',
                default: editDefault ? true : (d.default && !editDefault ? false : d.default)
              };
            }
            return editDefault ? { ...d, default: false } : d;
          }),
          assets: (current.assets || []).map(asset => {
            if (prevAssetId && asset.id === prevAssetId && editTargetAssetId !== prevAssetId) {
              return { ...asset, domain: '' };
            }
            if (editTargetAssetId && asset.id === editTargetAssetId) {
              return { ...asset, domain: editingDomain.name };
            }
            return asset;
          })
        }));

        setLiveDomains(current =>
          current.map(d => {
            const isTarget = d.id === editingDomain.id || normalizeHost(d.name) === normalizeHost(editingDomain.name);
            if (isTarget) {
              return {
                ...d,
                assetId: editTargetAssetId,
                status: newStatus,
                ssl: newStatus === 'Connected' ? 'Active' : 'Inactive',
                default: editDefault ? true : (d.default && !editDefault ? false : d.default)
              };
            }
            return editDefault ? { ...d, default: false } : d;
          })
        );

        showToast.success(`Domain ${editingDomain.name} updated successfully.`);
        setEditingDomain(null);
      } catch (err) {
        setEditError(backendError(err));
        showToast.error(backendError(err));
      } finally {
        setEditSaving(false);
      }
    };

    const handleConfirmDelete = async () => {
      if (!deletingDomain || deleteSaving) return;
      setDeleteSaving(true);
      setDeleteError('');
      try {
        await deleteSiteDomain(deletingDomain.name, {
          funnelId: deletingDomain.assetId
        });

        setWorkspace(current => ({
          ...current,
          domains: (current.domains || []).filter(d => d.id !== deletingDomain.id && normalizeHost(d.name) !== normalizeHost(deletingDomain.name)),
          assets: (current.assets || []).map(asset => {
            if (deletingDomain.assetId && asset.id === deletingDomain.assetId) {
              return { ...asset, domain: '' };
            }
            return asset;
          })
        }));

        setLiveDomains(current =>
          current.filter(d => d.id !== deletingDomain.id && normalizeHost(d.name) !== normalizeHost(deletingDomain.name))
        );

        setSelected(current => current.filter(id => id !== deletingDomain.id));

        showToast.success(`Domain ${deletingDomain.name} deleted successfully.`);
        setDeletingDomain(null);
      } catch (err) {
        setDeleteError(backendError(err));
        showToast.error(backendError(err));
      } finally {
        setDeleteSaving(false);
      }
    };

    const domains = allDomains.filter(item => item.name.toLowerCase().includes(query.toLowerCase()) && (status === 'All Status' || item.status === status) && (connection === 'All Connections' || (workspace?.assets || []).find(asset => asset.id === item.assetId)?.kind === connection));
    const filters = [
      ...(query ? [{label:`Search: ${query}`,remove:()=>setQuery('')}] : []),
      ...(status !== 'All Status' ? [{label:status,remove:()=>setStatus('All Status')}] : []),
      ...(connection !== 'All Connections' ? [{label:connection==='funnel'?'Funnels':'Websites',remove:()=>setConnection('All Connections')}] : []),
    ];
    return <section className="aw-domains-view" aria-label={translateText("Domains management")}><div className="aw-heading"><span className="aw-heading-icon"><Globe size={26}/></span><div><h1>{translateText("Domains")}</h1><p>{translateText("Connect and manage your domains for funnels and websites.")}</p></div><button className="aw-primary" onClick={() => open({ type: 'domain' })}><Plus size={16}/>{translateText("Connect Domain")}</button></div>
    <div className="aw-metrics domains">{localizeNode([{ label: 'Total Domains', value: allDomains.length, Icon: Link2 }, { label: 'Connected', value: allDomains.filter(item => item.status === 'Connected').length, Icon: Globe }, { label: 'SSL Active', value: allDomains.filter(item => item.ssl === 'Active').length, Icon: ShieldCheck }].map(({ label, value, Icon }) => <article key={label}><span><Icon size={24}/></span><div><p>{localizeNode(label)}</p><strong>{localizeNode(value)}</strong><small>{localizeNode(label === 'SSL Active' ? 'Encrypted connections' : 'In your workspace')}</small></div></article>))}</div>
  <section className="aw-panel"><div className="aw-controls"><AssetSearch value={query} onChange={setQuery} placeholder={translateText("Search domains...")} shortcut/><AssetSelect value={status} onChange={e => setStatus(e)} label={"Domain status"} options={[...['All Status', 'Connected', 'Pending', 'Disconnected'].map(item => ({value:item,label:item}))]}/><AssetSelect value={connection} onChange={e => setConnection(e)} label={"Connection type"} options={[{value:"All Connections",label:"All Connections"},{value:"funnel",label:"Funnels"},{value:"website",label:"Websites"}]}/><button className="aw-secondary aw-export-button" disabled={!domains.length} onClick={()=>setExportOpen(true)}><Download size={14}/>{translateText("Export")}</button>{localizeNode(selected.length > 0 && <span className="aw-muted">{localizeNode(selected.length)}{translateText(" selected")}</span>)}</div>
  <FilterChips filters={filters} clear={()=>{setQuery('');setStatus('All Status');setConnection('All Connections');}} />
  <div className="aw-table-wrap"><table><thead><tr><th className="text-center" style={{ width: 44 }}><input aria-label={translateText("Select all domains")} type="checkbox" checked={domains.length > 0 && domains.every(item => selected.includes(item.id))} onChange={e => setSelected(e.target.checked ? domains.map(item => item.id) : [])}/></th><th className="text-start">{translateText("Domain")}</th><th className="text-center">{translateText("Status")}</th><th className="text-start">{translateText("Connected To")}</th><th className="text-center">{translateText("SSL")}</th><th className="text-center">{translateText("Default")}</th><th className="text-center" style={{ width: 140 }}>{translateText("Actions")}</th></tr></thead><tbody>{localizeNode(domains.map(domain => { const linked = workspace.assets.find(item => item.id === domain.assetId); return <tr key={domain.id}><td className="text-center"><input type="checkbox" aria-label={translateText(`Select ${domain.name}`)} checked={selected.includes(domain.id)} onChange={e => setSelected(current => e.target.checked ? [...current, domain.id] : current.filter(id => id !== domain.id))}/></td><td className="text-start"><a href={`https://${domain.name}`} target="_blank" rel="noreferrer">{domain.name}<ExternalLink size={12}/></a></td><td className="text-center"><button type="button" onClick={() => handleToggleStatus(domain)} disabled={togglingId === domain.id} title={domain.status === 'Connected' ? translateText("Click to deactivate domain") : translateText("Click to activate domain")} aria-label={translateText(`Toggle status for ${domain.name}`)} className="inline-flex items-center justify-center cursor-pointer transition-transform active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed group focus:outline-none">{togglingId === domain.id ? <span className="aw-badge gray inline-flex items-center gap-1.5 py-0.5 px-2"><LoaderCircle size={12} className="animate-spin" /><span className="text-xs">{translateText("Updating...")}</span></span> : <Status value={domain.status} />}</button></td><td className="text-start">{localizeNode(linked ? <button className="aw-linked-asset" onClick={() => go(`${linked.kind === 'funnel' ? 'funnels' : 'websites'}/${linked.id}`)}>{localizeNode(linked.kind === 'funnel' ? <Filter size={17}/> : <LayoutGrid size={17}/>)}<span><b>{linked.name}</b><small>{localizeNode(linked.document.pages.length)} {localizeNode(linked.kind === 'funnel' ? 'Steps' : 'Pages')}</small></span></button> : <span className="aw-muted">—<small>{translateText("Not connected yet")}</small></span>)}</td><td className="text-center"><span className="aw-ssl inline-flex items-center justify-center"><LockKeyhole size={12}/><Status value={domain.ssl}/></span></td><td className="text-center"><AssetAsyncButton busyText="Saving..." role="switch" aria-label={translateText(`Set ${domain.name} as default`)} aria-checked={domain.default} disabled={domain.status !== 'Connected'} className={`aw-default mx-auto ${domain.default ? 'active' : ''}`} onClick={() => handleSetDefault(domain.id, domain.name)}><span />{localizeNode(domain.default ? 'Default' : 'Set as default')}</AssetAsyncButton></td><td className="text-center"><div className="flex items-center justify-center gap-1"><button type="button" className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${domain.status === 'Connected' ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50' : domain.status === 'Pending' ? 'border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100' : 'bg-purple-600 text-white hover:bg-purple-700 shadow-sm'}`} onClick={() => open({ type: 'domain', domainId: domain.id })} title={translateText(domain.status === 'Connected' ? 'Manage DNS' : domain.status === 'Pending' ? 'Configure DNS' : 'Connect DNS')}><Settings size={13}/>{localizeNode(domain.status === 'Connected' ? 'Manage' : domain.status === 'Pending' ? 'Configure' : 'Connect')}</button><button type="button" className="p-1.5 text-slate-500 hover:text-purple-600 hover:bg-purple-50 rounded-md transition-colors" title={translateText("Edit domain details")} aria-label={translateText(`Edit ${domain.name}`)} onClick={() => openEditModal(domain)}><Pencil size={14}/></button><button type="button" className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors" title={translateText("Delete domain")} aria-label={translateText(`Delete ${domain.name}`)} onClick={() => { setDeletingDomain(domain); setDeleteError(''); }}><Trash2 size={14}/></button></div></td></tr>; }))}</tbody></table></div>{localizeNode(!domains.length && <Empty title={translateText("No domains found")} description={translateText("Connect a domain or adjust your search filters.")}/>)}<div className="aw-domain-cta"><span><Plus size={25}/></span><div><h3>{translateText("Connect a new domain")}</h3><p>{translateText("Use your own domain and connect it to your funnel or website.")}</p></div><button className="aw-secondary" onClick={() => open({ type: 'domain' })}><Plus size={15}/>{translateText("Connect Domain")}</button></div></section>{localizeNode(exportOpen&&<DomainExportDialog domains={domains} selected={selected} workspace={workspace} close={()=>setExportOpen(false)}/>)}{localizeNode(editingDomain && <Modal title={translateText(`Edit Domain — ${editingDomain.name}`)} close={() => !editSaving && setEditingDomain(null)}><form className="aw-modal-body" onSubmit={handleSaveEdit}><p>{translateText("Update connected funnel or website target, active routing status, and default domain settings.")}</p><label>{translateText("Domain host")}<input type="text" value={editingDomain.name} disabled readOnly className="bg-slate-50 text-slate-500 cursor-not-allowed"/></label><label>{translateText("Connected to")}<AssetSelect value={editTargetAssetId} onChange={setEditTargetAssetId} label="Connected target asset" options={[{ value: '', label: translateText('None (Unconnected / Standalone)') }, ...workspace.assets.filter(item => !item.archived).map(item => ({ value: item.id, label: `${item.kind === 'funnel' ? 'Funnel' : 'Website'} · ${item.name}` }))]}/></label><label>{translateText("Routing Status")}<AssetSelect value={editStatus} onChange={setEditStatus} label="Domain status" options={[{ value: 'Connected', label: translateText('Connected (Active & Routing Traffic)') }, { value: 'Disconnected', label: translateText('Disconnected (Paused / Inactive)') }]} /></label><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 8 }}><input id="edit-domain-default-cb" type="checkbox" checked={editDefault} onChange={e => setEditDefault(e.target.checked)} style={{ width: 16, height: 16, cursor: 'pointer' }} /><label htmlFor="edit-domain-default-cb" style={{ margin: 0, fontWeight: 500, fontSize: 13, cursor: 'pointer' }}>{translateText("Set as primary default workspace domain")}</label></div>{localizeNode(editError && <p className="aw-error" role="alert">{localizeNode(editError)}</p>)}<footer><button type="button" className="aw-secondary" disabled={editSaving} onClick={() => setEditingDomain(null)}>{translateText("Cancel")}</button><button type="submit" className="aw-primary" disabled={editSaving} aria-busy={editSaving}>{editSaving ? <><LoaderCircle size={14} className="animate-spin"/>{translateText("Saving...")}</> : translateText("Save Changes")}</button></footer></form></Modal>)}{localizeNode(deletingDomain && <Modal title={translateText("Delete Domain")} close={() => !deleteSaving && setDeletingDomain(null)}><div className="aw-modal-body"><p>{translateText("Are you sure you want to delete ")}<strong>{deletingDomain.name}</strong>?</p><p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>{translateText("This will permanently remove the domain configuration from your workspace, disconnect any connected funnel or website, and revoke Vercel / SSL routing records. This action cannot be undone.")}</p>{localizeNode(deleteError && <p className="aw-error" role="alert">{localizeNode(deleteError)}</p>)}<footer><button type="button" className="aw-secondary" disabled={deleteSaving} onClick={() => setDeletingDomain(null)}>{translateText("Cancel")}</button><button type="button" className="aw-danger" disabled={deleteSaving} aria-busy={deleteSaving} onClick={handleConfirmDelete}>{deleteSaving ? <><LoaderCircle size={14} className="animate-spin"/>{translateText("Deleting...")}</> : <><Trash2 size={14}/>{translateText("Delete Domain")}</>}</button></footer></div></Modal>)}</section>;
}
type OverviewProps = {
    asset: Asset;
    kind: BuilderMode;
    section: string;
    tab: string;
    setTab: (v: string) => void;
    activePage?: BuilderPage;
    selected: (id: string) => void;
    device: string;
    setDevice: (v: string) => void;
    editPage: (p: BuilderPage) => void;
    movePage: (from: string, to: string) => void;
    reorder: boolean;
    setReorder: (v: boolean) => void;
    open: Open;
    go: Go;
    publish: () => void | Promise<unknown>;
    publishStage?: 'idle' | 'saving' | 'publishing';
    assetActions: (a: Asset) => Actions;
    pageActions: (p: BuilderPage) => Actions;
    updateAsset: (id: string, update: (a: Asset) => Asset) => void | Promise<unknown>;
};
export function AssetOverview(props: OverviewProps) {
  return <AssetOverviewContent key={props.asset.id} {...props} />;
}
function AssetOverviewContent({ asset, kind, section, tab, setTab, activePage, selected, device, setDevice, editPage, movePage, reorder: _reorder, setReorder: _setReorder, open, go, publish, publishStage = 'idle', assetActions, pageActions, updateAsset }: OverviewProps) {
  const language = useUILanguage();
  const activeLine = useActiveLine('website-sections');
  const { reveal } = useWorkspaceMotion();
    const [draftName, setDraftName] = useState(asset.name);
    const [draftCurrency, setDraftCurrency] = useState(asset.currency || asset.document.funnel.currency || 'EUR');
    const [draftSeo, setDraftSeo] = useState(asset.settings?.seo ?? asset.name);
    const [draftGoal, setDraftGoal] = useState(asset.document.funnel.goal);
    const [draftColor, setDraftColor] = useState(asset.settings?.color ?? '#7C3AED');
    const [draftNavigation, setDraftNavigation] = useState(asset.settings?.navigation ?? '');
    const [savingSettings, setSavingSettings] = useState(false);
    const [settingsError, setSettingsError] = useState('');
    const [lastSavedAt, setLastSavedAt] = useState('');

    const savedCurrency = asset.currency || asset.document.funnel.currency || 'EUR';
    const settingsDirty =
      draftName !== asset.name ||
      (kind === 'funnel' && draftCurrency !== savedCurrency) ||
      draftSeo !== asset.settings.seo ||
      draftGoal !== asset.document.funnel.goal ||
      draftColor !== asset.settings.color ||
      draftNavigation !== asset.settings.navigation;

    const resetSettingsDraft = () => {
      setDraftName(asset.name);
      setDraftCurrency(savedCurrency);
      setDraftSeo(asset.settings.seo);
      setDraftGoal(asset.document.funnel.goal);
      setDraftColor(asset.settings.color);
      setDraftNavigation(asset.settings.navigation);
      setSettingsError('');
    };

    const handleSaveSettings = async (event: React.FormEvent) => {
      event.preventDefault();
      if (savingSettings) return;
      const cleanName = draftName.trim();
      if (!cleanName) {
        setSettingsError(translateText('Please enter a valid name before saving.'));
        return;
      }
      setSavingSettings(true);
      setSettingsError('');
      const nowIso = new Date().toISOString();
      const nextSeo = draftSeo.trim() || cleanName;
      try {
        await updateAsset(asset.id, item => ({
          ...item,
          name: cleanName,
          ...(kind === 'funnel' ? { currency: draftCurrency } : {}),
          updated: nowIso,
          settings: {
            ...item.settings,
            seo: nextSeo,
            color: draftColor,
            navigation: draftNavigation,
          },
          document: {
            ...item.document,
            theme: {
              color: draftColor,
              font: item.document.theme?.font ?? 'Inter',
              corners: item.document.theme?.corners ?? 'Rounded',
            },
            funnel: {
              ...item.document.funnel,
              name: cleanName,
              ...(kind === 'funnel' ? { currency: draftCurrency } : {}),
              goal: draftGoal,
            },
          },
        }));
        await flushAssetWrites();
        if (asset.publishedUrl || asset.document.funnel.status === 'Published') {
          await setDoc(
            doc(db, PUBLISHED_SITES, asset.id),
            encodeFirestoreValue({
              name: cleanName,
              ...(kind === 'funnel' ? { currency: draftCurrency } : {}),
              settings: {
                ...asset.settings,
                seo: nextSeo,
                color: draftColor,
                navigation: draftNavigation,
              },
              funnel: {
                ...asset.document.funnel,
                name: cleanName,
                ...(kind === 'funnel' ? { currency: draftCurrency } : {}),
                goal: draftGoal,
              },
              updatedAt: nowIso,
            }),
            { merge: true }
          ).catch(() => {});
        }
        setDraftName(cleanName);
        setDraftSeo(nextSeo);
        setLastSavedAt(new Date().toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' }));
        showToast.success(translateText(kind === 'funnel' ? 'Funnel settings saved' : 'Settings saved'));
      } catch (err) {
        const msg = backendError(err);
        setSettingsError(msg);
        showToast.error(msg);
      } finally {
        setSavingSettings(false);
      }
    };

    const websiteLeadElements = useMemo(
      () => kind === 'website' ? asset.document.pages.flatMap(p => listPageLeadCaptureElements(p)) : [],
      [kind, asset.document.pages]
    );
    const updateWebsiteElementRoute = (pageId: string, elementId: string, crmRouting: { pipelineId?: string; stageId?: string }) => {
      void updateAsset(asset.id, cur => ({
        ...cur,
        updated: new Date().toISOString(),
        document: {
          ...cur.document,
          pages: cur.document.pages.map(p =>
            p.id !== pageId
              ? p
              : {
                  ...p,
                  sections: changeSection(p.sections, elementId, sec => [
                    {
                      ...sec,
                      content: {
                        ...sec.content,
                        crmPipelineId: crmRouting.pipelineId ?? '',
                        crmStageId: crmRouting.stageId ?? '',
                      },
                    },
                  ]),
                }
          ),
        },
      }));
    };
    return <>
 <div className="aw-breadcrumb">{translateText("Funnel & Website ")}<ArrowRight size={11}/>{localizeNode(kind === 'funnel' ? 'Funnels' : 'Websites')}<ArrowRight size={11}/><b>{asset.name}</b></div>
 <motion.header {...reveal} className="aw-asset-header"><button className="aw-icon" aria-label={translateText("Back to asset list")} onClick={() => go(section)}><ArrowLeft size={20}/></button>{localizeNode(kind === 'website' && <img loading="lazy" decoding="async" className="aw-header-thumb" {...thumbnailImageProps(asset.image)} src={asset.image} alt={translateText("")}/>)}<div className="aw-title"><div><h1>{asset.name}</h1><button className="aw-icon" aria-label={translateText("Rename asset")} onClick={() => open({ type: 'rename', assetId: asset.id })}><Pencil size={14}/></button><Status value={asset.document.funnel.status}/></div><div className="aw-domain-link"><Link2 size={13}/>{localizeNode(asset.domain ? <><button className="fn-domain-badge" onClick={()=>open({type:'domain-select',assetId:asset.id})}>{localizeNode(asset.domain)}<ChevronDown size={11}/></button></> : <span>{translateText("No domain connected")}</span>)}<button onClick={() => open({ type: 'domain-select', assetId: asset.id })}><Plus size={12}/>{translateText("Connect Domain")}</button></div></div><div className="aw-actions">{kind === 'funnel' && <button className="aw-secondary" onClick={() => setTab(tab === 'Settings' ? 'Steps' : 'Settings')} title={translateText("Funnel Settings")}><Settings size={15}/>{translateText(tab === 'Settings' ? 'Back to Steps' : 'Funnel Settings')}</button>}<PublishedAssetLink asset={asset} className="aw-secondary"/><button className="aw-secondary" onClick={() => open({ type: 'preview', assetId: asset.id, pageId: activePage?.id })}><Eye size={15}/>{translateText("Preview ")}{localizeNode(kind === 'funnel' ? 'Funnel' : '')}</button>{localizeNode(kind === 'website' && <button className="aw-secondary" onClick={() => open({ type: 'domain-select', assetId: asset.id })}><Link2 size={14}/>{translateText("Domain")}</button>)}<div className="aw-split"><AssetAsyncButton className="aw-primary" onClick={publish} busyText={publishStage === 'saving' ? 'Saving...' : 'Publishing...'}><ExternalLink size={14}/>{translateText("Publish ")}{localizeNode(kind === 'funnel' ? 'Funnel' : '')}</AssetAsyncButton><OptionsMenu label="Publish options" actions={[{ label: kind === 'funnel' ? 'Publish Funnel' : 'Publish', onSelect: publish }, { label: 'Save as draft', onSelect: async () => { await updateAsset(asset.id, item => ({ ...item, updated: new Date().toISOString(), document: { ...item.document, funnel: { ...item.document.funnel, status: 'Draft' } } })); await flushAssetWrites(); showToast.success(translateText('Saved as draft')); } }, ...((asset.document.funnel.status === 'Published' || Boolean(asset.publishedUrl)) ? [{ label: 'Unpublish', onSelect: async () => { await unpublishWorkspaceAsset(asset.id); showToast.success(translateText('Unpublished and returned to draft')); } }] : [])]}/></div><OptionsMenu label="Asset options" actions={assetActions(asset)}/></div></motion.header>
 {kind === 'website' && <nav className="aw-subtabs" aria-label={translateText("Asset management")}>{localizeNode((['Pages', 'Global Settings', 'Theme', 'Navigation']).map(label => <button key={label} aria-pressed={tab === label} className={tab === label ? 'active' : ''} onClick={() => setTab(label)}>{localizeNode(label === 'Pages' ? <Layers size={14}/> : <Settings size={14}/>)} {localizeNode(label)}{tab === label && activeLine}</button>))}</nav>}
 {localizeNode(kind === 'funnel' && tab !== 'Settings' ? <Suspense fallback={<div className="aw-loading" role="status"><LoaderCircle size={18} className="animate-spin"/>{translateText('Loading…')}</div>}><FunnelStepWorkspace asset={asset} activePage={activePage} selected={selected} editPage={editPage} movePage={movePage} open={open} pageActions={pageActions} updateAsset={updateAsset}/></Suspense> : tab === 'Pages' ? <motion.div {...reveal} key="pages" className="aw-page-management"><aside className="aw-panel aw-page-list"><header><h3>{translateText("Pages ")}<span>({localizeNode(asset.document.pages.length)})</span></h3><button className="aw-primary" onClick={() => open({ type: 'add', assetId: asset.id })}><Plus size={14}/>{translateText("Add Page")}</button></header>{localizeNode(asset.document.pages.map((page, i) => <div key={page.id} className={`aw-page-row ${activePage?.id === page.id ? 'active' : ''}`} draggable onDragStart={e => e.dataTransfer.setData('text/gos-page', page.id)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); movePage(e.dataTransfer.getData('text/gos-page'), page.id); }}><GripVertical size={14}/><button className="aw-page-select" onClick={() => selected(page.id)}><img loading="lazy" decoding="async" {...thumbnailImageProps(asset.image)} src={asset.image} alt={translateText("")}/><span><b>{page.name}</b><small>{localizeNode(page.path)}</small></span></button><Status value={page.status ?? asset.document.funnel.status}/><OptionsMenu label={`${page.name} options`} actions={pageActions(page)}/><div className="aw-page-move"><AssetAsyncButton busyText="" aria-label={formatDisplayMessage('Move {{0}} up', page.name)} disabled={i === 0} onClick={() => movePage(page.id, asset.document.pages[i - 1].id)}>↑</AssetAsyncButton><AssetAsyncButton busyText="" aria-label={formatDisplayMessage('Move {{0}} down', page.name)} disabled={i === asset.document.pages.length - 1} onClick={() => movePage(page.id, asset.document.pages[i + 1].id)}>↓</AssetAsyncButton></div></div>))}</aside><section className="aw-panel aw-preview-panel"><header><div><b>{activePage?.name}</b><small>{localizeNode(activePage?.path)}</small></div><Devices device={device} setDevice={setDevice}/><button className="aw-primary" onClick={() => activePage && editPage(activePage)}><Pencil size={14}/>{translateText("Edit Page")}</button></header>{localizeNode(activePage && <PagePreview asset={asset} page={activePage} device={device} onNavigate={selected}/>)}</section></motion.div> : <motion.form {...reveal} key={tab} className="aw-panel aw-settings" onSubmit={handleSaveSettings}><div className="aw-settings-head"><h2>{localizeNode(tab)}</h2>{asset.domain && <span className="aw-badge green"><i />{asset.domain}</span>}</div>{localizeNode(tab === 'Theme' ? <><label>{translateText("Primary brand color")}<input type="color" value={draftColor} onChange={e => setDraftColor(e.target.value)}/></label><p>{translateText("Your brand color is used in the live page preview.")}</p></> : tab === 'Navigation' ? <><label>{translateText("Navigation labels")}<textarea value={draftNavigation} onChange={e => setDraftNavigation(e.target.value)}/></label><p>{translateText("Separate labels with commas. Labels matching a page name link to that page.")}</p></> : <><label>{localizeNode(kind === 'funnel' ? 'Funnel' : 'Website')}{translateText(" name")}<input value={draftName} onChange={e => { setDraftName(e.target.value); if (settingsError) setSettingsError(''); }} required/></label>{kind === 'funnel' && <label>{translateText("Currency")}<AssetSelect label="Funnel currency" value={draftCurrency} onChange={cur => setDraftCurrency(cur)} options={SUPPORTED_CURRENCIES.map(c => ({ value: c.code, label: `${c.symbol} · ${c.code} (${c.name})`, preserveLabel: true }))}/></label>}<label>{translateText("Default SEO title")}<input value={draftSeo} onChange={e => setDraftSeo(e.target.value)}/></label><label>{translateText("Conversion goal")}<AssetSelect value={draftGoal} onChange={e => setDraftGoal(e)} options={[...['Lead generation', 'Sales', 'Bookings'].map(goal => ({value:goal,label:goal}))]}/></label><div className="aw-settings-domain-row"><button type="button" className="aw-secondary" onClick={() => open({ type: 'domain-select', assetId: asset.id })}><Globe size={15}/>{translateText(asset.domain ? "Manage domain" : "Connect domain")}</button><span className="aw-settings-domain-hint">{asset.domain ? `${translateText("Connected")}: ${asset.domain}` : translateText("Not connected")}</span></div>{kind === 'website' && <div className="aw-website-element-routing" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid rgba(148,163,184,0.22)' }}><h3>{translateText("Per-Element CRM Lead Routing")}</h3><p style={{ fontSize: 13, opacity: 0.75, marginBottom: 12 }}>{translateText("Each Form and Booking Calendar routes leads independently to its own pipeline and initial stage.")}</p>{websiteLeadElements.length === 0 ? <p style={{ fontSize: 13, opacity: 0.65 }}>{translateText("No Form or Booking Calendar elements found yet. Add a Form or Calendar in the Page Builder to configure its CRM routing.")}</p> : <div style={{ display: 'grid', gap: 12 }}>{websiteLeadElements.map(el => <div key={`${el.pageId}:${el.elementId}`} data-testid={`website-element-routing-${el.elementId}`} style={{ padding: 14, borderRadius: 12, border: '1px solid rgba(148,163,184,0.24)' }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}><strong>{el.label}</strong><small style={{ opacity: 0.7 }}>{el.pageName} · {el.elementType}</small></div><CRMRouting defaultStage={el.elementType === 'Booking' ? 'BOOKING' : 'LEAD_CAPTURED'} value={el.crmRouting} onChange={route => updateWebsiteElementRoute(el.pageId, el.elementId, route)} /></div>)}</div>}</div>}</>)}{settingsError && <div className="aw-settings-error" role="alert"><AlertCircle size={15}/><span>{settingsError}</span></div>}<div className="aw-settings-footer"><span className={`aw-settings-status ${settingsDirty ? 'is-dirty' : 'is-saved'}`} role="status" aria-live="polite">{savingSettings ? <><LoaderCircle size={14} className="animate-spin"/>{translateText("Saving changes…")}</> : settingsDirty ? <><span className="aw-dirty-dot"/>{translateText("Unsaved changes")}</> : <><Check size={14}/>{lastSavedAt ? `${translateText("Saved to cloud")} · ${lastSavedAt}` : translateText("All changes saved to cloud")}</>}</span><div className="aw-settings-actions">{settingsDirty && <button type="button" className="aw-secondary" disabled={savingSettings} onClick={resetSettingsDraft}>{translateText("Discard")}</button>}<button type="submit" className="aw-primary aw-settings-save-btn" disabled={!settingsDirty || savingSettings} aria-busy={savingSettings}>{savingSettings ? <><LoaderCircle size={15} className="animate-spin"/>{translateText("Saving...")}</> : <><Save size={15}/>{translateText("Save")}</>}</button></div></div></motion.form>)}
 </>;
}
export function AssetThumbnail({ asset }: {
    asset: Asset;
}) {
  const lang = useUILanguage();
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const firstPage = useMemo(
    () =>
      asset.document.pages.find(p => p.sections?.length && p.templateSelected !== false) ??
      asset.document.pages[0],
    [asset.document.pages]
  );
  const hasLiveSections = Boolean(firstPage && firstPage.sections?.length && firstPage.templateSelected !== false);

  useLayoutEffect(() => {
    const node = frameRef.current;
    if (!node || !hasLiveSections) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasLiveSections]);

  if (hasLiveSections && firstPage) {
    return (
      <div
        ref={frameRef}
        className="aw-thumbnail aw-live-asset-thumb"
        style={{ background: firstPage.backgroundColor || '#ffffff' }}
        aria-hidden="true"
        inert
      >
        {width > 0 && (
          <div
            className="aw-live-asset-thumb-stage"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 'auto',
              width: 1080,
              transform: `scale(${width / 1080})`,
              transformOrigin: 'top left',
            }}
          >
            <Suspense fallback={null}>
              <PublishedPage
                asset={asset}
                pageId={firstPage.id}
                viewportWidth={1080}
                viewportDevice="desktop"
                language={lang}
                thumbnail
                readOnly
              />
            </Suspense>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="aw-thumbnail aw-empty-asset-thumb" aria-hidden="true">
      <span className="aw-empty-asset-icon"><Layers size={20} /></span>
      <b>{asset.name}</b>
      <small>
        {localizeNode(asset.document.pages.length)}{' '}
        {localizeNode(asset.kind === 'funnel' ? 'Steps' : 'Pages')}
      </small>
    </div>
  );
}
function isColorDark(color?: string): boolean {
  if (!color) return false;
  const c = color.trim().toLowerCase();
  if (['#ffffff', '#fff', 'white', '#f8fafc', '#f1f5f9', '#f3f4f6', '#fafafa', '#e2e8f0', 'transparent'].includes(c)) return false;
  if (['#000000', '#000', 'black', '#0f172a', '#080e19', '#111827', '#1e293b', '#0b0b10', '#18181b', '#090d16'].includes(c)) return true;
  if (c.startsWith('#')) {
    const raw = c.replace('#', '');
    const hex = raw.length === 3 ? raw.split('').map(x => x + x).join('') : raw;
    if (hex.length === 6) {
      const r = parseInt(hex.substring(0, 2), 16),
            g = parseInt(hex.substring(2, 4), 16),
            b = parseInt(hex.substring(4, 6), 16);
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
        return (r * 299 + g * 587 + b * 114) / 1000 < 128;
      }
    }
  }
  return false;
}

export function PagePreview({ asset, page, device, onNavigate, isDark: explicitDark }: {
    asset: Asset;
    page: BuilderPage;
    device: string;
    onNavigate: (id: string) => void;
    isDark?: boolean;
}) {
  useUILanguage();
  const kit = useActiveBrandKit();
  asset = applyFunnelBrand(asset, kit);
  page = asset.document.pages.find(item => item.id === page.id) ?? page;
  const isPageWhite = !page.backgroundColor || ['#ffffff', '#fff', 'white', 'rgb(255, 255, 255)', 'rgb(255,255,255)'].includes(page.backgroundColor.trim().toLowerCase());
  const isCustomDark = Boolean(page.backgroundColor && isColorDark(page.backgroundColor));
  const isDark = explicitDark !== undefined ? explicitDark : isCustomDark;

  const canvasBg = page.backgroundColor && !isPageWhite ? page.backgroundColor : (isDark ? '#0f172a' : (page.backgroundColor ?? '#ffffff'));

  const previewAction = (section?:BuilderSection) => {
    if (!section) return;
    executeButtonAction(section, {
      currentPageId: page.id,
      pagesFlow: asset.document.funnel.pagesFlow,
      pages: asset.document.pages,
      isPreview: true,
      rootSelector: '.aw-preview-site',
      onNavigatePage: onNavigate,
    });
  };

  return <div data-funnel-brand={asset.document.brandKit ? 'true' : undefined} className={`aw-live-preview ${device.toLowerCase()} ${isDark ? 'dark' : 'light'}`} style={{ ...(asset.document.brandKit ? brandKitCssVars(asset.document.brandKit) : {}), '--preview-accent': asset.settings.color, '--fb-accent': asset.settings.color, '--fb-heading-font': asset.document.theme?.font ?? 'Manrope' } as React.CSSProperties}>
    <div className="aw-browser"><i /><i /><i /><span>{localizeNode(asset.domain || 'Unconnected domain')}{localizeNode(page.path)}</span></div>
    <div className={`aw-preview-site ${isDark ? 'dark' : 'light'}`} style={{ backgroundColor: canvasBg }}>
      {localizeNode(page.showHeader && <nav><b>{(asset.document.brandKit?.name || asset.name).split(' ')[0].toUpperCase()}</b><div>{localizeNode((asset.settings?.navigation ?? '').split(',').filter(Boolean).map((label, i) => { const match = asset.document.pages.find(p => p.name.toLowerCase() === label.trim().toLowerCase()); return <button key={i} onClick={() => { if (match)
        onNavigate(match.id); }}>{label.trim()}</button>; }))}</div></nav>)}
      {page.hideOnMobile && device === 'Mobile' ? <Empty title={translateText("Hidden on mobile")} description={translateText("This page is hidden at this breakpoint.")}/> : page.sections.map(section => {
        const hasTemplateLayout = Boolean(section.content.templateLayout);
        const hasFormShowcase = Boolean(section.content.formLayout);
        const isWhiteSection = !section.styles.backgroundColor || ['#ffffff', '#fff', 'white', 'rgb(255, 255, 255)', 'rgb(255,255,255)'].includes(section.styles.backgroundColor.trim().toLowerCase());
        const sectionDark = Boolean(section.styles.backgroundColor && isColorDark(section.styles.backgroundColor)) || (isWhiteSection && isDark);
        const sectionBg = hasFormShowcase ? 'transparent' : (section.type === 'Hero' && !hasTemplateLayout ? '#080e19' : (!isWhiteSection ? section.styles.backgroundColor : (isDark ? 'transparent' : (section.styles.backgroundColor || '#ffffff'))));
        return <section key={section.id} data-section-dark={sectionDark ? 'true' : 'false'} className={`fb-canvas-section ${section.type === 'Hero' && !hasTemplateLayout ? 'aw-preview-hero fb-hero-section' : hasTemplateLayout || hasFormShowcase ? '' : 'aw-preview-content'} ${hasTemplateLayout ? 'has-template-layout' : ''} ${hasFormShowcase ? 'has-form-showcase' : ''}`} style={{ backgroundColor: sectionBg, padding: hasTemplateLayout || hasFormShowcase ? 0 : section.styles.padding + 'px', textAlign: section.styles.textAlign.toLowerCase() as React.CSSProperties['textAlign'], display: section.styles.visibility === 'Hidden' || (section.styles.visibility === 'Desktop only' && device !== 'Desktop') || (section.styles.visibility === 'Tablet only' && device !== 'Tablet') || (section.styles.visibility === 'Mobile only' && device !== 'Mobile') ? 'none' : undefined }}>
          {section.type === 'Hero' && !hasTemplateLayout ? <><img loading="lazy" decoding="async" {...thumbnailImageProps(page.featuredImage || asset.image)} src={page.featuredImage || asset.image} alt={translateText("")}/><OrderedElementParts item={section}><div><small>{translateText("FEATURED")}</small><h2 data-element-part={section.id+'::title'}>{section.content.title}</h2><p data-element-part={section.id+'::body'}>{section.content.body}</p>{section.content.button && <button data-element-part={section.id+'::button'} onClick={()=>previewAction(section)}>{section.content.button}<ArrowRight size={14}/></button>}</div></OrderedElementParts></> : <Suspense fallback={null}><SectionPreview device={device.toLowerCase()} item={section} isDark={sectionDark} onAction={previewAction} onImagePick={() => { }} onImageDrop={event => event.preventDefault()} onNotify={message => showToast.info(message)}/></Suspense>}
        </section>;
      })}
      {localizeNode(page.showFooter && <footer>{asset.document.brandKit?.name || asset.name}{translateText(" · Built for your growth")}</footer>)}
    </div>
  </div>;
}
