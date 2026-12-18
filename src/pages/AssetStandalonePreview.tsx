import { useMemo } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useActiveBrandKit } from '../branding/activeBrandKit';
import { applyFunnelBrand } from '../branding/funnelBrand';
import { PreviewLoadingCard } from '../components/business-assets/EmbeddedAssetFileViewer';
import { translateTextForLanguage } from '../i18n/display';
import type { Asset } from './asset-model';
import { useAssetWorkspace } from './asset-store';
import { readDraftAssetForExternalPreview } from './externalPreview';
import { StandaloneTemplatePreview, useTemplatePreviewLanguage } from './TemplatePreviewPage';

export function AssetStandalonePreview() {
  const { assetId = '', pageId } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const [workspace] = useAssetWorkspace();
  const brandKit = useActiveBrandKit();
  const language = useTemplatePreviewLanguage(params.get('lang'));
  const state = location.state as { asset?: Asset; returnTo?: string } | null;

  const preparedAsset = useMemo<Asset | undefined>(() => {
    const fromState = state?.asset && state.asset.id === assetId ? state.asset : undefined;
    const fromDraftStorage = readDraftAssetForExternalPreview(assetId);
    const fromWorkspace = workspace.assets.find(item => item.id === assetId);

    // Prefer explicit router state, otherwise the fresher of draft snapshot vs workspace asset
    let base: Asset | undefined = fromState;
    if (!base) {
      if (fromDraftStorage && fromWorkspace) {
        base =
          String(fromDraftStorage.updated || '') >= String(fromWorkspace.updated || '')
            ? fromDraftStorage
            : fromWorkspace;
      } else {
        base = fromDraftStorage ?? fromWorkspace;
      }
    }
    if (!base) return undefined;

    const branded = applyFunnelBrand(base, brandKit);
    if (pageId === '__inactive__' && branded.document.inactivePage) {
      const inactive = {
        ...branded.document.inactivePage,
        id: '__inactive__',
      };
      return {
        ...branded,
        document: {
          ...branded.document,
          pages: [inactive],
          steps: [
            {
              id: '__inactive__',
              label: inactive.name,
              pageId: '__inactive__',
              type: 'Inactive',
            },
          ],
          funnel: {
            ...branded.document.funnel,
            pagesFlow: ['__inactive__'],
          },
        },
      };
    }
    return branded;
  }, [assetId, brandKit, pageId, state?.asset, workspace.assets]);

  const activeTitle = useMemo(() => {
    if (!preparedAsset) {
      return translateTextForLanguage('Live Preview', language);
    }
    const matchedPage =
      (pageId && preparedAsset.document.pages.find(p => p.id === pageId)) ||
      preparedAsset.document.pages[0];
    return matchedPage && preparedAsset.document.pages.length > 1
      ? `${preparedAsset.name} · ${matchedPage.name}`
      : preparedAsset.name;
  }, [language, pageId, preparedAsset]);

  return (
    <StandaloneTemplatePreview
      key={`${assetId}:${pageId || 'root'}`}
      title={activeTitle}
      asset={preparedAsset}
      initialPageId={pageId}
      language={language}
      template={false}
      showLanguageToggle={false}
    >
      <PreviewLoadingCard
        language={language}
        error={
          workspace.assets.length > 0 && !preparedAsset
            ? translateTextForLanguage(
                'Preview unavailable. Open preview from the workspace builder.',
                language,
              )
            : undefined
        }
      />
    </StandaloneTemplatePreview>
  );
}
