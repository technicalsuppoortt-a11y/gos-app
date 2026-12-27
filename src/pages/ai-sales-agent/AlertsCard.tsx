import { useEffect, useState } from 'react';
import { BellRing, Loader2, Smartphone, X } from 'lucide-react';
import { alertsHere, listAlerts, testAlert, thisDevice, turnOffAlerts, turnOnAlerts, type AlertList } from './alerts';
import { useCopy } from './copy';
import { deskError } from './deskText';

/** Alerts on this person's own phone or computer, so a call reaches them with the page closed. */
export function AlertsCard() {
  const { t, language } = useCopy();
  const [list, setList] = useState<AlertList | null>(null);
  const [mine, setMine] = useState('');
  const [here, setHere] = useState(alertsHere);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  useEffect(() => {
    let open = true;
    Promise.all([listAlerts(), thisDevice()]).then(([answer, id]) => { if (open) { setList(answer); setMine(id); } }).catch(() => undefined);
    return () => { open = false; };
  }, []);
  if (!list) return null;

  const isOn = Boolean(mine) && here === 'ready' && list.devices.some(device => device.id === mine);
  const run = async (what: string, action: () => Promise<AlertList>, done = '') => {
    setBusy(what);
    setNote(null);
    try {
      setList(await action());
      if (done) setNote({ bad: false, text: done });
    } catch (error) {
      setNote({ bad: true, text: alertsHere() === 'blocked' || (error as Error).message === 'blocked' ? '' : deskError(error, t) });
    } finally { setMine(await thisDevice()); setHere(alertsHere()); setBusy(''); }
  };
  return (
    <section className="sac-card sdk-alerts">
      <div className="sdk-alerts-head">
        <span className="sdk-avatar" aria-hidden="true"><BellRing size={18} /></span>
        <div>
          <h2>{t('Alerts on your phone', 'تنبيهات على هاتفك')}</h2>
          <p>{isOn ? t('While you are Available, this device gets an alert when a visitor calls, even with the page closed.', 'طالما حالتك متاح، يصلك تنبيه على هذا الجهاز عند اتصال زائر، حتى والصفحة مغلقة.') : t('Get an alert when a visitor calls, even with this page closed. Turn it on from the phone you carry with you.', 'يصلك تنبيه عند اتصال زائر، حتى والصفحة مغلقة. فعّله من الهاتف الذي تحمله معك.')}</p>
        </div>
        {isOn ? <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void run('test', testAlert, t('Sent. It appears in a few seconds.', 'تم الإرسال. سيظهر خلال ثوانٍ.'))}>{busy === 'test' && <Loader2 size={15} className="sac-spin" />}{t('Send a test', 'أرسل تجربة')}</button>
          : here === 'ready' && <button type="button" className="sac-primary" disabled={Boolean(busy)} onClick={() => void run('on', () => turnOnAlerts(list.key, language))}>{busy === 'on' ? <Loader2 size={16} className="sac-spin" /> : <Smartphone size={16} />}{t('Turn on for this device', 'فعّلها على هذا الجهاز')}</button>}
      </div>
      {here === 'home' && <p className="sdk-info">{t('On an iPhone or iPad, first add this page to your Home Screen: press Share, then "Add to Home Screen". Open Upklick from its new icon and turn alerts on there. It needs iOS 16.4 or later.', 'على iPhone أو iPad، أضف هذه الصفحة أولًا إلى الشاشة الرئيسية: اضغط مشاركة ثم "إضافة إلى الشاشة الرئيسية". افتح Upklick من أيقونته الجديدة وفعّل التنبيهات من هناك. يتطلب iOS 16.4 أو أحدث.')}</p>}
      {here === 'blocked' && <p className="sdk-info">{t('Notifications are blocked for this site. Allow them in your browser settings, then reload the page.', 'الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات المتصفح ثم أعد تحميل الصفحة.')}</p>}
      {here === 'none' && <p className="sdk-info">{t('This browser cannot get alerts. Open the page in Chrome, Edge, Firefox or Safari.', 'هذا المتصفح لا يدعم التنبيهات. افتح الصفحة في Chrome أو Edge أو Firefox أو Safari.')}</p>}
      {note?.text && <p className={note.bad ? 'sac-error' : 'sdk-info'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
      {list.devices.length > 0 && <ul className="sdk-devices">{list.devices.map(device => <li key={device.id}>
        <Smartphone size={15} /><bdi>{device.name}</bdi>{device.id === mine && <small>{t('This device', 'هذا الجهاز')}</small>}
        <button type="button" className="sdk-icon" aria-label={t('Stop alerts on {name}', 'أوقف التنبيهات على {name}', { name: device.name })} disabled={Boolean(busy)} onClick={() => void run(device.id, () => turnOffAlerts(device.id))}>{busy === device.id ? <Loader2 size={15} className="sac-spin" /> : <X size={15} />}</button>
      </li>)}</ul>}
    </section>
  );
}
