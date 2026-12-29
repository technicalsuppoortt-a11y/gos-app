import { translateText as t, uiDirection } from '../../i18n/display'
import { encodePdf } from '../../utils/invoicePdf'
import { isolate, money } from './money'
import { save, label, type Entry, type Fields } from './api'

type Table = { headers: string[]; rows: string[][] }
export type DocumentContent = {
  title: string
  company?: string[]
  party?: string[]
  dates?: string[]
  tables?: Table[]
  totals?: string[][]
  notes?: string
  footer?: string
  template?: string
  colour?: string
  logo?: string
}
export function documentContent(row: Entry, settings: Fields): DocumentContent {
  const { details: d, currency, amount } = row
  const invoice = row.source === 'invoice'
  const company = settings.company || {}
  const value = (n: number) => money(n, currency)
  const pair = (key: string) => [label(key), value(d[key] || 0)]
  return {
    title: invoice ? t('Invoice') + ' ' + isolate(row.source_id || '') : t('Payslip') + ' ' + isolate(d.month),
    company: [company.name, company.address, company.email, company.phone, company.tax_id].filter(Boolean),
    party: invoice
      ? [t('Party'), d.party || '—']
      : [d.name, d.position, d.department?.toLowerCase() === 'sales' ? label('sales') : d.department].filter(
          Boolean
        ),
    dates: [isolate(row.date), label(row.status), invoice ? t('Due') + ' ' + isolate(d.due) : isolate(d.month)],
    tables: invoice
      ? [
          {
            headers: ['description', 'quantity', 'price', 'total'].map(label),
            rows: d.items.map((item: Fields) => [
              item.description,
              isolate(item.quantity),
              value(item.price),
              value(item.quantity * item.price),
            ]),
          },
        ]
      : [
          {
            headers: [t('Earnings'), t('Amount')],
            rows: [
              pair('salary'),
              pair('bonus'),
              [t('Commissions'), value(d.gross - d.salary - d.bonus)],
              pair('gross'),
            ],
          },
          { headers: [t('Deductions'), t('Amount')], rows: [pair('deductions'), pair('advances')] },
        ],
    totals: [
      ...(invoice ? ['subtotal', 'discount', 'tax'].map(pair) : []),
      [invoice ? t('Total') : t('Net salary'), value(amount)],
      ...(invoice && d.paid
        ? [pair('paid'), [label('remaining'), value(amount - d.paid)]]
        : []),
    ],
    notes: d.notes,
    footer: settings.footer,
    logo: settings.logo,
    colour: settings.colour,
    template: (invoice ? settings.invoice_template : settings.payslip_template) || 'classic',
  }
}

export async function pdf(content: DocumentContent, file: string, logoFile?: File, letterhead?: File) {
  await document.fonts.ready
  const pages: HTMLCanvasElement[] = []
  const background = letterhead ? await createImageBitmap(letterhead) : null
  const rtl = uiDirection() === 'rtl'
  const colour = content.colour || '#7225dc'
  const modern = content.template === 'modern',
    minimal = content.template === 'minimal'
  const bottom = background ? 1940 : 2160
  let ctx: CanvasRenderingContext2D
  let y = 0
  function text(value: string, x: number, width: number, end = false) {
    ctx.textAlign = end !== rtl ? 'right' : 'left'
    ctx.fillText(value, rtl ? 1540 - x - (end ? width : 0) : 114 + x + (end ? width : 0), y, width)
  }
  function page() {
    const canvas = document.createElement('canvas')
    canvas.width = 1654
    canvas.height = 2339
    pages.push(canvas)
    ctx = canvas.getContext('2d')!
    ctx.direction = rtl ? 'rtl' : 'ltr'
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 1654, 2339)
    if (background) ctx.drawImage(background, 0, 0, 1654, 2339)
    y = background ? 370 : 160
    ctx.fillStyle = colour
    if (modern) ctx.fillRect(80, y - 80, 1494, 125)
    else if (!minimal) ctx.fillRect(114, y + 30, 1426, 7)
    ctx.fillStyle = modern ? 'white' : minimal ? '#181820' : colour
    ctx.font = modern ? 'bold 54px Arial' : 'bold 46px Arial'
    text(content.title, 0, 1160)
    ctx.font = '28px Arial'
    text(isolate(pages.length), 1250, 176, true)
    ctx.fillStyle = '#201938'
    y += 130
  }
  function wrap(value: string, width: number) {
    const lines: string[] = []
    let line = ''
    for (const char of value) {
      if (char === '\n' || ctx.measureText(line + char).width > width) {
        lines.push(line)
        line = ''
      }
      if (char !== '\n') line += char
    }
    return [...lines, line]
  }
  page()
  if (logoFile || content.logo?.startsWith('https://')) {
    const logo = new Image()
    logo.crossOrigin = 'anonymous'
    logo.referrerPolicy = 'no-referrer'
    logo.src = logoFile ? URL.createObjectURL(logoFile) : content.logo!
    try {
      await logo.decode()
      const ratio = Math.min(340 / logo.width, 150 / logo.height)
      ctx!.drawImage(logo, rtl ? 1540 - logo.width * ratio : 114, y - 45, logo.width * ratio, logo.height * ratio)
      y += 180
    } catch {
      window.alert(t('Logo unavailable. The PDF will be saved without it.'))
    } finally {
      if (logoFile) URL.revokeObjectURL(logo.src)
    }
  }
  ctx!.font = '32px Arial'
  const blocks = [content.company, content.party, content.dates].map(
    (block, i) => block?.flatMap((line) => wrap(line, i === 0 ? 550 : 380)) || []
  )
  for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) {
    if (y > bottom) page()
    blocks.forEach((block, j) => text(block[i] || '', [0, 600, 1020][j], j === 0 ? 550 : 380))
    y += 48
  }
  y += 60
  for (const table of content.tables || []) {
    const widths =
      content.template && table.headers.length === 4
        ? [590, 166, 335, 335]
        : table.headers.length === 2
          ? [900, 526]
          : table.headers.map(() => 1426 / table.headers.length)
    function cells(values: string[]) {
      let x = 0
      values.forEach((value, i) => {
        text(value, x + 12, widths[i] - 24, i > 0)
        x += widths[i]
      })
      y += 54
    }
    function header() {
      ctx.fillStyle = minimal ? '#333344' : modern ? '#edeaf8' : colour
      ctx.fillRect(114, y - 48, 1426, minimal ? 3 : 70)
      ctx.fillStyle = minimal || modern ? '#201938' : 'white'
      ctx.font = 'bold 32px Arial'
      cells(table.headers)
      ctx.fillStyle = '#201938'
      ctx.font = '30px Arial'
      y += 24
    }
    if (y + 120 > bottom) page()
    header()
    for (const row of table.rows) {
      const columns = row.map((cell, i) => wrap(String(cell ?? ''), widths[i] - 24))
      const height = Math.max(...columns.map((lines) => lines.length))
      for (let i = 0; i < height; i++) {
        if (y > bottom) {
          page()
          header()
        }
        cells(columns.map((lines) => lines[i] || ''))
      }
      ctx!.fillStyle = '#deddea'
      ctx!.fillRect(114, y - 34, 1426, 2)
      ctx!.fillStyle = '#201938'
      y += 18
    }
    y += 52
  }
  if (y + (content.totals?.length || 0) * 60 > bottom) page()
  content.totals?.forEach(([name, value], i) => {
    ctx!.font = i === content.totals!.length - 1 ? 'bold 38px Arial' : '32px Arial'
    text(name, 540, 390)
    text(value, 960, 466, true)
    y += 60
  })
  for (const value of [content.notes, content.footer]) {
    if (!value) continue
    ctx!.font = '30px Arial'
    for (const line of wrap(value, 1426)) {
      if (y > bottom) page()
      text(line, 0, 1426)
      y += 48
    }
    y += 32
  }
  background?.close()
  save(encodePdf(pages), file + '.pdf')
}
