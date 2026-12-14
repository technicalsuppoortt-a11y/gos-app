import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Trash2, X } from 'lucide-react'
import { translateText, uiDirection } from '../../i18n/display'
import './confirmStepDelete.css'

export function ConfirmStepDelete({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: () => void }) {
  const titleId = useId()
  const descriptionId = useId()
  const dialog = useRef<HTMLElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const close = useRef(onCancel)
  close.current = onCancel
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cancel.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        close.current()
      }
      if (event.key === 'Tab') {
        const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
        const first = buttons[0], last = buttons.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  return createPortal(
    <div className="fb-root fbc-confirm-overlay" dir={uiDirection()} onMouseDown={event => { if (event.target === event.currentTarget) onCancel() }}>
      <section ref={dialog} className="fbc-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}>
        <header>
          <span className="fbc-confirm-icon"><Trash2 size={23} /></span>
          <button type="button" className="fbc-confirm-close" aria-label={translateText('Close')} onClick={onCancel}><X size={19} /></button>
        </header>
        <h2 id={titleId}>{translateText('Delete this step?')}</h2>
        <p className="fbc-confirm-name" dir="auto">{name}</p>
        <p id={descriptionId}>{translateText('Only this step will be deleted. Steps on its other branches will move to Unconnected steps.')}</p>
        <footer>
          <button ref={cancel} type="button" className="fb-btn fb-btn-secondary" onClick={onCancel}>{translateText('Cancel')}</button>
          <button type="button" className="fb-btn fbc-confirm-delete" onClick={onConfirm}><Trash2 size={15} />{translateText('Delete step')}</button>
        </footer>
      </section>
    </div>, document.body,
  )
}
