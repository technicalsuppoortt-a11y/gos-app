# Affiliate wallet payouts

The authenticated affiliateService callable uses the existing official affiliate admin check. Manual payouts record an external transfer. The wallet option sends a real Egyptian mobile wallet payment via Paymob Payouts. The Paymob merchant budget funds the recipient. The separate UpKlick admin wallet is reserved before dispatch and debited on confirmed success. Paymob fees are borne by the merchant. USD commissions use the billing engine's configured rates.

## Activation

1. Confirm the production Payouts account, funded budget, approved channels and exchange rates. The adapter targets payouts.paymobsolutions.com. Do not use checkout credentials.
2. Run `firebase functions:secrets:set PAYMOB_PAYOUT_CREDENTIALS` for the intended project. At the secure prompt supply one compact JSON object with string fields `client_id`, `client_secret`, `username` and `password`. Keep credentials out of source, logs and client configuration.
3. Set `ENABLE_PAYMOB_PAYOUTS=true` in the project-specific Functions environment before deploying. Deploy `functions:affiliateService` and the rebuilt frontend together. The flag controls secret binding at deployment.
4. Validate the merchant configuration with Paymob before authorizing any production payout. The local tests use simulated provider and database responses. Run `node --test functions/tests/affiliate-wallet-payout.test.mjs` from the repository root.

## Reconciliation

Use **Check transfer** for a pending item. This queries the original client reference and never submits a second transfer. There is no background polling. A confirmed failure releases the reservation. An ambiguous response, including a missing reference or mismatched recipient, keeps the commission locked and funds reserved. If that persists, reconcile the UUID from the modal with the Paymob merchant account and the server-side affiliateTransfers record. Do not retry manually or clear a hold without confirming the external outcome. Keep credentials available until outstanding transfers have been reconciled.
