import test from 'node:test';
import assert from 'node:assert/strict';
import { emailProviderRequest, PLATFORM_CONFIG_PATH } from '../email-provider.js';
import { buildRequiredDnsRecords, mergeSpf, normalizeEmailProviderSettings, resolveTenantSenderIdentity } from '../email/tenantSes.js';
import { readUnsubscribeToken, signUnsubscribeToken } from '../email/tokens.js';
import { resolveFromHeader } from '../email/ses.js';
import { invalidateRegistrarConfigCache } from '../domains/namecheap.js';

const envKeys = ['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_HOST', 'EMAIL_FROM', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'SES_ACCESS_KEY_ID', 'SES_SECRET_ACCESS_KEY', 'SES_REGION', 'NAMECHEAP_API_USER', 'NAMECHEAP_API_KEY', 'NAMECHEAP_CLIENT_IP'];
const savedEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
for (const key of envKeys) delete process.env[key];
test.after(() => {
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  invalidateRegistrarConfigCache();
});

function createMockDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  const docRef = path => ({
    path,
    id: path.split('/').at(-1),
    get: async () => ({
      id: path.split('/').at(-1),
      exists: store.has(path),
      data: () => (store.has(path) ? structuredClone(store.get(path)) : undefined),
    }),
    set: async (data, opts = {}) => {
      const prev = opts.merge && store.has(path) ? store.get(path) : {};
      store.set(path, structuredClone({ ...prev, ...data }));
    },
    delete: async () => { store.delete(path); },
    collection: name => collectionRef(`${path}/${name}`),
  });
  const snapshot = docs => ({ empty: docs.length === 0, docs, size: docs.length });
  const collectionRef = colPath => {
    const query = (filters = []) => ({
      where: (field, op, value) => query([...filters, { field, op, value }]),
      orderBy: () => query(filters),
      limit: () => query(filters),
      get: async () => {
        const prefix = `${colPath}/`;
        const docs = [];
        for (const [key, value] of store.entries()) {
          if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/')) continue;
          const passes = filters.every(filter => filter.op !== '==' || value?.[filter.field] === filter.value);
          if (passes) docs.push({ id: key.slice(prefix.length), data: () => structuredClone(value), ref: docRef(key) });
        }
        return snapshot(docs);
      },
    });
    return {
      doc: id => docRef(`${colPath}/${id}`),
      where: (field, op, value) => query().where(field, op, value),
      orderBy: () => query(),
      limit: () => query(),
      get: () => query().get(),
    };
  };
  return {
    store,
    doc: docRef,
    collection: collectionRef,
  };
}

const user = { uid: 'user-1', email: 'owner@brand.test', name: 'Northstar', role: 'USER', tenantId: 'tenant-1' };
const admin = { ...user, role: 'SUPER_ADMIN' };

test('normalizes a customer sender without using the platform mailbox', () => {
  const settings = normalizeEmailProviderSettings({
    mode: 'custom_domain',
    customDomain: 'https://www.Brand.co/path',
    customFromLocal: 'Hello!',
    senderName: 'Northstar',
    replyToEmail: 'hello@brand.co',
  });
  assert.equal(settings.customDomain, 'brand.co');
  assert.equal(settings.customFromEmail, 'hello@brand.co');
  assert.equal(resolveTenantSenderIdentity(settings).displayFrom, '"Northstar" <hello@brand.co>');
  assert.equal(resolveFromHeader({ fromName: 'Northstar', emailFrom: 'UpKlick <noreply@upklick.net>' }), '"Northstar" <noreply@upklick.net>');
});

test('builds the three DKIM CNAMEs and the SPF record', () => {
  const records = buildRequiredDnsRecords('brand.co', ['a', 'b', 'c']);
  assert.equal(records.length, 4);
  assert.equal(records[0].fullHost, 'a._domainkey.brand.co');
  assert.equal(records[0].value, 'a.dkim.amazonses.com');
  assert.equal(records.at(-1).value, 'v=spf1 include:amazonses.com ~all');
  assert.equal(mergeSpf('v=spf1 include:_spf.google.com ~all'), 'v=spf1 include:_spf.google.com include:amazonses.com ~all');
  assert.equal(mergeSpf('v=spf1 include:amazonses.com ~all'), 'v=spf1 include:amazonses.com ~all');
});

test('workspace settings round-trip and domain changes clear verification', async () => {
  const db = createMockDb();
  const deps = { actor: async () => user, db };
  const first = await emailProviderRequest({ data: { operation: 'saveSettings', settings: { customDomain: 'brand.co', senderName: 'Northstar', replyToEmail: 'owner@brand.test' } } }, deps);
  assert.equal(first.settings.customFromEmail, 'hello@brand.co');
  db.store.set('tenants/tenant-1/integrations/emailProvider', { ...first.settings, domainVerified: true, dkimTokens: ['tok'] });
  const changed = await emailProviderRequest({ data: { operation: 'saveSettings', settings: { customDomain: 'other.co' } } }, deps);
  assert.equal(changed.settings.domainVerified, false);
  assert.deepEqual(changed.settings.dkimTokens, []);
  const loaded = await emailProviderRequest({ data: { operation: 'getSettings' } }, deps);
  assert.equal(loaded.settings.customDomain, 'other.co');
  assert.equal(loaded.sesConfigured, false);
});

test('only a super admin can store SES credentials, and secrets stay masked', async () => {
  const db = createMockDb();
  await assert.rejects(
    () => emailProviderRequest({ data: { operation: 'savePlatformConfig', config: { smtpUser: 'smtp-user', smtpPassword: 'secret-pass' } } }, { actor: async () => user, db }),
    /root super admin/,
  );
  const saved = await emailProviderRequest({
    data: { operation: 'savePlatformConfig', config: { smtpUser: 'smtp-user', smtpPassword: 'secret-pass', awsAccessKeyId: 'AKIAexample', awsSecretAccessKey: 'aws-secret', awsRegion: 'eu-north-1', emailFrom: 'UpKlick <noreply@brand.co>' } },
  }, { actor: async () => admin, db });
  assert.equal(saved.config.smtpConfigured, true);
  assert.equal(saved.config.hasSmtpPassword, true);
  assert.equal(saved.config.smtpUser, 'smtp-user');
  assert.equal(JSON.stringify(saved.config).includes('secret-pass'), false);
  const kept = await emailProviderRequest({
    data: { operation: 'savePlatformConfig', config: { smtpPassword: saved.config.maskedSmtpPassword, awsSecretAccessKey: '' } },
  }, { actor: async () => admin, db });
  assert.equal(db.store.get(PLATFORM_CONFIG_PATH).smtpPassword, 'secret-pass');
  assert.equal(kept.config.awsConfigured, true);
});

test('verifies a domain, reports DNS, and can push records for an owned domain', async () => {
  invalidateRegistrarConfigCache();
  const db = createMockDb({
    'domains/dom-1': { domain: 'brand.co', user_id: 'user-1', tenant_id: 'tenant-1', status: 'active' },
    'domainRegistrarConfigurations/namecheap': { sandboxSimulation: true, environment: 'sandbox' },
  });
  const fetchImpl = async (url, options = {}) => {
    if (options.method === 'HEAD') return { headers: { get: () => new Date().toUTCString() } };
    if (String(url).includes('cloudflare-dns.com')) return { ok: true, json: async () => ({ Answer: [] }) };
    if (options.method === 'POST') return { ok: true, status: 200, json: async () => ({ DkimAttributes: { Tokens: ['aaa', 'bbb', 'ccc'], Status: 'PENDING' } }) };
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  };
  await emailProviderRequest({
    data: { operation: 'savePlatformConfig', config: { awsAccessKeyId: 'AKIAexample', awsSecretAccessKey: 'aws-secret', awsRegion: 'eu-north-1' } },
  }, { actor: async () => admin, db });
  const verified = await emailProviderRequest({
    data: { operation: 'verifyIdentity', type: 'domain', domain: 'brand.co', autoConfigureDns: true },
  }, { actor: async () => user, db, fetchImpl });
  assert.equal(verified.ownedInWorkspace, true);
  assert.equal(verified.autoConfigured, true);
  assert.equal(verified.records.length, 4);
  assert.equal(verified.settings.dkimTokens.length, 3);
  invalidateRegistrarConfigCache();
});

test('sends a campaign through the injected provider and honors unsubscribe', async () => {
  const db = createMockDb({
    [PLATFORM_CONFIG_PATH]: { smtpUser: 'smtp-user', smtpPassword: 'secret-pass', emailFrom: 'UpKlick <noreply@brand.co>', unsubscribeSecret: 'test-secret', awsRegion: 'eu-north-1' },
    'tenants/tenant-1/integrations/emailProvider': {
      mode: 'email_identity',
      senderName: 'Northstar',
      verifiedSenderEmail: 'hello@brand.co',
      emailIdentityVerified: true,
      replyToEmail: 'hello@brand.co',
    },
  });
  const sent = [];
  const result = await emailProviderRequest({
    data: {
      operation: 'sendCampaign',
      campaignName: 'Hello',
      subject: 'Hi {{name}}',
      htmlBody: '<p>Welcome {{name}}</p>',
      recipients: [{ email: 'ada@client.test', name: 'Ada' }, { email: 'skip@client.test', name: 'Skip' }],
    },
  }, {
    actor: async () => user,
    db,
    deliver: async message => {
      sent.push(message);
      return { success: true, data: { messageId: 'm-1' } };
    },
  });
  assert.equal(result.sent, 2);
  assert.equal(sent[0].fromEmail, 'hello@brand.co');
  assert.match(sent[0].subject, /Ada/);
  assert.match(sent[0].html, /Welcome Ada/);
  const token = new URL(sent[1].headers['List-Unsubscribe'].slice(1, -1)).searchParams.get('token');
  assert.equal(readUnsubscribeToken(token, 'test-secret').email, 'skip@client.test');
  await emailProviderRequest({ data: { operation: 'unsubscribe', token } }, { db });
  const second = await emailProviderRequest({
    data: { operation: 'sendCampaign', subject: 'Again', textBody: 'Hello', recipients: ['skip@client.test', 'ada@client.test'], isTest: true },
  }, { actor: async () => user, db, deliver: async () => ({ success: true, data: { messageId: 'm-2' } }) });
  assert.equal(second.skipped, 1);
  assert.equal(second.sent, 1);
  const history = await emailProviderRequest({ data: { operation: 'listCampaigns' } }, { actor: async () => user, db });
  assert.equal(history.campaigns.length, 1);
});

test('missing SMTP credentials produce a simulated send instead of a false success', async () => {
  const db = createMockDb({
    'tenants/tenant-1/integrations/emailProvider': { mode: 'email_identity', verifiedSenderEmail: 'hello@brand.co', senderName: 'Northstar', emailIdentityVerified: true },
  });
  const result = await emailProviderRequest({
    data: { operation: 'sendCampaign', isTest: true, subject: 'Test', textBody: 'Hello', recipients: ['ada@client.test'] },
  }, { actor: async () => user, db });
  assert.equal(result.simulated, 1);
  assert.equal(result.results[0].status, 'simulated');
});

test('unsubscribe rejects a tampered token', async () => {
  const token = signUnsubscribeToken({ tenantId: 'tenant-1', email: 'ada@client.test' }, 'test-secret');
  await assert.rejects(
    () => emailProviderRequest({ data: { operation: 'unsubscribe', token } }, { db: createMockDb() }),
    /invalid or expired/,
  );
});
