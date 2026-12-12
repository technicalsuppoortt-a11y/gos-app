import { useEffect, useRef } from 'react'
import { ArrowLeft, PlayCircle } from 'lucide-react'
import { uiDirection, useUILanguage, translateText as t } from '../../i18n/display'
import { AutomationCycleDemo, type DemoKind } from './AutomationCycleDemo'
import { automationCopy } from './copy'
import type { HubTarget } from './AutomationHub'

/** Dedicated, URL-addressable preview view; the demo retains its local-only state. */
export function AutomationShowcase({ initial, onBack, onOpen }: {
  initial: DemoKind
  onBack: () => void
  onOpen: (target: HubTarget, action?: 'new') => void
}) {
  const language = useUILanguage()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [])
  return <section className="ah-root as-page" dir={uiDirection()} aria-labelledby="automation-showcase-title">
    <header className="as-header">
      <button type="button" className="ah-btn ah-btn-ghost as-back" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" />{automationCopy('backToHub', language)}</button>
      <span className="as-preview-badge"><PlayCircle size={15} aria-hidden="true" />{t('FRONTEND DEMO')}</span>
      <div className="as-heading"><h2 id="automation-showcase-title" tabIndex={-1} ref={title}>{automationCopy('showcase', language)}</h2><p>{automationCopy('showcaseHint', language)}</p></div>
    </header>
    <AutomationCycleDemo initial={initial} onExit={onBack} onOpen={onOpen} />
  </section>
}
