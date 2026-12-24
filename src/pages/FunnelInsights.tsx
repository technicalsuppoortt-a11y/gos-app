import { AssetAsyncButton } from './AssetAsyncButton';
import { motion } from 'framer-motion';
import { useWorkspaceMotion } from './WorkspaceMotion';
import { backendError, db } from '../backend/firebase';
import { showToast } from '../utils/toast';
import { LoaderCircle, Unplug } from 'lucide-react';
import { formatDisplayMessage, useUILanguage, localizeNode, translateText } from '../i18n/display';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { BarChart3, CalendarDays, Download, FileText, Globe, Monitor, Settings, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { AssetSearch, AssetSelect } from './AssetControls';
import { Modal } from './settings/kit';
import type { Asset } from './asset-model';
import { assetEvents, breakdown, downloadLeads, funnelLeads, funnelSeries, rangeFor } from './funnel-data';
import type { FunnelRange } from './funnel-data';
import { flushAssetWrites, useEntities } from '../backend/workspace';
import { validGoogle, validMeta } from '../backend/marketingTracking';
import type { BusinessEvent } from '../backend/metrics';
import type { CanonicalLead } from '../store/slices/crmSlice';
import type { RootState } from '../store';
const currentIso = () => new Date().toISOString();
function previousRange(range: FunnelRange): FunnelRange {
 const start=Date.parse(range.start+'T00:00:00Z'),end=Date.parse(range.end+'T00:00:00Z'),span=end-start+86400000;
 return {start:new Date(start-span).toISOString().slice(0,10),end:new Date(start-86400000).toISOString().slice(0,10)};
}
const growthOf=(current:number,previous:number)=>previous?Math.round((current-previous)/previous*100):current?100:0;

export function FunnelDateRange({range,change}:{range:FunnelRange;change:(range:FunnelRange)=>void}) {
  useUILanguage();
 const [preset,setPreset]=useState(()=>{const week=rangeFor(7),month=rangeFor(30);return range.start===week.start&&range.end===week.end?'Last 7 Days':range.start===month.start&&range.end===month.end?'Last 30 Days':'Custom Range';}),[custom,setCustom]=useState(false),[start,setStart]=useState(range.start),[end,setEnd]=useState(range.end),[error,setError]=useState('');
 return <div className="fn-date-range"><CalendarDays size={14}/><AssetSelect label="Performance date range" value={preset} options={['Last 30 Days','Last 7 Days','Custom Range']} onChange={value=>{if(value==='Custom Range'){setStart(range.start);setEnd(range.end);setCustom(true);}else{setPreset(value);change(rangeFor(value==='Last 7 Days'?7:30));}}}/>{localizeNode(preset==='Custom Range'&&<small>{localizeNode(range.start)} – {localizeNode(range.end)}</small>)}{localizeNode(custom&&<Modal title={translateText("Custom date range")} close={()=>setCustom(false)}><form className="aw-modal-body" onSubmit={event=>{event.preventDefault();const days=(Date.parse(end)-Date.parse(start))/86400000+1;if(!Number.isFinite(days)||days<1||days>366){setError('Choose an ordered date range of up to 366 days.');return;}change({start,end});setPreset('Custom Range');setCustom(false);setError('');}}><label>{translateText("Start date")}<input aria-label={translateText("Start date")} type="date" value={start} onChange={event=>setStart(event.target.value)} required/></label><label>{translateText("End date")}<input aria-label={translateText("End date")} type="date" value={end} onChange={event=>setEnd(event.target.value)} required/></label>{localizeNode(error&&<p role="alert" className="aw-error">{localizeNode(error)}</p>)}<footer><button type="button" className="aw-secondary" onClick={()=>setCustom(false)}>{translateText("Cancel")}</button><button className="aw-primary">{translateText("Apply range")}</button></footer></form></Modal>)}</div>;
}
export function FunnelPerformance({asset,range,change}:{asset:Asset;range:FunnelRange;change:(range:FunnelRange)=>void}) {
  const lang = useUILanguage();
  const { reveal, card } = useWorkspaceMotion();
 const events=useEntities<BusinessEvent>('events');
 const total=(rows:ReturnType<typeof funnelSeries>)=>({visitors:rows.reduce((sum,day)=>sum+day.views,0),leads:rows.reduce((sum,day)=>sum+day.conversions,0),bookings:rows.reduce((sum,day)=>sum+day.bookings,0)});
 const now=total(funnelSeries(asset,events,range)),before=total(funnelSeries(asset,events,previousRange(range)));
 const rate=(value:{visitors:number;leads:number})=>value.visitors?value.leads/value.visitors*100:0;
 const metrics=[{label:'Total Visitors',value:now.visitors.toLocaleString(lang),growth:growthOf(now.visitors,before.visitors),Icon:Users},{label:'Leads Generated',value:now.leads.toLocaleString(lang),growth:growthOf(now.leads,before.leads),Icon:FileText},{label:'Bookings',value:now.bookings.toLocaleString(lang),growth:growthOf(now.bookings,before.bookings),Icon:CalendarDays},{label:'Conversion Rate',value:rate(now).toFixed(1)+'%',growth:Math.round(rate(now)-rate(before)),Icon:BarChart3}];
 return <motion.section {...reveal} className="aw-panel aw-performance fn-performance"><header><BarChart3 size={18}/><h3>{translateText("Funnel Performance")}</h3><FunnelDateRange range={range} change={change}/></header><div className="aw-metrics">{localizeNode(metrics.map(({label,value,growth,Icon})=><motion.article {...card} key={label}><span><Icon size={21}/></span><div><p>{localizeNode(label)}</p><div className="aw-metric-value"><strong>{localizeNode(value)}</strong><em>{growth<0?'↓':'↑'} {localizeNode(Math.abs(growth))}%</em></div><small>{translateText("vs. previous period")}</small></div></motion.article>))}</div></motion.section>;
}
export function FunnelAnalytics({asset,range,change}:{asset:Asset;range:FunnelRange;change:(range:FunnelRange)=>void}) {
  const lang = useUILanguage();
  const { reveal } = useWorkspaceMotion();
 const events=useEntities<BusinessEvent>('events');
 const series=funnelSeries(asset,events,range),[hover,setHover]=useState(0),[views,setViews]=useState(true),[conversions,setConversions]=useState(true),selected=series[Math.min(hover,series.length-1)];
 const max=Math.max(1,...series.map(point=>Math.max(point.views,point.conversions)))*1.1;
 const scoped=assetEvents(asset,events,range),sources=breakdown(scoped,'source'),devices=breakdown(scoped,'device');
 const stepViews=(name:string,index:number)=>scoped.filter(event=>event.step?event.step===name:index===0&&['page.viewed','funnel.viewed','asset.viewed'].includes(event.type)).length;
 const line=(key:'views'|'conversions')=>series.map((point,index)=>(40+index*640/Math.max(1,series.length-1))+','+(162-point[key]/max*133)).join(' ');
 const visitors=series.reduce((sum,day)=>sum+day.views,0);
 return <div className="fn-analytics"><FunnelPerformance asset={asset} range={range} change={change}/><motion.section {...reveal} className="aw-panel fn-chart"><header><div><h3>{translateText("Views & conversions")}</h3><p>{localizeNode(selected.date)} · {localizeNode(selected.views)}{translateText(" views · ")}{localizeNode(selected.conversions)}{translateText(" conversions")}</p></div><div className="fn-chart-legend"><button aria-pressed={views} onClick={()=>setViews(!views)}><i/>{translateText("Views")}</button><button aria-pressed={conversions} onClick={()=>setConversions(!conversions)}><i/>{translateText("Conversions")}</button></div></header><svg viewBox="0 0 720 194" role="img" aria-label={translateText("Daily views and conversions chart")}>{localizeNode([0,1,2,3].map(index=><g key={index}><line x1="40" x2="680" y1={30+index*44} y2={30+index*44} stroke="var(--studio-border, #e2e8f0)" strokeDasharray="4 4"/><text x="5" y={34+index*44} fontSize="9" fill="var(--studio-muted, #94a3b8)">{localizeNode(Math.round(max*(1-index/3)))}</text></g>))}{localizeNode(views&&<polyline points={line('views')} fill="none" stroke="var(--brand-primary, #7C3AED)" strokeWidth="2.5"/>)}{localizeNode(conversions&&<polyline points={line('conversions')} fill="none" stroke="#22c5a3" strokeWidth="2.5"/>)}{localizeNode(series.map((point,index)=><rect key={point.date} x={32+index*640/Math.max(1,series.length-1)} y="20" width={Math.max(3,640/series.length)} height="150" fill="transparent" tabIndex={0} aria-label={translateText(point.date+': '+point.views+' views, '+point.conversions+' conversions')} onMouseEnter={()=>setHover(index)} onFocus={()=>setHover(index)}><title>{localizeNode(point.date+' · '+point.views+' views · '+point.conversions+' conversions')}</title></rect>))}<text x="40" y="187" fontSize="9" fill="var(--studio-muted, #94a3b8)">{localizeNode(range.start)}</text><text x="680" y="187" textAnchor="end" fontSize="9" fill="var(--studio-muted, #94a3b8)">{localizeNode(range.end)}</text></svg></motion.section><div className="fn-analytics-bottom"><section className="aw-panel fn-dropoff"><h3>{translateText("Step conversion & drop-off")}</h3>{localizeNode(asset.document.pages.map((page,index)=>{const count=stepViews(page.name,index),first=Math.max(1,stepViews(asset.document.pages[0]?.name??'',0)||visitors),previousCount=index?stepViews(asset.document.pages[index-1].name,index-1):count,ratio=Math.min(1,count/first);return <div key={page.id}><span>{localizeNode(index+1)}. {page.name}</span><b>{localizeNode(count.toLocaleString(lang))}</b><div className="fn-bar"><i style={{width:ratio*100+'%'}}/></div><small>{localizeNode(index?(previousCount?Math.max(0,Math.round((1-count/previousCount)*100))+'% drop-off':'No visits recorded'):(visitors?'100% of visitors':'No visits recorded'))}</small></div>;}))}</section><section className="aw-panel fn-sources"><h3>{translateText("Top traffic sources")}</h3>{localizeNode(sources.length?sources.map(({name,percent})=><div key={name}><Globe size={13}/><span>{localizeNode(name)}</span><b>{localizeNode(percent)}%</b><div className="fn-bar"><i style={{width:percent+'%'}}/></div></div>):<p className="text-xs text-slate-500">{translateText("No traffic sources recorded for this period.")}</p>)}</section><section className="aw-panel fn-devices"><h3>{translateText("Device breakdown")}</h3><div className="fn-device-ring"><b>{localizeNode(devices[0]?devices[0].percent+'%':'—')}<small>{localizeNode(devices[0]?.name??'No data')}</small></b></div>{localizeNode(devices.length?devices.map(({name,percent})=><p key={name}>{name.toLowerCase()==='mobile'?<Smartphone size={13}/>:<Monitor size={13}/>}{localizeNode(name+' ')}<b>{localizeNode(percent)}%</b></p>):<p>{translateText("No device data recorded.")}</p>)}</section></div></div>;
}
export function FunnelLeads({asset}:{asset:Asset}) {
  useUILanguage();
 const [search,setSearch]=useState(''),[tag,setTag]=useState('All tags'),[page,setPage]=useState(0),[selected,setSelected]=useState<string[]>([]);
 const leads=useEntities<CanonicalLead>('leads'),events=useEntities<BusinessEvent>('events');
 const rows=funnelLeads(asset,leads,events).filter(row=>(row.name+' '+row.email+' '+row.phone+' '+row.source+' '+row.step).toLowerCase().includes(search.toLowerCase())&&(tag==='All tags'||row.tag===tag)),visible=rows.slice(page*6,page*6+6),exported=selected.length?rows.filter(row=>selected.includes(row.id)):rows;
 return <section className="aw-panel fn-leads"><header><div><h3>{translateText("Captured leads ")}<span>({localizeNode(rows.length)})</span></h3><p>{translateText("Leads from this form")}</p></div></header><div className="aw-controls"><AssetSearch value={search} onChange={value=>{setSearch(value);setPage(0);}} placeholder={translateText("Search leads...")} shortcut/><AssetSelect label="Lead tag" value={tag} options={['All tags','New lead','Qualified','Booked']} onChange={value=>{setTag(value);setPage(0);}}/><button className="aw-secondary" disabled={!exported.length} onClick={()=>downloadLeads(exported,asset.id)}><Download size={14}/>{translateText("Export ")}{localizeNode(selected.length?'selected':'leads')}</button>{localizeNode((search||tag!=='All tags')&&<button className="aw-text-button" onClick={()=>{setSearch('');setTag('All tags');setPage(0);}}>{translateText("Clear filters")}</button>)}</div><div className="aw-table-wrap"><table><thead><tr><th className="text-center" style={{ width: 44 }}><input type="checkbox" aria-label={translateText("Select visible leads")} checked={!!visible.length&&visible.every(row=>selected.includes(row.id))} onChange={event=>setSelected(current=>event.target.checked?[...new Set([...current,...visible.map(row=>row.id)])]:current.filter(id=>!visible.some(row=>row.id===id)))}/></th>{localizeNode(['Name','Email','Phone','Step Captured','Source','Date','Tag'].map(label=><th key={label} className={['Phone', 'Source', 'Date', 'Tag'].includes(label) ? 'text-center' : 'text-start'}>{localizeNode(label)}</th>))}</tr></thead><tbody>{visible.map(row=><tr key={row.id}><td className="text-center"><input type="checkbox" aria-label={formatDisplayMessage('Select {{0}}', row.name)} checked={selected.includes(row.id)} onChange={event=>setSelected(current=>event.target.checked?[...current,row.id]:current.filter(id=>id!==row.id))}/></td><td className="text-start"><b>{row.name}</b></td><td className="text-start">{row.email}</td><td className="text-center">{row.phone}</td><td className="text-start">{row.step}</td><td className="text-center">{localizeNode(row.source)}</td><td className="text-center">{localizeNode(row.date)}</td><td className="text-center"><span className={'fn-tag mx-auto inline-block '+row.tag.toLowerCase().replace(' ','-')}>{localizeNode(row.tag)}</span></td></tr>)}</tbody></table></div>{localizeNode(!rows.length&&<div className="fn-no-results"><Users size={24}/><h3>{translateText(search||tag!=='All tags'?"No matching leads":"No leads captured yet")}</h3><p>{translateText(search||tag!=='All tags'?"Try another name, source, or tag.":"Leads appear here once visitors submit a form on this funnel.")}</p></div>)}<footer><span>{localizeNode(rows.length?Math.min(page*6+1,rows.length):0)}–{localizeNode(Math.min((page+1)*6,rows.length))}{translateText(" of ")}{localizeNode(rows.length)}{translateText(" leads")}</span><div><button className="aw-secondary" disabled={!page} onClick={()=>setPage(page-1)}>{translateText("Previous")}</button><button className="aw-secondary" disabled={(page+1)*6>=rows.length} onClick={()=>setPage(page+1)}>{translateText("Next")}</button></div></footer></section>;
}
const FUNNEL_INTEGRATION_TOOLS = [
  { key: 'meta-pixel', name: 'Meta Pixel', description: 'Measure ad conversions and retarget visitors.', icon: 'M', field: 'Meta Pixel ID', placeholder: '123456789012345' },
  { key: 'stripe', name: 'Stripe', description: 'Accept payments and track successful checkouts.', icon: 'S', field: 'Connected Stripe Account / Publishable Key', placeholder: 'pk_live_...' },
  { key: 'ga4', name: 'Google Analytics 4', description: 'Understand visitor behavior across every step.', icon: 'G', field: 'GA4 Measurement ID', placeholder: 'G-ABC123XYZ0' },
  { key: 'zapier', name: 'Zapier', description: 'Forward funnel lead & checkout events via webhook.', icon: 'Z', field: 'Zapier Webhook URL', placeholder: 'https://hooks.zapier.com/hooks/catch/...' },
  { key: 'mailchimp', name: 'Mailchimp', description: 'Sync captured funnel leads to your email audience.', icon: 'C', field: 'Audience / List Webhook or ID', placeholder: 'e.g. a1b2c3d4e5' },
] as const;

const LEGACY_SAMPLE_DEFAULTS = new Set([
  '928174620451',
  'FitZone workspace',
  'G-GOS1234567',
  'New lead → CRM',
  'fitness-coaching',
]);

export function FunnelIntegrations({
  asset,
  update,
}: {
  asset: Asset;
  update: (id: string, change: (asset: Asset) => Asset) => void | Promise<unknown>;
}) {
  useUILanguage();
  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id ?? '');
  const userId = useSelector((s: RootState) => s.auth.user?.id ?? '');
  const [config, setConfig] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Live Firebase state for workspace-level & funnel-level integrations
  const [fbWorkspaceIntegrations, setFbWorkspaceIntegrations] = useState<Record<string, { status?: string; account?: string; configuration?: string; enabled?: boolean }>>({});
  const [fbTracking, setFbTracking] = useState<{ enabled?: boolean; metaId?: string; googleId?: string; webhookUrl?: string }>({});
  const [fbStripeConnected, setFbStripeConnected] = useState<string>('');
  const [fbAssetIntegrations, setFbAssetIntegrations] = useState<Record<string, { enabled: boolean; configuration: string }>>({});

  useEffect(() => {
    if (!tenantId) return;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'tenants', tenantId, 'integrations'),
        snap => {
          const map: Record<string, { status?: string; account?: string; configuration?: string; enabled?: boolean }> = {};
          snap.docs.forEach(d => {
            map[d.id] = d.data() as { status?: string; account?: string; configuration?: string; enabled?: boolean };
          });
          setFbWorkspaceIntegrations(map);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'tenants', tenantId, 'preferences', 'marketingTracking'),
        snap => {
          setFbTracking((snap.exists() ? snap.data() : {}) as { enabled?: boolean; metaId?: string; googleId?: string; webhookUrl?: string });
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'tenants', tenantId, 'paymentMethods', 'config'),
        snap => {
          const methods = Array.isArray(snap.data()?.methods) ? snap.data()!.methods : [];
          const stripe = methods.find(
            (m: Record<string, unknown>) =>
              String(m?.provider || m?.id || '').toLowerCase() === 'stripe' &&
              m?.enabled === true &&
              String(m?.status || '').toLowerCase() === 'connected'
          );
          setFbStripeConnected(stripe ? String(stripe.account || stripe.name || 'Stripe Live') : '');
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'tenants', tenantId, 'assets', asset.id),
        snap => {
          const data = snap.data();
          if (data?.integrations && typeof data.integrations === 'object') {
            setFbAssetIntegrations(data.integrations as Record<string, { enabled: boolean; configuration: string }>);
          } else {
            setFbAssetIntegrations({});
          }
        },
        () => {}
      )
    );

    return () => unsubs.forEach(fn => fn());
  }, [tenantId, asset.id]);

  const resolveToolState = (tool: (typeof FUNNEL_INTEGRATION_TOOLS)[number]) => {
    const localEntry = asset.integrations?.[tool.name] ?? fbAssetIntegrations[tool.name];
    const cleanLocalCfg =
      localEntry?.configuration && !LEGACY_SAMPLE_DEFAULTS.has(localEntry.configuration.trim())
        ? localEntry.configuration.trim()
        : '';

    const wsDoc = fbWorkspaceIntegrations[`funnel_${asset.id}_${tool.key}`] ?? fbWorkspaceIntegrations[tool.key];
    const wsConnected =
      String(wsDoc?.status || '').toUpperCase() === 'CONNECTED' &&
      wsDoc?.enabled !== false &&
      Boolean(String(wsDoc?.configuration || wsDoc?.account || '').trim());
    const wsCfg = String(wsDoc?.configuration || wsDoc?.account || '').trim();

    let inheritedCfg = '';
    if (tool.key === 'meta-pixel' && fbTracking.enabled !== false && validMeta(String(fbTracking.metaId || ''))) {
      inheritedCfg = String(fbTracking.metaId).trim();
    } else if (tool.key === 'ga4' && fbTracking.enabled !== false && validGoogle(String(fbTracking.googleId || ''))) {
      inheritedCfg = String(fbTracking.googleId).trim();
    } else if (tool.key === 'stripe' && fbStripeConnected) {
      inheritedCfg = fbStripeConnected;
    }

    const explicitlyDisabled = localEntry?.enabled === false;
    const effectiveConfig = cleanLocalCfg || (wsConnected ? wsCfg : '') || (!explicitlyDisabled ? inheritedCfg : '');
    const isConnected = !explicitlyDisabled && Boolean(effectiveConfig) && (localEntry?.enabled === true || wsConnected || Boolean(inheritedCfg));

    return { isConnected, configuration: effectiveConfig };
  };

  const activeTool = FUNNEL_INTEGRATION_TOOLS.find(tool => tool.name === config);

  const persistIntegration = async (tool: (typeof FUNNEL_INTEGRATION_TOOLS)[number], enabled: boolean, configuration: string) => {
    const cleanConfig = configuration.trim();
    const isConnected = enabled && Boolean(cleanConfig);
    await update(asset.id, current => ({
      ...current,
      updated: new Date().toISOString(),
      integrations: {
        ...(current.integrations || {}),
        [tool.name]: { enabled: isConnected, configuration: isConnected ? cleanConfig : '' },
      },
    }));
    await flushAssetWrites();
    if (tenantId) {
      const nowIso = currentIso();
      await setDoc(
        doc(db, 'tenants', tenantId, 'integrations', `funnel_${asset.id}_${tool.key}`),
        {
          provider: tool.key,
          name: `${tool.name} (${asset.name})`,
          category: 'Funnel Integration',
          funnelId: asset.id,
          status: isConnected ? 'CONNECTED' : 'NOT_CONNECTED',
          enabled: isConnected,
          configuration: isConnected ? cleanConfig : '',
          account: isConnected ? cleanConfig : '',
          updatedAt: nowIso,
          updatedBy: userId,
        },
        { merge: true }
      );
    }
  };

  const connectedCount = FUNNEL_INTEGRATION_TOOLS.filter(t => resolveToolState(t).isConnected).length;

  return (
    <section className="fn-integrations">
      <header>
        <div>
          <h3>{translateText('Connected tools')}</h3>
          <p>{translateText('Connect live tracking pixels, payment gateways, and automation webhooks for this funnel.')}</p>
        </div>
        <span className="fn-demo">
          {connectedCount} / {FUNNEL_INTEGRATION_TOOLS.length} {translateText('Connected')}
        </span>
      </header>
      <div className="fn-integration-grid">
        {localizeNode(
          FUNNEL_INTEGRATION_TOOLS.map((tool, index) => {
            const state = resolveToolState(tool);
            return (
              <article className="aw-panel" key={tool.name}>
                <header>
                  <span className={'fn-tool-logo tool-' + index}>{localizeNode(tool.icon)}</span>
                  <AssetAsyncButton
                    busyText="Saving..."
                    role="switch"
                    aria-label={translateText((state.isConnected ? 'Disconnect ' : 'Connect ') + tool.name)}
                    aria-checked={state.isConnected}
                    className={'aw-default ' + (state.isConnected ? 'active' : '')}
                    onClick={async () => {
                      if (state.isConnected) {
                        await persistIntegration(tool, false, '');
                        showToast.info(formatDisplayMessage('{{0}} disconnected', tool.name));
                      } else {
                        setErrorMsg('');
                        setConfig(tool.name);
                        setValue(state.configuration);
                      }
                    }}
                  >
                    <span />
                  </AssetAsyncButton>
                </header>
                <h3>{localizeNode(tool.name)}</h3>
                <p>{localizeNode(tool.description)}</p>
                {state.isConnected && state.configuration && (
                  <small style={{ display: 'block', fontSize: 11.5, opacity: 0.78, marginBottom: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {state.configuration}
                  </small>
                )}
                <footer>
                  <span className={'fn-connection ' + (state.isConnected ? 'active' : '')}>
                    <ShieldCheck size={12} />
                    {translateText(state.isConnected ? 'Connected' : 'Not connected')}
                  </span>
                  <button
                    className="aw-secondary"
                    onClick={() => {
                      setErrorMsg('');
                      setConfig(tool.name);
                      setValue(state.configuration);
                    }}
                  >
                    <Settings size={13} />
                    {translateText(state.isConnected ? 'Manage' : 'Connect')}
                  </button>
                </footer>
              </article>
            );
          })
        )}
      </div>
      {localizeNode(
        activeTool && (
          <Modal title={translateText((resolveToolState(activeTool).isConnected ? 'Manage ' : 'Connect ') + activeTool.name)} close={() => setConfig('')}>
            <form
              className="aw-modal-body"
              onSubmit={async event => {
                event.preventDefault();
                if (saving) return;
                const trimmed = value.trim();
                if (!trimmed) {
                  setErrorMsg(translateText('Enter a valid connection ID or URL before saving.'));
                  return;
                }
                if (activeTool.key === 'meta-pixel' && !validMeta(trimmed)) {
                  setErrorMsg(translateText('Enter a valid numeric Meta Pixel ID (10–20 digits).'));
                  return;
                }
                if (activeTool.key === 'ga4' && !validGoogle(trimmed.toUpperCase())) {
                  setErrorMsg(translateText('Enter a valid GA4 Measurement ID (for example G-ABC123XYZ0).'));
                  return;
                }
                if (activeTool.key === 'zapier' && !/^https:\/\//i.test(trimmed)) {
                  setErrorMsg(translateText('Enter a valid HTTPS webhook URL.'));
                  return;
                }
                setSaving(true);
                setErrorMsg('');
                try {
                  await persistIntegration(
                    activeTool,
                    true,
                    activeTool.key === 'ga4' ? trimmed.toUpperCase() : trimmed
                  );
                  showToast.success(formatDisplayMessage('{{0}} connected and synced to cloud.', activeTool.name));
                  setConfig('');
                } catch (error) {
                  const friendly = backendError(error);
                  setErrorMsg(friendly);
                  showToast.error(friendly);
                } finally {
                  setSaving(false);
                }
              }}
            >
              <p>{translateText('Connection details and status are saved securely to your workspace.')}</p>
              <label>
                {localizeNode(activeTool.field)}
                <input
                  dir="ltr"
                  aria-label={translateText(activeTool.field)}
                  placeholder={activeTool.placeholder}
                  value={value}
                  onChange={event => {
                    setValue(event.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  required
                  maxLength={240}
                />
              </label>
              {errorMsg && (
                <p className="aw-error" role="alert">
                  {errorMsg}
                </p>
              )}
              <footer>
                {resolveToolState(activeTool).isConnected && (
                  <button
                    type="button"
                    className="aw-secondary"
                    disabled={saving}
                    style={{ marginInlineEnd: 'auto', color: '#DC2626' }}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        await persistIntegration(activeTool, false, '');
                        showToast.info(formatDisplayMessage('{{0}} disconnected', activeTool.name));
                        setConfig('');
                      } catch (err) {
                        setErrorMsg(backendError(err));
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    <Unplug size={14} />
                    {translateText('Disconnect')}
                  </button>
                )}
                <button type="button" className="aw-secondary" onClick={() => setConfig('')}>
                  {translateText('Cancel')}
                </button>
                <button className="aw-primary" disabled={saving} aria-busy={saving}>
                  {saving ? (
                    <>
                      <LoaderCircle size={14} className="animate-spin" />
                      {translateText('Saving...')}
                    </>
                  ) : (
                    translateText('Save & Connect')
                  )}
                </button>
              </footer>
            </form>
          </Modal>
        )
      )}
    </section>
  );
}
