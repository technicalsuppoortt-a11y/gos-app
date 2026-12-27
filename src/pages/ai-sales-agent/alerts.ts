/** Alerts on this salesperson's own devices when a visitor calls, also while the page is closed. */
import type { Language } from '../../store/slices/uiSlice';
import { deviceAlerts } from '../../utils/deviceAlerts';
import { askDesk } from './desk';
import { readDevice } from './device';

export type AlertDevice = { id: string; name: string; at: string };
export type AlertList = { key: string; devices: AlertDevice[] };
/** `home`: an iPhone or iPad gives alerts only to a page that is on its Home Screen. */
export type AlertsHere = 'ready' | 'home' | 'blocked' | 'none';

export function alertsHere(): AlertsHere {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!can) return readDevice().ios && !window.matchMedia('(display-mode: standalone)').matches ? 'home' : 'none';
  return Notification.permission === 'denied' ? 'blocked' : 'ready';
}

const ask = (act: string, data: object = {}) => askDesk<AlertList>('alerts', { act, ...data });
export const listAlerts = () => ask('list');
export const testAlert = () => ask('test');

const keyBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), letter => letter.charCodeAt(0));
/** The name the server gives this browser. It says which row in the list is "this device". */
export async function thisDevice(): Promise<string> {
  try {
    const alerts = await deviceAlerts();
    if (!alerts) return '';
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(alerts.endpoint));
    return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 40);
  } catch { return ''; }
}

/** Has to run on a press, because browsers only then show their question. */
export async function turnOnAlerts(key: string, language: Language): Promise<AlertList> {
  if (await Notification.requestPermission() !== 'granted') throw new Error('blocked');
  const worker = await navigator.serviceWorker.getRegistration() ?? await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(key) };
  const alerts = await worker.pushManager.subscribe(options).catch(async () => {
    // An address made with another key, such as on a test site, has to go first.
    await (await worker.pushManager.getSubscription())?.unsubscribe();
    return worker.pushManager.subscribe(options);
  });
  return ask('on', { device: alerts.toJSON(), name: readDevice().label, language });
}
export async function turnOffAlerts(id: string): Promise<AlertList> {
  if (id === await thisDevice()) await (await deviceAlerts())?.unsubscribe().catch(() => undefined);
  return ask('off', { id });
}
