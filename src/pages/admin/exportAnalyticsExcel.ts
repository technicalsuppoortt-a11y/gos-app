import type { useAdminAnalyticsData, AnalyticsPeriodState, AnalyticsTabId } from './useAdminAnalyticsData';
import { formatAnalyticsPeriodDisplay, resolvePeriodWindow } from './useAdminAnalyticsData';
import { translateTextForLanguage } from '../../i18n/display';

type Cell = string | number | null;
type Sheet = { name: string; headers: string[]; rows: Cell[][] };
type Options = {
  tab: AnalyticsTabId;
  data: ReturnType<typeof useAdminAnalyticsData>;
  period: AnalyticsPeriodState;
  filters: [string, string][];
  currency: string;
  language: string;
  dashboard: HTMLElement;
};

async function captureDashboard(node: HTMLElement) {
  // Freeze the clicked tab while retaining its layout ancestors in the renderer's document.
  const snapshot = node.cloneNode(true) as HTMLElement;
  const computed = getComputedStyle(node);
  const width = Math.ceil(node.getBoundingClientRect().width);
  const height = Math.ceil(Math.max(node.scrollHeight, node.getBoundingClientRect().height));
  const direction = computed.direction;
  const backgroundColor = computed.getPropertyValue('--adm-bg').trim() || (document.documentElement.classList.contains('dark') ? '#11152a' : '#f6f7fb');
  // Embed SVG charts and icons as self-contained images for the canvas renderer.
  const svgCopies = snapshot.querySelectorAll<SVGSVGElement>('svg');
  const svgImages = Array.from(node.querySelectorAll<SVGSVGElement>('svg'), (source, index) => {
    const copy = svgCopies[index];
    const bounds = source.getBoundingClientRect();
    if (!copy || bounds.width <= 0 || bounds.height <= 0) return Promise.resolve();
    const originals = [source, ...source.querySelectorAll<SVGElement>('*')];
    const copies = [copy, ...copy.querySelectorAll<SVGElement>('*')];
    originals.forEach((element, elementIndex) => {
      const styles = getComputedStyle(element);
      const target = copies[elementIndex];
      for (const property of ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'color', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'opacity', 'stop-color', 'stop-opacity', 'display', 'visibility']) {
        const value = styles.getPropertyValue(property).replace(/url\(["']?[^)"']*#([^)*"']+)["']?\)/g, 'url(#$1)');
        target.style.setProperty(property, value);
      }
    });
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', String(bounds.width));
    copy.setAttribute('height', String(bounds.height));
    const svg = new XMLSerializer().serializeToString(copy);
    const image = document.createElement('img');
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    image.width = Math.ceil(bounds.width);
    image.height = Math.ceil(bounds.height);
    image.style.cssText = `display:block;width:${bounds.width}px;height:${bounds.height}px;flex-shrink:0;`;
    copy.replaceWith(image);
    return image.decode();
  });
  await Promise.all(svgImages);
  const { default: html2canvas } = await import('html2canvas');
  await document.fonts.ready;
  const canvas = await html2canvas(node, {
    width, height, x: 0, y: 0, scale: 1,
    scrollX: 0, scrollY: 0,
    backgroundColor, useCORS: true, logging: false, foreignObjectRendering: false,
    onclone: async (documentClone, dashboardClone) => {
      dashboardClone.replaceChildren(...Array.from(snapshot.childNodes, child => documentClone.importNode(child, true)));
      dashboardClone.dir = direction;
      dashboardClone.querySelectorAll('[data-analytics-export-ignore]').forEach(element => element.remove());
      // Position only the renderer's copy at the canvas origin; the live page never moves.
      Object.assign(dashboardClone.style, {
        position: 'fixed', inset: 'auto', left: '0', top: '0', margin: '0',
        width: `${width}px`, maxWidth: 'none', height: 'auto', maxHeight: 'none',
        transform: 'none', overflow: 'visible', opacity: '1', visibility: 'visible',
      });
      for (let parent = dashboardClone.parentElement; parent; parent = parent.parentElement) {
        Object.assign(parent.style, { transform: 'none', filter: 'none', overflow: 'visible', contain: 'none', opacity: '1', visibility: 'visible' });
        parent.scrollTop = 0;
        parent.scrollLeft = 0;
      }
      [dashboardClone, ...dashboardClone.querySelectorAll<HTMLElement>('*')].forEach(element => {
        element.style.animation = 'none';
        element.style.transition = 'none';
        element.style.contentVisibility = 'visible';
      });
      await Promise.all(Array.from(dashboardClone.querySelectorAll('img'), image => image.decode()));
    },
  });
  // Never silently embed a solid background as a successful dashboard image.
  const sample = document.createElement('canvas');
  sample.width = sample.height = 128;
  const context = sample.getContext('2d');
  if (!context) throw new Error('Dashboard image unavailable.');
  context.drawImage(canvas, 0, 0, 128, 128);
  const pixels = context.getImageData(0, 0, 128, 128).data;
  let hasContent = false;
  for (let index = 4; index < pixels.length; index += 4) {
    if (Math.abs(pixels[index] - pixels[0]) + Math.abs(pixels[index + 1] - pixels[1]) + Math.abs(pixels[index + 2] - pixels[2]) > 30) {
      hasContent = true;
      break;
    }
  }
  if (!hasContent) throw new Error('Dashboard image unavailable.');
  return { base64: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

export async function exportAnalyticsExcel(options: Options): Promise<{ imageIncluded: boolean }> {
  const { tab, data, period, filters, currency, language, dashboard } = options;
  const t = (text: string) => translateTextForLanguage(text, language);
  const title = t(tab === 'overview' ? 'Overview' : tab === 'revenue' ? 'Revenue' : 'AI Consumption');
  const exportedAt = new Date();
  const metricRows: Cell[][] = [];
  const sheets: Sheet[] = [];
  const add = (name: string, headers: string[], rows: Cell[][]) => sheets.push({ name: t(name), headers: headers.map(t), rows });

  if (tab === 'overview') {
    const overview = data.overview;
    metricRows.push(
      [t('Subscribed Accounts'), overview.subscribedCount, overview.subscribedDeltaPct],
      [t('Active Accounts'), overview.activeCount, overview.activeDeltaPct],
      [t('Workspaces'), overview.workspacesCount, overview.workspacesDeltaPct],
      [t('Inactive'), overview.inactiveCount, null],
    );
    add('Accounts', ['Account ID', 'Account', 'Status', 'Created at'], overview.accounts.map(account => [account.id, account.name, t(account.isActive ? 'Active' : 'Inactive'), account.createdMs === null ? '' : new Date(account.createdMs).toISOString()]));
    add('Workspaces', ['Workspace ID', 'Workspace', 'Owner ID', 'Status', 'Account type', 'Created at'], overview.workspaces.map(ws => [ws.id, ws.name, ws.ownerId, t(ws.status), t(ws.accountType), ws.createdMs === null ? '' : new Date(ws.createdMs).toISOString()]));
    add('Account Distribution by Status', ['Status', 'Accounts', 'Percentage'], overview.statusSlices.map(slice => [t(slice.key === 'active' ? 'Active' : 'Inactive'), slice.count, slice.percent]));
    add('Active Accounts Over Period', ['Period', 'Active Accounts'], overview.activeAccountsSeries.map(point => [point.fullLabel || point.label, point.value]));
  } else if (tab === 'revenue') {
    const revenue = data.revenue;
    metricRows.push(
      [t('Total Revenue'), revenue.totalRevenue, currency],
      [t('Completed Payments'), revenue.completedPaymentsCount, ''],
      [t('Refunded Amount'), revenue.refundedAmount, currency],
      [t('Refunded Payments'), revenue.refundedCount, ''],
    );
    add('Payments and Refunds', ['Reference', 'Invoice number', 'Workspace ID', 'Workspace', 'Customer', 'Method', 'Status', 'Original amount', 'Original currency', 'Amount', 'Currency', 'Date'], revenue.transactions.map(txn => [txn.reference, txn.invoiceNumber || '', txn.workspaceId, txn.workspaceName, txn.customerName, txn.paymentMethod, t(txn.statusLabelEn), txn.amountNative, txn.currencyNative, txn.amountSelected, currency, txn.timestampIso]));
    add('Revenue Trend Over Period', ['Period', 'Amount', 'Currency'], revenue.revenueSeries.map(point => [point.fullLabel || point.label, point.value, currency]));
  } else {
    const ai = data.ai;
    metricRows.push(
      [t('Total credits consumed'), ai.totalCreditsConsumed, t('credits')],
      [t('AI operations count'), ai.aiOperationsCount, t('operations')],
      [t('Accounts that used AI'), ai.aiActiveAccountsCount, t('accounts')],
    );
    add('AI Operations', ['Reference', 'Date', 'Account ID', 'Account', 'Account type', 'Tool', 'Task', 'Source', 'Credits', 'Tokens', 'Model', 'Remaining Balance'], ai.rows.map(row => [row.referenceId, row.timestampIso, row.accountId, row.accountName, t(row.accountKind), language.startsWith('ar') ? row.toolLabelAr : t(row.toolLabelEn), language.startsWith('ar') ? row.taskLabelAr : t(row.taskLabelEn), t(row.sourceKind === 'plan' ? 'Plan' : 'Extra'), row.credits, row.tokens, row.model, row.balanceAfter]));
    const tools = new Map<string, { name: string; operations: number; credits: number; tokens: number }>();
    for (const row of ai.rows) {
      const tool = tools.get(row.toolKey) ?? { name: language.startsWith('ar') ? row.toolLabelAr : t(row.toolLabelEn), operations: 0, credits: 0, tokens: 0 };
      tool.operations += 1;
      tool.credits += row.credits;
      tool.tokens += row.tokens;
      tools.set(row.toolKey, tool);
    }
    add('Usage by Tool', ['Tool', 'Operations', 'Credits', 'Tokens'], [...tools.values()].map(tool => [tool.name, tool.operations, tool.credits, tool.tokens]));
  }

  // Start the image capture before loading Excel so it reflects the clicked tab.
  const imagePromise = captureDashboard(dashboard).catch(() => null);
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Upklick';
  workbook.title = `${t('Analytics')} - ${title}`;
  workbook.created = exportedAt;
  const usedNames = new Set<string>();
  const createSheet = (name: string) => {
    const base = name.replace(/[\\/*?:\[\]]/g, ' ').slice(0, 27) || 'Data';
    let safeName = base;
    let suffix = 1;
    while (usedNames.has(safeName.toLowerCase())) safeName = `${base} ${suffix++}`;
    usedNames.add(safeName.toLowerCase());
    return workbook.addWorksheet(safeName, { views: [{ rightToLeft: language.startsWith('ar'), state: 'frozen', ySplit: 1 }] });
  };
  const styleHeader = (sheet: ReturnType<typeof createSheet>) => {
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7C3AED' } };
    sheet.getRow(1).height = 25;
    sheet.columns.forEach(column => {
      let width = 14;
      column.eachCell?.({ includeEmpty: false }, cell => { width = Math.max(width, Math.min(52, String(cell.value ?? '').length + 3)); });
      column.width = width;
      column.alignment = { vertical: 'top', wrapText: true };
      column.numFmt = '#,##0.##';
    });
  };
  const summary = createSheet(t('Summary'));
  summary.addRow([t('Analytics'), title]);
  summary.addRow([t('Exported at'), exportedAt.toISOString()]);
  summary.addRow([t('Period'), formatAnalyticsPeriodDisplay(period, language)]);
  const window = resolvePeriodWindow(period, exportedAt.getTime());
  summary.addRow([t('Start date'), window.isAllTime ? t('All recorded time') : window.startDateKey]);
  summary.addRow([t('End date'), window.endDateKey]);
  filters.forEach(([label, value]) => summary.addRow([t(label), value]));
  summary.addRow([]);
  const metricHeader = summary.addRow([t('Metric'), t('Value'), tab === 'overview' ? `${t('vs previous period')} (%)` : t('Unit')]);
  summary.addRows(metricRows);
  metricHeader.font = { bold: true };
  for (const definition of sheets) {
    const sheet = createSheet(definition.name);
    sheet.addRow(definition.headers);
    sheet.addRows(definition.rows);
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: definition.headers.length } };
    styleHeader(sheet);
  }
  const screenshot = await imagePromise;
  const imageSheet = createSheet(t('Dashboard Snapshot'));
  imageSheet.views = [{ rightToLeft: false, showGridLines: false, zoomScale: 85 }];
  imageSheet.addRow([`${t('Analytics')} - ${title}`]);
  if (screenshot) {
    const imageId = workbook.addImage({ base64: screenshot.base64, extension: 'png' });
    const width = Math.min(1200, screenshot.width);
    imageSheet.addImage(imageId, { tl: { col: 0, row: 2 }, ext: { width, height: screenshot.height * width / screenshot.width } });
  } else {
    imageSheet.addRow([t('The dashboard image could not be included. All report data is available in the other sheets.')]);
  }
  styleHeader(summary);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `analytics-${tab}-${window.isAllTime ? 'all' : window.startDateKey}-${window.endDateKey}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { imageIncluded: Boolean(screenshot) };
}
