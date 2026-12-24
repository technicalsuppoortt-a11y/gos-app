// Moves team passwords out of the records the whole team can read, into settings/team_*/credentials.
// It only counts what it finds unless --apply is given:
//   node scripts/move-team-passwords.mjs --project upklick-staging [--apply]
import { createRequire } from 'node:module';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { FieldPath, FieldValue, getFirestore } = require('firebase-admin/firestore');

const projectId = process.argv[process.argv.indexOf('--project') + 1];
if (!process.argv.includes('--project') || !projectId) throw new Error('Add --project <Firebase project id>.');
const apply = process.argv.includes('--apply');
const db = getFirestore(initializeApp({ projectId, ...(process.env.FIRESTORE_EMULATOR_HOST ? {} : { credential: applicationDefault() }) }));

const members = (await db.collectionGroup('members').get()).docs.filter(doc => /^settings\/team_[^/]+\/members\//.test(doc.ref.path) && 'authPassword' in doc.data());
const lookups = (await db.collection('settings').where(FieldPath.documentId(), '>=', 'teamMember').where(FieldPath.documentId(), '<', 'teamMember`').get()).docs
  .filter(doc => /^teamMember(Uid)?_/.test(doc.id) && 'authPassword' in doc.data());
const withoutSignIn = members.filter(doc => !doc.data().authUid && !doc.data().deleted);

if (apply) {
  for (const doc of members) {
    const credential = doc.ref.parent.parent.collection('credentials').doc(doc.id);
    await db.runTransaction(async tx => {
      const { authPassword } = (await tx.get(doc.ref)).data() ?? {};
      if (!(await tx.get(credential)).exists && authPassword) tx.set(credential, { authPassword, updatedAt: new Date().toISOString(), updatedBy: 'move-team-passwords' });
      tx.update(doc.ref, { authPassword: FieldValue.delete() });
    });
  }
  for (const doc of lookups) await doc.ref.update({ authPassword: FieldValue.delete() });
}
console.log(`${projectId}: ${members.length} team records and ${lookups.length} sign-in lookups ${apply ? 'cleaned' : 'hold a password'}.`);
if (withoutSignIn.length) console.log(`${withoutSignIn.length} members have no sign-in yet. Their workspace owner needs to open each one in Settings > Team and save it again.`);
