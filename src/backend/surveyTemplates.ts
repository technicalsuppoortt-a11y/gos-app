import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { primaryAuth, primaryDb } from './firebase';
import { store } from '../store';
import { encodeFirestoreValue } from './firestoreCodec';
import { createPageAsset } from '../pages/page-templates';
import type { FormField, PageTemplate } from '../pages/page-template-data';
import type { ManagedTemplate } from '../pages/admin/managed-template';
import { validateSystemTemplate } from '../pages/system-template-validation';
import surveys from './survey-template-data.json';

export function buildSurveyTemplates(): ManagedTemplate[] {
  return surveys.map(survey => {
    const fields = survey.fields.map(({ id, label, type, required, options }) => ({ id, label, type: type as FormField['type'], required, options }));
    const page: PageTemplate = { id: survey.id, mode: 'form', name: survey.name, description: survey.description, industry: 'Professional Services', goal: 'Survey', title: survey.name, body: survey.description, cta: 'Submit survey', color: '#7C3AED', image: '', fields, backgroundPreset: 'blank' };
    const document = createPageAsset('form', survey.name, page).document;
    const arabic = createPageAsset('form', survey.nameAr, { ...page, name: survey.nameAr, title: survey.nameAr, body: survey.descriptionAr, cta: 'إرسال الاستبيان', fields: fields.map((item, i) => ({ ...item, label: survey.fields[i].labelAr, options: survey.fields[i].optionsAr ?? item.options })) }).document;
    return { id: survey.id, name: survey.name, title_en: survey.name, title_ar: survey.nameAr, description: survey.description, description_en: survey.description, description_ar: survey.descriptionAr, category: 'Forms', industry: page.industry, goal: 'Survey', source: 'official', tags: survey.tags, tags_en: survey.tags, tags_ar: ['survey', 'استبيان', 'تقييم', 'ملاحظات'], updated: new Date().toISOString(), popularity: 0, color: page.color, active: true, status: 'Published', assetType: 'form', schemaVersion: 2, content: { headline: survey.name, steps: ['Survey'], settings: { enabled: true, language: 'en' } }, pageTemplate: page, builderDocument: document, builder_document_ar: arabic };
  });
}

/** Add missing records only. Existing edits, visibility decisions and other templates are untouched. */
export async function syncSurveyTemplates() {
  const uid = primaryAuth.currentUser?.uid;
  if (!uid || store.getState().auth.role !== 'SUPER_ADMIN' || store.getState().auth.impersonation) throw new Error('Super Admin access is required.');
  let added = 0;
  for (const template of buildSurveyTemplates()) {
    const errors = validateSystemTemplate(template);
    if (errors.length) throw new Error(errors.join(' '));
    const created = await runTransaction(primaryDb, async transaction => {
      const ref = doc(primaryDb, 'templateCatalog', template.id);
      if ((await transaction.get(ref)).exists()) return false;
      transaction.set(ref, { ...encodeFirestoreValue(template), updatedBy: uid, updatedAt: serverTimestamp() });
      return true;
    });
    if (created) added++;
  }
  return added;
}
