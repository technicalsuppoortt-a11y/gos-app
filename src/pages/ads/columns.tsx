import React from 'react'
import { useSelector } from 'react-redux'
import { Check, ChevronDown, Columns3, GripVertical, MoveDown, MoveUp, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import type { RootState } from '../../store'
import { browserStorage } from '../../utils/browserStorage'
import { BottomSheet, Modal, useIsMobile } from './shared'
import './columns.css'

/** What the column picker needs to know about a column. Tables add how to draw it. */
export type ColumnInfo = { key: string; label: string; group: string }
export type ColumnPreset = { id: string; name: string; columns: string[] }
type Saved = { columns: string[]; custom: ColumnPreset[] }
export type ColumnControl = {
  all: ColumnInfo[]; columns: string[]; presets: ColumnPreset[]; custom: ColumnPreset[]
  setColumns: (columns: string[]) => void; setCustom: (custom: ColumnPreset[], columns?: string[]) => void
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** Keeps only columns that still exist, so an old save can never break the table. */
const clean = (list: unknown, known: Set<string>) =>
  [...new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && known.has(x)) : [])]

function read(key: string, all: ColumnInfo[], fallback: string[]): Saved {
  const known = new Set(all.map(c => c.key))
  try {
    const raw = JSON.parse(browserStorage.getItem(key) ?? 'null') as Partial<Saved> | null
    const custom = (Array.isArray(raw?.custom) ? raw.custom : [])
      .filter(p => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map(p => ({ id: p.id, name: p.name, columns: clean(p.columns, known) })).filter(p => p.columns.length)
    const columns = clean(raw?.columns, known)
    return { columns: columns.length ? columns : fallback, custom }
  } catch { return { columns: fallback, custom: [] } }
}

/** The chosen columns and own presets of one table, kept in this browser per person and workspace. */
export function useColumns(table: string, all: ColumnInfo[], presets: ColumnPreset[]): ColumnControl {
  const owner = useSelector((s: RootState) => `${s.auth.tenant?.id ?? '-'}:${s.auth.user?.id ?? '-'}`)
  const key = `upklick.ads.columns:${owner}:${table}`
  const [state, setState] = React.useState(() => ({ key, saved: read(key, all, presets[0].columns) }))
  const saved = state.key === key ? state.saved : read(key, all, presets[0].columns)
  const save = (next: Saved) => {
    setState({ key, saved: next })
    browserStorage.setItem(key, JSON.stringify(next))
  }
  return {
    all, presets, columns: saved.columns, custom: saved.custom,
    setColumns: columns => { if (columns.length) save({ ...saved, columns }) },
    setCustom: (custom, columns = saved.columns) => save({ columns, custom }),
  }
}

export function ColumnsButton({ control }: { control: ColumnControl }) {
  const mobile = useIsMobile()
  const [menu, setMenu] = React.useState(false)
  const [editing, setEditing] = React.useState(false)
  const wrap = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!menu) return
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [menu])
  const close = React.useCallback(() => setEditing(false), [])
  const own = control.custom.find(p => same(p.columns, control.columns))
  const builtIn = control.presets.find(p => same(p.columns, control.columns))
  const active = own ?? builtIn
  const name = own ? own.name : t(builtIn?.name ?? 'Custom')
  const option = (p: ColumnPreset, label: string) => (
    <button key={p.id} type="button" role="menuitemradio" aria-checked={active?.id === p.id} onClick={() => { control.setColumns(p.columns); setMenu(false) }}>
      <Check size={16} aria-hidden="true" style={{ visibility: active?.id === p.id ? 'visible' : 'hidden' }} /><span><bdi>{label}</bdi></span>
    </button>
  )
  const editor = <ColumnEditor control={control} active={active?.id} onDone={close} />
  return (
    <div className="ad-pop-wrap" ref={wrap}>
      <button type="button" className="ad-btn" aria-haspopup={mobile ? 'dialog' : 'menu'} aria-expanded={mobile ? editing : menu} onClick={() => (mobile ? setEditing(true) : setMenu(v => !v))}>
        <Columns3 size={16} aria-hidden="true" /> <span className="ad-cols-name">{t('Columns')}: <bdi>{name}</bdi></span><ChevronDown size={16} aria-hidden="true" />
      </button>
      {menu && !mobile && (
        <div className="ad-pop ad-pop-menu ad-cols-menu" role="menu" aria-label={t('Columns')}>
          {control.presets.map(p => option(p, t(p.name)))}
          {control.custom.length > 0 && <hr />}
          {control.custom.map(p => option(p, p.name))}
          <hr />
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setEditing(true) }}><Columns3 size={16} aria-hidden="true" /><span>{t('Customize columns')}…</span></button>
        </div>
      )}
      {editing && (mobile
        ? <BottomSheet title="Customize columns" onClose={close}>{editor}</BottomSheet>
        : <Modal title="Customize columns" onClose={close} wide>{editor}</Modal>)}
    </div>
  )
}

function ColumnEditor({ control, active, onDone }: { control: ColumnControl; active?: string; onDone: () => void }) {
  const { all, columns, setColumns, custom, setCustom } = control
  const [name, setName] = React.useState('')
  const [spoken, setSpoken] = React.useState('')
  const [drag, setDrag] = React.useState<{ from: number; to: number } | null>(null)
  const list = React.useRef<HTMLOListElement>(null)
  const info = new Map(all.map(c => [c.key, c]))
  const label = (k: string) => t(info.get(k)?.label ?? k)
  const groups = [...new Set(all.map(c => c.group))]

  const move = (from: number, to: number) => {
    if (to < 0 || to >= columns.length || from === to) return
    const next = [...columns]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    setColumns(next)
    setSpoken(`${label(item)}: ${to + 1} / ${next.length}`)
  }
  /** Follows the pointer until it is released; the list itself only changes on release. */
  const startDrag = (from: number) => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).focus()
    let to = from
    setDrag({ from, to })
    const onMove = (ev: PointerEvent) => {
      const rects = [...(list.current?.children ?? [])].map(li => li.getBoundingClientRect())
      const at = rects.findIndex(r => ev.clientY < r.bottom)
      to = at < 0 ? rects.length - 1 : at
      setDrag({ from, to })
    }
    const stop = (commit: boolean) => () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      setDrag(null)
      if (commit) move(from, to)
    }
    const drop = stop(true), cancel = stop(false)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
  }
  const onHandleKey = (i: number) => (e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? columns.length - 1 : null
    if (to === null) return
    e.preventDefault()
    move(i, to)
  }
  const saveAs = () => {
    const title = name.trim()
    if (!title) return
    const old = custom.find(p => p.name.toLowerCase() === title.toLowerCase())
    const preset = { id: old?.id ?? `own-${Date.now().toString(36)}`, name: title, columns }
    setCustom(old ? custom.map(p => (p.id === old.id ? preset : p)) : [...custom, preset])
    setName('')
    setSpoken(t('Preset saved.'))
  }

  return (
    <div className="ad-cols">
      <div className="ad-cols-presets" role="group" aria-label={t('Presets')}>
        {control.presets.map(p => <button key={p.id} type="button" aria-pressed={active === p.id} onClick={() => setColumns(p.columns)}>{t(p.name)}</button>)}
        {custom.map(p => (
          <span key={p.id} className="ad-cols-own">
            <button type="button" aria-pressed={active === p.id} onClick={() => setColumns(p.columns)}><bdi>{p.name}</bdi></button>
            <button type="button" aria-label={`${t('Delete')} ${p.name}`} onClick={() => { if (window.confirm(t('Delete this preset?'))) setCustom(custom.filter(x => x.id !== p.id)) }}><Trash2 size={14} /></button>
          </span>
        ))}
      </div>

      <div className="ad-cols-panes">
        <section aria-label={t('Available columns')}>
          <h4>{t('Available columns')}</h4>
          {groups.map(g => (
            <fieldset key={g}>
              <legend>{t(g)}</legend>
              {all.filter(c => c.group === g).map(c => (
                <label key={c.key} className="ad-check">
                  <input type="checkbox" checked={columns.includes(c.key)} disabled={columns.length === 1 && columns[0] === c.key}
                    onChange={e => setColumns(e.target.checked ? [...columns, c.key] : columns.filter(x => x !== c.key))} />
                  {t(c.label)}
                </label>
              ))}
            </fieldset>
          ))}
        </section>

        <section aria-label={t('Order in the table')}>
          <h4>{t('Order in the table')} <span className="ad-muted">({columns.length})</span></h4>
          <p className="ad-muted ad-small">{t('Drag to reorder, or use the arrow keys on the handle.')}</p>
          <ol className="ad-cols-order" ref={list}>
            {columns.map((k, i) => (
              <li key={k} className={drag ? `${drag.from === i ? 'is-dragged' : ''} ${drag.to === i && drag.from !== i ? (drag.to < drag.from ? 'is-before' : 'is-after') : ''}` : ''}>
                <button type="button" className="ad-cols-grip" aria-label={`${t('Move')} ${label(k)}`} onPointerDown={startDrag(i)} onKeyDown={onHandleKey(i)}><GripVertical size={16} /></button>
                <span>{label(k)}</span>
                <button type="button" aria-label={`${t('Move up')}: ${label(k)}`} disabled={i === 0} onClick={() => move(i, i - 1)}><MoveUp size={15} /></button>
                <button type="button" aria-label={`${t('Move down')}: ${label(k)}`} disabled={i === columns.length - 1} onClick={() => move(i, i + 1)}><MoveDown size={15} /></button>
                <button type="button" aria-label={`${t('Remove')} ${label(k)}`} disabled={columns.length === 1} onClick={() => setColumns(columns.filter(x => x !== k))}><X size={15} /></button>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <form className="ad-cols-save" onSubmit={e => { e.preventDefault(); saveAs() }}>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder={t('Name this set of columns')} aria-label={t('Name this set of columns')} />
        <button type="submit" className="ad-btn" disabled={!name.trim()}>{custom.some(p => p.name.toLowerCase() === name.trim().toLowerCase()) ? <Save size={15} /> : <Plus size={15} />} {t('Save as preset')}</button>
      </form>
      <div className="ad-cols-foot">
        <button type="button" className="ad-btn" onClick={() => setColumns(control.presets[0].columns)}><RotateCcw size={15} /> {t('Reset')}</button>
        <button type="button" className="ad-btn ad-btn-primary" onClick={onDone}>{t('Done')}</button>
      </div>
      <p className="ad-sr-only" aria-live="polite">{spoken}</p>
    </div>
  )
}
