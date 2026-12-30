import { request } from 'node:https';
import { HttpsError } from 'firebase-functions/v2/https';
import { convertMoney, EXCHANGE_RATES, round4 } from './billing-engine.js';

const issuers = new Map([['vodafone_cash', 'vodafone'], ['orange_cash', 'orange'], ['etisalat_cash', 'etisalat']]);
const phone = value => String(value || '').replace(/[ ()-]/g, '').replace(/^\+?20/, '0');

// Paymob's reference inquiry requires a JSON body on GET (unsupported by fetch).
function call(path, payload, token, method = 'POST') {
  const body = token ? JSON.stringify(payload) : new URLSearchParams(payload).toString();
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: 'payouts.paymobsolutions.com', path: '/api/secure/' + path, method,
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': token ? 'application/json' : 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
    }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('Paymob response unavailable'));
        try { resolve(JSON.parse(data)); } catch (err) { reject(err); }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

export async function payoutToken() {
  if (process.env.ENABLE_PAYMOB_PAYOUTS !== 'true') throw new HttpsError('failed-precondition', 'Paymob Payouts is not enabled.');
  try {
    const { client_id, client_secret, username, password } = JSON.parse(process.env.PAYMOB_PAYOUT_CREDENTIALS || '{}');
    if ([client_id, client_secret, username, password].every(v => typeof v === 'string' && v)) {
      const result = await call('o/token/', { client_id, client_secret, username, password, grant_type: 'password' });
      if (result.access_token) return result.access_token;
    }
  } catch { /* Never expose credentials or provider responses. */ }
  throw new HttpsError('failed-precondition', 'Paymob Payouts authentication unavailable. Check server configuration.');
}

export async function transferStatus(attempt, token, inquiry, send = call) {
  const { id, issuer, msisdn, amountEgp } = attempt;
  try {
    const response = inquiry
      ? await send('transaction/inquire/by-reference/', { references_list: [id], bank_transactions: false }, token, 'GET')
      : await send('disburse/', { issuer, msisdn, amount: amountEgp.toFixed(2), client_reference_id: id, customer_bears_fees: false }, token);
    const row = inquiry ? (response.results?.length === 1 && response.results[0]) : response;
    if (row?.transaction_id && row.issuer === issuer && phone(row.msisdn) === msisdn &&
        Number(row.amount) === amountEgp && (!row.client_reference_id || row.client_reference_id === id) &&
        ['success', 'failed'].includes(row.disbursement_status)) {
      return { status: row.disbursement_status, transactionId: String(row.transaction_id) };
    }
  } catch { /* Unknown outcome. Keep the hold and inquire by reference, never resend. */ }
  return { status: 'pending' };
}

export function reservePayout(tx, walletSnap, aff, input, attempt) {
  const { payoutMethod, amountUsd, ownerAdminId } = attempt;
  const issuer = issuers.get(payoutMethod);
  const entry = aff.payoutMethodsConfig?.[payoutMethod];
  const msisdn = phone(entry?.details || (aff.payoutMethod === payoutMethod && aff.payoutDetails));
  if (aff.status !== 'active' || !issuer || !(entry ? entry.enabled : aff.payoutMethod === payoutMethod) ||
      !/^01[0125]\d{8}$/.test(msisdn) || msisdn !== phone(input.payoutDestination)) {
    throw new HttpsError('failed-precondition', 'Verify the active partner and saved mobile wallet number.');
  }
  const wallet = walletSnap.data();
  const currency = wallet?.currency;
  const amountEgp = convertMoney(amountUsd, 'USD', 'EGP');
  const debit = convertMoney(amountUsd, 'USD', currency);
  if (!wallet || wallet.ownerId !== ownerAdminId || !Object.hasOwn(EXCHANGE_RATES, currency) ||
      currency !== input.currency || debit !== input.debit || amountEgp !== input.amountEgp ||
      amountUsd !== input.amountUsd || !(debit > 0 && amountEgp > 0)) {
    throw new HttpsError('failed-precondition', 'Payout amount or wallet changed. Refresh checkout.');
  }
  const held = wallet.held ?? 0;
  if (!Number.isFinite(held) || held < 0 || !Number.isFinite(wallet.balance) || round4(wallet.balance - held) < debit) {
    throw new HttpsError('failed-precondition', 'Insufficient wallet balance.');
  }
  tx.update(walletSnap.ref, { held: round4(held + debit), updatedAt: attempt.createdAt });
  return { ...attempt, issuer, msisdn, currency, debit, amountEgp, status: 'pending' };
}

export function settleWallet(db, tx, snap, attempt, outcome, now) {
  const wallet = snap.data();
  const { debit, currency, ownerAdminId, id } = attempt;
  if (wallet?.ownerId !== ownerAdminId || wallet.currency !== currency || !(wallet.held >= debit) || !(wallet.balance >= debit)) {
    throw new HttpsError('failed-precondition', 'Wallet hold requires reconciliation.');
  }
  const held = round4(wallet.held - debit);
  const balance = round4(wallet.balance - debit);
  const paid = outcome.status === 'success';
  tx.update(snap.ref, {
    held, updatedAt: now,
    ...(paid ? { balance, lifetimeSpent: round4((wallet.lifetimeSpent || 0) + debit),
      lowBalance: round4(balance - held) < (wallet.lowBalanceThreshold || 0) } : {}),
  });
  if (paid) {
    const ledgerId = 'affiliate_' + id;
    tx.create(db.doc('communicationLedger/' + ledgerId), {
      id: ledgerId, wallet_id: ownerAdminId, subscriber_id: ownerAdminId, tenant_id: wallet.providerId || null,
      provider: 'paymob', provider_event_id: outcome.transactionId, category: 'affiliate_payout',
      direction: 'debit', usage_type: 'affiliate_payout', description: 'Partner payout via Paymob', amount: -debit, customer_charge: debit, currency, status: 'confirmed',
      balance_after: balance, actor_id: ownerAdminId, created_at: now, updated_at: now,
    });
  }
}
