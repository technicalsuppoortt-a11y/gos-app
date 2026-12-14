import test from 'node:test';
import assert from 'node:assert/strict';
import { importCrmContactsRequest } from '../crm-import.js';

function makeFakeDb(initialLeads = []) {
  const leads = new Map(initialLeads.map(l => [l.id, structuredClone(l)]));
  const batches = [];

  const root = {
    collection(name) {
      if (name === 'pipelines') {
        return {
          doc() {
            return {
              async get() {
                return { exists: false, data: () => undefined };
              },
            };
          },
        };
      }
      if (name === 'leads') {
        return {
          doc(id) {
            return { _col: 'leads', id };
          },
          where(field, op, values) {
            assert.equal(field, 'email');
            assert.equal(op, 'in');
            return {
              async get() {
                const docs = [...leads.entries()]
                  .filter(([, data]) => values.includes(String(data.email || '').toLowerCase()))
                  .map(([id, data]) => ({ id, data: () => structuredClone(data) }));
                return { docs };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  const db = {
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) {
          ops.push({ id: ref.id, data: structuredClone(data), merge: Boolean(opts?.merge) });
        },
        async commit() {
          batches.push(ops);
          for (const op of ops) {
            if (op.merge && leads.has(op.id)) {
              leads.set(op.id, { ...leads.get(op.id), ...op.data });
            } else {
              leads.set(op.id, op.data);
            }
          }
        },
      };
    },
  };

  const workspace = async (_req, perm) => {
    assert.equal(perm, 'crm');
    return { user: { uid: 'user-1', tenantId: 'tenant-1' }, root };
  };

  return { db, workspace, leads, batches };
}

test('importCrmContactsRequest imports contacts with UTF-8 notes and skips duplicates', async () => {
  const { db, workspace, leads } = makeFakeDb([
    { id: 'existing-1', name: 'Existing User', email: 'existing@example.com', tags: ['VIP'], notes: ['Old note'] },
  ]);

  const result = await importCrmContactsRequest(
    {
      data: {
        pipelineId: 'main',
        duplicates: 'skip',
        contacts: [
          {
            name: 'Ahmed Elfiky',
            email: 'Elfiky18@gmail.com',
            phone: '+201097502025',
            notes: 'الوضع الحالي: موظف بدوام كامل',
          },
          {
            name: 'Existing Duplicate',
            email: 'existing@example.com',
            phone: '+201000000000',
            notes: 'Should be skipped',
          },
          {
            name: 'Invalid Email',
            email: 'not-an-email',
          },
        ],
      },
    },
    { db, workspace, now: () => '2026-12-14T15:00:00.000Z' },
  );

  assert.deepEqual(result.import, { added: 1, updated: 0, skipped: 2 });
  assert.equal(result.leads.length, 1);
  assert.equal(result.leads[0].email, 'elfiky18@gmail.com');
  assert.deepEqual(result.leads[0].notes, ['الوضع الحالي: موظف بدوام كامل']);
  assert.equal(leads.size, 2);
});

test('importCrmContactsRequest updates existing contacts when duplicates=update', async () => {
  const { db, workspace, leads } = makeFakeDb([
    { id: 'existing-1', name: 'Existing User', email: 'existing@example.com', tags: ['VIP'], notes: ['Old note'] },
  ]);

  const result = await importCrmContactsRequest(
    {
      data: {
        pipelineId: 'main',
        duplicates: 'update',
        contacts: [
          {
            name: 'Updated Name',
            email: 'existing@example.com',
            tags: 'Imported, VIP',
            notes: 'New Arabic note: ملاحظة',
          },
        ],
      },
    },
    { db, workspace, now: () => '2026-12-14T15:00:00.000Z' },
  );

  assert.deepEqual(result.import, { added: 0, updated: 1, skipped: 0 });
  const saved = leads.get('existing-1');
  assert.equal(saved.name, 'Updated Name');
  assert.deepEqual(saved.tags, ['VIP', 'Imported']);
  assert.deepEqual(saved.notes, ['Old note', 'New Arabic note: ملاحظة']);
});

test('importCrmContactsRequest scopes duplicate checks to the target pipeline', async () => {
  const { db, workspace, leads } = makeFakeDb([
    { id: 'existing-main', name: 'Existing User', email: 'existing@example.com', pipelineId: 'main', tags: [], notes: [] },
  ]);

  const result = await importCrmContactsRequest(
    {
      data: {
        pipelineId: 'service-pipeline',
        duplicates: 'skip',
        contacts: [
          {
            name: 'Existing User',
            email: 'existing@example.com',
            phone: '+201000000000',
            notes: 'Imported into Service Pipeline',
          },
        ],
      },
    },
    { db, workspace, now: () => '2026-12-14T15:00:00.000Z' },
  );

  assert.deepEqual(result.import, { added: 1, updated: 0, skipped: 0 });
  assert.equal(leads.size, 2);
});

test('importCrmContactsRequest rejects empty or oversized contact batches', async () => {
  const { db, workspace } = makeFakeDb();
  await assert.rejects(
    () => importCrmContactsRequest({ data: { contacts: [] } }, { db, workspace }),
    /Provide at least one contact/,
  );
  await assert.rejects(
    () => importCrmContactsRequest({ data: { contacts: Array.from({ length: 201 }, () => ({})) } }, { db, workspace }),
    /at most 200/,
  );
});
