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

export interface NotificationItem {
  id: string;
  type: 'like' | 'comment' | 'follow';
  actorUid: string;
  actorUsername: string;
  actorName?: string;
  actorAvatar?: string;
  recipientUid: string;
  reelId?: string;
  reelTitle?: string;
  commentText?: string;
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
export type CreateMode = 'Post' | 'Reel' | 'Live';
