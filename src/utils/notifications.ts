import type { NotificationItem, NotificationSettings, NotificationType } from '../types';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  likes: true,
  comments: true,
  replies: true,
  follows: true,
  mentions: true,
  messages: true,
  inAppAlerts: true,
};

export function normalizeNotificationSettings(
  settings?: Partial<NotificationSettings> | null
): NotificationSettings {
  if (!settings || typeof settings !== 'object') {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
  return {
    enabled: settings.enabled !== false,
    likes: settings.likes !== false,
    comments: settings.comments !== false,
    replies: settings.replies !== false,
    follows: settings.follows !== false,
    mentions: settings.mentions !== false,
    messages: settings.messages !== false,
    inAppAlerts: settings.inAppAlerts !== false,
  };
}

export function areNotificationSettingsEqual(
  a?: Partial<NotificationSettings> | null,
  b?: Partial<NotificationSettings> | null
): boolean {
  const na = normalizeNotificationSettings(a);
  const nb = normalizeNotificationSettings(b);
  return (
    na.enabled === nb.enabled &&
    na.likes === nb.likes &&
    na.comments === nb.comments &&
    na.replies === nb.replies &&
    na.follows === nb.follows &&
    na.mentions === nb.mentions &&
    na.messages === nb.messages &&
    na.inAppAlerts === nb.inAppAlerts
  );
}

export function isNotificationCategoryEnabled(
  settings: Partial<NotificationSettings> | null | undefined,
  type: NotificationType
): boolean {
  if (type === 'safety_warning') return true;
  const normalized = normalizeNotificationSettings(settings);
  if (!normalized.enabled) return false;
  switch (type) {
    case 'like':
      return normalized.likes;
    case 'comment':
      return normalized.comments;
    case 'reply':
      return normalized.replies;
    case 'follow':
    case 'follow_request':
      return normalized.follows;
    case 'mention':
      return normalized.mentions;
    case 'message':
      return normalized.messages !== false;
    default:
      return true;
  }
}

export function extractMentionedUsernames(
  text: string,
  excludeUsernames: string[] = [],
  maxMentions = 5
): string[] {
  if (!text) return [];
  const excluded = new Set(
    excludeUsernames.map((u) => (u || '').trim().replace(/^@+/, '').toLowerCase()).filter(Boolean)
  );
  const seen = new Set<string>();
  const results: string[] = [];
  const regex = /(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,30})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = (match[1] || '').trim().toLowerCase();
    if (!raw || excluded.has(raw) || seen.has(raw)) continue;
    seen.add(raw);
    results.push(raw);
    if (results.length >= Math.max(1, maxMentions)) break;
  }
  return results;
}

function sanitizeIdPart(raw: string, maxLen = 40): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'x').slice(0, maxLen);
}

/**
 * Generates deterministic Firestore document IDs so repeatable actions
 * (like/unlike/relike, follow/unfollow/refollow, double taps) never create
 * duplicate notification entries for the recipient.
 */
export function buildDeterministicNotificationId(params: {
  type: NotificationType;
  actorUid: string;
  reelId?: string;
  commentId?: string;
  replyId?: string;
  sourceId?: string;
}): string {
  const actor = sanitizeIdPart(params.actorUid, 32);
  if (params.type === 'like' && params.reelId) {
    return `notif_like_${actor}_${sanitizeIdPart(params.reelId, 48)}`;
  }
  if (params.type === 'follow') {
    return `notif_follow_${actor}`;
  }
  if (params.type === 'follow_request') {
    return `notif_follow_request_${actor}`;
  }
  if (params.type === 'message' && params.sourceId) {
    return `notif_message_${actor}_${sanitizeIdPart(params.sourceId, 48)}`;
  }
  if (params.type === 'comment' && (params.commentId || params.reelId)) {
    return `notif_comment_${actor}_${sanitizeIdPart(params.commentId || params.reelId || '', 48)}`;
  }
  if (params.type === 'reply' && (params.replyId || params.commentId)) {
    return `notif_reply_${actor}_${sanitizeIdPart(params.replyId || params.commentId || '', 48)}`;
  }
  if (params.type === 'mention' && (params.sourceId || params.replyId || params.commentId || params.reelId)) {
    const src = params.sourceId || params.replyId || params.commentId || params.reelId || '';
    return `notif_mention_${actor}_${sanitizeIdPart(src, 48)}`;
  }
  return `notif_${sanitizeIdPart(params.type, 10)}_${actor}_${Date.now()}`;
}

/**
 * Merges real-time live notifications with cursor-paginated older notifications,
 * guaranteeing zero duplicates and strict newest-first order.
 */
export function mergeAndSortNotifications(
  liveItems: NotificationItem[],
  olderItems: NotificationItem[]
): NotificationItem[] {
  const byId = new Map<string, NotificationItem>();
  for (const item of olderItems) {
    if (item?.id) byId.set(item.id, item);
  }
  // Live items always win (freshest read state / metadata)
  for (const item of liveItems) {
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/**
 * Computes the accurate unread badge count without double-counting follow requests
 * that already have an unread `follow_request` notification document.
 */
export function computeTotalUnreadNotificationCount(params: {
  unreadNotifications: NotificationItem[];
  incomingFollowRequestUids: string[];
  followsEnabled: boolean;
}): number {
  const { unreadNotifications, incomingFollowRequestUids, followsEnabled } = params;
  const followRequestNotifActors = new Set<string>();
  for (const n of unreadNotifications) {
    if (!n.read && n.type === 'follow_request' && n.actorUid) {
      followRequestNotifActors.add(n.actorUid);
    }
  }
  const unreadNotifCount = unreadNotifications.filter((n) => !n.read).length;
  if (!followsEnabled) return unreadNotifCount;
  let extraLegacyRequests = 0;
  for (const uid of incomingFollowRequestUids) {
    if (uid && !followRequestNotifActors.has(uid)) {
      extraLegacyRequests += 1;
    }
  }
  return unreadNotifCount + extraLegacyRequests;
}
