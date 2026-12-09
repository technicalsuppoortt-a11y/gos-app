import { createPortal } from 'react-dom';
import { useRef, useState } from 'react';
import { Coins, FolderOutput } from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { exportTemplateToAdminBusinessAssets } from '../../backend/adminBusinessAssets';
import { saveGeneralTemplatePricing } from '../../backend/templateOwnership';
import { backendError } from '../../backend/firebase';
import { TEMPLATE_CURRENCIES, templatePrice } from '../../backend/templatePricing';
import { useHubCopy } from './hub-copy';
import { AdminSelect } from './AdminSelect';
import { LiveDialog } from './AdminLiveUI';
import type { ManagedTemplate } from './managed-template';

import { showToast } from '../../utils/toast';

export function TemplateCommerceTools({ template, editable, general, save }: { template: ManagedTemplate; editable: boolean; general: boolean; save: (value: ManagedTemplate) => Promise<unknown> }) {
  const c = useHubCopy(), uid = useSelector((s: RootState) => s.auth.user?.id || ''), role = useSelector((s: RootState) => s.auth.role);
  const [mode, setMode] = useState<'pricing' | 'export'>(), [name, setName] = useState(template.name);
  const [type, setType] = useState(template.pricingType || 'free'), [price, setPrice] = useState(String(template.price || '')), [currency, setCurrency] = useState(template.currency || 'USD');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), lock = useRef(false);
  async function submit() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      if (mode === 'export') await exportTemplateToAdminBusinessAssets({ adminUid: uid, template, customName: name.trim(), targetKind: template.category === 'Funnels' ? 'funnel' : template.category === 'Forms' ? 'form' : template.category === 'Landing Pages' ? 'landing' : 'website', sourceScope: general ? 'super_admin' : 'admin' });
      else {
        if (type === 'paid' && (!Number.isFinite(Number(price)) || Number(price) < 0.01 || Number(price) > 1000000)) throw new Error(c('invalidPrice'));
        const value = { pricingType: type as 'free' | 'paid', price: type === 'paid' ? Math.round(Number(price) * 100) / 100 : 0, currency };
        if (general) await saveGeneralTemplatePricing(template.id, value);
        else { const result = await save({ ...template, ...value }); if (typeof result === 'string' && result) throw new Error(result); }
      }
      setMode(undefined);
      showToast.success(c('saved'));
    } catch (cause) { setError(backendError(cause)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <span className="hub-row-tools">
    {(editable || general) && <button className="alm-icon-button" aria-label={c('pricing')} title={c('pricing')} onClick={() => { setType(template.pricingType || 'free'); setPrice(String(templatePrice(template) || '')); setCurrency(template.currency || 'USD'); setMode('pricing'); setError(''); }}><Coins size={15}/></button>}
    {role === 'ADMIN' && (editable || general) && ['Funnels', 'Websites', 'Forms', 'Landing Pages'].includes(template.category) && <button className="alm-icon-button" aria-label={c('export')} title={c('export')} onClick={() => { setMode('export'); setName(template.name); setError(''); }}><FolderOutput size={15}/></button>}
    {mode && createPortal(<LiveDialog title={c(mode === 'export' ? 'export' : 'pricing')} subtitle={template.name} alert={error} close={() => !busy && setMode(undefined)} footer={<><button className="alm-button" disabled={busy} onClick={() => setMode(undefined)}>{c('cancel')}</button><button className="alm-button primary" disabled={busy || mode === 'export' && !name.trim()} onClick={() => void submit()}>{c('save')}</button></>}><div className={mode === 'pricing' ? 'hub-checkout hub-pricing' : 'hub-checkout'}>
      {mode === 'export' ? <><p>{c('exportNote')}</p><label>{c('title')}<input maxLength={180} value={name} onChange={e => setName(e.target.value)}/></label></> : <>
        <p className="hub-pricing-scope">{general ? c('pricingScope') : c('pricing')}</p>
        <div className="hub-pricing-segments" role="group" aria-label={c('pricing')}>{(['free', 'paid'] as const).map(option => <button type="button" key={option} disabled={busy} aria-pressed={type === option} onClick={() => setType(option)}>{c(option)}</button>)}</div>        {type === 'paid' && <><label>{c('price')}<input type="number" min="0.01" max="1000000" step="0.01" value={price} onChange={e => setPrice(e.target.value)}/></label><AdminSelect label={c('currency')} value={currency} onChange={setCurrency} options={TEMPLATE_CURRENCIES.map(value => ({ value, label: value }))}/></>}
      </>}
    </div></LiveDialog>, document.body)}
  </span>;
}
