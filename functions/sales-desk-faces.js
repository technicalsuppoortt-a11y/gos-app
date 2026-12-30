/**
 * Faces for the AI assistant, drawn with the platform's own OpenAI key. An account describes a person who does not exist,
 * looks at the first picture, and only then the same face is drawn four more times: mouth open, round and wide, and eyes
 * closed. The visitor's page moves between those five pictures, so a call itself costs nothing extra.
 * Paid by the platform, so it is off until the super admin switches it on, on top of the account's own AI switch.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { logger } from 'firebase-functions';
import { needAi } from './sales-desk-ai-access.js';
import { refuse, text } from './sales-desk-text.js';
import { drawPicture } from './sales-desk-voice.js';

export const MOST_FACES = 8;
/** New faces in 30 days, and the four extra pictures of each. */
const NEW_FACES = 15, EXTRA_PICTURES = 60;
const SAME = 'Keep everything else exactly the same: the same person, pose, camera, light, hair, clothes and background, at exactly the same place and size in the picture. Change nothing but ';
const PARTS = {
  open: `${SAME}the mouth: it is open as if saying "ah", with the upper teeth just visible.`,
  round: `${SAME}the mouth: the lips are rounded and pushed forward a little, as if saying "oh".`,
  wide: `${SAME}the mouth: the lips are stretched and slightly open with the teeth together, as if saying "ee".`,
  blink: `${SAME}the eyes: both eyes are closed, relaxed, as in the middle of a blink.`,
};
const FIRST = about => [
  'A photorealistic head-and-shoulders portrait of an invented person who does not exist. This is not a real person, not a famous person and does not look like one.',
  `About this person: ${about}.`,
  'They look straight into the camera with a friendly, relaxed face. The mouth is closed. The head is upright and in the middle, the whole head and both shoulders are visible, with some space above the hair. Modest, professional clothes. An adult.',
  'Soft even studio light and a plain, blurred, light lilac background. No text, no logo, no hands, no jewellery in front of the face.',
].join(' ');

const folder = (tenantId, id) => `salesFaces/${tenantId}/${id}/`;
const isFace = id => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id);
const shown = doc => { const { about, parts = {}, at } = doc.data(); return { id: doc.id, about, parts, ready: ['base', ...Object.keys(PARTS)].every(part => parts[part]), at }; };
/** Open to everyone who has the address, because every visitor of the live page sees the face. Nobody can guess the address. */
async function keep(bucket, path, picture) {
  const token = randomUUID();
  await bucket.file(path).save(picture, { resumable: false, contentType: 'image/webp', metadata: { cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } } });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

/** Whether an account may have faces made: the platform's switch and an OpenAI key. */
export async function facesOpen(db) {
  const [platform, key] = await db.getAll(db.doc('salesDeskAdmins/platform'), db.doc('salesDeskAdmins/openai'));
  return platform.data()?.faces === true && Boolean(key.data()?.key);
}

export async function facesRequest(db, root, input, at, { bucket, limit }) {
  const faces = root.collection('faces'), tenantId = root.id;
  if (input.act === 'list') return { open: await facesOpen(db), faces: (await faces.orderBy('at', 'desc').limit(MOST_FACES).get()).docs.map(shown) };
  if (input.act === 'delete') {
    if (!isFace(input.id)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    // One that visitors see now stays until another one is chosen.
    if ((await root.get()).data()?.agent?.face?.id === input.id && (await root.get()).data().agent.face.on) throw refuse('failed-precondition', 'face-used', 'Visitors see this face now.');
    await bucket.deleteFiles({ prefix: folder(tenantId, input.id) });
    await faces.doc(input.id).delete();
    return { ok: true };
  }
  await needAi(db, tenantId);
  if (!await facesOpen(db)) throw refuse('failed-precondition', 'faces-off', 'Making faces is not switched on.');

  const draw = async (id, part, ask) => {
    let picture;
    try { picture = await drawPicture(db, { now: at, who: tenantId, ...ask }); } catch (error) {
      logger.error('AI Sales Agent could not draw a face.', { part, problem: error.message });
      throw error.blocked ? refuse('invalid-argument', 'face-refused', 'OpenAI did not draw this description.') : refuse('unavailable', 'ai', 'The AI did not answer.');
    }
    return keep(bucket, `${folder(tenantId, id)}${part}-${randomBytes(3).toString('hex')}.webp`, picture);
  };
  if (input.act === 'draw') {
    const about = text(input.about, 400, 'face');
    if (about.length < 5) throw refuse('invalid-argument', 'face-about', 'Describe the person in a few words.');
    if ((await faces.count().get()).data().count >= MOST_FACES) throw refuse('failed-precondition', 'faces-full', 'Delete a face first.');
    await limit('faces', NEW_FACES);
    const id = randomBytes(8).toString('hex'), base = await draw(id, 'base', { prompt: FIRST(about) });
    await faces.doc(id).set({ about, parts: { base }, at: new Date(at).toISOString() });
    return { face: shown(await faces.doc(id).get()) };
  }
  if (input.act === 'part') {
    if (!isFace(input.id) || !Object.hasOwn(PARTS, input.part)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
    const saved = await faces.doc(input.id).get();
    if (!saved.exists) throw refuse('not-found', 'reload', 'Reload the page and try again.');
    if (saved.data().parts[input.part]) return { face: shown(saved) };
    await limit('face-parts', EXTRA_PICTURES);
    const [file] = (await bucket.getFiles({ prefix: `${folder(tenantId, input.id)}base-` }))[0], [first] = await file.download();
    const address = await draw(input.id, input.part, { prompt: PARTS[input.part], first });
    await saved.ref.update({ [`parts.${input.part}`]: address });
    return { face: shown(await saved.ref.get()) };
  }
  throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
}
