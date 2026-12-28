import { useCallback, useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, ChartColumn, Database, House, Users } from 'lucide-react'
import type { RootState } from '../../store'
import { gosRequest } from '../../backend/gosApi'
import { isDemoSessionActive } from '../../demo/mode'
import { useCurrency } from '../../context/CurrencyContext'
import { useUILanguage, translateText as t, uiDirection } from '../../i18n/display'
import { useWorkspaceAccess } from '../settings/useModuleAccess'
import { convert, currencies, money, scale } from './money'
import { Workspace, forbidden, label, message, read, type Fields, type Write } from './api'
import { Select } from './shared'
import { Accountant } from './Accountant'
import { Dashboard } from './Dashboard'
import { Transactions, Detail } from './Transactions'
import { Team } from './Team'
import { Preferences } from './Documents'
import './finance.css'

const tabs = ['overview', 'transactions', 'team', 'reports']
const icons = [House, ArrowLeftRight, Users, ChartColumn]
export default function Finance() {
  const auth = useSelector((state: RootState) => state.auth)
  const { canWrite } = useWorkspaceAccess()
  const demo = isDemoSessionActive()
  return (
    <Center
      key={[auth.tenant?.id, auth.user?.id, demo].join('/')}
      writable={!demo && canWrite('finance')}
      demo={demo}
      name={auth.user?.name?.split(' ')[0]}
    />
  )
}

function Center({ demo, writable, name }: { demo: boolean; writable: boolean; name?: string }) {
  useUILanguage()
  const [params, navigate] = useSearchParams()
  const selected = params.get('tab') || 'overview'
  const tab = tabs.includes(selected) ? selected : 'overview'
  const entry = Number(params.get('entry'))
  const [settings, configure] = useState<Fields>()
  // Finance opens in the site currency and follows it. Amounts keep the currency they were recorded in.
  const { currency: site, rates } = useCurrency()
  const [currency, change] = useState<string>(site)
  const [version, refresh] = useState(0)
  const [denied, block] = useState(false)
  const deny = useCallback(() => block(true), [])
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [success, notify] = useState('')
  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => notify(''), 4000)
    return () => clearTimeout(timer)
  }, [success, version])
  useEffect(() => change(site), [site])
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    const section = root.current
    if (!section) return
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const width = contentRect.width
      section.style.setProperty('--z', String(width > 900 ? Math.max(0.68, Math.min(1, width / 1450)) : 1))
    })
    observer.observe(section)
    return () => observer.disconnect()
  }, [])
  const [separate, split] = useState(false)
  const locked = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirmation, ask] = useState<{ description: string; resolve: (accepted: boolean) => void }>()
  function confirm(description: string) {
    return new Promise<boolean>((resolve) => {
      ask({ description, resolve })
      dialog.current!.returnValue = ''
      dialog.current!.showModal()
    })
  }
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    read('settings', controller.signal).then(
      (config) => {
        if (controller.signal.aborted) return
        configure(config)
      },
      (reason) => {
        if (controller.signal.aborted) return
        if (forbidden(reason)) deny()
        else fail(message(reason))
      }
    )
    return () => controller.abort()
  }, [attempt, deny, version])

  async function run(work: () => Promise<unknown>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    fail('')
    notify('')
    try {
      await work()
    } catch (reason) {
      if (forbidden(reason)) deny()
      else fail(message(reason))
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  const write: Write = async (path, body = {}, method = 'POST') => {
    if (!writable || isDemoSessionActive()) throw Error('Read only')
    const response = await gosRequest<Fields>('/finance/' + path, { method, body, responseType: 'direct' })
    if (path === 'settings') configure(response)
    if (path.endsWith('/approve') && response.details?.action?.endsWith('_template'))
      configure(response.details.result)
    if (path === 'invoices' || (path.endsWith('/approve') && response.details?.result?.source === 'invoice')) {
      configure((previous) => previous && { ...previous, sequence: previous.sequence + 1 })
    }
    refresh((n) => n + 1)
    notify(
      path === 'sync'
        ? t('Synced') + ' ' + response.processed + ' ' + t('Skipped') + ' ' + response.skipped.join(', ')
        : t('Saved')
    )
    return response
  }
  function open(id: number) {
    const next = new URLSearchParams(params)
    if (id) next.set('entry', String(id))
    else next.delete('entry')
    navigate(next)
  }
  // Records in other currencies are shown at today's rate. What was recorded stays as it is.
  const others: string[] = [
    ...new Set<string>([
      ...(settings?.currencies || []),
      ...(settings?.balances || []).map((balance: Fields) => balance.currency),
    ]),
  ].filter((code) => code !== currency && rates?.[code] > 0 && rates[currency] > 0)
  const joined = others.length > 0 && !separate
  const table = joined
    ? [currency, ...others].map((code) => code + ':' + Number(rates[code].toFixed(8))).join(',')
    : undefined
  if (denied)
    return (
      <section className="fn card" role="alert">
        {t('Finance access denied. Contact your workspace owner.')}
      </section>
    )
  const toolbar = settings && (
    <div className="fn-row">
      {<Select name="currency" options={currencies} value={currency} onChange={change} />}
      {writable && (
        <>
          <Preferences
            key={
              currency +
              settings.sequence +
              settings.colour +
              settings.invoice_template +
              settings.payslip_template
            }
          />
          <button disabled={busy} onClick={() => run(() => write('sync'))}>
            {t('Sync sales')}
          </button>
        </>
      )}
    </div>
  )
  return (
    <Workspace.Provider
      value={{
        currency,
        rates: table,
        approx: (amount, code) => (joined && code !== currency ? convert(amount, code, currency, rates) : null),
        settings: settings!,
        version,
        demo,
        name,
        writable,
        confirm,
        run,
        write,
        deny,
        open,
        filter: params.get('filter') || '',
        from: params.get('from') || '',
        to: params.get('to') || '',
        browse: (tab, filter = '', from = '', to = '') => navigate({ tab, filter, from, to }),
      }}
    >
      <section className="fn" dir={uiDirection()} ref={root}>
        <dialog
          ref={dialog}
          aria-label={t('Confirm')}
          onClose={() => {
            confirmation?.resolve(dialog.current?.returnValue === 'confirm')
            ask(undefined)
          }}
        >
          <p>{confirmation?.description}</p>
          <form method="dialog" className="fn-row">
            <button value="cancel">{t('Cancel')}</button>
            <button className="fn-primary" value="confirm">
              {t('Confirm')}
            </button>
          </form>
        </dialog>
        <header className="fn-row">
          <Database size={44} />
          <div>
            <h1>
              {t('Finance')} {!writable && !demo && <span className="fn-badge">{t('Read only')}</span>}
            </h1>
            {others.length ? (
              <p className="fn-approx">
                {joined ? '≈ ' + t('Includes approximate conversions from') : t('Without records in')}{' '}
                <bdi title={others.map((code) => money(convert(10 ** scale(code), code, currency, rates), currency) + ' / ' + code).join('\n')}>
                  {others.join(', ')}
                </bdi>
                <button className="fn-link" onClick={() => split(joined)}>
                  {joined ? t('Show only') : t('Include converted amounts')} {joined && <bdi>{currency}</bdi>}
                </button>
              </p>
            ) : (
              <p>{t('Run your company accounts, invoices, expenses, payroll and budget with your AI accountant.')}</p>
            )}
          </div>
        </header>
        {(error || success || busy) && (
          <div className="fn-feedback" role={error ? 'alert' : 'status'}>
            {error || (busy ? t('Loading…') : success)}
            {error && !settings ? (
              <button
                onClick={() => {
                  fail('')
                  retry(attempt + 1)
                }}
              >
                {t('Retry')}
              </button>
            ) : (
              !busy && (
                <button
                  aria-label={t('Close')}
                  onClick={() => {
                    fail('')
                    notify('')
                  }}
                >
                  ×
                </button>
              )
            )}
          </div>
        )}
        {!settings && !error && <p role="status">{t('Loading…')}</p>}
        {!others.length && !!settings?.currencies?.length && !settings.currencies.includes(currency) && (
          <div className="fn-feedback" role="status">
            <span>
              {t('No records in this currency yet:')} <bdi>{currency}</bdi>. {t('Show records in')}
            </span>
            {settings.currencies.map((code: string) => (
              <button key={code} onClick={() => change(code)}>
                {code}
              </button>
            ))}
          </div>
        )}
        {settings && (
          <div className="fn-layout">
            <div>
              <nav>
                {tabs.map((key, index) => {
                  const Icon = icons[index]
                  return (
                    <button
                      key={key}
                      aria-current={key === tab ? 'page' : undefined}
                      onClick={() => navigate({ tab: key })}
                    >
                      <Icon />
                      {key === 'team' ? t('Team & Payroll') : label(key)}
                    </button>
                  )
                })}
              </nav>
              {(entry > 0 || tab === 'transactions' || tab === 'team') && toolbar}
              {entry > 0 && <Detail key={entry} id={entry} />}
              <div hidden={entry > 0}>
                {tab === 'transactions' ? (
                  <Transactions key={currency + params.get('from')} />
                ) : tab === 'team' ? (
                  <Team
                    key={currency}
                    uid={params.get('member') || ''}
                    select={(member) => navigate(member ? { tab, member } : { tab })}
                  />
                ) : (
                  <Dashboard toolbar={entry ? undefined : toolbar} key={tab} reports={tab === 'reports'} />
                )}
              </div>
            </div>
            <Accountant />
          </div>
        )}
      </section>
    </Workspace.Provider>
  )
}
