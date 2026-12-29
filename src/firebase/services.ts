import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  getDocs,
  getDocsFromServer,
  getDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  startAfter,
  getCountFromServer,
  runTransaction,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { db, auth } from './config';
import {
  dedupeInFlight,
  userProfileCache,
  usernameToUidCache,
  followCountsCache,
  reelLikeStatusCache,
  commentLikeStatusCache,
  replyLikeStatusCache,
  reelsFeedCache,
  searchPoolCache,
  markUserDocExists,
  isUserDocKnownToExist,
  getLastPersistedPostsCount,
  setLastPersistedPostsCount,
  invalidateUserProfileCache,
  invalidateUsernameToUidCache,
  invalidateReelsAndSearchCache,
  invalidateFollowCountsCache,
  onFollowCountsDirty,
  emitFollowCountsDirty,
} from './cache';
import { enforceHashtagLimit } from '../utils/hashtags';
import {
  requestSafeCloudinaryDelete,
  isDisallowedLocalMediaUrl,
  getCloudinaryVideoThumbnailUrl,
} from '../utils/cloudinary';
import {
  areNotificationSettingsEqual,
  buildDeterministicNotificationId,
  extractMentionedUsernames,
  isNotificationCategoryEnabled,
  normalizeNotificationSettings,
} from '../utils/notifications';
import {
  TrendingHashtagItem,
  UserAffinityProfile,
  computeTrendingHashtags,
  normalizeSearchQuery,
  rankCreatorsForDiscovery,
  rankReelsForDiscovery,
  rankUsersForSearch,
} from '../utils/discovery';
import {
  REPORT_AUTO_HIDE_THRESHOLD,
  buildDeterministicReportId,
  classifyReportCategory,
  detectSpamOrAbuseSignals,
  evaluateReportRateLimit,
  sanitizeReportReason,
  sortSafetyReportsForAdmin,
  toSafeSafetyKey,
} from '../utils/safety';
import {
  MAX_CONVERSATIONS_LIMIT,
  MAX_MESSAGES_LIMIT,
  buildConversationId,
  canSendPrivateMessage,
  isValidConversationIdForUser,
  sortConversationsByRecent,
} from '../utils/chat';
import {
  buildPresencePayload,
  normalizePrivacySettings,
} from '../utils/privacy';
import {
  createEmptyRecommendationProfile,
  normalizeRecommendationProfile,
} from '../utils/recommendations';
import {
  ReelItem,
  ReelComment,
  ReelCommentReply,
  StoryItem,
  StorySlide,
  StoryViewerRecord,
  ProfileHighlight,
  UserProfile,
  FeedbackItem,
  NotificationItem,
  NotificationSettings,
  NotificationType,
  BlockedUserEntry,
  MutedUserEntry,
  RestrictedUserEntry,
  SafetyAdminAction,
  SafetyReportCategory,
  SafetyReportRecord,
  SafetyReportStatus,
  SafetyTargetType,
  ModerationActionLog,
  FollowListUser,
  FollowRequestItem,
  AppLanguage,
  DailyVideoUploadStats,
  ChatParticipantProfile,
  ConversationItem,
  PrivateMessageItem,
  PrivacySettings,
  UserPresence,
  RecommendationProfile,
  ContentVaultItem,
  VaultItemType,
  VaultItemStatus,
  CloudinaryDeleteStatus,
  DeletedBackupManifest,
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface CloudinaryMetadata {
  publicId: string;
  resourceType: 'video' | 'image';
  format?: string;
  bytes?: number;
  width?: number;
  height?: number;
  duration?: number;
  secureUrl: string;
  optimizedUrl: string;
  thumbnailUrl?: string;
  createdAt?: string;
}

// ======================== REELS (VIDEOS) ========================
export async function saveReelToFirebase(
  reel: ReelItem,
  cloudinaryMeta?: CloudinaryMetadata
): Promise<void> {
  if (!reel.videoUrl || isDisallowedLocalMediaUrl(reel.videoUrl)) {
    throw new Error('Invalid media URL: only verified Cloudinary URLs can be saved.');
  }
  try {
    const reelRef = doc(db, 'reels', reel.id);
    const dataToSave = {
      ...reel,
      posterUrl: isDisallowedLocalMediaUrl(reel.posterUrl) ? '' : reel.posterUrl,
      title: enforceHashtagLimit(reel.title || '').text,
      timestamp: reel.timestamp || Date.now(),
      createdAt: reel.createdAt || 'Just now',
      cloudinary: cloudinaryMeta || null,
      updatedAt: Date.now(),
    };
    await setDoc(reelRef, dataToSave, { merge: true });
    invalidateReelsAndSearchCache();
  } catch (err) {
    console.error('Failed to save reel to Firebase:', err);
    throw err;
  }
}

export async function updateReelCaptionInFirebase(
  reelId: string,
  newCaption: string
): Promise<string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('offline');
  }
  const cleanCaption = enforceHashtagLimit(newCaption.trim().slice(0, 500)).text;
  if (!reelId || !cleanCaption) {
    throw new Error('invalid_caption');
  }

  const now = Date.now();
  const reelRef = doc(db, 'reels', reelId);
  await updateDoc(reelRef, {
    title: cleanCaption,
    updatedAt: now,
  });

  // Also update matching post document if this item was published as a Post
  try {
    const postRef = doc(db, 'posts', reelId);
    const postSnap = await getDoc(postRef);
    if (postSnap.exists()) {
      await updateDoc(postRef, {
        caption: cleanCaption,
        updatedAt: now,
      });
    }
  } catch (err) {
    console.warn('Optional post caption sync warning:', err);
  }

  invalidateReelsAndSearchCache();
  return cleanCaption;
}

export async function deleteReelAndAssociatedDataFromFirebase(
  reelId: string,
  uid?: string
): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('offline');
  }
  if (!reelId || !uid || uid === 'guest_user') {
    throw new Error('unauthorized');
  }

  // 1. Delete likes & comments subcollections while parent reel doc still exists for owner verification
  const [likesSnap, commentsSnap] = await Promise.all([
    getDocs(collection(db, 'reels', reelId, 'likes')),
    getDocs(collection(db, 'reels', reelId, 'comments')),
  ]);

  await Promise.all([
    ...likesSnap.docs.map((d) => deleteDoc(d.ref)),
    ...commentsSnap.docs.map((d) => deleteDoc(d.ref)),
  ]);

  // 2. Delete the reel document itself
  await deleteDoc(doc(db, 'reels', reelId));

  // 3. Delete matching post document if it exists
  try {
    const postRef = doc(db, 'posts', reelId);
    const postSnap = await getDoc(postRef);
    if (postSnap.exists()) {
      await deleteDoc(postRef);
    }
  } catch (err) {
    console.warn('Matching post delete warning:', err);
  }

  // 4. Best-effort cleanup of owner's own saved/disliked refs
  await Promise.all([
    deleteDoc(doc(db, 'users', uid, 'saved', reelId)).catch(() => {}),
    deleteDoc(doc(db, 'users', uid, 'disliked', reelId)).catch(() => {}),
  ]);
  invalidateReelsAndSearchCache();
  reelLikeStatusCache.delete(`${uid}:${reelId}`);
}

export async function updateUserPostsCountInFirebase(
  profile: UserProfile,
  postsCount: number
): Promise<void> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') return;
  const safeCount = Math.max(0, Math.floor(postsCount));
  if (getLastPersistedPostsCount(uid) === safeCount) return;
  const now = Date.now();
  try {
    await setDoc(
      doc(db, 'users', uid),
      { postsCount: safeCount, updatedAt: now },
      { merge: true }
    );
    if (profile.username && profile.username !== uid) {
      await setDoc(
        doc(db, 'users', profile.username),
        { postsCount: safeCount, updatedAt: now },
        { merge: true }
      );
    }
    setLastPersistedPostsCount(uid, safeCount);
    invalidateUserProfileCache(uid);
    if (profile.username) invalidateUserProfileCache(profile.username);
  } catch (err) {
    console.warn('Failed to persist postsCount in Firebase:', err);
  }
}

export async function getReelsFromFirebase(): Promise<ReelItem[]> {
  const cached = reelsFeedCache.get('default');
  if (cached.hit && Array.isArray(cached.value)) {
    return cached.value as ReelItem[];
  }

  return dedupeInFlight('reels_feed:default', async () => {
    try {
      let querySnapshot;
      try {
        const q = query(collection(db, 'reels'), orderBy('timestamp', 'desc'), limit(50));
        querySnapshot = await getDocs(q);
      } catch {
        querySnapshot = await getDocs(query(collection(db, 'reels'), limit(50)));
      }
      const results: ReelItem[] = [];
      querySnapshot.forEach((d) => {
        const reel = normalizeFirebaseReel(d.id, d.data() as Partial<ReelItem>);
        if (isReelVisible(reel)) {
          results.push(reel);
        }
      });
      results.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      reelsFeedCache.set('default', results);
      return results;
    } catch (err) {
      console.warn('Failed to fetch reels from Firebase, returning fallback:', err);
      return [];
    }
  });
}

export async function refreshReelsFromFirebase(): Promise<{
  reels: ReelItem[];
  offline: boolean;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { reels: [], offline: true };
  }

  try {
    let snap;
    try {
      snap = await getDocsFromServer(
        query(collection(db, 'reels'), orderBy('timestamp', 'desc'), limit(50))
      );
    } catch (innerErr: unknown) {
      const codeOrMsg = String(
        (innerErr as { code?: string; message?: string })?.code ||
          (innerErr as { message?: string })?.message ||
          ''
      ).toLowerCase();
      if (
        codeOrMsg.includes('unavailable') ||
        codeOrMsg.includes('offline') ||
        codeOrMsg.includes('network')
      ) {
        return { reels: [], offline: true };
      }
      snap = await getDocsFromServer(query(collection(db, 'reels'), limit(50)));
    }

    const results: ReelItem[] = [];
    snap.forEach((d) => {
      const reel = normalizeFirebaseReel(d.id, d.data() as Partial<ReelItem>);
      if (isReelVisible(reel)) {
        results.push(reel);
      }
    });
    results.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return { reels: results, offline: false };
  } catch (err) {
    console.warn('Pull-to-refresh Firebase reels failed:', err);
    return { reels: [], offline: true };
  }
}

// ======================== STORIES (PHOTOS / VIDEOS, 24H EXPIRY) ========================
export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

function formatStoryTimeAgo(timestamp?: number, fallback?: string): string {
  if (!timestamp || typeof timestamp !== 'number') return fallback || 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h`;
}

export function filterActiveStorySlides(slides: StorySlide[] = [], now = Date.now()): StorySlide[] {
  if (!Array.isArray(slides)) return [];
  return slides
    .filter((slide) => {
      if (!slide || !slide.id || !slide.mediaUrl) return false;
      const ts = typeof slide.timestamp === 'number' ? slide.timestamp : 0;
      if (ts <= 0) return false; // Exclude legacy/mock slides without real timestamps
      const expiresAt =
        typeof slide.expiresAt === 'number' && slide.expiresAt > 0
          ? slide.expiresAt
          : ts + STORY_TTL_MS;
      return expiresAt > now;
    })
    .map((slide) => ({
      ...slide,
      createdAt: formatStoryTimeAgo(slide.timestamp, slide.createdAt),
    }));
}

export function getLatestSlideTimestamp(slides: StorySlide[] = []): number {
  return slides.reduce((max, s) => {
    const ts = typeof s.timestamp === 'number' ? s.timestamp : 0;
    return ts > max ? ts : max;
  }, 0);
}

function sanitizeSlidesForFirestore(slides: StorySlide[]): StorySlide[] {
  return slides
    .filter((s) => Boolean(s && s.id && s.mediaUrl && !isDisallowedLocalMediaUrl(s.mediaUrl)))
    .slice(0, 30)
    .map((s) => {
      const ts = typeof s.timestamp === 'number' && s.timestamp > 0 ? s.timestamp : Date.now();
      const mediaType: 'image' | 'video' = s.mediaType === 'video' ? 'video' : 'image';
      const cleanSlide: StorySlide = {
        id: s.id,
        mediaUrl: s.mediaUrl,
        mediaType,
        duration: typeof s.duration === 'number' && Number.isFinite(s.duration) ? s.duration : 5,
        createdAt: s.createdAt || 'Just now',
        timestamp: ts,
        expiresAt: typeof s.expiresAt === 'number' && s.expiresAt > 0 ? s.expiresAt : ts + STORY_TTL_MS,
      };
      if (s.caption) cleanSlide.caption = s.caption.slice(0, 500);
      if (s.soundTitle) cleanSlide.soundTitle = s.soundTitle.slice(0, 120);
      if (s.cloudinary) {
        const cleanCloud = stripUndefinedFields(
          s.cloudinary as unknown as Record<string, unknown>
        ) as StorySlide['cloudinary'];
        if (
          cleanCloud &&
          mediaType === 'video' &&
          !cleanCloud.thumbnailUrl &&
          s.mediaUrl.includes('res.cloudinary.com')
        ) {
          cleanCloud.thumbnailUrl = getCloudinaryVideoThumbnailUrl(s.mediaUrl);
        }
        if (cleanCloud) cleanSlide.cloudinary = cleanCloud;
      } else if (mediaType === 'video' && s.mediaUrl.includes('res.cloudinary.com')) {
        cleanSlide.cloudinary = {
          publicId: '',
          resourceType: 'video',
          secureUrl: s.mediaUrl,
          optimizedUrl: s.mediaUrl,
          thumbnailUrl: getCloudinaryVideoThumbnailUrl(s.mediaUrl),
        };
      }
      return cleanSlide;
    });
}

async function cleanupStoryViewsSubcollection(storyId: string): Promise<void> {
  if (!storyId || storyId === 'guest_user') return;
  try {
    const viewsSnap = await getDocs(
      query(collection(db, 'stories', storyId, 'views'), limit(200))
    );
    if (viewsSnap.empty) return;
    await Promise.all(viewsSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  } catch {
    // Best-effort cleanup
  }
}

export async function saveStoryToFirebase(story: StoryItem): Promise<void> {
  if (!story.id || !story.userId || story.userId === 'guest_user' || story.id === 'guest_user') {
    return;
  }

  try {
    const storyRef = doc(db, 'stories', story.id);
    const activeSlides = sanitizeSlidesForFirestore(filterActiveStorySlides(story.slides)).filter(
      (s) => Boolean(s.mediaUrl) && !isDisallowedLocalMediaUrl(s.mediaUrl)
    );

    if (activeSlides.length === 0) {
      await cleanupStoryViewsSubcollection(story.id);
      await deleteDoc(storyRef);
      return;
    }

    const latestTs = getLatestSlideTimestamp(activeSlides) || Date.now();
    await setDoc(storyRef, {
      id: story.id,
      userId: story.userId,
      username: (story.username || 'user').trim().slice(0, 60) || 'user',
      userAvatar: story.userAvatar || '',
      ...(typeof story.isBlueTick === 'boolean' ? { isBlueTick: story.isBlueTick } : {}),
      slides: activeSlides,
      timestamp: latestTs,
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.error('Failed to save story to Firebase:', err);
    throw err;
  }
}

function parseActiveStoriesSnapshot(
  docs: { id: string; data: () => unknown }[],
  now = Date.now()
): StoryItem[] {
  const results: StoryItem[] = [];
  docs.forEach((d) => {
    const raw = d.data() as Partial<StoryItem> | undefined;
    if (!raw || !raw.userId || raw.userId === 'guest_user' || !raw.username) return;
    if (raw.isAccountHidden) return;
    const activeSlides = filterActiveStorySlides(raw.slides || [], now);
    if (activeSlides.length === 0) return;

    const latestTs = getLatestSlideTimestamp(activeSlides);
    results.push({
      id: raw.id || d.id,
      userId: raw.userId,
      username: raw.username,
      userAvatar:
        raw.userAvatar ||
        `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(raw.username)}`,
      ...(typeof raw.isBlueTick === 'boolean' ? { isBlueTick: raw.isBlueTick } : {}),
      timestamp: latestTs,
      slides: activeSlides,
    });
  });

  results.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return results;
}

export async function getStoriesFromFirebase(): Promise<StoryItem[]> {
  try {
    const q = query(collection(db, 'stories'), limit(50));
    const querySnapshot = await getDocs(q);
    return parseActiveStoriesSnapshot(querySnapshot.docs);
  } catch (err) {
    console.warn('Failed to fetch stories from Firebase:', err);
    return [];
  }
}

export function subscribeToStoriesFromFirebase(
  onUpdate: (stories: StoryItem[]) => void
): () => void {
  const q = query(collection(db, 'stories'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(parseActiveStoriesSnapshot(snap.docs));
    },
    (err) => {
      console.warn('Realtime stories listener warning:', err);
    }
  );
}

export async function markStorySeenInFirebase(
  uid: string,
  storyId: string,
  latestSlideTs: number
): Promise<void> {
  if (!uid || uid === 'guest_user' || !storyId || storyId === 'guest_user') return;
  try {
    await setDoc(doc(db, 'users', uid, 'seenStories', storyId), {
      storyId,
      seenAt: Date.now(),
      latestSlideTs: Math.max(0, latestSlideTs),
    });
  } catch (err) {
    console.warn('Failed to mark story as seen in Firebase:', err);
  }
}

export async function getSeenStoriesFromFirebase(
  uid: string
): Promise<Record<string, number>> {
  if (!uid || uid === 'guest_user') return {};
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'seenStories'));
    const map: Record<string, number> = {};
    snap.forEach((d) => {
      const data = d.data();
      const sid = (data?.storyId as string) || d.id;
      const ts = typeof data?.latestSlideTs === 'number' ? data.latestSlideTs : 0;
      map[sid] = ts;
    });
    return map;
  } catch (err) {
    console.warn('Failed to load seen stories from Firebase:', err);
    return {};
  }
}

export async function recordStoryViewInFirebase(params: {
  storyId: string;
  viewerUid: string;
  viewerUsername: string;
  viewerAvatar?: string;
  slideId: string;
  latestSlideTs?: number;
}): Promise<void> {
  const storyId = (params.storyId || '').trim();
  const viewerUid = (params.viewerUid || '').trim();
  const viewerUsername = (params.viewerUsername || '').trim().slice(0, 60);
  const slideId = (params.slideId || '').trim();

  if (
    !storyId ||
    !viewerUid ||
    !viewerUsername ||
    !slideId ||
    storyId === 'guest_user' ||
    viewerUid === 'guest_user' ||
    storyId === viewerUid
  ) {
    return;
  }

  const viewRef = doc(db, 'stories', storyId, 'views', viewerUid);
  const now = Date.now();
  const safeAvatar = (params.viewerAvatar || '').slice(0, 500);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(viewRef);
      const existingData = snap.exists() ? (snap.data() as Partial<StoryViewerRecord>) : null;
      const prevIds = Array.isArray(existingData?.slideIds)
        ? existingData!.slideIds.filter((id): id is string => typeof id === 'string' && Boolean(id))
        : [];
      const mergedSlideIds = Array.from(new Set([slideId, ...prevIds])).slice(0, 30);

      tx.set(viewRef, {
        viewerUid,
        viewerUsername,
        viewerAvatar: safeAvatar,
        seenAt: now,
        latestSlideTs:
          typeof params.latestSlideTs === 'number' && params.latestSlideTs > 0
            ? params.latestSlideTs
            : existingData?.latestSlideTs || 0,
        slideIds: mergedSlideIds,
      });
    });
  } catch (err) {
    console.warn('Failed to record story view in Firebase:', err);
  }
}

export function subscribeToStoryViewersFromFirebase(
  storyId: string,
  onUpdate: (viewers: StoryViewerRecord[]) => void
): () => void {
  const cleanId = (storyId || '').trim();
  if (!cleanId || cleanId === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'stories', cleanId, 'views'),
    orderBy('seenAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snap) => {
      const viewers: StoryViewerRecord[] = snap.docs
        .map((d): StoryViewerRecord | null => {
          const raw = d.data() as Partial<StoryViewerRecord>;
          if (!raw.viewerUid && !d.id) return null;
          return {
            viewerUid: raw.viewerUid || d.id,
            viewerUsername: raw.viewerUsername || 'user',
            viewerAvatar: raw.viewerAvatar || '',
            seenAt: typeof raw.seenAt === 'number' ? raw.seenAt : 0,
            latestSlideTs: typeof raw.latestSlideTs === 'number' ? raw.latestSlideTs : 0,
            slideIds: Array.isArray(raw.slideIds) ? raw.slideIds : [],
          };
        })
        .filter((v): v is StoryViewerRecord => v !== null);
      onUpdate(viewers);
    },
    (err) => {
      console.warn('Realtime story viewers listener warning:', err);
      onUpdate([]);
    }
  );
}

/**
 * Automatically prunes slides older than 24 hours from the owner's Firestore stories/{uid} doc.
 * Uploaded slides stay permanently preserved inside storyArchive and Profile Highlights.
 */
export async function pruneOwnerExpiredStoriesInFirebase(uid: string): Promise<{
  pruned: boolean;
  remainingActive: StorySlide[];
}> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || cleanUid === 'guest_user') {
    return { pruned: false, remainingActive: [] };
  }

  try {
    const storyRef = doc(db, 'stories', cleanUid);
    const snap = await getDoc(storyRef);
    if (!snap.exists()) {
      return { pruned: false, remainingActive: [] };
    }

    const raw = snap.data() as Partial<StoryItem>;
    const allSlides = Array.isArray(raw.slides) ? raw.slides : [];
    const now = Date.now();
    const activeSlides = filterActiveStorySlides(allSlides, now);

    if (activeSlides.length === allSlides.length) {
      return { pruned: false, remainingActive: activeSlides };
    }

    if (activeSlides.length === 0) {
      await cleanupStoryViewsSubcollection(cleanUid);
      await deleteDoc(storyRef);
      return { pruned: true, remainingActive: [] };
    }

    const sanitized = sanitizeSlidesForFirestore(activeSlides);
    const latestTs = getLatestSlideTimestamp(sanitized) || now;
    await updateDoc(storyRef, {
      slides: sanitized,
      timestamp: latestTs,
      updatedAt: now,
    });
    return { pruned: true, remainingActive: sanitized };
  } catch (err) {
    console.warn('Failed to prune expired story slides from Firebase:', err);
    return { pruned: false, remainingActive: [] };
  }
}

export function sanitizeHighlightForFirestore(h: ProfileHighlight): ProfileHighlight | null {
  if (!h || !h.id) return null;
  const cleanSlides = sanitizeSlidesForFirestore(Array.isArray(h.slides) ? h.slides : []);
  if (cleanSlides.length === 0) return null;

  const coverSlide = cleanSlides[0];
  const isVideoCover = h.coverType === 'video' || coverSlide.mediaType === 'video';
  let coverImage = (h.image || '').trim();
  if (!coverImage || isDisallowedLocalMediaUrl(coverImage)) {
    coverImage = isVideoCover
      ? coverSlide.cloudinary?.thumbnailUrl ||
        (coverSlide.mediaUrl.includes('res.cloudinary.com')
          ? getCloudinaryVideoThumbnailUrl(coverSlide.mediaUrl)
          : coverSlide.mediaUrl)
      : coverSlide.mediaUrl;
  } else if (isVideoCover && coverImage.includes('res.cloudinary.com') && /\.(mp4|mov|webm|m4v)(\?|$)/i.test(coverImage)) {
    coverImage = getCloudinaryVideoThumbnailUrl(coverImage);
  }

  return {
    id: h.id,
    title: (h.title || 'Highlight').trim().slice(0, 40) || 'Highlight',
    image: coverImage,
    coverType: isVideoCover ? 'video' : 'image',
    slides: cleanSlides,
    createdAt: typeof h.createdAt === 'number' && h.createdAt > 0 ? h.createdAt : Date.now(),
  };
}

export async function saveUserHighlightsToFirebase(
  profile: UserProfile,
  highlights: ProfileHighlight[]
): Promise<ProfileHighlight[]> {
  const uid = (profile.uid || '').trim();
  if (!uid || profile.isGuest || uid === 'guest_user') {
    throw new Error('unauthorized');
  }

  const sanitizedHighlights = (Array.isArray(highlights) ? highlights : [])
    .map((h) => sanitizeHighlightForFirestore(h))
    .filter((h): h is ProfileHighlight => Boolean(h))
    .slice(0, 30);

  const safeUsername = (profile.username || '').trim() || uid;
  const now = Date.now();

  await setDoc(
    doc(db, 'users', uid),
    {
      username: safeUsername,
      highlights: sanitizedHighlights,
      updatedAt: now,
    },
    { merge: true }
  );
  markUserDocExists(uid);
  invalidateUserProfileCache(uid);

  if (profile.username && profile.username !== uid) {
    await setDoc(
      doc(db, 'users', profile.username),
      {
        username: safeUsername,
        highlights: sanitizedHighlights,
        updatedAt: now,
      },
      { merge: true }
    ).catch((err) => console.warn('Could not mirror highlights to username doc:', err));
    markUserDocExists(profile.username);
    invalidateUserProfileCache(profile.username);
  }

  return sanitizedHighlights;
}

export async function archiveUserStorySlideInFirebase(
  profile: UserProfile,
  slide: StorySlide
): Promise<StorySlide[]> {
  const uid = profile.uid;
  const existing = Array.isArray(profile.storyArchive) ? profile.storyArchive : [];
  if (
    !uid ||
    profile.isGuest ||
    uid === 'guest_user' ||
    !slide?.id ||
    !slide?.mediaUrl ||
    isDisallowedLocalMediaUrl(slide.mediaUrl)
  ) {
    return existing;
  }

  const sanitizedIncoming = sanitizeSlidesForFirestore([slide])[0];
  const byId = new Map<string, StorySlide>();
  if (sanitizedIncoming) {
    byId.set(sanitizedIncoming.id, sanitizedIncoming);
  }
  for (const item of existing) {
    if (item?.id && item?.mediaUrl && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  const nextArchive = Array.from(byId.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 50);

  const safeUsername = (profile.username || '').trim() || uid;
  const now = Date.now();
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        username: safeUsername,
        storyArchive: nextArchive,
        updatedAt: now,
      },
      { merge: true }
    );
    if (profile.username && profile.username !== uid) {
      await setDoc(
        doc(db, 'users', profile.username),
        {
          username: safeUsername,
          storyArchive: nextArchive,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.warn('Failed to archive story slide in Firebase:', err);
  }

  return nextArchive;
}

export async function getUserAllUploadedStoriesFromFirebase(
  uid: string,
  localArchive: StorySlide[] = [],
  localActiveSlides: StorySlide[] = []
): Promise<StorySlide[]> {
  const byId = new Map<string, StorySlide>();

  const addSlides = (slides?: StorySlide[]) => {
    if (!Array.isArray(slides)) return;
    for (const s of slides) {
      if (s && s.id && s.mediaUrl && !byId.has(s.id)) {
        byId.set(s.id, s);
      }
    }
  };

  addSlides(localActiveSlides);
  addSlides(localArchive);

  if (uid && uid !== 'guest_user') {
    try {
      const [userSnap, storySnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDoc(doc(db, 'stories', uid)),
      ]);
      if (userSnap.exists()) {
        const userData = userSnap.data() as Partial<UserProfile>;
        addSlides(userData?.storyArchive);
      }
      if (storySnap.exists()) {
        const storyData = storySnap.data() as Partial<StoryItem>;
        addSlides(storyData?.slides);
      }
    } catch (err) {
      console.warn('Failed to load user uploaded stories from Firebase:', err);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
  );
}

// ======================== POSTS (GALLERY PHOTOS / VIDEOS) ========================
export interface PostItem {
  id: string;
  uid?: string;
  caption: string;
  user: string;
  userAvatar: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  posterUrl?: string;
  likesCount: number;
  commentsCount: number;
  timestamp: number;
  createdAt: string;
  cloudinary?: CloudinaryMetadata;
}

export async function savePostToFirebase(
  post: PostItem,
  cloudinaryMeta?: CloudinaryMetadata
): Promise<void> {
  if (!post.mediaUrl || isDisallowedLocalMediaUrl(post.mediaUrl)) {
    throw new Error('Invalid media URL: only verified Cloudinary URLs can be saved.');
  }
  try {
    const postRef = doc(db, 'posts', post.id);
    await setDoc(
      postRef,
      {
        ...post,
        posterUrl: isDisallowedLocalMediaUrl(post.posterUrl) ? '' : post.posterUrl,
        caption: enforceHashtagLimit(post.caption || '').text,
        timestamp: post.timestamp || Date.now(),
        cloudinary: cloudinaryMeta || null,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    console.error('Failed to save post to Firebase:', err);
    throw err;
  }
}

export interface CreatorLikeContentItem {
  id: string;
  title: string;
  posterUrl: string;
  mediaUrl: string;
  mediaType: 'reel' | 'post';
  likesCount: number;
  likes: string;
  views: string;
  timestamp: number;
  reel?: ReelItem;
}

export function subscribeToCreatorLikesInFirebase(
  username: string,
  onUpdate: (items: CreatorLikeContentItem[]) => void
): () => void {
  const cleanUsername = username.trim();
  if (!cleanUsername) {
    onUpdate([]);
    return () => {};
  }

  let latestReelsDocs: ReelItem[] = [];
  let latestPostsDocs: PostItem[] = [];

  const emitMerged = () => {
    const byId = new Map<string, CreatorLikeContentItem>();

    latestPostsDocs.forEach((p) => {
      if (!p.id) return;
      const likesCount = typeof p.likesCount === 'number' ? Math.max(0, p.likesCount) : 0;
      byId.set(p.id, {
        id: p.id,
        title: p.caption || 'पोस्ट',
        posterUrl: p.posterUrl || p.mediaUrl || '',
        mediaUrl: p.mediaUrl || '',
        mediaType: 'post',
        likesCount,
        likes: String(likesCount),
        views: '0',
        timestamp: typeof p.timestamp === 'number' ? p.timestamp : 0,
      });
    });

    latestReelsDocs.forEach((r) => {
      if (!r.id) return;
      const likesCount = typeof r.likesCount === 'number' ? Math.max(0, r.likesCount) : 0;
      const existing = byId.get(r.id);
      byId.set(r.id, {
        id: r.id,
        title: r.title || existing?.title || 'रील',
        posterUrl: r.posterUrl || existing?.posterUrl || '',
        mediaUrl: r.videoUrl || existing?.mediaUrl || '',
        mediaType: existing?.mediaType || 'reel',
        likesCount,
        likes: r.likes || String(likesCount),
        views: r.views || '0',
        timestamp: typeof r.timestamp === 'number' ? r.timestamp : existing?.timestamp || 0,
        reel: r,
      });
    });

    const sorted = Array.from(byId.values()).sort((a, b) => {
      if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
    onUpdate(sorted);
  };

  const reelsQ = query(collection(db, 'reels'), where('user', '==', cleanUsername), limit(100));
  const postsQ = query(collection(db, 'posts'), where('user', '==', cleanUsername), limit(100));

  const unsubReels = onSnapshot(
    reelsQ,
    (snap) => {
      const list: ReelItem[] = [];
      snap.forEach((d) => {
        list.push(normalizeFirebaseReel(d.id, d.data() as Partial<ReelItem>));
      });
      latestReelsDocs = list;
      emitMerged();
    },
    (err) => {
      console.warn('Creator reels likes listener warning:', err);
    }
  );

  const unsubPosts = onSnapshot(
    postsQ,
    (snap) => {
      const list: PostItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<PostItem>;
        list.push({
          id: data.id || d.id,
          caption: data.caption || '',
          user: data.user || cleanUsername,
          userAvatar: data.userAvatar || '',
          mediaUrl: data.mediaUrl || '',
          mediaType: data.mediaType === 'image' ? 'image' : 'video',
          posterUrl: data.posterUrl,
          likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
          commentsCount: typeof data.commentsCount === 'number' ? data.commentsCount : 0,
          timestamp: typeof data.timestamp === 'number' ? data.timestamp : 0,
          createdAt: data.createdAt || '',
          cloudinary: data.cloudinary,
        });
      });
      latestPostsDocs = list;
      emitMerged();
    },
    (err) => {
      console.warn('Creator posts likes listener warning:', err);
    }
  );

  return () => {
    unsubReels();
    unsubPosts();
  };
}

// ======================== USER PROFILES ========================
const PROTECTED_REWARD_PROFILE_KEYS = new Set([
  'isBlueTick',
  'isPremium',
  'successfulReferrals',
  'totalLifetimeReferrals',
  'blueBadgeActivatedAt',
  'blueBadgeExpiresAt',
  'premiumActivatedAt',
  'premiumBadgeExpiresAt',
  'badgeExpiryDate',
  'blueBadgeClaimCount',
  'premiumBadgeClaimCount',
]);

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

const PRIVATE_CONTACT_KEYS = new Set(['email', 'phone']);

export interface PrivateUserContact {
  email?: string;
  phone?: string;
  updatedAt?: number;
}

export function stripPrivateContactFields(profile: UserProfile): UserProfile {
  if (!profile) return profile;
  const { email: _email, phone: _phone, ...rest } = profile as UserProfile & {
    email?: string;
    phone?: string;
  };
  return rest as UserProfile;
}

export async function saveUserPrivateContactInFirebase(
  uid: string,
  contact: { email?: string; phone?: string }
): Promise<void> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || cleanUid === 'guest_user') return;
  if (!auth.currentUser || auth.currentUser.uid !== cleanUid) return;

  const payload: Record<string, unknown> = {
    updatedAt: Date.now(),
  };
  if (typeof contact.email === 'string') {
    payload.email = contact.email.trim().slice(0, 200);
  }
  if (typeof contact.phone === 'string') {
    payload.phone = contact.phone.trim().slice(0, 32);
  }

  try {
    await setDoc(doc(db, 'users', cleanUid, 'private', 'contact'), payload, { merge: true });
  } catch (err) {
    console.warn('Failed to save private user contact:', err);
  }
}

export async function getUserPrivateContactFromFirebase(
  uid: string
): Promise<PrivateUserContact | null> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || cleanUid === 'guest_user') return null;
  if (!auth.currentUser || auth.currentUser.uid !== cleanUid) return null;

  try {
    const snap = await getDoc(doc(db, 'users', cleanUid, 'private', 'contact'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      email: typeof data.email === 'string' ? data.email : undefined,
      phone: typeof data.phone === 'string' ? data.phone : undefined,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
    };
  } catch (err) {
    console.warn('Failed to read private user contact:', err);
    return null;
  }
}

export async function saveUserProfileToFirebase(profile: UserProfile): Promise<void> {
  if (!profile || profile.isGuest || profile.uid === 'guest_user') return;
  try {
    const docId = profile.uid || profile.username;
    if (!docId || docId === 'guest_user') return;

    const now = Date.now();
    const cleaned = stripUndefinedFields(profile as unknown as Record<string, unknown>);
    const safeUpdatePayload: Record<string, unknown> = {};
    const privateContact: { email?: string; phone?: string } = {};
    let hasPrivateContact = false;

    for (const [key, val] of Object.entries(cleaned)) {
      if (PROTECTED_REWARD_PROFILE_KEYS.has(key)) continue;
      if (PRIVATE_CONTACT_KEYS.has(key)) {
        if (typeof val === 'string') {
          privateContact[key as 'email' | 'phone'] = val;
          hasPrivateContact = true;
        }
        continue;
      }
      if (key === 'avatarUrl' && typeof val === 'string' && isDisallowedLocalMediaUrl(val)) {
        continue;
      }
      safeUpdatePayload[key] = val;
    }

    if (hasPrivateContact && profile.uid && auth.currentUser?.uid === profile.uid) {
      await saveUserPrivateContactInFirebase(profile.uid, privateContact);
    }

    const safeCreatePayload: Record<string, unknown> = {
      ...safeUpdatePayload,
      isBlueTick: false,
      isPremium: false,
      successfulReferrals: 0,
      totalLifetimeReferrals: 0,
      blueBadgeClaimCount: 0,
      premiumBadgeClaimCount: 0,
    };

    const userRef = doc(db, 'users', docId);
    let primaryExists = isUserDocKnownToExist(docId);
    if (!primaryExists) {
      const primarySnap = await getDoc(userRef).catch(() => null);
      primaryExists = Boolean(primarySnap && primarySnap.exists());
    }
    if (primaryExists) {
      await setDoc(
        userRef,
        {
          ...safeUpdatePayload,
          email: deleteField(),
          phone: deleteField(),
          updatedAt: now,
        },
        { merge: true }
      );
    } else {
      await setDoc(userRef, { ...safeCreatePayload, createdAt: now, updatedAt: now }, { merge: true });
    }
    markUserDocExists(docId);
    invalidateUserProfileCache(docId);

    // Also mirror to username if saving by uid for handle discovery
    if (profile.uid && profile.username && profile.username !== docId) {
      try {
        const mirrorRef = doc(db, 'users', profile.username);
        let mirrorExists = isUserDocKnownToExist(profile.username);
        if (!mirrorExists) {
          const mirrorSnap = await getDoc(mirrorRef).catch(() => null);
          mirrorExists = Boolean(mirrorSnap && mirrorSnap.exists());
        }
        if (mirrorExists) {
          await setDoc(
            mirrorRef,
            {
              ...safeUpdatePayload,
              email: deleteField(),
              phone: deleteField(),
              updatedAt: now,
            },
            { merge: true }
          );
        } else {
          await setDoc(mirrorRef, { ...safeCreatePayload, createdAt: now, updatedAt: now }, { merge: true });
        }
        markUserDocExists(profile.username);
        invalidateUserProfileCache(profile.username);
        usernameToUidCache.set(profile.username, profile.uid);
      } catch (mirrorErr) {
        console.warn('Could not sync username mirror profile doc:', mirrorErr);
      }
    }
  } catch (err) {
    console.error('Failed to save user profile to Firebase:', err);
  }
}

export const REEL_GIFT_COOLDOWN_MS = 3 * 60 * 60 * 1000;

export async function saveUserDiamondsToFirebase(
  profile: UserProfile,
  diamonds: number,
  lastGiftSpinAt?: number
): Promise<void> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') return;
  const safeDiamonds = Math.max(0, Math.floor(diamonds));
  const safeUsername = (profile.username || '').trim() || uid;
  const now = Date.now();
  const payload: Record<string, unknown> = {
    username: safeUsername,
    diamonds: safeDiamonds,
    updatedAt: now,
  };
  if (typeof lastGiftSpinAt === 'number' && Number.isFinite(lastGiftSpinAt) && lastGiftSpinAt > 0) {
    payload.lastGiftSpinAt = Math.floor(lastGiftSpinAt);
  }
  try {
    await setDoc(doc(db, 'users', uid), payload, { merge: true });
    if (profile.username && profile.username !== uid) {
      await setDoc(doc(db, 'users', profile.username), payload, { merge: true });
    }
  } catch (err) {
    console.warn('Failed to save user diamonds to Firebase:', err);
  }
}

export interface SendTestDiamondsResult {
  success: boolean;
  error?: 'guest' | 'invalid_amount' | 'self_gift' | 'insufficient_diamonds' | 'failed';
  nextDiamonds?: number;
  creatorDiamonds?: number;
}

export async function sendTestDiamondsToCreatorInFirebase(
  senderProfile: UserProfile,
  recipientInfo: { uid?: string; username: string },
  amount: number
): Promise<SendTestDiamondsResult> {
  const senderUid = (senderProfile.uid || '').trim();
  if (!senderUid || senderProfile.isGuest || senderUid === 'guest_user') {
    return { success: false, error: 'guest' };
  }

  const safeAmount = Math.floor(amount);
  if (!Number.isFinite(safeAmount) || safeAmount < 1 || safeAmount > 7) {
    return { success: false, error: 'invalid_amount' };
  }

  const cleanSenderUsername = (senderProfile.username || '').trim();
  const cleanRecipientUsername = (recipientInfo.username || '').trim();
  let resolvedCreatorUid =
    recipientInfo.uid && recipientInfo.uid !== 'guest_user' ? recipientInfo.uid.trim() : '';

  if (!resolvedCreatorUid && cleanRecipientUsername) {
    resolvedCreatorUid = (await resolveRecipientUidByUsername(cleanRecipientUsername)) || '';
  }

  if (
    (resolvedCreatorUid && resolvedCreatorUid === senderUid) ||
    (cleanRecipientUsername &&
      cleanSenderUsername &&
      cleanRecipientUsername.toLowerCase() === cleanSenderUsername.toLowerCase())
  ) {
    return { success: false, error: 'self_gift' };
  }

  const senderRef = doc(db, 'users', senderUid);
  const senderMirrorRef =
    cleanSenderUsername && cleanSenderUsername !== senderUid
      ? doc(db, 'users', cleanSenderUsername)
      : null;

  const creatorRef = resolvedCreatorUid ? doc(db, 'users', resolvedCreatorUid) : null;
  const creatorMirrorRef =
    resolvedCreatorUid && cleanRecipientUsername && cleanRecipientUsername !== resolvedCreatorUid
      ? doc(db, 'users', cleanRecipientUsername)
      : null;

  try {
    const result = await runTransaction(db, async (tx) => {
      // All reads MUST happen before any writes in Firestore transactions
      const senderSnap = await tx.get(senderRef);
      const senderMirrorSnap = senderMirrorRef ? await tx.get(senderMirrorRef) : null;
      const creatorSnap = creatorRef ? await tx.get(creatorRef) : null;
      const creatorMirrorSnap = creatorMirrorRef ? await tx.get(creatorMirrorRef) : null;

      const senderData = senderSnap.exists() ? (senderSnap.data() as Partial<UserProfile>) : null;
      const currentSenderDiamonds =
        typeof senderData?.diamonds === 'number'
          ? Math.max(0, Math.floor(senderData.diamonds))
          : Math.max(0, Math.floor(senderProfile.diamonds ?? 0));

      if (currentSenderDiamonds < safeAmount) {
        throw new Error('INSUFFICIENT_DIAMONDS');
      }

      const nextSenderDiamonds = currentSenderDiamonds - safeAmount;
      const now = Date.now();
      const safeSenderUsername =
        (typeof senderData?.username === 'string' && senderData.username.trim()) ||
        cleanSenderUsername ||
        senderUid;

      let nextCreatorDiamonds: number | undefined;
      const primaryCreatorExists = Boolean(creatorRef && creatorSnap && creatorSnap.exists());
      const mirrorCreatorExists = Boolean(
        creatorMirrorRef && creatorMirrorSnap && creatorMirrorSnap.exists()
      );

      if (primaryCreatorExists || mirrorCreatorExists) {
        const activeCreatorSnap = primaryCreatorExists ? creatorSnap! : creatorMirrorSnap!;
        const creatorData = activeCreatorSnap.data() as Partial<UserProfile>;
        const currentCreatorDiamonds =
          typeof creatorData?.diamonds === 'number'
            ? Math.max(0, Math.floor(creatorData.diamonds))
            : 0;
        nextCreatorDiamonds = currentCreatorDiamonds + safeAmount;
        const safeCreatorUsername =
          (typeof creatorData?.username === 'string' && creatorData.username.trim()) ||
          cleanRecipientUsername ||
          resolvedCreatorUid;

        if (creatorRef && primaryCreatorExists) {
          tx.set(
            creatorRef,
            {
              username: safeCreatorUsername,
              diamonds: nextCreatorDiamonds,
              updatedAt: now,
            },
            { merge: true }
          );
        }

        if (creatorMirrorRef && mirrorCreatorExists) {
          tx.set(
            creatorMirrorRef,
            {
              username: safeCreatorUsername,
              diamonds: nextCreatorDiamonds,
              updatedAt: now,
            },
            { merge: true }
          );
        }
      }

      if (senderSnap.exists()) {
        tx.set(
          senderRef,
          {
            username: safeSenderUsername,
            diamonds: nextSenderDiamonds,
            updatedAt: now,
          },
          { merge: true }
        );
      }

      if (senderMirrorRef && senderMirrorSnap && senderMirrorSnap.exists()) {
        tx.set(
          senderMirrorRef,
          {
            username: safeSenderUsername,
            diamonds: nextSenderDiamonds,
            updatedAt: now,
          },
          { merge: true }
        );
      }

      return {
        nextSenderDiamonds,
        nextCreatorDiamonds,
        senderDocExisted: senderSnap.exists(),
      };
    });

    if (!result.senderDocExisted) {
      await saveUserDiamondsToFirebase(senderProfile, result.nextSenderDiamonds);
    }

    return {
      success: true,
      nextDiamonds: result.nextSenderDiamonds,
      creatorDiamonds: result.nextCreatorDiamonds,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'INSUFFICIENT_DIAMONDS') {
      return { success: false, error: 'insufficient_diamonds' };
    }
    console.warn('Failed to send test diamonds to creator:', err);
    return { success: false, error: 'failed' };
  }
}

export async function saveUserLanguageToFirebase(
  profile: UserProfile,
  language: AppLanguage
): Promise<void> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') return;
  const now = Date.now();
  const safeUsername = (profile.username || '').trim() || uid;
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        username: safeUsername,
        preferredLanguage: language,
        updatedAt: now,
      },
      { merge: true }
    );
    if (profile.username && profile.username !== uid) {
      await setDoc(
        doc(db, 'users', profile.username),
        {
          username: safeUsername,
          preferredLanguage: language,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.warn('Failed to save user language to Firebase:', err);
  }
}

export async function getUserProfileFromFirebase(uidOrUsername: string): Promise<UserProfile | null> {
  const clean = (uidOrUsername || '').trim();
  if (!clean) return null;

  const cached = userProfileCache.get(clean);
  if (cached.hit) {
    return (cached.value as UserProfile | null) ?? null;
  }

  return dedupeInFlight(`user_profile:${clean}`, async () => {
    try {
      const userRef = doc(db, 'users', clean);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = stripPrivateContactFields(snap.data() as UserProfile);
        markUserDocExists(clean);
        if (data?.uid) markUserDocExists(data.uid);
        if (data?.username) {
          if (data.uid) usernameToUidCache.set(data.username, data.uid);
          if (data.username !== clean) userProfileCache.set(data.username, data);
        }
        userProfileCache.set(clean, data);
        return data;
      }
      userProfileCache.set(clean, null, 20_000);
      return null;
    } catch (err) {
      console.warn('Failed to fetch user profile from Firebase:', err);
      return null;
    }
  });
}

// ======================== DAILY VIDEO UPLOAD QUOTA ========================
export const DAILY_MAX_VIDEO_UPLOADS = 5;
export const DAILY_MAX_VIDEO_UPLOAD_MB = 200;
export const DAILY_MAX_VIDEO_UPLOAD_BYTES = DAILY_MAX_VIDEO_UPLOAD_MB * 1024 * 1024;

export function getTodayLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeDailyVideoUploadStats(
  stats?: DailyVideoUploadStats | null,
  todayKey: string = getTodayLocalDateKey()
): DailyVideoUploadStats {
  if (!stats || stats.date !== todayKey) {
    return {
      date: todayKey,
      count: 0,
      totalBytes: 0,
      totalMB: 0,
    };
  }

  const safeCount =
    typeof stats.count === 'number' && Number.isFinite(stats.count)
      ? Math.max(0, Math.floor(stats.count))
      : 0;
  const safeBytes =
    typeof stats.totalBytes === 'number' && Number.isFinite(stats.totalBytes)
      ? Math.max(0, stats.totalBytes)
      : typeof stats.totalMB === 'number' && Number.isFinite(stats.totalMB)
      ? Math.max(0, Math.round(stats.totalMB * 1024 * 1024))
      : 0;

  return {
    date: todayKey,
    count: safeCount,
    totalBytes: safeBytes,
    totalMB: Number((safeBytes / (1024 * 1024)).toFixed(2)),
  };
}

export function checkDailyVideoUploadQuota(
  stats?: DailyVideoUploadStats | null,
  candidateVideoBytes = 0
): {
  allowed: boolean;
  stats: DailyVideoUploadStats;
  reason?: 'count_limit' | 'size_limit';
} {
  const normalized = normalizeDailyVideoUploadStats(stats);
  const safeCandidateBytes = Math.max(0, candidateVideoBytes);

  if (normalized.count >= DAILY_MAX_VIDEO_UPLOADS) {
    return { allowed: false, stats: normalized, reason: 'count_limit' };
  }

  if (normalized.totalBytes + safeCandidateBytes > DAILY_MAX_VIDEO_UPLOAD_BYTES) {
    return { allowed: false, stats: normalized, reason: 'size_limit' };
  }

  return { allowed: true, stats: normalized };
}

export function getDailyVideoQuotaExceededMessage(
  isHi: boolean,
  reason?: 'count_limit' | 'size_limit',
  stats?: DailyVideoUploadStats | null,
  candidateBytes = 0
): string {
  if (reason === 'count_limit') {
    return isHi
      ? `आज के ${DAILY_MAX_VIDEO_UPLOADS} वीडियो डालने की सीमा पूरी हो चुकी है। एक दिन में अधिकतम ${DAILY_MAX_VIDEO_UPLOADS} वीडियो ही डाले जा सकते हैं।`
      : `Daily limit of ${DAILY_MAX_VIDEO_UPLOADS} videos reached. You can upload up to ${DAILY_MAX_VIDEO_UPLOADS} videos per day.`;
  }

  if (reason === 'size_limit') {
    const normalized = normalizeDailyVideoUploadStats(stats);
    const remainingMB = Math.max(
      0,
      (DAILY_MAX_VIDEO_UPLOAD_BYTES - normalized.totalBytes) / (1024 * 1024)
    );
    if (normalized.totalBytes >= DAILY_MAX_VIDEO_UPLOAD_BYTES || candidateBytes <= 0) {
      return isHi
        ? `आज की कुल ${DAILY_MAX_VIDEO_UPLOAD_MB} MB वीडियो साइज़ सीमा पूरी हो चुकी है। सभी वीडियो मिलाकर कुल साइज़ ${DAILY_MAX_VIDEO_UPLOAD_MB} MB से ज़्यादा नहीं हो सकता।`
        : `Daily total size limit of ${DAILY_MAX_VIDEO_UPLOAD_MB} MB reached. Total videos per day cannot exceed ${DAILY_MAX_VIDEO_UPLOAD_MB} MB.`;
    }
    const candidateMB = candidateBytes / (1024 * 1024);
    return isHi
      ? `आज की कुल ${DAILY_MAX_VIDEO_UPLOAD_MB} MB वीडियो साइज़ सीमा पार हो रही है। यह वीडियो ${candidateMB.toFixed(1)} MB का है, जबकि आज केवल ${remainingMB.toFixed(1)} MB बाकी है।`
      : `This ${candidateMB.toFixed(1)} MB video exceeds today's ${DAILY_MAX_VIDEO_UPLOAD_MB} MB total limit (only ${remainingMB.toFixed(1)} MB remaining today).`;
  }

  return isHi
    ? `आज की वीडियो अपलोड सीमा (${DAILY_MAX_VIDEO_UPLOADS} वीडियो / ${DAILY_MAX_VIDEO_UPLOAD_MB} MB) पूरी हो चुकी है।`
    : `Today's video upload limit (${DAILY_MAX_VIDEO_UPLOADS} videos / ${DAILY_MAX_VIDEO_UPLOAD_MB} MB) has been reached.`;
}

export async function getDailyVideoUploadsFromFirebase(
  profile: UserProfile
): Promise<DailyVideoUploadStats> {
  const todayKey = getTodayLocalDateKey();
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    return normalizeDailyVideoUploadStats(null, todayKey);
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as Partial<UserProfile>;
      const normalized = normalizeDailyVideoUploadStats(data.dailyVideoUploads, todayKey);
      return normalized;
    }
  } catch (err) {
    console.warn('Failed to fetch daily video upload stats from Firebase:', err);
  }

  return normalizeDailyVideoUploadStats(profile.dailyVideoUploads, todayKey);
}

export async function recordDailyVideoUploadInFirebase(
  profile: UserProfile,
  uploadedVideoBytes: number
): Promise<DailyVideoUploadStats> {
  const todayKey = getTodayLocalDateKey();
  const uid = profile.uid;
  const safeAddedBytes = Math.max(0, uploadedVideoBytes);

  if (!uid || profile.isGuest || uid === 'guest_user') {
    return normalizeDailyVideoUploadStats(null, todayKey);
  }

  let baseStats = normalizeDailyVideoUploadStats(profile.dailyVideoUploads, todayKey);

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as Partial<UserProfile>;
      baseStats = normalizeDailyVideoUploadStats(data.dailyVideoUploads, todayKey);
    }
  } catch (err) {
    console.warn('Could not read latest daily upload stats before recording:', err);
  }

  const nextTotalBytes = baseStats.totalBytes + safeAddedBytes;
  const nextStats: DailyVideoUploadStats = {
    date: todayKey,
    count: baseStats.count + 1,
    totalBytes: nextTotalBytes,
    totalMB: Number((nextTotalBytes / (1024 * 1024)).toFixed(2)),
  };

  const now = Date.now();
  const safeUsername = (profile.username || '').trim() || uid;

  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        username: safeUsername,
        dailyVideoUploads: nextStats,
        updatedAt: now,
      },
      { merge: true }
    );

    if (profile.username && profile.username !== uid) {
      await setDoc(
        doc(db, 'users', profile.username),
        {
          username: safeUsername,
          dailyVideoUploads: nextStats,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.warn('Failed to persist daily video upload stats in Firebase:', err);
  }

  return nextStats;
}

export async function updateUserProfileDetailsInFirebase(
  currentProfile: UserProfile,
  updates: { name: string; username: string; bio: string; profileColor?: 'green' | 'pink' }
): Promise<{ success: boolean; profile?: UserProfile; error?: string }> {
  const uid = auth.currentUser?.uid || currentProfile.uid;
  if (currentProfile.isGuest || !uid || uid === 'guest_user') {
    return { success: false, error: 'लॉगिन करें' };
  }

  const cleanName = updates.name.trim();
  const cleanUsername = updates.username.trim();
  const cleanBio = updates.bio.trim();

  if (!cleanName) {
    return { success: false, error: 'कृपया अपना नाम दर्ज करें।' };
  }
  if (cleanUsername.length < 3) {
    return { success: false, error: 'यूज़रनेम कम से कम 3 अक्षरों का होना चाहिए।' };
  }
  if (!/^[a-z0-9_]+$/.test(cleanUsername)) {
    return {
      success: false,
      error: 'यूज़रनेम में सिर्फ़ छोटे अंग्रेज़ी अक्षर (a-z), अंक (0-9) और अंडरस्कोर (_) चलेंगे।',
    };
  }
  if (cleanUsername.length > 30) {
    return { success: false, error: 'यूज़रनेम 30 अक्षरों से ज़्यादा नहीं हो सकता।' };
  }

  try {
    // Check uniqueness if username changed
    if (cleanUsername !== currentProfile.username) {
      const usernameClaimRef = doc(db, 'usernames', cleanUsername);
      const claimSnap = await getDoc(usernameClaimRef);
      if (claimSnap.exists()) {
        const claimUid = claimSnap.data()?.uid as string | undefined;
        if (claimUid && claimUid !== uid) {
          return { success: false, error: 'यह यूज़रनेम पहले से किसी और का है' };
        }
      }

      const usersQ = query(collection(db, 'users'), where('username', '==', cleanUsername));
      const usersSnap = await getDocs(usersQ);
      let isTaken = false;
      usersSnap.forEach((d) => {
        const data = d.data();
        const ownerUid = (data?.uid as string | undefined) || d.id;
        if (ownerUid !== uid) {
          isTaken = true;
        }
      });
      if (isTaken) {
        return { success: false, error: 'यह यूज़रनेम पहले से किसी और का है' };
      }

      const mirrorSnap = await getDoc(doc(db, 'users', cleanUsername));
      if (mirrorSnap.exists()) {
        const mirrorData = mirrorSnap.data();
        const mirrorUid = (mirrorData?.uid as string | undefined) || mirrorSnap.id;
        if (mirrorUid !== uid && mirrorData?.username === cleanUsername) {
          return { success: false, error: 'यह यूज़रनेम पहले से किसी और का है' };
        }
      }
    }

    const now = Date.now();
    const safeProfileColor: 'green' | 'pink' =
      updates.profileColor || currentProfile.profileColor || 'green';
    const updatedProfile: UserProfile = {
      ...currentProfile,
      uid,
      name: cleanName,
      username: cleanUsername,
      bio: cleanBio,
      profileColor: safeProfileColor,
    };

    const cleanedProfile = stripUndefinedFields(
      updatedProfile as unknown as Record<string, unknown>
    );
    const safeUpdatePayload: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(cleanedProfile)) {
      if (!PROTECTED_REWARD_PROFILE_KEYS.has(key)) {
        safeUpdatePayload[key] = val;
      }
    }
    const safeCreatePayload: Record<string, unknown> = {
      ...safeUpdatePayload,
      isBlueTick: false,
      isPremium: false,
      successfulReferrals: 0,
      totalLifetimeReferrals: 0,
      blueBadgeClaimCount: 0,
      premiumBadgeClaimCount: 0,
    };

    const safeDetailUpdate = {
      uid,
      name: cleanName,
      username: cleanUsername,
      bio: cleanBio,
      profileColor: safeProfileColor,
      updatedAt: now,
    };

    // Save primary profile document by uid without touching protected reward/badge fields
    const primaryRef = doc(db, 'users', uid);
    const primarySnap = await getDoc(primaryRef).catch(() => null);
    if (primarySnap && primarySnap.exists()) {
      await setDoc(primaryRef, safeDetailUpdate, { merge: true });
    } else {
      await setDoc(
        primaryRef,
        { ...safeCreatePayload, createdAt: now, updatedAt: now },
        { merge: true }
      );
    }

    // Claim username in usernames/{cleanUsername} if available or already owned by uid
    try {
      const claimRef = doc(db, 'usernames', cleanUsername);
      const existingClaim = await getDoc(claimRef).catch(() => null);
      const existingClaimUid = existingClaim?.exists()
        ? (existingClaim.data()?.uid as string | undefined)
        : undefined;
      if (!existingClaimUid || existingClaimUid === uid) {
        await setDoc(claimRef, {
          uid,
          username: cleanUsername,
          updatedAt: now,
        });
      }
    } catch (claimErr) {
      console.warn('Could not sync username claim doc:', claimErr);
    }

    // Mirror updated profile details under users/{cleanUsername}
    if (cleanUsername !== uid) {
      try {
        const mirrorRef = doc(db, 'users', cleanUsername);
        let mirrorExists = isUserDocKnownToExist(cleanUsername);
        if (!mirrorExists) {
          const mirrorSnap = await getDoc(mirrorRef).catch(() => null);
          mirrorExists = Boolean(mirrorSnap && mirrorSnap.exists());
        }
        if (mirrorExists) {
          await setDoc(mirrorRef, safeDetailUpdate, { merge: true });
        } else {
          await setDoc(
            mirrorRef,
            { ...safeCreatePayload, createdAt: now, updatedAt: now },
            { merge: true }
          );
        }
        markUserDocExists(cleanUsername);
      } catch (mirrorErr) {
        console.warn('Could not sync username mirror profile doc:', mirrorErr);
      }
    }
    invalidateUserProfileCache(uid);
    invalidateUserProfileCache(cleanUsername);
    if (currentProfile.username && currentProfile.username !== cleanUsername) {
      invalidateUserProfileCache(currentProfile.username);
      invalidateUsernameToUidCache(currentProfile.username);
    }
    usernameToUidCache.set(cleanUsername, uid);

    // Release old username claim and stale mirror doc if username changed
    const oldUsername = currentProfile.username;
    if (oldUsername && oldUsername !== cleanUsername) {
      if (currentProfile.referralCode && /^\d{6}$/.test(currentProfile.referralCode)) {
        try {
          await setDoc(
            doc(db, 'referralCodes', currentProfile.referralCode),
            { username: cleanUsername },
            { merge: true }
          );
        } catch {
          // ignore optional index sync failure
        }
      }
      try {
        const oldClaimRef = doc(db, 'usernames', oldUsername);
        const oldClaimSnap = await getDoc(oldClaimRef);
        if (oldClaimSnap.exists() && oldClaimSnap.data()?.uid === uid) {
          await deleteDoc(oldClaimRef);
        }
      } catch {
        // ignore old claim cleanup failure
      }

      if (oldUsername !== uid) {
        try {
          const oldMirrorRef = doc(db, 'users', oldUsername);
          const oldMirrorSnap = await getDoc(oldMirrorRef);
          if (oldMirrorSnap.exists() && oldMirrorSnap.data()?.uid === uid) {
            await setDoc(oldMirrorRef, { username: '', updatedAt: now }, { merge: true });
          }
        } catch {
          // ignore old mirror cleanup failure
        }
      }
    }

    // Keep Firebase Auth displayName synced if signed in with Firebase Auth
    if (auth.currentUser && auth.currentUser.uid === uid) {
      try {
        await updateProfile(auth.currentUser, { displayName: cleanName });
      } catch {
        // ignore Auth displayName sync failure
      }
    }

    return { success: true, profile: updatedProfile };
  } catch (err) {
    console.error('Failed to update user profile details in Firebase:', err);
    return { success: false, error: 'प्रोफ़ाइल सेव करने में समस्या आई। कृपया पुनः प्रयास करें।' };
  }
}

// ======================== FEEDBACK & REPORTS ========================
export async function saveFeedbackToFirebase(feedback: FeedbackItem): Promise<void> {
  try {
    const feedbackRef = doc(db, 'feedback', feedback.id);
    await setDoc(feedbackRef, {
      ...feedback,
      submittedAt: Date.now(),
    });
  } catch (err) {
    console.error('Failed to save feedback to Firebase:', err);
    // Don't throw, let local UI continue gracefully
  }
}

const reportRateLimitTimestamps = new Map<string, number[]>();

export interface SubmitSafetyReportResult {
  reportId: string;
  duplicate: boolean;
  rateLimited: boolean;
  waitSeconds?: number;
  reportsCount: number;
  isAutoHidden: boolean;
  riskScore: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export async function submitSafetyReportInFirebase(params: {
  targetType: SafetyTargetType;
  targetId: string;
  targetUid?: string;
  targetUsername?: string;
  reporterUid: string;
  reporterUsername?: string;
  reason: string;
  category?: SafetyReportCategory;
  details?: string;
  targetSnapshotText?: string;
  targetAvatarUrl?: string;
  targetBio?: string;
}): Promise<SubmitSafetyReportResult> {
  const reporterUid = (params.reporterUid || '').trim();
  const targetId = (params.targetId || '').trim();
  const cleanReason = sanitizeReportReason(params.reason, 500) || 'Community Guideline Violation';
  const category = params.category || classifyReportCategory(cleanReason);

  if (!reporterUid || reporterUid === 'guest_user' || reporterUid === 'anonymous') {
    return {
      reportId: '',
      duplicate: false,
      rateLimited: false,
      reportsCount: 0,
      isAutoHidden: false,
      riskScore: 0,
      severity: 'low',
    };
  }
  if (!targetId) {
    throw new Error('Invalid report target');
  }

  const now = Date.now();
  const prevTimes = reportRateLimitTimestamps.get(reporterUid) || [];
  const rateCheck = evaluateReportRateLimit(prevTimes, now);
  if (!rateCheck.allowed) {
    return {
      reportId: '',
      duplicate: false,
      rateLimited: true,
      waitSeconds: rateCheck.waitSeconds,
      reportsCount: 0,
      isAutoHidden: false,
      riskScore: 0,
      severity: 'low',
    };
  }

  const reportId = buildDeterministicReportId(params.targetType, targetId, reporterUid);
  const reportRef = doc(db, 'safety_reports', reportId);

  try {
    // 1. Duplicate check — same reporter cannot report same target twice to inflate count
    const existingSnap = await getDoc(reportRef);
    if (existingSnap.exists()) {
      let currentCount = 0;
      let autoHidden = false;
      if (params.targetType === 'reel') {
        const reelSnap = await getDoc(doc(db, 'reels', targetId)).catch(() => null);
        if (reelSnap?.exists()) {
          const d = reelSnap.data();
          currentCount = typeof d.reportsCount === 'number' ? d.reportsCount : 0;
          autoHidden = Boolean(d.isAutoHidden);
        }
      }
      return {
        reportId,
        duplicate: true,
        rateLimited: false,
        reportsCount: currentCount,
        isAutoHidden: autoHidden,
        riskScore: (existingSnap.data()?.riskScore as number) || 0,
        severity: (existingSnap.data()?.severity as SubmitSafetyReportResult['severity']) || 'low',
      };
    }

    // 2. Gather prior count for risk escalation + atomic counter update
    let targetUsername = (params.targetUsername || '').trim();
    let targetUid = (params.targetUid || '').trim();
    let snapshotText = sanitizeReportReason(params.targetSnapshotText || '', 600);
    let priorReportsCount = 0;

    if (params.targetType === 'reel') {
      const reelSnap = await getDoc(doc(db, 'reels', targetId)).catch(() => null);
      if (reelSnap?.exists()) {
        const d = reelSnap.data();
        if (!targetUsername && typeof d.user === 'string') targetUsername = d.user;
        if (!targetUid && typeof d.uid === 'string') targetUid = d.uid;
        if (!snapshotText && typeof d.title === 'string') snapshotText = d.title.slice(0, 600);
        priorReportsCount = typeof d.reportsCount === 'number' ? d.reportsCount : 0;
      }
    }

    const risk = detectSpamOrAbuseSignals({
      text: `${cleanReason} ${params.details || ''} ${snapshotText}`,
      targetUsername,
      targetAvatarUrl: params.targetAvatarUrl,
      targetBio: params.targetBio,
      category,
      priorReportsCount,
    });

    const record: SafetyReportRecord = {
      id: reportId,
      targetType: params.targetType,
      targetId: targetId.slice(0, 128),
      targetUid: targetUid.slice(0, 128),
      targetUsername: (targetUsername || 'unknown').slice(0, 60),
      reporterUid: reporterUid.slice(0, 128),
      reporterUsername: sanitizeReportReason(params.reporterUsername || 'user', 60) || 'user',
      category,
      reason: cleanReason,
      details: sanitizeReportReason(params.details || '', 500),
      riskScore: risk.riskScore,
      riskFlags: risk.riskFlags,
      severity: risk.severity,
      status: 'pending',
      adminAction: 'none',
      adminNote: '',
      reviewedBy: '',
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    // 3. Persist immutable safety report
    await setDoc(reportRef, record);

    // Record successful rate-limit slot
    reportRateLimitTimestamps.set(reporterUid, [...prevTimes.slice(-10), now]);

    let nextReportsCount = priorReportsCount + 1;
    let isAutoHidden = false;

    if (params.targetType === 'reel') {
      // Keep legacy reel_reports document in sync safely (create-only id)
      const legacyId = `${toSafeSafetyKey(targetId)}_${toSafeSafetyKey(reporterUid)}`.slice(0, 128);
      await setDoc(doc(db, 'reel_reports', legacyId), {
        reelId: targetId,
        reporterId: reporterUid,
        reason: cleanReason,
        reportedAt: now,
      }).catch(() => {});

      const reelRef = doc(db, 'reels', targetId);
      const txRes = await runTransaction(db, async (tx) => {
        const snap = await tx.get(reelRef);
        if (!snap.exists()) return { count: 1, hidden: false };
        const data = snap.data();
        const count = (typeof data.reportsCount === 'number' ? data.reportsCount : 0) + 1;
        const hidden = Boolean(data.isAutoHidden) || count >= REPORT_AUTO_HIDE_THRESHOLD;
        tx.update(reelRef, {
          reportsCount: count,
          isAutoHidden: hidden,
          updatedAt: now,
        });
        return { count, hidden };
      });
      nextReportsCount = txRes.count;
      isAutoHidden = txRes.hidden;
    }

    return {
      reportId,
      duplicate: false,
      rateLimited: false,
      reportsCount: nextReportsCount,
      isAutoHidden,
      riskScore: risk.riskScore,
      severity: risk.severity,
    };
  } catch (err) {
    console.warn('Failed to submit safety report in Firebase:', err);
    throw err;
  }
}

export async function reportReelInFirebase(
  reelId: string,
  reporterId: string,
  reason: string,
  reporterUsername?: string
): Promise<{
  reportsCount: number;
  isAutoHidden: boolean;
  duplicate?: boolean;
  rateLimited?: boolean;
  waitSeconds?: number;
}> {
  try {
    const res = await submitSafetyReportInFirebase({
      targetType: 'reel',
      targetId: reelId,
      reporterUid: reporterId,
      reporterUsername,
      reason,
    });
    return {
      reportsCount: res.reportsCount,
      isAutoHidden: res.isAutoHidden,
      duplicate: res.duplicate,
      rateLimited: res.rateLimited,
      waitSeconds: res.waitSeconds,
    };
  } catch (err) {
    console.warn('Failed to record reel report in Firebase:', err);
    return { reportsCount: 0, isAutoHidden: false };
  }
}

// ======================== LIKES, SAVED & FOLLOWS SUBCOLLECTIONS ========================

function formatCompactEngagementCount(count: number): string {
  const safe = Math.max(0, Math.floor(count));
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(safe);
}

function parseNumericCounter(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    return Math.max(0, parseInt(raw.trim(), 10));
  }
  return Math.max(0, Math.floor(fallback));
}

export async function toggleReelLikeInFirebase(
  reel: ReelItem,
  uid: string,
  isLiked: boolean,
  newLikesCount: number,
  formattedLikes: string
): Promise<{ isLiked: boolean; likesCount: number; likes: string } | null> {
  if (!uid || uid === 'guest_user' || !reel.id) return null;
  try {
    const likeDocRef = doc(db, 'reels', reel.id, 'likes', uid);
    const reelRef = doc(db, 'reels', reel.id);
    const now = Date.now();

    const result = await runTransaction(db, async (tx) => {
      const [likeSnap, reelSnap] = await Promise.all([
        tx.get(likeDocRef),
        tx.get(reelRef),
      ]);

      const currentlyLiked = likeSnap.exists();
      const baseLikesCount = reelSnap.exists()
        ? parseNumericCounter(
            reelSnap.data()?.likesCount,
            Math.max(0, reel.likesCount || 0)
          )
        : Math.max(0, reel.likesCount || 0);

      // Idempotent guard: prevent duplicate likes or double unlikes
      if (isLiked === currentlyLiked) {
        return {
          isLiked: currentlyLiked,
          likesCount: baseLikesCount,
          likes:
            typeof reelSnap.data()?.likes === 'string' && reelSnap.data()?.likes
              ? (reelSnap.data()?.likes as string)
              : formatCompactEngagementCount(baseLikesCount),
        };
      }

      const nextCount = isLiked
        ? baseLikesCount + 1
        : Math.max(0, baseLikesCount - 1);
      const nextFormatted = formatCompactEngagementCount(nextCount);

      if (isLiked) {
        tx.set(likeDocRef, {
          uid,
          reelId: reel.id,
          createdAt: now,
        });
      } else {
        tx.delete(likeDocRef);
      }

      if (reelSnap.exists()) {
        tx.update(reelRef, {
          likesCount: nextCount,
          likes: nextFormatted,
          updatedAt: now,
        });
      } else {
        tx.set(reelRef, {
          id: reel.id,
          title: reel.title || '',
          user: reel.user || '',
          videoUrl: reel.videoUrl || '',
          likesCount: nextCount,
          likes: nextFormatted,
          updatedAt: now,
        });
      }

      return {
        isLiked,
        likesCount: nextCount,
        likes: nextFormatted,
      };
    });

    reelLikeStatusCache.set(`${uid}:${reel.id}`, result.isLiked);
    return result;
  } catch (err) {
    console.warn('Failed to sync reel like in Firebase:', err);
    throw err;
  }
}

export async function toggleReelDislikeInFirebase(
  reel: ReelItem,
  uid: string,
  isDisliked: boolean,
  newDislikesCount: number
): Promise<void> {
  if (!uid || uid === 'guest_user' || !reel.id) return;
  try {
    const dislikedDocRef = doc(db, 'users', uid, 'disliked', reel.id);
    if (isDisliked) {
      await setDoc(dislikedDocRef, {
        reelId: reel.id,
        uid,
        dislikedAt: Date.now(),
      });
    } else {
      await deleteDoc(dislikedDocRef);
    }

    // Also persist dislikesCount on parent reel document
    const reelRef = doc(db, 'reels', reel.id);
    await setDoc(
      reelRef,
      {
        id: reel.id,
        title: reel.title || '',
        user: reel.user || '',
        videoUrl: reel.videoUrl || '',
        dislikesCount: newDislikesCount,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Failed to sync reel dislike in Firebase:', err);
  }
}

export async function toggleSavedReelInFirebase(
  reelId: string,
  uid: string,
  isSaved: boolean
): Promise<void> {
  if (!uid || uid === 'guest_user' || !reelId) return;
  try {
    const savedDocRef = doc(db, 'users', uid, 'saved', reelId);
    if (isSaved) {
      await setDoc(savedDocRef, {
        reelId,
        uid,
        savedAt: Date.now(),
      });
    } else {
      await deleteDoc(savedDocRef);
    }
  } catch (err) {
    console.warn('Failed to sync saved reel in Firebase:', err);
  }
}

export async function getReelsByIdsFromFirebase(reelIds: string[]): Promise<ReelItem[]> {
  if (!reelIds.length) return [];
  const results: ReelItem[] = [];
  await Promise.all(
    reelIds.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, 'reels', id));
        if (snap.exists()) {
          results.push(snap.data() as ReelItem);
        }
      } catch {
        // ignore individual reel lookup failure
      }
    })
  );
  return results;
}

export async function toggleFollowUserInFirebase(
  targetUsername: string,
  uid: string,
  isFollowing: boolean,
  followerProfile?: Partial<UserProfile>
): Promise<void> {
  if (!uid || uid === 'guest_user' || !targetUsername) return;
  const now = Date.now();
  try {
    const targetUid = await resolveRecipientUidByUsername(targetUsername);
    let targetName = '';
    let targetAvatar = '';

    if (isFollowing) {
      try {
        const lookupId = targetUid || targetUsername;
        const targetSnap = await getDoc(doc(db, 'users', lookupId));
        if (targetSnap.exists()) {
          const data = targetSnap.data() as Partial<UserProfile>;
          targetName = (data.name || '').trim().slice(0, 80);
          targetAvatar = (data.avatarUrl || '').trim().slice(0, 500);
        }
      } catch {
        // ignore optional metadata enrichment
      }
    }

    const followDocRef = doc(db, 'users', uid, 'following', targetUsername);
    if (isFollowing) {
      await setDoc(followDocRef, {
        username: targetUsername,
        uid,
        ...(targetUid ? { targetUid: targetUid.slice(0, 128) } : {}),
        ...(targetName ? { name: targetName } : {}),
        ...(targetAvatar ? { avatarUrl: targetAvatar } : {}),
        followedAt: now,
      });
    } else {
      await deleteDoc(followDocRef);
    }

    // Mirror bidirectional follower entry under target user's followers subcollection
    if (targetUid && targetUid !== 'guest_user' && targetUid !== uid) {
      const followerDocRef = doc(db, 'users', targetUid, 'followers', uid);
      if (isFollowing) {
        const cleanFollowerUsername =
          (followerProfile?.username || 'user').trim().slice(0, 60) || 'user';
        const cleanFollowerName =
          (followerProfile?.name || cleanFollowerUsername).trim().slice(0, 80) ||
          cleanFollowerUsername;
        const cleanFollowerAvatar = (followerProfile?.avatarUrl || '').slice(0, 500);
        await setDoc(followerDocRef, {
          uid,
          username: cleanFollowerUsername,
          ...(cleanFollowerName ? { name: cleanFollowerName } : {}),
          ...(cleanFollowerAvatar ? { avatarUrl: cleanFollowerAvatar } : {}),
          followedAt: now,
        });
      } else {
        await deleteDoc(followerDocRef);
      }
    }
    invalidateFollowCountsCache(uid);
    emitFollowCountsDirty(uid);
    if (targetUid && targetUid !== uid) {
      invalidateFollowCountsCache(targetUid);
      emitFollowCountsDirty(targetUid);
    }
    if (targetUsername && targetUsername !== targetUid) {
      invalidateFollowCountsCache(targetUsername);
    }
  } catch (err) {
    console.warn('Failed to sync follow state in Firebase:', err);
  }
}

export async function getUserFollowCountsFromFirebase(
  uidOrUsername: string
): Promise<{ followers: number; following: number }> {
  const clean = (uidOrUsername || '').trim();
  if (!clean || clean === 'guest_user') {
    return { followers: 0, following: 0 };
  }

  const cached = followCountsCache.get(clean);
  if (cached.hit && cached.value) {
    return cached.value;
  }

  return dedupeInFlight(`follow_counts:${clean}`, async () => {
    try {
      let targetUid = clean;
      if (!isUserDocKnownToExist(clean)) {
        const directProfile = await getUserProfileFromFirebase(clean);
        if (directProfile?.uid) {
          targetUid = directProfile.uid;
        } else if (!directProfile) {
          const resolved = await resolveRecipientUidByUsername(clean);
          if (resolved) targetUid = resolved;
        }
      }

      const [followersCountSnap, followingCountSnap] = await Promise.all([
        getCountFromServer(collection(db, 'users', targetUid, 'followers')).catch(() => null),
        getCountFromServer(collection(db, 'users', targetUid, 'following')).catch(() => null),
      ]);

      const counts = {
        followers: followersCountSnap ? followersCountSnap.data().count : 0,
        following: followingCountSnap ? followingCountSnap.data().count : 0,
      };
      followCountsCache.set(clean, counts);
      if (targetUid !== clean) {
        followCountsCache.set(targetUid, counts);
      }
      return counts;
    } catch (err) {
      console.warn('Failed to fetch real follow counts from Firebase:', err);
      return { followers: 0, following: 0 };
    }
  });
}

// Shared ref-counted follow-count subscriptions so multiple callers never duplicate listeners
// or download entire followers/following subcollections just to read their size.
interface SharedFollowCountsEntry {
  listeners: Set<(counts: { followers: number; following: number }) => void>;
  followersCount: number;
  followingCount: number;
  hasSeeded: boolean;
  lastServerSyncAt: number;
  cleanup: () => void;
}
const sharedFollowCountsListeners = new Map<string, SharedFollowCountsEntry>();

export function subscribeToUserFollowCounts(
  uid: string,
  onUpdate: (counts: { followers: number; following: number }) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate({ followers: 0, following: 0 });
    return () => {};
  }

  let entry = sharedFollowCountsListeners.get(uid);
  if (entry) {
    entry.listeners.add(onUpdate);
    if (entry.hasSeeded) {
      onUpdate({ followers: entry.followersCount, following: entry.followingCount });
    }
    return () => {
      const current = sharedFollowCountsListeners.get(uid);
      if (!current) return;
      current.listeners.delete(onUpdate);
      if (current.listeners.size === 0) {
        current.cleanup();
        sharedFollowCountsListeners.delete(uid);
      }
    };
  }

  let disposed = false;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let isRefreshing = false;

  const newEntry: SharedFollowCountsEntry = {
    listeners: new Set([onUpdate]),
    followersCount: 0,
    followingCount: 0,
    hasSeeded: false,
    lastServerSyncAt: 0,
    cleanup: () => {},
  };
  sharedFollowCountsListeners.set(uid, newEntry);

  const emit = () => {
    if (disposed) return;
    const payload = {
      followers: newEntry.followersCount,
      following: newEntry.followingCount,
    };
    followCountsCache.set(uid, payload);
    newEntry.listeners.forEach((cb) => cb(payload));
  };

  const refreshFollowersCount = async (force = false) => {
    if (disposed || isRefreshing) return;
    if (!force && Date.now() - newEntry.lastServerSyncAt < 3000) return;
    isRefreshing = true;
    try {
      const snap = await getCountFromServer(collection(db, 'users', uid, 'followers')).catch(
        () => null
      );
      if (!disposed && snap) {
        newEntry.followersCount = snap.data().count;
        newEntry.hasSeeded = true;
        newEntry.lastServerSyncAt = Date.now();
        emit();
      }
    } finally {
      isRefreshing = false;
    }
  };

  const scheduleFollowersRefresh = (delayMs = 1200) => {
    if (disposed) return;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      void refreshFollowersCount(true);
    }, delayMs);
  };

  // Seed immediately from cached/deduped server aggregate count (1 read per 1,000 docs)
  void getUserFollowCountsFromFirebase(uid).then((initial) => {
    if (disposed) return;
    newEntry.followersCount = initial.followers;
    if (!latestFollowingByUid.has(uid)) {
      newEntry.followingCount = initial.following;
    }
    newEntry.hasSeeded = true;
    newEntry.lastServerSyncAt = Date.now();
    emit();
  });

  // Reuse the single shared `following` snapshot listener (0 duplicate reads on following)
  const unsubFollowing = subscribeToUserFollowing(uid, (usernames) => {
    if (disposed) return;
    newEntry.followingCount = usernames.length;
    newEntry.hasSeeded = true;
    emit();
  });

  // Watch ONLY the latest single follower document (1 read instead of downloading all N followers).
  // Any new follower triggers an instant debounced getCountFromServer recount.
  let seenInitialFollowerSnap = false;
  const latestFollowerQ = query(
    collection(db, 'users', uid, 'followers'),
    orderBy('followedAt', 'desc'),
    limit(1)
  );
  const unsubLatestFollower = onSnapshot(
    latestFollowerQ,
    () => {
      if (!seenInitialFollowerSnap) {
        seenInitialFollowerSnap = true;
        return;
      }
      scheduleFollowersRefresh(900);
    },
    (err) => {
      console.warn('Followers count listener warning:', err);
    }
  );

  // Instant refresh on local follow/unfollow/remove/block mutations
  const unsubDirty = onFollowCountsDirty(uid, () => {
    scheduleFollowersRefresh(150);
  });

  // Keep cross-device unfollows accurate while tab is visible (paused when backgrounded)
  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (Date.now() - newEntry.lastServerSyncAt > 45_000) {
        void refreshFollowersCount(true);
      }
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  const periodicSyncId =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          void refreshFollowersCount(false);
        }, 90_000)
      : null;

  newEntry.cleanup = () => {
    disposed = true;
    if (refreshTimer) clearTimeout(refreshTimer);
    if (periodicSyncId !== null && typeof window !== 'undefined') {
      window.clearInterval(periodicSyncId);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    unsubFollowing();
    unsubLatestFollower();
    unsubDirty();
  };

  return () => {
    const current = sharedFollowCountsListeners.get(uid);
    if (!current) return;
    current.listeners.delete(onUpdate);
    if (current.listeners.size === 0) {
      current.cleanup();
      sharedFollowCountsListeners.delete(uid);
    }
  };
}

export interface FollowListPageResult {
  users: FollowListUser[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  isPrivateRestricted: boolean;
  usedFallbackOrder?: boolean;
}

export async function getFollowListPageFromFirebase(params: {
  targetUid?: string;
  targetUsername: string;
  type: 'followers' | 'following';
  viewerUid?: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  useFallbackOrder?: boolean;
}): Promise<FollowListPageResult> {
  const {
    targetUid,
    targetUsername,
    type,
    viewerUid,
    pageSize = 30,
    cursor = null,
    useFallbackOrder = false,
  } = params;

  const cleanUsername = (targetUsername || '').trim();
  let resolvedUid = (targetUid || '').trim();
  if (!resolvedUid && cleanUsername) {
    resolvedUid = (await resolveRecipientUidByUsername(cleanUsername)) || '';
  }

  if (!resolvedUid || resolvedUid === 'guest_user') {
    return { users: [], lastDoc: null, hasMore: false, isPrivateRestricted: false };
  }

  try {
    // Enforce privacy: non-followers cannot view private user's followers/following lists
    const profileSnap = await getDoc(doc(db, 'users', resolvedUid)).catch(() => null);
    const profileData = profileSnap?.exists()
      ? (profileSnap.data() as Partial<UserProfile>)
      : null;
    const isOwner = Boolean(viewerUid && viewerUid === resolvedUid);
    let isApprovedFollower = false;
    if (profileData?.isPrivate && !isOwner && viewerUid && viewerUid !== 'guest_user') {
      const followerSnap = await getDoc(
        doc(db, 'users', resolvedUid, 'followers', viewerUid)
      ).catch(() => null);
      isApprovedFollower = Boolean(followerSnap?.exists());
    }
    if (profileData?.isPrivate && !isOwner && !isApprovedFollower) {
      return { users: [], lastDoc: null, hasMore: false, isPrivateRestricted: true };
    }

    const colRef = collection(db, 'users', resolvedUid, type);
    let activeFallbackOrder = useFallbackOrder;
    let snap;

    if (!activeFallbackOrder) {
      try {
        const q = cursor
          ? query(colRef, orderBy('followedAt', 'desc'), startAfter(cursor), limit(pageSize))
          : query(colRef, orderBy('followedAt', 'desc'), limit(pageSize));
        snap = await getDocs(q);
      } catch {
        activeFallbackOrder = true;
        const fallbackQ = cursor
          ? query(colRef, startAfter(cursor), limit(pageSize))
          : query(colRef, limit(pageSize));
        snap = await getDocs(fallbackQ);
      }
      // On first page, if ordered query is empty, double-check unordered in case docs lack followedAt
      if (!cursor && snap.empty) {
        const fallbackQ = query(colRef, limit(pageSize));
        const fallbackSnap = await getDocs(fallbackQ);
        if (!fallbackSnap.empty) {
          activeFallbackOrder = true;
          snap = fallbackSnap;
        }
      }
    } else {
      const fallbackQ = cursor
        ? query(colRef, startAfter(cursor), limit(pageSize))
        : query(colRef, limit(pageSize));
      snap = await getDocs(fallbackQ);
    }

    const rawEntries: FollowListUser[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const uname =
        type === 'following'
          ? ((data.username as string) || d.id || '').trim()
          : ((data.username as string) || '').trim();
      if (!uname) return;

      const entryUid =
        type === 'following'
          ? ((data.targetUid as string) || '').trim()
          : ((data.uid as string) || d.id || '').trim();

      rawEntries.push({
        uid: entryUid || undefined,
        username: uname,
        name: ((data.name as string) || '').trim() || uname,
        avatarUrl: ((data.avatarUrl as string) || '').trim(),
        followedAt: typeof data.followedAt === 'number' ? data.followedAt : 0,
      });
    });

    // Enrich each user with current profile metadata (photo, name, blueTick, privacy)
    const enrichedUsers = await Promise.all(
      rawEntries.map(async (entry) => {
        try {
          let profile: Partial<UserProfile> | null = entry.uid
            ? await getUserProfileFromFirebase(entry.uid)
            : null;
          if (!profile) {
            const byNameUid = await resolveRecipientUidByUsername(entry.username);
            if (byNameUid) {
              profile = await getUserProfileFromFirebase(byNameUid);
            }
          }
          if (!profile) {
            profile = await getUserProfileFromFirebase(entry.username);
          }

          if (profile) {
            if (
              profile.isAccountHidden ||
              profile.accountStatus === 'deactivated' ||
              profile.accountStatus === 'pending_deletion'
            ) {
              return null;
            }
            return {
              uid: profile.uid || entry.uid || entry.username,
              username: profile.username || entry.username,
              name: (profile.name || '').trim() || entry.name || entry.username,
              avatarUrl:
                profile.avatarUrl ||
                entry.avatarUrl ||
                `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
                  entry.username
                )}`,
              bio: profile.bio || '',
              isBlueTick: Boolean(profile.isBlueTick),
              isPrivate: Boolean(profile.isPrivate),
              followedAt: entry.followedAt,
            } as FollowListUser;
          }
        } catch {
          // ignore individual user enrichment failure
        }

        return {
          ...entry,
          avatarUrl:
            entry.avatarUrl ||
            `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(entry.username)}`,
        } as FollowListUser;
      })
    );

    const visibleUsers = enrichedUsers.filter((u): u is FollowListUser => Boolean(u));
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;

    return {
      users: visibleUsers,
      lastDoc,
      hasMore: snap.docs.length === pageSize,
      isPrivateRestricted: false,
      usedFallbackOrder: activeFallbackOrder,
    };
  } catch (err) {
    console.warn(`Failed to load ${type} list page from Firebase:`, err);
    return { users: [], lastDoc: null, hasMore: false, isPrivateRestricted: false };
  }
}

export async function resolveFullUserProfileForNavigation(
  user: FollowListUser
): Promise<UserProfile> {
  const cleanUsername = (user.username || '').trim();
  let resolvedUid = (user.uid || '').trim();
  if (!resolvedUid && cleanUsername) {
    resolvedUid = (await resolveRecipientUidByUsername(cleanUsername)) || '';
  }

  let dbProfile: UserProfile | null = null;
  if (resolvedUid) {
    dbProfile = await getUserProfileFromFirebase(resolvedUid);
  }
  if (!dbProfile && cleanUsername) {
    dbProfile = await getUserProfileFromFirebase(cleanUsername);
  }

  const countTarget = dbProfile?.uid || resolvedUid || cleanUsername;
  const counts = countTarget
    ? await getUserFollowCountsFromFirebase(countTarget)
    : { followers: 0, following: 0 };

  if (dbProfile) {
    return {
      ...dbProfile,
      uid: dbProfile.uid || resolvedUid || undefined,
      followers: counts.followers,
      following: counts.following,
    };
  }

  return {
    uid: resolvedUid || undefined,
    name: user.name || cleanUsername,
    username: cleanUsername,
    postsCount: 0,
    followers: counts.followers,
    following: counts.following,
    isBlueTick: Boolean(user.isBlueTick),
    isPremium: false,
    referralCode: '',
    successfulReferrals: 0,
    dailyFollows: 0,
    avatarUrl:
      user.avatarUrl ||
      `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(cleanUsername)}`,
    bio: user.bio || '',
    isPrivate: Boolean(user.isPrivate),
    followingList: [],
    isGuest: false,
  };
}

export interface UserInteractionsData {
  likedReelIds: Set<string>;
  savedReelIds: Set<string>;
  dislikedReelIds: Set<string>;
  followingUsernames: string[];
}

export async function getUserInteractionsFromFirebase(
  uid: string,
  reelIds: string[]
): Promise<UserInteractionsData> {
  const likedReelIds = new Set<string>();
  const savedReelIds = new Set<string>();
  const dislikedReelIds = new Set<string>();
  const followingUsernames: string[] = [];

  if (!uid || uid === 'guest_user') {
    return { likedReelIds, savedReelIds, dislikedReelIds, followingUsernames };
  }

  const uniqueReelIds = Array.from(new Set(reelIds.filter(Boolean)));
  const dedupeKey = `interactions:${uid}:${uniqueReelIds.length}`;

  return dedupeInFlight(dedupeKey, async () => {
    try {
      const cachedFollowing = latestFollowingByUid.get(uid);
      const [savedSnap, dislikedSnap, followingSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'saved'), limit(500))),
        getDocs(query(collection(db, 'users', uid, 'disliked'), limit(500))),
        cachedFollowing
          ? Promise.resolve(null)
          : getDocs(query(collection(db, 'users', uid, 'following'), limit(500))),
      ]);

      savedSnap.forEach((d) => {
        savedReelIds.add(d.id);
      });

      dislikedSnap.forEach((d) => {
        dislikedReelIds.add(d.id);
      });

      if (cachedFollowing) {
        followingUsernames.push(...cachedFollowing);
      } else if (followingSnap) {
        followingSnap.forEach((d) => {
          const data = d.data();
          followingUsernames.push((data?.username as string) || d.id);
        });
      }

      // Check reels/{reelId}/likes/{uid} only for uncached reelIds
      const missingLikeIds: string[] = [];
      for (const reelId of uniqueReelIds) {
        const hit = reelLikeStatusCache.get(`${uid}:${reelId}`);
        if (hit.hit) {
          if (hit.value) likedReelIds.add(reelId);
        } else {
          missingLikeIds.push(reelId);
        }
      }

      if (missingLikeIds.length > 0) {
        await Promise.all(
          missingLikeIds.map(async (reelId) => {
            try {
              const likeDoc = await getDoc(doc(db, 'reels', reelId, 'likes', uid));
              const exists = likeDoc.exists();
              reelLikeStatusCache.set(`${uid}:${reelId}`, exists);
              if (exists) {
                likedReelIds.add(reelId);
              }
            } catch {
              // ignore individual reel read failures
            }
          })
        );
      }
    } catch (err) {
      console.warn('Failed to fetch user interactions from Firebase:', err);
    }

    return { likedReelIds, savedReelIds, dislikedReelIds, followingUsernames };
  });
}

// ======================== COMMENTS SUBCOLLECTION ========================

function formatCommentTimeAgo(createdAt?: number, fallback?: string): string {
  if (!createdAt || typeof createdAt !== 'number') return fallback || 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - createdAt) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d`;
}

export async function saveReelCommentToFirebase(
  reel: ReelItem,
  comment: ReelComment,
  uid: string,
  updatedCommentsCount?: string
): Promise<{ comments?: string } | null> {
  if (!uid || uid === 'guest_user' || !reel.id || !comment.id) return null;

  const cleanText = comment.text.trim().slice(0, 1000);
  if (!cleanText) return null;

  const cleanUser = (comment.user || 'user').trim().slice(0, 60) || 'user';
  const cleanAvatar = (comment.avatar || '').slice(0, 500);
  const createdAt = typeof comment.createdAt === 'number' && comment.createdAt > 0 ? comment.createdAt : Date.now();

  try {
    const commentDocRef = doc(db, 'reels', reel.id, 'comments', comment.id);
    const reelRef = doc(db, 'reels', reel.id);

    const txResult = await runTransaction(db, async (tx) => {
      const [commentSnap, reelSnap] = await Promise.all([
        tx.get(commentDocRef),
        tx.get(reelRef),
      ]);

      if (commentSnap.exists()) {
        const existingComments = reelSnap.exists() ? reelSnap.data()?.comments : updatedCommentsCount;
        return {
          comments: typeof existingComments === 'string' ? existingComments : updatedCommentsCount,
        };
      }

      tx.set(commentDocRef, {
        id: comment.id,
        reelId: reel.id,
        uid,
        user: cleanUser,
        avatar: cleanAvatar,
        text: cleanText,
        timeAgo: comment.timeAgo || 'Just now',
        likes: 0,
        repliesCount: 0,
        createdAt,
      });

      let nextCommentsStr: string | undefined;
      if (reelSnap.exists()) {
        const rawComments = reelSnap.data()?.comments;
        if (typeof rawComments === 'string' && /^\d+$/.test(rawComments.trim())) {
          nextCommentsStr = String(parseInt(rawComments.trim(), 10) + 1);
        } else if (updatedCommentsCount !== undefined && /^\d+$/.test(updatedCommentsCount)) {
          nextCommentsStr = updatedCommentsCount;
        }
        if (nextCommentsStr !== undefined) {
          tx.update(reelRef, {
            comments: nextCommentsStr,
            updatedAt: createdAt,
          });
        }
      } else if (updatedCommentsCount !== undefined) {
        nextCommentsStr = updatedCommentsCount;
        tx.set(reelRef, {
          id: reel.id,
          title: reel.title || '',
          user: reel.user || '',
          videoUrl: reel.videoUrl || '',
          comments: nextCommentsStr,
          updatedAt: createdAt,
        });
      }

      return { comments: nextCommentsStr };
    });

    return txResult;
  } catch (err) {
    console.warn('Failed to save comment to Firebase:', err);
    throw err;
  }
}

async function hydrateCommentsLikes(
  reelId: string,
  comments: ReelComment[],
  viewerUid?: string
): Promise<ReelComment[]> {
  if (!viewerUid || viewerUid === 'guest_user' || comments.length === 0) {
    return comments;
  }

  const likedFlags = await Promise.all(
    comments.map(async (c) => {
      const cacheKey = `${viewerUid}:${reelId}:${c.id}`;
      const cached = commentLikeStatusCache.get(cacheKey);
      if (cached.hit) {
        return Boolean(cached.value);
      }
      return dedupeInFlight(`comment_like:${cacheKey}`, async () => {
        try {
          const likeSnap = await getDoc(
            doc(db, 'reels', reelId, 'comments', c.id, 'likes', viewerUid)
          );
          const exists = likeSnap.exists();
          commentLikeStatusCache.set(cacheKey, exists);
          return exists;
        } catch {
          return false;
        }
      });
    })
  );

  return comments.map((c, idx) => ({
    ...c,
    isLiked: likedFlags[idx],
  }));
}

function mapDocToReelComment(d: QueryDocumentSnapshot<DocumentData>, reelId: string): ReelComment {
  const data = d.data();
  const createdAt = typeof data.createdAt === 'number' ? data.createdAt : undefined;
  return {
    id: (data.id as string) || d.id,
    reelId: (data.reelId as string) || reelId,
    ...(typeof data.uid === 'string' && data.uid ? { uid: data.uid } : {}),
    user: (data.user as string) || 'user',
    avatar: (data.avatar as string) || '',
    text: (data.text as string) || '',
    timeAgo: formatCommentTimeAgo(createdAt, data.timeAgo as string | undefined),
    likes: typeof data.likes === 'number' ? Math.max(0, data.likes) : 0,
    repliesCount: typeof data.repliesCount === 'number' ? Math.max(0, data.repliesCount) : 0,
    ...(createdAt !== undefined ? { createdAt } : {}),
  };
}

export async function getReelCommentsPageFromFirebase(
  reelId: string,
  viewerUid?: string,
  pageSize = 20,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<{
  comments: ReelComment[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  if (!reelId) return { comments: [], lastDoc: null, hasMore: false };
  const dedupeKey = `comments_page:${reelId}:${viewerUid || 'anon'}:${pageSize}:${cursor?.id || 'first'}`;
  return dedupeInFlight(dedupeKey, async () => {
    try {
      const q = cursor
        ? query(
            collection(db, 'reels', reelId, 'comments'),
            orderBy('createdAt', 'desc'),
            startAfter(cursor),
            limit(pageSize)
          )
        : query(
            collection(db, 'reels', reelId, 'comments'),
            orderBy('createdAt', 'desc'),
            limit(pageSize)
          );
      const snap = await getDocs(q);
      const rawComments: ReelComment[] = snap.docs.map((d) => mapDocToReelComment(d, reelId));
      const hydrated = await hydrateCommentsLikes(reelId, rawComments, viewerUid);
      const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      return {
        comments: hydrated,
        lastDoc,
        hasMore: snap.docs.length === pageSize,
      };
    } catch (err) {
      console.warn('Failed to fetch paginated reel comments from Firebase:', err);
      return { comments: [], lastDoc: null, hasMore: false };
    }
  });
}

export async function getReelCommentsFromFirebase(
  reelId: string,
  viewerUid?: string
): Promise<ReelComment[]> {
  const { comments } = await getReelCommentsPageFromFirebase(reelId, viewerUid, 20, null);
  return comments;
}

export async function getAllReelsCommentsFromFirebase(
  reelIds: string[],
  viewerUid?: string
): Promise<Record<string, ReelComment[]>> {
  const result: Record<string, ReelComment[]> = {};
  if (!reelIds.length) return result;

  await Promise.all(
    reelIds.map(async (reelId) => {
      const fetched = await getReelCommentsFromFirebase(reelId, viewerUid);
      if (fetched.length > 0) {
        result[reelId] = fetched;
      }
    })
  );

  return result;
}

export function subscribeToReelComments(
  reelId: string,
  onUpdate: (comments: ReelComment[]) => void,
  viewerUid?: string
): () => void {
  if (!reelId) return () => {};
  const q = query(
    collection(db, 'reels', reelId, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(20)
  );

  return onSnapshot(
    q,
    async (snap) => {
      const rawComments: ReelComment[] = snap.docs.map((d) => mapDocToReelComment(d, reelId));
      const hydrated = await hydrateCommentsLikes(reelId, rawComments, viewerUid);
      onUpdate(hydrated);
    },
    (err) => {
      console.warn('Realtime comments listener warning:', err);
    }
  );
}

async function ensureParentCommentDoc(reel: ReelItem, comment: ReelComment): Promise<void> {
  const commentRef = doc(db, 'reels', reel.id, 'comments', comment.id);
  const snap = await getDoc(commentRef);
  if (snap.exists()) return;

  const fallbackCreatedAt =
    typeof comment.createdAt === 'number' && comment.createdAt > 0
      ? comment.createdAt
      : Date.now() - 86400000;

  await setDoc(commentRef, {
    id: comment.id,
    reelId: reel.id,
    uid: comment.uid || 'seed_creator',
    user: (comment.user || 'user').trim().slice(0, 60) || 'user',
    avatar: (comment.avatar || '').slice(0, 500),
    text: (comment.text || '').trim().slice(0, 1000) || 'Comment',
    timeAgo: (comment.timeAgo || '1h').slice(0, 50),
    likes: typeof comment.likes === 'number' ? Math.max(0, comment.likes) : 0,
    repliesCount: typeof comment.repliesCount === 'number' ? Math.max(0, comment.repliesCount) : 0,
    createdAt: fallbackCreatedAt,
  });
}

export async function toggleCommentLikeInFirebase(
  reel: ReelItem,
  comment: ReelComment,
  uid: string,
  nextIsLiked: boolean,
  _nextLikesCount: number
): Promise<{ isLiked: boolean; likes: number } | null> {
  if (!uid || uid === 'guest_user' || !reel.id || !comment.id) return null;

  try {
    await ensureParentCommentDoc(reel, comment);

    const likeRef = doc(db, 'reels', reel.id, 'comments', comment.id, 'likes', uid);
    const commentRef = doc(db, 'reels', reel.id, 'comments', comment.id);
    const now = Date.now();

    const result = await runTransaction(db, async (tx) => {
      const [likeSnap, commentSnap] = await Promise.all([
        tx.get(likeRef),
        tx.get(commentRef),
      ]);

      const currentlyLiked = likeSnap.exists();
      const baseLikes = commentSnap.exists()
        ? parseNumericCounter(commentSnap.data()?.likes, comment.likes || 0)
        : Math.max(0, comment.likes || 0);

      // Idempotent guard: prevent duplicate comment likes / double unlikes
      if (nextIsLiked === currentlyLiked) {
        return { isLiked: currentlyLiked, likes: baseLikes };
      }

      const authoritativeLikes = nextIsLiked
        ? baseLikes + 1
        : Math.max(0, baseLikes - 1);

      if (nextIsLiked) {
        tx.set(likeRef, {
          uid,
          commentId: comment.id,
          reelId: reel.id,
          createdAt: now,
        });
      } else {
        tx.delete(likeRef);
      }

      if (commentSnap.exists()) {
        tx.update(commentRef, {
          likes: authoritativeLikes,
        });
      }

      return { isLiked: nextIsLiked, likes: authoritativeLikes };
    });

    commentLikeStatusCache.set(`${uid}:${reel.id}:${comment.id}`, result.isLiked);
    return result;
  } catch (err) {
    console.warn('Failed to toggle comment like in Firebase:', err);
    throw err;
  }
}

export async function getCommentRepliesFromFirebase(
  reelId: string,
  commentId: string,
  viewerUid?: string
): Promise<ReelCommentReply[]> {
  if (!reelId || !commentId) return [];
  return dedupeInFlight(`replies:${reelId}:${commentId}:${viewerUid || 'anon'}`, async () => {
    try {
      const q = query(
        collection(db, 'reels', reelId, 'comments', commentId, 'replies'),
        orderBy('createdAt', 'asc'),
        limit(50)
      );
      const snap = await getDocs(q);
      const rawReplies: ReelCommentReply[] = snap.docs.map((d) => {
        const data = d.data();
        const createdAt = typeof data.createdAt === 'number' ? data.createdAt : undefined;
        return {
          id: (data.id as string) || d.id,
          commentId: (data.commentId as string) || commentId,
          reelId: (data.reelId as string) || reelId,
          ...(typeof data.uid === 'string' && data.uid ? { uid: data.uid } : {}),
          user: (data.user as string) || 'user',
          avatar: (data.avatar as string) || '',
          text: (data.text as string) || '',
          ...(typeof data.replyToUsername === 'string' && data.replyToUsername
            ? { replyToUsername: data.replyToUsername }
            : {}),
          timeAgo: formatCommentTimeAgo(createdAt, data.timeAgo as string | undefined),
          likes: typeof data.likes === 'number' ? Math.max(0, data.likes) : 0,
          ...(createdAt !== undefined ? { createdAt } : {}),
        };
      });

      if (!viewerUid || viewerUid === 'guest_user' || rawReplies.length === 0) {
        return rawReplies;
      }

      const likedFlags = await Promise.all(
        rawReplies.map(async (r) => {
          const cacheKey = `${viewerUid}:${reelId}:${commentId}:${r.id}`;
          const cached = replyLikeStatusCache.get(cacheKey);
          if (cached.hit) return Boolean(cached.value);
          try {
            const likeSnap = await getDoc(
              doc(db, 'reels', reelId, 'comments', commentId, 'replies', r.id, 'likes', viewerUid)
            );
            const exists = likeSnap.exists();
            replyLikeStatusCache.set(cacheKey, exists);
            return exists;
          } catch {
            return false;
          }
        })
      );

      return rawReplies.map((r, idx) => ({
        ...r,
        isLiked: likedFlags[idx],
      }));
    } catch (err) {
      console.warn('Failed to fetch comment replies from Firebase:', err);
      return [];
    }
  });
}

export async function saveCommentReplyToFirebase(
  reel: ReelItem,
  parentComment: ReelComment,
  reply: ReelCommentReply,
  uid: string,
  nextRepliesCount: number
): Promise<{ repliesCount: number } | null> {
  if (!uid || uid === 'guest_user' || !reel.id || !parentComment.id || !reply.id) return null;

  const cleanText = reply.text.trim().slice(0, 1000);
  if (!cleanText) return null;

  const cleanUser = (reply.user || 'user').trim().slice(0, 60) || 'user';
  const cleanAvatar = (reply.avatar || '').slice(0, 500);
  const createdAt = typeof reply.createdAt === 'number' && reply.createdAt > 0 ? reply.createdAt : Date.now();

  try {
    await ensureParentCommentDoc(reel, parentComment);

    const replyRef = doc(db, 'reels', reel.id, 'comments', parentComment.id, 'replies', reply.id);
    const parentRef = doc(db, 'reels', reel.id, 'comments', parentComment.id);

    const result = await runTransaction(db, async (tx) => {
      const [replySnap, parentSnap] = await Promise.all([
        tx.get(replyRef),
        tx.get(parentRef),
      ]);

      const baseCount = parentSnap.exists()
        ? parseNumericCounter(parentSnap.data()?.repliesCount, parentComment.repliesCount || 0)
        : Math.max(0, nextRepliesCount - 1);

      if (replySnap.exists()) {
        return { repliesCount: baseCount };
      }

      tx.set(replyRef, {
        id: reply.id,
        reelId: reel.id,
        commentId: parentComment.id,
        uid,
        user: cleanUser,
        avatar: cleanAvatar,
        text: cleanText,
        ...(reply.replyToUsername ? { replyToUsername: reply.replyToUsername.slice(0, 60) } : {}),
        timeAgo: reply.timeAgo || 'Just now',
        likes: 0,
        createdAt,
      });

      const authoritativeCount = baseCount + 1;
      if (parentSnap.exists()) {
        tx.update(parentRef, {
          repliesCount: authoritativeCount,
        });
      }

      return { repliesCount: authoritativeCount };
    });

    return result;
  } catch (err) {
    console.warn('Failed to save comment reply to Firebase:', err);
    throw err;
  }
}

export async function toggleReplyLikeInFirebase(
  reelId: string,
  commentId: string,
  reply: ReelCommentReply,
  uid: string,
  nextIsLiked: boolean,
  _nextLikesCount: number
): Promise<{ isLiked: boolean; likes: number } | null> {
  if (!uid || uid === 'guest_user' || !reelId || !commentId || !reply.id) return null;

  try {
    const likeRef = doc(
      db,
      'reels',
      reelId,
      'comments',
      commentId,
      'replies',
      reply.id,
      'likes',
      uid
    );
    const replyRef = doc(db, 'reels', reelId, 'comments', commentId, 'replies', reply.id);
    const now = Date.now();

    const result = await runTransaction(db, async (tx) => {
      const [likeSnap, replySnap] = await Promise.all([
        tx.get(likeRef),
        tx.get(replyRef),
      ]);

      const currentlyLiked = likeSnap.exists();
      const baseLikes = replySnap.exists()
        ? parseNumericCounter(replySnap.data()?.likes, reply.likes || 0)
        : Math.max(0, reply.likes || 0);

      // Idempotent guard: prevent duplicate reply likes / double unlikes
      if (nextIsLiked === currentlyLiked) {
        return { isLiked: currentlyLiked, likes: baseLikes };
      }

      const authoritativeLikes = nextIsLiked
        ? baseLikes + 1
        : Math.max(0, baseLikes - 1);

      if (nextIsLiked) {
        tx.set(likeRef, {
          uid,
          replyId: reply.id,
          commentId,
          reelId,
          createdAt: now,
        });
      } else {
        tx.delete(likeRef);
      }

      if (replySnap.exists()) {
        tx.update(replyRef, {
          likes: authoritativeLikes,
        });
      }

      return { isLiked: nextIsLiked, likes: authoritativeLikes };
    });

    replyLikeStatusCache.set(`${uid}:${reelId}:${commentId}:${reply.id}`, result.isLiked);
    return result;
  } catch (err) {
    console.warn('Failed to toggle reply like in Firebase:', err);
    throw err;
  }
}

export async function deleteReelCommentFromFirebase(
  reelId: string,
  commentId: string,
  updatedCommentsCount?: string
): Promise<{ deleted: boolean; comments?: string } | null> {
  if (!reelId || !commentId) return null;

  try {
    // 1. Delete subcollection docs (likes & replies + reply likes) while parent comment exists for rule checks
    const [commentLikesSnap, repliesSnap] = await Promise.all([
      getDocs(collection(db, 'reels', reelId, 'comments', commentId, 'likes')).catch(() => null),
      getDocs(collection(db, 'reels', reelId, 'comments', commentId, 'replies')).catch(() => null),
    ]);

    const cleanupTasks: Promise<unknown>[] = [];
    if (commentLikesSnap) {
      commentLikesSnap.docs.forEach((d) => {
        cleanupTasks.push(deleteDoc(d.ref).catch(() => {}));
      });
    }
    if (repliesSnap) {
      repliesSnap.docs.forEach((replyDoc) => {
        cleanupTasks.push(
          (async () => {
            try {
              const replyLikesSnap = await getDocs(
                collection(db, 'reels', reelId, 'comments', commentId, 'replies', replyDoc.id, 'likes')
              );
              await Promise.all(replyLikesSnap.docs.map((ld) => deleteDoc(ld.ref).catch(() => {})));
            } catch {
              // ignore
            }
            await deleteDoc(replyDoc.ref).catch(() => {});
          })()
        );
      });
    }
    await Promise.all(cleanupTasks);

    // 2. Atomically delete comment doc (if exists) and decrement reel comments counter
    const commentRef = doc(db, 'reels', reelId, 'comments', commentId);
    const reelRef = doc(db, 'reels', reelId);
    const now = Date.now();

    const result = await runTransaction(db, async (tx) => {
      const [commentSnap, reelSnap] = await Promise.all([
        tx.get(commentRef),
        tx.get(reelRef),
      ]);

      if (!commentSnap.exists()) {
        const existingComments = reelSnap.exists() ? reelSnap.data()?.comments : updatedCommentsCount;
        return {
          deleted: false,
          comments: typeof existingComments === 'string' ? existingComments : undefined,
        };
      }

      tx.delete(commentRef);

      let nextCommentsStr: string | undefined;
      if (reelSnap.exists()) {
        const rawComments = reelSnap.data()?.comments;
        if (typeof rawComments === 'string' && /^\d+$/.test(rawComments.trim())) {
          nextCommentsStr = String(Math.max(0, parseInt(rawComments.trim(), 10) - 1));
          tx.update(reelRef, {
            comments: nextCommentsStr,
            updatedAt: now,
          });
        } else if (updatedCommentsCount !== undefined && /^\d+$/.test(updatedCommentsCount)) {
          nextCommentsStr = updatedCommentsCount;
          tx.update(reelRef, {
            comments: nextCommentsStr,
            updatedAt: now,
          });
        }
      }

      return { deleted: true, comments: nextCommentsStr };
    });

    return result;
  } catch (err) {
    console.warn('Failed to delete comment from Firebase:', err);
    throw err;
  }
}

export async function deleteCommentReplyFromFirebase(
  reelId: string,
  commentId: string,
  replyId: string,
  nextRepliesCount: number
): Promise<{ deleted: boolean; repliesCount: number } | null> {
  if (!reelId || !commentId || !replyId) return null;

  try {
    const replyLikesSnap = await getDocs(
      collection(db, 'reels', reelId, 'comments', commentId, 'replies', replyId, 'likes')
    ).catch(() => null);
    if (replyLikesSnap) {
      await Promise.all(replyLikesSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    }

    const replyRef = doc(db, 'reels', reelId, 'comments', commentId, 'replies', replyId);
    const parentRef = doc(db, 'reels', reelId, 'comments', commentId);

    const result = await runTransaction(db, async (tx) => {
      const [replySnap, parentSnap] = await Promise.all([
        tx.get(replyRef),
        tx.get(parentRef),
      ]);

      const baseCount = parentSnap.exists()
        ? parseNumericCounter(parentSnap.data()?.repliesCount, nextRepliesCount + 1)
        : Math.max(0, nextRepliesCount);

      if (!replySnap.exists()) {
        return { deleted: false, repliesCount: baseCount };
      }

      tx.delete(replyRef);

      const authoritativeCount = Math.max(0, baseCount - 1);
      if (parentSnap.exists()) {
        tx.update(parentRef, {
          repliesCount: authoritativeCount,
        });
      }

      return { deleted: true, repliesCount: authoritativeCount };
    });

    return result;
  } catch (err) {
    console.warn('Failed to delete comment reply from Firebase:', err);
    throw err;
  }
}

// ======================== REAL FIREBASE SEARCH ========================

const SEARCH_RESULTS_LIMIT = 20;

function normalizeFirebaseReel(docId: string, raw: Partial<ReelItem>): ReelItem {
  return {
    id: raw.id || docId,
    ...(raw.uid ? { uid: raw.uid } : {}),
    title: raw.title || '',
    user: raw.user || 'creator',
    userAvatar:
      raw.userAvatar ||
      `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(raw.user || 'creator')}`,
    videoUrl: raw.videoUrl || '',
    posterUrl: raw.posterUrl || raw.cloudinary?.thumbnailUrl || '',
    views: raw.views || (typeof raw.viewsCount === 'number' ? String(raw.viewsCount) : '0'),
    viewsCount: typeof raw.viewsCount === 'number' ? raw.viewsCount : 0,
    likes: raw.likes || (typeof raw.likesCount === 'number' ? String(raw.likesCount) : '0'),
    likesCount: typeof raw.likesCount === 'number' ? raw.likesCount : 0,
    comments: raw.comments || '0',
    shares: raw.shares || '0',
    soundTitle: raw.soundTitle || 'Original Audio',
    category: raw.category || 'both',
    isLiked: false,
    isDisliked: false,
    isSaved: false,
    isFollowing: false,
    timestamp: raw.timestamp || 0,
    createdAt: raw.createdAt || '',
    cloudinary: raw.cloudinary,
    dislikesCount: raw.dislikesCount || 0,
    reportsCount: raw.reportsCount || 0,
    isAutoHidden: Boolean(raw.isAutoHidden),
    isAccountHidden: Boolean(raw.isAccountHidden),
    isArchived: Boolean(raw.isArchived),
    isDeleted: Boolean(raw.isDeleted),
    archivedAt: typeof raw.archivedAt === 'number' ? raw.archivedAt : null,
    deletedAt: typeof raw.deletedAt === 'number' ? raw.deletedAt : null,
    commentsList: raw.commentsList || [],
  };
}

function isReelVisible(reel: ReelItem): boolean {
  if (!reel.id || !reel.videoUrl) return false;
  if (reel.isAutoHidden || (reel.reportsCount && reel.reportsCount >= 7)) return false;
  if (reel.isAccountHidden) return false;
  if (reel.isArchived || reel.isDeleted) return false;
  return true;
}

export interface FirebaseSearchResults {
  reels: ReelItem[];
  users: UserProfile[];
  hashtags?: TrendingHashtagItem[];
}

export interface FirebaseSearchOptions {
  affinity?: UserAffinityProfile;
  followingSet?: Set<string>;
}

export interface DiscoveryPoolsSnapshot {
  reels: ReelItem[];
  users: UserProfile[];
  trendingHashtags: TrendingHashtagItem[];
}

async function loadCachedReelsSearchPool(): Promise<ReelItem[]> {
  const cached = searchPoolCache.get('reels_pool');
  if (cached.hit && Array.isArray(cached.value)) {
    return cached.value as ReelItem[];
  }
  return dedupeInFlight('search:reels_pool', async () => {
    let reelsSnap;
    try {
      reelsSnap = await getDocs(
        query(collection(db, 'reels'), orderBy('timestamp', 'desc'), limit(100))
      );
    } catch {
      reelsSnap = await getDocs(query(collection(db, 'reels'), limit(100)));
    }
    const list: ReelItem[] = [];
    reelsSnap.forEach((d) => {
      const reel = normalizeFirebaseReel(d.id, d.data() as Partial<ReelItem>);
      if (isReelVisible(reel)) list.push(reel);
    });
    list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    searchPoolCache.set('reels_pool', list, 45_000);
    return list;
  });
}

function mapDocToPublicUserProfile(docId: string, data: Partial<UserProfile> | undefined): UserProfile | null {
  if (!data) return null;
  if (data.isGuest || data.uid === 'guest_user') return null;
  if (
    data.isAccountHidden ||
    data.isAccountSuspended ||
    data.accountStatus === 'deactivated' ||
    data.accountStatus === 'pending_deletion'
  ) {
    return null;
  }
  const username = (data.username || '').trim();
  const name = (data.name || '').trim();
  if (!username) return null;

  return {
    uid: data.uid || docId,
    name: name || username,
    username,
    postsCount: typeof data.postsCount === 'number' ? data.postsCount : 0,
    followers: typeof data.followers === 'number' ? data.followers : 0,
    following: typeof data.following === 'number' ? data.following : 0,
    isBlueTick: Boolean(data.isBlueTick),
    isPremium: Boolean(data.isPremium),
    blueBadgeActivatedAt: data.blueBadgeActivatedAt ?? null,
    blueBadgeExpiresAt: data.blueBadgeExpiresAt ?? null,
    premiumActivatedAt: data.premiumActivatedAt ?? null,
    premiumBadgeExpiresAt: data.premiumBadgeExpiresAt ?? null,
    referralCode: '',
    successfulReferrals: 0,
    dailyFollows: 0,
    avatarUrl:
      data.avatarUrl ||
      `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(username)}`,
    bio: data.bio || '',
    isPrivate: Boolean(data.isPrivate || data.privacySettings?.requireFollowApproval),
    privacySettings: data.privacySettings,
    totalLikes: typeof data.totalLikes === 'number' ? data.totalLikes : 0,
    totalViews: typeof data.totalViews === 'number' ? data.totalViews : 0,
    followingList: [],
    isGuest: false,
  };
}

function buildPublicUsersListFromSnapshot(
  docs: Array<{ id: string; data: () => unknown }>
): UserProfile[] {
  const usersByKey = new Map<string, { docId: string; user: UserProfile }>();
  for (const d of docs) {
    const data = d.data() as Partial<UserProfile> | undefined;
    const mapped = mapDocToPublicUserProfile(d.id, data);
    if (!mapped) continue;
    const key = mapped.uid || d.id;
    const existing = usersByKey.get(key);
    // Prefer canonical users/{uid} document over legacy users/{username} mirror
    if (!existing || d.id === mapped.uid) {
      usersByKey.set(key, { docId: d.id, user: mapped });
    }
  }
  return Array.from(usersByKey.values()).map((entry) => entry.user);
}

/**
 * Real-time bounded subscription to visible public reels & posts for Explore & Search.
 * Automatically keeps searchPoolCache warm to avoid redundant reads.
 */
export function subscribeToDiscoveryReelsFromFirebase(
  onUpdate: (reels: ReelItem[]) => void,
  maxCount: number = 120
): () => void {
  const boundedLimit = Math.max(20, Math.min(200, maxCount));
  let unsubFallback: (() => void) | null = null;
  let active = true;

  const handleSnapshot = (docs: Array<{ id: string; data: () => unknown }>) => {
    if (!active) return;
    const list: ReelItem[] = [];
    for (const d of docs) {
      const reel = normalizeFirebaseReel(d.id, d.data() as Partial<ReelItem>);
      if (isReelVisible(reel)) list.push(reel);
    }
    list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    searchPoolCache.set('reels_pool', list, 45_000);
    onUpdate(list);
  };

  const primaryQuery = query(
    collection(db, 'reels'),
    orderBy('timestamp', 'desc'),
    limit(boundedLimit)
  );

  const unsubPrimary = onSnapshot(
    primaryQuery,
    (snap) => {
      handleSnapshot(snap.docs);
    },
    (err) => {
      console.warn('Discovery reels primary listener fallback:', err);
      if (!active || unsubFallback) return;
      unsubFallback = onSnapshot(
        query(collection(db, 'reels'), limit(boundedLimit)),
        (fallbackSnap) => handleSnapshot(fallbackSnap.docs),
        (fallbackErr) => {
          console.warn('Discovery reels fallback listener warning:', fallbackErr);
          if (active) onUpdate([]);
        }
      );
    }
  );

  return () => {
    active = false;
    unsubPrimary();
    if (unsubFallback) unsubFallback();
  };
}

/**
 * Real-time bounded subscription to public creator profiles for Search & Explore.
 * Strips private contact fields (email/phone) and keeps searchPoolCache warm.
 */
export function subscribeToDiscoveryUsersFromFirebase(
  onUpdate: (users: UserProfile[]) => void,
  maxCount: number = 120
): () => void {
  const boundedLimit = Math.max(20, Math.min(200, maxCount));
  const usersQuery = query(collection(db, 'users'), limit(boundedLimit));

  return onSnapshot(
    usersQuery,
    (snap) => {
      const list = buildPublicUsersListFromSnapshot(snap.docs);
      searchPoolCache.set('users_pool', list, 45_000);
      onUpdate(list);
    },
    (err) => {
      console.warn('Discovery users listener warning:', err);
      onUpdate([]);
    }
  );
}

/**
 * Targeted Firestore prefix search for usernames that might be beyond the bounded live pool.
 */
export async function searchUsersByPrefixInFirebase(
  rawTerm: string,
  maxCount: number = 15
): Promise<UserProfile[]> {
  const clean = (rawTerm || '').trim().replace(/^@+/, '');
  if (clean.length < 2) return [];

  const boundedLimit = Math.max(5, Math.min(25, maxCount));
  const variants = Array.from(
    new Set([clean, clean.toLowerCase(), clean.charAt(0).toUpperCase() + clean.slice(1)])
  );

  try {
    const snapshots = await Promise.all(
      variants.map((variant) =>
        getDocs(
          query(
            collection(db, 'users'),
            where('username', '>=', variant),
            where('username', '<=', `${variant}\uf8ff`),
            limit(boundedLimit)
          )
        ).catch(() => null)
      )
    );
    const docs: Array<{ id: string; data: () => unknown }> = [];
    for (const snap of snapshots) {
      if (!snap) continue;
      snap.forEach((d) => docs.push(d));
    }
    return buildPublicUsersListFromSnapshot(docs);
  } catch (err) {
    console.warn('Username prefix search warning:', err);
    return [];
  }
}

async function loadCachedUsersSearchPool(): Promise<UserProfile[]> {
  const cached = searchPoolCache.get('users_pool');
  if (cached.hit && Array.isArray(cached.value)) {
    return cached.value as UserProfile[];
  }
  return dedupeInFlight('search:users_pool', async () => {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(120)));
    const list = buildPublicUsersListFromSnapshot(usersSnap.docs);
    searchPoolCache.set('users_pool', list, 45_000);
    return list;
  });
}

export async function getDiscoveryPoolsFromCacheOrFirebase(): Promise<DiscoveryPoolsSnapshot> {
  try {
    const [reels, users] = await Promise.all([
      loadCachedReelsSearchPool(),
      loadCachedUsersSearchPool(),
    ]);
    return {
      reels,
      users,
      trendingHashtags: computeTrendingHashtags(reels, 12),
    };
  } catch (err) {
    console.warn('Discovery pool load error:', err);
    return { reels: [], users: [], trendingHashtags: [] };
  }
}

export async function searchReelsAndUsersInFirebase(
  searchTerm: string,
  options?: FirebaseSearchOptions
): Promise<FirebaseSearchResults> {
  const parsedQuery = normalizeSearchQuery(searchTerm);
  const term = parsedQuery.clean;

  try {
    // When search box is empty, return balanced popular + new creators & reels from cached pools
    if (!term) {
      const [reelsPool, usersPool] = await Promise.all([
        loadCachedReelsSearchPool(),
        loadCachedUsersSearchPool(),
      ]);
      const creatorFollowersMap = new Map<string, number>();
      for (const u of usersPool) {
        creatorFollowersMap.set(u.username.toLowerCase(), u.followers || 0);
      }
      const ranked = rankReelsForDiscovery(reelsPool, '', options?.affinity, {
        diversify: true,
        maxConsecutivePerCreator: 2,
        creatorFollowersMap,
      }).slice(0, SEARCH_RESULTS_LIMIT);
      const discoveredUsers = rankCreatorsForDiscovery(usersPool, reelsPool, {
        followingSet: options?.followingSet,
        maxCount: 8,
      });
      return {
        reels: ranked,
        users: discoveredUsers,
        hashtags: computeTrendingHashtags(reelsPool, 10),
      };
    }

    // Non-empty query: reuse cached/live-synced reels & users pools (45s TTL)
    // plus targeted username prefix search only when searching people/handles.
    const [reelsPool, usersPool, prefixUsers] = await Promise.all([
      loadCachedReelsSearchPool(),
      loadCachedUsersSearchPool(),
      parsedQuery.mode !== 'hashtag' && term.length >= 2
        ? searchUsersByPrefixInFirebase(term, 10)
        : Promise.resolve([] as UserProfile[]),
    ]);

    const mergedUsersMap = new Map<string, UserProfile>();
    for (const u of [...usersPool, ...prefixUsers]) {
      const key = u.uid || u.username.toLowerCase();
      if (!mergedUsersMap.has(key)) mergedUsersMap.set(key, u);
    }
    const mergedUsers = Array.from(mergedUsersMap.values());

    const creatorFollowersMap = new Map<string, number>();
    for (const u of mergedUsers) {
      creatorFollowersMap.set(u.username.toLowerCase(), u.followers || 0);
    }

    const rankedReels = rankReelsForDiscovery(reelsPool, searchTerm, options?.affinity, {
      diversify: true,
      maxConsecutivePerCreator: 2,
      creatorFollowersMap,
    });

    const rankedUsers =
      parsedQuery.mode === 'hashtag'
        ? []
        : rankUsersForSearch(mergedUsers, searchTerm, options?.followingSet);

    const allTrending = computeTrendingHashtags(reelsPool, 24);
    const matchingHashtags =
      parsedQuery.mode === 'creator'
        ? []
        : allTrending.filter((h) => h.tag.includes(term)).slice(0, 8);

    // Cap combined results smoothly while preserving top relevance
    let finalUsers = rankedUsers;
    let finalReels = rankedReels;
    const maxCombined = 28;
    if (finalUsers.length + finalReels.length > maxCombined) {
      const userCap =
        finalReels.length === 0 ? maxCombined : Math.min(finalUsers.length, 10);
      finalUsers = finalUsers.slice(0, userCap);
      finalReels = finalReels.slice(0, maxCombined - finalUsers.length);
    }

    return {
      reels: finalReels,
      users: finalUsers,
      hashtags: matchingHashtags,
    };
  } catch (err) {
    console.warn('Firebase search error:', err);
    return { reels: [], users: [], hashtags: [] };
  }
}

export async function getUserReelsFromFirebase(username: string): Promise<ReelItem[]> {
  if (!username) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'reels'), where('user', '==', username), limit(SEARCH_RESULTS_LIMIT))
    );
    const list: ReelItem[] = [];
    snap.forEach((d) => {
      const reel = normalizeFirebaseReel(d.id, d.data() as Partial<ReelItem>);
      if (isReelVisible(reel)) {
        list.push(reel);
      }
    });
    list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return list.slice(0, SEARCH_RESULTS_LIMIT);
  } catch (err) {
    console.warn('Failed to fetch user reels from Firebase:', err);
    return [];
  }
}

// ======================== REAL-TIME USER NOTIFICATIONS ========================

async function resolveRecipientUidByUsername(username: string): Promise<string | null> {
  const clean = username.trim();
  if (!clean) return null;

  const cached = usernameToUidCache.get(clean);
  if (cached.hit) {
    return cached.value ?? null;
  }

  return dedupeInFlight(`resolve_uid:${clean}`, async () => {
    try {
      // 1. Check usernames/{username} claim index first
      const claimSnap = await getDoc(doc(db, 'usernames', clean));
      if (claimSnap.exists()) {
        const uid = claimSnap.data()?.uid as string | undefined;
        if (uid && uid !== 'guest_user') {
          usernameToUidCache.set(clean, uid);
          return uid;
        }
      }

      // 2. Query users collection by username field
      const usersSnap = await getDocs(
        query(collection(db, 'users'), where('username', '==', clean), limit(3))
      );
      let resolvedUid: string | null = null;
      usersSnap.forEach((d) => {
        if (resolvedUid) return;
        const data = d.data() as Partial<UserProfile>;
        if (data?.isGuest || data?.uid === 'guest_user') return;
        resolvedUid = data?.uid || d.id;
      });
      if (resolvedUid) {
        usernameToUidCache.set(clean, resolvedUid);
        return resolvedUid;
      }

      // 3. Direct lookup users/{username} fallback
      const directSnap = await getDoc(doc(db, 'users', clean));
      if (directSnap.exists()) {
        const data = directSnap.data() as Partial<UserProfile>;
        if (!data?.isGuest && data?.uid !== 'guest_user') {
          const uid = data?.uid || directSnap.id;
          usernameToUidCache.set(clean, uid);
          return uid;
        }
      }
    } catch (err) {
      console.warn('Failed to resolve recipient uid for notification:', err);
    }

    usernameToUidCache.set(clean, null, 30_000);
    return null;
  });
}

// Bounded in-memory deduplication guard so rapid double-taps / unlike-relike never spam writes
const MAX_SENT_NOTIF_DEDUP = 400;
const sentNotificationDedupKeys = new Set<string>();

function rememberSentNotification(key: string): void {
  if (sentNotificationDedupKeys.has(key)) return;
  if (sentNotificationDedupKeys.size >= MAX_SENT_NOTIF_DEDUP) {
    const first = sentNotificationDedupKeys.values().next().value;
    if (first !== undefined) sentNotificationDedupKeys.delete(first);
  }
  sentNotificationDedupKeys.add(key);
}

function mapDocToNotificationItem(
  d: QueryDocumentSnapshot<DocumentData>,
  fallbackRecipientUid: string
): NotificationItem | null {
  const data = d.data() as Partial<NotificationItem> | undefined;
  if (!data || !data.type || !data.message) return null;
  const validType =
    data.type === 'like' ||
    data.type === 'comment' ||
    data.type === 'reply' ||
    data.type === 'follow' ||
    data.type === 'follow_request' ||
    data.type === 'mention' ||
    data.type === 'message' ||
    data.type === 'safety_warning'
      ? data.type
      : null;
  if (!validType) return null;
  return {
    id: data.id || d.id,
    type: validType,
    actorUid: data.actorUid || '',
    actorUsername: data.actorUsername || 'user',
    ...(data.actorName ? { actorName: data.actorName } : {}),
    ...(data.actorAvatar ? { actorAvatar: data.actorAvatar } : {}),
    recipientUid: data.recipientUid || fallbackRecipientUid,
    ...(data.reelId ? { reelId: data.reelId } : {}),
    ...(data.reelTitle ? { reelTitle: data.reelTitle } : {}),
    ...(data.commentId ? { commentId: data.commentId } : {}),
    ...(data.replyId ? { replyId: data.replyId } : {}),
    ...(data.commentText ? { commentText: data.commentText } : {}),
    ...(data.targetType ? { targetType: data.targetType } : {}),
    message: data.message,
    read: Boolean(data.read),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
  };
}

export async function createUserNotificationInFirebase(params: {
  type: NotificationType;
  actor: UserProfile;
  targetUsername: string;
  reel?: ReelItem;
  commentId?: string;
  replyId?: string;
  commentText?: string;
  targetType?: NotificationItem['targetType'];
  targetUid?: string;
  mentionSource?: 'reel' | 'post' | 'comment' | 'reply';
  sourceId?: string;
}): Promise<void> {
  const {
    type,
    actor,
    targetUsername,
    targetUid: providedTargetUid,
    reel,
    commentId,
    replyId,
    commentText,
    targetType,
    mentionSource,
    sourceId,
  } = params;
  const actorUid = actor.uid;
  const cleanTarget = (targetUsername || '').trim().replace(/^@+/, '');

  if (!actorUid || actor.isGuest || actorUid === 'guest_user' || (!cleanTarget && !providedTargetUid)) {
    return;
  }

  // Never notify yourself
  if (
    (providedTargetUid && providedTargetUid === actorUid) ||
    (cleanTarget && cleanTarget.toLowerCase() === (actor.username || '').trim().toLowerCase())
  ) {
    return;
  }

  const recipientUid =
    providedTargetUid && providedTargetUid !== 'guest_user'
      ? providedTargetUid.trim()
      : await resolveRecipientUidByUsername(cleanTarget);
  if (!recipientUid || recipientUid === 'guest_user' || recipientUid === actorUid) {
    return;
  }

  // Check recipient's cached notification settings before writing (0 extra reads when cached)
  try {
    const recipientProfile = await getUserProfileFromFirebase(recipientUid);
    if (
      recipientProfile?.notificationSettings &&
      !isNotificationCategoryEnabled(recipientProfile.notificationSettings, type)
    ) {
      return;
    }
  } catch {
    // Proceed if recipient preference lookup fails
  }

  const notificationId = buildDeterministicNotificationId({
    type,
    actorUid,
    reelId: reel?.id,
    commentId,
    replyId,
    sourceId,
  });

  const dedupKey = `${recipientUid}:${notificationId}`;
  if (sentNotificationDedupKeys.has(dedupKey)) {
    return;
  }
  rememberSentNotification(dedupKey);

  const actorUsername = (actor.username || actor.name || 'user').trim().slice(0, 60) || 'user';
  const actorName = (actor.name || actorUsername).trim().slice(0, 80);
  const actorAvatar = (actor.avatarUrl || '').slice(0, 500);
  const actorHandle = `@${actorUsername}`;

  const cleanReelTitle = (reel?.title || '').trim().slice(0, 200);
  const cleanComment = (commentText || '').trim().slice(0, 200);
  const cleanCommentId = (commentId || '').trim().slice(0, 128);
  const cleanReplyId = (replyId || '').trim().slice(0, 128);

  const resolvedTargetType: NotificationItem['targetType'] =
    targetType ||
    (type === 'follow'
      ? 'profile'
      : type === 'follow_request'
      ? 'follow_request'
      : type === 'message'
      ? 'message'
      : type === 'reply'
      ? 'reply'
      : type === 'comment'
      ? 'comment'
      : type === 'mention'
      ? mentionSource === 'reply'
        ? 'reply'
        : mentionSource === 'comment'
        ? 'comment'
        : mentionSource === 'post'
        ? 'post'
        : 'reel'
      : 'reel');

  let message = '';
  if (type === 'like') {
    message = `${actorHandle} ने आपकी रील को लाइक किया`;
  } else if (type === 'comment') {
    message = cleanComment
      ? `${actorHandle} ने आपकी रील पर कमेंट किया: "${cleanComment}"`
      : `${actorHandle} ने आपकी रील पर कमेंट किया`;
  } else if (type === 'reply') {
    message = cleanComment
      ? `${actorHandle} ने आपके कमेंट का जवाब दिया: "${cleanComment}"`
      : `${actorHandle} ने आपके कमेंट का जवाब दिया`;
  } else if (type === 'mention') {
    const placeLabel =
      mentionSource === 'reply'
        ? 'एक जवाब'
        : mentionSource === 'comment'
        ? 'एक कमेंट'
        : mentionSource === 'post'
        ? 'अपनी पोस्ट'
        : 'अपनी रील';
    message = cleanComment
      ? `${actorHandle} ने ${placeLabel} में आपको मेंशन किया: "${cleanComment}"`
      : `${actorHandle} ने ${placeLabel} में आपको मेंशन किया`;
  } else if (type === 'follow_request') {
    message = `${actorHandle} ने आपको फ़ॉलो रिक्वेस्ट भेजी है`;
  } else if (type === 'message') {
    const preview = cleanComment.slice(0, 120);
    message = preview
      ? `${actorHandle} ने आपको मैसेज भेजा: "${preview}"`
      : `${actorHandle} ने आपको नया मैसेज भेजा`;
  } else {
    message = `${actorHandle} ने आपको फ़ॉलो किया`;
  }

  const createdAt = Date.now();

  const payload: NotificationItem = {
    id: notificationId,
    type,
    actorUid,
    actorUsername,
    ...(actorName ? { actorName } : {}),
    ...(actorAvatar ? { actorAvatar } : {}),
    recipientUid,
    ...(reel?.id ? { reelId: reel.id.slice(0, 128) } : {}),
    ...(cleanReelTitle ? { reelTitle: cleanReelTitle } : {}),
    ...(cleanCommentId ? { commentId: cleanCommentId } : {}),
    ...(cleanReplyId ? { replyId: cleanReplyId } : {}),
    ...(cleanComment ? { commentText: cleanComment } : {}),
    targetType: resolvedTargetType,
    message: message.slice(0, 500),
    read: false,
    createdAt,
  };

  try {
    await setDoc(doc(db, 'users', recipientUid, 'notifications', notificationId), payload);
  } catch (err) {
    // Deterministic doc already exists (e.g. re-like / re-follow) — silently prevent duplicate
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'permission-denied' || code === 'already-exists') {
      return;
    }
    sentNotificationDedupKeys.delete(dedupKey);
    console.warn('Failed to create notification in Firebase:', err);
  }
}

export async function notifyMentionedUsersInFirebase(params: {
  text: string;
  actor: UserProfile;
  reel?: ReelItem;
  commentId?: string;
  replyId?: string;
  mentionSource: 'reel' | 'post' | 'comment' | 'reply';
  sourceId: string;
  excludeUsernames?: string[];
}): Promise<void> {
  const { text, actor, reel, commentId, replyId, mentionSource, sourceId, excludeUsernames = [] } =
    params;
  if (!actor?.uid || actor.isGuest || actor.uid === 'guest_user') return;
  const mentioned = extractMentionedUsernames(
    text,
    [actor.username || '', ...excludeUsernames],
    5
  );
  if (mentioned.length === 0) return;

  await Promise.all(
    mentioned.map((username) =>
      createUserNotificationInFirebase({
        type: 'mention',
        actor,
        targetUsername: username,
        reel,
        commentId,
        replyId,
        commentText: mentionSource === 'comment' || mentionSource === 'reply' ? text : undefined,
        mentionSource,
        sourceId,
      }).catch(() => {})
    )
  );
}

export interface NotificationsSubscriptionMeta {
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  added: NotificationItem[];
  isInitial: boolean;
}

export function subscribeToUserNotifications(
  uid: string,
  onUpdate: (notifications: NotificationItem[], meta?: NotificationsSubscriptionMeta) => void,
  pageSize = 25
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([], { lastDoc: null, hasMore: false, added: [], isInitial: true });
    return () => {};
  }

  const safePageSize = Math.max(10, Math.min(50, Math.floor(pageSize)));
  const q = query(
    collection(db, 'users', uid, 'notifications'),
    orderBy('createdAt', 'desc'),
    limit(safePageSize)
  );

  let seenInitialSnapshot = false;
  const seenIds = new Set<string>();

  return onSnapshot(
    q,
    (snap) => {
      const items: NotificationItem[] = [];
      const added: NotificationItem[] = [];
      snap.forEach((d) => {
        const mapped = mapDocToNotificationItem(d, uid);
        if (!mapped) return;
        items.push(mapped);
        if (seenInitialSnapshot && !seenIds.has(mapped.id)) {
          added.push(mapped);
        }
        seenIds.add(mapped.id);
      });
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      const isInitial = !seenInitialSnapshot;
      seenInitialSnapshot = true;

      onUpdate(items, {
        lastDoc,
        hasMore: snap.docs.length >= safePageSize,
        added,
        isInitial,
      });
    },
    (err) => {
      console.warn('Realtime notifications listener warning:', err);
    }
  );
}

/**
 * Single-field real-time listener for all unread notifications (bounded at 100)
 * so the unread badge and Mark-All-Read stay accurate even across > 25 items in history.
 */
export function subscribeToUnreadNotifications(
  uid: string,
  onUpdate: (unreadItems: NotificationItem[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'users', uid, 'notifications'),
    where('read', '==', false),
    limit(100)
  );

  return onSnapshot(
    q,
    (snap) => {
      const unread: NotificationItem[] = [];
      snap.forEach((d) => {
        const mapped = mapDocToNotificationItem(d, uid);
        if (mapped && !mapped.read) unread.push(mapped);
      });
      onUpdate(unread);
    },
    (err) => {
      console.warn('Realtime unread notifications listener warning:', err);
    }
  );
}

export async function getOlderNotificationsPageFromFirebase(
  uid: string,
  cursor: QueryDocumentSnapshot<DocumentData> | null,
  pageSize = 25
): Promise<{
  items: NotificationItem[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  if (!uid || uid === 'guest_user' || !cursor) {
    return { items: [], lastDoc: null, hasMore: false };
  }

  const safePageSize = Math.max(10, Math.min(50, Math.floor(pageSize)));
  return dedupeInFlight(`older_notifs:${uid}:${cursor.id}:${safePageSize}`, async () => {
    try {
      const q = query(
        collection(db, 'users', uid, 'notifications'),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(safePageSize)
      );
      const snap = await getDocs(q);
      const items: NotificationItem[] = [];
      snap.forEach((d) => {
        const mapped = mapDocToNotificationItem(d, uid);
        if (mapped) items.push(mapped);
      });
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      return {
        items,
        lastDoc,
        hasMore: snap.docs.length >= safePageSize,
      };
    } catch (err) {
      console.warn('Failed to fetch older notifications from Firebase:', err);
      return { items: [], lastDoc: null, hasMore: false };
    }
  });
}

export async function markNotificationReadInFirebase(
  uid: string,
  notificationId: string
): Promise<void> {
  if (!uid || uid === 'guest_user' || !notificationId) return;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { read: true });
  } catch (err) {
    console.warn('Failed to mark notification as read in Firebase:', err);
  }
}

export async function markAllNotificationsReadInFirebase(
  uid: string,
  notificationIds: string[]
): Promise<void> {
  if (!uid || uid === 'guest_user' || notificationIds.length === 0) return;

  const uniqueIds = Array.from(new Set(notificationIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  try {
    // Chunk safely below Firestore's 500 writes/batch limit
    const CHUNK_SIZE = 400;
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.update(doc(db, 'users', uid, 'notifications', id), { read: true });
      });
      await batch.commit();
    }
  } catch (err) {
    console.warn('Failed to mark notifications as read in Firebase:', err);
  }
}

export async function saveUserNotificationSettingsInFirebase(
  profile: UserProfile,
  settings: NotificationSettings
): Promise<NotificationSettings> {
  const normalized = normalizeNotificationSettings(settings);
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    return normalized;
  }
  if (areNotificationSettingsEqual(profile.notificationSettings, normalized)) {
    return normalized;
  }

  const now = Date.now();
  const payload: Record<string, unknown> = {
    notificationSettings: normalized,
    updatedAt: now,
  };
  if (profile.username) {
    payload.username = profile.username;
  }

  try {
    await setDoc(doc(db, 'users', uid), payload, { merge: true });
    if (profile.username && profile.username !== uid) {
      await setDoc(doc(db, 'users', profile.username), payload, { merge: true }).catch(() => {});
    }
    invalidateUserProfileCache(uid);
    if (profile.username) invalidateUserProfileCache(profile.username);
  } catch (err) {
    console.warn('Failed to save notification settings in Firebase:', err);
  }
  return normalized;
}

// ======================== ACCOUNT DEACTIVATION & SCHEDULED DELETION ========================

async function setUserAccountContentVisibility(
  uid: string,
  username: string,
  hidden: boolean
): Promise<void> {
  const now = Date.now();
  const tasks: Promise<unknown>[] = [];

  if (username) {
    tasks.push(
      (async () => {
        try {
          const reelsSnap = await getDocs(
            query(collection(db, 'reels'), where('user', '==', username), limit(200))
          );
          if (!reelsSnap.empty) {
            const batch = writeBatch(db);
            reelsSnap.forEach((d) => {
              batch.set(d.ref, { isAccountHidden: hidden, updatedAt: now }, { merge: true });
            });
            await batch.commit();
          }
        } catch (err) {
          console.warn('Failed to update reels account visibility:', err);
        }
      })()
    );

    tasks.push(
      (async () => {
        try {
          const postsSnap = await getDocs(
            query(collection(db, 'posts'), where('user', '==', username), limit(200))
          );
          if (!postsSnap.empty) {
            const batch = writeBatch(db);
            postsSnap.forEach((d) => {
              batch.set(d.ref, { isAccountHidden: hidden, updatedAt: now }, { merge: true });
            });
            await batch.commit();
          }
        } catch (err) {
          console.warn('Failed to update posts account visibility:', err);
        }
      })()
    );
  }

  if (uid && uid !== 'guest_user') {
    tasks.push(
      (async () => {
        try {
          const storyRef = doc(db, 'stories', uid);
          const storySnap = await getDoc(storyRef);
          if (storySnap.exists()) {
            await setDoc(storyRef, { isAccountHidden: hidden, updatedAt: now }, { merge: true });
          }
        } catch (err) {
          console.warn('Failed to update story account visibility:', err);
        }
      })()
    );
  }

  await Promise.all(tasks);
}

async function persistAccountLifecycleFields(
  profile: UserProfile,
  fields: Partial<UserProfile>
): Promise<UserProfile> {
  const uid = profile.uid;
  const updated: UserProfile = {
    ...profile,
    ...fields,
  };

  if (!uid || profile.isGuest || uid === 'guest_user') {
    return updated;
  }

  const now = Date.now();
  const safeUsername = (profile.username || '').trim() || uid;
  const safeLifecyclePayload = {
    uid,
    username: safeUsername,
    ...stripUndefinedFields(fields as Record<string, unknown>),
    updatedAt: now,
  };
  await setDoc(doc(db, 'users', uid), safeLifecyclePayload, { merge: true });

  if (profile.username && profile.username !== uid) {
    await setDoc(doc(db, 'users', profile.username), safeLifecyclePayload, { merge: true });
  }

  return updated;
}

export async function deactivateUserAccountInFirebase(
  profile: UserProfile
): Promise<UserProfile> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    throw new Error('लॉगिन आवश्यक है।');
  }

  const now = Date.now();
  const updated = await persistAccountLifecycleFields(profile, {
    accountStatus: 'deactivated',
    deactivatedAt: now,
    isAccountHidden: true,
  });

  await setUserAccountContentVisibility(uid, profile.username, true);
  return updated;
}

export async function reactivateUserAccountInFirebase(
  profile: UserProfile
): Promise<UserProfile> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    return profile;
  }

  const updated = await persistAccountLifecycleFields(profile, {
    accountStatus: 'active',
    deactivatedAt: null,
    isAccountHidden: false,
  });

  await setUserAccountContentVisibility(uid, profile.username, false);
  return updated;
}

export async function scheduleAccountDeletionInFirebase(
  profile: UserProfile,
  days: 7 | 30
): Promise<UserProfile> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    throw new Error('लॉगिन आवश्यक है।');
  }

  const now = Date.now();
  const deletionScheduledAt = now + days * 24 * 60 * 60 * 1000;

  const updated = await persistAccountLifecycleFields(profile, {
    accountStatus: 'pending_deletion',
    deletionScheduledAt,
    deletionDays: days,
    deactivatedAt: null,
    isAccountHidden: true,
  });

  await setUserAccountContentVisibility(uid, profile.username, true);
  return updated;
}

export async function cancelAccountDeletionInFirebase(
  profile: UserProfile
): Promise<UserProfile> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    return profile;
  }

  const updated = await persistAccountLifecycleFields(profile, {
    accountStatus: 'active',
    deletionScheduledAt: null,
    deletionDays: null,
    deactivatedAt: null,
    isAccountHidden: false,
  });

  await setUserAccountContentVisibility(uid, profile.username, false);
  return updated;
}

async function deleteCollectionDocs(pathSegments: [string, ...string[]]): Promise<void> {
  try {
    const colRef = collection(db, ...pathSegments);
    const snap = await getDocs(colRef);
    if (snap.empty) return;
    await Promise.all(
      snap.docs.map((d) =>
        deleteDoc(d.ref).catch((err) => {
          console.warn('Subcollection doc delete skipped:', d.ref.path, err);
        })
      )
    );
  } catch (err) {
    console.warn('Collection delete warning:', pathSegments.join('/'), err);
  }
}

export async function permanentlyDeleteUserAccountInFirebase(
  profile: UserProfile
): Promise<void> {
  const uid = profile.uid;
  const username = (profile.username || '').trim();
  if (!uid || profile.isGuest || uid === 'guest_user') return;

  // 1. Delete user subcollections
  await Promise.all([
    deleteCollectionDocs(['users', uid, 'saved']),
    deleteCollectionDocs(['users', uid, 'disliked']),
    deleteCollectionDocs(['users', uid, 'following']),
    deleteCollectionDocs(['users', uid, 'followers']),
    deleteCollectionDocs(['users', uid, 'notifications']),
    deleteCollectionDocs(['users', uid, 'seenStories']),
    deleteCollectionDocs(['users', uid, 'blocked']),
  ]);

  // 2. Delete user's reels (and their comments & likes subcollections)
  if (username) {
    try {
      const reelsSnap = await getDocs(
        query(collection(db, 'reels'), where('user', '==', username), limit(200))
      );
      await Promise.all(
        reelsSnap.docs.map(async (reelDoc) => {
          await deleteCollectionDocs(['reels', reelDoc.id, 'likes']);
          await deleteCollectionDocs(['reels', reelDoc.id, 'comments']);
          await deleteDoc(reelDoc.ref).catch((err) => {
            console.warn('Reel delete skipped:', reelDoc.id, err);
          });
        })
      );
    } catch (err) {
      console.warn('Failed to delete user reels during permanent deletion:', err);
    }

    // 3. Delete user's posts
    try {
      const postsSnap = await getDocs(
        query(collection(db, 'posts'), where('user', '==', username), limit(200))
      );
      await Promise.all(
        postsSnap.docs.map((postDoc) =>
          deleteDoc(postDoc.ref).catch((err) => {
            console.warn('Post delete skipped:', postDoc.id, err);
          })
        )
      );
    } catch (err) {
      console.warn('Failed to delete user posts during permanent deletion:', err);
    }
  }

  // 4. Delete user's story doc
  try {
    await deleteDoc(doc(db, 'stories', uid));
  } catch {
    // ignore if no story exists
  }

  // 5. Delete username reservation
  if (username) {
    try {
      const claimRef = doc(db, 'usernames', username);
      const claimSnap = await getDoc(claimRef);
      if (claimSnap.exists() && claimSnap.data()?.uid === uid) {
        await deleteDoc(claimRef);
      }
    } catch (err) {
      console.warn('Failed to delete username claim:', err);
    }
  }

  // 6. Delete user mirror & primary docs
  if (username && username !== uid) {
    try {
      const mirrorRef = doc(db, 'users', username);
      const mirrorSnap = await getDoc(mirrorRef);
      if (mirrorSnap.exists() && (!mirrorSnap.data()?.uid || mirrorSnap.data()?.uid === uid)) {
        await deleteDoc(mirrorRef);
      }
    } catch (err) {
      console.warn('Failed to delete user mirror doc:', err);
    }
  }

  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    console.warn('Failed to delete primary user doc:', err);
  }
}

// ======================== USER BLOCK / UNBLOCK SYSTEM ========================

export function toSafeBlockDocKey(username: string): string {
  const cleaned = username.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return (cleaned || 'user').slice(0, 60);
}

async function removeFollowingReferenceForUser(
  ownerUid: string,
  ownerUsername: string | undefined,
  usernameToRemove: string
): Promise<void> {
  if (!ownerUid || ownerUid === 'guest_user' || !usernameToRemove) return;
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'following', usernameToRemove));
  } catch (err) {
    console.warn('Following doc cleanup warning:', err);
  }

  const removeFromProfileDoc = async (docId: string) => {
    try {
      const ref = doc(db, 'users', docId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Partial<UserProfile>;
      if (!data.username) return;
      const list = Array.isArray(data.followingList) ? data.followingList : [];
      if (!list.includes(usernameToRemove)) return;
      const nextList = list.filter((u) => u !== usernameToRemove);
      await setDoc(
        ref,
        {
          username: data.username,
          followingList: nextList,
          following: nextList.length,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('FollowingList profile cleanup warning:', docId, err);
    }
  };

  await removeFromProfileDoc(ownerUid);
  if (ownerUsername && ownerUsername !== ownerUid) {
    await removeFromProfileDoc(ownerUsername);
  }
}

export async function blockUserInFirebase(
  blocker: UserProfile,
  target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }
): Promise<BlockedUserEntry> {
  const blockerUid = blocker.uid;
  const blockerUsername = (blocker.username || '').trim();
  const targetUsername = (target.username || '').trim();

  if (!blockerUid || blocker.isGuest || blockerUid === 'guest_user') {
    throw new Error('लॉगिन करें');
  }
  if (!targetUsername || targetUsername === blockerUsername) {
    throw new Error('अमान्य यूज़र');
  }

  const safeTargetKey = toSafeBlockDocKey(targetUsername);
  const blockId = `${blockerUid}__${safeTargetKey}`;
  const now = Date.now();

  let resolvedBlockedUid = (target.uid || '').trim();
  if (!resolvedBlockedUid) {
    resolvedBlockedUid = (await resolveRecipientUidByUsername(targetUsername)) || '';
  }

  let resolvedName = (target.name || '').trim();
  let resolvedAvatar = (target.avatarUrl || '').trim();
  if (!resolvedName || !resolvedAvatar) {
    try {
      const lookupId = resolvedBlockedUid || targetUsername;
      const snap = await getDoc(doc(db, 'users', lookupId));
      if (snap.exists()) {
        const data = snap.data() as Partial<UserProfile>;
        if (!resolvedName && data.name) resolvedName = data.name;
        if (!resolvedAvatar && data.avatarUrl) resolvedAvatar = data.avatarUrl;
      }
    } catch {
      // ignore optional enrichment failure
    }
  }

  const blockedEntry: BlockedUserEntry = {
    blockId,
    blockerUid,
    blockerUsername: (blockerUsername || 'user').slice(0, 60),
    blockedUid: resolvedBlockedUid.slice(0, 128),
    blockedUsername: targetUsername.slice(0, 60),
    blockedName: (resolvedName || targetUsername).slice(0, 80),
    blockedAvatar: resolvedAvatar.slice(0, 500),
    blockedAt: now,
  };

  // 1. Save in user's own blocked list and mutual /blocks index (username-keyed + UID-keyed mirror)
  const blockWriteTasks: Promise<unknown>[] = [
    setDoc(doc(db, 'users', blockerUid, 'blocked', safeTargetKey), blockedEntry),
    setDoc(doc(db, 'blocks', blockId), {
      blockId,
      blockerUid,
      blockerUsername: blockedEntry.blockerUsername,
      blockedUid: blockedEntry.blockedUid || '',
      blockedUsername: blockedEntry.blockedUsername,
      createdAt: now,
    }),
  ];
  if (
    resolvedBlockedUid &&
    resolvedBlockedUid !== 'guest_user' &&
    resolvedBlockedUid !== blockerUid &&
    resolvedBlockedUid !== safeTargetKey
  ) {
    const uidBlockId = `${blockerUid}__${resolvedBlockedUid}`;
    blockWriteTasks.push(
      setDoc(doc(db, 'blocks', uidBlockId), {
        blockId: uidBlockId,
        blockerUid,
        blockerUsername: blockedEntry.blockerUsername,
        blockedUid: resolvedBlockedUid.slice(0, 128),
        blockedUsername: blockedEntry.blockedUsername,
        createdAt: now,
      })
    );
  }
  await Promise.all(blockWriteTasks);

  // 2. Mutual unfollow immediately (both following & followers subcollections) + clear pending follow requests
  await removeFollowingReferenceForUser(blockerUid, blockerUsername, targetUsername);
  if (resolvedBlockedUid && resolvedBlockedUid !== 'guest_user' && blockerUsername) {
    await removeFollowingReferenceForUser(resolvedBlockedUid, targetUsername, blockerUsername);
  }
  const cleanupTasks: Promise<unknown>[] = [
    deleteDoc(doc(db, 'users', blockerUid, 'sentFollowRequests', safeTargetKey)).catch(() => {}),
  ];
  if (resolvedBlockedUid && resolvedBlockedUid !== 'guest_user') {
    const safeBlockerKey = toSafeBlockDocKey(blockerUsername || blockerUid);
    cleanupTasks.push(
      deleteDoc(doc(db, 'users', resolvedBlockedUid, 'followers', blockerUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', blockerUid, 'followers', resolvedBlockedUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', blockerUid, 'followRequests', resolvedBlockedUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', resolvedBlockedUid, 'followRequests', blockerUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', resolvedBlockedUid, 'sentFollowRequests', safeBlockerKey)).catch(() => {}),
      deleteDoc(doc(db, 'users', resolvedBlockedUid, 'sentFollowRequests', blockerUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', blockerUid, 'sentFollowRequests', resolvedBlockedUid)).catch(() => {})
    );
  }
  await Promise.all(cleanupTasks);

  emitFollowCountsDirty(blockerUid);
  if (resolvedBlockedUid && resolvedBlockedUid !== 'guest_user') {
    emitFollowCountsDirty(resolvedBlockedUid);
  }
  return blockedEntry;
}

export async function unblockUserInFirebase(
  blocker: UserProfile,
  targetUsername: string
): Promise<void> {
  const blockerUid = blocker.uid;
  const cleanTarget = targetUsername.trim();
  if (!blockerUid || blocker.isGuest || blockerUid === 'guest_user' || !cleanTarget) {
    return;
  }

  const safeTargetKey = toSafeBlockDocKey(cleanTarget);
  const blockId = `${blockerUid}__${safeTargetKey}`;
  const resolvedBlockedUid = (await resolveRecipientUidByUsername(cleanTarget)) || '';

  const deleteTasks: Promise<unknown>[] = [
    deleteDoc(doc(db, 'users', blockerUid, 'blocked', safeTargetKey)).catch((err) => {
      console.warn('Failed to delete blocked entry under user:', err);
    }),
    deleteDoc(doc(db, 'blocks', blockId)).catch((err) => {
      console.warn('Failed to delete mutual block doc:', err);
    }),
  ];
  if (
    resolvedBlockedUid &&
    resolvedBlockedUid !== 'guest_user' &&
    resolvedBlockedUid !== blockerUid &&
    resolvedBlockedUid !== safeTargetKey
  ) {
    deleteTasks.push(
      deleteDoc(doc(db, 'blocks', `${blockerUid}__${resolvedBlockedUid}`)).catch((err) => {
        console.warn('Failed to delete UID-keyed mutual block doc:', err);
      })
    );
  }
  await Promise.all(deleteTasks);
}

export function subscribeToUserBlockedList(
  uid: string,
  onUpdate: (blocked: BlockedUserEntry[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  const q = query(collection(db, 'users', uid, 'blocked'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: BlockedUserEntry[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<BlockedUserEntry>;
        if (!data || !data.blockedUsername) return;
        list.push({
          blockId: data.blockId || `${uid}__${d.id}`,
          blockerUid: data.blockerUid || uid,
          blockerUsername: data.blockerUsername || '',
          blockedUid: data.blockedUid || '',
          blockedUsername: data.blockedUsername,
          blockedName: data.blockedName,
          blockedAvatar: data.blockedAvatar,
          blockedAt: typeof data.blockedAt === 'number' ? data.blockedAt : 0,
        });
      });
      list.sort((a, b) => (b.blockedAt || 0) - (a.blockedAt || 0));
      onUpdate(list);
    },
    (err) => {
      console.warn('Realtime blocked list listener warning:', err);
    }
  );
}

export function subscribeToBlockedByUsers(
  uid: string,
  username: string,
  onUpdate: (blockerUsernames: string[]) => void
): () => void {
  const cleanUid = (uid || '').trim();
  const cleanUsername = (username || '').trim();
  if ((!cleanUid || cleanUid === 'guest_user') && !cleanUsername) {
    onUpdate([]);
    return () => {};
  }

  let byUsernameSet = new Set<string>();
  let byUidSet = new Set<string>();

  const emitMerged = () => {
    const merged = new Set<string>([...byUsernameSet, ...byUidSet]);
    onUpdate(Array.from(merged));
  };

  const unsubs: (() => void)[] = [];

  if (cleanUsername) {
    const qByName = query(
      collection(db, 'blocks'),
      where('blockedUsername', '==', cleanUsername),
      limit(200)
    );
    unsubs.push(
      onSnapshot(
        qByName,
        (snap) => {
          const next = new Set<string>();
          snap.forEach((d) => {
            const data = d.data();
            const blockerUname = (data?.blockerUsername as string | undefined)?.trim();
            if (blockerUname && blockerUname !== cleanUsername) {
              next.add(blockerUname);
            }
          });
          byUsernameSet = next;
          emitMerged();
        },
        (err) => {
          console.warn('Blocked-by-username listener warning:', err);
        }
      )
    );
  }

  if (cleanUid && cleanUid !== 'guest_user') {
    const qByUid = query(
      collection(db, 'blocks'),
      where('blockedUid', '==', cleanUid),
      limit(200)
    );
    unsubs.push(
      onSnapshot(
        qByUid,
        (snap) => {
          const next = new Set<string>();
          snap.forEach((d) => {
            const data = d.data();
            const blockerUname = (data?.blockerUsername as string | undefined)?.trim();
            if (blockerUname && blockerUname !== cleanUsername) {
              next.add(blockerUname);
            }
          });
          byUidSet = next;
          emitMerged();
        },
        (err) => {
          console.warn('Blocked-by-uid listener warning:', err);
        }
      )
    );
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

// ======================== MUTE & RESTRICT USERS ========================

export async function muteUserInFirebase(
  owner: UserProfile,
  target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
    mutePosts?: boolean;
    muteStories?: boolean;
  }
): Promise<MutedUserEntry> {
  const ownerUid = owner.uid;
  const targetUsername = (target.username || '').trim();
  if (!ownerUid || owner.isGuest || ownerUid === 'guest_user') {
    throw new Error('लॉगिन करें');
  }
  if (!targetUsername || targetUsername === owner.username) {
    throw new Error('अमान्य यूज़र');
  }

  const safeKey = toSafeBlockDocKey(targetUsername);
  let resolvedUid = (target.uid || '').trim();
  if (!resolvedUid) {
    resolvedUid = (await resolveRecipientUidByUsername(targetUsername)) || '';
  }

  const entry: MutedUserEntry = {
    ownerUid,
    mutedUid: resolvedUid.slice(0, 128),
    mutedUsername: targetUsername.slice(0, 60),
    mutedName: (target.name || targetUsername).slice(0, 80),
    mutedAvatar: (target.avatarUrl || '').slice(0, 500),
    mutePosts: target.mutePosts !== false,
    muteStories: target.muteStories !== false,
    mutedAt: Date.now(),
  };

  await setDoc(doc(db, 'users', ownerUid, 'muted', safeKey), entry);
  return entry;
}

export async function unmuteUserInFirebase(
  owner: UserProfile,
  targetUsername: string
): Promise<void> {
  const ownerUid = owner.uid;
  const clean = (targetUsername || '').trim();
  if (!ownerUid || owner.isGuest || ownerUid === 'guest_user' || !clean) return;
  const safeKey = toSafeBlockDocKey(clean);
  await deleteDoc(doc(db, 'users', ownerUid, 'muted', safeKey));
}

export function subscribeToUserMutedList(
  uid: string,
  onUpdate: (muted: MutedUserEntry[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }
  const q = query(collection(db, 'users', uid, 'muted'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: MutedUserEntry[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<MutedUserEntry>;
        if (!data?.mutedUsername) return;
        list.push({
          ownerUid: data.ownerUid || uid,
          mutedUid: data.mutedUid || '',
          mutedUsername: data.mutedUsername,
          mutedName: data.mutedName,
          mutedAvatar: data.mutedAvatar,
          mutePosts: data.mutePosts !== false,
          muteStories: data.muteStories !== false,
          mutedAt: typeof data.mutedAt === 'number' ? data.mutedAt : 0,
        });
      });
      list.sort((a, b) => b.mutedAt - a.mutedAt);
      onUpdate(list);
    },
    (err) => console.warn('Muted list listener warning:', err)
  );
}

export async function restrictUserInFirebase(
  owner: UserProfile,
  target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }
): Promise<RestrictedUserEntry> {
  const ownerUid = owner.uid;
  const targetUsername = (target.username || '').trim();
  if (!ownerUid || owner.isGuest || ownerUid === 'guest_user') {
    throw new Error('लॉगिन करें');
  }
  if (!targetUsername || targetUsername === owner.username) {
    throw new Error('अमान्य यूज़र');
  }

  const safeKey = toSafeBlockDocKey(targetUsername);
  let resolvedUid = (target.uid || '').trim();
  if (!resolvedUid) {
    resolvedUid = (await resolveRecipientUidByUsername(targetUsername)) || '';
  }

  const entry: RestrictedUserEntry = {
    ownerUid,
    restrictedUid: resolvedUid.slice(0, 128),
    restrictedUsername: targetUsername.slice(0, 60),
    restrictedName: (target.name || targetUsername).slice(0, 80),
    restrictedAvatar: (target.avatarUrl || '').slice(0, 500),
    restrictedAt: Date.now(),
  };

  await setDoc(doc(db, 'users', ownerUid, 'restricted', safeKey), entry);
  return entry;
}

export async function unrestrictUserInFirebase(
  owner: UserProfile,
  targetUsername: string
): Promise<void> {
  const ownerUid = owner.uid;
  const clean = (targetUsername || '').trim();
  if (!ownerUid || owner.isGuest || ownerUid === 'guest_user' || !clean) return;
  const safeKey = toSafeBlockDocKey(clean);
  await deleteDoc(doc(db, 'users', ownerUid, 'restricted', safeKey));
}

export function subscribeToUserRestrictedList(
  uid: string,
  onUpdate: (restricted: RestrictedUserEntry[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }
  const q = query(collection(db, 'users', uid, 'restricted'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: RestrictedUserEntry[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<RestrictedUserEntry>;
        if (!data?.restrictedUsername) return;
        list.push({
          ownerUid: data.ownerUid || uid,
          restrictedUid: data.restrictedUid || '',
          restrictedUsername: data.restrictedUsername,
          restrictedName: data.restrictedName,
          restrictedAvatar: data.restrictedAvatar,
          restrictedAt: typeof data.restrictedAt === 'number' ? data.restrictedAt : 0,
        });
      });
      list.sort((a, b) => b.restrictedAt - a.restrictedAt);
      onUpdate(list);
    },
    (err) => console.warn('Restricted list listener warning:', err)
  );
}

// ======================== ADMIN SAFETY REPORT REVIEW & ACTIONS ========================

export async function getAdminSafetyReportsPageFromFirebase(params: {
  statusFilter?: SafetyReportStatus | 'all';
  pageSize?: number;
  lastDoc?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<{
  reports: SafetyReportRecord[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const pageSize = Math.min(Math.max(1, params.pageSize || 25), 50);
  const constraints: any[] = [];
  if (params.statusFilter && params.statusFilter !== 'all') {
    constraints.push(where('status', '==', params.statusFilter));
  }
  constraints.push(orderBy('createdAt', 'desc'));
  if (params.lastDoc) {
    constraints.push(startAfter(params.lastDoc));
  }
  constraints.push(limit(pageSize + 1));

  let snap;
  try {
    snap = await getDocs(query(collection(db, 'safety_reports'), ...constraints));
  } catch {
    // Fallback without compound index if Firestore index isn't built yet
    const fallbackConstraints: any[] = [limit(pageSize + 1)];
    if (params.lastDoc) fallbackConstraints.unshift(startAfter(params.lastDoc));
    snap = await getDocs(query(collection(db, 'safety_reports'), ...fallbackConstraints));
  }

  const docs = snap.docs;
  const hasMore = docs.length > pageSize;
  const sliced = hasMore ? docs.slice(0, pageSize) : docs;
  const list: SafetyReportRecord[] = [];
  sliced.forEach((d) => {
    const data = d.data() as Partial<SafetyReportRecord>;
    if (!data?.targetId) return;
    const item: SafetyReportRecord = {
      id: data.id || d.id,
      targetType: (data.targetType || 'reel') as SafetyTargetType,
      targetId: data.targetId,
      targetUid: data.targetUid || '',
      targetUsername: data.targetUsername || 'unknown',
      reporterUid: data.reporterUid || '',
      reporterUsername: data.reporterUsername || 'user',
      category: (data.category || 'other') as SafetyReportCategory,
      reason: data.reason || '',
      details: data.details || '',
      riskScore: typeof data.riskScore === 'number' ? data.riskScore : 0,
      riskFlags: Array.isArray(data.riskFlags) ? data.riskFlags : [],
      severity: data.severity || 'low',
      status: (data.status || 'pending') as SafetyReportStatus,
      adminAction: (data.adminAction || 'none') as SafetyAdminAction,
      adminNote: data.adminNote || '',
      reviewedBy: data.reviewedBy || '',
      reviewedAt: typeof data.reviewedAt === 'number' ? data.reviewedAt : null,
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
    };
    if (!params.statusFilter || params.statusFilter === 'all' || item.status === params.statusFilter) {
      list.push(item);
    }
  });

  return {
    reports: sortSafetyReportsForAdmin(list),
    lastDoc: sliced.length > 0 ? sliced[sliced.length - 1] : null,
    hasMore,
  };
}

export async function executeAdminModerationActionInFirebase(params: {
  adminProfile: UserProfile;
  report: SafetyReportRecord;
  action: SafetyAdminAction;
  statusOverride?: SafetyReportStatus;
  note?: string;
}): Promise<void> {
  const { adminProfile, report, action } = params;
  const adminEmail = (adminProfile.email || '').trim().toLowerCase();
  if (!adminProfile.uid || adminEmail !== 'sonalisonalsingh7@gmail.com') {
    throw new Error('Unauthorized: Admin access required');
  }

  const now = Date.now();
  const cleanNote = sanitizeReportReason(params.note || '', 500);
  const nextStatus: SafetyReportStatus =
    params.statusOverride ||
    (action === 'dismiss' ? 'dismissed' : action === 'none' ? 'under_review' : 'action_taken');

  // 1. Update report document status & audit fields
  await updateDoc(doc(db, 'safety_reports', report.id), {
    status: nextStatus,
    adminAction: action,
    adminNote: cleanNote,
    reviewedBy: adminEmail,
    reviewedAt: now,
    updatedAt: now,
  });

  // 2. Apply target moderation mutation safely
  let targetUid = (report.targetUid || '').trim();
  if (!targetUid && report.targetUsername && report.targetUsername !== 'unknown') {
    targetUid = (await resolveRecipientUidByUsername(report.targetUsername)) || '';
  }

  if (action === 'hide_content' && report.targetType === 'reel') {
    await updateDoc(doc(db, 'reels', report.targetId), {
      isAutoHidden: true,
      updatedAt: now,
    });
    invalidateReelsAndSearchCache();
  } else if (action === 'restore_content' && report.targetType === 'reel') {
    await updateDoc(doc(db, 'reels', report.targetId), {
      isAutoHidden: false,
      reportsCount: 0,
      updatedAt: now,
    });
    invalidateReelsAndSearchCache();
  } else if (targetUid && targetUid !== 'guest_user') {
    const userRef = doc(db, 'users', targetUid);
    const sendSafetyWarning = async (message: string) => {
      if (targetUid === adminProfile.uid) return;
      const notificationId = `safety_${action}_${now}_${toSafeSafetyKey(report.id).slice(0, 32)}`;
      await setDoc(doc(db, 'users', targetUid, 'notifications', notificationId), {
        id: notificationId,
        type: 'safety_warning',
        actorUid: adminProfile.uid,
        actorUsername: 'infinity_safety',
        actorName: 'Infinity Safety',
        recipientUid: targetUid,
        targetType: 'profile',
        message: message.slice(0, 500),
        read: false,
        createdAt: now,
      });
    };

    if (action === 'warn_user') {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(userRef);
        const currentWarnings = snap.exists()
          ? (typeof snap.data()?.safetyWarningCount === 'number' ? snap.data().safetyWarningCount : 0)
          : 0;
        tx.set(
          userRef,
          {
            safetyWarningCount: currentWarnings + 1,
            lastWarningAt: now,
            safetyStatus: 'warned',
            updatedAt: now,
          },
          { merge: true }
        );
      });
      await sendSafetyWarning(
        cleanNote
          ? `सुरक्षा चेतावनी: ${cleanNote}`
          : 'आपके अकाउंट या सामग्री पर कम्युनिटी नियमों की चेतावनी जारी की गई है।'
      );
    } else if (action === 'restrict_account') {
      await setDoc(
        userRef,
        {
          isAccountRestricted: true,
          safetyStatus: 'restricted',
          updatedAt: now,
        },
        { merge: true }
      );
      await sendSafetyWarning(
        cleanNote
          ? `अकाउंट सीमित किया गया: ${cleanNote}`
          : 'सुरक्षा समीक्षा के कारण आपके अकाउंट की कुछ सुविधाएँ अस्थायी रूप से सीमित की गई हैं।'
      );
    } else if (action === 'suspend_account') {
      await setDoc(
        userRef,
        {
          isAccountSuspended: true,
          isAccountHidden: true,
          safetyStatus: 'suspended',
          updatedAt: now,
        },
        { merge: true }
      );
      await sendSafetyWarning(
        cleanNote
          ? `अकाउंट सस्पेंड किया गया: ${cleanNote}`
          : 'सुरक्षा उल्लंघन के कारण आपका अकाउंट सस्पेंड कर दिया गया है।'
      );
    } else if (action === 'restore_account') {
      await setDoc(
        userRef,
        {
          isAccountSuspended: false,
          isAccountRestricted: false,
          isAccountHidden: false,
          safetyStatus: 'good',
          updatedAt: now,
        },
        { merge: true }
      );
      await sendSafetyWarning('समीक्षा के बाद आपका अकाउंट पूरी तरह बहाल कर दिया गया है।');
    }
    invalidateUserProfileCache(targetUid);
  }

  // 3. Append immutable audit trail entry
  const actionId = `mod_${now}_${toSafeSafetyKey(report.id).slice(0, 48)}`;
  const logEntry: ModerationActionLog = {
    id: actionId,
    reportId: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    targetUid,
    targetUsername: report.targetUsername,
    action,
    note: cleanNote,
    adminUid: adminProfile.uid,
    adminEmail,
    createdAt: now,
  };
  await setDoc(doc(db, 'moderation_actions', actionId), logEntry);
}

export async function getModerationActionLogsFromFirebase(
  maxCount: number = 20
): Promise<ModerationActionLog[]> {
  const snap = await getDocs(
    query(
      collection(db, 'moderation_actions'),
      orderBy('createdAt', 'desc'),
      limit(Math.min(Math.max(1, maxCount), 50))
    )
  );
  const logs: ModerationActionLog[] = [];
  snap.forEach((d) => {
    const data = d.data() as Partial<ModerationActionLog>;
    if (!data?.reportId) return;
    logs.push({
      id: data.id || d.id,
      reportId: data.reportId,
      targetType: (data.targetType || 'reel') as SafetyTargetType,
      targetId: data.targetId || '',
      targetUid: data.targetUid || '',
      targetUsername: data.targetUsername || 'unknown',
      action: (data.action || 'none') as SafetyAdminAction,
      note: data.note || '',
      adminUid: data.adminUid || '',
      adminEmail: data.adminEmail || '',
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
    });
  });
  return logs;
}

// ======================== PRIVATE ACCOUNTS & FOLLOW REQUESTS ========================

// Shared ref-counted listener for private usernames (capped safely to prevent unbounded scans)
const privateUsernamesListeners = new Set<(usernames: string[]) => void>();
let latestPrivateUsernames: string[] | null = null;
let activePrivateUsernamesUnsub: (() => void) | null = null;

export function subscribeToPrivateUsernames(
  onUpdate: (usernames: string[]) => void
): () => void {
  privateUsernamesListeners.add(onUpdate);
  if (latestPrivateUsernames !== null) {
    onUpdate(latestPrivateUsernames);
  }

  if (!activePrivateUsernamesUnsub) {
    const q = query(collection(db, 'users'), where('isPrivate', '==', true), limit(500));
    activePrivateUsernamesUnsub = onSnapshot(
      q,
      (snap) => {
        const set = new Set<string>();
        snap.forEach((d) => {
          const data = d.data() as Partial<UserProfile>;
          if (!data || data.isGuest || data.uid === 'guest_user') return;
          const uname = (data.username || '').trim();
          if (uname) set.add(uname);
        });
        const list = Array.from(set);
        latestPrivateUsernames = list;
        privateUsernamesListeners.forEach((cb) => cb(list));
      },
      (err) => {
        console.warn('Private usernames listener warning:', err);
      }
    );
  }

  return () => {
    privateUsernamesListeners.delete(onUpdate);
    if (privateUsernamesListeners.size === 0 && activePrivateUsernamesUnsub) {
      activePrivateUsernamesUnsub();
      activePrivateUsernamesUnsub = null;
    }
  };
}

// Shared ref-counted listener per uid so App.tsx and subscribeToUserFollowCounts share
// one real-time following stream and getUserInteractionsFromFirebase avoids re-reading it.
const latestFollowingByUid = new Map<string, string[]>();
interface SharedFollowingEntry {
  listeners: Set<(usernames: string[]) => void>;
  unsub: () => void;
}
const sharedFollowingListeners = new Map<string, SharedFollowingEntry>();

export function subscribeToUserFollowing(
  uid: string,
  onUpdate: (usernames: string[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  const existing = sharedFollowingListeners.get(uid);
  if (existing) {
    existing.listeners.add(onUpdate);
    const cachedList = latestFollowingByUid.get(uid);
    if (cachedList !== undefined) {
      onUpdate(cachedList);
    }
    return () => {
      const current = sharedFollowingListeners.get(uid);
      if (!current) return;
      current.listeners.delete(onUpdate);
      if (current.listeners.size === 0) {
        current.unsub();
        sharedFollowingListeners.delete(uid);
        latestFollowingByUid.delete(uid);
      }
    };
  }

  const listeners = new Set<(usernames: string[]) => void>([onUpdate]);
  const unsub = onSnapshot(
    collection(db, 'users', uid, 'following'),
    (snap) => {
      const list: string[] = [];
      snap.forEach((d) => {
        const data = d.data() as { username?: string };
        const uname = (data?.username || d.id || '').trim();
        if (uname) list.push(uname);
      });
      latestFollowingByUid.set(uid, list);
      listeners.forEach((cb) => cb(list));
    },
    (err) => {
      console.warn('User following listener warning:', err);
    }
  );

  sharedFollowingListeners.set(uid, { listeners, unsub });

  return () => {
    const current = sharedFollowingListeners.get(uid);
    if (!current) return;
    current.listeners.delete(onUpdate);
    if (current.listeners.size === 0) {
      current.unsub();
      sharedFollowingListeners.delete(uid);
      latestFollowingByUid.delete(uid);
    }
  };
}

export function subscribeToIncomingFollowRequests(
  uid: string,
  onUpdate: (requests: FollowRequestItem[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'users', uid, 'followRequests'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snap) => {
      const items: FollowRequestItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<FollowRequestItem>;
        const requesterUid = (data?.requesterUid || d.id || '').trim();
        const requesterUsername = (data?.requesterUsername || '').trim();
        if (!requesterUid || !requesterUsername) return;
        items.push({
          id: data?.id || d.id,
          requesterUid,
          requesterUsername,
          requesterName: (data?.requesterName || '').trim() || requesterUsername,
          requesterAvatar:
            (data?.requesterAvatar || '').trim() ||
            `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
              requesterUsername
            )}`,
          targetUid: data?.targetUid || uid,
          targetUsername: data?.targetUsername || '',
          createdAt: typeof data?.createdAt === 'number' ? data.createdAt : 0,
        });
      });
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      onUpdate(items);
    },
    (err) => {
      console.warn('Incoming follow requests listener warning:', err);
    }
  );
}

export function subscribeToSentFollowRequests(
  uid: string,
  onUpdate: (targetUsernames: string[]) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'users', uid, 'sentFollowRequests'),
    (snap) => {
      const set = new Set<string>();
      snap.forEach((d) => {
        const data = d.data() as { targetUsername?: string };
        const uname = (data?.targetUsername || '').trim();
        if (uname) set.add(uname);
      });
      onUpdate(Array.from(set));
    },
    (err) => {
      console.warn('Sent follow requests listener warning:', err);
    }
  );
}

export async function sendFollowRequestInFirebase(
  targetUsername: string,
  requesterProfile: UserProfile
): Promise<{ sent: boolean; autoFollowed?: boolean }> {
  const requesterUid = requesterProfile.uid;
  const cleanTargetUsername = (targetUsername || '').trim();
  if (
    !requesterUid ||
    requesterProfile.isGuest ||
    requesterUid === 'guest_user' ||
    !cleanTargetUsername ||
    cleanTargetUsername === requesterProfile.username
  ) {
    return { sent: false };
  }

  try {
    const targetUid = await resolveRecipientUidByUsername(cleanTargetUsername);
    if (!targetUid || targetUid === 'guest_user' || targetUid === requesterUid) {
      return { sent: false };
    }

    const targetSnap = await getDoc(doc(db, 'users', targetUid)).catch(() => null);
    const targetData = targetSnap?.exists()
      ? (targetSnap.data() as Partial<UserProfile>)
      : null;

    // If the target account is actually public, follow immediately instead of sending request
    if (targetData && !targetData.isPrivate) {
      await toggleFollowUserInFirebase(cleanTargetUsername, requesterUid, true, requesterProfile);
      return { sent: false, autoFollowed: true };
    }

    const now = Date.now();
    const cleanRequesterUsername =
      (requesterProfile.username || 'user').trim().slice(0, 60) || 'user';
    const cleanRequesterName =
      (requesterProfile.name || cleanRequesterUsername).trim().slice(0, 80) ||
      cleanRequesterUsername;
    const cleanRequesterAvatar = (requesterProfile.avatarUrl || '').trim().slice(0, 500);
    const cleanTargetName = (targetData?.name || cleanTargetUsername).trim().slice(0, 80);
    const cleanTargetAvatar = (targetData?.avatarUrl || '').trim().slice(0, 500);

    await setDoc(doc(db, 'users', targetUid, 'followRequests', requesterUid), {
      id: requesterUid,
      requesterUid,
      requesterUsername: cleanRequesterUsername,
      ...(cleanRequesterName ? { requesterName: cleanRequesterName } : {}),
      ...(cleanRequesterAvatar ? { requesterAvatar: cleanRequesterAvatar } : {}),
      targetUid,
      targetUsername: cleanTargetUsername.slice(0, 60),
      createdAt: now,
    });

    await setDoc(doc(db, 'users', requesterUid, 'sentFollowRequests', targetUid), {
      id: targetUid,
      requesterUid,
      targetUid,
      targetUsername: cleanTargetUsername.slice(0, 60),
      ...(cleanTargetName ? { targetName: cleanTargetName } : {}),
      ...(cleanTargetAvatar ? { targetAvatar: cleanTargetAvatar } : {}),
      createdAt: now,
    });

    // Notify private account owner in real time (deterministic ID prevents duplicates)
    void createUserNotificationInFirebase({
      type: 'follow_request',
      actor: requesterProfile,
      targetUsername: cleanTargetUsername,
      targetUid,
      targetType: 'follow_request',
    });

    return { sent: true };
  } catch (err) {
    console.warn('Failed to send follow request in Firebase:', err);
    return { sent: false };
  }
}

export async function cancelFollowRequestInFirebase(
  targetUsername: string,
  requesterUid: string
): Promise<boolean> {
  const cleanTargetUsername = (targetUsername || '').trim();
  if (!requesterUid || requesterUid === 'guest_user' || !cleanTargetUsername) {
    return false;
  }

  try {
    const targetUid = await resolveRecipientUidByUsername(cleanTargetUsername);
    if (targetUid && targetUid !== 'guest_user') {
      await Promise.all([
        deleteDoc(doc(db, 'users', targetUid, 'followRequests', requesterUid)).catch(() => {}),
        deleteDoc(doc(db, 'users', requesterUid, 'sentFollowRequests', targetUid)).catch(() => {}),
      ]);
    }

    // Fallback cleanup by targetUsername in sentFollowRequests
    const sentSnap = await getDocs(
      query(
        collection(db, 'users', requesterUid, 'sentFollowRequests'),
        where('targetUsername', '==', cleanTargetUsername)
      )
    ).catch(() => null);
    if (sentSnap && !sentSnap.empty) {
      await Promise.all(sentSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    }
    return true;
  } catch (err) {
    console.warn('Failed to cancel follow request in Firebase:', err);
    return false;
  }
}

export async function acceptFollowRequestInFirebase(
  ownerProfile: UserProfile,
  request: FollowRequestItem
): Promise<boolean> {
  const ownerUid = ownerProfile.uid;
  const ownerUsername = (ownerProfile.username || '').trim();
  const requesterUid = (request.requesterUid || '').trim();
  const requesterUsername = (request.requesterUsername || '').trim();

  if (
    !ownerUid ||
    ownerProfile.isGuest ||
    ownerUid === 'guest_user' ||
    !ownerUsername ||
    !requesterUid ||
    requesterUid === 'guest_user' ||
    !requesterUsername
  ) {
    return false;
  }

  const now = Date.now();
  const cleanRequesterName =
    (request.requesterName || requesterUsername).trim().slice(0, 80) || requesterUsername;
  const cleanRequesterAvatar = (request.requesterAvatar || '').trim().slice(0, 500);
  const cleanOwnerName = (ownerProfile.name || ownerUsername).trim().slice(0, 80) || ownerUsername;
  const cleanOwnerAvatar = (ownerProfile.avatarUrl || '').trim().slice(0, 500);

  try {
    // 1. Add requester to owner's followers subcollection
    await setDoc(doc(db, 'users', ownerUid, 'followers', requesterUid), {
      uid: requesterUid,
      username: requesterUsername.slice(0, 60),
      ...(cleanRequesterName ? { name: cleanRequesterName } : {}),
      ...(cleanRequesterAvatar ? { avatarUrl: cleanRequesterAvatar } : {}),
      followedAt: now,
    });

    // 2. Add owner to requester's following subcollection (while followRequests/{requesterUid} still exists for rule validation)
    await setDoc(doc(db, 'users', requesterUid, 'following', ownerUsername), {
      username: ownerUsername.slice(0, 60),
      uid: requesterUid,
      targetUid: ownerUid.slice(0, 128),
      ...(cleanOwnerName ? { name: cleanOwnerName } : {}),
      ...(cleanOwnerAvatar ? { avatarUrl: cleanOwnerAvatar } : {}),
      followedAt: now,
    });

    // 3. Delete incoming & outgoing request markers
    await Promise.all([
      deleteDoc(doc(db, 'users', ownerUid, 'followRequests', requesterUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', requesterUid, 'sentFollowRequests', ownerUid)).catch(() => {}),
    ]);

    // 4. Best-effort sync of requester's followingList array
    try {
      const reqUserRef = doc(db, 'users', requesterUid);
      const reqSnap = await getDoc(reqUserRef);
      if (reqSnap.exists()) {
        const data = reqSnap.data() as Partial<UserProfile>;
        if (data?.username) {
          const list = Array.isArray(data.followingList) ? data.followingList : [];
          if (!list.includes(ownerUsername)) {
            const nextList = [...list, ownerUsername];
            await setDoc(
              reqUserRef,
              {
                username: data.username,
                followingList: nextList,
                following: nextList.length,
                updatedAt: now,
              },
              { merge: true }
            );
          }
        }
      }
    } catch {
      // non-fatal; subcollection users/{requesterUid}/following is authoritative
    }

    return true;
  } catch (err) {
    console.warn('Failed to accept follow request in Firebase:', err);
    return false;
  }
}

export async function declineFollowRequestInFirebase(
  ownerUid: string,
  _ownerUsername: string,
  requesterUid: string
): Promise<boolean> {
  if (!ownerUid || ownerUid === 'guest_user' || !requesterUid || requesterUid === 'guest_user') {
    return false;
  }

  try {
    await Promise.all([
      deleteDoc(doc(db, 'users', ownerUid, 'followRequests', requesterUid)).catch(() => {}),
      deleteDoc(doc(db, 'users', requesterUid, 'sentFollowRequests', ownerUid)).catch(() => {}),
    ]);
    return true;
  } catch (err) {
    console.warn('Failed to decline follow request in Firebase:', err);
    return false;
  }
}

export async function removeFollowerInFirebase(
  ownerUid: string,
  ownerUsername: string,
  followerUid: string | undefined,
  followerUsername: string
): Promise<boolean> {
  const cleanOwnerUsername = (ownerUsername || '').trim();
  const cleanFollowerUsername = (followerUsername || '').trim();
  if (!ownerUid || ownerUid === 'guest_user' || !cleanOwnerUsername || !cleanFollowerUsername) {
    return false;
  }

  try {
    let resolvedFollowerUid = (followerUid || '').trim();
    if (!resolvedFollowerUid) {
      resolvedFollowerUid = (await resolveRecipientUidByUsername(cleanFollowerUsername)) || '';
    }

    if (resolvedFollowerUid && resolvedFollowerUid !== 'guest_user') {
      await deleteDoc(doc(db, 'users', ownerUid, 'followers', resolvedFollowerUid)).catch(
        () => {}
      );
      await removeFollowingReferenceForUser(
        resolvedFollowerUid,
        cleanFollowerUsername,
        cleanOwnerUsername
      );
    }

    // Fallback: remove any follower doc matched by username in case doc ID differed
    const byUsernameSnap = await getDocs(
      query(
        collection(db, 'users', ownerUid, 'followers'),
        where('username', '==', cleanFollowerUsername)
      )
    ).catch(() => null);
    if (byUsernameSnap && !byUsernameSnap.empty) {
      await Promise.all(
        byUsernameSnap.docs.map(async (d) => {
          const data = d.data() as { uid?: string };
          const docUid = (data?.uid || d.id || '').trim();
          await deleteDoc(d.ref).catch(() => {});
          if (docUid && docUid !== 'guest_user' && docUid !== resolvedFollowerUid) {
            await removeFollowingReferenceForUser(
              docUid,
              cleanFollowerUsername,
              cleanOwnerUsername
            );
          }
        })
      );
    }

    emitFollowCountsDirty(ownerUid);
    return true;
  } catch (err) {
    console.warn('Failed to remove follower in Firebase:', err);
    return false;
  }
}

export async function updateAccountPrivacyInFirebase(
  profile: UserProfile,
  nextIsPrivate: boolean
): Promise<{ approvedCount: number }> {
  const uid = profile.uid;
  const cleanUsername = (profile.username || '').trim();
  if (!uid || profile.isGuest || uid === 'guest_user' || !cleanUsername) {
    return { approvedCount: 0 };
  }

  const now = Date.now();
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        username: cleanUsername,
        isPrivate: nextIsPrivate,
        updatedAt: now,
      },
      { merge: true }
    );
    if (cleanUsername !== uid) {
      await setDoc(
        doc(db, 'users', cleanUsername),
        {
          username: cleanUsername,
          isPrivate: nextIsPrivate,
          updatedAt: now,
        },
        { merge: true }
      );
    }

    let approvedCount = 0;
    if (!nextIsPrivate) {
      const reqSnap = await getDocs(collection(db, 'users', uid, 'followRequests')).catch(
        () => null
      );
      if (reqSnap && !reqSnap.empty) {
        const pendingRequests: FollowRequestItem[] = [];
        reqSnap.forEach((d) => {
          const data = d.data() as Partial<FollowRequestItem>;
          const requesterUid = (data?.requesterUid || d.id || '').trim();
          const requesterUsername = (data?.requesterUsername || '').trim();
          if (!requesterUid || !requesterUsername) return;
          pendingRequests.push({
            id: data?.id || d.id,
            requesterUid,
            requesterUsername,
            requesterName: (data?.requesterName || '').trim() || requesterUsername,
            requesterAvatar: (data?.requesterAvatar || '').trim(),
            targetUid: data?.targetUid || uid,
            targetUsername: data?.targetUsername || cleanUsername,
            createdAt: typeof data?.createdAt === 'number' ? data.createdAt : now,
          });
        });

        for (const req of pendingRequests) {
          const ok = await acceptFollowRequestInFirebase(profile, req);
          if (ok) approvedCount += 1;
        }
      }
    }

    return { approvedCount };
  } catch (err) {
    console.warn('Failed to update account privacy in Firebase:', err);
    return { approvedCount: 0 };
  }
}

// ======================== INSTAGRAM-STYLE ARCHIVE & RECENTLY DELETED VAULT ========================

export const RECENTLY_DELETED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function makeSafeVaultId(itemType: VaultItemType, originalId: string): string {
  const safeOrig = String(originalId || 'item')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 100);
  return `${itemType}_${safeOrig}`;
}

function cleanVaultPayload<T>(obj: T): T {
  return JSON.parse(
    JSON.stringify(obj, (_key, val) => (val === undefined ? null : val))
  ) as T;
}

export async function getUserContentVaultFromFirebase(
  uid: string
): Promise<ContentVaultItem[]> {
  if (!uid || uid === 'guest_user') return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'contentVault'), limit(200))
    );
    const items: ContentVaultItem[] = [];
    snap.forEach((d) => {
      const raw = d.data() as Partial<ContentVaultItem>;
      if (!raw || !raw.originalId || !raw.itemType || !raw.status) return;
      items.push({
        id: raw.id || d.id,
        itemType: raw.itemType,
        originalId: raw.originalId,
        storyId: raw.storyId,
        ownerUid: raw.ownerUid || uid,
        ownerUsername: raw.ownerUsername || '',
        status: raw.status,
        archivedAt: typeof raw.archivedAt === 'number' ? raw.archivedAt : null,
        deletedAt: typeof raw.deletedAt === 'number' ? raw.deletedAt : null,
        permanentDeleteAt:
          typeof raw.permanentDeleteAt === 'number' ? raw.permanentDeleteAt : null,
        title: raw.title || '',
        mediaUrl: raw.mediaUrl || '',
        mediaType: raw.mediaType === 'video' ? 'video' : 'image',
        posterUrl: raw.posterUrl || undefined,
        cloudinary: raw.cloudinary || null,
        reelBackup: raw.reelBackup || null,
        postBackup: raw.postBackup || null,
        storySlideBackup: raw.storySlideBackup || null,
        storyMetaBackup: raw.storyMetaBackup || null,
        cloudinaryDeleteStatus: raw.cloudinaryDeleteStatus || 'kept',
        createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
        updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
      });
    });
    items.sort((a, b) => {
      const aTime = a.status === 'deleted' ? a.deletedAt || a.updatedAt : a.archivedAt || a.updatedAt;
      const bTime = b.status === 'deleted' ? b.deletedAt || b.updatedAt : b.archivedAt || b.updatedAt;
      return bTime - aTime;
    });
    return items;
  } catch (err) {
    console.warn('Failed to load content vault from Firebase:', err);
    return [];
  }
}

/**
 * Moves a user's Reel or Post into Archive or Recently Deleted.
 * 1) Writes a full lossless backup to users/{uid}/contentVault and VERIFIES it exists.
 * 2) Hides the live doc via isArchived/isDeleted so comments, replies & likes remain intact.
 * 3) NEVER deletes any Cloudinary file.
 */
export async function moveReelOrPostToVaultInFirebase(
  profile: UserProfile,
  reel: ReelItem,
  status: VaultItemStatus
): Promise<ContentVaultItem> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user') {
    throw new Error('unauthorized');
  }

  const now = Date.now();
  let postBackup: ContentVaultItem['postBackup'] = null;
  let itemType: VaultItemType = 'reel';

  try {
    const postSnap = await getDoc(doc(db, 'posts', reel.id));
    if (postSnap.exists()) {
      itemType = 'post';
      const pData = postSnap.data() as PostItem;
      postBackup = {
        id: pData.id || reel.id,
        uid: pData.uid || uid,
        caption: pData.caption || reel.title || '',
        user: pData.user || reel.user,
        userAvatar: pData.userAvatar || reel.userAvatar || '',
        mediaUrl: pData.mediaUrl || reel.videoUrl,
        mediaType: pData.mediaType === 'image' ? 'image' : 'video',
        posterUrl: pData.posterUrl || reel.posterUrl || '',
        likesCount: typeof pData.likesCount === 'number' ? pData.likesCount : reel.likesCount || 0,
        commentsCount: typeof pData.commentsCount === 'number' ? pData.commentsCount : 0,
        timestamp: typeof pData.timestamp === 'number' ? pData.timestamp : reel.timestamp || now,
        createdAt: pData.createdAt || reel.createdAt || '',
        cloudinary: pData.cloudinary || reel.cloudinary || null,
      };
    }
  } catch (err) {
    console.warn('Could not probe matching post doc before vaulting:', err);
  }

  const isImg =
    reel.cloudinary?.resourceType === 'image' ||
    Boolean(reel.videoUrl && /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(reel.videoUrl));

  const vaultId = makeSafeVaultId(itemType, reel.id);
  const vaultItem: ContentVaultItem = cleanVaultPayload<ContentVaultItem>({
    id: vaultId,
    itemType,
    originalId: reel.id,
    ownerUid: uid,
    ownerUsername: profile.username || reel.user,
    status,
    archivedAt: status === 'archived' ? now : null,
    deletedAt: status === 'deleted' ? now : null,
    permanentDeleteAt: status === 'deleted' ? now + RECENTLY_DELETED_RETENTION_MS : null,
    title: reel.title || '',
    mediaUrl: reel.videoUrl || '',
    mediaType: isImg ? 'image' : 'video',
    posterUrl: reel.posterUrl || reel.cloudinary?.thumbnailUrl || '',
    cloudinary: reel.cloudinary || null,
    reelBackup: { ...reel, isArchived: false, isDeleted: false },
    postBackup,
    cloudinaryDeleteStatus: 'kept',
    createdAt: reel.timestamp || now,
    updatedAt: now,
  });

  // Step 1: Save full lossless backup into owner's private vault
  const vaultRef = doc(db, 'users', uid, 'contentVault', vaultId);
  await setDoc(vaultRef, vaultItem, { merge: true });

  // Step 2: Verify backup was safely persisted before hiding live content
  const verifySnap = await getDoc(vaultRef);
  if (!verifySnap.exists()) {
    throw new Error('backup_verification_failed');
  }

  // Step 3: Hide live reel/post doc cleanly (keeps likes & comments intact for lossless restore)
  const reelRef = doc(db, 'reels', reel.id);
  const reelSnap = await getDoc(reelRef).catch(() => null);
  if (reelSnap && reelSnap.exists()) {
    await setDoc(
      reelRef,
      {
        title: reel.title || 'Untitled',
        user: reel.user || profile.username || 'user',
        videoUrl: reel.videoUrl || '',
        isArchived: status === 'archived',
        isDeleted: status === 'deleted',
        archivedAt: status === 'archived' ? now : null,
        deletedAt: status === 'deleted' ? now : null,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  if (postBackup) {
    await setDoc(
      doc(db, 'posts', reel.id),
      {
        isArchived: status === 'archived',
        isDeleted: status === 'deleted',
        archivedAt: status === 'archived' ? now : null,
        deletedAt: status === 'deleted' ? now : null,
        updatedAt: now,
      },
      { merge: true }
    ).catch((err) => console.warn('Post vault flag warning:', err));
  }

  return vaultItem;
}

/**
 * Moves a user's Story slide into Archive or Recently Deleted.
 * 1) Writes full slide backup into users/{uid}/contentVault and VERIFIES it exists.
 * 2) Removes slide from active stories/{uid} (and storyArchive if status === 'deleted').
 * 3) NEVER deletes any Cloudinary file.
 */
export async function moveStorySlideToVaultInFirebase(
  profile: UserProfile,
  story: StoryItem,
  slide: StorySlide,
  status: VaultItemStatus
): Promise<ContentVaultItem> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user' || story.userId !== uid) {
    throw new Error('unauthorized');
  }

  const now = Date.now();
  const vaultId = makeSafeVaultId('story', slide.id);
  const vaultItem: ContentVaultItem = cleanVaultPayload<ContentVaultItem>({
    id: vaultId,
    itemType: 'story',
    originalId: slide.id,
    storyId: story.id || uid,
    ownerUid: uid,
    ownerUsername: profile.username || story.username,
    status,
    archivedAt: status === 'archived' ? now : null,
    deletedAt: status === 'deleted' ? now : null,
    permanentDeleteAt: status === 'deleted' ? now + RECENTLY_DELETED_RETENTION_MS : null,
    title: slide.caption || '',
    mediaUrl: slide.mediaUrl || '',
    mediaType: slide.mediaType === 'video' ? 'video' : 'image',
    posterUrl:
      slide.mediaType === 'video'
        ? slide.cloudinary?.thumbnailUrl || story.userAvatar || ''
        : slide.mediaUrl,
    cloudinary: slide.cloudinary || null,
    storySlideBackup: sanitizeSlidesForFirestore([slide])[0] || slide,
    storyMetaBackup: {
      userId: uid,
      username: profile.username || story.username,
      userAvatar: profile.avatarUrl || story.userAvatar || '',
      isBlueTick: Boolean(story.isBlueTick),
    },
    cloudinaryDeleteStatus: 'kept',
    createdAt: slide.timestamp || now,
    updatedAt: now,
  });

  // Step 1: Save verified backup
  const vaultRef = doc(db, 'users', uid, 'contentVault', vaultId);
  await setDoc(vaultRef, vaultItem, { merge: true });
  const verifySnap = await getDoc(vaultRef);
  if (!verifySnap.exists()) {
    throw new Error('backup_verification_failed');
  }

  // Step 2: Remove from active 24h story container
  const remainingSlides = (story.slides || []).filter((s) => s.id !== slide.id);
  await saveStoryToFirebase({ ...story, slides: remainingSlides });

  // Step 3: If moving to Recently Deleted, also remove from storyArchive list
  if (status === 'deleted') {
    const existingArchive = Array.isArray(profile.storyArchive) ? profile.storyArchive : [];
    const nextArchive = existingArchive.filter((s) => s.id !== slide.id);
    await setDoc(
      doc(db, 'users', uid),
      { storyArchive: nextArchive, updatedAt: now },
      { merge: true }
    ).catch((err) => console.warn('Could not update storyArchive after soft-delete:', err));
  }

  return vaultItem;
}

export async function moveVaultItemToRecentlyDeletedInFirebase(
  uid: string,
  item: ContentVaultItem
): Promise<ContentVaultItem> {
  if (!uid || uid === 'guest_user' || item.ownerUid !== uid) {
    throw new Error('unauthorized');
  }
  const now = Date.now();
  const updated: ContentVaultItem = cleanVaultPayload<ContentVaultItem>({
    ...item,
    status: 'deleted',
    deletedAt: now,
    permanentDeleteAt: now + RECENTLY_DELETED_RETENTION_MS,
    updatedAt: now,
  });

  await setDoc(doc(db, 'users', uid, 'contentVault', item.id), updated, { merge: true });

  if (item.itemType === 'reel' || item.itemType === 'post') {
    const reelRef = doc(db, 'reels', item.originalId);
    const snap = await getDoc(reelRef).catch(() => null);
    if (snap && snap.exists()) {
      await setDoc(
        reelRef,
        { isArchived: false, isDeleted: true, deletedAt: now, updatedAt: now },
        { merge: true }
      ).catch(() => {});
    }
    if (item.itemType === 'post' || item.postBackup) {
      await setDoc(
        doc(db, 'posts', item.originalId),
        { isArchived: false, isDeleted: true, deletedAt: now, updatedAt: now },
        { merge: true }
      ).catch(() => {});
    }
  } else if (item.itemType === 'story') {
    const userSnap = await getDoc(doc(db, 'users', uid)).catch(() => null);
    if (userSnap && userSnap.exists()) {
      const userData = userSnap.data() as Partial<UserProfile>;
      const nextArchive = (userData.storyArchive || []).filter(
        (s) => s.id !== item.originalId
      );
      await setDoc(
        doc(db, 'users', uid),
        { storyArchive: nextArchive, updatedAt: now },
        { merge: true }
      ).catch(() => {});
    }
  }

  return updated;
}

/**
 * Restores an Archived or Recently Deleted Post, Reel, or Story from the vault.
 */
export async function restoreVaultItemInFirebase(
  profile: UserProfile,
  item: ContentVaultItem
): Promise<{
  restoredReel?: ReelItem;
  restoredStorySlide?: StorySlide;
  restoredToActiveStory?: boolean;
}> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user' || item.ownerUid !== uid) {
    throw new Error('unauthorized');
  }
  const now = Date.now();

  if (item.itemType === 'reel' || item.itemType === 'post') {
    const reelRef = doc(db, 'reels', item.originalId);
    const existingSnap = await getDoc(reelRef).catch(() => null);
    let restoredReel: ReelItem | undefined;

    if (existingSnap && existingSnap.exists()) {
      const raw = existingSnap.data() as Partial<ReelItem>;
      const nextData = {
        ...raw,
        id: item.originalId,
        uid,
        title: raw.title || item.title || 'Untitled',
        user: raw.user || profile.username || item.ownerUsername,
        videoUrl: raw.videoUrl || item.mediaUrl,
        isArchived: false,
        isDeleted: false,
        archivedAt: null,
        deletedAt: null,
        updatedAt: now,
      };
      await setDoc(reelRef, nextData, { merge: true });
      restoredReel = normalizeFirebaseReel(item.originalId, nextData);
    } else if (item.reelBackup) {
      const nextData = {
        ...item.reelBackup,
        id: item.originalId,
        uid,
        isArchived: false,
        isDeleted: false,
        archivedAt: null,
        deletedAt: null,
        updatedAt: now,
      };
      await setDoc(reelRef, nextData, { merge: true });
      restoredReel = normalizeFirebaseReel(item.originalId, nextData);
    }

    if (item.postBackup) {
      await setDoc(
        doc(db, 'posts', item.originalId),
        {
          ...item.postBackup,
          isArchived: false,
          isDeleted: false,
          archivedAt: null,
          deletedAt: null,
          updatedAt: now,
        },
        { merge: true }
      ).catch((err) => console.warn('Optional post restore warning:', err));
    }

    await deleteDoc(doc(db, 'users', uid, 'contentVault', item.id));
    return { restoredReel };
  }

  // Story restore
  const slide = item.storySlideBackup;
  if (!slide) {
    throw new Error('story_backup_missing');
  }

  // Always restore to user's Story Archive
  await archiveUserStorySlideInFirebase(profile, slide);

  // If still within 24h expiry window, also restore to active Story ring
  const isStillActive = typeof slide.expiresAt === 'number' && slide.expiresAt > now;
  if (isStillActive) {
    const storyRef = doc(db, 'stories', uid);
    const storySnap = await getDoc(storyRef).catch(() => null);
    const existingSlides = storySnap?.exists()
      ? filterActiveStorySlides((storySnap.data() as Partial<StoryItem>).slides || [], now)
      : [];
    const deduped = [slide, ...existingSlides.filter((s) => s.id !== slide.id)];
    await saveStoryToFirebase({
      id: uid,
      userId: uid,
      username: profile.username || item.storyMetaBackup?.username || 'user',
      userAvatar: profile.avatarUrl || item.storyMetaBackup?.userAvatar || '',
      isBlueTick: Boolean(item.storyMetaBackup?.isBlueTick),
      timestamp: getLatestSlideTimestamp(deduped) || now,
      slides: deduped,
    });
  }

  await deleteDoc(doc(db, 'users', uid, 'contentVault', item.id));
  return { restoredStorySlide: slide, restoredToActiveStory: isStillActive };
}

/**
 * Checks whether a Cloudinary publicId is still referenced by ANY active content
 * belonging to this user (reels, posts, stories, highlights, archive, avatar)
 * so we NEVER delete a shared file from Cloudinary.
 */
export async function checkCloudinaryPublicIdSharedRefs(
  uid: string,
  username: string,
  publicId: string,
  excludeOriginalId: string
): Promise<boolean> {
  if (!publicId || !uid) return false;
  try {
    const [reelsSnap, postsSnap, storySnap, userSnap] = await Promise.all([
      getDocs(query(collection(db, 'reels'), where('user', '==', username), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'posts'), where('user', '==', username), limit(100))).catch(() => null),
      getDoc(doc(db, 'stories', uid)).catch(() => null),
      getDoc(doc(db, 'users', uid)).catch(() => null),
    ]);

    if (reelsSnap) {
      for (const d of reelsSnap.docs) {
        if (d.id === excludeOriginalId) continue;
        const r = d.data() as Partial<ReelItem>;
        if (!r.isDeleted && r.cloudinary?.publicId === publicId) return true;
      }
    }
    if (postsSnap) {
      for (const d of postsSnap.docs) {
        if (d.id === excludeOriginalId) continue;
        const p = d.data() as Partial<PostItem>;
        if (p.cloudinary?.publicId === publicId) return true;
      }
    }
    if (storySnap && storySnap.exists()) {
      const s = storySnap.data() as Partial<StoryItem>;
      for (const sl of s.slides || []) {
        if (sl.id !== excludeOriginalId && sl.cloudinary?.publicId === publicId) {
          return true;
        }
      }
    }
    if (userSnap && userSnap.exists()) {
      const u = userSnap.data() as Partial<UserProfile>;
      if (u.avatarUrl && u.avatarUrl.includes(publicId)) return true;
      for (const hl of u.highlights || []) {
        for (const sl of hl.slides || []) {
          if (sl.cloudinary?.publicId === publicId) return true;
        }
      }
      for (const sl of u.storyArchive || []) {
        if (sl.id !== excludeOriginalId && sl.cloudinary?.publicId === publicId) {
          return true;
        }
      }
    }
  } catch (err) {
    console.warn('Shared reference check failed; preserving Cloudinary file for safety:', err);
    return true;
  }
  return false;
}

export interface PermanentDeleteResult {
  success: boolean;
  cloudinaryStatus: CloudinaryDeleteStatus;
  cloudinaryMessage?: string;
  sharedRefFound: boolean;
  backupManifestId?: string;
}

/**
 * Permanently deletes a vaulted Post, Reel, or Story ONLY after:
 * 1) Checking for shared references across user's content (fail-safe: assumes shared on error).
 * 2) Writing & verifying an append-only backup manifest in users/{uid}/deletedBackups.
 * 3) Calling authenticated POST /api/cloudinary/delete with backupVerified: true.
 *    (If server API Key/Secret aren't configured, Cloudinary file is safely kept intact.)
 */
export async function permanentlyDeleteVaultItemInFirebase(
  profile: UserProfile,
  item: ContentVaultItem,
  options?: { userDownloadedBackup?: boolean }
): Promise<PermanentDeleteResult> {
  const uid = profile.uid;
  if (!uid || profile.isGuest || uid === 'guest_user' || item.ownerUid !== uid) {
    throw new Error('unauthorized');
  }

  const now = Date.now();
  const publicId = item.cloudinary?.publicId || '';
  const resourceType =
    item.cloudinary?.resourceType || (item.mediaType === 'video' ? 'video' : 'image');

  // 1) Shared-reference safety check (fails safe -> true if error)
  const sharedRefFound = publicId
    ? await checkCloudinaryPublicIdSharedRefs(
        uid,
        profile.username || item.ownerUsername,
        publicId,
        item.originalId
      )
    : false;

  // 2) Save & verify permanent backup manifest BEFORE deleting anything
  const backupId = makeSafeVaultId(item.itemType, `${item.originalId}_${now}`);
  const manifestRef = doc(db, 'users', uid, 'deletedBackups', backupId);
  const manifestDraft: DeletedBackupManifest = {
    id: backupId,
    ownerUid: uid,
    ownerUsername: profile.username || item.ownerUsername,
    itemType: item.itemType,
    originalId: item.originalId,
    title: item.title || '',
    mediaUrl: item.mediaUrl || '',
    cloudinaryPublicId: publicId || null,
    cloudinaryResourceType: publicId ? resourceType : null,
    cloudinaryDeleteStatus: 'pending_backup',
    sharedRefFound,
    userDownloadedBackup: Boolean(options?.userDownloadedBackup),
    backupCreatedAt: now,
  };
  await setDoc(manifestRef, manifestDraft);
  const verifiedManifest = await getDoc(manifestRef);
  if (!verifiedManifest.exists()) {
    throw new Error('backup_verification_failed');
  }

  // 3) Request verified, backup-gated Cloudinary deletion (only if publicId is managed)
  let cloudinaryStatus: CloudinaryDeleteStatus = 'kept';
  let cloudinaryMessage: string | undefined;
  if (publicId && publicId.startsWith('infinity_app/')) {
    const cloudRes = await requestSafeCloudinaryDelete({
      publicId,
      resourceType,
      ownerUid: uid,
      backupVerified: true,
      sharedRefFound,
    });
    cloudinaryStatus = cloudRes.status;
    cloudinaryMessage = cloudRes.message || cloudRes.error;
  }

  // 4) Remove live Firestore records
  if (item.itemType === 'reel' || item.itemType === 'post') {
    await deleteReelAndAssociatedDataFromFirebase(item.originalId, uid).catch((err) => {
      console.warn('Permanent reel/post cleanup warning:', err);
    });
  } else {
    const storyRef = doc(db, 'stories', uid);
    const storySnap = await getDoc(storyRef).catch(() => null);
    if (storySnap && storySnap.exists()) {
      const sData = storySnap.data() as StoryItem;
      const remaining = (sData.slides || []).filter((s) => s.id !== item.originalId);
      await saveStoryToFirebase({ ...sData, slides: remaining }).catch(() => {});
    }
    const userSnap = await getDoc(doc(db, 'users', uid)).catch(() => null);
    if (userSnap && userSnap.exists()) {
      const uData = userSnap.data() as Partial<UserProfile>;
      const nextArchive = (uData.storyArchive || []).filter((s) => s.id !== item.originalId);
      await setDoc(
        doc(db, 'users', uid),
        { storyArchive: nextArchive, updatedAt: now },
        { merge: true }
      ).catch(() => {});
    }
  }

  // 5) Remove from contentVault
  await deleteDoc(doc(db, 'users', uid, 'contentVault', item.id));

  return {
    success: true,
    cloudinaryStatus,
    cloudinaryMessage,
    sharedRefFound,
    backupManifestId: backupId,
  };
}

// ======================== REAL-TIME PRIVATE CHAT ========================

function toChatProfile(user: {
  uid: string;
  username: string;
  name?: string;
  avatarUrl?: string;
}): ChatParticipantProfile {
  return {
    uid: user.uid,
    username: (user.username || 'user').trim().slice(0, 60),
    name: (user.name || user.username || 'User').trim().slice(0, 80),
    avatarUrl: (user.avatarUrl || '').trim().slice(0, 500),
  };
}

export function subscribeToUserConversations(
  uid: string,
  onUpdate: (conversations: ConversationItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || cleanUid === 'guest_user') {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'conversations'),
    where('participants', 'array-contains', cleanUid),
    limit(MAX_CONVERSATIONS_LIMIT)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: ConversationItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<ConversationItem>;
        if (!Array.isArray(data?.participants) || !data.participants.includes(cleanUid)) return;
        list.push({
          id: data.id || d.id,
          participants: data.participants,
          participantUsernames: Array.isArray(data.participantUsernames)
            ? data.participantUsernames
            : [],
          participantProfiles:
            data.participantProfiles && typeof data.participantProfiles === 'object'
              ? data.participantProfiles
              : {},
          lastMessageText: typeof data.lastMessageText === 'string' ? data.lastMessageText : '',
          lastMessageSenderUid:
            typeof data.lastMessageSenderUid === 'string' ? data.lastMessageSenderUid : '',
          lastMessageAt: typeof data.lastMessageAt === 'number' ? data.lastMessageAt : 0,
          unreadBy:
            data.unreadBy && typeof data.unreadBy === 'object' ? data.unreadBy : {},
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
        });
      });
      onUpdate(sortConversationsByRecent(list));
    },
    (err) => {
      console.warn('Private conversations listener warning:', err);
      onError?.(err);
    }
  );
}

export function subscribeToConversationMessages(
  conversationId: string,
  currentUid: string,
  onUpdate: (messages: PrivateMessageItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!isValidConversationIdForUser(conversationId, currentUid)) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(MAX_MESSAGES_LIMIT)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: PrivateMessageItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<PrivateMessageItem>;
        if (!data?.text || !data?.senderUid) return;
        list.push({
          id: data.id || d.id,
          conversationId: data.conversationId || conversationId,
          senderUid: data.senderUid,
          senderUsername: data.senderUsername || 'user',
          recipientUid: data.recipientUid || '',
          text: data.text,
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
          readAt: typeof data.readAt === 'number' ? data.readAt : null,
        });
      });
      list.reverse();
      onUpdate(list);
    },
    (err) => {
      console.warn('Private messages listener warning:', err);
      onError?.(err);
    }
  );
}

export async function sendPrivateMessageInFirebase(params: {
  sender: UserProfile;
  recipient: {
    uid: string;
    username: string;
    name?: string;
    avatarUrl?: string;
  };
  text: string;
  blockedAllSet?: Set<string>;
}): Promise<{ conversationId: string; message: PrivateMessageItem }> {
  const { sender, recipient, text, blockedAllSet } = params;
  const authUid = (auth.currentUser?.uid || sender.uid || '').trim();

  const check = canSendPrivateMessage({
    senderUid: authUid,
    senderIsGuest: sender.isGuest,
    recipientUid: recipient.uid,
    recipientUsername: recipient.username,
    text,
    blockedAllSet,
  });
  if (!check.ok || !check.cleanText) {
    throw new Error(check.reason || 'मैसेज नहीं भेजा जा सका।');
  }

  const senderUid = authUid;
  const recipientUid = recipient.uid.trim();
  const conversationId = buildConversationId(senderUid, recipientUid);
  const participants = [senderUid, recipientUid].sort();
  const now = Date.now();
  const randomPart = Math.random().toString(36).slice(2, 10);
  const messageId = `msg_${now}_${randomPart}`;

  const convRef = doc(db, 'conversations', conversationId);
  const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);

  const existingSnap = await getDoc(convRef);
  const senderProfile = toChatProfile({
    uid: senderUid,
    username: sender.username,
    name: sender.name,
    avatarUrl: sender.avatarUrl,
  });
  const recipientProfile = toChatProfile({
    uid: recipientUid,
    username: recipient.username,
    name: recipient.name,
    avatarUrl: recipient.avatarUrl,
  });

  const messageDoc: PrivateMessageItem = {
    id: messageId,
    conversationId,
    senderUid,
    senderUsername: senderProfile.username,
    recipientUid,
    text: check.cleanText,
    createdAt: now,
    readAt: null,
  };

  const previewText = check.cleanText.slice(0, 1000);
  const batch = writeBatch(db);

  if (!existingSnap.exists()) {
    const newConv: ConversationItem = {
      id: conversationId,
      participants,
      participantUsernames: [senderProfile.username, recipientProfile.username],
      participantProfiles: {
        [senderUid]: senderProfile,
        [recipientUid]: recipientProfile,
      },
      lastMessageText: previewText,
      lastMessageSenderUid: senderUid,
      lastMessageAt: now,
      unreadBy: {
        [senderUid]: 0,
        [recipientUid]: 1,
      },
      createdAt: now,
      updatedAt: now,
    };
    batch.set(convRef, newConv);
  } else {
    const prevData = existingSnap.data() as Partial<ConversationItem>;
    const prevUnread =
      prevData?.unreadBy && typeof prevData.unreadBy[recipientUid] === 'number'
        ? Math.max(0, prevData.unreadBy[recipientUid])
        : 0;
    const prevProfiles =
      prevData?.participantProfiles && typeof prevData.participantProfiles === 'object'
        ? prevData.participantProfiles
        : {};
    batch.update(convRef, {
      lastMessageText: previewText,
      lastMessageSenderUid: senderUid,
      lastMessageAt: now,
      unreadBy: {
        [senderUid]: 0,
        [recipientUid]: prevUnread + 1,
      },
      participantProfiles: {
        ...prevProfiles,
        [senderUid]: senderProfile,
        [recipientUid]: recipientProfile,
      },
      updatedAt: now,
    });
  }

  batch.set(msgRef, messageDoc);
  await batch.commit();

  // Send real-time message notification to recipient (skips blocked users upstream & checks recipient preferences)
  void createUserNotificationInFirebase({
    type: 'message',
    actor: { ...sender, uid: senderUid },
    targetUsername: recipientProfile.username,
    targetUid: recipientUid,
    commentText: check.cleanText.slice(0, 120),
    targetType: 'message',
    sourceId: messageId,
  });

  return { conversationId, message: messageDoc };
}

export async function markConversationReadInFirebase(params: {
  conversation: ConversationItem;
  currentUid: string;
  unreadIncomingMessageIds?: string[];
}): Promise<void> {
  const { conversation, currentUid, unreadIncomingMessageIds = [] } = params;
  if (!isValidConversationIdForUser(conversation.id, currentUid)) return;
  const myUnread = conversation.unreadBy?.[currentUid] || 0;
  if (myUnread <= 0 && unreadIncomingMessageIds.length === 0) return;

  const now = Date.now();
  const batch = writeBatch(db);
  let hasWrites = false;

  if (myUnread > 0) {
    const nextUnreadBy: Record<string, number> = {};
    for (const p of conversation.participants) {
      nextUnreadBy[p] = p === currentUid ? 0 : Math.max(0, conversation.unreadBy?.[p] || 0);
    }
    batch.update(doc(db, 'conversations', conversation.id), {
      unreadBy: nextUnreadBy,
      updatedAt: now,
    });
    hasWrites = true;
  }

  for (const msgId of unreadIncomingMessageIds.slice(0, 50)) {
    batch.update(doc(db, 'conversations', conversation.id, 'messages', msgId), {
      readAt: now,
    });
    hasWrites = true;
  }

  if (hasWrites) {
    await batch.commit().catch((err) => {
      console.warn('Mark conversation read warning:', err);
    });
  }
}

export async function checkConversationExistsInFirebase(
  uidA: string,
  uidB: string
): Promise<boolean> {
  try {
    const convId = buildConversationId(uidA, uidB);
    const snap = await getDoc(doc(db, 'conversations', convId));
    return snap.exists();
  } catch {
    return false;
  }
}

// ======================== PRIVACY CONTROLS & REAL-TIME PRESENCE ========================

export async function saveUserPrivacySettingsInFirebase(
  profile: UserProfile,
  rawSettings: Partial<PrivacySettings>
): Promise<{ settings: PrivacySettings; approvedCount: number }> {
  const uid = (profile.uid || '').trim();
  const cleanUsername = (profile.username || '').trim();
  const settings = normalizePrivacySettings(rawSettings, Boolean(profile.isPrivate));

  if (!uid || profile.isGuest || uid === 'guest_user' || !cleanUsername) {
    return { settings, approvedCount: 0 };
  }

  const now = Date.now();
  const wasPrivate = Boolean(profile.isPrivate || profile.privacySettings?.requireFollowApproval);
  const nextIsPrivate = Boolean(settings.requireFollowApproval);

  await setDoc(
    doc(db, 'users', uid),
    {
      username: cleanUsername,
      isPrivate: nextIsPrivate,
      privacySettings: settings,
      updatedAt: now,
    },
    { merge: true }
  );

  if (cleanUsername !== uid) {
    await setDoc(
      doc(db, 'users', cleanUsername),
      {
        username: cleanUsername,
        isPrivate: nextIsPrivate,
        privacySettings: settings,
        updatedAt: now,
      },
      { merge: true }
    ).catch(() => {});
  }

  invalidateUserProfileCache(uid);
  invalidateUserProfileCache(cleanUsername);

  // Immediately mirror privacy toggles into /presence/{uid}
  await updateUserPresenceInFirebase({
    uid,
    username: cleanUsername,
    isOnline: true,
    privacy: settings,
  }).catch(() => {});

  // If user turned off private/approval mode, auto-approve existing pending follow requests
  let approvedCount = 0;
  if (wasPrivate && !nextIsPrivate) {
    const res = await updateAccountPrivacyInFirebase(
      { ...profile, isPrivate: nextIsPrivate },
      false
    ).catch(() => ({ approvedCount: 0 }));
    approvedCount = res.approvedCount;
  }

  return { settings, approvedCount };
}

export async function updateUserPresenceInFirebase(params: {
  uid: string;
  username: string;
  isOnline: boolean;
  privacy: PrivacySettings;
}): Promise<void> {
  const uid = (auth.currentUser?.uid || params.uid || '').trim();
  if (!uid || uid === 'guest_user') return;
  if (auth.currentUser && auth.currentUser.uid !== uid) return;

  const payload = buildPresencePayload({
    uid,
    username: params.username,
    isOnline: params.isOnline,
    privacy: params.privacy,
    nowMs: Date.now(),
  });

  await setDoc(doc(db, 'presence', uid), payload);
}

export function subscribeToUserPresence(
  targetUid: string,
  onUpdate: (presence: UserPresence | null) => void
): () => void {
  const cleanUid = (targetUid || '').trim();
  if (!cleanUid || cleanUid === 'guest_user' || !auth.currentUser) {
    onUpdate(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'presence', cleanUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data() as Partial<UserPresence>;
      onUpdate({
        uid: data.uid || cleanUid,
        username: data.username || '',
        isOnline: Boolean(data.isOnline),
        lastSeenAt: typeof data.lastSeenAt === 'number' ? data.lastSeenAt : 0,
        showOnlineStatus: Boolean(data.showOnlineStatus),
        showLastSeen: Boolean(data.showLastSeen),
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
      });
    },
    () => {
      // Permission denied is expected if target hid both online status and last seen
      onUpdate(null);
    }
  );
}

export interface RestrictedVisibilityMap {
  followersOnlyUsernames: string[];
  onlyMeUsernames: string[];
}

export function subscribeToRestrictedVisibilityUsers(
  onUpdate: (map: RestrictedVisibilityMap) => void
): () => void {
  const postsRestricted = new Map<string, string>();
  const profileRestricted = new Map<string, string>();

  const emit = () => {
    const followersOnly = new Set<string>();
    const onlyMe = new Set<string>();
    const apply = (uname: string, level: string) => {
      if (!uname) return;
      if (level === 'only_me') {
        onlyMe.add(uname);
        followersOnly.delete(uname);
      } else if (level === 'followers' && !onlyMe.has(uname)) {
        followersOnly.add(uname);
      }
    };
    postsRestricted.forEach((level, uname) => apply(uname, level));
    profileRestricted.forEach((level, uname) => apply(uname, level));
    onUpdate({
      followersOnlyUsernames: Array.from(followersOnly),
      onlyMeUsernames: Array.from(onlyMe),
    });
  };

  const unsubPosts = onSnapshot(
    query(
      collection(db, 'users'),
      where('privacySettings.postsVisibility', 'in', ['followers', 'only_me']),
      limit(500)
    ),
    (snap) => {
      postsRestricted.clear();
      snap.forEach((d) => {
        const data = d.data() as Partial<UserProfile>;
        const uname = (data?.username || '').trim();
        const level = data?.privacySettings?.postsVisibility;
        if (uname && (level === 'followers' || level === 'only_me')) {
          postsRestricted.set(uname, level);
        }
      });
      emit();
    },
    (err) => console.warn('Posts visibility listener warning:', err)
  );

  const unsubProfiles = onSnapshot(
    query(
      collection(db, 'users'),
      where('privacySettings.profileVisibility', 'in', ['followers', 'only_me']),
      limit(500)
    ),
    (snap) => {
      profileRestricted.clear();
      snap.forEach((d) => {
        const data = d.data() as Partial<UserProfile>;
        const uname = (data?.username || '').trim();
        const level = data?.privacySettings?.profileVisibility;
        if (uname && (level === 'followers' || level === 'only_me')) {
          profileRestricted.set(uname, level);
        }
      });
      emit();
    },
    (err) => console.warn('Profile visibility listener warning:', err)
  );

  return () => {
    unsubPosts();
    unsubProfiles();
  };
}

// ======================== SMART REELS RECOMMENDATION PERSISTENCE ========================

export async function getRecommendationProfileFromFirebase(
  uid: string
): Promise<RecommendationProfile> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid || cleanUid === 'guest_user') {
    return createEmptyRecommendationProfile('guest_user');
  }

  return dedupeInFlight(`rec_profile:${cleanUid}`, async () => {
    try {
      const snap = await getDoc(doc(db, 'users', cleanUid, 'recommendation', 'profile'));
      if (snap.exists()) {
        return normalizeRecommendationProfile(
          snap.data() as Partial<RecommendationProfile>,
          cleanUid
        );
      }
    } catch (err) {
      console.warn('Failed to fetch recommendation profile from Firebase:', err);
    }
    return createEmptyRecommendationProfile(cleanUid);
  });
}

export async function saveRecommendationProfileInFirebase(
  profile: RecommendationProfile
): Promise<void> {
  const uid = (auth.currentUser?.uid || profile.uid || '').trim();
  if (!uid || uid === 'guest_user') return;

  const normalized = normalizeRecommendationProfile({ ...profile, uid }, uid, Date.now());
  try {
    await setDoc(doc(db, 'users', uid, 'recommendation', 'profile'), normalized);
  } catch (err) {
    console.warn('Failed to save recommendation profile to Firebase:', err);
  }
}

export async function incrementReelShareInFirebase(
  reelId: string,
  currentSharesCount?: number
): Promise<number | null> {
  const cleanId = (reelId || '').trim();
  if (!cleanId) return null;

  try {
    const reelRef = doc(db, 'reels', cleanId);
    const now = Date.now();

    const nextCount = await runTransaction(db, async (tx) => {
      const snap = await tx.get(reelRef);
      if (!snap.exists()) return null;

      const existingCount = (snap.data() as Partial<ReelItem>)?.sharesCount;
      const base =
        typeof existingCount === 'number' && Number.isFinite(existingCount) && existingCount >= 0
          ? Math.floor(existingCount)
          : typeof currentSharesCount === 'number' && Number.isFinite(currentSharesCount) && currentSharesCount >= 0
          ? Math.floor(currentSharesCount)
          : 0;
      const updated = base + 1;

      tx.update(reelRef, {
        sharesCount: updated,
        shares: formatCompactEngagementCount(updated),
        updatedAt: now,
      });
      return updated;
    });

    return nextCount;
  } catch (err) {
    console.warn('Failed to increment reel share count in Firebase:', err);
    return null;
  }
}






