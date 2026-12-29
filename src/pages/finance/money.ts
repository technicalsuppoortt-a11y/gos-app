export const currencies =
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VED VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG'.split(
    ' '
  )
export function scale(code: string) {
  if ('JPY KRW VND CLP BIF DJF GNF ISK KMF PYG RWF UGX VUV XAF XOF XPF'.split(' ').includes(code)) return 0
  return 'BHD IQD JOD KWD LYD OMR TND'.split(' ').includes(code) ? 3 : 2
}

// Reject excess precision instead of silently changing a payment.
export function minor(input: string, code: string) {
  const places = scale(code)
  const [whole, fraction = ''] = input.split('.')
  if (!/^-?\d+(\.\d+)?$/.test(input) || fraction.length > places) throw Error('Invalid amount')
  const amount = Number(whole + fraction.padEnd(places, '0'))
  if (!Number.isSafeInteger(amount)) throw Error('Invalid amount')
  return amount
}

export function decimal(amount: number, code: string) {
  const places = scale(code)
  const digits = String(Math.abs(amount)).padStart(places + 1, '0')
  return (amount < 0 ? '-' : '') + (places ? digits.slice(0, -places) + '.' + digits.slice(-places) : digits)
}

export const isolate = (value: string | number) => '\u2066' + value + '\u2069'

export function money(amount: number | null, code: string) {
  if (amount == null) return '—'
  const locale = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en'
  const places = scale(code)
  const format = new Intl.NumberFormat(locale, { minimumFractionDigits: places, maximumFractionDigits: places })
  // Intl accepts exact decimal strings, even near the safe integer limit.
  return '\u2066' + format.format(decimal(amount, code) as unknown as number) + ' ' + code + '\u2069'
}

const locale = () => (typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en')

export function symbol(code: string) {
  const parts = new Intl.NumberFormat(locale(), { style: 'currency', currency: code }).formatToParts(0)
  const text = parts.find((part) => part.type === 'currency')!.value.replace(/\u200f|\.\u200f?$/g, '')
  // Keep mixed symbols such as US$ in order inside right-to-left text.
  return '\u2068' + text + '\u2069'
}

// Short form for dashboard figures. The exact amount belongs in a title next to it.
export function compact(amount: number | null, code: string, sign = '') {
  if (amount == null) return '—'
  const value = Number(decimal(amount, code))
  const large = Math.abs(value) >= 10000
  const text = new Intl.NumberFormat(locale(), {
    notation: large ? 'compact' : 'standard',
    maximumFractionDigits: large && Math.abs(value) < 1e6 ? 0 : 2,
    numberingSystem: 'latn',
  }).format(value)
  return (sign && '\u200e' + sign) + text
}

// Rates are units per US dollar, as in the site currency list. Display only.
export function convert(amount: number, from: string, to: string, rates: Readonly<Record<string, number>>) {
  if (from === to) return amount
  if (!(rates[from] > 0 && rates[to] > 0)) return null
  return Math.round((((amount / 10 ** scale(from)) * rates[to]) / rates[from]) * 10 ** scale(to))
}

export function totals(lines: { quantity: number; price: number }[], discount: number, taxBps: number) {
  const subtotal = lines.reduce((sum, line) => sum + BigInt(line.quantity) * BigInt(line.price), 0n)
  const base = subtotal - BigInt(discount)
  const tax = (base * BigInt(taxBps) + 5000n) / 10000n
  if (base < 0n || (discount > 0 && base === 0n)) throw Error('Discount must be less than the subtotal')
  if (base + tax > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Invalid amount')
  return { subtotal: Number(subtotal), tax: Number(tax), amount: Number(base + tax) }
}
