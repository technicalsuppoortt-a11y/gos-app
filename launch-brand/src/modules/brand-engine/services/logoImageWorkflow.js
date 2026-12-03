import { generateLogoImage } from './logoImageProvider.js';
import { buildLogoImagePrompt, logoImagePromptVersion } from './logoImagePrompt.js';
import { reviewBrandLogoQuality } from './logoQualityReview.js';

const prepareDefault = async dataUrl => (await import('./logoImageAssets.ts')).prepareGeneratedLogoImage(dataUrl);
const persistDefault = async (file, identity) => (await import('./logoImageAssets.ts')).persistGeneratedLogoImage(file, identity);
const loadPreviousDefault = async identity => (await import('./brandLogo.ts')).resolveBrandLogoImage(identity);

// Native image generation workflow. Supports fast immediate UI delivery with
// background asset persistence, plus parallel multi-option generation when count > 1.
const parallelVariantAngles = [
  '',
  'Explore an alternative structural silhouette and geometric balance.',
  'Explore a distinct minimal countershape and clean typographic lockup.',
];

export async function generateRasterLogo({
  uid, requestId, brief, answers, imageConnection, reviewConnection, referenceParts = [], previousSuggestions = [],
  progress = async () => {}, generate = generateLogoImage, review = reviewBrandLogoQuality,
  generateReview, prepareImage = prepareDefault, persistImage = persistDefault, loadPreviousImage = loadPreviousDefault,
  signal, fastMode = false, count = 1, onImmediateSuggestions,
}) {
  const optionCount = Math.max(1, Math.min(3, Number(count) || 1));
  const previousImages = fastMode ? [] : await Promise.allSettled(previousSuggestions.filter(candidate => candidate.logo?.image?.ownerUid === uid).slice(-2).map(async candidate => {
    const dataUrl = await loadPreviousImage({ ...candidate, name: brief.name });
    const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl || '');
    return match ? { inlineData: { mimeType: match[1], data: match[2] } } : null;
  }));
  const previousParts = previousImages.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  const boardImages = fastMode ? [] : referenceParts.filter(part => part.inlineData).slice(0, 1);
  const imageReferences = [
    ...(boardImages.length ? [{ text: 'CRAFT REFERENCE ONLY. Match finish and balance, invent a new identity rather than copying this board.' }, ...boardImages] : []),
    ...(previousParts.length ? [{ text: 'PREVIOUS OUTPUTS FOR THIS BRAND. Create a visibly different concept and silhouette; do not repeat or slightly rotate these designs.' }, ...previousParts] : []),
  ];
  let reviewFeedback = '';
  let fallbackArtwork;
  for (let attempt = 0; attempt < (fastMode ? 1 : 2); attempt++) {
    if (fastMode) void progress('generating').catch(() => {});
    else await progress('generating');
    let generatedBatch, recovered = false;
    try {
      const requests = Array.from({ length: optionCount }, (_, index) => {
        const variantNote = optionCount > 1 ? parallelVariantAngles[index % parallelVariantAngles.length] : '';
        const variantAnswers = variantNote
          ? { ...answers, detail: [answers?.detail, variantNote].filter(Boolean).join(' ') }
          : answers;
        return {
          prompt: buildLogoImagePrompt({ brief, answers: variantAnswers, previousSuggestions, reviewFeedback }),
          referenceParts: imageReferences,
          aspectRatio: '16:9',
          signal,
        };
      });
      // Execute all requested logo options concurrently in parallel.
      generatedBatch = await Promise.all(requests.map(req => generate(imageConnection, req)));
    } catch (error) {
      if (error?.diagnostic === 'user-cancelled') throw error;
      if (fallbackArtwork) { generatedBatch = [fallbackArtwork.generated]; recovered = true; }
      else {
        if (error.diagnostic === 'provider-model') throw Object.assign(error, { diagnostic: 'brand-logo-image-model' });
        throw error;
      }
    }
    if (signal?.aborted) throw Object.assign(new Error('Logo generation cancelled.'), { code: 'ai/cancelled', diagnostic: 'user-cancelled' });
    if (fastMode) void progress('validating').catch(() => {});
    else await progress('validating');

    const preparedBatch = recovered
      ? [fallbackArtwork.prepared]
      : await Promise.all(generatedBatch.map(generated => prepareImage(generated.dataUrl)));
    if (signal?.aborted) throw Object.assign(new Error('Logo generation cancelled.'), { code: 'ai/cancelled', diagnostic: 'user-cancelled' });

    const font = brief.language === 'Arabic' ? brief.theme.typography.arabic : brief.theme.typography.heading;
    const identities = preparedBatch.map((prepared, index) => {
      const generated = generatedBatch[index];
      const assetId = typeof prepared.assetId === 'string' && prepared.assetId ? prepared.assetId : '';
      return {
        id: `${requestId}-${index}`,
        name: brief.name,
        tagline: brief.tagline || '',
        palette: brief.theme.paletteId || 'custom',
        typography: font,
        mark: 'prism',
        vibe: 'AI IMAGE',
        logo: {
          concept: `${answers.preference || 'Original'} identity for ${brief.name}`.slice(0, 160),
          paths: [],
          wordmark: { font, weight: 700, letterSpacing: 0, casing: 'original', separator: false, descriptor: '' },
          image: {
            assetId,
            ownerUid: uid,
            contentType: prepared.file.type || generated.contentType,
            model: generated.model,
            width: prepared.width,
            height: prepared.height,
            dataUrl: prepared.dataUrl || generated.dataUrl,
          },
        },
      };
    });

    // Surface generated logo images to the UI immediately while persistence runs in the background.
    if (fastMode && typeof onImmediateSuggestions === 'function') {
      const immediateSuggestions = identities.map(identity => {
        const { dataUrl: _inlineBytes, ...imageRef } = identity.logo.image;
        return {
          id: identity.id,
          rationale: identity.logo.concept,
          mark: identity.mark,
          qualityStatus: 'approved',
          logo: {
            ...identity.logo,
            image: imageRef.assetId ? imageRef : identity.logo.image,
          },
        };
      });
      onImmediateSuggestions(immediateSuggestions);
    }

    const persistSingleArtwork = async (prepared, identity) => {
      let savedImage = recovered ? fallbackArtwork.image : undefined;
      for (let saveAttempt = 0; !savedImage && saveAttempt < 3; saveAttempt++) {
        try { savedImage = await persistImage(prepared.file, identity); }
        catch (error) {
          const transient = /unavailable|deadline-exceeded|network-request-failed/.test(error.code || '') || /timed? out|took too long|network/i.test(error.message || '');
          if (!transient || saveAttempt === 2) throw Object.assign(error, { diagnostic: error.diagnostic || 'brand-logo-image-save' });
        }
      }
      return savedImage;
    };

    let qualityStatus = recovered ? 'rejected' : 'approved';
    let shouldRetryWeakLogo = false;
    const runQualityReview = async () => {
      if (recovered || fastMode) return;
      try {
        await review({ connection: reviewConnection, brief, answers, identities, referenceParts, previousParts, generate: generateReview, signal });
      } catch (error) {
        if (error?.diagnostic === 'user-cancelled') throw error;
        if (attempt === 0 && error.diagnostic === 'brand-weak-logo') {
          reviewFeedback = String(error.message).slice(0, 1600);
          shouldRetryWeakLogo = true;
          return;
        }
        qualityStatus = error.diagnostic === 'brand-weak-logo' ? 'rejected' : 'pending';
      }
    };

    const [savedImages] = await Promise.all([
      Promise.all(preparedBatch.map((prepared, index) => persistSingleArtwork(prepared, identities[index]))),
      runQualityReview(),
    ]);
    const suggestions = identities.map((identity, index) => ({
      id: identity.id,
      rationale: identity.logo.concept,
      mark: identity.mark,
      logo: { ...identity.logo, image: savedImages[index] },
    }));
    if (shouldRetryWeakLogo) {
      fallbackArtwork = { generated: generatedBatch[0], prepared: preparedBatch[0], image: savedImages[0] };
      continue;
    }
    if (fastMode) {
      void progress('saving').catch(() => {});
    } else {
      await progress('design-review', { ...suggestions[0], qualityStatus: 'pending' });
      void progress('saving');
    }
    return {
      qualityStatus,
      suggestions: suggestions.map(suggestion => ({ ...suggestion, qualityStatus })),
      model: generatedBatch[0].model,
      provider: imageConnection.provider,
      imagePromptVersion: logoImagePromptVersion,
    };
  }
}
