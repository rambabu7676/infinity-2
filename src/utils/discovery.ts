import { ReelItem, UserProfile } from '../types';

export const MAX_SEARCH_HISTORY_ITEMS = 10;
const SEARCH_HISTORY_KEY_PREFIX = 'infinity_search_history_v1_';
const IMAGE_EXT_REGEX = /\.(?:jpg|jpeg|png|webp|gif|bmp|avif|heic|heif)(?:\?.*)?$/i;
const UNICODE_HASHTAG_REGEX = /#([\p{L}\p{N}_\p{M}]{1,48})/gu;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface TrendingHashtagItem {
  tag: string; // normalized lowercase without '#'
  displayTag: string; // original casing without '#'
  count: number;
  uniqueCreators: number;
  score: number;
  sampleReelId?: string;
}

export interface SearchHistoryEntry {
  term: string;
  timestamp: number;
}

export interface UserAffinityProfile {
  followingCreators: Set<string>;
  likedCreators: Map<string, number>;
  preferredHashtags: Map<string, number>;
  preferredKeywords: Set<string>;
  dislikedReelIds: Set<string>;
  dislikedCreators: Set<string>;
}

export type LiveSuggestionKind = 'history' | 'hashtag' | 'creator' | 'query';

export interface LiveSuggestionItem {
  id: string;
  kind: LiveSuggestionKind;
  value: string;
  label: string;
  sublabel?: string;
  avatarUrl?: string;
  user?: UserProfile;
}

export function isPostMediaItem(reel: Partial<ReelItem> | null | undefined): boolean {
  if (!reel) return false;
  if (reel.cloudinary?.resourceType === 'image') return true;
  if (reel.cloudinary?.resourceType === 'video') return false;
  const url = (reel.videoUrl || '').trim();
  if (!url) return false;
  return IMAGE_EXT_REGEX.test(url) || url.includes('/image/upload/');
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function parseCompactCount(val: string | number | undefined): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  if (typeof val !== 'string') return 0;
  const cleaned = val.trim().toUpperCase().replace(/,/g, '');
  if (!cleaned) return 0;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([KMB])?$/);
  if (!match) {
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  const base = Number(match[1]);
  const suffix = match[2];
  if (suffix === 'K') return Math.round(base * 1_000);
  if (suffix === 'M') return Math.round(base * 1_000_000);
  if (suffix === 'B') return Math.round(base * 1_000_000_000);
  return Math.round(base);
}

function getReelTimestampMs(reel: Partial<ReelItem>): number {
  if (typeof reel.timestamp === 'number' && reel.timestamp > 0) return reel.timestamp;
  if (typeof reel.createdAt === 'string' && reel.createdAt) {
    const parsed = Date.parse(reel.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function extractHashtagsFromText(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const match of text.matchAll(UNICODE_HASHTAG_REGEX)) {
    const raw = (match[1] || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(raw);
  }
  return tags;
}

export function normalizeHashtagTerm(term: string): string {
  return term.trim().replace(/^#+/, '').toLowerCase();
}

export function normalizeSearchQuery(rawQuery: string): {
  raw: string;
  normalized: string;
  mode: 'all' | 'hashtag' | 'creator';
  clean: string;
  tokens: string[];
} {
  const raw = rawQuery.trim();
  const normalized = raw.toLowerCase();
  if (!normalized) {
    return { raw: '', normalized: '', mode: 'all', clean: '', tokens: [] };
  }
  const isHashtag = normalized.startsWith('#');
  const isCreator = normalized.startsWith('@');
  const clean = normalized.replace(/^[#@]+/, '').trim();
  const tokens = clean
    .split(/\s+/)
    .map((t) => t.replace(/^[#@]+/, '').trim())
    .filter((t) => t.length > 0);
  return {
    raw,
    normalized,
    mode: isHashtag ? 'hashtag' : isCreator ? 'creator' : 'all',
    clean,
    tokens,
  };
}

// ==================== SEARCH HISTORY (localStorage, 0 Firestore reads) ====================

function getHistoryStorageKey(uid?: string): string {
  const safeUid = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${SEARCH_HISTORY_KEY_PREFIX}${safeUid}`;
}

export function loadSearchHistory(uid?: string): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(getHistoryStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      const term =
        typeof item === 'string'
          ? item.trim()
          : item && typeof item === 'object' && typeof (item as SearchHistoryEntry).term === 'string'
            ? (item as SearchHistoryEntry).term.trim()
            : '';
      if (!term) continue;
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(term);
      if (out.length >= MAX_SEARCH_HISTORY_ITEMS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function saveSearchHistoryList(uid: string | undefined, list: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(getHistoryStorageKey(uid), JSON.stringify(list));
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export function addSearchHistoryItem(
  uid: string | undefined,
  term: string,
  currentList?: string[]
): string[] {
  const trimmed = term.trim().slice(0, 60);
  if (trimmed.length < 2) return currentList ?? loadSearchHistory(uid);
  const base = currentList ?? loadSearchHistory(uid);
  const key = trimmed.toLowerCase();
  const next = [trimmed, ...base.filter((item) => item.toLowerCase() !== key)].slice(
    0,
    MAX_SEARCH_HISTORY_ITEMS
  );
  saveSearchHistoryList(uid, next);
  return next;
}

export function removeSearchHistoryItem(
  uid: string | undefined,
  term: string,
  currentList?: string[]
): string[] {
  const key = term.trim().toLowerCase();
  const base = currentList ?? loadSearchHistory(uid);
  const next = base.filter((item) => item.toLowerCase() !== key);
  saveSearchHistoryList(uid, next);
  return next;
}

export function clearSearchHistory(uid: string | undefined): string[] {
  saveSearchHistoryList(uid, []);
  return [];
}

// ==================== TRENDING HASHTAGS (FAIR & ANTI-SPAM) ====================

export function computeTrendingHashtags(
  reels: ReelItem[],
  maxCount: number = 10,
  nowMs: number = Date.now()
): TrendingHashtagItem[] {
  const stats = new Map<
    string,
    {
      displayCounts: Map<string, number>;
      creators: Set<string>;
      count: number;
      weightedScore: number;
      sampleReelId?: string;
      topEngagement: number;
    }
  >();

  for (const reel of reels) {
    if (!reel || !reel.title || reel.isArchived || reel.isDeleted || reel.isAutoHidden) continue;
    const tags = extractHashtagsFromText(reel.title);
    if (tags.length === 0) continue;

    const views = Math.max(reel.viewsCount || 0, parseCompactCount(reel.views));
    const likes = Math.max(reel.likesCount || 0, parseCompactCount(reel.likes));
    const engagement = Math.log1p(views + likes * 3.5);
    const ts = getReelTimestampMs(reel);
    const ageDays = ts > 0 ? Math.max(0, (nowMs - ts) / ONE_DAY_MS) : 14;
    // Smooth 7-day half-life decay so fresh hashtags rise naturally
    const recencyWeight = 1 / (1 + ageDays / 7);
    const creatorKey = normalizeToken(reel.user || reel.uid || 'creator');

    for (const rawTag of tags) {
      const tagKey = rawTag.toLowerCase();
      if (tagKey.length < 2) continue;
      let bucket = stats.get(tagKey);
      if (!bucket) {
        bucket = {
          displayCounts: new Map<string, number>(),
          creators: new Set<string>(),
          count: 0,
          weightedScore: 0,
          topEngagement: -1,
        };
        stats.set(tagKey, bucket);
      }
      bucket.count += 1;
      bucket.creators.add(creatorKey);
      bucket.displayCounts.set(rawTag, (bucket.displayCounts.get(rawTag) || 0) + 1);
      // Dampen repeated posts from the same creator so one user cannot game Trending
      const creatorSpamPenalty = bucket.creators.size > 0 ? 1 / (1 + Math.max(0, bucket.count - bucket.creators.size) * 0.65) : 1;
      bucket.weightedScore += (1.2 + engagement * 0.45) * recencyWeight * creatorSpamPenalty;
      if (engagement > bucket.topEngagement) {
        bucket.topEngagement = engagement;
        bucket.sampleReelId = reel.id;
      }
    }
  }

  const ranked: TrendingHashtagItem[] = [];
  stats.forEach((bucket, tag) => {
    let bestDisplay = tag;
    let bestDisplayCount = -1;
    bucket.displayCounts.forEach((cnt, display) => {
      if (cnt > bestDisplayCount) {
        bestDisplayCount = cnt;
        bestDisplay = display;
      }
    });
    // Unique-creator bonus rewards organic multi-creator trends
    const diversityBonus = Math.log1p(bucket.creators.size) * 1.35;
    ranked.push({
      tag,
      displayTag: bestDisplay,
      count: bucket.count,
      uniqueCreators: bucket.creators.size,
      score: bucket.weightedScore + diversityBonus,
      sampleReelId: bucket.sampleReelId,
    });
  });

  ranked.sort((a, b) => b.score - a.score || b.uniqueCreators - a.uniqueCreators || b.count - a.count);
  return ranked.slice(0, maxCount);
}

// ==================== PERSONALIZED AFFINITY PROFILE (CLIENT-SIDE, 0 READS) ====================

export function buildUserAffinityProfile(params: {
  followingList?: string[];
  reels?: ReelItem[];
  searchHistory?: string[];
}): UserAffinityProfile {
  const followingCreators = new Set<string>(
    (params.followingList || []).map((u) => normalizeToken(u)).filter(Boolean)
  );
  const likedCreators = new Map<string, number>();
  const preferredHashtags = new Map<string, number>();
  const preferredKeywords = new Set<string>();
  const dislikedReelIds = new Set<string>();
  const dislikedCreators = new Set<string>();

  for (const reel of params.reels || []) {
    const creator = normalizeToken(reel.user || '');
    if (reel.isDisliked) {
      dislikedReelIds.add(reel.id);
      if (creator) dislikedCreators.add(creator);
      continue;
    }
    const signalWeight = (reel.isLiked ? 1.0 : 0) + (reel.isSaved ? 1.6 : 0);
    if (signalWeight > 0) {
      if (creator) {
        likedCreators.set(creator, (likedCreators.get(creator) || 0) + signalWeight);
      }
      for (const tag of extractHashtagsFromText(reel.title || '')) {
        const key = tag.toLowerCase();
        preferredHashtags.set(key, (preferredHashtags.get(key) || 0) + signalWeight);
      }
    }
  }

  for (const term of params.searchHistory || []) {
    const parsed = normalizeSearchQuery(term);
    if (parsed.mode === 'hashtag' && parsed.clean) {
      preferredHashtags.set(parsed.clean, (preferredHashtags.get(parsed.clean) || 0) + 0.8);
    } else if (parsed.mode === 'creator' && parsed.clean) {
      preferredKeywords.add(parsed.clean);
    } else {
      for (const tok of parsed.tokens) {
        if (tok.length >= 3) preferredKeywords.add(tok);
      }
    }
  }

  return {
    followingCreators,
    likedCreators,
    preferredHashtags,
    preferredKeywords,
    dislikedReelIds,
    dislikedCreators,
  };
}

// ==================== FAIR RELEVANCE + DISCOVERY RANKING ====================

export function matchesReelQuery(reel: ReelItem, rawQuery: string): boolean {
  const q = normalizeSearchQuery(rawQuery);
  if (!q.clean) return true;

  const title = (reel.title || '').toLowerCase();
  const user = (reel.user || '').toLowerCase();
  const sound = (reel.soundTitle || '').toLowerCase();
  const tags = extractHashtagsFromText(reel.title || '').map((t) => t.toLowerCase());

  if (q.mode === 'hashtag') {
    return tags.some((tag) => tag === q.clean || tag.includes(q.clean)) || title.includes(`#${q.clean}`);
  }
  if (q.mode === 'creator') {
    return user === q.clean || user.includes(q.clean);
  }

  // General query: match full clean query OR every token across combined searchable text
  const combined = `${title} ${user} ${sound} ${tags.join(' ')}`;
  if (combined.includes(q.clean)) return true;
  if (q.tokens.length > 1) {
    return q.tokens.every((tok) => combined.includes(tok));
  }
  return false;
}

export function scoreReelForDiscovery(
  reel: ReelItem,
  rawQuery: string,
  affinity?: UserAffinityProfile,
  nowMs: number = Date.now(),
  creatorMeta?: { reelCount?: number; followers?: number }
): number {
  const q = normalizeSearchQuery(rawQuery);
  const title = (reel.title || '').toLowerCase();
  const user = (reel.user || '').toLowerCase();
  const sound = (reel.soundTitle || '').toLowerCase();
  const tags = extractHashtagsFromText(reel.title || '').map((t) => t.toLowerCase());

  let relevance = 0;
  if (q.clean) {
    if (q.mode === 'hashtag') {
      if (tags.includes(q.clean)) relevance += 95;
      else if (tags.some((t) => t.startsWith(q.clean))) relevance += 65;
      else if (tags.some((t) => t.includes(q.clean))) relevance += 42;
      else if (title.includes(`#${q.clean}`)) relevance += 35;
    } else if (q.mode === 'creator') {
      if (user === q.clean) relevance += 100;
      else if (user.startsWith(q.clean)) relevance += 70;
      else if (user.includes(q.clean)) relevance += 42;
    } else {
      if (user === q.clean) relevance += 85;
      else if (user.startsWith(q.clean)) relevance += 55;
      else if (user.includes(q.clean)) relevance += 30;

      if (tags.includes(q.clean)) relevance += 80;
      else if (tags.some((t) => t.startsWith(q.clean))) relevance += 50;
      else if (tags.some((t) => t.includes(q.clean))) relevance += 28;

      if (title.startsWith(q.clean)) relevance += 45;
      else if (title.includes(q.clean)) relevance += 26;

      if (sound.includes(q.clean)) relevance += 18;

      if (q.tokens.length > 1) {
        const combined = `${title} ${user} ${sound}`;
        const matchedTokens = q.tokens.filter((tok) => combined.includes(tok)).length;
        relevance += matchedTokens * 12;
      }
    }
  }

  // Engagement score (log-damped so viral giants don't permanently crush smaller good reels)
  const views = Math.max(reel.viewsCount || 0, parseCompactCount(reel.views));
  const likes = Math.max(reel.likesCount || 0, parseCompactCount(reel.likes));
  const comments = parseCompactCount(reel.comments);
  const engagementRaw = views + likes * 3.5 + comments * 5;
  const engagementScore = Math.log1p(engagementRaw) * 2.2;

  // Recency decay (fresh content gets a healthy fair chance)
  const ts = getReelTimestampMs(reel);
  const ageDays = ts > 0 ? Math.max(0, (nowMs - ts) / ONE_DAY_MS) : 30;
  const recencyScore = 18 / (1 + ageDays / 5);

  // Fairness boost for emerging/new creators & lower-view recent uploads
  const isEmergingUpload = views < 500 && ageDays <= 21;
  const isNewCreator =
    (typeof creatorMeta?.followers === 'number' && creatorMeta.followers < 250) ||
    (typeof creatorMeta?.reelCount === 'number' && creatorMeta.reelCount <= 3);
  const fairnessBoost =
    (isEmergingUpload ? 6.5 : views < 2000 && ageDays <= 10 ? 3.5 : 0) +
    (isNewCreator && ageDays <= 21 ? 4.5 : isNewCreator ? 1.8 : 0);

  // Mild engagement rate quality boost (prevents pure clickbait)
  const engagementRate = views > 20 ? Math.min(0.4, (likes + comments * 1.5) / views) : 0;
  const qualityBoost = engagementRate * 14;

  // Personalized discovery signals (zero Firestore reads)
  let personalization = 0;
  if (affinity) {
    if (affinity.dislikedReelIds.has(reel.id)) {
      personalization -= 45;
    } else if (affinity.dislikedCreators.has(user)) {
      personalization -= 18;
    }
    if (affinity.followingCreators.has(user)) personalization += 8;
    const likedWeight = affinity.likedCreators.get(user) || 0;
    if (likedWeight > 0) personalization += Math.min(9, likedWeight * 2.5);
    for (const tag of tags) {
      const tagWeight = affinity.preferredHashtags.get(tag) || 0;
      if (tagWeight > 0) personalization += Math.min(10, tagWeight * 3);
    }
    for (const kw of affinity.preferredKeywords) {
      if (title.includes(kw) || sound.includes(kw) || user.includes(kw)) {
        personalization += 3.5;
      }
    }
    personalization = Math.min(22, personalization);
  }

  return relevance + engagementScore + recencyScore + fairnessBoost + qualityBoost + personalization;
}

export function rankReelsForDiscovery(
  reels: ReelItem[],
  rawQuery: string,
  affinity?: UserAffinityProfile,
  options?: {
    diversify?: boolean;
    maxConsecutivePerCreator?: number;
    nowMs?: number;
    creatorFollowersMap?: Map<string, number>;
  }
): ReelItem[] {
  const nowMs = options?.nowMs ?? Date.now();
  const q = normalizeSearchQuery(rawQuery);
  const filtered = q.clean ? reels.filter((r) => matchesReelQuery(r, rawQuery)) : [...reels];
  const reelCountsByCreator = new Map<string, number>();
  for (const reel of reels) {
    const key = normalizeToken(reel.user || '');
    if (!key) continue;
    reelCountsByCreator.set(key, (reelCountsByCreator.get(key) || 0) + 1);
  }
  const scored = filtered.map((reel) => {
    const creatorKey = normalizeToken(reel.user || '');
    return {
      reel,
      score: scoreReelForDiscovery(reel, rawQuery, affinity, nowMs, {
        reelCount: creatorKey ? reelCountsByCreator.get(creatorKey) : undefined,
        followers: creatorKey ? options?.creatorFollowersMap?.get(creatorKey) : undefined,
      }),
      ts: getReelTimestampMs(reel),
    };
  });
  scored.sort((a, b) => b.score - a.score || b.ts - a.ts);
  const ranked = scored.map((entry) => entry.reel);
  if (options?.diversify !== false) {
    return diversifyRankedReels(ranked, options?.maxConsecutivePerCreator ?? 2);
  }
  return ranked;
}

export function diversifyRankedReels(
  reels: ReelItem[],
  maxConsecutivePerCreator: number = 2
): ReelItem[] {
  if (reels.length <= 2 || maxConsecutivePerCreator <= 0) return reels;
  const remaining = [...reels];
  const result: ReelItem[] = [];

  while (remaining.length > 0) {
    let chosenIdx = 0;
    const recentStart = Math.max(0, result.length - maxConsecutivePerCreator);
    const recentWindow = result.slice(recentStart);
    const isWindowSameCreator =
      recentWindow.length === maxConsecutivePerCreator &&
      recentWindow.every((item) => normalizeToken(item.user) === normalizeToken(recentWindow[0].user));

    if (isWindowSameCreator) {
      const blockedCreator = normalizeToken(recentWindow[0].user);
      const altIdx = remaining.findIndex((item) => normalizeToken(item.user) !== blockedCreator);
      if (altIdx !== -1) {
        chosenIdx = altIdx;
      }
    }

    const [picked] = remaining.splice(chosenIdx, 1);
    result.push(picked);
  }

  return result;
}

// ==================== CREATOR / USER SEARCH RANKING ====================

export function scoreUserForSearch(
  user: UserProfile,
  rawQuery: string,
  followingSet?: Set<string>
): number {
  const q = normalizeSearchQuery(rawQuery);
  if (!q.clean) return 0;

  const uname = (user.username || '').toLowerCase();
  const fullName = (user.name || '').toLowerCase();
  const bio = (user.bio || '').toLowerCase();

  let score = 0;
  if (uname === q.clean) score += 120;
  else if (uname.startsWith(q.clean)) score += 85;
  else if (uname.includes(q.clean)) score += 50;

  if (fullName === q.clean) score += 95;
  else if (fullName.startsWith(q.clean)) score += 70;
  else if (fullName.includes(q.clean)) score += 40;

  if (q.mode !== 'creator' && bio.includes(q.clean)) {
    score += 18;
  }

  if (score === 0 && q.tokens.length > 1) {
    const combined = `${uname} ${fullName} ${bio}`;
    if (q.tokens.every((tok) => combined.includes(tok))) {
      score += 36;
    } else {
      return 0;
    }
  }

  if (score === 0) return 0;

  // Mild fair signals without letting huge follower counts drown exact/prefix matches
  if (followingSet?.has(user.username)) score += 12;
  if (user.isBlueTick || user.isPremium) score += 5;
  score += Math.min(10, Math.log1p(Math.max(0, user.followers || 0)) * 1.1);

  return score;
}

export function rankUsersForSearch(
  users: UserProfile[],
  rawQuery: string,
  followingSet?: Set<string>
): UserProfile[] {
  const q = normalizeSearchQuery(rawQuery);
  if (!q.clean) return [];
  const scored: Array<{ user: UserProfile; score: number }> = [];
  for (const user of users) {
    const score = scoreUserForSearch(user, rawQuery, followingSet);
    if (score > 0) {
      scored.push({ user, score });
    }
  }
  scored.sort(
    (a, b) => b.score - a.score || (b.user.followers || 0) - (a.user.followers || 0)
  );
  return scored.map((entry) => entry.user);
}

/**
 * Surfaces a balanced mix of popular creators and emerging/new creators
 * for Search & Explore empty-state discovery.
 */
export function rankCreatorsForDiscovery(
  users: UserProfile[],
  reels: ReelItem[],
  options?: {
    excludeUid?: string;
    excludeUsername?: string;
    followingSet?: Set<string>;
    maxCount?: number;
    nowMs?: number;
  }
): UserProfile[] {
  const maxCount = options?.maxCount ?? 8;
  const nowMs = options?.nowMs ?? Date.now();
  const excludeUid = (options?.excludeUid || '').trim();
  const excludeUsername = normalizeToken(options?.excludeUsername || '');

  const reelActivity = new Map<string, { count: number; latestTs: number; likes: number; views: number }>();
  for (const r of reels) {
    const key = normalizeToken(r.user || '');
    if (!key) continue;
    const prev = reelActivity.get(key) || { count: 0, latestTs: 0, likes: 0, views: 0 };
    const ts = getReelTimestampMs(r);
    reelActivity.set(key, {
      count: prev.count + 1,
      latestTs: Math.max(prev.latestTs, ts),
      likes: prev.likes + Math.max(r.likesCount || 0, parseCompactCount(r.likes)),
      views: prev.views + Math.max(r.viewsCount || 0, parseCompactCount(r.views)),
    });
  }

  const eligible = users.filter((u) => {
    if (!u || !u.username || u.isGuest || u.uid === 'guest_user') return false;
    if (u.isAccountHidden || u.isAccountSuspended) return false;
    if (u.accountStatus === 'deactivated' || u.accountStatus === 'pending_deletion') return false;
    if (excludeUid && u.uid === excludeUid) return false;
    if (excludeUsername && normalizeToken(u.username) === excludeUsername) return false;
    return true;
  });

  if (eligible.length === 0) return [];

  const popularPool = eligible
    .map((user) => {
      const act = reelActivity.get(normalizeToken(user.username));
      const popScore =
        Math.log1p(Math.max(0, user.followers || 0)) * 5 +
        Math.log1p(Math.max(0, user.totalLikes || 0, act?.likes || 0)) * 3 +
        Math.log1p(Math.max(0, user.totalViews || 0, act?.views || 0)) * 1.5 +
        (user.isBlueTick || user.isPremium ? 6 : 0) +
        (act && act.count > 0 ? 4 : 0);
      return { user, score: popScore };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.user);

  const emergingPool = eligible
    .filter((u) => {
      const act = reelActivity.get(normalizeToken(u.username));
      const isSmall = (u.followers || 0) < 500;
      const hasRecentOrActive = Boolean(act && act.count > 0) || (u.postsCount || 0) <= 5;
      return isSmall && hasRecentOrActive;
    })
    .map((user) => {
      const act = reelActivity.get(normalizeToken(user.username));
      const ageDays =
        act && act.latestTs > 0 ? Math.max(0, (nowMs - act.latestTs) / ONE_DAY_MS) : 20;
      const emergingScore =
        (act && act.count > 0 ? 12 / (1 + ageDays / 7) : 2) +
        Math.log1p(Math.max(0, act?.likes || 0)) * 1.8 +
        (options?.followingSet?.has(user.username) ? -3 : 2.5);
      return { user, score: emergingScore };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.user);

  // Interleave ~60% popular and ~40% emerging/new creators without duplicates
  const result: UserProfile[] = [];
  const seen = new Set<string>();
  const addUser = (u?: UserProfile) => {
    if (!u || result.length >= maxCount) return;
    const key = u.uid || normalizeToken(u.username);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(u);
  };

  let pIdx = 0;
  let eIdx = 0;
  while (result.length < maxCount && (pIdx < popularPool.length || eIdx < emergingPool.length)) {
    if (pIdx < popularPool.length) addUser(popularPool[pIdx++]);
    if (pIdx < popularPool.length) addUser(popularPool[pIdx++]);
    if (eIdx < emergingPool.length) addUser(emergingPool[eIdx++]);
  }
  return result;
}

// ==================== LIVE INSTANT SUGGESTIONS (0 FIRESTORE READS) ====================

export function buildLiveSuggestions(params: {
  query: string;
  reels: ReelItem[];
  users?: UserProfile[];
  trendingHashtags?: TrendingHashtagItem[];
  history?: string[];
  maxTotal?: number;
}): LiveSuggestionItem[] {
  const maxTotal = params.maxTotal ?? 8;
  const q = normalizeSearchQuery(params.query);
  const items: LiveSuggestionItem[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (item: LiveSuggestionItem) => {
    const key = `${item.kind}:${item.value.toLowerCase()}`;
    if (seenKeys.has(key) || items.length >= maxTotal) return;
    seenKeys.add(key);
    items.push(item);
  };

  // 1. Matching Search History
  for (const term of params.history || []) {
    if (!q.clean || term.toLowerCase().includes(q.clean)) {
      pushUnique({
        id: `history:${term.toLowerCase()}`,
        kind: 'history',
        value: term,
        label: term,
      });
    }
    if (items.length >= (q.clean ? 2 : 4)) break;
  }

  // 2. Matching Trending Hashtags
  const tags =
    params.trendingHashtags && params.trendingHashtags.length > 0
      ? params.trendingHashtags
      : computeTrendingHashtags(params.reels, 12);
  for (const t of tags) {
    if (!q.clean || t.tag.includes(q.clean)) {
      pushUnique({
        id: `hashtag:${t.tag}`,
        kind: 'hashtag',
        value: `#${t.displayTag}`,
        label: `#${t.displayTag}`,
        sublabel: `${t.count} पोस्ट`,
      });
    }
    if (q.mode === 'hashtag' && items.length >= maxTotal) return items;
  }

  // 3. Matching Creators (from cached users pool + distinct creators in reels)
  const creatorMap = new Map<string, { username: string; name?: string; avatarUrl?: string; user?: UserProfile }>();
  for (const u of params.users || []) {
    if (!u.username) continue;
    creatorMap.set(u.username.toLowerCase(), {
      username: u.username,
      name: u.name,
      avatarUrl: u.avatarUrl,
      user: u,
    });
  }
  for (const r of params.reels) {
    const uname = (r.user || '').trim();
    if (!uname) continue;
    const key = uname.toLowerCase();
    if (!creatorMap.has(key)) {
      creatorMap.set(key, {
        username: uname,
        avatarUrl: r.userAvatar,
      });
    }
  }
  if (q.clean) {
    const matchingCreators = Array.from(creatorMap.values())
      .filter(
        (c) =>
          c.username.toLowerCase().includes(q.clean) ||
          (c.name || '').toLowerCase().includes(q.clean)
      )
      .sort((a, b) => {
        const aExact = a.username.toLowerCase().startsWith(q.clean) ? 1 : 0;
        const bExact = b.username.toLowerCase().startsWith(q.clean) ? 1 : 0;
        return bExact - aExact || a.username.localeCompare(b.username);
      });
    for (const c of matchingCreators.slice(0, 3)) {
      pushUnique({
        id: `creator:${c.username.toLowerCase()}`,
        kind: 'creator',
        value: `@${c.username}`,
        label: c.name || c.username,
        sublabel: `@${c.username}`,
        avatarUrl: c.avatarUrl,
        user: c.user,
      });
    }
  }

  // 4. Matching Sounds / Caption phrases
  if (q.clean && items.length < maxTotal) {
    const seenPhrase = new Set<string>();
    for (const r of params.reels) {
      const sound = (r.soundTitle || '').trim();
      if (
        sound &&
        sound.toLowerCase() !== 'original audio' &&
        sound.toLowerCase().includes(q.clean) &&
        !seenPhrase.has(sound.toLowerCase())
      ) {
        seenPhrase.add(sound.toLowerCase());
        pushUnique({
          id: `query:sound:${sound.toLowerCase()}`,
          kind: 'query',
          value: sound,
          label: sound,
          sublabel: 'ऑडियो',
        });
      }
      if (items.length >= maxTotal) break;
    }
  }

  return items;
}
