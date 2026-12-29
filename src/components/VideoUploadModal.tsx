import React, { useState, useRef, useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  Upload,
  Film,
  Image as ImageIcon,
  Music,
  MapPin,
  Check,
  X,
  Play,
  FolderOpen,
  AlertCircle,
  Lock,
  Loader2,
} from 'lucide-react';
import { ReelItem, DailyVideoUploadStats } from '../types';
import { SOUND_TRACKS } from '../data/mockReels';
import { playClickSound, playWinChime } from '../utils/audio';
import {
  uploadMediaToCloudinary,
  MAX_REEL_DURATION_SECONDS,
  MAX_VIDEO_SIZE_BYTES,
  getVideoTooLargeMessage,
  formatUploadErrorMessage,
  isValidCloudinaryMediaUrl,
} from '../utils/cloudinary';
import {
  DAILY_MAX_VIDEO_UPLOADS,
  DAILY_MAX_VIDEO_UPLOAD_MB,
  normalizeDailyVideoUploadStats,
  checkDailyVideoUploadQuota,
  getDailyVideoQuotaExceededMessage,
} from '../firebase/services';
import { useLanguage } from '../i18n/LanguageContext';
import {
  MAX_HASHTAGS,
  HASHTAG_LIMIT_ERROR_MESSAGE,
  countHashtags,
  enforceHashtagLimit,
} from '../utils/hashtags';

interface VideoUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPublish: (newReel: ReelItem, format: 'Reel' | 'Post') => void;
  username: string;
  userAvatar: string;
  isGuest?: boolean;
  onOpenAuth?: () => void;
  dailyVideoUploads?: DailyVideoUploadStats;
  onRefreshDailyVideoUploads?: () => Promise<DailyVideoUploadStats>;
  onRecordDailyVideoUpload?: (uploadedBytes: number) => Promise<DailyVideoUploadStats | void>;
}

export const VideoUploadModal: React.FC<VideoUploadModalProps> = ({
  isOpen,
  onClose,
  onPublish,
  username,
  userAvatar,
  isGuest = false,
  onOpenAuth,
  dailyVideoUploads,
  onRefreshDailyVideoUploads,
  onRecordDailyVideoUpload,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const [selectedFormat, setSelectedFormat] = useState<'Reel' | 'Post'>('Reel');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [mediaType, setMediaType] = useState<'video' | 'image'>('video');
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [videoThumbnail, setVideoThumbnail] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [selectedSound, setSelectedSound] = useState(SOUND_TRACKS[0]);
  const [audioSource, setAudioSource] = useState<'original' | 'track'>('original');
  const [locationTag, setLocationTag] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isValidatingMedia, setIsValidatingMedia] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hashtagError, setHashtagError] = useState<string | null>(null);
  const [showSoundSelector, setShowSoundSelector] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const hashtagErrorTimeoutRef = useRef<number | null>(null);

  const triggerHashtagError = () => {
    setHashtagError(HASHTAG_LIMIT_ERROR_MESSAGE);
    if (hashtagErrorTimeoutRef.current) {
      window.clearTimeout(hashtagErrorTimeoutRef.current);
    }
    hashtagErrorTimeoutRef.current = window.setTimeout(() => {
      setHashtagError(null);
      hashtagErrorTimeoutRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (mediaUrl && mediaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(mediaUrl);
      }
      if (hashtagErrorTimeoutRef.current) {
        window.clearTimeout(hashtagErrorTimeoutRef.current);
        hashtagErrorTimeoutRef.current = null;
      }
    };
  }, [mediaUrl]);

  useEffect(() => {
    if (!isOpen) {
      setErrorMessage(null);
      setHashtagError(null);
      setIsUploading(false);
      setUploadProgress(0);
      setIsValidatingMedia(false);
    } else if (!isGuest && onRefreshDailyVideoUploads) {
      void onRefreshDailyVideoUploads();
    }
  }, [isOpen, isGuest, onRefreshDailyVideoUploads]);

  if (!isOpen) return null;

  const todayStats = normalizeDailyVideoUploadStats(dailyVideoUploads);
  const dailyBaseQuota = checkDailyVideoUploadQuota(todayStats, 0);
  const isDailyVideoQuotaFull = !dailyBaseQuota.allowed;

  const clearSelectedMedia = () => {
    if (mediaUrl && mediaUrl.startsWith('blob:')) {
      URL.revokeObjectURL(mediaUrl);
    }
    setMediaUrl('');
    setMediaFile(null);
    setVideoDuration(0);
    setVideoThumbnail('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (isGuest) {
      setErrorMessage(
        isHi
          ? 'गेस्ट अपलोड नहीं कर सकते। कृपया पहले लॉगिन करें।'
          : 'Guests cannot upload. Please log in first.'
      );
      return;
    }

    setErrorMessage(null);

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');

    if (selectedFormat === 'Reel' && !isVideo) {
      setErrorMessage(
        isHi
          ? 'रील के लिए वीडियो फ़ाइल ज़रूरी है। कृपया कोई वीडियो चुनें।'
          : 'Reels require a video file. Please select a video.'
      );
      return;
    }

    if (!isVideo && !isImage) {
      setErrorMessage(
        isHi
          ? 'कृपया अपने फ़ोन से सही वीडियो या फ़ोटो फ़ाइल चुनें।'
          : 'Please select a valid video or image file from your device.'
      );
      return;
    }

    if (isVideo && file.size > MAX_VIDEO_SIZE_BYTES) {
      clearSelectedMedia();
      setErrorMessage(getVideoTooLargeMessage(isHi));
      return;
    }

    if (isVideo) {
      const quotaCheck = checkDailyVideoUploadQuota(todayStats, file.size);
      if (!quotaCheck.allowed) {
        clearSelectedMedia();
        setErrorMessage(
          getDailyVideoQuotaExceededMessage(isHi, quotaCheck.reason, quotaCheck.stats, file.size)
        );
        return;
      }
    }

    const objectUrl = URL.createObjectURL(file);
    const defaultTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

    if (isVideo) {
      setIsValidatingMedia(true);
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.muted = true;
      tempVideo.playsInline = true;
      tempVideo.crossOrigin = 'anonymous';

      tempVideo.onloadedmetadata = () => {
        const duration = tempVideo.duration;
        if (
          Number.isFinite(duration) &&
          duration > MAX_REEL_DURATION_SECONDS + 0.2
        ) {
          tempVideo.onloadedmetadata = null;
          tempVideo.onseeked = null;
          tempVideo.onerror = null;
          URL.revokeObjectURL(objectUrl);
          clearSelectedMedia();
          setIsValidatingMedia(false);
          setErrorMessage(getVideoTooLargeMessage(isHi));
          return;
        }

        setIsValidatingMedia(false);
        setMediaFile(file);
        setMediaUrl(objectUrl);
        setMediaType('video');
        setVideoDuration(Number.isFinite(duration) ? duration : 0);
        if (!caption) {
          setCaption(enforceHashtagLimit(`${defaultTitle} ✨ #Infinity`).text);
        }

        if (Number.isFinite(duration) && duration > 0) {
          tempVideo.currentTime = Math.min(1, duration / 2);
        }
      };

      tempVideo.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = tempVideo.videoWidth || 480;
          canvas.height = tempVideo.videoHeight || 640;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
            const thumb = canvas.toDataURL('image/jpeg', 0.8);
            setVideoThumbnail(thumb);
          }
        } catch {
          setVideoThumbnail(
            'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=600&auto=format&fit=crop&q=80'
          );
        }
      };

      tempVideo.onerror = () => {
        tempVideo.onloadedmetadata = null;
        tempVideo.onseeked = null;
        tempVideo.onerror = null;
        URL.revokeObjectURL(objectUrl);
        clearSelectedMedia();
        setIsValidatingMedia(false);
        setErrorMessage(
          isHi
            ? 'यह वीडियो फ़ाइल पढ़ी नहीं जा सकी या सपोर्टेड नहीं है। कृपया MP4 या WebM वीडियो चुनें।'
            : 'This video file could not be read or is unsupported. Please choose an MP4 or WebM video.'
        );
      };

      tempVideo.src = objectUrl;
    } else {
      setMediaFile(file);
      setMediaUrl(objectUrl);
      setMediaType('image');
      setVideoDuration(0);
      setVideoThumbnail(objectUrl);
      if (!caption) {
        setCaption(enforceHashtagLimit(`${defaultTitle} ✨ #Infinity`).text);
      }
    }
  };

  const handleSelectSample = (sampleUrl: string, samplePoster: string, sampleTitle: string) => {
    if (isGuest) {
      setErrorMessage(
        isHi
          ? 'गेस्ट अपलोड नहीं कर सकते। कृपया पहले लॉगिन करें।'
          : 'Guests cannot upload. Please log in first.'
      );
      return;
    }
    const quotaCheck = checkDailyVideoUploadQuota(todayStats, 0);
    if (!quotaCheck.allowed) {
      setErrorMessage(getDailyVideoQuotaExceededMessage(isHi, quotaCheck.reason, quotaCheck.stats));
      return;
    }
    setErrorMessage(null);
    setMediaUrl(sampleUrl);
    setMediaType('video');
    setVideoThumbnail(samplePoster);
    setVideoDuration(12);
    setCaption(enforceHashtagLimit(`${sampleTitle} ✨ #Trending`).text);
    setHashtagError(null);
    setMediaFile(new File(['sample'], 'sample_gallery_clip.mp4', { type: 'video/mp4' }));
  };

  const handleCaptionChange = (rawValue: string) => {
    const result = enforceHashtagLimit(rawValue);
    setCaption(result.text);
    if (result.exceeded) {
      triggerHashtagError();
    } else if (hashtagError && result.count < MAX_HASHTAGS) {
      setHashtagError(null);
    }
  };

  const addHashtag = (tag: string) => {
    playClickSound();
    if (!caption.includes(tag)) {
      const candidate = caption ? `${caption} ${tag}` : tag;
      const result = enforceHashtagLimit(candidate);
      if (result.exceeded) {
        triggerHashtagError();
        return;
      }
      setHashtagError(null);
      setCaption(result.text);
    }
  };

  const togglePlay = () => {
    if (!previewVideoRef.current) return;
    if (isPlaying) {
      previewVideoRef.current.pause();
      setIsPlaying(false);
    } else {
      previewVideoRef.current.play();
      setIsPlaying(true);
    }
  };

  const handleSubmit = async () => {
    if (isGuest) {
      setErrorMessage(
        isHi
          ? 'गेस्ट अपलोड नहीं कर सकते। कृपया पहले लॉगिन करें।'
          : 'Guests cannot upload. Please log in first.'
      );
      return;
    }

    if (!mediaUrl) {
      setErrorMessage(
        isHi ? 'कृपया पहले कोई वीडियो या फ़ोटो चुनें।' : 'Please select a video or photo first.'
      );
      return;
    }

    if (
      mediaType === 'video' &&
      ((mediaFile && mediaFile.size > MAX_VIDEO_SIZE_BYTES) ||
        videoDuration > MAX_REEL_DURATION_SECONDS + 0.2)
    ) {
      setErrorMessage(getVideoTooLargeMessage(isHi));
      return;
    }

    if (countHashtags(caption) > MAX_HASHTAGS) {
      triggerHashtagError();
      setErrorMessage(HASHTAG_LIMIT_ERROR_MESSAGE);
      return;
    }

    setErrorMessage(null);

    if (mediaType === 'video') {
      const latestStats = onRefreshDailyVideoUploads
        ? await onRefreshDailyVideoUploads()
        : todayStats;
      const quotaCheck = checkDailyVideoUploadQuota(
        latestStats,
        mediaFile?.size || 0
      );
      if (!quotaCheck.allowed) {
        setErrorMessage(
          getDailyVideoQuotaExceededMessage(
            isHi,
            quotaCheck.reason,
            quotaCheck.stats,
            mediaFile?.size || 0
          )
        );
        return;
      }
    }

    setIsUploading(true);
    setUploadProgress(0);
    playClickSound();

    try {
      let finalMediaUrl = mediaUrl;
      let finalPosterUrl = videoThumbnail;
      let cloudinaryData = undefined;
      let uploadedVideoBytes = mediaFile?.size || 0;

      // Real Cloudinary Upload with live byte progress (local blob/data URLs NEVER allowed)
      const isLocalPreview = Boolean(
        mediaUrl && (mediaUrl.startsWith('blob:') || mediaUrl.startsWith('data:'))
      );
      if (isLocalPreview && (!mediaFile || mediaFile.size === 0)) {
        throw new Error('Cloudinary upload service is unavailable');
      }

      if (mediaFile && mediaFile.size > 0) {
        const cloudResult = await uploadMediaToCloudinary(mediaFile, {
          folder: selectedFormat === 'Reel' ? 'reels' : 'posts',
          resourceType: mediaType,
          maxDimension: 1080,
          onProgress: (percent) => {
            setUploadProgress(percent);
          },
        });

        finalMediaUrl = cloudResult.optimizedUrl || cloudResult.secureUrl;
        finalPosterUrl =
          cloudResult.thumbnailUrl ||
          (mediaType === 'image' ? finalMediaUrl : videoThumbnail);
        cloudinaryData = cloudResult;
        if (typeof cloudResult.bytes === 'number' && cloudResult.bytes > 0) {
          uploadedVideoBytes = cloudResult.bytes;
        }
      }

      if (!isValidCloudinaryMediaUrl(finalMediaUrl)) {
        throw new Error('Cloudinary did not return a valid media URL');
      }
      if (finalPosterUrl && (finalPosterUrl.startsWith('blob:') || finalPosterUrl.startsWith('data:'))) {
        finalPosterUrl = mediaType === 'image' ? finalMediaUrl : '';
      }

      setUploadProgress(100);

      // Record daily video upload quota ONLY after verified Cloudinary upload succeeds
      if (mediaType === 'video' && onRecordDailyVideoUpload) {
        await onRecordDailyVideoUpload(uploadedVideoBytes);
      }

      const newReel: ReelItem = {
        id: Date.now().toString(),
        views: '1',
        viewsCount: 1,
        likes: '0',
        likesCount: 0,
        comments: '0',
        shares: '0',
        title: enforceHashtagLimit(
          caption.trim() || `New ${selectedFormat} by @${username}`
        ).text,
        user: username,
        userAvatar: userAvatar,
        isVerified: false,
        videoUrl: finalMediaUrl,
        posterUrl:
          finalPosterUrl ||
          'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=600&auto=format&fit=crop&q=80',
        soundTitle:
          audioSource === 'track'
            ? selectedSound.title
            : `Original Audio - @${username}`,
        category: 'both',
        isLiked: false,
        isSaved: false,
        isFollowing: false,
        commentsList: [],
        timestamp: Date.now(),
        createdAt: 'Just now',
        cloudinary: cloudinaryData,
      };

      playWinChime();
      try {
        confetti({
          particleCount: 60,
          spread: 60,
          origin: { y: 0.5 },
          colors: ['#00FF88', '#FFD700', '#00E5FF', '#FFFFFF'],
        });
      } catch {
        // fallback
      }

      onPublish(newReel, selectedFormat);
      setIsUploading(false);
      setUploadProgress(0);
      onClose();
    } catch (err: unknown) {
      console.error('Upload error:', err);
      setIsUploading(false);
      setUploadProgress(0);
      setErrorMessage(formatUploadErrorMessage(err, isHi));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 select-none">
      <div className="relative w-full max-w-xl max-h-[92vh] bg-[#14161C] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-scaleUp">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film size={18} className="text-[#00FF88]" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              {isHi ? 'वीडियो अपलोड करें' : 'Create & Prepare Video'}
            </h3>
          </div>
          <button
            onClick={() => {
              if (!isUploading) onClose();
            }}
            disabled={isUploading}
            className="p-1 text-zinc-400 hover:text-white rounded-full transition-colors disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        {/* Guest Upload Block Gate */}
        {isGuest ? (
          <div className="p-8 flex flex-col items-center justify-center text-center gap-4">
            <div className="w-16 h-16 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-[#00FF88]">
              <Lock size={28} />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h4 className="text-base font-bold text-white">
                {isHi ? 'अपलोड करने के लिए लॉगिन करें' : 'Login Required to Upload'}
              </h4>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isHi
                  ? 'गेस्ट अकाउंट से वीडियो या रील अपलोड नहीं किया जा सकता। कृपया अपने अकाउंट में लॉगिन करें।'
                  : 'Guest accounts cannot upload videos or reels. Please sign in to upload.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5 w-full max-w-xs pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors"
              >
                {isHi ? 'बंद करें' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth?.();
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black text-xs font-extrabold transition-colors"
              >
                {isHi ? 'लॉगिन करें' : 'Login'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Format Selector: Reel vs Post */}
            <div className="px-5 pt-3 flex gap-2">
              <button
                onClick={() => {
                  if (isUploading) return;
                  playClickSound();
                  setSelectedFormat('Reel');
                  if (
                    mediaType === 'video' &&
                    videoDuration > MAX_REEL_DURATION_SECONDS + 0.2
                  ) {
                    clearSelectedMedia();
                    setErrorMessage(getVideoTooLargeMessage(isHi));
                  }
                }}
                disabled={isUploading}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
                  selectedFormat === 'Reel'
                    ? 'bg-[#00FF88] text-black shadow-[0_2px_12px_rgba(0,255,136,0.25)]'
                    : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Film size={14} />
                <span>{isHi ? 'रील (9:16)' : 'Reel (9:16 Vertical)'}</span>
              </button>

              <button
                onClick={() => {
                  if (isUploading) return;
                  playClickSound();
                  setSelectedFormat('Post');
                }}
                disabled={isUploading}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
                  selectedFormat === 'Post'
                    ? 'bg-[#00FF88] text-black shadow-[0_2px_12px_rgba(0,255,136,0.25)]'
                    : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <ImageIcon size={14} />
                <span>{isHi ? 'फ़ीड पोस्ट (फ़ोटो/वीडियो)' : 'Feed Post (Photo / Video)'}</span>
              </button>
            </div>

            {/* Daily Video Quota Status Strip */}
            <div className="px-5 pt-2.5 flex items-center justify-between text-[11px]">
              <span
                className={`font-medium ${
                  isDailyVideoQuotaFull ? 'text-amber-300' : 'text-zinc-400'
                }`}
              >
                {isHi
                  ? `आज ${todayStats.count} में से ${DAILY_MAX_VIDEO_UPLOADS} वीडियो हो चुके हैं`
                  : `${todayStats.count} of ${DAILY_MAX_VIDEO_UPLOADS} videos uploaded today`}
              </span>
              <span
                className={`tabular-nums font-medium ${
                  isDailyVideoQuotaFull ? 'text-amber-300' : 'text-zinc-500'
                }`}
              >
                {todayStats.totalMB.toFixed(1)} / {DAILY_MAX_VIDEO_UPLOAD_MB} MB
              </span>
            </div>

            {/* Content Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Inline Daily Limit Banner (for video uploads) */}
              {isDailyVideoQuotaFull &&
                !errorMessage &&
                (selectedFormat === 'Reel' || (mediaUrl && mediaType === 'video')) && (
                  <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-start gap-2.5 text-amber-200">
                    <AlertCircle size={16} className="text-amber-400 shrink-0 mt-0.5" />
                    <p className="text-xs font-medium leading-relaxed flex-1">
                      {getDailyVideoQuotaExceededMessage(
                        isHi,
                        dailyBaseQuota.reason,
                        dailyBaseQuota.stats
                      )}
                    </p>
                  </div>
                )}

              {/* Inline Validation / Upload Error Banner */}
              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 flex items-start gap-2.5 text-red-200">
                  <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium leading-relaxed flex-1">{errorMessage}</p>
                  <button
                    type="button"
                    onClick={() => setErrorMessage(null)}
                    className="text-red-300 hover:text-white"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Upload Section / Preview */}
              {!mediaUrl ? (
                <div
                  onClick={() => {
                    if (!isValidatingMedia) fileInputRef.current?.click();
                  }}
                  className="border-2 border-dashed border-zinc-700 hover:border-[#00FF88] rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-colors bg-zinc-900/40 hover:bg-zinc-900/70 group"
                >
                  <div className="w-14 h-14 rounded-full bg-zinc-800 group-hover:bg-emerald-500/10 flex items-center justify-center text-zinc-400 group-hover:text-[#00FF88] transition-colors mb-3">
                    {isValidatingMedia ? (
                      <Loader2 size={24} className="animate-spin text-[#00FF88]" />
                    ) : (
                      <Upload size={24} />
                    )}
                  </div>
                  <p className="text-xs font-bold text-white mb-1">
                    {isValidatingMedia
                      ? isHi
                        ? 'वीडियो की जाँच हो रही है...'
                        : 'Checking video limits...'
                      : selectedFormat === 'Reel'
                      ? isHi
                        ? 'फ़ोन गैलरी से रील वीडियो चुनें'
                        : 'Choose video from device gallery'
                      : isHi
                      ? 'फ़ोन गैलरी से फ़ोटो या वीडियो चुनें'
                      : 'Choose photo or video from device gallery'}
                  </p>
                  <p className="text-[11px] text-zinc-400 max-w-xs">
                    {isHi
                      ? 'अधिकतम सीमा: 60 सेकंड और 50 MB (MP4, MOV, WebM)'
                      : 'Max limit: 60 seconds and 50 MB (MP4, MOV, WebM)'}
                  </p>

                  <button
                    type="button"
                    disabled={isValidatingMedia}
                    className="mt-3.5 px-4 py-1.5 rounded-full bg-white/10 text-white text-xs font-medium hover:bg-white/20 transition-colors flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <FolderOpen size={14} />
                    {isHi ? 'गैलरी से चुनें' : 'Browse Device Gallery'}
                  </button>

                  {/* Sample Clips for immediate one-click testing */}
                  <div className="mt-5 pt-4 border-t border-zinc-800/80 w-full text-left">
                    <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold mb-2">
                      {isHi ? 'या सैंपल क्लिप चुनें:' : 'Or select a sample clip from library:'}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectSample(
                            'https://assets.mixkit.co/videos/preview/mixkit-young-woman-skater-moving-forward-along-the-street-41713-large.mp4',
                            'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=600&auto=format&fit=crop&q=80',
                            'Skating Through Sunset Avenue 🛹'
                          );
                        }}
                        className="p-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-left text-[11px] text-zinc-300 transition-colors"
                      >
                        🛹 Sunset Skater
                      </div>
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectSample(
                            'https://assets.mixkit.co/videos/preview/mixkit-hands-of-a-man-playing-a-synthesizer-41617-large.mp4',
                            'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=600&auto=format&fit=crop&q=80',
                            'Synthesizer Jam Session 🎹'
                          );
                        }}
                        className="p-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-left text-[11px] text-zinc-300 transition-colors"
                      >
                        🎹 Synth Beats
                      </div>
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectSample(
                            'https://assets.mixkit.co/videos/preview/mixkit-starry-night-sky-with-clouds-30232-large.mp4',
                            'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&auto=format&fit=crop&q=80',
                            'Cosmic Starfield Time-lapse 🌌'
                          );
                        }}
                        className="p-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-left text-[11px] text-zinc-300 transition-colors"
                      >
                        🌌 Starry Night
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Media Selected & Ready to Prepare */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Media Preview Column */}
                  <div className="flex flex-col items-center">
                    <div
                      className={`relative bg-black rounded-xl overflow-hidden shadow-lg cursor-pointer ${
                        selectedFormat === 'Reel'
                          ? 'w-full max-w-[220px] aspect-[9/16]'
                          : 'w-full max-w-[260px] aspect-square'
                      }`}
                      onClick={mediaType === 'video' ? togglePlay : undefined}
                    >
                      {mediaUrl ? (
                        mediaType === 'video' ? (
                          <video
                            ref={previewVideoRef}
                            src={mediaUrl}
                            poster={videoThumbnail || undefined}
                            loop
                            muted
                            autoPlay
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={mediaUrl}
                            alt="Post Preview"
                            className="w-full h-full object-cover"
                          />
                        )
                      ) : null}
                      {mediaType === 'video' && !isPlaying && (
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white">
                          <Play size={36} />
                        </div>
                      )}

                      {/* Format Badge Overlay */}
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[10px] text-[#00FF88] font-bold">
                        {selectedFormat} ({mediaType === 'video' ? 'Video' : 'Photo'})
                      </div>

                      {/* Duration overlay */}
                      {mediaType === 'video' && videoDuration > 0 && (
                        <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-white font-mono">
                          {Math.round(videoDuration)}s
                        </div>
                      )}
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1 disabled:opacity-40"
                      >
                        {isHi ? 'मीडिया बदलें' : 'Change media'}
                      </button>
                      <span className="text-zinc-600">·</span>
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => {
                          clearSelectedMedia();
                          setErrorMessage(null);
                        }}
                        className="text-[11px] text-red-400 hover:text-red-300 disabled:opacity-40"
                      >
                        {isHi ? 'हटाएँ' : 'Remove'}
                      </button>
                    </div>
                  </div>

                  {/* Video Preparation Form Column */}
                  <div className="space-y-3">
                    {/* Caption Input */}
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1">
                        {isHi ? 'कैप्शन और विवरण' : 'Caption & Description'}
                      </label>
                      <textarea
                        rows={3}
                        value={caption}
                        disabled={isUploading}
                        onChange={(e) => handleCaptionChange(e.target.value)}
                        placeholder={
                          isHi
                            ? 'कोई बढ़िया कैप्शन लिखें...'
                            : 'Write a catchy caption, ask a question, or share your story...'
                        }
                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88] resize-none disabled:opacity-60"
                      />
                      {hashtagError && (
                        <p className="mt-1.5 text-[11px] font-medium text-red-400 flex items-center gap-1.5">
                          <AlertCircle size={13} className="shrink-0" />
                          <span>{hashtagError}</span>
                        </p>
                      )}
                    </div>

                    {/* Hashtag chips */}
                    <div>
                      <span className="text-[10px] text-zinc-400 block mb-1">
                        {isHi ? 'त्वरित हैशटैग:' : 'Quick Hashtags:'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {['#Infinity', '#Trending', '#ReelsIndia', '#DesiVibes', '#0toInfinity', '#Viral'].map(
                          (tag) => (
                            <button
                              key={tag}
                              type="button"
                              disabled={isUploading}
                              onClick={() => addHashtag(tag)}
                              className="px-2 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] rounded-md transition-colors disabled:opacity-50"
                            >
                              {tag}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Audio Track Selector */}
                    <div className="p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                        <div className="flex items-center gap-1.5">
                          <Music size={14} className="text-[#00FF88]" />
                          <span>{isHi ? 'ऑडियो ट्रैक' : 'Audio Track'}</span>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() => setAudioSource('original')}
                            className={`px-2 py-0.5 text-[10px] rounded ${
                              audioSource === 'original'
                                ? 'bg-[#00FF88] text-black font-bold'
                                : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {isHi ? 'ओरिजिनल' : 'Original'}
                          </button>
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() => {
                              setAudioSource('track');
                              setShowSoundSelector(true);
                            }}
                            className={`px-2 py-0.5 text-[10px] rounded ${
                              audioSource === 'track'
                                ? 'bg-[#00FF88] text-black font-bold'
                                : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {isHi ? 'म्यूज़िक' : 'Music Library'}
                          </button>
                        </div>
                      </div>

                      {audioSource === 'track' && (
                        <div
                          onClick={() => {
                            if (!isUploading) setShowSoundSelector(true);
                          }}
                          className="p-2 rounded-lg bg-black/40 border border-zinc-800 flex items-center justify-between cursor-pointer hover:border-zinc-700"
                        >
                          <span className="text-xs text-white truncate max-w-[170px]">
                            🎵 {selectedSound.title}
                          </span>
                          <span className="text-[10px] text-[#00FF88]">
                            {isHi ? 'बदलें' : 'Change'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Location Input */}
                    <div>
                      <div className="relative">
                        <MapPin
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                        />
                        <input
                          type="text"
                          value={locationTag}
                          disabled={isUploading}
                          onChange={(e) => setLocationTag(e.target.value)}
                          placeholder={
                            isHi
                              ? 'स्थान जोड़ें (जैसे दिल्ली, मुंबई)'
                              : 'Add location (e.g. Mumbai, Mandla)'
                          }
                          className="w-full pl-8 pr-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88] disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Live Upload Progress Bar */}
              {isUploading && (
                <div className="p-3 rounded-xl bg-zinc-900 border border-[#00FF88]/30 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#00FF88]">
                      {isHi
                        ? `${uploadProgress}% हो गया`
                        : `${uploadProgress}% uploaded`}
                    </span>
                    <span className="text-zinc-400 tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#00FF88] transition-all duration-200 ease-out"
                      style={{ width: `${Math.max(4, uploadProgress)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Hidden File Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept={selectedFormat === 'Post' ? 'video/*,image/*' : 'video/*'}
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950 flex items-center justify-between">
              <button
                type="button"
                disabled={isUploading}
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white transition-colors disabled:opacity-40"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>

              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!mediaUrl || isUploading || isValidatingMedia}
                className="px-6 py-2 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black font-bold text-xs disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_2px_14px_rgba(0,255,136,0.25)] flex items-center gap-2 active:scale-95 transition-all"
              >
                {isUploading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>
                      {isHi
                        ? `${uploadProgress}% हो गया...`
                        : `Uploading ${uploadProgress}%...`}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      {isHi
                        ? `${selectedFormat === 'Reel' ? 'रील' : 'पोस्ट'} डालें`
                        : `Post as ${selectedFormat}`}
                    </span>
                    <Check size={14} />
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {/* Sound Selection Modal */}
        {showSoundSelector && (
          <div className="absolute inset-0 z-50 bg-black/90 p-5 flex flex-col justify-between animate-fadeIn">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <span className="text-sm font-bold text-white">
                  {isHi ? 'ऑडियो ट्रैक चुनें' : 'Choose Audio Track'}
                </span>
                <button
                  onClick={() => setShowSoundSelector(false)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  {isHi ? 'हो गया' : 'Done'}
                </button>
              </div>

              <div className="space-y-2 mt-3 max-h-60 overflow-y-auto">
                {SOUND_TRACKS.map((track) => (
                  <div
                    key={track.id}
                    onClick={() => {
                      setSelectedSound(track);
                      setShowSoundSelector(false);
                      setAudioSource('track');
                    }}
                    className={`p-2.5 rounded-xl flex items-center justify-between cursor-pointer ${
                      selectedSound.id === track.id
                        ? 'bg-emerald-500/20 border border-emerald-500/40 text-white'
                        : 'bg-zinc-800/60 hover:bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold">{track.title}</p>
                      <p className="text-[10px] text-zinc-400">@{track.artist}</p>
                    </div>
                    {selectedSound.id === track.id && (
                      <Check size={14} className="text-[#00FF88]" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => setShowSoundSelector(false)}
              className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white rounded-lg mt-3"
            >
              {isHi ? 'चयन पक्का करें' : 'Confirm Selection'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
