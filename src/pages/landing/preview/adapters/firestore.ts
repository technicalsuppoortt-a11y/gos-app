import { cloudStorage, readEntity } from './workspace';
type Ref = { path: string; collection?: boolean };
export const doc = (_db: unknown, ...parts: string[]): Ref => ({ path: parts.join('/') });
export const collection = (_db: unknown, ...parts: string[]): Ref => ({ path: parts.join('/'), collection: true });
export const collectionGroup = collection;
export const getFirestore = () => ({});
export const initializeFirestore = () => ({});
export const query = (ref: Ref, ..._constraints: unknown[]) => ref;
export const where = (..._args: unknown[]) => ({});
export const documentId = () => '__name__';
export const orderBy = (..._args: unknown[]) => ({});
export const startAfter = (..._args: unknown[]) => ({});
export const limit = (..._args: unknown[]) => ({});
function documentData(path: string) {
  if (path.endsWith('/marketingTracking')) return { metaId: '', googleId: '', enabled: false, customEvents: [], advancedMode: false, webhookUrl: '' };
  if (path.endsWith('/paymentMethods')) return { methods: [] };
  if (path.includes('/members/')) return { active: true, role: 'Owner', permissions: ['*'] };
  return JSON.parse(cloudStorage.getItem('demo:doc:' + path) ?? 'null') ?? undefined;
}
function snapshot(ref: Ref) {
  const rows = ref.collection ? readEntity(ref.path.split('/').at(-1)!) : [];
  const data = documentData(ref.path);
  const docs = rows.map(row => ({ id: row.id, ref: { path: ref.path + '/' + row.id, parent: { id: ref.path.split('/').at(-1) } }, data: () => row, exists: () => true }));
  return { id: ref.path.split('/').at(-1), exists: () => data !== undefined, data: () => data, docs, docChanges: () => docs.map((doc, index) => ({ type: 'added' as const, doc, oldIndex: -1, newIndex: index })), empty: !docs.length, size: docs.length, metadata: { fromCache: false }, forEach: (fn: (doc: typeof docs[number]) => void) => docs.forEach(fn) };
}
export const getDoc = async (ref: Ref) => snapshot(ref);
export const getDocs = getDoc;
export const getCountFromServer = async (ref: Ref) => ({ data: () => ({ count: snapshot(ref).size }) });
type SnapshotListener = (value: ReturnType<typeof snapshot>) => void;
export function onSnapshot(ref: Ref, listener: SnapshotListener | { includeMetadataChanges: boolean }, next?: SnapshotListener) {
  let active = true;
  const emit = typeof listener === 'function' ? listener : next;
  queueMicrotask(() => { if (active) emit?.(snapshot(ref)); });
  return () => { active = false; };
}
const deny = async (..._args: unknown[]) => { throw new Error('This is a read-only demonstration.'); };
export const setDoc = deny, updateDoc = deny, deleteDoc = deny, addDoc = deny, runTransaction = deny;
export const writeBatch = () => ({ set: () => {}, update: () => {}, delete: () => {}, commit: deny });
export const serverTimestamp = () => new Date();
export const deleteField = () => undefined;
export const Timestamp = { fromDate: (date: Date) => date, fromMillis: (time: number) => new Date(time) };
