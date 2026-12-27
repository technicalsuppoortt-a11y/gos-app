// Network-only: authenticated workspace and payment responses must never be cached.
// Let the browser handle requests directly. Wrapping every request in
// respondWith(fetch(...)) only adds a second failure when the network is down.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Alerts from AI Sales Agent (functions/sales-desk-alerts.js). The words arrive ready in the person's own language.
const pause = time => new Promise(done => setTimeout(done, time));
// Which open pages ring by themselves. They are asked, because a page's address here stays the one it was first opened with.
const answers = page => new Promise(done => {
  const line = new MessageChannel();
  line.port1.onmessage = () => done(true);
  setTimeout(() => done(false), 500);
  page.postMessage({ type: 'sales-desk' }, [line.port2]);
});
async function desks() {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const there = await Promise.all(pages.map(answers));
  return pages.filter((page, at) => there[at]);
}
self.addEventListener('push', event => {
  let note = null;
  try { note = event.data.json(); } catch { /* Not one of ours. */ }
  if (!note || !note.title) return;
  event.waitUntil((async () => {
    const calling = note.type === 'call';
    // The page on the screen already rings by itself. Browsers want something shown for every alert, so it shows for a moment without a sound.
    const seen = note.type !== 'test' && (await desks()).some(page => page.visibilityState === 'visible');
    const quiet = seen || !calling && note.type !== 'test';
    const tag = `sales-${note.id}`;
    await self.registration.showNotification(note.title, {
      body: note.body || '', tag, lang: note.language, dir: note.language === 'ar' ? 'rtl' : 'ltr', icon: '/app-icon-192.png', badge: '/app-icon-192.png',
      data: { url: note.url }, silent: quiet, requireInteraction: calling && !seen, renotify: calling && !seen,
      ...(quiet ? {} : { vibrate: [400, 200, 400, 200, 400, 200, 400] }),
    });
    // The call is over for this person: the alert goes away by itself. A missed call stays.
    const lasts = seen || note.type === 'over' ? 0 : note.type === 'answered' ? 5000 : -1;
    if (lasts < 0) return;
    await pause(lasts);
    for (const shown of await self.registration.getNotifications({ tag })) shown.close();
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/dashboard', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const open = await desks();
    const page = open.find(row => row.visibilityState === 'visible') || open[0];
    // An open dashboard page rings on every one of its pages, and it may hold unsaved work, so it is not sent anywhere else.
    if (page) { try { await page.focus(); return; } catch { /* Opens a new one below. */ } }
    await self.clients.openWindow(url.href);
  })());
});
