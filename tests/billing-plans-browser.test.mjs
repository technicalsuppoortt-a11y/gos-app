import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Dell/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');
const fixture = `
import {useSyncExternalStore} from 'react';
import {executeBilling,PLATFORM,DEFAULT_BILLING_SETTINGS} from '/functions/billing-engine.js';
export * from '/functions/billing-engine.js';
let version=0;const listeners=new Set(); const rows=new Map(); let serial=0;
const actors={super:{uid:'super',role:'SUPER_ADMIN'},admin:{uid:'agency',role:'ADMIN'},user:{uid:'client',role:'USER',supportParentId:'agency'}};
window.billingRole='super';window.billingRows=rows;
const store={get:async p=>structuredClone(rows.get(p)),query:async(c,f,v)=>[...rows.entries()].filter(([p,r])=>p.startsWith(c+'/')&&r[f]===v).map(([,r])=>structuredClone(r)),id:()=> 'generated-'+(++serial),commit:writes=>{for(const[p,r]of writes)rows.set(p,r);version++;for(const listener of listeners)listener()}};
export async function billing(op,data={}){return executeBilling(op,data,actors[window.billingRole],store)}
const watch=()=>useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn)},()=>version);
const result=data=>({data,loading:false,error:''});
const list=(c,f,v)=>[...rows.entries()].filter(([p,r])=>p.startsWith(c+'/')&&r[f]===v).map(([,r])=>r);
export function useBillingIdentity(){watch();const a=actors[window.billingRole];return{...a,uid:a.uid,providerId:a.role==='USER'?'agency':PLATFORM,loading:false}}
export const useBillingRefresh=()=>{};
export function usePlans(owner,hidden=false){watch();return result(list('billingPlans','ownerId',owner).filter(p=>p.status==='active'&&(hidden||p.visible||p.kind==='trial')))}
export function useSubscription(uid){watch();return result(rows.get('billingSubscriptions/'+uid)||null)}
export function useWallet(uid){watch();return result(rows.get('billingWallets/'+uid)||null)}
export function useSubscribers(uid){watch();return result(list('billingSubscriptions','providerId',uid))}
export function useProviderWallets(uid){watch();return result(list('billingWallets','providerId',uid))}
export function useRequests(field,uid){watch();return result(list('billingRequests',field,uid))}
export function useLedger(uid){watch();return result(list('billingLedger','walletId',uid))}
export function useBillingSettings(uid){watch();return result(rows.get('billingSettings/'+uid)||DEFAULT_BILLING_SETTINGS)}
export const useProviderCoupons=()=>result([]);
export const useWalletAnalytics=()=>result(null);
export async function seed(){
 for(const a of Object.values(actors))rows.set('users/'+a.uid,a);
 const plan=(id,extra={})=>({id,kind:'plan',name:{en:id,ar:'باقة اختبار'},features:{en:['Workspace features'],ar:['مزايا مساحة العمل']},price:29,billingType:'monthly',credits:100,...extra});
 await billing('savePlan',{plan:plan('Platform Pro',{credits:10000,channels:['ai','whatsapp']})});
 await billing('assignPlan',{subscriberId:'agency',planId:'Platform Pro'});
 window.billingRole='admin';
 await billing('savePlan',{plan:plan('Client Starter',{tools:['crm-pipeline']})});
 await billing('savePlan',{plan:plan('Client Growth',{credits:500,tools:['crm-pipeline','ai-copilot']})});
 await billing('assignPlan',{subscriberId:'client',planId:'Client Starter'});
 await billing('savePlan',{plan:plan('Extra credits',{kind:'addon',addonType:'credits',credits:50})});
 await billing('savePlan',{plan:plan('AI unlock',{kind:'addon',addonType:'tool',addonTool:'ai-copilot'})});
 window.billingRole='super';
}
`;
const paymentFixture = `export const usePaymentMethods = () => ({ methods: [{id:'stripe',provider:'stripe',name:'Stripe',type:'gateway',enabled:true,status:'Connected'}], loading:false, canManage:false });`;
const server = await createServer({configFile:false,cacheDir:'node_modules/.vite-billing-plans-test',plugins:[react(),{name:'billing-fixture',enforce:'pre',resolveId(source){if(/backend\/billing$/.test(source))return '\0billing-fixture';if(/backend\/paymentMethods$/.test(source))return '\0billing-payment-fixture'},load(id){if(id==='\0billing-fixture')return fixture;if(id==='\0billing-payment-fixture')return paymentFixture},configureServer(vite){vite.middlewares.use('/__billing-plans',async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/__billing-plans',`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font-family:Arial"><div id="root"></div><script type="module">
import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import{Provider}from'react-redux';import{store}from'/src/store/index.ts';import i18n from'/src/i18n/i18n.ts';import{seed}from'/src/backend/billing';import{SuperAdminPlansPage,AdminPlansPage,UserPlansPage}from'/src/pages/billing/PlansPages.tsx';import '/src/components/layout/super-admin.css';
await seed();await i18n.changeLanguage('en');window.billingLanguage=l=>i18n.changeLanguage(l);
window.router=createMemoryRouter([{path:'/super-admin/plans',element:React.createElement('div',{className:'sa-content'},React.createElement(SuperAdminPlansPage))},{path:'/admin/plans',element:React.createElement(AdminPlansPage)},{path:'/dashboard/plans',element:React.createElement(UserPlansPage)}],{initialEntries:['/super-admin/plans']});createRoot(document.getElementById('root')).render(React.createElement(Provider,{store},React.createElement(RouterProvider,{router:window.router})));
</script></body></html>`))})}}],server:{host:'127.0.0.1',port:0}});
await server.listen();let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/__billing-plans');
 await page.getByRole('heading',{name:'Plans & credits',exact:true}).waitFor();
 fs.mkdirSync('artifacts/billing-plans',{recursive:true});
 const width=await page.locator('.sa-content > .bl').evaluate(e=>({page:e.clientWidth,parent:e.parentElement.clientWidth}));assert.ok(width.page>width.parent-80,JSON.stringify(width));
 const stats=await page.locator('.bl-stat').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().top));assert.equal(new Set(stats).size,1);
 for(const dark of [false,true]){
  await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
  await page.getByRole('button',{name:'Add new plan',exact:true}).click();
  await page.getByRole('dialog').waitFor();assert.equal(await page.locator('.bl-section-head b').filter({hasText:'Tool access'}).count(),0);assert.equal(await page.getByText('Platform channel capabilities',{exact:true}).count(),1);
  await page.screenshot({path:'artifacts/billing-plans/platform-modal-'+(dark?'dark':'light')+'.png'});await page.getByRole('button',{name:'Cancel',exact:true}).click();
 }
 await page.evaluate(async()=>{window.billingRole='admin';await window.router.navigate('/admin/plans')});
 await page.getByRole('tab',{name:'AI Settings',exact:true}).click();
 const chatCost=page.getByRole('spinbutton',{name:'Standard chat credit cost',exact:true});
 await chatCost.waitFor();assert.equal(await chatCost.inputValue(),'2');
 await chatCost.fill('6');
 await page.getByRole('switch',{name:'Web search',exact:true}).uncheck();
 await page.getByRole('button',{name:'Save settings',exact:true}).click();
 await page.waitForFunction(()=>window.billingRows.get('billingSettings/creditWeights/providers/agency')?.rules.copilot_chat?.weight===6);
 await page.getByRole('tab',{name:'Plans',exact:true}).click();
 await page.getByRole('tab',{name:'AI Settings',exact:true}).click();
 await chatCost.waitFor();assert.equal(await chatCost.inputValue(),'6');
 assert.equal(await page.getByRole('switch',{name:'Web search',exact:true}).isChecked(),false);
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>window.billingLanguage('ar'));
 await page.getByRole('tabpanel',{name:'إعدادات الذكاء الاصطناعي'}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>window.billingLanguage('en'));
 await page.getByRole('tab',{name:'Plans',exact:true}).click();
 await page.getByRole('button',{name:'Add new plan',exact:true}).click();await page.locator('.bl-section-head b').filter({hasText:'Tool access'}).waitFor();
 const dialog=page.getByRole('dialog');
 const planCount=await page.evaluate(()=>[...window.billingRows.keys()].filter(p=>p.startsWith('billingPlans/')).length);
 await dialog.getByPlaceholder('e.g. Golden Plan').fill('Required fields regression');
 await dialog.getByRole('switch',{name:'Visible',exact:true}).uncheck();
 await dialog.getByRole('button',{name:'Add plan',exact:true}).click();
 await dialog.getByText('Plan name (Arabic) is required.',{exact:true}).waitFor();
 await dialog.getByText('Enter a price between 0.01 and 10,000,000.',{exact:true}).waitFor();
 await dialog.getByText('Add at least one Arabic feature.',{exact:true}).waitFor();
 await dialog.getByText('Add at least one English feature.',{exact:true}).waitFor();
 await dialog.getByRole('status').filter({hasText:'Total assets: 0'}).waitFor();
 assert.equal(await page.evaluate(()=>[...window.billingRows.keys()].filter(p=>p.startsWith('billingPlans/')).length),planCount);
 await page.evaluate(()=>window.billingLanguage('ar'));
 await dialog.getByText('اسم الباقة بالعربية مطلوب.',{exact:true}).waitFor();
 await dialog.getByText('أضف ميزة واحدة على الأقل بالعربية.',{exact:true}).waitFor();
 await page.evaluate(()=>window.billingLanguage('en'));
 await dialog.getByPlaceholder('مثال: الباقة الذهبية').fill('باقة اختبار');
 await dialog.locator('input[inputmode="decimal"]').fill('0');
 await dialog.getByRole('button',{name:'Add plan',exact:true}).click();
 await dialog.getByText('Enter a price between 0.01 and 10,000,000.',{exact:true}).waitFor();
 await dialog.locator('input[inputmode="decimal"]').fill('15');
 for(const name of ['Arabic features','English features']){
  const group=dialog.getByRole('group',{name,exact:true});
  await group.getByRole('button',{name:'Add feature',exact:true}).click();
  await group.locator('input').fill('   ');
 }
 await dialog.getByRole('button',{name:'Add plan',exact:true}).click();
 await dialog.getByText('Add at least one English feature.',{exact:true}).waitFor();
 await dialog.getByRole('group',{name:'Arabic features',exact:true}).locator('input').fill('صلاحيات الأدوات');
 await dialog.getByRole('group',{name:'English features',exact:true}).locator('input').fill('Tool access');
 await dialog.getByRole('button',{name:'Add plan',exact:true}).click();
 assert.equal(await dialog.count(),1);
 assert.equal(await page.evaluate(()=>[...window.billingRows.keys()].filter(p=>p.startsWith('billingPlans/')).length),planCount);
 await dialog.locator('.bl-tools input:not(:disabled)').first().check();
 await dialog.getByRole('status').filter({hasText:'Total assets: 1'}).waitFor();
 await dialog.getByRole('button',{name:'Add plan',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>[...window.billingRows.values()].filter(r=>r.name?.en==='Required fields regression'&&r.visible===false&&r.tools.length===1).length),1);
 await page.evaluate(async()=>{window.billingRole='user';await window.router.navigate('/dashboard/plans')});
 await page.getByRole('heading',{name:'Plans & Pricing',exact:true}).waitFor();await page.getByRole('heading',{name:'Client Growth',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'Platform Pro',exact:true}).count(),0);
 await page.getByRole('button',{name:'Upgrade Now',exact:true}).click();await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Submit payment request',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.ok(await page.evaluate(()=>[...window.billingRows.values()].some(r=>r.type==='plan'&&r.status==='pending')));
 await page.getByRole('tab',{name:/Add-ons/}).click();await page.locator('.bl-ref-card').filter({has:page.getByRole('heading',{name:'Extra credits',exact:true})}).getByRole('button',{name:'Request Add-on',exact:true}).click();
 await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Submit payment request',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.ok(await page.evaluate(()=>[...window.billingRows.keys()].some(p=>p.startsWith('add_on_requests/'))));
 await page.getByRole('tab',{name:'Overview',exact:true}).click();
 for(const dark of [false,true]){await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);await page.screenshot({path:'artifacts/billing-plans/user-'+(dark?'dark':'light')+'.png',fullPage:true})}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.billingLanguage('ar'));await page.screenshot({path:'artifacts/billing-plans/user-mobile-rtl.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
 assert.deepEqual(errors,[]);console.log('Billing UI passed: full-width stats, theme modals, Admin tools, tenant plans, upgrade, add-on collection, mobile RTL.');
}finally{await browser?.close();await server.close()}
