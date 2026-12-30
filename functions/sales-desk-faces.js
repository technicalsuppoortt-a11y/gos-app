/**
 * Faces that accounts had drawn with OpenAI before the platform had its own realistic people. No new ones are made:
 * an account can still use the ones it has, or delete them.
 */
import { refuse } from './sales-desk-text.js';

const PARTS = ['base', 'open', 'round', 'wide', 'blink'];
const isFace = id => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id);

export async function facesRequest(root, input, { bucket }) {
  const faces = root.collection('faces');
  if (input.act === 'list') {
    const own = await faces.orderBy('at', 'desc').limit(20).get();
    return { own: own.docs.map(doc => ({ id: doc.id, about: doc.data().about, parts: doc.data().parts ?? {} })).filter(({ parts }) => PARTS.every(part => parts[part])) };
  }
  if (input.act !== 'delete' || !isFace(input.id)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  // One that visitors see now stays until another one is chosen.
  const { agent } = (await root.get()).data() ?? {};
  if (agent?.face?.id === input.id && agent.face.on) throw refuse('failed-precondition', 'face-used', 'Visitors see this face now.');
  await bucket.deleteFiles({ prefix: `salesFaces/${root.id}/${input.id}/` });
  await faces.doc(input.id).delete();
  return { ok: true };
}
