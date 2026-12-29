import React, { useState } from 'react';
import {
  X,
  Lock,
  Shield,
  BarChart3,
  Gem,
  LogOut,
  Cloud,
  CheckCircle2,
  AlertCircle,
  Coins,
  MessageSquare,
  Send,
  Crown,
  Sparkles,
  Bug,
  Lightbulb,
  UserX,
  Trash2,
  PauseCircle,
  ShieldCheck,
  Clock,
  Ban,
  Languages,
  UserPlus,
  User,
  Award,
  Copy,
  Check,
  Share2,
  Calendar,
  Timer,
  Users,
  Settings2,
  Info,
  Archive,
  Bell,
  VolumeX,
  ShieldAlert,
} from 'lucide-react';
import { playClickSound, playWinChime } from '../utils/audio';
import { normalizeNotificationSettings } from '../utils/notifications';
import { normalizePrivacySettings } from '../utils/privacy';
import { getCloudinaryConfig, uploadMediaToCloudinary, CloudinaryUploadResult } from '../utils/cloudinary';
import { saveFeedbackToFirebase } from '../firebase/services';
import { SmartImage } from './SmartImage';
import { AdminSafetyModal } from './AdminSafetyModal';
import {
  claimBadgeRewardTransaction,
  DEFAULT_REWARDS_CONFIG,
  isAdminUser,
  updateRewardsConfigByAdmin,
} from '../firebase/referralRewardsService';
import { DAY_MS, getEffectiveBadgeStatus } from '../utils/theme';
import {
  UserProfile,
  FeedbackItem,
  BlockedUserEntry,
  MutedUserEntry,
  RestrictedUserEntry,
  AppLanguage,
  FollowRequestItem,
  RewardsOfferConfig,
  NotificationSettings,
  PrivacySettings,
  VisibilityAudience,
} from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout: () => void;
  dailyFollows: number;
  isPrivate: boolean;
  onTogglePrivacy: () => void;
  privacyUpdating?: boolean;
  userProfile?: UserProfile;
  onOpenAuth?: () => void;
  goldenThemeEnabled?: boolean;
  onToggleGoldenTheme?: () => void;
  onDeactivateAccount?: () => Promise<void>;
  onScheduleDeletion?: (days: 7 | 30) => Promise<{ success: boolean; error?: string }>;
  onCancelDeletion?: () => Promise<void>;
  blockedUsers?: BlockedUserEntry[];
  onUnblockUser?: (username: string) => Promise<void> | void;
  mutedUsers?: MutedUserEntry[];
  onUnmuteUser?: (username: string) => Promise<void> | void;
  restrictedUsers?: RestrictedUserEntry[];
  onUnrestrictUser?: (username: string) => Promise<void> | void;
  followRequests?: FollowRequestItem[];
  onAcceptFollowRequest?: (req: FollowRequestItem) => Promise<void> | void;
  onDeclineFollowRequest?: (req: FollowRequestItem) => Promise<void> | void;
  onLanguageChange?: (lang: AppLanguage) => void;
  rewardsConfig?: RewardsOfferConfig;
  serverTimeOffsetMs?: number;
  onProfileUpdated?: (profile: UserProfile) => void;
  onRewardsConfigUpdated?: (config: RewardsOfferConfig) => void;
  initialSubModal?: 'badges-rewards' | 'notification-settings' | null;
  onShowToast?: (title: string, desc: string) => void;
  onOpenArchive?: () => void;
  onOpenRecentlyDeleted?: () => void;
  notificationSettings?: NotificationSettings;
  onUpdateNotificationSettings?: (next: NotificationSettings) => Promise<void> | void;
  privacySettings?: PrivacySettings;
  onUpdatePrivacySettings?: (next: PrivacySettings) => Promise<void> | void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onLogout,
  dailyFollows,
  isPrivate,
  onTogglePrivacy,
  privacyUpdating = false,
  userProfile,
  onOpenAuth,
  goldenThemeEnabled = false,
  onToggleGoldenTheme,
  onDeactivateAccount,
  onScheduleDeletion,
  onCancelDeletion,
  blockedUsers = [],
  onUnblockUser,
  mutedUsers = [],
  onUnmuteUser,
  restrictedUsers = [],
  onUnrestrictUser,
  followRequests = [],
  onAcceptFollowRequest,
  onDeclineFollowRequest,
  onLanguageChange,
  rewardsConfig = DEFAULT_REWARDS_CONFIG,
  serverTimeOffsetMs = 0,
  onProfileUpdated,
  onRewardsConfigUpdated,
  initialSubModal = null,
  onShowToast,
  onOpenArchive,
  onOpenRecentlyDeleted,
  notificationSettings,
  onUpdateNotificationSettings,
  privacySettings,
  onUpdatePrivacySettings,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const [activeSubModal, setActiveSubModal] = useState<
    | 'badges-rewards'
    | 'notification-settings'
    | 'privacy-controls'
    | 'privacy-policy'
    | 'daily-limits'
    | 'diamonds-rules'
    | 'cloudinary-settings'
    | 'creator-monetization'
    | 'support-feedback'
    | 'account-closure'
    | 'blocked-users'
    | 'muted-users'
    | 'restricted-users'
    | 'follow-requests'
    | 'about-app'
    | null
  >(initialSubModal);
  const [returnToGuide, setReturnToGuide] = useState(false);
  const [unblockingUsername, setUnblockingUsername] = useState<string | null>(null);
  const [unmutingUsername, setUnmutingUsername] = useState<string | null>(null);
  const [unrestrictingUsername, setUnrestrictingUsername] = useState<string | null>(null);
  const [adminSafetyOpen, setAdminSafetyOpen] = useState(false);
  const [busyRequestUid, setBusyRequestUid] = useState<string | null>(null);
  const [accountClosureStep, setAccountClosureStep] = useState<
    'choice' | 'deactivate-confirm' | 'delete-duration' | 'delete-confirm'
  >('choice');
  const [selectedDeleteDays, setSelectedDeleteDays] = useState<7 | 30>(7);
  const [accountActionLoading, setAccountActionLoading] = useState(false);
  const [accountActionError, setAccountActionError] = useState('');
  const [testResult, setTestResult] = useState<CloudinaryUploadResult | null>(null);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  // Support & Feedback Form States
  const [feedbackCategory, setFeedbackCategory] = useState<'bug' | 'feature' | 'general'>('general');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackContact, setFeedbackContact] = useState(userProfile?.email || userProfile?.phone || '');
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);

  // Badges & Rewards States
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [claimingBadge, setClaimingBadge] = useState<'blue' | 'premium' | null>(null);
  const [claimFeedback, setClaimFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedCodeInRewards, setCopiedCodeInRewards] = useState(false);

  // Admin Controls States
  const [adminOfferName, setAdminOfferName] = useState(rewardsConfig.offerName);
  const [adminBlueReq, setAdminBlueReq] = useState(String(rewardsConfig.blueBadgeReferralsRequired));
  const [adminPremiumReq, setAdminPremiumReq] = useState(String(rewardsConfig.premiumBadgeReferralsRequired));
  const [adminDurationDays, setAdminDurationDays] = useState(String(rewardsConfig.rewardDurationDays));
  const [adminMaxParticipants, setAdminMaxParticipants] = useState(String(rewardsConfig.maxParticipants));
  const [adminOfferActive, setAdminOfferActive] = useState(rewardsConfig.isOfferActive);
  const [adminStartStr, setAdminStartStr] = useState('');
  const [adminEndStr, setAdminEndStr] = useState('');
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);

  const toLocalInputDate = (ms: number) => {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  React.useEffect(() => {
    if (isOpen && initialSubModal) {
      setActiveSubModal(initialSubModal);
    }
    if (!isOpen) {
      setActiveSubModal(null);
      setReturnToGuide(false);
      setClaimFeedback(null);
      setAdminMessage(null);
    }
  }, [isOpen, initialSubModal]);

  React.useEffect(() => {
    setAdminOfferName(rewardsConfig.offerName);
    setAdminBlueReq(String(rewardsConfig.blueBadgeReferralsRequired));
    setAdminPremiumReq(String(rewardsConfig.premiumBadgeReferralsRequired));
    setAdminDurationDays(String(rewardsConfig.rewardDurationDays));
    setAdminMaxParticipants(String(rewardsConfig.maxParticipants));
    setAdminOfferActive(rewardsConfig.isOfferActive);
    setAdminStartStr(toLocalInputDate(rewardsConfig.offerStartAt));
    setAdminEndStr(toLocalInputDate(rewardsConfig.offerEndAt));
  }, [rewardsConfig]);

  React.useEffect(() => {
    if (!isOpen || activeSubModal !== 'badges-rewards') return;
    setNowTickMs(Date.now());
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNowTickMs(Date.now());
      }
    }, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowTickMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen, activeSubModal]);

  // Helper to count words (max 300 words)
  const getWordCount = (str: string) => {
    const trimmed = str.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  };
  const wordCount = getWordCount(feedbackText);

  const isGuestUser = Boolean(
    userProfile?.isGuest || !userProfile?.uid || userProfile?.uid === 'guest_user'
  );
  const syncedNowMs = nowTickMs + serverTimeOffsetMs;
  const badgeStatus = getEffectiveBadgeStatus(userProfile, syncedNowMs);
  const isAdmin = isAdminUser(userProfile);

  const hasPendingDeletion = Boolean(
    !isGuestUser &&
      userProfile?.accountStatus === 'pending_deletion' &&
      userProfile?.deletionScheduledAt &&
      userProfile.deletionScheduledAt > Date.now()
  );

  const formattedDeleteTargetDate = React.useMemo(() => {
    const targetTs = Date.now() + selectedDeleteDays * 24 * 60 * 60 * 1000;
    return new Date(targetTs).toLocaleDateString(language === 'en' ? 'en-IN' : 'hi-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedDeleteDays, activeSubModal, accountClosureStep, language]);

  const openAccountClosureModal = () => {
    setAccountClosureStep('choice');
    setAccountActionError('');
    setAccountActionLoading(false);
    setActiveSubModal('account-closure');
  };

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    playClickSound();
    if (onLanguageChange) {
      onLanguageChange(nextLang);
    } else {
      setLanguage(nextLang);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn select-none">
      <div className="w-full max-w-sm bg-[#1A1A1A] border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl p-5 shadow-2xl animate-slideUp max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800 mb-2">
          <h3 className="text-base font-bold text-white">{t.settings.title}</h3>
          <button
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-full"
            aria-label={t.common.close}
          >
            <X size={18} />
          </button>
        </div>

        {/* User Account Status Box */}
        <div className="p-3 bg-zinc-900/90 border border-zinc-800 rounded-2xl mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {userProfile?.avatarUrl ? (
              <SmartImage
                src={userProfile.avatarUrl}
                alt={userProfile?.username || 'User'}
                preset="avatar"
                sizes="44px"
                className="w-10 h-10 rounded-full object-cover border border-zinc-700 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                <User size={18} className="text-zinc-400" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {isGuestUser
                  ? t.auth.guestTab
                  : userProfile?.name || userProfile?.username || t.settings.infinityUser}
              </p>
              <p className="text-[11px] text-[#00FF88] truncate font-mono">
                @{isGuestUser ? 'guest' : userProfile?.username || 'user'}
              </p>
              {!isGuestUser && userProfile?.email && (
                <p className="text-[10px] text-zinc-400 truncate">
                  {userProfile.email}
                </p>
              )}
            </div>
          </div>
          {onOpenAuth && (
            <button
              onClick={() => {
                playClickSound();
                onOpenAuth();
              }}
              className="ml-2 px-2.5 py-1.5 rounded-xl bg-[#00FF88]/15 hover:bg-[#00FF88]/25 text-[#00FF88] text-[11px] font-bold shrink-0 transition-colors border border-[#00FF88]/30"
            >
              {!isGuestUser ? t.settings.switchAuth : t.settings.logIn}
            </button>
          )}
        </div>

        {/* Language Section ('भाषा' / 'Language') */}
        <div className="p-3 bg-zinc-900/90 border border-zinc-800 rounded-2xl mb-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Languages size={18} className="text-[#00FF88] shrink-0" />
              <div>
                <p className="text-sm font-bold text-white leading-tight">
                  {t.settings.languageSectionTitle}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {t.settings.languageSubtitle}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {SUPPORTED_LANGUAGES.map((opt) => {
              const isActive = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => handleSelectLanguage(opt.code)}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                    isActive
                      ? 'bg-[#00FF88] border-[#00FF88] text-black shadow-sm'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          {/* Badges & Rewards Option inside Settings */}
          <div
            onClick={() => {
              playClickSound();
              setClaimFeedback(null);
              setActiveSubModal('badges-rewards');
            }}
            className="flex items-center justify-between p-3 rounded-xl bg-gradient-to-r from-[#00FF88]/10 via-zinc-900 to-zinc-900 border border-[#00FF88]/35 hover:border-[#00FF88] cursor-pointer transition-all mb-1"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Award size={19} className="text-[#00FF88] shrink-0" />
              <div className="min-w-0">
                <span className="text-sm font-bold text-white block truncate">
                  {t.settings.badgesRewards}
                </span>
                <p className="text-[11px] text-zinc-400 truncate">
                  {t.settings.badgesRewardsSub}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0 ml-2">
              {badgeStatus.isPremiumActive ? (
                <span className="text-[10px] font-extrabold bg-[#FFD700]/20 text-[#FFD700] border border-[#FFD700]/40 px-2 py-0.5 rounded-full">
                  👑 VIP
                </span>
              ) : badgeStatus.isBlueActive ? (
                <span className="text-[10px] font-extrabold bg-[#0095F6]/20 text-[#0095F6] border border-[#0095F6]/40 px-2 py-0.5 rounded-full">
                  ✓ Blue
                </span>
              ) : (
                <span className="text-[10px] font-extrabold bg-[#00FF88]/15 text-[#00FF88] px-2 py-0.5 rounded-full font-mono">
                  {Math.max(0, userProfile?.successfulReferrals || 0)}/{rewardsConfig.blueBadgeReferralsRequired}
                </span>
              )}
            </div>
          </div>

          {/* Account Privacy Toggle (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                if (privacyUpdating) return;
                playClickSound();
                onTogglePrivacy();
              }}
              className={`flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors ${
                privacyUpdating ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <Lock size={18} className="text-[#00FF88]" />
                <span className="text-sm font-medium text-white">{t.settings.accountPrivacy}</span>
              </div>
              <div
                className={`w-10 h-5 rounded-full p-0.5 transition-colors ${
                  isPrivate ? 'bg-[#00FF88]' : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-black transition-transform ${
                    isPrivate ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </div>
            </div>
          )}

          {/* Follow Requests Section (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                setActiveSubModal('follow-requests');
              }}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <UserPlus size={18} className="text-[#00FF88]" />
                <span className="text-sm font-medium text-white">फ़ॉलो रिक्वेस्ट</span>
              </div>
              {followRequests.length > 0 && (
                <span className="text-[11px] font-bold bg-[#00FF88] text-black px-2 py-0.5 rounded-full">
                  {followRequests.length}
                </span>
              )}
            </div>
          )}

          {/* Advanced Privacy & Presence Controls (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                setActiveSubModal('privacy-controls');
              }}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <Shield size={18} className="text-[#00FF88]" />
                <div>
                  <span className="text-sm font-medium text-white block">
                    {language === 'hi' ? 'गोपनीयता नियंत्रण' : 'Privacy Controls'}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {language === 'hi'
                      ? 'प्रोफ़ाइल, पोस्ट, गतिविधि, ऑनलाइन व लास्ट सीन'
                      : 'Profile, posts, activity, online & last seen'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Notification Settings (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                setActiveSubModal('notification-settings');
              }}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <Bell size={18} className="text-[#00FF88]" />
                <div>
                  <span className="text-sm font-medium text-white block">
                    {language === 'hi' ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification Settings'}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {language === 'hi'
                      ? 'लाइक, कमेंट, रिप्लाई, फ़ॉलो और मेंशन नियंत्रित करें'
                      : 'Control likes, comments, replies, follows & mentions'}
                  </span>
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  normalizeNotificationSettings(notificationSettings || userProfile?.notificationSettings)
                    .enabled
                    ? 'bg-[#00FF88]/15 text-[#00FF88]'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {normalizeNotificationSettings(notificationSettings || userProfile?.notificationSettings)
                  .enabled
                  ? language === 'hi'
                    ? 'चालू'
                    : 'ON'
                  : language === 'hi'
                  ? 'बंद'
                  : 'OFF'}
              </span>
            </div>
          )}

          {/* Privacy Policy & Terms */}
          <div
            onClick={() => {
              playClickSound();
              setActiveSubModal('privacy-policy');
            }}
            className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
          >
            <Shield size={18} className="text-zinc-400" />
            <span className="text-sm text-zinc-200">{t.settings.privacyPolicy}</span>
          </div>

          {/* Royal Golden Look Switch (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                if (!badgeStatus.isPremiumActive) {
                  return;
                }
                playClickSound();
                onToggleGoldenTheme?.();
              }}
              className={`flex items-center justify-between p-3 rounded-xl transition-colors ${
                badgeStatus.isPremiumActive
                  ? 'hover:bg-zinc-800/80 cursor-pointer'
                  : 'opacity-60 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-3">
                <Crown size={18} className="text-[#FFD700]" />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-white">{t.settings.royalGoldenLook}</span>
                    <span className="text-[9px] bg-amber-500/20 text-[#FFD700] px-1.5 py-0.2 rounded font-bold">
                      {t.settings.vipBadge}
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    {badgeStatus.isPremiumActive
                      ? t.settings.goldenActiveSub
                      : t.settings.goldenLockedSub}
                  </p>
                </div>
              </div>
              <div
                className={`w-10 h-5 rounded-full p-0.5 transition-colors ${
                  goldenThemeEnabled && badgeStatus.isPremiumActive
                    ? 'bg-gradient-to-r from-amber-500 to-[#FFD700]'
                    : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-black transition-transform ${
                    goldenThemeEnabled && badgeStatus.isPremiumActive
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </div>
            </div>
          )}

          {/* INFINITY Support & Feedback */}
          <div
            onClick={() => {
              playClickSound();
              setActiveSubModal('support-feedback');
            }}
            className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors border border-cyan-500/20 bg-cyan-950/15"
          >
            <MessageSquare size={18} className="text-[#00E5FF]" />
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">{t.settings.supportFeedback}</span>
                <span className="text-[10px] bg-cyan-500/20 text-[#00E5FF] px-1.5 py-0.5 rounded font-bold">
                  {t.settings.newBadge}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">{t.settings.supportFeedbackSub}</p>
            </div>
          </div>

          {/* Cloudinary & Media Storage */}
          <div
            onClick={() => {
              playClickSound();
              setActiveSubModal('cloudinary-settings');
            }}
            className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
          >
            <Cloud size={18} className="text-[#00E5FF]" />
            <div className="flex-1">
              <span className="text-sm text-zinc-200">{t.settings.cloudinaryCloud}</span>
              <p className="text-[11px] text-zinc-500">{t.settings.cloudinarySub}</p>
            </div>
          </div>

          {/* Archive & Recently Deleted (Instagram-style Vault, Hidden for Guest Users) */}
          {!isGuestUser && onOpenArchive && (
            <div
              onClick={() => {
                playClickSound();
                onOpenArchive();
              }}
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <Archive size={18} className="text-[#00E5FF]" />
              <div className="flex-1">
                <span className="text-sm text-zinc-200">
                  {language === 'hi' ? 'आर्काइव (Archive)' : 'Archive'}
                </span>
                <p className="text-[11px] text-zinc-500">
                  {language === 'hi'
                    ? 'आपकी आर्काइव की गई पोस्ट, रील और स्टोरीज़'
                    : 'Your archived posts, reels & stories'}
                </p>
              </div>
            </div>
          )}

          {!isGuestUser && onOpenRecentlyDeleted && (
            <div
              onClick={() => {
                playClickSound();
                onOpenRecentlyDeleted();
              }}
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <Trash2 size={18} className="text-rose-400" />
              <div className="flex-1">
                <span className="text-sm text-zinc-200">
                  {language === 'hi' ? 'हाल ही में हटाए गए (Recently Deleted)' : 'Recently Deleted'}
                </span>
                <p className="text-[11px] text-zinc-500">
                  {language === 'hi'
                    ? '30 दिनों तक Restore करें या सुरक्षित बैकअप के साथ हटाएँ'
                    : 'Restore within 30 days or delete with safe backup'}
                </p>
              </div>
            </div>
          )}

          {/* Blocked Users Management (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                setActiveSubModal('blocked-users');
              }}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <Ban size={18} className="text-rose-400" />
                <span className="text-sm font-medium text-zinc-200">{t.settings.blockedUsers}</span>
              </div>
              {blockedUsers.length > 0 && (
                <span className="text-[11px] font-bold bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded-full">
                  {blockedUsers.length}
                </span>
              )}
            </div>
          )}

          {/* Muted Users Management */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                setActiveSubModal('muted-users');
              }}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <VolumeX size={18} className="text-amber-400" />
                <span className="text-sm font-medium text-zinc-200">
                  {language === 'hi' ? 'म्यूट किए गए यूज़र्स' : 'Muted Accounts'}
                </span>
              </div>
              {mutedUsers.length > 0 && (
                <span className="text-[11px] font-bold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full">
                  {mutedUsers.length}
                </span>
              )}
            </div>
          )}

          {/* Restricted Users Management */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                setActiveSubModal('restricted-users');
              }}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck size={18} className="text-cyan-400" />
                <span className="text-sm font-medium text-zinc-200">
                  {language === 'hi' ? 'सीमित (Restricted) यूज़र्स' : 'Restricted Accounts'}
                </span>
              </div>
              {restrictedUsers.length > 0 && (
                <span className="text-[11px] font-bold bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full">
                  {restrictedUsers.length}
                </span>
              )}
            </div>
          )}

          {/* Admin-only Safety Reports & Moderation Queue */}
          {!isGuestUser && isAdmin && (
            <div
              onClick={() => {
                playClickSound();
                setAdminSafetyOpen(true);
              }}
              className="flex items-center justify-between p-3 rounded-xl bg-emerald-500/10 border border-[#00FF88]/30 hover:bg-emerald-500/15 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <ShieldAlert size={18} className="text-[#00FF88]" />
                <div>
                  <span className="text-sm font-bold text-white block">
                    Admin Safety & Reports
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {language === 'hi' ? 'रिपोर्ट समीक्षा और कार्रवाई पैनल' : 'Review reports & take actions'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* About App */}
          <div
            onClick={() => {
              playClickSound();
              setActiveSubModal('about-app');
            }}
            className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
          >
            <Info size={18} className="text-zinc-400" />
            <span className="text-sm text-zinc-200">{t.settings.aboutApp}</span>
          </div>

          {/* Log Out */}
          <div
            onClick={() => {
              playClickSound();
              onLogout();
            }}
            className="flex items-center gap-3 p-3 rounded-xl hover:bg-red-500/10 cursor-pointer transition-colors text-red-500"
          >
            <LogOut size={18} />
            <span className="text-sm font-semibold">{t.settings.logOut}</span>
          </div>

          {/* Cancel pending deletion directly inside Settings when active */}
          {!isGuestUser && hasPendingDeletion && onCancelDeletion && (
            <button
              type="button"
              disabled={accountActionLoading}
              onClick={async () => {
                playClickSound();
                setAccountActionLoading(true);
                try {
                  await onCancelDeletion();
                } finally {
                  setAccountActionLoading(false);
                }
              }}
              className="w-full flex items-center justify-center gap-2.5 p-3.5 rounded-xl bg-green-600 hover:bg-green-500 text-white font-extrabold text-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck size={18} />
              <span>{t.settings.stopDeletion}</span>
            </button>
          )}

          {/* Bottom Option: Deactivate or Delete Account (Hidden for Guest Users) */}
          {!isGuestUser && (
            <div
              onClick={() => {
                playClickSound();
                openAccountClosureModal();
              }}
              className="flex items-center justify-between p-3.5 rounded-xl bg-black border border-zinc-700 hover:border-red-500/60 cursor-pointer transition-colors mt-1"
            >
              <div className="flex items-center gap-3">
                <UserX size={18} className="text-red-400 shrink-0" />
                <span className="text-sm font-bold text-white">{t.settings.closeOrDeleteAccount}</span>
              </div>
              {hasPendingDeletion && (
                <span className="text-[11px] font-bold text-red-400 flex items-center gap-1">
                  <Clock size={12} />
                  {t.settings.scheduledBadge}
                </span>
              )}
            </div>
          )}
        </div>

        <button
          onClick={onClose}
          className="w-full mt-4 py-2.5 rounded-xl border border-zinc-800 text-xs text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
        >
          {t.settings.cancel}
        </button>
      </div>

      {/* Sub Modals */}
      {activeSubModal && activeSubModal === 'account-closure' && !isGuestUser && (
        <div className="fixed inset-0 z-60 bg-black/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-black border-2 border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h4 className="text-lg font-extrabold text-white">
                {accountClosureStep === 'choice' && t.settings.accountClosureModal.stepChoiceTitle}
                {accountClosureStep === 'deactivate-confirm' && t.settings.accountClosureModal.stepDeactivateTitle}
                {accountClosureStep === 'delete-duration' && t.settings.accountClosureModal.stepDeleteDurationTitle}
                {accountClosureStep === 'delete-confirm' && t.settings.accountClosureModal.stepDeleteConfirmTitle}
              </h4>
              <button
                type="button"
                disabled={accountActionLoading}
                onClick={() => setActiveSubModal(null)}
                className="p-1.5 text-white hover:bg-zinc-900 rounded-full"
                aria-label={t.common.close}
              >
                <X size={20} />
              </button>
            </div>

            {accountActionError && (
              <div className="p-3.5 rounded-xl bg-red-950/80 border border-red-500 text-white text-sm font-semibold flex items-start gap-2.5 leading-relaxed">
                <AlertCircle size={18} className="text-red-400 shrink-0 mt-0.5" />
                <span>{accountActionError}</span>
              </div>
            )}

            {/* STEP 0: Two Main Choices */}
            {accountClosureStep === 'choice' && (
              <div className="space-y-3">
                {hasPendingDeletion && onCancelDeletion && (
                  <div className="p-4 rounded-xl bg-zinc-950 border border-green-500/60 space-y-3">
                    <p className="text-base font-bold text-white leading-relaxed">
                      {t.settings.accountClosureModal.pendingDeletionNotice}
                    </p>
                    <button
                      type="button"
                      disabled={accountActionLoading}
                      onClick={async () => {
                        playClickSound();
                        setAccountActionLoading(true);
                        setAccountActionError('');
                        try {
                          await onCancelDeletion();
                          setActiveSubModal(null);
                        } finally {
                          setAccountActionLoading(false);
                        }
                      }}
                      className="w-full py-3.5 px-4 rounded-xl bg-green-600 hover:bg-green-500 text-white font-extrabold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <ShieldCheck size={20} />
                      <span>{t.settings.accountClosureModal.stopDeletionBtn}</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setAccountActionError('');
                    setAccountClosureStep('deactivate-confirm');
                  }}
                  className="w-full p-4 rounded-xl bg-zinc-950 border-2 border-green-600/80 hover:border-green-500 text-left space-y-2 transition-colors"
                >
                  <div className="flex items-center gap-2.5 text-white font-extrabold text-base">
                    <PauseCircle size={20} className="text-green-400 shrink-0" />
                    <span>{t.settings.accountClosureModal.deactivateBtn}</span>
                  </div>
                  <p className="text-sm text-white/90 leading-relaxed">
                    {t.settings.accountClosureModal.deactivateCardDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setAccountActionError('');
                    setAccountClosureStep('delete-duration');
                  }}
                  className="w-full p-4 rounded-xl bg-zinc-950 border-2 border-red-600/80 hover:border-red-500 text-left space-y-2 transition-colors"
                >
                  <div className="flex items-center gap-2.5 text-white font-extrabold text-base">
                    <Trash2 size={20} className="text-red-400 shrink-0" />
                    <span>{t.settings.accountClosureModal.deletePermanentBtn}</span>
                  </div>
                  <p className="text-sm text-white/90 leading-relaxed">
                    {t.settings.accountClosureModal.deleteCardDesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setActiveSubModal(null);
                  }}
                  className="w-full py-3.5 rounded-xl bg-green-600 hover:bg-green-500 text-white font-extrabold text-base transition-colors"
                >
                  {t.settings.accountClosureModal.closeBtn}
                </button>
              </div>
            )}

            {/* STEP A: Temporary Deactivation */}
            {accountClosureStep === 'deactivate-confirm' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-700">
                  <p className="text-base text-white font-semibold leading-relaxed">
                    {t.settings.accountClosureModal.deactivateFullNotice}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={accountActionLoading}
                    onClick={async () => {
                      if (!onDeactivateAccount) return;
                      playClickSound();
                      setAccountActionLoading(true);
                      setAccountActionError('');
                      try {
                        await onDeactivateAccount();
                        setActiveSubModal(null);
                      } catch (err: any) {
                        setAccountActionError(
                          err?.message || t.settings.accountClosureModal.deactivateFailedError
                        );
                      } finally {
                        setAccountActionLoading(false);
                      }
                    }}
                    className="w-full py-3.5 px-4 rounded-xl bg-green-600 hover:bg-green-500 text-white font-extrabold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {accountActionLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>{t.settings.accountClosureModal.deactivatingBtn}</span>
                      </>
                    ) : (
                      <span>{t.settings.accountClosureModal.deactivateBtn}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={accountActionLoading}
                    onClick={() => {
                      playClickSound();
                      setAccountActionError('');
                      setAccountClosureStep('choice');
                    }}
                    className="w-full py-3.5 px-4 rounded-xl bg-green-700 hover:bg-green-600 text-white font-bold text-base transition-colors disabled:opacity-60"
                  >
                    {t.settings.accountClosureModal.goBackBtn}
                  </button>
                </div>
              </div>
            )}

            {/* STEP B1: Choose 7 Days or 30 Days */}
            {accountClosureStep === 'delete-duration' && (
              <div className="space-y-4">
                <p className="text-base text-white font-semibold leading-relaxed">
                  {t.settings.accountClosureModal.chooseDaysPrompt}
                </p>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setSelectedDeleteDays(7);
                      setAccountActionError('');
                      setAccountClosureStep('delete-confirm');
                    }}
                    className="w-full py-4 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-base flex items-center justify-center gap-2 transition-colors"
                  >
                    <Trash2 size={18} />
                    <span>{t.settings.accountClosureModal.deleteIn7Days}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setSelectedDeleteDays(30);
                      setAccountActionError('');
                      setAccountClosureStep('delete-confirm');
                    }}
                    className="w-full py-4 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-base flex items-center justify-center gap-2 transition-colors"
                  >
                    <Trash2 size={18} />
                    <span>{t.settings.accountClosureModal.deleteIn30Days}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setAccountActionError('');
                    setAccountClosureStep('choice');
                  }}
                  className="w-full py-3.5 px-4 rounded-xl bg-green-600 hover:bg-green-500 text-white font-extrabold text-base transition-colors"
                >
                  {t.settings.accountClosureModal.goBackBtn}
                </button>
              </div>
            )}

            {/* STEP B2: Exact Target Date Confirmation + Google Re-Authentication */}
            {accountClosureStep === 'delete-confirm' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-950 border-2 border-red-600/80 space-y-3">
                  <p className="text-base font-bold text-white leading-relaxed">
                    {t.settings.accountClosureModal.deleteTargetConfirmText(formattedDeleteTargetDate)}
                  </p>
                  <p className="text-sm text-white/85 leading-relaxed border-t border-zinc-800 pt-2.5">
                    {t.settings.accountClosureModal.googleReauthNote}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={accountActionLoading}
                    onClick={async () => {
                      if (!onScheduleDeletion) return;
                      playClickSound();
                      setAccountActionLoading(true);
                      setAccountActionError('');
                      try {
                        const result = await onScheduleDeletion(selectedDeleteDays);
                        if (!result.success) {
                          setAccountActionError(
                            result.error || t.settings.accountClosureModal.googleAuthError
                          );
                          return;
                        }
                        setActiveSubModal(null);
                      } catch (err: any) {
                        setAccountActionError(
                          err?.message || t.settings.accountClosureModal.scheduleFailedError
                        );
                      } finally {
                        setAccountActionLoading(false);
                      }
                    }}
                    className="w-full py-3.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {accountActionLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>{t.settings.accountClosureModal.verifyingGoogleBtn}</span>
                      </>
                    ) : (
                      <span>{t.settings.accountClosureModal.confirmScheduleBtn}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={accountActionLoading}
                    onClick={() => {
                      playClickSound();
                      setAccountActionError('');
                      setActiveSubModal(null);
                    }}
                    className="w-full py-3.5 px-4 rounded-xl bg-green-600 hover:bg-green-500 text-white font-extrabold text-base transition-colors disabled:opacity-60"
                  >
                    {t.settings.accountClosureModal.cancelBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubModal && activeSubModal === 'blocked-users' && !isGuestUser && (
        <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl text-white max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <Ban size={18} className="text-rose-400" />
                <h4 className="text-base font-extrabold text-white">{t.settings.blockedModal.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-full"
                aria-label={t.common.close}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar min-h-[140px]">
              {blockedUsers.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center text-center px-4">
                  <div className="w-12 h-12 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-zinc-500">
                    <Ban size={20} />
                  </div>
                  <p className="text-xs font-semibold text-zinc-400">
                    {t.settings.blockedModal.emptyState}
                  </p>
                </div>
              ) : (
                blockedUsers.map((entry) => {
                  const isBusy = unblockingUsername === entry.blockedUsername;
                  return (
                    <div
                      key={entry.blockId || entry.blockedUsername}
                      className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SmartImage
                          src={
                            entry.blockedAvatar ||
                            `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
                              entry.blockedUsername
                            )}`
                          }
                          alt={entry.blockedUsername}
                          preset="avatar"
                          sizes="40px"
                          className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0 bg-zinc-950"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {entry.blockedName || entry.blockedUsername}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            @{entry.blockedUsername}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          if (!onUnblockUser) return;
                          playClickSound();
                          setUnblockingUsername(entry.blockedUsername);
                          try {
                            await onUnblockUser(entry.blockedUsername);
                          } finally {
                            setUnblockingUsername(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#00FF88] hover:bg-[#00e57a] text-black font-bold text-xs shrink-0 transition-all active:scale-95 disabled:opacity-50"
                      >
                        {isBusy ? '...' : t.settings.blockedModal.unblockBtn}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveSubModal(null)}
              className="w-full py-2.5 rounded-xl border border-zinc-800 text-xs font-semibold text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors shrink-0"
            >
              {t.settings.blockedModal.closeBtn}
            </button>
          </div>
        </div>
      )}

      {activeSubModal === 'muted-users' && !isGuestUser && (
        <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl text-white max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <VolumeX size={18} className="text-amber-400" />
                <h4 className="text-base font-extrabold text-white">
                  {language === 'hi' ? 'म्यूट किए गए यूज़र्स' : 'Muted Accounts'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-full"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar min-h-[140px]">
              {mutedUsers.length === 0 ? (
                <div className="py-10 text-center text-xs font-semibold text-zinc-400">
                  {language === 'hi' ? 'अभी कोई यूज़र म्यूट नहीं है।' : 'No muted accounts.'}
                </div>
              ) : (
                mutedUsers.map((entry) => {
                  const isBusy = unmutingUsername === entry.mutedUsername;
                  return (
                    <div
                      key={entry.mutedUsername}
                      className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SmartImage
                          src={entry.mutedAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(entry.mutedUsername)}`}
                          alt={entry.mutedUsername}
                          preset="avatar"
                          sizes="40px"
                          className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0 bg-zinc-950"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{entry.mutedName || entry.mutedUsername}</p>
                          <p className="text-[11px] text-zinc-400 truncate">@{entry.mutedUsername}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          if (!onUnmuteUser) return;
                          playClickSound();
                          setUnmutingUsername(entry.mutedUsername);
                          try {
                            await onUnmuteUser(entry.mutedUsername);
                          } finally {
                            setUnmutingUsername(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs shrink-0 disabled:opacity-50"
                      >
                        {isBusy ? '...' : language === 'hi' ? 'अनम्यूट' : 'Unmute'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveSubModal(null)}
              className="w-full py-2.5 rounded-xl border border-zinc-800 text-xs font-semibold text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors shrink-0"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}

      {activeSubModal === 'restricted-users' && !isGuestUser && (
        <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl text-white max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-cyan-400" />
                <h4 className="text-base font-extrabold text-white">
                  {language === 'hi' ? 'सीमित (Restricted) यूज़र्स' : 'Restricted Accounts'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-full"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed -mt-2">
              {language === 'hi'
                ? 'सीमित यूज़र्स के कमेंट और नोटिफ़िकेशन दूसरों से छुपे रहते हैं।'
                : 'Comments and notifications from restricted accounts stay hidden from you.'}
            </p>
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar min-h-[140px]">
              {restrictedUsers.length === 0 ? (
                <div className="py-10 text-center text-xs font-semibold text-zinc-400">
                  {language === 'hi' ? 'अभी कोई यूज़र सीमित नहीं है।' : 'No restricted accounts.'}
                </div>
              ) : (
                restrictedUsers.map((entry) => {
                  const isBusy = unrestrictingUsername === entry.restrictedUsername;
                  return (
                    <div
                      key={entry.restrictedUsername}
                      className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SmartImage
                          src={entry.restrictedAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(entry.restrictedUsername)}`}
                          alt={entry.restrictedUsername}
                          preset="avatar"
                          sizes="40px"
                          className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0 bg-zinc-950"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{entry.restrictedName || entry.restrictedUsername}</p>
                          <p className="text-[11px] text-zinc-400 truncate">@{entry.restrictedUsername}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          if (!onUnrestrictUser) return;
                          playClickSound();
                          setUnrestrictingUsername(entry.restrictedUsername);
                          try {
                            await onUnrestrictUser(entry.restrictedUsername);
                          } finally {
                            setUnrestrictingUsername(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-black font-bold text-xs shrink-0 disabled:opacity-50"
                      >
                        {isBusy ? '...' : language === 'hi' ? 'हटाएँ' : 'Remove'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveSubModal(null)}
              className="w-full py-2.5 rounded-xl border border-zinc-800 text-xs font-semibold text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors shrink-0"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}

      {isAdmin && userProfile && (
        <AdminSafetyModal
          isOpen={adminSafetyOpen}
          onClose={() => setAdminSafetyOpen(false)}
          adminProfile={userProfile}
          onShowToast={onShowToast}
        />
      )}

      {activeSubModal && activeSubModal === 'follow-requests' && !isGuestUser && (
        <div className="fixed inset-0 z-60 bg-black/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-black border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl text-white max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <UserPlus size={18} className="text-[#00FF88]" />
                <h4 className="text-base font-extrabold text-white">फ़ॉलो रिक्वेस्ट</h4>
                {followRequests.length > 0 && (
                  <span className="text-[11px] font-bold bg-[#00FF88] text-black px-2 py-0.5 rounded-full">
                    {followRequests.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-full"
                aria-label={t.common.close}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar min-h-[140px]">
              {followRequests.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center text-center px-4">
                  <div className="w-12 h-12 rounded-full bg-zinc-950 border border-zinc-800 flex items-center justify-center mb-3 text-zinc-400">
                    <UserPlus size={20} />
                  </div>
                  <p className="text-xs font-semibold text-white">
                    अभी कोई फ़ॉलो रिक्वेस्ट नहीं है
                  </p>
                </div>
              ) : (
                followRequests.map((req) => {
                  const isBusy = busyRequestUid === req.requesterUid;
                  return (
                    <div
                      key={req.requesterUid}
                      className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <SmartImage
                          src={
                            req.requesterAvatar ||
                            `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
                              req.requesterUsername || 'user'
                            )}`
                          }
                          alt={req.requesterName || req.requesterUsername}
                          preset="avatar"
                          sizes="44px"
                          className="w-10 h-10 rounded-full object-cover border border-zinc-700 shrink-0 bg-zinc-900"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {req.requesterName || req.requesterUsername}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            @{req.requesterUsername}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            if (!onAcceptFollowRequest) return;
                            playClickSound();
                            setBusyRequestUid(req.requesterUid);
                            try {
                              await onAcceptFollowRequest(req);
                            } finally {
                              setBusyRequestUid(null);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#00FF88] hover:bg-[#00e57a] text-black font-bold text-[11px] active:scale-95 transition-all disabled:opacity-50"
                        >
                          {isBusy ? '...' : 'मंज़ूर करें'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            if (!onDeclineFollowRequest) return;
                            playClickSound();
                            setBusyRequestUid(req.requesterUid);
                            try {
                              await onDeclineFollowRequest(req);
                            } finally {
                              setBusyRequestUid(null);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 hover:bg-zinc-900 text-white font-semibold text-[11px] active:scale-95 transition-all disabled:opacity-50"
                        >
                          हटाएँ
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveSubModal(null)}
              className="w-full py-2.5 rounded-xl border border-zinc-800 text-xs font-semibold text-white hover:bg-zinc-900 transition-colors shrink-0"
            >
              बंद करें
            </button>
          </div>
        </div>
      )}

      {/* Badges & Rewards Sub-Modal */}
      {activeSubModal === 'badges-rewards' && (() => {
        const blueReq = Math.max(1, rewardsConfig.blueBadgeReferralsRequired);
        const premReq = Math.max(1, rewardsConfig.premiumBadgeReferralsRequired);
        const rewardDays = Math.max(1, rewardsConfig.rewardDurationDays);
        const activeReferrals = Math.max(0, userProfile?.successfulReferrals || 0);
        const lifetimeReferrals = Math.max(
          activeReferrals,
          userProfile?.totalLifetimeReferrals || activeReferrals
        );

        const withinDates =
          syncedNowMs >= rewardsConfig.offerStartAt && syncedNowMs <= rewardsConfig.offerEndAt;
        const limitReached = rewardsConfig.currentParticipants >= rewardsConfig.maxParticipants;
        const offerOperational = Boolean(rewardsConfig.isOfferActive && withinDates);

        const msRemaining = Math.max(0, rewardsConfig.offerEndAt - syncedNowMs);
        const cdDays = Math.floor(msRemaining / DAY_MS);
        const cdHours = Math.floor((msRemaining % DAY_MS) / (60 * 60 * 1000));
        const cdMins = Math.floor((msRemaining % (60 * 60 * 1000)) / (60 * 1000));
        const cdSecs = Math.floor((msRemaining % (60 * 1000)) / 1000);

        const blueProgressPct = Math.min((activeReferrals / blueReq) * 100, 100);
        const premProgressPct = Math.min((activeReferrals / premReq) * 100, 100);
        const participantsPct = Math.min(
          (rewardsConfig.currentParticipants / Math.max(1, rewardsConfig.maxParticipants)) * 100,
          100
        );

        const canClaimBlue =
          !isGuestUser &&
          offerOperational &&
          !limitReached &&
          activeReferrals >= blueReq &&
          !badgeStatus.isBlueActive;
        const canClaimPremium =
          !isGuestUser &&
          offerOperational &&
          !limitReached &&
          activeReferrals >= premReq &&
          !badgeStatus.isPremiumActive;

        const formatDateShort = (ts: number | null) => {
          if (!ts) return '—';
          return new Date(ts).toLocaleDateString(language === 'en' ? 'en-IN' : 'hi-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
        };

        const handleClaimBadge = async (type: 'blue' | 'premium') => {
          if (!userProfile || isGuestUser) {
            setClaimFeedback({ type: 'error', text: t.settings.badgesRewardsModal.loginToClaim });
            return;
          }
          playClickSound();
          setClaimingBadge(type);
          setClaimFeedback(null);
          try {
            const res = await claimBadgeRewardTransaction(userProfile, type);
            if (!res.success || !res.profile) {
              const errMsg =
                res.error === 'limit_reached'
                  ? t.settings.badgesRewardsModal.limitReachedWarning
                  : res.error === 'offer_inactive'
                  ? t.settings.badgesRewardsModal.offerEnded
                  : res.error || t.common.error;
              setClaimFeedback({ type: 'error', text: errMsg });
              return;
            }
            playWinChime();
            onProfileUpdated?.(res.profile);
            const msg =
              type === 'blue'
                ? t.settings.badgesRewardsModal.claimSuccessBlue
                : t.settings.badgesRewardsModal.claimSuccessPremium;
            setClaimFeedback({ type: 'success', text: msg });
            onShowToast?.(t.settings.badgesRewards, msg);
          } finally {
            setClaimingBadge(null);
          }
        };

        const handleCopyCode = async () => {
          if (!userProfile?.referralCode) return;
          playClickSound();
          try {
            await navigator.clipboard?.writeText(userProfile.referralCode);
          } catch {
            // ignore
          }
          setCopiedCodeInRewards(true);
          setTimeout(() => setCopiedCodeInRewards(false), 2000);
        };

        const handleShareInvite = async () => {
          playClickSound();
          const code = userProfile?.referralCode || userProfile?.username || '';
          const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinity.app';
          const shareUrl = `${origin}/?ref=${encodeURIComponent(code)}`;
          const shareMsg = `${t.profile.shareModal.referralShareMsg}\n${t.profile.shareModal.inviteCode(code)}\n${shareUrl}`;
          if (typeof navigator !== 'undefined' && navigator.share) {
            try {
              await navigator.share({ title: 'Infinity', text: shareMsg, url: shareUrl });
              return;
            } catch {
              // fallback to clipboard
            }
          }
          try {
            await navigator.clipboard?.writeText(shareMsg);
            setClaimFeedback({ type: 'success', text: t.profile.shareModal.linkCopiedToast });
          } catch {
            // ignore
          }
        };

        const handleSaveAdminConfig = async (e: React.FormEvent) => {
          e.preventDefault();
          if (!userProfile || !isAdmin) return;
          playClickSound();
          setAdminSaving(true);
          setAdminMessage(null);
          try {
            const parsedStart = Date.parse(adminStartStr);
            const parsedEnd = Date.parse(adminEndStr);
            const result = await updateRewardsConfigByAdmin(userProfile, {
              offerName: adminOfferName.trim() || DEFAULT_REWARDS_CONFIG.offerName,
              blueBadgeReferralsRequired: Math.max(1, parseInt(adminBlueReq, 10) || 3),
              premiumBadgeReferralsRequired: Math.max(1, parseInt(adminPremiumReq, 10) || 7),
              rewardDurationDays: Math.max(1, parseInt(adminDurationDays, 10) || 31),
              maxParticipants: Math.max(1, parseInt(adminMaxParticipants, 10) || 11000),
              isOfferActive: adminOfferActive,
              ...(Number.isFinite(parsedStart) ? { offerStartAt: parsedStart } : {}),
              ...(Number.isFinite(parsedEnd) ? { offerEndAt: parsedEnd } : {}),
            });
            if (result.success && result.config) {
              playWinChime();
              onRewardsConfigUpdated?.(result.config);
              setAdminMessage(t.settings.badgesRewardsModal.adminSavedMsg);
            } else {
              setAdminMessage(result.error || t.common.error);
            }
          } finally {
            setAdminSaving(false);
          }
        };

        return (
          <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-md bg-[#121212] border border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-2xl text-white max-h-[90vh] flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                  <Award size={19} className="text-[#00FF88]" />
                  <h4 className="text-base font-extrabold text-white">
                    {t.settings.subModalTitles.badgesRewards}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSubModal(null)}
                  className="p-1 text-zinc-400 hover:text-white rounded-full"
                  aria-label={t.common.close}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto space-y-3.5 py-3 pr-0.5 no-scrollbar">
                {/* 1. 31 Days Special Launch Offer Countdown + 11,000 User Limit */}
                <div className="p-3.5 rounded-2xl bg-zinc-950 border border-[#00FF88]/35 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Timer size={15} className="text-[#00FF88] shrink-0" />
                      <span className="text-xs font-extrabold text-white truncate">
                        {rewardsConfig.offerName || t.settings.badgesRewardsModal.launchOfferBadge}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        offerOperational
                          ? 'bg-[#00FF88]/20 text-[#00FF88]'
                          : 'bg-red-500/20 text-red-300'
                      }`}
                    >
                      {!rewardsConfig.isOfferActive
                        ? t.settings.badgesRewardsModal.offerPaused
                        : withinDates
                        ? t.settings.badgesRewardsModal.activeStatus
                        : t.settings.badgesRewardsModal.offerEnded}
                    </span>
                  </div>

                  {/* Live Countdown */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    {[
                      { val: cdDays, label: t.settings.badgesRewardsModal.countdownDays },
                      { val: cdHours, label: t.settings.badgesRewardsModal.countdownHrs },
                      { val: cdMins, label: t.settings.badgesRewardsModal.countdownMin },
                      { val: cdSecs, label: t.settings.badgesRewardsModal.countdownSec },
                    ].map((box) => (
                      <div key={box.label} className="p-2 rounded-xl bg-black border border-zinc-800">
                        <p className="text-base font-black font-mono text-[#00FF88] leading-none">
                          {String(box.val).padStart(2, '0')}
                        </p>
                        <p className="text-[10px] text-zinc-400 mt-1">{box.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Participation Cap (11,000 Users) */}
                  <div className="space-y-1 pt-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400 flex items-center gap-1">
                        <Users size={12} className="text-zinc-400" />
                        <span>{t.settings.badgesRewardsModal.participantsLabel}</span>
                      </span>
                      <span className="font-mono font-bold text-white">
                        {rewardsConfig.currentParticipants.toLocaleString()} /{' '}
                        {rewardsConfig.maxParticipants.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#00FF88] rounded-full transition-all"
                        style={{ width: `${Math.max(participantsPct, rewardsConfig.currentParticipants > 0 ? 2 : 0)}%` }}
                      />
                    </div>
                    {limitReached && (
                      <p className="text-[11px] font-bold text-red-400">
                        {t.settings.badgesRewardsModal.limitReachedWarning}
                      </p>
                    )}
                  </div>
                </div>

                {/* 2. Referral Code & Progress Summary */}
                <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                      <p className="text-[10px] text-zinc-400">
                        {t.settings.badgesRewardsModal.currentReferralsLabel}
                      </p>
                      <p className="text-xl font-black text-[#00FF88] font-mono">
                        {isGuestUser ? 0 : activeReferrals}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-black border border-zinc-800">
                      <p className="text-[10px] text-zinc-400">
                        {t.settings.badgesRewardsModal.lifetimeReferralsLabel}
                      </p>
                      <p className="text-xl font-black text-white font-mono">
                        {isGuestUser ? 0 : lifetimeReferrals}
                      </p>
                    </div>
                  </div>

                  {!isGuestUser ? (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black border border-zinc-800">
                      <div className="min-w-0">
                        <p className="text-[10px] text-zinc-400">
                          {t.settings.badgesRewardsModal.yourReferralCodeLabel}
                        </p>
                        <p className="text-base font-black font-mono tracking-widest text-white">
                          {userProfile?.referralCode || '------'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-bold flex items-center gap-1"
                        >
                          {copiedCodeInRewards ? <Check size={12} className="text-[#00FF88]" /> : <Copy size={12} />}
                          <span>
                            {copiedCodeInRewards
                              ? t.common.copied
                              : t.settings.badgesRewardsModal.copyCode}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleShareInvite}
                          className="px-2.5 py-1.5 rounded-lg bg-[#00FF88] hover:bg-[#00e57a] text-black text-[11px] font-extrabold flex items-center gap-1"
                        >
                          <Share2 size={12} />
                          <span>{t.settings.badgesRewardsModal.shareInvite}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-black border border-zinc-800 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-300">
                        {t.settings.badgesRewardsModal.loginToClaim}
                      </span>
                      {onOpenAuth && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSubModal(null);
                            onOpenAuth();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#00FF88] text-black text-[11px] font-extrabold shrink-0"
                        >
                          {t.settings.logIn}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Claim Feedback Alert */}
                {claimFeedback && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                      claimFeedback.type === 'success'
                        ? 'bg-emerald-950/60 border-[#00FF88]/50 text-[#00FF88]'
                        : 'bg-red-950/60 border-red-500/50 text-red-300'
                    }`}
                  >
                    {claimFeedback.type === 'success' ? (
                      <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    )}
                    <span>{claimFeedback.text}</span>
                  </div>
                )}

                {/* 3. CARD 1: BLUE BADGE (3 referrals = 31 days) */}
                <div className="p-4 rounded-2xl bg-zinc-950 border border-[#0095F6]/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={20} className="fill-[#0095F6] text-white shrink-0" />
                      <div>
                        <h5 className="text-sm font-extrabold text-white">
                          {t.settings.badgesRewardsModal.blueBadgeTitle}
                        </h5>
                        <p className="text-[11px] text-[#0095F6] font-semibold">
                          {t.settings.badgesRewardsModal.blueBadgeRequirement(blueReq, rewardDays)}
                        </p>
                      </div>
                    </div>
                    {badgeStatus.isBlueActive ? (
                      <span className="text-[10px] font-extrabold bg-[#0095F6]/20 text-[#0095F6] border border-[#0095F6]/40 px-2 py-0.5 rounded-full shrink-0">
                        {badgeStatus.includedBlueViaPremium
                          ? t.settings.badgesRewardsModal.includedViaPremiumStatus
                          : t.settings.badgesRewardsModal.activeStatus}
                      </span>
                    ) : (
                      <span className="text-xs font-mono font-bold text-white">
                        {Math.min(activeReferrals, blueReq)} / {blueReq}
                      </span>
                    )}
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0095F6] rounded-full transition-all duration-500"
                      style={{ width: `${badgeStatus.isBlueActive ? 100 : blueProgressPct}%` }}
                    />
                  </div>

                  {/* Activation Date & Remaining Days */}
                  {badgeStatus.isBlueActive && (
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-black border border-[#0095F6]/30 text-[11px]">
                      <div>
                        <p className="text-zinc-400 flex items-center gap-1">
                          <Calendar size={11} />
                          <span>{t.settings.badgesRewardsModal.activatedOnLabel}</span>
                        </p>
                        <p className="font-bold text-white mt-0.5">
                          {formatDateShort(badgeStatus.blueActivatedAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-zinc-400">{t.profile.milestoneModal.validity31Days}</p>
                        <p className="font-extrabold text-[#0095F6] mt-0.5">
                          {t.settings.badgesRewardsModal.remainingDaysLabel(badgeStatus.blueRemainingDays)}
                        </p>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {t.settings.badgesRewardsModal.blueBadgeResetNote}
                  </p>

                  {!badgeStatus.isBlueActive && (
                    <button
                      type="button"
                      disabled={!canClaimBlue || claimingBadge !== null}
                      onClick={() => handleClaimBadge('blue')}
                      className={`w-full py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                        canClaimBlue
                          ? 'bg-[#00FF88] hover:bg-[#00e57a] text-black active:scale-95'
                          : 'bg-zinc-800/80 text-zinc-400 cursor-not-allowed'
                      }`}
                    >
                      {claimingBadge === 'blue'
                        ? t.settings.badgesRewardsModal.claimingBtn
                        : activeReferrals >= blueReq
                        ? t.settings.badgesRewardsModal.claimBlueBtn
                        : t.settings.badgesRewardsModal.needMoreReferrals(
                            Math.max(0, blueReq - activeReferrals)
                          )}
                    </button>
                  )}
                </div>

                {/* 4. CARD 2: PREMIUM BADGE (7 referrals = 31 days, includes Blue Badge) */}
                <div className="p-4 rounded-2xl bg-zinc-950 border border-amber-500/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Crown size={20} className="fill-[#FFD700] text-[#FFD700] shrink-0" />
                      <div>
                        <h5 className="text-sm font-extrabold text-white">
                          {t.settings.badgesRewardsModal.premiumBadgeTitle}
                        </h5>
                        <p className="text-[11px] text-[#FFD700] font-semibold">
                          {t.settings.badgesRewardsModal.premiumBadgeRequirement(premReq, rewardDays)}
                        </p>
                      </div>
                    </div>
                    {badgeStatus.isPremiumActive ? (
                      <span className="text-[10px] font-extrabold bg-amber-500/20 text-[#FFD700] border border-amber-500/40 px-2 py-0.5 rounded-full shrink-0">
                        {t.settings.badgesRewardsModal.activeStatus}
                      </span>
                    ) : (
                      <span className="text-xs font-mono font-bold text-white">
                        {Math.min(activeReferrals, premReq)} / {premReq}
                      </span>
                    )}
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-[#FFD700] rounded-full transition-all duration-500"
                      style={{ width: `${badgeStatus.isPremiumActive ? 100 : premProgressPct}%` }}
                    />
                  </div>

                  {/* Activation Date & Remaining Days */}
                  {badgeStatus.isPremiumActive && (
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-black border border-amber-500/35 text-[11px]">
                      <div>
                        <p className="text-zinc-400 flex items-center gap-1">
                          <Calendar size={11} />
                          <span>{t.settings.badgesRewardsModal.activatedOnLabel}</span>
                        </p>
                        <p className="font-bold text-white mt-0.5">
                          {formatDateShort(badgeStatus.premiumActivatedAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-zinc-400">{t.profile.milestoneModal.validity31Days}</p>
                        <p className="font-extrabold text-[#FFD700] mt-0.5">
                          {t.settings.badgesRewardsModal.remainingDaysLabel(
                            badgeStatus.premiumRemainingDays
                          )}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1 text-[11px]">
                    <p className="font-bold text-[#00FF88]">
                      {t.settings.badgesRewardsModal.premiumIncludesBlue}
                    </p>
                    <p className="text-zinc-400 leading-relaxed">
                      {t.settings.badgesRewardsModal.premiumDirectOrPostBlueNote(premReq)}
                    </p>
                  </div>

                  {!badgeStatus.isPremiumActive && (
                    <button
                      type="button"
                      disabled={!canClaimPremium || claimingBadge !== null}
                      onClick={() => handleClaimBadge('premium')}
                      className={`w-full py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                        canClaimPremium
                          ? 'bg-[#00FF88] hover:bg-[#00e57a] text-black active:scale-95'
                          : 'bg-zinc-800/80 text-zinc-400 cursor-not-allowed'
                      }`}
                    >
                      {claimingBadge === 'premium'
                        ? t.settings.badgesRewardsModal.claimingBtn
                        : activeReferrals >= premReq
                        ? t.settings.badgesRewardsModal.claimPremiumBtn
                        : t.settings.badgesRewardsModal.needMoreReferrals(
                            Math.max(0, premReq - activeReferrals)
                          )}
                    </button>
                  )}
                </div>

                {/* 5. GUIDE SECTIONS: Daily Limits, Test Diamonds & Creator Monetization */}
                <div className="p-2 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1">
                  {/* Daily Limits */}
                  <div
                    onClick={() => {
                      playClickSound();
                      setReturnToGuide(true);
                      setActiveSubModal('daily-limits');
                    }}
                    className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
                  >
                    <BarChart3 size={18} className="text-zinc-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm text-zinc-200">{t.settings.dailyLimits}</span>
                      <p className="text-[11px] text-zinc-500">{t.settings.dailyLimitsSub}</p>
                    </div>
                  </div>

                  {/* Test Diamonds Rules */}
                  <div
                    onClick={() => {
                      playClickSound();
                      setReturnToGuide(true);
                      setActiveSubModal('diamonds-rules');
                    }}
                    className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
                  >
                    <Gem size={18} className="text-[#FFD700] shrink-0" />
                    <span className="text-sm text-zinc-200">{t.settings.diamondsRules}</span>
                  </div>

                  {/* Creator Monetization & Anti-Fraud Shield */}
                  <div
                    onClick={() => {
                      playClickSound();
                      setReturnToGuide(true);
                      setActiveSubModal('creator-monetization');
                    }}
                    className="flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-800/80 cursor-pointer transition-colors"
                  >
                    <Coins size={18} className="text-[#00FF88] shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-semibold text-zinc-100">{t.settings.creatorMonetization}</span>
                      <p className="text-[11px] text-zinc-400">{t.settings.creatorMonetizationSub}</p>
                    </div>
                  </div>
                </div>

                {/* 6. ADMIN CONTROLS (Strict Email Restriction: sonalisonalsingh7@gmail.com) */}
                {isAdmin && (
                  <form
                    onSubmit={handleSaveAdminConfig}
                    className="p-4 rounded-2xl bg-zinc-900 border border-zinc-700 space-y-3"
                  >
                    <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
                      <Settings2 size={16} className="text-[#00FF88]" />
                      <h5 className="text-xs font-extrabold text-white">
                        {t.settings.badgesRewardsModal.adminTitle}
                      </h5>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                        {t.settings.badgesRewardsModal.adminOfferNameLabel}
                      </label>
                      <input
                        type="text"
                        value={adminOfferName}
                        onChange={(e) => setAdminOfferName(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {t.settings.badgesRewardsModal.adminBlueReqLabel}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={adminBlueReq}
                          onChange={(e) => setAdminBlueReq(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {t.settings.badgesRewardsModal.adminPremiumReqLabel}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={adminPremiumReq}
                          onChange={(e) => setAdminPremiumReq(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {t.settings.badgesRewardsModal.adminDurationDaysLabel}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={adminDurationDays}
                          onChange={(e) => setAdminDurationDays(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {t.settings.badgesRewardsModal.adminMaxParticipantsLabel}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={adminMaxParticipants}
                          onChange={(e) => setAdminMaxParticipants(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {t.settings.badgesRewardsModal.adminOfferStartLabel}
                        </label>
                        <input
                          type="datetime-local"
                          value={adminStartStr}
                          onChange={(e) => setAdminStartStr(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-400 block mb-1">
                          {t.settings.badgesRewardsModal.adminOfferEndLabel}
                        </label>
                        <input
                          type="datetime-local"
                          value={adminEndStr}
                          onChange={(e) => setAdminEndStr(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-white focus:outline-none focus:border-[#00FF88]"
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between p-2.5 rounded-xl bg-black border border-zinc-800 cursor-pointer">
                      <span className="text-xs font-bold text-white">
                        {t.settings.badgesRewardsModal.adminOfferActiveLabel}
                      </span>
                      <input
                        type="checkbox"
                        checked={adminOfferActive}
                        onChange={(e) => setAdminOfferActive(e.target.checked)}
                        className="accent-[#00FF88] w-4 h-4"
                      />
                    </label>

                    {adminMessage && (
                      <p className="text-[11px] font-bold text-[#00FF88]">{adminMessage}</p>
                    )}

                    <button
                      type="submit"
                      disabled={adminSaving}
                      className="w-full py-2 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black text-xs font-extrabold disabled:opacity-50"
                    >
                      {adminSaving
                        ? t.settings.badgesRewardsModal.adminSavingBtn
                        : t.settings.badgesRewardsModal.adminSaveBtn}
                    </button>
                  </form>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl mt-2 shrink-0"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        );
      })()}

      {activeSubModal === 'notification-settings' && !isGuestUser && (() => {
        const currentNotifSettings = normalizeNotificationSettings(
          notificationSettings || userProfile?.notificationSettings
        );
        const toggleSetting = (key: keyof NotificationSettings) => {
          playClickSound();
          const next: NotificationSettings = {
            ...currentNotifSettings,
            [key]: !currentNotifSettings[key],
          };
          void onUpdateNotificationSettings?.(next);
        };
        const rows: Array<{ key: keyof NotificationSettings; label: string; desc: string }> = [
          {
            key: 'likes',
            label: language === 'hi' ? 'लाइक (Likes)' : 'Likes',
            desc:
              language === 'hi'
                ? 'जब कोई आपकी पोस्ट या रील को लाइक करे'
                : 'When someone likes your post or reel',
          },
          {
            key: 'comments',
            label: language === 'hi' ? 'कमेंट (Comments)' : 'Comments',
            desc:
              language === 'hi'
                ? 'जब कोई आपकी पोस्ट या रील पर कमेंट करे'
                : 'When someone comments on your post or reel',
          },
          {
            key: 'replies',
            label: language === 'hi' ? 'रिप्लाई (Replies)' : 'Replies',
            desc:
              language === 'hi'
                ? 'जब कोई आपके कमेंट का जवाब दे'
                : 'When someone replies to your comment',
          },
          {
            key: 'follows',
            label: language === 'hi' ? 'फ़ॉलो (Follows)' : 'Follows',
            desc:
              language === 'hi'
                ? 'जब कोई नया यूज़र आपको फ़ॉलो करे'
                : 'When someone starts following you',
          },
          {
            key: 'mentions',
            label: language === 'hi' ? 'मेंशन (@Mentions)' : 'Mentions (@username)',
            desc:
              language === 'hi'
                ? 'जब कोई पोस्ट, कमेंट या जवाब में @username से टैग करे'
                : 'When someone mentions you with @username',
          },
          {
            key: 'inAppAlerts',
            label: language === 'hi' ? 'रियल-टाइम अलर्ट बैनर' : 'Real-Time Alert Banner',
            desc:
              language === 'hi'
                ? 'ऐप चलाते समय ऊपर हल्का लाइव अलर्ट दिखाएँ'
                : 'Show a subtle live toast banner while using the app',
          },
        ];

        return (
          <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 space-y-3 shadow-2xl text-white max-h-[82vh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                  <Bell size={18} className="text-[#00FF88]" />
                  <h4 className="text-base font-extrabold text-white">
                    {language === 'hi' ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification Settings'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSubModal(null)}
                  className="p-1 text-zinc-400 hover:text-white rounded-full"
                  aria-label={t.common.close}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 no-scrollbar">
                {/* Master Toggle */}
                <button
                  type="button"
                  onClick={() => toggleSetting('enabled')}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900 border border-zinc-700 text-left transition-colors hover:bg-zinc-800/80"
                >
                  <div className="pr-3">
                    <span className="text-sm font-bold text-white block">
                      {language === 'hi' ? 'सभी नोटिफ़िकेशन' : 'All Notifications'}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {language === 'hi'
                        ? 'बंद करने पर कोई भी नई नोटिफ़िकेशन नहीं आएगी'
                        : 'Turn off to pause all incoming notifications'}
                    </span>
                  </div>
                  <div
                    className={`w-10 h-5 rounded-full p-0.5 shrink-0 transition-colors ${
                      currentNotifSettings.enabled ? 'bg-[#00FF88]' : 'bg-zinc-700'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-black transition-transform ${
                        currentNotifSettings.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>

                <div className={`space-y-2 pt-1 ${currentNotifSettings.enabled ? '' : 'opacity-45'}`}>
                  {rows.map((row) => {
                    const isOn = currentNotifSettings[row.key];
                    return (
                      <button
                        key={row.key}
                        type="button"
                        disabled={!currentNotifSettings.enabled}
                        onClick={() => toggleSetting(row.key)}
                        className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-left transition-colors hover:bg-zinc-800/70 disabled:cursor-not-allowed"
                      >
                        <div className="pr-3">
                          <span className="text-xs font-bold text-white block">{row.label}</span>
                          <span className="text-[11px] text-zinc-400">{row.desc}</span>
                        </div>
                        <div
                          className={`w-10 h-5 rounded-full p-0.5 shrink-0 transition-colors ${
                            isOn ? 'bg-[#00FF88]' : 'bg-zinc-700'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full bg-black transition-transform ${
                              isOn ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl shrink-0"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        );
      })()}

      {activeSubModal === 'privacy-controls' && !isGuestUser && (() => {
        const currentPrivacy = normalizePrivacySettings(
          privacySettings || userProfile?.privacySettings,
          isPrivate
        );
        const audienceOptions: Array<{ id: VisibilityAudience; label: string }> = [
          { id: 'everyone', label: language === 'hi' ? 'सभी' : 'Everyone' },
          { id: 'followers', label: language === 'hi' ? 'फ़ॉलोअर्स' : 'Followers' },
          { id: 'only_me', label: language === 'hi' ? 'केवल मैं' : 'Only Me' },
        ];
        const updateField = (patch: Partial<PrivacySettings>) => {
          if (privacyUpdating) return;
          playClickSound();
          void onUpdatePrivacySettings?.({ ...currentPrivacy, ...patch });
        };
        const visibilityRows: Array<{
          key: 'profileVisibility' | 'postsVisibility' | 'activityVisibility';
          label: string;
          desc: string;
        }> = [
          {
            key: 'profileVisibility',
            label: language === 'hi' ? 'प्रोफ़ाइल कौन देख सकता है' : 'Who can see your profile',
            desc:
              language === 'hi'
                ? 'आपकी बायो, आँकड़े और प्रोफ़ाइल जानकारी'
                : 'Controls who can open and inspect your profile',
          },
          {
            key: 'postsVisibility',
            label: language === 'hi' ? 'पोस्ट व रील्स कौन देख सकता है' : 'Who can see posts & reels',
            desc:
              language === 'hi'
                ? 'फ़ीड, खोज और प्रोफ़ाइल पर सामग्री की दृश्यता'
                : 'Controls visibility in feed, explore, and profile',
          },
          {
            key: 'activityVisibility',
            label: language === 'hi' ? 'गतिविधि (Activity) कौन देख सकता है' : 'Who can see activity',
            desc:
              language === 'hi'
                ? 'ऑनलाइन स्थिति, अंतिम सक्रिय समय और गतिविधि'
                : 'Controls who can see your online & activity status',
          },
        ];

        return (
          <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 space-y-3 shadow-2xl text-white max-h-[84vh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                  <Shield size={18} className="text-[#00FF88]" />
                  <h4 className="text-base font-extrabold text-white">
                    {language === 'hi' ? 'गोपनीयता नियंत्रण' : 'Privacy Controls'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSubModal(null)}
                  className="p-1 text-zinc-400 hover:text-white rounded-full"
                  aria-label={t.common.close}
                >
                  <X size={18} />
                </button>
              </div>

              <div className={`flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar ${privacyUpdating ? 'opacity-65 pointer-events-none' : ''}`}>
                {visibilityRows.map((row) => (
                  <div
                    key={row.key}
                    className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2"
                  >
                    <div>
                      <span className="text-xs font-bold text-white block">{row.label}</span>
                      <span className="text-[11px] text-zinc-400">{row.desc}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {audienceOptions.map((opt) => {
                        const selected = currentPrivacy[row.key] === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateField({ [row.key]: opt.id })}
                            className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-colors ${
                              selected
                                ? 'bg-[#00FF88] text-black border-[#00FF88]'
                                : 'bg-black/50 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {/* Follow Request Approval */}
                <button
                  type="button"
                  onClick={() =>
                    updateField({ requireFollowApproval: !currentPrivacy.requireFollowApproval })
                  }
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-left hover:bg-zinc-800/70 transition-colors"
                >
                  <div className="pr-3">
                    <span className="text-xs font-bold text-white block">
                      {language === 'hi' ? 'फ़ॉलो रिक्वेस्ट स्वीकृति' : 'Follow Request Approval'}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {language === 'hi'
                        ? 'चालू करने पर अकाउंट प्राइवेट हो जाता है'
                        : 'Require your approval before someone can follow'}
                    </span>
                  </div>
                  <div
                    className={`w-10 h-5 rounded-full p-0.5 shrink-0 transition-colors ${
                      currentPrivacy.requireFollowApproval ? 'bg-[#00FF88]' : 'bg-zinc-700'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-black transition-transform ${
                        currentPrivacy.requireFollowApproval ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>

                {/* Online Status */}
                <button
                  type="button"
                  onClick={() =>
                    updateField({ showOnlineStatus: !currentPrivacy.showOnlineStatus })
                  }
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-left hover:bg-zinc-800/70 transition-colors"
                >
                  <div className="pr-3">
                    <span className="text-xs font-bold text-white block">
                      {language === 'hi' ? 'ऑनलाइन स्थिति दिखाएँ' : 'Show Online Status'}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {language === 'hi'
                        ? 'बंद करने पर आप ऑनलाइन नहीं दिखेंगे'
                        : 'Hide green active indicator from others'}
                    </span>
                  </div>
                  <div
                    className={`w-10 h-5 rounded-full p-0.5 shrink-0 transition-colors ${
                      currentPrivacy.showOnlineStatus ? 'bg-[#00FF88]' : 'bg-zinc-700'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-black transition-transform ${
                        currentPrivacy.showOnlineStatus ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>

                {/* Last Seen */}
                <button
                  type="button"
                  onClick={() =>
                    updateField({ showLastSeen: !currentPrivacy.showLastSeen })
                  }
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-left hover:bg-zinc-800/70 transition-colors"
                >
                  <div className="pr-3">
                    <span className="text-xs font-bold text-white block">
                      {language === 'hi' ? 'अंतिम बार देखा गया (Last Seen)' : 'Show Last Seen'}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {language === 'hi'
                        ? 'बंद करने पर आपका पिछला सक्रिय समय नहीं सेव होगा'
                        : 'Hide when you were last active on Infinity'}
                    </span>
                  </div>
                  <div
                    className={`w-10 h-5 rounded-full p-0.5 shrink-0 transition-colors ${
                      currentPrivacy.showLastSeen ? 'bg-[#00FF88]' : 'bg-zinc-700'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-black transition-transform ${
                        currentPrivacy.showLastSeen ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveSubModal(null)}
                className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl shrink-0"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        );
      })()}

      {activeSubModal &&
        activeSubModal !== 'badges-rewards' &&
        activeSubModal !== 'notification-settings' &&
        activeSubModal !== 'privacy-controls' &&
        activeSubModal !== 'account-closure' &&
        activeSubModal !== 'blocked-users' &&
        activeSubModal !== 'muted-users' &&
        activeSubModal !== 'restricted-users' &&
        activeSubModal !== 'follow-requests' && (
        <div className="fixed inset-0 z-60 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#1A1A1A] border border-zinc-800 rounded-2xl p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <h4 className="text-sm font-bold text-white">
                {activeSubModal === 'privacy-policy' && t.settings.subModalTitles.privacyPolicy}
                {activeSubModal === 'daily-limits' && t.settings.subModalTitles.dailyLimits}
                {activeSubModal === 'diamonds-rules' && t.settings.subModalTitles.diamondsRules}
                {activeSubModal === 'cloudinary-settings' && t.settings.subModalTitles.cloudinarySettings}
                {activeSubModal === 'creator-monetization' && t.settings.subModalTitles.creatorMonetization}
                {activeSubModal === 'support-feedback' && t.settings.subModalTitles.supportFeedback}
                {activeSubModal === 'about-app' && t.settings.subModalTitles.aboutApp}
              </h4>
              <button
                onClick={() => {
                  if (returnToGuide) {
                    setReturnToGuide(false);
                    setActiveSubModal('badges-rewards');
                  } else {
                    setActiveSubModal(null);
                  }
                }}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {activeSubModal === 'privacy-policy' && (
              <div className="text-xs text-zinc-300 space-y-3 leading-relaxed max-h-[60vh] overflow-y-auto pr-1 no-scrollbar">
                <div className="p-2.5 bg-zinc-900 rounded-xl border border-zinc-800 space-y-1">
                  <p className="font-bold text-white text-xs">{t.settings.privacyModal.heading}</p>
                  <p className="text-[10px] text-zinc-400">{t.settings.privacyModal.effective}</p>
                </div>

                <div className="space-y-1">
                  <p className="font-bold text-white">{t.settings.privacyModal.s1Title}</p>
                  <p className="text-zinc-400 text-[11px]">{t.settings.privacyModal.s1Body}</p>
                </div>

                <div className="space-y-1">
                  <p className="font-bold text-white">{t.settings.privacyModal.s2Title}</p>
                  <p className="text-zinc-400 text-[11px]">{t.settings.privacyModal.s2Body}</p>
                </div>

                <div className="space-y-1">
                  <p className="font-bold text-white">{t.settings.privacyModal.s3Title}</p>
                  <p className="text-zinc-400 text-[11px]">{t.settings.privacyModal.s3Body}</p>
                </div>

                <div className="space-y-1">
                  <p className="font-bold text-white">{t.settings.privacyModal.s4Title}</p>
                  <p className="text-zinc-400 text-[11px]">{t.settings.privacyModal.s4Body}</p>
                </div>

                <div className="space-y-1">
                  <p className="font-bold text-white">{t.settings.privacyModal.s5Title}</p>
                  <p className="text-zinc-400 text-[11px]">
                    {t.settings.privacyModal.s5BodyBefore}
                    <span className="text-[#00FF88] font-mono">support@infinity.app</span>
                    {t.settings.privacyModal.s5BodyAfter}
                  </p>
                </div>
              </div>
            )}

            {activeSubModal === 'daily-limits' && (
              <div className="text-xs text-zinc-300 space-y-2">
                <p>{t.settings.limitsModal.intro}</p>
                <div className="p-3 bg-zinc-900 rounded-lg space-y-1">
                  <div className="flex justify-between">
                    <span>{t.settings.limitsModal.followsToday}</span>
                    <strong className="text-[#00FF88]">{dailyFollows} / 200</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>{t.settings.limitsModal.unfollowsToday}</span>
                    <strong className="text-zinc-400">0 / 100</strong>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-500">{t.settings.limitsModal.resetNote}</p>
              </div>
            )}

            {activeSubModal === 'diamonds-rules' && (
              <div className="text-xs text-zinc-300 space-y-2">
                <p className="font-semibold text-[#FFD700]">
                  {t.settings.diamondsModal.title}
                </p>
                <p className="leading-relaxed text-zinc-200">
                  {t.settings.diamondsModal.comingSoonNote}
                </p>
              </div>
            )}

            {activeSubModal === 'cloudinary-settings' && (
              <div className="text-xs text-zinc-300 space-y-3 max-h-[70vh] overflow-y-auto pr-1">
                <div className="p-3 bg-zinc-900 rounded-xl space-y-2 border border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{t.settings.cloudinaryModal.featuresLabel}</span>
                    <span className="text-[10px] bg-emerald-500/20 text-[#00FF88] px-2 py-0.5 rounded font-mono">
                      {t.settings.cloudinaryModal.featuresPill}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {t.settings.cloudinaryModal.desc}
                  </p>
                </div>

                <div className="p-3 bg-zinc-900/80 rounded-xl space-y-2 border border-zinc-800/80">
                  <span className="font-semibold text-white block">{t.settings.cloudinaryModal.connectionLabel}</span>
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-zinc-400">{t.settings.cloudinaryModal.cloudNameLabel}</span>
                    <span className="font-mono text-white">
                      {getCloudinaryConfig().cloudName || t.settings.cloudinaryModal.cloudNameFallback}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-zinc-400">{t.settings.cloudinaryModal.presetLabel}</span>
                    <span className="font-mono text-white">
                      {getCloudinaryConfig().uploadPreset || t.settings.cloudinaryModal.presetFallback}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl space-y-1.5 text-[11px] text-blue-200">
                  <p className="font-semibold text-blue-300">{t.settings.cloudinaryModal.howToTitle}</p>
                  <ol className="list-decimal list-inside space-y-1 text-zinc-300 text-[10px]">
                    {t.settings.cloudinaryModal.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>

                {/* Live Test Upload Button */}
                <div className="pt-1">
                  <button
                    onClick={async () => {
                      setTestStatus('testing');
                      setErrorMessage('');
                      try {
                        const canvas = document.createElement('canvas');
                        canvas.width = 100;
                        canvas.height = 100;
                        const ctx = canvas.getContext('2d');
                        if (ctx) {
                          ctx.fillStyle = '#00FF88';
                          ctx.fillRect(0, 0, 100, 100);
                        }
                        const testBlob = await new Promise<Blob>((res) =>
                          canvas.toBlob((b) => res(b || new Blob()), 'image/jpeg', 0.8)
                        );
                        const result = await uploadMediaToCloudinary(testBlob, {
                          folder: 'posts',
                          resourceType: 'image',
                        });
                        setTestResult(result);
                        setTestStatus('success');
                      } catch (err: any) {
                        setTestStatus('error');
                        setErrorMessage(err.message || t.settings.cloudinaryModal.uploadFailed);
                      }
                    }}
                    disabled={testStatus === 'testing'}
                    className="w-full py-2 bg-[#00E5FF] hover:bg-[#00cce6] disabled:opacity-50 text-black font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {testStatus === 'testing' ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                        <span>{t.settings.cloudinaryModal.testingBtn}</span>
                      </>
                    ) : (
                      <>
                        <Cloud size={14} />
                        <span>{t.settings.cloudinaryModal.testBtn}</span>
                      </>
                    )}
                  </button>

                  {testStatus === 'success' && testResult && (
                    <div className="mt-2 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-1 text-[11px] text-emerald-300">
                      <div className="flex items-center gap-1.5 font-bold">
                        <CheckCircle2 size={13} className="text-[#00FF88]" />
                        <span>{t.settings.cloudinaryModal.verifiedMsg}</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 break-all">
                        Public ID: {testResult.publicId}
                      </p>
                      <p className="text-[10px] text-zinc-400 break-all">
                        Optimized: {testResult.optimizedUrl.substring(0, 50)}...
                      </p>
                    </div>
                  )}

                  {testStatus === 'error' && (
                    <div className="mt-2 p-2.5 bg-red-500/10 border border-red-500/30 rounded-xl text-[11px] text-red-300 flex items-start gap-1.5">
                      <AlertCircle size={13} className="text-red-400 shrink-0 mt-0.5" />
                      <span>{errorMessage}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSubModal === 'creator-monetization' && (
              <div className="p-6 bg-zinc-900/90 border border-zinc-800 rounded-2xl flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <Coins size={24} className="text-[#00FF88]" />
                </div>
                <p className="text-sm font-bold text-white leading-relaxed">
                  {t.settings.monetizationModal.comingSoonMessage}
                </p>
              </div>
            )}

            {activeSubModal === 'about-app' && (
              <div className="p-4 bg-zinc-900/90 border border-zinc-800 rounded-2xl text-xs text-zinc-200 leading-relaxed">
                <p>{t.settings.aboutAppModal.uploadRules}</p>
              </div>
            )}

            {activeSubModal === 'support-feedback' && (
              <div className="space-y-3">
                {feedbackSent ? (
                  <div className="p-4 bg-emerald-500/15 border border-emerald-500/40 rounded-2xl text-center space-y-2 animate-fadeIn">
                    <CheckCircle2 size={32} className="text-[#00FF88] mx-auto" />
                    <p className="text-sm font-bold text-white">{t.settings.feedbackModal.thankYouTitle}</p>
                    <p className="text-xs text-zinc-300">
                      {t.settings.feedbackModal.thankYouDesc}
                    </p>
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!feedbackText.trim()) return;
                      if (wordCount > 300) {
                        setErrorMessage(t.settings.feedbackModal.wordLimitAlert);
                        return;
                      }

                      setFeedbackSending(true);
                      playClickSound();

                      try {
                        const feedbackItem: FeedbackItem = {
                          id: `fb_${Date.now()}`,
                          category: feedbackCategory,
                          message: feedbackText.trim(),
                          userEmail: feedbackContact.trim() || userProfile?.email || userProfile?.phone || 'anonymous',
                          username: userProfile?.username || 'user',
                          timestamp: Date.now(),
                          createdAt: new Date().toLocaleString(),
                          deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent : 'Web Client',
                        };

                        await saveFeedbackToFirebase(feedbackItem);
                        playWinChime();
                        setFeedbackSending(false);
                        setFeedbackSent(true);
                        setTimeout(() => {
                          setFeedbackSent(false);
                          setFeedbackText('');
                          setActiveSubModal(null);
                        }, 2200);
                      } catch (err) {
                        setFeedbackSending(false);
                        console.error('Feedback submit error:', err);
                      }
                    }}
                    className="space-y-3"
                  >
                    {/* Category Selection Tabs */}
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-300 block mb-1.5">
                        {t.settings.feedbackModal.selectCategory}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setFeedbackCategory('bug');
                          }}
                          className={`py-2 px-1 rounded-xl text-[11px] font-bold border transition-all flex flex-col items-center gap-1 ${
                            feedbackCategory === 'bug'
                              ? 'bg-red-500/20 border-red-500 text-red-300'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Bug size={14} className={feedbackCategory === 'bug' ? 'text-red-400' : 'text-zinc-500'} />
                          <span className="truncate">{t.settings.feedbackModal.bugReport}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setFeedbackCategory('feature');
                          }}
                          className={`py-2 px-1 rounded-xl text-[11px] font-bold border transition-all flex flex-col items-center gap-1 ${
                            feedbackCategory === 'feature'
                              ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-[#00E5FF]'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Lightbulb size={14} className={feedbackCategory === 'feature' ? 'text-[#00E5FF]' : 'text-zinc-500'} />
                          <span className="truncate">{t.settings.feedbackModal.featureIdea}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setFeedbackCategory('general');
                          }}
                          className={`py-2 px-1 rounded-xl text-[11px] font-bold border transition-all flex flex-col items-center gap-1 ${
                            feedbackCategory === 'general'
                              ? 'bg-[#00FF88]/20 border-[#00FF88] text-[#00FF88]'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Sparkles size={14} className={feedbackCategory === 'general' ? 'text-[#00FF88]' : 'text-zinc-500'} />
                          <span className="truncate">{t.settings.feedbackModal.feedback}</span>
                        </button>
                      </div>
                    </div>

                    {/* Word Limit Textarea */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-zinc-300">
                          {t.settings.feedbackModal.yourMessage}
                        </label>
                        <span
                          className={`text-[10px] font-mono font-bold ${
                            wordCount > 300 ? 'text-red-400' : 'text-[#00FF88]'
                          }`}
                        >
                          {wordCount} / 300 {t.settings.feedbackModal.wordsSuffix}
                        </span>
                      </div>
                      <textarea
                        rows={4}
                        value={feedbackText}
                        onChange={(e) => setFeedbackText(e.target.value)}
                        placeholder={t.settings.feedbackModal.messagePlaceholder}
                        required
                        className="w-full p-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00E5FF] resize-none"
                      />
                    </div>

                    {/* Contact details */}
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                        {t.settings.feedbackModal.contactLabel}
                      </label>
                      <input
                        type="text"
                        value={feedbackContact}
                        onChange={(e) => setFeedbackContact(e.target.value)}
                        placeholder={t.settings.feedbackModal.contactPlaceholder}
                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={feedbackSending || !feedbackText.trim() || wordCount > 300}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0095F6] via-[#00E5FF] to-[#00FF88] text-black font-extrabold text-xs flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(0,229,255,0.35)] active:scale-95 transition-all disabled:opacity-50"
                    >
                      {feedbackSending ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                          <span>{t.settings.feedbackModal.sendingBtn}</span>
                        </>
                      ) : (
                        <>
                          <Send size={14} className="text-black" />
                          <span>{t.settings.feedbackModal.sendBtn}</span>
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}

            <button
              onClick={() => {
                if (returnToGuide) {
                  setReturnToGuide(false);
                  setActiveSubModal('badges-rewards');
                } else {
                  setActiveSubModal(null);
                }
              }}
              className="w-full py-2 bg-[#00FF88] text-black text-xs font-bold rounded-lg mt-3"
            >
              {t.common.understood}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
