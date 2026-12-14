import { CRMActionBoundary } from './CRMActions';
import { useCRMActions } from './useCRMActions';
import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { X, Upload } from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { addLead, savePipeline } from '../../store/slices/crmSlice';
import { colors, makeLead, owners, parseCSV, sources, stageIds, type Pipeline } from './model';
import { readMembers } from '../booking/model';
import { dispatchGosCRM, archiveGosPipeline, importGosCRMContacts } from '../../backend/gosCRM';
import { CustomSelect } from './CRMPrimitives';
import { useSupportRouting } from '../../backend/supportRouting';
import { useCurrency } from '../../context/CurrencyContext';
import { SUPPORTED_CURRENCIES } from '../../utils/currency';

export function Dialog({ title, children, close, wide = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  useUILanguage();
  const ref = useRef<HTMLDivElement>(null);
  const onEscape = useEffectEvent(close);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => [...(ref.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]') ?? [])].filter(el => !el.hasAttribute('disabled'));
    focusable()[0]?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
      if (e.key === 'Tab') { const items = focusable(); const first = items[0], last = items.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
    };
    document.addEventListener('keydown', handler);
    return () => { document.removeEventListener('keydown', handler); previous?.focus(); };
  }, []);
  return <div className="crm2-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) close(); }}><div className="crm-dialog" style={wide ? { width: 'min(1100px, 95vw)' } : undefined} ref={ref} role="dialog" aria-modal="true" aria-label={translateText(title)}><div className="crm-dialog-head"><h2>{localizeNode(title)}</h2><button onClick={close} aria-label={translateText("Close dialog")}><X size={18}/></button></div>{localizeNode(children)}</div></div>;
}

export function AddLeadDialog({ pipeline, initialStage, close, created }: { pipeline: Pipeline; initialStage: string; close: () => void; created: (id: string) => void }) {
  useUILanguage();
  const actions = useCRMActions();
  const { members: supportWorkspaceMembers, manualAssign, routeRecord } = useSupportRouting();
  const { currency: activeCurrency } = useCurrency(); const currencySymbol = SUPPORTED_CURRENCIES.find(item => item.code === activeCurrency)?.symbol || activeCurrency;
  const dispatch = (action: Parameters<typeof dispatchGosCRM>[0]) => actions.run(() => dispatchGosCRM(action)); const [error, setError] = useState(''); const [saving, setSaving] = useState(false); const leads = useSelector((s: RootState) => s.crm.leads);
  return <CRMActionBoundary busy={actions.busy}><Dialog title={translateText("Add a new lead")} close={() => { if (!actions.busy) close(); }}><form onSubmit={async e => {
    e.preventDefault(); if (saving) return; const data = new FormData(e.currentTarget); const name = String(data.get('name')).trim(), email = String(data.get('email')).trim();
    if (!name) return setError('Enter a contact name.');
    if (leads.some(l => l.email.toLowerCase() === email.toLowerCase())) return setError('A contact with this email already exists.');
    const stage = pipeline.stages.find(s => s.id === data.get('stage'))!.id;
    const lead = makeLead({ name, email, phone: String(data.get('phone')), company: String(data.get('company')), owner: String(data.get('owner')), source: String(data.get('source')), value: Number(data.get('value')), currency: activeCurrency, pipelineId: pipeline.id, stage, lifecycleStage: stage, tags: String(data.get('tags')).split(',').map(s => s.trim()).filter(Boolean) });
    setSaving(true); try { const saved = await dispatch(addLead(lead)); if (saved) { if (saved.owner && saved.owner !== 'Unassigned') { const matched = supportWorkspaceMembers.find(m => m.name.trim().toLowerCase() === saved.owner.trim().toLowerCase()); void manualAssign({ leadId: saved.id, customerName: saved.name, customerEmail: saved.email, customerPhone: saved.phone, channel: saved.source, agent: { id: matched?.authUid || matched?.id || saved.owner, name: matched?.name || saved.owner, email: matched?.email, role: matched?.role } }); } else { void routeRecord({ trigger: 'new_lead', leadId: saved.id, customerName: saved.name, customerEmail: saved.email, customerPhone: saved.phone, channel: saved.source }); } created(saved.id); } } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  }}><div className="crm-form-grid"><label>{translateText("Name")}<input name="name" required placeholder={translateText("Sarah Chen")}/></label><label>{translateText("Email")}<input name="email" type="email" required placeholder={translateText("sarah@company.com")}/></label><label>{translateText("Phone")}<input name="phone" type="tel" placeholder={translateText("+20 …")}/></label><label>{translateText("Company")}<input name="company" placeholder={translateText("Company name")}/></label><label>{translateText("Source")}<CustomSelect name="source" options={sources.map(s => ({ value: s, label: s }))} /></label><label>{translateText("Owner")}<CustomSelect name="owner" defaultValue="Unassigned" options={[...new Set(['Unassigned', ...supportWorkspaceMembers.filter(m => m.active !== false && m.name).map(m => m.name), ...owners, ...readMembers().map(m => m.name), ...leads.map(l => l.owner)])].filter(Boolean).map(s => ({ value: s, label: s === 'Unassigned' ? translateText('Unassigned (Auto-Route)') : s }))} /></label><label>{translateText("Stage")}<CustomSelect name="stage" defaultValue={initialStage} options={pipeline.stages.map(s => ({ value: s.id, label: s.label }))} /></label><label>{translateText("Deal value")} ({currencySymbol})<input name="value" type="number" min="0" step="0.01" defaultValue="0" required/></label><label className="crm-span">{translateText("Tags")}<input name="tags" placeholder={translateText("Coaching, High Intent")}/></label>{localizeNode(error && <p className="crm-error crm-span" role="alert">{localizeNode(error)}</p>)}</div><div className="crm-dialog-footer"><button type="button" className="crm2-btn-secondary" onClick={close}>{translateText("Cancel")}</button><button className="crm2-btn-primary" disabled={saving}>{saving ? translateText("Creating…") : translateText("Create lead")}</button></div></form></Dialog></CRMActionBoundary>;
}

export function SettingsDialog({ pipeline, close, notify, onQA }: { pipeline: Pipeline; close: () => void; notify: (text: string) => void; onQA?: () => void }) {
  useUILanguage();
  const actions = useCRMActions();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canDelete = useSelector((s: RootState) => s.crm.pipelines.filter(item => !item.archived).length > 1 && !s.crm.leads.some(lead => (lead.pipelineId || 'main') === pipeline.id));
  const dispatch = (action: Parameters<typeof dispatchGosCRM>[0]) => dispatchGosCRM(action); const [draft, setDraft] = useState<Pipeline>(structuredClone(pipeline));
  if (confirmDelete) return <CRMActionBoundary busy={actions.busy}><Dialog title="Delete pipeline?" close={() => { if (!actions.busy) setConfirmDelete(false); }}><div className="crm-dialog-content"><p>{translateText("Remove ")}{pipeline.name}{translateText(" from the workspace? It will be archived and its data retained. Move its contacts first and keep at least one active pipeline.")}</p></div><div className="crm-dialog-footer"><button className="crm2-btn-secondary" onClick={() => setConfirmDelete(false)}>{translateText("Cancel")}</button><button className="crm-delete-button" disabled={!canDelete} onClick={() => actions.run(async () => { if (!canDelete) return; const archived = await archiveGosPipeline(pipeline.id); if (archived) { notify('Pipeline archived.'); close(); } })}>{translateText("Archive pipeline")}</button></div></Dialog></CRMActionBoundary>;
  return <CRMActionBoundary busy={actions.busy}><Dialog title={translateText("Pipeline settings")} close={() => { if (!actions.busy) close(); }}><form onSubmit={e => { e.preventDefault(); void actions.run(async () => { await dispatch(savePipeline({ ...draft, name: draft.name.trim(), stages: draft.stages.map(s => ({ ...s, label: s.label.trim() })) })); notify('Pipeline settings saved.'); close(); }); }}><div className="crm-dialog-content"><label className="crm-field">{translateText("Pipeline name")}<input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label><p className="crm-muted">{translateText("Customize your stages, colors and order. Removed stages use the closest available stage.")}</p><div className="crm-stage-settings">{localizeNode(draft.stages.map((stage, i) => <div key={stage.id}><input aria-label={translateText(`Color for ${stage.label}`)} type="color" value={stage.color} onChange={e => setDraft({ ...draft, stages: draft.stages.map((s, n) => n === i ? { ...s, color: e.target.value } : s) })}/><input required aria-label={translateText(`Stage ${i + 1} name`)} value={stage.label} onChange={e => setDraft({ ...draft, stages: draft.stages.map((s, n) => n === i ? { ...s, label: e.target.value } : s) })}/><button type="button" disabled={i === 0} aria-label={translateText(`Move ${stage.label} up`)} onClick={() => { const stages = [...draft.stages]; [stages[i - 1], stages[i]] = [stages[i], stages[i - 1]]; setDraft({ ...draft, stages }); }}>↑</button><button type="button" disabled={i === draft.stages.length - 1} aria-label={translateText(`Move ${stage.label} down`)} onClick={() => { const stages = [...draft.stages]; [stages[i + 1], stages[i]] = [stages[i], stages[i + 1]]; setDraft({ ...draft, stages }); }}>↓</button><button type="button" disabled={draft.stages.length === 1} aria-label={translateText(`Remove ${stage.label}`)} onClick={() => setDraft({ ...draft, stages: draft.stages.filter(s => s.id !== stage.id) })}><X size={14}/></button></div>))}</div><button type="button" className="crm2-btn-secondary" disabled={draft.stages.length === stageIds.length} onClick={() => { const id = stageIds.find(id => !draft.stages.some(s => s.id === id))!; setDraft({ ...draft, stages: [...draft.stages, { id, label: 'New stage', color: colors[draft.stages.length] }] }); }}>{translateText("+ Add stage")}</button></div><div className="crm-dialog-footer"><button type="button" className="crm2-btn-secondary" onClick={close}>{translateText("Cancel")}</button>{onQA && <button type="button" className="crm2-btn-secondary" onClick={onQA}>API QA · 42 requests</button>}<button type="button" className="crm-delete-button" onClick={() => setConfirmDelete(true)}>{translateText("Delete Pipeline")}</button><button className="crm2-btn-primary" disabled={!draft.name.trim() || draft.stages.some(s => !s.label.trim())}>{translateText("Save changes")}</button></div></form></Dialog></CRMActionBoundary>;
}

export function ImportDialog({ pipeline, close, notify }: { pipeline: Pipeline; close: () => void; notify: (text: string) => void }) {
  useUILanguage();
  const importingRef = useRef(false);
  const [importing, setImporting] = useState(false);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [duplicates, setDuplicates] = useState('skip');
  const [error, setError] = useState('');
  const [csvText, setCSVText] = useState('');
  const [fileName, setFileName] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const fields = ['name', 'email', 'phone', 'company', 'source', 'owner', 'value', 'tags', 'notes'];
  function loadCSV(text: string, name = 'Pasted CSV') {
    setRows([]); setMapping({}); setError(''); setFileName(name); setCSVText(text);
    try {
      const data = parseCSV(text);
      if (data.length < 2) throw new Error('The CSV needs a header and at least one contact.');
      if (data.some(row => row.length !== data[0].length)) throw new Error('Each row must have the same number of columns as the header.');
      setRows(data);
      setMapping(Object.fromEntries(fields.map(field => {
        const index = data[0].findIndex(header => header.trim().toLowerCase().replace(/[ _-]/g, '') === field);
        return [field, index < 0 ? '' : String(index)];
      })));
    } catch (err) { setError((err as Error).message); }
  }
  async function runImport() {
    if (importingRef.current) return;
    if (!mapping.name || !mapping.email) return setError('Map both name and email fields.');
    const columns = Object.values(mapping).filter(value => value !== '');
    if (new Set(columns).size !== columns.length) return setError('Map each column to only one field.');
    importingRef.current = true;
    setImporting(true);
    setError('');
    setProgress({ done: 0, total: rows.length - 1 });
    try {
      const numericMapping = Object.fromEntries(
        Object.entries(mapping)
          .filter(([, value]) => value !== '')
          .map(([key, value]) => [key, Number(value)]),
      );
      const result = await importGosCRMContacts({
        rows,
        mapping: numericMapping,
        pipelineId: pipeline.id,
        duplicates: duplicates === 'update' ? 'update' : 'skip',
        onProgress: (done, total) => setProgress({ done, total }),
      });
      if (result.added === 0 && result.updated === 0 && result.skipped > 0) {
        notify(`All ${result.skipped} contacts were skipped (already exist in this pipeline or invalid email). Choose "Update mapped fields" to update them.`);
      } else {
        notify(`Import complete: ${result.added} added, ${result.updated} updated, ${result.skipped} skipped.`);
      }
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import contacts. Please try again.');
    } finally {
      importingRef.current = false;
      setImporting(false);
      setProgress(null);
    }
  }
  return <Dialog title={translateText("Import contacts from CSV")} close={() => { if (!importing) close(); }}><div className="crm-dialog-content">
    <label className="crm-upload"><Upload size={24}/><b>{fileName || translateText("Choose a CSV file")}</b><span>{translateText("Name and email are required. Maximum 5 MB.")}</span><input type="file" disabled={importing} accept=".csv,text/csv" onChange={async e => {
      const file = e.target.files?.[0]; if (!file) return;
      if (file.size > 5 * 1024 * 1024) { setRows([]); setError('Choose a file smaller than 5 MB.'); return; }
      loadCSV(await file.text(), file.name);
    }}/></label>
    <label className="crm-field">{translateText("Paste CSV")}<textarea className="crm-note-input" disabled={importing} aria-label={translateText("Paste CSV")} rows={4} value={csvText} onChange={e => loadCSV(e.target.value)}/></label>
    {rows.length > 0 && <><p>{rows.length - 1}{translateText(" rows · Map your columns")}</p><div className="crm-form-grid">{fields.map(field => <label key={field}>{field}{['name', 'email'].includes(field) && ' *'}<CustomSelect value={mapping[field] ?? ''} onChange={val => setMapping({ ...mapping, [field]: val })} options={[{ value: '', label: 'Ignore column' }, ...rows[0].map((header, i) => ({ value: String(i), label: header || 'Column ' + (i + 1) }))]}/></label>)}</div>
    <label className="crm-field">{translateText("Duplicate email handling")}<CustomSelect value={duplicates} onChange={setDuplicates} options={[{ value: 'skip', label: 'Skip existing contacts' }, { value: 'update', label: 'Update mapped fields of existing contacts' }]}/></label></>}
    {error && <p className="crm-error" role="alert">{error}</p>}
    </div><div className="crm-dialog-footer"><button className="crm2-btn-secondary" disabled={importing} onClick={close}>{translateText("Cancel")}</button><button className="crm2-btn-primary" disabled={rows.length < 2 || importing} onClick={runImport}>{progress ? `${translateText("Importing")} ${progress.done}/${progress.total}…` : translateText("Import contacts")}</button></div></Dialog>;
}
