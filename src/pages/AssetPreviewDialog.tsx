import { useEffect } from 'react';
import { useUILanguage } from '../i18n/display';
import type { Asset } from './asset-model';
import { openExternalAssetPreview } from './externalPreview';

export function AssetPreviewDialog({
  asset,
  pageId,
  close,
}: {
  asset: Asset;
  pageId?: string;
  close: () => void;
}) {
  const lang = useUILanguage();

  useEffect(() => {
    openExternalAssetPreview(asset.id, {
      pageId,
      draftAsset: asset,
      lang,
    });
    close();
  }, [asset, close, lang, pageId]);

  return null;
}
