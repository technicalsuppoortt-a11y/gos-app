import { resolveRenderableLogoUrl, type BillingInvoice } from '../backend/billing';

export interface InvoiceBrandResolved {
  brandName: string;
  logoUrl: string;
  email?: string;
  roleLabel: string;
}

function normalizeSvgDataUrl(src: string): string {
  if (!/^data:image\/svg\+xml/i.test(src)) return src;
  try {
    const commaIdx = src.indexOf(',');
    if (commaIdx < 0) return src;
    const header = src.slice(0, commaIdx + 1);
    const payload = src.slice(commaIdx + 1);
    const isBase64 = /;base64/i.test(header);
    const rawSvg = isBase64 ? atob(payload) : decodeURIComponent(payload);
    if (!/<svg[\s>]/i.test(rawSvg)) return src;
    const vbMatch = rawSvg.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
    if (!vbMatch) return src;
    const hasWidth = /\bwidth\s*=\s*["'][^"']+["']/i.test(rawSvg);
    const hasHeight = /\bheight\s*=\s*["'][^"']+["']/i.test(rawSvg);
    if (hasWidth && hasHeight) return src;
    const vbW = Math.max(64, Math.round(Number(vbMatch[1]) * 3));
    const vbH = Math.max(64, Math.round(Number(vbMatch[2]) * 3));
    if (!Number.isFinite(vbW) || !Number.isFinite(vbH)) return src;
    const patched = rawSvg.replace(/<svg\b/i, `<svg width="${vbW}" height="${vbH}"`);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(patched)}`;
  } catch {
    return src;
  }
}

function loadImageElement(src: string, anonymousCors: boolean): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 8000);
    if (anonymousCors && !/^(data:|blob:|\/(?!\/))/i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = normalizeSvgDataUrl(src);
  });
}

async function loadLogo(src: string): Promise<HTMLImageElement | null> {
  const raw = (src ?? '').trim();
  if (!raw) return null;
  const renderable = await resolveRenderableLogoUrl(raw, { preferDataUrl: true });
  const primary = renderable || raw;
  const loaded = await loadImageElement(primary, true);
  if (loaded) return loaded;
  if (primary !== raw) {
    return loadImageElement(raw, true);
  }
  return null;
}

/** Each canvas is a full A4 page (1654x2339 @ ~200 DPI). Keeps every line item across continuation pages. */
export function encodePdf(pages: HTMLCanvasElement[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let offset = 0;
  const bytes = (value: Uint8Array) => {
    chunks.push(value);
    offset += value.length;
  };
  const text = (value: string) => bytes(encoder.encode(value));
  const object = (id: number, value: string) => {
    offsets[id] = offset;
    text(`${id} 0 obj\n${value}\nendobj\n`);
  };
  text('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach((page, index) => {
    const id = 3 + index * 3;
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`,
    );
    const binary = atob(page.toDataURL('image/jpeg', 0.96).split(',')[1]);
    const jpeg = Uint8Array.from(binary, char => char.charCodeAt(0));
    offsets[id + 1] = offset;
    text(
      `${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    );
    bytes(jpeg);
    text('\nendstream\nendobj\n');
    const stream = 'q 595 0 0 842 0 0 cm /Im0 Do Q\n';
    object(id + 2, `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}endstream`);
  });
  const xref = offset;
  text(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  offsets.slice(1).forEach(value => text(`${String(value).padStart(10, '0')} 00000 n \n`));
  text(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export async function downloadInvoicePdf(
  invoice: BillingInvoice,
  brand: InvoiceBrandResolved,
  options: {
    ar?: boolean;
    formatMoney?: (amount: number, currency: string) => string;
    translate?: (en: string, ar: string) => string;
    formatDate?: (iso?: string | null) => string;
    pick?: (value: { en: string; ar: string }) => string;
  } = {},
): Promise<void> {
  await document.fonts.ready;
  const ar = Boolean(options.ar);
  const t = options.translate ?? ((en: string, arabic: string) => (ar ? arabic : en));
  const money =
    options.formatMoney ??
    ((amount: number, currency: string) =>
      new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(amount));
  const date =
    options.formatDate ??
    ((iso?: string | null) =>
      iso ? new Date(iso).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-US') : '—');
  const pick =
    options.pick ??
    ((value: { en: string; ar: string }) => (ar ? value.ar || value.en : value.en || value.ar));

  const logo = await loadLogo(brand.logoUrl);
  const W = 1654;
  const H = 2339;
  const PAD = 104;
  const WIDTH = W - PAD * 2;
  const BOTTOM = H - 175;
  const pages: HTMLCanvasElement[] = [];
  const font = '"Noto Sans Arabic", "DM Sans", Inter, "Segoe UI", Tahoma, Arial, sans-serif';
  const monoFont = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Segoe UI", monospace';
  let ctx!: CanvasRenderingContext2D;
  let y = 0;

  const ink = '#0f172a';
  const slate = '#334155';
  const muted = '#64748b';
  const line = '#e2e8f0';
  const softFill = '#f8fafc';
  const accent = '#6d28d9';
  const accentSoft = '#f5f3ff';
  const accentBorder = '#ddd6fe';

  function roundBox(
    x: number,
    top: number,
    width: number,
    height: number,
    fill: string,
    strokeColor?: string,
    radius: number | [number, number, number, number] = 18,
    strokeWidth = 2,
  ) {
    ctx.beginPath();
    ctx.roundRect(x, top, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.stroke();
    }
  }

  function wrapLines(value: string, maxWidth: number): string[] {
    const result: string[] = [];
    let current = '';
    for (const word of String(value ?? '').split(/\s+/)) {
      if (!word) continue;
      if (current && ctx.measureText(`${current} ${word}`).width > maxWidth) {
        result.push(current);
        current = '';
      }
      if (ctx.measureText(word).width > maxWidth) {
        for (const char of word) {
          if (current && ctx.measureText(current + char).width > maxWidth) {
            result.push(current);
            current = '';
          }
          current += char;
        }
        current += ' ';
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current.trim()) result.push(current.trim());
    return result.length ? result : [''];
  }

  function drawText(
    value: string,
    x: number,
    top: number,
    width: number,
    opts: {
      size?: number;
      weight?: number;
      color?: string;
      align?: 'start' | 'end' | 'center';
      ltr?: boolean;
      lineHeight?: number;
      family?: string;
    } = {},
  ): number {
    const size = opts.size ?? 22;
    const weight = opts.weight ?? 500;
    const color = opts.color ?? ink;
    const align = opts.align ?? 'start';
    const ltr = Boolean(opts.ltr);
    const lh = opts.lineHeight ?? 1.48;
    ctx.font = `${weight} ${size}px ${opts.family || font}`;
    const rows = wrapLines(value, Math.max(40, width));

    ctx.direction = ltr ? 'ltr' : ar ? 'rtl' : 'ltr';
    let canvasAlign: CanvasTextAlign;
    let anchorX: number;
    if (align === 'center') {
      canvasAlign = 'center';
      anchorX = x + width / 2;
    } else if (align === 'end') {
      canvasAlign = ar ? 'left' : 'right';
      anchorX = ar ? x : x + width;
    } else {
      canvasAlign = ar ? 'right' : 'left';
      anchorX = ar ? x + width : x;
    }

    ctx.textAlign = canvasAlign;
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    rows.forEach((row, index) => {
      ctx.fillText(row.trim(), anchorX, top + index * size * lh);
    });
    return rows.length * size * lh;
  }

  /**
   * Measures & draws a strictly non-overlapping two-column key-value row inside [innerX, innerX + innerW].
   * In RTL, label occupies the right column and value occupies a disjoint left column; in LTR, vice versa.
   * If the combined text exceeds available width, stacks cleanly onto two lines with zero collision.
   */
  function layoutKeyValueRow(
    label: string,
    val: string,
    innerX: number,
    rowTop: number,
    innerW: number,
    opts: {
      labelSize: number;
      labelWeight: number;
      labelColor: string;
      valSize: number;
      valWeight: number;
      valColor: string;
      valLtr?: boolean;
      draw?: boolean;
    },
  ): number {
    const colGap = 32;
    ctx.font = `${opts.labelWeight} ${opts.labelSize}px ${font}`;
    const labelW = Math.ceil(ctx.measureText(label).width);
    ctx.font = `${opts.valWeight} ${opts.valSize}px ${font}`;
    const valW = Math.ceil(ctx.measureText(val).width);

    const fitsInline = labelW + colGap + valW <= innerW;
    if (fitsInline) {
      const labelColW = Math.min(Math.max(120, labelW + 12), innerW - valW - colGap);
      const valColW = innerW - labelColW - colGap;
      const labelX = ar ? innerX + innerW - labelColW : innerX;
      const valX = ar ? innerX : innerX + innerW - valColW;
      const lineH = Math.max(opts.labelSize, opts.valSize) * 1.45;
      const labelOffsetY = Math.max(0, (opts.valSize - opts.labelSize) * 0.45);
      const valOffsetY = Math.max(0, (opts.labelSize - opts.valSize) * 0.45);

      if (opts.draw) {
        drawText(label, labelX, rowTop + labelOffsetY, labelColW, {
          size: opts.labelSize,
          weight: opts.labelWeight,
          color: opts.labelColor,
          align: 'start',
        });
        drawText(val, valX, rowTop + valOffsetY, valColW, {
          size: opts.valSize,
          weight: opts.valWeight,
          color: opts.valColor,
          align: 'end',
          ltr: opts.valLtr ?? true,
        });
      }
      return Math.ceil(lineH);
    }

    ctx.font = `${opts.labelWeight} ${opts.labelSize}px ${font}`;
    const labelRows = wrapLines(label, innerW).length;
    const labelBlockH = Math.ceil(labelRows * opts.labelSize * 1.45);
    ctx.font = `${opts.valWeight} ${opts.valSize}px ${font}`;
    const valRows = wrapLines(val, innerW).length;
    const valBlockH = Math.ceil(valRows * opts.valSize * 1.45);

    if (opts.draw) {
      drawText(label, innerX, rowTop, innerW, {
        size: opts.labelSize,
        weight: opts.labelWeight,
        color: opts.labelColor,
        align: 'start',
      });
      drawText(val, innerX, rowTop + labelBlockH + 6, innerW, {
        size: opts.valSize,
        weight: opts.valWeight,
        color: opts.valColor,
        align: 'end',
        ltr: opts.valLtr ?? true,
      });
    }
    return labelBlockH + 6 + valBlockH;
  }

  function newPage(continuation = true) {
    const page = document.createElement('canvas');
    page.width = W;
    page.height = H;
    const context = page.getContext('2d');
    if (!context) throw new Error('Canvas context unavailable');
    ctx = context;
    pages.push(page);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Top executive gradient accent bar
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, '#4f46e5');
    grad.addColorStop(0.5, '#7c3aed');
    grad.addColorStop(1, '#2563eb');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 14);

    if (continuation) {
      const contStartW = WIDTH * 0.56;
      const contEndW = WIDTH * 0.40;
      const contStartX = ar ? PAD + WIDTH - contStartW : PAD;
      const contEndX = ar ? PAD : PAD + WIDTH - contEndW;
      drawText(brand.brandName, contStartX, 56, contStartW, { size: 24, weight: 750, color: ink, align: 'start' });
      drawText(`#${invoice.invoiceNumber}`, contEndX, 58, contEndW, {
        size: 21,
        weight: 700,
        color: muted,
        align: 'end',
        ltr: true,
        family: monoFont,
      });
      ctx.fillStyle = line;
      ctx.fillRect(PAD, 108, WIDTH, 2);
      y = 142;
    } else {
      y = 88;
    }
  }

  function ensureRoom(height: number, repeatTableHeader = false) {
    if (y + height > BOTTOM) {
      newPage(true);
      if (repeatTableHeader) drawTableHeader();
    }
  }

  // Logical columns: [0: Description, 1: Qty, 2: Unit Price, 3: Amount]
  const logicalWidths = [0.40, 0.10, 0.25, 0.25];
  function getColumnRect(logicalIndex: number) {
    let offset = 0;
    for (let i = 0; i < logicalIndex; i++) offset += logicalWidths[i];
    const colW = logicalWidths[logicalIndex] * WIDTH;
    const x = ar ? PAD + WIDTH - (offset * WIDTH + colW) : PAD + offset * WIDTH;
    return { x: x + 22, width: colW - 44, rawX: x, rawWidth: colW };
  }

  function drawTableHeader() {
    roundBox(PAD, y, WIDTH, 68, ink, undefined, [16, 16, 0, 0]);
    const labels = [
      t('Description', 'البند / الوصف'),
      t('Qty', 'الكمية'),
      t('Unit Price', 'سعر الوحدة'),
      t('Amount', 'الإجمالي'),
    ];
    labels.forEach((label, idx) => {
      const col = getColumnRect(idx);
      drawText(label, col.x, y + 20, col.width, {
        size: 20,
        weight: 700,
        color: '#ffffff',
        align: idx === 0 ? 'start' : idx === 1 ? 'center' : 'end',
      });
    });
    y += 68;
  }

  newPage(false);

  // ── 1. Executive Header: Dynamic Issuer Logo + Brand (Start) vs INVOICE + # + Status Badge (End) ──
  const startBlockW = WIDTH * 0.56;
  const endBlockW = WIDTH * 0.40;
  const startBlockX = ar ? PAD + WIDTH - startBlockW : PAD;
  const endBlockX = ar ? PAD : PAD + WIDTH - endBlockW;

  let usableLogo: HTMLImageElement | null = null;
  if (logo?.naturalWidth && logo.naturalHeight) {
    try {
      const probe = document.createElement('canvas');
      probe.width = 1;
      probe.height = 1;
      probe.getContext('2d')?.drawImage(logo, 0, 0, 1, 1);
      probe.toDataURL();
      usableLogo = logo;
    } catch {
      usableLogo = null;
    }
  }

  let brandBlockHeight = 0;
  const isBundledUpklickWordmark =
    Boolean(usableLogo) &&
    brand.brandName.trim().toLowerCase() === 'upklick' &&
    brand.logoUrl.includes('upclick-logo');

  if (usableLogo) {
    const isWideWordmark = usableLogo.naturalWidth > usableLogo.naturalHeight * 1.85;
    const maxLogoW = isBundledUpklickWordmark ? 260 : isWideWordmark ? 240 : 180;
    const maxLogoH = 84;
    const scale = Math.min(maxLogoW / usableLogo.naturalWidth, maxLogoH / usableLogo.naturalHeight);
    const drawW = Math.max(36, Math.round(usableLogo.naturalWidth * scale));
    const drawH = Math.max(36, Math.round(usableLogo.naturalHeight * scale));
    const framePadX = 18;
    const framePadY = 14;
    const frameW = Math.max(96, drawW + framePadX * 2);
    const frameH = Math.max(96, drawH + framePadY * 2);
    const frameX = ar ? startBlockX + startBlockW - frameW : startBlockX;

    roundBox(frameX, y, frameW, frameH, '#ffffff', line, 16, 2);
    ctx.drawImage(usableLogo, frameX + (frameW - drawW) / 2, y + (frameH - drawH) / 2, drawW, drawH);

    if (isBundledUpklickWordmark) {
      const roleH = drawText(brand.roleLabel, startBlockX, y + frameH + 14, startBlockW, {
        size: 20,
        weight: 600,
        color: muted,
        align: 'start',
      });
      brandBlockHeight = frameH + 14 + roleH;
    } else {
      const textGap = 24;
      const textW = Math.max(200, startBlockW - frameW - textGap);
      const textX = ar ? startBlockX : frameX + frameW + textGap;
      const nameH = drawText(brand.brandName, textX, y + 12, textW, {
        size: 32,
        weight: 800,
        color: ink,
        align: 'start',
      });
      const roleH = drawText(brand.roleLabel, textX, y + 16 + nameH, textW, {
        size: 20,
        weight: 600,
        color: muted,
        align: 'start',
      });
      brandBlockHeight = Math.max(frameH, 16 + nameH + roleH);
    }
  } else {
    // Clean monogram badge only when no brand logo asset exists anywhere for the issuer
    const badgeSize = 88;
    const badgeX = ar ? startBlockX + startBlockW - badgeSize : startBlockX;
    roundBox(badgeX, y, badgeSize, badgeSize, accentSoft, accentBorder, 18, 2);
    const initial = (brand.brandName.trim().charAt(0) || 'W').toUpperCase();
    drawText(initial, badgeX, y + 20, badgeSize, {
      size: 40,
      weight: 800,
      color: accent,
      align: 'center',
      ltr: true,
    });
    const textGap = 22;
    const textW = Math.max(200, startBlockW - badgeSize - textGap);
    const textX = ar ? startBlockX : badgeX + badgeSize + textGap;
    const nameH = drawText(brand.brandName, textX, y + 8, textW, {
      size: 32,
      weight: 800,
      color: ink,
      align: 'start',
    });
    const roleH = drawText(brand.roleLabel, textX, y + 14 + nameH, textW, {
      size: 20,
      weight: 600,
      color: muted,
      align: 'start',
    });
    brandBlockHeight = Math.max(badgeSize, 14 + nameH + roleH);
  }

  // End side: INVOICE title + #InvoiceNumber + Status Pill
  let endY = y;
  endY += drawText(t('INVOICE', 'فاتورة رسمية'), endBlockX, endY, endBlockW, {
    size: 40,
    weight: 800,
    color: ink,
    align: 'end',
  });
  endY += 6;
  endY += drawText(`#${invoice.invoiceNumber}`, endBlockX, endY, endBlockW, {
    size: 22,
    weight: 700,
    color: slate,
    align: 'end',
    ltr: true,
    family: monoFont,
  });
  endY += 14;

  const statusStyles: Record<
    BillingInvoice['status'],
    { bg: string; border: string; text: string; label: string }
  > = {
    paid: { bg: '#ecfdf5', border: '#6ee7b7', text: '#047857', label: t('PAID', 'مدفوعة') },
    pending: { bg: '#fffbeb', border: '#fcd34d', text: '#b45309', label: t('PENDING', 'قيد المراجعة') },
    rejected: { bg: '#fef2f2', border: '#fca5a5', text: '#b91c1c', label: t('REJECTED', 'مرفوضة') },
    cancelled: { bg: '#f1f5f9', border: '#cbd5e1', text: '#475569', label: t('CANCELLED', 'ملغاة') },
  };
  const st = statusStyles[invoice.status] || statusStyles.pending;
  ctx.font = `800 19px ${font}`;
  const pillW = Math.max(128, Math.ceil(ctx.measureText(st.label).width) + 48);
  const pillH = 44;
  const pillX = ar ? endBlockX : endBlockX + endBlockW - pillW;
  roundBox(pillX, endY, pillW, pillH, st.bg, st.border, 999, 2);
  drawText(st.label, pillX, endY + 10, pillW, {
    size: 19,
    weight: 800,
    color: st.text,
    align: 'center',
  });
  endY += pillH;

  y += Math.max(brandBlockHeight, endY - y) + 34;
  ctx.fillStyle = line;
  ctx.fillRect(PAD, y, WIDTH, 2);
  y += 34;

  // ── 2. Party Cards: Issued By & Billed To ──
  const customerRoleLabel =
    invoice.subscriberRole === 'ADMIN'
      ? t('Workspace Administrator', 'مسؤول مساحة عمل (Admin)')
      : t('Workspace Subscriber', 'حساب مستخدم');
  const parties = [
    {
      heading: t('ISSUED BY', 'صادرة من'),
      name: brand.brandName,
      sub1: brand.roleLabel,
      sub2: brand.email || '',
    },
    {
      heading: t('BILLED TO', 'فاتورة إلى'),
      name: invoice.customer?.name || invoice.customer?.email || invoice.subscriberId,
      sub1: customerRoleLabel,
      sub2: invoice.customer?.email || '',
    },
  ];

  const partyGap = 28;
  const partyW = (WIDTH - partyGap) / 2;
  const measurePartyHeight = (p: (typeof parties)[number]) => {
    let h = 52;
    ctx.font = `700 18px ${font}`;
    h += wrapLines(p.heading, partyW - 56).length * 27 + 10;
    ctx.font = `800 26px ${font}`;
    h += wrapLines(p.name, partyW - 56).length * 38 + 6;
    if (p.sub1) {
      ctx.font = `500 20px ${font}`;
      h += wrapLines(p.sub1, partyW - 56).length * 30 + 4;
    }
    if (p.sub2) {
      ctx.font = `500 19px ${font}`;
      h += wrapLines(p.sub2, partyW - 56).length * 28;
    }
    return h;
  };
  const partyH = Math.max(198, ...parties.map(measurePartyHeight));

  parties.forEach((p, idx) => {
    const cardX = ar
      ? idx === 0
        ? PAD + partyW + partyGap
        : PAD
      : idx === 0
      ? PAD
      : PAD + partyW + partyGap;
    roundBox(cardX, y, partyW, partyH, softFill, line, 16, 2);
    let innerY = y + 24;
    innerY +=
      drawText(p.heading, cardX + 28, innerY, partyW - 56, {
        size: 18,
        weight: 700,
        color: muted,
        align: 'start',
      }) + 10;
    innerY +=
      drawText(p.name, cardX + 28, innerY, partyW - 56, {
        size: 26,
        weight: 800,
        color: ink,
        align: 'start',
      }) + 6;
    if (p.sub1) {
      innerY +=
        drawText(p.sub1, cardX + 28, innerY, partyW - 56, {
          size: 20,
          weight: 500,
          color: slate,
          align: 'start',
        }) + 4;
    }
    if (p.sub2) {
      drawText(p.sub2, cardX + 28, innerY, partyW - 56, {
        size: 19,
        weight: 500,
        color: muted,
        align: 'start',
        ltr: p.sub2.includes('@'),
      });
    }
  });
  y += partyH + 26;

  // ── 3. Metadata Strip Card (4 Columns with Dividers) ──
  const paymentMethodValue =
    invoice.paymentMethod ||
    (invoice.paymentType === 'wallet'
      ? t('From Wallet', 'من المحفظة')
      : t('Direct Pay', 'دفع مباشر'));
  const metadata = [
    [t('ISSUE DATE', 'تاريخ الإصدار'), date(invoice.issuedAt), false],
    [t('PAID DATE', 'تاريخ السداد'), invoice.paidAt ? date(invoice.paidAt) : '—', false],
    [t('PAYMENT METHOD', 'طريقة الدفع'), paymentMethodValue, /^[A-Za-z0-9\s._-]+$/.test(paymentMethodValue)],
    [t('CURRENCY', 'العملة'), invoice.currency || 'USD', true],
  ] as const;

  const metaColW = WIDTH / 4;
  let metaH = 110;
  metadata.forEach(([, val]) => {
    ctx.font = `700 22px ${font}`;
    const needed = 66 + wrapLines(val, metaColW - 44).length * 33;
    if (needed > metaH) metaH = needed;
  });

  roundBox(PAD, y, WIDTH, metaH, '#ffffff', line, 16, 2);
  metadata.forEach(([label, val, forceLtr], idx) => {
    const colX = ar ? PAD + (3 - idx) * metaColW : PAD + idx * metaColW;
    if (idx > 0) {
      const divX = ar ? colX + metaColW : colX;
      ctx.fillStyle = line;
      ctx.fillRect(divX, y + 18, 2, metaH - 36);
    }
    drawText(label, colX + 22, y + 20, metaColW - 44, {
      size: 17,
      weight: 700,
      color: muted,
      align: 'start',
    });
    drawText(val, colX + 22, y + 54, metaColW - 44, {
      size: 22,
      weight: 700,
      color: ink,
      align: 'start',
      ltr: forceLtr,
    });
  });
  y += metaH + 30;

  // ── 4. Line Items Table ──
  drawTableHeader();
  const items = invoice.items?.length
    ? invoice.items
    : [
        {
          description: { en: 'Billing Item', ar: 'بند فوترة' },
          quantity: 1,
          unitPrice: invoice.total,
          total: invoice.total,
        },
      ];

  items.forEach((item, index) => {
    const primaryDesc = pick(item.description);
    const creditParts: string[] = [];
    if ((item.credits ?? 0) > 0) {
      creditParts.push(`+${(item.credits ?? 0).toLocaleString('en-US')} ${t('AI Credits', 'رصيد ذكاء اصطناعي')}`);
    }
    if ((item.emailCredits ?? 0) > 0) {
      creditParts.push(`+${(item.emailCredits ?? 0).toLocaleString('en-US')} ${t('Email Credits', 'رصيد بريد')}`);
    }
    const creditLine = creditParts.join(' · ');

    const col0 = getColumnRect(0);
    const col1 = getColumnRect(1);
    const col2 = getColumnRect(2);
    const col3 = getColumnRect(3);

    ctx.font = `700 22px ${font}`;
    const descRows = wrapLines(primaryDesc, col0.width);
    ctx.font = `600 19px ${font}`;
    const creditRows = creditLine ? wrapLines(creditLine, col0.width) : [];
    ctx.font = `600 21px ${font}`;
    const qtyRows = wrapLines(String(item.quantity ?? 1), col1.width);
    const unitRows = wrapLines(money(item.unitPrice ?? 0, invoice.currency), col2.width);
    ctx.font = `700 22px ${font}`;
    const amtRows = wrapLines(money(item.total ?? 0, invoice.currency), col3.width);

    const descHeight = descRows.length * 33 + (creditRows.length ? 6 + creditRows.length * 28 : 0);
    const maxOtherHeight = Math.max(qtyRows.length, unitRows.length, amtRows.length) * 33;
    const rowH = Math.max(86, Math.max(descHeight, maxOtherHeight) + 40);

    ensureRoom(rowH + 10, true);

    const isLastRow = index === items.length - 1;
    if (isLastRow) {
      roundBox(PAD, y, WIDTH, rowH, index % 2 === 1 ? softFill : '#ffffff', line, [0, 0, 16, 16], 2);
    } else {
      ctx.fillStyle = index % 2 === 1 ? softFill : '#ffffff';
      ctx.fillRect(PAD, y, WIDTH, rowH);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.strokeRect(PAD, y, WIDTH, rowH);
    }

    const contentTop = y + 20;
    const usedDescH = drawText(primaryDesc, col0.x, contentTop, col0.width, {
      size: 22,
      weight: 700,
      color: ink,
      align: 'start',
    });
    if (creditLine) {
      drawText(creditLine, col0.x, contentTop + usedDescH + 4, col0.width, {
        size: 19,
        weight: 600,
        color: '#4f46e5',
        align: 'start',
      });
    }

    drawText(String(item.quantity ?? 1), col1.x, contentTop, col1.width, {
      size: 21,
      weight: 600,
      color: slate,
      align: 'center',
      ltr: true,
    });
    drawText(money(item.unitPrice ?? 0, invoice.currency), col2.x, contentTop, col2.width, {
      size: 21,
      weight: 600,
      color: slate,
      align: 'end',
      ltr: true,
    });
    drawText(money(item.total ?? 0, invoice.currency), col3.x, contentTop, col3.width, {
      size: 22,
      weight: 700,
      color: ink,
      align: 'end',
      ltr: true,
    });

    y += rowH;
  });

  y += 34;

  // ── 5. Executive Summary Card (End) & Reference / Notes Card (Start) ──
  const summaryW = 680;
  const notesGap = 40;
  const notesW = WIDTH - summaryW - notesGap;
  const summaryX = ar ? PAD : PAD + WIDTH - summaryW;
  const notesX = ar ? PAD + summaryW + notesGap : PAD;

  const subtotalLabel = t('Subtotal', 'المجموع الفرعي');
  const subtotalText = money(invoice.subtotal ?? invoice.total, invoice.currency);
  const hasDiscount = (invoice.discount ?? 0) > 0;
  const discountLabel = `${t('Discount', 'الخصم')}${invoice.couponCode ? ` (${invoice.couponCode})` : ''}`;
  const discountText = `-${money(invoice.discount ?? 0, invoice.currency)}`;
  const totalLabel = t('Total due', 'إجمالي المستحق');
  const totalText = money(invoice.total, invoice.currency);
  const hasWalletDeduction = invoice.paymentType === 'wallet' && invoice.walletCharged !== undefined;
  const walletLabel = t('Deducted from Wallet', 'تم الخصم من المحفظة');
  const walletText = hasWalletDeduction
    ? money(invoice.walletCharged!, invoice.walletCurrency || 'EUR')
    : '';

  const cardPad = 28;
  const cardInnerX = summaryX + cardPad;
  const cardInnerW = summaryW - cardPad * 2;
  const highlightInnerPadX = 22;
  const highlightInnerW = cardInnerW - highlightInnerPadX * 2;

  // Pre-measure exact summary card height so background card wraps all rows cleanly
  const subH = layoutKeyValueRow(subtotalLabel, subtotalText, cardInnerX, 0, cardInnerW, {
    labelSize: 21,
    labelWeight: 600,
    labelColor: slate,
    valSize: 22,
    valWeight: 700,
    valColor: ink,
  });
  const discH = hasDiscount
    ? layoutKeyValueRow(discountLabel, discountText, cardInnerX, 0, cardInnerW, {
        labelSize: 21,
        labelWeight: 600,
        labelColor: '#059669',
        valSize: 22,
        valWeight: 700,
        valColor: '#059669',
      })
    : 0;
  const totInnerH = layoutKeyValueRow(totalLabel, totalText, cardInnerX + highlightInnerPadX, 0, highlightInnerW, {
    labelSize: 23,
    labelWeight: 800,
    labelColor: ink,
    valSize: 26,
    valWeight: 800,
    valColor: accent,
  });
  const totBoxH = totInnerH + 34;
  const walInnerH = hasWalletDeduction
    ? layoutKeyValueRow(walletLabel, walletText, cardInnerX + highlightInnerPadX, 0, highlightInnerW, {
        labelSize: 19,
        labelWeight: 700,
        labelColor: '#047857',
        valSize: 20,
        valWeight: 800,
        valColor: '#047857',
      })
    : 0;
  const walBoxH = hasWalletDeduction ? walInnerH + 26 : 0;

  const summaryCardH =
    cardPad +
    subH +
    18 +
    (hasDiscount ? 16 + discH + 18 : 0) +
    6 +
    totBoxH +
    (hasWalletDeduction ? 14 + walBoxH : 0) +
    cardPad;

  ensureRoom(summaryCardH + 30, false);

  const footerSectionTop = y;

  // Draw Reference / Notes on Start Side (with clean LTR isolation for transaction IDs)
  let noteY = footerSectionTop + 4;
  if (invoice.transactionId || invoice.note) {
    let notesCardH = 44;
    if (invoice.transactionId) {
      ctx.font = `700 17px ${font}`;
      notesCardH += 26;
      ctx.font = `700 20px ${monoFont}`;
      notesCardH += wrapLines(invoice.transactionId, notesW - 48).length * 30 + (invoice.note ? 16 : 0);
    }
    if (invoice.note) {
      ctx.font = `700 17px ${font}`;
      notesCardH += 26;
      ctx.font = `500 19px ${font}`;
      notesCardH += wrapLines(invoice.note, notesW - 48).length * 28;
    }
    roundBox(notesX, footerSectionTop, notesW, notesCardH, softFill, line, 16, 2);
    noteY = footerSectionTop + 22;
    if (invoice.transactionId) {
      noteY +=
        drawText(t('REFERENCE ID', 'رقم المرجع'), notesX + 24, noteY, notesW - 48, {
          size: 17,
          weight: 700,
          color: muted,
          align: 'start',
        }) + 4;
      noteY +=
        drawText(invoice.transactionId, notesX + 24, noteY, notesW - 48, {
          size: 20,
          weight: 700,
          color: ink,
          align: 'start',
          ltr: true,
          family: monoFont,
        }) + 14;
    }
    if (invoice.note) {
      noteY +=
        drawText(t('NOTE', 'ملاحظة'), notesX + 24, noteY, notesW - 48, {
          size: 17,
          weight: 700,
          color: muted,
          align: 'start',
        }) + 4;
      noteY += drawText(invoice.note, notesX + 24, noteY, notesW - 48, {
        size: 19,
        weight: 500,
        color: slate,
        align: 'start',
      });
    }
    noteY = footerSectionTop + notesCardH;
  }

  // Draw Summary Card on End Side
  roundBox(summaryX, footerSectionTop, summaryW, summaryCardH, '#ffffff', line, 18, 2);
  let sumY = footerSectionTop + cardPad;

  sumY += layoutKeyValueRow(subtotalLabel, subtotalText, cardInnerX, sumY, cardInnerW, {
    labelSize: 21,
    labelWeight: 600,
    labelColor: slate,
    valSize: 22,
    valWeight: 700,
    valColor: ink,
    draw: true,
  });
  sumY += 16;
  ctx.fillStyle = line;
  ctx.fillRect(cardInnerX, sumY, cardInnerW, 2);
  sumY += 18;

  if (hasDiscount) {
    sumY += layoutKeyValueRow(discountLabel, discountText, cardInnerX, sumY, cardInnerW, {
      labelSize: 21,
      labelWeight: 600,
      labelColor: '#059669',
      valSize: 22,
      valWeight: 700,
      valColor: '#059669',
      draw: true,
    });
    sumY += 16;
    ctx.fillStyle = line;
    ctx.fillRect(cardInnerX, sumY, cardInnerW, 2);
    sumY += 18;
  }

  // Highlighted Total Due Box
  roundBox(cardInnerX, sumY, cardInnerW, totBoxH, accentSoft, accentBorder, 14, 2);
  layoutKeyValueRow(
    totalLabel,
    totalText,
    cardInnerX + highlightInnerPadX,
    sumY + 17,
    highlightInnerW,
    {
      labelSize: 23,
      labelWeight: 800,
      labelColor: ink,
      valSize: 26,
      valWeight: 800,
      valColor: accent,
      draw: true,
    },
  );
  sumY += totBoxH;

  // Optional Wallet Deduction Badge Box
  if (hasWalletDeduction) {
    sumY += 14;
    roundBox(cardInnerX, sumY, cardInnerW, walBoxH, '#ecfdf5', '#a7f3d0', 12, 2);
    layoutKeyValueRow(
      walletLabel,
      walletText,
      cardInnerX + highlightInnerPadX,
      sumY + 13,
      highlightInnerW,
      {
        labelSize: 19,
        labelWeight: 700,
        labelColor: '#047857',
        valSize: 20,
        valWeight: 800,
        valColor: '#047857',
        draw: true,
      },
    );
    sumY += walBoxH;
  }

  y = Math.max(noteY, footerSectionTop + summaryCardH) + 20;

  // ── 6. Page Footers ──
  pages.forEach((page, index) => {
    ctx = page.getContext('2d')!;
    ctx.fillStyle = line;
    ctx.fillRect(PAD, H - 124, WIDTH, 2);
    const footStartW = WIDTH * 0.58;
    const footEndW = WIDTH * 0.38;
    const footStartX = ar ? PAD + WIDTH - footStartW : PAD;
    const footEndX = ar ? PAD : PAD + WIDTH - footEndW;
    drawText(
      brand.email ? `${brand.brandName}  ·  ${brand.email}` : brand.brandName,
      footStartX,
      H - 94,
      footStartW,
      { size: 18, weight: 600, color: muted, align: 'start' },
    );
    drawText(
      `${invoice.invoiceNumber}  ·  ${index + 1} / ${pages.length}`,
      footEndX,
      H - 94,
      footEndW,
      { size: 18, weight: 600, color: muted, align: 'end', ltr: true, family: monoFont },
    );
  });

  const url = URL.createObjectURL(encodePdf(pages));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${invoice.invoiceNumber}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
