import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, Play, Eye, X, WifiOff, Film, Video } from 'lucide-react';
import { ReelItem } from '../types';
import { playClickSound } from '../utils/audio';
import { usePullToRefresh, RefreshResultStatus } from '../hooks/usePullToRefresh';
import {
  getNetworkSpeedTier,
  subscribeToNetworkSpeedChange,
  getAdaptiveThumbnailUrl,
  getAdaptiveVideoUrl,
  NetworkSpeedTier,
} from '../utils/cloudinary';
import { useLanguage } from '../i18n/LanguageContext';

interface ExploreViewProps {
  reels: ReelItem[];
  onSelectReel: (reel: ReelItem) => void;
  onRefreshFeed?: () => Promise<RefreshResultStatus>;
  onOpenCreate?: () => void;
}

const PAGE_SIZE = 12;

export const ExploreView: React.FC<ExploreViewProps> = ({
  reels,
  onSelectReel,
  onRefreshFeed,
  onOpenCreate,
}) => {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [networkTier, setNetworkTier] = useState<NetworkSpeedTier>(() => getNetworkSpeedTier());

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const { pullDistance, isRefreshing, offlineError, pullHandlers } = usePullToRefresh({
    containerRef: scrollContainerRef,
    onRefresh: onRefreshFeed,
  });

  const tags = ['All', 'Trending 🔥', 'Dance ⚡️', 'Food 🍲', 'Music 🎧', 'Comedy 😂', 'Art ✨'];

  const filteredReels = reels.filter((r) => {
    const matchesSearch =
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.user.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.soundTitle?.toLowerCase().includes(searchQuery.toLowerCase());

    if (selectedTag === 'All') return matchesSearch;
    if (selectedTag.includes('Dance')) return matchesSearch && (r.title.includes('#Dance') || r.category === 'both');
    if (selectedTag.includes('Food')) return matchesSearch && (r.title.includes('#Food') || r.title.includes('#StreetFood'));
    if (selectedTag.includes('Music')) return matchesSearch && (r.soundTitle?.length > 0);
    return matchesSearch;
  });

  const visibleReels = filteredReels.slice(0, visibleCount);
  const hasMore = visibleCount < filteredReels.length;

  // Listen to internet speed changes
  useEffect(() => {
    return subscribeToNetworkSpeedChange(setNetworkTier);
  }, []);

  // Reset to initial 12 items when filter/search changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchQuery, selectedTag]);

  const loadMoreItems = useCallback(() => {
    setVisibleCount((prev) => {
      if (prev >= filteredReels.length) return prev;
      return Math.min(filteredReels.length, prev + PAGE_SIZE);
    });
  }, [filteredReels.length]);

  // Infinite scroll using IntersectionObserver
  useEffect(() => {
    if (!hasMore || !loadMoreSentinelRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreItems();
        }
      },
      { root: null, rootMargin: '200px' }
    );
    observer.observe(loadMoreSentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadMoreItems, visibleCount]);

  // Backup scroll listener for inner scroll container
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!hasMore) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200) {
      loadMoreItems();
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      {...pullHandlers}
      className="flex-1 flex flex-col bg-black text-white overflow-y-auto overscroll-y-contain no-scrollbar pb-16 select-none"
    >
      {/* Top Search Bar */}
      <div className="p-3 sticky top-0 bg-black/95 backdrop-blur-md z-20 border-b border-zinc-900">
        <div className="flex items-center gap-2 bg-[#1A1A1A] rounded-xl px-3 py-2 border border-zinc-800">
          <Search size={16} className="text-zinc-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.home.explorePlaceholder}
            className="flex-1 bg-transparent text-xs text-white placeholder-zinc-500 outline-none"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="text-zinc-400 hover:text-white">
              <X size={14} />
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5">
          {tags.map((tag) => (
            <button
              key={tag}
              onClick={() => {
                playClickSound();
                setSelectedTag(tag);
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                selectedTag === tag
                  ? 'bg-white text-black'
                  : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Pull-to-Refresh Green Spinner & Offline Notice */}
      {(pullDistance > 4 || isRefreshing) && (
        <div
          className="w-full flex items-center justify-center overflow-hidden transition-all duration-150 shrink-0"
          style={{ height: `${isRefreshing ? 44 : Math.max(24, Math.round(pullDistance * 0.65))}px` }}
          aria-live="polite"
        >
          <div
            className={`w-6 h-6 rounded-full border-[2.5px] border-[#00FF88]/25 border-t-[#00FF88] ${
              isRefreshing ? 'animate-spin' : ''
            }`}
            style={
              isRefreshing
                ? undefined
                : { transform: `rotate(${Math.round(pullDistance * 4)}deg)` }
            }
          />
        </div>
      )}
      {offlineError && !isRefreshing && (
        <div className="mx-auto mt-2 mb-1.5 px-3 py-1 rounded-full bg-zinc-900/95 border border-zinc-700/80 text-zinc-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 shadow-md animate-fadeIn">
          <WifiOff size={12} className="text-amber-400 shrink-0" />
          <span>{t.home.checkInternet}</span>
        </div>
      )}

      {/* 3-Column Discover Grid (Tight 1px Instagram Search Feed Layout) OR Empty State */}
      {visibleReels.length > 0 ? (
      <div className="grid grid-cols-3 gap-[1px] p-0 flex-1 bg-black">
        {visibleReels.map((item, idx) => {
          // Dynamic tile sizing: featured tiles or standard square
          const isLarge = idx % 7 === 1;
          const thumbnailSrc = getAdaptiveThumbnailUrl(item.posterUrl || item.videoUrl, networkTier);

          return (
            <div
              key={item.id}
              onClick={() => {
                playClickSound();
                onSelectReel({
                  ...item,
                  videoUrl: getAdaptiveVideoUrl(item.videoUrl, networkTier),
                  posterUrl: thumbnailSrc,
                });
              }}
              className={`relative bg-zinc-950 overflow-hidden cursor-pointer group select-none active:opacity-90 transition-opacity ${
                isLarge ? 'row-span-2 col-span-1 aspect-[9/19]' : 'aspect-square'
              }`}
            >
              {/* Thumbnail Image Only (Video loads & plays only after user tap) */}
              <img
                src={thumbnailSrc}
                alt={item.title}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-200"
              />

              <div className="absolute inset-0 bg-black/15 group-hover:bg-black/30 transition-colors" />

              {/* Reel Play Badge at Top-Right */}
              <div className="absolute top-1.5 right-1.5 w-4.5 h-4.5 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white">
                <Play size={8} className="fill-white ml-0.5" />
              </div>

              {/* Views count pill at Bottom-Left */}
              <div className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-sm bg-black/60 backdrop-blur-md text-white text-[9px] font-bold flex items-center gap-1">
                <Eye size={9} className="text-white" />
                <span>{item.views}</span>
              </div>
            </div>
          );
        })}
      </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-[#00FF88]/15 via-[#00E5FF]/10 to-purple-500/15 border border-[#00FF88]/30 flex items-center justify-center mb-4 shadow-[0_0_30px_rgba(0,255,136,0.12)]">
            <Film size={32} className="text-[#00FF88]" />
          </div>
          <p className="text-white text-base font-extrabold mb-1.5 leading-snug">
            {reels.length === 0 ? t.home.noVideosTitle : t.home.searchNoResultsTitle}
          </p>
          <p className="text-zinc-400 text-xs max-w-xs mb-5 leading-relaxed">
            {reels.length === 0
              ? t.home.noVideosDesc
              : t.home.searchNoResultsDesc(searchQuery.trim() || selectedTag)}
          </p>
          {onOpenCreate && (
            <button
              onClick={() => {
                playClickSound();
                onOpenCreate();
              }}
              className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#00FF88] to-[#00E5FF] text-black text-sm font-extrabold flex items-center gap-2 hover:brightness-105 transition-transform active:scale-95 shadow-[0_4px_20px_rgba(0,255,136,0.28)]"
            >
              <Video size={16} strokeWidth={2.5} />
              <span>{t.home.createReelBtn}</span>
            </button>
          )}
        </div>
      )}

      {/* Infinite Scroll Sentinel */}
      {hasMore && <div ref={loadMoreSentinelRef} className="h-6 w-full shrink-0" aria-hidden="true" />}
    </div>
  );
};
