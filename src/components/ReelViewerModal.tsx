import React, { useState, useRef, useEffect } from 'react';
import {
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  MoreHorizontal,
  MoreVertical,
  Volume2,
  VolumeX,
  ChevronLeft,
  Music,
  X,
  Play,
  Pause,
  Mic,
  MicOff,
  Languages,
  ShieldCheck,
  Sparkles,
  Copy,
  EyeOff,
  ThumbsDown,
  AlertTriangle,
  Flag,
  LogIn,
  Ban,
  Pencil,
  Trash2,
  Lock,
  Loader2,
  CornerDownRight,
  Archive,
} from 'lucide-react';
import { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { ReelItem, ReelComment, ReelCommentReply, UserProfile } from '../types';
import { playClickSound, playLikePop } from '../utils/audio';
import { ShareSheetModal } from './ShareSheetModal';
import { AdaptiveVideo } from './AdaptiveVideo';
import { SmartImage } from './SmartImage';
import {
  cancelVideoPreload,
  preloadImageUrl,
  preloadNextVideoUrl,
  scheduleIdleTask,
  usePageVisible,
} from '../utils/performance';
import { sanitizeComment, VOICE_SUGGESTIONS } from '../utils/moderation';
import { shouldHideCommentForSafety } from '../utils/safety';
import { recordVerifiedReelView } from '../utils/monetization';
import { useLanguage } from '../i18n/LanguageContext';
import {
  MAX_HASHTAGS,
  HASHTAG_LIMIT_ERROR_MESSAGE,
  countHashtags,
  enforceHashtagLimit,
} from '../utils/hashtags';
import {
  getReelCommentsPageFromFirebase,
  getCommentRepliesFromFirebase,
  saveCommentReplyToFirebase,
  toggleReplyLikeInFirebase,
  deleteCommentReplyFromFirebase,
  createUserNotificationInFirebase,
  notifyMentionedUsersInFirebase,
} from '../firebase/services';

interface ReelViewerModalProps {
  reels: ReelItem[];
  currentReel: ReelItem | null;
  onClose: () => void;
  onOpenSpin: () => void;
  onToggleLike: (reelId: string) => void;
  onToggleSave: (reelId: string) => void;
  onToggleFollow: (username: string) => void;
  onAddComment: (reelId: string, commentText: string) => void;
  onToggleCommentLike?: (reelId: string, comment: ReelComment) => void;
  onDeleteComment?: (reelId: string, commentId: string) => void;
  onCommentRepliesCountChange?: (reelId: string, commentId: string, nextCount: number) => void;
  onSelectReel: (reel: ReelItem) => void;
  onAddToStory?: (reel: ReelItem) => void;
  onReportReel?: (reelId: string, reason: string) => void;
  onReportComment?: (params: {
    reelId: string;
    commentId: string;
    replyId?: string;
    targetUid?: string;
    targetUsername: string;
    text: string;
    reason: string;
  }) => Promise<{ duplicate?: boolean; rateLimited?: boolean; waitSeconds?: number; error?: boolean } | void>;
  onDislikeReel?: (reelId: string) => void;
  isGuest?: boolean;
  onOpenAuth?: () => void;
  currentUsername?: string;
  currentUserUid?: string;
  currentUserAvatar?: string;
  blockedUsernames?: string[];
  blockedByUsernames?: string[];
  mutedUsernames?: string[];
  restrictedUsernames?: string[];
  privateUsernames?: string[];
  followingList?: string[];
  sentFollowRequestUsernames?: string[];
  onBlockUser?: (target: { username: string; avatarUrl?: string }) => Promise<void> | void;
  onMuteUser?: (target: { username: string; uid?: string; avatarUrl?: string }) => Promise<void> | void;
  onUnmuteUser?: (username: string) => Promise<void> | void;
  onRestrictUser?: (target: { username: string; uid?: string; avatarUrl?: string }) => Promise<void> | void;
  onUnrestrictUser?: (username: string) => Promise<void> | void;
  onEditReelCaption?: (reelId: string, newCaption: string) => Promise<{ success: boolean; error?: string }>;
  onArchiveReel?: (reelId: string) => Promise<{ success: boolean; error?: string }>;
  onDeleteReel?: (reelId: string) => Promise<{ success: boolean; error?: string }>;
  currentUserDiamonds?: number;
  onSendDiamondsToCreator?: (
    reel: ReelItem,
    amount: number
  ) => Promise<{ success: boolean; error?: string; nextDiamonds?: number }>;
  lastGiftSpinAt?: number | null;
  serverTimeOffsetMs?: number;
  initialOpenComments?: boolean;
  currentUserProfile?: UserProfile;
  onTrackWatch?: (reel: ReelItem, watchSeconds: number, durationSeconds?: number) => void;
  onShareReel?: (reel: ReelItem, channel: string) => void;
  onNotInterested?: (reel: ReelItem) => void;
}

export const ReelViewerModal: React.FC<ReelViewerModalProps> = ({
  reels,
  currentReel,
  onClose,
  onOpenSpin,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onAddComment,
  onToggleCommentLike,
  onDeleteComment,
  onCommentRepliesCountChange,
  onSelectReel,
  onAddToStory,
  onReportReel,
  onReportComment,
  onDislikeReel,
  isGuest = false,
  onOpenAuth,
  currentUsername = '',
  currentUserUid = '',
  currentUserAvatar = '',
  blockedUsernames = [],
  blockedByUsernames = [],
  mutedUsernames = [],
  restrictedUsernames = [],
  privateUsernames = [],
  followingList = [],
  sentFollowRequestUsernames = [],
  onBlockUser,
  onMuteUser,
  onUnmuteUser,
  onRestrictUser,
  onUnrestrictUser,
  onEditReelCaption,
  onArchiveReel,
  onDeleteReel,
  currentUserDiamonds = 0,
  onSendDiamondsToCreator,
  lastGiftSpinAt = null,
  serverTimeOffsetMs = 0,
  initialOpenComments = false,
  currentUserProfile,
  onTrackWatch,
  onShareReel,
  onNotInterested,
}) => {
  const { t } = useLanguage();
  // Video playback states
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const clickTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const wasPlayingBeforeHiddenRef = useRef<boolean>(false);
  const isPageVisible = usePageVisible();

  // Modals & Drawers
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(Boolean(initialOpenComments));
  const [showShareModal, setShowShareModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  useEffect(() => {
    if (initialOpenComments && currentReel?.id) {
      setShowCommentsDrawer(true);
    }
  }, [initialOpenComments, currentReel?.id]);

  // 🚨 Report & Safety System
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportTarget, setReportTarget] = useState<
    | { type: 'reel' }
    | {
        type: 'comment' | 'reply';
        commentId: string;
        replyId?: string;
        targetUid?: string;
        targetUsername: string;
        text: string;
      }
  >({ type: 'reel' });
  const [selectedReportReasonIdx, setSelectedReportReasonIdx] = useState(0);
  const selectedReportReason =
    t.reelViewer.reportModal.reasons[selectedReportReasonIdx] ||
    t.reelViewer.reportModal.reasons[0];
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [guestAlert, setGuestAlert] = useState<string | null>(null);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [isBlockingUser, setIsBlockingUser] = useState(false);

  // Edit Caption & Delete Reel States (Owner-Only)
  const [showEditCaptionModal, setShowEditCaptionModal] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const [isSavingCaption, setIsSavingCaption] = useState(false);
  const [captionEditError, setCaptionEditError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingReel, setIsDeletingReel] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // 💎 Test Diamond Gift States (Reel Creator Gifting)
  const [showDiamondGiftModal, setShowDiamondGiftModal] = useState(false);
  const [selectedGiftAmount, setSelectedGiftAmount] = useState<number | null>(null);
  const [isSendingDiamonds, setIsSendingDiamonds] = useState(false);
  const [diamondGiftError, setDiamondGiftError] = useState<string | null>(null);
  const [diamondGiftSuccess, setDiamondGiftSuccess] = useState<string | null>(null);

  // Comment input, pagination, replies & delete menu states
  const [commentInput, setCommentInput] = useState('');
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const commentsListRef = useRef<HTMLDivElement | null>(null);
  const [paginatedComments, setPaginatedComments] = useState<ReelComment[]>([]);
  const lastCommentCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreComments, setHasMoreComments] = useState(false);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [isLoadingMoreComments, setIsLoadingMoreComments] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    parentComment: ReelComment;
    replyToUsername: string;
  } | null>(null);
  const [repliesByCommentId, setRepliesByCommentId] = useState<Record<string, ReelCommentReply[]>>({});
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});
  const [loadingReplies, setLoadingReplies] = useState<Record<string, boolean>>({});
  const [activeCommentMenuKey, setActiveCommentMenuKey] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSubmittingCommentRef = useRef(false);
  const commentLikeInFlightRef = useRef<Set<string>>(new Set());
  const replyLikeInFlightRef = useRef<Set<string>>(new Set());
  const replyDeleteInFlightRef = useRef<Set<string>>(new Set());

  // 🎙️ Voice-to-Text States
  const [isVoiceTyping, setIsVoiceTyping] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [interimText, setInterimText] = useState('');
  const [moderationNotice, setModerationNotice] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  // Current reel index in the reels list
  const currentIndex = currentReel ? reels.findIndex((r) => r.id === currentReel.id) : -1;

  // 🎁 3-Hour Reel Gift Availability (persists until user actually spins the wheel)
  const REEL_GIFT_COOLDOWN_MS = 3 * 60 * 60 * 1000;
  const [giftNowMs, setGiftNowMs] = useState<number>(() => Date.now() + serverTimeOffsetMs);

  useEffect(() => {
    const now = Date.now() + serverTimeOffsetMs;
    setGiftNowMs(now);
    if (!lastGiftSpinAt || lastGiftSpinAt <= 0) return;
    const remaining = lastGiftSpinAt + REEL_GIFT_COOLDOWN_MS - now;
    if (remaining <= 0) return;
    const timeoutMs = Math.min(remaining + 200, 2147483647);
    const timer = window.setTimeout(() => {
      setGiftNowMs(Date.now() + serverTimeOffsetMs);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [lastGiftSpinAt, serverTimeOffsetMs]);

  const isReelGiftAvailable =
    !lastGiftSpinAt ||
    lastGiftSpinAt <= 0 ||
    giftNowMs >= lastGiftSpinAt + REEL_GIFT_COOLDOWN_MS;

  // Video element setup & auto-play
  useEffect(() => {
    setShowEditCaptionModal(false);
    setCaptionEditError(null);
    setShowDeleteConfirm(false);
    setDeleteError(null);
    setShowMoreMenu(false);
    setShowDiamondGiftModal(false);
    setSelectedGiftAmount(null);
    setDiamondGiftError(null);
    setDiamondGiftSuccess(null);
    if (currentReel && videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        setIsPlaying(false);
      });
      setIsPlaying(true);
    }
  }, [currentReel?.id]);

  // Pause reel playback when the tab moves to the background to save CPU, battery, and data
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (!isPageVisible) {
      wasPlayingBeforeHiddenRef.current = !vid.paused && !vid.ended;
      if (!vid.paused) {
        vid.pause();
      }
      cancelVideoPreload();
    } else if (wasPlayingBeforeHiddenRef.current && currentReel) {
      wasPlayingBeforeHiddenRef.current = false;
      vid.play().catch(() => {});
    }
  }, [isPageVisible, currentReel?.id]);

  // Smart idle-time preloading for the next reel (and prev poster) for instant smooth swipes
  useEffect(() => {
    if (!currentReel || !isPageVisible || reels.length <= 1 || currentIndex < 0) {
      return;
    }
    const nextIdx = (currentIndex + 1) % reels.length;
    const prevIdx = currentIndex > 0 ? currentIndex - 1 : reels.length - 1;
    const nextReel = reels[nextIdx];
    const prevReel = reels[prevIdx];

    const cancelIdle = scheduleIdleTask(() => {
      if (nextReel) {
        preloadImageUrl(nextReel.posterUrl || nextReel.videoUrl, 'full');
        const nextIsImage = Boolean(
          nextReel.cloudinary?.resourceType === 'image' ||
            /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(nextReel.videoUrl || '')
        );
        if (nextReel.videoUrl && !nextIsImage) {
          preloadNextVideoUrl(nextReel.videoUrl);
        }
      }
      if (prevReel && prevReel.id !== nextReel?.id) {
        preloadImageUrl(prevReel.posterUrl || prevReel.videoUrl, 'full');
      }
    }, 500);

    return () => {
      cancelIdle();
    };
  }, [currentReel?.id, currentIndex, reels, isPageVisible]);

  // Release shared video preload slot when closing ReelViewerModal
  useEffect(() => {
    return () => {
      cancelVideoPreload();
    };
  }, []);

  const onTrackWatchRef = useRef(onTrackWatch);
  onTrackWatchRef.current = onTrackWatch;
  const currentReelObjRef = useRef(currentReel);
  currentReelObjRef.current = currentReel;

  // Anti-Bot 3-Second Watch Time Tracking for Monetization + Smart Recommendation Signal
  useEffect(() => {
    const reelSnapshot = currentReelObjRef.current;
    if (!reelSnapshot?.id) return;
    const watchStartTime = Date.now();

    return () => {
      const elapsedSeconds = (Date.now() - watchStartTime) / 1000;
      recordVerifiedReelView(reelSnapshot.id, elapsedSeconds, true);
      const vid = videoRef.current;
      const durationSec =
        vid && Number.isFinite(vid.duration) && vid.duration > 0
          ? vid.duration
          : reelSnapshot.cloudinary?.duration || 0;
      if (elapsedSeconds >= 0.4) {
        onTrackWatchRef.current?.(reelSnapshot, elapsedSeconds, durationSec);
      }
    };
  }, [currentReel?.id]);

  // Navigation handlers
  const handleNextReel = () => {
    if (currentIndex < reels.length - 1) {
      onSelectReel(reels[currentIndex + 1]);
    } else {
      onSelectReel(reels[0]);
    }
  };

  const handlePrevReel = () => {
    if (currentIndex > 0) {
      onSelectReel(reels[currentIndex - 1]);
    } else {
      onSelectReel(reels[reels.length - 1]);
    }
  };

  // Keyboard navigation (Arrow Up / Down, M for mute)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        showCommentsDrawer ||
        showShareModal ||
        showMoreMenu ||
        showBlockConfirm ||
        showEditCaptionModal ||
        showDeleteConfirm ||
        showDiamondGiftModal
      )
        return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextReel();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevReel();
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentIndex,
    reels,
    showCommentsDrawer,
    showShareModal,
    showMoreMenu,
    showBlockConfirm,
    showEditCaptionModal,
    showDeleteConfirm,
    showDiamondGiftModal,
  ]);

  // Mouse wheel scroll to next / prev reel
  const lastScrollTime = useRef<number>(0);
  const handleWheel = (e: React.WheelEvent) => {
    if (
      showCommentsDrawer ||
      showShareModal ||
      showDiamondGiftModal ||
      showMoreMenu ||
      showBlockConfirm ||
      showEditCaptionModal ||
      showDeleteConfirm
    )
      return;
    const now = Date.now();
    if (now - lastScrollTime.current < 650) return;
    if (e.deltaY > 35) {
      lastScrollTime.current = now;
      handleNextReel();
    } else if (e.deltaY < -35) {
      lastScrollTime.current = now;
      handlePrevReel();
    }
  };

  // Touch swipe support (Up / Down)
  const touchStartY = useRef<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    if (
      showCommentsDrawer ||
      showShareModal ||
      showDiamondGiftModal ||
      showMoreMenu ||
      showBlockConfirm ||
      showEditCaptionModal ||
      showDeleteConfirm
    )
      return;
    touchStartY.current = e.touches[0].clientY;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (
      showCommentsDrawer ||
      showShareModal ||
      showDiamondGiftModal ||
      showMoreMenu ||
      showBlockConfirm ||
      showEditCaptionModal ||
      showDeleteConfirm
    ) {
      touchStartY.current = null;
      return;
    }
    if (touchStartY.current === null) return;
    const touchEndY = e.changedTouches[0].clientY;
    const diff = touchStartY.current - touchEndY;
    if (diff > 55) {
      handleNextReel();
    } else if (diff < -55) {
      handlePrevReel();
    }
    touchStartY.current = null;
  };

  // Single tap: Play / Pause toggle
  const handleVideoClick = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
      return;
    }

    clickTimeoutRef.current = setTimeout(() => {
      clickTimeoutRef.current = null;
      if (!videoRef.current) return;

      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        videoRef.current.play().catch(() => {});
        setIsPlaying(true);
      }
    }, 220);
  };

  // Guest Mode guard helper
  const checkGuestRestricted = (actionName: string): boolean => {
    if (isGuest) {
      setGuestAlert(t.reelViewer.guestActionAlert(actionName));
      setTimeout(() => setGuestAlert(null), 3500);
      return true;
    }
    return false;
  };

  // Double tap: Like with heart pop
  const handleDoubleTap = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }

    if (checkGuestRestricted(t.reelViewer.likeAction)) return;

    if (currentReel && !currentReel.isLiked) {
      playLikePop();
      onToggleLike(currentReel.id);
    }
    setShowHeartBurst(true);
    setTimeout(() => setShowHeartBurst(false), 800);
  };

  // Mute toggle (always accessible)
  const handleToggleMute = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    playClickSound();
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
      }
      return next;
    });
  };

  // 🎙️ Voice-to-Text in Comments Drawer
  const stopVoiceTyping = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsVoiceTyping(false);
    setInterimText('');
  };

  const toggleVoiceTyping = (requestedLang?: 'hi-IN' | 'en-IN') => {
    playClickSound();

    if (isVoiceTyping && !requestedLang) {
      stopVoiceTyping();
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    const langToUse = requestedLang || voiceLanguage;
    if (requestedLang) {
      setVoiceLanguage(requestedLang);
    }

    const SpeechRecognitionAPI =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      const sample = VOICE_SUGGESTIONS[Math.floor(Math.random() * VOICE_SUGGESTIONS.length)];
      setCommentInput((prev) => (prev ? `${prev} ${sample}` : sample));
      setModerationNotice(t.reelViewer.voiceFallbackNotice);
      setTimeout(() => setModerationNotice(null), 3000);
      return;
    }

    try {
      const recognition = new SpeechRecognitionAPI();
      recognition.lang = langToUse;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsVoiceTyping(true);
        setInterimText('');
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onresult = (event: any) => {
        let finalTrans = '';
        let interimTrans = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          if (item.isFinal) {
            finalTrans += item[0].transcript;
          } else {
            interimTrans += item[0].transcript;
          }
        }

        if (finalTrans) {
          setCommentInput((prev) => {
            const trimmed = prev.trim();
            const addition = finalTrans.trim();
            return trimmed ? `${trimmed} ${addition}` : addition;
          });
          setInterimText('');
        } else {
          setInterimText(interimTrans);
        }
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed') {
          setModerationNotice(t.reelViewer.micPermissionNotice);
          setTimeout(() => setModerationNotice(null), 3500);
        }
        stopVoiceTyping();
      };

      recognition.onend = () => {
        setIsVoiceTyping(false);
        setInterimText('');
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      const sample = VOICE_SUGGESTIONS[Math.floor(Math.random() * VOICE_SUGGESTIONS.length)];
      setCommentInput((prev) => (prev ? `${prev} ${sample}` : sample));
      setModerationNotice(t.reelViewer.voiceAddedNotice);
      setTimeout(() => setModerationNotice(null), 2500);
    }
  };

  const allBlockedSet = new Set<string>([...blockedUsernames, ...blockedByUsernames]);
  const mutedByMeSet = new Set<string>(mutedUsernames);
  const restrictedByMeSet = new Set<string>(restrictedUsernames);
  const effectiveViewerUid =
    !isGuest && currentUserUid && currentUserUid !== 'guest_user' ? currentUserUid : undefined;

  // Load paginated 20 comments when opening comments drawer or changing reel/user
  useEffect(() => {
    if (!showCommentsDrawer || !currentReel?.id) {
      setReplyingTo(null);
      setActiveCommentMenuKey(null);
      return;
    }

    let cancelled = false;
    setPaginatedComments([]);
    lastCommentCursorRef.current = null;
    setHasMoreComments(false);
    setRepliesByCommentId({});
    setExpandedReplies({});
    setLoadingReplies({});
    setReplyingTo(null);
    setActiveCommentMenuKey(null);
    setIsLoadingComments(true);

    getReelCommentsPageFromFirebase(currentReel.id, effectiveViewerUid, 20, null)
      .then((res) => {
        if (cancelled) return;
        setPaginatedComments(res.comments);
        lastCommentCursorRef.current = res.lastDoc;
        setHasMoreComments(res.hasMore);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingComments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [showCommentsDrawer, currentReel?.id, effectiveViewerUid]);

  const handleLoadMoreComments = async () => {
    if (
      !currentReel?.id ||
      isLoadingMoreComments ||
      !hasMoreComments ||
      !lastCommentCursorRef.current
    ) {
      return;
    }
    setIsLoadingMoreComments(true);
    try {
      const res = await getReelCommentsPageFromFirebase(
        currentReel.id,
        effectiveViewerUid,
        20,
        lastCommentCursorRef.current
      );
      setPaginatedComments((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const nextItems = res.comments.filter((c) => !existingIds.has(c.id));
        return [...prev, ...nextItems];
      });
      lastCommentCursorRef.current = res.lastDoc;
      setHasMoreComments(res.hasMore);
    } finally {
      setIsLoadingMoreComments(false);
    }
  };

  const handleCommentsScroll = () => {
    const el = commentsListRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 90) {
      void handleLoadMoreComments();
    }
  };

  const showGuestCommentNotice = (msg: string) => {
    setGuestAlert(msg);
    setTimeout(() => setGuestAlert(null), 3500);
  };

  const handleSendComment = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentReel) return;
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentAlert);
      return;
    }
    if (allBlockedSet.has(currentReel.user)) {
      setModerationNotice(t.reelViewer.blockedCommentNotice);
      setTimeout(() => setModerationNotice(null), 3000);
      return;
    }
    const isPrivateRestrictedNow = Boolean(
      !isGuest &&
        (currentReel.uid
          ? currentUserUid !== currentReel.uid
          : currentUsername !== currentReel.user) &&
        privateUsernames.includes(currentReel.user) &&
        !followingList.includes(currentReel.user)
    );
    if (isPrivateRestrictedNow) {
      setModerationNotice('यह अकाउंट प्राइवेट है — सिर्फ़ फ़ॉलोअर्स कमेंट कर सकते हैं');
      setTimeout(() => setModerationNotice(null), 3000);
      return;
    }
    const rawText = (commentInput + (interimText ? ` ${interimText}` : '')).trim();
    if (!rawText) return;

    // Content moderation against abusive words
    const { cleanedText, hasAbuse } = sanitizeComment(rawText);

    if (hasAbuse) {
      setModerationNotice(t.reelViewer.abuseFilteredNotice);
      setTimeout(() => setModerationNotice(null), 3000);
    }

    if (replyingTo) {
      const parent = replyingTo.parentComment;
      const replyAuthor = currentUsername || 'user';
      const now = Date.now();
      const newReply: ReelCommentReply = {
        id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
        commentId: parent.id,
        reelId: currentReel.id,
        uid: currentUserUid,
        user: replyAuthor,
        avatar:
          currentUserAvatar ||
          `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(replyAuthor)}`,
        text: cleanedText,
        ...(replyingTo.replyToUsername && replyingTo.replyToUsername !== parent.user
          ? { replyToUsername: replyingTo.replyToUsername }
          : {}),
        timeAgo: 'Just now',
        likes: 0,
        createdAt: now,
        isLiked: false,
      };

      const existingReplies = repliesByCommentId[parent.id] || [];
      const nextReplies = [...existingReplies, newReply];
      const nextRepliesCount = Math.max((parent.repliesCount || 0) + 1, nextReplies.length);

      if (isSubmittingCommentRef.current) return;
      isSubmittingCommentRef.current = true;
      const previousReplies = existingReplies;
      const previousRepliesCount = parent.repliesCount || 0;

      setRepliesByCommentId((prev) => ({
        ...prev,
        [parent.id]: nextReplies,
      }));
      setExpandedReplies((prev) => ({ ...prev, [parent.id]: true }));
      setPaginatedComments((prev) =>
        prev.map((c) => (c.id === parent.id ? { ...c, repliesCount: nextRepliesCount } : c))
      );
      onCommentRepliesCountChange?.(currentReel.id, parent.id, nextRepliesCount);

      if (effectiveViewerUid) {
        saveCommentReplyToFirebase(
          currentReel,
          parent,
          newReply,
          effectiveViewerUid,
          nextRepliesCount
        )
          .then((res) => {
            if (res && typeof res.repliesCount === 'number') {
              setPaginatedComments((prev) =>
                prev.map((c) =>
                  c.id === parent.id ? { ...c, repliesCount: res.repliesCount } : c
                )
              );
              onCommentRepliesCountChange?.(currentReel.id, parent.id, res.repliesCount);
            }
          })
          .catch(() => {
            setRepliesByCommentId((prev) => ({
              ...prev,
              [parent.id]: previousReplies,
            }));
            setPaginatedComments((prev) =>
              prev.map((c) =>
                c.id === parent.id ? { ...c, repliesCount: previousRepliesCount } : c
              )
            );
            onCommentRepliesCountChange?.(currentReel.id, parent.id, previousRepliesCount);
            setModerationNotice('रिप्लाई सेव नहीं हो सका');
            setTimeout(() => setModerationNotice(null), 2500);
          })
          .finally(() => {
            isSubmittingCommentRef.current = false;
          });

        const actorForNotif: UserProfile = currentUserProfile || {
          uid: effectiveViewerUid,
          name: replyAuthor,
          username: replyAuthor,
          postsCount: 0,
          followers: 0,
          following: 0,
          isBlueTick: false,
          isPremium: false,
          referralCode: '',
          successfulReferrals: 0,
          dailyFollows: 0,
          avatarUrl: newReply.avatar,
          bio: '',
          isPrivate: false,
          isGuest: false,
        };

        const notifiedTargets: string[] = [];
        const replyTargetUsername = replyingTo.replyToUsername || parent.user;

        if (parent.user && parent.user !== replyAuthor) {
          notifiedTargets.push(parent.user);
          void createUserNotificationInFirebase({
            type: 'reply',
            actor: actorForNotif,
            targetUsername: parent.user,
            reel: currentReel,
            commentId: parent.id,
            replyId: newReply.id,
            commentText: cleanedText,
            targetType: 'reply',
          });
        }

        if (
          replyTargetUsername &&
          replyTargetUsername !== replyAuthor &&
          replyTargetUsername !== parent.user
        ) {
          notifiedTargets.push(replyTargetUsername);
          void createUserNotificationInFirebase({
            type: 'reply',
            actor: actorForNotif,
            targetUsername: replyTargetUsername,
            reel: currentReel,
            commentId: parent.id,
            replyId: newReply.id,
            commentText: cleanedText,
            targetType: 'reply',
          });
        }

        void notifyMentionedUsersInFirebase({
          text: cleanedText,
          actor: actorForNotif,
          reel: currentReel,
          commentId: parent.id,
          replyId: newReply.id,
          mentionSource: 'reply',
          sourceId: newReply.id,
          excludeUsernames: notifiedTargets,
        });
      } else {
        isSubmittingCommentRef.current = false;
      }

      setReplyingTo(null);
      setCommentInput('');
      setInterimText('');
      stopVoiceTyping();
      playClickSound();
      return;
    }

    if (isSubmittingCommentRef.current) return;
    isSubmittingCommentRef.current = true;
    try {
      onAddComment(currentReel.id, cleanedText);
    } finally {
      setTimeout(() => {
        isSubmittingCommentRef.current = false;
      }, 300);
    }
    setCommentInput('');
    setInterimText('');
    stopVoiceTyping();
    playClickSound();
    commentsListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!currentReel) return null;

  const isReelAuthorBlocked = allBlockedSet.has(currentReel.user);
  const isOwnReel = Boolean(
    !isGuest &&
      currentReel &&
      (currentReel.uid
        ? Boolean(currentUserUid && currentReel.uid === currentUserUid)
        : Boolean(currentUsername && currentReel.user === currentUsername))
  );
  const isAuthorPrivate = privateUsernames.includes(currentReel.user);
  const isFollowingAuthor = Boolean(
    currentReel.isFollowing || followingList.includes(currentReel.user)
  );
  const hasSentRequestToAuthor = Boolean(
    isAuthorPrivate &&
      !isFollowingAuthor &&
      sentFollowRequestUsernames.includes(currentReel.user)
  );
  const isAuthorPrivateRestricted = Boolean(
    !isOwnReel && isAuthorPrivate && !isFollowingAuthor
  );
  const isImageMedia = Boolean(
    currentReel.cloudinary?.resourceType === 'image' ||
      /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(currentReel.videoUrl || '')
  );

  const canDeleteAuthorItem = (itemUid?: string, itemUser?: string): boolean => {
    if (isGuest) return false;
    if (isOwnReel) return true;
    if (itemUid && currentUserUid) return itemUid === currentUserUid;
    if (!itemUid && currentUsername && itemUser) return itemUser === currentUsername;
    return false;
  };

  const canReportAuthorItem = (itemUid?: string, itemUser?: string): boolean => {
    if (isGuest) return false;
    if (itemUid && currentUserUid) return itemUid !== currentUserUid;
    if (currentUsername && itemUser) return itemUser !== currentUsername;
    return true;
  };

  const handleOpenCommentReport = (params: {
    type: 'comment' | 'reply';
    commentId: string;
    replyId?: string;
    targetUid?: string;
    targetUsername: string;
    text: string;
  }) => {
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentAlert);
      return;
    }
    playClickSound();
    setActiveCommentMenuKey(null);
    setSelectedReportReasonIdx(0);
    setReportSubmitted(false);
    setReportTarget(params);
    setShowReportModal(true);
  };

  const handleToggleCommentLike = (comment: ReelComment) => {
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentLikeAlert);
      return;
    }
    const lockKey = `${currentReel.id}:${comment.id}`;
    if (commentLikeInFlightRef.current.has(lockKey)) return;
    commentLikeInFlightRef.current.add(lockKey);

    const nextIsLiked = !comment.isLiked;
    const nextLikes = Math.max(0, (comment.likes || 0) + (nextIsLiked ? 1 : -1));
    if (nextIsLiked) {
      playLikePop();
    } else {
      playClickSound();
    }
    setPaginatedComments((prev) =>
      prev.map((c) =>
        c.id === comment.id ? { ...c, isLiked: nextIsLiked, likes: nextLikes } : c
      )
    );
    onToggleCommentLike?.(currentReel.id, comment);
    setTimeout(() => {
      commentLikeInFlightRef.current.delete(lockKey);
    }, 350);
  };

  const handleStartReply = (parentComment: ReelComment, targetUsername?: string) => {
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentReplyAlert);
      return;
    }
    playClickSound();
    setReplyingTo({
      parentComment,
      replyToUsername: targetUsername || parentComment.user,
    });
    setActiveCommentMenuKey(null);
    setTimeout(() => commentInputRef.current?.focus(), 50);
  };

  const handleToggleViewReplies = async (comment: ReelComment) => {
    const currentlyExpanded = Boolean(expandedReplies[comment.id]);
    playClickSound();
    if (currentlyExpanded) {
      setExpandedReplies((prev) => ({ ...prev, [comment.id]: false }));
      return;
    }
    setExpandedReplies((prev) => ({ ...prev, [comment.id]: true }));
    if (repliesByCommentId[comment.id] === undefined) {
      setLoadingReplies((prev) => ({ ...prev, [comment.id]: true }));
      try {
        const fetched = await getCommentRepliesFromFirebase(
          currentReel.id,
          comment.id,
          effectiveViewerUid
        );
        setRepliesByCommentId((prev) => ({ ...prev, [comment.id]: fetched }));
      } finally {
        setLoadingReplies((prev) => ({ ...prev, [comment.id]: false }));
      }
    }
  };

  const handleDeleteTopComment = (comment: ReelComment) => {
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentDeleteAlert);
      return;
    }
    if (!canDeleteAuthorItem(comment.uid, comment.user)) return;
    playClickSound();
    setActiveCommentMenuKey(null);
    setPaginatedComments((prev) => prev.filter((c) => c.id !== comment.id));
    if (replyingTo?.parentComment.id === comment.id) {
      setReplyingTo(null);
    }
    setModerationNotice(t.reelViewer.commentDeletedNotice);
    setTimeout(() => setModerationNotice(null), 2200);
    onDeleteComment?.(currentReel.id, comment.id);
  };

  const handleToggleReplyLike = (parentComment: ReelComment, reply: ReelCommentReply) => {
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentLikeAlert);
      return;
    }
    const lockKey = `${currentReel.id}:${parentComment.id}:${reply.id}`;
    if (replyLikeInFlightRef.current.has(lockKey)) return;
    replyLikeInFlightRef.current.add(lockKey);

    const prevIsLiked = Boolean(reply.isLiked);
    const prevLikes = Math.max(0, reply.likes || 0);
    const nextIsLiked = !prevIsLiked;
    const nextLikes = Math.max(0, prevLikes + (nextIsLiked ? 1 : -1));
    if (nextIsLiked) {
      playLikePop();
    } else {
      playClickSound();
    }

    setRepliesByCommentId((prev) => ({
      ...prev,
      [parentComment.id]: (prev[parentComment.id] || []).map((r) =>
        r.id === reply.id ? { ...r, isLiked: nextIsLiked, likes: nextLikes } : r
      ),
    }));

    if (effectiveViewerUid) {
      toggleReplyLikeInFirebase(
        currentReel.id,
        parentComment.id,
        reply,
        effectiveViewerUid,
        nextIsLiked,
        nextLikes
      )
        .then((res) => {
          if (!res) return;
          setRepliesByCommentId((prev) => ({
            ...prev,
            [parentComment.id]: (prev[parentComment.id] || []).map((r) =>
              r.id === reply.id ? { ...r, isLiked: res.isLiked, likes: res.likes } : r
            ),
          }));
        })
        .catch(() => {
          setRepliesByCommentId((prev) => ({
            ...prev,
            [parentComment.id]: (prev[parentComment.id] || []).map((r) =>
              r.id === reply.id ? { ...r, isLiked: prevIsLiked, likes: prevLikes } : r
            ),
          }));
        })
        .finally(() => {
          replyLikeInFlightRef.current.delete(lockKey);
        });
    } else {
      replyLikeInFlightRef.current.delete(lockKey);
    }
  };

  const handleDeleteReply = (parentComment: ReelComment, reply: ReelCommentReply) => {
    if (isGuest) {
      showGuestCommentNotice(t.reelViewer.guestCommentDeleteAlert);
      return;
    }
    if (!canDeleteAuthorItem(reply.uid, reply.user)) return;
    const lockKey = `${currentReel.id}:${parentComment.id}:${reply.id}`;
    if (replyDeleteInFlightRef.current.has(lockKey)) return;
    replyDeleteInFlightRef.current.add(lockKey);

    playClickSound();
    setActiveCommentMenuKey(null);

    const previousReplies = repliesByCommentId[parentComment.id] || [];
    const previousRepliesCount = parentComment.repliesCount || 0;
    const remainingReplies = previousReplies.filter((r) => r.id !== reply.id);
    const nextRepliesCount = Math.max(
      0,
      Math.min(Math.max(0, previousRepliesCount - 1), remainingReplies.length)
    );

    setRepliesByCommentId((prev) => ({
      ...prev,
      [parentComment.id]: remainingReplies,
    }));
    setPaginatedComments((prev) =>
      prev.map((c) =>
        c.id === parentComment.id ? { ...c, repliesCount: nextRepliesCount } : c
      )
    );
    onCommentRepliesCountChange?.(currentReel.id, parentComment.id, nextRepliesCount);
    setModerationNotice(t.reelViewer.commentDeletedNotice);
    setTimeout(() => setModerationNotice(null), 2200);

    deleteCommentReplyFromFirebase(
      currentReel.id,
      parentComment.id,
      reply.id,
      nextRepliesCount
    )
      .then((res) => {
        if (res && typeof res.repliesCount === 'number') {
          setPaginatedComments((prev) =>
            prev.map((c) =>
              c.id === parentComment.id ? { ...c, repliesCount: res.repliesCount } : c
            )
          );
          onCommentRepliesCountChange?.(currentReel.id, parentComment.id, res.repliesCount);
        }
      })
      .catch(() => {
        setRepliesByCommentId((prev) => ({
          ...prev,
          [parentComment.id]: previousReplies,
        }));
        setPaginatedComments((prev) =>
          prev.map((c) =>
            c.id === parentComment.id ? { ...c, repliesCount: previousRepliesCount } : c
          )
        );
        onCommentRepliesCountChange?.(currentReel.id, parentComment.id, previousRepliesCount);
        setModerationNotice('रिप्लाई मिटाया नहीं जा सका');
        setTimeout(() => setModerationNotice(null), 2500);
      })
      .finally(() => {
        replyDeleteInFlightRef.current.delete(lockKey);
      });
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const startLongPress = (menuKey: string, allowedToDelete: boolean) => {
    cancelLongPress();
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      if (isGuest) {
        showGuestCommentNotice(t.reelViewer.guestCommentDeleteAlert);
        return;
      }
      if (allowedToDelete) {
        playClickSound();
        setActiveCommentMenuKey((prev) => (prev === menuKey ? null : menuKey));
      }
    }, 500);
  };

  // Merge paginated Firestore batches with live currentReel.commentsList and sort newest-first with likes boost
  const visibleComments = (() => {
    const mergedMap = new Map<string, ReelComment>();
    paginatedComments.forEach((c) => mergedMap.set(c.id, c));
    (currentReel.commentsList || []).forEach((c) => {
      const existing = mergedMap.get(c.id);
      mergedMap.set(c.id, existing ? { ...existing, ...c } : c);
    });

    const LIKE_BOOST_MS = 15 * 60 * 1000; // Each like adds 15 min boost (capped at 500 likes)
    const list = Array.from(mergedMap.values()).filter(
      (c) =>
        !shouldHideCommentForSafety({
          commentAuthor: c.user,
          currentUsername,
          blockedAllSet: allBlockedSet,
          restrictedByMeSet,
        })
    );

    return list
      .map((c, idx) => ({
        c,
        score:
          (typeof c.createdAt === 'number' && c.createdAt > 0
            ? c.createdAt
            : Math.max(0, 1000000 - idx * 1000)) +
          Math.min(Math.max(0, c.likes || 0), 500) * LIKE_BOOST_MS,
      }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.c);
  })();

  return (
    <div
      className="fixed inset-0 z-50 bg-black flex items-center justify-center select-none"
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Container constrained to mobile reel dimension */}
      <div className="relative w-full max-w-[430px] h-full max-h-[920px] bg-black overflow-hidden flex flex-col justify-between shadow-2xl">
        {/* ================= 1. VIDEO LAYER ================= */}
        <div
          className="absolute inset-0 bg-zinc-950 flex items-center justify-center cursor-pointer"
          onClick={isImageMedia ? undefined : handleVideoClick}
          onDoubleClick={handleDoubleTap}
        >
          {currentReel.videoUrl ? (
            isImageMedia ? (
              <SmartImage
                src={currentReel.videoUrl}
                alt={currentReel.title}
                preset="full"
                sizes="(max-width: 480px) 100vw, 430px"
                priority
                className="w-full h-full object-cover"
              />
            ) : (
              <AdaptiveVideo
                ref={videoRef}
                src={currentReel.videoUrl}
                poster={currentReel.posterUrl || undefined}
                loop
                muted={isMuted}
                playsInline
                autoPlay
                className="w-full h-full object-cover"
              />
            )
          ) : null}

          {/* Clean gradient overlay for text readability without obscuring video */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/75 pointer-events-none" />

          {/* Paused state overlay */}
          {!isPlaying && (
            <div className="absolute z-20 w-16 h-16 rounded-full bg-black/60 backdrop-blur-sm border border-emerald-400/40 flex items-center justify-center text-[#00FF88] shadow-2xl pointer-events-none animate-fadeIn">
              <Play size={28} className="ml-1 fill-[#00FF88]" />
            </div>
          )}

          {/* Double-tap Heart Burst */}
          {showHeartBurst && (
            <div className="absolute z-30 pointer-events-none animate-ping text-[#00FF88]">
              <Heart size={90} fill="#00FF88" strokeWidth={0} />
            </div>
          )}
        </div>

        {/* ================= 2. TOP HEADER (CLEAN ORIGINAL HEADER) ================= */}
        <header className="relative z-30 flex items-center justify-between px-4 pt-5 pb-2">
          {/* Back Button */}
          <button
            onClick={onClose}
            className="p-2 -ml-1 text-white hover:text-[#00FF88] transition-colors rounded-full bg-black/30 backdrop-blur-md active:scale-95 drop-shadow-md"
            title={t.reelViewer.backTitle}
            aria-label={t.reelViewer.backTitle}
          >
            <ChevronLeft size={24} strokeWidth={2.5} />
          </button>

          {/* Right Controls: Permanent Volume Button & Spin Button */}
          <div className="flex items-center gap-2">
            {/* Permanent Volume/Speaker Toggle */}
            <button
              onClick={handleToggleMute}
              className={`p-2 rounded-full backdrop-blur-md transition-all active:scale-90 border drop-shadow-md ${
                isMuted
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                  : 'bg-black/40 border-white/15 text-white hover:text-[#00FF88]'
              }`}
              title={isMuted ? t.reelViewer.unmuteSound : t.reelViewer.muteSound}
              aria-label={isMuted ? t.reelViewer.unmuteSound : t.reelViewer.muteSound}
            >
              {isMuted ? (
                <VolumeX size={18} strokeWidth={2.2} />
              ) : (
                <Volume2 size={18} strokeWidth={2.2} />
              )}
            </button>

            {/* 3-Hour Gift Spin Shortcut */}
            {isReelGiftAvailable && (
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  onOpenSpin();
                }}
                className="p-1 bg-transparent flex items-center justify-center transition-transform hover:scale-110 active:scale-90 cursor-pointer"
                title={t.reelViewer.spinTitle}
                aria-label={t.reelViewer.spinTitle}
              >
                <svg
                  viewBox="0 0 28 28"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-7 h-7 drop-shadow-[0_0_10px_rgba(255,215,0,0.65)]"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="reelPremiumGiftBox" x1="5" y1="11" x2="23" y2="25" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FF4D79" />
                      <stop offset="55%" stopColor="#E11D48" />
                      <stop offset="100%" stopColor="#9F1239" />
                    </linearGradient>
                    <linearGradient id="reelPremiumGiftLid" x1="3" y1="8" x2="25" y2="13" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FB7185" />
                      <stop offset="50%" stopColor="#F43F5E" />
                      <stop offset="100%" stopColor="#BE123C" />
                    </linearGradient>
                    <linearGradient id="reelPremiumGiftGold" x1="10" y1="2" x2="18" y2="25" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FEF08A" />
                      <stop offset="45%" stopColor="#FACC15" />
                      <stop offset="100%" stopColor="#CA8A04" />
                    </linearGradient>
                  </defs>
                  {/* Box base */}
                  <rect
                    x="5"
                    y="12"
                    width="18"
                    height="12.5"
                    rx="2.6"
                    fill="url(#reelPremiumGiftBox)"
                    stroke="#FDA4AF"
                    strokeWidth="0.65"
                  />
                  {/* Lid shadow */}
                  <rect x="5" y="12" width="18" height="2" fill="#4C0519" opacity="0.32" />
                  {/* Box lid */}
                  <rect
                    x="3.5"
                    y="8.2"
                    width="21"
                    height="4.4"
                    rx="1.6"
                    fill="url(#reelPremiumGiftLid)"
                    stroke="#FECDD3"
                    strokeWidth="0.7"
                  />
                  {/* Vertical golden ribbon */}
                  <rect x="12.1" y="8.2" width="3.8" height="16.3" rx="0.6" fill="url(#reelPremiumGiftGold)" />
                  {/* Horizontal golden ribbon across box */}
                  <rect x="5" y="16.8" width="18" height="2.4" fill="url(#reelPremiumGiftGold)" opacity="0.9" />
                  {/* Left bow loop */}
                  <path
                    d="M13.6 8.3C11.4 8.3 8.2 7.2 8.2 5C8.2 3.6 9.5 2.9 10.8 3.3C12.3 3.8 13.3 6.2 13.8 8.3Z"
                    fill="url(#reelPremiumGiftGold)"
                    stroke="#FEF9C3"
                    strokeWidth="0.55"
                    strokeLinejoin="round"
                  />
                  {/* Right bow loop */}
                  <path
                    d="M14.4 8.3C16.6 8.3 19.8 7.2 19.8 5C19.8 3.6 18.5 2.9 17.2 3.3C15.7 3.8 14.7 6.2 14.2 8.3Z"
                    fill="url(#reelPremiumGiftGold)"
                    stroke="#FEF9C3"
                    strokeWidth="0.55"
                    strokeLinejoin="round"
                  />
                  {/* Center bow knot */}
                  <circle cx="14" cy="8.1" r="1.6" fill="#FEF08A" stroke="#CA8A04" strokeWidth="0.6" />
                  {/* Subtle sparkle dot */}
                  <circle cx="22.8" cy="5.2" r="1" fill="#FEF08A" />
                </svg>
              </button>
            )}
          </div>
        </header>

        {/* ================= AUTO-HIDE COMMUNITY SAFETY WARNING ================= */}
        {(currentReel.isAutoHidden || (currentReel.reportsCount && currentReel.reportsCount >= 7)) && (
          <div className="relative z-30 mx-3 mt-1 p-2 rounded-xl bg-rose-950/85 border border-rose-500/60 backdrop-blur-md flex items-center gap-2 text-rose-200 shadow-lg animate-fadeIn">
            <AlertTriangle size={16} className="text-rose-400 shrink-0" />
            <div className="text-[11px] leading-snug">
              <span className="font-bold text-white">{t.reelViewer.autoHiddenLabel}</span> {t.reelViewer.autoHiddenDesc}
            </div>
          </div>
        )}

        {/* Guest Action Prompt Toast */}
        {guestAlert && (
          <div className="absolute top-16 left-3 right-3 z-50 p-2.5 rounded-xl bg-zinc-900/95 border border-amber-400/80 shadow-2xl flex items-center justify-between gap-2 backdrop-blur-md animate-fadeIn">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={15} className="text-amber-400 shrink-0" />
              <span className="text-[11px] text-amber-200 truncate">{guestAlert}</span>
            </div>
            <button
              onClick={() => {
                setGuestAlert(null);
                onOpenAuth?.();
              }}
              className="px-2.5 py-1 bg-gradient-to-r from-amber-400 to-[#00FF88] text-black font-bold text-[11px] rounded-lg flex items-center gap-1 shrink-0 active:scale-95 shadow-sm"
            >
              <LogIn size={11} />
              <span>{t.reelViewer.loginBtn}</span>
            </button>
          </div>
        )}

        {/* ================= 3. FLOATING RIGHT ACTION BAR (Clean Instagram Reels Style) ================= */}
        <div className="absolute right-3 bottom-18 z-[35] flex flex-col items-center gap-4">
          {/* 1. Like Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (checkGuestRestricted(t.reelViewer.likeAction)) return;
              playLikePop();
              onToggleLike(currentReel.id);
              if (!currentReel.isLiked) {
                setShowHeartBurst(true);
                setTimeout(() => setShowHeartBurst(false), 900);
              }
            }}
            className="flex flex-col items-center gap-1 group focus:outline-none cursor-pointer"
            title={t.reelViewer.likeBtnTitle}
            aria-label={t.reelViewer.likeBtnTitle}
          >
            <div className="transition-transform active:scale-130 group-hover:scale-110 duration-150">
              <Heart
                size={28}
                className={`transition-all drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] ${
                  currentReel.isLiked
                    ? 'fill-[#FF0050] text-[#FF0050] scale-110 drop-shadow-[0_0_12px_rgba(255,0,80,0.5)]'
                    : 'text-white stroke-[2.2]'
                }`}
              />
            </div>
            <span className="text-white text-[11px] font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] tracking-tight">
              {currentReel.likes}
            </span>
          </button>

          {/* 2. Comment Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              playClickSound();
              setShowCommentsDrawer(true);
            }}
            className="flex flex-col items-center gap-1 group focus:outline-none cursor-pointer"
            title={t.reelViewer.commentBtnTitle}
            aria-label={t.reelViewer.commentBtnTitle}
          >
            <div className="transition-transform active:scale-120 group-hover:scale-110 duration-150">
              <MessageCircle
                size={27}
                className="text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] stroke-[2.2]"
              />
            </div>
            <span className="text-white text-[11px] font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] tracking-tight">
              {currentReel.comments}
            </span>
          </button>

          {/* 3. Share Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              playClickSound();
              setShowShareModal(true);
            }}
            className="flex flex-col items-center gap-1 group focus:outline-none cursor-pointer"
            title={t.reelViewer.shareBtnTitle}
            aria-label={t.reelViewer.shareBtnTitle}
          >
            <div className="transition-transform active:scale-120 group-hover:scale-110 duration-150">
              <Share2
                size={25}
                className="text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] stroke-[2.2]"
              />
            </div>
            <span className="text-white text-[11px] font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] tracking-tight">
              {currentReel.shares}
            </span>
          </button>

          {/* 4. Bookmark / Save Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isGuest) {
                setGuestAlert(t.reelViewer.guestSaveAlert);
                setTimeout(() => setGuestAlert(null), 3500);
                return;
              }
              playClickSound();
              onToggleSave(currentReel.id);
            }}
            className="flex flex-col items-center gap-1 group focus:outline-none cursor-pointer"
            title={t.reelViewer.saveBtnTitle}
            aria-label={t.reelViewer.saveBtnTitle}
          >
            <div className="transition-transform active:scale-120 group-hover:scale-110 duration-150">
              <Bookmark
                size={25}
                className={`transition-all drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] ${
                  currentReel.isSaved
                    ? 'fill-white text-white scale-105'
                    : 'text-white stroke-[2.2]'
                }`}
              />
            </div>
          </button>

          {/* 5. More Options (•••) */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              playClickSound();
              setShowMoreMenu(true);
            }}
            className="text-white hover:text-zinc-200 transition-transform active:scale-120 duration-150 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] cursor-pointer"
            title={t.reelViewer.moreBtnTitle}
            aria-label={t.reelViewer.moreBtnTitle}
          >
            <MoreHorizontal size={24} strokeWidth={2.4} />
          </button>

          {/* 6. Rotating Audio Vinyl Disc (Instagram Signature Feature) */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              playClickSound();
            }}
            className="mt-1 w-8 h-8 rounded-full border-2 border-zinc-700 bg-black flex items-center justify-center shadow-lg cursor-pointer overflow-hidden group hover:scale-105 transition-transform"
            title={currentReel.soundTitle || t.reelViewer.originalAudio}
          >
            <div className="w-full h-full rounded-full animate-spin [animation-duration:5s] flex items-center justify-center bg-gradient-to-tr from-zinc-900 to-zinc-800">
              <SmartImage
                src={currentReel.userAvatar}
                alt="Audio cover"
                preset="avatar"
                sizes="32px"
                className="w-4 h-4 rounded-full object-cover"
              />
            </div>
          </div>

          {/* 7. Small Diamond Gift Button below Rotating Audio Vinyl Disc */}
          <button
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (checkGuestRestricted('डायमंड भेजने')) return;
              playClickSound();
              setSelectedGiftAmount(null);
              setDiamondGiftError(null);
              setDiamondGiftSuccess(null);
              setShowDiamondGiftModal(true);
            }}
            className="flex items-center justify-center w-8 h-8 rounded-full bg-black/35 border border-sky-400/40 hover:border-sky-300/80 transition-transform active:scale-115 hover:scale-110 duration-150 focus:outline-none cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
            title="डायमंड भेजें"
            aria-label="डायमंड भेजें"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-[18px] h-[18px] drop-shadow-[0_0_6px_rgba(56,189,248,0.8)] pointer-events-none"
              aria-hidden="true"
            >
              <polygon
                points="6.5,4 17.5,4 22,9.5 12,21 2,9.5"
                fill="#38BDF8"
                stroke="#BAE6FD"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <polygon points="6.5,4 17.5,4 15,9.5 9,9.5" fill="#E0F2FE" opacity="0.9" />
              <polygon points="9,9.5 15,9.5 12,21" fill="#0EA5E9" />
              <polygon points="15,9.5 22,9.5 12,21" fill="#0369A1" opacity="0.9" />
            </svg>
          </button>
        </div>

        {/* ================= 4. BOTTOM-LEFT OVERLAY (CREATOR INFO, CAPTION, AUDIO) ================= */}
        <div className="relative z-30 px-4 pb-5 pr-16 pointer-events-none">
          {/* Creator Profile Row */}
          <div className="flex items-center gap-2.5 mb-2 pointer-events-auto">
            <div className="relative w-9 h-9 rounded-full ring-2 ring-[#00FF88] overflow-hidden shrink-0">
              <SmartImage
                src={currentReel.userAvatar}
                alt={currentReel.user}
                preset="avatar"
                sizes="40px"
                className="w-full h-full object-cover"
              />
            </div>

            <span className="text-white font-bold text-sm drop-shadow-md truncate max-w-[150px]">
              @{currentReel.user}
            </span>

            {/* Follow / Following / Follow Request Button */}
            {!isOwnReel && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (checkGuestRestricted(t.reelViewer.followAction)) return;
                  onToggleFollow(currentReel.user);
                }}
                className={`ml-1 px-3 py-1 text-xs font-semibold rounded-full border transition-all active:scale-95 shadow-sm ${
                  isFollowingAuthor || hasSentRequestToAuthor
                    ? 'bg-zinc-800/80 border-zinc-700 text-zinc-200'
                    : 'bg-[#00FF88] border-[#00FF88] text-black font-bold hover:bg-[#00e57a]'
                }`}
              >
                {isFollowingAuthor
                  ? t.reelViewer.followingBtn
                  : hasSentRequestToAuthor
                  ? 'रिक्वेस्ट भेजी गई'
                  : isAuthorPrivate
                  ? 'रिक्वेस्ट भेजें'
                  : t.reelViewer.followBtn}
              </button>
            )}
          </div>

          {/* Caption & Hashtags clearly visible */}
          <div className="mb-2">
            <p className="text-white text-xs leading-relaxed drop-shadow-md font-normal break-words line-clamp-3">
              {currentReel.title}
            </p>
          </div>

          {/* Audio Track directly visible with Music note */}
          <div className="flex items-center gap-1.5 text-zinc-300 text-[11px] drop-shadow-md">
            <Music size={12} className="shrink-0 text-[#00FF88] animate-pulse" />
            <span className="truncate max-w-[220px] font-medium">{currentReel.soundTitle}</span>
          </div>
        </div>

        {/* ================= 5. SLIDE-UP COMMENTS DRAWER ================= */}
        {showCommentsDrawer && (
          <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-md flex flex-col justify-end animate-slideUp">
            <div className="h-[74%] bg-[#14181B] border-t border-zinc-800 rounded-t-2xl flex flex-col p-4 shadow-2xl">
              {/* Drawer Header */}
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white">
                    {t.reelViewer.commentsHeader(
                      /^\d+$/.test(currentReel.comments || '')
                        ? Math.max(visibleComments.length, Number(currentReel.comments))
                        : visibleComments.length
                    )}
                  </span>
                  <span className="text-[10px] text-zinc-400 bg-zinc-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <ShieldCheck size={11} className="text-[#00FF88]" />
                    <span>{t.reelViewer.safeModeration}</span>
                  </span>
                </div>
                <button
                  onClick={() => {
                    stopVoiceTyping();
                    setReplyingTo(null);
                    setActiveCommentMenuKey(null);
                    setShowCommentsDrawer(false);
                  }}
                  className="text-zinc-400 hover:text-white p-1 rounded-full"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Moderation notice */}
              {moderationNotice && (
                <div className="my-2 py-1 px-3 rounded-lg bg-zinc-900 border border-[#00FF88]/40 text-[#00FF88] text-xs flex items-center gap-2 animate-fadeIn">
                  <ShieldCheck size={13} className="shrink-0" />
                  <span>{moderationNotice}</span>
                </div>
              )}

              {/* Comments List (20-per-page infinite scroll) */}
              <div
                ref={commentsListRef}
                onScroll={handleCommentsScroll}
                className="flex-1 overflow-y-auto py-3 space-y-3.5"
              >
                {isLoadingComments && visibleComments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-2 text-zinc-400">
                    <Loader2 size={20} className="animate-spin text-[#00FF88]" />
                    <span className="text-xs">{t.reelViewer.loadingComments}</span>
                  </div>
                ) : visibleComments.length > 0 ? (
                  <>
                    {visibleComments.map((c) => {
                      const canDeleteThisComment = canDeleteAuthorItem(c.uid, c.user);
                      const canReportThisComment = canReportAuthorItem(c.uid, c.user);
                      const showCommentMenuBtn = canDeleteThisComment || canReportThisComment;
                      const commentMenuKey = `comment:${c.id}`;
                      const isCommentMenuOpen = activeCommentMenuKey === commentMenuKey;
                      const loadedReplies = repliesByCommentId[c.id];
                      const replyCount = Math.max(
                        c.repliesCount || 0,
                        loadedReplies ? loadedReplies.length : 0
                      );
                      const isRepliesExpanded = Boolean(expandedReplies[c.id]);
                      const isRepliesLoading = Boolean(loadingReplies[c.id]);

                      return (
                        <div key={c.id} className="space-y-2">
                          <div
                            onTouchStart={() => startLongPress(commentMenuKey, showCommentMenuBtn)}
                            onTouchMove={cancelLongPress}
                            onTouchEnd={cancelLongPress}
                            onMouseDown={() => startLongPress(commentMenuKey, showCommentMenuBtn)}
                            onMouseUp={cancelLongPress}
                            onMouseLeave={cancelLongPress}
                            className="flex items-start gap-2.5 text-xs group rounded-xl p-1 -mx-1 transition-colors hover:bg-zinc-900/50"
                          >
                            <SmartImage
                              src={
                                c.avatar ||
                                `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(c.user)}`
                              }
                              alt={c.user}
                              preset="avatar"
                              sizes="32px"
                              className="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5 ring-1 ring-zinc-700"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-white truncate">@{c.user}</span>
                                <span className="text-[10px] text-zinc-500 shrink-0">{c.timeAgo}</span>
                              </div>
                              <p className="text-zinc-200 mt-0.5 leading-snug break-words">{c.text}</p>

                              {/* Action row under comment: Reply + View/Hide Replies + Delete chip (when menu open) */}
                              <div className="flex items-center flex-wrap gap-3 mt-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartReply(c);
                                  }}
                                  className="text-[11px] font-semibold text-zinc-400 hover:text-[#00FF88] transition-colors"
                                >
                                  {t.reelViewer.replyBtn}
                                </button>

                                {replyCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleToggleViewReplies(c);
                                    }}
                                    className="text-[11px] font-semibold text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                                  >
                                    <CornerDownRight size={11} className="text-zinc-500" />
                                    <span>
                                      {isRepliesExpanded
                                        ? t.reelViewer.hideRepliesBtn
                                        : t.reelViewer.viewRepliesBtn(replyCount)}
                                    </span>
                                  </button>
                                )}

                                {canDeleteThisComment && isCommentMenuOpen && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteTopComment(c);
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-400 hover:bg-rose-500/25 text-[11px] font-semibold flex items-center gap-1 animate-fadeIn"
                                  >
                                    <Trash2 size={11} />
                                    <span>{t.reelViewer.deleteCommentBtn}</span>
                                  </button>
                                )}

                                {canReportThisComment && isCommentMenuOpen && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenCommentReport({
                                        type: 'comment',
                                        commentId: c.id,
                                        targetUid: c.uid,
                                        targetUsername: c.user,
                                        text: c.text,
                                      });
                                    }}
                                    className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 text-[11px] font-semibold flex items-center gap-1 animate-fadeIn"
                                  >
                                    <Flag size={11} />
                                    <span>{t.reelViewer.reportCommentBtn}</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Right side: Heart like button + Three-dots delete menu */}
                            <div className="flex items-start gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleCommentLike(c);
                                }}
                                className="flex flex-col items-center text-zinc-400 hover:text-white px-1 py-0.5 active:scale-110 transition-transform"
                                aria-label={t.reelViewer.likeBtnTitle}
                              >
                                <Heart
                                  size={14}
                                  className={`transition-colors ${
                                    c.isLiked
                                      ? 'fill-[#FF0050] text-[#FF0050]'
                                      : 'text-zinc-400 hover:text-rose-400'
                                  }`}
                                />
                                <span className={`text-[10px] mt-0.5 ${c.isLiked ? 'text-[#FF0050] font-semibold' : 'text-zinc-500'}`}>
                                  {c.likes || 0}
                                </span>
                              </button>

                              {showCommentMenuBtn && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    playClickSound();
                                    setActiveCommentMenuKey((prev) =>
                                      prev === commentMenuKey ? null : commentMenuKey
                                    );
                                  }}
                                  className="p-1 text-zinc-500 hover:text-white rounded-full transition-colors"
                                  aria-label={t.reelViewer.moreBtnTitle}
                                >
                                  <MoreVertical size={13} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Indented Nested Replies */}
                          {isRepliesExpanded && (
                            <div className="ml-8 pl-3 border-l border-zinc-800 space-y-2.5 animate-fadeIn">
                              {isRepliesLoading ? (
                                <div className="flex items-center gap-2 py-1 text-[11px] text-zinc-500">
                                  <Loader2 size={12} className="animate-spin text-[#00FF88]" />
                                  <span>{t.reelViewer.loadingComments}</span>
                                </div>
                              ) : (
                                (loadedReplies || [])
                                  .filter((r) => !allBlockedSet.has(r.user))
                                  .map((r) => {
                                    const canDeleteThisReply = canDeleteAuthorItem(r.uid, r.user);
                                    const canReportThisReply = canReportAuthorItem(r.uid, r.user);
                                    const showReplyMenuBtn = canDeleteThisReply || canReportThisReply;
                                    const replyMenuKey = `reply:${r.id}`;
                                    const isReplyMenuOpen = activeCommentMenuKey === replyMenuKey;

                                    return (
                                      <div
                                        key={r.id}
                                        onTouchStart={() => startLongPress(replyMenuKey, showReplyMenuBtn)}
                                        onTouchMove={cancelLongPress}
                                        onTouchEnd={cancelLongPress}
                                        onMouseDown={() => startLongPress(replyMenuKey, showReplyMenuBtn)}
                                        onMouseUp={cancelLongPress}
                                        onMouseLeave={cancelLongPress}
                                        className="flex items-start gap-2 text-xs rounded-lg p-1 -mx-1 hover:bg-zinc-900/40"
                                      >
                                        <SmartImage
                                          src={
                                            r.avatar ||
                                            `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(r.user)}`
                                          }
                                          alt={r.user}
                                          preset="avatar"
                                          sizes="28px"
                                          className="w-6 h-6 rounded-full object-cover shrink-0 mt-0.5 ring-1 ring-zinc-700"
                                        />
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-1.5">
                                            <span className="font-bold text-white truncate text-[11px]">
                                              @{r.user}
                                            </span>
                                            <span className="text-[10px] text-zinc-500 shrink-0">
                                              {r.timeAgo}
                                            </span>
                                          </div>
                                          <p className="text-zinc-300 mt-0.5 leading-snug break-words text-[11px]">
                                            {r.replyToUsername && (
                                              <span className="text-[#00FF88] font-medium mr-1">
                                                @{r.replyToUsername}
                                              </span>
                                            )}
                                            {r.text}
                                          </p>
                                          <div className="flex items-center gap-3 mt-1">
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleStartReply(c, r.user);
                                              }}
                                              className="text-[10px] font-semibold text-zinc-400 hover:text-[#00FF88]"
                                            >
                                              {t.reelViewer.replyBtn}
                                            </button>

                                            {canDeleteThisReply && isReplyMenuOpen && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleDeleteReply(c, r);
                                                }}
                                                className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-400 hover:bg-rose-500/25 text-[10px] font-semibold flex items-center gap-1 animate-fadeIn"
                                              >
                                                <Trash2 size={10} />
                                                <span>{t.reelViewer.deleteCommentBtn}</span>
                                              </button>
                                            )}

                                            {canReportThisReply && isReplyMenuOpen && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleOpenCommentReport({
                                                    type: 'reply',
                                                    commentId: c.id,
                                                    replyId: r.id,
                                                    targetUid: r.uid,
                                                    targetUsername: r.user,
                                                    text: r.text,
                                                  });
                                                }}
                                                className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 text-[10px] font-semibold flex items-center gap-1 animate-fadeIn"
                                              >
                                                <Flag size={10} />
                                                <span>{t.reelViewer.reportCommentBtn}</span>
                                              </button>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex items-start gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleToggleReplyLike(c, r);
                                            }}
                                            className="flex flex-col items-center text-zinc-400 hover:text-white px-0.5 py-0.5 active:scale-110 transition-transform"
                                            aria-label={t.reelViewer.likeBtnTitle}
                                          >
                                            <Heart
                                              size={12}
                                              className={`transition-colors ${
                                                r.isLiked
                                                  ? 'fill-[#FF0050] text-[#FF0050]'
                                                  : 'text-zinc-400 hover:text-rose-400'
                                              }`}
                                            />
                                            <span className={`text-[9px] mt-0.5 ${r.isLiked ? 'text-[#FF0050] font-semibold' : 'text-zinc-500'}`}>
                                              {r.likes || 0}
                                            </span>
                                          </button>

                                          {showReplyMenuBtn && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                playClickSound();
                                                setActiveCommentMenuKey((prev) =>
                                                  prev === replyMenuKey ? null : replyMenuKey
                                                );
                                              }}
                                              className="p-0.5 text-zinc-500 hover:text-white rounded-full"
                                              aria-label={t.reelViewer.moreBtnTitle}
                                            >
                                              <MoreVertical size={12} />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {isLoadingMoreComments && (
                      <div className="flex items-center justify-center py-3">
                        <Loader2 size={18} className="animate-spin text-[#00FF88]" />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-8">
                    <p className="text-xs text-zinc-500">
                      {t.reelViewer.noCommentsYet}
                    </p>
                  </div>
                )}
              </div>

              {isGuest ? (
                <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-3">
                  <p className="text-xs font-medium text-amber-200">{t.reelViewer.guestCommentPrompt}</p>
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      onOpenAuth?.();
                    }}
                    className="px-3.5 py-2 rounded-full bg-[#00FF88] text-black font-bold text-xs flex items-center gap-1.5 shrink-0 hover:bg-[#00e57a] active:scale-95 transition-all"
                  >
                    <LogIn size={13} />
                    <span>{t.reelViewer.loginBtn}</span>
                  </button>
                </div>
              ) : isReelAuthorBlocked ? (
                <div className="pt-3 border-t border-zinc-800 text-center">
                  <p className="text-xs font-semibold text-rose-300">
                    {t.reelViewer.blockedCommentNotice}
                  </p>
                </div>
              ) : isAuthorPrivateRestricted ? (
                <div className="pt-3 border-t border-zinc-800 flex items-center justify-center gap-2 text-center">
                  <Lock size={14} className="text-zinc-400 shrink-0" />
                  <p className="text-xs font-semibold text-white">
                    यह अकाउंट प्राइवेट है — सिर्फ़ फ़ॉलोअर्स कमेंट कर सकते हैं
                  </p>
                </div>
              ) : (
                <>
                  {/* Quick Voice Suggestions */}
                  <div className="py-2 border-t border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <span className="text-[10px] text-zinc-500 shrink-0 flex items-center gap-1">
                      <Sparkles size={11} className="text-[#00FF88]" />
                      <span>{t.reelViewer.quickLabel}</span>
                    </span>
                    {VOICE_SUGGESTIONS.map((suggestion, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setCommentInput(suggestion);
                          playClickSound();
                        }}
                        className="px-2.5 py-1 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-[10px] whitespace-nowrap transition-colors"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>

                  {/* Voice-to-Text Active Status Bar */}
                  {isVoiceTyping && (
                    <div className="mb-2 p-2 rounded-xl bg-zinc-900 border border-[#00FF88]/60 flex items-center justify-between gap-2 animate-fadeIn">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00FF88] opacity-75" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#00FF88]" />
                        </span>
                        <div className="flex items-center gap-0.5 h-3">
                          {[5, 12, 8, 16, 7].map((h, i) => (
                            <span
                              key={i}
                              className="w-0.5 bg-[#00FF88] rounded-full animate-pulse"
                              style={{ height: `${h}px`, animationDelay: `${i * 100}ms` }}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] text-[#00FF88] font-medium truncate">
                          {interimText ? `"${interimText}"` : t.reelViewer.listeningSpeakNow}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleVoiceTyping(voiceLanguage === 'hi-IN' ? 'en-IN' : 'hi-IN')}
                          className="px-2 py-0.5 rounded bg-zinc-800 text-[10px] font-semibold text-zinc-300 hover:text-white border border-zinc-700 flex items-center gap-1"
                        >
                          <Languages size={10} />
                          <span>{voiceLanguage === 'hi-IN' ? 'हिंदी' : 'EN'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={stopVoiceTyping}
                          className="px-2 py-0.5 rounded bg-zinc-800 text-[10px] font-semibold text-[#00FF88] border border-zinc-700"
                        >
                          {t.reelViewer.doneBtn}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Replying-To Banner */}
                  {replyingTo && (
                    <div className="mb-2 px-3 py-1.5 rounded-xl bg-zinc-900 border border-[#00FF88]/40 flex items-center justify-between gap-2 animate-fadeIn">
                      <span className="text-xs font-medium text-[#00FF88] truncate">
                        {t.reelViewer.replyingToBanner(replyingTo.replyToUsername)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playClickSound();
                          setReplyingTo(null);
                        }}
                        className="text-zinc-400 hover:text-white p-0.5 rounded-full shrink-0"
                        aria-label={t.common.cancel}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Drawer Comment Form */}
                  <form onSubmit={handleSendComment} className="pt-2 border-t border-zinc-800 flex items-center gap-2">
                    <input
                      ref={commentInputRef}
                      type="text"
                      value={commentInput + (isVoiceTyping && interimText ? ` ${interimText}` : '')}
                      onChange={(e) => setCommentInput(e.target.value)}
                      placeholder={
                        replyingTo
                          ? t.reelViewer.replyPlaceholder(replyingTo.replyToUsername)
                          : t.reelViewer.commentPlaceholder
                      }
                      className={`flex-1 h-9 px-3 bg-zinc-800/90 border rounded-full text-xs text-white placeholder-zinc-500 focus:outline-none transition-all ${
                        isVoiceTyping
                          ? 'border-[#00FF88] ring-1 ring-[#00FF88]'
                          : 'border-zinc-700 focus:border-[#00FF88]'
                      }`}
                    />

                    {/* Voice Typing Mic Button */}
                    <button
                      type="button"
                      onClick={() => toggleVoiceTyping()}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 shrink-0 ${
                        isVoiceTyping
                          ? 'bg-[#00FF88] text-black shadow-md shadow-[#00FF88]/40 animate-pulse'
                          : 'bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 hover:text-[#00FF88]'
                      }`}
                    >
                      {isVoiceTyping ? <MicOff size={16} /> : <Mic size={16} />}
                    </button>

                    <button
                      type="submit"
                      disabled={!commentInput.trim() && !interimText.trim()}
                      className="px-4 h-9 rounded-full bg-[#00FF88] text-black font-bold text-xs disabled:opacity-40 hover:bg-[#00e57a] transition-colors"
                    >
                      {t.reelViewer.postBtn}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= 6. MORE OPTIONS SHEET ================= */}
        {showMoreMenu && (
          <div className="absolute inset-0 z-40 bg-black/75 backdrop-blur-sm flex flex-col justify-end animate-fadeIn">
            <div className="bg-[#181C20] border-t border-zinc-800 rounded-t-2xl p-4 space-y-2">
              <div className="w-10 h-1 bg-zinc-600 rounded-full mx-auto mb-3" />

              {/* Owner-Only Options: Edit Caption & Delete Reel */}
              {isOwnReel && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowMoreMenu(false);
                      setCaptionDraft(currentReel.title || '');
                      setCaptionEditError(null);
                      setShowEditCaptionModal(true);
                    }}
                    className="w-full py-2.5 px-3 text-left text-sm text-white hover:bg-zinc-800 rounded-xl flex items-center gap-3 font-medium"
                  >
                    <Pencil size={18} className="text-[#00FF88]" />
                    <span>{t.reelViewer.moreMenu.editCaption}</span>
                  </button>

                  {onArchiveReel && (
                    <button
                      type="button"
                      onClick={async () => {
                        playClickSound();
                        setShowMoreMenu(false);
                        await onArchiveReel(currentReel.id);
                      }}
                      className="w-full py-2.5 px-3 text-left text-sm text-[#00E5FF] hover:bg-cyan-500/10 rounded-xl flex items-center gap-3 font-medium"
                    >
                      <Archive size={18} className="text-[#00E5FF]" />
                      <span>{t.reelViewer.moreMenu.editCaption === 'कैप्शन एडिट करें' ? 'आर्काइव करें' : 'Archive'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowMoreMenu(false);
                      setDeleteError(null);
                      setShowDeleteConfirm(true);
                    }}
                    className="w-full py-2.5 px-3 text-left text-sm text-rose-400 hover:bg-rose-500/10 rounded-xl flex items-center gap-3 font-medium"
                  >
                    <Trash2 size={18} className="text-rose-400" />
                    <span>{t.reelViewer.moreMenu.deleteReel}</span>
                  </button>
                </>
              )}

              {/* Dislike Reel */}
              <button
                onClick={() => {
                  setShowMoreMenu(false);
                  if (isGuest) {
                    setGuestAlert(t.reelViewer.guestMoreActionAlert);
                    setTimeout(() => setGuestAlert(null), 3500);
                    return;
                  }
                  playClickSound();
                  onDislikeReel?.(currentReel.id);
                }}
                className="w-full py-2.5 px-3 text-left text-sm text-zinc-200 hover:bg-zinc-800 rounded-xl flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <ThumbsDown size={18} className={currentReel.isDisliked ? 'text-amber-400 fill-amber-400' : ''} />
                  <span>
                    {currentReel.isDisliked
                      ? t.reelViewer.moreMenu.undislikeReel
                      : t.reelViewer.moreMenu.dislikeReel}
                  </span>
                </div>
                {currentReel.isDisliked && (
                  <span className="text-[10px] text-amber-400 bg-amber-400/15 px-2 py-0.5 rounded-full font-bold">
                    {t.reelViewer.moreMenu.dislikedBadge}
                  </span>
                )}
              </button>

              {/* Block Creator */}
              {!isOwnReel && (
                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    if (isGuest) {
                      setGuestAlert(t.reelViewer.guestMoreActionAlert);
                      setTimeout(() => setGuestAlert(null), 3500);
                      return;
                    }
                    playClickSound();
                    setShowBlockConfirm(true);
                  }}
                  className="w-full py-2.5 px-3 text-left text-sm text-rose-400 hover:bg-rose-500/10 rounded-xl flex items-center gap-3"
                >
                  <Ban size={18} className="text-rose-400" />
                  <span>{t.reelViewer.moreMenu.blockCreator}</span>
                </button>
              )}

              {/* Mute / Unmute Creator */}
              {!isOwnReel && currentReel?.user && (
                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    if (isGuest) {
                      setGuestAlert(t.reelViewer.guestMoreActionAlert);
                      setTimeout(() => setGuestAlert(null), 3500);
                      return;
                    }
                    playClickSound();
                    const isMutedCreator = mutedByMeSet.has(currentReel.user);
                    if (isMutedCreator) {
                      void onUnmuteUser?.(currentReel.user);
                    } else {
                      void onMuteUser?.({
                        username: currentReel.user,
                        uid: currentReel.uid,
                        avatarUrl: currentReel.userAvatar,
                      });
                    }
                  }}
                  className="w-full py-2.5 px-3 text-left text-sm text-zinc-200 hover:bg-zinc-800 rounded-xl flex items-center gap-3"
                >
                  <VolumeX size={18} className={mutedByMeSet.has(currentReel.user) ? 'text-[#00FF88]' : 'text-zinc-400'} />
                  <span>{mutedByMeSet.has(currentReel.user) ? 'अनम्यूट करें' : 'क्रिएटर को म्यूट करें'}</span>
                </button>
              )}

              {/* Restrict / Unrestrict Creator */}
              {!isOwnReel && currentReel?.user && (
                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    if (isGuest) {
                      setGuestAlert(t.reelViewer.guestMoreActionAlert);
                      setTimeout(() => setGuestAlert(null), 3500);
                      return;
                    }
                    playClickSound();
                    const isRestrictedCreator = restrictedByMeSet.has(currentReel.user);
                    if (isRestrictedCreator) {
                      void onUnrestrictUser?.(currentReel.user);
                    } else {
                      void onRestrictUser?.({
                        username: currentReel.user,
                        uid: currentReel.uid,
                        avatarUrl: currentReel.userAvatar,
                      });
                    }
                  }}
                  className="w-full py-2.5 px-3 text-left text-sm text-amber-300 hover:bg-amber-500/10 rounded-xl flex items-center gap-3"
                >
                  <ShieldCheck size={18} className={restrictedByMeSet.has(currentReel.user) ? 'text-[#00FF88]' : 'text-amber-400'} />
                  <span>{restrictedByMeSet.has(currentReel.user) ? 'प्रतिबंध हटाएँ' : 'क्रिएटर को सीमित करें'}</span>
                </button>
              )}

              {/* Report Reel */}
              <button
                onClick={() => {
                  playClickSound();
                  setShowMoreMenu(false);
                  setShowReportModal(true);
                  setReportSubmitted(false);
                }}
                className="w-full py-2.5 px-3 text-left text-sm text-rose-400 hover:bg-rose-500/10 rounded-xl flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle size={18} className="text-rose-400" />
                  <span>{t.reelViewer.moreMenu.reportReel}</span>
                </div>
                {(currentReel.reportsCount || 0) > 0 && (
                  <span className="text-[10px] text-rose-400 bg-rose-500/15 px-2 py-0.5 rounded-full font-bold">
                    {t.reelViewer.moreMenu.reportsBadge(currentReel.reportsCount || 0)}
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  navigator.clipboard.writeText(window.location.href);
                  setShowMoreMenu(false);
                }}
                className="w-full py-2.5 px-3 text-left text-sm text-zinc-200 hover:bg-zinc-800 rounded-xl flex items-center gap-3"
              >
                <Copy size={18} />
                <span>{t.reelViewer.moreMenu.copyLink}</span>
              </button>
              <button
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowShareModal(true);
                }}
                className="w-full py-2.5 px-3 text-left text-sm text-zinc-200 hover:bg-zinc-800 rounded-xl flex items-center gap-3"
              >
                <Share2 size={18} />
                <span>{t.reelViewer.moreMenu.shareTo}</span>
              </button>
              <button
                onClick={() => setShowMoreMenu(false)}
                className="w-full py-2.5 text-center text-sm font-semibold text-zinc-400 hover:text-white pt-2 border-t border-zinc-800"
              >
                {t.reelViewer.moreMenu.cancel}
              </button>
            </div>
          </div>
        )}

        {/* ================= 6.1 REPORT REEL MODAL ================= */}
        {showReportModal && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
            <div className="w-full max-w-sm bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800 mb-3">
                <div className="flex items-center gap-2">
                  <Flag size={18} className="text-rose-400" />
                  <h3 className="font-bold text-white text-sm">{t.reelViewer.reportModal.title}</h3>
                </div>
                <button
                  onClick={() => {
                    setShowReportModal(false);
                    setReportTarget({ type: 'reel' });
                  }}
                  className="text-zinc-400 hover:text-white p-1"
                >
                  <X size={18} />
                </button>
              </div>

              {reportSubmitted ? (
                <div className="py-5 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[#00FF88] flex items-center justify-center mx-auto mb-2 text-xl font-bold">
                    ✓
                  </div>
                  <p className="text-sm font-bold text-white">{t.reelViewer.reportModal.submittedTitle}</p>
                  <p className="text-xs text-zinc-400 leading-relaxed px-2">
                    {t.reelViewer.reportModal.submittedDesc}
                  </p>
                  <button
                    onClick={() => {
                      setShowReportModal(false);
                      setReportTarget({ type: 'reel' });
                    }}
                    className="mt-4 px-6 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold transition-all"
                  >
                    {t.reelViewer.reportModal.okClose}
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-zinc-400 mb-2.5">
                    {t.reelViewer.reportModal.selectReasonLabel(
                      reportTarget.type === 'reel'
                        ? currentReel.user
                        : reportTarget.targetUsername
                    )}
                  </p>

                  <div className="space-y-1.5 mb-3.5">
                    {t.reelViewer.reportModal.reasons.map((reason, idx) => (
                      <label
                        key={idx}
                        onClick={() => setSelectedReportReasonIdx(idx)}
                        className={`flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer text-xs transition-colors ${
                          selectedReportReasonIdx === idx
                            ? 'border-rose-500 bg-rose-500/10 text-white'
                            : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reportReason"
                          checked={selectedReportReasonIdx === idx}
                          onChange={() => setSelectedReportReasonIdx(idx)}
                          className="accent-rose-500"
                        />
                        <span>{reason}</span>
                      </label>
                    ))}
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400 mb-3.5 leading-relaxed">
                    <strong>{t.reelViewer.reportModal.protectionNoteTitle}</strong> {t.reelViewer.reportModal.protectionNoteBody}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                    <button
                      type="button"
                      onClick={() => {
                        setShowReportModal(false);
                        setReportTarget({ type: 'reel' });
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-white"
                    >
                      {t.reelViewer.reportModal.cancelBtn}
                    </button>
                    <button
                      type="button"
                      disabled={isSubmittingReport}
                      onClick={async () => {
                        if (isSubmittingReport) return;
                        if (reportTarget.type === 'reel') {
                          onReportReel?.(currentReel.id, selectedReportReason);
                          setReportSubmitted(true);
                          return;
                        }
                        setIsSubmittingReport(true);
                        try {
                          const res = await onReportComment?.({
                            reelId: currentReel.id,
                            commentId: reportTarget.commentId,
                            replyId: reportTarget.replyId,
                            targetUid: reportTarget.targetUid,
                            targetUsername: reportTarget.targetUsername,
                            text: reportTarget.text,
                            reason: selectedReportReason,
                          });
                          if (res?.rateLimited || res?.error) {
                            setShowReportModal(false);
                            setReportTarget({ type: 'reel' });
                            return;
                          }
                          if (res?.duplicate) {
                            setModerationNotice(t.reelViewer.commentReportDuplicateNotice);
                            setTimeout(() => setModerationNotice(null), 2400);
                            setShowReportModal(false);
                            setReportTarget({ type: 'reel' });
                            return;
                          }
                          setModerationNotice(t.reelViewer.commentReportedNotice);
                          setTimeout(() => setModerationNotice(null), 2400);
                          setReportSubmitted(true);
                        } finally {
                          setIsSubmittingReport(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg active:scale-95 disabled:opacity-60"
                    >
                      {t.reelViewer.reportModal.submitBtn}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= 6.2 BLOCK USER CONFIRMATION MODAL ================= */}
        {showBlockConfirm && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
            <div className="w-full max-w-sm bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-zinc-800">
                <Ban size={18} className="text-rose-400 shrink-0" />
                <h3 className="font-bold text-white text-sm">{t.reelViewer.blockModal.title}</h3>
              </div>

              <p className="text-xs text-zinc-200 leading-relaxed">
                {t.reelViewer.blockModal.confirmText(currentReel.user)}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  disabled={isBlockingUser}
                  onClick={() => {
                    playClickSound();
                    setShowBlockConfirm(false);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 transition-colors disabled:opacity-50"
                >
                  {t.reelViewer.blockModal.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={isBlockingUser}
                  onClick={async () => {
                    if (!onBlockUser) return;
                    playClickSound();
                    setIsBlockingUser(true);
                    try {
                      await onBlockUser({
                        username: currentReel.user,
                        avatarUrl: currentReel.userAvatar,
                      });
                      setShowBlockConfirm(false);
                    } finally {
                      setIsBlockingUser(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg active:scale-95 disabled:opacity-50"
                >
                  {isBlockingUser ? t.reelViewer.blockModal.blockingBtn : t.reelViewer.blockModal.confirmBtn}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 6.3 EDIT CAPTION MODAL (OWNER ONLY) ================= */}
        {showEditCaptionModal && isOwnReel && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
            <div className="w-full max-w-sm bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <Pencil size={17} className="text-[#00FF88] shrink-0" />
                  <h3 className="font-bold text-white text-sm">{t.reelViewer.editCaptionModal.title}</h3>
                </div>
                <button
                  type="button"
                  disabled={isSavingCaption}
                  onClick={() => setShowEditCaptionModal(false)}
                  className="text-zinc-400 hover:text-white p-1 disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              <textarea
                value={captionDraft}
                onChange={(e) => {
                  const result = enforceHashtagLimit(e.target.value);
                  setCaptionDraft(result.text);
                  if (result.exceeded) {
                    setCaptionEditError(HASHTAG_LIMIT_ERROR_MESSAGE);
                  } else if (
                    captionEditError &&
                    (result.count < MAX_HASHTAGS || captionEditError !== HASHTAG_LIMIT_ERROR_MESSAGE)
                  ) {
                    setCaptionEditError(null);
                  }
                }}
                rows={4}
                maxLength={500}
                autoFocus
                placeholder={t.reelViewer.editCaptionModal.placeholder}
                className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-700 focus:border-[#00FF88] text-xs text-white placeholder-zinc-500 focus:outline-none resize-none leading-relaxed"
              />

              <div className="flex items-center justify-between text-[11px] text-zinc-500">
                <span>{captionDraft.trim().length}/500</span>
              </div>

              {captionEditError && (
                <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-300">
                  {captionEditError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  disabled={isSavingCaption}
                  onClick={() => {
                    playClickSound();
                    setShowEditCaptionModal(false);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 transition-colors disabled:opacity-50"
                >
                  {t.reelViewer.editCaptionModal.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={isSavingCaption}
                  onClick={async () => {
                    const trimmed = captionDraft.trim();
                    if (!trimmed) {
                      setCaptionEditError(t.reelViewer.editCaptionModal.emptyError);
                      return;
                    }
                    if (countHashtags(trimmed) > MAX_HASHTAGS) {
                      setCaptionEditError(HASHTAG_LIMIT_ERROR_MESSAGE);
                      return;
                    }
                    if (!onEditReelCaption) return;
                    playClickSound();
                    setIsSavingCaption(true);
                    setCaptionEditError(null);
                    try {
                      const res = await onEditReelCaption(currentReel.id, trimmed);
                      if (res.success) {
                        setShowEditCaptionModal(false);
                      } else {
                        setCaptionEditError(res.error || t.reelViewer.editCaptionModal.saveFailedError);
                      }
                    } catch {
                      setCaptionEditError(t.reelViewer.editCaptionModal.saveFailedError);
                    } finally {
                      setIsSavingCaption(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#00FF88] hover:bg-[#00e57a] text-black shadow-lg active:scale-95 disabled:opacity-50"
                >
                  {isSavingCaption ? t.reelViewer.editCaptionModal.savingBtn : t.reelViewer.editCaptionModal.saveBtn}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 6.4 DELETE REEL CONFIRMATION MODAL (OWNER ONLY) ================= */}
        {showDeleteConfirm && isOwnReel && (
          <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
            <div className="w-full max-w-sm bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-zinc-800">
                <Trash2 size={18} className="text-rose-400 shrink-0" />
                <h3 className="font-bold text-white text-sm">{t.reelViewer.deleteReelModal.title}</h3>
              </div>

              <p className="text-xs text-zinc-200 leading-relaxed">
                {t.reelViewer.moreMenu.editCaption === 'कैप्शन एडिट करें'
                  ? 'यह रील/पोस्ट "हाल ही में हटाए गए (Recently Deleted)" में 30 दिनों के लिए चली जाएगी। आप इसे कभी भी Restore कर सकते हैं और आपकी Cloudinary फ़ाइल सुरक्षित रहेगी।'
                  : 'This reel/post will move to Recently Deleted for 30 days. You can restore it anytime and your Cloudinary file stays safe.'}
              </p>

              {deleteError && (
                <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-300">
                  {deleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  disabled={isDeletingReel}
                  onClick={() => {
                    playClickSound();
                    setShowDeleteConfirm(false);
                    setDeleteError(null);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 transition-colors disabled:opacity-50"
                >
                  {t.reelViewer.deleteReelModal.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={isDeletingReel}
                  onClick={async () => {
                    if (!onDeleteReel) return;
                    playClickSound();
                    setIsDeletingReel(true);
                    setDeleteError(null);
                    try {
                      const res = await onDeleteReel(currentReel.id);
                      if (res.success) {
                        setShowDeleteConfirm(false);
                      } else {
                        setDeleteError(res.error || t.reelViewer.deleteReelModal.deleteFailedError);
                      }
                    } catch {
                      setDeleteError(t.reelViewer.deleteReelModal.deleteFailedError);
                    } finally {
                      setIsDeletingReel(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg active:scale-95 disabled:opacity-50"
                >
                  {isDeletingReel ? t.reelViewer.deleteReelModal.deletingBtn : t.reelViewer.deleteReelModal.confirmBtn}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 6.5 TEST DIAMOND GIFT MODAL ================= */}
        {showDiamondGiftModal && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              if (!isSendingDiamonds) {
                setShowDiamondGiftModal(false);
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 animate-fadeIn"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#14181B] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3.5"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base leading-none" aria-hidden="true">💎</span>
                  <div className="min-w-0">
                    <h3 className="font-bold text-white text-sm truncate">
                      @{currentReel.user} को Diamond भेजें
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      केवल टेस्ट सिस्टम · कोई असली लेन-देन नहीं
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSendingDiamonds}
                  onClick={() => {
                    playClickSound();
                    setShowDiamondGiftModal(false);
                  }}
                  className="p-1.5 rounded-full bg-zinc-800/80 text-zinc-300 hover:text-white transition-colors disabled:opacity-50"
                  aria-label="बंद करें"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Current Sender Balance */}
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs">
                <span className="text-zinc-300 font-medium">आपका मौजूदा बैलेंस</span>
                <span className="font-bold text-sky-300">💎 {currentUserDiamonds} Diamond</span>
              </div>

              {/* 1 to 7 Diamond Options */}
              <div className="grid grid-cols-2 gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((amount) => {
                  const isSelected = selectedGiftAmount === amount;
                  const hasEnough = currentUserDiamonds >= amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      disabled={isSendingDiamonds}
                      onClick={() => {
                        playClickSound();
                        setSelectedGiftAmount(amount);
                        setDiamondGiftError(null);
                        setDiamondGiftSuccess(null);
                      }}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-sky-500/20 border-sky-400 text-white shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                          : 'bg-zinc-900/70 border-zinc-800 text-zinc-200 hover:border-zinc-700'
                      } ${!hasEnough ? 'opacity-75' : ''}`}
                    >
                      <span>💎 {amount} Diamond</span>
                      {isSelected && (
                        <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Self-reel or Insufficient Balance Warning */}
              {isOwnReel && (
                <div className="p-2.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200">
                  आप अपनी खुद की Reel को Diamond नहीं भेज सकते।
                </div>
              )}

              {!isOwnReel && selectedGiftAmount !== null && currentUserDiamonds < selectedGiftAmount && (
                <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
                  आपका बैलेंस कम है। {selectedGiftAmount} Diamond भेजने के लिए आपके पास कम से कम {selectedGiftAmount} Diamond होने चाहिए।
                </div>
              )}

              {diamondGiftError && (
                <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
                  {diamondGiftError}
                </div>
              )}

              {diamondGiftSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-xs text-emerald-200 font-medium">
                  {diamondGiftSuccess}
                </div>
              )}

              {/* Send Button — Visible only after selecting an option (1 to 7) */}
              {selectedGiftAmount !== null && (
                <button
                  type="button"
                  disabled={
                    isSendingDiamonds ||
                    isOwnReel ||
                    currentUserDiamonds < selectedGiftAmount ||
                    !onSendDiamondsToCreator
                  }
                  onClick={async () => {
                    if (
                      selectedGiftAmount === null ||
                      isOwnReel ||
                      currentUserDiamonds < selectedGiftAmount ||
                      !onSendDiamondsToCreator
                    ) {
                      return;
                    }
                    playClickSound();
                    setIsSendingDiamonds(true);
                    setDiamondGiftError(null);
                    setDiamondGiftSuccess(null);
                    try {
                      const res = await onSendDiamondsToCreator(currentReel, selectedGiftAmount);
                      if (res.success) {
                        const sent = selectedGiftAmount;
                        setDiamondGiftSuccess(
                          `@${currentReel.user} को 💎 ${sent} Diamond भेज दिए गए!`
                        );
                        setSelectedGiftAmount(null);
                      } else {
                        setDiamondGiftError(
                          res.error || 'डायमंड भेजने में समस्या आई। कृपया फिर से प्रयास करें।'
                        );
                      }
                    } catch {
                      setDiamondGiftError('डायमंड भेजने में समस्या आई। कृपया फिर से प्रयास करें।');
                    } finally {
                      setIsSendingDiamonds(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-gradient-to-r from-sky-400 to-blue-500 hover:from-sky-300 hover:to-blue-400 text-slate-950 shadow-lg active:scale-95 transition-all disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSendingDiamonds ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>भेजा जा रहा है...</span>
                    </>
                  ) : (
                    <span>
                      @{currentReel.user} को 💎 {selectedGiftAmount} Diamond भेजें
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================= 7. SHARE SHEET MODAL ================= */}
        <ShareSheetModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          reel={currentReel}
          onAddToStory={onAddToStory}
          onShareReel={onShareReel}
          onNotInterested={onNotInterested}
        />
      </div>
    </div>
  );
};
