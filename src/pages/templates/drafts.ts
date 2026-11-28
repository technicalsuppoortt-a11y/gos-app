import type { TemplateButtonDraft, TemplateCategory, WaTemplate } from './api'

/**
 * Template drafts, kept in this browser per WhatsApp number.
 * The editor saves every change here, so leaving the page never loses work;
 * a draft is removed once the template is sent to Meta.
 */

export type Section = 'header' | 'body' | 'footer' | 'buttons'
export type HeaderKind = 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT'
export type ButtonRow = TemplateButtonDraft & { key: number }

export type TemplateWorkDraft = {
  id: string
  updatedAt: number
  name: string
  category: TemplateCategory
  language: string
  on: Record<Section, boolean>
  headerKind: HeaderKind
  headerText: string
  mediaHandle: string
  body: string
  /** examples[n - 1] is the sample for {{n}}. */
  examples: string[]
  footer: string
  buttons: ButtonRow[]
}

const KEY = 'upklick.waTemplateDrafts.v1'

type Store = Record<string, TemplateWorkDraft[]>

function read(): Store {
  try {
    const raw = window.localStorage.getItem(KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed as Store : {}
  } catch { return {} }
}

function write(store: Store) {
  try { window.localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* storage full or blocked: the editor keeps working in memory */ }
}

export function listDrafts(scope: string): TemplateWorkDraft[] {
  const list = read()[scope]
  return Array.isArray(list) ? [...list].sort((a, b) => b.updatedAt - a.updatedAt) : []
}

export function saveDraft(scope: string, draft: TemplateWorkDraft) {
  const store = read()
  const rest = (store[scope] ?? []).filter(d => d.id !== draft.id)
  store[scope] = [{ ...draft, updatedAt: Date.now() }, ...rest]
  write(store)
}

export function deleteDraft(scope: string, id: string) {
  const store = read()
  store[scope] = (store[scope] ?? []).filter(d => d.id !== id)
  write(store)
}

/** A blank draft, or one copied from an existing template ("Duplicate"). */
export function newDraft(from?: WaTemplate): TemplateWorkDraft {
  const part = (type: string) => from?.components.find(c => c.type.toUpperCase() === type)
  const header = part('HEADER')
  const footer = part('FOOTER')
  const buttons = (part('BUTTONS')?.buttons ?? []).map((b, i): ButtonRow => {
    const type = b.type.toUpperCase()
    if (type === 'URL') return { key: i, type: 'URL', text: b.text, url: b.url ?? '' }
    if (type === 'PHONE_NUMBER') return { key: i, type: 'PHONE_NUMBER', text: b.text, phone_number: b.phone_number ?? '' }
    return { key: i, type: 'QUICK_REPLY', text: b.text }
  })
  const headerKind = (header?.format?.toUpperCase() as HeaderKind | undefined) ?? 'TEXT'
  return {
    id: `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    updatedAt: Date.now(),
    name: from ? `${from.name}_copy` : '',
    category: (from?.category.toUpperCase() as TemplateCategory | undefined) ?? 'MARKETING',
    language: from?.language ?? 'ar',
    on: { header: !!header, body: true, footer: !!footer, buttons: buttons.length > 0 },
    headerKind,
    headerText: header?.text ?? '',
    mediaHandle: '',
    body: part('BODY')?.text ?? '',
    examples: [],
    footer: footer?.text ?? '',
    buttons,
  }
}
