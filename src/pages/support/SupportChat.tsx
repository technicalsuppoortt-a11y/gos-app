import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Timestamp, collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { ArrowLeft, CheckCheck, MessageCircle, Mic, Square, Paperclip, Reply, Send, X, Plus, MoreHorizontal, Copy, Forward, Pencil, Trash2, Smile, Pin, PinOff, RefreshCw } from 'lucide-react';
import type { RootState } from '../../store';
import { auth, db, storage, callBackend, backendError } from '../../backend/firebase';
import { registerScopedCacheClearer } from '../../backend/bootCache';
import { useUILanguage, translateText } from '../../i18n/display';
import { SupportDialog } from './SupportDialog';
import { SupportMedia } from './SupportMedia';
import { fetchSupportContacts, readCachedSupportContacts, readCachedSupportRooms, writeCachedSupportRooms } from './supportPrefetch';
import { formatDuration, inspectAudio, roleLabel, roomKey, tokenizeSupportLinks, type Contact, type Attachment, type Message, type Room } from './support-model';
import './support.css';

const SupportAssignments = lazy(() => import('./SupportAssignments').then(m => ({ default: m.SupportAssignments })));

function SupportLinkedText({ text }: { text: string }) {
  const parts = tokenizeSupportLinks(text);
  if (!parts.some(part => part.kind === 'link')) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.kind === 'link' ? (
          <a
            key={`${index}-${part.href}`}
            className="support-message-link"
            dir="ltr"
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
          >
            {part.value}
          </a>
        ) : (
          <span key={index}>{part.value}</span>
        )
      )}
    </>
  );
}

const request = <T,>(data: Record<string, unknown>, timeout?: number) => callBackend<T>('supportChat', data, timeout);
const emojis = ['👍', '❤️', '😂', '🎉', '🙏', '👀'];
const INITIAL_MESSAGE_LIMIT = 50;
const ROOMS_LIST_LIMIT = 100;
const MAX_CACHED_MESSAGE_ROOMS = 15;
const roomMessagesCache = new Map<string, Message[]>();

registerScopedCacheClearer(() => {
  roomMessagesCache.clear();
});

function setCachedRoomMessages(key: string, nextMessages: Message[]) {
  if (roomMessagesCache.has(key)) roomMessagesCache.delete(key);
  roomMessagesCache.set(key, nextMessages);
  if (roomMessagesCache.size > MAX_CACHED_MESSAGE_ROOMS) {
    const oldest = roomMessagesCache.keys().next().value;
    if (oldest) roomMessagesCache.delete(oldest);
  }
}

export function SupportChat() {
  const { user, role, tenant } = useSelector((s: RootState) => s.auth);
  const tenantId = tenant?.id ?? '';
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const t = (en: string, arabic: string) => ar ? arabic : translateText(en);
  const formatSupportTime = (dt: Date | undefined) => {
    if (!dt) return '';
    if (ar) return dt.toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
    if (uiLang.startsWith('nl')) return dt.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (uiLang.startsWith('de')) return dt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', hour12: false });
    return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };
  const initialContacts = user?.id && role ? readCachedSupportContacts(user.id, role, tenantId) : null;
  const initialRooms = user?.id ? readCachedSupportRooms(user.id, tenantId) : null;
  const [contacts, setContacts] = useState<Contact[]>(() => initialContacts ?? []);
  const [selected, setSelected] = useState<Contact | null>(() => (role === 'USER' && initialContacts?.length === 1 ? initialContacts[0] : null));
  const [roomId, setRoomId] = useState(''), [openedRoomId, setOpenedRoomId] = useState(''), [messages, setMessages] = useState<Message[]>([]), [optimisticMessages, setOptimisticMessages] = useState<Message[]>([]), [rooms, setRooms] = useState<Room[]>(() => initialRooms ?? []), [roomsLoaded, setRoomsLoaded] = useState(() => Boolean(initialRooms));
  const [pinnedMessages, setPinnedMessages] = useState<Message[]>([]);
  const [search, setSearch] = useState(''), [text, setText] = useState(''), [files, setFiles] = useState<File[]>([]), [reply, setReply] = useState<Message | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [loading, setLoading] = useState(() => Boolean(user?.id && role && !initialContacts)), [busy, setBusy] = useState(false);
  const [contactsError, setContactsError] = useState(''), contactsLoaded = useRef(Boolean(initialContacts));
  const [contactRevision, setContactRevision] = useState(0), [tab, setTab] = useState<'USER' | 'SUPER_ADMIN'>('USER');
  const [picker, setPicker] = useState<'new' | Message | null>(null), [pickerSearch, setPickerSearch] = useState('');
  const [editing, setEditing] = useState<string | null>(null), [editText, setEditText] = useState('');
  const [menu, setMenu] = useState<{ id: string; above: boolean } | null>(null), [reactionId, setReactionId] = useState('');
  const [messageLimit, setMessageLimit] = useState(INITIAL_MESSAGE_LIMIT), [recording, setRecording] = useState(false), [recordingSeconds, setRecordingSeconds] = useState(0);
  const end = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), menuElement = useRef<HTMLDivElement>(null);
  const pending = useRef<{ signature: string; messageId: string; attachments: Attachment[] } | null>(null);
  const forwarding = useRef<{ source: string; target: string; id: string } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null), mounted = useRef(true), recordingTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const olderScroll = useRef<{ top: number; height: number } | null>(null), serial = useRef(0);
  const lastReadMarkerRef = useRef('');
  useEffect(() => {
    const cachedRooms = user?.id ? readCachedSupportRooms(user.id, tenantId) : null;
    const cachedContacts = user?.id && role ? readCachedSupportContacts(user.id, role, tenantId) : null;
    serial.current++; lastReadMarkerRef.current = ''; setSelected(role === 'USER' && cachedContacts?.length === 1 ? cachedContacts[0] : null); setRoomId(''); setOpenedRoomId(''); setMessages([]); setRooms(cachedRooms ?? []); setRoomsLoaded(Boolean(cachedRooms)); setContacts(cachedContacts ?? []); setBusy(false); setError(''); setNotice(''); setContactsError(''); contactsLoaded.current = Boolean(cachedContacts); pending.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    recorder.current?.stream.getTracks().forEach(track => track.stop());
    clearInterval(recordingTimer.current); setRecording(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tenantId]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearInterval(recordingTimer.current); if (recorder.current) { recorder.current.onstop = null; if (recorder.current.state !== 'inactive') recorder.current.stop(); recorder.current.stream.getTracks().forEach(track => track.stop()); } }; }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuElement.current?.contains(e.target as Node)) { setMenu(null); setReactionId(''); } };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(null); setReactionId(''); } };
    document.addEventListener('click', close); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', escape); };
  }, [menu]);
  async function voiceNote() {
    if (recording) { recorder.current?.stop(); return; }
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error(t('Voice recording is unavailable in this browser.', 'التسجيل الصوتي غير متاح في هذا المتصفح.'));
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const instance = new MediaRecorder(stream), chunks: Blob[] = [], started = Date.now(), generation = serial.current;
      recorder.current = instance;
      clearInterval(recordingTimer.current);
      recordingTimer.current = setInterval(() => { const seconds = Math.floor((Date.now() - started) / 1000); setRecordingSeconds(seconds); if (seconds >= 60 && instance.state !== 'inactive') instance.stop(); }, 250);
      instance.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      instance.onstop = async () => {
        clearInterval(recordingTimer.current); instance.stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunks, { type: instance.mimeType });
        if (!mounted.current || generation !== serial.current) return;
        setRecording(false); setRecordingSeconds(0);
        if (!blob.size || blob.size > 10485760) { setError(t('Voice note must be under 10 MB.', 'يجب أن يكون التسجيل أقل من 10 ميجابايت.')); return; }
        setFiles(previous => [...previous.slice(0, 2), new File([blob], `voice-${Date.now()}.${instance.mimeType.includes('mp4') ? 'm4a' : 'webm'}`, { type: instance.mimeType })]);
      };
      instance.start(); setRecording(true); setRecordingSeconds(0); setError('');
    } catch (e) { stream?.getTracks().forEach(track => track.stop()); setError(backendError(e)); }
  }
  useEffect(() => {
    if (!user?.id || !role) {
      setLoading(false);
      return;
    }
    let active = true; setError(''); setContactsError('');
    // Render the last known contact list instantly while the backend refreshes it.
    const cached = readCachedSupportContacts(user.id, role, tenantId);
    if (cached) {
      setContacts(cached);
      contactsLoaded.current = true;
      setLoading(false);
      if (role === 'USER' && cached.length === 1) setSelected(previous => previous ?? cached[0]);
    } else if (!contactsLoaded.current) {
      setLoading(true);
    }
    void fetchSupportContacts(user.id, role, contactRevision > 0, tenantId).then(next => {
      if (!active) return;
      contactsLoaded.current = true;
      setContacts(next); setContactsError('');
      if (role === 'USER' && next.length === 1) setSelected(previous => previous ?? next[0]);
    }).catch(e => {
      if (!active) return;
      const timedOut = (e as { code?: string })?.code?.includes('deadline-exceeded');
      const message = timedOut ? t('Loading contacts took too long. Check your connection and try again.', 'استغرق تحميل جهات الاتصال وقتًا طويلًا. تحقّق من الاتصال وحاول مرة أخرى.') : backendError(e);
      // Keep any cached list usable; surface the failure inline with a retry action.
      setContactsError(message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, role, tenantId, contactRevision]);
  const selectedRoomId = selected && user?.id ? roomKey(user.id, selected.id) : '';
  const singleUserRoomId = role === 'USER' && !selected && rooms.length === 1 ? rooms[0].id : '';
  const activeRoomId = roomId || selectedRoomId || singleUserRoomId;
  const roomExists = Boolean(roomId && (openedRoomId === roomId || rooms.some(r => r.id === roomId)));
  const activeRoomExists = Boolean(activeRoomId && (selectedRoomId ? (roomId ? roomExists : rooms.some(r => r.id === selectedRoomId)) : true));
  const roomsLoadedRef = useRef(false);
  roomsLoadedRef.current = roomsLoaded;
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const prevActiveRoomRef = useRef('');
  useEffect(() => {
    if (!user?.id) return;
    if (auth.currentUser && auth.currentUser.uid !== user.id) return;
    // Bounded query without composite orderBy to avoid requiring an undeployed Firestore index.
    return onSnapshot(
      query(collection(db, 'supportRooms'), where('participants', 'array-contains', user.id), limit(ROOMS_LIST_LIMIT)),
      snap => {
        const nextRooms = snap.docs.map(d => ({ ...d.data(), id: d.id } as Room));
        setRooms(nextRooms);
        setRoomsLoaded(true);
        writeCachedSupportRooms(user.id, tenantId, nextRooms);
      },
      e => {
        setRoomsLoaded(true);
        if ((e as { code?: string })?.code === 'permission-denied') return;
        setError(backendError(e));
      },
    );
  }, [user?.id, tenantId]);
  useEffect(() => {
    serial.current++; setRoomId(''); setOpenedRoomId(''); setOptimisticMessages([]); setText(''); setFiles([]); setReply(null); setEditing(null); setMenu(null); setMessageLimit(INITIAL_MESSAGE_LIMIT); setError(''); pending.current = null;
    if (!selected || !user?.id) return;
    let active = true;
    const immediateRoomId = roomKey(user.id, selected.id);
    setRoomId(immediateRoomId);
    // Avoid a redundant `open` callable transaction when the room document already exists.
    if (roomsLoadedRef.current && roomsRef.current.some(r => r.id === immediateRoomId)) {
      setOpenedRoomId(immediateRoomId);
      return () => { active = false; };
    }
    void request<{ roomId: string }>({ operation: 'open', recipientId: selected.id })
      .then(r => {
        if (!active) return;
        const resolved = r?.roomId || immediateRoomId;
        if (resolved !== immediateRoomId) setRoomId(resolved);
        setOpenedRoomId(resolved);
      })
      .catch(() => { /* roomId already resolved deterministically; send creates/updates room */ });
    return () => { active = false; };
  }, [selected?.id, user?.id]);
  useEffect(() => {
    const cacheKey = user?.id && activeRoomId ? `${user.id}:${activeRoomId}` : '';
    if (prevActiveRoomRef.current !== activeRoomId) {
      prevActiveRoomRef.current = activeRoomId;
      const cached = cacheKey ? roomMessagesCache.get(cacheKey) : undefined;
      setMessages(cached ?? []);
      setPinnedMessages([]);
    }
    if (!activeRoomId || !activeRoomExists) return;
    if (auth.currentUser && user?.id && auth.currentUser.uid !== user.id) return;
    return onSnapshot(query(collection(db, 'supportRooms', activeRoomId, 'messages'), orderBy('createdAt', 'desc'), limit(messageLimit)), snap => {
      const nextMsgs = snap.docs.map(d => ({ ...d.data(), id: d.id } as Message)).reverse();
      const confirmedIds = new Set(nextMsgs.map(m => m.id));
      if (cacheKey) setCachedRoomMessages(cacheKey, nextMsgs);
      setMessages(nextMsgs);
      setOptimisticMessages(prev => prev.filter(m => !confirmedIds.has(m.id)));
    }, () => { /* room doc may not exist until first message is sent */ });
  }, [activeRoomId, activeRoomExists, user?.id, messageLimit]);
  const roomsById = useMemo(() => new Map(rooms.map(r => [r.id, r])), [rooms]);
  useEffect(() => {
    if (!selected || !roomId || !messages.length || !user?.id) return;
    const latestPeerMsg = [...messages].reverse().find(m => m.authorId && m.authorId !== user.id);
    if (!latestPeerMsg || document.visibilityState !== 'visible') return;
    const activeRoom = roomsById.get(roomId);
    const hasUnread = activeRoom
      ? Boolean(
          activeRoom.lastAuthorId &&
          activeRoom.lastAuthorId !== user.id &&
          (!activeRoom.readAt?.[user.id] ||
            (activeRoom.updatedAt?.toMillis?.() ?? 0) > (activeRoom.readAt[user.id]?.toMillis?.() ?? 0)),
        )
      : true;
    const marker = `${roomId}:${latestPeerMsg.id}`;
    if (!hasUnread || lastReadMarkerRef.current === marker) return;
    lastReadMarkerRef.current = marker;
    void request({ operation: 'read', recipientId: selected.id }).catch(() => {
      if (lastReadMarkerRef.current === marker) lastReadMarkerRef.current = '';
    });
  }, [selected?.id, roomId, messages, user?.id, roomsById]);
  useEffect(() => {
    if (!activeRoomId || !activeRoomExists) { setPinnedMessages([]); return; }
    if (auth.currentUser && user?.id && auth.currentUser.uid !== user.id) return;
    // Independent of history pagination so older pinned attachments stay accessible.
    return onSnapshot(query(collection(db, 'supportRooms', activeRoomId, 'messages'), where('pinned', '==', true)), snap => {
      setPinnedMessages(snap.docs.map(d => ({ ...d.data(), id: d.id } as Message)).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)));
    }, e => {
      if ((e as { code?: string })?.code === 'permission-denied') return;
      setError(backendError(e));
    });
  }, [activeRoomId, activeRoomExists, user?.id]);
  useEffect(() => {
    if (olderScroll.current && list.current) { list.current.scrollTop = olderScroll.current.top + list.current.scrollHeight - olderScroll.current.height; olderScroll.current = null; }
    else if (!editing && !menu) end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);
  useEffect(() => {
    if (!roomId || !selected || !roomExists) return;
    const markRead = () => {
      const activeRoom = rooms.find(r => r.id === roomId);
      const hasUnread = Boolean(
        activeRoom?.lastAuthorId &&
        activeRoom.lastAuthorId !== user?.id &&
        (!activeRoom.readAt?.[user!.id] || (activeRoom.updatedAt?.toMillis?.() ?? 0) > (activeRoom.readAt[user!.id]?.toMillis?.() ?? 0)),
      );
      if (hasUnread && document.visibilityState === 'visible') {
        void request({ operation: 'read', recipientId: selected.id }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', markRead); return () => document.removeEventListener('visibilitychange', markRead);
  }, [roomId, roomExists, rooms, selected?.id, user?.id]);
  function choose(contact: Contact) { if (busy || recording) return; if (role === 'ADMIN' && ['USER', 'SUPER_ADMIN'].includes(contact.role)) setTab(contact.role as 'USER' | 'SUPER_ADMIN'); setSelected(contact); setPicker(null); setPickerSearch(''); }
  function changeTab(value: 'USER' | 'SUPER_ADMIN') { setTab(value); setSelected(null); setSearch(''); }
  async function send() {
    if (!selected || !roomId || recording || (!text.trim() && !files.length)) return;
    if (busy && files.length > 0) return;
    setError('');
    const generation = serial.current;
    const outgoingText = text;
    const outgoingFiles = files;
    const outgoingReply = reply;
    const messageId = crypto.randomUUID();
    const optimisticMsg: Message = {
      id: messageId,
      authorId: user!.id,
      authorName: user!.name || 'User',
      text: outgoingText,
      files: [],
      createdAt: Timestamp.now(),
      deleted: false,
      ...(outgoingReply
        ? { replyContext: { id: outgoingReply.id, text: outgoingReply.text, authorName: outgoingReply.authorName } }
        : {}),
    };
    setOptimisticMessages(prev => [...prev, optimisticMsg]);
    if (!outgoingFiles.length) {
      setText('');
      setReply(null);
    } else {
      setBusy(true);
    }
    try {
      const attachments: Attachment[] = [];
      for (const file of outgoingFiles) {
        const path = `supportAttachments/${roomId}/${user!.id}/${messageId}-${attachments.length}`;
        const audio = await inspectAudio(file);
        await uploadBytes(ref(storage, path), file, { contentType: file.type || 'application/octet-stream' });
        attachments.push({ path, name: file.name, size: file.size, type: file.type, ...audio });
      }
      if (outgoingFiles.length && mounted.current && generation === serial.current) {
        setText('');
        setFiles([]);
        setReply(null);
      }
      if (!roomExists) {
        await request<{ roomId: string }>({ operation: 'open', recipientId: selected.id }).then(r => {
          setOpenedRoomId(r?.roomId || roomId);
        }).catch(() => {});
      }
      await request({ operation: 'send', recipientId: selected.id, messageId, text: outgoingText, files: attachments, replyToId: outgoingReply?.id ?? '' });
      setOpenedRoomId(roomId);
      pending.current = null;
    } catch (e) {
      if (mounted.current && generation === serial.current) {
        setOptimisticMessages(prev => prev.filter(m => m.id !== messageId));
        setText(cur => cur || outgoingText);
        setError(backendError(e));
      }
    } finally {
      if (mounted.current && generation === serial.current) setBusy(false);
    }
  }
  async function mutate(operation: string, message: Message, extra: Record<string, unknown> = {}) {
    if (busy || !selected) return;
    const generation = serial.current;
    setBusy(true); setError('');
    try { await request({ operation, recipientId: selected.id, messageId: message.id, ...extra }); if (mounted.current && generation === serial.current) { if (operation === 'edit') setEditing(null); setMenu(null); setReactionId(''); } }
    catch (e) { if (mounted.current && generation === serial.current) setError(backendError(e)); } finally { if (mounted.current && generation === serial.current) setBusy(false); }
  }
  async function forward(target: Contact) {
    if (!picker || picker === 'new' || !selected || busy) return;
    const source = picker;
    const generation = serial.current;
    if (forwarding.current?.source !== source.id || forwarding.current.target !== target.id) forwarding.current = { source: source.id, target: target.id, id: crypto.randomUUID() };
    setBusy(true); setError('');
    try { await request({ operation: 'forward', recipientId: selected.id, messageId: source.id, targetId: target.id, forwardId: forwarding.current.id }); if (mounted.current && generation === serial.current) { forwarding.current = null; setPicker(null); setNotice(t('Message forwarded.', 'تم تحويل الرسالة.')); } }
    catch (e) { if (mounted.current && generation === serial.current) setError(backendError(e)); } finally { if (mounted.current && generation === serial.current) setBusy(false); }
  }
  async function copy(message: Message) {
    try { await navigator.clipboard.writeText(message.text); setNotice(t('Text copied.', 'تم نسخ النص.')); setMenu(null); }
    catch { setError(t('Clipboard access is unavailable. Select the text to copy it.', 'الحافظة غير متاحة. حدد النص لنسخه.')); }
  }
  const mergedMessages = [
    ...messages,
    ...optimisticMessages.filter(om => !messages.some(m => m.id === om.id)),
  ];
  const visibleMessages = mergedMessages.filter(m => !m.hiddenFor?.includes(user?.id ?? ''));
  const visiblePins = pinnedMessages.filter(m => !m.deleted && !m.hiddenFor?.includes(user?.id ?? ''));
  const scopedContacts = contacts.filter(c => role !== 'ADMIN' || c.role === tab);
  const getRoom = (c: Contact) => (user?.id ? roomsById.get(roomKey(user.id, c.id)) : undefined);
  const listContacts = scopedContacts.filter(c => c.name.toLowerCase().includes(search.toLowerCase()) && (getRoom(c) || selected?.id === c.id || role === 'USER' || c.role === 'SUPER_ADMIN')).sort((a, b) => (getRoom(b)?.updatedAt?.toMillis() ?? 0) - (getRoom(a)?.updatedAt?.toMillis() ?? 0));
  const pickerContacts = (picker === 'new' ? scopedContacts : contacts).filter(c => c.name.toLowerCase().includes(pickerSearch.toLowerCase()));
  const room = roomId ? roomsById.get(roomId) : undefined, peerRead = selected && room?.readAt?.[selected.id]?.toMillis();
  return <section className={`support-chat${selected ? ' has-thread' : ''}`} dir={ar ? 'rtl' : 'ltr'}>
    <aside className="support-contacts"><header><MessageCircle size={22}/><h1>{t('Support', 'الدعم')}</h1></header>
      {role === 'SUPER_ADMIN' && <Suspense fallback={null}><SupportAssignments onSaved={() => { setSelected(null); setContactRevision(n => n + 1); }}/></Suspense>}
      {role === 'ADMIN' && <div className="support-role-tabs" role="tablist" aria-label={t('Conversation groups', 'مجموعات المحادثات')}>{(['USER', 'SUPER_ADMIN'] as const).map(value => <button type="button" role="tab" key={value} aria-selected={tab === value} disabled={busy || recording} onClick={() => changeTab(value)}>{value === 'USER' ? t('Users', 'المستخدمون') : t('Super Admin', 'المسؤول الأعلى')}<span>{contacts.filter(c => c.role === value).length}</span></button>)}</div>}
      <div className="support-search-row"><input aria-label={t('Search contacts', 'بحث جهات الاتصال')} placeholder={t('Search conversations…', 'بحث المحادثات…')} value={search} onChange={e => setSearch(e.target.value)}/><button type="button" className="support-new-chat" aria-label={t('New Chat', 'محادثة جديدة')} title={t('New Chat', 'محادثة جديدة')} disabled={busy || recording || loading} onClick={() => { setPickerSearch(''); setContactRevision(n => n + 1); setPicker('new'); }}><Plus size={20}/></button></div>
      {loading && !contactsError && <div className="support-contacts-loading" role="status" aria-live="polite"><span className="sr-only">{t('Loading contacts…', 'جار التحميل…')}</span>{[0, 1, 2].map(i => <div key={i} className="support-contact-skeleton" aria-hidden="true"><i/><span><b/><small/></span></div>)}</div>}
      {contactsError && <div className="support-contacts-error" role="alert"><p>{contactsError}</p><button type="button" onClick={() => { setContactsError(''); setContactRevision(n => n + 1); }}><RefreshCw size={15}/>{t('Retry', 'إعادة المحاولة')}</button></div>}
      {!loading && !contactsError && !listContacts.length && <div className="support-no-chats"><p>{!scopedContacts.length ? t('No assigned contacts in this section.', 'لا توجد جهات اتصال معيّنة في هذا القسم.') : t('No conversations yet. Start a new chat.', 'لا توجد محادثات بعد. ابدأ محادثة جديدة.')}</p>{scopedContacts.length > 0 && <button type="button" onClick={() => setPicker('new')}><Plus size={16}/>{t('New Chat', 'محادثة جديدة')}</button>}</div>}
      {listContacts.map(c => { const r = getRoom(c), unread = !!r?.lastAuthorId && r.lastAuthorId !== user?.id && r?.updatedAt && (!r.readAt?.[user!.id] || r.updatedAt.toMillis() > r.readAt[user!.id].toMillis()); return <button key={c.id} disabled={busy || recording} className={selected?.id === c.id ? 'active' : ''} onClick={() => choose(c)}><span className="support-avatar">{c.name.slice(0, 2)}</span><span><b>{c.name}</b><span className={`support-role-badge role-${c.role.toLowerCase()}`}>{roleLabel(c.role, uiLang)}</span><small>{r?.hiddenPreviewFor?.includes(user!.id) ? '' : r?.lastMessage}</small></span>{unread && <i className="support-unread"/>}</button>; })}
    </aside>
    <div className="support-thread">{selected ? <><header><button type="button" aria-label={t('Back to contacts', 'عودة')} onClick={() => setSelected(null)} disabled={busy || recording}><ArrowLeft size={18}/></button><span className="support-avatar">{selected.name.slice(0, 2)}</span><div><b>{selected.name}</b><small>{t('Private support conversation', 'محادثة دعم خاصة')}</small></div><span className={`support-role-badge role-${selected.role.toLowerCase()}`}>{roleLabel(selected.role, uiLang)}</span></header>
      {visiblePins.length > 0 && <details className="support-pins" key={roomId}><summary><Pin size={14}/>{t('Pinned messages', 'الرسائل المثبتة')} ({visiblePins.length})</summary><div className="support-pins-list">{visiblePins.map(m => <div className="support-pin-item" key={m.id}><b>{m.authorName}</b>{m.text && <p><SupportLinkedText text={m.text}/></p>}{m.files.map(file => <SupportMedia key={file.path} file={file}/>)}<button type="button" disabled={busy} onClick={() => void mutate('pin', m, { pinned: false })}><PinOff size={14}/>{t('Unpin message', 'إلغاء تثبيت الرسالة')}</button></div>)}</div></details>}
      <div ref={list} className="support-messages" role="log" aria-label={t('Messages', 'الرسائل')}>
        {messages.length >= messageLimit && <button type="button" className="support-load-older" onClick={() => { if (list.current) olderScroll.current = { top: list.current.scrollTop, height: list.current.scrollHeight }; setMessageLimit(n => n + 100); }}>{t('Load earlier messages', 'تحميل الرسائل السابقة')}</button>}
        {!messages.length && roomId && <p className="support-first-message">{t('Start your conversation. Messages are private to this support thread.', 'ابدأ محادثتك. الرسائل خاصة بجهات الاتصال في هذه المحادثة.')}</p>}
        {visibleMessages.map(m => { const own = m.authorId === user?.id, parent = m.replyContext && messages.find(p => p.id === m.replyContext!.id); return <article id={`message-${m.id}`} key={m.id} className={`support-message${own ? ' own' : ''}`}>
          {m.pinned && !m.deleted && <small className="support-pinned-label"><Pin size={12}/>{t('Pinned', 'مثبتة')}</small>}
          {m.forwarded && <small className="support-forwarded"><Forward size={12}/>{t('Forwarded', 'رسالة محوّلة')}</small>}
          {m.replyContext && !m.deleted && <button type="button" className="support-quote" onClick={() => { const parentNode = document.getElementById(`message-${m.replyContext!.id}`); if (parentNode) { parentNode.scrollIntoView({ block: 'center', behavior: 'smooth' }); parentNode.classList.add('support-highlight'); setTimeout(() => parentNode.classList.remove('support-highlight'), 1400); } else { if (list.current) olderScroll.current = { top: list.current.scrollTop, height: list.current.scrollHeight }; setMessageLimit(n => n + 100); setNotice(t('Loading earlier messages. Select the reply again to jump to its parent.', 'جار تحميل الرسائل السابقة. اضغط الرد مجددًا للانتقال للرسالة الأصلية.')); } }}><b>{m.replyContext.authorName}</b>{parent?.deleted || parent?.hiddenFor?.includes(user!.id) ? t('Message unavailable', 'الرسالة غير متاحة') : parent?.text ?? m.replyContext.text}</button>}
          {editing === m.id ? <form className="support-inline-edit" onSubmit={e => { e.preventDefault(); void mutate('edit', m, { text: editText }); }}><textarea autoFocus aria-label={t('Edit message', 'تعديل الرسالة')} maxLength={5000} value={editText} onChange={e => setEditText(e.target.value)} disabled={busy}/><div><button type="button" disabled={busy} onClick={() => setEditing(null)}>{t('Cancel', 'إلغاء')}</button><button type="submit" disabled={busy || (!editText.trim() && !m.files.length)}>{t('Save edit', 'حفظ التعديل')}</button></div></form> : <p>{m.deleted ? t('Message deleted', 'تم حذف الرسالة') : <SupportLinkedText text={m.text}/>}</p>}
          {!m.deleted && m.files.map(f => <SupportMedia file={f} key={f.path}/>)}
          {!m.deleted && Object.keys(m.reactions ?? {}).length > 0 && <div className="support-reactions">{Array.from(new Set(Object.values(m.reactions ?? {}))).map(emoji => <button type="button" key={emoji} aria-label={`${t('React', 'تفاعل')} ${emoji}`} aria-pressed={m.reactions?.[user!.id] === emoji} disabled={busy} onClick={() => void mutate('react', m, { emoji })}>{emoji} <span>{Object.values(m.reactions ?? {}).filter(e => e === emoji).length}</span></button>)}</div>}
          <footer>{m.editedAt && !m.deleted && <span>{t('edited', 'معدّلة')}</span>}<time dir="ltr">{formatSupportTime(m.createdAt?.toDate())}</time>{own && <CheckCheck size={14} className={peerRead && m.createdAt && peerRead >= m.createdAt.toMillis() ? 'read' : ''}/>}{!m.deleted && <button type="button" aria-label={t('Reply', 'رد')} disabled={busy} onClick={() => setReply(m)}><Reply size={14}/></button>}<button type="button" aria-label={t('Message actions', 'إجراءات الرسالة')} disabled={busy} onClick={e => { e.stopPropagation(); const bottom = list.current?.getBoundingClientRect().bottom ?? innerHeight; setMenu(menu?.id === m.id ? null : { id: m.id, above: e.currentTarget.getBoundingClientRect().bottom + 300 > bottom }); setReactionId(''); }}><MoreHorizontal size={16}/></button></footer>
          {menu?.id === m.id && <div ref={menuElement} className={`support-message-actions ${menu.above ? 'above' : 'below'}`} role="group" aria-label={t('Message actions', 'إجراءات الرسالة')}>
            {!m.deleted && <><button type="button" onClick={() => { setReply(m); setMenu(null); }}><Reply size={15}/>{t('Reply to message', 'الرد على الرسالة')}</button><button type="button" disabled={busy} onClick={() => void mutate('pin', m, { pinned: !m.pinned })}>{m.pinned ? <PinOff size={15}/> : <Pin size={15}/>}{m.pinned ? t('Unpin message', 'إلغاء تثبيت الرسالة') : t('Pin message', 'تثبيت الرسالة')}</button><button type="button" onClick={() => setReactionId(reactionId ? '' : m.id)}><Smile size={15}/>{t('Add reaction', 'إضافة تفاعل')}</button>{reactionId === m.id && <div className="support-emoji-picker">{emojis.map(emoji => <button type="button" key={emoji} aria-label={`${t('React', 'تفاعل')} ${emoji}`} disabled={busy} onClick={() => void mutate('react', m, { emoji })}>{emoji}</button>)}</div>}{m.text && <button type="button" onClick={() => void copy(m)}><Copy size={15}/>{t('Copy text', 'نسخ النص')}</button>}<button type="button" onClick={() => { setPicker(m); setPickerSearch(''); setMenu(null); }}><Forward size={15}/>{t('Forward message', 'تحويل الرسالة')}</button>{own && <button type="button" onClick={() => { setEditing(m.id); setEditText(m.text); setMenu(null); }}><Pencil size={15}/>{t('Edit message', 'تعديل الرسالة')}</button>}</>}
            <button type="button" disabled={busy} onClick={() => void mutate('delete', m, { scope: 'me' })}><Trash2 size={15}/>{t('Delete for me', 'حذف لدي')}</button>{own && !m.deleted && <button type="button" className="support-danger" disabled={busy} onClick={() => void mutate('delete', m, { scope: 'everyone' })}><Trash2 size={15}/>{t('Delete for everyone', 'حذف لدى الجميع')}</button>}
          </div>}
        </article>; })}<div ref={end}/>
      </div>
      {reply && <div className="support-reply"><span><b>{reply.authorName}</b>{reply.text.slice(0, 100) || t('Attachment', 'مرفق')}</span><button type="button" aria-label={t('Cancel reply', 'إلغاء الرد')} onClick={() => setReply(null)} disabled={busy}><X size={14}/></button></div>}
      {files.length > 0 && <div className="support-pending-files"><div>{files.map((file, index) => <div className="support-pending-file" key={`${index}-${file.name}`}><Paperclip size={14}/><span title={file.name}>{file.name}</span><small>{Math.ceil(file.size / 1024)} KB</small><button type="button" aria-label={`${t('Remove attachment', 'إزالة المرفق')}: ${file.name}`} disabled={busy} onClick={() => setFiles(previous => previous.filter((_, i) => i !== index))}><X size={14}/></button></div>)}</div><small role="status">{busy ? t('Sending attachments…', 'جار إرسال المرفقات…') : t('Ready to send · text is optional', 'جاهزة للإرسال · النص اختياري')}</small></div>}
      {recording && <div className="support-recording" role="status"><i/>{t('Recording voice note', 'تسجيل رسالة صوتية')} {formatDuration(recordingSeconds)} / 1:00</div>}
      <form className="support-composer" onSubmit={e => { e.preventDefault(); void send(); }}><label aria-label={t('Attach files', 'إرفاق ملفات')}><Paperclip size={20}/><input type="file" multiple disabled={busy || recording || !roomId} onChange={e => { const next = Array.from(e.target.files ?? []); if (next.length > 3 || next.some(f => f.size > 10485760 || !f.size)) setError(t('Choose up to 3 files, each under 10 MB.', 'اختر 3 ملفات بحد أقصى 10 ميجابايت لكل ملف.')); else { setFiles(next); setError(''); } e.target.value = ''; }}/></label><textarea aria-label={t('Message', 'رسالة')} maxLength={5000} placeholder={t('Type a message…', 'اكتب رسالة…')} value={text} disabled={busy || recording || !roomId} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}/><button type="button" onClick={() => void voiceNote()} disabled={busy || !roomId} aria-label={recording ? t('Stop recording', 'إيقاف التسجيل') : t('Record voice note', 'تسجيل صوتي')}>{recording ? <Square size={18}/> : <Mic size={18}/>}</button><button type="submit" disabled={recording || busy || !roomId || (!text.trim() && !files.length)} aria-label={t('Send message', 'إرسال')}><Send size={19}/></button></form>
    </> : <div className="support-empty"><MessageCircle size={48}/><h2>{t('Your support workspace', 'مساحة الدعم')}</h2><p>{t('Choose a conversation or start a new chat.', 'اختر محادثة أو ابدأ محادثة جديدة.')}</p></div>}</div>
    {error && <div className="support-error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label={t('Dismiss error', 'إغلاق الخطأ')}><X size={16}/></button></div>}
    {notice && <div className="support-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label={t('Dismiss notice', 'إغلاق التنبيه')}><X size={14}/></button></div>}
    {picker && <SupportDialog title={picker === 'new' ? t('New Chat', 'محادثة جديدة') : t('Forward message', 'تحويل الرسالة')} onClose={() => { if (!busy) setPicker(null); }}><input className="support-picker-search" aria-label={t('Find a contact', 'بحث جهة اتصال')} placeholder={t('Search available contacts…', 'ابحث في جهات الاتصال المتاحة…')} value={pickerSearch} onChange={e => setPickerSearch(e.target.value)}/><div className="support-picker-list">{pickerContacts.map(c => <button type="button" key={c.id} disabled={busy} onClick={() => picker === 'new' ? choose(c) : void forward(c)}><span className="support-avatar">{c.name.slice(0, 2)}</span><span><b>{c.name}</b><small>{roleLabel(c.role, uiLang)}</small></span>{picker !== 'new' && <Forward size={16}/>}</button>)}{!pickerContacts.length && <p>{t('No eligible contacts found.', 'لا توجد جهات اتصال متاحة.')}</p>}</div>{busy && <p role="status">{t('Saving…', 'جار الحفظ…')}</p>}{error && <p className="support-dialog-error" role="alert">{error}</p>}</SupportDialog>}
  </section>;
}
