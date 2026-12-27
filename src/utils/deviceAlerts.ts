/** This browser's own address for alerts, or null when it never asked for one. */
export async function deviceAlerts(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const worker = await navigator.serviceWorker.getRegistration();
  return worker?.pushManager.getSubscription() ?? null;
}
/** On signing out: the next person on this device must not see the alerts of the last one. The server drops the address by itself. */
export async function endDeviceAlerts() {
  const stop = deviceAlerts().then(alerts => alerts?.unsubscribe()).catch(() => undefined);
  await Promise.race([stop, new Promise(done => setTimeout(done, 1500))]);
}
