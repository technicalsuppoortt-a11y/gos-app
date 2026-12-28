// The finished Business Builder plan of Joe Academy, carried into Launch Brand together with the one-time ticket.
// It is read on this server with the student's own Joe Academy sign-in, so nothing travels through the browser.
const SCHEMA = 1; // the same number as LAUNCH_BRAND_SCHEMA in Joe Academy (functions/src/businessBuilder/launchBrand.js)
const MAX_LENGTH = 720_000;

/** Returns { planId, version, json }, or null when there is no plan. A failure never stops Launch Brand from opening. */
export async function readBusinessPlan({ base, bearer, profile, decode, fetchImpl = fetch }) {
  const { planId, handedOverVersion } = profile?.businessBuilder ?? {};
  if (typeof planId !== 'string' || !/^[A-Za-z0-9_-]{1,140}$/.test(planId) || !(Number(handedOverVersion) > 0)) return null;
  try {
    const response = await fetchImpl(`${base}/businessPlans/${encodeURIComponent(planId)}/extras/launchBrand`, {
      headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const { schema, version, json } = decode((await response.json()).fields);
    if (Number(schema) !== SCHEMA || !(Number(version) > 0) || typeof json !== 'string' || json.length > MAX_LENGTH) throw new Error('unknown format');
    if (JSON.parse(json).planId !== planId) throw new Error('another plan');
    return { planId, version: Number(version), json };
  } catch (error) {
    console.warn('Business Builder plan was not read', { message: error.message });
    return null;
  }
}

/** One copy for each student: users/{uid}/businessPlan/current in the Launch Brand database. The browser can only read it. */
export async function saveBusinessPlan(profileRef, plan, receivedAt) {
  if (!plan) return false;
  await profileRef.collection('businessPlan').doc('current').set({ ...plan, receivedAt });
  return true;
}
