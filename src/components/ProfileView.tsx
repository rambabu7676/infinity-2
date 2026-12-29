import React, { useState, useRef } from 'react';
import {
  Settings,
  Pen,
  Share2,
  Grid,
  Bookmark,
  Crown,
  CheckCircle2,
  MoreVertical,
  Eye,
  Plus,
  X,
  Wifi,
  Battery,
  Sparkles,
  Camera,
  Loader2,
  Copy,
  Gift,
  Check,
  ExternalLink,
  Heart,
  User,
  Film,
  Play,
  ImagePlus
} from 'lucide-react';
import { FollowListUser, ProfileHighlight, ReelItem, RewardsOfferConfig, StoryItem, StorySlide, UserProfile } from '../types';
import { CreatorLikeContentItem, getUserAllUploadedStoriesFromFirebase } from '../firebase/services';
import { DEFAULT_REWARDS_CONFIG } from '../firebase/referralRewardsService';
import { playClickSound, playWinChime } from '../utils/audio';
import {
  compressImageBeforeUpload,
  MAX_REEL_DURATION_SECONDS,
  MAX_VIDEO_SIZE_BYTES,
  uploadMediaToCloudinary,
  isValidCloudinaryMediaUrl,
  formatUploadErrorMessage,
  getCloudinaryVideoThumbnailUrl,
} from '../utils/cloudinary';
import { FollowListModal } from './FollowListModal';
import { StoryViewerModal } from './StoryViewerModal';
import { SmartImage } from './SmartImage';
import { useLanguage } from '../i18n/LanguageContext';
import {
  getActiveThemeColorHex,
  getEffectiveBadgeStatus,
  getProfileHeaderGradientTheme,
} from '../utils/theme';
import { InfinityLogo } from './InfinityLogo';

// Helper to format numbers cleanly with 'K' and 'M' suffixes
function formatMetricNumber(num: number): string {
  if (num >= 1_000_000) {
    const val = num / 1_000_000;
    return val >= 10 ? `${Math.round(val)}M` : `${val.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (num >= 10_000) {
    const val = num / 1_000;
    return val >= 100 ? `${Math.round(val)}K` : `${val.toFixed(1).replace(/\.0$/, '')}K`;
  }
  if (num >= 1_000) {
    const val = num / 1_000;
    return `${val.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return num.toLocaleString();
}

interface ProfileViewProps {
  userProfile: UserProfile;
  diamonds: number;
  userReels: ReelItem[];
  savedReels: ReelItem[];
  allReels?: ReelItem[];
  allLikesItems?: CreatorLikeContentItem[];
  onOpenSettings: () => void;
  onSelectReel: (reel: ReelItem) => void;
  onUpdateProfile: (updated: Partial<UserProfile>) => void;
  onSaveProfileEdit?: (updates: {
    name: string;
    username: string;
    bio: string;
    profileColor?: 'green' | 'pink';
  }) => Promise<{ success: boolean; error?: string }>;
  onToggleFollow?: (username: string) => void;
  onOpenAuth?: () => void;
  onOpenSpin?: () => void;
  blockedUsernames?: string[];
  blockedByUsernames?: string[];
  onOpenUserProfile?: (user: FollowListUser) => void;
  sentFollowRequestUsernames?: string[];
  onRemoveFollower?: (follower: FollowListUser) => Promise<void> | void;
  myStorySlides?: StorySlide[];
  onOpenStoryCreate?: () => void;
  onOpenStoryGalleryUpload?: () => void;
  serverTimeOffsetMs?: number;
  rewardsConfig?: RewardsOfferConfig;
  onOpenBadgesRewards?: () => void;
  onSaveHighlights?: (
    nextHighlights: ProfileHighlight[]
  ) => Promise<ProfileHighlight[] | void> | void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  userProfile,
  diamonds,
  userReels,
  savedReels,
  allReels,
  allLikesItems,
  onOpenSettings,
  onSelectReel,
  onUpdateProfile,
  onSaveProfileEdit,
  onToggleFollow,
  onOpenAuth,
  onOpenSpin,
  blockedUsernames = [],
  blockedByUsernames = [],
  onOpenUserProfile,
  sentFollowRequestUsernames = [],
  onRemoveFollower,
  myStorySlides = [],
  onOpenStoryCreate,
  onOpenStoryGalleryUpload,
  serverTimeOffsetMs = 0,
  rewardsConfig = DEFAULT_REWARDS_CONFIG,
  onOpenBadgesRewards,
  onSaveHighlights,
}) => {
  const { t, language } = useLanguage();
  const syncedNowMs = Date.now() + (serverTimeOffsetMs || 0);
  const badgeStatus = getEffectiveBadgeStatus(userProfile, syncedNowMs);
  const activeThemeHex = getActiveThemeColorHex(userProfile, syncedNowMs);
  const headerGradientTheme = getProfileHeaderGradientTheme(userProfile, syncedNowMs);
  const [activeProfileTab, setActiveProfileTab] = useState<'posts' | 'saved'>('posts');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState(userProfile.name);
  const [editUsername, setEditUsername] = useState(userProfile.username);
  const [editBio, setEditBio] = useState(userProfile.bio);
  const [editProfileColor, setEditProfileColor] = useState<'green' | 'pink'>(userProfile.profileColor || 'green');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [editGuestAlert, setEditGuestAlert] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showMonetizationModal, setShowMonetizationModal] = useState(false);
  const [showDiamondsSheet, setShowDiamondsSheet] = useState(false);
  const [showMilestoneModal, setShowMilestoneModal] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [showFollowingModal, setShowFollowingModal] = useState(false);
  const [showFollowersModal, setShowFollowersModal] = useState(false);
  const [showAllLikesModal, setShowAllLikesModal] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [copiedProfileLink, setCopiedProfileLink] = useState(false);

  // Real Highlights Creation & Viewing States
  const [showCreateHighlightModal, setShowCreateHighlightModal] = useState(false);
  const [highlightTitle, setHighlightTitle] = useState('');
  const [availableHighlightStories, setAvailableHighlightStories] = useState<StorySlide[]>([]);
  const [loadingHighlightStories, setLoadingHighlightStories] = useState(false);
  const [selectedHighlightSlideIds, setSelectedHighlightSlideIds] = useState<string[]>([]);
  const [highlightError, setHighlightError] = useState<string | null>(null);
  const [isSavingHighlight, setIsSavingHighlight] = useState(false);
  const [isValidatingHighlightMedia, setIsValidatingHighlightMedia] = useState(false);
  const [highlightUploadProgressText, setHighlightUploadProgressText] = useState<string | null>(null);
  const [activeHighlightStory, setActiveHighlightStory] = useState<StoryItem | null>(null);
  const [highlightNotice, setHighlightNotice] = useState<string | null>(null);
  const highlightGalleryInputRef = useRef<HTMLInputElement>(null);
  const highlightGalleryFilesRef = useRef<Map<string, File>>(new Map());
  const highlightGalleryObjectUrlsRef = useRef<string[]>([]);

  const cleanupHighlightGalleryTemp = () => {
    highlightGalleryObjectUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    });
    highlightGalleryObjectUrlsRef.current = [];
    highlightGalleryFilesRef.current.clear();
  };

  const readHighlightVideoMetadata = (
    objectUrl: string
  ): Promise<{ duration: number; thumbnailUrl?: string }> => {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      const cleanupHandlers = () => {
        video.onloadedmetadata = null;
        video.onseeked = null;
        video.onerror = null;
      };

      video.onloadedmetadata = () => {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        if (duration > MAX_REEL_DURATION_SECONDS + 0.2) {
          settled = true;
          cleanupHandlers();
          reject(new Error('video_too_long'));
          return;
        }
        if (duration > 0) {
          video.currentTime = Math.min(0.8, duration / 2);
        } else {
          settled = true;
          cleanupHandlers();
          resolve({ duration: 5 });
        }
      };

      video.onseeked = () => {
        if (settled) return;
        settled = true;
        let thumb: string | undefined;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || 360;
          canvas.height = video.videoHeight || 640;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumb = canvas.toDataURL('image/jpeg', 0.78);
          }
        } catch {
          thumb = undefined;
        }
        cleanupHandlers();
        resolve({
          duration: Number.isFinite(video.duration) ? video.duration : 5,
          thumbnailUrl: thumb,
        });
      };

      video.onerror = () => {
        if (settled) return;
        settled = true;
        cleanupHandlers();
        reject(new Error('invalid_media'));
      };

      // Fallback if seeked never fires
      setTimeout(() => {
        if (!settled && video.readyState >= 1) {
          settled = true;
          const duration = Number.isFinite(video.duration) ? video.duration : 5;
          cleanupHandlers();
          if (duration > MAX_REEL_DURATION_SECONDS + 0.2) {
            reject(new Error('video_too_long'));
          } else {
            resolve({ duration });
          }
        }
      }, 2500);

      video.src = objectUrl;
    });
  };

  const handleHighlightGallerySelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setHighlightError(null);
    setIsValidatingHighlightMedia(true);

    const addedSlides: StorySlide[] = [];
    let firstError: string | null = null;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) {
        if (!firstError) firstError = t.profile.highlightModal.invalidMediaError;
        continue;
      }

      if (isVideo && file.size > MAX_VIDEO_SIZE_BYTES) {
        if (!firstError) firstError = t.profile.highlightModal.videoTooLargeError;
        continue;
      }

      const objectUrl = URL.createObjectURL(file);
      try {
        let durationSec = 5;
        let thumbUrl: string | undefined;

        if (isVideo) {
          const meta = await readHighlightVideoMetadata(objectUrl);
          durationSec = Math.min(MAX_REEL_DURATION_SECONDS, Math.max(5, Math.round(meta.duration || 5)));
          thumbUrl = meta.thumbnailUrl;
        }

        const slideId = `gallery-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
        highlightGalleryObjectUrlsRef.current.push(objectUrl);
        highlightGalleryFilesRef.current.set(slideId, file);

        const now = Date.now();
        addedSlides.push({
          id: slideId,
          mediaUrl: objectUrl,
          mediaType: isVideo ? 'video' : 'image',
          duration: durationSec,
          createdAt: t.profile.highlightModal.galleryBadge,
          timestamp: now,
          expiresAt: now + 365 * 24 * 60 * 60 * 1000,
          cloudinary: thumbUrl
            ? ({
                publicId: slideId,
                secureUrl: objectUrl,
                optimizedUrl: objectUrl,
                thumbnailUrl: thumbUrl,
                resourceType: isVideo ? 'video' : 'image',
                format: isVideo ? 'mp4' : 'jpg',
                bytes: file.size,
                width: 1080,
                height: 1920,
                duration: durationSec,
              })
            : undefined,
        });
      } catch (err: any) {
        URL.revokeObjectURL(objectUrl);
        if (!firstError) {
          firstError =
            err?.message === 'video_too_long'
              ? t.profile.highlightModal.videoTooLongError
              : t.profile.highlightModal.invalidMediaError;
        }
      }
    }

    if (addedSlides.length > 0) {
      setAvailableHighlightStories((prev) => [...addedSlides, ...prev]);
      setSelectedHighlightSlideIds((prev) => [
        ...prev,
        ...addedSlides.map((s) => s.id).filter((id) => !prev.includes(id)),
      ]);
    }
    if (firstError) {
      setHighlightError(firstError);
    }
    setIsValidatingHighlightMedia(false);
  };

  const handleOpenCreateHighlightModal = async () => {
    playClickSound();
    cleanupHighlightGalleryTemp();
    setHighlightTitle('');
    setSelectedHighlightSlideIds([]);
    setHighlightError(null);
    setHighlightUploadProgressText(null);
    setShowCreateHighlightModal(true);
    setLoadingHighlightStories(true);
    try {
      const stories = await getUserAllUploadedStoriesFromFirebase(
        userProfile.uid || '',
        userProfile.storyArchive || [],
        myStorySlides
      );
      setAvailableHighlightStories(stories);
    } catch (err) {
      console.warn('Failed to load stories for highlight creation:', err);
      setAvailableHighlightStories(myStorySlides);
    } finally {
      setLoadingHighlightStories(false);
    }
  };

  const handleToggleHighlightSlide = (slideId: string) => {
    playClickSound();
    setHighlightError(null);
    setSelectedHighlightSlideIds((prev) =>
      prev.includes(slideId) ? prev.filter((id) => id !== slideId) : [...prev, slideId]
    );
  };

  const handleCreateHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedHighlightSlideIds.length === 0) {
      setHighlightError(t.profile.highlightModal.selectAtLeastOneError);
      return;
    }

    const slideById = new Map(availableHighlightStories.map((s) => [s.id, s]));
    const selectedSlides = selectedHighlightSlideIds
      .map((id) => slideById.get(id))
      .filter((s): s is StorySlide => Boolean(s && s.mediaUrl));

    if (selectedSlides.length === 0) {
      setHighlightError(t.profile.highlightModal.selectAtLeastOneError);
      return;
    }

    setHighlightError(null);
    setIsSavingHighlight(true);

    try {
      const gallerySlidesToUpload = selectedSlides.filter((s) =>
        highlightGalleryFilesRef.current.has(s.id)
      );
      let uploadedCount = 0;
      const finalSlides: StorySlide[] = [];

      for (const slide of selectedSlides) {
        const localFile = highlightGalleryFilesRef.current.get(slide.id);
        if (!localFile) {
          finalSlides.push(slide);
          continue;
        }

        uploadedCount += 1;
        setHighlightUploadProgressText(
          `${t.profile.highlightModal.uploadingGalleryMedia} (${uploadedCount}/${gallerySlidesToUpload.length})`
        );

        const cloudResult = await uploadMediaToCloudinary(localFile, {
          folder: 'stories',
          resourceType: slide.mediaType,
          maxDimension: 1080,
        });

        const finalSlideUrl = cloudResult.optimizedUrl || cloudResult.secureUrl;
        if (!isValidCloudinaryMediaUrl(finalSlideUrl)) {
          throw new Error('Cloudinary did not return a valid media URL');
        }

        const derivedThumb =
          slide.mediaType === 'video'
            ? cloudResult.thumbnailUrl || getCloudinaryVideoThumbnailUrl(finalSlideUrl)
            : undefined;
        finalSlides.push({
          ...slide,
          mediaUrl: finalSlideUrl,
          duration:
            slide.mediaType === 'video' && cloudResult.duration
              ? Math.min(MAX_REEL_DURATION_SECONDS, Math.max(5, Math.round(cloudResult.duration)))
              : slide.duration,
          cloudinary: derivedThumb
            ? { ...cloudResult, thumbnailUrl: derivedThumb }
            : cloudResult,
        });
      }

      const persistedSlides: StorySlide[] = finalSlides
        .filter(
          (s) =>
            Boolean(s.mediaUrl) &&
            !s.mediaUrl.startsWith('blob:') &&
            !s.mediaUrl.startsWith('data:')
        )
        .map((s) => {
          const thumb =
            s.mediaType === 'video'
              ? s.cloudinary?.thumbnailUrl ||
                getCloudinaryVideoThumbnailUrl(s.mediaUrl)
              : undefined;
          const clean: StorySlide = {
            id: s.id,
            mediaUrl: s.mediaUrl,
            mediaType: s.mediaType,
            duration: typeof s.duration === 'number' && s.duration > 0 ? s.duration : 5,
            timestamp: typeof s.timestamp === 'number' && s.timestamp > 0 ? s.timestamp : Date.now(),
            createdAt: s.createdAt || 'Highlight',
          };
          if (s.caption) clean.caption = s.caption;
          if (s.soundTitle) clean.soundTitle = s.soundTitle;
          if (s.expiresAt) clean.expiresAt = s.expiresAt;
          if (s.cloudinary) {
            clean.cloudinary = thumb
              ? { ...s.cloudinary, thumbnailUrl: thumb }
              : s.cloudinary;
          } else if (thumb) {
            clean.cloudinary = {
              publicId: s.id,
              secureUrl: s.mediaUrl,
              optimizedUrl: s.mediaUrl,
              thumbnailUrl: thumb,
              resourceType: 'video',
              format: 'mp4',
              bytes: 0,
              width: 1080,
              height: 1920,
              duration: clean.duration,
            };
          }
          return clean;
        });

      if (persistedSlides.length === 0) {
        throw new Error(t.profile.highlightModal.invalidMediaError);
      }

      const coverSlide = persistedSlides[0];
      const coverImageUrl =
        coverSlide.mediaType === 'video'
          ? coverSlide.cloudinary?.thumbnailUrl ||
            getCloudinaryVideoThumbnailUrl(coverSlide.mediaUrl) ||
            coverSlide.mediaUrl
          : coverSlide.mediaUrl;

      const newHighlight: ProfileHighlight = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: highlightTitle.trim() || t.profile.highlightLabel,
        image: coverImageUrl,
        coverType: coverSlide.mediaType === 'video' ? 'video' : 'image',
        slides: persistedSlides,
        createdAt: Date.now(),
      };

      const nextHighlights = [...(userProfile.highlights || []), newHighlight];
      if (onSaveHighlights) {
        await onSaveHighlights(nextHighlights);
      } else {
        onUpdateProfile({ highlights: nextHighlights });
      }
      playWinChime();
      cleanupHighlightGalleryTemp();
      setHighlightUploadProgressText(null);
      setIsSavingHighlight(false);
      setShowCreateHighlightModal(false);
    } catch (err: any) {
      console.error('Failed to upload highlight gallery media:', err);
      setHighlightUploadProgressText(null);
      setIsSavingHighlight(false);
      setHighlightError(
        err?.message || t.profile.highlightModal.invalidMediaError
      );
    }
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    const nextHighlights = (userProfile.highlights || []).filter(
      (h) => h.id !== highlightId
    );
    try {
      if (onSaveHighlights) {
        await onSaveHighlights(nextHighlights);
      } else {
        onUpdateProfile({ highlights: nextHighlights });
      }
      setActiveHighlightStory(null);
      setHighlightNotice(
        language === 'hi' ? 'हाइलाइट हटाया गया' : 'Highlight removed'
      );
      setTimeout(() => setHighlightNotice(null), 2200);
    } catch (err: any) {
      console.error('Failed to delete highlight:', err);
      setHighlightNotice(
        language === 'hi'
          ? 'हाइलाइट हटाने में त्रुटि आई'
          : 'Failed to remove highlight'
      );
      setTimeout(() => setHighlightNotice(null), 2500);
    }
  };

  const handleOpenHighlight = (h: ProfileHighlight) => {
    playClickSound();
    const slides = Array.isArray(h.slides)
      ? h.slides.filter((s) => Boolean(s && s.mediaUrl))
      : [];
    if (slides.length === 0) {
      setHighlightNotice(t.profile.highlightModal.emptyHighlightNotice);
      setTimeout(() => setHighlightNotice(null), 2500);
      return;
    }

    const coverAvatar =
      h.coverType === 'video' || slides[0]?.mediaType === 'video'
        ? slides[0]?.cloudinary?.thumbnailUrl ||
          getCloudinaryVideoThumbnailUrl(slides[0]?.mediaUrl) ||
          userProfile.avatarUrl ||
          ''
        : h.image || userProfile.avatarUrl || '';

    setActiveHighlightStory({
      id: h.id,
      userId: userProfile.uid || userProfile.username || 'highlight',
      username: h.title,
      userAvatar: coverAvatar,
      isBlueTick: !isGuestProfile && badgeStatus.isBlueActive,
      timestamp: h.createdAt || Date.now(),
      slides,
      isMyStory: false,
    });
  };

  const isGuestProfile = Boolean(
    userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user'
  );

  const allLikesList = React.useMemo<CreatorLikeContentItem[]>(() => {
    if (isGuestProfile || !userProfile.username) return [];
    if (allLikesItems) {
      return [...allLikesItems].sort((a, b) => {
        if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
        return (b.timestamp || 0) - (a.timestamp || 0);
      });
    }
    return (allReels || [])
      .filter((r) => r.user === userProfile.username)
      .map((r) => ({
        id: r.id,
        title: r.title || t.common.reel,
        posterUrl: r.posterUrl,
        mediaUrl: r.videoUrl,
        mediaType: 'reel' as const,
        likesCount: typeof r.likesCount === 'number' ? Math.max(0, r.likesCount) : 0,
        likes: r.likes || '0',
        views: r.views || '0',
        timestamp: r.timestamp || 0,
        reel: r,
      }))
      .sort((a, b) => {
        if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
        return (b.timestamp || 0) - (a.timestamp || 0);
      });
  }, [allLikesItems, allReels, isGuestProfile, userProfile.username, t.common.reel]);

  const totalAllLikes = React.useMemo(
    () => allLikesList.reduce((sum, item) => sum + (item.likesCount || 0), 0),
    [allLikesList]
  );

  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingAvatar(true);
      setEditError(null);
      playClickSound();

      // Compress client-side before upload
      const compressedBlob = await compressImageBeforeUpload(file, 800, 800, 0.85);

      // Upload to Cloudinary
      const result = await uploadMediaToCloudinary(compressedBlob, {
        folder: 'posts',
        resourceType: 'image',
        maxDimension: 800,
      });

      const newAvatarUrl = result.optimizedUrl || result.secureUrl;
      if (!isValidCloudinaryMediaUrl(newAvatarUrl)) {
        throw new Error('Cloudinary did not return a valid media URL');
      }
      onUpdateProfile({ avatarUrl: newAvatarUrl });
      playWinChime();
    } catch (err: any) {
      console.error('Failed to upload avatar to Cloudinary:', err);
      setEditError(formatUploadErrorMessage(err, language === 'hi'));
    } finally {
      setIsUploadingAvatar(false);
      if (avatarFileInputRef.current) {
        avatarFileInputRef.current.value = '';
      }
    }
  };

  const realPostsCount = isGuestProfile ? 0 : Math.max(0, userReels.length);
  const realFollowersCount = isGuestProfile ? 0 : Math.max(0, userProfile.followers || 0);
  const realFollowingCount = isGuestProfile
    ? 0
    : Math.max(
        0,
        userProfile.followingList
          ? userProfile.followingList.length
          : userProfile.following || 0
      );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
      setEditError(t.common.pleaseLogin);
      return;
    }

    const cleanName = editName.trim();
    const cleanUsername = editUsername.trim();
    const cleanBio = editBio.trim();

    if (!cleanName) {
      setEditError(t.profile.editModal.enterNameError);
      return;
    }
    if (cleanUsername.length < 3) {
      setEditError(t.profile.editModal.usernameMin3Error);
      return;
    }
    if (!/^[a-z0-9_]+$/.test(cleanUsername)) {
      setEditError(t.profile.editModal.usernamePatternError);
      return;
    }
    if (cleanUsername.length > 30) {
      setEditError(t.profile.editModal.usernameMax30Error);
      return;
    }

    playClickSound();
    if (onSaveProfileEdit) {
      setIsSavingProfile(true);
      setEditError(null);
      try {
        const result = await onSaveProfileEdit({
          name: cleanName,
          username: cleanUsername,
          bio: cleanBio,
          profileColor: editProfileColor,
        });
        if (!result.success) {
          setEditError(result.error || t.profile.editModal.saveError);
          return;
        }
        setIsEditingProfile(false);
      } finally {
        setIsSavingProfile(false);
      }
      return;
    }

    onUpdateProfile({
      name: cleanName,
      username: cleanUsername,
      bio: cleanBio,
      profileColor: editProfileColor,
    });
    setIsEditingProfile(false);
  };



  const currentReels = isGuestProfile
    ? []
    : activeProfileTab === 'saved'
    ? savedReels
    : userReels;

  return (
    <div className="min-h-full pb-20 select-none bg-black text-white">
      {/* ---------------- 0. TOP MOBILE STATUS BAR (9:41, Cellular, Wifi, 100% Battery) ---------------- */}
      <div className="pt-2 px-5 pb-1 flex items-center justify-between text-white text-xs font-bold tracking-tight select-none">
        <span>9:41</span>
        <div className="flex items-center gap-1.5 text-white">
          <div className="flex items-end gap-0.5 h-3">
            <span className="w-0.5 h-1 bg-white rounded-full" />
            <span className="w-0.5 h-1.5 bg-white rounded-full" />
            <span className="w-0.5 h-2 bg-white rounded-full" />
            <span className="w-0.5 h-2.5 bg-white rounded-full" />
          </div>
          <Wifi size={13} className="text-white stroke-[2.5]" />
          <div className="flex items-center gap-0.5">
            <span className="text-[10px] font-bold">100%</span>
            <Battery size={15} className="text-white fill-white" />
          </div>
        </div>
      </div>

      {/* ---------------- 1. APP HEADER BAR ---------------- */}
      <header className="sticky top-0 z-30 bg-black/95 backdrop-blur-md px-3.5 py-2 border-b border-zinc-900/60 flex items-center justify-between">
        {/* Left: Test Diamonds Pill (only for logged-in users) */}
        {!isGuestProfile ? (
          <button
            onClick={() => {
              playClickSound();
              setShowDiamondsSheet(true);
            }}
            className="flex items-center gap-1.5 bg-[#081524] border border-[#00E5FF]/70 hover:border-[#00E5FF] px-2.5 py-1 rounded-full text-xs font-bold text-white transition-all active:scale-95 shadow-[0_0_10px_rgba(0,229,255,0.25)]"
            title={t.profile.diamondsTitle}
          >
            <span className="text-xs">💎</span>
            <span className="text-[12px]">{diamonds >= 1000 ? `${(diamonds / 1000).toFixed(1).replace('.0', '')}K` : diamonds}</span>
            <span className="text-[10px] text-[#00E5FF] font-semibold">{t.profile.testDiamondsBadgeLabel}</span>
            <span className="text-[#00E5FF] text-xs font-black leading-none ml-0.5">+</span>
          </button>
        ) : (
          <div className="min-w-[64px]" />
        )}

        {/* Center: Crisp Vector Infinity Symbol + "Infinity" */}
        <InfinityLogo size="sm" />

        {/* Right: 👑 Premium pill (if earned), 🔵 Verified badge (if earned), ⚙️ Settings gear */}
        <div className="flex items-center gap-2">
          {!isGuestProfile && badgeStatus.isPremiumActive && (
            <button
              onClick={() => {
                playClickSound();
                setShowMilestoneModal(true);
              }}
              className="flex items-center gap-1 bg-[#1A1406] border border-amber-500/70 hover:border-amber-400 px-2 py-0.5 rounded-lg text-[10px] font-bold text-[#FFD700] transition-all active:scale-95 shadow-[0_0_8px_rgba(255,215,0,0.2)]"
              title={t.profile.premiumTitle}
            >
              <Crown size={11} className="fill-[#FFD700] text-[#FFD700]" />
              <span>{t.profile.premium}</span>
            </button>
          )}

          {!isGuestProfile && badgeStatus.isBlueActive && (
            <button
              onClick={() => {
                playClickSound();
                setShowMilestoneModal(true);
              }}
              className="text-[#0095F6] hover:scale-110 transition-transform active:scale-95"
              title={t.profile.verifiedTitle}
            >
              <CheckCircle2 size={18} className="fill-[#0095F6] text-white" />
            </button>
          )}

          {/* Settings Icon */}
          <button
            onClick={() => {
              playClickSound();
              onOpenSettings();
            }}
            className="text-white hover:text-zinc-300 transition-transform active:scale-90 p-0.5"
            aria-label={t.profile.settingsAria}
          >
            <Settings size={20} className="stroke-[2]" />
          </button>
        </div>
      </header>

      {/* Hidden file input for Avatar selection */}
      <input
        ref={avatarFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAvatarFileSelected}
      />

      {/* ---------------- 2–4. PROFILE HEADER (Gradient strictly behind Profile Photo, Name, Username, Stats & Bio; top-left glow fading to black) ---------------- */}
      <div
        className="profile-header relative overflow-hidden"
        style={{ background: headerGradientTheme.baseGradient }}
      >
        {headerGradientTheme.primaryGlow !== 'none' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -left-8 w-64 h-48 rounded-full blur-2xl opacity-75"
            style={{ background: headerGradientTheme.primaryGlow }}
          />
        )}

        <div className="relative z-10">
          {/* ---------------- 2. PROFILE HERO (Avatar on Left, Name & Handle on Right) ---------------- */}
          <div className="pt-4 pb-4 px-4 flex items-center gap-4 relative">
        {/* Large Clean Profile Avatar (view-only; photo change is inside Edit Profile) */}
        <div className="relative shrink-0">
          <div className="w-20 h-20 rounded-full relative overflow-hidden shadow-lg ring-1 ring-white/10 bg-zinc-900">
            {userProfile.avatarUrl ? (
              <SmartImage
                src={userProfile.avatarUrl}
                alt={userProfile.name || userProfile.username}
                preset="avatar"
                sizes="88px"
                priority
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center">
                <User size={30} className="text-zinc-500" />
              </div>
            )}
            {/* Loading spinner overlay while uploading */}
            {isUploadingAvatar && (
              <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center">
                <Loader2 size={24} className="text-[#00FF88] animate-spin" />
              </div>
            )}
          </div>
          {/* Blue '+' Button (only for logged-in users) — opens Story Gallery Upload directly without altering Profile Photo */}
          {!isGuestProfile && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playClickSound();
                (onOpenStoryGalleryUpload || onOpenStoryCreate)?.();
              }}
              aria-label={t.home.addStoryTitle}
              title={t.home.addStoryTitle}
              className="absolute bottom-0 right-0 w-5 h-5 bg-[#0095F6] text-white rounded-full flex items-center justify-center border-2 border-black font-bold shadow-md hover:bg-[#0070d6] active:scale-90 transition-all cursor-pointer"
            >
              <Plus size={13} strokeWidth={3} />
            </button>
          )}
        </div>

        {/* Name and @username */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="text-white font-extrabold text-lg tracking-tight truncate">
              {isGuestProfile ? t.auth.guestTab : (userProfile.name || userProfile.username)}
            </h1>
            {!isGuestProfile && badgeStatus.isBlueActive && (
              <CheckCircle2 size={16} className="fill-[#0095F6] text-white shrink-0" />
            )}
            {!isGuestProfile && badgeStatus.isPremiumActive && (
              <Crown size={15} className="fill-[#FFD700] text-[#FFD700] shrink-0" />
            )}
          </div>
          <p className="text-zinc-400 text-xs font-medium tracking-tight mt-0.5 truncate">
            @{isGuestProfile ? 'guest' : userProfile.username}
          </p>
        </div>
      </div>

      {/* Guest Mode Alert Banner */}
      {userProfile.isGuest && (
        <div className="mx-4 my-2 p-3 bg-gradient-to-r from-blue-950/60 via-zinc-900 to-black border border-[#0095F6]/40 rounded-2xl flex items-center justify-between">
          <div className="min-w-0 flex-1 mr-2">
            <p className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>{t.profile.guestBannerTitle}</span>
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">
              {t.profile.guestBannerDesc}
            </p>
          </div>
          {onOpenAuth && (
            <button
              onClick={() => {
                playClickSound();
                onOpenAuth();
              }}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#00E5FF] to-[#0095F6] text-black text-xs font-bold shrink-0 active:scale-95 shadow-md"
            >
              {t.profile.loginBtn}
            </button>
          )}
        </div>
      )}

      {/* ---------------- 3. STATS ROW (Posts | Followers | Following | Total Likes) with vertical dividers ---------------- */}
      <div className="px-4 py-3">
        <div className="grid grid-cols-4 divide-x divide-white/[0.12] text-center items-center py-2 bg-transparent border-0 outline-none shadow-none">
          {/* 1. Posts */}
          <div className="flex flex-col items-center px-1">
            <p className="text-white font-black text-sm tracking-tight leading-tight">
              {formatMetricNumber(realPostsCount)}
            </p>
            <p className="text-zinc-400 text-[10px] font-medium tracking-tight mt-0.5">{t.profile.posts}</p>
          </div>

          {/* 2. Followers (Interactive - Real Count) */}
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setShowFollowersModal(true);
            }}
            className="flex flex-col items-center px-1 hover:opacity-80 active:scale-95 transition-transform cursor-pointer group"
            title={t.profile.followersTitle}
          >
            <p className="text-white group-hover:text-[#00FF88] font-black text-sm tracking-tight leading-tight transition-colors">
              {formatMetricNumber(realFollowersCount)}
            </p>
            <p className="text-zinc-400 group-hover:text-zinc-300 text-[10px] font-medium tracking-tight mt-0.5">{t.profile.followers}</p>
          </button>

          {/* 3. Following (Interactive - Real Count) */}
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setShowFollowingModal(true);
            }}
            className="flex flex-col items-center px-1 hover:opacity-80 active:scale-95 transition-transform cursor-pointer group"
            title={t.profile.followingTitle}
          >
            <p className="text-white group-hover:text-[#00FF88] font-black text-sm tracking-tight leading-tight transition-colors">
              {formatMetricNumber(realFollowingCount)}
            </p>
            <p className="text-zinc-400 group-hover:text-zinc-300 text-[10px] font-medium tracking-tight mt-0.5">{t.profile.following}</p>
          </button>

          {/* 4. All Likes (Interactive) */}
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setShowAllLikesModal(true);
            }}
            className="flex flex-col items-center px-1 hover:opacity-80 active:scale-95 transition-transform cursor-pointer group"
            title={`${t.profile.allLikes}: ${totalAllLikes.toLocaleString()}`}
          >
            <p className="text-white group-hover:text-rose-400 font-black text-sm tracking-tight leading-tight transition-colors">
              {formatMetricNumber(totalAllLikes)}
            </p>
            <p className="text-zinc-400 group-hover:text-zinc-300 text-[10px] font-medium tracking-tight mt-0.5">
              {t.profile.allLikes}
            </p>
          </button>
        </div>
      </div>

      {/* ---------------- 4. BIO SECTION ---------------- */}
      {!isGuestProfile && (
        <div className="px-5 pb-3">
          {userProfile.bio?.trim() ? (
            <p className="text-zinc-200 text-xs font-medium leading-relaxed tracking-wide">
              {userProfile.bio}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setEditName(userProfile.name || '');
                setEditUsername(userProfile.username || '');
                setEditBio(userProfile.bio || '');
                setEditProfileColor(userProfile.profileColor || 'green');
                setEditError(null);
                setIsEditingProfile(true);
              }}
              className="text-zinc-500 hover:text-zinc-400 text-xs font-medium tracking-wide italic text-left"
            >
              {t.profile.addBio}
            </button>
          )}
        </div>
      )}

      {/* Guest Edit Alert */}
      {editGuestAlert && (
        <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center justify-between animate-fadeIn">
          <span>{editGuestAlert}</span>
          {onOpenAuth && (
            <button
              type="button"
              onClick={() => {
                setEditGuestAlert(null);
                onOpenAuth();
              }}
              className="px-2.5 py-1 rounded-lg bg-[#00FF88] text-black font-bold text-[11px] active:scale-95"
            >
              {t.common.pleaseLogin}
            </button>
          )}
        </div>
      )}

        </div>
      </div>

      {/* ---------------- 5. ACTION BUTTONS (Edit Profile | Share Profile) — pure Black background ---------------- */}
      <div className="px-4 pb-4 flex gap-2.5 bg-black">
        {/* Edit Profile Button */}
        <button
          onClick={() => {
            playClickSound();
            if (userProfile.isGuest || !userProfile.uid || userProfile.uid === 'guest_user') {
              setEditGuestAlert(t.common.pleaseLogin);
              setTimeout(() => setEditGuestAlert(null), 3500);
              return;
            }
            setEditName(userProfile.name || '');
            setEditUsername(userProfile.username || '');
            setEditBio(userProfile.bio || '');
            setEditProfileColor(userProfile.profileColor || 'green');
            setEditError(null);
            setIsEditingProfile(true);
          }}
          className="flex-1 py-2 px-2 bg-[#0D1520] hover:bg-[#132032] border border-[#00E5FF]/40 hover:border-[#00E5FF] rounded-full text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm"
        >
          <Pen size={13} className="text-white" />
          <span>{t.profile.editProfile}</span>
        </button>

        {/* Share Profile Button */}
        <button
          onClick={() => {
            playClickSound();
            setShowShareModal(true);
          }}
          className="flex-1 py-2 px-2 bg-[#0D1520] hover:bg-[#132032] border border-[#00E5FF]/40 hover:border-[#00E5FF] rounded-full text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm"
        >
          <Share2 size={13} className="text-white" />
          <span>{t.profile.shareProfile}</span>
        </button>
      </div>

      {/* ---------------- 6. TAB SWITCHER (Posts vs Saved) ---------------- */}
      <div className="px-4 pb-3 flex gap-2.5">
        {/* Posts Tab */}
        <button
          onClick={() => {
            playClickSound();
            setActiveProfileTab('posts');
          }}
          className={`flex-1 py-2 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
            activeProfileTab === 'posts'
              ? 'bg-gradient-to-r from-[#00E5FF] to-[#0088FF] text-black shadow-[0_0_15px_rgba(0,229,255,0.4)]'
              : 'bg-[#12161E] border border-zinc-800 text-zinc-300 hover:text-white'
          }`}
        >
          <Grid size={15} className={activeProfileTab === 'posts' ? 'text-black fill-black/20' : 'text-zinc-400'} />
          <span>{t.profile.postsTab}</span>
        </button>

        {/* Saved Tab */}
        <button
          onClick={() => {
            playClickSound();
            setActiveProfileTab('saved');
          }}
          className={`flex-1 py-2 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
            activeProfileTab === 'saved'
              ? 'bg-gradient-to-r from-[#00E5FF] to-[#0088FF] text-black shadow-[0_0_15px_rgba(0,229,255,0.4)]'
              : 'bg-[#12161E] border border-zinc-800 text-zinc-300 hover:text-white'
          }`}
        >
          <Bookmark size={15} className={activeProfileTab === 'saved' ? 'text-black' : 'text-zinc-400'} />
          <span>{t.profile.savedTab}</span>
        </button>
      </div>

      {/* ---------------- 7. HIGHLIGHTS TRAY ---------------- */}
      <div className="px-3 pb-4 pt-1 overflow-x-auto no-scrollbar flex items-center gap-3">
        {!isGuestProfile && (
          <div
            onClick={handleOpenCreateHighlightModal}
            className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
          >
            <div className="relative w-15 h-15 rounded-full p-[2px] bg-zinc-800 border border-zinc-700 flex items-center justify-center group-hover:border-[#00FF88] transition-colors">
              <Plus size={22} className="text-zinc-400 group-hover:text-[#00FF88]" />
            </div>
            <span className="text-[11px] text-zinc-300 font-medium tracking-tight text-center truncate w-16 group-hover:text-white">
              {t.profile.newHighlight}
            </span>
          </div>
        )}

        {(userProfile.highlights || []).map((h) => {
          const isVideoCover =
            h.coverType === 'video' || h.slides?.[0]?.mediaType === 'video';
          const rawVideoPoster = h.slides?.[0]?.cloudinary?.thumbnailUrl;
          const derivedVideoPoster = isVideoCover
            ? rawVideoPoster ||
              (h.slides?.[0]?.mediaUrl
                ? getCloudinaryVideoThumbnailUrl(h.slides[0].mediaUrl)
                : undefined) ||
              (h.image && h.image.includes('res.cloudinary.com')
                ? getCloudinaryVideoThumbnailUrl(h.image) ||
                  (!h.image.includes('/video/upload/') ? h.image : undefined)
                : undefined)
            : undefined;
          const videoPosterUrl = derivedVideoPoster;

          return (
            <div
              key={h.id}
              onClick={() => handleOpenHighlight(h)}
              className="flex flex-col items-center gap-1 shrink-0 cursor-pointer group"
            >
              <div
                className="relative w-15 h-15 rounded-full p-[2px]"
                style={{ background: activeThemeHex }}
              >
                {h.image ? (
                  isVideoCover ? (
                    videoPosterUrl ? (
                      <SmartImage
                        src={videoPosterUrl}
                        alt={h.title}
                        preset="avatar"
                        sizes="64px"
                        className="w-full h-full rounded-full object-cover border border-black"
                      />
                    ) : (
                      <video
                        src={h.image}
                        muted
                        playsInline
                        preload="none"
                        className="w-full h-full rounded-full object-cover border border-black"
                      />
                    )
                  ) : (
                    <SmartImage
                      src={h.image}
                      alt={h.title}
                      preset="avatar"
                      sizes="64px"
                      className="w-full h-full rounded-full object-cover border border-black"
                    />
                  )
                ) : (
                  <div className="w-full h-full rounded-full bg-zinc-900 border border-black flex items-center justify-center">
                    <User size={20} className="text-zinc-500" />
                  </div>
                )}
              </div>
              <span className="text-[11px] text-zinc-300 font-medium tracking-tight text-center truncate w-16 group-hover:text-white">
                {h.title}
              </span>
            </div>
          );
        })}
      </div>

      {highlightNotice && (
        <div className="mx-3 mb-3 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 text-center animate-fadeIn">
          {highlightNotice}
        </div>
      )}

      {/* ---------------- 8. THREE-COLUMN VIDEO GRID (Tight 1px Zero-Margin Instagram Layout) ---------------- */}
      <div className="px-0 pt-0.5 pb-4">
        {currentReels.length > 0 ? (
          <div className="grid grid-cols-3 gap-[1px] bg-black">
            {currentReels.map((reel) => (
              <div
                key={reel.id}
                onClick={() => {
                  playClickSound();
                  onSelectReel(reel);
                }}
                className="feed-grid-item group relative aspect-[3/4] overflow-hidden bg-zinc-950 cursor-pointer select-none active:opacity-90 transition-opacity"
              >
                {/* Thumbnail Image */}
                <SmartImage
                  src={reel.posterUrl || reel.videoUrl}
                  alt={reel.title}
                  preset="grid"
                  sizes="(max-width: 480px) 34vw, 180px"
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-102"
                />

                {/* Subtle vignette gradient */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />

                {/* Top-Right: Three vertical dots menu icon (⋮) */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    playClickSound();
                    onSelectReel(reel);
                  }}
                  className="absolute top-1.5 right-1.5 z-10 p-0.5 text-white/90 hover:text-white transition-opacity"
                  aria-label={t.home.optionsAria}
                >
                  <MoreVertical size={13} className="drop-shadow-md" />
                </button>

                {/* Bottom-Left: Eye icon (👁) + View count */}
                <div className="absolute bottom-1.5 left-2 z-10 flex items-center gap-1 text-white text-[11px] font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] select-none pointer-events-none">
                  <Eye size={12} className="stroke-[2.5] text-white shrink-0" />
                  <span>{reel.views}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center text-zinc-500 text-xs">
            {t.profile.noPostsInTab}
          </div>
        )}
      </div>

      {/* ---------------- 9. MODALS ---------------- */}

      {/* Edit Profile Modal */}
      {isEditingProfile && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-4 shadow-2xl animate-scaleUp">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="text-sm font-bold text-white">{t.profile.editModal.title}</h3>
              <button
                onClick={() => {
                  if (!isSavingProfile) setIsEditingProfile(false);
                }}
                className="text-zinc-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-3 space-y-3">
              {/* Photo Change Button */}
              <div className="flex flex-col items-center justify-center py-1">
                <div
                  onClick={() => avatarFileInputRef.current?.click()}
                  className="relative cursor-pointer group"
                  title={t.profile.editModal.changePhoto}
                >
                  <div className="w-18 h-18 rounded-full p-[2px] bg-gradient-to-tr from-[#00FF88] via-[#00E5FF] to-[#3B82F6] overflow-hidden">
                    {userProfile.avatarUrl ? (
                      <SmartImage
                        src={userProfile.avatarUrl}
                        alt="Avatar"
                        preset="avatar"
                        sizes="76px"
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center">
                        <User size={24} className="text-zinc-500" />
                      </div>
                    )}
                  </div>
                  <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity">
                    {isUploadingAvatar ? (
                      <Loader2 size={20} className="text-[#00FF88] animate-spin" />
                    ) : (
                      <Camera size={20} className="text-white drop-shadow" />
                    )}
                  </div>
                  <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-[#0088FF] text-white rounded-full flex items-center justify-center border border-black font-bold shadow-md">
                    <Plus size={12} strokeWidth={3} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => avatarFileInputRef.current?.click()}
                  className="mt-1.5 text-xs font-bold text-[#00E5FF] hover:underline"
                >
                  {isUploadingAvatar ? t.profile.editModal.uploadingPhoto : t.profile.editModal.changePhoto}
                </button>
              </div>

              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                  {editError}
                </div>
              )}

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                  {t.profile.editModal.nameLabel}
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => {
                    setEditName(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  maxLength={50}
                  placeholder={t.profile.editModal.namePlaceholder}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00E5FF]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                  {t.profile.editModal.usernameLabel}
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => {
                    setEditUsername(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={30}
                  placeholder="example_123"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00E5FF]"
                />
                <p className="text-[10px] text-zinc-500 mt-1">
                  {t.profile.editModal.usernameHint}
                </p>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                  {t.profile.editModal.bioLabel}
                </label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => {
                    setEditBio(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  maxLength={200}
                  placeholder={t.profile.editModal.bioPlaceholder}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00E5FF] resize-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                  {t.profile.editModal.profileColorLabel}
                </label>
                <div className="flex items-center gap-3 py-1">
                  <button
                    type="button"
                    onClick={() => setEditProfileColor('green')}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                      editProfileColor === 'green'
                        ? 'bg-[#00FF88]/20 border-[#00FF88] text-[#00FF88]'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-[#00FF88]" />
                    <span>{t.profile.editModal.greenColor}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditProfileColor('pink')}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                      editProfileColor === 'pink'
                        ? 'bg-[#EC4899]/20 border-[#EC4899] text-[#EC4899]'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-[#EC4899]" />
                    <span>{t.profile.editModal.pinkColor}</span>
                  </button>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="flex-1 py-2 bg-gradient-to-r from-[#00E5FF] to-[#0088FF] text-black font-bold text-xs rounded-lg active:scale-95 disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>{t.profile.editModal.savingBtn}</span>
                    </>
                  ) : (
                    <span>{t.profile.editModal.saveBtn}</span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={() => setIsEditingProfile(false)}
                  className="px-4 py-2 border border-zinc-800 text-zinc-400 text-xs rounded-lg hover:text-white disabled:opacity-50"
                >
                  {t.profile.editModal.cancelBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Share Profile Modal (WhatsApp, Facebook, Instagram, Telegram, X & More) */}
      {showShareModal && (() => {
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://infinity.app';
        const activeRefValue =
          !isGuestProfile && userProfile.referralCode
            ? userProfile.referralCode
            : userProfile.username;
        const profileShareUrl = `${baseUrl}/?ref=${encodeURIComponent(activeRefValue)}`;
        const codeLine =
          !isGuestProfile && userProfile.referralCode
            ? `\n${t.profile.shareModal.inviteCode(userProfile.referralCode)}`
            : '';
        const shareMessage = `${t.profile.shareModal.referralShareMsg}${codeLine}\n${profileShareUrl}`;
        const encodedUrl = encodeURIComponent(profileShareUrl);
        const encodedText = encodeURIComponent(shareMessage);

        const triggerShareFeedback = async (platformLabel: string) => {
          playClickSound();
          try {
            if (navigator.clipboard) {
              await navigator.clipboard.writeText(shareMessage);
            }
          } catch {
            // ignore clipboard errors
          }
          setShareToast(t.profile.shareModal.linkReadyToast(platformLabel));
          setTimeout(() => setShareToast(null), 2800);
        };

        const handleCopyProfileLink = async () => {
          playClickSound();
          try {
            if (navigator.clipboard) {
              await navigator.clipboard.writeText(profileShareUrl);
            }
          } catch {
            // ignore
          }
          setCopiedProfileLink(true);
          setShareToast(t.profile.shareModal.linkCopiedToast);
          setTimeout(() => {
            setCopiedProfileLink(false);
            setShareToast(null);
          }, 2500);
        };

        const handleCopyReferralCodeOnly = async () => {
          if (!userProfile.referralCode) return;
          playClickSound();
          try {
            if (navigator.clipboard) {
              await navigator.clipboard.writeText(userProfile.referralCode);
            }
          } catch {
            // ignore
          }
          setCopiedCode(true);
          setShareToast(t.profile.shareModal.codeCopiedToast);
          setTimeout(() => {
            setCopiedCode(false);
            setShareToast(null);
          }, 2500);
        };

        const handleNativeSystemShare = async () => {
          playClickSound();
          if (typeof navigator !== 'undefined' && navigator.share) {
            try {
              await navigator.share({
                title: t.profile.shareModal.shareTitle(userProfile.username),
                text: shareMessage,
                url: profileShareUrl,
              });
              setShareToast(t.profile.shareModal.profileSharedToast);
              setTimeout(() => setShareToast(null), 2500);
              return;
            } catch {
              // user cancelled or fallback to copy
            }
          }
          await handleCopyProfileLink();
        };

        return (
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 select-none"
            onClick={() => setShowShareModal(false)}
          >
            <div
              className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-4 shadow-2xl space-y-4 animate-slideUp"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drag indicator on mobile */}
              <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Share2 size={16} className="text-[#00E5FF]" />
                  <h3 className="text-sm font-extrabold text-white">
                    {t.profile.shareModal.title}
                  </h3>
                </div>
                <button
                  onClick={() => setShowShareModal(false)}
                  className="w-7 h-7 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                  aria-label={t.common.close}
                >
                  <X size={15} />
                </button>
              </div>

              {/* Toast Banner */}
              {shareToast && (
                <div className="py-1.5 px-3 rounded-xl bg-[#00FF88] text-black text-xs font-bold text-center shadow-md animate-fadeIn">
                  {shareToast}
                </div>
              )}

              {/* Profile Promo Preview Card */}
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-zinc-900/90 border border-zinc-800">
                {userProfile.avatarUrl ? (
                  <SmartImage
                    src={userProfile.avatarUrl}
                    alt={userProfile.username}
                    preset="avatar"
                    sizes="48px"
                    className="w-11 h-11 rounded-full object-cover ring-2 ring-[#00E5FF]"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-zinc-800 flex items-center justify-center ring-2 ring-[#00E5FF]">
                    <User size={20} className="text-zinc-400" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-bold text-white truncate">
                      @{isGuestProfile ? 'guest' : userProfile.username}
                    </span>
                    {!isGuestProfile && badgeStatus.isBlueActive && (
                      <CheckCircle2 size={12} className="text-[#0095F6] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {t.profile.shareModal.creatorFollowers(formatMetricNumber(realFollowersCount))}
                  </p>
                </div>
              </div>

              {/* Dedicated 6-Digit Referral Code & Link Box */}
              {!isGuestProfile && userProfile.referralCode && (
                <div className="p-3 rounded-2xl bg-black border border-[#00FF88]/35 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] text-zinc-400 font-semibold">
                        {t.profile.shareModal.referralCodeBoxLabel}
                      </p>
                      <p className="text-lg font-black font-mono tracking-widest text-[#00FF88]">
                        {userProfile.referralCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyReferralCodeOnly}
                      className="px-3 py-1.5 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black text-xs font-extrabold flex items-center gap-1.5 active:scale-95 transition-all"
                    >
                      {copiedCode ? <Check size={13} className="stroke-[3]" /> : <Copy size={13} />}
                      <span>{copiedCode ? t.profile.shareModal.copied : t.profile.shareModal.copyCode}</span>
                    </button>
                  </div>
                  <p className="text-[10px] font-mono text-zinc-400 truncate border-t border-zinc-800 pt-1.5">
                    {profileShareUrl}
                  </p>
                </div>
              )}

              {/* Social Apps Grid */}
              <div>
                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-2.5 px-1">
                  {t.profile.shareModal.shareHeading}
                </span>

                <div className="grid grid-cols-4 gap-2.5 text-center">
                  {/* 1. Facebook */}
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodeURIComponent(shareMessage)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerShareFeedback('Facebook')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#1877F2] flex items-center justify-center text-white shadow-[0_2px_10px_rgba(24,119,242,0.4)] group-hover:scale-105 transition-transform">
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                      </svg>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">Facebook</span>
                  </a>

                  {/* 2. WhatsApp */}
                  <a
                    href={`https://wa.me/?text=${encodedText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerShareFeedback('WhatsApp')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#25D366] flex items-center justify-center text-white shadow-[0_2px_10px_rgba(37,211,102,0.4)] group-hover:scale-105 transition-transform">
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0012.04 2zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.17 8.17 0 01-1.25-4.38c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 012.41 5.82c0 4.54-3.7 8.24-8.23 8.24zm4.52-6.17c-.25-.12-1.47-.72-1.7-.8-.23-.09-.39-.12-.56.12-.17.25-.64.8-.79.97-.15.17-.29.2-.54.07-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.15-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.49-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.57.12.17 1.76 2.68 4.25 3.76.59.26 1.06.41 1.42.53.6.19 1.14.16 1.57.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.15-1.18-.06-.11-.23-.17-.48-.3z" />
                      </svg>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">WhatsApp</span>
                  </a>

                  {/* 3. Telegram */}
                  <a
                    href={`https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareMessage)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerShareFeedback('Telegram')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#229ED9] flex items-center justify-center text-white shadow-[0_2px_10px_rgba(34,158,217,0.4)] group-hover:scale-105 transition-transform">
                      <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
                      </svg>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">Telegram</span>
                  </a>

                  {/* 4. Instagram */}
                  <button
                    type="button"
                    onClick={() => triggerShareFeedback('Instagram Bio / Story')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group"
                  >
                    <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#FFDC80] via-[#FD1D1D] to-[#833AB4] flex items-center justify-center text-white shadow-[0_2px_10px_rgba(253,29,29,0.35)] group-hover:scale-105 transition-transform">
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                      </svg>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">Instagram</span>
                  </button>

                  {/* 5. X (Twitter) */}
                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareMessage)}&url=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerShareFeedback('X (Twitter)')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group"
                  >
                    <div className="w-11 h-11 rounded-full bg-black border border-zinc-700 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform">
                      <span className="font-extrabold text-base font-sans">𝕏</span>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">X (Twitter)</span>
                  </a>

                  {/* 6. Copy Link */}
                  <button
                    type="button"
                    onClick={handleCopyProfileLink}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group"
                  >
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shadow-md group-hover:scale-105 ${
                        copiedProfileLink
                          ? 'bg-[#00FF88] text-black shadow-[0_2px_10px_rgba(0,255,136,0.4)]'
                          : 'bg-zinc-800 text-white hover:bg-zinc-700'
                      }`}
                    >
                      {copiedProfileLink ? <Check size={20} className="stroke-[3]" /> : <Copy size={18} />}
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">
                      {copiedProfileLink ? t.profile.shareModal.copied : t.profile.shareModal.copyLink}
                    </span>
                  </button>

                  {/* 7. More Apps (Native Share) */}
                  <button
                    type="button"
                    onClick={handleNativeSystemShare}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 active:scale-95 transition-all group col-span-2"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#00E5FF]/15 border border-[#00E5FF]/40 flex items-center justify-center text-[#00E5FF] group-hover:scale-105 transition-transform">
                      <ExternalLink size={19} />
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-200">
                      {t.profile.shareModal.moreApps}
                    </span>
                  </button>
                </div>
              </div>

              {/* Close Footer */}
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-300 transition-colors"
              >
                {t.profile.shareModal.close}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Monetization / VIP Status Modal */}
      {showMonetizationModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3 animate-scaleUp">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-amber-400 font-bold text-sm">
                <Crown size={16} className="fill-amber-400" />
                <span>{t.profile.vipStatusModal.title}</span>
              </div>
              <button
                onClick={() => setShowMonetizationModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-3 bg-zinc-900 rounded-xl border border-zinc-800 space-y-1.5 text-xs text-zinc-300">
              <p className="font-bold text-white">{t.profile.vipStatusModal.heading}</p>
              <p>{t.profile.vipStatusModal.bullet1}</p>
              <p>{t.profile.vipStatusModal.bullet2}</p>
              <p>{t.profile.vipStatusModal.bullet3}</p>
            </div>
            <button
              onClick={() => setShowMonetizationModal(false)}
              className="w-full py-2 bg-[#FFD700] text-black text-xs font-bold rounded-lg"
            >
              {t.profile.vipStatusModal.doneBtn}
            </button>
          </div>
        </div>
      )}

      {/* Real Firebase Following Modal */}
      <FollowListModal
        isOpen={showFollowingModal}
        mode="following"
        targetUid={userProfile.uid}
        targetUsername={userProfile.username}
        targetIsPrivate={Boolean(userProfile.isPrivate)}
        totalCount={realFollowingCount}
        currentUserProfile={userProfile}
        blockedUsernames={blockedUsernames}
        blockedByUsernames={blockedByUsernames}
        sentFollowRequestUsernames={sentFollowRequestUsernames}
        onClose={() => setShowFollowingModal(false)}
        onToggleFollow={onToggleFollow}
        onSelectUser={(user) => {
          setShowFollowingModal(false);
          onOpenUserProfile?.(user);
        }}
      />

      {/* Real Firebase Followers Modal */}
      <FollowListModal
        isOpen={showFollowersModal}
        mode="followers"
        targetUid={userProfile.uid}
        targetUsername={userProfile.username}
        targetIsPrivate={Boolean(userProfile.isPrivate)}
        totalCount={realFollowersCount}
        currentUserProfile={userProfile}
        blockedUsernames={blockedUsernames}
        blockedByUsernames={blockedByUsernames}
        sentFollowRequestUsernames={sentFollowRequestUsernames}
        onClose={() => setShowFollowersModal(false)}
        onToggleFollow={onToggleFollow}
        onRemoveFollower={onRemoveFollower}
        onSelectUser={(user) => {
          setShowFollowersModal(false);
          onOpenUserProfile?.(user);
        }}
      />

      {/* All Likes Modal */}
      {showAllLikesModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 select-none"
          onClick={() => setShowAllLikesModal(false)}
        >
          <div
            className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl flex flex-col shadow-2xl overflow-hidden max-h-[600px] animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-zinc-800/80 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Heart size={17} className="text-rose-500 fill-rose-500" />
                <h3 className="text-sm font-bold text-white">{t.profile.allLikesModal.title}</h3>
              </div>
              <button
                onClick={() => {
                  playClickSound();
                  setShowAllLikesModal(false);
                }}
                className="text-zinc-400 hover:text-white p-1 rounded-full hover:bg-zinc-800 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Big Total Likes Summary */}
            <div className="p-4 border-b border-zinc-800/70 bg-gradient-to-br from-rose-950/35 via-[#13161C] to-black text-center shrink-0">
              <div className="inline-flex items-center justify-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[11px] font-semibold mb-1.5">
                <Heart size={12} className="fill-rose-400 text-rose-400" />
                <span>{t.profile.allLikesModal.totalLikesPill}</span>
              </div>
              <p className="text-4xl font-black text-white tracking-tight">
                {formatMetricNumber(totalAllLikes)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                {totalAllLikes >= 1000
                  ? t.profile.allLikesModal.totalSummaryLarge(
                      totalAllLikes.toLocaleString(),
                      allLikesList.length
                    )
                  : t.profile.allLikesModal.totalSummarySmall(allLikesList.length)}
              </p>
            </div>

            {/* Per-Reel Likes Breakdown (Highest First) */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {totalAllLikes === 0 && (
                <div className="py-6 px-4 text-center rounded-xl bg-zinc-900/60 border border-zinc-800/80 space-y-1.5">
                  <Heart size={24} className="text-zinc-600 mx-auto" />
                  <p className="text-xs font-bold text-zinc-200">
                    {t.profile.allLikesModal.emptyState}
                  </p>
                </div>
              )}

              {allLikesList.length > 0 && (
                <div className="space-y-1.5">
                  {allLikesList.map((item, idx) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => {
                        if (!item.reel) return;
                        playClickSound();
                        setShowAllLikesModal(false);
                        onSelectReel(item.reel);
                      }}
                      className={`w-full p-2.5 flex items-center justify-between gap-3 rounded-xl bg-zinc-900/70 border border-zinc-800/70 text-left transition-colors ${
                        item.reel ? 'hover:bg-zinc-800/70 cursor-pointer active:scale-[0.99]' : 'cursor-default'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="text-[11px] font-extrabold text-zinc-500 w-5 text-center shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="w-11 h-14 rounded-lg overflow-hidden bg-zinc-800 shrink-0">
                          {item.posterUrl ? (
                            <SmartImage
                              src={item.posterUrl}
                              alt={item.title}
                              preset="thumb"
                              sizes="60px"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-500">
                              <Heart size={14} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">
                            {item.title || (item.mediaType === 'post' ? t.common.post : t.common.reel)}
                          </p>
                          <p className="text-[10px] text-zinc-400 mt-0.5">
                            {item.mediaType === 'post' ? t.common.post : t.common.reel}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/10 border border-rose-500/25 shrink-0">
                        <Heart size={12} className="text-rose-500 fill-rose-500" />
                        <span className="text-xs font-extrabold text-white">
                          {formatMetricNumber(item.likesCount)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- 10. DIAMONDS WALLET & REWARDS BOTTOM SHEET ---------------- */}
      {!isGuestProfile && showDiamondsSheet && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end justify-center animate-fadeIn select-none">
          <div className="w-full max-w-sm bg-[#16181C] border-t border-zinc-800 rounded-t-3xl p-5 shadow-2xl animate-slideUp max-h-[85vh] overflow-y-auto space-y-4">
            {/* Grab handle */}
            <div className="w-12 h-1 bg-zinc-700 rounded-full mx-auto -mt-1 mb-2" />

            <div className="flex items-center justify-between pb-2 border-b border-zinc-800/80">
              <div className="flex items-center gap-2">
                <span className="text-xl">💎</span>
                <h3 className="text-base font-extrabold text-white">{t.profile.diamondsSheet.title}</h3>
              </div>
              <button
                onClick={() => {
                  playClickSound();
                  setShowDiamondsSheet(false);
                }}
                className="p-1 text-zinc-400 hover:text-white rounded-full"
              >
                <X size={18} />
              </button>
            </div>

            {/* Big Balance Card */}
            <div className="p-4 bg-gradient-to-br from-[#081524] via-[#0b2138] to-[#040d18] border border-[#00E5FF]/60 rounded-2xl shadow-[0_0_20px_rgba(0,229,255,0.2)] flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-[#00E5FF]">{t.profile.diamondsSheet.currentDiamonds}</p>
                <p className="text-3xl font-black text-white mt-0.5 tracking-tight flex items-center gap-2">
                  <span>{diamonds.toLocaleString()}</span>
                  <span className="text-xl">💎</span>
                </p>
                <p className="text-[11px] text-zinc-300 mt-1.5 leading-relaxed">
                  {t.profile.diamondsSheet.comingSoonNote}
                </p>
              </div>
              <div className="w-14 h-14 rounded-2xl bg-[#00E5FF]/10 border border-[#00E5FF]/30 flex items-center justify-center text-3xl">
                💎
              </div>
            </div>

            {/* Quick Actions: Lucky Spin & Referral */}
            <div className="space-y-2.5">
              {/* Lucky Spin Button */}
              <button
                onClick={() => {
                  playClickSound();
                  setShowDiamondsSheet(false);
                  onOpenSpin?.();
                }}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-[#FFD700] text-black font-extrabold text-xs flex items-center justify-between active:scale-98 transition-all shadow-[0_0_15px_rgba(255,215,0,0.3)]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-lg">🎰</span>
                  <div className="text-left">
                    <p className="font-black text-xs leading-tight">{t.profile.diamondsSheet.luckySpinTitle}</p>
                    <p className="text-[10px] text-zinc-900 font-semibold">{t.profile.diamondsSheet.luckySpinSub}</p>
                  </div>
                </div>
                <span className="text-xs font-black">{t.profile.diamondsSheet.spinNow}</span>
              </button>

              {/* Earn via Referral Button */}
              <div className="p-3.5 bg-zinc-900/90 rounded-xl border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Gift size={16} className="text-[#00FF88]" />
                    <span className="text-xs font-bold text-white">{t.profile.diamondsSheet.earnReferralTitle}</span>
                  </div>
                  <span className="text-[10px] bg-emerald-500/20 text-[#00FF88] px-2 py-0.5 rounded-full font-bold">
                    {t.profile.diamondsSheet.perFriendBadge}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  {t.profile.diamondsSheet.earnReferralDesc}
                </p>
                <div className="pt-1">
                  <button
                    onClick={() => {
                      playClickSound();
                      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinity.app';
                      const refVal = userProfile.referralCode || userProfile.username || '';
                      const refUrl = refVal
                        ? `${origin}/?ref=${encodeURIComponent(refVal)}`
                        : origin;
                      navigator.clipboard?.writeText(refUrl);
                      setCopiedReferral(true);
                      setTimeout(() => setCopiedReferral(false), 2000);
                    }}
                    className="w-full py-2.5 rounded-lg border border-zinc-700 bg-zinc-800 text-xs font-semibold text-zinc-200 hover:text-white flex items-center justify-center gap-1.5"
                  >
                    <Copy size={13} />
                    <span>{copiedReferral ? t.profile.diamondsSheet.copiedBtn : t.profile.diamondsSheet.copyLinkBtn}</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              onClick={() => {
                playClickSound();
                setShowDiamondsSheet(false);
              }}
              className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-750 text-white text-xs font-bold rounded-xl"
            >
              {t.profile.diamondsSheet.closeBtn}
            </button>
          </div>
        </div>
      )}

      {/* ---------------- 11. BLUE TICK & PREMIUM MILESTONE MODAL ---------------- */}
      {showMilestoneModal && (() => {
        const blueReq = Math.max(1, rewardsConfig.blueBadgeReferralsRequired);
        const premReq = Math.max(1, rewardsConfig.premiumBadgeReferralsRequired);
        const currentRefs = Math.max(0, userProfile.successfulReferrals || 0);

        return (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn select-none">
            <div className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 shadow-2xl animate-scaleUp space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <Crown size={18} className="text-[#FFD700]" />
                  <h3 className="text-sm font-bold text-white">{t.profile.milestoneModal.title}</h3>
                </div>
                <button
                  onClick={() => {
                    playClickSound();
                    setShowMilestoneModal(false);
                  }}
                  className="text-zinc-400 hover:text-white p-1"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Blue Tick Milestone */}
              <div className="p-3.5 bg-gradient-to-r from-blue-950/50 via-zinc-900 to-black border border-[#0095F6]/40 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={18} className="fill-[#0095F6] text-white" />
                    <span className="text-xs font-bold text-white">{t.profile.milestoneModal.blueTickTitle}</span>
                  </div>
                  <span className="text-[10px] font-bold bg-[#0095F6]/20 text-[#0095F6] px-2 py-0.5 rounded-full">
                    {badgeStatus.isBlueActive
                      ? t.settings.badgesRewardsModal.remainingDaysLabel(badgeStatus.blueRemainingDays)
                      : t.profile.milestoneModal.completedOf(Math.min(currentRefs, blueReq), blueReq)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-blue-200 font-semibold leading-relaxed">
                    {t.profile.milestoneModal.blueTickRule}
                  </p>
                  <span className="text-[9px] bg-blue-500/20 text-[#0095F6] px-2 py-0.5 rounded-full font-bold">
                    {t.profile.milestoneModal.validity31Days}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  {t.profile.milestoneModal.blueTickDesc}
                </p>
                <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#0095F6] h-full rounded-full transition-all duration-500"
                    style={{ width: `${badgeStatus.isBlueActive ? 100 : Math.min((currentRefs / blueReq) * 100, 100)}%` }}
                  />
                </div>
              </div>

              {/* Premium Milestone */}
              <div className="p-3.5 bg-gradient-to-r from-amber-950/50 via-zinc-900 to-black border border-amber-500/50 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Crown size={18} className="fill-[#FFD700] text-[#FFD700]" />
                    <span className="text-xs font-bold text-white">{t.profile.milestoneModal.vipTitle}</span>
                  </div>
                  <span className="text-[10px] font-bold bg-amber-500/20 text-[#FFD700] px-2 py-0.5 rounded-full">
                    {badgeStatus.isPremiumActive
                      ? t.settings.badgesRewardsModal.remainingDaysLabel(badgeStatus.premiumRemainingDays)
                      : t.profile.milestoneModal.completedOf(Math.min(currentRefs, premReq), premReq)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-amber-200 font-semibold leading-relaxed">
                    {t.profile.milestoneModal.vipRule}
                  </p>
                  <span className="text-[9px] bg-amber-500/20 text-[#FFD700] px-2 py-0.5 rounded-full font-bold">
                    {t.profile.milestoneModal.validity31Days}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  {t.profile.milestoneModal.vipDesc}
                </p>
                <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-amber-500 to-[#FFD700] h-full rounded-full transition-all duration-500"
                    style={{ width: `${badgeStatus.isPremiumActive ? 100 : Math.min((currentRefs / premReq) * 100, 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {onOpenBadgesRewards && (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowMilestoneModal(false);
                      onOpenBadgesRewards();
                    }}
                    className="w-full py-2.5 bg-[#00FF88] hover:bg-[#00e57a] text-black text-xs font-extrabold rounded-xl active:scale-95 transition-all"
                  >
                    {t.profile.milestoneModal.openRewardsBtn}
                  </button>
                )}
                <button
                  onClick={() => setShowMilestoneModal(false)}
                  className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl"
                >
                  {t.profile.milestoneModal.closeBtn}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ---------------- 12. CREATE HIGHLIGHT MODAL (SELECT FROM UPLOADED STORIES) ---------------- */}
      {showCreateHighlightModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn select-none">
          <form
            onSubmit={handleCreateHighlight}
            className="w-full max-w-sm bg-[#16181C] border border-zinc-800 rounded-2xl p-5 shadow-2xl animate-scaleUp space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-[#00FF88]" />
                <h3 className="text-sm font-bold text-white">
                  {t.profile.highlightModal.createTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  cleanupHighlightGalleryTemp();
                  setShowCreateHighlightModal(false);
                }}
                className="text-zinc-400 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300 block">
                {t.profile.highlightModal.nameLabel}
              </label>
              <input
                type="text"
                value={highlightTitle}
                onChange={(e) => setHighlightTitle(e.target.value)}
                maxLength={24}
                placeholder={t.profile.highlightModal.namePlaceholder}
                className="w-full bg-zinc-900 border border-zinc-800 focus:border-[#00FF88] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none transition-colors"
              />
            </div>

            <input
              ref={highlightGalleryInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handleHighlightGallerySelect}
              className="hidden"
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300">
                  {t.profile.highlightModal.selectStoriesOrGalleryLabel}
                </span>
                {selectedHighlightSlideIds.length > 0 && (
                  <span className="text-[11px] font-bold text-[#00FF88]">
                    {t.profile.highlightModal.selectedCount(selectedHighlightSlideIds.length)}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isValidatingHighlightMedia || isSavingHighlight}
                onClick={() => {
                  playClickSound();
                  highlightGalleryInputRef.current?.click();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-[#00FF88]/70 text-xs font-bold text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {isValidatingHighlightMedia ? (
                  <>
                    <Loader2 size={14} className="text-[#00FF88] animate-spin" />
                    <span>{t.profile.highlightModal.galleryChecking}</span>
                  </>
                ) : (
                  <>
                    <ImagePlus size={14} className="text-[#00FF88]" />
                    <span>{t.profile.highlightModal.addFromGalleryBtn}</span>
                  </>
                )}
              </button>

              {loadingHighlightStories ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 bg-zinc-900/60 border border-zinc-800 rounded-xl">
                  <Loader2 size={20} className="text-[#00FF88] animate-spin" />
                  <span className="text-xs text-zinc-400">
                    {t.profile.highlightModal.loadingStories}
                  </span>
                </div>
              ) : availableHighlightStories.length === 0 ? (
                <div className="py-6 px-4 flex flex-col items-center text-center gap-2.5 bg-zinc-900/60 border border-zinc-800 rounded-xl">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center">
                    <Film size={18} className="text-zinc-400" />
                  </div>
                  <p className="text-xs font-bold text-white">
                    {t.profile.highlightModal.noStoriesTitle}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {t.profile.highlightModal.noStoriesDesc}
                  </p>
                  {onOpenStoryCreate && (
                    <button
                      type="button"
                      onClick={() => {
                        playClickSound();
                        cleanupHighlightGalleryTemp();
                        setShowCreateHighlightModal(false);
                        onOpenStoryCreate();
                      }}
                      className="mt-1 px-4 py-2 rounded-xl bg-[#00FF88] text-black text-xs font-bold hover:opacity-90 transition-opacity"
                    >
                      {t.profile.highlightModal.addStoryBtn}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-0.5">
                  {availableHighlightStories.map((slide) => {
                    const selectedIdx = selectedHighlightSlideIds.indexOf(slide.id);
                    const isSelected = selectedIdx >= 0;
                    const thumbUrl = slide.cloudinary?.thumbnailUrl;

                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => handleToggleHighlightSlide(slide.id)}
                        className={`relative aspect-[9/14] rounded-xl overflow-hidden bg-zinc-900 border transition-all text-left ${
                          isSelected
                            ? 'border-[#00FF88] ring-2 ring-[#00FF88]/70'
                            : 'border-zinc-800 hover:border-zinc-600'
                        }`}
                      >
                        {slide.mediaType === 'video' ? (
                          (() => {
                            const resolvedThumb =
                              thumbUrl ||
                              getCloudinaryVideoThumbnailUrl(slide.mediaUrl);
                            return resolvedThumb ? (
                              <SmartImage
                                src={resolvedThumb}
                                alt={slide.caption || 'Story'}
                                preset="thumb"
                                sizes="120px"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <video
                                src={slide.mediaUrl}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-cover"
                              />
                            );
                          })()
                        ) : (
                          <SmartImage
                            src={slide.mediaUrl}
                            alt={slide.caption || 'Story'}
                            preset="thumb"
                            sizes="120px"
                            className="w-full h-full object-cover"
                          />
                        )}

                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 pointer-events-none" />

                        {/* Selection badge */}
                        <div
                          className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold transition-colors ${
                            isSelected
                              ? 'bg-[#00FF88] text-black'
                              : 'bg-black/60 border border-white/50 text-transparent'
                          }`}
                        >
                          {isSelected ? selectedIdx + 1 : <Check size={10} />}
                        </div>

                        {/* Video indicator */}
                        {slide.mediaType === 'video' && (
                          <div className="absolute bottom-1.5 left-1.5 px-1.5 h-5 rounded-full bg-black/70 flex items-center gap-1">
                            <Play size={9} className="text-white fill-white" />
                            {typeof slide.duration === 'number' && slide.duration > 5 && (
                              <span className="text-[9px] text-white font-semibold">
                                {slide.duration}s
                              </span>
                            )}
                          </div>
                        )}

                        {slide.caption && (
                          <span
                            className={`absolute bottom-1.5 left-1.5 right-1.5 text-[9px] text-white/90 font-medium truncate ${
                              slide.mediaType === 'video' ? 'pl-10' : ''
                            }`}
                          >
                            {slide.caption}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {highlightUploadProgressText && (
              <div className="flex items-center gap-2 text-xs text-[#00FF88] font-medium">
                <Loader2 size={13} className="animate-spin shrink-0" />
                <span>{highlightUploadProgressText}</span>
              </div>
            )}

            {highlightError && (
              <p className="text-xs text-red-400 font-medium">{highlightError}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isSavingHighlight}
                onClick={() => {
                  playClickSound();
                  cleanupHighlightGalleryTemp();
                  setShowCreateHighlightModal(false);
                }}
                className="flex-1 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-60"
              >
                {t.common.cancel}
              </button>
              {availableHighlightStories.length > 0 && (
                <button
                  type="submit"
                  disabled={isSavingHighlight || isValidatingHighlightMedia}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-opacity disabled:opacity-60 ${
                    selectedHighlightSlideIds.length > 0
                      ? 'bg-[#00FF88] text-black hover:opacity-90'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {isSavingHighlight
                    ? t.profile.highlightModal.savingBtn
                    : t.profile.highlightModal.createBtn}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* ---------------- 13. HIGHLIGHT STORY VIEWER ---------------- */}
      <StoryViewerModal
        stories={activeHighlightStory ? [activeHighlightStory] : []}
        initialStoryIndex={0}
        isOpen={Boolean(activeHighlightStory)}
        onClose={() => setActiveHighlightStory(null)}
        currentUserUid={userProfile.uid}
        currentUsername={userProfile.username}
        currentUserAvatar={userProfile.avatarUrl}
        isHighlight={true}
        onDeleteHighlight={!isGuestProfile ? handleDeleteHighlight : undefined}
      />
    </div>
  );
};
