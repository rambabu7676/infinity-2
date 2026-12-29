export interface ReelCommentReply {
  id: string;
  commentId: string;
  reelId: string;
  uid?: string;
  user: string;
  avatar: string;
  text: string;
  replyToUsername?: string;
  timeAgo: string;
  likes: number;
  createdAt?: number;
  isLiked?: boolean;
}

export interface ReelComment {
  id: string;
  reelId?: string;
  uid?: string;
  user: string;
  avatar: string;
  text: string;
  timeAgo: string;
  likes: number;
  repliesCount?: number;
  createdAt?: number;
  isLiked?: boolean;
  replies?: ReelCommentReply[];
}

export interface ReelItem {
  id: string;
  uid?: string;
  views: string;
  viewsCount: number;
  likes: string;
  likesCount: number;
  comments: string;
  shares: string;
  sharesCount?: number;
  title: string;
  user: string;
  userAvatar: string;
  isVerified?: boolean;
  videoUrl: string;
  posterUrl: string;
  soundTitle: string;
  isLiked?: boolean;
  isSaved?: boolean;
  isFollowing?: boolean;
  category: 'foryou' | 'following' | 'both';
  commentsList: ReelComment[];
  timestamp?: number; // epoch ms for recency sorting
  createdAt?: string;
  reportsCount?: number; // Community reports (Auto-hides if >= 7)
  isAutoHidden?: boolean; // Hidden from public feed if reported >= 7 times
  isAccountHidden?: boolean; // Hidden while owner account is deactivated or pending deletion
  isArchived?: boolean; // Hidden from public feed when archived by owner
  isDeleted?: boolean; // Hidden from public feed when moved to Recently Deleted
  archivedAt?: number | null;
  deletedAt?: number | null;
  dislikesCount?: number;
  isDisliked?: boolean;
  cloudinary?: {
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
  };
}

export interface DailyVideoUploadStats {
  date: string; // YYYY-MM-DD local date
  count: number; // videos uploaded on that date
  totalBytes: number; // total video bytes uploaded on that date
  totalMB: number; // total video MB uploaded on that date (rounded to 2 decimals)
}

export interface UserProfile {
  uid?: string;
  email?: string;
  phone?: string;
  name: string;
  username: string; // Max 20 Chars
  postsCount: number;
  followers: number;
  following: number;
  isBlueTick: boolean;
  isPremium: boolean;
  badgeExpiryDate?: number; // 31-day validity timestamp
  goldenThemeEnabled?: boolean; // On/Off switch for golden profile theme
  referralCode: string;
  successfulReferrals: number;
  totalLifetimeReferrals?: number;
  dailyFollows: number;
  avatarUrl: string;
  bio: string;
  isPrivate: boolean;
  followingList?: string[]; // list of usernames followed by the user
  totalLikes?: number;
  totalViews?: number;
  diamonds?: number;
  lastGiftSpinAt?: number;
  isGuest?: boolean;
  accountStatus?: 'active' | 'deactivated' | 'pending_deletion';
  deactivatedAt?: number | null;
  deletionScheduledAt?: number | null;
  deletionDays?: 7 | 30 | null;
  isAccountHidden?: boolean;
  preferredLanguage?: AppLanguage;
  dailyVideoUploads?: DailyVideoUploadStats;
  referredBy?: string;
  referredByCode?: string;
  blueBadgeActivatedAt?: number | null;
  blueBadgeExpiresAt?: number | null;
  premiumActivatedAt?: number | null;
  premiumBadgeExpiresAt?: number | null;
  blueBadgeClaimCount?: number;
  premiumBadgeClaimCount?: number;
  profileColor?: 'green' | 'pink';
  highlights?: ProfileHighlight[];
  storyArchive?: StorySlide[];
  notificationSettings?: NotificationSettings;
  isAccountRestricted?: boolean;
  isAccountSuspended?: boolean;
  safetyWarningCount?: number;
  lastWarningAt?: number | null;
  safetyStatus?: 'good' | 'warned' | 'restricted' | 'suspended';
  privacySettings?: PrivacySettings;
}

export interface RewardsOfferConfig {
  offerName: string;
  offerStartAt: number;
  offerEndAt: number;
  blueBadgeReferralsRequired: number;
  premiumBadgeReferralsRequired: number;
  rewardDurationDays: number;
  maxParticipants: number;
  currentParticipants: number;
  isOfferActive: boolean;
  updatedAt: number;
  updatedBy?: string;
}

export interface RewardClaimRecord {
  id: string;
  uid: string;
  badgeType: 'blue' | 'premium';
  referralsSpent: number;
  activatedAt: number;
  expiresAt: number;
  durationDays: number;
}

export interface ProfileHighlight {
  id: string;
  title: string;
  image: string;
  coverType?: 'image' | 'video';
  slides?: StorySlide[];
  createdAt?: number;
}

export type AppLanguage = 'hi' | 'en';

export interface FeedbackItem {
  id: string;
  category: 'bug' | 'feature' | 'general';
  message: string;
  userEmail?: string;
  username?: string;
  timestamp: number;
  createdAt: string;
  deviceInfo?: string;
}

export interface StorySlide {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  duration?: number; // seconds
  caption?: string;
  soundTitle?: string;
  createdAt: string;
  timestamp?: number; // epoch ms when posted
  expiresAt?: number; // epoch ms when story expires (timestamp + 24h)
  cloudinary?: {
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
  };
}

export interface StoryItem {
  id: string;
  userId: string;
  username: string;
  userAvatar: string;
  isBlueTick?: boolean;
  isMyStory?: boolean;
  hasUnseen?: boolean;
  timestamp?: number;
  isAccountHidden?: boolean;
  slides: StorySlide[];
}

export interface StoryViewerRecord {
  viewerUid: string;
  viewerUsername: string;
  viewerAvatar?: string;
  seenAt: number;
  latestSlideTs?: number;
  slideIds?: string[];
}

export type NotificationType =
  | 'like'
  | 'comment'
  | 'reply'
  | 'follow'
  | 'follow_request'
  | 'mention'
  | 'message'
  | 'safety_warning';

export interface NotificationSettings {
  enabled: boolean;
  likes: boolean;
  comments: boolean;
  replies: boolean;
  follows: boolean;
  mentions: boolean;
  messages?: boolean;
  inAppAlerts: boolean;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  actorUid: string;
  actorUsername: string;
  actorName?: string;
  actorAvatar?: string;
  recipientUid: string;
  reelId?: string;
  reelTitle?: string;
  commentId?: string;
  replyId?: string;
  commentText?: string;
  targetType?: 'reel' | 'post' | 'profile' | 'comment' | 'reply' | 'message' | 'follow_request';
  message: string;
  read: boolean;
  createdAt: number;
}

export interface BlockedUserEntry {
  blockId: string;
  blockerUid: string;
  blockerUsername: string;
  blockedUid?: string;
  blockedUsername: string;
  blockedName?: string;
  blockedAvatar?: string;
  blockedAt: number;
}

export interface MutedUserEntry {
  ownerUid: string;
  mutedUid?: string;
  mutedUsername: string;
  mutedName?: string;
  mutedAvatar?: string;
  mutePosts: boolean;
  muteStories: boolean;
  mutedAt: number;
}

export interface RestrictedUserEntry {
  ownerUid: string;
  restrictedUid?: string;
  restrictedUsername: string;
  restrictedName?: string;
  restrictedAvatar?: string;
  restrictedAt: number;
}

export type SafetyTargetType = 'reel' | 'post' | 'user' | 'comment' | 'message';

export type SafetyReportCategory =
  | 'spam'
  | 'fake_account'
  | 'harassment'
  | 'hate_speech'
  | 'nudity'
  | 'scam'
  | 'impersonation'
  | 'violence'
  | 'other';

export type SafetyReportStatus = 'pending' | 'under_review' | 'action_taken' | 'dismissed';

export type SafetyAdminAction =
  | 'none'
  | 'dismiss'
  | 'warn_user'
  | 'hide_content'
  | 'restore_content'
  | 'restrict_account'
  | 'suspend_account'
  | 'restore_account';

export interface SafetyReportRecord {
  id: string;
  targetType: SafetyTargetType;
  targetId: string;
  targetUid?: string;
  targetUsername: string;
  reporterUid: string;
  reporterUsername: string;
  category: SafetyReportCategory;
  reason: string;
  details?: string;
  riskScore: number;
  riskFlags: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: SafetyReportStatus;
  adminAction: SafetyAdminAction;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ModerationActionLog {
  id: string;
  reportId: string;
  targetType: SafetyTargetType;
  targetId: string;
  targetUid?: string;
  targetUsername: string;
  action: SafetyAdminAction;
  note?: string;
  adminUid: string;
  adminEmail: string;
  createdAt: number;
}

export interface FollowListUser {
  uid?: string;
  username: string;
  name: string;
  avatarUrl: string;
  bio?: string;
  isBlueTick?: boolean;
  isPrivate?: boolean;
  followedAt?: number;
}

export interface FollowRequestItem {
  id: string;
  requesterUid: string;
  requesterUsername: string;
  requesterName: string;
  requesterAvatar: string;
  targetUid: string;
  targetUsername: string;
  createdAt: number;
}

export type ActiveTab = 'Home' | 'Search' | 'Create' | 'Reels' | 'Profile';
export type FeedType = 'ForYou' | 'Following';

export type VaultItemType = 'reel' | 'post' | 'story';
export type VaultItemStatus = 'archived' | 'deleted';

export type CloudinaryDeleteStatus =
  | 'kept'
  | 'pending_backup'
  | 'blocked_shared_ref'
  | 'blocked_no_secret'
  | 'verified_deleted'
  | 'failed';

export interface ContentVaultItem {
  id: string;
  itemType: VaultItemType;
  originalId: string;
  storyId?: string;
  ownerUid: string;
  ownerUsername: string;
  status: VaultItemStatus;
  archivedAt?: number | null;
  deletedAt?: number | null;
  permanentDeleteAt?: number | null; // deletedAt + 30 days
  title: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  posterUrl?: string;
  cloudinary?: {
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
  } | null;
  reelBackup?: ReelItem | null;
  postBackup?: {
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
    cloudinary?: ReelItem['cloudinary'] | null;
  } | null;
  storySlideBackup?: StorySlide | null;
  storyMetaBackup?: {
    userId: string;
    username: string;
    userAvatar: string;
    isBlueTick?: boolean;
  } | null;
  cloudinaryDeleteStatus?: CloudinaryDeleteStatus;
  createdAt: number;
  updatedAt: number;
}

export interface DeletedBackupManifest {
  id: string;
  ownerUid: string;
  ownerUsername: string;
  itemType: VaultItemType;
  originalId: string;
  title: string;
  mediaUrl: string;
  cloudinaryPublicId?: string | null;
  cloudinaryResourceType?: 'image' | 'video' | null;
  cloudinaryDeleteStatus: CloudinaryDeleteStatus;
  sharedRefFound: boolean;
  userDownloadedBackup?: boolean;
  backupCreatedAt: number;
}
export type CreateMode = 'Post' | 'Reel' | 'Live';

export interface ChatParticipantProfile {
  uid: string;
  username: string;
  name: string;
  avatarUrl: string;
}

export interface ConversationItem {
  id: string;
  participants: string[];
  participantUsernames: string[];
  participantProfiles: Record<string, ChatParticipantProfile>;
  lastMessageText: string;
  lastMessageSenderUid: string;
  lastMessageAt: number;
  unreadBy: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export interface PrivateMessageItem {
  id: string;
  conversationId: string;
  senderUid: string;
  senderUsername: string;
  recipientUid: string;
  text: string;
  createdAt: number;
  readAt: number | null;
}

export type VisibilityAudience = 'everyone' | 'followers' | 'only_me';

export interface PrivacySettings {
  profileVisibility: VisibilityAudience;
  postsVisibility: VisibilityAudience;
  activityVisibility: VisibilityAudience;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  requireFollowApproval: boolean;
}

export interface UserPresence {
  uid: string;
  username: string;
  isOnline: boolean;
  lastSeenAt: number;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  updatedAt: number;
}

export interface ReelWatchStat {
  totalSec: number;
  count: number;
  completed: boolean;
  lastAt: number;
}

export interface RecommendationProfile {
  uid: string;
  preferredHashtags: Record<string, number>;
  preferredCreators: Record<string, number>;
  preferredSounds: Record<string, number>;
  notInterestedReelIds: string[];
  notInterestedCreators: string[];
  recentSeenReels: Record<string, number>;
  watchStats: Record<string, ReelWatchStat>;
  sharedReelIds: string[];
  commentedReelIds: string[];
  totalWatchSeconds: number;
  updatedAt: number;
}

export type RecommendationSignalType =
  | 'watch'
  | 'like'
  | 'unlike'
  | 'comment'
  | 'save'
  | 'unsave'
  | 'share'
  | 'follow'
  | 'dislike'
  | 'undislike'
  | 'not_interested';

export interface RecommendationSignalEvent {
  type: RecommendationSignalType;
  reel?: ReelItem;
  creatorUsername?: string;
  watchSeconds?: number;
  durationSeconds?: number;
  completed?: boolean;
  timestamp?: number;
}



