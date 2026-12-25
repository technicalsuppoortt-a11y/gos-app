/** What a visitor opened the link with. Links in ads open inside these apps, which can block the camera. */
const IN_APP: [RegExp, string][] = [
  [/Instagram/i, 'Instagram'],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook'],
  [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'],
  [/Snapchat/i, 'Snapchat'],
  [/LinkedInApp/i, 'LinkedIn'],
  [/\bLine\//i, 'LINE'],
  [/Twitter/i, 'X'],
];
const BROWSERS: [RegExp, string][] = [
  [/EdgA?\/|EdgiOS/, 'Edge'],
  [/OPR\/|OPT\//, 'Opera'],
  [/SamsungBrowser/, 'Samsung Internet'],
  [/Firefox\/|FxiOS/, 'Firefox'],
  [/CriOS|Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

export function readDevice(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  const ios = /iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && touchPoints > 1;
  const android = /Android/.test(ua);
  const system = /iPhone/.test(ua) ? 'iPhone' : ios ? 'iPad' : android ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const app = IN_APP.find(([pattern]) => pattern.test(ua))?.[1] ?? '';
  // Android marks a page that runs inside another app with "; wv".
  const inside = Boolean(app) || android && /; wv\)/.test(ua) || ios && !/Safari\//.test(ua);
  const browser = app || (inside ? 'In-app browser' : BROWSERS.find(([pattern]) => pattern.test(ua))?.[1] ?? 'Browser');
  return { system, app, inside, ios, android, label: `${system}, ${browser}` };
}

/** Android can hand the page over to Chrome. Apple has no dependable way, so iPhones get instructions. */
export function chromeLink(href: string) {
  const url = new URL(href);
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(':', '')};package=com.android.chrome;end`;
}
