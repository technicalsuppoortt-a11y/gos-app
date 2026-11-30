import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lightbulb, Sparkles, XCircle } from 'lucide-react';
import { translateText } from '../../i18n/display';

/**
 * Module-level registry ensuring each AI response message animates its typewriter/streaming
 * reveal strictly once per message ID across drawer re-opens, tab switches, or re-renders.
 */
const completedStreamIds = new Set<string>();

export function markMessageAlreadyStreamed(id: string): void {
  if (id) completedStreamIds.add(id);
}

export function stripMarkdownForPlainText(raw: string): string {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type StatusTone = 'ok' | 'danger' | 'warn' | 'neutral';

interface SubItem {
  label?: string;
  value: string;
  tone: StatusTone;
}

interface NumberedRow {
  num: number;
  label?: string;
  value: string;
  tone: StatusTone;
  subItems: SubItem[];
}

interface BulletRow {
  lead?: string;
  body: string;
}

type ExecutiveBlock =
  | { kind: 'intro'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; title: string; isTakeaway: boolean }
  | { kind: 'numbered'; items: NumberedRow[] }
  | { kind: 'bullets'; items: BulletRow[]; isTakeaway: boolean };

function cleanInlineMarkers(input: string): string {
  return input
    .replace(/^#{1,6}\s*/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function renderInlineFormatted(text: string): React.ReactNode {
  const cleaned = text.replace(/`([^`]+)`/g, '$1');
  const parts = cleaned.split(/(\*\*[^*]+\*\*|__[^_]+__)/g);
  if (parts.length === 1) return cleanInlineMarkers(cleaned);
  return parts.map((segment, idx) => {
    if (
      (segment.startsWith('**') && segment.endsWith('**')) ||
      (segment.startsWith('__') && segment.endsWith('__'))
    ) {
      return (
        <strong key={idx} className="auk-exec-inline-strong">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{segment.replace(/\*\*/g, '').replace(/__/g, '')}</React.Fragment>;
  });
}

function detectStatusTone(value: string): StatusTone {
  const v = value.toLowerCase();
  if (
    /(خطأ|فشل|منتهي|منتهية|متأخر|متأخرة|غير متصل|معطل|error|failed|unreachable|expired|overdue|offline|fout|mislukt|fehler|abgelaufen)/i.test(
      v,
    )
  ) {
    return 'danger';
  }
  if (
    /(ستنتهي|قريبة من الانتهاء|تنبيه|تحذير|تحتاج مراجعة|expiring|warning|attention|soon|waarschuwing|binnenkort|warnung|bald)/i.test(
      v,
    )
  ) {
    return 'warn';
  }
  if (
    /(^|\s)(صحية|سليم|سليمة|يعمل بشكل طبيعي|متصل|مؤكد|healthy|verified|operational|ok|gezond|actief|gesund|verifiziert)(\s|[.!،,]|$)/i.test(
      v,
    )
  ) {
    return 'ok';
  }
  return 'neutral';
}

function isTakeawayHeading(title: string): boolean {
  return /(نصائح|توصيات|خطوات عملية|إجراءات مقترحة|الخلاصة|أهم النقاط|recommend|takeaway|actionable|next step|practical tip|key insight|aanbeveling|actiepunt|praktische tip|empfehlung|nächste schritte|praxistipp)/i.test(
    title,
  );
}

function splitKeyAndValue(raw: string): { label?: string; value: string } {
  const boldColon = raw.match(/^\*\*([^*]+)\*\*\s*[:：-]\s*(.*)$/);
  if (boldColon) {
    return {
      label: cleanInlineMarkers(boldColon[1]),
      value: boldColon[2].trim(),
    };
  }
  const boldLeadOnly = raw.match(/^\*\*([^*]+)\*\*[:：]?\s*$/);
  if (boldLeadOnly) {
    return {
      label: cleanInlineMarkers(boldLeadOnly[1]),
      value: '',
    };
  }
  const plainColon = raw.match(/^([^:：]{2,48})\s*[:：]\s*(.+)$/);
  if (plainColon && !/^https?$/i.test(plainColon[1].trim())) {
    return {
      label: cleanInlineMarkers(plainColon[1]),
      value: plainColon[2].trim(),
    };
  }
  return { value: raw.trim() };
}

function splitBulletLead(raw: string): BulletRow {
  const boldLead = raw.match(/^\*\*([^*]+)\*\*\s*[:：-]?\s*(.*)$/);
  if (boldLead) {
    return {
      lead: cleanInlineMarkers(boldLead[1]),
      body: boldLead[2].trim(),
    };
  }
  const colonLead = raw.match(/^([^:：]{2,42})\s*[:：]\s*(.+)$/);
  if (colonLead && !/^https?$/i.test(colonLead[1].trim())) {
    return {
      lead: cleanInlineMarkers(colonLead[1]),
      body: colonLead[2].trim(),
    };
  }
  return { body: raw.trim() };
}

export function parseExecutiveBlocks(rawText: string): ExecutiveBlock[] {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n');

  const blocks: ExecutiveBlock[] = [];
  let activeNumbered: NumberedRow[] | null = null;
  let activeBullets: { items: BulletRow[]; isTakeaway: boolean } | null = null;
  let inTakeawaySection = false;
  let seenContent = false;

  const flushNumbered = () => {
    if (activeNumbered && activeNumbered.length > 0) {
      blocks.push({ kind: 'numbered', items: activeNumbered });
    }
    activeNumbered = null;
  };

  const flushBullets = () => {
    if (activeBullets && activeBullets.items.length > 0) {
      blocks.push({
        kind: 'bullets',
        items: activeBullets.items,
        isTakeaway: activeBullets.isTakeaway,
      });
    }
    activeBullets = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      // Blank line ends top-level bullet lists; if a numbered list is followed by a heading or paragraph, flush it
      flushBullets();
      const nextNonEmpty = lines.slice(i + 1).find(l => l.trim().length > 0)?.trim() || '';
      if (!/^\d+[.)]\s+/.test(nextNonEmpty)) {
        flushNumbered();
      }
      continue;
    }

    // Horizontal rules
    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushNumbered();
      flushBullets();
      continue;
    }

    // Markdown heading (### Heading) OR standalone bold heading (**نصائح عملية:**)
    const mdHeading = trimmed.match(/^#{1,6}\s+(.+)$/);
    const boldHeading =
      !mdHeading &&
      /^(\*\*[^*]+\*\*[:：]?|[^0-9•*-][^:：]{2,40}[:：])$/.test(trimmed) &&
      isTakeawayHeading(trimmed);

    if (mdHeading || boldHeading) {
      flushNumbered();
      flushBullets();
      const titleText = cleanInlineMarkers((mdHeading ? mdHeading[1] : trimmed).replace(/[:：]\s*$/, ''));
      inTakeawaySection = isTakeawayHeading(titleText);
      blocks.push({
        kind: 'heading',
        title: titleText,
        isTakeaway: inTakeawaySection,
      });
      seenContent = true;
      continue;
    }

    // Numbered item: 1. **...**: ...
    const numMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (numMatch) {
      flushBullets();
      inTakeawaySection = false;
      if (!activeNumbered) activeNumbered = [];
      const parsed = splitKeyAndValue(numMatch[2]);
      activeNumbered.push({
        num: Number(numMatch[1]),
        label: parsed.label,
        value: parsed.value,
        tone: detectStatusTone(parsed.value),
        subItems: [],
      });
      seenContent = true;
      continue;
    }

    // Bullet item: - ... or • ... or * ...
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      const content = bulletMatch[1].trim();
      // Attach as sub-item if we are inside an active numbered item (e.g., item 6 Lead Sources or item 7 System Health)
      if (activeNumbered && activeNumbered.length > 0 && !inTakeawaySection) {
        const currentParent = activeNumbered[activeNumbered.length - 1];
        const subParsed = splitKeyAndValue(content);
        currentParent.subItems.push({
          label: subParsed.label,
          value: subParsed.value,
          tone: detectStatusTone(subParsed.value || content),
        });
        continue;
      }

      flushNumbered();
      if (!activeBullets) {
        activeBullets = { items: [], isTakeaway: inTakeawaySection };
      }
      activeBullets.items.push(splitBulletLead(content));
      seenContent = true;
      continue;
    }

    // Regular paragraph / intro line
    flushNumbered();
    flushBullets();
    if (!seenContent) {
      blocks.push({ kind: 'intro', text: trimmed });
    } else {
      blocks.push({ kind: 'paragraph', text: trimmed });
    }
    seenContent = true;
  }

  flushNumbered();
  flushBullets();

  // Merge consecutive takeaway heading + takeaway bullets into a cohesive visual group
  return blocks;
}

export const AskUpklickThinkingCard: React.FC<{ isDeepReport?: boolean }> = ({ isDeepReport }) => {
  return (
    <div className="auk-thinking-card" role="status" aria-live="polite">
      <div className="auk-thinking-head">
        <span className="auk-thinking-orb" aria-hidden="true">
          <Sparkles size={14} />
        </span>
        <div className="auk-thinking-copy">
          <strong>
            {isDeepReport
              ? translateText('Compiling 30-day executive report…')
              : translateText('Analyzing live workspace data…')}
          </strong>
          <span>{translateText('Reading real-time metrics, subscriptions, and activity')}</span>
        </div>
      </div>
      <div className="auk-shimmer-stack" aria-hidden="true">
        <span className="auk-shimmer-line is-w90" />
        <span className="auk-shimmer-line is-w75" />
        <span className="auk-shimmer-grid">
          <span className="auk-shimmer-tile" />
          <span className="auk-shimmer-tile" />
        </span>
        <span className="auk-shimmer-line is-w60" />
      </div>
    </div>
  );
};

interface AskUpklickResponseProps {
  messageId: string;
  text: string;
  animateOnce?: boolean;
  onAnimationComplete?: (messageId: string) => void;
}

export const AskUpklickResponse: React.FC<AskUpklickResponseProps> = ({
  messageId,
  text,
  animateOnce = false,
  onAnimationComplete,
}) => {
  const shouldStreamInitially = useMemo(() => {
    if (!animateOnce || !text) return false;
    if (completedStreamIds.has(messageId)) return false;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      completedStreamIds.add(messageId);
      return false;
    }
    return true;
  }, [messageId, animateOnce, text]);

  const [visibleChars, setVisibleChars] = useState<number>(() =>
    shouldStreamInitially ? 0 : text.length,
  );
  const [streaming, setStreaming] = useState<boolean>(shouldStreamInitially);

  useEffect(() => {
    if (!shouldStreamInitially) {
      completedStreamIds.add(messageId);
      setVisibleChars(text.length);
      setStreaming(false);
      return;
    }

    // Lock immediately so tab switches or re-mounts never re-trigger animation
    completedStreamIds.add(messageId);
    let current = Math.min(18, text.length);
    setVisibleChars(current);
    setStreaming(true);

    const total = text.length;
    // Complete streaming cleanly in ~1.0–1.4 seconds regardless of length
    const stepSize = Math.max(6, Math.ceil(total / 42));
    let rafId = 0;
    let lastTick = performance.now();

    const step = (now: number) => {
      if (now - lastTick >= 24) {
        lastTick = now;
        current = Math.min(total, current + stepSize);
        // Snap forward to next whitespace to avoid mid-word jitter
        while (current < total && !/\s/.test(text[current]) && current - lastTick < stepSize + 8) {
          current++;
          break;
        }
        setVisibleChars(current);
      }
      if (current < total) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setStreaming(false);
        onAnimationComplete?.(messageId);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      setVisibleChars(total);
      setStreaming(false);
    };
  }, [messageId, text, shouldStreamInitially]);

  const activeText = streaming ? text.slice(0, visibleChars) : text;
  const blocks = useMemo(() => parseExecutiveBlocks(activeText), [activeText]);

  const renderToneBadge = (tone: StatusTone, textVal: string) => {
    if (tone === 'neutral') return renderInlineFormatted(textVal);
    return (
      <span className={`auk-exec-status is-${tone}`}>
        {tone === 'ok' && <CheckCircle2 size={11} />}
        {tone === 'danger' && <XCircle size={11} />}
        {tone === 'warn' && <AlertTriangle size={11} />}
        <span>{cleanInlineMarkers(textVal)}</span>
      </span>
    );
  };

  // Group a takeaway heading with its immediately following takeaway bullets into one executive callout card
  const renderedElements: React.ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const next = blocks[i + 1];

    if (block.kind === 'heading' && block.isTakeaway && next?.kind === 'bullets') {
      renderedElements.push(
        <div key={`takeaway-${i}`} className="auk-takeaways-card">
          <div className="auk-takeaways-head">
            <Lightbulb size={13} />
            <strong>{block.title}</strong>
          </div>
          <ul className="auk-takeaways-list">
            {next.items.map((item, bIdx) => (
              <li key={bIdx}>
                <span className="auk-takeaway-dot" aria-hidden="true" />
                <div className="auk-takeaway-copy">
                  {item.lead && <strong>{item.lead}: </strong>}
                  <span>{renderInlineFormatted(item.body)}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>,
      );
      i++; // Skip consumed bullets block
      continue;
    }

    if (block.kind === 'intro') {
      renderedElements.push(
        <p key={`intro-${i}`} className="auk-exec-intro">
          {renderInlineFormatted(block.text)}
        </p>,
      );
      continue;
    }

    if (block.kind === 'paragraph') {
      renderedElements.push(
        <p key={`p-${i}`} className="auk-exec-para">
          {renderInlineFormatted(block.text)}
        </p>,
      );
      continue;
    }

    if (block.kind === 'heading') {
      renderedElements.push(
        <h4 key={`h-${i}`} className="auk-exec-heading">
          {block.title}
        </h4>,
      );
      continue;
    }

    if (block.kind === 'numbered') {
      renderedElements.push(
        <div key={`num-${i}`} className="auk-exec-numbered-list">
          {block.items.map(row => (
            <div key={row.num} className="auk-exec-num-card">
              <div className="auk-exec-num-top">
                <span className="auk-exec-num-badge">{row.num}</span>
                <div className="auk-exec-num-main">
                  {row.label && <strong className="auk-exec-num-label">{row.label}</strong>}
                  {row.value && (
                    <span className="auk-exec-num-val">
                      {row.tone !== 'neutral' && row.subItems.length === 0
                        ? renderToneBadge(row.tone, row.value)
                        : renderInlineFormatted(row.value)}
                    </span>
                  )}
                </div>
              </div>
              {row.subItems.length > 0 && (
                <div className="auk-exec-subitems">
                  {row.subItems.map((sub, sIdx) => (
                    <div key={sIdx} className="auk-exec-subitem">
                      {sub.label ? (
                        <>
                          <span className="auk-exec-sub-key">{sub.label}</span>
                          <span className="auk-exec-sub-val">
                            {renderToneBadge(sub.tone, sub.value)}
                          </span>
                        </>
                      ) : (
                        <span className="auk-exec-sub-val">{renderToneBadge(sub.tone, sub.value)}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>,
      );
      continue;
    }

    if (block.kind === 'bullets') {
      renderedElements.push(
        <ul
          key={`bul-${i}`}
          className={block.isTakeaway ? 'auk-takeaways-list is-standalone' : 'auk-exec-bullets'}
        >
          {block.items.map((item, bIdx) => (
            <li key={bIdx}>
              <span className="auk-exec-bullet-dot" aria-hidden="true" />
              <div>
                {item.lead && <strong className="auk-exec-inline-strong">{item.lead}: </strong>}
                <span>{renderInlineFormatted(item.body)}</span>
              </div>
            </li>
          ))}
        </ul>,
      );
    }
  }

  return (
    <div className="auk-exec-response" data-streaming={streaming ? 'true' : 'false'}>
      {renderedElements}
      {streaming && <span className="auk-stream-caret" aria-hidden="true" />}
    </div>
  );
};
