import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { affiliateServiceRequest, OFFICIAL_AFFILIATE_ADMIN_EMAIL } from '../affiliate-service.js';
import { transferStatus } from '../paymob-affiliate-payout.js';

const input = {
  operation: 'payAffiliateWallet', attemptId: randomUUID(), affiliateId: 'partner', commissionIds: ['c'],
  payoutDestination: '01012345678', payoutMethod: 'vodafone_cash', currency: 'EGP',
  amountUsd: 4.95, amountEgp: 267.45, debit: 267.45,
};

function fixture() {
  const wallet = { ownerId: 'admin', currency: 'EGP', balance: 500, held: 20 };
  const commission = { affiliateId: 'partner', status: 'approved', commissionAmount: 4.95 };
  const docs = {
    'communicationWallets/admin': wallet,
    'affiliateCommissions/c': commission,
    'affiliates/partner': { status: 'active', payoutMethod: 'vodafone_cash', payoutDetails: input.payoutDestination, pendingCommissionUsd: 4.95 },
  };
  const db = {
    doc(path) {
      return { path, get: () => ({ exists: !!docs[path], data: () => docs[path], ref: db.doc(path), id: path.split('/').pop() }) };
    },
    collection: name => ({ doc: () => db.doc(name + '/' + randomUUID()) }),
    runTransaction: callback => callback({
      get: ref => ref.get(),
      update: (ref, patch) => {
        Object.assign(docs[ref.path], patch);
        if (typeof patch.pendingTransferId === 'object') delete docs[ref.path].pendingTransferId;
      },
      create: (ref, data) => { assert.ok(!docs[ref.path]); docs[ref.path] = data; },
    }),
  };
  const requests = [];
  const run = (data, status = 'success', role = 'ADMIN') => affiliateServiceRequest({ data }, {
    db, actor: async () => ({ uid: 'admin', role, email: OFFICIAL_AFFILIATE_ADMIN_EMAIL }),
    getPayoutToken: async () => 'mock',
    sendPayout: (attempt, token, inquiry) => transferStatus(attempt, token, inquiry, async (path, body) => {
      requests.push({ path, body });
      if (status === 'timeout') throw new Error('timeout');
      const row = { transaction_id: 'test-id', disbursement_status: status, issuer: 'vodafone',
        msisdn: input.payoutDestination, amount: input.amountEgp, client_reference_id: attempt.id };
      return inquiry ? { results: [row] } : row;
    }),
  });
  return { wallet, commission, docs, run, requests };
}

test('confirmed transfer credits the payout ledger once even on replay', async () => {
  const { run, wallet, requests, docs } = fixture();
  assert.equal((await run(input)).status, 'success');
  assert.equal((await run(input)).status, 'success');
  assert.equal(requests.length, 1);
  assert.equal(wallet.balance, 232.55);
  assert.equal(wallet.held, 20);
  const payout = docs['affiliatePayouts/wallet_' + input.attemptId];
  assert.equal(payout.referenceNumber, 'test-id');
  assert.equal(payout.payoutDestination, input.payoutDestination);
  assert.equal(payout.amountEgp, input.amountEgp);
});

test('unexpected beneficiary or missing inquiry result cannot confirm a transfer', async () => {
  const attempt = { id: input.attemptId, issuer: 'vodafone', msisdn: input.payoutDestination, amountEgp: input.amountEgp };
  const send = async () => ({ issuer: 'vodafone', msisdn: '01012345679', amount: input.amountEgp,
    transaction_id: 'other', disbursement_status: 'success' });
  assert.equal((await transferStatus(attempt, 'mock', false, send)).status, 'pending');
  assert.equal((await transferStatus(attempt, 'mock', true, async () => ({ results: [] }))).status, 'pending');
});

test('timeout locks commission until inquiry, then settles once', async () => {
  const { run, commission, wallet, requests, docs } = fixture();
  assert.equal((await run(input, 'timeout')).status, 'pending');
  assert.equal(wallet.held, 287.45);
  assert.equal(wallet.balance, 500);
  assert.equal(commission.status, 'approved');
  await assert.rejects(run({ ...input, operation: 'recordManualPayout' }), /existing Paymob/);
  await assert.rejects(run({ ...input, attemptId: randomUUID() }), /existing Paymob/);
  const check = { operation: 'checkAffiliatePayout', attemptId: input.attemptId };
  assert.equal((await run(check)).status, 'success');
  assert.equal((await run(input)).status, 'success');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body.client_reference_id, input.attemptId);
  assert.deepEqual(requests[1].body.references_list, [input.attemptId]);
  assert.equal(wallet.balance, 232.55);
  assert.equal(wallet.held, 20);
  assert.equal(commission.status, 'paid');
  assert.equal(docs['affiliates/partner'].paidCommissionUsd, 4.95);
  assert.equal(docs['communicationLedger/affiliate_' + input.attemptId].amount, -267.45);
});

test('definitive failure releases hold and permits manual recording', async () => {
  const { run, wallet, commission } = fixture();
  assert.equal((await run(input, 'failed')).status, 'failed');
  assert.equal(wallet.held, 20);
  assert.equal(wallet.balance, 500);
  assert.equal(commission.status, 'approved');
  await run({ ...input, operation: 'recordManualPayout' });
  assert.equal(commission.status, 'paid');
  assert.equal(wallet.balance, 500);
});

test('authorization, destination, amount, and held funds checked before dispatch', async () => {
  const { run, wallet, requests } = fixture();
  await assert.rejects(run(input, 'success', 'USER'), /restricted/);
  await assert.rejects(run({ ...input, payoutDestination: '01012345679' }), /saved mobile/);
  await assert.rejects(run({ ...input, debit: 1 }), /changed/);
  wallet.held = 300;
  await assert.rejects(run(input), /Insufficient/);
  assert.equal(requests.length, 0);
});
