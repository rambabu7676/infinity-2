import type { PrivacySettings, UserPresence, VisibilityAudience } from '../types';

export const PRESENCE_ONLINE_TTL_MS = 3 * 60 * 1000; // 3 minutes
export const PRESENCE_HEARTBEAT_MS = 90 * 1000; // 90 seconds

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  profileVisibility: 'everyone',
  postsVisibility: 'everyone',
  activityVisibility: 'everyone',
  showOnlineStatus: true,
  showLastSeen: true,
  requireFollowApproval: false,
};

function normalizeAudience(value: unknown, fallback: VisibilityAudience): VisibilityAudience {
  if (value === 'everyone' || value === 'followers' || value === 'only_me') {
    return value;
  }
  return fallback;
}

export function normalizePrivacySettings(
  raw?: Partial<PrivacySettings> | null,
  fallbackIsPrivate: boolean = false
): PrivacySettings {
  const requireFollowApproval =
    typeof raw?.requireFollowApproval === 'boolean'
      ? raw.requireFollowApproval
      : Boolean(fallbackIsPrivate);

  const defaultAudience: VisibilityAudience = requireFollowApproval ? 'followers' : 'everyone';

  return {
    profileVisibility: normalizeAudience(raw?.profileVisibility, 'everyone'),
    postsVisibility: normalizeAudience(raw?.postsVisibility, defaultAudience),
    activityVisibility: normalizeAudience(raw?.activityVisibility, defaultAudience),
    showOnlineStatus:
      typeof raw?.showOnlineStatus === 'boolean' ? raw.showOnlineStatus : true,
    showLastSeen: typeof raw?.showLastSeen === 'boolean' ? raw.showLastSeen : true,
    requireFollowApproval,
  };
}

export function arePrivacySettingsEqual(a: PrivacySettings, b: PrivacySettings): boolean {
  return (
    a.profileVisibility === b.profileVisibility &&
    a.postsVisibility === b.postsVisibility &&
    a.activityVisibility === b.activityVisibility &&
    a.showOnlineStatus === b.showOnlineStatus &&
    a.showLastSeen === b.showLastSeen &&
    a.requireFollowApproval === b.requireFollowApproval
  );
}

export function canViewByAudience(params: {
  audience: VisibilityAudience;
  isOwner: boolean;
  isApprovedFollower: boolean;
  isBlocked?: boolean;
}): boolean {
  if (params.isOwner) return true;
  if (params.isBlocked) return false;
  if (params.audience === 'everyone') return true;
  if (params.audience === 'followers') return params.isApprovedFollower;
  return false; // 'only_me'
}

export interface ProfileAccessResult {
  canViewProfile: boolean;
  canViewPosts: boolean;
  canViewActivity: boolean;
  canViewOnlineStatus: boolean;
  canViewLastSeen: boolean;
  effectivePrivate: boolean;
  restrictionReason: 'blocked' | 'only_me' | 'followers' | null;
}

export function evaluateProfileAccess(params: {
  targetIsPrivate?: boolean;
  privacySettings?: Partial<PrivacySettings> | null;
  isOwner: boolean;
  isApprovedFollower: boolean;
  isBlocked?: boolean;
}): ProfileAccessResult {
  const normalized = normalizePrivacySettings(params.privacySettings, Boolean(params.targetIsPrivate));
  const effectivePrivate = Boolean(params.targetIsPrivate || normalized.requireFollowApproval);

  if (params.isBlocked && !params.isOwner) {
    return {
      canViewProfile: false,
      canViewPosts: false,
      canViewActivity: false,
      canViewOnlineStatus: false,
      canViewLastSeen: false,
      effectivePrivate,
      restrictionReason: 'blocked',
    };
  }

  const canViewProfile = canViewByAudience({
    audience: normalized.profileVisibility,
    isOwner: params.isOwner,
    isApprovedFollower: params.isApprovedFollower,
    isBlocked: params.isBlocked,
  });

  const effectivePostsAudience: VisibilityAudience =
    normalized.postsVisibility === 'only_me'
      ? 'only_me'
      : effectivePrivate && normalized.postsVisibility === 'everyone'
        ? 'followers'
        : normalized.postsVisibility;

  const canViewPosts =
    canViewProfile &&
    canViewByAudience({
      audience: effectivePostsAudience,
      isOwner: params.isOwner,
      isApprovedFollower: params.isApprovedFollower,
      isBlocked: params.isBlocked,
    });

  const canViewActivity =
    canViewProfile &&
    canViewByAudience({
      audience: normalized.activityVisibility,
      isOwner: params.isOwner,
      isApprovedFollower: params.isApprovedFollower,
      isBlocked: params.isBlocked,
    });

  const canViewOnlineStatus = params.isOwner
    ? normalized.showOnlineStatus
    : canViewActivity && normalized.showOnlineStatus;
  const canViewLastSeen = params.isOwner
    ? normalized.showLastSeen
    : canViewActivity && normalized.showLastSeen;

  let restrictionReason: ProfileAccessResult['restrictionReason'] = null;
  if (!canViewPosts && !params.isOwner) {
    if (
      normalized.profileVisibility === 'only_me' ||
      normalized.postsVisibility === 'only_me'
    ) {
      restrictionReason = 'only_me';
    } else {
      restrictionReason = 'followers';
    }
  }

  return {
    canViewProfile,
    canViewPosts,
    canViewActivity,
    canViewOnlineStatus,
    canViewLastSeen,
    effectivePrivate,
    restrictionReason,
  };
}

export function buildPresencePayload(params: {
  uid: string;
  username: string;
  isOnline: boolean;
  privacy: PrivacySettings;
  nowMs?: number;
}): UserPresence {
  const now = params.nowMs ?? Date.now();
  const allowActivity = params.privacy.activityVisibility !== 'only_me';
  const showOnline = allowActivity && Boolean(params.privacy.showOnlineStatus);
  const showLastSeen = allowActivity && Boolean(params.privacy.showLastSeen);
  return {
    uid: params.uid.trim().slice(0, 128),
    username: (params.username || 'user').trim().slice(0, 60),
    isOnline: showOnline ? Boolean(params.isOnline) : false,
    lastSeenAt: showLastSeen ? now : 0,
    showOnlineStatus: showOnline,
    showLastSeen,
    updatedAt: now,
  };
}

export function isPresenceFreshOnline(
  presence?: UserPresence | null,
  nowMs: number = Date.now()
): boolean {
  if (!presence || !presence.showOnlineStatus || !presence.isOnline) return false;
  if (!presence.updatedAt || presence.updatedAt <= 0) return false;
  return nowMs - presence.updatedAt <= PRESENCE_ONLINE_TTL_MS;
}

export function formatPresenceStatus(params: {
  presence?: UserPresence | null;
  canViewOnline?: boolean;
  canViewLastSeen?: boolean;
  isHindi?: boolean;
  nowMs?: number;
}): { isOnline: boolean; label: string } {
  const { presence, canViewOnline = true, canViewLastSeen = true, isHindi = true } = params;
  const now = params.nowMs ?? Date.now();
  if (!presence) return { isOnline: false, label: '' };

  if (canViewOnline && isPresenceFreshOnline(presence, now)) {
    return {
      isOnline: true,
      label: isHindi ? 'ऑनलाइन' : 'Online',
    };
  }

  if (canViewLastSeen && presence.showLastSeen && presence.lastSeenAt > 0) {
    const diffSec = Math.max(0, Math.floor((now - presence.lastSeenAt) / 1000));
    if (diffSec < 60) {
      return {
        isOnline: false,
        label: isHindi ? 'अंतिम बार अभी देखा गया' : 'Last seen just now',
      };
    }
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) {
      return {
        isOnline: false,
        label: isHindi ? `अंतिम बार ${diffMin} मि पहले` : `Last seen ${diffMin}m ago`,
      };
    }
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) {
      return {
        isOnline: false,
        label: isHindi ? `अंतिम बार ${diffHr} घं पहले` : `Last seen ${diffHr}h ago`,
      };
    }
    const diffDays = Math.floor(diffHr / 24);
    return {
      isOnline: false,
      label: isHindi ? `अंतिम बार ${diffDays} दि पहले` : `Last seen ${diffDays}d ago`,
    };
  }

  return { isOnline: false, label: '' };
}
