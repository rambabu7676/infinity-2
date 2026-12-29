import type {
  RecommendationProfile,
  RecommendationSignalEvent,
  ReelItem,
  ReelWatchStat,
} from '../types';
import { extractHashtagsFromText, normalizeSearchQuery } from './discovery';

// Strict volumetric bounds synchronized verbatim with firestore.rules & firebase-blueprint.json
export const MAX_PREFERRED_HASHTAGS = 40;
export const MAX_PREFERRED_CREATORS = 40;
export const MAX_PREFERRED_SOUNDS = 25;
export const MAX_NOT_INTERESTED_REELS = 100;
export const MAX_NOT_INTERESTED_CREATORS = 50;
export const MAX_RECENT_SEEN_REELS = 120;
export const MAX_WATCH_STATS = 60;
export const MAX_SHARED_REELS = 60;
export const MAX_COMMENTED_REELS = 60;

const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * ONE_HOUR_MS;
const MIN_AFFINITY_WEIGHT = 0.05;
const MAX_HASHTAG_WEIGHT = 50;
const MAX_CREATOR_WEIGHT = 50;
const MAX_SOUND_WEIGHT = 30;

function normalizeKey(raw: string | undefined | null, maxLen = 60): string {
  return (raw || '')
    .trim()
    .replace(/^[@#]+/, '')
    .toLowerCase()
    .slice(0, maxLen);
}

function normalizeSoundKey(soundTitle: string | undefined | null): string {
  const cleaned = (soundTitle || '').trim().toLowerCase().slice(0, 60);
  if (!cleaned || cleaned === 'original audio' || cleaned === 'original sound') return '';
  return cleaned;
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

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

function getReelTimestampMs(reel: Partial<ReelItem>): number {
  if (typeof reel.timestamp === 'number' && Number.isFinite(reel.timestamp) && reel.timestamp > 0) {
    return reel.timestamp;
  }
  if (typeof reel.createdAt === 'string' && reel.createdAt) {
    const parsed = Date.parse(reel.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function trimNumericMap(
  input: Record<string, number>,
  maxEntries: number,
  maxWeight: number
): Record<string, number> {
  const entries = Object.entries(input)
    .map(([k, v]) => [k.slice(0, 60), Math.min(maxWeight, Math.max(0, Number(v) || 0))] as const)
    .filter(([k, v]) => k.length > 0 && v >= MIN_AFFINITY_WEIGHT)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxEntries);
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    out[k] = roundScore(v);
  }
  return out;
}

function trimTimestampMap(
  input: Record<string, number>,
  maxEntries: number
): Record<string, number> {
  const entries = Object.entries(input)
    .map(([k, v]) => [k.slice(0, 128), Math.max(0, Math.round(Number(v) || 0))] as const)
    .filter(([k, v]) => k.length > 0 && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxEntries);
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    out[k] = v;
  }
  return out;
}

function trimWatchStatsMap(
  input: Record<string, ReelWatchStat>,
  maxEntries: number
): Record<string, ReelWatchStat> {
  const entries = Object.entries(input)
    .filter(([k, v]) => k.length > 0 && v && typeof v === 'object' && v.lastAt > 0)
    .map(
      ([k, v]) =>
        [
          k.slice(0, 128),
          {
            totalSec: roundScore(Math.max(0, Number(v.totalSec) || 0)),
            count: Math.max(1, Math.round(Number(v.count) || 1)),
            completed: Boolean(v.completed),
            lastAt: Math.max(0, Math.round(Number(v.lastAt) || 0)),
          },
        ] as const
    )
    .sort((a, b) => b[1].lastAt - a[1].lastAt)
    .slice(0, maxEntries);
  const out: Record<string, ReelWatchStat> = {};
  for (const [k, v] of entries) {
    out[k] = v;
  }
  return out;
}

function pushUniqueBounded(list: string[], item: string, maxLen: number): string[] {
  const clean = item.trim().slice(0, 128);
  if (!clean) return list.slice(-maxLen);
  const next = list.filter((x) => x !== clean);
  next.push(clean);
  return next.slice(-maxLen);
}

export function createEmptyRecommendationProfile(
  uid: string,
  nowMs: number = Date.now()
): RecommendationProfile {
  return {
    uid: (uid || '').trim().slice(0, 128),
    preferredHashtags: {},
    preferredCreators: {},
    preferredSounds: {},
    notInterestedReelIds: [],
    notInterestedCreators: [],
    recentSeenReels: {},
    watchStats: {},
    sharedReelIds: [],
    commentedReelIds: [],
    totalWatchSeconds: 0,
    updatedAt: nowMs,
  };
}

export function normalizeRecommendationProfile(
  raw: Partial<RecommendationProfile> | null | undefined,
  uid: string,
  nowMs: number = Date.now()
): RecommendationProfile {
  const cleanUid = (uid || raw?.uid || '').trim().slice(0, 128);
  if (!raw || typeof raw !== 'object') {
    return createEmptyRecommendationProfile(cleanUid, nowMs);
  }

  const dedupeList = (arr: unknown, maxLen: number): string[] => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const clean = item.trim().slice(0, 128);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxLen) break;
    }
    return out;
  };

  return {
    uid: cleanUid,
    preferredHashtags: trimNumericMap(
      raw.preferredHashtags && typeof raw.preferredHashtags === 'object'
        ? raw.preferredHashtags
        : {},
      MAX_PREFERRED_HASHTAGS,
      MAX_HASHTAG_WEIGHT
    ),
    preferredCreators: trimNumericMap(
      raw.preferredCreators && typeof raw.preferredCreators === 'object'
        ? raw.preferredCreators
        : {},
      MAX_PREFERRED_CREATORS,
      MAX_CREATOR_WEIGHT
    ),
    preferredSounds: trimNumericMap(
      raw.preferredSounds && typeof raw.preferredSounds === 'object'
        ? raw.preferredSounds
        : {},
      MAX_PREFERRED_SOUNDS,
      MAX_SOUND_WEIGHT
    ),
    notInterestedReelIds: dedupeList(raw.notInterestedReelIds, MAX_NOT_INTERESTED_REELS),
    notInterestedCreators: dedupeList(raw.notInterestedCreators, MAX_NOT_INTERESTED_CREATORS),
    recentSeenReels: trimTimestampMap(
      raw.recentSeenReels && typeof raw.recentSeenReels === 'object' ? raw.recentSeenReels : {},
      MAX_RECENT_SEEN_REELS
    ),
    watchStats: trimWatchStatsMap(
      raw.watchStats && typeof raw.watchStats === 'object' ? raw.watchStats : {},
      MAX_WATCH_STATS
    ),
    sharedReelIds: dedupeList(raw.sharedReelIds, MAX_SHARED_REELS),
    commentedReelIds: dedupeList(raw.commentedReelIds, MAX_COMMENTED_REELS),
    totalWatchSeconds: roundScore(Math.max(0, Number(raw.totalWatchSeconds) || 0)),
    updatedAt: typeof raw.updatedAt === 'number' && raw.updatedAt > 0 ? raw.updatedAt : nowMs,
  };
}

function adjustMapWeight(
  map: Record<string, number>,
  key: string,
  delta: number,
  maxWeight: number
): void {
  if (!key) return;
  const next = (map[key] || 0) + delta;
  if (next < MIN_AFFINITY_WEIGHT) {
    delete map[key];
  } else {
    map[key] = roundScore(Math.min(maxWeight, next));
  }
}

/**
 * Pure reducer that applies a real user interaction signal to the compact
 * recommendation profile while keeping all maps/arrays strictly bounded.
 */
export function applyRecommendationSignal(
  current: RecommendationProfile,
  event: RecommendationSignalEvent
): RecommendationProfile {
  const now = event.timestamp ?? Date.now();
  const nextHashtags: Record<string, number> = { ...current.preferredHashtags };
  const nextCreators: Record<string, number> = { ...current.preferredCreators };
  const nextSounds: Record<string, number> = { ...current.preferredSounds };
  const nextSeen: Record<string, number> = { ...current.recentSeenReels };
  const nextWatchStats: Record<string, ReelWatchStat> = { ...current.watchStats };
  let nextNotInterestedReels = [...current.notInterestedReelIds];
  let nextNotInterestedCreators = [...current.notInterestedCreators];
  let nextShared = [...current.sharedReelIds];
  let nextCommented = [...current.commentedReelIds];
  let totalWatchSeconds = current.totalWatchSeconds;

  const reel = event.reel;
  const creatorKey = normalizeKey(event.creatorUsername || reel?.user || '');
  const reelId = (reel?.id || '').trim().slice(0, 128);
  const tags = reel?.title ? extractHashtagsFromText(reel.title).map((t) => normalizeKey(t, 48)).filter(Boolean) : [];
  const soundKey = normalizeSoundKey(reel?.soundTitle);

  const boostInterests = (creatorDelta: number, tagDelta: number, soundDelta: number) => {
    if (creatorKey && creatorDelta !== 0) {
      adjustMapWeight(nextCreators, creatorKey, creatorDelta, MAX_CREATOR_WEIGHT);
    }
    if (tagDelta !== 0) {
      for (const tag of tags) {
        adjustMapWeight(nextHashtags, tag, tagDelta, MAX_HASHTAG_WEIGHT);
      }
    }
    if (soundKey && soundDelta !== 0) {
      adjustMapWeight(nextSounds, soundKey, soundDelta, MAX_SOUND_WEIGHT);
    }
  };

  switch (event.type) {
    case 'watch': {
      const watchSec = Math.max(0, Math.min(300, Number(event.watchSeconds) || 0));
      const durationSec = Math.max(0, Number(event.durationSeconds) || 0);
      const completed =
        Boolean(event.completed) ||
        (durationSec > 0 && watchSec >= durationSec * 0.78) ||
        watchSec >= 12;

      if (reelId) {
        nextSeen[reelId] = now;
        const prev = nextWatchStats[reelId];
        nextWatchStats[reelId] = {
          totalSec: roundScore((prev?.totalSec || 0) + watchSec),
          count: (prev?.count || 0) + 1,
          completed: Boolean(prev?.completed || completed),
          lastAt: now,
        };
      }
      totalWatchSeconds = roundScore(totalWatchSeconds + watchSec);

      if (completed) {
        // Strong positive signal for completing or deeply watching a reel
        boostInterests(2.6, 2.0, 1.4);
      } else if (watchSec >= 5) {
        boostInterests(1.4, 1.0, 0.7);
      } else if (watchSec >= 2.5) {
        boostInterests(0.5, 0.35, 0.2);
      } else if (watchSec >= 0.4 && watchSec < 1.8) {
        // Quick skip — gentle negative signal so feed adapts fast
        boostInterests(-0.8, -0.45, -0.25);
      }
      break;
    }

    case 'like':
      boostInterests(4.5, 3.5, 2.0);
      break;
    case 'unlike':
      boostInterests(-2.5, -1.8, -1.0);
      break;
    case 'comment':
      boostInterests(5.0, 3.5, 2.2);
      if (reelId) nextCommented = pushUniqueBounded(nextCommented, reelId, MAX_COMMENTED_REELS);
      break;
    case 'save':
      boostInterests(5.5, 4.0, 2.5);
      break;
    case 'unsave':
      boostInterests(-2.5, -2.0, -1.0);
      break;
    case 'share':
      boostInterests(6.5, 5.0, 3.0);
      if (reelId) nextShared = pushUniqueBounded(nextShared, reelId, MAX_SHARED_REELS);
      break;
    case 'follow':
      if (creatorKey) {
        adjustMapWeight(nextCreators, creatorKey, 7.0, MAX_CREATOR_WEIGHT);
        nextNotInterestedCreators = nextNotInterestedCreators.filter((c) => c !== creatorKey);
      }
      break;
    case 'dislike':
      boostInterests(-4.0, -2.5, -1.5);
      break;
    case 'undislike':
      boostInterests(2.0, 1.2, 0.5);
      break;
    case 'not_interested':
      if (reelId) {
        nextNotInterestedReels = pushUniqueBounded(
          nextNotInterestedReels,
          reelId,
          MAX_NOT_INTERESTED_REELS
        );
        nextSeen[reelId] = now;
      }
      if (creatorKey) {
        nextNotInterestedCreators = pushUniqueBounded(
          nextNotInterestedCreators,
          creatorKey,
          MAX_NOT_INTERESTED_CREATORS
        );
      }
      boostInterests(-6.0, -3.0, -2.0);
      break;
    default:
      break;
  }

  return {
    uid: current.uid,
    preferredHashtags: trimNumericMap(nextHashtags, MAX_PREFERRED_HASHTAGS, MAX_HASHTAG_WEIGHT),
    preferredCreators: trimNumericMap(nextCreators, MAX_PREFERRED_CREATORS, MAX_CREATOR_WEIGHT),
    preferredSounds: trimNumericMap(nextSounds, MAX_PREFERRED_SOUNDS, MAX_SOUND_WEIGHT),
    notInterestedReelIds: nextNotInterestedReels,
    notInterestedCreators: nextNotInterestedCreators,
    recentSeenReels: trimTimestampMap(nextSeen, MAX_RECENT_SEEN_REELS),
    watchStats: trimWatchStatsMap(nextWatchStats, MAX_WATCH_STATS),
    sharedReelIds: nextShared,
    commentedReelIds: nextCommented,
    totalWatchSeconds,
    updatedAt: now,
  };
}

export interface RecommendationContext {
  profile?: RecommendationProfile | null;
  followingList?: string[];
  searchHistory?: string[];
  sessionSeenReelIds?: Set<string>;
  currentUsername?: string;
}

export interface ScoredReelEntry {
  reel: ReelItem;
  score: number;
  seenAt: number;
  isEmergingCreator: boolean;
  isNotInterested: boolean;
}

export function buildCreatorUploadCounts(reels: ReelItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of reels) {
    const key = normalizeKey(r.user || r.uid || '');
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/**
 * Multi-factor recommendation score balancing:
 * - Personal Interests (Watch Time, Likes, Comments, Shares, Saves, Follows, Hashtags, Audio, Search)
 * - Community Engagement & Quality Rate
 * - Fair Reach for New & Emerging Creators
 * - Recency
 * - Anti-Repetition Cooldown (recent seen reels) & Negative Feedback (Not Interested / Disliked)
 */
export function scoreReelForRecommendation(
  reel: ReelItem,
  context: RecommendationContext,
  creatorUploadCounts: Map<string, number>,
  nowMs: number = Date.now()
): ScoredReelEntry {
  const profile = context.profile;
  const creatorKey = normalizeKey(reel.user || '');
  const currentUserKey = normalizeKey(context.currentUsername || '');
  const tags = extractHashtagsFromText(reel.title || '')
    .map((t) => normalizeKey(t, 48))
    .filter(Boolean);
  const soundKey = normalizeSoundKey(reel.soundTitle);
  const titleLower = (reel.title || '').toLowerCase();

  // 1. Engagement quality (log-damped so huge accounts don't dominate permanently)
  const views = Math.max(reel.viewsCount || 0, parseCompactCount(reel.views));
  const likes = Math.max(reel.likesCount || 0, parseCompactCount(reel.likes));
  const comments = parseCompactCount(reel.comments);
  const shares = Math.max(reel.sharesCount || 0, parseCompactCount(reel.shares));

  const weightedEngagement = views * 0.4 + likes * 3.5 + comments * 5.0 + shares * 7.0;
  const engagementScore = Math.log1p(weightedEngagement) * 2.4;

  // Engagement rate rewards genuinely engaging small/medium reels
  const engagementRate =
    views >= 10
      ? Math.min(0.6, (likes + comments * 1.6 + shares * 2.2) / views)
      : likes > 0 || comments > 0 || shares > 0
      ? 0.18
      : 0;
  const qualityRateScore = engagementRate * 16;

  // 2. Recency (smooth 5-day half-life)
  const ts = getReelTimestampMs(reel);
  const ageDays = ts > 0 ? Math.max(0, (nowMs - ts) / ONE_DAY_MS) : 21;
  const recencyScore = 18 / (1 + ageDays / 5);

  // 3. Fair Reach for New / Emerging Creators
  const uploadsByCreator = creatorUploadCounts.get(creatorKey) || 1;
  const isNewCreator = uploadsByCreator <= 2 && views < 600;
  const isEmergingLowView = views < 500 && ageDays <= 14;
  const isEmergingCreator = isNewCreator || isEmergingLowView;
  let newCreatorBoost = 0;
  if (isNewCreator && ageDays <= 14) {
    newCreatorBoost = 11.0;
  } else if (isEmergingLowView) {
    newCreatorBoost = 7.5;
  } else if (views < 2000 && ageDays <= 7) {
    newCreatorBoost = 4.0;
  }

  // 4. Personal Interest & Affinity signals (from Firebase profile + live following/search)
  let interestScore = 0;
  const followingSet = new Set(
    (context.followingList || []).map((u) => normalizeKey(u)).filter(Boolean)
  );
  if (followingSet.has(creatorKey) || reel.isFollowing) {
    interestScore += 10.5;
  }
  if (profile) {
    const creatorPref = profile.preferredCreators[creatorKey] || 0;
    if (creatorPref > 0) {
      interestScore += Math.min(18, Math.log1p(creatorPref) * 5.2);
    }

    let tagBoost = 0;
    for (const tag of tags) {
      const w = profile.preferredHashtags[tag] || 0;
      if (w > 0) tagBoost += Math.min(9, Math.log1p(w) * 3.1);
    }
    interestScore += Math.min(18, tagBoost);

    if (soundKey) {
      const soundPref = profile.preferredSounds[soundKey] || 0;
      if (soundPref > 0) interestScore += Math.min(7, Math.log1p(soundPref) * 2.5);
    }

    // Boost signals for reels this user previously engaged with strongly (subtle tie-breaker for unseen/revival)
    const watchStat = profile.watchStats[reel.id];
    if (watchStat?.completed) {
      interestScore += 1.5;
    }
  }

  // Direct keyword boost from user's search history
  if (context.searchHistory && context.searchHistory.length > 0) {
    let kwBoost = 0;
    for (const term of context.searchHistory) {
      const parsed = normalizeSearchQuery(term);
      if (parsed.mode === 'hashtag' && parsed.clean && tags.includes(parsed.clean)) {
        kwBoost += 4.5;
      } else if (parsed.clean && (titleLower.includes(parsed.clean) || creatorKey.includes(parsed.clean))) {
        kwBoost += 3.0;
      }
    }
    interestScore += Math.min(10, kwBoost);
  }

  // Keep current user's own uploaded reels from dominating their For You feed
  if (currentUserKey && creatorKey === currentUserKey) {
    interestScore -= 6;
  }

  // Cap positive personalization so discovery stays diverse & fresh
  interestScore = Math.max(-10, Math.min(34, interestScore));

  // 5. Negative Feedback (Not interested / Disliked)
  const notInterestedReelSet = new Set(profile?.notInterestedReelIds || []);
  const notInterestedCreatorSet = new Set(profile?.notInterestedCreators || []);
  const isNotInterested = notInterestedReelSet.has(reel.id);

  let penalty = 0;
  if (isNotInterested) {
    penalty += 140;
  } else if (reel.isDisliked) {
    penalty += 75;
  } else if (notInterestedCreatorSet.has(creatorKey)) {
    penalty += 32;
  }

  // 6. Anti-Repetition Penalty (seen recently in Firebase history or current session)
  const firebaseSeenAt = profile?.recentSeenReels?.[reel.id] || 0;
  const inSessionSeen = Boolean(context.sessionSeenReelIds?.has(reel.id));
  const seenAt = inSessionSeen ? Math.max(firebaseSeenAt, nowMs - 1000) : firebaseSeenAt;

  if (seenAt > 0) {
    const hoursAgo = Math.max(0, (nowMs - seenAt) / ONE_HOUR_MS);
    if (hoursAgo < 2) {
      penalty += 58;
    } else if (hoursAgo < 24) {
      penalty += 40;
    } else if (hoursAgo < 24 * 7) {
      penalty += 22;
    } else {
      penalty += 10;
    }
  }

  const totalScore =
    engagementScore + qualityRateScore + recencyScore + newCreatorBoost + interestScore - penalty;

  return {
    reel,
    score: totalScore,
    seenAt,
    isEmergingCreator,
    isNotInterested,
  };
}

/**
 * Ranks Reels for the personalized For You feed with:
 * - Unseen-first ordering so the same reel never repeats back-to-back
 * - Strict creator diversity (no creator dominates consecutive slots)
 * - Fair Reach exploration slots for emerging/new creators (every ~4th slot)
 */
export function rankReelsForYou(
  reels: ReelItem[],
  context: RecommendationContext,
  options?: {
    hideNotInterested?: boolean;
    maxConsecutivePerCreator?: number;
    emergingSlotInterval?: number;
    nowMs?: number;
  }
): ReelItem[] {
  if (reels.length <= 1) return [...reels];
  const nowMs = options?.nowMs ?? Date.now();
  const hideNotInterested = options?.hideNotInterested !== false;
  const maxConsecutive = Math.max(1, options?.maxConsecutivePerCreator ?? 1);
  const emergingInterval = options?.emergingSlotInterval ?? 4;

  const creatorUploadCounts = buildCreatorUploadCounts(reels);
  const scored = reels.map((reel) =>
    scoreReelForRecommendation(reel, context, creatorUploadCounts, nowMs)
  );

  // Filter out explicitly marked "Not interested" reels unless doing so would empty the feed
  const withoutBlocked = hideNotInterested ? scored.filter((s) => !s.isNotInterested) : scored;
  const pool = withoutBlocked.length > 0 ? withoutBlocked : scored;

  // Unseen reels always precede seen reels; among seen reels, oldest-seen comes first so loops stay fresh
  const unseen = pool
    .filter((s) => s.seenAt === 0)
    .sort(
      (a, b) =>
        b.score - a.score || getReelTimestampMs(b.reel) - getReelTimestampMs(a.reel)
    );
  const seen = pool
    .filter((s) => s.seenAt > 0)
    .sort((a, b) => {
      // Strongly prefer older-seen items, breaking ties by score
      const hourBucketA = Math.floor(a.seenAt / (ONE_HOUR_MS * 6));
      const hourBucketB = Math.floor(b.seenAt / (ONE_HOUR_MS * 6));
      if (hourBucketA !== hourBucketB) return hourBucketA - hourBucketB;
      return b.score - a.score;
    });

  const interleaveBucket = (bucket: ScoredReelEntry[]): ReelItem[] => {
    if (bucket.length <= 2) return bucket.map((s) => s.reel);
    const remaining = [...bucket];
    const result: ReelItem[] = [];

    while (remaining.length > 0) {
      const slotIndex = result.length;
      const shouldBoostEmerging =
        emergingInterval > 0 && slotIndex > 0 && (slotIndex + 1) % emergingInterval === 0;

      const recentStart = Math.max(0, result.length - maxConsecutive);
      const recentWindow = result.slice(recentStart);
      const blockedCreator =
        recentWindow.length === maxConsecutive &&
        recentWindow.every(
          (item) => normalizeKey(item.user) === normalizeKey(recentWindow[0].user)
        )
          ? normalizeKey(recentWindow[0].user)
          : '';

      let chosenIdx = -1;

      if (shouldBoostEmerging) {
        chosenIdx = remaining.findIndex(
          (entry) =>
            entry.isEmergingCreator &&
            (!blockedCreator || normalizeKey(entry.reel.user) !== blockedCreator)
        );
      }

      if (chosenIdx === -1 && blockedCreator) {
        chosenIdx = remaining.findIndex(
          (entry) => normalizeKey(entry.reel.user) !== blockedCreator
        );
      }

      if (chosenIdx === -1) chosenIdx = 0;

      const [picked] = remaining.splice(chosenIdx, 1);
      result.push(picked.reel);
    }

    return result;
  };

  return [...interleaveBucket(unseen), ...interleaveBucket(seen)];
}
