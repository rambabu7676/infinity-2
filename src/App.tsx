import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  MessageCircle,
  Bell,
  Search,
  Home as HomeIcon,
  User as UserIcon,
  CircleUser,
  Play,
  Upload,
  Smartphone,
  Monitor,
  Eye,
  Plus,
  Sparkles,
  Clapperboard,
  PlusSquare
} from 'lucide-react';
import { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { ActiveTab, AppLanguage, ChatParticipantProfile, CreateMode, DailyVideoUploadStats, FeedType, ProfileHighlight, ReelComment, ReelItem, RecommendationProfile, RecommendationSignalEvent, RewardsOfferConfig, StoryItem, StorySlide, UserProfile, NotificationItem, NotificationSettings, PrivacySettings, BlockedUserEntry, MutedUserEntry, RestrictedUserEntry, FollowListUser, FollowRequestItem } from './types';
import { useLanguage } from './i18n/LanguageContext';
import { translations } from './i18n/translations';
import { getActiveThemeColorHex, getEffectiveBadgeStatus } from './utils/theme';
import { loadSearchHistory } from './utils/discovery';
import {
  applyRecommendationSignal,
  createEmptyRecommendationProfile,
  rankReelsForYou,
} from './utils/recommendations';
import {
  computeTotalUnreadNotificationCount,
  isNotificationCategoryEnabled,
  mergeAndSortNotifications,
  normalizeNotificationSettings,
} from './utils/notifications';
import { HomeFeedView } from './components/HomeFeedView';
import { ExploreView } from './components/ExploreView';
import { ShareSheetModal } from './components/ShareSheetModal';
import { SpinWheelModal } from './components/SpinWheelModal';
import { ReelViewerModal } from './components/ReelViewerModal';
import { CameraCreateView } from './components/CameraCreateView';
import { ProfileView } from './components/ProfileView';
import { SettingsModal } from './components/SettingsModal';
import { ArchiveAndDeletedModal } from './components/ArchiveAndDeletedModal';
import { VideoUploadModal } from './components/VideoUploadModal';
import { StoryViewerModal } from './components/StoryViewerModal';
import { StoryCreateModal } from './components/StoryCreateModal';
import { AuthModal } from './components/AuthModal';
import { MessagesModal, NotificationsModal, SearchModal } from './components/HeaderModals';
import { SmartImage } from './components/SmartImage';
import confetti from 'canvas-confetti';
import { playClickSound, playLikePop, playWinChime } from './utils/audio';
import {
  uploadMediaToCloudinary,
  readVideoDurationSeconds,
  MAX_VIDEO_SIZE_BYTES,
  MAX_REEL_DURATION_SECONDS,
  getVideoTooLargeMessage,
  formatUploadErrorMessage,
  isValidCloudinaryMediaUrl,
  isDisallowedLocalMediaUrl,
  getCloudinaryVideoThumbnailUrl,
} from './utils/cloudinary';
import { RefreshResultStatus } from './hooks/usePullToRefresh';
import {
  saveReelToFirebase,
  getReelsFromFirebase,
  refreshReelsFromFirebase,
  saveStoryToFirebase,
  archiveUserStorySlideInFirebase,
  subscribeToStoriesFromFirebase,
  markStorySeenInFirebase,
  getSeenStoriesFromFirebase,
  recordStoryViewInFirebase,
  pruneOwnerExpiredStoriesInFirebase,
  saveUserHighlightsToFirebase,
  filterActiveStorySlides,
  getLatestSlideTimestamp,
  STORY_TTL_MS,
  savePostToFirebase,
  saveUserProfileToFirebase,
  saveUserDiamondsToFirebase,
  sendTestDiamondsToCreatorInFirebase,
  getUserProfileFromFirebase,
  updateUserProfileDetailsInFirebase,
  reportReelInFirebase,
  toggleReelLikeInFirebase,
  toggleReelDislikeInFirebase,
  toggleSavedReelInFirebase,
  toggleFollowUserInFirebase,
  getUserInteractionsFromFirebase,
  saveReelCommentToFirebase,
  getAllReelsCommentsFromFirebase,
  subscribeToReelComments,
  toggleCommentLikeInFirebase,
  deleteReelCommentFromFirebase,
  getReelsByIdsFromFirebase,
  createUserNotificationInFirebase,
  notifyMentionedUsersInFirebase,
  subscribeToUserNotifications,
  subscribeToUnreadNotifications,
  getOlderNotificationsPageFromFirebase,
  markNotificationReadInFirebase,
  markAllNotificationsReadInFirebase,
  saveUserNotificationSettingsInFirebase,
  CreatorLikeContentItem,
  subscribeToCreatorLikesInFirebase,
  deactivateUserAccountInFirebase,
  reactivateUserAccountInFirebase,
  scheduleAccountDeletionInFirebase,
  cancelAccountDeletionInFirebase,
  permanentlyDeleteUserAccountInFirebase,
  blockUserInFirebase,
  unblockUserInFirebase,
  subscribeToUserBlockedList,
  subscribeToBlockedByUsers,
  muteUserInFirebase,
  unmuteUserInFirebase,
  subscribeToUserMutedList,
  restrictUserInFirebase,
  unrestrictUserInFirebase,
  subscribeToUserRestrictedList,
  submitSafetyReportInFirebase,
  subscribeToUserFollowCounts,
  resolveFullUserProfileForNavigation,
  updateReelCaptionInFirebase,
  updateUserPostsCountInFirebase,
  saveUserLanguageToFirebase,
  subscribeToPrivateUsernames,
  subscribeToUserFollowing,
  subscribeToIncomingFollowRequests,
  subscribeToSentFollowRequests,
  sendFollowRequestInFirebase,
  cancelFollowRequestInFirebase,
  acceptFollowRequestInFirebase,
  declineFollowRequestInFirebase,
  removeFollowerInFirebase,
  moveReelOrPostToVaultInFirebase,
  moveStorySlideToVaultInFirebase,
  updateAccountPrivacyInFirebase,
  saveUserPrivacySettingsInFirebase,
  updateUserPresenceInFirebase,
  subscribeToRestrictedVisibilityUsers,
  getRecommendationProfileFromFirebase,
  saveRecommendationProfileInFirebase,
  incrementReelShareInFirebase,
  getDailyVideoUploadsFromFirebase,
  recordDailyVideoUploadInFirebase,
  normalizeDailyVideoUploadStats,
} from './firebase/services';
import {
  PRESENCE_HEARTBEAT_MS,
  normalizePrivacySettings,
} from './utils/privacy';
import {
  MAX_HASHTAGS,
  HASHTAG_LIMIT_ERROR_MESSAGE,
  countHashtags,
  enforceHashtagLimit,
} from './utils/hashtags';
import { auth } from './firebase/config';
import {
  subscribeToAuthState,
  fetchUserProfile,
  logOutUser,
  createGuestProfile,
  reauthenticateWithGoogleForAccountAction,
  deleteFirebaseAuthUserIfSignedIn,
  isGoogleReauthInProgress,
  isPhoneAuthRegistrationInProgress,
} from './firebase/authService';
import {
  syncServerTimeOffset,
  getSyncedNowMs,
  getOrInitRewardsConfig,
  subscribeToRewardsConfig,
  ensureUserReferralCodeInFirebase,
  reconcileExpiredBadges,
  subscribeToUserProfileDoc,
  DEFAULT_REWARDS_CONFIG,
} from './firebase/referralRewardsService';

export default function App() {
  const { language, setLanguage, t } = useLanguage();
  const languageRef = useRef<AppLanguage>(language);
  languageRef.current = language;
  const userChangedLanguageLocallyRef = useRef<boolean>(false);
  const syncedLangUidRef = useRef<string | null>(null);

  // Navigation & Screen States
  const MAIN_SWIPE_TABS: readonly ('Home' | 'Create' | 'Profile')[] = ['Home', 'Create', 'Profile'];
  const [activeTab, setActiveTab] = useState<ActiveTab>('Home'); // Home | Search | Create | Reels | Profile
  const [pageSlideDirection, setPageSlideDirection] = useState<'forward' | 'backward' | null>(null);
  const [isCameraRecording, setIsCameraRecording] = useState(false);
  const pageSwipeTouchRef = useRef<{ startX: number; startY: number; blocked: boolean } | null>(null);
  const [feedType, setFeedType] = useState<FeedType>('ForYou'); // ForYou | Following
  const [createMode, setCreateMode] = useState<CreateMode>('Reel'); // Post | Reel | Live

  // View Layout Mode (Mobile Device Frame vs Wide Responsive)
  const [isMobileFrame, setIsMobileFrame] = useState(true);

  // Modals & Selected Items
  const [selectedVideo, setSelectedVideo] = useState<ReelItem | null>(null);
  const [shareSheetReel, setShareSheetReel] = useState<ReelItem | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [vaultModalMode, setVaultModalMode] = useState<'archived' | 'deleted'>('archived');
  const [spinModalVisible, setSpinModalVisible] = useState(false);
  const spinSourceRef = useRef<'reel_gift' | 'other'>('other');
  const [videoUploadModalVisible, setVideoUploadModalVisible] = useState(false);
  const [messagesVisible, setMessagesVisible] = useState(false);
  const [messagesInitialPeer, setMessagesInitialPeer] = useState<ChatParticipantProfile | null>(null);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<NotificationItem[]>([]);
  const [olderNotifications, setOlderNotifications] = useState<NotificationItem[]>([]);
  const [notificationsCursor, setNotificationsCursor] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [notificationsHasMore, setNotificationsHasMore] = useState(false);
  const [loadingOlderNotifications, setLoadingOlderNotifications] = useState(false);
  const notificationsCursorSeededRef = useRef(false);
  const [openCommentsOnReelOpen, setOpenCommentsOnReelOpen] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserEntry[]>([]);
  const [blockedByUsernames, setBlockedByUsernames] = useState<string[]>([]);
  const [mutedUsers, setMutedUsers] = useState<MutedUserEntry[]>([]);
  const [restrictedUsers, setRestrictedUsers] = useState<RestrictedUserEntry[]>([]);
  const [privateUsernames, setPrivateUsernames] = useState<string[]>([]);
  const [followersOnlyUsernames, setFollowersOnlyUsernames] = useState<string[]>([]);
  const [onlyMeUsernames, setOnlyMeUsernames] = useState<string[]>([]);
  const [incomingFollowRequests, setIncomingFollowRequests] = useState<FollowRequestItem[]>([]);
  const [sentFollowRequestUsernames, setSentFollowRequestUsernames] = useState<string[]>([]);
  const [privacyUpdating, setPrivacyUpdating] = useState(false);
  const [recommendationProfile, setRecommendationProfile] = useState<RecommendationProfile>(() =>
    createEmptyRecommendationProfile('guest_user')
  );
  const recommendationProfileRef = useRef<RecommendationProfile>(recommendationProfile);
  recommendationProfileRef.current = recommendationProfile;
  const recommendationDirtyRef = useRef(false);
  const recommendationFlushTimerRef = useRef<number | null>(null);
  const sessionSeenReelIdsRef = useRef<Set<string>>(new Set());
  const [recommendationRankTick, setRecommendationRankTick] = useState(0);
  const viewerReelsSnapshotRef = useRef<ReelItem[] | null>(null);
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchInitialUser, setSearchInitialUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [hasEnteredApp, setHasEnteredApp] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [rewardsConfig, setRewardsConfig] = useState<RewardsOfferConfig>(DEFAULT_REWARDS_CONFIG);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const [openSettingsToBadgesRewards, setOpenSettingsToBadgesRewards] = useState<boolean>(false);
  const [openSettingsToNotifications, setOpenSettingsToNotifications] = useState<boolean>(false);

  // Creator All Likes real-time list from Firebase (reels + posts)
  const [firebaseCreatorLikeItems, setFirebaseCreatorLikeItems] = useState<CreatorLikeContentItem[]>([]);

  // Story System States (Real Firebase stories only — no mock stories)
  const [firebaseStories, setFirebaseStories] = useState<StoryItem[]>([]);
  const [seenStoriesMap, setSeenStoriesMap] = useState<Record<string, number>>({});
  const [storyNowTick, setStoryNowTick] = useState<number>(() => Date.now());
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [storyCreateOpen, setStoryCreateOpen] = useState(false);
  const storyGalleryInputRef = useRef<HTMLInputElement>(null);
  const isUploadingDirectStoryRef = useRef(false);
  const [isUploadingDirectStory, setIsUploadingDirectStory] = useState(false);
  const [directStoryUploadProgress, setDirectStoryUploadProgress] = useState(0);

  // Notification Toast State
  const [toastMessage, setToastMessage] = useState<{ title: string; desc: string } | null>(null);

  // Empty Profile Template (cleared on initial unauthenticated load & on logout)
  const EMPTY_PROFILE: UserProfile = {
    uid: undefined,
    email: undefined,
    phone: undefined,
    name: '',
    username: '',
    postsCount: 0,
    followers: 0,
    following: 0,
    isBlueTick: false,
    isPremium: false,
    referralCode: '',
    successfulReferrals: 0,
    dailyFollows: 0,
    avatarUrl: '',
    bio: '',
    isPrivate: false,
    totalLikes: 0,
    totalViews: 0,
    diamonds: 0,
    followingList: [],
    isGuest: false,
  };

  // User Profile Data (starts empty until user logs in or chooses Guest)
  const [userProfile, setUserProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const userProfileRef = useRef<UserProfile>(userProfile);
  userProfileRef.current = userProfile;

  const handleChangeLanguage = (nextLang: AppLanguage) => {
    userChangedLanguageLocallyRef.current = true;
    setLanguage(nextLang);
    const current = userProfileRef.current;
    if (!current.isGuest && current.uid && current.uid !== 'guest_user') {
      const updated = { ...current, preferredLanguage: nextLang };
      setUserProfile((prev) =>
        prev.uid === current.uid && !prev.isGuest
          ? { ...prev, preferredLanguage: nextLang }
          : prev
      );
      void saveUserLanguageToFirebase(updated, nextLang);
    }
  };

  const syncLanguageAfterSignIn = (resolvedProfile: UserProfile): UserProfile => {
    const uid = resolvedProfile.uid;
    if (!uid || resolvedProfile.isGuest || uid === 'guest_user') {
      return resolvedProfile;
    }

    if (syncedLangUidRef.current === uid) {
      return {
        ...resolvedProfile,
        preferredLanguage: languageRef.current,
      };
    }

    syncedLangUidRef.current = uid;

    if (userChangedLanguageLocallyRef.current) {
      userChangedLanguageLocallyRef.current = false;
      const chosenLang = languageRef.current;
      const updated = { ...resolvedProfile, preferredLanguage: chosenLang };
      void saveUserLanguageToFirebase(updated, chosenLang);
      return updated;
    }

    const dbLang = resolvedProfile.preferredLanguage;
    if (dbLang === 'hi' || dbLang === 'en') {
      setLanguage(dbLang);
      return resolvedProfile;
    }

    const activeLang = languageRef.current;
    const updated = { ...resolvedProfile, preferredLanguage: activeLang };
    void saveUserLanguageToFirebase(updated, activeLang);
    return updated;
  };

  const [diamonds, setDiamonds] = useState(0);
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [reelsHydratedFromDb, setReelsHydratedFromDb] = useState(false);
  const reelsRef = useRef<ReelItem[]>(reels);
  reelsRef.current = reels;
  const reelLikeInFlightRef = useRef<Set<string>>(new Set());
  const commentLikeInFlightRef = useRef<Set<string>>(new Set());
  const commentDeleteInFlightRef = useRef<Set<string>>(new Set());
  const shareInFlightRef = useRef<Set<string>>(new Set());
  const recordedStorySlideViewsRef = useRef<Set<string>>(new Set());
  const prunedStoryUidRef = useRef<string | null>(null);
  const syncedPostsCountUidRef = useRef<string | null>(null);

  // Sync Firebase Auth state and track auth readiness before attaching Firestore listeners
  useEffect(() => {
    let isMounted = true;
    void auth.authStateReady().finally(() => {
      if (isMounted) setAuthReady(true);
    });

    // Listen for Firebase Auth user state changes
    const unsubscribe = subscribeToAuthState(async (user) => {
      if (isMounted) setAuthReady(true);
      if (isGoogleReauthInProgress() || isPhoneAuthRegistrationInProgress()) {
        return;
      }
      if (user) {
        try {
          const profile = await fetchUserProfile(user.uid);
          const fallbackUsername = (user.email?.split('@')[0] || `user_${user.uid.slice(0, 6)}`)
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '');

          const candidateProfile: UserProfile = profile
            ? {
                ...EMPTY_PROFILE,
                ...profile,
                uid: user.uid,
                email: user.email || profile.email,
                postsCount: Math.max(0, profile.postsCount ?? 0),
                followers: Math.max(0, profile.followers ?? 0),
                following: Math.max(0, profile.following ?? 0),
                successfulReferrals: Math.max(0, profile.successfulReferrals ?? 0),
                totalLikes: Math.max(0, profile.totalLikes ?? 0),
                totalViews: Math.max(0, profile.totalViews ?? 0),
                diamonds: Math.max(0, profile.diamonds ?? 0),
                isBlueTick: Boolean(profile.isBlueTick),
                isPremium: Boolean(profile.isPremium),
              }
            : {
                ...EMPTY_PROFILE,
                uid: user.uid,
                email: user.email || undefined,
                name: user.displayName || fallbackUsername,
                username: fallbackUsername,
                avatarUrl:
                  user.photoURL ||
                  `https://api.dicebear.com/7.x/avataaars/svg?seed=${fallbackUsername}`,
              };

          const resolved = await resolveAccountStatusOnSignIn(candidateProfile);
          if (resolved.action === 'deleted') {
            return;
          }

          const langSyncedProfile = syncLanguageAfterSignIn(resolved.profile);
          const withReferralCode = await ensureUserReferralCodeInFirebase(langSyncedProfile);
          const finalSyncedProfile = await reconcileExpiredBadges(withReferralCode, getSyncedNowMs());
          setUserProfile(finalSyncedProfile);
          setDiamonds(
            finalSyncedProfile.isGuest ? 0 : Math.max(0, finalSyncedProfile.diamonds ?? 0)
          );
          setHasEnteredApp(true);
          setAuthModalOpen(false);
          if (resolved.toastTitle && resolved.toastDesc) {
            showToast(resolved.toastTitle, resolved.toastDesc);
          }
        } catch (err) {
          console.warn('Could not sync user profile on auth change:', err);
          setUserProfile((prev) => ({
            ...prev,
            uid: user.uid,
            email: user.email || undefined,
          }));
          setHasEnteredApp(true);
          setAuthModalOpen(false);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Sync server time offset on mount
  useEffect(() => {
    let mounted = true;
    void syncServerTimeOffset().then((offset) => {
      if (mounted) setServerTimeOffsetMs(offset);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Load & subscribe to real-time launch offer config once Auth is ready and user enters the app
  useEffect(() => {
    if (!authReady || !hasEnteredApp) return;
    let mounted = true;
    void getOrInitRewardsConfig().then((cfg) => {
      if (mounted) setRewardsConfig(cfg);
    });
    const unsubCfg = subscribeToRewardsConfig((cfg) => {
      if (mounted) setRewardsConfig(cfg);
    });
    return () => {
      mounted = false;
      unsubCfg();
    };
  }, [authReady, hasEnteredApp]);

  // Keep referral & badge progress synced in real time while signed in
  useEffect(() => {
    const uid = userProfile.uid;
    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      return;
    }
    const unsub = subscribeToUserProfileDoc(uid, (patch) => {
      if (typeof patch.diamonds === 'number') {
        const syncedDiamonds = Math.max(0, Math.floor(patch.diamonds));
        setDiamonds(syncedDiamonds);
      }
      setUserProfile((prev) => {
        if (prev.uid !== uid || prev.isGuest) return prev;
        const merged: UserProfile = {
          ...prev,
          diamonds:
            typeof patch.diamonds === 'number'
              ? Math.max(0, Math.floor(patch.diamonds))
              : prev.diamonds,
          lastGiftSpinAt:
            typeof patch.lastGiftSpinAt === 'number' && Number.isFinite(patch.lastGiftSpinAt)
              ? Math.max(0, Math.floor(patch.lastGiftSpinAt))
              : prev.lastGiftSpinAt,
          referralCode: typeof patch.referralCode === 'string' && patch.referralCode ? patch.referralCode : prev.referralCode,
          successfulReferrals:
            typeof patch.successfulReferrals === 'number'
              ? Math.max(0, patch.successfulReferrals)
              : prev.successfulReferrals,
          totalLifetimeReferrals:
            typeof patch.totalLifetimeReferrals === 'number'
              ? Math.max(0, patch.totalLifetimeReferrals)
              : prev.totalLifetimeReferrals,
          referredBy: typeof patch.referredBy === 'string' ? patch.referredBy : prev.referredBy,
          referredByCode: typeof patch.referredByCode === 'string' ? patch.referredByCode : prev.referredByCode,
          isBlueTick: typeof patch.isBlueTick === 'boolean' ? patch.isBlueTick : prev.isBlueTick,
          isPremium: typeof patch.isPremium === 'boolean' ? patch.isPremium : prev.isPremium,
          blueBadgeActivatedAt:
            typeof patch.blueBadgeActivatedAt === 'number'
              ? patch.blueBadgeActivatedAt
              : prev.blueBadgeActivatedAt,
          blueBadgeExpiresAt:
            typeof patch.blueBadgeExpiresAt === 'number'
              ? patch.blueBadgeExpiresAt
              : prev.blueBadgeExpiresAt,
          premiumActivatedAt:
            typeof patch.premiumActivatedAt === 'number'
              ? patch.premiumActivatedAt
              : prev.premiumActivatedAt,
          premiumBadgeExpiresAt:
            typeof patch.premiumBadgeExpiresAt === 'number'
              ? patch.premiumBadgeExpiresAt
              : prev.premiumBadgeExpiresAt,
          blueBadgeClaimCount:
            typeof patch.blueBadgeClaimCount === 'number'
              ? patch.blueBadgeClaimCount
              : prev.blueBadgeClaimCount,
          premiumBadgeClaimCount:
            typeof patch.premiumBadgeClaimCount === 'number'
              ? patch.premiumBadgeClaimCount
              : prev.premiumBadgeClaimCount,
          badgeExpiryDate:
            typeof patch.badgeExpiryDate === 'number'
              ? patch.badgeExpiryDate
              : prev.badgeExpiryDate,
        };
        return merged;
      });
    });
    return () => unsub();
  }, [userProfile.uid, userProfile.isGuest]);

  // Load saved Reels from Firebase once Auth is ready and the user has entered the app
  useEffect(() => {
    if (!authReady || !hasEnteredApp) return;
    let isCancelled = false;

    const initFirebaseData = async () => {
      try {
        const savedReels = await getReelsFromFirebase();
        if (isCancelled) return;

        if (savedReels && savedReels.length > 0) {
          setReels((prev) => {
            const sanitizedSaved = savedReels.map((r) => ({
              ...r,
              isLiked: false,
              isDisliked: false,
              isSaved: false,
              isFollowing: false,
            }));
            const savedIds = new Set(sanitizedSaved.map((r) => r.id));
            const remaining = prev.filter((r) => !savedIds.has(r.id));
            return [...sanitizedSaved, ...remaining];
          });
        }
      } catch (err) {
        console.warn('Could not load data from Firebase:', err);
      } finally {
        if (!isCancelled) {
          setReelsHydratedFromDb(true);
        }
      }
    };

    void initFirebaseData();
    return () => {
      isCancelled = true;
    };
  }, [authReady, hasEnteredApp]);

  // Load user's Likes, Saved reels, and Following list from Firebase subcollections
  useEffect(() => {
    const uid = userProfile.uid;
    if (!uid || userProfile.isGuest) return;

    let isCancelled = false;
    const loadUserInteractions = async () => {
      const currentReelIds = reelsRef.current.map((r) => r.id);
      const { likedReelIds, savedReelIds, dislikedReelIds, followingUsernames } =
        await getUserInteractionsFromFirebase(uid, currentReelIds);

      if (isCancelled) return;

      const followingSet = new Set(followingUsernames);
      const existingIds = new Set(reelsRef.current.map((r) => r.id));
      const missingSavedIds = Array.from(savedReelIds).filter((id) => !existingIds.has(id));
      const extraSavedReels =
        missingSavedIds.length > 0 ? await getReelsByIdsFromFirebase(missingSavedIds) : [];

      if (isCancelled) return;

      setReels((prev) => {
        const updatedPrev = prev.map((r) => ({
          ...r,
          isLiked: likedReelIds.has(r.id),
          isDisliked: dislikedReelIds.has(r.id),
          isSaved: savedReelIds.has(r.id),
          isFollowing: followingSet.has(r.user),
        }));
        if (extraSavedReels.length === 0) return updatedPrev;
        const prevIds = new Set(updatedPrev.map((r) => r.id));
        const normalizedExtra = extraSavedReels
          .filter((r) => !prevIds.has(r.id))
          .map((r) => ({
            ...r,
            isLiked: likedReelIds.has(r.id),
            isDisliked: dislikedReelIds.has(r.id),
            isSaved: true,
            isFollowing: followingSet.has(r.user),
          }));
        return [...updatedPrev, ...normalizedExtra];
      });

      setSelectedVideo((prev) =>
        prev
          ? {
              ...prev,
              isLiked: likedReelIds.has(prev.id),
              isDisliked: dislikedReelIds.has(prev.id),
              isSaved: savedReelIds.has(prev.id),
              isFollowing: followingSet.has(prev.user),
            }
          : null
      );

      setUserProfile((prev) => {
        if (prev.uid !== uid || prev.isGuest) return prev;
        return {
          ...prev,
          followingList: followingUsernames,
          following: followingUsernames.length,
        };
      });
    };

    loadUserInteractions();
    return () => {
      isCancelled = true;
    };
  }, [userProfile.uid, userProfile.isGuest, reelsHydratedFromDb]);

  // Subscribe to real-time followers & following counts for the logged-in user
  useEffect(() => {
    const uid = userProfile.uid;
    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      return;
    }

    const unsubscribe = subscribeToUserFollowCounts(uid, (counts) => {
      setUserProfile((prev) => {
        if (prev.uid !== uid || prev.isGuest) return prev;
        if (prev.followers === counts.followers && prev.following === counts.following) {
          return prev;
        }
        return {
          ...prev,
          followers: counts.followers,
          following: counts.following,
        };
      });
    });

    return () => unsubscribe();
  }, [userProfile.uid, userProfile.isGuest]);

  const blockedByMeUsernames = React.useMemo(
    () => blockedUsers.map((b) => b.blockedUsername).filter(Boolean),
    [blockedUsers]
  );

  const allBlockedUsernamesSet = React.useMemo(
    () => new Set<string>([...blockedByMeUsernames, ...blockedByUsernames]),
    [blockedByMeUsernames, blockedByUsernames]
  );

  const mutedUsernames = React.useMemo(
    () => mutedUsers.map((m) => m.mutedUsername).filter(Boolean),
    [mutedUsers]
  );

  const mutedPostUsernamesSet = React.useMemo(
    () => new Set<string>(mutedUsers.filter((m) => m.mutePosts !== false).map((m) => m.mutedUsername)),
    [mutedUsers]
  );

  const mutedStoryUsernamesSet = React.useMemo(
    () => new Set<string>(mutedUsers.filter((m) => m.muteStories !== false).map((m) => m.mutedUsername)),
    [mutedUsers]
  );

  const restrictedUsernames = React.useMemo(
    () => restrictedUsers.map((r) => r.restrictedUsername).filter(Boolean),
    [restrictedUsers]
  );

  const restrictedByMeSet = React.useMemo(
    () => new Set<string>(restrictedUsernames),
    [restrictedUsernames]
  );

  const allBlockedUsernamesRef = useRef<Set<string>>(allBlockedUsernamesSet);
  allBlockedUsernamesRef.current = allBlockedUsernamesSet;
  const mutedPostUsernamesRef = useRef<Set<string>>(mutedPostUsernamesSet);
  mutedPostUsernamesRef.current = mutedPostUsernamesSet;
  const restrictedByMeRef = useRef<Set<string>>(restrictedByMeSet);
  restrictedByMeRef.current = restrictedByMeSet;

  const notificationSettings = React.useMemo(
    () => normalizeNotificationSettings(userProfile.notificationSettings),
    [userProfile.notificationSettings]
  );
  const notificationSettingsRef = useRef<NotificationSettings>(notificationSettings);
  notificationSettingsRef.current = notificationSettings;

  const allNotifications = React.useMemo(
    () => mergeAndSortNotifications(notifications, olderNotifications),
    [notifications, olderNotifications]
  );

  const filterVisibleNotification = useCallback(
    (n: NotificationItem) => {
      if (n.type === 'safety_warning') return true;
      if (allBlockedUsernamesSet.has(n.actorUsername)) return false;
      if (restrictedByMeSet.has(n.actorUsername)) return false;
      if (mutedPostUsernamesSet.has(n.actorUsername)) return false;
      return isNotificationCategoryEnabled(notificationSettings, n.type);
    },
    [allBlockedUsernamesSet, restrictedByMeSet, mutedPostUsernamesSet, notificationSettings]
  );

  const visibleNotifications = React.useMemo(
    () => allNotifications.filter(filterVisibleNotification),
    [allNotifications, filterVisibleNotification]
  );

  const visibleUnreadNotifications = React.useMemo(() => {
    const mergedUnread = mergeAndSortNotifications(
      notifications.filter((n) => !n.read),
      mergeAndSortNotifications(unreadNotifications, olderNotifications.filter((n) => !n.read))
    );
    return mergedUnread.filter((n) => !n.read && filterVisibleNotification(n));
  }, [notifications, unreadNotifications, olderNotifications, filterVisibleNotification]);

  const unreadNotificationsCount = React.useMemo(
    () =>
      computeTotalUnreadNotificationCount({
        unreadNotifications: visibleUnreadNotifications,
        incomingFollowRequestUids: incomingFollowRequests.map((r) => r.requesterUid),
        followsEnabled: notificationSettings.enabled && notificationSettings.follows,
      }),
    [visibleUnreadNotifications, incomingFollowRequests, notificationSettings.enabled, notificationSettings.follows]
  );

  const showToastRef = useRef<((title: string, desc: string) => void) | null>(null);

  // Subscribe to real-time notifications (top 25) + accurate unread pool for the logged-in user
  useEffect(() => {
    const uid = userProfile.uid;
    notificationsCursorSeededRef.current = false;
    setOlderNotifications([]);
    setNotificationsCursor(null);
    setNotificationsHasMore(false);
    setLoadingOlderNotifications(false);

    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      setNotifications([]);
      setUnreadNotifications([]);
      return;
    }

    const unsubscribe = subscribeToUserNotifications(
      uid,
      (items, meta) => {
        setNotifications(items);
        if (meta && !notificationsCursorSeededRef.current) {
          notificationsCursorSeededRef.current = true;
          setNotificationsCursor(meta.lastDoc);
          setNotificationsHasMore(meta.hasMore);
        }
        // Real-time live toast alert for brand-new incoming unread notifications
        if (meta && !meta.isInitial && meta.added.length > 0) {
          const settings = notificationSettingsRef.current;
          if (!settings.enabled || !settings.inAppAlerts) return;
          const newest = meta.added.find(
            (n) => {
              if (n.read) return false;
              if (n.type === 'safety_warning') return true;
              if (allBlockedUsernamesRef.current.has(n.actorUsername)) return false;
              if (restrictedByMeRef.current.has(n.actorUsername)) return false;
              if (mutedPostUsernamesRef.current.has(n.actorUsername)) return false;
              return isNotificationCategoryEnabled(settings, n.type);
            }
          );
          if (newest) {
            showToastRef.current?.(
              newest.actorName || `@${newest.actorUsername}`,
              newest.message
            );
          }
        }
      },
      25
    );

    const unsubscribeUnread = subscribeToUnreadNotifications(uid, (items) => {
      setUnreadNotifications(items);
    });

    return () => {
      unsubscribe();
      unsubscribeUnread();
    };
  }, [userProfile.uid, userProfile.isGuest]);

  // Load compact recommendation profile once per signed-in user (1 Firestore read)
  // and flush debounced preference/watch-time updates on hide/unmount.
  const flushRecommendationProfile = useCallback(() => {
    if (recommendationFlushTimerRef.current !== null) {
      window.clearTimeout(recommendationFlushTimerRef.current);
      recommendationFlushTimerRef.current = null;
    }
    const uid = userProfileRef.current.uid;
    if (
      !recommendationDirtyRef.current ||
      !uid ||
      userProfileRef.current.isGuest ||
      uid === 'guest_user'
    ) {
      return;
    }
    recommendationDirtyRef.current = false;
    void saveRecommendationProfileInFirebase({
      ...recommendationProfileRef.current,
      uid,
    });
  }, []);

  const recordRecommendationSignal = useCallback(
    (event: RecommendationSignalEvent, immediateFlush = false) => {
      if (event.reel?.id && (event.type === 'watch' || event.type === 'not_interested')) {
        sessionSeenReelIdsRef.current.add(event.reel.id);
      }
      const next = applyRecommendationSignal(recommendationProfileRef.current, event);
      recommendationProfileRef.current = next;
      setRecommendationProfile(next);

      const uid = userProfileRef.current.uid;
      if (!uid || userProfileRef.current.isGuest || uid === 'guest_user') {
        return;
      }

      recommendationDirtyRef.current = true;
      if (immediateFlush) {
        flushRecommendationProfile();
        return;
      }
      if (recommendationFlushTimerRef.current === null) {
        recommendationFlushTimerRef.current = window.setTimeout(() => {
          flushRecommendationProfile();
        }, 8000);
      }
    },
    [flushRecommendationProfile]
  );

  useEffect(() => {
    const uid = userProfile.uid;
    sessionSeenReelIdsRef.current.clear();
    recommendationDirtyRef.current = false;
    if (recommendationFlushTimerRef.current !== null) {
      window.clearTimeout(recommendationFlushTimerRef.current);
      recommendationFlushTimerRef.current = null;
    }

    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      const empty = createEmptyRecommendationProfile('guest_user');
      recommendationProfileRef.current = empty;
      setRecommendationProfile(empty);
      return;
    }

    let cancelled = false;
    void getRecommendationProfileFromFirebase(uid).then((loaded) => {
      if (cancelled) return;
      recommendationProfileRef.current = loaded;
      setRecommendationProfile(loaded);
      setRecommendationRankTick((t) => t + 1);
    });

    const handleVisibilityOrExit = () => {
      if (document.visibilityState === 'hidden') {
        flushRecommendationProfile();
      }
    };
    window.addEventListener('visibilitychange', handleVisibilityOrExit);
    window.addEventListener('pagehide', flushRecommendationProfile);

    return () => {
      cancelled = true;
      window.removeEventListener('visibilitychange', handleVisibilityOrExit);
      window.removeEventListener('pagehide', flushRecommendationProfile);
      flushRecommendationProfile();
    };
  }, [userProfile.uid, userProfile.isGuest, flushRecommendationProfile]);

  // Subscribe to users I blocked, users who blocked me, muted & restricted lists from Firebase
  useEffect(() => {
    const uid = userProfile.uid;
    const uname = (userProfile.username || '').trim();
    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      setBlockedUsers([]);
      setBlockedByUsernames([]);
      setMutedUsers([]);
      setRestrictedUsers([]);
      return;
    }

    const unsubBlocked = subscribeToUserBlockedList(uid, (items) => {
      setBlockedUsers(items);
    });
    const unsubBlockedBy = subscribeToBlockedByUsers(uid, uname, (blockers) => {
      setBlockedByUsernames(blockers);
    });
    const unsubMuted = subscribeToUserMutedList(uid, (items) => {
      setMutedUsers(items);
    });
    const unsubRestricted = subscribeToUserRestrictedList(uid, (items) => {
      setRestrictedUsers(items);
    });

    return () => {
      unsubBlocked();
      unsubBlockedBy();
      unsubMuted();
      unsubRestricted();
    };
  }, [userProfile.uid, userProfile.username, userProfile.isGuest]);

  // Subscribe globally to accounts marked private / restricted visibility so non-permitted viewers never see their content
  useEffect(() => {
    if (!authReady || !hasEnteredApp) return;
    const unsubPrivate = subscribeToPrivateUsernames((usernames) => {
      setPrivateUsernames(usernames);
    });
    const unsubVis = subscribeToRestrictedVisibilityUsers((map) => {
      setFollowersOnlyUsernames(map.followersOnlyUsernames);
      setOnlyMeUsernames(map.onlyMeUsernames);
    });
    return () => {
      unsubPrivate();
      unsubVis();
    };
  }, [authReady, hasEnteredApp]);

  // Real-time online status & last seen presence heartbeat (privacy-aware, low-write)
  useEffect(() => {
    const uid = userProfile.uid;
    const uname = (userProfile.username || '').trim();
    if (!authReady || !uid || userProfile.isGuest || uid === 'guest_user' || !uname) {
      return;
    }

    const privacy = normalizePrivacySettings(
      userProfile.privacySettings,
      Boolean(userProfile.isPrivate)
    );

    const pushPresence = (online: boolean) => {
      void updateUserPresenceInFirebase({
        uid,
        username: uname,
        isOnline: online,
        privacy,
      }).catch(() => {});
    };

    const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    pushPresence(isVisible);

    const allowHeartbeat =
      privacy.activityVisibility !== 'only_me' &&
      (privacy.showOnlineStatus || privacy.showLastSeen);
    const heartbeatId = allowHeartbeat
      ? window.setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
            pushPresence(true);
          }
        }, PRESENCE_HEARTBEAT_MS)
      : null;

    const handleVisibility = () => {
      pushPresence(document.visibilityState === 'visible');
    };
    const handlePageHide = () => {
      pushPresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      if (heartbeatId !== null) window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      pushPresence(false);
    };
  }, [
    authReady,
    userProfile.uid,
    userProfile.username,
    userProfile.isGuest,
    userProfile.isPrivate,
    userProfile.privacySettings?.showOnlineStatus,
    userProfile.privacySettings?.showLastSeen,
    userProfile.privacySettings?.activityVisibility,
  ]);

  // Real-time following list, incoming follow requests, and sent follow requests for logged-in user
  useEffect(() => {
    const uid = userProfile.uid;
    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      setIncomingFollowRequests([]);
      setSentFollowRequestUsernames([]);
      return;
    }

    const unsubFollowing = subscribeToUserFollowing(uid, (followingUsernames) => {
      const fSet = new Set(followingUsernames);
      setUserProfile((prev) => {
        if (prev.uid !== uid || prev.isGuest) return prev;
        const prevList = prev.followingList || [];
        const unchanged =
          prevList.length === followingUsernames.length &&
          prevList.every((u, idx) => u === followingUsernames[idx]);
        if (unchanged) return prev;
        return {
          ...prev,
          followingList: followingUsernames,
          following: followingUsernames.length,
        };
      });

      setReels((prev) =>
        prev.map((r) => {
          const nextFollowing = fSet.has(r.user);
          return r.isFollowing === nextFollowing ? r : { ...r, isFollowing: nextFollowing };
        })
      );

      setSelectedVideo((prev) => {
        if (!prev) return null;
        const nextFollowing = fSet.has(prev.user);
        return prev.isFollowing === nextFollowing ? prev : { ...prev, isFollowing: nextFollowing };
      });
    });

    const unsubIncoming = subscribeToIncomingFollowRequests(uid, (requests) => {
      setIncomingFollowRequests(requests);
    });

    const unsubSent = subscribeToSentFollowRequests(uid, (usernames) => {
      setSentFollowRequestUsernames(usernames);
    });

    return () => {
      unsubFollowing();
      unsubIncoming();
      unsubSent();
    };
  }, [userProfile.uid, userProfile.isGuest]);

  const privateUsernamesSet = React.useMemo(
    () => new Set<string>(privateUsernames),
    [privateUsernames]
  );

  const followersOnlyUsernamesSet = React.useMemo(
    () => new Set<string>(followersOnlyUsernames),
    [followersOnlyUsernames]
  );

  const onlyMeUsernamesSet = React.useMemo(
    () => new Set<string>(onlyMeUsernames),
    [onlyMeUsernames]
  );

  const sentFollowRequestSet = React.useMemo(
    () => new Set<string>(sentFollowRequestUsernames),
    [sentFollowRequestUsernames]
  );

  const isPrivateRestrictedCreator = (creatorUsername: string): boolean => {
    const clean = (creatorUsername || '').trim();
    if (!clean) return false;
    const isGuestNow = Boolean(
      userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user'
    );
    if (!isGuestNow && userProfile.username === clean) {
      return false;
    }
    if (onlyMeUsernamesSet.has(clean)) {
      return true;
    }
    if (!privateUsernamesSet.has(clean) && !followersOnlyUsernamesSet.has(clean)) {
      return false;
    }
    if (!isGuestNow && (userProfile.followingList || []).includes(clean)) {
      return false;
    }
    return true;
  };

  // Enforce mutual unfollow whenever block list changes (from either side)
  useEffect(() => {
    if (allBlockedUsernamesSet.size === 0) return;
    const uid = userProfile.uid;
    const currentFollowing = userProfile.followingList || [];
    const toUnfollow = currentFollowing.filter((u) => allBlockedUsernamesSet.has(u));

    if (toUnfollow.length > 0) {
      setUserProfile((prev) => {
        const nextList = (prev.followingList || []).filter((u) => !allBlockedUsernamesSet.has(u));
        return {
          ...prev,
          followingList: nextList,
          following: nextList.length,
        };
      });

      if (uid && !userProfile.isGuest && uid !== 'guest_user') {
        toUnfollow.forEach((uname) => {
          void toggleFollowUserInFirebase(uname, uid, false);
        });
      }
    }

    setReels((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (r.isFollowing && allBlockedUsernamesSet.has(r.user)) {
          changed = true;
          return { ...r, isFollowing: false };
        }
        return r;
      });
      return changed ? next : prev;
    });
  }, [allBlockedUsernamesSet, userProfile.uid, userProfile.isGuest, userProfile.followingList]);

  // Close currently open reel viewer if its creator gets blocked
  useEffect(() => {
    if (selectedVideo && allBlockedUsernamesSet.has(selectedVideo.user)) {
      setSelectedVideo(null);
    }
  }, [selectedVideo, allBlockedUsernamesSet]);

  // Subscribe to real-time active stories (<24h) from Firebase and auto-expire every minute
  useEffect(() => {
    if (!authReady || !hasEnteredApp) return;
    const unsubscribe = subscribeToStoriesFromFirebase((loadedStories) => {
      setFirebaseStories(loadedStories);
      setStoryNowTick(Date.now());
    });

    const expiryTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setStoryNowTick(Date.now());
      }
    }, 60000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setStoryNowTick(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      clearInterval(expiryTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authReady, hasEnteredApp]);

  // Load seen stories map for the logged-in user
  useEffect(() => {
    const uid = userProfile.uid;
    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      setSeenStoriesMap({});
      return;
    }

    let isCancelled = false;
    getSeenStoriesFromFirebase(uid).then((map) => {
      if (!isCancelled) {
        setSeenStoriesMap(map);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [userProfile.uid, userProfile.isGuest]);

  // Subscribe to real-time likes across all reels & posts owned by the logged-in user
  useEffect(() => {
    const uname = (userProfile.username || '').trim();
    if (!uname || userProfile.isGuest || userProfile.uid === 'guest_user') {
      setFirebaseCreatorLikeItems([]);
      return;
    }

    const unsubscribe = subscribeToCreatorLikesInFirebase(uname, (items) => {
      setFirebaseCreatorLikeItems(items);

      // Sync remote likesCount updates onto matching reels in state
      if (items.length > 0) {
        const countsById = new Map(items.map((item) => [item.id, item]));
        setReels((prev) =>
          prev.map((r) => {
            const match = countsById.get(r.id);
            if (!match || match.likesCount === r.likesCount) return r;
            return {
              ...r,
              likesCount: match.likesCount,
              likes: formatCompactCount(match.likesCount),
            };
          })
        );
      }
    });

    return () => unsubscribe();
  }, [userProfile.username, userProfile.isGuest, userProfile.uid]);

  const mergeCommentsList = (
    dbComments: ReelComment[],
    existingComments: ReelComment[] = []
  ): ReelComment[] => {
    const dbIds = new Set(dbComments.map((c) => c.id));
    const remaining = existingComments.filter((c) => !dbIds.has(c.id));
    return [...dbComments, ...remaining];
  };

  // Load persisted comments for all reels on app boot
  useEffect(() => {
    if (!reelsHydratedFromDb) return;
    let isCancelled = false;

    const loadAllComments = async () => {
      const viewerUid = !userProfile.isGuest && userProfile.uid && userProfile.uid !== 'guest_user' ? userProfile.uid : undefined;
      const reelIds = reelsRef.current.map((r) => r.id);
      const commentsByReel = await getAllReelsCommentsFromFirebase(reelIds, viewerUid);
      if (isCancelled || Object.keys(commentsByReel).length === 0) return;

      setReels((prev) =>
        prev.map((r) => {
          const dbComments = commentsByReel[r.id];
          if (!dbComments || dbComments.length === 0) return r;
          const merged = mergeCommentsList(dbComments, r.commentsList);
          const rawExistingCount = /^\d+$/.test(r.comments || '') ? Number(r.comments) : null;
          const nextCommentsStr =
            rawExistingCount !== null
              ? String(dbComments.length < 20 ? merged.length : Math.max(rawExistingCount, merged.length))
              : r.comments;
          return {
            ...r,
            commentsList: merged,
            comments: nextCommentsStr,
          };
        })
      );

      setSelectedVideo((prev) => {
        if (!prev) return null;
        const dbComments = commentsByReel[prev.id];
        if (!dbComments || dbComments.length === 0) return prev;
        const merged = mergeCommentsList(dbComments, prev.commentsList);
        const rawExistingCount = /^\d+$/.test(prev.comments || '') ? Number(prev.comments) : null;
        const nextCommentsStr =
          rawExistingCount !== null
            ? String(dbComments.length < 20 ? merged.length : Math.max(rawExistingCount, merged.length))
            : prev.comments;
        return {
          ...prev,
          commentsList: merged,
          comments: nextCommentsStr,
        };
      });
    };

    loadAllComments();
    return () => {
      isCancelled = true;
    };
  }, [reelsHydratedFromDb, userProfile.uid, userProfile.isGuest]);

  // Subscribe to realtime comments while viewing a reel so other users' comments appear live
  useEffect(() => {
    const reelId = selectedVideo?.id;
    if (!reelId) return;

    const viewerUid = !userProfile.isGuest && userProfile.uid && userProfile.uid !== 'guest_user' ? userProfile.uid : undefined;
    const unsubscribe = subscribeToReelComments(
      reelId,
      (dbComments) => {
        setReels((prev) =>
          prev.map((r) => {
            if (r.id !== reelId) return r;
            const merged = mergeCommentsList(dbComments, r.commentsList);
            const rawExistingCount = /^\d+$/.test(r.comments || '') ? Number(r.comments) : null;
            const nextCommentsStr =
              rawExistingCount !== null
                ? String(dbComments.length < 20 ? merged.length : Math.max(rawExistingCount, merged.length))
                : r.comments;
            return {
              ...r,
              commentsList: merged,
              comments: nextCommentsStr,
            };
          })
        );

        setSelectedVideo((prev) => {
          if (!prev || prev.id !== reelId) return prev;
          const merged = mergeCommentsList(dbComments, prev.commentsList);
          const rawExistingCount = /^\d+$/.test(prev.comments || '') ? Number(prev.comments) : null;
          const nextCommentsStr =
            rawExistingCount !== null
              ? String(dbComments.length < 20 ? merged.length : Math.max(rawExistingCount, merged.length))
              : prev.comments;
          return {
            ...prev,
            commentsList: merged,
            comments: nextCommentsStr,
          };
        });
      },
      viewerUid
    );

    return () => unsubscribe();
  }, [selectedVideo?.id, userProfile.uid, userProfile.isGuest]);

  const showToast = (title: string, desc: string) => {
    setToastMessage({ title, desc });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };
  showToastRef.current = showToast;

  // 🎲 WEIGHTED SPIN LOGIC: 80% (10 to 50) | 20% (60 to 100)
  const handleSpinWin = (win: number) => {
    const current = userProfileRef.current;
    if (current.isGuest || !current.uid || current.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }
    const nextDiamonds = Math.max(0, diamonds + win);
    const usedReelGiftAt =
      spinSourceRef.current === 'reel_gift'
        ? Math.max(1, Math.floor(Date.now() + serverTimeOffsetMs))
        : undefined;
    setDiamonds(nextDiamonds);
    setUserProfile((prev) =>
      prev.uid === current.uid && !prev.isGuest
        ? {
            ...prev,
            diamonds: nextDiamonds,
            ...(usedReelGiftAt ? { lastGiftSpinAt: usedReelGiftAt } : {}),
          }
        : prev
    );
    void saveUserDiamondsToFirebase(current, nextDiamonds, usedReelGiftAt);
    showToast(t.toasts.spinWinTitle, t.toasts.spinWinDesc(win));
  };

  const handleSendDiamondsToCreator = async (
    reel: ReelItem,
    amount: number
  ): Promise<{ success: boolean; error?: string; nextDiamonds?: number }> => {
    const current = userProfileRef.current;
    if (current.isGuest || !current.uid || current.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return { success: false, error: t.common.pleaseLogin };
    }

    const safeAmount = Math.floor(amount);
    if (!Number.isFinite(safeAmount) || safeAmount < 1 || safeAmount > 7) {
      return { success: false, error: 'कृपया 1 से 7 Diamond के बीच चुनें।' };
    }

    if (diamonds < safeAmount) {
      return {
        success: false,
        error: `आपके पास पर्याप्त डायमंड नहीं हैं। (मौजूदा बैलेंस: 💎 ${diamonds})`,
      };
    }

    const res = await sendTestDiamondsToCreatorInFirebase(
      { ...current, diamonds },
      { uid: reel.uid, username: reel.user },
      safeAmount
    );

    if (!res.success) {
      if (res.error === 'insufficient_diamonds') {
        return {
          success: false,
          error: `आपके पास पर्याप्त डायमंड नहीं हैं। (मौजूदा बैलेंस: 💎 ${diamonds})`,
        };
      }
      if (res.error === 'self_gift') {
        return {
          success: false,
          error: 'आप अपनी खुद की Reel को डायमंड नहीं भेज सकते।',
        };
      }
      if (res.error === 'guest') {
        return { success: false, error: t.common.pleaseLogin };
      }
      return {
        success: false,
        error: 'डायमंड भेजने में समस्या आई। कृपया फिर से प्रयास करें।',
      };
    }

    const nextBalance =
      typeof res.nextDiamonds === 'number'
        ? res.nextDiamonds
        : Math.max(0, diamonds - safeAmount);

    setDiamonds(nextBalance);
    setUserProfile((prev) =>
      prev.uid === current.uid && !prev.isGuest ? { ...prev, diamonds: nextBalance } : prev
    );

    return { success: true, nextDiamonds: nextBalance };
  };

  const handleLogout = async () => {
    setSettingsVisible(false);
    setSelectedVideo(null);
    setShareSheetReel(null);
    setSpinModalVisible(false);
    setVideoUploadModalVisible(false);
    setMessagesVisible(false);
    setNotificationsVisible(false);
    setSearchVisible(false);
    setSearchInitialUser(null);
    setStoryViewerOpen(false);
    setStoryCreateOpen(false);
    try {
      await logOutUser();
    } catch {
      // ignore signOut errors and still clear local profile
    }
    syncedLangUidRef.current = null;
    userChangedLanguageLocallyRef.current = false;
    setUserProfile(EMPTY_PROFILE);
    setNotifications([]);
    setOlderNotifications([]);
    setNotificationsCursor(null);
    setNotificationsHasMore(false);
    setOpenCommentsOnReelOpen(false);
    setBlockedUsers([]);
    setBlockedByUsernames([]);
    setIncomingFollowRequests([]);
    setSentFollowRequestUsernames([]);
    setSeenStoriesMap({});
    setReels((prev) =>
      prev.map((r) => ({ ...r, isLiked: false, isDisliked: false, isSaved: false, isFollowing: false }))
    );
    setDiamonds(0);
    setActiveTab('Home');
    setHasEnteredApp(false);
    setAuthModalOpen(true);
    showToast(t.toasts.logoutTitle, t.toasts.logoutDesc);
  };

  const formatCompactCount = (count: number): string => {
    if (count >= 1000000) {
      return `${(count / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (count >= 1000) {
      return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}K`;
    }
    return `${count}`;
  };

  // Likes, saves, comments, follow interactions
  const handleToggleLike = (reelId: string) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.toasts.likeLoginTitle, t.toasts.likeLoginDesc);
      return;
    }

    const targetReel =
      reels.find((r) => r.id === reelId) ||
      (selectedVideo?.id === reelId ? selectedVideo : undefined);
    if (!targetReel) return;

    if (reelLikeInFlightRef.current.has(reelId)) return;
    reelLikeInFlightRef.current.add(reelId);

    const prevIsLiked = Boolean(targetReel.isLiked);
    const prevLikesCount = Math.max(0, targetReel.likesCount || 0);
    const prevFormattedLikes = targetReel.likes;
    const prevIsDisliked = Boolean(targetReel.isDisliked);
    const prevDislikesCount = Math.max(0, targetReel.dislikesCount || 0);

    const nextIsLiked = !prevIsLiked;
    const nextLikesCount = nextIsLiked
      ? prevLikesCount + 1
      : Math.max(0, prevLikesCount - 1);
    const formattedLikes = formatCompactCount(nextLikesCount);

    const shouldRemoveDislike = nextIsLiked && prevIsDisliked;
    const nextDislikesCount = shouldRemoveDislike
      ? Math.max(0, prevDislikesCount - 1)
      : prevDislikesCount;

    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? {
              ...r,
              isLiked: nextIsLiked,
              likesCount: nextLikesCount,
              likes: formattedLikes,
              ...(shouldRemoveDislike
                ? { isDisliked: false, dislikesCount: nextDislikesCount }
                : {}),
            }
          : r
      )
    );
    if (selectedVideo && selectedVideo.id === reelId) {
      setSelectedVideo((prev) =>
        prev
          ? {
              ...prev,
              isLiked: nextIsLiked,
              likesCount: nextLikesCount,
              likes: formattedLikes,
              ...(shouldRemoveDislike
                ? { isDisliked: false, dislikesCount: nextDislikesCount }
                : {}),
            }
          : null
      );
    }

    toggleReelLikeInFirebase(
      targetReel,
      userProfile.uid,
      nextIsLiked,
      nextLikesCount,
      formattedLikes
    )
      .then((res) => {
        if (!res) return;
        setReels((prev) =>
          prev.map((r) =>
            r.id === reelId
              ? { ...r, isLiked: res.isLiked, likesCount: res.likesCount, likes: res.likes }
              : r
          )
        );
        setSelectedVideo((prev) =>
          prev && prev.id === reelId
            ? { ...prev, isLiked: res.isLiked, likesCount: res.likesCount, likes: res.likes }
            : prev
        );
      })
      .catch(() => {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reelId
              ? {
                  ...r,
                  isLiked: prevIsLiked,
                  likesCount: prevLikesCount,
                  likes: prevFormattedLikes,
                  ...(shouldRemoveDislike
                    ? { isDisliked: prevIsDisliked, dislikesCount: prevDislikesCount }
                    : {}),
                }
              : r
          )
        );
        setSelectedVideo((prev) =>
          prev && prev.id === reelId
            ? {
                ...prev,
                isLiked: prevIsLiked,
                likesCount: prevLikesCount,
                likes: prevFormattedLikes,
                ...(shouldRemoveDislike
                  ? { isDisliked: prevIsDisliked, dislikesCount: prevDislikesCount }
                  : {}),
              }
            : prev
        );
        showToast(t.common.error, 'लाइक सेव नहीं हो सका। कृपया दोबारा प्रयास करें।');
      })
      .finally(() => {
        reelLikeInFlightRef.current.delete(reelId);
      });

    if (shouldRemoveDislike) {
      void toggleReelDislikeInFirebase(
        targetReel,
        userProfile.uid,
        false,
        nextDislikesCount || 0
      );
    }

    if (nextIsLiked && targetReel.user !== userProfile.username) {
      void createUserNotificationInFirebase({
        type: 'like',
        actor: userProfile,
        targetUsername: targetReel.user,
        reel: targetReel,
      });
    }

    recordRecommendationSignal({
      type: nextIsLiked ? 'like' : 'unlike',
      reel: targetReel,
    });
  };

  const handleToggleSave = (reelId: string) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.toasts.saveLoginTitle, t.toasts.saveLoginDesc);
      return;
    }

    const targetReel = reels.find((r) => r.id === reelId);
    const nextIsSaved = targetReel ? !targetReel.isSaved : true;

    setReels((prev) =>
      prev.map((r) => (r.id === reelId ? { ...r, isSaved: nextIsSaved } : r))
    );
    if (selectedVideo && selectedVideo.id === reelId) {
      setSelectedVideo((prev) => (prev ? { ...prev, isSaved: nextIsSaved } : null));
    }
    showToast(
      nextIsSaved ? t.toasts.savedTitle : t.toasts.unsavedTitle,
      nextIsSaved ? t.toasts.savedDesc : t.toasts.unsavedDesc
    );

    void toggleSavedReelInFirebase(reelId, userProfile.uid, nextIsSaved);

    if (targetReel) {
      recordRecommendationSignal({
        type: nextIsSaved ? 'save' : 'unsave',
        reel: targetReel,
      });
    }
  };

  const handleToggleFollow = async (username: string) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.toasts.followLoginTitle, t.toasts.followLoginDesc);
      return;
    }
    if (allBlockedUsernamesSet.has(username)) {
      return;
    }

    playClickSound();
    const targetReel = reels.find((r) => r.user === username);
    const isCurrentlyFollowing = targetReel
      ? Boolean(targetReel.isFollowing)
      : (userProfile.followingList || []).includes(username);

    // If not currently following and target account is private -> send or withdraw follow request
    if (!isCurrentlyFollowing && privateUsernamesSet.has(username)) {
      const alreadySent = sentFollowRequestSet.has(username);
      if (alreadySent) {
        setSentFollowRequestUsernames((prev) => prev.filter((u) => u !== username));
        showToast('रिक्वेस्ट वापस ली गई', `@${username} की फ़ॉलो रिक्वेस्ट रद्द कर दी गई।`);
        await cancelFollowRequestInFirebase(username, userProfile.uid);
      } else {
        setSentFollowRequestUsernames((prev) =>
          prev.includes(username) ? prev : [...prev, username]
        );
        const result = await sendFollowRequestInFirebase(username, userProfile);
        if (result.autoFollowed) {
          setSentFollowRequestUsernames((prev) => prev.filter((u) => u !== username));
          setReels((prev) =>
            prev.map((r) => (r.user === username ? { ...r, isFollowing: true } : r))
          );
          if (selectedVideo && selectedVideo.user === username) {
            setSelectedVideo((prev) => (prev ? { ...prev, isFollowing: true } : null));
          }
          setUserProfile((prev) => {
            const currentList = prev.followingList || [];
            const updatedList = currentList.includes(username)
              ? currentList
              : [...currentList, username];
            return {
              ...prev,
              dailyFollows: Math.min(200, prev.dailyFollows + 1),
              following: updatedList.length,
              followingList: updatedList,
            };
          });
          showToast(t.toasts.followTitle, t.toasts.followDesc(username));
          if (username !== userProfile.username) {
            void createUserNotificationInFirebase({
              type: 'follow',
              actor: userProfile,
              targetUsername: username,
            });
          }
        } else if (result.sent) {
          showToast('रिक्वेस्ट भेजी गई', `@${username} को फ़ॉलो रिक्वेस्ट भेजी गई है।`);
        } else {
          setSentFollowRequestUsernames((prev) => prev.filter((u) => u !== username));
        }
      }
      return;
    }

    const willFollow = !isCurrentlyFollowing;

    setReels((prev) =>
      prev.map((r) => (r.user === username ? { ...r, isFollowing: willFollow } : r))
    );

    if (selectedVideo && selectedVideo.user === username) {
      setSelectedVideo((prev) => (prev ? { ...prev, isFollowing: willFollow } : null));
    }

    setUserProfile((prev) => {
      const currentList = prev.followingList || [];
      const updatedList = willFollow
        ? currentList.includes(username)
          ? currentList
          : [...currentList, username]
        : currentList.filter((u) => u !== username);

      return {
        ...prev,
        dailyFollows: willFollow ? Math.min(200, prev.dailyFollows + 1) : prev.dailyFollows,
        following: updatedList.length,
        followingList: updatedList,
      };
    });

    showToast(
      willFollow ? t.toasts.followTitle : t.toasts.unfollowTitle,
      willFollow ? t.toasts.followDesc(username) : t.toasts.unfollowDesc(username)
    );

    void toggleFollowUserInFirebase(username, userProfile.uid, willFollow, userProfile);

    if (willFollow && username !== userProfile.username) {
      void createUserNotificationInFirebase({
        type: 'follow',
        actor: userProfile,
        targetUsername: username,
      });
      recordRecommendationSignal({
        type: 'follow',
        creatorUsername: username,
      });
    }
  };

  const handleAddComment = (reelId: string, commentText: string) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.toasts.commentLoginTitle, t.toasts.commentLoginDesc);
      return;
    }

    const cleanText = commentText.trim();
    if (!cleanText) return;

    const targetReel =
      reels.find((r) => r.id === reelId) ||
      (selectedVideo?.id === reelId ? selectedVideo : undefined);

    if (targetReel && allBlockedUsernamesSet.has(targetReel.user)) {
      showToast(t.toasts.commentBlockedTitle, t.toasts.commentBlockedDesc);
      return;
    }

    if (targetReel && isPrivateRestrictedCreator(targetReel.user)) {
      showToast('यह अकाउंट प्राइवेट है', 'सिर्फ़ फ़ॉलोअर्स ही इस रील पर कमेंट कर सकते हैं।');
      return;
    }

    const commentAuthor = userProfile.username || userProfile.name || 'user';
    const now = Date.now();
    const newComment: ReelComment = {
      id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
      reelId,
      uid: userProfile.uid,
      user: commentAuthor,
      avatar:
        userProfile.avatarUrl ||
        `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(commentAuthor)}`,
      text: cleanText,
      timeAgo: 'Just now',
      likes: 0,
      repliesCount: 0,
      createdAt: now,
      isLiked: false,
    };

    const existingCount = targetReel?.commentsList?.length || 0;
    const nextCommentsStr =
      targetReel && /^\d+$/.test(targetReel.comments || '')
        ? String(Math.max(Number(targetReel.comments) + 1, existingCount + 1))
        : undefined;

    setReels((prev) =>
      prev.map((r) => {
        if (r.id === reelId) {
          const updatedList = [newComment, ...(r.commentsList || [])];
          return {
            ...r,
            commentsList: updatedList,
            ...(nextCommentsStr !== undefined ? { comments: nextCommentsStr } : {}),
          };
        }
        return r;
      })
    );

    if (selectedVideo && selectedVideo.id === reelId) {
      setSelectedVideo((prev) =>
        prev
          ? {
              ...prev,
              commentsList: [newComment, ...(prev.commentsList || [])],
              ...(nextCommentsStr !== undefined ? { comments: nextCommentsStr } : {}),
            }
          : null
      );
    }

    const prevCommentsStr = targetReel?.comments;

    if (targetReel) {
      saveReelCommentToFirebase(targetReel, newComment, userProfile.uid, nextCommentsStr)
        .then((res) => {
          if (res?.comments !== undefined) {
            setReels((prev) =>
              prev.map((r) => (r.id === reelId ? { ...r, comments: res.comments! } : r))
            );
            setSelectedVideo((prev) =>
              prev && prev.id === reelId ? { ...prev, comments: res.comments! } : prev
            );
          }
        })
        .catch(() => {
          setReels((prev) =>
            prev.map((r) =>
              r.id === reelId
                ? {
                    ...r,
                    commentsList: (r.commentsList || []).filter((c) => c.id !== newComment.id),
                    ...(prevCommentsStr !== undefined ? { comments: prevCommentsStr } : {}),
                  }
                : r
            )
          );
          setSelectedVideo((prev) =>
            prev && prev.id === reelId
              ? {
                  ...prev,
                  commentsList: (prev.commentsList || []).filter((c) => c.id !== newComment.id),
                  ...(prevCommentsStr !== undefined ? { comments: prevCommentsStr } : {}),
                }
              : prev
          );
          showToast(t.common.error, 'कमेंट सेव नहीं हो सका। कृपया दोबारा प्रयास करें।');
        });
      recordRecommendationSignal({
        type: 'comment',
        reel: targetReel,
      });
      const excludeForMentions: string[] = [];
      if (targetReel.user !== userProfile.username) {
        excludeForMentions.push(targetReel.user);
        void createUserNotificationInFirebase({
          type: 'comment',
          actor: userProfile,
          targetUsername: targetReel.user,
          reel: targetReel,
          commentId: newComment.id,
          commentText: cleanText,
          targetType: 'comment',
        });
      }
      void notifyMentionedUsersInFirebase({
        text: cleanText,
        actor: userProfile,
        reel: targetReel,
        commentId: newComment.id,
        mentionSource: 'comment',
        sourceId: newComment.id,
        excludeUsernames: excludeForMentions,
      });
    }

    showToast(t.toasts.commentPostedTitle, t.toasts.commentPostedDesc(selectedVideo?.user || 'reel'));
  };

  const handleToggleCommentLike = (reelId: string, comment: ReelComment) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.toasts.commentLoginDesc);
      return;
    }

    const targetReel =
      reels.find((r) => r.id === reelId) ||
      (selectedVideo?.id === reelId ? selectedVideo : undefined);
    if (!targetReel) return;

    const lockKey = `${reelId}:${comment.id}`;
    if (commentLikeInFlightRef.current.has(lockKey)) return;
    commentLikeInFlightRef.current.add(lockKey);

    const prevIsLiked = Boolean(comment.isLiked);
    const prevLikes = Math.max(0, comment.likes || 0);
    const nextIsLiked = !prevIsLiked;
    const nextLikesCount = Math.max(0, prevLikes + (nextIsLiked ? 1 : -1));

    const updateComments = (list: ReelComment[] = [], liked: boolean, likes: number) =>
      list.map((c) =>
        c.id === comment.id
          ? { ...c, isLiked: liked, likes }
          : c
      );

    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? { ...r, commentsList: updateComments(r.commentsList, nextIsLiked, nextLikesCount) }
          : r
      )
    );
    setSelectedVideo((prev) =>
      prev && prev.id === reelId
        ? { ...prev, commentsList: updateComments(prev.commentsList, nextIsLiked, nextLikesCount) }
        : prev
    );

    toggleCommentLikeInFirebase(
      targetReel,
      comment,
      userProfile.uid,
      nextIsLiked,
      nextLikesCount
    )
      .then((res) => {
        if (!res) return;
        setReels((prev) =>
          prev.map((r) =>
            r.id === reelId
              ? { ...r, commentsList: updateComments(r.commentsList, res.isLiked, res.likes) }
              : r
          )
        );
        setSelectedVideo((prev) =>
          prev && prev.id === reelId
            ? { ...prev, commentsList: updateComments(prev.commentsList, res.isLiked, res.likes) }
            : prev
        );
      })
      .catch(() => {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reelId
              ? { ...r, commentsList: updateComments(r.commentsList, prevIsLiked, prevLikes) }
              : r
          )
        );
        setSelectedVideo((prev) =>
          prev && prev.id === reelId
            ? { ...prev, commentsList: updateComments(prev.commentsList, prevIsLiked, prevLikes) }
            : prev
        );
      })
      .finally(() => {
        commentLikeInFlightRef.current.delete(lockKey);
      });
  };

  const handleDeleteComment = (reelId: string, commentId: string) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.toasts.commentLoginDesc);
      return;
    }

    const lockKey = `${reelId}:${commentId}`;
    if (commentDeleteInFlightRef.current.has(lockKey)) return;
    commentDeleteInFlightRef.current.add(lockKey);

    const targetReel =
      reels.find((r) => r.id === reelId) ||
      (selectedVideo?.id === reelId ? selectedVideo : undefined);

    const prevCommentsList = targetReel?.commentsList || [];
    const prevCommentsStr = targetReel?.comments;

    const nextCommentsStr =
      targetReel && /^\d+$/.test(targetReel.comments || '')
        ? String(Math.max(0, Number(targetReel.comments) - 1))
        : undefined;

    const filterList = (list: ReelComment[] = []) => list.filter((c) => c.id !== commentId);

    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? {
              ...r,
              commentsList: filterList(r.commentsList),
              ...(nextCommentsStr !== undefined ? { comments: nextCommentsStr } : {}),
            }
          : r
      )
    );
    setSelectedVideo((prev) =>
      prev && prev.id === reelId
        ? {
            ...prev,
            commentsList: filterList(prev.commentsList),
            ...(nextCommentsStr !== undefined ? { comments: nextCommentsStr } : {}),
          }
        : prev
    );

    deleteReelCommentFromFirebase(reelId, commentId, nextCommentsStr)
      .then((res) => {
        if (res?.comments !== undefined) {
          setReels((prev) =>
            prev.map((r) => (r.id === reelId ? { ...r, comments: res.comments! } : r))
          );
          setSelectedVideo((prev) =>
            prev && prev.id === reelId ? { ...prev, comments: res.comments! } : prev
          );
        }
      })
      .catch(() => {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reelId
              ? {
                  ...r,
                  commentsList: prevCommentsList,
                  ...(prevCommentsStr !== undefined ? { comments: prevCommentsStr } : {}),
                }
              : r
          )
        );
        setSelectedVideo((prev) =>
          prev && prev.id === reelId
            ? {
                ...prev,
                commentsList: prevCommentsList,
                ...(prevCommentsStr !== undefined ? { comments: prevCommentsStr } : {}),
              }
            : prev
        );
        showToast(t.common.error, 'कमेंट मिटाया नहीं जा सका। कृपया दोबारा प्रयास करें।');
      })
      .finally(() => {
        commentDeleteInFlightRef.current.delete(lockKey);
      });
  };

  const handleCommentRepliesCountChange = (
    reelId: string,
    commentId: string,
    nextCount: number
  ) => {
    const safeCount = Math.max(0, nextCount);
    const updateList = (list: ReelComment[] = []) =>
      list.map((c) => (c.id === commentId ? { ...c, repliesCount: safeCount } : c));

    setReels((prev) =>
      prev.map((r) => (r.id === reelId ? { ...r, commentsList: updateList(r.commentsList) } : r))
    );
    setSelectedVideo((prev) =>
      prev && prev.id === reelId ? { ...prev, commentsList: updateList(prev.commentsList) } : prev
    );
  };

  // 👎 Dislike Reel
  const handleDislikeReel = (reelId: string) => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }

    const targetReel =
      reels.find((r) => r.id === reelId) ||
      (selectedVideo?.id === reelId ? selectedVideo : undefined);
    if (!targetReel) return;

    playClickSound();
    const nextDisliked = !targetReel.isDisliked;
    const currentDislikes = targetReel.dislikesCount || 0;
    const nextDislikesCount = nextDisliked
      ? currentDislikes + 1
      : Math.max(0, currentDislikes - 1);

    const shouldRemoveLike = nextDisliked && Boolean(targetReel.isLiked);
    const nextLikesCount = shouldRemoveLike
      ? Math.max(0, targetReel.likesCount - 1)
      : targetReel.likesCount;
    const formattedLikes = shouldRemoveLike
      ? formatCompactCount(nextLikesCount)
      : targetReel.likes;

    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? {
              ...r,
              isDisliked: nextDisliked,
              dislikesCount: nextDislikesCount,
              ...(shouldRemoveLike
                ? { isLiked: false, likesCount: nextLikesCount, likes: formattedLikes }
                : {}),
            }
          : r
      )
    );

    if (selectedVideo && selectedVideo.id === reelId) {
      setSelectedVideo((prev) =>
        prev
          ? {
              ...prev,
              isDisliked: nextDisliked,
              dislikesCount: nextDislikesCount,
              ...(shouldRemoveLike
                ? { isLiked: false, likesCount: nextLikesCount, likes: formattedLikes }
                : {}),
            }
          : null
      );
    }

    void toggleReelDislikeInFirebase(
      targetReel,
      userProfile.uid,
      nextDisliked,
      nextDislikesCount
    );

    if (shouldRemoveLike) {
      void toggleReelLikeInFirebase(
        targetReel,
        userProfile.uid,
        false,
        nextLikesCount,
        formattedLikes
      );
    }

    recordRecommendationSignal({
      type: nextDisliked ? 'dislike' : 'undislike',
      reel: targetReel,
    });
  };

  const handleShareReelSignal = useCallback(
    (reelToShare: ReelItem) => {
      if (!reelToShare?.id) return;
      if (shareInFlightRef.current.has(reelToShare.id)) return;
      shareInFlightRef.current.add(reelToShare.id);

      const baseCount =
        typeof reelToShare.sharesCount === 'number' && Number.isFinite(reelToShare.sharesCount)
          ? reelToShare.sharesCount
          : Number.isFinite(Number(reelToShare.shares))
          ? Math.max(0, Number(reelToShare.shares))
          : 0;
      const optimisticNext = baseCount + 1;
      const formatted = formatCompactCount(optimisticNext);

      setReels((prev) =>
        prev.map((r) =>
          r.id === reelToShare.id ? { ...r, sharesCount: optimisticNext, shares: formatted } : r
        )
      );
      setSelectedVideo((prev) =>
        prev && prev.id === reelToShare.id
          ? { ...prev, sharesCount: optimisticNext, shares: formatted }
          : prev
      );

      recordRecommendationSignal({ type: 'share', reel: reelToShare });
      incrementReelShareInFirebase(reelToShare.id, baseCount)
        .then((authoritativeCount) => {
          if (authoritativeCount === null) return;
          const authoritativeFormatted = formatCompactCount(authoritativeCount);
          setReels((prev) =>
            prev.map((r) =>
              r.id === reelToShare.id
                ? { ...r, sharesCount: authoritativeCount, shares: authoritativeFormatted }
                : r
            )
          );
          setSelectedVideo((prev) =>
            prev && prev.id === reelToShare.id
              ? { ...prev, sharesCount: authoritativeCount, shares: authoritativeFormatted }
              : prev
          );
        })
        .finally(() => {
          setTimeout(() => {
            shareInFlightRef.current.delete(reelToShare.id);
          }, 500);
        });
    },
    [recordRecommendationSignal]
  );

  const handleReportComment = async (params: {
    reelId: string;
    commentId: string;
    replyId?: string;
    targetUid?: string;
    targetUsername: string;
    text: string;
    reason: string;
  }): Promise<{ duplicate?: boolean; rateLimited?: boolean; waitSeconds?: number; error?: boolean }> => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return { error: true };
    }

    const compactTargetId = params.replyId
      ? `${params.reelId.slice(-10)}_${params.commentId.slice(-14)}_${params.replyId.slice(-14)}`
      : `${params.reelId.slice(-14)}_${params.commentId.slice(-24)}`;

    try {
      const result = await submitSafetyReportInFirebase({
        targetType: 'comment',
        targetId: compactTargetId,
        targetUid: params.targetUid,
        targetUsername: params.targetUsername,
        reporterUid: userProfile.uid,
        reporterUsername: userProfile.username,
        reason: params.reason,
        targetSnapshotText: params.text,
      });

      if (result.rateLimited) {
        showToast('कृपया थोड़ा रुकें', `दोबारा रिपोर्ट करने से पहले ${result.waitSeconds || 5} सेकंड प्रतीक्षा करें।`);
        return { rateLimited: true, waitSeconds: result.waitSeconds };
      }

      if (result.duplicate) {
        showToast('रिपोर्ट पहले से दर्ज है', 'आप पहले ही इस कमेंट की रिपोर्ट कर चुके हैं।');
        return { duplicate: true };
      }

      showToast(t.toasts.reportSavedTitle, `@${params.targetUsername} के कमेंट की रिपोर्ट सुरक्षा टीम को भेज दी गई है।`);
      return { duplicate: false };
    } catch (err) {
      console.warn('Failed to report comment in Firebase:', err);
      showToast(t.common.error, 'रिपोर्ट सबमिट नहीं हो सकी। कृपया दोबारा प्रयास करें।');
      return { error: true };
    }
  };

  const handleNotInterestedReel = useCallback(
    (targetReel: ReelItem) => {
      if (!targetReel?.id) return;
      recordRecommendationSignal({ type: 'not_interested', reel: targetReel }, true);
      setRecommendationRankTick((t) => t + 1);
    },
    [recordRecommendationSignal]
  );

  const handleTrackReelWatch = useCallback(
    (targetReel: ReelItem, watchSeconds: number, durationSeconds?: number) => {
      if (!targetReel?.id) return;
      recordRecommendationSignal({
        type: 'watch',
        reel: targetReel,
        watchSeconds,
        durationSeconds,
      });
    },
    [recordRecommendationSignal]
  );

  // ⚠️ Report Reel & 7-Reports Auto-Hide (Duplicate & Rate-Limit Safe)
  const handleReportReel = async (reelId: string, reason: string) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }

    try {
      const result = await reportReelInFirebase(
        reelId,
        userProfile.uid,
        reason,
        userProfile.username
      );

      if (result.rateLimited) {
        const waitSec = result.waitSeconds || 5;
        showToast('कृपया थोड़ा रुकें', `दोबारा रिपोर्ट करने से पहले ${waitSec} सेकंड प्रतीक्षा करें।`);
        return;
      }

      if (result.duplicate) {
        showToast('रिपोर्ट पहले से दर्ज है', 'आप पहले ही इसकी रिपोर्ट कर चुके हैं। हमारी टीम इसकी जाँच कर रही है।');
        return;
      }

      if (result.reportsCount > 0) {
        setReels((prev) =>
          prev.map((r) =>
            r.id === reelId
              ? {
                  ...r,
                  reportsCount: result.reportsCount,
                  isAutoHidden: result.isAutoHidden,
                }
              : r
          )
        );

        if (selectedVideo && selectedVideo.id === reelId) {
          setSelectedVideo((prev) =>
            prev
              ? {
                  ...prev,
                  reportsCount: result.reportsCount,
                  isAutoHidden: result.isAutoHidden,
                }
              : null
          );
        }
      }

      if (result.isAutoHidden) {
        showToast(t.toasts.reportSafetyTitle, t.toasts.reportSafetyDesc);
      } else {
        showToast(t.toasts.reportSavedTitle, t.toasts.reportSavedDesc);
      }
    } catch (err) {
      console.warn('Could not record report in Firebase:', err);
      showToast(t.common.error, 'रिपोर्ट सबमिट नहीं हो सकी। कृपया दोबारा प्रयास करें।');
    }
  };

  // 👑 Royal Gold VIP Theme Toggle
  const handleToggleGoldenTheme = () => {
    playClickSound();
    setUserProfile((prev) => {
      const status = getEffectiveBadgeStatus(prev, getSyncedNowMs());
      if (!status.isPremiumActive) return prev;
      const next = { ...prev, goldenThemeEnabled: !prev.goldenThemeEnabled };
      saveUserProfileToFirebase(next);
      return next;
    });
  };

  // 👤 Guest Mode Handler
  const handleContinueAsGuest = () => {
    playClickSound();
    const guestProfile = createGuestProfile();
    setUserProfile(guestProfile);
    setDiamonds(0);
    setNotifications([]);
    setBlockedUsers([]);
    setBlockedByUsernames([]);
    setIncomingFollowRequests([]);
    setSentFollowRequestUsernames([]);
    setSeenStoriesMap({});
    setHasEnteredApp(true);
    setActiveTab('Home');
    setAuthModalOpen(false);
    showToast(t.toasts.guestActiveTitle, t.toasts.guestActiveDesc);
  };

  const handleRefreshDailyVideoUploads = useCallback(async (): Promise<DailyVideoUploadStats> => {
    const current = userProfileRef.current;
    if (current.isGuest || !current.uid || current.uid === 'guest_user') {
      return normalizeDailyVideoUploadStats(null);
    }
    const latest = await getDailyVideoUploadsFromFirebase(current);
    setUserProfile((prev) =>
      prev.uid === current.uid && !prev.isGuest
        ? { ...prev, dailyVideoUploads: latest }
        : prev
    );
    return latest;
  }, []);

  const handleRecordDailyVideoUpload = useCallback(async (uploadedBytes: number): Promise<DailyVideoUploadStats> => {
    const current = userProfileRef.current;
    if (current.isGuest || !current.uid || current.uid === 'guest_user') {
      return normalizeDailyVideoUploadStats(null);
    }
    const updatedStats = await recordDailyVideoUploadInFirebase(current, uploadedBytes);
    setUserProfile((prev) =>
      prev.uid === current.uid && !prev.isGuest
        ? { ...prev, dailyVideoUploads: updatedStats }
        : prev
    );
    return updatedStats;
  }, []);

  // Media Upload & Publishing (Reels and Posts)
  const handlePublishReel = async (newReel: ReelItem, format: 'Reel' | 'Post' = 'Reel') => {
    const isRealUser = Boolean(!userProfile.isGuest && userProfile.uid && userProfile.uid !== 'guest_user');
    if (!isRealUser) {
      showToast(
        t.common.loginRequiredTitle,
        language === 'hi'
          ? 'गेस्ट अपलोड नहीं कर सकते। कृपया पहले लॉगिन करें।'
          : 'Guests cannot upload. Please log in first.'
      );
      setAuthModalOpen(true);
      return;
    }
    if (
      !newReel.videoUrl ||
      isDisallowedLocalMediaUrl(newReel.videoUrl) ||
      isDisallowedLocalMediaUrl(newReel.posterUrl)
    ) {
      showToast(
        language === 'hi' ? 'अपलोड विफल' : 'Upload Failed',
        language === 'hi'
          ? 'मीडिया Cloudinary पर अपलोड नहीं हुआ, इसलिए Firebase में कुछ सेव नहीं किया गया।'
          : 'Media was not uploaded to Cloudinary, so nothing was saved to Firebase.'
      );
      return;
    }
    const reelWithTimestamp: ReelItem = {
      ...newReel,
      title: enforceHashtagLimit(newReel.title || '').text,
      ...(isRealUser && userProfile.uid ? { uid: userProfile.uid } : {}),
      timestamp: newReel.timestamp || Date.now(),
      createdAt: newReel.createdAt || 'Just now',
    };
    const nextPostsCount = Math.max(0, userProfile.postsCount || 0) + 1;
    setReels((prev) => [reelWithTimestamp, ...prev]);
    setUserProfile((prev) => ({
      ...prev,
      postsCount: Math.max(0, prev.postsCount || 0) + 1,
    }));
    setActiveTab('Home');
    showToast(t.toasts.publishedTitle, t.toasts.publishedDesc(format));

    try {
      if (format === 'Post') {
        const isImg = Boolean(
          reelWithTimestamp.cloudinary?.resourceType === 'image' ||
          reelWithTimestamp.videoUrl?.match(/\.(jpg|jpeg|png|webp)/i)
        );
        await savePostToFirebase(
          {
            id: reelWithTimestamp.id,
            ...(reelWithTimestamp.uid ? { uid: reelWithTimestamp.uid } : {}),
            caption: reelWithTimestamp.title,
            user: reelWithTimestamp.user,
            userAvatar: reelWithTimestamp.userAvatar,
            mediaUrl: reelWithTimestamp.videoUrl,
            mediaType: isImg ? 'image' : 'video',
            posterUrl: reelWithTimestamp.posterUrl,
            likesCount: reelWithTimestamp.likesCount,
            commentsCount: 0,
            timestamp: reelWithTimestamp.timestamp || Date.now(),
            createdAt: reelWithTimestamp.createdAt || 'Just now',
            cloudinary: reelWithTimestamp.cloudinary,
          },
          reelWithTimestamp.cloudinary
        );
      }
      // Also persist to reels collection and update postsCount
      await saveReelToFirebase(reelWithTimestamp, reelWithTimestamp.cloudinary);
      if (isRealUser) {
        await updateUserPostsCountInFirebase(userProfile, nextPostsCount);
        void notifyMentionedUsersInFirebase({
          text: reelWithTimestamp.title || '',
          actor: userProfile,
          reel: reelWithTimestamp,
          mentionSource: format === 'Post' ? 'post' : 'reel',
          sourceId: reelWithTimestamp.id,
        });
      }
    } catch (err) {
      console.warn('Firebase persist warning:', err);
    }
  };

  // Story System Derived Data & Handlers (24h expiry, follow-only, unseen ring, owner-only delete, guest guard)
  const isGuestUser = Boolean(
    userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user'
  );
  const myUid = !isGuestUser && userProfile.uid ? userProfile.uid : '';

  const myDbStory = myUid
    ? firebaseStories.find((s) => s.userId === myUid || s.id === myUid)
    : undefined;
  const myActiveSlides = myDbStory
    ? filterActiveStorySlides(myDbStory.slides, storyNowTick)
    : [];
  const myLatestSlideTs = getLatestSlideTimestamp(myActiveSlides);
  const mySeenSlideTs = myUid ? seenStoriesMap[myUid] || 0 : 0;

  const myStoryItem: StoryItem = {
    id: myUid || 'my_story',
    userId: myUid,
    username: userProfile.username || t.home.yourStory,
    userAvatar: userProfile.avatarUrl || '',
    isBlueTick: getEffectiveBadgeStatus(userProfile, storyNowTick).isBlueActive,
    isMyStory: true,
    hasUnseen: myActiveSlides.length > 0 && myLatestSlideTs > mySeenSlideTs,
    timestamp: myLatestSlideTs,
    slides: myActiveSlides,
  };

  const followingSet = new Set(userProfile.followingList || []);
  const followedStoryItems: StoryItem[] = isGuestUser
    ? []
    : firebaseStories
        .filter((s) => {
          if (s.userId === myUid || s.id === myUid) return false;
          if (allBlockedUsernamesSet.has(s.username)) return false;
          if (mutedStoryUsernamesSet.has(s.username)) return false;
          if (isPrivateRestrictedCreator(s.username)) return false;
          if (!followingSet.has(s.username)) return false;
          return filterActiveStorySlides(s.slides, storyNowTick).length > 0;
        })
        .map((s) => {
          const activeSlides = filterActiveStorySlides(s.slides, storyNowTick);
          const latestTs = getLatestSlideTimestamp(activeSlides);
          const seenTs = seenStoriesMap[s.id] || 0;
          return {
            ...s,
            isMyStory: false,
            slides: activeSlides,
            timestamp: latestTs,
            hasUnseen: latestTs > seenTs,
          };
        })
        .sort((a, b) => {
          if (Boolean(a.hasUnseen) !== Boolean(b.hasUnseen)) {
            return a.hasUnseen ? -1 : 1;
          }
          return (b.timestamp || 0) - (a.timestamp || 0);
        });

  const trayStories: StoryItem[] = [myStoryItem, ...followedStoryItems];
  const viewableStories: StoryItem[] = trayStories.filter((s) => s.slides.length > 0);

  const handleOpenStoryCreate = () => {
    playClickSound();
    if (isGuestUser) {
      showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
      return;
    }
    setStoryCreateOpen(true);
  };

  const handleOpenDirectStoryGallery = () => {
    playClickSound();
    if (isGuestUser || !myUid) {
      showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
      return;
    }
    if (isUploadingDirectStoryRef.current) {
      return;
    }
    storyGalleryInputRef.current?.click();
  };

  const handleDirectStoryGalleryFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (isGuestUser || !myUid) {
      showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
      return;
    }
    if (isUploadingDirectStoryRef.current) return;

    const lowerName = (file.name || '').toLowerCase();
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|mov|webm|m4v|3gp|avi|mkv)$/.test(lowerName);
    const isImage =
      file.type.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp)$/.test(lowerName);

    if (!isVideo && !isImage) {
      showToast(
        language === 'hi' ? 'अमान्य फ़ाइल' : 'Invalid File',
        language === 'hi'
          ? 'कृपया गैलरी से फोटो या वीडियो चुनें।'
          : 'Please choose a photo or video from Gallery.'
      );
      return;
    }

    let detectedDurationSec: number | undefined;
    if (isVideo) {
      if (file.size > MAX_VIDEO_SIZE_BYTES) {
        showToast(
          language === 'hi' ? 'फ़ाइल बड़ी है' : 'File Too Large',
          getVideoTooLargeMessage(language === 'hi')
        );
        return;
      }
      try {
        const duration = await readVideoDurationSeconds(file);
        if (Number.isFinite(duration) && duration > 0) {
          if (duration > MAX_REEL_DURATION_SECONDS + 0.5) {
            showToast(
              language === 'hi' ? 'वीडियो लंबा है' : 'Video Too Long',
              getVideoTooLargeMessage(language === 'hi')
            );
            return;
          }
          detectedDurationSec = duration;
        }
      } catch {
        // Proceed if browser metadata probing is unavailable for this container
      }
    }

    isUploadingDirectStoryRef.current = true;
    setIsUploadingDirectStory(true);
    setDirectStoryUploadProgress(5);

    try {
      const cloudResult = await uploadMediaToCloudinary(file, {
        folder: 'stories',
        resourceType: isVideo ? 'video' : 'image',
        maxDimension: 1080,
        onProgress: (pct) => setDirectStoryUploadProgress(pct),
      });

      const verifiedStoryUrl = cloudResult.optimizedUrl || cloudResult.secureUrl;
      if (!isValidCloudinaryMediaUrl(verifiedStoryUrl)) {
        throw new Error('Cloudinary did not return a valid media URL');
      }

      const now = Date.now();
      const videoDurationSec =
        isVideo && typeof cloudResult.duration === 'number' && cloudResult.duration > 0
          ? Math.min(30, Math.max(5, Math.round(cloudResult.duration)))
          : isVideo && typeof detectedDurationSec === 'number' && detectedDurationSec > 0
          ? Math.min(30, Math.max(5, Math.round(detectedDurationSec)))
          : 5;

      const resolvedCloudinary =
        isVideo && !cloudResult.thumbnailUrl
          ? {
              ...cloudResult,
              thumbnailUrl: getCloudinaryVideoThumbnailUrl(verifiedStoryUrl) || '',
            }
          : cloudResult;

      const newSlide: StorySlide = {
        id: `slide-${now}-${Math.random().toString(36).slice(2, 7)}`,
        mediaUrl: verifiedStoryUrl,
        mediaType: isVideo ? 'video' : 'image',
        duration: videoDurationSec,
        createdAt: 'Just now',
        timestamp: now,
        expiresAt: now + STORY_TTL_MS,
        cloudinary: resolvedCloudinary,
      };

      await handleAddStorySlide(newSlide);

      playWinChime();
      try {
        confetti({
          particleCount: 50,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#00FF88', '#00E5FF', '#FFD700', '#FFFFFF'],
        });
      } catch {
        // fallback if confetti unavailable
      }
    } catch (err) {
      console.warn('Direct story upload error:', err);
      showToast(
        language === 'hi' ? 'अपलोड विफल' : 'Upload Failed',
        formatUploadErrorMessage(err, language === 'hi')
      );
    } finally {
      isUploadingDirectStoryRef.current = false;
      setIsUploadingDirectStory(false);
      setDirectStoryUploadProgress(0);
    }
  };

  const handleOpenStory = (index: number) => {
    playClickSound();
    const story = trayStories[index];
    if (!story) return;
    if (story.isMyStory && story.slides.length === 0) {
      if (isGuestUser) {
        showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
        return;
      }
      setStoryCreateOpen(true);
      return;
    }

    const viewerIdx = viewableStories.findIndex((s) => s.id === story.id);
    if (viewerIdx >= 0) {
      setActiveStoryIndex(viewerIdx);
      setStoryViewerOpen(true);
    }
  };

  const handleMarkStorySeen = (story: StoryItem) => {
    if (isGuestUser || !myUid) return;
    const latestTs = getLatestSlideTimestamp(story.slides);
    if (latestTs <= 0) return;

    setSeenStoriesMap((prev) => {
      if ((prev[story.id] || 0) >= latestTs) return prev;
      return { ...prev, [story.id]: latestTs };
    });

    void markStorySeenInFirebase(myUid, story.id, latestTs);
  };

  // Automatically prune owner's expired (>24h) story slides from Firestore while keeping Archive & Highlights permanent
  useEffect(() => {
    if (!authReady || isGuestUser || !myUid) {
      if (!myUid) {
        prunedStoryUidRef.current = null;
        recordedStorySlideViewsRef.current.clear();
      }
      return;
    }

    const myCurrentSlides = myDbStory?.slides || [];
    const hasExpiredSlide =
      myCurrentSlides.length > 0 &&
      filterActiveStorySlides(myCurrentSlides, storyNowTick).length < myCurrentSlides.length;

    if (prunedStoryUidRef.current === myUid && !hasExpiredSlide) {
      return;
    }
    prunedStoryUidRef.current = myUid;
    void pruneOwnerExpiredStoriesInFirebase(myUid);
  }, [authReady, isGuestUser, myUid, myDbStory, storyNowTick]);

  const handleRecordStorySlideView = useCallback(
    (story: StoryItem, slideId: string) => {
      if (isGuestUser || !myUid || !story?.id || !slideId) return;
      if (story.id === myUid || story.userId === myUid) return;

      const dedupeKey = `${story.id}:${slideId}`;
      if (recordedStorySlideViewsRef.current.has(dedupeKey)) return;
      recordedStorySlideViewsRef.current.add(dedupeKey);

      const profile = userProfileRef.current;
      void recordStoryViewInFirebase({
        storyId: story.id,
        viewerUid: myUid,
        viewerUsername: profile.username || profile.name || 'user',
        viewerAvatar: profile.avatarUrl || '',
        slideId,
        latestSlideTs: getLatestSlideTimestamp(story.slides),
      });
    },
    [isGuestUser, myUid]
  );

  const handleSaveHighlights = useCallback(
    async (nextHighlights: ProfileHighlight[]): Promise<ProfileHighlight[]> => {
      if (isGuestUser || !myUid) {
        showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
        throw new Error('unauthorized');
      }

      const prevHighlights = userProfileRef.current.highlights || [];
      setUserProfile((prev) => ({ ...prev, highlights: nextHighlights }));

      try {
        const saved = await saveUserHighlightsToFirebase(
          userProfileRef.current,
          nextHighlights
        );
        setUserProfile((prev) => ({ ...prev, highlights: saved }));
        return saved;
      } catch (err) {
        setUserProfile((prev) => ({ ...prev, highlights: prevHighlights }));
        console.warn('Failed to save highlights to Firebase:', err);
        showToast(
          language === 'hi' ? 'त्रुटि' : 'Error',
          language === 'hi'
            ? 'हाइलाइट सेव करने में समस्या आई।'
            : 'Could not save highlight. Please try again.'
        );
        throw err;
      }
    },
    [isGuestUser, myUid, language, t.common.loginRequiredTitle, t.toasts.storyLoginDesc]
  );

  const handleSaveSlideToHighlight = useCallback(
    async (slide: StorySlide) => {
      if (isGuestUser || !myUid) {
        showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
        return;
      }
      if (!slide?.mediaUrl || slide.mediaUrl.startsWith('blob:') || slide.mediaUrl.startsWith('data:')) {
        showToast(
          language === 'hi' ? 'त्रुटि' : 'Error',
          language === 'hi'
            ? 'केवल अपलोड की गई स्टोरी ही हाइलाइट में सेव हो सकती है।'
            : 'Only uploaded stories can be saved to Highlights.'
        );
        return;
      }

      const currentHighlights = Array.isArray(userProfileRef.current.highlights)
        ? userProfileRef.current.highlights
        : [];
      const alreadySaved = currentHighlights.some((h) =>
        (h.slides || []).some((s) => s.id === slide.id || s.mediaUrl === slide.mediaUrl)
      );
      if (alreadySaved) {
        showToast(
          language === 'hi' ? 'पहले से सेव है' : 'Already Saved',
          language === 'hi'
            ? 'यह स्टोरी पहले से आपकी प्रोफाइल हाइलाइट में है।'
            : 'This story is already saved in your Profile Highlights.'
        );
        return;
      }

      const derivedThumb =
        slide.mediaType === 'video'
          ? slide.cloudinary?.thumbnailUrl || getCloudinaryVideoThumbnailUrl(slide.mediaUrl)
          : undefined;
      const cleanSlide: StorySlide = {
        ...slide,
        ...(slide.cloudinary
          ? {
              cloudinary: derivedThumb
                ? { ...slide.cloudinary, thumbnailUrl: derivedThumb }
                : slide.cloudinary,
            }
          : derivedThumb
          ? {
              cloudinary: {
                publicId: slide.id,
                secureUrl: slide.mediaUrl,
                optimizedUrl: slide.mediaUrl,
                thumbnailUrl: derivedThumb,
                resourceType: 'video',
                format: 'mp4',
                bytes: 0,
                width: 1080,
                height: 1920,
                duration: typeof slide.duration === 'number' ? slide.duration : 5,
              },
            }
          : {}),
      };

      const defaultTitle = language === 'hi' ? 'हाइलाइट्स' : 'Highlights';
      const targetIdx = currentHighlights.findIndex((h) => {
        const lower = (h.title || '').trim().toLowerCase();
        return lower === 'highlights' || lower === 'highlight' || h.title === 'हाइलाइट्स';
      });

      let nextHighlights: ProfileHighlight[];
      if (targetIdx >= 0) {
        const existing = currentHighlights[targetIdx];
        const updated: ProfileHighlight = {
          ...existing,
          slides: [cleanSlide, ...(existing.slides || [])],
        };
        nextHighlights = currentHighlights.map((h, idx) =>
          idx === targetIdx ? updated : h
        );
      } else {
        const coverUrl =
          cleanSlide.mediaType === 'video'
            ? derivedThumb || cleanSlide.mediaUrl
            : cleanSlide.mediaUrl;
        const newHighlight: ProfileHighlight = {
          id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: defaultTitle,
          image: coverUrl,
          coverType: cleanSlide.mediaType === 'video' ? 'video' : 'image',
          slides: [cleanSlide],
          createdAt: Date.now(),
        };
        nextHighlights = [newHighlight, ...currentHighlights];
      }

      await handleSaveHighlights(nextHighlights);
      showToast(
        language === 'hi' ? 'हाइलाइट में सेव हुआ! ✨' : 'Saved to Highlights! ✨',
        language === 'hi'
          ? 'यह स्टोरी अब आपकी प्रोफाइल पर स्थायी रूप से दिखेगी।'
          : 'This story is now permanently saved on your profile.'
      );
    },
    [isGuestUser, myUid, language, handleSaveHighlights, t.common.loginRequiredTitle, t.toasts.storyLoginDesc]
  );

  const handleAddStorySlide = async (slide: StorySlide) => {
    if (isGuestUser || !myUid) {
      showToast('लॉगिन करें', 'स्टोरी लगाने के लिए कृपया पहले लॉगिन करें।');
      throw new Error('unauthorized');
    }

    const now = Date.now();
    const derivedThumb =
      slide.mediaType === 'video'
        ? slide.cloudinary?.thumbnailUrl || getCloudinaryVideoThumbnailUrl(slide.mediaUrl)
        : undefined;
    const stampedSlide: StorySlide = {
      ...slide,
      id: slide.id || `slide-${now}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: typeof slide.timestamp === 'number' && slide.timestamp > 0 ? slide.timestamp : now,
      expiresAt:
        typeof slide.expiresAt === 'number' && slide.expiresAt > 0
          ? slide.expiresAt
          : now + STORY_TTL_MS,
      createdAt: slide.createdAt || 'Just now',
      ...(slide.cloudinary
        ? {
            cloudinary: derivedThumb
              ? { ...slide.cloudinary, thumbnailUrl: derivedThumb }
              : slide.cloudinary,
          }
        : {}),
    };

    const existingSlides = filterActiveStorySlides(myDbStory?.slides || [], now);
    const updatedStory: StoryItem = {
      id: myUid,
      userId: myUid,
      username: userProfile.username || userProfile.name || 'user',
      userAvatar: userProfile.avatarUrl || '',
      isBlueTick: getEffectiveBadgeStatus(userProfile, now).isBlueActive,
      timestamp: stampedSlide.timestamp,
      slides: [stampedSlide, ...existingSlides],
    };

    const prevStoriesSnapshot = firebaseStories;
    const prevArchiveSnapshot = Array.isArray(userProfileRef.current.storyArchive)
      ? userProfileRef.current.storyArchive
      : [];

    setFirebaseStories((prev) => {
      const others = prev.filter((s) => s.id !== myUid && s.userId !== myUid);
      return [updatedStory, ...others];
    });
    setUserProfile((prev) => {
      if (prev.isGuest || !prev.uid || prev.uid === 'guest_user') return prev;
      const existingArchive = Array.isArray(prev.storyArchive) ? prev.storyArchive : [];
      const deduped = [
        stampedSlide,
        ...existingArchive.filter((s) => s.id !== stampedSlide.id),
      ].slice(0, 50);
      return { ...prev, storyArchive: deduped };
    });

    try {
      await Promise.all([
        saveStoryToFirebase(updatedStory),
        archiveUserStorySlideInFirebase(userProfileRef.current, stampedSlide),
      ]);
      showToast('स्टोरी लग गई! ✨', 'आपकी स्टोरी Firebase में सेव हो गई है (24 घंटे तक दिखेगी)।');
    } catch (err) {
      setFirebaseStories(prevStoriesSnapshot);
      setUserProfile((prev) => ({ ...prev, storyArchive: prevArchiveSnapshot }));
      console.warn('Failed to save story to Firebase:', err);
      showToast('त्रुटि', 'स्टोरी सेव करने में समस्या आई।');
      throw err;
    }
  };

  const handleArchiveMySlide = async (storyId: string, slideId: string) => {
    if (isGuestUser || !myUid) {
      showToast('लॉगिन करें', 'लॉगिन करें');
      return;
    }

    const targetStory = firebaseStories.find(
      (s) => s.id === storyId && s.userId === myUid
    );
    const targetSlide = targetStory?.slides.find((sl) => sl.id === slideId);
    if (!targetStory || !targetSlide || targetStory.userId !== myUid) {
      return;
    }

    try {
      await moveStorySlideToVaultInFirebase(userProfile, targetStory, targetSlide, 'archived');
      const remainingSlides = targetStory.slides.filter((slide) => slide.id !== slideId);
      const updatedStory: StoryItem = { ...targetStory, slides: remainingSlides };
      setFirebaseStories((prev) =>
        remainingSlides.length === 0
          ? prev.filter((s) => s.id !== targetStory.id)
          : prev.map((s) => (s.id === targetStory.id ? updatedStory : s))
      );
      showToast(
        language === 'hi' ? 'आर्काइव हो गई' : 'Story Archived',
        language === 'hi'
          ? 'स्टोरी सुरक्षित बैकअप के साथ आर्काइव में चली गई है। आप इसे कभी भी Restore कर सकते हैं।'
          : 'Story moved to Archive with safe backup. Restore it anytime.'
      );
    } catch (err) {
      console.warn('Failed to archive story slide:', err);
      showToast(
        t.common.error,
        language === 'hi' ? 'स्टोरी आर्काइव नहीं हो सकी। आपकी फ़ाइल सुरक्षित है।' : 'Could not archive story.'
      );
    }
  };

  const handleDeleteMySlide = async (storyId: string, slideId: string) => {
    if (isGuestUser || !myUid) {
      showToast('लॉगिन करें', 'लॉगिन करें');
      return;
    }

    const targetStory = firebaseStories.find(
      (s) => s.id === storyId && s.userId === myUid
    );
    const targetSlide = targetStory?.slides.find((sl) => sl.id === slideId);
    if (!targetStory || !targetSlide || targetStory.userId !== myUid) {
      return;
    }

    try {
      await moveStorySlideToVaultInFirebase(userProfile, targetStory, targetSlide, 'deleted');
      const remainingSlides = targetStory.slides.filter((slide) => slide.id !== slideId);
      const updatedStory: StoryItem = {
        ...targetStory,
        slides: remainingSlides,
      };

      setFirebaseStories((prev) => {
        if (remainingSlides.length === 0) {
          return prev.filter((s) => s.id !== targetStory.id);
        }
        return prev.map((s) => (s.id === targetStory.id ? updatedStory : s));
      });
      setUserProfile((prev) => ({
        ...prev,
        storyArchive: (prev.storyArchive || []).filter((s) => s.id !== slideId),
      }));
      showToast(
        language === 'hi' ? 'Recently Deleted में भेजा गया' : 'Moved to Recently Deleted',
        language === 'hi'
          ? 'आपकी स्टोरी 30 दिनों तक सुरक्षित है। इसे कभी भी Restore करें। Cloudinary फ़ाइल सुरक्षित है।'
          : 'Story saved for 30 days in Recently Deleted. Cloudinary file stays safe.'
      );
    } catch (err) {
      console.warn('Failed to move story slide to Recently Deleted:', err);
      showToast(
        t.common.error,
        language === 'hi' ? 'बैकअप सत्यापित न होने से स्टोरी हटाई नहीं गई।' : 'Backup verification failed; story was kept.'
      );
    }
  };

  // Filter & rank reels for For You (Smart Recommendation Algorithm) vs Following (chronological)
  const eligibleReels = React.useMemo(
    () =>
      reels.filter((r) => {
        // 7+ reports auto-hide rule: automatically hidden from public discovery
        if (r.isAutoHidden || (r.reportsCount && r.reportsCount >= 7)) {
          return false;
        }
        if (r.isArchived || r.isDeleted) {
          return false;
        }
        if (r.isAccountHidden && (isGuestUser || r.user !== userProfile.username)) {
          return false;
        }
        if (allBlockedUsernamesSet.has(r.user)) {
          return false;
        }
        if (mutedPostUsernamesSet.has(r.user)) {
          return false;
        }
        if (isPrivateRestrictedCreator(r.user)) {
          return false;
        }
        return true;
      }),
    [
      reels,
      isGuestUser,
      userProfile.username,
      allBlockedUsernamesSet,
      mutedPostUsernamesSet,
      isPrivateRestrictedCreator,
    ]
  );

  const recommendedForYouReels = React.useMemo(() => {
    const forYouCandidates = eligibleReels.filter(
      (r) => r.category === 'foryou' || r.category === 'both'
    );
    const searchHistory = loadSearchHistory(userProfile.uid);
    return rankReelsForYou(
      forYouCandidates,
      {
        profile: recommendationProfileRef.current,
        followingList: userProfile.followingList,
        searchHistory,
        sessionSeenReelIds: sessionSeenReelIdsRef.current,
        currentUsername: userProfile.username,
      },
      {
        hideNotInterested: true,
        maxConsecutivePerCreator: 1,
        emergingSlotInterval: 4,
      }
    );
    // Re-rank on catalog changes, explicit feedback, or refresh tick — never jump while actively scrolling
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligibleReels, userProfile.uid, userProfile.followingList, userProfile.username, recommendationRankTick]);

  const filteredReels = React.useMemo(() => {
    if (feedType === 'ForYou') {
      return recommendedForYouReels;
    }
    if (feedType === 'Following') {
      return eligibleReels.filter(
        (r) => r.category === 'following' || r.isFollowing || r.category === 'both'
      );
    }
    return eligibleReels;
  }, [feedType, recommendedForYouReels, eligibleReels]);

  const userReels = reels.filter(
    (r) =>
      !isGuestUser &&
      !r.isArchived &&
      !r.isDeleted &&
      Boolean(userProfile.username) &&
      (r.uid && userProfile.uid ? r.uid === userProfile.uid : r.user === userProfile.username)
  );
  const savedReels = isGuestUser ? [] : reels.filter((r) => r.isSaved && !r.isArchived && !r.isDeleted);

  const creatorLikeItems: CreatorLikeContentItem[] = React.useMemo(() => {
    if (isGuestUser || !userProfile.username) return [];
    const byId = new Map<string, CreatorLikeContentItem>();

    // Seed with local user-owned reels so newly posted / optimistically liked items appear immediately
    reels.forEach((r) => {
      if (r.user !== userProfile.username) return;
      const count = typeof r.likesCount === 'number' ? Math.max(0, r.likesCount) : 0;
      byId.set(r.id, {
        id: r.id,
        title: r.title || t.common.reel,
        posterUrl: r.posterUrl,
        mediaUrl: r.videoUrl,
        mediaType: 'reel',
        likesCount: count,
        likes: r.likes || formatCompactCount(count),
        views: r.views || '0',
        timestamp: r.timestamp || 0,
        reel: r,
      });
    });

    // Merge real-time Firebase reels & posts data
    firebaseCreatorLikeItems.forEach((fbItem) => {
      const localMatch = reels.find((r) => r.id === fbItem.id);
      byId.set(fbItem.id, {
        ...fbItem,
        reel: localMatch || fbItem.reel,
      });
    });

    return Array.from(byId.values()).sort((a, b) => {
      if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
  }, [isGuestUser, userProfile.username, reels, firebaseCreatorLikeItems, t.common.reel]);

  const handleRefreshFeedReels = async (): Promise<RefreshResultStatus> => {
    const { reels: freshReels, offline } = await refreshReelsFromFirebase();
    if (offline) {
      return 'offline';
    }

    const existingIds = new Set(reelsRef.current.map((r) => r.id));
    const newReels = freshReels.filter((r) => !existingIds.has(r.id));

    flushRecommendationProfile();
    setRecommendationRankTick((t) => t + 1);

    if (newReels.length === 0) {
      return 'no-new';
    }

    const followingListSet = new Set(userProfile.followingList || []);
    let likedIds = new Set<string>();
    let savedIds = new Set<string>();
    let dislikedIds = new Set<string>();

    if (!isGuestUser && userProfile.uid) {
      const interactions = await getUserInteractionsFromFirebase(
        userProfile.uid,
        newReels.map((r) => r.id)
      );
      likedIds = interactions.likedReelIds;
      savedIds = interactions.savedReelIds;
      dislikedIds = interactions.dislikedReelIds;
    }

    const hydratedNewReels = newReels.map((r) => ({
      ...r,
      isLiked: likedIds.has(r.id),
      isDisliked: dislikedIds.has(r.id),
      isSaved: savedIds.has(r.id),
      isFollowing: followingListSet.has(r.user),
    }));

    setReels((prev) => {
      const currentIds = new Set(prev.map((item) => item.id));
      const uniqueNew = hydratedNewReels.filter((item) => !currentIds.has(item.id));
      if (uniqueNew.length === 0) return prev;
      return [...uniqueNew, ...prev];
    });

    return 'updated';
  };

  // Sync real uploaded postsCount once on boot so stored postsCount matches actual Firebase reels
  useEffect(() => {
    if (!reelsHydratedFromDb || isGuestUser || !userProfile.uid || !userProfile.username) {
      return;
    }
    if (syncedPostsCountUidRef.current === userProfile.uid) {
      return;
    }
    syncedPostsCountUidRef.current = userProfile.uid;

    const myUploadedCount = reelsRef.current.filter((r) =>
      r.uid ? r.uid === userProfile.uid : r.user === userProfile.username
    ).length;

    if ((userProfile.postsCount ?? 0) !== myUploadedCount) {
      setUserProfile((prev) => {
        if (prev.uid !== userProfile.uid || prev.isGuest) {
          return prev;
        }
        return { ...prev, postsCount: myUploadedCount };
      });
      void updateUserPostsCountInFirebase(userProfile, myUploadedCount);
    }
  }, [reelsHydratedFromDb, isGuestUser, userProfile.uid, userProfile.username]);

  const isOwnerOfReel = (reel: ReelItem | null | undefined): boolean => {
    if (!reel || isGuestUser) return false;
    if (reel.uid) {
      return Boolean(userProfile.uid && reel.uid === userProfile.uid);
    }
    return Boolean(userProfile.username && reel.user === userProfile.username);
  };

  const handleEditReelCaption = async (
    reelId: string,
    newCaption: string
  ): Promise<{ success: boolean; error?: string }> => {
    const targetReel = reelsRef.current.find((r) => r.id === reelId) || selectedVideo;
    if (!targetReel || !isOwnerOfReel(targetReel)) {
      return { success: false, error: t.toasts.captionOnlyOwnError };
    }

    const clean = newCaption.trim();
    if (!clean) {
      return { success: false, error: t.toasts.captionEmptyError };
    }
    if (countHashtags(clean) > MAX_HASHTAGS) {
      return { success: false, error: HASHTAG_LIMIT_ERROR_MESSAGE };
    }

    try {
      const savedCaption = await updateReelCaptionInFirebase(reelId, clean);
      setReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, title: savedCaption } : r))
      );
      setSelectedVideo((prev) =>
        prev && prev.id === reelId ? { ...prev, title: savedCaption } : prev
      );
      setShareSheetReel((prev) =>
        prev && prev.id === reelId ? { ...prev, title: savedCaption } : prev
      );
      showToast(t.toasts.captionSavedTitle, t.toasts.captionSavedDesc);
      return { success: true };
    } catch (err) {
      console.warn('Failed to update reel caption:', err);
      return { success: false, error: t.toasts.captionSaveError };
    }
  };

  const handleArchiveReel = async (
    reelId: string
  ): Promise<{ success: boolean; error?: string }> => {
    const targetReel = reelsRef.current.find((r) => r.id === reelId) || selectedVideo;
    if (!targetReel || !isOwnerOfReel(targetReel) || !userProfile.uid) {
      return { success: false, error: t.toasts.reelDeleteError };
    }

    try {
      await moveReelOrPostToVaultInFirebase(userProfile, targetReel, 'archived');

      setReels((prev) => prev.filter((r) => r.id !== reelId));
      setFirebaseCreatorLikeItems((prev) => prev.filter((item) => item.id !== reelId));
      setSelectedVideo((prev) => (prev && prev.id === reelId ? null : prev));
      setShareSheetReel((prev) => (prev && prev.id === reelId ? null : prev));

      const nextPostsCount = Math.max(0, (userProfile.postsCount || 0) - 1);
      setUserProfile((prev) => ({
        ...prev,
        postsCount: Math.max(0, (prev.postsCount || 0) - 1),
      }));
      await updateUserPostsCountInFirebase(userProfile, nextPostsCount);

      showToast(
        language === 'hi' ? 'आर्काइव हो गया ✓' : 'Archived ✓',
        language === 'hi'
          ? 'आइटम सुरक्षित बैकअप के साथ आर्काइव में सेव है। Settings → Archive से कभी भी Restore करें।'
          : 'Saved in Archive with safe backup. Restore anytime from Settings → Archive.'
      );
      return { success: true };
    } catch (err) {
      console.warn('Failed to archive reel:', err);
      showToast(
        t.common.error,
        language === 'hi' ? 'आर्काइव नहीं हो सका। आपकी फ़ाइल सुरक्षित है।' : 'Failed to archive item.'
      );
      return { success: false, error: t.toasts.reelDeleteError };
    }
  };

  const handleDeleteReel = async (
    reelId: string
  ): Promise<{ success: boolean; error?: string }> => {
    const targetReel = reelsRef.current.find((r) => r.id === reelId) || selectedVideo;
    if (!targetReel || !isOwnerOfReel(targetReel) || !userProfile.uid) {
      return { success: false, error: t.toasts.reelDeleteError };
    }

    try {
      // Safe Instagram-style soft delete: verified lossless backup into Recently Deleted (30 days), Cloudinary untouched
      await moveReelOrPostToVaultInFirebase(userProfile, targetReel, 'deleted');

      setReels((prev) => prev.filter((r) => r.id !== reelId));
      setFirebaseCreatorLikeItems((prev) => prev.filter((item) => item.id !== reelId));
      setSelectedVideo((prev) => (prev && prev.id === reelId ? null : prev));
      setShareSheetReel((prev) => (prev && prev.id === reelId ? null : prev));

      const nextPostsCount = Math.max(0, (userProfile.postsCount || 0) - 1);
      setUserProfile((prev) => ({
        ...prev,
        postsCount: Math.max(0, (prev.postsCount || 0) - 1),
      }));
      await updateUserPostsCountInFirebase(userProfile, nextPostsCount);

      showToast(
        language === 'hi' ? 'Recently Deleted में भेजा गया' : 'Moved to Recently Deleted',
        language === 'hi'
          ? '30 दिनों के लिए सुरक्षित है। Settings → Recently Deleted से Restore या Permanent Delete करें।'
          : 'Saved for 30 days. Restore or delete forever from Settings → Recently Deleted.'
      );
      return { success: true };
    } catch (err) {
      console.warn('Failed to move reel to Recently Deleted:', err);
      showToast(t.common.error, t.toasts.reelDeleteError);
      return { success: false, error: t.toasts.reelDeleteError };
    }
  };

  const inFlightLifecycleRef = useRef<Record<string, Promise<{ action: 'proceed' | 'deleted'; profile: UserProfile; toastTitle?: string; toastDesc?: string }>>>({});

  const resolveAccountStatusOnSignIn = async (
    profile: UserProfile
  ): Promise<{ action: 'proceed' | 'deleted'; profile: UserProfile; toastTitle?: string; toastDesc?: string }> => {
    const uid = profile.uid;
    if (!uid || profile.isGuest || uid === 'guest_user') {
      return { action: 'proceed', profile };
    }

    const existingPromise = inFlightLifecycleRef.current[uid];
    if (existingPromise) {
      return existingPromise;
    }

    const run = (async (): Promise<{ action: 'proceed' | 'deleted'; profile: UserProfile; toastTitle?: string; toastDesc?: string }> => {
      try {
        const isPastDeletionDeadline = Boolean(
          profile.accountStatus === 'pending_deletion' &&
            typeof profile.deletionScheduledAt === 'number' &&
            profile.deletionScheduledAt > 0 &&
            Date.now() >= profile.deletionScheduledAt
        );

        if (isPastDeletionDeadline) {
          await permanentlyDeleteUserAccountInFirebase(profile);
          await deleteFirebaseAuthUserIfSignedIn();

          setReels((prev) => prev.filter((r) => r.user !== profile.username));
          setFirebaseStories((prev) => prev.filter((s) => s.userId !== uid));
          setUserProfile(EMPTY_PROFILE);
          setNotifications([]);
          setBlockedUsers([]);
          setBlockedByUsernames([]);
          setSeenStoriesMap({});
          setDiamonds(0);
          setActiveTab('Home');
          setHasEnteredApp(false);
          setAuthModalOpen(true);

          showToast(
            'खाता हमेशा के लिए मिटाया गया',
            'तय तारीख़ पूरी होने के कारण आपका खाता और सभी डेटा हमेशा के लिए मिटा दिए गए हैं।'
          );
          return { action: 'deleted', profile };
        }

        if (profile.accountStatus === 'deactivated') {
          const reactivated = await reactivateUserAccountInFirebase(profile);
          setReels((prev) =>
            prev.map((r) =>
              r.user === reactivated.username ? { ...r, isAccountHidden: false } : r
            )
          );
          return {
            action: 'proceed',
            profile: reactivated,
            toastTitle: 'खाता चालू हो गया',
            toastDesc: 'वापस आने पर स्वागत है, आपका खाता चालू है',
          };
        }

        return { action: 'proceed', profile };
      } finally {
        window.setTimeout(() => {
          delete inFlightLifecycleRef.current[uid];
        }, 1500);
      }
    })();

    inFlightLifecycleRef.current[uid] = run;
    return run;
  };

  const handleDeactivateAccount = async () => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      return;
    }

    await deactivateUserAccountInFirebase(userProfile);

    setReels((prev) =>
      prev.map((r) =>
        r.user === userProfile.username
          ? { ...r, isAccountHidden: true, isLiked: false, isDisliked: false, isSaved: false, isFollowing: false }
          : { ...r, isLiked: false, isDisliked: false, isSaved: false, isFollowing: false }
      )
    );
    setFirebaseStories((prev) => prev.filter((s) => s.userId !== userProfile.uid));

    setSettingsVisible(false);
    setSelectedVideo(null);
    setShareSheetReel(null);
    setSpinModalVisible(false);
    setVideoUploadModalVisible(false);
    setMessagesVisible(false);
    setNotificationsVisible(false);
    setSearchVisible(false);
    setSearchInitialUser(null);
    setStoryViewerOpen(false);
    setStoryCreateOpen(false);

    try {
      await logOutUser();
    } catch {
      // ignore signOut errors
    }

    setUserProfile(EMPTY_PROFILE);
    syncedLangUidRef.current = null;
    userChangedLanguageLocallyRef.current = false;
    setNotifications([]);
    setBlockedUsers([]);
    setBlockedByUsernames([]);
    setIncomingFollowRequests([]);
    setSentFollowRequestUsernames([]);
    setSeenStoriesMap({});
    setDiamonds(0);
    setActiveTab('Home');
    setHasEnteredApp(false);
    setAuthModalOpen(true);
    showToast(t.toasts.deactivatedTitle, t.toasts.deactivatedDesc);
  };

  const handleScheduleAccountDeletion = async (
    days: 7 | 30
  ): Promise<{ success: boolean; error?: string }> => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      return { success: false, error: t.common.pleaseLogin };
    }

    const reauthResult = await reauthenticateWithGoogleForAccountAction(userProfile);
    if (!reauthResult.verified) {
      return {
        success: false,
        error: reauthResult.error || t.settings.accountClosureModal.googleAuthError,
      };
    }

    const updated = await scheduleAccountDeletionInFirebase(userProfile, days);
    setUserProfile(updated);
    setReels((prev) =>
      prev.map((r) => (r.user === updated.username ? { ...r, isAccountHidden: true } : r))
    );
    setFirebaseStories((prev) => prev.filter((s) => s.userId !== updated.uid));

    setSettingsVisible(false);
    setActiveTab('Home');
    showToast(
      t.toasts.deletionScheduledTitle,
      t.toasts.deletionScheduledDesc(days)
    );
    return { success: true };
  };

  const handleCancelAccountDeletion = async () => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      return;
    }

    const updated = await cancelAccountDeletionInFirebase(userProfile);
    setUserProfile(updated);
    setReels((prev) =>
      prev.map((r) => (r.user === updated.username ? { ...r, isAccountHidden: false } : r))
    );
    showToast(t.toasts.accountSafeTitle, t.toasts.accountSafeDesc);
  };

  const handleBlockUser = async (target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }

    const targetUsername = (target.username || '').trim();
    if (!targetUsername || targetUsername === userProfile.username) return;

    const optimisticEntry: BlockedUserEntry = {
      blockId: `${userProfile.uid}__${targetUsername}`,
      blockerUid: userProfile.uid,
      blockerUsername: userProfile.username || 'user',
      blockedUid: target.uid || '',
      blockedUsername: targetUsername,
      blockedName: target.name || targetUsername,
      blockedAvatar: target.avatarUrl || '',
      blockedAt: Date.now(),
    };

    setBlockedUsers((prev) => {
      const remaining = prev.filter((b) => b.blockedUsername !== targetUsername);
      return [optimisticEntry, ...remaining];
    });

    setReels((prev) =>
      prev.map((r) => (r.user === targetUsername ? { ...r, isFollowing: false } : r))
    );

    setUserProfile((prev) => {
      const list = prev.followingList || [];
      if (!list.includes(targetUsername)) return prev;
      const nextList = list.filter((u) => u !== targetUsername);
      return { ...prev, followingList: nextList, following: nextList.length };
    });

    if (selectedVideo && selectedVideo.user === targetUsername) {
      setSelectedVideo(null);
    }

    try {
      await blockUserInFirebase(userProfile, target);
      showToast(t.toasts.blockedTitle, t.toasts.blockedDesc(targetUsername));
    } catch (err) {
      console.warn('Failed to block user in Firebase:', err);
      showToast(t.common.error, t.toasts.blockErrorDesc);
    }
  };

  const handleUnblockUser = async (targetUsername: string) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') return;
    const clean = targetUsername.trim();
    if (!clean) return;

    setBlockedUsers((prev) => prev.filter((b) => b.blockedUsername !== clean));

    try {
      await unblockUserInFirebase(userProfile, clean);
      showToast(t.toasts.unblockedTitle, t.toasts.unblockedDesc(clean));
    } catch (err) {
      console.warn('Failed to unblock user in Firebase:', err);
      showToast(t.common.error, t.toasts.unblockErrorDesc);
    }
  };

  const handleMuteUser = async (target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }
    const targetUsername = (target.username || '').trim();
    if (!targetUsername || targetUsername === userProfile.username) return;

    const optimisticEntry: MutedUserEntry = {
      ownerUid: userProfile.uid,
      mutedUid: target.uid || '',
      mutedUsername: targetUsername,
      mutedName: target.name || targetUsername,
      mutedAvatar: target.avatarUrl || '',
      mutePosts: true,
      muteStories: true,
      mutedAt: Date.now(),
    };
    setMutedUsers((prev) => [optimisticEntry, ...prev.filter((m) => m.mutedUsername !== targetUsername)]);

    try {
      await muteUserInFirebase(userProfile, { ...target, mutePosts: true, muteStories: true });
      showToast('अकाउंट म्यूट किया गया', `@${targetUsername} की पोस्ट और स्टोरी अब फ़ीड में नहीं दिखेंगी।`);
    } catch (err) {
      console.warn('Failed to mute user in Firebase:', err);
      setMutedUsers((prev) => prev.filter((m) => m.mutedUsername !== targetUsername));
      showToast(t.common.error, 'अकाउंट म्यूट नहीं हो सका।');
    }
  };

  const handleUnmuteUser = async (targetUsername: string) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') return;
    const clean = targetUsername.trim();
    if (!clean) return;

    const previous = mutedUsers;
    setMutedUsers((prev) => prev.filter((m) => m.mutedUsername !== clean));

    try {
      await unmuteUserInFirebase(userProfile, clean);
      showToast('अनम्यूट किया गया', `@${clean} की पोस्ट और स्टोरी फिर से दिखाई देंगी।`);
    } catch (err) {
      console.warn('Failed to unmute user in Firebase:', err);
      setMutedUsers(previous);
      showToast(t.common.error, 'अनम्यूट नहीं हो सका।');
    }
  };

  const handleRestrictUser = async (target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }
    const targetUsername = (target.username || '').trim();
    if (!targetUsername || targetUsername === userProfile.username) return;

    const optimisticEntry: RestrictedUserEntry = {
      ownerUid: userProfile.uid,
      restrictedUid: target.uid || '',
      restrictedUsername: targetUsername,
      restrictedName: target.name || targetUsername,
      restrictedAvatar: target.avatarUrl || '',
      restrictedAt: Date.now(),
    };
    setRestrictedUsers((prev) => [
      optimisticEntry,
      ...prev.filter((r) => r.restrictedUsername !== targetUsername),
    ]);

    try {
      await restrictUserInFirebase(userProfile, target);
      showToast('अकाउंट सीमित किया गया', `@${targetUsername} के कमेंट्स और नोटिफिकेशन सीमित कर दिए गए हैं।`);
    } catch (err) {
      console.warn('Failed to restrict user in Firebase:', err);
      setRestrictedUsers((prev) => prev.filter((r) => r.restrictedUsername !== targetUsername));
      showToast(t.common.error, 'अकाउंट सीमित नहीं हो सका।');
    }
  };

  const handleUnrestrictUser = async (targetUsername: string) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') return;
    const clean = targetUsername.trim();
    if (!clean) return;

    const previous = restrictedUsers;
    setRestrictedUsers((prev) => prev.filter((r) => r.restrictedUsername !== clean));

    try {
      await unrestrictUserInFirebase(userProfile, clean);
      showToast('प्रतिबंध हटाया गया', `@${clean} अब सामान्य रूप से संपर्क कर सकता है।`);
    } catch (err) {
      console.warn('Failed to unrestrict user in Firebase:', err);
      setRestrictedUsers(previous);
      showToast(t.common.error, 'प्रतिबंध नहीं हटाया जा सका।');
    }
  };

  const handleReportUser = async (
    target: {
      username: string;
      uid?: string;
      avatarUrl?: string;
      bio?: string;
    },
    reason: string
  ) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.common.pleaseLogin);
      return;
    }
    const targetUsername = (target.username || '').trim();
    if (!targetUsername || targetUsername === userProfile.username) return;

    try {
      const result = await submitSafetyReportInFirebase({
        targetType: 'user',
        targetId: target.uid || targetUsername,
        targetUid: target.uid,
        targetUsername,
        reporterUid: userProfile.uid,
        reporterUsername: userProfile.username,
        reason,
        targetAvatarUrl: target.avatarUrl,
        targetBio: target.bio,
      });

      if (result.rateLimited) {
        showToast('कृपया थोड़ा रुकें', `दोबारा रिपोर्ट करने से पहले ${result.waitSeconds || 5} सेकंड प्रतीक्षा करें।`);
        return;
      }
      if (result.duplicate) {
        showToast('रिपोर्ट पहले से दर्ज है', 'आप पहले ही इस अकाउंट की रिपोर्ट कर चुके हैं।');
        return;
      }
      showToast(t.toasts.reportSavedTitle, `@${targetUsername} की रिपोर्ट सुरक्षा टीम को भेज दी गई है।`);
    } catch (err) {
      console.warn('Failed to report user in Firebase:', err);
      showToast(t.common.error, 'रिपोर्ट सबमिट नहीं हो सकी। कृपया दोबारा प्रयास करें।');
    }
  };

  const handleTogglePrivacy = async () => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user' || privacyUpdating) {
      return;
    }
    const nextIsPrivate = !userProfile.isPrivate;
    const currentSettings = normalizePrivacySettings(
      userProfile.privacySettings,
      Boolean(userProfile.isPrivate)
    );
    const nextSettings: PrivacySettings = {
      ...currentSettings,
      requireFollowApproval: nextIsPrivate,
      postsVisibility:
        nextIsPrivate && currentSettings.postsVisibility === 'everyone'
          ? 'followers'
          : !nextIsPrivate && currentSettings.postsVisibility === 'followers'
            ? 'everyone'
            : currentSettings.postsVisibility,
    };
    const targetProfile = userProfile;
    setPrivacyUpdating(true);

    setUserProfile((prev) => ({
      ...prev,
      isPrivate: nextIsPrivate,
      privacySettings: nextSettings,
    }));
    setPrivateUsernames((prev) => {
      if (!targetProfile.username) return prev;
      if (nextIsPrivate) {
        return prev.includes(targetProfile.username) ? prev : [...prev, targetProfile.username];
      }
      return prev.filter((u) => u !== targetProfile.username);
    });

    try {
      const { approvedCount } = await saveUserPrivacySettingsInFirebase(
        targetProfile,
        nextSettings
      );
      if (!nextIsPrivate) {
        setIncomingFollowRequests([]);
        showToast(
          'अकाउंट पब्लिक हो गया',
          approvedCount > 0
            ? `सभी ${approvedCount} पेंडिंग फ़ॉलो रिक्वेस्ट अपने आप मंज़ूर हो गईं।`
            : 'अब कोई भी आपकी प्रोफ़ाइल और रीलें देख सकता है।'
        );
      } else {
        showToast(
          'अकाउंट प्राइवेट हो गया',
          'अब केवल आपके फ़ॉलोअर्स ही आपकी रीलें, पोस्ट और स्टोरी देख पाएँगे।'
        );
      }
    } finally {
      setPrivacyUpdating(false);
    }
  };

  const handleUpdatePrivacySettings = async (nextRaw: PrivacySettings) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user' || privacyUpdating) {
      return;
    }
    const nextSettings = normalizePrivacySettings(nextRaw, nextRaw.requireFollowApproval);
    const prevProfile = userProfile;
    setPrivacyUpdating(true);

    setUserProfile((prev) => ({
      ...prev,
      isPrivate: nextSettings.requireFollowApproval,
      privacySettings: nextSettings,
    }));
    setPrivateUsernames((prev) => {
      if (!prevProfile.username) return prev;
      if (nextSettings.requireFollowApproval) {
        return prev.includes(prevProfile.username) ? prev : [...prev, prevProfile.username];
      }
      return prev.filter((u) => u !== prevProfile.username);
    });

    try {
      const { approvedCount } = await saveUserPrivacySettingsInFirebase(
        prevProfile,
        nextSettings
      );
      if (!nextSettings.requireFollowApproval && approvedCount > 0) {
        setIncomingFollowRequests([]);
      }
      showToast('गोपनीयता सेव हुई', 'आपकी Privacy Settings Firebase में सुरक्षित सेव हो गईं।');
    } catch (err) {
      console.warn('Failed to save privacy settings:', err);
      setUserProfile(prevProfile);
      showToast(t.common.error, 'Privacy Settings सेव नहीं हो सकीं। कृपया पुनः प्रयास करें।');
    } finally {
      setPrivacyUpdating(false);
    }
  };

  const handleAcceptFollowRequest = async (req: FollowRequestItem) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') return;
    const ok = await acceptFollowRequestInFirebase(userProfile, req);
    if (ok) {
      setIncomingFollowRequests((prev) =>
        prev.filter((r) => r.requesterUid !== req.requesterUid)
      );
      showToast('रिक्वेस्ट मंज़ूर हुई', `@${req.requesterUsername} अब आपके फ़ॉलोअर हैं।`);
    }
  };

  const handleDeclineFollowRequest = async (req: FollowRequestItem) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') return;
    const ok = await declineFollowRequestInFirebase(
      userProfile.uid,
      userProfile.username,
      req.requesterUid
    );
    if (ok) {
      setIncomingFollowRequests((prev) =>
        prev.filter((r) => r.requesterUid !== req.requesterUid)
      );
      showToast('रिक्वेस्ट हटाई गई', `@${req.requesterUsername} की रिक्वेस्ट हटा दी गई।`);
    }
  };

  const handleLoadOlderNotifications = async () => {
    const uid = userProfile.uid;
    if (!uid || isGuestUser || uid === 'guest_user' || !notificationsCursor || loadingOlderNotifications) {
      return;
    }
    setLoadingOlderNotifications(true);
    try {
      const page = await getOlderNotificationsPageFromFirebase(uid, notificationsCursor, 25);
      if (page.items.length > 0) {
        setOlderNotifications((prev) => mergeAndSortNotifications(page.items, prev));
      }
      setNotificationsCursor(page.lastDoc);
      setNotificationsHasMore(page.hasMore);
    } finally {
      setLoadingOlderNotifications(false);
    }
  };

  const handleUpdateNotificationSettings = async (nextSettings: NotificationSettings) => {
    const normalized = normalizeNotificationSettings(nextSettings);
    const currentSnapshot = userProfileRef.current;
    setUserProfile((prev) => ({
      ...prev,
      notificationSettings: normalized,
    }));
    await saveUserNotificationSettingsInFirebase(currentSnapshot, normalized);
  };

  const handleOpenActorProfileFromNotification = async (username: string, actorUid?: string) => {
    setNotificationsVisible(false);
    const cleanUsername = (username || '').trim();
    if (!cleanUsername && !actorUid) return;
    if (allBlockedUsernamesSet.has(cleanUsername)) return;
    const resolved = await resolveFullUserProfileForNavigation({
      uid: actorUid,
      username: cleanUsername,
      name: cleanUsername,
      avatarUrl: '',
    });
    if (resolved) {
      setSearchInitialUser(resolved);
      setSearchVisible(true);
    } else {
      showToast(
        language === 'hi' ? 'प्रोफ़ाइल नहीं मिली' : 'Profile not found',
        language === 'hi'
          ? `@${cleanUsername} अभी उपलब्ध नहीं है।`
          : `@${cleanUsername} is not available right now.`
      );
    }
  };

  const handleMarkAllNotificationsRead = () => {
    const uid = userProfile.uid;
    if (!uid || isGuestUser || uid === 'guest_user') return;
    const unreadIds = Array.from(
      new Set([
        ...visibleUnreadNotifications.map((n) => n.id),
        ...unreadNotifications.filter((n) => !n.read).map((n) => n.id),
        ...notifications.filter((n) => !n.read).map((n) => n.id),
        ...olderNotifications.filter((n) => !n.read).map((n) => n.id),
      ])
    ).filter(Boolean);
    if (unreadIds.length === 0) return;
    const unreadSet = new Set(unreadIds);
    setNotifications((prev) => prev.map((n) => (unreadSet.has(n.id) ? { ...n, read: true } : n)));
    setUnreadNotifications((prev) => prev.filter((n) => !unreadSet.has(n.id)));
    setOlderNotifications((prev) => prev.map((n) => (unreadSet.has(n.id) ? { ...n, read: true } : n)));
    void markAllNotificationsReadInFirebase(uid, unreadIds);
  };

  const handleNotificationItemClick = async (n: NotificationItem) => {
    const uid = userProfile.uid;
    if (!n.read && uid && !isGuestUser && uid !== 'guest_user') {
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, read: true } : item)));
      setUnreadNotifications((prev) => prev.filter((item) => item.id !== n.id));
      setOlderNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, read: true } : item)));
      void markNotificationReadInFirebase(uid, n.id);
    }

    setNotificationsVisible(false);

    if (n.type === 'safety_warning') {
      return;
    }

    if (n.type === 'message') {
      if (n.actorUid && !allBlockedUsernamesSet.has(n.actorUsername)) {
        setMessagesInitialPeer({
          uid: n.actorUid,
          username: n.actorUsername,
          name: n.actorName || n.actorUsername,
          avatarUrl: n.actorAvatar || '',
        });
      } else {
        setMessagesInitialPeer(null);
      }
      setMessagesVisible(true);
      return;
    }

    if (n.type === 'follow' || n.type === 'follow_request' || !n.reelId) {
      await handleOpenActorProfileFromNotification(n.actorUsername, n.actorUid);
      return;
    }

    const shouldOpenComments =
      n.type === 'comment' ||
      n.type === 'reply' ||
      n.targetType === 'comment' ||
      n.targetType === 'reply';

    let targetReel = reelsRef.current.find((r) => r.id === n.reelId) || null;
    if (!targetReel) {
      const fetched = await getReelsByIdsFromFirebase([n.reelId]);
      if (fetched.length > 0) {
        targetReel = {
          ...fetched[0],
          isLiked: false,
          isDisliked: false,
          isSaved: false,
          isFollowing: Boolean(userProfileRef.current.followingList?.includes(fetched[0].user)),
        };
        setReels((prev) =>
          prev.some((item) => item.id === targetReel!.id) ? prev : [targetReel!, ...prev]
        );
      }
    }

    if (targetReel) {
      setOpenCommentsOnReelOpen(shouldOpenComments);
      setSelectedVideo(targetReel);
    } else {
      showToast(
        language === 'hi' ? 'कंटेंट उपलब्ध नहीं' : 'Content unavailable',
        language === 'hi'
          ? 'यह पोस्ट या रील अब उपलब्ध नहीं है या हटाई जा चुकी है।'
          : 'This post or reel is no longer available.'
      );
    }
  };

  const handleRemoveFollower = async (follower: FollowListUser) => {
    if (isGuestUser || !userProfile.uid || userProfile.uid === 'guest_user') return;
    const ok = await removeFollowerInFirebase(
      userProfile.uid,
      userProfile.username,
      follower.uid,
      follower.username
    );
    if (ok) {
      showToast('फ़ॉलोअर हटाया गया', `@${follower.username} को आपके फ़ॉलोअर्स से हटा दिया गया है।`);
    }
  };

  const handleAuthComplete = async (newProfile: UserProfile, redirectHome: boolean) => {
    let finalProfile = newProfile;
    if (newProfile.uid && newProfile.uid !== 'guest_user') {
      const existingDbProfile = await getUserProfileFromFirebase(newProfile.uid);
      if (existingDbProfile) {
        finalProfile = {
          ...newProfile,
          ...existingDbProfile,
          uid: newProfile.uid,
        };
      } else {
        const profileWithLang = { ...newProfile, preferredLanguage: languageRef.current };
        await saveUserProfileToFirebase(profileWithLang);
        finalProfile = profileWithLang;
      }
    }

    const resolved = await resolveAccountStatusOnSignIn({
      ...EMPTY_PROFILE,
      ...finalProfile,
    });
    if (resolved.action === 'deleted') {
      return;
    }

    const langSyncedProfile = syncLanguageAfterSignIn(resolved.profile);
    const withReferralCode = await ensureUserReferralCodeInFirebase(langSyncedProfile);
    const finalSyncedProfile = await reconcileExpiredBadges(withReferralCode, getSyncedNowMs());
    const activeBundle = translations[languageRef.current];
    setUserProfile(finalSyncedProfile);
    setDiamonds(
      finalSyncedProfile.isGuest ? 0 : Math.max(0, finalSyncedProfile.diamonds ?? 0)
    );
    setHasEnteredApp(true);
    if (redirectHome) {
      setActiveTab('Home');
    }
    setAuthModalOpen(false);
    if (resolved.toastTitle && resolved.toastDesc) {
      showToast(resolved.toastTitle, resolved.toastDesc);
    } else {
      showToast(
        activeBundle.toasts.welcomeTitle,
        activeBundle.toasts.welcomeDesc(finalSyncedProfile.name || finalSyncedProfile.username)
      );
    }
  };

  const handleSaveProfileEdit = async (updates: {
    name: string;
    username: string;
    bio: string;
    profileColor?: 'green' | 'pink';
  }): Promise<{ success: boolean; error?: string }> => {
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      showToast(t.common.loginRequiredTitle, t.toasts.profileEditLoginDesc);
      return { success: false, error: t.common.pleaseLogin };
    }

    const result = await updateUserProfileDetailsInFirebase(userProfile, updates);
    if (!result.success || !result.profile) {
      return { success: false, error: result.error || t.toasts.profileSaveError };
    }

    setUserProfile(result.profile);
    showToast(t.toasts.profileUpdatedTitle, t.toasts.profileUpdatedDesc);
    return { success: true };
  };

  // Full-Screen Login Page Gate: shown on initial launch if not logged in & after logout until user selects Mobile, Google, or Guest
  if (!hasEnteredApp) {
    return (
      <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center selection:bg-[#00FF88] selection:text-black font-sans antialiased">
        {toastMessage && (
          <div className="fixed top-4 left-4 right-4 max-w-md mx-auto z-[70] bg-[#1A231D] border border-emerald-500/40 rounded-xl p-3 shadow-2xl flex items-start gap-2.5 animate-slideDown">
            <Sparkles size={16} className="text-[#00FF88] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white">{toastMessage.title}</p>
              <p className="text-[11px] text-zinc-200">{toastMessage.desc}</p>
            </div>
            <button
              onClick={() => setToastMessage(null)}
              className="text-zinc-400 hover:text-white text-xs"
            >
              ✕
            </button>
          </div>
        )}
        <AuthModal
          isOpen={true}
          canClose={false}
          onClose={() => {
            // Cannot dismiss login screen until user chooses Mobile Number, Google, or Guest
          }}
          onContinueAsGuest={handleContinueAsGuest}
          onLanguageChange={handleChangeLanguage}
          onAuthSuccess={(newProfile) => {
            void handleAuthComplete(newProfile, true);
          }}
        />
      </div>
    );
  }

  const isSwipeBlockedByOverlay =
    selectedVideo !== null ||
    Boolean(shareSheetReel) ||
    settingsVisible ||
    spinModalVisible ||
    videoUploadModalVisible ||
    messagesVisible ||
    notificationsVisible ||
    searchVisible ||
    authModalOpen ||
    storyViewerOpen ||
    storyCreateOpen ||
    isCameraRecording;

  const shouldIgnorePageSwipeTarget = (
    target: EventTarget | null,
    boundary: HTMLElement | null
  ): boolean => {
    let cur = target instanceof HTMLElement ? target : null;
    while (cur && cur !== boundary) {
      if (
        cur.dataset.noPageSwipe === 'true' ||
        cur.matches('.fixed.inset-0, [role="dialog"], input, textarea, select')
      ) {
        return true;
      }
      const overflowX = window.getComputedStyle(cur).overflowX;
      if ((overflowX === 'auto' || overflowX === 'scroll') && cur.scrollWidth > cur.clientWidth + 2) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  };

  const switchMainTab = (nextTab: ActiveTab) => {
    if (nextTab === activeTab) return;
    const currIdx = MAIN_SWIPE_TABS.indexOf(activeTab as 'Home' | 'Create' | 'Profile');
    const nextIdx = MAIN_SWIPE_TABS.indexOf(nextTab as 'Home' | 'Create' | 'Profile');
    if (currIdx !== -1 && nextIdx !== -1) {
      setPageSlideDirection(nextIdx > currIdx ? 'forward' : 'backward');
    } else {
      setPageSlideDirection(null);
    }
    setActiveTab(nextTab);
  };

  const handlePageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isSwipeBlockedByOverlay || e.touches.length !== 1) {
      pageSwipeTouchRef.current = null;
      return;
    }
    const touch = e.touches[0];
    const blocked = shouldIgnorePageSwipeTarget(e.target, e.currentTarget);
    pageSwipeTouchRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      blocked,
    };
  };

  const handlePageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length > 1 && pageSwipeTouchRef.current) {
      pageSwipeTouchRef.current.blocked = true;
    }
  };

  const handlePageTouchCancel = () => {
    pageSwipeTouchRef.current = null;
  };

  const handlePageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = pageSwipeTouchRef.current;
    pageSwipeTouchRef.current = null;
    if (!start || start.blocked || isSwipeBlockedByOverlay) return;

    const touch = e.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - start.startX;
    const dy = touch.clientY - start.startY;

    if (Math.abs(dx) < 80 || Math.abs(dx) <= Math.abs(dy)) {
      return;
    }

    const currentIndex = MAIN_SWIPE_TABS.indexOf(activeTab as 'Home' | 'Create' | 'Profile');
    if (currentIndex === -1) return;

    if (dx < 0 && currentIndex < MAIN_SWIPE_TABS.length - 1) {
      switchMainTab(MAIN_SWIPE_TABS[currentIndex + 1]);
    } else if (dx > 0 && currentIndex > 0) {
      switchMainTab(MAIN_SWIPE_TABS[currentIndex - 1]);
    }
  };

  return (
    <div className="min-h-screen bg-[#07090D] text-white flex flex-col items-center justify-start selection:bg-[#00FF88] selection:text-black font-sans antialiased">
      {/* Top Desktop App Control Toolbar */}
      <header className="w-full bg-[#0D1117] border-b border-zinc-800/80 px-4 py-2 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-bold text-sm tracking-tight text-[#00FF88]">
            <span className="w-6 h-6 rounded-md bg-[#00FF88] text-black flex items-center justify-center font-extrabold text-xs">
              ∞
            </span>
            <span>Infinity Social</span>
          </div>
          <span className="text-zinc-600 text-xs hidden sm:inline">|</span>
          <span className="text-zinc-400 text-xs hidden sm:inline">
            {t.nav.tagline}
          </span>
        </div>

        {/* Quick Action Controls in Toolbar */}
        <div className="flex items-center gap-2">
          {/* Post Story Button Shortcut */}
          <button
            onClick={handleOpenStoryCreate}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[#00FF88] text-xs font-bold flex items-center gap-1.5 transition-all"
            title={t.nav.addStory}
          >
            <Plus size={13} />
            <span className="hidden sm:inline">{t.nav.addStory}</span>
          </button>

          {/* Direct Upload Video Button */}
          <button
            onClick={() => {
              playClickSound();
              if (isGuestUser) {
                showToast(
                  t.common.loginRequiredTitle,
                  language === 'hi'
                    ? 'गेस्ट अपलोड नहीं कर सकते। कृपया पहले लॉगिन करें।'
                    : 'Guests cannot upload. Please log in first.'
                );
                setAuthModalOpen(true);
                return;
              }
              setVideoUploadModalVisible(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#00FF88] hover:bg-[#00e57a] text-black text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 shadow-[0_0_15px_rgba(0,255,136,0.3)]"
            title={t.nav.uploadVideo}
          >
            <Upload size={13} />
            <span className="hidden sm:inline">{t.nav.uploadVideo}</span>
            <span className="sm:hidden">{t.nav.uploadShort}</span>
          </button>

          {/* Test Diamonds Trigger (only visible for logged-in users) */}
          {!isGuestUser && (
            <button
              onClick={() => {
                playClickSound();
                setSpinModalVisible(true);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#FFD700]/15 hover:bg-[#FFD700]/25 text-[#FFD700] border border-[#FFD700]/30 text-xs font-bold flex items-center gap-1.5 transition-all"
              title={t.nav.spinWinTitle}
            >
              <span>💎</span>
              <span className="hidden sm:inline">{t.nav.testDiamondsLabel}</span>
              <span className="hidden md:inline">({diamonds})</span>
            </button>
          )}

          {/* Mobile Frame Toggle */}
          <button
            onClick={() => {
              playClickSound();
              setIsMobileFrame(!isMobileFrame);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              isMobileFrame
                ? 'bg-zinc-800 border-zinc-700 text-zinc-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
            }`}
            title={isMobileFrame ? t.nav.switchToFull : t.nav.switchToMobile}
          >
            {isMobileFrame ? <Smartphone size={13} /> : <Monitor size={13} />}
            <span className="hidden sm:inline">{isMobileFrame ? t.nav.mobile : t.nav.full}</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main
        className={`w-full transition-all duration-300 relative flex flex-col ${
          isMobileFrame
            ? 'max-w-[430px] my-0 sm:my-3 sm:rounded-3xl border-0 sm:border-4 border-zinc-800 shadow-[0_0_50px_rgba(0,0,0,0.85)] overflow-hidden min-h-screen sm:min-h-[860px] sm:max-h-[920px] bg-black'
            : 'max-w-2xl min-h-[calc(100vh-50px)] bg-black'
        }`}
      >

        {/* Shared hidden Gallery input for unified direct Story upload (Home & Profile blue '+' buttons) */}
        <input
          ref={storyGalleryInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={handleDirectStoryGalleryFileSelected}
        />

        {/* Direct Story Uploading Progress Banner */}
        {isUploadingDirectStory && (
          <div className="absolute top-12 left-4 right-4 z-40 bg-[#101B24] border border-[#0095F6]/50 rounded-xl p-3 shadow-2xl flex items-center gap-3 animate-slideDown">
            <div className="w-4 h-4 rounded-full border-2 border-[#0095F6]/30 border-t-[#0095F6] animate-spin shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white">
                {language === 'hi'
                  ? `स्टोरी अपलोड हो रही है... ${directStoryUploadProgress}%`
                  : `Uploading Story... ${directStoryUploadProgress}%`}
              </p>
              <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden mt-1.5">
                <div
                  className="h-full bg-[#0095F6] transition-all duration-200"
                  style={{ width: `${Math.max(8, directStoryUploadProgress)}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification Banner */}
        {toastMessage && (
          <div className="absolute top-12 left-4 right-4 z-40 bg-[#1A231D] border border-emerald-500/40 rounded-xl p-3 shadow-2xl flex items-start gap-2.5 animate-slideDown">
            <Sparkles size={16} className="text-[#00FF88] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white">{toastMessage.title}</p>
              <p className="text-[11px] text-zinc-300">{toastMessage.desc}</p>
            </div>
            <button
              onClick={() => setToastMessage(null)}
              className="text-zinc-400 hover:text-white text-xs"
            >
              ✕
            </button>
          </div>
        )}

        <div
          className="flex-1 min-h-0 flex flex-col overflow-x-hidden"
          onTouchStart={handlePageTouchStart}
          onTouchMove={handlePageTouchMove}
          onTouchEnd={handlePageTouchEnd}
          onTouchCancel={handlePageTouchCancel}
        >
          <div
            key={activeTab}
            className={`flex-1 min-h-0 flex flex-col ${
              pageSlideDirection === 'forward'
                ? 'animate-page-slide-left'
                : pageSlideDirection === 'backward'
                ? 'animate-page-slide-right'
                : ''
            }`}
          >
            {/* ---------------- 1. HOME SCREEN (INFINITY FEED) ---------------- */}
            {activeTab === 'Home' && (
              <HomeFeedView
                reels={filteredReels}
                stories={trayStories}
                userProfile={userProfile}
                diamonds={diamonds}
                feedType={feedType}
                setFeedType={setFeedType}
                onOpenStory={handleOpenStory}
                onOpenStoryCreate={handleOpenStoryCreate}
                onOpenStoryGalleryUpload={handleOpenDirectStoryGallery}
                onOpenSpin={() => {
                  spinSourceRef.current = 'other';
                  setSpinModalVisible(true);
                }}
                unreadNotificationsCount={unreadNotificationsCount}
                onOpenNotifications={() => {
                  setNotificationsVisible(true);
                }}
                onOpenMessages={() => {
                  setMessagesInitialPeer(null);
                  setMessagesVisible(true);
                }}
                onOpenSearch={() => setSearchVisible(true)}
                onSelectReel={(reel) => {
                  viewerReelsSnapshotRef.current = filteredReels;
                  setSelectedVideo(reel);
                }}
                onRefreshFeed={handleRefreshFeedReels}
                onOpenCreate={() => switchMainTab('Create')}
                deletionScheduledAt={userProfile.deletionScheduledAt}
                onCancelDeletion={handleCancelAccountDeletion}
              />
            )}

            {/* ---------------- 2. SEARCH / EXPLORE SCREEN ---------------- */}
            {activeTab === 'Search' && (
              <ExploreView
                reels={reels.filter(
                  (r) =>
                    !r.isAutoHidden &&
                    (r.reportsCount || 0) < 7 &&
                    !allBlockedUsernamesSet.has(r.user) &&
                    !isPrivateRestrictedCreator(r.user) &&
                    (!r.isAccountHidden || (!isGuestUser && r.user === userProfile.username))
                )}
                onSelectReel={(r) => {
                  const existing = reels.find((item) => item.id === r.id);
                  const reelToPlay = existing
                    ? { ...r, ...existing }
                    : {
                        ...r,
                        isLiked: false,
                        isDisliked: false,
                        isSaved: false,
                        isFollowing: Boolean(userProfile.followingList?.includes(r.user)),
                      };
                  if (!existing) {
                    setReels((prev) => [reelToPlay, ...prev]);
                  }
                  setSelectedVideo(reelToPlay);
                }}
                onRefreshFeed={handleRefreshFeedReels}
                onOpenCreate={() => switchMainTab('Create')}
                followingList={userProfile.followingList || []}
                currentUserUid={isGuestUser ? 'guest' : userProfile.uid}
                currentUsername={userProfile.username}
                isGuest={isGuestUser}
                blockedUsernames={blockedByMeUsernames}
                blockedByUsernames={blockedByUsernames}
                privateUsernames={privateUsernames}
                followersOnlyUsernames={followersOnlyUsernames}
                onlyMeUsernames={onlyMeUsernames}
                onOpenUserProfile={(targetUser) => {
                  setSearchInitialUser(targetUser);
                  setSearchVisible(true);
                }}
              />
            )}

            {/* ---------------- 3. CREATE / CAMERA SCREEN ---------------- */}
            {activeTab === 'Create' && (
              <div className="flex-1 min-h-0 flex flex-col bg-[#111] overflow-hidden">
                <CameraCreateView
                  createMode={createMode}
                  setCreateMode={setCreateMode}
                  onPublishReel={handlePublishReel}
                  userProfileName={userProfile.name}
                  userProfileUsername={userProfile.username}
                  onOpenUploadModal={() => {
                    if (isGuestUser) {
                      showToast(
                        t.common.loginRequiredTitle,
                        language === 'hi'
                          ? 'गेस्ट अपलोड नहीं कर सकते। कृपया पहले लॉगिन करें।'
                          : 'Guests cannot upload. Please log in first.'
                      );
                      setAuthModalOpen(true);
                      return;
                    }
                    setVideoUploadModalVisible(true);
                  }}
                  onRecordingChange={setIsCameraRecording}
                  isGuest={isGuestUser}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  dailyVideoUploads={userProfile.dailyVideoUploads}
                  onRefreshDailyVideoUploads={handleRefreshDailyVideoUploads}
                  onRecordDailyVideoUpload={handleRecordDailyVideoUpload}
                />
              </div>
            )}

            {/* ---------------- 4. PROFILE SCREEN ---------------- */}
            {activeTab === 'Profile' && (
              <div className="flex-1 min-h-0 flex flex-col bg-black overflow-y-auto">
                <ProfileView
                  userProfile={userProfile}
                  diamonds={diamonds}
                  userReels={userReels}
                  savedReels={savedReels}
                  allReels={reels}
                  allLikesItems={creatorLikeItems}
                  onOpenSettings={() => setSettingsVisible(true)}
                  onSelectReel={(reel) => setSelectedVideo(reel)}
                  onUpdateProfile={(updated) => {
                    if (isGuestUser) return;
                    const next = { ...userProfile, ...updated };
                    setUserProfile(next);
                    saveUserProfileToFirebase(next);
                  }}
                  onSaveProfileEdit={handleSaveProfileEdit}
                  onToggleFollow={handleToggleFollow}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onOpenSpin={() => {
                    spinSourceRef.current = 'other';
                    setSpinModalVisible(true);
                  }}
                  blockedUsernames={blockedByMeUsernames}
                  blockedByUsernames={blockedByUsernames}
                  sentFollowRequestUsernames={sentFollowRequestUsernames}
                  onRemoveFollower={handleRemoveFollower}
                  onOpenUserProfile={async (targetUser: FollowListUser) => {
                    const fullProfile = await resolveFullUserProfileForNavigation(targetUser);
                    setSearchInitialUser(fullProfile);
                    setSearchVisible(true);
                  }}
                  myStorySlides={myDbStory?.slides || []}
                  onOpenStoryCreate={handleOpenStoryCreate}
                  onOpenStoryGalleryUpload={handleOpenDirectStoryGallery}
                  onSaveHighlights={handleSaveHighlights}
                  rewardsConfig={rewardsConfig}
                  serverTimeOffsetMs={serverTimeOffsetMs}
                  onOpenBadgesRewards={() => {
                    setOpenSettingsToBadgesRewards(true);
                    setSettingsVisible(true);
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* ---------------- 5. BOTTOM NAVIGATION BAR (Home, Plus, Profile) ---------------- */}
        <nav className="h-16 bg-black border-t border-zinc-900/80 flex items-center justify-around px-8 shrink-0 select-none z-20">
          {/* 1. Home Button */}
          <button
            onClick={() => {
              playClickSound();
              switchMainTab('Home');
            }}
            className="flex flex-col items-center justify-center gap-1 transition-transform active:scale-90"
            aria-label={t.nav.home}
          >
            <HomeIcon
              size={24}
              className={activeTab === 'Home' ? 'fill-white text-white' : 'text-zinc-500 hover:text-white'}
            />
            <span
              className={`text-[10px] ${
                activeTab === 'Home' ? 'font-bold text-white' : 'font-medium text-zinc-500'
              }`}
            >
              {t.nav.home}
            </span>
          </button>

          {/* 2. Center Floating Create (+) Button (Solid green, no multi-color gradient) */}
          <button
            onClick={() => {
              playClickSound();
              switchMainTab('Create');
            }}
            className="w-11 h-11 bg-[#00FF88] text-black rounded-full flex items-center justify-center shadow-md hover:bg-[#00e57a] active:scale-95 transition-all min-h-[44px] min-w-[44px]"
            aria-label={t.nav.createAria}
          >
            <Plus size={24} strokeWidth={2.5} className="text-black" />
          </button>

          {/* 3. Profile Button */}
          <button
            onClick={() => {
              playClickSound();
              switchMainTab('Profile');
            }}
            className="flex flex-col items-center justify-center gap-1 transition-transform active:scale-90"
            aria-label={t.nav.profile}
          >
            <div
              className={`w-6 h-6 rounded-full p-[1.5px] transition-all ${
                activeTab === 'Profile' ? 'ring-2' : ''
              }`}
              style={{ borderColor: getActiveThemeColorHex(userProfile, Date.now() + serverTimeOffsetMs) }}
            >
              {userProfile.avatarUrl ? (
                <SmartImage
                  src={userProfile.avatarUrl}
                  alt="Profile"
                  preset="avatar"
                  sizes="28px"
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <CircleUser size={22} className="text-zinc-400" />
              )}
            </div>
            <span
              className={`text-[10px] ${
                activeTab === 'Profile' ? 'font-bold text-white' : 'font-medium text-zinc-400'
              }`}
            >
              {t.nav.profile}
            </span>
          </button>
        </nav>

        {/* ---------------- MODALS & DRAWERS ---------------- */}

        {/* SHARE SHEET MODAL */}
        {shareSheetReel && (
          <ShareSheetModal
            isOpen={!!shareSheetReel}
            onClose={() => setShareSheetReel(null)}
            reel={shareSheetReel}
            onShareReel={handleShareReelSignal}
            onNotInterested={handleNotInterestedReel}
            onAddToStory={(reelToShare) => {
              if (isGuestUser) {
                showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
                return;
              }
              const now = Date.now();
              void handleAddStorySlide({
                id: `slide-${now}-${Math.random().toString(36).slice(2, 7)}`,
                mediaUrl: reelToShare.posterUrl,
                mediaType: 'image',
                duration: 5,
                caption: `Shared Reel: ${reelToShare.title} by @${reelToShare.user}`,
                soundTitle: reelToShare.soundTitle,
                createdAt: 'Just now',
                timestamp: now,
                expiresAt: now + STORY_TTL_MS,
              }).catch(() => {});
            }}
          />
        )}

        {/* REEL VIEWER */}
        {selectedVideo && (
          <ReelViewerModal
            reels={
              viewerReelsSnapshotRef.current && viewerReelsSnapshotRef.current.length > 0
                ? viewerReelsSnapshotRef.current.map(
                    (snapReel) => reels.find((r) => r.id === snapReel.id) || snapReel
                  )
                : filteredReels.length > 0
                ? filteredReels
                : reels.filter(
                    (r) => !allBlockedUsernamesSet.has(r.user) && !isPrivateRestrictedCreator(r.user)
                  )
            }
            currentReel={selectedVideo}
            onClose={() => {
              viewerReelsSnapshotRef.current = null;
              flushRecommendationProfile();
              setRecommendationRankTick((t) => t + 1);
              setSelectedVideo(null);
              setOpenCommentsOnReelOpen(false);
            }}
            onTrackWatch={handleTrackReelWatch}
            onShareReel={handleShareReelSignal}
            onNotInterested={handleNotInterestedReel}
            onOpenSpin={() => {
              spinSourceRef.current = 'reel_gift';
              setSpinModalVisible(true);
            }}
            lastGiftSpinAt={userProfile.lastGiftSpinAt}
            serverTimeOffsetMs={serverTimeOffsetMs}
            onToggleLike={handleToggleLike}
            onToggleSave={handleToggleSave}
            onToggleFollow={handleToggleFollow}
            onAddComment={handleAddComment}
            onToggleCommentLike={handleToggleCommentLike}
            onDeleteComment={handleDeleteComment}
            onCommentRepliesCountChange={handleCommentRepliesCountChange}
            onSelectReel={(r) => {
              setOpenCommentsOnReelOpen(false);
              setSelectedVideo(r);
            }}
            onReportReel={handleReportReel}
            onReportComment={handleReportComment}
            onDislikeReel={handleDislikeReel}
            isGuest={Boolean(userProfile.isGuest)}
            onOpenAuth={() => setAuthModalOpen(true)}
            currentUsername={userProfile.username}
            currentUserUid={userProfile.uid}
            currentUserAvatar={userProfile.avatarUrl}
            currentUserProfile={userProfile}
            initialOpenComments={openCommentsOnReelOpen}
            blockedUsernames={blockedByMeUsernames}
            blockedByUsernames={blockedByUsernames}
            mutedUsernames={mutedUsernames}
            restrictedUsernames={restrictedUsernames}
            privateUsernames={privateUsernames}
            followingList={userProfile.followingList || []}
            sentFollowRequestUsernames={sentFollowRequestUsernames}
            onBlockUser={handleBlockUser}
            onMuteUser={handleMuteUser}
            onUnmuteUser={handleUnmuteUser}
            onRestrictUser={handleRestrictUser}
            onUnrestrictUser={handleUnrestrictUser}
            onEditReelCaption={handleEditReelCaption}
            onArchiveReel={handleArchiveReel}
            onDeleteReel={handleDeleteReel}
            currentUserDiamonds={diamonds}
            onSendDiamondsToCreator={handleSendDiamondsToCreator}
            onAddToStory={(reelToShare) => {
              if (isGuestUser) {
                showToast(t.common.loginRequiredTitle, t.toasts.storyLoginDesc);
                return;
              }
              const now = Date.now();
              void handleAddStorySlide({
                id: `slide-${now}-${Math.random().toString(36).slice(2, 7)}`,
                mediaUrl: reelToShare.posterUrl,
                mediaType: 'image',
                duration: 5,
                caption: `Shared Reel: ${reelToShare.title} by @${reelToShare.user}`,
                soundTitle: reelToShare.soundTitle,
                createdAt: 'Just now',
                timestamp: now,
                expiresAt: now + STORY_TTL_MS,
              }).catch(() => {});
            }}
          />
        )}

        {/* STORY VIEWER MODAL ("स्टोरी देखने का ऑप्शन") */}
        <StoryViewerModal
          stories={viewableStories}
          initialStoryIndex={activeStoryIndex}
          isOpen={storyViewerOpen}
          onClose={() => setStoryViewerOpen(false)}
          currentUserUid={userProfile.uid}
          currentUsername={userProfile.username}
          currentUserAvatar={userProfile.avatarUrl}
          onMarkStorySeen={handleMarkStorySeen}
          onRecordSlideView={handleRecordStorySlideView}
          onArchiveMySlide={handleArchiveMySlide}
          onDeleteMySlide={handleDeleteMySlide}
          onSaveSlideToHighlight={handleSaveSlideToHighlight}
        />

        {/* STORY CREATOR MODAL ("स्टोरी लगाने का ऑप्शन") */}
        <StoryCreateModal
          isOpen={storyCreateOpen}
          onClose={() => setStoryCreateOpen(false)}
          onAddStorySlide={handleAddStorySlide}
          username={userProfile.username}
        />

        {/* SETTINGS & PRIVACY MODAL */}
        <SettingsModal
          isOpen={settingsVisible}
          onClose={() => {
            setSettingsVisible(false);
            setOpenSettingsToBadgesRewards(false);
            setOpenSettingsToNotifications(false);
          }}
          onLogout={handleLogout}
          dailyFollows={userProfile.dailyFollows}
          isPrivate={userProfile.isPrivate}
          privacyUpdating={privacyUpdating}
          userProfile={userProfile}
          goldenThemeEnabled={Boolean(userProfile.goldenThemeEnabled)}
          onToggleGoldenTheme={handleToggleGoldenTheme}
          onDeactivateAccount={handleDeactivateAccount}
          onScheduleDeletion={handleScheduleAccountDeletion}
          onCancelDeletion={handleCancelAccountDeletion}
          blockedUsers={blockedUsers}
          onUnblockUser={handleUnblockUser}
          mutedUsers={mutedUsers}
          onUnmuteUser={handleUnmuteUser}
          restrictedUsers={restrictedUsers}
          onUnrestrictUser={handleUnrestrictUser}
          followRequests={incomingFollowRequests}
          onAcceptFollowRequest={handleAcceptFollowRequest}
          onDeclineFollowRequest={handleDeclineFollowRequest}
          onLanguageChange={handleChangeLanguage}
          rewardsConfig={rewardsConfig}
          serverTimeOffsetMs={serverTimeOffsetMs}
          initialSubModal={
            openSettingsToNotifications
              ? 'notification-settings'
              : openSettingsToBadgesRewards
              ? 'badges-rewards'
              : null
          }
          notificationSettings={notificationSettings}
          onUpdateNotificationSettings={handleUpdateNotificationSettings}
          privacySettings={userProfile.privacySettings}
          onUpdatePrivacySettings={handleUpdatePrivacySettings}
          onProfileUpdated={(updated) => setUserProfile(updated)}
          onRewardsConfigUpdated={(cfg) => setRewardsConfig(cfg)}
          onShowToast={showToast}
          onOpenAuth={() => {
            setSettingsVisible(false);
            setOpenSettingsToBadgesRewards(false);
            setOpenSettingsToNotifications(false);
            setAuthModalOpen(true);
          }}
          onTogglePrivacy={() => {
            void handleTogglePrivacy();
          }}
          onOpenArchive={() => {
            setSettingsVisible(false);
            setOpenSettingsToBadgesRewards(false);
            setOpenSettingsToNotifications(false);
            setVaultModalMode('archived');
            setVaultModalOpen(true);
          }}
          onOpenRecentlyDeleted={() => {
            setSettingsVisible(false);
            setOpenSettingsToBadgesRewards(false);
            setOpenSettingsToNotifications(false);
            setVaultModalMode('deleted');
            setVaultModalOpen(true);
          }}
        />

        {/* ARCHIVE & RECENTLY DELETED MODAL (Instagram-style Vault) */}
        <ArchiveAndDeletedModal
          isOpen={vaultModalOpen}
          mode={vaultModalMode}
          onClose={() => setVaultModalOpen(false)}
          userProfile={userProfile}
          onShowToast={showToast}
          onRestoredReel={(restored) => {
            setReels((prev) => {
              const filtered = prev.filter((r) => r.id !== restored.id);
              return [restored, ...filtered].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            });
            const nextCount = Math.max(0, (userProfileRef.current.postsCount || 0) + 1);
            setUserProfile((prev) => ({
              ...prev,
              postsCount: Math.max(0, (prev.postsCount || 0) + 1),
            }));
            void updateUserPostsCountInFirebase(userProfileRef.current, nextCount);
          }}
          onRestoredStory={(slide, active) => {
            setUserProfile((prev) => {
              const existing = Array.isArray(prev.storyArchive) ? prev.storyArchive : [];
              const next = [slide, ...existing.filter((s) => s.id !== slide.id)].slice(0, 50);
              return { ...prev, storyArchive: next };
            });
            if (active && myUid) {
              setFirebaseStories((prev) => {
                const mine = prev.find((s) => s.id === myUid || s.userId === myUid);
                const otherStories = prev.filter((s) => s.id !== myUid && s.userId !== myUid);
                const nextSlides = [slide, ...((mine?.slides || []).filter((s) => s.id !== slide.id))];
                const updated: StoryItem = mine
                  ? { ...mine, slides: nextSlides, timestamp: getLatestSlideTimestamp(nextSlides) }
                  : {
                      id: myUid,
                      userId: myUid,
                      username: userProfile.username || 'user',
                      userAvatar: userProfile.avatarUrl || '',
                      isBlueTick: getEffectiveBadgeStatus(userProfile, Date.now()).isBlueActive,
                      timestamp: getLatestSlideTimestamp(nextSlides),
                      slides: nextSlides,
                    };
                return [updated, ...otherStories];
              });
            }
          }}
        />

        {/* AUTHENTICATION MODAL */}
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onContinueAsGuest={handleContinueAsGuest}
          onLanguageChange={handleChangeLanguage}
          onAuthSuccess={(newProfile) => {
            void handleAuthComplete(newProfile, false);
          }}
        />

        {/* SPIN TO WIN MODAL */}
        <SpinWheelModal
          isOpen={spinModalVisible}
          onClose={() => {
            spinSourceRef.current = 'other';
            setSpinModalVisible(false);
          }}
          onWin={handleSpinWin}
          currentDiamonds={diamonds}
        />

        {/* VIDEO UPLOAD FEATURE FROM DEVICE GALLERY */}
        <VideoUploadModal
          isOpen={videoUploadModalVisible}
          onClose={() => setVideoUploadModalVisible(false)}
          onPublish={handlePublishReel}
          username={userProfile.username}
          userAvatar={userProfile.avatarUrl}
          isGuest={isGuestUser}
          onOpenAuth={() => setAuthModalOpen(true)}
          dailyVideoUploads={userProfile.dailyVideoUploads}
          onRefreshDailyVideoUploads={handleRefreshDailyVideoUploads}
          onRecordDailyVideoUpload={handleRecordDailyVideoUpload}
        />

        {/* DIRECT MESSAGES MODAL */}
        <MessagesModal
          isOpen={messagesVisible}
          onClose={() => {
            setMessagesVisible(false);
            setMessagesInitialPeer(null);
          }}
          currentUserProfile={userProfile}
          blockedUsernames={blockedByMeUsernames}
          blockedByUsernames={blockedByUsernames}
          initialPeer={messagesInitialPeer}
        />

        {/* NOTIFICATIONS MODAL */}
        <NotificationsModal
          isOpen={notificationsVisible}
          onClose={() => setNotificationsVisible(false)}
          notifications={visibleNotifications}
          followRequests={incomingFollowRequests}
          onAcceptFollowRequest={handleAcceptFollowRequest}
          onDeclineFollowRequest={handleDeclineFollowRequest}
          onNotificationClick={(n) => {
            void handleNotificationItemClick(n);
          }}
          onActorProfileClick={(username, actorUid) => {
            void handleOpenActorProfileFromNotification(username, actorUid);
          }}
          onOpenSettings={() => {
            setNotificationsVisible(false);
            setOpenSettingsToBadgesRewards(false);
            setOpenSettingsToNotifications(true);
            setSettingsVisible(true);
          }}
          unreadCount={visibleUnreadNotifications.length}
          onMarkAllRead={handleMarkAllNotificationsRead}
          hasMore={notificationsHasMore}
          isLoadingOlder={loadingOlderNotifications}
          onLoadOlder={() => {
            void handleLoadOlderNotifications();
          }}
        />

        {/* SEARCH & EXPLORE MODAL */}
        <SearchModal
          isOpen={searchVisible}
          onClose={() => {
            setSearchVisible(false);
            setSearchInitialUser(null);
          }}
          initialSelectedUser={searchInitialUser}
          localReels={reels}
          currentUserProfile={userProfile}
          onToggleFollow={handleToggleFollow}
          blockedUsernames={blockedByMeUsernames}
          blockedByUsernames={blockedByUsernames}
          mutedUsernames={mutedUsernames}
          restrictedUsernames={restrictedUsernames}
          privateUsernames={privateUsernames}
          followersOnlyUsernames={followersOnlyUsernames}
          onlyMeUsernames={onlyMeUsernames}
          sentFollowRequestUsernames={sentFollowRequestUsernames}
          onBlockUser={handleBlockUser}
          onMuteUser={handleMuteUser}
          onUnmuteUser={handleUnmuteUser}
          onRestrictUser={handleRestrictUser}
          onUnrestrictUser={handleUnrestrictUser}
          onReportUser={handleReportUser}
          onOpenCreate={() => {
            setSearchVisible(false);
            setSearchInitialUser(null);
            switchMainTab('Create');
          }}
          onSelectReel={(r) => {
            const existing = reels.find((item) => item.id === r.id);
            const reelToPlay = existing
              ? { ...r, ...existing }
              : {
                  ...r,
                  isLiked: false,
                  isDisliked: false,
                  isSaved: false,
                  isFollowing: Boolean(userProfile.followingList?.includes(r.user)),
                };
            if (!existing) {
              setReels((prev) => [reelToPlay, ...prev]);
            }
            setSelectedVideo(reelToPlay);
          }}
        />
      </main>
    </div>
  );
}
