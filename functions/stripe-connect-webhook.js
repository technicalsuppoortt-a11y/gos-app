import { connectKeys, updateAccount } from './stripe-connect.js';
import { fulfillCheckoutSession, verifyStripeSignature } from './stripe-gateway.js';

const payments = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);
const failures = new Set(['checkout.session.expired', 'checkout.session.async_payment_failed']);
const adjustments = new Set(['payment_intent.payment_failed', 'charge.refunded', 'charge.dispute.created', 'charge.dispute.closed']);

export function connectWebhook({ db, fetcher = fetch }) {
  return async (req, res) => {
    if (req.method !== 'POST') return res.status(405).end();
    const body = req.rawBody?.toString('utf8');
    let event;
    try { event = JSON.parse(body); } catch { return res.status(400).end(); }
    const mode = event.livemode ? 'live' : 'sandbox';
    const { key, signing, ready } = connectKeys(mode);
    const account = event.account;
    if (!ready || typeof event.livemode !== 'boolean' || !verifyStripeSignature(body, req.headers['stripe-signature'], signing) ||
        !/^evt_\w+$/.test(event.id) || !/^acct_[a-zA-Z0-9]+$/.test(account)) return res.status(400).end();
    const receipt = db.doc('stripeConnectEvents/' + mode + '_' + event.id);
    const health = db.doc('stripeConnectHealth/' + mode);
    const object = event.data?.object;
    const type = event.type;
    const at = new Date().toISOString();
    try {
      if ((await receipt.get()).exists) return res.status(200).end();
      const owner = (await db.doc('stripeConnectAccounts/' + mode + '_' + account).get()).data();
      if (!owner?.path) return res.status(200).end();
      if (type === 'account.updated' && object.id === account) {
        const response = await fetcher('https://api.stripe.com/v1/accounts/' + account, {
          headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error('Account unavailable');
        const current = await response.json();
        if (current.id !== account) throw new Error('Wrong account');
        await updateAccount(db, mode, current, false, event.created);
      } else if (type === 'account.application.deauthorized') {
        await updateAccount(db, mode, { id: account }, true, event.created);
      } else if (payments.has(type) || failures.has(type)) {
        if (!/^cs_\w+$/.test(object.id)) return res.status(400).end();
        const ref = db.doc('stripeCheckoutSessions/' + object.id);
        const record = (await ref.get()).data();
        // Other applications can also create sessions on this account.
        if (!record) {
          if (object.metadata?.upklickConnect === '1') throw new Error('Session pending');
          return res.status(200).end();
        }
        if (record.connectAccount !== account || record.mode !== mode) return res.status(200).end();
        if (payments.has(type)) {
          const response = await fetcher('https://api.stripe.com/v1/checkout/sessions/' + object.id, {
            headers: { Authorization: 'Bearer ' + key, 'Stripe-Account': account }, signal: AbortSignal.timeout(15000),
          });
          if (!response.ok) throw new Error('Session unavailable');
          const session = await response.json();
          if (session.id !== object.id) throw new Error('Wrong session');
          await fulfillCheckoutSession(db, session, { connectedAccount: account });
        } else {
          await db.runTransaction(async tx => {
            const latest = (await tx.get(ref)).data();
            if (!latest.fulfilled && !latest.testVerified) tx.set(ref, { status: type.split('.').pop() }, { merge: true });
          });
        }
      } else if (adjustments.has(type)) {
        const intent = type.startsWith('payment_intent.') ? object.id : object.payment_intent;
        if (intent) {
          const sessions = await db.collection('stripeCheckoutSessions').where('payment.paymentIntent', '==', intent).get();
          for (const doc of sessions.docs) {
            const record = doc.data();
            if (record.connectAccount === account && record.mode === mode) {
              await doc.ref.set({ adjustments: { [event.id]: { type, at, amount: object.amount_refunded ?? object.amount ?? null,
                currency: object.currency || '', status: object.status || '' } } }, { merge: true });
            }
          }
        }
      } else return res.status(200).end();
      await health.set({ lastEvent: type, lastAt: at }, { merge: true });
      await receipt.set({ type, at, account, objectId: object.id, paymentIntent: object.payment_intent || null });
      return res.status(200).end();
    } catch {
      await health.set({ lastError: type, errorAt: at }, { merge: true });
      return res.status(500).end();
    }
  };
}
