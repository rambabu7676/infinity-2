import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Search,
  Play,
  Eye,
  X,
  WifiOff,
  Film,
  Video,
  Hash,
  Clock,
  AtSign,
  Image as ImageIcon,
} from 'lucide-react';
import { ReelItem, UserProfile } from '../types';
import { playClickSound } from '../utils/audio';
import {
  searchUsersByPrefixInFirebase,
  subscribeToDiscoveryReelsFromFirebase,
  subscribeToDiscoveryUsersFromFirebase,
} from '../firebase/services';
import { usePullToRefresh, RefreshResultStatus } from '../hooks/usePullToRefresh';
import {
  getNetworkSpeedTier,
  subscribeToNetworkSpeedChange,
  getAdaptiveThumbnailUrl,
  getAdaptiveVideoUrl,
  NetworkSpeedTier,
} from '../utils/cloudinary';
import {
  addSearchHistoryItem,
  buildLiveSuggestions,
  buildUserAffinityProfile,
  clearSearchHistory,
  computeTrendingHashtags,
  isPostMediaItem,
  loadSearchHistory,
  rankReelsForDiscovery,
  removeSearchHistoryItem,
} from '../utils/discovery';
import { useLanguage } from '../i18n/LanguageContext';
import { SmartImage } from './SmartImage';

interface ExploreViewProps {
  reels: ReelItem[];
  onSelectReel: (reel: ReelItem) => void;
  onRefreshFeed?: () => Promise<RefreshResultStatus>;
  onOpenCreate?: () => void;
  followingList?: string[];
  currentUserUid?: string;
  currentUsername?: string;
  isGuest?: boolean;
  blockedUsernames?: string[];
  blockedByUsernames?: string[];
  privateUsernames?: string[];
  followersOnlyUsernames?: string[];
  onlyMeUsernames?: string[];
  onOpenUserProfile?: (user: UserProfile) => void;
}

const PAGE_SIZE = 12;

export const ExploreView: React.FC<ExploreViewProps> = ({
  reels,
  onSelectReel,
  onRefreshFeed,
  onOpenCreate,
  followingList = [],
  currentUserUid,
  currentUsername,
  isGuest = false,
  blockedUsernames = [],
  blockedByUsernames = [],
  privateUsernames = [],
  followersOnlyUsernames = [],
  onlyMeUsernames = [],
  onOpenUserProfile,
}) => {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [networkTier, setNetworkTier] = useState<NetworkSpeedTier>(() => getNetworkSpeedTier());
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    loadSearchHistory(currentUserUid)
  );

  const [liveReels, setLiveReels] = useState<ReelItem[]>([]);
  const [liveUsers, setLiveUsers] = useState<UserProfile[]>([]);
  const [prefixUsers, setPrefixUsers] = useState<UserProfile[]>([]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const prefixSeqRef = useRef(0);

  const { pullDistance, isRefreshing, offlineError, pullHandlers } = usePullToRefresh({
    containerRef: scrollContainerRef,
    onRefresh: onRefreshFeed,
  });

  useEffect(() => {
    setSearchHistory(loadSearchHistory(currentUserUid));
  }, [currentUserUid]);

  // Real-time bounded Firebase listeners while Explore tab is mounted
  useEffect(() => {
    const unsubReels = subscribeToDiscoveryReelsFromFirebase((loaded) => {
      setLiveReels(loaded);
    }, 120);
    const unsubUsers = subscribeToDiscoveryUsersFromFirebase((loaded) => {
      setLiveUsers(loaded);
    }, 120);

    return () => {
      unsubReels();
      unsubUsers();
    };
  }, []);

  // Targeted prefix search for usernames beyond the bounded live users pool
  useEffect(() => {
    const raw = searchQuery.trim();
    if (!raw || raw.startsWith('#') || raw.replace(/^@+/, '').length < 2) {
      setPrefixUsers([]);
      return;
    }
    const seq = ++prefixSeqRef.current;
    const timer = window.setTimeout(async () => {
      const matched = await searchUsersByPrefixInFirebase(raw, 12);
      if (seq === prefixSeqRef.current) {
        setPrefixUsers(matched);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const blockedAllSet = useMemo(
    () => new Set<string>([...blockedUsernames, ...blockedByUsernames]),
    [blockedUsernames, blockedByUsernames]
  );
  const privateSet = useMemo(() => new Set<string>(privateUsernames), [privateUsernames]);
  const followersOnlySet = useMemo(
    () => new Set<string>(followersOnlyUsernames),
    [followersOnlyUsernames]
  );
  const onlyMeSet = useMemo(() => new Set<string>(onlyMeUsernames), [onlyMeUsernames]);
  const followingSet = useMemo(() => new Set<string>(followingList), [followingList]);

  // Merge real-time Firebase reels with parent reels (preserving local interaction flags)
  const mergedReels = useMemo(() => {
    const localById = new Map<string, ReelItem>();
    for (const r of reels) {
      if (r?.id) localById.set(r.id, r);
    }
    const combinedById = new Map<string, ReelItem>();
    for (const r of liveReels) {
      if (!r?.id) continue;
      const local = localById.get(r.id);
      combinedById.set(
        r.id,
        local
          ? {
              ...r,
              isLiked: local.isLiked,
              isDisliked: local.isDisliked,
              isSaved: local.isSaved,
              isFollowing: local.isFollowing,
            }
          : {
              ...r,
              isFollowing: followingSet.has(r.user),
            }
      );
    }
    for (const r of reels) {
      if (r?.id && !combinedById.has(r.id)) {
        combinedById.set(r.id, r);
      }
    }

    return Array.from(combinedById.values()).filter((r) => {
      if (!r || !r.id || !r.videoUrl) return false;
      if (r.isAutoHidden || (r.reportsCount || 0) >= 7) return false;
      if (r.isArchived || r.isDeleted) return false;
      if (blockedAllSet.has(r.user)) return false;
      const isOwn = Boolean(!isGuest && currentUsername && r.user === currentUsername);
      if (r.isAccountHidden && !isOwn) return false;
      if (!isOwn) {
        if (onlyMeSet.has(r.user)) return false;
        if ((privateSet.has(r.user) || followersOnlySet.has(r.user)) && !followingSet.has(r.user)) {
          return false;
        }
      }
      return true;
    });
  }, [reels, liveReels, blockedAllSet, privateSet, followersOnlySet, onlyMeSet, followingSet, isGuest, currentUsername]);

  const mergedUsers = useMemo(() => {
    const byKey = new Map<string, UserProfile>();
    for (const u of [...liveUsers, ...prefixUsers]) {
      if (!u || !u.username || blockedAllSet.has(u.username)) continue;
      const key = u.uid || u.username.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, u);
    }
    return Array.from(byKey.values());
  }, [liveUsers, prefixUsers, blockedAllSet]);

  const creatorFollowersMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of mergedUsers) {
      map.set(u.username.toLowerCase(), u.followers || 0);
    }
    return map;
  }, [mergedUsers]);

  const trendingHashtags = useMemo(() => computeTrendingHashtags(mergedReels, 8), [mergedReels]);

  const affinityProfile = useMemo(
    () =>
      buildUserAffinityProfile({
        followingList,
        reels: mergedReels,
        searchHistory,
      }),
    [followingList, mergedReels, searchHistory]
  );

  // Build dynamic category pills: base modes + real trending hashtags
  const tags = useMemo(() => {
    const base = ['All', 'Trending 🔥', 'Reels', 'Posts'];
    const dynamic = trendingHashtags.slice(0, 6).map((h) => `#${h.displayTag}`);
    return [...base, ...dynamic];
  }, [trendingHashtags]);

  const liveSuggestions = useMemo(
    () =>
      buildLiveSuggestions({
        query: searchQuery,
        reels: mergedReels,
        users: mergedUsers,
        trendingHashtags,
        history: searchHistory,
        maxTotal: 6,
      }),
    [searchQuery, mergedReels, mergedUsers, trendingHashtags, searchHistory]
  );

  const commitHistory = useCallback(
    (term: string) => {
      const clean = term.trim();
      if (clean.length < 2) return;
      setSearchHistory((prev) => addSearchHistoryItem(currentUserUid, clean, prev));
    },
    [currentUserUid]
  );

  const filteredReels = useMemo(() => {
    let baseList = mergedReels;
    if (selectedTag === 'Reels') {
      baseList = mergedReels.filter((r) => !isPostMediaItem(r));
    } else if (selectedTag === 'Posts') {
      baseList = mergedReels.filter((r) => isPostMediaItem(r));
    }

    const activeQuery =
      searchQuery.trim() || (selectedTag.startsWith('#') ? selectedTag : '');

    if (selectedTag === 'Trending 🔥' && !searchQuery.trim()) {
      // Pure fair engagement + recency + new creator reach without personal bias
      return rankReelsForDiscovery(baseList, '', undefined, {
        diversify: true,
        maxConsecutivePerCreator: 2,
        creatorFollowersMap,
      });
    }

    // Personalized fair relevance ranking with creator diversity & new creator reach
    return rankReelsForDiscovery(baseList, activeQuery, affinityProfile, {
      diversify: true,
      maxConsecutivePerCreator: 2,
      creatorFollowersMap,
    });
  }, [mergedReels, searchQuery, selectedTag, affinityProfile, creatorFollowersMap]);

  const visibleReels = useMemo(
    () => filteredReels.slice(0, visibleCount),
    [filteredReels, visibleCount]
  );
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
      { root: null, rootMargin: '400px' }
    );
    observer.observe(loadMoreSentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadMoreItems, visibleCount]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  // rAF-throttled backup scroll listener for inner scroll container
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!hasMore || scrollRafRef.current !== null) return;
      const el = e.currentTarget;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 400) {
          loadMoreItems();
        }
      });
    },
    [hasMore, loadMoreItems]
  );

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      {...pullHandlers}
      className="flex-1 flex flex-col bg-black text-white overflow-y-auto overscroll-y-contain scroll-smooth-gpu no-scrollbar pb-16 select-none"
    >
      {/* Top Search Bar */}
      <div className="p-3 sticky top-0 bg-black/95 backdrop-blur-md z-20 border-b border-zinc-900">
        <div className="relative">
          <div className="flex items-center gap-2 bg-[#1A1A1A] rounded-xl px-3 py-2 border border-zinc-800 focus-within:border-[#00FF88]/60 transition-colors">
            <Search size={16} className="text-zinc-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setTimeout(() => setIsSearchFocused(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  commitHistory(searchQuery.trim());
                  setIsSearchFocused(false);
                }
              }}
              placeholder={t.home.explorePlaceholder}
              className="flex-1 bg-transparent text-xs text-white placeholder-zinc-500 outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  playClickSound();
                  setSearchQuery('');
                }}
                className="text-zinc-400 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Instant Live Suggestions & Recent History Dropdown (Zero Reads) */}
          {isSearchFocused && liveSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl bg-[#141414] border border-zinc-800 shadow-2xl overflow-hidden z-30">
              {!searchQuery.trim() && searchHistory.length > 0 && (
                <div className="flex items-center justify-between px-3 pt-2 pb-1">
                  <span className="text-[10px] font-bold text-zinc-400">हाल की खोज और ट्रेंड्स</span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      playClickSound();
                      setSearchHistory(clearSearchHistory(currentUserUid));
                    }}
                    className="text-[10px] text-zinc-400 hover:text-[#00FF88] font-semibold"
                  >
                    साफ़ करें
                  </button>
                </div>
              )}
              <div className="py-1 max-h-60 overflow-y-auto no-scrollbar">
                {liveSuggestions.map((item) => (
                  <div
                    key={item.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      playClickSound();
                      commitHistory(item.value);
                      if (item.kind === 'creator' && item.user && onOpenUserProfile) {
                        setIsSearchFocused(false);
                        onOpenUserProfile(item.user);
                        return;
                      }
                      setSearchQuery(item.value);
                      if (item.kind === 'hashtag') {
                        setSelectedTag('All');
                      }
                      setIsSearchFocused(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-900 cursor-pointer transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                      {item.kind === 'history' ? (
                        <Clock size={12} className="text-zinc-400" />
                      ) : item.kind === 'hashtag' ? (
                        <Hash size={12} className="text-[#00FF88]" />
                      ) : item.kind === 'creator' ? (
                        <AtSign size={12} className="text-cyan-400" />
                      ) : (
                        <Search size={12} className="text-zinc-400" />
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{item.label}</p>
                      {item.sublabel && (
                        <p className="text-[10px] text-zinc-500 truncate">{item.sublabel}</p>
                      )}
                    </div>
                    {item.kind === 'history' && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          playClickSound();
                          setSearchHistory((prev) =>
                            removeSearchHistoryItem(currentUserUid, item.value, prev)
                          );
                        }}
                        className="text-zinc-500 hover:text-white p-1"
                        aria-label="Remove history item"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Dynamic Category & Trending Hashtag Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5">
          {tags.map((tag) => (
            <button
              key={tag}
              onClick={() => {
                playClickSound();
                setSelectedTag(tag);
                if (tag.startsWith('#')) {
                  commitHistory(tag);
                }
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                selectedTag === tag
                  ? 'bg-white text-black'
                  : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
              }`}
            >
              {tag === 'All' ? 'सभी' : tag === 'Reels' ? 'रील्स' : tag === 'Posts' ? 'पोस्ट' : tag}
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
          const isPost = isPostMediaItem(item);

          return (
            <div
              key={item.id}
              onClick={() => {
                playClickSound();
                if (searchQuery.trim()) commitHistory(searchQuery.trim());
                const thumbnailSrc = getAdaptiveThumbnailUrl(
                  item.posterUrl || item.videoUrl,
                  networkTier
                );
                onSelectReel({
                  ...item,
                  videoUrl: getAdaptiveVideoUrl(item.videoUrl, networkTier),
                  posterUrl: thumbnailSrc,
                });
              }}
              className={`feed-grid-item relative bg-zinc-950 overflow-hidden cursor-pointer group select-none active:opacity-90 transition-opacity ${
                isLarge ? 'row-span-2 col-span-1 aspect-[9/19]' : 'aspect-square'
              }`}
            >
              {/* Thumbnail Image Only (Video loads & plays only after user tap) */}
              <SmartImage
                src={item.posterUrl || item.videoUrl}
                alt={item.title}
                preset="grid"
                sizes={isLarge ? '(max-width: 480px) 36vw, 220px' : '(max-width: 480px) 34vw, 180px'}
                networkTier={networkTier}
                className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-200"
              />

              <div className="absolute inset-0 bg-black/15 group-hover:bg-black/30 transition-colors" />

              {/* Post/Reel Badge at Top-Right */}
              <div className="tile-blur absolute top-1.5 right-1.5 w-4.5 h-4.5 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center text-white">
                {isPost ? <ImageIcon size={9} /> : <Play size={8} className="fill-white ml-0.5" />}
              </div>

              {/* Views count pill at Bottom-Left */}
              <div className="tile-blur absolute bottom-1 left-1 px-1.5 py-0.5 rounded-sm bg-black/65 backdrop-blur-md text-white text-[9px] font-bold flex items-center gap-1">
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
            {mergedReels.length === 0 ? t.home.noVideosTitle : t.home.searchNoResultsTitle}
          </p>
          <p className="text-zinc-400 text-xs max-w-xs mb-5 leading-relaxed">
            {mergedReels.length === 0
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
