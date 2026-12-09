import { useMemo } from 'react'
import { useTemplateCatalogState } from '../../../backend/templateCatalog'
import type { ManagedTemplate } from '../../admin/managed-template'
import { cleanGraph } from '../canvas/tree'
import { BUILT_IN_TEMPLATES, type FlowTemplate } from './builtIn'

/** A platform (super admin) or admin template saved with category "Automations" and a flow graph. */
export function fromManaged(t: ManagedTemplate, source: 'catalog' | 'admin'): FlowTemplate | null {
  const en = cleanGraph(t.flowTemplate?.graph)
  if (!en) return null
  const ar = cleanGraph(t.flowTemplate?.graph_ar) ?? en
  const nameEn = t.title_en || t.name
  const descEn = t.description_en || t.description || ''
  return {
    templatePurchase: { ...t, previewSource: source },
    id: `${source}:${t.id}`, source, category: t.flowTemplate?.category || 'Other',
    name: { en: nameEn, ar: t.title_ar || nameEn },
    description: { en: descEn, ar: t.description_ar || descEn },
    graph: { en, ar },
  }
}

/** Templates a workspace can start from: your admin's, the platform's, then the ones shipped with the app. */
export function useFlowTemplates() {
  const { templates, loading } = useTemplateCatalogState()
  const list = useMemo(() => {
    const managed = templates
      .filter(t => t.category === 'Automations' && t.flowTemplate)
      .map(t => fromManaged(t, (t as { previewSource?: 'admin' | 'catalog' }).previewSource === 'admin' ? 'admin' : 'catalog'))
      .filter((t): t is FlowTemplate => !!t)
    return [...managed, ...BUILT_IN_TEMPLATES]
  }, [templates])
  return { templates: list, loading }
}
