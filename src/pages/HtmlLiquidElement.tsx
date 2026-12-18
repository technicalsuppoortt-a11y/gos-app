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
    ? "'Cairo','IBM Plex Sans Arabic','Tajawal',system-ui,-apple-system,sans-serif"
    : "'Plus Jakarta Sans','Outfit',Inter,system-ui,-apple-system,sans-serif";
  const safeId = JSON.stringify(instanceId);
  const motionCss =
    `@keyframes uk-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}` +
    `@keyframes uk-float-slow{0%,100%{transform:translateY(0) rotate(0deg)}50%{transform:translateY(-12px) rotate(1.5deg)}}` +
    `@keyframes uk-pulse-glow{0%,100%{opacity:.72;transform:scale(1)}50%{opacity:1;transform:scale(1.04)}}` +
    `@keyframes uk-shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}` +
    `@keyframes uk-gradient-shift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}` +
    `@keyframes uk-marquee{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}` +
    `@keyframes uk-spin-slow{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}` +
    `[data-reveal]{opacity:0;transition:opacity .7s cubic-bezier(.22,1,.36,1),transform .7s cubic-bezier(.22,1,.36,1),filter .7s ease;will-change:opacity,transform}` +
    `[data-reveal="fade-up"]{transform:translateY(24px)}` +
    `[data-reveal="scale-in"]{transform:scale(.94)}` +
    `[data-reveal="slide-start"]{transform:translateX(-24px)}` +
    `[dir="rtl"] [data-reveal="slide-start"]{transform:translateX(24px)}` +
    `[data-reveal="slide-end"]{transform:translateX(24px)}` +
    `[dir="rtl"] [data-reveal="slide-end"]{transform:translateX(-24px)}` +
    `[data-reveal="blur-in"]{filter:blur(7px);transform:translateY(14px)}` +
    `[data-reveal].uk-in{opacity:1!important;transform:none!important;filter:none!important}` +
    `[data-uk-panel]:not(.is-active){display:none!important}` +
    `[data-uk-item-cat].uk-hidden{display:none!important}` +
    `[data-uk-acc-body]{display:none}[data-uk-acc-item].is-open [data-uk-acc-body]{display:block}` +
    `@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}[data-reveal]{opacity:1!important;transform:none!important;filter:none!important}}`;
  const runtimeScript =
    `<script>(function(){var fid=${safeId};var send=function(){var docEl=document.documentElement;var body=document.body;var h=Math.max(body?body.scrollHeight:0,body?Math.ceil(body.getBoundingClientRect().height):0,docEl?Math.ceil(docEl.getBoundingClientRect().height):0);if(h>0){parent.postMessage({type:"gos-code-height",frameId:fid,height:h},"*");}};` +
    `if(window.ResizeObserver&&document.body){new ResizeObserver(send).observe(document.body);}if(window.MutationObserver&&document.body){new MutationObserver(send).observe(document.body,{childList:true,subtree:true,attributes:true});}window.addEventListener("load",send);window.addEventListener("resize",send);if(document.fonts&&document.fonts.ready){document.fonts.ready.then(send);}Array.prototype.forEach.call(document.querySelectorAll("img,iframe,video"),function(el){el.addEventListener("load",send);el.addEventListener("loadedmetadata",send);el.addEventListener("loadeddata",send);el.addEventListener("canplay",send);});setTimeout(send,60);setTimeout(send,250);setTimeout(send,700);setTimeout(send,1600);` +
    `var animCount=function(el){if(el.dataset.ukCounted)return;el.dataset.ukCounted="1";var raw=parseFloat(el.getAttribute("data-count-to")||"");if(!isFinite(raw))return;var pre=el.getAttribute("data-count-prefix")||"";var suf=el.getAttribute("data-count-suffix")||"";var dec=(String(el.getAttribute("data-count-to")||"").split(".")[1]||"").length;var start=performance.now();var dur=950;var step=function(now){var p=Math.min(1,(now-start)/dur);var e=1-Math.pow(1-p,3);var v=raw*e;el.textContent=pre+(dec>0?v.toFixed(dec):Math.round(v).toLocaleString())+suf;if(p<1)requestAnimationFrame(step);};requestAnimationFrame(step);};` +
    `var reveals=Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));var counters=Array.prototype.slice.call(document.querySelectorAll("[data-count-to]"));` +
    `var showEl=function(el,idx){var d=Math.min(500,parseInt(el.getAttribute("data-reveal-delay")||String(Math.min(idx*55,320)),10)||0);setTimeout(function(){el.classList.add("uk-in");},d);};` +
    `if(window.IntersectionObserver&&reveals.length){var io=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting){showEl(en.target,0);io.unobserve(en.target);}});},{threshold:0.05});reveals.forEach(function(el){io.observe(el);});}` +
    `setTimeout(function(){reveals.forEach(function(el,idx){if(!el.classList.contains("uk-in"))showEl(el,idx);});counters.forEach(animCount);send();},140);` +
    `document.addEventListener("click",function(e){var tab=e.target&&e.target.closest?e.target.closest("[data-uk-tab]"):null;if(tab){var wrap=tab.closest("[data-uk-tabs]")||document;var key=tab.getAttribute("data-uk-tab");wrap.querySelectorAll("[data-uk-tab]").forEach(function(b){b.classList.toggle("is-active",b.getAttribute("data-uk-tab")===key);});wrap.querySelectorAll("[data-uk-panel]").forEach(function(p){p.classList.toggle("is-active",p.getAttribute("data-uk-panel")===key);});setTimeout(send,30);return;}` +
    `var flt=e.target&&e.target.closest?e.target.closest("[data-uk-filter]"):null;if(flt){var grp=flt.closest("[data-uk-filter-group]")||document;var cat=flt.getAttribute("data-uk-filter")||"all";grp.querySelectorAll("[data-uk-filter]").forEach(function(b){b.classList.toggle("is-active",b===flt);});grp.querySelectorAll("[data-uk-item-cat]").forEach(function(it){var ic=it.getAttribute("data-uk-item-cat")||"";it.classList.toggle("uk-hidden",cat!=="all"&&ic!==cat);});setTimeout(send,30);return;}` +
    `var acc=e.target&&e.target.closest?e.target.closest("[data-uk-acc-trigger]"):null;if(acc){var item=acc.closest("[data-uk-acc-item]");if(item){item.classList.toggle("is-open");setTimeout(send,30);}return;}` +
    `var t=e.target&&e.target.closest?e.target.closest("[data-gos-action],a[href^='#']"):null;if(!t)return;var act=t.getAttribute("data-gos-action");if(!act&&t.tagName==="A"){act="scroll";}if(!act)return;e.preventDefault();parent.postMessage({type:"gos-code-action",frameId:fid,action:act,target:t.getAttribute("data-gos-target")||""},"*");});})();</script>`;
  const mediaCss =
    `video{max-width:100%;height:auto;display:block}` +
    `iframe{max-width:100%;border:0;display:block}` +
    `iframe:not([height]):not([style*="height"]){width:100%;aspect-ratio:16/9;min-height:240px}`;
  const srcDoc =
    `<!doctype html><html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}" class="${isDark ? 'dark' : ''}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Outfit:wght@500;600;700;800&family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700&family=Tajawal:wght@400;500;700&display=swap">` +
    `<style>html,body{margin:0;padding:0;overflow:hidden;font-family:${fontStack};-webkit-font-smoothing:antialiased}*{box-sizing:border-box}img{max-width:100%;display:block}button{font-family:inherit;cursor:pointer}${mediaCss}${darkStyle}${motionCss}</style></head><body>` +
    code +
    `${runtimeScript}</body></html>`;

  return (
    <iframe
      ref={frame}
      className={`pf-code-frame ${isDark ? 'dark' : ''}`}
      title={editorMode ? translateText('HTML/Liquid output') : translateText('Embedded content')}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope; clipboard-write; web-share"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      scrolling="no"
      srcDoc={srcDoc}
      style={{ height, width: '100%', border: 0, display: 'block', overflow: 'hidden' }}
    />
  );
}
