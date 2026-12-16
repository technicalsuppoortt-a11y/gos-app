import { useUILanguage, translateText } from '../i18n/display';
import { useEffect, useId, useRef, useState } from 'react';
import type { BuilderSection } from './BuilderWorkspace';

export const defaultElementCode =
  '<div style="padding:24px;text-align:center;border:1px solid #e2e8f0;border-radius:12px">\n  <h2 style="margin:0 0 8px">Your custom HTML</h2>\n  <p style="margin:0;opacity:0.8">Add HTML, CSS, or JavaScript in the code editor.</p>\n</div>';

export function HtmlLiquidElement({
  item,
  isDark = false,
  language,
  editorMode = false,
  onAction,
}: {
  item: BuilderSection;
  isDark?: boolean;
  language?: string;
  editorMode?: boolean;
  onAction?: (item: BuilderSection) => void;
}) {
  useUILanguage();
  const instanceId = useId();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(140);

  const code = item.content.code ?? defaultElementCode;
  const isRtl =
    language?.startsWith('ar') ||
    /direction\s*:\s*rtl/i.test(item.styles.customCss || '') ||
    /[\u0600-\u06FF]/.test(code);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const fromThisFrame =
        event.source === frame.current?.contentWindow ||
        event.data?.frameId === instanceId;
      if (!fromThisFrame) return;

      if (
        event.data?.type === 'gos-code-height' &&
        Number.isFinite(event.data.height)
      ) {
        setHeight(Math.max(44, Math.min(16000, Math.ceil(event.data.height))));
        return;
      }

      if (
        event.data?.type === 'gos-code-action' &&
        !editorMode &&
        onAction
      ) {
        const actionType = String(event.data.action || item.content.destinationType || 'scroll').toLowerCase();
        const targetId = String(event.data.target || item.content.destination || '');

        if (actionType === 'next-step' || actionType === 'next step') {
          onAction({
            ...item,
            content: {
              ...item.content,
              destinationType: 'Next Step',
              ...(targetId ? { destination: targetId } : {}),
            },
          });
          return;
        }

        if (targetId) {
          const targetEl =
            document.querySelector(`[data-section-id="${CSS.escape(targetId)}"]`) ||
            document.getElementById(targetId);
          if (targetEl instanceof HTMLElement) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
          }
        }

        const fallbackForm = document.querySelector(
          'section[data-element-type="Form"], section[data-element-type="Booking"], section[data-element-type="Payment"], .fb-site-frame form, .fb-booking-widget',
        );
        if (fallbackForm instanceof HTMLElement) {
          fallbackForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }

        onAction(item);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [editorMode, instanceId, item, onAction]);

  const darkStyle = isDark
    ? 'html,body{background:transparent;color:#f1f5f9;}'
    : 'html,body{background:transparent;color:#0f172a;}';
  const fontStack = isRtl
    ? "'Cairo','Tajawal',system-ui,-apple-system,sans-serif"
    : "'Plus Jakarta Sans',Inter,system-ui,-apple-system,sans-serif";
  const safeId = JSON.stringify(instanceId);
  const srcDoc =
    `<!doctype html><html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}" class="${isDark ? 'dark' : ''}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Tajawal:wght@400;500;700&display=swap">` +
    `<style>html,body{margin:0;padding:0;overflow:hidden;font-family:${fontStack};-webkit-font-smoothing:antialiased}*{box-sizing:border-box}img{max-width:100%;display:block}button{font-family:inherit;cursor:pointer}${darkStyle}</style></head><body>` +
    code +
    `<script>(function(){var fid=${safeId};var send=function(){var h=Math.max(document.body?document.body.scrollHeight:0,document.body?Math.ceil(document.body.getBoundingClientRect().height):0);if(h>0){parent.postMessage({type:"gos-code-height",frameId:fid,height:h},"*");}};if(window.ResizeObserver&&document.body){new ResizeObserver(send).observe(document.body);}window.addEventListener("load",send);if(document.fonts&&document.fonts.ready){document.fonts.ready.then(send);}Array.prototype.forEach.call(document.querySelectorAll("img"),function(im){im.addEventListener("load",send);});setTimeout(send,60);setTimeout(send,250);setTimeout(send,700);document.addEventListener("click",function(e){var t=e.target&&e.target.closest?e.target.closest("[data-gos-action],a[href^='#']"):null;if(!t)return;var act=t.getAttribute("data-gos-action");if(!act&&t.tagName==="A"){act="scroll";}if(!act)return;e.preventDefault();parent.postMessage({type:"gos-code-action",frameId:fid,action:act,target:t.getAttribute("data-gos-target")||""},"*");});})();</script></body></html>`;

  return (
    <iframe
      ref={frame}
      className={`pf-code-frame ${isDark ? 'dark' : ''}`}
      title={editorMode ? translateText('HTML/Liquid output') : ''}
      sandbox="allow-scripts"
      scrolling="no"
      srcDoc={srcDoc}
      style={{ height, width: '100%', border: 0, display: 'block', overflow: 'hidden' }}
    />
  );
}
