import { build } from 'vite';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const mocks = {
  '../../backend/firebase': `
    export const firebaseConfig = {}, auth = {}, primaryAuth = {}, primaryFunctions = {};
    export const backendError = String;
    export async function callBackend(name, data, timeout, transport) {
      if (name !== 'stripeConnect' || data.ownerId !== 'agency1' || transport !== primaryFunctions) throw Error('Wrong target');
      window.actions.push(data.action);
      return { mode:'live', enabled:true, agency:true, adminAvailable:true,
        link:data.action==='useAdmin' ? { active:true, account:'acct_test', shared:true, charges:true, payouts:true, requirements:[] } : null };
    }`,
  '../../backend/bootCache': 'export function registerScopedCacheClearer() {}',
  '../../components/payments/GatewayBrandIcon': 'export const GatewayBrandIcon = () => "Stripe";',
  '../../i18n/display': 'export const translateText = s=>s, useUILanguage = ()=>document.documentElement.lang;',
};
const entry = resolve('src/pages/settings/stripeAgencyFixture.tsx');
const output = await build({
  configFile: false, logLevel: 'error',
  plugins: [{ name: 'stripe-agency-fixture', enforce: 'pre',
    resolveId(id) { if (Object.hasOwn(mocks,id)) return '\0'+id; if (id===entry) return id; },
    load(id) {
      if (id.startsWith('\0') && Object.hasOwn(mocks,id.slice(1))) return mocks[id.slice(1)];
      if (id===entry) return `
        import React from 'react';
        import {createRoot} from 'react-dom/client';
        import {StripeConnectPanel} from './StripeConnectPanel';
        window.actions = [];
        createRoot(document.querySelector('main')).render(<StripeConnectPanel scope="user" ownerId="agency1" agencyAdmin="boss" onManaged={()=>{}}/>);`;
    },
  }],
  build: { write:false, minify:false, rollupOptions:{ input:entry } },
});
const assets = [output].flat().flatMap(x=>x.output);
const browser = await chromium.launch({ channel:'chrome', headless:true });
try {
  for (const [lang,width] of [['ar',375],['en',1150]]) {
    const page = await browser.newPage({viewport:{width,height:800}});
    page.setDefaultTimeout(6000);
    await page.setContent('<html lang="'+lang+'"><body style="--st-surface:white;--st-ink:#121232"><main></main></body></html>');
    for (const item of assets) if (item.fileName.endsWith('.css')) await page.addStyleTag({content:item.source});
    await page.addScriptTag({content:assets.find(a=>a.isEntry).code,type:'module'});
    const choices = page.locator('.sc-choices button');
    await choices.first().waitFor();
    assert.equal(await choices.count(),2);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await choices.first().click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(()=>window.actions),['status']);
    await choices.first().click();
    await page.locator('dialog button').last().click();
    await page.getByText('acct_test').waitFor();
    assert.equal(await page.locator('a[href*="dashboard.stripe.com"]').count(),0);
    await page.locator('.sc-danger').click();
    await page.locator('dialog button').last().click();
    await choices.first().waitFor();
    assert.deepEqual(await page.evaluate(()=>window.actions),['status','useAdmin','detach']);
    await page.close();
    console.log('Stripe agency panel passed',lang,width);
  }
} finally { await browser.close(); }
