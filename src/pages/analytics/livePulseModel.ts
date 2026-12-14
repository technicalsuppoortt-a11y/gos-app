import {
  dateKey,
  datesIn,
  inRange,
  rowTime,
  type AnalyticsRow,
  type DateRange,
  type WorkspaceAnalyticsData,
} from '../../backend/analytics';
import {
  buildCustomerGeoLookup,
  resolveRecordGeo,
  type GeoLocation,
} from './liveGlobeGeo';
import {
  bookingTime,
  confirmedBookingsInRange,
  currencyOf,
  extractFunnels,
  isNonSample,
  leadSource,
  leadStage,
  leadTime,
  leadsInRange,
  number,
  orderAmountInCurrency,
  paidOrdersInRange,
  paymentMethod,
  paymentTime,
  string,
  type CurrencyConverter,
} from './model';

export type LiveFeedEventKind =
  | 'paid_order'
  | 'checkout_request'
  | 'won_lead'
  | 'new_lead'
  | 'booking';

export interface LiveFeedItem {
  id: string;
  kind: LiveFeedEventKind;
  isOrderKind: boolean;
  timestamp: number;
  amount: number;
  hasAmount: boolean;
  barRatio: number;
  productName: string;
  funnelName: string;
  customerLabel: string;
  channelOrMethod: string;
  geo: GeoLocation | null;
}

export interface LiveGeoNode {
  key: string;
  countryCode: string;
  city: string;
  lat: number;
  lng: number;
  ordersCount: number;
  leadsCount: number;
  eventsCount: number;
  revenue: number;
  latestAt: number;
  intensity: number;
}

export interface LiveGeoArc {
  id: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
}

export interface LiveDailyBucket {
  date: string;
  revenue: number;
  orders: number;
  leads: number;
  bookings: number;
  views: number;
  activityTotal: number;
}

export interface LivePulseSnapshot {
  totalSales: number;
  prevTotalSales: number;
  ordersCount: number;
  prevOrdersCount: number;
  avgOrderValue: number;
  countriesCount: number;
  latestDayKey: string;
  latestDaySales: number;
  activeProductsCount: number;
  activeFunnelsCount: number;
  leadsCount: number;
  bookingsCount: number;
  chartMode: 'sales' | 'activity';
  dailySeries: LiveDailyBucket[];
  geoNodes: LiveGeoNode[];
  geoArcs: LiveGeoArc[];
  feedItems: LiveFeedItem[];
}

function cleanPersonLabel(rawName: unknown, rawEmail: unknown): string {
  const name = string(rawName);
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]} ${parts[1][0]?.toUpperCase() ?? ''}.`;
    }
    return parts[0] ?? '';
  }
  const email = string(rawEmail);
  if (email.includes('@')) {
    return email.split('@')[0]?.slice(0, 18) ?? '';
  }
  return '';
}

export function computeLivePulseAnalytics(
  rows: WorkspaceAnalyticsData,
  range: DateRange,
  previousRange: DateRange,
  currency: string,
  convertAmount?: CurrencyConverter
): LivePulseSnapshot {
  const products = (rows.products ?? []).filter(isNonSample);
  const funnels = extractFunnels(rows);
  const leadsAll = (rows.leads ?? []).filter(isNonSample);
  const contactsAll = (rows.contacts ?? []).filter(isNonSample);

  const productById = new Map<string, AnalyticsRow>();
  const productByName = new Map<string, AnalyticsRow>();
  for (const prod of products) {
    productById.set(prod.id, prod);
    const lowerName = string(prod.name).toLowerCase();
    if (lowerName) productByName.set(lowerName, prod);
  }

  const funnelById = new Map(funnels.map(f => [f.id, f.name]));
  const leadFunnelByEmail = new Map<string, string>();
  for (const lead of leadsAll) {
    const assetId = string(lead.sourceAssetId ?? lead.funnelId);
    const fName = assetId ? funnelById.get(assetId) ?? '' : '';
    const em = string(lead.email).toLowerCase();
    if (fName && em) leadFunnelByEmail.set(em, fName);
  }

  const geoLookup = buildCustomerGeoLookup(leadsAll, contactsAll, products);

  const paidCurr = paidOrdersInRange(rows, range);
  const paidPrev = paidOrdersInRange(rows, previousRange);

  const totalSales = paidCurr.reduce(
    (acc, order) => acc + orderAmountInCurrency(order, currency, convertAmount),
    0
  );
  const prevTotalSales = paidPrev.reduce(
    (acc, order) => acc + orderAmountInCurrency(order, currency, convertAmount),
    0
  );

  const ordersCount = paidCurr.length;
  const prevOrdersCount = paidPrev.length;
  const avgOrderValue = ordersCount > 0 ? totalSales / ordersCount : 0;

  const leadsCurr = leadsInRange(rows, range);
  const bookingsCurr = confirmedBookingsInRange(rows, range);

  // Pending checkout requests in range (shown in live feed without inflating confirmed sales)
  const pendingCheckoutsMap = new Map<string, AnalyticsRow>();
  for (const req of [...(rows.checkoutRequests ?? []), ...(rows.checkoutRequestsMirror ?? [])]) {
    if (!isNonSample(req)) continue;
    const status = string(req.status, 'Pending');
    if (!/^pending$/i.test(status)) continue;
    const id = string(req.orderId ?? req.id);
    if (!id) continue;
    const ts = rowTime(req, 'createdAt', 'decidedAt', 'updatedAt');
    if (!inRange(ts, range)) continue;
    pendingCheckoutsMap.set(id, req);
  }
  const pendingCheckouts = [...pendingCheckoutsMap.values()];

  // Analytics view events for daily activity fallback
  const analyticsViews = (rows.analyticsEvents ?? []).filter(
    ev => isNonSample(ev) && inRange(rowTime(ev), range)
  );

  // Daily series construction
  const days = datesIn(range);
  const bucketByDay = new Map<string, LiveDailyBucket>();
  for (const d of days) {
    bucketByDay.set(d, {
      date: d,
      revenue: 0,
      orders: 0,
      leads: 0,
      bookings: 0,
      views: 0,
      activityTotal: 0,
    });
  }

  for (const order of paidCurr) {
    const ts = paymentTime(order);
    if (ts <= 0) continue;
    const k = dateKey(new Date(ts));
    const b = bucketByDay.get(k);
    if (b) {
      b.revenue += orderAmountInCurrency(order, currency, convertAmount);
      b.orders += 1;
    }
  }

  for (const lead of leadsCurr) {
    const ts = leadTime(lead);
    if (ts <= 0) continue;
    const b = bucketByDay.get(dateKey(new Date(ts)));
    if (b) b.leads += 1;
  }

  for (const bk of bookingsCurr) {
    const ts = bookingTime(bk);
    if (ts <= 0) continue;
    const b = bucketByDay.get(dateKey(new Date(ts)));
    if (b) b.bookings += 1;
  }

  for (const ev of analyticsViews) {
    const ts = rowTime(ev);
    if (ts <= 0) continue;
    const b = bucketByDay.get(dateKey(new Date(ts)));
    if (b) b.views += 1;
  }

  const dailySeries = days.map(d => {
    const b = bucketByDay.get(d)!;
    b.activityTotal = b.orders + b.leads + b.bookings + b.views;
    return b;
  });

  // Latest active sales day in range (defaults to range.end)
  let latestDayKey = range.end;
  let latestDaySales = bucketByDay.get(range.end)?.revenue ?? 0;
  if (latestDaySales <= 0 && totalSales > 0) {
    for (let i = dailySeries.length - 1; i >= 0; i--) {
      if (dailySeries[i].revenue > 0) {
        latestDayKey = dailySeries[i].date;
        latestDaySales = dailySeries[i].revenue;
        break;
      }
    }
  }

  // Helper to resolve linked product & funnel name for an order/request
  const resolveProductAndFunnel = (row: AnalyticsRow) => {
    const items = Array.isArray(row.items) ? row.items : [];
    const firstItem = (items[0] && typeof items[0] === 'object' ? items[0] : {}) as Record<
      string,
      unknown
    >;
    const rawProdId = string(row.productId ?? row.product_id ?? firstItem.productId);
    const rawProdName = string(
      row.productName ?? row.product_name ?? firstItem.productName ?? firstItem.name
    );
    const matchedProd =
      (rawProdId ? productById.get(rawProdId) : undefined) ??
      (rawProdName ? productByName.get(rawProdName.toLowerCase()) : undefined);

    const productName = string(matchedProd?.name, rawProdName);
    const prodCfg = (
      matchedProd && typeof matchedProd.config === 'object' && matchedProd.config
        ? matchedProd.config
        : {}
    ) as Record<string, unknown>;

    const directFunnelId = string(row.funnelId ?? row.sourceAssetId ?? prodCfg.funnelId);
    const em = string(row.customerEmail ?? row.customer_email ?? row.email).toLowerCase();
    const funnelName =
      (directFunnelId ? funnelById.get(directFunnelId) ?? '' : '') ||
      (em ? leadFunnelByEmail.get(em) ?? '' : '');

    return { productName, funnelName };
  };

  // Build unified real-time feed items + geo node aggregation
  const rawFeed: Omit<LiveFeedItem, 'barRatio'>[] = [];
  const geoAgg = new Map<
    string,
    {
      countryCode: string;
      city: string;
      lat: number;
      lng: number;
      ordersCount: number;
      leadsCount: number;
      eventsCount: number;
      revenue: number;
      latestAt: number;
    }
  >();
  const activeCountryCodes = new Set<string>();

  const recordGeoSignal = (
    geo: GeoLocation | null,
    opts: { isOrder: boolean; isLead: boolean; revenue: number; at: number }
  ) => {
    if (!geo) return;
    activeCountryCodes.add(geo.countryCode);
    const existing = geoAgg.get(geo.key) ?? {
      countryCode: geo.countryCode,
      city: geo.city,
      lat: geo.lat,
      lng: geo.lng,
      ordersCount: 0,
      leadsCount: 0,
      eventsCount: 0,
      revenue: 0,
      latestAt: 0,
    };
    if (opts.isOrder) existing.ordersCount += 1;
    if (opts.isLead) existing.leadsCount += 1;
    existing.eventsCount += 1;
    existing.revenue += opts.revenue;
    if (opts.at > existing.latestAt) existing.latestAt = opts.at;
    geoAgg.set(geo.key, existing);
  };

  // 1. Reconciled Paid Orders
  for (const order of paidCurr) {
    const ts = paymentTime(order);
    const convAmount = orderAmountInCurrency(order, currency, convertAmount);
    const geo = resolveRecordGeo(order, geoLookup);
    const { productName, funnelName } = resolveProductAndFunnel(order);
    recordGeoSignal(geo, { isOrder: true, isLead: false, revenue: convAmount, at: ts });

    rawFeed.push({
      id: `order:${order.id}`,
      kind: 'paid_order',
      isOrderKind: true,
      timestamp: ts,
      amount: convAmount,
      hasAmount: true,
      productName,
      funnelName,
      customerLabel: cleanPersonLabel(
        order.customerName ?? order.customer,
        order.customerEmail ?? order.email
      ),
      channelOrMethod: paymentMethod(order),
      geo,
    });
  }

  // 2. Pending Checkout Requests
  for (const req of pendingCheckouts) {
    const ts = rowTime(req, 'createdAt', 'decidedAt', 'updatedAt');
    const convAmount = orderAmountInCurrency(req, currency, convertAmount);
    const geo = resolveRecordGeo(req, geoLookup);
    const { productName, funnelName } = resolveProductAndFunnel(req);
    recordGeoSignal(geo, { isOrder: false, isLead: true, revenue: 0, at: ts });

    rawFeed.push({
      id: `req:${req.id}`,
      kind: 'checkout_request',
      isOrderKind: true,
      timestamp: ts,
      amount: convAmount,
      hasAmount: convAmount > 0,
      productName,
      funnelName,
      customerLabel: cleanPersonLabel(req.customerName, req.customerEmail),
      channelOrMethod: paymentMethod(req),
      geo,
    });
  }

  // 3. Captured Leads
  for (const lead of leadsCurr) {
    const ts = leadTime(lead);
    const stage = leadStage(lead);
    const rawVal = number(lead.value);
    const leadCur = currencyOf(lead);
    const convVal =
      rawVal > 0
        ? leadCur === currency.toUpperCase() || !convertAmount
          ? rawVal
          : convertAmount(rawVal, leadCur, currency)
        : 0;
    const geo = resolveRecordGeo(lead, geoLookup);
    recordGeoSignal(geo, { isOrder: false, isLead: true, revenue: 0, at: ts });

    const attached = Array.isArray(lead.attachedProducts) ? lead.attachedProducts : [];
    const firstAttached =
      attached[0] && typeof attached[0] === 'object'
        ? string((attached[0] as Record<string, unknown>).productName)
        : '';
    const assetId = string(lead.sourceAssetId ?? lead.funnelId);
    const funnelName = assetId ? funnelById.get(assetId) ?? '' : '';

    rawFeed.push({
      id: `lead:${lead.id}`,
      kind: stage === 'Won' ? 'won_lead' : 'new_lead',
      isOrderKind: false,
      timestamp: ts,
      amount: convVal,
      hasAmount: convVal > 0,
      productName: firstAttached,
      funnelName,
      customerLabel: cleanPersonLabel(lead.name, lead.email),
      channelOrMethod: leadSource(lead),
      geo,
    });
  }

  // 4. Confirmed Bookings
  for (const bk of bookingsCurr) {
    const ts = bookingTime(bk);
    const rawPrice = number(bk.price ?? bk.amount);
    const bkCur = currencyOf(bk);
    const convPrice =
      rawPrice > 0
        ? bkCur === currency.toUpperCase() || !convertAmount
          ? rawPrice
          : convertAmount(rawPrice, bkCur, currency)
        : 0;
    const geo = resolveRecordGeo(bk, geoLookup);
    recordGeoSignal(geo, { isOrder: false, isLead: true, revenue: 0, at: ts });

    rawFeed.push({
      id: `booking:${bk.id}`,
      kind: 'booking',
      isOrderKind: false,
      timestamp: ts,
      amount: convPrice,
      hasAmount: convPrice > 0,
      productName: string(bk.serviceName ?? bk.title ?? bk.calendarName),
      funnelName: '',
      customerLabel: cleanPersonLabel(
        bk.customerName ?? bk.clientName ?? bk.name,
        bk.customerEmail ?? bk.email
      ),
      channelOrMethod: leadSource(bk),
      geo,
    });
  }

  rawFeed.sort((a, b) => b.timestamp - a.timestamp);
  const slicedFeed = rawFeed.slice(0, 60);

  const maxFeedAmount = Math.max(
    1,
    ...slicedFeed.filter(item => item.hasAmount).map(item => item.amount)
  );

  const feedItems: LiveFeedItem[] = slicedFeed.map(item => ({
    ...item,
    barRatio: item.hasAmount
      ? Math.max(0.14, Math.min(1, item.amount / maxFeedAmount))
      : item.kind === 'won_lead' || item.kind === 'booking'
        ? 0.42
        : 0.24,
  }));

  const maxNodeScore = Math.max(
    1,
    ...[...geoAgg.values()].map(n => (n.revenue > 0 ? n.revenue : n.eventsCount * 10))
  );

  const geoNodes: LiveGeoNode[] = [...geoAgg.entries()]
    .map(([key, n]) => {
      const score = n.revenue > 0 ? n.revenue : n.eventsCount * 10;
      return {
        key,
        ...n,
        intensity: Math.max(0.25, Math.min(1, score / maxNodeScore)),
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.eventsCount - a.eventsCount || b.latestAt - a.latestAt);

  // Build up to 7 great-circle arcs connecting the primary hub and recent active regions
  const geoArcs: LiveGeoArc[] = [];
  if (geoNodes.length >= 2) {
    const anchor = geoNodes[0];
    for (let i = 1; i < Math.min(geoNodes.length, 8); i++) {
      const target = geoNodes[i];
      geoArcs.push({
        id: `${anchor.key}->${target.key}`,
        fromLat: anchor.lat,
        fromLng: anchor.lng,
        toLat: target.lat,
        toLng: target.lng,
      });
    }
  }

  const activeProductsCount = products.filter(
    p => !/^archived$/i.test(string(p.status, 'Active'))
  ).length;

  return {
    totalSales,
    prevTotalSales,
    ordersCount,
    prevOrdersCount,
    avgOrderValue,
    countriesCount: activeCountryCodes.size,
    latestDayKey,
    latestDaySales,
    activeProductsCount,
    activeFunnelsCount: funnels.length,
    leadsCount: leadsCurr.length,
    bookingsCount: bookingsCurr.length,
    chartMode: totalSales > 0 ? 'sales' : 'activity',
    dailySeries,
    geoNodes,
    geoArcs,
    feedItems,
  };
}
