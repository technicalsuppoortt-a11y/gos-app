import sarah from "../../assets/inbox/sarah.jpg";
// import omar from "../../assets/inbox/omar.jpg"; // Facebook demo contact disabled
import lina from "../../assets/inbox/lina.jpg";
import ahmed from "../../assets/inbox/ahmed.jpg";
import nour from "../../assets/inbox/nour.jpg";
import karim from "../../assets/inbox/karim.jpg";
import diana from "../../assets/inbox/diana.jpg";
import youssef from "../../assets/inbox/youssef.jpg";
import mona from "../../assets/inbox/mona.jpg";
import hassan from "../../assets/inbox/hassan.jpg";
import mohamed from "../../assets/inbox/mohamed.jpg";

export type ChannelId = "instagram" | "facebook" | "whatsapp" | "messenger" | "webchat" | "email";
export type TagId = "new" | "interested" | "booking" | "question";
export type Sender = "customer" | "ai" | "agent" | "note";
export type ActivityKind = "ai" | "customer" | "tag" | "created" | "agent" | "note" | "handoff" | "pause";
export type HandlingMode = "ai_handling" | "human_handling" | "ai_paused";

export type HandlingHistoryItem = {
  id: string;
  action: "taken_over" | "handed_back" | "ai_paused" | "ai_resumed" | "ai_handoff" | "ai_started" | string;
  from_mode?: HandlingMode | null;
  to_mode: HandlingMode;
  actor_type?: "human" | "ai" | "system";
  actor_uid?: string | null;
  actor_name?: string | null;
  reason?: string | null;
  created_at: string;
};

/** `remote` is an API path for a file the server stored (loaded with the user's token); `url` is a local preview. */
export type Attachment = { id: string; name: string; size: number; url: string; isImage: boolean; remote?: string; mime?: string };
export type VoiceNote = { url: string; duration: number };

export type InboxLiveAction = {
  type: 'book' | 'order' | 'qualify' | 'handoff' | string;
  label?: string;
  detail?: string | null;
  booking_id?: string | null;
  booking_code?: string | null;
  service_name?: string | null;
  date?: string | null;
  time?: string | null;
  location?: string | null;
  verified?: boolean;
  lead_id?: string | null;
};

export type InboxMessageButton = {
  id: string;
  title: string;
  kind?: 'reply' | 'url';
  url?: string | null;
};

export type Message = {
  id: string;
  sender: Sender;
  actorName?: string;
  text?: string;
  time: string;
  card?: "consultation";
  attachments?: Attachment[];
  voice?: VoiceNote;
  /** Delivery state of a staff reply: on its way, rejected by Meta, or sent with no answer from Meta. */
  status?: 'sending' | 'failed' | 'unconfirmed';
  /** Why a reply failed or could not be confirmed. */
  error?: string;
  /** Number of Knowledge Base citations used to generate an AI reply. */
  citationsCount?: number;
  /** Structured verified action executed by the AI Follow-Up backend (e.g. saved booking or handoff). */
  action?: InboxLiveAction | null;
  /** Interactive quick-reply / link buttons sent natively on WhatsApp, Messenger, Instagram, or Webchat. */
  buttons?: InboxMessageButton[];
  /** Emoji reactions on this message: the customer's (on any message) and the team's (on customer messages). */
  reactions?: { customer: string | null; agent: string | null };
};

export type Activity = { id: string; kind: ActivityKind; text: string; time: string };

export type Conversation = {
  id: string;
  name: string;
  avatar?: string;
  /** API path of the customer's picture saved on the server; `avatar` is Meta's link, which expires. */
  avatarPath?: string;
  initials: string;
  channel: ChannelId;
  lastInboundAt?: string | null;
  /** Meta approved this channel for replies a person types up to 7 days after the customer's last message. */
  humanAgent?: boolean;
  preview: string;
  time: string;
  unread: number;
  tags: TagId[];
  stage: string;
  source: string;
  phone: string;
  email: string;
  location: string;
  assignee: string;
  aiAutoReply: boolean;
  aiState?: string;
  handlingMode: HandlingMode;
  handlingVersion?: number;
  handledByUid?: string | null;
  handledByName?: string | null;
  takenOverAt?: string | null;
  handlingHistory: HandlingHistoryItem[];
  assistantName?: string;
  lastAction?: InboxLiveAction | null;
  takenOver: boolean;
  followUp: boolean;
  followUpRules: boolean[];
  starred: boolean;
  messages: Message[];
  activity: Activity[];
};

export const channelMeta: Record<ChannelId, { label: string }> = {
  email: { label: "Email" },
  instagram: { label: "Instagram" },
  facebook: { label: "Facebook" },
  whatsapp: { label: "WhatsApp" },
  messenger: { label: "Messenger" },
  webchat: { label: "Website Chat" },
};

export const channelOrder: ChannelId[] = [
  "instagram",
  // "facebook", // Facebook channel disabled
  "whatsapp",
  "messenger",
  "webchat",
  "email",
];

export const tagMeta: Record<TagId, { label: string; className: string }> = {
  new: {
    label: "New Lead",
    className: "bg-rose-50 text-rose-500 dark:bg-rose-500/15 dark:text-rose-300",
  },
  interested: {
    label: "Interested",
    className: "bg-blue-50 text-blue-500 dark:bg-blue-500/15 dark:text-blue-300",
  },
  booking: {
    label: "Booking",
    className: "bg-orange-50 text-orange-500 dark:bg-orange-500/15 dark:text-orange-300",
  },
  question: {
    label: "Question",
    className: "bg-purple-50 text-purple-500 dark:bg-purple-500/15 dark:text-purple-300",
  },
};

export const stages = ["New Lead", "Contacted", "Interested", "Booking", "Customer", "Lost"];

export const teamMembers = [] as {id:string;name:string;initials:string;avatar?:string}[];

export const currentUser = {id:'',name:'',initials:''};

export const followUpRuleLabels = [
  "Auto-reply to new messages",
  "Send follow-up if no response (24h)",
  "Qualify and book consultations",
];

export const replyTemplates = [] as {title:string;body:string}[];

const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

const quickThread = (customer: string, time: string, ai?: string, aiTime?: string): Message[] => [
  { id: uid("m"), sender: "customer", text: customer, time },
  ...(ai ? [{ id: uid("m"), sender: "ai" as const, text: ai, time: aiTime ?? time }] : []),
];

const baseActivity = (created: string, extra: Activity[] = []): Activity[] => [
  ...extra,
  { id: uid("a"), kind: "created", text: "Conversation created", time: created },
];

const rules = (a = true, b = true, c = true) => [a, b, c];

export const initialConversations: Conversation[] = [];

/** Fictional contacts for browser-only demos; never seed the live workspace. */
export function demoConversations(assignee: string): Conversation[] {
  const nowIso = Date.now();
  const ago = (mins: number) => new Date(nowIso - mins * 60_000).toISOString();
  const contact = (id: string, name: string, channel: ChannelId, avatar: string, details: Partial<Conversation>): Conversation => {
    const mode: HandlingMode = details.handlingMode ?? (details.takenOver ? 'human_handling' : 'ai_handling');
    return {
      id: `demo-${id}`, name, avatar, initials: name.split(' ').map(word => word[0]).join(''), channel,
      preview: '', time: 'Just now', unread: 0, tags: [], stage: 'Interested',
      source: channelMeta[channel].label, phone: '', email: `${id}@example.com`, location: 'Cairo, Egypt',
      assignee, aiAutoReply: mode === 'ai_handling', takenOver: mode === 'human_handling',
      handlingMode: mode, handlingVersion: 1, handlingHistory: [], assistantName: 'Nova',
      followUp: mode === 'ai_handling', followUpRules: [true, false, true],
      starred: false, messages: [], activity: [
        { id: `demo-${id}-created`, kind: 'created', text: `Conversation started from ${channelMeta[channel].label}`, time: ago(120) },
      ], ...details,
    };
  };
  return [
    contact('sarah', 'Sarah Ahmed', 'whatsapp', sarah, {
      preview: 'Yes, that would be great. What times do you have available?', time: ago(2), unread: 2,
      tags: ['booking', 'interested'], stage: 'Booking', phone: '+20 100 555 0142', location: 'Riyadh, KSA', starred: true,
      handlingMode: 'ai_handling', aiAutoReply: true, takenOver: false, handlingVersion: 3, assistantName: 'Nova',
      messages: [
        { id: 'demo-sarah-1', sender: 'customer', text: 'Hi! I found your skincare consultation on Instagram. I run a small skincare brand and want help with our launch.', time: ago(14) },
        { id: 'demo-sarah-2', sender: 'ai', actorName: 'Nova', text: 'Hi Sarah! Happy to help. Are you looking for support with launch strategy, paid ads, or both?', time: ago(12) },
        { id: 'demo-sarah-3', sender: 'customer', text: 'Both ideally. We are planning to launch next month with a budget of around $3,000 for the first campaign.', time: ago(9) },
        { id: 'demo-sarah-4', sender: 'ai', actorName: 'Nova', text: 'Great! I can help you with a launch plan, ad setup, and a clear budget allocation. Would you like to book a discovery call to go over the details?', time: ago(6) },
        { id: 'demo-sarah-5', sender: 'customer', text: 'Yes, that would be great. What times do you have available?', time: ago(2) },
      ],
      handlingHistory: [
        { id: 'hh-s-1', action: 'ai_resumed', from_mode: 'human_handling', to_mode: 'ai_handling', actor_type: 'ai', actor_name: 'Nova', created_at: ago(18) },
        { id: 'hh-s-2', action: 'taken_over', from_mode: 'ai_handling', to_mode: 'human_handling', actor_type: 'human', actor_name: assignee, created_at: ago(35) },
        { id: 'hh-s-3', action: 'ai_started', from_mode: null, to_mode: 'ai_handling', actor_type: 'ai', actor_name: 'Nova', created_at: ago(68) },
      ],
      activity: [],
    }),
    contact('lina', 'Lina Mostafa', 'instagram', lina, {
      preview: 'Do you have the serum in stock?', time: ago(14), unread: 0,
      tags: ['question'], stage: 'Contacted', location: 'Giza, Egypt',
      handlingMode: 'human_handling', aiAutoReply: false, takenOver: true, handledByName: assignee, handlingVersion: 2, assistantName: 'Nova',
      messages: [
        { id: 'demo-lina-1', sender: 'customer', text: 'Good morning! Do you have the serum in stock?', time: ago(22) },
        { id: 'demo-lina-2', sender: 'agent', actorName: assignee, text: 'Good morning, Lina! Yes, we have it available and ready to ship today.', time: ago(16) },
      ],
      handlingHistory: [
        { id: 'hh-l-1', action: 'taken_over', from_mode: 'ai_handling', to_mode: 'human_handling', actor_type: 'human', actor_name: assignee, reason: 'manual_reply', created_at: ago(16) },
        { id: 'hh-l-2', action: 'ai_started', from_mode: null, to_mode: 'ai_handling', actor_type: 'ai', actor_name: 'Nova', created_at: ago(25) },
      ],
      activity: [],
    }),
    contact('ahmed', 'Ahmed Fathy', 'messenger', ahmed, {
      preview: "What's the monthly plan?", time: ago(28), unread: 1,
      tags: ['new'], stage: 'New Lead', location: 'Cairo, Egypt',
      handlingMode: 'ai_paused', aiAutoReply: false, takenOver: false, handlingVersion: 2, assistantName: 'Nova',
      messages: [
        { id: 'demo-ahmed-1', sender: 'customer', text: "Hi, what's the monthly plan and does it include onboarding?", time: ago(28) },
      ],
      handlingHistory: [
        { id: 'hh-a-1', action: 'ai_paused', from_mode: 'ai_handling', to_mode: 'ai_paused', actor_type: 'human', actor_name: assignee, created_at: ago(20) },
      ],
      activity: [],
    }),
  ];
}

export const demoReplyTemplates = [
  { title: 'Book a discovery call', body: 'Thanks for your interest! We can arrange a 30-minute online discovery call. Which day and time work best for you?' },
  { title: 'Compare our packages', body: 'The Starter package covers your website and booking page. Growth also includes launch planning, campaign support and monthly reporting. I’d be happy to help you choose.' },
  { title: 'Confirm onboarding', body: 'Your onboarding call is confirmed. Please bring your logo, brand photos and your main goals. We look forward to meeting you!' },
];

export const makeId = uid;
