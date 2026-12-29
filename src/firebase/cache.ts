/**
 * Smart in-memory TTL cache, in-flight request deduplication, and lightweight
 * invalidation bus for Firestore reads/writes.
 *
 * All caches are strictly bounded (LRU via Map insertion order) so memory stays
 * predictable even during long scrolling sessions on low-end phones.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class BoundedTtlCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;

  constructor(maxEntries: number, defaultTtlMs: number) {
    this.maxEntries = Math.max(10, maxEntries);
    this.defaultTtlMs = Math.max(1000, defaultTtlMs);
  }

  get(key: string): { hit: boolean; value: T | undefined } {
    const entry = this.store.get(key);
    if (!entry) return { hit: false, value: undefined };
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return { hit: false, value: undefined };
    }
    // Refresh recency for simple LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);
    return { hit: true, value: entry.value };
  }

  set(key: string, value: T, ttlMs: number = this.defaultTtlMs): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + Math.max(500, ttlMs),
    });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  deletePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}

// In-flight Promise deduplication so concurrent callers share a single Firestore read
const inFlightRequests = new Map<string, Promise<unknown>>();

export function dedupeInFlight<T>(key: string, factory: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = factory().finally(() => {
    if (inFlightRequests.get(key) === promise) {
      inFlightRequests.delete(key);
    }
  });
  inFlightRequests.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Scoped Domain Caches
// ---------------------------------------------------------------------------

/** Public & own user profiles (60s TTL, max 250 entries) */
export const userProfileCache = new BoundedTtlCache<unknown | null>(250, 60_000);

/** Username -> UID immutable lookup cache (5 min TTL, max 500 entries) */
export const usernameToUidCache = new BoundedTtlCache<string | null>(500, 5 * 60_000);

/** Follower/following aggregate counts (30s TTL, max 200 entries) */
export const followCountsCache = new BoundedTtlCache<{ followers: number; following: number }>(
  200,
  30_000
);

/** Per-user reel like flags keyed by `${uid}:${reelId}` (2 min TTL, max 800 entries) */
export const reelLikeStatusCache = new BoundedTtlCache<boolean>(800, 2 * 60_000);

/** Per-user comment like flags keyed by `${uid}:${reelId}:${commentId}` (2 min TTL) */
export const commentLikeStatusCache = new BoundedTtlCache<boolean>(1000, 2 * 60_000);

/** Per-user reply like flags keyed by `${uid}:${reelId}:${commentId}:${replyId}` (2 min TTL) */
export const replyLikeStatusCache = new BoundedTtlCache<boolean>(1000, 2 * 60_000);

/** Initial reels feed cache (15s TTL) */
export const reelsFeedCache = new BoundedTtlCache<unknown[]>(4, 15_000);

/** Search pool cache for reels/users snapshots (45s TTL) */
export const searchPoolCache = new BoundedTtlCache<unknown>(8, 45_000);

/** Tracks user doc IDs confirmed to exist so repeat saves skip redundant getDoc */
const MAX_KNOWN_EXISTS = 300;
const knownUserDocExists = new Set<string>();

export function markUserDocExists(docId: string): void {
  const clean = docId.trim();
  if (!clean) return;
  if (knownUserDocExists.has(clean)) return;
  if (knownUserDocExists.size >= MAX_KNOWN_EXISTS) {
    const first = knownUserDocExists.values().next().value;
    if (first !== undefined) {
      knownUserDocExists.delete(first);
    }
  }
  knownUserDocExists.add(clean);
}

export function isUserDocKnownToExist(docId: string): boolean {
  return knownUserDocExists.has(docId.trim());
}

/** Tracks last persisted postsCount per uid to skip no-op writes */
const lastPostsCountByUid = new Map<string, number>();

export function getLastPersistedPostsCount(uid: string): number | undefined {
  return lastPostsCountByUid.get(uid);
}

export function setLastPersistedPostsCount(uid: string, count: number): void {
  if (lastPostsCountByUid.size >= 50 && !lastPostsCountByUid.has(uid)) {
    const first = lastPostsCountByUid.keys().next().value;
    if (first !== undefined) {
      lastPostsCountByUid.delete(first);
    }
  }
  lastPostsCountByUid.set(uid, count);
}

/** Invalidation helpers */
export function invalidateUserProfileCache(uidOrUsername: string): void {
  const clean = uidOrUsername.trim();
  if (!clean) return;
  userProfileCache.delete(clean);
  searchPoolCache.delete('users_pool');
}

export function invalidateUsernameToUidCache(username: string): void {
  const clean = username.trim();
  if (!clean) return;
  usernameToUidCache.delete(clean);
}

export function invalidateReelsAndSearchCache(): void {
  reelsFeedCache.clear();
  searchPoolCache.delete('reels_pool');
  searchPoolCache.delete('empty_reels');
}

export function invalidateFollowCountsCache(uidOrUsername?: string): void {
  if (!uidOrUsername) {
    followCountsCache.clear();
    return;
  }
  const clean = uidOrUsername.trim();
  if (clean) {
    followCountsCache.delete(clean);
  }
}

/** Lightweight local dirty-event bus for instant follow-count refreshes after mutations */
type DirtyListener = () => void;
const followCountDirtyListeners = new Map<string, Set<DirtyListener>>();

export function onFollowCountsDirty(uid: string, listener: DirtyListener): () => void {
  const clean = uid.trim();
  if (!clean) return () => {};
  let set = followCountDirtyListeners.get(clean);
  if (!set) {
    set = new Set();
    followCountDirtyListeners.set(clean, set);
  }
  set.add(listener);
  return () => {
    const current = followCountDirtyListeners.get(clean);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      followCountDirtyListeners.delete(clean);
    }
  };
}

export function emitFollowCountsDirty(uidOrUsername?: string | null): void {
  if (!uidOrUsername) return;
  const clean = uidOrUsername.trim();
  if (!clean) return;
  followCountsCache.delete(clean);
  const listeners = followCountDirtyListeners.get(clean);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

export function clearUserScopedFirebaseCaches(): void {
  reelLikeStatusCache.clear();
  commentLikeStatusCache.clear();
  replyLikeStatusCache.clear();
  followCountsCache.clear();
  lastPostsCountByUid.clear();
}
