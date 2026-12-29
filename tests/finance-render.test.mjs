import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const require = createRequire(import.meta.url)
const arabic = JSON.parse(fs.readFileSync(new URL('../src/i18n/locales/display-ar.json', import.meta.url)))
const invoice = {
  id: 7,
  currency: 'KWD',
  date: '2026-01-05',
  amount: 5001,
  source: 'invoice',
  status: 'unpaid',
  details: {
    direction: 'income',
    due: '2026-02-01',
    party: '<script>unsafe</script>',
    items: [{ description: 'خدمة', price: 5001, quantity: 1 }],
  },
}
const settings = { currency: 'KWD', colour: '#7225dc', invoice_template: 'classic' }
const mocks = new Map([
  ['../../backend/workspace', {}],
  ['../../store', {}],
  ['./data', {}],
  ['../commerce/repository', { useProducts: () => [] }],
  ['../../demo/mode', { isDemoSessionActive: () => true }],
  ['../../backend/gosApi', { gosRequest: () => assert.fail('Unexpected network request') }],
  ['../../backend/gosTransport', {}],
  ['../../context/CurrencyContext', { useCurrency: () => ({ currency: 'EGP' }) }],
  ['../../utils/invoicePdf', {}],
  [
    '../../i18n/display',
    { translateText: (key) => arabic[key] || key, uiDirection: () => 'rtl', useUILanguage: () => 'ar' },
  ],
])

// Transpile local modules in memory. Keep Firebase and the live API out of render tests.
function load(name) {
  if (mocks.has(name)) return mocks.get(name)
  if (!name.startsWith('.')) return require(name)
  const base = new URL(name, new URL('../src/pages/finance/', import.meta.url))
  const file = fs.existsSync(new URL(base.href + '.tsx')) ? base.href + '.tsx' : base.href + '.ts'
  const source = fs.readFileSync(new URL(file), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  const exports = {}
  mocks.set(name, exports)
  new Function('exports', 'require', outputText)(exports, load)
  return exports
}

const { sample } = load('./demo')

test('legacy module defaults never manufacture an explicit Finance grant', () => {
  const { normalizeMemberRecord } = load('../settings/localState')
  const allowed = (raw) => normalizeMemberRecord(raw).allowedModules.includes('finance')
  assert.equal(allowed({}), false)
  assert.equal(allowed({ allowedModules: ['*'] }), false)
  assert.equal(allowed({ allowedModules: [], permissions: ['finance'] }), false)
  assert.equal(allowed({ allowedModules: ['finance'], tabPermissions: { finance: false } }), false)
  assert.equal(allowed({ role: 'Viewer', tabPermissions: { finance: true } }), true)
  assert.equal(allowed({ permissions: ['finance'] }), true)
  assert.equal(allowed({ role: 'Admin' }), true)
  assert.equal(allowed({ isOwner: true }), true)
})
const { Workspace } = load('./api')
const fixture = (path) => ({ record: path ? (path.startsWith('entries/') ? invoice : sample(path)) : undefined })
mocks.set('./useRead', { useRead: fixture, useList: fixture })

function render(component, props, writable = false) {
  const value = { settings, currency: 'USD', writable, demo: true }
  return renderToStaticMarkup(createElement(Workspace.Provider, { value }, createElement(component, props)))
}

test('Arabic overview, reports and team render from isolated demo fixtures', () => {
  const { Dashboard } = load('./Dashboard')
  const overview = render(Dashboard, { reports: false })
  assert.match(overview, /USD/)
  assert.match(overview, /طلبات شراء بانتظار الدفع/)
  assert.match(overview, /الإيرادات مقابل المصروفات/)
  assert.match(render(Dashboard, { reports: true }), /USD/)
  assert.match(render(load('./Team').Team), /Nora/)
})

test('viewer has no transaction, email, payment or AI write controls', () => {
  const { Transactions, Detail } = load('./Transactions')
  assert.doesNotMatch(render(Transactions), /إنشاء معاملة/)
  assert.match(render(Transactions, {}, true), /إنشاء معاملة/)
  const detail = render(Detail, { id: 7 })
  assert.match(detail, /5\.001 KWD/)
  assert.match(detail, /&lt;script&gt;/)
  assert.doesNotMatch(detail, /<script>|تسجيل دفعة|معاينة الرسالة/)
  assert.match(render(Detail, { id: 7 }, true), /تسجيل دفعة/)
  const { Accountant } = load('./Accountant')
  assert.doesNotMatch(render(Accountant), /textarea/)
  assert.match(render(Accountant, {}, true), /textarea/)
})

test('demo dashboard reconciles to paginated entries and cash excludes unpaid invoices', () => {
  for (const currency of ['USD', 'EGP', 'KWD']) {
    const report = sample('overview?currency=' + currency)
    const { from, to, cards, reports } = report
    const items = []
    let page = 1
    for (;;) {
      const batch = sample('transactions?currency=' + currency + '&from=' + from + '&to=' + to + '&page=' + page)
      items.push(...batch.items)
      if (page++ >= batch.last_page) break
    }
    const sum = (...sources) =>
      items.filter((r) => sources.includes(r.source) && r.status !== 'upcoming').reduce((n, r) => n + r.amount, 0)
    assert.equal(sum('sale', 'income', 'invoice'), cards.revenue)
    assert.equal(sum('sale', 'income', 'payment'), cards.collected)
    assert.equal(sum('expense'), cards.expenses)
    assert.equal(cards.profit, cards.revenue - cards.expenses)
    assert.equal(reports.monthly_summary[from.slice(0, 7)].profit, cards.profit)
    assert.equal(sample('entries/' + items[0].id).currency, currency)
    assert.ok(cards.revenue > cards.collected)
    assert.ok(
      Object.keys(sample('reports?period=custom&from=2000-01-01&to=' + to).reports.monthly_summary).length >= 6
    )
  }
})

test('PDF content separates invoice columns and payslip earnings, deductions and net', () => {
  const { documentContent } = load('./pdf')
  const bill = documentContent(invoice, { ...settings, company: { name: 'Atlas' }, footer: 'Thanks' })
  assert.equal(bill.company[0], 'Atlas')
  assert.equal(bill.footer, 'Thanks')
  assert.equal(bill.tables[0].headers.length, 4)
  assert.equal(bill.tables[0].rows[0][0], 'خدمة')
  assert.match(bill.tables[0].rows[0][3], /5\.001 KWD/)
  const slip = documentContent(sample('transactions?type=payroll').items[0], settings)
  assert.match(slip.title, /\u2066\d{4}-\d{2}\u2069/)
  assert.ok(render(load('./Documents').Preview, { content: slip }).includes(slip.title))
  assert.equal(bill.dates[0], '\u20662026-01-05\u2069')
  assert.equal(bill.tables[0].rows[0][1], '\u20661\u2069')
  assert.equal(slip.tables.length, 2)
  assert.equal(slip.tables[1].rows.length, 2)
  assert.equal(slip.totals.length, 1)
})
test('growth colours reflect costs and neutral changes', () => {
  const { growthTone } = load('./series')
  for (const key of ['expenses', 'payroll', 'outstanding', 'upcoming', 'pending_commissions', 'pending_sales']) {
    assert.equal(growthTone(key, 1), 'fn-out')
    assert.equal(growthTone(key, -1), 'fn-in')
    assert.equal(growthTone(key, 0), 'fn-neutral')
  }
  assert.equal(growthTone('profit', 1), 'fn-in')
  assert.equal(growthTone('revenue', -1), 'fn-out')
})
test('Finance sales and filter labels use reviewed translations', () => {
  assert.equal(load('./api').label('sales'), 'المبيعات')
  assert.match(render(load('./Team').Team), /المبيعات/)
  assert.match(render(load('./Transactions').Transactions), /المزيد من الفلاتر/)
  for (const lang of ['ar', 'de', 'nl']) {
    const catalog = JSON.parse(
      fs.readFileSync(new URL('../src/i18n/locales/display-' + lang + '.json', import.meta.url))
    )
    for (const key of [
      "Open entry",
      "Payment amount required",
      "Payment exceeds the remaining amount",
      "Payment date precedes the invoice date",
      "Discount must be less than the subtotal",
      "Commission shares exceed 100%",
      "Payroll already exists for this employee and month",
      "Net salary cannot be negative",
      "An invoice already exists for this sale",
      "Sale amount and currency must match the invoice",
      "Date cannot be in the future",
      "Cannot reach the Upklick API. Check your connection and try again.",
      "The request timed out. Please try again.",
      "Invalid category",
      "Use a schedule for future payments",
      "Refund exceeds collection or predates payment",
      "Only payments without refunds can be reversed",
      "Sync in progress",
      "Recipient needs Finance access",
      "Already recorded",
      "Unsupported currency",
      "Invoice changed. Preview again.",
      "Invoice email failed. Check delivery before creating a new preview.",
      "Data changed. Request a new draft.",
      "Platform email is not configured",
      "Invoice unavailable for sending",
      "Salary profile required",
      "Unknown product",
      "Unknown member",
      "Finance access denied",
      "Finance record not found",
      "Operation conflicts with the current record state",
      "Invalid finance values or dates",
      "Finance request failed"
    ]) assert.ok(catalog[key] && catalog[key] !== key, key)
    for (const file of fs.readdirSync('src/pages/finance').filter((f) => /\.tsx?$/.test(f))) {
      const source = fs.readFileSync('src/pages/finance/' + file, 'utf8')
      assert.notEqual(source.charCodeAt(0), 0xfeff)
      for (const [, kind, text] of source.matchAll(/\b(t|label)\(['"]([^'"]+)['"]\)/g)) {
        const key =
          kind === 't'
            ? text
            : text === 'sales'
              ? 'Finance sales'
              : text[0].toUpperCase() + text.slice(1).replaceAll('_', ' ')
        assert.ok(catalog[key], lang + ' ' + file + ' ' + key)
      }
    }
  }
})
test('PDF renderer repeats headers in both directions, keeps letterhead and warns on failed logos', async () => {
  const { pdf, documentContent } = load('./pdf')
  const api = load('./api')
  const encoder = load('../../utils/invoicePdf')
  const display = load('../../i18n/display')
  const original = { save: api.save, dir: display.uiDirection }
  let warnings = 0,
    saves = 0,
    draws = 0
  const pages = []
  globalThis.document = {
    fonts: { ready: Promise.resolve() },
    documentElement: { lang: 'en' },
    createElement() {
      const ctx = {
        texts: [],
        rects: [],
        drawImage() {
          draws++
        },
        measureText: (s) => ({ width: s.length * 10 }),
        fillRect(...args) {
          this.rects.push(args)
        },
        fillText(s, x) {
          this.texts.push([s, x])
        },
      }
      pages.push(ctx)
      return { getContext: () => ctx }
    },
  }
  globalThis.window = { alert: () => warnings++ }
  globalThis.createImageBitmap = async () => ({ close() {} })
  globalThis.Image = class {
    async decode() {
      throw Error('broken logo')
    }
  }
  encoder.encodePdf = (canvases) => canvases.length
  api.save = (count) => {
    assert.equal(count, pages.length)
    saves++
  }
  try {
    for (const dir of ['rtl', 'ltr']) {
      display.uiDirection = () => dir
      const styles = new Set()
      for (const template of ['classic', 'minimal', 'modern']) {
        for (const row of [invoice, sample('transactions?type=payroll').items[0]]) {
          pages.length = 0
          const bill = documentContent(row, {
            ...settings,
            logo: 'https://invalid.example/test',
            invoice_template: template,
            payslip_template: template,
          })
          const table = bill.tables[0]
          table.rows = Array.from({ length: 61 }, () => table.rows[0])
          const before = draws
          await pdf(bill, 'test', undefined, {})
          assert.ok(pages.length >= 3)
          assert.equal(draws - before, pages.length)
          assert.equal(pages[0].direction, dir)
          assert.equal(pages[0].texts[0][1], dir === 'rtl' ? 1540 : 114)
          assert.ok(pages.slice(0, 3).every((page) => page.texts.some(([text]) => text === table.headers[0])))
          styles.add(JSON.stringify(pages[0].rects.slice(0, 2)))
        }
      }
      assert.equal(styles.size, 3)
    }
    assert.equal(saves, 12)
    assert.equal(warnings, 12)
  } finally {
    api.save = original.save
    display.uiDirection = original.dir
    delete encoder.encodePdf
    for (const key of ['document', 'window', 'createImageBitmap', 'Image']) delete globalThis[key]
  }
})

// Inspect JSX event handlers without loading Firebase or a browser runtime.
function componentTree(name, component, context, openDrawer = false) {
  const source = fs.readFileSync('src/pages/finance/' + name + '.tsx', 'utf8')
  const { outputText } = ts.transpileModule(source + '\nexport { ' + component + ' as subject }', {
    fileName: name + '.tsx',
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  const react = {
    useState: context.state || ((initial) => [initial === false && openDrawer ? true : initial, context.change]),
    useEffect: context.effect || (() => {}),
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  new Function('exports', 'require', outputText)(exports, (id) => {
    if (id === './finance.css' || id === '../settings/useModuleAccess') return {}
    if (id === 'react-router-dom') return { useSearchParams: () => [context.params, context.navigate] }
    if (id === './useRead' && context.fixture) return context.fixture
    if (id === 'react') return react
    if (id === './api') return { ...load('./api'), useFinance: () => context }
    if (id === './pdf') return { pdf: context.export }
    return load(id)
  })
  const nodes = []
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node?.props) return
    nodes.push(node)
    visit(node.props.children)
  }
  visit(exports.subject(context))
  return nodes
}
test('click, Enter and Space open the same transaction, other keys do nothing', () => {
  const ids = []
  const nodes = componentTree('Transactions', 'Transactions', { currency: 'USD', open: (id) => ids.push(id) })
  const { props } = nodes.find((el) => el.type === 'tr' && el.props.tabIndex === 0)
  props.onClick()
  let prevented = 0
  for (const key of ['Enter', ' ', 'Tab']) props.onKeyDown({ key, preventDefault: () => prevented++ })
  assert.equal(prevented, 2)
  assert.deepEqual(ids, Array(3).fill(sample('transactions?currency=USD').items[0].id))
})
test('drawer wraps forward and reverse focus and closes on Escape', () => {
  let active,
    visible = true
  const nodes = componentTree(
    'Accountant',
    'Accountant',
    { demo: true, change: (value) => (visible = value) },
    true
  )
  const { props } = nodes.find((el) => el.type === 'aside')
  const first = { focus: () => (active = first) },
    last = { focus: () => (active = last) }
  const send = (key, target, shiftKey) =>
    props.onKeyDown({
      key,
      target,
      shiftKey,
      currentTarget: { querySelectorAll: () => [first, last] },
      preventDefault() {},
    })
  send('Tab', first, true)
  assert.equal(active, last)
  send('Tab', last, false)
  assert.equal(active, first)
  send('Escape', first, false)
  assert.equal(visible, false)
})
test('success expires after four seconds and the employee route returns to the team list', () => {
  let index = 0, selected, cleared, timer
  const stateValues = [settings, 'USD', 0, false, false, '', 'Saved']
  const nodes = componentTree('index', 'Center', {
    params: new URLSearchParams('tab=team&member=alex'),
    navigate: (next) => (selected = next),
    state: () => [stateValues[index++], (next) => (cleared = next)],
    effect: (effect, dependencies) => {
      if (dependencies[0] !== 'Saved') return
      const original = globalThis.setTimeout
      try {
        globalThis.setTimeout = (callback, delay) => (timer = { callback, delay })
        effect()
      } finally {
        globalThis.setTimeout = original
      }
    },
  })
  assert.equal(timer.delay, 4000)
  timer.callback()
  assert.equal(cleared, '')
  const team = nodes.find((node) => node.type === load('./Team').Team)
  assert.equal(team.props.uid, 'alex')
  team.props.select('sara')
  assert.deepEqual(selected, { tab: 'team', member: 'sara' })
  nodes.find((node) => node.props['aria-current'] === 'page').props.onClick()
  assert.deepEqual(selected, { tab: 'team' })
})

test('Finance opens in the site currency, follows it and offers recorded currencies', () => {
  const changes = []
  const context = (currency, currencies) => {
    const values = [{ ...settings, currencies }, currency, 0, false, false, '', '']
    let index = 0
    return {
      params: new URLSearchParams(),
      navigate() {},
      state: (initial) => {
        if (index === 1) assert.equal(initial, 'EGP')
        return [values[index++], (next) => changes.push(next)]
      },
      effect: (effect, dependencies) => dependencies?.length === 1 && dependencies[0] === 'EGP' && effect(),
    }
  }
  const offers = (nodes) => nodes.filter((node) => node.type === 'button' && node.props.children === 'USD')
  const [offer] = offers(componentTree('index', 'Center', context('EGP', ['USD'])))
  assert.deepEqual(changes, ['EGP'])
  offer.props.onClick()
  assert.equal(changes[1], 'USD')
  assert.equal(offers(componentTree('index', 'Center', context('EGP', ['EGP', 'USD']))).length, 0)
})

test('other currencies convert for display only and keep their own precision', () => {
  const { convert } = load('./money')
  const rates = { USD: 1, EGP: 50, KWD: 0.25 }
  assert.equal(convert(10001, 'USD', 'EGP', rates), 500050)
  assert.equal(convert(1000, 'KWD', 'EGP', rates), 20000)
  assert.equal(convert(500, 'EGP', 'EGP', {}), 500)
  assert.equal(convert(500, 'SDG', 'EGP', rates), null)
})

test('approved proposals open the created entry without exposing raw data', () => {
  for (const result of [{ id: 8 }, { items: [{ id: 8 }] }]) {
    let opened
    const nodes = componentTree('Accountant', 'Proposal', {
      proposal: { status: 'approved', details: { result, payload: {}, preview: { secret: true } } },
      close() {}, open: (id) => (opened = id),
    })
    assert.deepEqual(nodes.map((node) => node.type), ['section', 'button'])
    nodes[1].props.onClick()
    assert.equal(opened, 8)
  }
})

test('only explicitly eligible members appear in the in-app recipient picker', () => {
  const members = [true, false, undefined].map((finance_access, uid) => ({ finance_access, uid: String(uid) }))
  const nodes = componentTree('Reports', 'Schedules', {
    writable: true, fixture: { useRead: () => ({ record: { members } }), useList: () => ({}) },
  })
  const picker = nodes.find((node) => node.props.name === 'recipients')
  assert.deepEqual(picker.props.children.map((node) => node.props.value), ['0'])
})

test('neutral amounts and generated descriptions preserve user input', () => {
  const { Signed } = load('./shared')
  const { description } = load('./api')
  for (const status of ['refunded', 'cancelled', 'void', 'pending']) {
    assert.doesNotMatch(render(Signed, { row: { ...invoice, source: 'sale', status } }), /fn-in|fn-out|\+/)
  }
  assert.equal(description({ description: 'payroll #23', origin: 23 }), 'الرواتب #23')
  assert.equal(description({ description: 'payroll #23' }), 'payroll #23')
})

test('Arabic employee back and transaction confirmation use RTL conventions', () => {
  let selected, title
  const uid = sample('team').members[0].uid
  const profile = componentTree('Team', 'Team', { uid, select: (id) => (selected = id) })
  const back = profile.find((node) => node.type === 'button')
  assert.equal(back.props.children[0], '→')
  back.props.onClick()
  assert.equal(selected, '')
  const actions = componentTree('Transactions', 'Actions', {
    row: invoice, run: (work) => work(), confirm: (text) => { title = text; return false },
  })
  actions.find((node) => node.props.children === arabic['Cancel invoice']).props.onClick()
  assert.match(title, /؟\n/)
})

test('wide reports export aligned tables with totals and a shared identifier', () => {
  let result
  const report = sample('reports?currency=USD')
  report.metrics.revenue_growth = '-14.90'
  report.reports.income.forEach((row) => Object.assign(row, { expenses: 0, recurring_expenses: 0, cash_in: 10, revenue: 10, profit: 10, net_cash_flow: 10, recurring_revenue: 10 }))
  const nodes = componentTree('Reports', 'Reports', {
    currency: 'USD',
    report,
    filter: 'income',
    demo: true,
    run: (fn) => fn(),
    export: (data) => (result = data),
  })
  nodes.find((el) => el.type === 'button' && el.props.children === (arabic.PDF || 'PDF')).props.onClick()
  assert.ok(result.tables[0].rows.some(([, value]) => value === '\u2066-14.90%\u2069'))
  const hidden = ['id', 'expenses', 'recurring_expenses'].map(load('./api').label)
  assert.ok(result.tables.slice(1).every((table) => table.headers.every((key) => !hidden.includes(key))))
  assert.ok(result.tables.length >= 3)
  for (const table of result.tables.slice(1)) {
    assert.equal(table.headers[0], result.tables[1].headers[0])
    assert.equal(table.rows.length, report.reports.income.length + 1)
    assert.ok(table.rows.every((row) => row.length === table.headers.length))
  }
})

test('overview shows short figures with exact titles, grouped alerts and advice from its own numbers', () => {
  const { compact } = load('./money')
  assert.match(compact(84200000, 'USD'), /842/)
  assert.match(compact(96824, 'USD'), /968\.24/)
  assert.match(compact(-22676, 'USD'), /226\.76/)
  assert.equal(compact(null, 'USD'), '—')
  assert.deepEqual(load('./series').lastMonths('2026-02-28'), [
    '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02',
  ])
  const { advice, Dashboard } = load('./Dashboard')
  const report = { groups: { expenses: { software: 2500, marketing: 7500 } }, cards: { expenses: 10000, outstanding: 0, profit: -1 } }
  const tips = advice(report, 'USD')
  assert.equal(tips.length, 2)
  assert.match(tips[0], /التسويق.*75%/)
  assert.doesNotMatch(tips.join(), /\{\w+\}/)
  assert.deepEqual(advice({ groups: { expenses: {} }, cards: { expenses: 0, outstanding: 0, profit: 0 } }, 'USD'), [])
  const html = render(Dashboard, { reports: false })
  assert.match(html, /توصية المحاسب الذكي/)
  assert.match(html, /title="\u2066[\d,.]+ USD\u2069"/)
  assert.match(html, /\(2\)/)
})
