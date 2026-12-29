import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Heart,
  Send,
  Volume2,
  VolumeX,
  Music,
  Trash2,
  CheckCircle2,
  MoreVertical,
  MessageCircle,
  Pause,
  Play,
  Flag,
  Archive,
  Eye,
  Bookmark,
  Loader2,
} from 'lucide-react';
import { StoryItem, StorySlide, StoryViewerRecord } from '../types';
import { playClickSound, playLikePop } from '../utils/audio';
import {
  getUserProfileFromFirebase,
  subscribeToStoryViewersFromFirebase,
} from '../firebase/services';
import { getCloudinaryVideoThumbnailUrl } from '../utils/cloudinary';
import { getEffectiveBadgeStatus } from '../utils/theme';
import { useLanguage } from '../i18n/LanguageContext';
import { AdaptiveVideo } from './AdaptiveVideo';
import { SmartImage } from './SmartImage';
import { preloadImageUrl, scheduleIdleTask, usePageVisible } from '../utils/performance';

interface StoryViewerModalProps {
  stories: StoryItem[];
  initialStoryIndex: number;
  isOpen: boolean;
  onClose: () => void;
  currentUserUid?: string;
  currentUsername?: string;
  currentUserAvatar?: string;
  isHighlight?: boolean;
  onMarkStorySeen?: (story: StoryItem) => void;
  onRecordSlideView?: (story: StoryItem, slideId: string) => void;
  onDeleteMySlide?: (storyId: string, slideId: string) => void;
  onArchiveMySlide?: (storyId: string, slideId: string) => void;
  onSaveSlideToHighlight?: (slide: StorySlide) => Promise<void> | void;
  onDeleteHighlight?: (highlightId: string) => Promise<void> | void;
}

interface StoryCommentItem {
  id: string;
  username: string;
  avatar: string;
  text: string;
  createdAt: number;
}

function formatStoryPostTime(
  timestamp: number | undefined,
  fallback: string | undefined,
  language: 'hi' | 'en'
): string {
  if (!timestamp || typeof timestamp !== 'number') {
    if (!fallback || fallback === 'Just now') {
      return language === 'hi' ? 'अभी' : 'Just now';
    }
    return fallback;
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return language === 'hi' ? 'अभी' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return language === 'hi' ? `${diffMin} मि` : `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return language === 'hi' ? `${diffHr} घं` : `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return language === 'hi' ? `${diffDay} दि` : `${diffDay}d`;
}

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  stories,
  initialStoryIndex,
  isOpen,
  onClose,
  currentUserUid,
  currentUsername,
  currentUserAvatar,
  isHighlight = false,
  onMarkStorySeen,
  onRecordSlideView,
  onDeleteMySlide,
  onArchiveMySlide,
  onSaveSlideToHighlight,
  onDeleteHighlight,
}) => {
  const { language } = useLanguage();
  const [currentStoryIdx, setCurrentStoryIdx] = useState(initialStoryIndex);
  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const [isHoldPaused, setIsHoldPaused] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsSheetOpen, setCommentsSheetOpen] = useState(false);
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [storyViewers, setStoryViewers] = useState<StoryViewerRecord[]>([]);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState(false);
  const [isSavingToHighlight, setIsSavingToHighlight] = useState(false);
  const [highlightSavedNotice, setHighlightSavedNotice] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [commentInput, setCommentInput] = useState('');
  const [likedSlides, setLikedSlides] = useState<Record<string, boolean>>({});
  const [commentsBySlideId, setCommentsBySlideId] = useState<Record<string, StoryCommentItem[]>>({});
  const [floatingHearts, setFloatingHearts] = useState<{ id: number; x: number }[]>([]);
  const [sentNotice, setSentNotice] = useState(false);
  const [reportNotice, setReportNotice] = useState(false);
  const [creatorBlueMap, setCreatorBlueMap] = useState<Record<string, boolean>>({});

  const SLIDE_DURATION = 5000;
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const elapsedBeforePauseRef = useRef<number>(0);
  const progressRef = useRef<number>(0);
  const activeProgressBarRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const replyInputRef = useRef<HTMLInputElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const isPageVisible = usePageVisible();

  const applyProgressBarVisual = (pct: number) => {
    progressRef.current = pct;
    if (activeProgressBarRef.current) {
      activeProgressBarRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100))})`;
    }
  };

  useEffect(() => {
    setCurrentStoryIdx(initialStoryIndex);
    setCurrentSlideIdx(0);
    applyProgressBarVisual(0);
    setMenuOpen(false);
    setCommentsSheetOpen(false);
    setViewersSheetOpen(false);
    setManualPaused(false);
    setIsHoldPaused(false);
    setSentNotice(false);
    setReportNotice(false);
    setHighlightSavedNotice(false);
    setMediaLoadError(false);
    elapsedBeforePauseRef.current = 0;
  }, [initialStoryIndex, isOpen]);

  const activeStory = stories[currentStoryIdx];
  const activeSlide = activeStory?.slides[currentSlideIdx];
  const activeSlideDurationMs =
    activeSlide?.mediaType === 'video' &&
    typeof activeSlide.duration === 'number' &&
    activeSlide.duration > 5
      ? Math.min(60, activeSlide.duration) * 1000
      : SLIDE_DURATION;

  const isPaused =
    isHoldPaused ||
    manualPaused ||
    menuOpen ||
    commentsSheetOpen ||
    viewersSheetOpen ||
    !isPageVisible;

  // Fetch creator Blue Tick status from Firebase if not already included on StoryItem
  useEffect(() => {
    if (!isOpen || !activeStory) return;
    if (typeof activeStory.isBlueTick === 'boolean') return;
    const lookupKey = activeStory.userId || activeStory.username;
    if (!lookupKey || lookupKey === 'guest_user' || creatorBlueMap[lookupKey] !== undefined) {
      return;
    }

    let cancelled = false;
    void getUserProfileFromFirebase(lookupKey)
      .then((profile) => {
        if (cancelled || !profile) return;
        const verified =
          getEffectiveBadgeStatus(profile).isBlueActive || Boolean(profile.isBlueTick);
        setCreatorBlueMap((prev) => ({ ...prev, [lookupKey]: verified }));
      })
      .catch(() => {
        if (!cancelled) {
          setCreatorBlueMap((prev) => ({ ...prev, [lookupKey]: false }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeStory?.id, activeStory?.userId, activeStory?.username, activeStory?.isBlueTick]);

  // Clamp slide index if slides list shrinks (e.g., after deleting a slide)
  useEffect(() => {
    if (!isOpen || !activeStory) return;
    if (activeStory.slides.length === 0) {
      onClose();
      return;
    }
    if (currentSlideIdx >= activeStory.slides.length) {
      setCurrentSlideIdx(Math.max(0, activeStory.slides.length - 1));
    }
  }, [isOpen, activeStory?.slides.length, currentSlideIdx]);

  // Reset media error indicator when slide changes
  useEffect(() => {
    setMediaLoadError(false);
  }, [activeSlide?.id, activeSlide?.mediaUrl]);

  // Mark active story as seen & record real per-slide view when viewed
  useEffect(() => {
    if (!isOpen || !activeStory || !activeSlide || activeStory.slides.length === 0 || isHighlight) {
      return;
    }
    if (onMarkStorySeen) {
      onMarkStorySeen(activeStory);
    }
    if (onRecordSlideView) {
      onRecordSlideView(activeStory, activeSlide.id);
    }
  }, [isOpen, activeStory?.id, activeSlide?.id, activeStory?.slides.length, isHighlight]);

  // Subscribe to real-time Seen List (Viewers) strictly for story owner on active 24h stories
  const isOwnActiveStory = Boolean(
    !isHighlight &&
      currentUserUid &&
      currentUserUid !== 'guest_user' &&
      activeStory &&
      activeStory.userId === currentUserUid &&
      activeStory.isMyStory
  );

  useEffect(() => {
    if (!isOpen || !isOwnActiveStory || !activeStory?.id) {
      setStoryViewers([]);
      setLoadingViewers(false);
      return;
    }
    setLoadingViewers(true);
    const unsubscribe = subscribeToStoryViewersFromFirebase(activeStory.id, (viewers) => {
      setStoryViewers(viewers);
      setLoadingViewers(false);
    });
    return () => unsubscribe();
  }, [isOpen, isOwnActiveStory, activeStory?.id]);

  // Keep video playback synced with pause state
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !isOpen || activeSlide?.mediaType !== 'video') return;
    if (isPaused) {
      vid.pause();
    } else {
      vid.play().catch(() => {
        // Fallback if browser blocks unmuted autoplay
        if (!vid.muted) {
          vid.muted = true;
          setIsMuted(true);
          vid.play().catch(() => {});
        }
      });
    }
  }, [isPaused, isOpen, activeSlide?.id, activeSlide?.mediaType]);

  // Smart idle-time preload for next story slide image/poster
  useEffect(() => {
    if (!isOpen || !isPageVisible || !activeStory) return;
    const nextSlide =
      currentSlideIdx < activeStory.slides.length - 1
        ? activeStory.slides[currentSlideIdx + 1]
        : stories[currentStoryIdx + 1]?.slides?.[0];
    if (!nextSlide) return;

    return scheduleIdleTask(() => {
      const targetUrl =
        nextSlide.mediaType === 'video'
          ? nextSlide.cloudinary?.thumbnailUrl || nextSlide.mediaUrl
          : nextSlide.mediaUrl;
      if (targetUrl) {
        preloadImageUrl(targetUrl, 'full');
      }
    }, 350);
  }, [isOpen, isPageVisible, activeStory, currentStoryIdx, currentSlideIdx, stories]);

  const keyHandlersRef = useRef<{ next: () => void; prev: () => void }>({
    next: () => {},
    prev: () => {},
  });

  // Keyboard shortcuts (Escape / Arrow navigation) - attached once while open
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewersSheetOpen) {
          setViewersSheetOpen(false);
        } else if (commentsSheetOpen) {
          setCommentsSheetOpen(false);
        } else if (menuOpen) {
          setMenuOpen(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight' && !commentsSheetOpen && !viewersSheetOpen && !menuOpen) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        keyHandlersRef.current.next();
      } else if (e.key === 'ArrowLeft' && !commentsSheetOpen && !viewersSheetOpen && !menuOpen) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        keyHandlersRef.current.prev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, commentsSheetOpen, viewersSheetOpen, menuOpen, onClose]);

  // GPU-composited Story Progress Timer (0 React re-renders per second during playback!)
  useEffect(() => {
    if (!isOpen || !activeStory || !activeSlide || isPaused) {
      if (timerRef.current) cancelAnimationFrame(timerRef.current);
      if (isPaused && progressRef.current > 0) {
        elapsedBeforePauseRef.current = (progressRef.current / 100) * activeSlideDurationMs;
      }
      return;
    }

    startTimeRef.current = Date.now() - elapsedBeforePauseRef.current;

    const updateProgress = () => {
      const elapsed = Date.now() - startTimeRef.current;
      const currentProgress = Math.min((elapsed / activeSlideDurationMs) * 100, 100);
      applyProgressBarVisual(currentProgress);

      if (currentProgress >= 100) {
        keyHandlersRef.current.next();
      } else {
        timerRef.current = requestAnimationFrame(updateProgress);
      }
    };

    timerRef.current = requestAnimationFrame(updateProgress);

    return () => {
      if (timerRef.current) cancelAnimationFrame(timerRef.current);
    };
  }, [isOpen, currentStoryIdx, currentSlideIdx, isPaused, activeSlideDurationMs]);

  if (!isOpen || !activeStory || !activeSlide) return null;

  const lookupKey = activeStory.userId || activeStory.username;
  const showBlueTick = Boolean(
    typeof activeStory.isBlueTick === 'boolean'
      ? activeStory.isBlueTick
      : creatorBlueMap[lookupKey]
  );

  const canDeleteCurrentSlide = Boolean(
    currentUserUid &&
      currentUserUid !== 'guest_user' &&
      activeStory.userId === currentUserUid &&
      activeStory.isMyStory &&
      onDeleteMySlide
  );

  const postTimeLabel = formatStoryPostTime(
    activeSlide.timestamp,
    activeSlide.createdAt,
    language
  );

  const currentSlideKey = `${activeStory.id}:${activeSlide.id}`;
  const isCurrentSlideLiked = Boolean(likedSlides[currentSlideKey]);
  const currentSlideComments = commentsBySlideId[currentSlideKey] || [];
  const currentSlideViewers = isOwnActiveStory
    ? storyViewers.filter(
        (v) =>
          !v.slideIds ||
          v.slideIds.length === 0 ||
          v.slideIds.includes(activeSlide.id)
      )
    : [];
  const resolvedVideoPoster =
    activeSlide.mediaType === 'video'
      ? activeSlide.cloudinary?.thumbnailUrl ||
        (activeSlide.mediaUrl?.includes('res.cloudinary.com')
          ? getCloudinaryVideoThumbnailUrl(activeSlide.mediaUrl)
          : undefined)
      : undefined;

  const handleNextSlide = () => {
    elapsedBeforePauseRef.current = 0;
    applyProgressBarVisual(0);
    setMenuOpen(false);
    if (currentSlideIdx < activeStory.slides.length - 1) {
      setCurrentSlideIdx((prev) => prev + 1);
    } else if (currentStoryIdx < stories.length - 1) {
      setCurrentStoryIdx((prev) => prev + 1);
      setCurrentSlideIdx(0);
    } else {
      onClose();
    }
  };

  const handlePrevSlide = () => {
    elapsedBeforePauseRef.current = 0;
    applyProgressBarVisual(0);
    setMenuOpen(false);
    if (currentSlideIdx > 0) {
      setCurrentSlideIdx((prev) => prev - 1);
    } else if (currentStoryIdx > 0) {
      setCurrentStoryIdx((prev) => prev - 1);
      const prevStory = stories[currentStoryIdx - 1];
      setCurrentSlideIdx(Math.max(0, prevStory.slides.length - 1));
    }
  };

  keyHandlersRef.current.next = handleNextSlide;
  keyHandlersRef.current.prev = handlePrevSlide;

  const handleTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    if (commentsSheetOpen) {
      setCommentsSheetOpen(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const tapX = e.clientX - rect.left;
    const width = rect.width;

    if (tapX < width * 0.3) {
      handlePrevSlide();
    } else {
      handleNextSlide();
    }
  };

  const handleHoldStart = () => {
    setIsHoldPaused(true);
    elapsedBeforePauseRef.current = (progressRef.current / 100) * activeSlideDurationMs;
    if (timerRef.current) cancelAnimationFrame(timerRef.current);
  };

  const handleHoldEnd = () => {
    setIsHoldPaused(false);
  };

  const triggerFloatingHeart = () => {
    const newHeart = {
      id: Date.now() + Math.random(),
      x: 35 + Math.random() * 30,
    };
    setFloatingHearts((prev) => [...prev, newHeart]);
    setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((h) => h.id !== newHeart.id));
    }, 1600);
  };

  const handleToggleLike = () => {
    const nextLiked = !isCurrentSlideLiked;
    if (nextLiked) {
      playLikePop();
      triggerFloatingHeart();
    } else {
      playClickSound();
    }
    setLikedSlides((prev) => ({
      ...prev,
      [currentSlideKey]: nextLiked,
    }));
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed) return;
    playClickSound();
    setSentNotice(true);
    setReplyText('');
    replyInputRef.current?.blur();
    setIsHoldPaused(false);
    setTimeout(() => setSentNotice(false), 2200);
  };

  const handleOpenComments = () => {
    playClickSound();
    elapsedBeforePauseRef.current = (progressRef.current / 100) * activeSlideDurationMs;
    setMenuOpen(false);
    setCommentsSheetOpen(true);
    setTimeout(() => commentInputRef.current?.focus(), 120);
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentInput.trim();
    if (!trimmed) return;
    playClickSound();
    const newComment: StoryCommentItem = {
      id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username: currentUsername || (language === 'hi' ? 'आप' : 'You'),
      avatar: currentUserAvatar || '',
      text: trimmed,
      createdAt: Date.now(),
    };
    setCommentsBySlideId((prev) => ({
      ...prev,
      [currentSlideKey]: [newComment, ...(prev[currentSlideKey] || [])],
    }));
    setCommentInput('');
  };

  const handleArchiveActiveSlide = () => {
    if (!canDeleteCurrentSlide || !onArchiveMySlide) return;
    playClickSound();
    setMenuOpen(false);
    const isLastSlide = activeStory.slides.length <= 1;
    onArchiveMySlide(activeStory.id, activeSlide.id);
    if (isLastSlide) {
      onClose();
    } else {
      applyProgressBarVisual(0);
      elapsedBeforePauseRef.current = 0;
      if (currentSlideIdx >= activeStory.slides.length - 1) {
        setCurrentSlideIdx(Math.max(0, activeStory.slides.length - 2));
      }
    }
  };

  const handleDeleteActiveSlide = () => {
    if (!canDeleteCurrentSlide) return;
    playClickSound();
    setMenuOpen(false);
    const isLastSlide = activeStory.slides.length <= 1;
    onDeleteMySlide!(activeStory.id, activeSlide.id);
    if (isLastSlide) {
      onClose();
    } else {
      applyProgressBarVisual(0);
      elapsedBeforePauseRef.current = 0;
      if (currentSlideIdx >= activeStory.slides.length - 1) {
        setCurrentSlideIdx(Math.max(0, activeStory.slides.length - 2));
      }
    }
  };

  const handleSaveCurrentSlideToHighlight = async () => {
    if (!onSaveSlideToHighlight || isSavingToHighlight) return;
    playClickSound();
    setMenuOpen(false);
    setIsSavingToHighlight(true);
    try {
      await onSaveSlideToHighlight(activeSlide);
      setHighlightSavedNotice(true);
      setTimeout(() => setHighlightSavedNotice(false), 2400);
    } finally {
      setIsSavingToHighlight(false);
    }
  };

  const handleDeleteCurrentHighlight = async () => {
    if (!isHighlight || !onDeleteHighlight) return;
    playClickSound();
    setMenuOpen(false);
    await onDeleteHighlight(activeStory.id);
    onClose();
  };

  const ambientPreviewUrl =
    activeSlide.mediaType === 'video'
      ? resolvedVideoPoster || activeStory.userAvatar || ''
      : activeSlide.mediaUrl;

  return (
    <div
      className="fixed inset-0 z-50 w-full h-[100dvh] bg-black overflow-hidden flex flex-col justify-between select-none animate-fadeIn"
      onMouseDown={handleHoldStart}
      onMouseUp={handleHoldEnd}
      onTouchStart={handleHoldStart}
      onTouchEnd={handleHoldEnd}
    >
      {/* Full-Screen Story Media Layer */}
      <div
        className="absolute inset-0 bg-black flex items-center justify-center cursor-pointer"
        onClick={handleTap}
      >
        {/* Subtle ambient backdrop on wide desktop screens */}
        {ambientPreviewUrl && (
          <SmartImage
            src={ambientPreviewUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            preset="thumb"
            sizes="240px"
            className="hidden md:block absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-35 pointer-events-none"
          />
        )}

        {activeSlide.mediaType === 'video' ? (
          activeSlide.mediaUrl && !mediaLoadError ? (
            <AdaptiveVideo
              ref={videoRef}
              key={activeSlide.id}
              src={activeSlide.mediaUrl}
              poster={resolvedVideoPoster}
              autoPlay
              muted={isMuted}
              playsInline
              loop
              onError={() => setMediaLoadError(true)}
              className="relative z-10 w-full h-full object-cover md:object-contain"
            />
          ) : (
            <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-zinc-400 px-6 text-center">
              <Loader2 size={22} className={mediaLoadError ? 'hidden' : 'animate-spin text-[#00FF88]'} />
              {mediaLoadError && (
                <p className="text-xs">
                  {language === 'hi'
                    ? 'वीडियो लोड नहीं हो सका। कृपया इंटरनेट जाँचें।'
                    : 'Could not load video. Please check connection.'}
                </p>
              )}
            </div>
          )
        ) : activeSlide.mediaUrl && !mediaLoadError ? (
          <SmartImage
            src={activeSlide.mediaUrl}
            alt={activeSlide.caption || 'Story'}
            referrerPolicy="no-referrer"
            preset="full"
            sizes="(max-width: 480px) 100vw, 430px"
            priority
            onError={() => setMediaLoadError(true)}
            className="relative z-10 w-full h-full object-cover md:object-contain"
          />
        ) : (
          <div className="relative z-10 text-xs text-zinc-400 px-6 text-center">
            {language === 'hi'
              ? 'फोटो लोड नहीं हो सकी। कृपया दोबारा प्रयास करें।'
              : 'Could not load photo. Please try again.'}
          </div>
        )}

        {/* Top & Bottom Scrim Gradients for high legibility */}
        <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/80 via-black/40 to-transparent z-10 pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/85 via-black/45 to-transparent z-10 pointer-events-none" />
      </div>

      {/* Top Overlay: Story Progress Bar + Header (Profile Photo + Username + Blue Tick + Time on Left, Three-Dot Menu + Close on Right) */}
      <div className="relative z-20 w-full pt-3 sm:pt-4 px-3.5 sm:px-6 pointer-events-none">
        {/* 1. Top Story Progress Bar (GPU scaleX transform - zero layout thrashing) */}
        <div className="flex items-center gap-1.5 w-full">
          {activeStory.slides.map((slide, idx) => {
            const isActiveBar = idx === currentSlideIdx;
            const initialScale =
              idx < currentSlideIdx ? 1 : isActiveBar ? Math.max(0, Math.min(1, progressRef.current / 100)) : 0;

            return (
              <div
                key={slide.id}
                className="flex-1 h-[3px] bg-white/30 rounded-full overflow-hidden backdrop-blur-sm"
              >
                <div
                  ref={isActiveBar ? activeProgressBarRef : null}
                  className="w-full h-full bg-white origin-left rounded-full shadow-[0_0_8px_rgba(255,255,255,0.45)]"
                  style={{ transform: `scaleX(${initialScale})` }}
                />
              </div>
            );
          })}
        </div>

        {/* 2. Top Header Bar */}
        <div
          className="mt-3 flex items-center justify-between gap-3 pointer-events-auto"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          {/* Left: Profile Photo + Username + Blue Tick + Post Time */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full p-[2px] bg-gradient-to-tr from-[#00FF88] via-[#00E5FF] to-[#0095F6] shrink-0 shadow-md">
              <div className="w-full h-full rounded-full bg-black p-[1.5px] overflow-hidden">
                {activeStory.userAvatar ? (
                  <SmartImage
                    src={activeStory.userAvatar}
                    alt={activeStory.username}
                    referrerPolicy="no-referrer"
                    preset="avatar"
                    sizes="44px"
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center text-[#00FF88] text-xs font-bold">
                    ∞
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 flex flex-col">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-white text-[13.5px] font-bold tracking-tight truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {activeStory.username}
                </span>
                {showBlueTick && (
                  <CheckCircle2
                    size={14}
                    className="fill-[#0095F6] text-white shrink-0 drop-shadow"
                    aria-label="Verified"
                  />
                )}
                <span className="text-white/60 text-[11px] shrink-0" aria-hidden="true">
                  ·
                </span>
                <span className="text-white/80 text-[11.5px] font-medium shrink-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {postTimeLabel}
                </span>
              </div>

              {activeSlide.soundTitle && (
                <div className="flex items-center gap-1 text-[11px] text-white/80 mt-0.5 min-w-0 drop-shadow">
                  <Music size={10} className="text-[#00FF88] shrink-0" />
                  <span className="truncate max-w-[180px] sm:max-w-[260px]">
                    {activeSlide.soundTitle}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Three-Dot Menu & Close Button */}
          <div className="flex items-center gap-1.5 shrink-0 relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playClickSound();
                if (!menuOpen) {
                  elapsedBeforePauseRef.current = (progressRef.current / 100) * activeSlideDurationMs;
                }
                setMenuOpen((prev) => !prev);
              }}
              aria-label={language === 'hi' ? 'मेनू' : 'Story options'}
              className="min-w-[40px] min-h-[40px] rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <MoreVertical size={18} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playClickSound();
                onClose();
              }}
              aria-label={language === 'hi' ? 'बंद करें' : 'Close story'}
              className="min-w-[40px] min-h-[40px] rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>

            {/* Three-Dot Dropdown Menu */}
            {menuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-12 w-52 rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl py-1.5 z-50 overflow-hidden animate-fadeIn"
              >
                {activeSlide.mediaType === 'video' && (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setIsMuted((prev) => !prev);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                  >
                    {isMuted ? (
                      <Volume2 size={15} className="text-[#00FF88]" />
                    ) : (
                      <VolumeX size={15} className="text-zinc-300" />
                    )}
                    <span>
                      {isMuted
                        ? language === 'hi'
                          ? 'आवाज़ चालू करें'
                          : 'Unmute Audio'
                        : language === 'hi'
                        ? 'म्यूट करें'
                        : 'Mute Audio'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    if (!manualPaused) {
                      elapsedBeforePauseRef.current = (progressRef.current / 100) * activeSlideDurationMs;
                    }
                    setManualPaused((prev) => !prev);
                    setMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                >
                  {manualPaused ? (
                    <Play size={15} className="text-[#00FF88]" />
                  ) : (
                    <Pause size={15} className="text-zinc-300" />
                  )}
                  <span>
                    {manualPaused
                      ? language === 'hi'
                        ? 'स्टोरी चलाएँ'
                        : 'Resume Story'
                      : language === 'hi'
                      ? 'स्टोरी रोकें'
                      : 'Pause Story'}
                  </span>
                </button>

                {isHighlight && onDeleteHighlight ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCurrentHighlight()}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/15 flex items-center gap-2.5 transition-colors"
                  >
                    <Trash2 size={15} />
                    <span>{language === 'hi' ? 'हाइलाइट हटाएँ' : 'Delete Highlight'}</span>
                  </button>
                ) : canDeleteCurrentSlide ? (
                  <>
                    {onSaveSlideToHighlight && (
                      <button
                        type="button"
                        disabled={isSavingToHighlight}
                        onClick={() => void handleSaveCurrentSlideToHighlight()}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#00FF88] hover:bg-emerald-500/15 flex items-center gap-2.5 transition-colors disabled:opacity-50"
                      >
                        <Bookmark size={15} />
                        <span>
                          {language === 'hi' ? 'हाइलाइट में सेव करें' : 'Save to Highlight'}
                        </span>
                      </button>
                    )}
                    {onArchiveMySlide && (
                      <button
                        type="button"
                        onClick={handleArchiveActiveSlide}
                        className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#00E5FF] hover:bg-cyan-500/15 flex items-center gap-2.5 transition-colors"
                      >
                        <Archive size={15} />
                        <span>{language === 'hi' ? 'स्टोरी आर्काइव करें' : 'Archive Story'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteActiveSlide}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/15 flex items-center gap-2.5 transition-colors"
                    >
                      <Trash2 size={15} />
                      <span>{language === 'hi' ? 'स्टोरी हटाएँ' : 'Delete Story'}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setMenuOpen(false);
                      setReportNotice(true);
                      setTimeout(() => setReportNotice(false), 2400);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-amber-300 hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                  >
                    <Flag size={15} />
                    <span>{language === 'hi' ? 'स्टोरी रिपोर्ट करें' : 'Report Story'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Heart Burst */}
      {floatingHearts.map((item) => (
        <div
          key={item.id}
          className="absolute bottom-24 z-40 pointer-events-none animate-floatUp"
          style={{ left: `${item.x}%` }}
        >
          <Heart size={32} className="fill-rose-500 text-rose-500 drop-shadow-lg" />
        </div>
      ))}

      {/* Bottom Area: Optional Slide Caption + Reply Message Box, Like & Comment Buttons */}
      <div
        className="relative z-20 w-full px-3.5 sm:px-6 pb-5 pt-3 space-y-3 pointer-events-auto"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {activeSlide.caption && (
          <div className="max-w-2xl mx-auto w-full pointer-events-none">
            <div className="inline-block bg-black/55 backdrop-blur-md px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-medium leading-relaxed drop-shadow border border-white/10">
              {activeSlide.caption}
            </div>
          </div>
        )}

        {sentNotice && (
          <div className="text-center text-xs text-[#00FF88] font-semibold animate-fadeIn drop-shadow">
            {language === 'hi'
              ? `@${activeStory.username} को रिप्लाई भेजा गया ✓`
              : `Reply sent to @${activeStory.username} ✓`}
          </div>
        )}

        {highlightSavedNotice && (
          <div className="text-center text-xs text-[#00FF88] font-semibold animate-fadeIn drop-shadow">
            {language === 'hi'
              ? 'प्रोफ़ाइल हाइलाइट में स्थायी सेव हो गया ✓'
              : 'Saved permanently to Profile Highlights ✓'}
          </div>
        )}

        {reportNotice && (
          <div className="text-center text-xs text-amber-300 font-semibold animate-fadeIn drop-shadow">
            {language === 'hi' ? 'रिपोर्ट दर्ज कर ली गई है।' : 'Story reported.'}
          </div>
        )}

        {/* Owner-Only Seen List Trigger (Real-Time Firebase Viewers) */}
        {isOwnActiveStory && (
          <div className="max-w-2xl mx-auto w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                elapsedBeforePauseRef.current = (progressRef.current / 100) * activeSlideDurationMs;
                setMenuOpen(false);
                setViewersSheetOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-full bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white text-xs font-semibold flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
            >
              <Eye size={14} className="text-[#00FF88]" />
              <span className="tabular-nums">{currentSlideViewers.length}</span>
              <span className="text-white/80">
                {language === 'hi' ? 'लोगों ने देखा' : 'viewed'}
              </span>
            </button>
          </div>
        )}

        {/* Bottom Controls Row: Reply Message Box + Like + Comment */}
        <form
          onSubmit={handleSendReply}
          className="flex items-center gap-2.5 max-w-2xl mx-auto w-full"
        >
          {/* Reply Message Box */}
          <div className="relative flex-1 flex items-center h-11 rounded-full bg-white/12 hover:bg-white/18 focus-within:bg-white/20 backdrop-blur-md border border-white/20 focus-within:border-[#00FF88]/75 transition-all">
            <input
              ref={replyInputRef}
              type="text"
              value={replyText}
              onFocus={() => handleHoldStart()}
              onBlur={() => {
                if (!commentsSheetOpen && !menuOpen) handleHoldEnd();
              }}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={
                language === 'hi'
                  ? `@${activeStory.username} को रिप्लाई लिखें...`
                  : `Reply to @${activeStory.username}...`
              }
              className="w-full h-full pl-4 pr-11 bg-transparent text-xs sm:text-sm text-white placeholder-white/75 focus:outline-none"
            />
            {replyText.trim() && (
              <button
                type="submit"
                aria-label={language === 'hi' ? 'भेजें' : 'Send reply'}
                className="absolute right-1.5 w-8 h-8 rounded-full bg-[#00FF88] hover:bg-[#00e57a] text-black flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <Send size={14} />
              </button>
            )}
          </div>

          {/* Like Button */}
          <button
            type="button"
            onClick={handleToggleLike}
            aria-label={language === 'hi' ? 'लाइक करें' : 'Like story'}
            className={`min-w-[44px] min-h-[44px] rounded-full backdrop-blur-md border flex items-center justify-center active:scale-90 transition-all cursor-pointer ${
              isCurrentSlideLiked
                ? 'bg-rose-500/25 border-rose-400/60 text-rose-500'
                : 'bg-white/12 hover:bg-white/20 border-white/20 text-white'
            }`}
          >
            <Heart
              size={20}
              className={isCurrentSlideLiked ? 'fill-rose-500 text-rose-500' : ''}
            />
          </button>

          {/* Comment Button */}
          <button
            type="button"
            onClick={handleOpenComments}
            aria-label={language === 'hi' ? 'कमेंट करें' : 'Comment on story'}
            className="relative min-w-[44px] min-h-[44px] rounded-full bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/20 flex items-center justify-center text-white active:scale-90 transition-all cursor-pointer"
          >
            <MessageCircle size={20} />
            {currentSlideComments.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#00FF88] text-black text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                {currentSlideComments.length}
              </span>
            )}
          </button>
        </form>
      </div>

      {/* Story Comments Bottom Sheet */}
      {commentsSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end justify-center"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={() => setCommentsSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[#121418] border-t border-white/15 rounded-t-3xl p-4 pb-6 shadow-2xl animate-slideUp max-h-[65dvh] flex flex-col"
          >
            <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto mb-3 shrink-0" />
            <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800 shrink-0">
              <h4 className="text-sm font-bold text-white">
                {language === 'hi' ? 'स्टोरी कमेंट्स' : 'Story Comments'}
              </h4>
              <button
                type="button"
                onClick={() => setCommentsSheetOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-full"
                aria-label={language === 'hi' ? 'बंद करें' : 'Close comments'}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-3 min-h-[140px]">
              {currentSlideComments.length === 0 ? (
                <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center text-zinc-500 text-xs">
                  <MessageCircle size={24} className="mb-2 opacity-60" />
                  <p>
                    {language === 'hi'
                      ? 'अभी कोई कमेंट नहीं है। पहला कमेंट लिखें!'
                      : 'No comments yet. Start the conversation!'}
                  </p>
                </div>
              ) : (
                currentSlideComments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5">
                    {c.avatar ? (
                      <SmartImage
                        src={c.avatar}
                        alt={c.username}
                        referrerPolicy="no-referrer"
                        preset="avatar"
                        sizes="36px"
                        className="w-8 h-8 rounded-full object-cover border border-zinc-800 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-[#00FF88] shrink-0">
                        {c.username.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">
                          {c.username}
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          {formatStoryPostTime(c.createdAt, undefined, language)}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-200 mt-0.5 break-words">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleAddComment}
              className="pt-2.5 border-t border-zinc-800 flex items-center gap-2 shrink-0"
            >
              <input
                ref={commentInputRef}
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={
                  language === 'hi' ? 'कमेंट लिखें...' : 'Add a comment...'
                }
                className="flex-1 h-10 px-4 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88]"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="h-10 px-4 rounded-full bg-[#00FF88] hover:bg-[#00e57a] disabled:opacity-40 text-black text-xs font-extrabold transition-all shrink-0 cursor-pointer"
              >
                {language === 'hi' ? 'भेजें' : 'Post'}
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Story Viewers (Seen List) Bottom Sheet - Owner Only */}
      {viewersSheetOpen && isOwnActiveStory && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end justify-center"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={() => setViewersSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[#121418] border-t border-white/15 rounded-t-3xl p-4 pb-6 shadow-2xl animate-slideUp max-h-[65dvh] flex flex-col"
          >
            <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto mb-3 shrink-0" />
            <div className="flex items-center justify-between pb-2.5 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <Eye size={16} className="text-[#00FF88]" />
                <h4 className="text-sm font-bold text-white">
                  {language === 'hi'
                    ? `स्टोरी देखने वाले (${currentSlideViewers.length})`
                    : `Viewers (${currentSlideViewers.length})`}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setViewersSheetOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-full"
                aria-label={language === 'hi' ? 'बंद करें' : 'Close viewers'}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-3 min-h-[140px]">
              {loadingViewers ? (
                <div className="h-full min-h-[120px] flex items-center justify-center gap-2 text-zinc-400 text-xs">
                  <Loader2 size={18} className="animate-spin text-[#00FF88]" />
                  <span>{language === 'hi' ? 'लोड हो रहा है...' : 'Loading viewers...'}</span>
                </div>
              ) : currentSlideViewers.length === 0 ? (
                <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center text-zinc-500 text-xs">
                  <Eye size={24} className="mb-2 opacity-60" />
                  <p>
                    {language === 'hi'
                      ? 'अभी तक किसी ने यह स्टोरी नहीं देखी है।'
                      : 'No one has viewed this story yet.'}
                  </p>
                </div>
              ) : (
                currentSlideViewers.map((viewer) => (
                  <div key={viewer.viewerUid} className="flex items-center gap-3">
                    {viewer.viewerAvatar ? (
                      <SmartImage
                        src={viewer.viewerAvatar}
                        alt={viewer.viewerUsername}
                        referrerPolicy="no-referrer"
                        preset="avatar"
                        sizes="40px"
                        className="w-9 h-9 rounded-full object-cover border border-zinc-800 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-[#00FF88] shrink-0">
                        {viewer.viewerUsername.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate">
                        @{viewer.viewerUsername}
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        {formatStoryPostTime(viewer.seenAt, undefined, language)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
