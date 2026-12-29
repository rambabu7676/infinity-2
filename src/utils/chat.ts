import type { ChatParticipantProfile, ConversationItem } from '../types';

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_CONVERSATIONS_LIMIT = 50;
export const MAX_MESSAGES_LIMIT = 100;

export function buildConversationId(uidA: string, uidB: string): string {
  const a = (uidA || '').trim();
  const b = (uidB || '').trim();
  if (!a || !b || a === b || a === 'guest_user' || b === 'guest_user') {
    throw new Error('दोनों वैध यूज़र ज़रूरी हैं');
  }
  const sorted = [a, b].sort();
  return `${sorted[0]}__${sorted[1]}`;
}

export function isValidConversationIdForUser(conversationId: string, uid: string): boolean {
  const cleanUid = (uid || '').trim();
  if (!conversationId || !cleanUid || cleanUid === 'guest_user') return false;
  const parts = conversationId.split('__');
  if (parts.length !== 2) return false;
  if (!parts[0] || !parts[1] || parts[0] === parts[1]) return false;
  if (parts[0] === 'guest_user' || parts[1] === 'guest_user') return false;
  return parts[0] === cleanUid || parts[1] === cleanUid;
}

export function sanitizeMessageText(raw: string, maxLen: number = MAX_MESSAGE_LENGTH): string {
  return (raw || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sortConversationsByRecent(conversations: ConversationItem[]): ConversationItem[] {
  return [...conversations].sort(
    (a, b) => (b.lastMessageAt || b.updatedAt || 0) - (a.lastMessageAt || a.updatedAt || 0)
  );
}

export function getOtherParticipantUid(conversation: ConversationItem, currentUid: string): string {
  const other = (conversation.participants || []).find((uid) => uid && uid !== currentUid);
  return other || '';
}

export function getOtherParticipantProfile(
  conversation: ConversationItem,
  currentUid: string
): ChatParticipantProfile {
  const otherUid = getOtherParticipantUid(conversation, currentUid);
  const fromMap = otherUid ? conversation.participantProfiles?.[otherUid] : undefined;
  if (fromMap) return fromMap;
  const otherUsername =
    (conversation.participantUsernames || []).find((u) => u && u.trim()) || 'user';
  return {
    uid: otherUid,
    username: otherUsername,
    name: otherUsername,
    avatarUrl: '',
  };
}

export function getUnreadCountForUser(conversation: ConversationItem, currentUid: string): number {
  if (!currentUid || !conversation.unreadBy) return 0;
  const raw = conversation.unreadBy[currentUid];
  return typeof raw === 'number' && raw > 0 ? Math.floor(raw) : 0;
}

export function formatChatTimestamp(ts?: number | null): string {
  if (!ts || ts <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'अभी';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}मि`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}घं`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}दि`;
  const d = new Date(ts);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function canSendPrivateMessage(params: {
  senderUid?: string;
  senderIsGuest?: boolean;
  recipientUid?: string;
  recipientUsername?: string;
  text: string;
  blockedAllSet?: Set<string>;
}): { ok: boolean; reason?: string; cleanText?: string } {
  if (!params.senderUid || params.senderIsGuest || params.senderUid === 'guest_user') {
    return { ok: false, reason: 'मैसेज भेजने के लिए लॉगिन करें।' };
  }
  if (!params.recipientUid || params.recipientUid === 'guest_user') {
    return { ok: false, reason: 'अमान्य प्राप्तकर्ता।' };
  }
  if (params.senderUid === params.recipientUid) {
    return { ok: false, reason: 'आप स्वयं को मैसेज नहीं भेज सकते।' };
  }
  if (params.recipientUsername && params.blockedAllSet?.has(params.recipientUsername)) {
    return { ok: false, reason: 'आप इस यूज़र को मैसेज नहीं भेज सकते' };
  }
  const cleanText = sanitizeMessageText(params.text);
  if (!cleanText) {
    return { ok: false, reason: 'कृपया मैसेज लिखें।' };
  }
  return { ok: true, cleanText };
}
