import type { AnalyticsRow } from '../../backend/analytics';

export interface GeoLocation {
  key: string;
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
}

interface HubSpec {
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
  aliases: string[];
  dialPrefixes?: string[];
  currencies?: string[];
  tlds?: string[];
}

const GEO_HUBS: readonly HubSpec[] = [
  {
    countryCode: 'EG',
    city: 'Cairo',
    lat: 30.0444,
    lng: 31.2357,
    aliases: ['egypt', 'cairo', 'giza', 'new cairo', 'maadi', 'nasr city', 'heliopolis', 'مصر', 'القاهرة', 'الجيزة'],
    dialPrefixes: ['20'],
    currencies: ['EGP'],
    tlds: ['eg'],
  },
  {
    countryCode: 'EG',
    city: 'Alexandria',
    lat: 31.2001,
    lng: 29.9187,
    aliases: ['alexandria', 'الإسكندرية', 'الاسكندرية'],
  },
  {
    countryCode: 'SA',
    city: 'Riyadh',
    lat: 24.7136,
    lng: 46.6753,
    aliases: ['saudi arabia', 'saudi', 'ksa', 'riyadh', 'السعودية', 'الرياض'],
    dialPrefixes: ['966'],
    currencies: ['SAR'],
    tlds: ['sa'],
  },
  {
    countryCode: 'SA',
    city: 'Jeddah',
    lat: 21.4858,
    lng: 39.1925,
    aliases: ['jeddah', 'جدة'],
  },
  {
    countryCode: 'AE',
    city: 'Dubai',
    lat: 25.2048,
    lng: 55.2708,
    aliases: ['united arab emirates', 'uae', 'emirates', 'dubai', 'sharjah', 'الإمارات', 'الامارات', 'دبي'],
    dialPrefixes: ['971'],
    currencies: ['AED'],
    tlds: ['ae'],
  },
  {
    countryCode: 'AE',
    city: 'Abu Dhabi',
    lat: 24.4539,
    lng: 54.3773,
    aliases: ['abu dhabi', 'أبوظبي', 'ابوظبي'],
  },
  {
    countryCode: 'KW',
    city: 'Kuwait City',
    lat: 29.3759,
    lng: 47.9774,
    aliases: ['kuwait', 'الكويت'],
    dialPrefixes: ['965'],
    currencies: ['KWD'],
    tlds: ['kw'],
  },
  {
    countryCode: 'QA',
    city: 'Doha',
    lat: 25.2854,
    lng: 51.531,
    aliases: ['qatar', 'doha', 'قطر', 'الدوحة'],
    dialPrefixes: ['974'],
    currencies: ['QAR'],
    tlds: ['qa'],
  },
  {
    countryCode: 'BH',
    city: 'Manama',
    lat: 26.2285,
    lng: 50.586,
    aliases: ['bahrain', 'manama', 'البحرين', 'المنامة'],
    dialPrefixes: ['973'],
    currencies: ['BHD'],
    tlds: ['bh'],
  },
  {
    countryCode: 'OM',
    city: 'Muscat',
    lat: 23.588,
    lng: 58.3829,
    aliases: ['oman', 'muscat', 'عمان', 'عُمان', 'مسقط'],
    dialPrefixes: ['968'],
    currencies: ['OMR'],
    tlds: ['om'],
  },
  {
    countryCode: 'JO',
    city: 'Amman',
    lat: 31.9454,
    lng: 35.9284,
    aliases: ['jordan', 'amman', 'الأردن', 'الاردن', 'عمان'],
    dialPrefixes: ['962'],
    currencies: ['JOD'],
    tlds: ['jo'],
  },
  {
    countryCode: 'LB',
    city: 'Beirut',
    lat: 33.8938,
    lng: 35.5018,
    aliases: ['lebanon', 'beirut', 'لبنان', 'بيروت'],
    dialPrefixes: ['961'],
    currencies: ['LBP'],
    tlds: ['lb'],
  },
  {
    countryCode: 'MA',
    city: 'Casablanca',
    lat: 33.5731,
    lng: -7.5898,
    aliases: ['morocco', 'casablanca', 'rabat', 'marrakech', 'المغرب', 'الدار البيضاء'],
    dialPrefixes: ['212'],
    currencies: ['MAD'],
    tlds: ['ma'],
  },
  {
    countryCode: 'TN',
    city: 'Tunis',
    lat: 36.8065,
    lng: 10.1815,
    aliases: ['tunisia', 'tunis', 'تونس'],
    dialPrefixes: ['216'],
    currencies: ['TND'],
    tlds: ['tn'],
  },
  {
    countryCode: 'DZ',
    city: 'Algiers',
    lat: 36.7538,
    lng: 3.0588,
    aliases: ['algeria', 'algiers', 'الجزائر'],
    dialPrefixes: ['213'],
    currencies: ['DZD'],
    tlds: ['dz'],
  },
  {
    countryCode: 'IQ',
    city: 'Baghdad',
    lat: 33.3152,
    lng: 44.3661,
    aliases: ['iraq', 'baghdad', 'erbil', 'العراق', 'بغداد'],
    dialPrefixes: ['964'],
    currencies: ['IQD'],
    tlds: ['iq'],
  },
  {
    countryCode: 'NL',
    city: 'Amsterdam',
    lat: 52.3676,
    lng: 4.9041,
    aliases: ['netherlands', 'nederland', 'holland', 'amsterdam', 'utrecht', 'den haag', 'the hague', 'eindhoven', 'هولندا', 'أمستردام'],
    dialPrefixes: ['31'],
    tlds: ['nl'],
  },
  {
    countryCode: 'NL',
    city: 'Rotterdam',
    lat: 51.9244,
    lng: 4.4777,
    aliases: ['rotterdam'],
  },
  {
    countryCode: 'BE',
    city: 'Brussels',
    lat: 50.8503,
    lng: 4.3517,
    aliases: ['belgium', 'belgie', 'belgië', 'brussels', 'brussel', 'antwerp', 'antwerpen', 'بلجيكا'],
    dialPrefixes: ['32'],
    tlds: ['be'],
  },
  {
    countryCode: 'DE',
    city: 'Berlin',
    lat: 52.52,
    lng: 13.405,
    aliases: ['germany', 'deutschland', 'berlin', 'hamburg', 'frankfurt', 'cologne', 'köln', 'ألمانيا', 'المانيا', 'برلين'],
    dialPrefixes: ['49'],
    tlds: ['de'],
  },
  {
    countryCode: 'DE',
    city: 'Munich',
    lat: 48.1351,
    lng: 11.582,
    aliases: ['munich', 'münchen', 'munchen'],
  },
  {
    countryCode: 'AT',
    city: 'Vienna',
    lat: 48.2082,
    lng: 16.3738,
    aliases: ['austria', 'österreich', 'osterreich', 'vienna', 'wien', 'النمسا'],
    dialPrefixes: ['43'],
    tlds: ['at'],
  },
  {
    countryCode: 'CH',
    city: 'Zurich',
    lat: 47.3769,
    lng: 8.5417,
    aliases: ['switzerland', 'schweiz', 'suisse', 'zurich', 'zürich', 'geneva', 'سويسرا'],
    dialPrefixes: ['41'],
    currencies: ['CHF'],
    tlds: ['ch'],
  },
  {
    countryCode: 'GB',
    city: 'London',
    lat: 51.5074,
    lng: -0.1278,
    aliases: ['united kingdom', 'uk', 'great britain', 'england', 'london', 'manchester', 'بريطانيا', 'لندن'],
    dialPrefixes: ['44'],
    currencies: ['GBP'],
    tlds: ['uk'],
  },
  {
    countryCode: 'IE',
    city: 'Dublin',
    lat: 53.3498,
    lng: -6.2603,
    aliases: ['ireland', 'dublin', 'أيرلندا'],
    dialPrefixes: ['353'],
    tlds: ['ie'],
  },
  {
    countryCode: 'FR',
    city: 'Paris',
    lat: 48.8566,
    lng: 2.3522,
    aliases: ['france', 'paris', 'lyon', 'marseille', 'فرنسا', 'باريس'],
    dialPrefixes: ['33'],
    tlds: ['fr'],
  },
  {
    countryCode: 'ES',
    city: 'Madrid',
    lat: 40.4168,
    lng: -3.7038,
    aliases: ['spain', 'españa', 'espana', 'madrid', 'barcelona', 'إسبانيا'],
    dialPrefixes: ['34'],
    tlds: ['es'],
  },
  {
    countryCode: 'IT',
    city: 'Rome',
    lat: 41.9028,
    lng: 12.4964,
    aliases: ['italy', 'italia', 'rome', 'roma', 'milan', 'milano', 'إيطاليا'],
    dialPrefixes: ['39'],
    tlds: ['it'],
  },
  {
    countryCode: 'TR',
    city: 'Istanbul',
    lat: 41.0082,
    lng: 28.9784,
    aliases: ['turkey', 'türkiye', 'turkiye', 'istanbul', 'ankara', 'تركيا', 'إسطنبول'],
    dialPrefixes: ['90'],
    currencies: ['TRY'],
    tlds: ['tr'],
  },
  {
    countryCode: 'US',
    city: 'New York',
    lat: 40.7128,
    lng: -74.006,
    aliases: ['united states', 'usa', 'u.s.', 'new york', 'nyc', 'boston', 'chicago', 'miami', 'atlanta', 'austin', 'dallas', 'أمريكا', 'نيويورك'],
    dialPrefixes: ['1'],
    tlds: ['us'],
  },
  {
    countryCode: 'US',
    city: 'Los Angeles',
    lat: 34.0522,
    lng: -118.2437,
    aliases: ['los angeles', 'san francisco', 'california', 'seattle', 'portland'],
  },
  {
    countryCode: 'CA',
    city: 'Toronto',
    lat: 43.6532,
    lng: -79.3832,
    aliases: ['canada', 'toronto', 'vancouver', 'montreal', 'كندا'],
    currencies: ['CAD'],
    tlds: ['ca'],
  },
  {
    countryCode: 'BR',
    city: 'São Paulo',
    lat: -23.5505,
    lng: -46.6333,
    aliases: ['brazil', 'brasil', 'sao paulo', 'são paulo', 'rio de janeiro', 'البرازيل'],
    dialPrefixes: ['55'],
    currencies: ['BRL'],
    tlds: ['br'],
  },
  {
    countryCode: 'MX',
    city: 'Mexico City',
    lat: 19.4326,
    lng: -99.1332,
    aliases: ['mexico', 'méxico', 'mexico city', 'المكسيك'],
    dialPrefixes: ['52'],
    currencies: ['MXN'],
    tlds: ['mx'],
  },
  {
    countryCode: 'AU',
    city: 'Sydney',
    lat: -33.8688,
    lng: 151.2093,
    aliases: ['australia', 'sydney', 'melbourne', 'brisbane', 'nsw', 'أستراليا', 'سيدني'],
    dialPrefixes: ['61'],
    currencies: ['AUD'],
    tlds: ['au'],
  },
  {
    countryCode: 'IN',
    city: 'Mumbai',
    lat: 19.076,
    lng: 72.8777,
    aliases: ['india', 'mumbai', 'delhi', 'bangalore', 'bengaluru', 'الهند'],
    dialPrefixes: ['91'],
    currencies: ['INR'],
    tlds: ['in'],
  },
  {
    countryCode: 'SG',
    city: 'Singapore',
    lat: 1.3521,
    lng: 103.8198,
    aliases: ['singapore', 'سنغافورة'],
    dialPrefixes: ['65'],
    currencies: ['SGD'],
    tlds: ['sg'],
  },
  {
    countryCode: 'JP',
    city: 'Tokyo',
    lat: 35.6762,
    lng: 139.6503,
    aliases: ['japan', 'tokyo', 'osaka', 'اليابان', 'طوكيو'],
    dialPrefixes: ['81'],
    currencies: ['JPY'],
    tlds: ['jp'],
  },
  {
    countryCode: 'ZA',
    city: 'Johannesburg',
    lat: -26.2041,
    lng: 28.0473,
    aliases: ['south africa', 'johannesburg', 'cape town', 'جنوب أفريقيا'],
    dialPrefixes: ['27'],
    currencies: ['ZAR'],
    tlds: ['za'],
  },
  {
    countryCode: 'NG',
    city: 'Lagos',
    lat: 6.5244,
    lng: 3.3792,
    aliases: ['nigeria', 'lagos', 'abuja', 'نيجيريا'],
    dialPrefixes: ['234'],
    currencies: ['NGN'],
    tlds: ['ng'],
  },
];

const BY_COUNTRY_CODE = new Map<string, HubSpec>();
const BY_CURRENCY = new Map<string, HubSpec>();
const BY_TLD = new Map<string, HubSpec>();
const SORTED_DIAL_PREFIXES: { prefix: string; hub: HubSpec }[] = [];

for (const hub of GEO_HUBS) {
  if (!BY_COUNTRY_CODE.has(hub.countryCode)) {
    BY_COUNTRY_CODE.set(hub.countryCode, hub);
  }
  for (const cur of hub.currencies ?? []) {
    if (!BY_CURRENCY.has(cur)) BY_CURRENCY.set(cur, hub);
  }
  for (const tld of hub.tlds ?? []) {
    if (!BY_TLD.has(tld)) BY_TLD.set(tld, hub);
  }
  for (const pfx of hub.dialPrefixes ?? []) {
    SORTED_DIAL_PREFIXES.push({ prefix: pfx, hub });
  }
}
SORTED_DIAL_PREFIXES.sort((a, b) => b.prefix.length - a.prefix.length);

function toGeo(hub: HubSpec): GeoLocation {
  return {
    key: `${hub.countryCode}:${hub.city}`,
    countryCode: hub.countryCode,
    city: hub.city,
    lat: hub.lat,
    lng: hub.lng,
  };
}

function matchTextToHub(raw: unknown): GeoLocation | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(online|remote|zoom|google meet|virtual|none|n\/a|-)$/i.test(trimmed)) return null;

  if (/^[A-Za-z]{2}$/.test(trimmed)) {
    const byIso = BY_COUNTRY_CODE.get(trimmed.toUpperCase());
    if (byIso) return toGeo(byIso);
  }

  const lower = trimmed.toLowerCase();
  for (const hub of GEO_HUBS) {
    for (const alias of hub.aliases) {
      if (lower === alias || lower.includes(alias)) {
        return toGeo(hub);
      }
    }
  }
  return null;
}

function matchPhoneToHub(rawPhone: unknown): GeoLocation | null {
  if (typeof rawPhone !== 'string' && typeof rawPhone !== 'number') return null;
  const str = String(rawPhone).trim();
  if (!str) return null;

  const cleaned = str.replace(/[\s().-]/g, '');
  // Local Egyptian mobile format (010, 011, 012, 015 + 8 digits)
  if (/^01[0125]\d{8}$/.test(cleaned)) {
    const eg = BY_COUNTRY_CODE.get('EG');
    if (eg) return toGeo(eg);
  }
  // Local Dutch mobile format (06 + 8 digits)
  if (/^06\d{8}$/.test(cleaned)) {
    const nl = BY_COUNTRY_CODE.get('NL');
    if (nl) return toGeo(nl);
  }

  let intlDigits = '';
  if (cleaned.startsWith('+')) intlDigits = cleaned.slice(1);
  else if (cleaned.startsWith('00')) intlDigits = cleaned.slice(2);
  else if (/^\d{11,15}$/.test(cleaned)) intlDigits = cleaned;

  if (intlDigits.length >= 8) {
    for (const { prefix, hub } of SORTED_DIAL_PREFIXES) {
      if (intlDigits.startsWith(prefix)) {
        return toGeo(hub);
      }
    }
  }
  return null;
}

function matchEmailTldToHub(rawEmail: unknown): GeoLocation | null {
  if (typeof rawEmail !== 'string' || !rawEmail.includes('@')) return null;
  const domain = rawEmail.split('@')[1]?.toLowerCase().trim() ?? '';
  const tld = domain.split('.').pop() ?? '';
  if (tld.length === 2 && BY_TLD.has(tld)) {
    return toGeo(BY_TLD.get(tld)!);
  }
  return null;
}

export interface CustomerGeoLookup {
  byEmail: Map<string, GeoLocation>;
  byPhoneTail: Map<string, GeoLocation>;
  byContactId: Map<string, GeoLocation>;
}

function phoneTail(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const digits = String(raw).replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-9) : '';
}

/**
 * Resolves real geographic coordinates from explicit location fields, custom checkout fields,
 * international phone calling codes, regional payment methods, or country-specific currencies/TLDs.
 * Returns `null` when a record carries no geographic signal (never fabricates fake cities).
 */
export function resolveDirectRecordGeo(row: AnalyticsRow): GeoLocation | null {
  // 1. Explicit country / city / address / location fields
  const addressObj =
    (typeof row.shippingAddress === 'object' && row.shippingAddress ? row.shippingAddress : null) ||
    (typeof row.billingAddress === 'object' && row.billingAddress ? row.billingAddress : null) ||
    (typeof row.address === 'object' && row.address ? row.address : null);

  const addrRec = (addressObj ?? {}) as Record<string, unknown>;
  const candidates = [
    row.city,
    row.customerCity,
    addrRec.city,
    row.location,
    row.region,
    row.state,
    addrRec.country,
    addrRec.countryCode,
    row.country,
    row.countryCode,
    row.customerCountry,
    typeof row.address === 'string' ? row.address : undefined,
  ];

  for (const candidate of candidates) {
    const matched = matchTextToHub(candidate);
    if (matched) return matched;
  }

  // 2. Custom checkout form fields (`fields: [{ label, value }]`)
  if (Array.isArray(row.fields)) {
    for (const f of row.fields) {
      if (!f || typeof f !== 'object') continue;
      const rec = f as Record<string, unknown>;
      const label = typeof rec.label === 'string' ? rec.label : '';
      if (/country|city|location|address|governorate|state|plaats|stad|land|stadt|المدينة|المحافظة|الدولة|العنوان/i.test(label)) {
        const matched = matchTextToHub(rec.value);
        if (matched) return matched;
      }
      if (/phone|whatsapp|mobile|تليفون|هاتف|جوال|موبايل|telefoon|telefon/i.test(label)) {
        const matched = matchPhoneToHub(rec.value);
        if (matched) return matched;
      }
    }
  }

  // 3. Customer / lead phone number dialing prefix
  const phoneCandidates = [row.customerPhone, row.phone, row.whatsapp, row.mobile];
  for (const ph of phoneCandidates) {
    const matched = matchPhoneToHub(ph);
    if (matched) return matched;
  }

  // 4. Country-specific payment methods (e.g. InstaPay, Vodafone Cash, Fawry, Paymob -> Egypt; iDEAL -> Netherlands)
  const method = String(row.method ?? row.paymentMethod ?? '').toLowerCase();
  if (/insta\s*pay|vodafone|fawry|paymob|meeza/.test(method)) {
    return toGeo(BY_COUNTRY_CODE.get('EG')!);
  }
  if (/\bideal\b/.test(method)) {
    return toGeo(BY_COUNTRY_CODE.get('NL')!);
  }
  if (/mada|stc\s*pay/.test(method)) {
    return toGeo(BY_COUNTRY_CODE.get('SA')!);
  }

  // 5. Country-specific original transaction currency (strictly single-country currencies, excluding multi-national USD/EUR)
  const totals = (typeof row.totals === 'object' && row.totals ? row.totals : {}) as Record<string, unknown>;
  const rawCurrency = String(row.currency ?? totals.currency ?? '').trim().toUpperCase();
  if (rawCurrency && rawCurrency !== 'USD' && rawCurrency !== 'EUR' && BY_CURRENCY.has(rawCurrency)) {
    return toGeo(BY_CURRENCY.get(rawCurrency)!);
  }

  // 6. Country-code email TLD (.eg, .sa, .ae, .nl, .de, .uk, etc.)
  const emailCandidates = [row.customerEmail, row.customer_email, row.email];
  for (const em of emailCandidates) {
    const matched = matchEmailTldToHub(em);
    if (matched) return matched;
  }

  return null;
}

export function buildCustomerGeoLookup(
  leads: AnalyticsRow[],
  contacts: AnalyticsRow[],
  products: AnalyticsRow[]
): CustomerGeoLookup {
  const byEmail = new Map<string, GeoLocation>();
  const byPhoneTail = new Map<string, GeoLocation>();
  const byContactId = new Map<string, GeoLocation>();

  for (const person of [...contacts, ...leads]) {
    const geo = resolveDirectRecordGeo(person);
    if (!geo) continue;
    if (person.id) byContactId.set(person.id, geo);
    const email = String(person.email ?? person.customerEmail ?? '').trim().toLowerCase();
    if (email) byEmail.set(email, geo);
    const tail = phoneTail(person.phone ?? person.customerPhone);
    if (tail) byPhoneTail.set(tail, geo);
  }

  // Also index product service locations when explicitly configured
  for (const prod of products) {
    const config = (typeof prod.config === 'object' && prod.config ? prod.config : {}) as Record<string, unknown>;
    const exp = (typeof config.experience === 'object' && config.experience ? config.experience : {}) as Record<string, unknown>;
    const geo = matchTextToHub(exp.location);
    if (geo && prod.id) {
      byContactId.set(`product:${prod.id}`, geo);
    }
  }

  return { byEmail, byPhoneTail, byContactId };
}

export function resolveRecordGeo(row: AnalyticsRow, lookup: CustomerGeoLookup): GeoLocation | null {
  const direct = resolveDirectRecordGeo(row);
  if (direct) return direct;

  const contactId = String(row.contactId ?? row.leadId ?? '').trim();
  if (contactId && lookup.byContactId.has(contactId)) {
    return lookup.byContactId.get(contactId)!;
  }

  const email = String(row.customerEmail ?? row.customer_email ?? row.email ?? '').trim().toLowerCase();
  if (email && lookup.byEmail.has(email)) {
    return lookup.byEmail.get(email)!;
  }

  const tail = phoneTail(row.customerPhone ?? row.phone);
  if (tail && lookup.byPhoneTail.has(tail)) {
    return lookup.byPhoneTail.get(tail)!;
  }

  const prodId = String(row.productId ?? row.product_id ?? '').trim();
  if (prodId && lookup.byContactId.has(`product:${prodId}`)) {
    return lookup.byContactId.get(`product:${prodId}`)!;
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* World Landmass Polygons & Cached Spherical Dot-Matrix for 3D Globe         */
/* -------------------------------------------------------------------------- */

type LatLng = readonly [lat: number, lng: number];

// Simplified continent coastline polygons [lat, lng] for dot-matrix & silhouette rendering
export const WORLD_CONTINENT_POLYGONS: readonly (readonly LatLng[])[] = [
  // North & Central America
  [
    [70, -162], [71, -152], [69, -136], [68, -124], [64, -110], [60, -95], [62, -78], [58, -64],
    [52, -56], [45, -61], [42, -70], [36, -76], [30, -81], [25, -80], [29, -89], [27, -97],
    [21, -97], [19, -90], [21, -87], [15, -84], [9, -79], [8, -83], [14, -92], [18, -103],
    [24, -108], [31, -114], [34, -120], [42, -124], [49, -125], [56, -133], [60, -148], [61, -165],
  ],
  // Greenland
  [
    [60, -44], [66, -36], [73, -21], [81, -16], [83, -36], [79, -65], [75, -60], [68, -53],
  ],
  // South America
  [
    [11, -74], [10, -62], [5, -52], [0, -49], [-6, -35], [-14, -39], [-23, -42], [-33, -52],
    [-41, -63], [-52, -69], [-55, -67], [-50, -75], [-39, -73], [-24, -70], [-18, -71],
    [-12, -77], [-5, -81], [2, -79], [8, -77],
  ],
  // UK & Ireland
  [
    [50, -5], [51, 1], [54, 0], [58, -3], [57, -6], [53, -5],
  ],
  // Continental Europe & Scandinavia
  [
    [36, -9], [43, -9], [44, -1], [48, -4], [51, 2], [54, 8], [58, 8], [63, 6], [70, 19],
    [71, 28], [66, 30], [60, 29], [55, 21], [54, 14], [48, 18], [45, 29], [41, 29], [38, 24],
    [37, 21], [40, 19], [45, 13], [41, 16], [38, 15], [43, 10], [43, 4], [37, -2],
  ],
  // Africa
  [
    [36, -6], [37, 10], [32, 15], [32, 25], [31, 32], [22, 37], [12, 44], [12, 51], [4, 48],
    [-4, 40], [-14, 40], [-25, 33], [-34, 26], [-35, 19], [-28, 16], [-17, 12], [-6, 12],
    [4, 9], [5, 1], [4, -8], [11, -16], [16, -17], [24, -16], [31, -10],
  ],
  // Madagascar
  [
    [-13, 49], [-18, 49], [-25, 47], [-25, 44], [-17, 44],
  ],
  // Middle East, Asia, India & Far East
  [
    [31, 34], [37, 36], [41, 29], [42, 41], [47, 40], [55, 38], [67, 46], [70, 68], [74, 88],
    [73, 114], [70, 142], [66, 172], [60, 164], [53, 158], [54, 140], [44, 136], [38, 129],
    [35, 126], [39, 121], [34, 121], [29, 122], [22, 114], [19, 106], [12, 109], [9, 105],
    [13, 101], [3, 102], [8, 98], [16, 97], [22, 91], [19, 85], [12, 80], [8, 77], [17, 73],
    [23, 69], [25, 62], [27, 56], [24, 55], [22, 59], [16, 53], [13, 45], [20, 40], [28, 35],
  ],
  // Japan
  [
    [31, 131], [35, 137], [38, 141], [44, 145], [43, 141], [36, 136], [33, 130],
  ],
  // Maritime SE Asia / Indonesia
  [
    [5, 96], [0, 102], [-5, 105], [-8, 114], [-6, 108], [2, 99],
  ],
  [
    [2, 110], [5, 117], [0, 118], [-3, 114], [-2, 110],
  ],
  // Australia
  [
    [-12, 131], [-12, 136], [-15, 136], [-17, 140], [-12, 142], [-19, 147], [-27, 153],
    [-35, 151], [-38, 145], [-35, 137], [-32, 132], [-34, 122], [-34, 115], [-26, 113],
    [-21, 115], [-16, 123],
  ],
  // New Zealand
  [
    [-35, 173], [-38, 178], [-42, 174], [-46, 168], [-44, 168], [-39, 174],
  ],
];

function pointInPolygon(lat: number, lng: number, poly: readonly LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const yi = poly[i][0];
    const xi = poly[i][1];
    const yj = poly[j][0];
    const xj = poly[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface SphereDot {
  x: number;
  y: number;
  z: number;
}

let cachedContinentDots: SphereDot[] | null = null;

/**
 * Generates and caches uniform spherical Fibonacci land dots across all continents (~1.4ms once).
 */
export function getContinentSphereDots(): readonly SphereDot[] {
  if (cachedContinentDots) return cachedContinentDots;

  const totalSamples = 3600;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const dots: SphereDot[] = [];

  for (let i = 0; i < totalSamples; i++) {
    const y = 1 - (i / (totalSamples - 1)) * 2;
    const latRad = Math.asin(Math.max(-1, Math.min(1, y)));
    const latDeg = (latRad * 180) / Math.PI;
    if (latDeg < -58 || latDeg > 82) continue;

    const theta = goldenAngle * i;
    const lngDeg = ((((theta * 180) / Math.PI) % 360) + 540) % 360 - 180;

    let isLand = false;
    for (const poly of WORLD_CONTINENT_POLYGONS) {
      if (pointInPolygon(latDeg, lngDeg, poly)) {
        isLand = true;
        break;
      }
    }
    if (!isLand) continue;

    const lngRad = (lngDeg * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    dots.push({
      x: cosLat * Math.sin(lngRad),
      y: Math.sin(latRad),
      z: cosLat * Math.cos(lngRad),
    });
  }

  cachedContinentDots = dots;
  return dots;
}

export function latLngToUnitVec(lat: number, lng: number): SphereDot {
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const cosLat = Math.cos(latRad);
  return {
    x: cosLat * Math.sin(lngRad),
    y: Math.sin(latRad),
    z: cosLat * Math.cos(lngRad),
  };
}
