import type { DocumentContent } from './pdf'
import { useState } from 'react'
import { translateText as t } from '../../i18n/display'
import { decimal, minor } from './money'
import { Field, Select } from './shared'
import { fields, useFinance, type Fields } from './api'

export function Preferences() {
  const { currency, settings, run, write } = useFinance()
  const balance = settings.balances.find((b: Fields) => b.currency === currency)
  const [invoice, setInvoice] = useState(settings.invoice_template)
  const [slip, setSlip] = useState(settings.payslip_template)
  const templates = ['classic', 'modern', 'minimal']
  return (
    <details className="fn-config">
      <summary>{t('Finance settings')}</summary>
      <form
        className="fn-grid"
        onSubmit={(e) => {
          e.preventDefault()
          const { amount, date, threshold, ...options } = fields(e.currentTarget)
          run(async () => {
            const company = Object.fromEntries(
              ['name', 'address', 'email', 'phone', 'tax_id']
                .map((key) => [key, options[key]])
                .filter(([, field]) => field)
            )
            const { prefix, sequence, colour, footer, logo } = options
            return write(
              'settings',
              {
                company,
                prefix,
                sequence: sequence && Number(sequence) !== settings.sequence ? Number(sequence) : undefined,
                colour,
                footer,
                logo,
                currency,
                invoice_template: invoice,
                payslip_template: slip,
                balances: amount
                  ? [
                      ...settings.balances.filter((b: Fields) => b.currency !== currency),
                      {
                        currency,
                        date,
                        amount: minor(amount, currency),
                        threshold: minor(threshold || '0', currency),
                      },
                    ]
                  : undefined,
              },
              'PUT'
            )
          })
        }}
      >
        <h3>
          {t('Opening balance')} {currency}
        </h3>
        <Field name="amount" initial={balance && decimal(balance.amount, currency)} />
        <Field name="date" type="date" initial={balance?.date} />
        <Field name="threshold" initial={balance && decimal(balance.threshold || 0, currency)} />
        <h3>{t('Company')}</h3>
        {['name', 'address', 'email', 'phone', 'tax_id'].map((key) => (
          <Field key={key} name={key} initial={settings.company?.[key]} />
        ))}
        <Field name="prefix" initial={settings.prefix} />
        <Field name="sequence" type="number" initial={settings.sequence} />
        <Select name="invoice_template" options={templates} value={invoice} onChange={setInvoice} />
        <Select name="payslip_template" options={templates} value={slip} onChange={setSlip} />
        <Field name="colour" type="color" initial={settings.colour} />
        <Field name="logo" type="url" initial={settings.logo} />
        <Field name="footer" initial={settings.footer} />
        <button className="fn-primary">
          {t('Save settings and default currency')} {currency}
        </button>
      </form>
    </details>
  )
}

export function Preview({ content }: { content: DocumentContent }) {
  return (
    <article className={'fn-paper ' + content.template} style={{ borderColor: content.colour }}>
      {content.logo?.startsWith('https://') && (
        <img referrerPolicy="no-referrer" src={content.logo} width="86" alt="" />
      )}
      <h2 style={{ color: content.colour }}>{content.title}</h2>
      <div className="fn-grid">
        {[content.company, content.party, content.dates].map((block, i) => (
          <div key={i}>
            {block?.map((value, j) => (
              <p key={j}>{value}</p>
            ))}
          </div>
        ))}
      </div>
      {content.tables?.map((table, i) => (
        <div className="fn-scroll" key={i}>
          <table>
            <thead>
              <tr>
                {table.headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, j) => (
                <tr key={j}>
                  {row.map((value, k) => (
                    <td key={k}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <dl>
        {content.totals?.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>{content.notes}</p>
      <footer>{content.footer}</footer>
    </article>
  )
}
