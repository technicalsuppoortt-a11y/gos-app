import { useUILanguage, translateText } from '../i18n/display';
import { useEffect, useId, useRef, useState } from 'react';
import type { BuilderSection } from './BuilderWorkspace';

export const defaultElementCode =
  '<div style="padding:24px;text-align:center;border:1px solid #e2e8f0;border-radius:12px">\n  <h2 style="margin:0 0 8px">Your custom HTML</h2>\n  <p style="margin:0;opacity:0.8">Add HTML, CSS, or JavaScript in the code editor.</p>\n</div>';

export function HtmlLiquidElement({
  item,
  isDark = false,
}: {
  item: BuilderSection;
  isDark?: boolean;
}) {
  useUILanguage();
  const instanceId = useId();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(140);

  useEffect(() => {
    const resize = (event: MessageEvent) => {
      if (
        (event.source === frame.current?.contentWindow || event.data?.frameId === instanceId) &&
        event.data?.type === 'gos-code-height' &&
        Number.isFinite(event.data.height)
      ) {
        setHeight(Math.max(44, Math.min(5000, Math.ceil(event.data.height))));
      }
    };
    window.addEventListener('message', resize);
    return () => window.removeEventListener('message', resize);
  }, [instanceId]);

  const code = item.content.code ?? defaultElementCode;
  const darkStyle = isDark
    ? 'html,body{background:transparent;color:#f1f5f9;}'
    : 'html,body{background:transparent;color:#0f172a;}';
  const safeId = JSON.stringify(instanceId);
  const srcDoc =
    `<!doctype html><html class="${isDark ? 'dark' : ''}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;font-family:Inter,system-ui,-apple-system,sans-serif}*{box-sizing:border-box}${darkStyle}</style></head><body>` +
    code +
    `<script>(function(){var send=function(){parent.postMessage({type:"gos-code-height",frameId:${safeId},height:Math.max(document.body.scrollHeight,document.documentElement.scrollHeight)},"*");};new ResizeObserver(send).observe(document.body);window.addEventListener("load",send);setTimeout(send,50);})();</script></body></html>`;

  return (
    <iframe
      ref={frame}
      className={`pf-code-frame ${isDark ? 'dark' : ''}`}
      title={translateText('HTML/Liquid output')}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      style={{ height, width: '100%', border: 0, display: 'block' }}
    />
  );
}
