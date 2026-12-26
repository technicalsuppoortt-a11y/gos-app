import { useMemo } from 'react';
import type React from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { useActiveBrandKit } from '../branding/activeBrandKit';
import { applyFunnelBrand } from '../branding/funnelBrand';
import { FormsWorkspace } from './FormsWorkspace';
import { createDefaultInactivePage } from './funnel-systeme-model';
import { usePublishedAssetUrl } from './PublishedAssetLink';
import { useUILanguage, translateText, localizeNode, formatDisplayMessage } from '../i18n/display';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Filter, LayoutGrid, Plus, X } from 'lucide-react';
import { PageTemplateLibrary } from './PageTemplateLibrary';
import { createPageAsset } from './page-templates';
import { personalizeTemplateAsset } from './templatePersonalization';
import type { PageTemplate } from './page-templates';
import { BuilderWorkspace } from './BuilderWorkspace';
import type { BuilderDocument, BuilderPage } from './BuilderWorkspace';
import { AssetOptionsMenu as OptionsMenu } from './AssetOptionsMenu';
import { showToast } from '../utils/toast';
import { flushAssetWrites, useResourceServerReady } from '../backend/workspace';
import { readWorkspace } from './asset-model';
import { useWorkspaceAccess } from './settings/useModuleAccess';
import { publishWorkspaceAsset, unpublishWorkspaceAsset } from '../backend/hosting';
import { backendError } from '../backend/firebase';
import { duplicateBuilderPage } from './builder-integrity';
import { useAssetWorkspace } from './asset-store';
import type { Asset, BuilderMode, Dialog } from './asset-model';
import { AssetHub, AssetOverview, DomainsView, Empty } from './AssetViews';
import { funnelNeedsAttention } from './funnel-health';
import { AssetDialog } from './AssetDialog';
import { FunnelDomainPicker } from './FunnelDomainPicker';
import { CreateFunnelPage } from './CreateFunnelPage';
import { CreateFunnelWithAIPage } from './CreateFunnelWithAIPage';
import { CreateWebsiteWithAIPage } from './CreateWebsiteWithAIPage';
import { TemplateSelectionModal, type TemplateModalCategory } from './TemplateSelectionModal';
import { openExternalAssetPreview } from './externalPreview';
import type { CurrencyCode } from '../utils/currency';
import './funnel-builder.css';
import './asset-workspace.css';
import './asset-controls.css';
import './domains-polish.css';
import './funnel-polish.css';
import './website-funnel-polish.css';
import './specialized-compact.css';
import { motion } from 'framer-motion';
import { useActiveLine, useWorkspaceMotion } from './WorkspaceMotion';
import './builder-dashboard.css';

export type { BuilderMode } from './asset-model';

type CreatorRouteState = {
  initialName?: string;
  initialDomain?: string;
  initialCurrency?: CurrencyCode;
};

export function FunnelBuilder() {
  const activeLine = useActiveLine('asset-navigation');
  const uiLang = useUILanguage();
  const { reveal } = useWorkspaceMotion();
  const tenant = useSelector((s: RootState) => s.auth.tenant);
  const navigate = useNavigate();
  const location = useLocation();
  const [storedWorkspace, setWorkspace] = useAssetWorkspace();
  const brandKit = useActiveBrandKit();
  const workspace = useMemo(() => ({ ...storedWorkspace, assets: storedWorkspace.assets.map(item => applyFunnelBrand(item, brandKit)) }), [storedWorkspace, brandKit]);

  const segments = location.pathname.split('/').filter(Boolean);
  const sectionIndex = segments[0] === 'dashboard' ? 1 : 0;
  const section = segments[sectionIndex] || 'funnels';
  const assetId = segments[sectionIndex + 1];
  const pageId = segments[sectionIndex + 3];
  const base = segments[0] === 'dashboard' ? '/dashboard' : '';

  const createFormFromPicker = () => {
    const returnUrl = location.pathname + location.search;
    const searchParams = new URLSearchParams({
      action: 'create',
      returnToBuilder: 'true',
      returnUrl,
      currentFunnelId: assetId || '',
    });
    navigate(`/dashboard/forms?${searchParams.toString()}`, {
      state: { returnToBuilder: true, returnUrl, currentFunnelId: assetId || '' },
    });
  };

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('All Status');
  const [sort, setSort] = useState('Last Updated');
  const [list, setList] = useState(false);
  const [tab, setTab] = useState(location.pathname.includes('/websites') ? 'Pages' : 'Steps');
  const [selectedPage, setSelectedPage] = useState('');
  const [device, setDevice] = useState('Desktop');
  const [dialog, setDialog] = useState<Dialog | null>(() =>
    new URLSearchParams(location.search).get('action') === 'new' && section === 'websites'
      ? { type: 'create' }
      : null,
  );
  const [dialogKindOverride, setDialogKindOverride] = useState<BuilderMode | 'form' | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [formStudioOpen, setFormStudioOpen] = useState(false);
  const [templateCat, setTemplateCat] = useState<'All' | 'Funnels' | 'Websites' | 'Forms'>('All');
  const [quickTemplateModalCat, setQuickTemplateModalCat] = useState<TemplateModalCategory | null>(null);

  const kind: BuilderMode = section === 'websites' || section === 'forms' ? 'website' : 'funnel';
  const isCreatorRoute =
    (section === 'funnels' && (assetId === 'new' || assetId === 'ai')) ||
    (section === 'websites' && assetId === 'ai');

  const asset = !isCreatorRoute
    ? (workspace.assets.find(item => item.id === assetId && item.kind === kind) ??
       workspace.assets.find(item => item.id === assetId && !item.formAsset))
    : undefined;
  const activePage =
    asset?.document?.pages?.find(page => page.id === selectedPage) ?? asset?.document?.pages?.[0];
  const editing = !isCreatorRoute && segments[sectionIndex + 2] === 'edit';

  const scopeKey = `${section}:${assetId ?? ''}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey);
    setQuery('');
    setStatus('All Status');
    setTab(section === 'websites' ? 'Pages' : 'Steps');
    setSelectedPage('');
    setReorder(false);
  }

  useEffect(() => {
    const action = new URLSearchParams(location.search).get('action');
    if (action === 'new' && section === 'funnels' && !assetId) {
      navigate(`${base}/funnels/new`, { replace: true });
    }
  }, [location.search, section, assetId, base, navigate]);

  const publishedUrl = usePublishedAssetUrl(asset);

  const updateAsset = (id: string, update: (value: Asset) => Asset) =>
    setWorkspace(current => ({
      ...current,
      assets: current.assets.map(item => (item.id === id ? applyFunnelBrand(update(item), brandKit) : item)),
    }));

  const updateDocument = (document: BuilderDocument) => {
    if (asset) {
      return updateAsset(asset.id, item => ({
        ...item,
        document: {
          ...document,
          brandKit: asset.document.brandKit,
          inactivePage: document.inactivePage ?? item.document.inactivePage,
          versions: document.versions ?? item.document.versions,
        },
        name: document.funnel.name,
        settings: {
          ...item.settings,
          color: document.theme?.color ?? item.settings?.color ?? '#7C3AED',
          navigation: (item.settings?.navigation ?? '').split(',').map(label => {
            const previous = item.document.pages.find(page => page.name.toLowerCase() === label.trim().toLowerCase());
            const renamed = previous && document.pages.find(page => page.id === previous.id);
            return renamed && renamed.name !== previous?.name ? renamed.name : label;
          }).join(','),
        },
        updated: new Date().toISOString(),
      }));
    }
  };

  const go = (target: string) =>
    navigate(`${/^(funnels|websites|forms|domains)(?:\/|$|\?)/.test(target) ? base : '/dashboard'}/${target}`);

  const { isViewer, canWrite } = useWorkspaceAccess();
  const readOnly = isViewer || !canWrite('funnels');
  const assetsServerReady = useResourceServerReady('assets');
  const installAsset = async (created: Asset, openOverview = false) => {
    if (readOnly) {
      showToast.error(translateText('You do not have permission to create or edit funnels, websites, or forms.'));
      return;
    }
    const branded = applyFunnelBrand(created, brandKit);
    await setWorkspace(current => ({
      ...current,
      assets: [branded, ...current.assets.filter(item => item.id !== branded.id)],
    }));
    setDialog(null);
    setDialogKindOverride(null);
    if (created.formAsset) {
      go(`forms?selected=${created.id}`);
    } else if (created.kind === 'funnel' && (openOverview || !created.document.pages.length)) {
      go(`funnels/${created.id}`);
    } else if (!created.document.pages.length) {
      go(`${created.kind === 'website' ? 'websites' : 'funnels'}/${created.id}`);
    } else {
      go(
        `${created.kind === 'website' ? 'websites' : 'funnels'}/${created.id}/edit/${created.document.pages[0].id}`,
      );
    }
  };

  const installTemplate = (template: PageTemplate) =>
    installAsset(
      personalizeTemplateAsset(createPageAsset(
        template.mode === 'form' ? 'form' : template.mode === 'website' ? 'website' : 'funnel',
        template.name,
        template,
      )),
    );

  const open = (value: Dialog) => {
    if (value.type === 'preview') {
      const targetAssetId = value.assetId || asset?.id || '';
      if (!targetAssetId) return;
      const previewAsset = workspace.assets.find(item => item.id === targetAssetId);
      openExternalAssetPreview(targetAssetId, {
        pageId: value.pageId,
        draftAsset: previewAsset,
        lang: uiLang,
      });
      return;
    }
    if (value.type === 'create' && kind === 'funnel') {
      go('funnels/new');
      return;
    }
    if (value.type === 'ai') {
      go(kind === 'website' ? 'websites/ai' : 'funnels/ai');
      return;
    }
    setDialogKindOverride(null);
    setDialog(value);
  };

  const editPage = (page: BuilderPage) => {
    if (!asset) return;
    if (kind === 'funnel' && page.id !== '__inactive__' && page.templateSelected === false) {
      void updateAsset(asset.id, cur => ({
        ...cur,
        updated: new Date().toISOString(),
        document: {
          ...cur.document,
          pages: cur.document.pages.map(p =>
            p.id === page.id ? { ...p, templateSelected: true } : p,
          ),
          steps: cur.document.steps.map(s =>
            s.pageId === page.id ? { ...s, templateSelected: true } : s,
          ),
        },
      }));
    }
    go(`${section}/${asset.id}/edit/${page.id}`);
  };

  const ensurePublishReadyAsset = async (targetInput: Asset) => {
    const target = readWorkspace().assets.find(item => item.id === targetInput.id) ?? targetInput;
    const isAi = (target.document?.funnel as { goalType?: string } | undefined)?.goalType === 'ai'
      || Boolean((target.document?.brandKit as { aiGenerated?: boolean } | undefined)?.aiGenerated);
    if (!isAi) {
      await updateAsset(target.id, current => applyFunnelBrand(current, brandKit));
    }
    for (const page of target.document.pages) {
      const test = page.stepConfig?.abTest;
      if (!test?.enabled) continue;
      if (!target.document.pages.some(candidate => candidate.id === test.variantPageId && candidate.id !== page.id)) throw new Error(translateText('Choose a different page for Variant B before publishing.'));
      if (!Number.isFinite(test.trafficSplit) || test.trafficSplit < 10 || test.trafficSplit > 90 || !['optin', 'sale', 'next_step'].includes(test.goal)) throw new Error(translateText('Check the A/B conversion metric and traffic split before publishing.'));
    }
    const usedPaths = new Set<string>();
    let changed = false;
    const repairedPages = target.document.pages.map((page, idx) => {
      const fallback = idx === 0 && target.kind === 'website' ? '/' : `/step-${idx + 1}`;
      const cleaned = (page.path || fallback)
        .trim()
        .replace(/[^a-zA-Z0-9/_-]/g, '-')
        .replace(/\/+/g, '/')
        .replace(/\/+$/, '');
      const basePath = cleaned ? (cleaned.startsWith('/') ? cleaned : `/${cleaned}`) : fallback;
      let uniquePath = basePath;
      let suffix = 2;
      while (usedPaths.has(uniquePath.toLowerCase())) {
        uniquePath = `${basePath === '/' ? '/page' : basePath}-${suffix++}`;
      }
      usedPaths.add(uniquePath.toLowerCase());
      if (uniquePath !== page.path) changed = true;
      return uniquePath === page.path ? page : { ...page, path: uniquePath };
    });
    const validIds = new Set(repairedPages.map(p => p.id));
    const filteredSteps = (target.document.steps ?? []).filter(s => validIds.has(s.pageId));
    const rawFlow = target.document.funnel.pagesFlow ?? [];
    const repairedFlow =
      target.kind === 'funnel'
        ? repairedPages.map(p => p.id)
        : rawFlow.filter(id => validIds.has(id));
    if (
      filteredSteps.length !== (target.document.steps ?? []).length ||
      (target.kind === 'funnel' && repairedFlow.join('|') !== rawFlow.join('|'))
    ) {
      changed = true;
    }
    if (changed) {
      await updateAsset(target.id, cur => ({
        ...cur,
        updated: new Date().toISOString(),
        document: {
          ...cur.document,
          pages: repairedPages,
          steps: filteredSteps,
          funnel: {
            ...cur.document.funnel,
            pagesFlow: target.kind === 'funnel' ? repairedFlow : (cur.document.funnel.pagesFlow ?? []),
          },
        },
      }));
      await flushAssetWrites();
    }
  };

  const publishLock = useRef(false);
  const publish = async () => {
    if (!asset || publishLock.current) return;
    if (!asset.document.pages.length) {
      showToast.info(translateText('Add at least one step before publishing.'));
      return;
    }
    publishLock.current = true;
    try {
      await ensurePublishReadyAsset(asset);
      const result = await publishWorkspaceAsset(asset.id);
      showToast.success(
        result.draftChanged
          ? formatDisplayMessage('Published {{0}}. Newer edits remain a draft.', result.url)
          : translateText('Published') + ' · ' + result.url,
      );
    } catch (error) {
      showToast.error(backendError(error));
    } finally {
      publishLock.current = false;
    }
  };

  const assetActions = (item: Asset) => [
    { label: 'Rename', onSelect: () => open({ type: 'rename', assetId: item.id }) },
    {
      label: 'Duplicate',
      onSelect: async () => {
        const copy = structuredClone(item);
        copy.id = crypto.randomUUID();
        copy.name += ' (Copy)';
        copy.document.funnel.name = copy.name;
        copy.document.funnel.status = 'Draft';
        copy.document.pages = copy.document.pages.map(p => ({ ...p, status: 'Draft' }));
        copy.document.versions = [];
        copy.domain = '';
        delete copy.publishedUrl;
        copy.sampleData = false;
        copy.updated = new Date().toISOString();
        await setWorkspace(current => ({ ...current, assets: [copy, ...current.assets] }));
        showToast.success(
          translateText(item.kind === 'website' ? 'Website duplicated as a Draft. Publish the copy to make it live.' : 'Funnel duplicated as a Draft. Publish the copy to make it live.'),
        );
        if (assetId === item.id) {
          go(`${section}/${copy.id}`);
        }
      },
    },
    {
      label: item.archived ? 'Restore' : 'Archive',
      onSelect: async () => {
        const archiving = !item.archived;
        // Archiving takes the public link offline too, so an archived funnel/website never keeps receiving visitors.
        if (archiving && item.publishedUrl) {
          try {
            await unpublishWorkspaceAsset(item.id);
          } catch (error) {
            showToast.error(backendError(error));
            return;
          }
        }
        updateAsset(item.id, value => ({ ...value, archived: archiving }));
        showToast.info(translateText(archiving
          ? (item.publishedUrl ? 'Archived and unpublished. The public link is now offline.' : 'Archived.')
          : (item.publishedUrl ? 'Restored.' : 'Restored. Publish it again when you want the public link back.')));
      },
    },
    { label: 'Delete', onSelect: () => open({ type: 'delete', assetId: item.id }) },
  ];

  const pageActions = (page: BuilderPage) => [
    { label: kind === 'funnel' ? 'Edit Step' : 'Edit Page', onSelect: () => editPage(page) },
    {
      label: 'Duplicate',
      onSelect: async () => {
        if (!asset) return;
        let createdPageId = '';
        let createdPageName = '';
        await updateAsset(asset.id, item => {
          const copy = duplicateBuilderPage(page, item.document.pages);
          createdPageId = copy.id;
          createdPageName = copy.name;
          const sourcePageIndex = item.document.pages.findIndex(p => p.id === page.id);
          const nextPages = [...item.document.pages];
          const insertAt = sourcePageIndex >= 0 ? sourcePageIndex + 1 : nextPages.length;
          nextPages.splice(insertAt, 0, copy);

          const sourceStep = item.document.steps.find(step => step.pageId === page.id);
          const sourceStepIndex = item.document.steps.findIndex(step => step.pageId === page.id);
          const nextSteps = [...item.document.steps];
          if (kind === 'funnel') {
            nextSteps.splice(sourceStepIndex >= 0 ? sourceStepIndex + 1 : nextSteps.length, 0, {
              id: copy.id,
              label: copy.name,
              pageId: copy.id,
              type: sourceStep?.type ?? page.stepType ?? 'Opt-in',
              category: sourceStep?.category ?? page.stepCategory,
              templateSelected: sourceStep?.templateSelected ?? page.templateSelected,
            });
          }
          return {
            ...item,
            updated: new Date().toISOString(),
            document: {
              ...item.document,
              pages: nextPages,
              steps: kind === 'funnel' ? nextSteps : [],
              funnel: {
                ...item.document.funnel,
                pagesFlow: nextPages.map(p => p.id),
                status: 'Draft',
              },
            },
          };
        });
        if (createdPageId) {
          setSelectedPage(createdPageId);
          showToast.success(
            `${translateText(kind === 'funnel' ? 'Step duplicated' : 'Page duplicated')}: ${createdPageName}`,
          );
        }
      },
    },
    { label: 'Delete', onSelect: () => open({ type: 'delete', assetId: asset?.id, pageId: page.id }) },
  ];

  const movePage = (from: string, target: string) => {
    if (!asset || from === target) return;
    return updateAsset(asset.id, item => {
      const pages = [...item.document.pages];
      const source = pages.findIndex(page => page.id === from);
      const dest = pages.findIndex(page => page.id === target);
      if (source < 0 || dest < 0) return item;
      pages.splice(dest, 0, pages.splice(source, 1)[0]);
      return {
        ...item,
        document: {
          ...item.document,
          pages,
          steps: pages
            .map(page => item.document.steps.find(step => step.pageId === page.id))
            .filter((step): step is NonNullable<typeof step> => Boolean(step)),
          funnel: {
            ...item.document.funnel,
            pagesFlow: pages.map(page => page.id),
            status: 'Draft',
          },
        },
      };
    });
  };

  const showLibrary = !asset && !editing && (section === 'funnels' || section === 'websites');
  const library = useMemo(() => showLibrary
    ? workspace.assets.filter(item => item.kind === kind && !item.formAsset)
    : [], [showLibrary, workspace.assets, kind]);
  const filteredAssets = library
    .filter(item => {
      if (Boolean(item.archived) !== showArchived) return false;
      if (!item.name.toLowerCase().includes(query.toLowerCase())) return false;
      if (status === 'All Status') return true;
      if (status === 'Needs attention') return funnelNeedsAttention(item);
      return item.document.funnel.status === status;
    })
    .sort((a, b) =>
      sort === 'Name' ? a.name.localeCompare(b.name) : Date.parse(b.updated) - Date.parse(a.updated),
    );

  const editingInactive = editing && pageId === '__inactive__' && Boolean(asset);
  const inactiveTarget =
    editingInactive && asset
      ? (asset.document.inactivePage ?? createDefaultInactivePage(asset.name))
      : undefined;
  const editTarget = editingInactive
    ? inactiveTarget
    : asset?.document.pages.find(page => page.id === pageId || page.path.replace(/^\//, '') === pageId);

  const dialogAsset = workspace.assets.find(item => item.id === dialog?.assetId);
  const effectiveDialogKind = dialogKindOverride ?? kind;
  const modal =
    dialog &&
    (dialog.type === 'domain-select' && dialogAsset ? (
      <FunnelDomainPicker
        asset={dialogAsset}
        workspace={workspace}
        setWorkspace={setWorkspace}
        close={() => {
          setDialog(null);
          setDialogKindOverride(null);
        }}
        add={() => setDialog({ type: 'domain', assetId: dialogAsset.id })}
      />
    ) : (
      <AssetDialog
        key={`${dialog.type}-${dialog.assetId}-${dialog.pageId}-${dialog.domainId}-${effectiveDialogKind}`}
        dialog={dialog}
        kind={effectiveDialogKind}
        workspace={workspace}
        setWorkspace={setWorkspace}
        updateAsset={updateAsset}
        close={() => {
          setDialog(null);
          setDialogKindOverride(null);
        }}
        go={go}
        section={effectiveDialogKind === 'website' ? 'websites' : section}
        selected={setSelectedPage}
      />
    ));

  // Create Funnel opens as a professional popup over the funnels hub.
  const createFunnelOpen = section === 'funnels' && assetId === 'new';
  if (readOnly && (isCreatorRoute || editing || createFunnelOpen)) {
    return (
      <div className="aw-workspace aw-dashboard aw-funnels-workspace">
        <Empty
          title={translateText('Read-only access')}
          description={translateText('Viewers cannot create or edit funnels, websites, or forms. Contact your workspace owner to upgrade your role.')}
          action={
            <button className="aw-primary" onClick={() => go(section)}>
              {translateText('Back to ')}
              {localizeNode(section)}
              <ArrowRight size={14} />
            </button>
          }
        />
      </div>
    );
  }
  const createFunnelModal = createFunnelOpen ? (
    <CreateFunnelDialog onClose={() => go('funnels')}>
      <CreateFunnelPage
        domains={workspace.domains}
        onBack={() => go('funnels')}
        onOpenAiPage={prefill =>
          navigate(`${base}/funnels/ai`, {
            state: {
              initialName: prefill.name,
              initialDomain: prefill.domain || '__default__',
              initialCurrency: prefill.currency,
            } satisfies CreatorRouteState,
          })
        }
        onCreate={(created, openOverview) => installAsset(created, openOverview)}
      />
    </CreateFunnelDialog>
  ) : null;

  if (section === 'funnels' && assetId === 'ai') {
    const routeState = (location.state as CreatorRouteState | null) ?? {};
    return (
      <div className="aw-workspace aw-dashboard aw-funnels-workspace">
        <CreateFunnelWithAIPage
          initialName={routeState.initialName}
          initialDomain={routeState.initialDomain}
          initialCurrency={routeState.initialCurrency}
          domains={workspace.domains}
          onBack={() => go('funnels/new')}
          onCreate={(created, openOverview) => installAsset(created, openOverview ?? true)}
        />
      </div>
    );
  }

  if (section === 'websites' && assetId === 'ai') {
    const routeState = (location.state as CreatorRouteState | null) ?? {};
    return (
      <div className="aw-workspace aw-dashboard">
        <CreateWebsiteWithAIPage
          initialName={routeState.initialName}
          domains={workspace.domains}
          onBack={() => go('websites')}
          onCreate={created => installAsset(created, false)}
        />
      </div>
    );
  }

  // Templates Library View
  const searchParams = new URLSearchParams(location.search);
  if (['templates'].includes(searchParams.get('tab') || '') || searchParams.get('lab') === 'templates') {
    const subCategory = searchParams.get('sub')?.toLowerCase();
    const paramCat =
      searchParams.get('category') ||
      (subCategory === 'forms'
        ? 'Forms'
        : subCategory === 'websites'
          ? 'Websites'
          : subCategory === 'funnels'
            ? 'Funnels'
            : null);
    const initialCat =
      paramCat === 'Forms'
        ? 'Forms'
        : paramCat === 'Funnels'
          ? 'Funnels'
          : paramCat === 'Websites'
            ? 'Websites'
            : section === 'forms'
              ? 'Forms'
              : section === 'funnels'
                ? 'Funnels'
                : section === 'websites'
                  ? 'Websites'
                  : 'All';

    const resolvedCat = templateCat === 'All' && initialCat !== 'All' ? initialCat : templateCat;
    const templateCreateTarget =
      resolvedCat === 'Forms' || (resolvedCat === 'All' && section === 'forms')
        ? 'forms'
        : resolvedCat === 'Websites' || (resolvedCat === 'All' && section === 'websites')
          ? 'websites'
          : 'funnels';
    const backSection =
      templateCreateTarget === 'forms'
        ? 'forms'
        : templateCreateTarget === 'websites'
          ? 'websites'
          : section;

    const handleTemplateHeaderCreate = () => {
      if (templateCreateTarget === 'forms') {
        void installAsset(createPageAsset('form', 'New Lead Capture Form'));
        return;
      }
      if (templateCreateTarget === 'websites') {
        setDialogKindOverride('website');
        setDialog({ type: 'create' });
        return;
      }
      go('funnels/new');
    };

    return (
      <div className="aw-workspace aw-dashboard pf-template-page">
        <motion.header {...reveal} className="pf-template-page-header">
          <div>
            <button className="aw-secondary" onClick={() => go(backSection)}>
              {translateText(backSection === 'forms' ? 'Back to forms' : backSection === 'websites' ? 'Back to websites' : 'Back to funnels')}
            </button>
            <h1>{translateText('Templates')}</h1>
            <p>{translateText('Choose a ready-to-edit page or form for your business.')}</p>
          </div>
          <button className="aw-primary" onClick={handleTemplateHeaderCreate}>
            <Plus size={16} />
            {templateCreateTarget === 'forms'
              ? translateText('Create Form')
              : templateCreateTarget === 'websites'
                ? translateText('Create Website')
                : translateText('Create Funnel')}
          </button>
        </motion.header>
        <PageTemplateLibrary
          install={installTemplate}
          initialCategory={initialCat}
          onCategoryChange={setTemplateCat}
          showStepTemplates
        />
        {localizeNode(modal)}
      {createFunnelModal}
      </div>
    );
  }

  if (editing && asset && !editTarget) {
    return (
      <div className="aw-workspace aw-dashboard">
        <Empty
          title={translateText('Step not found')}
          description={translateText('Choose an existing step from the funnel overview.')}
          action={
            <button className="aw-primary" onClick={() => go(`${section}/${asset.id}`)}>
              {translateText('Back to overview')}
            </button>
          }
        />
      </div>
    );
  }

  if (editingInactive && asset && inactiveTarget) {
    const inactiveDoc: BuilderDocument = {
      ...asset.document,
      pages: [inactiveTarget],
      steps: [{ id: '__inactive__', label: inactiveTarget.name, pageId: inactiveTarget.id, type: 'Inactive' }],
      funnel: { ...asset.document.funnel, pagesFlow: [inactiveTarget.id] },
    };
    return (
      <div className="aw-editor-host fn-focused-editor">
        <BuilderWorkspace
          onCreateForm={createFormFromPicker}
          key={`${asset.id}-inactive`}
          mode="funnel"
          document={inactiveDoc}
          domain={asset.domain}
          initialColor={asset.settings.color}
          publishedUrl={publishedUrl}
          availableForms={workspace.assets.filter(a => a.formAsset && !a.archived)}
          selectedPageId={inactiveTarget.id}
          onPreview={async doc => {
            const nextInactive = doc.pages[0] ?? inactiveTarget;
            await updateAsset(asset.id, item => ({
              ...item,
              document: { ...item.document, inactivePage: nextInactive },
              updated: new Date().toISOString(),
            }));
            openExternalAssetPreview(asset.id, {
              pageId: '__inactive__',
              draftAsset: {
                ...asset,
                updated: new Date().toISOString(),
                document: { ...asset.document, inactivePage: nextInactive },
              },
              lang: uiLang,
            });
          }}
          onDocumentChange={doc =>
            updateAsset(asset.id, item => ({
              ...item,
              document: { ...item.document, inactivePage: doc.pages[0] ?? inactiveTarget },
              updated: new Date().toISOString(),
            }))
          }
          onPublish={async () => {
            const latest = readWorkspace().assets.find(item => item.id === asset.id) ?? asset;
            await ensurePublishReadyAsset(latest);
            return publishWorkspaceAsset(latest.id);
          }}
          onBack={() => go(`${section}/${asset.id}`)}
        />
        {localizeNode(modal)}
      {createFunnelModal}
      </div>
    );
  }

  if (editing && asset) {
    return (
      <div className={'aw-editor-host' + (kind === 'funnel' ? ' fn-focused-editor' : ' fb-website-editor')}>
        <BuilderWorkspace
          onCreateForm={createFormFromPicker}
          key={`${asset.id}-${pageId}`}
          mode={kind}
          document={asset.document}
          domain={asset.domain}
          initialColor={asset.settings.color}
          publishedUrl={publishedUrl}
          availableForms={workspace.assets.filter(a => a.formAsset && !a.archived)}
          onPreview={async document => {
            await updateDocument(document);
            openExternalAssetPreview(asset.id, {
              pageId: editTarget?.id,
              draftAsset: {
                ...asset,
                updated: new Date().toISOString(),
                document,
              },
              lang: uiLang,
            });
          }}
          selectedPageId={editTarget?.id}
          onStepChange={next => go(`${section}/${asset.id}/edit/${next}`)}
          onDocumentChange={updateDocument}
          onPublish={async () => {
            const latest = readWorkspace().assets.find(item => item.id === asset.id) ?? asset;
            await ensurePublishReadyAsset(latest);
            return publishWorkspaceAsset(latest.id);
          }}
          onBack={() => go(asset.formAsset ? 'forms' : `${section}/${asset.id}`)}
        />
        {localizeNode(modal)}
      {createFunnelModal}
      </div>
    );
  }

  const isFunnelsHub = section === 'funnels' && !asset && !editing;
  const isUnifiedHub = !asset && !editing && (section === 'funnels' || section === 'websites' || section === 'forms');
  const showTopbarCreate =
    !isFunnelsHub && !asset && section !== 'domains' && !(section === 'forms' && formStudioOpen);

  const primaryCreateLabel =
    section === 'forms'
      ? translateText('Create Form')
      : section === 'websites'
        ? translateText('Create Website')
        : translateText('Create Funnel');

  const handlePrimaryCreate = () => {
    if (section === 'forms') {
      setDialogKindOverride('form');
      setDialog({ type: 'create' });
      return;
    }
    if (section === 'websites') {
      open({ type: 'create' });
      return;
    }
    go('funnels/new');
  };

  const splitCreateOptions =
    section === 'forms'
      ? [
          {
            label: 'Create blank',
            onSelect: () => window.dispatchEvent(new Event('gos:forms-create-blank')),
          },
          {
            label: 'Choose a template',
            onSelect: () => setQuickTemplateModalCat('Forms'),
          },
          {
            label: 'Build with AI',
            onSelect: () => window.dispatchEvent(new Event('gos:forms-create-ai')),
          },
        ]
      : section === 'websites'
        ? [
            { label: 'Create blank', onSelect: () => void installAsset(createPageAsset('website', '')) },
            { label: 'Choose a template', onSelect: () => setQuickTemplateModalCat('Websites') },
            { label: 'Build with AI', onSelect: () => go('websites/ai') },
          ]
        : [
            { label: 'Create blank', onSelect: () => void installAsset(createPageAsset('funnel', '')) },
            { label: 'Choose a template', onSelect: () => setQuickTemplateModalCat('Funnels') },
            { label: 'Build with AI', onSelect: () => go('funnels/ai') },
            {
              label: 'How it works?',
              onSelect: () =>
                showToast.info(
                  translateText('Choose an asset → organize pages → edit a page → preview and publish.'),
                ),
            },
          ];

  return (
    <div
      className={`aw-workspace aw-dashboard${isUnifiedHub ? ' aw-funnels-shell' : ''}${
        section === 'domains'
          ? ' aw-domains-workspace'
          : section === 'funnels'
            ? ' aw-funnels-workspace'
            : section === 'forms'
              ? ' aw-forms-workspace'
              : ''
      }`}
    >
      <div className="aw-topbar">
        <nav aria-label={translateText('Funnel and website navigation')}>
          {!isUnifiedHub && (
            <button onClick={() => navigate(`${base}/funnels?tab=templates`)}>
              <LayoutGrid size={17} />
              {translateText('Templates')}
            </button>
          )}
          {localizeNode(
            [
              { key: 'funnels', label: 'Funnels', Icon: Filter },
              { key: 'websites', label: 'Websites', Icon: LayoutGrid },
              { key: 'forms', label: 'Forms', Icon: LayoutGrid },
            ].map(({ key, label, Icon }) => (
              <button
                key={key}
                aria-current={section === key ? 'page' : undefined}
                className={section === key ? 'active' : ''}
                onClick={() => go(key)}
              >
                {!isUnifiedHub && <Icon size={17} />}
                {localizeNode(label)}
                {section === key && activeLine}
              </button>
            )),
          )}
        </nav>

        {localizeNode(
          showTopbarCreate && !isViewer && (
            <div className="aw-actions">
              <button
                className="aw-secondary"
                onClick={() =>
                  showToast.info(
                    translateText('Choose an asset → organize pages → edit a page → preview and publish.'),
                  )
                }
              >
                <Eye size={15} />
                {translateText('How it works?')}
              </button>
              <div className="aw-split">
                <button className="aw-primary" onClick={handlePrimaryCreate}>
                  <Plus size={16} />
                  {primaryCreateLabel}
                </button>
                <OptionsMenu label="Creation options" actions={splitCreateOptions} />
              </div>
            </div>
          ),
        )}
      </div>

      <div className="aw-stage-inner">
      {localizeNode(
        readOnly && (isCreatorRoute || editing) ? (
          <Empty
            title={translateText('Read-only access')}
            description={translateText('Viewers cannot create or edit funnels, websites, or forms. Contact your workspace owner to upgrade your role.')}
            action={
              <button className="aw-primary" onClick={() => go(section)}>
                {translateText('Back to ')}
                {localizeNode(section)}
                <ArrowRight size={14} />
              </button>
            }
          />
        ) : assetId && !asset && !createFunnelOpen && !assetsServerReady ? (
          <Empty
            title={translateText('Loading asset...')}
            description={translateText('Syncing the latest workspace data.')}
          />
        ) : assetId && !asset && !createFunnelOpen ? (
          <Empty
            title={translateText('Asset not found')}
            description={translateText(
              'This asset may have been deleted. Choose another asset to continue.',
            )}
            action={
              <button className="aw-primary" onClick={() => go(section)}>
                {translateText('Back to ')}
                {localizeNode(section)}
                <ArrowRight size={14} />
              </button>
            }
          />
        ) : section === 'forms' && !assetId ? (
          <FormsWorkspace
            loading={!assetsServerReady}
            workspace={workspace}
            save={setWorkspace}
            go={go}
            onStudioChange={setFormStudioOpen}
          />
        ) : section === 'domains' ? (
          <DomainsView
            workspace={workspace}
            setWorkspace={setWorkspace}
            query={query}
            setQuery={setQuery}
            status={status}
            setStatus={setStatus}
            go={go}
            open={open}
          />
        ) : asset ? (
          <AssetOverview
            asset={asset}
            kind={kind}
            section={section}
            tab={tab}
            setTab={setTab}
            activePage={activePage}
            selected={setSelectedPage}
            device={device}
            setDevice={setDevice}
            editPage={editPage}
            movePage={movePage}
            reorder={reorder}
            setReorder={setReorder}
            open={open}
            go={go}
            publish={publish}
            assetActions={assetActions}
            pageActions={pageActions}
            updateAsset={updateAsset}
          />
        ) : (
          <AssetHub
            library={library}
            loading={!assetsServerReady && !library.length}
            installTemplate={installTemplate}
            assets={filteredAssets}
            kind={kind}
            section={section}
            query={query}
            setQuery={setQuery}
            status={status}
            setStatus={setStatus}
            sort={sort}
            setSort={setSort}
            list={list}
            setList={setList}
            archived={showArchived}
            setArchived={setShowArchived}
            open={open}
            go={go}
            actions={assetActions}
            workspaceName={tenant?.name || 'Upklick Workspace'}
            isViewer={isViewer}
            onOpenTemplates={() => navigate(`${base}/funnels?tab=templates`)}
            onCreate={handlePrimaryCreate}
            createOptions={splitCreateOptions}
          />
        ),
      )}
      </div>
      {localizeNode(modal)}
      {createFunnelModal}
      <TemplateSelectionModal
        open={Boolean(quickTemplateModalCat)}
        category={quickTemplateModalCat ?? 'Funnels'}
        onClose={() => setQuickTemplateModalCat(null)}
        onInstall={async tpl => {
          await installTemplate(tpl);
          setQuickTemplateModalCat(null);
        }}
      />
    </div>
  );
}

export default FunnelBuilder;

function CreateFunnelDialog({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const { reveal } = useWorkspaceMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('.tsm-overlay, [role="dialog"][aria-modal="true"]:not(.cf-dialog)')) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [onClose]);
  return createPortal(
    <div className="cf-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <motion.div {...reveal}
        ref={panelRef}
        className="cf-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={translateText('Create Funnel')}
        tabIndex={-1}
      >
        <button type="button" className="cf-dialog-close" onClick={onClose} aria-label={translateText('Close')}>
          <X size={18} />
        </button>
        {children}
      </motion.div>
    </div>,
    document.body,
  );
}
