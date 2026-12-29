import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Search,
  Send,
  Film,
  User as UserIcon,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Loader2,
  Play,
  Eye,
  Bell,
  Heart,
  MessageCircle,
  UserPlus,
  Ban,
  Lock,
  Video,
  Crown,
  CornerDownRight,
  AtSign,
  Settings,
  Hash,
  Clock,
  TrendingUp,
  Image as ImageIcon,
  ShieldAlert,
  VolumeX,
  Flag,
  CheckCheck,
} from 'lucide-react';
import {
  ReelItem,
  UserProfile,
  NotificationItem,
  FollowListUser,
  FollowRequestItem,
  ChatParticipantProfile,
  ConversationItem,
  PrivateMessageItem,
  PrivacySettings,
  UserPresence,
} from '../types';
import { playClickSound } from '../utils/audio';
import { getActiveThemeColorHex, getEffectiveBadgeStatus } from '../utils/theme';
import {
  searchReelsAndUsersInFirebase,
  searchUsersByPrefixInFirebase,
  subscribeToDiscoveryReelsFromFirebase,
  subscribeToDiscoveryUsersFromFirebase,
  getUserReelsFromFirebase,
  getUserFollowCountsFromFirebase,
  getUserProfileFromFirebase,
  resolveFullUserProfileForNavigation,
  subscribeToUserConversations,
  subscribeToConversationMessages,
  sendPrivateMessageInFirebase,
  markConversationReadInFirebase,
  checkConversationExistsInFirebase,
  subscribeToUserPresence,
} from '../firebase/services';
import {
  evaluateProfileAccess,
  formatPresenceStatus,
} from '../utils/privacy';
import {
  buildConversationId,
  formatChatTimestamp,
  getOtherParticipantProfile,
  getUnreadCountForUser,
} from '../utils/chat';
import {
  getAdaptiveThumbnailUrl,
  getAdaptiveVideoUrl,
  getCloudinaryVideoThumbnailUrl,
} from '../utils/cloudinary';
import {
  TrendingHashtagItem,
  addSearchHistoryItem,
  buildLiveSuggestions,
  buildUserAffinityProfile,
  clearSearchHistory,
  computeTrendingHashtags,
  isPostMediaItem,
  loadSearchHistory,
  normalizeSearchQuery,
  rankCreatorsForDiscovery,
  rankReelsForDiscovery,
  rankUsersForSearch,
  removeSearchHistoryItem,
} from '../utils/discovery';
import { FollowListModal } from './FollowListModal';
import { SmartImage } from './SmartImage';
import { useLanguage } from '../i18n/LanguageContext';

interface MessagesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserProfile?: UserProfile;
  blockedUsernames?: string[];
  blockedByUsernames?: string[];
  initialPeer?: ChatParticipantProfile | null;
}

export const MessagesModal: React.FC<MessagesModalProps> = ({
  isOpen,
  onClose,
  currentUserProfile,
  blockedUsernames = [],
  blockedByUsernames = [],
  initialPeer = null,
}) => {
  const { t } = useLanguage();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activePeer, setActivePeer] = useState<ChatParticipantProfile | null>(null);
  const [activeConvExists, setActiveConvExists] = useState(false);
  const [messages, setMessages] = useState<PrivateMessageItem[]>([]);
  const [messageText, setMessageText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<UserProfile[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [isLoadingConvs, setIsLoadingConvs] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [peerPresence, setPeerPresence] = useState<UserPresence | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const currentUid = currentUserProfile?.uid || '';
  const isGuest =
    !currentUserProfile || currentUserProfile.isGuest || !currentUid || currentUid === 'guest_user';

  const allBlockedSet = React.useMemo(
    () => new Set<string>([...blockedUsernames, ...blockedByUsernames]),
    [blockedUsernames, blockedByUsernames]
  );

  // Subscribe to my real-time private conversations
  useEffect(() => {
    if (!isOpen || isGuest) {
      setConversations([]);
      setIsLoadingConvs(false);
      return;
    }
    setIsLoadingConvs(true);
    const unsub = subscribeToUserConversations(
      currentUid,
      (list) => {
        setConversations(list);
        setIsLoadingConvs(false);
      },
      () => {
        setIsLoadingConvs(false);
        setChatError('चैट लोड करने में समस्या आई।');
      }
    );
    return () => unsub();
  }, [isOpen, isGuest, currentUid]);

  // Reset modal navigation state when closed, or jump directly to initialPeer when opened from a notification
  useEffect(() => {
    if (!isOpen) {
      setActiveConvId(null);
      setActivePeer(null);
      setActiveConvExists(false);
      setMessages([]);
      setMessageText('');
      setChatError(null);
      setUserSearchTerm('');
      setUserSearchResults([]);
      return;
    }
    if (
      initialPeer &&
      !isGuest &&
      initialPeer.uid &&
      initialPeer.uid !== currentUid &&
      !allBlockedSet.has(initialPeer.username)
    ) {
      const convId = buildConversationId(currentUid, initialPeer.uid);
      setChatError(null);
      setActivePeer(initialPeer);
      setActiveConvId(convId);
      setActiveConvExists(false);
      void checkConversationExistsInFirebase(currentUid, initialPeer.uid).then((exists) => {
        setActiveConvExists(exists);
      });
    }
  }, [isOpen, initialPeer, isGuest, currentUid, allBlockedSet]);

  // Keep activeConvExists synced with live conversation list
  useEffect(() => {
    if (!activeConvId) return;
    if (conversations.some((c) => c.id === activeConvId)) {
      setActiveConvExists(true);
    }
  }, [activeConvId, conversations]);

  // Subscribe to real-time messages for the active conversation (only when conversation exists)
  useEffect(() => {
    if (!isOpen || isGuest || !activeConvId || !activeConvExists) {
      setMessages([]);
      setIsLoadingMessages(false);
      return;
    }
    setIsLoadingMessages(true);
    const unsub = subscribeToConversationMessages(
      activeConvId,
      currentUid,
      (list) => {
        setMessages(list);
        setIsLoadingMessages(false);
      },
      () => {
        setIsLoadingMessages(false);
        setChatError('मैसेज लोड करने में समस्या आई।');
      }
    );
    return () => unsub();
  }, [isOpen, isGuest, activeConvId, activeConvExists, currentUid]);

  // Mark incoming unread messages as read automatically while chat is open
  useEffect(() => {
    if (!isOpen || isGuest || !activeConvId) return;
    const conv = conversations.find((c) => c.id === activeConvId);
    if (!conv) return;
    const unreadIncomingIds = messages
      .filter((m) => m.recipientUid === currentUid && !m.readAt)
      .map((m) => m.id);
    const unreadCount = getUnreadCountForUser(conv, currentUid);
    if (unreadCount > 0 || unreadIncomingIds.length > 0) {
      void markConversationReadInFirebase({
        conversation: conv,
        currentUid,
        unreadIncomingMessageIds: unreadIncomingIds,
      });
    }
  }, [isOpen, isGuest, activeConvId, conversations, messages, currentUid]);

  // Scroll smoothly to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConvId]);

  // Debounced user search inside inbox to start a new real private chat
  useEffect(() => {
    if (!isOpen || isGuest || activeConvId) return;
    const term = userSearchTerm.trim();
    if (!term) {
      setUserSearchResults([]);
      setIsSearchingUsers(false);
      return;
    }
    let cancelled = false;
    setIsSearchingUsers(true);
    const timer = window.setTimeout(() => {
      void searchReelsAndUsersInFirebase(term)
        .then(({ users }) => {
          if (cancelled) return;
          const filtered = users.filter(
            (u) =>
              Boolean(u.uid) &&
              u.uid !== currentUid &&
              u.uid !== 'guest_user' &&
              !allBlockedSet.has(u.username)
          );
          setUserSearchResults(filtered.slice(0, 12));
        })
        .catch(() => {
          if (!cancelled) setUserSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingUsers(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, isGuest, activeConvId, userSearchTerm, currentUid, allBlockedSet]);

  const activeConversation = activeConvId
    ? conversations.find((c) => c.id === activeConvId) || null
    : null;
  const resolvedPeer = activeConversation
    ? getOtherParticipantProfile(activeConversation, currentUid)
    : activePeer;
  const isChatUserBlocked = Boolean(resolvedPeer && allBlockedSet.has(resolvedPeer.username));

  // Subscribe to active chat peer's privacy-filtered real-time presence
  useEffect(() => {
    if (!isOpen || isGuest || !activeConvId || !resolvedPeer?.uid || isChatUserBlocked) {
      setPeerPresence(null);
      return;
    }
    const unsub = subscribeToUserPresence(resolvedPeer.uid, (p) => {
      setPeerPresence(p);
    });
    return () => unsub();
  }, [isOpen, isGuest, activeConvId, resolvedPeer?.uid, isChatUserBlocked]);

  if (!isOpen) return null;

  const visibleConversations = conversations.filter((c) => {
    const peer = getOtherParticipantProfile(c, currentUid);
    return !allBlockedSet.has(peer.username);
  });

  const openConversation = (conv: ConversationItem) => {
    const peer = getOtherParticipantProfile(conv, currentUid);
    if (allBlockedSet.has(peer.username)) return;
    playClickSound();
    setChatError(null);
    setActivePeer(peer);
    setActiveConvId(conv.id);
    setActiveConvExists(true);
  };

  const startChatWithUser = async (user: UserProfile) => {
    if (isGuest || !user.uid || user.uid === currentUid || allBlockedSet.has(user.username)) return;
    playClickSound();
    setChatError(null);
    const convId = buildConversationId(currentUid, user.uid);
    setActivePeer({
      uid: user.uid,
      username: user.username,
      name: user.name || user.username,
      avatarUrl: user.avatarUrl || '',
    });
    setActiveConvId(convId);
    setUserSearchTerm('');
    setUserSearchResults([]);

    const alreadyLoaded = conversations.some((c) => c.id === convId);
    if (alreadyLoaded) {
      setActiveConvExists(true);
      return;
    }
    const exists = await checkConversationExistsInFirebase(currentUid, user.uid);
    setActiveConvExists(exists);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !messageText.trim() ||
      !activeConvId ||
      !resolvedPeer ||
      !resolvedPeer.uid ||
      isChatUserBlocked ||
      isSending ||
      !currentUserProfile
    ) {
      return;
    }

    const outgoing = messageText;
    setMessageText('');
    setChatError(null);
    setIsSending(true);
    try {
      await sendPrivateMessageInFirebase({
        sender: currentUserProfile,
        recipient: resolvedPeer,
        text: outgoing,
        blockedAllSet: allBlockedSet,
      });
      setActiveConvExists(true);
      playClickSound();
    } catch (err) {
      setMessageText(outgoing);
      setChatError(err instanceof Error ? err.message : 'मैसेज नहीं भेजा जा सका।');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 select-none">
      <div className="w-full max-w-sm h-[520px] bg-[#1A1A1A] border border-zinc-800 rounded-2xl flex flex-col shadow-2xl overflow-hidden animate-scaleUp">
        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {activeConvId && (
              <button
                onClick={() => {
                  setActiveConvId(null);
                  setActivePeer(null);
                  setActiveConvExists(false);
                  setChatError(null);
                }}
                className="text-zinc-400 hover:text-white mr-1 text-sm font-bold"
              >
                ‹
              </button>
            )}
            <div className="min-w-0">
              <span className="font-bold text-white text-sm truncate block">
                {activeConvId ? resolvedPeer?.name || `@${resolvedPeer?.username || 'user'}` : 'Direct Messages'}
              </span>
              {activeConvId && !isChatUserBlocked && (() => {
                const status = formatPresenceStatus({ presence: peerPresence, isHindi: true });
                if (!status.label) return null;
                return (
                  <span className={`text-[10px] flex items-center gap-1 leading-none mt-0.5 ${status.isOnline ? 'text-[#00FF88]' : 'text-zinc-400'}`}>
                    {status.isOnline && <span className="w-1.5 h-1.5 rounded-full bg-[#00FF88] inline-block" />}
                    {status.label}
                  </span>
                );
              })()}
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-zinc-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        {isGuest ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
            <div className="w-14 h-14 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-zinc-500">
              <MessageCircle size={24} />
            </div>
            <p className="text-sm font-bold text-zinc-200">मैसेज भेजने और पढ़ने के लिए लॉगिन करें</p>
          </div>
        ) : !activeConvId ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Search users to start a private chat */}
            <div className="px-3 py-2 border-b border-zinc-800/70">
              <div className="relative flex items-center">
                <Search size={14} className="absolute left-3 text-zinc-500 pointer-events-none" />
                <input
                  type="text"
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  placeholder="यूज़र खोजें..."
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-full text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88]"
                />
              </div>
            </div>

            {chatError && (
              <div className="px-3 py-1.5 bg-rose-500/10 border-b border-rose-500/20 text-[11px] text-rose-300 text-center">
                {chatError}
              </div>
            )}

            {userSearchTerm.trim() ? (
              isSearchingUsers ? (
                <div className="flex-1 flex items-center justify-center text-zinc-400 gap-2 text-xs">
                  <Loader2 size={16} className="animate-spin text-[#00FF88]" />
                  <span>खोज रहे हैं...</span>
                </div>
              ) : userSearchResults.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-zinc-500 text-xs px-6 text-center">
                  कोई यूज़र नहीं मिला
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60">
                  {userSearchResults.map((user) => (
                    <div
                      key={user.uid || user.username}
                      onClick={() => void startChatWithUser(user)}
                      className="p-3 flex items-center gap-3 hover:bg-zinc-800/50 cursor-pointer transition-colors"
                    >
                      <SmartImage
                        src={user.avatarUrl}
                        alt={user.name || user.username}
                        preset="avatar"
                        sizes="44px"
                        className="w-10 h-10 rounded-full object-cover bg-zinc-800"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {user.name || user.username}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">@{user.username}</p>
                      </div>
                      <Send size={13} className="text-[#00FF88] shrink-0" />
                    </div>
                  ))}
                </div>
              )
            ) : isLoadingConvs ? (
              <div className="flex-1 flex items-center justify-center text-zinc-400">
                <Loader2 size={20} className="animate-spin text-[#00FF88]" />
              </div>
            ) : visibleConversations.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
                <div className="w-14 h-14 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-zinc-500">
                  <MessageCircle size={24} />
                </div>
                <p className="text-sm font-bold text-zinc-300">{t.home.noMessages}</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60">
                {visibleConversations.map((conv) => {
                  const peer = getOtherParticipantProfile(conv, currentUid);
                  const unreadCount = getUnreadCountForUser(conv, currentUid);
                  return (
                    <div
                      key={conv.id}
                      onClick={() => openConversation(conv)}
                      className="p-3 flex items-center gap-3 hover:bg-zinc-800/50 cursor-pointer transition-colors"
                    >
                      <div className="relative">
                        <SmartImage
                          src={peer.avatarUrl}
                          alt={peer.name}
                          preset="avatar"
                          sizes="48px"
                          className="w-11 h-11 rounded-full object-cover bg-zinc-800"
                        />
                        {unreadCount > 0 && (
                          <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#00FF88] border-2 border-[#1A1A1A] rounded-full" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-xs font-bold text-white truncate">{peer.name}</span>
                          <span className="text-[10px] text-zinc-500 shrink-0">
                            {formatChatTimestamp(conv.lastMessageAt)}
                          </span>
                        </div>
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            unreadCount > 0 ? 'text-white font-semibold' : 'text-zinc-400'
                          }`}
                        >
                          {conv.lastMessageText}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-between p-3 bg-zinc-950 overflow-hidden">
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {isLoadingMessages ? (
                <div className="h-full flex items-center justify-center text-zinc-400">
                  <Loader2 size={18} className="animate-spin text-[#00FF88]" />
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center px-4 text-xs text-zinc-500">
                  पहला निजी मैसेज भेजें...
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderUid === currentUid;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-3 py-2 rounded-2xl text-xs break-words ${
                          isMine
                            ? 'bg-[#00FF88] text-black font-medium'
                            : 'bg-zinc-800 text-zinc-200'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                        {isMine && (
                          <div className="text-[9px] text-black/60 text-right mt-0.5 leading-none">
                            {msg.readAt ? '✓✓' : '✓'}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {chatError && (
              <p className="text-[11px] text-rose-300 text-center pt-1">{chatError}</p>
            )}

            {isChatUserBlocked ? (
              <div className="pt-2.5 border-t border-zinc-800 text-center">
                <p className="text-xs font-semibold text-rose-300">
                  आप इस यूज़र को मैसेज नहीं भेज सकते
                </p>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSendMessage(e)} className="pt-2 flex gap-2">
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  maxLength={2000}
                  placeholder="Message..."
                  className="flex-1 px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-full text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88]"
                />
                <button
                  type="submit"
                  disabled={!messageText.trim() || isSending}
                  className="p-2 bg-[#00FF88] text-black rounded-full disabled:opacity-40"
                >
                  {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

function formatNotificationTime(createdAt: number): string {
  if (!createdAt) return 'अभी';
  const diffSec = Math.max(0, Math.floor((Date.now() - createdAt) / 1000));
  if (diffSec < 60) return 'अभी';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} मिनट पहले`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} घंटे पहले`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} दिन पहले`;
  return new Date(createdAt).toLocaleDateString('hi-IN', {
    day: 'numeric',
    month: 'short',
  });
}

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications?: NotificationItem[];
  followRequests?: FollowRequestItem[];
  onAcceptFollowRequest?: (req: FollowRequestItem) => Promise<void> | void;
  onDeclineFollowRequest?: (req: FollowRequestItem) => Promise<void> | void;
  onNotificationClick?: (notification: NotificationItem) => void;
  onActorProfileClick?: (username: string, uid?: string) => void;
  onOpenSettings?: () => void;
  unreadCount?: number;
  onMarkAllRead?: () => void;
  hasMore?: boolean;
  isLoadingOlder?: boolean;
  onLoadOlder?: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications = [],
  followRequests = [],
  onAcceptFollowRequest,
  onDeclineFollowRequest,
  onNotificationClick,
  onActorProfileClick,
  onOpenSettings,
  unreadCount = 0,
  onMarkAllRead,
  hasMore = false,
  isLoadingOlder = false,
  onLoadOlder,
}) => {
  const { language } = useLanguage();
  const [busyRequestUid, setBusyRequestUid] = useState<string | null>(null);

  if (!isOpen) return null;

  const sortedNotifications = [...notifications].sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );

  const renderTypeBadge = (type: NotificationItem['type']) => {
    if (type === 'like') {
      return (
        <span className="w-5 h-5 rounded-full bg-[#FF0050] text-white flex items-center justify-center border-2 border-[#1A1A1A]">
          <Heart size={10} className="fill-white" />
        </span>
      );
    }
    if (type === 'comment') {
      return (
        <span className="w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center border-2 border-[#1A1A1A]">
          <MessageCircle size={10} className="fill-white" />
        </span>
      );
    }
    if (type === 'reply') {
      return (
        <span className="w-5 h-5 rounded-full bg-violet-500 text-white flex items-center justify-center border-2 border-[#1A1A1A]">
          <CornerDownRight size={10} />
        </span>
      );
    }
    if (type === 'mention') {
      return (
        <span className="w-5 h-5 rounded-full bg-amber-400 text-black flex items-center justify-center border-2 border-[#1A1A1A]">
          <AtSign size={10} strokeWidth={2.5} />
        </span>
      );
    }
    if (type === 'message') {
      return (
        <span className="w-5 h-5 rounded-full bg-emerald-500 text-black flex items-center justify-center border-2 border-[#1A1A1A]">
          <MessageCircle size={10} className="fill-black" />
        </span>
      );
    }
    if (type === 'safety_warning') {
      return (
        <span className="w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center border-2 border-[#1A1A1A]">
          <ShieldAlert size={10} />
        </span>
      );
    }
    return (
      <span className="w-5 h-5 rounded-full bg-[#00FF88] text-black flex items-center justify-center border-2 border-[#1A1A1A]">
        <UserPlus size={10} />
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 select-none">
      <div className="w-full max-w-sm max-h-[520px] min-h-[340px] bg-black border border-zinc-800 rounded-2xl flex flex-col shadow-2xl overflow-hidden animate-scaleUp">
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-[#00FF88]" />
            <span className="font-bold text-white text-sm">
              {language === 'hi' ? 'नोटिफ़िकेशन' : 'Notifications'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && onMarkAllRead && (
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  onMarkAllRead();
                }}
                aria-label={language === 'hi' ? 'सभी पढ़ा हुआ मार्क करें' : 'Mark all as read'}
                title={language === 'hi' ? 'सभी पढ़ा हुआ मार्क करें' : 'Mark all as read'}
                className="p-1.5 text-zinc-400 hover:text-[#00FF88] rounded-full transition-colors"
              >
                <CheckCheck size={16} />
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  onOpenSettings();
                }}
                aria-label={language === 'hi' ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification Settings'}
                title={language === 'hi' ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification Settings'}
                className="p-1.5 text-zinc-400 hover:text-white rounded-full transition-colors"
              >
                <Settings size={16} />
              </button>
            )}
            <button onClick={onClose} className="p-1 text-zinc-400 hover:text-white">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60 p-2">
          {/* Follow Requests Section */}
          {followRequests.length > 0 && (
            <div className="pb-2 mb-1 space-y-2">
              <div className="px-2 pt-1 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <UserPlus size={13} className="text-[#00FF88]" />
                  <span className="text-xs font-extrabold text-white">फ़ॉलो रिक्वेस्ट</span>
                </div>
                <span className="text-[10px] font-bold bg-[#00FF88] text-black px-2 py-0.5 rounded-full">
                  {followRequests.length}
                </span>
              </div>

              <div className="space-y-1.5">
                {followRequests.map((req) => {
                  const isBusy = busyRequestUid === req.requesterUid;
                  return (
                    <div
                      key={req.requesterUid}
                      className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2"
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
                          sizes="40px"
                          className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0 bg-zinc-900"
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
                })}
              </div>
            </div>
          )}

          {sortedNotifications.length > 0 ? (
            <>
              {sortedNotifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    playClickSound();
                    onNotificationClick?.(n);
                  }}
                  className={`p-2.5 flex items-start gap-3 rounded-xl transition-colors cursor-pointer active:scale-[0.99] ${
                    n.read ? 'hover:bg-zinc-800/40' : 'bg-zinc-900/70 hover:bg-zinc-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      if (!onActorProfileClick) return;
                      e.stopPropagation();
                      playClickSound();
                      onActorProfileClick(n.actorUsername, n.actorUid);
                    }}
                    className="relative shrink-0 mt-0.5 text-left"
                    aria-label={n.actorUsername}
                  >
                    <SmartImage
                      src={
                        n.actorAvatar ||
                        `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
                          n.actorUsername || 'user'
                        )}`
                      }
                      alt={n.actorUsername}
                      preset="avatar"
                      sizes="44px"
                      className="w-10 h-10 rounded-full object-cover border border-zinc-700 bg-zinc-900"
                    />
                    <div className="absolute -bottom-1 -right-1">{renderTypeBadge(n.type)}</div>
                  </button>

                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white leading-snug break-words">
                      {n.message}
                    </p>
                    {n.reelTitle && (
                      <p className="text-[11px] text-zinc-400 mt-0.5 truncate">{n.reelTitle}</p>
                    )}
                    <span className="text-[10px] text-zinc-500 mt-1 block">
                      {formatNotificationTime(n.createdAt)}
                    </span>
                  </div>
                  {!n.read && (
                    <span
                      className="w-2 h-2 rounded-full bg-[#00FF88] shrink-0 mt-1.5"
                      aria-label={language === 'hi' ? 'अपठित' : 'Unread'}
                    />
                  )}
                </div>
              ))}

              {hasMore && onLoadOlder && (
                <div className="pt-2 pb-1 flex justify-center border-t-0">
                  <button
                    type="button"
                    disabled={isLoadingOlder}
                    onClick={() => {
                      playClickSound();
                      onLoadOlder();
                    }}
                    className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 flex items-center gap-2 transition-colors disabled:opacity-60"
                  >
                    {isLoadingOlder && <Loader2 size={13} className="animate-spin text-[#00FF88]" />}
                    <span>
                      {isLoadingOlder
                        ? language === 'hi'
                          ? 'लोड हो रहा है...'
                          : 'Loading...'
                        : language === 'hi'
                        ? 'पुरानी नोटिफ़िकेशन देखें'
                        : 'Load older notifications'}
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : followRequests.length === 0 ? (
            <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-6 py-10">
              <div className="w-12 h-12 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-zinc-500">
                <Bell size={20} />
              </div>
              <p className="text-sm font-bold text-zinc-300">
                {language === 'hi' ? 'अभी कोई नोटिफ़िकेशन नहीं' : 'No notifications yet'}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectReel: (reel: ReelItem) => void;
  localReels?: ReelItem[];
  currentUserProfile?: UserProfile;
  onToggleFollow?: (username: string) => void;
  blockedUsernames?: string[];
  blockedByUsernames?: string[];
  mutedUsernames?: string[];
  restrictedUsernames?: string[];
  privateUsernames?: string[];
  followersOnlyUsernames?: string[];
  onlyMeUsernames?: string[];
  sentFollowRequestUsernames?: string[];
  onBlockUser?: (target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }) => Promise<void> | void;
  onMuteUser?: (target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }) => Promise<void> | void;
  onUnmuteUser?: (username: string) => Promise<void> | void;
  onRestrictUser?: (target: {
    username: string;
    uid?: string;
    name?: string;
    avatarUrl?: string;
  }) => Promise<void> | void;
  onUnrestrictUser?: (username: string) => Promise<void> | void;
  onReportUser?: (target: {
    username: string;
    uid?: string;
    avatarUrl?: string;
    bio?: string;
  }, reason: string) => Promise<void> | void;
  initialSelectedUser?: UserProfile | null;
  onOpenCreate?: () => void;
}

type SearchFilterTab = 'all' | 'creators' | 'reels' | 'posts' | 'hashtags';

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  onSelectReel,
  localReels = [],
  currentUserProfile,
  onToggleFollow,
  blockedUsernames = [],
  blockedByUsernames = [],
  mutedUsernames = [],
  restrictedUsernames = [],
  privateUsernames = [],
  followersOnlyUsernames = [],
  onlyMeUsernames = [],
  sentFollowRequestUsernames = [],
  onBlockUser,
  onMuteUser,
  onUnmuteUser,
  onRestrictUser,
  onUnrestrictUser,
  onReportUser,
  initialSelectedUser = null,
  onOpenCreate,
}) => {
  const { t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<SearchFilterTab>('all');
  const [liveReelsPool, setLiveReelsPool] = useState<ReelItem[]>([]);
  const [liveUsersPool, setLiveUsersPool] = useState<UserProfile[]>([]);
  const [prefixUsersPool, setPrefixUsersPool] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [isInputFocused, setIsInputFocused] = useState(false);

  // Selected user profile view state
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [selectedUserFreshPrivate, setSelectedUserFreshPrivate] = useState<boolean | null>(null);
  const [selectedUserFreshPrivacy, setSelectedUserFreshPrivacy] = useState<PrivacySettings | null>(null);
  const [selectedUserPresence, setSelectedUserPresence] = useState<UserPresence | null>(null);
  const [selectedUserReels, setSelectedUserReels] = useState<ReelItem[]>([]);
  const [isLoadingUserReels, setIsLoadingUserReels] = useState(false);
  const [guestFollowNotice, setGuestFollowNotice] = useState<string | null>(null);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [isBlockingUser, setIsBlockingUser] = useState(false);
  const [showReportUserModal, setShowReportUserModal] = useState(false);
  const [selectedUserReportReason, setSelectedUserReportReason] = useState('नकली अकाउंट (Fake Account)');
  const [isReportingUser, setIsReportingUser] = useState(false);
  const [followListModalMode, setFollowListModalMode] = useState<'followers' | 'following' | null>(null);
  const [selectedUserFollowCounts, setSelectedUserFollowCounts] = useState<{
    followers: number;
    following: number;
  } | null>(null);

  const prefixSearchSeqRef = useRef(0);
  const userRequestSeqRef = useRef(0);

  const historyUid = currentUserProfile?.isGuest ? 'guest' : currentUserProfile?.uid || 'guest';

  // Reset or seed selected profile when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedUser(null);
      setSelectedUserFreshPrivate(null);
      setSelectedUserReels([]);
      setGuestFollowNotice(null);
      setShowBlockConfirm(false);
      setFollowListModalMode(null);
      setSelectedUserFollowCounts(null);
      setActiveFilter('all');
      setIsInputFocused(false);
      setPrefixUsersPool([]);
    } else {
      setSearchHistory(loadSearchHistory(historyUid));
      if (initialSelectedUser) {
        setSelectedUser(initialSelectedUser);
        setSelectedUserFreshPrivate(null);
        setFollowListModalMode(null);
        setGuestFollowNotice(null);
        setShowBlockConfirm(false);
      }
    }
  }, [isOpen, initialSelectedUser, historyUid]);

  const privateUsersSet = React.useMemo(
    () => new Set<string>(privateUsernames),
    [privateUsernames]
  );
  const followersOnlyUsersSet = React.useMemo(
    () => new Set<string>(followersOnlyUsernames),
    [followersOnlyUsernames]
  );
  const onlyMeUsersSet = React.useMemo(
    () => new Set<string>(onlyMeUsernames),
    [onlyMeUsernames]
  );
  const sentRequestSet = React.useMemo(
    () => new Set<string>(sentFollowRequestUsernames),
    [sentFollowRequestUsernames]
  );
  const followingSet = React.useMemo(
    () => new Set<string>(currentUserProfile?.followingList || []),
    [currentUserProfile?.followingList]
  );

  const affinityProfile = React.useMemo(
    () =>
      buildUserAffinityProfile({
        followingList: currentUserProfile?.followingList || [],
        reels: liveReelsPool.length > 0 ? liveReelsPool : localReels,
        searchHistory,
      }),
    [currentUserProfile?.followingList, liveReelsPool, localReels, searchHistory]
  );

  // Real-time bounded Firebase listeners while SearchModal is open
  // Unsubscribes automatically on close to keep Firestore reads minimal.
  useEffect(() => {
    if (!isOpen) return;

    let reelsLoaded = false;
    let usersLoaded = false;
    setIsLoading(true);

    const markLoadedIfReady = () => {
      if (reelsLoaded && usersLoaded) {
        setIsLoading(false);
      }
    };

    // Never leave spinner stuck on slow networks
    const fallbackTimer = window.setTimeout(() => {
      setIsLoading(false);
    }, 2500);

    const unsubReels = subscribeToDiscoveryReelsFromFirebase((loaded) => {
      reelsLoaded = true;
      setLiveReelsPool(loaded);
      markLoadedIfReady();
    }, 120);

    const unsubUsers = subscribeToDiscoveryUsersFromFirebase((loaded) => {
      usersLoaded = true;
      setLiveUsersPool(loaded);
      markLoadedIfReady();
    }, 120);

    return () => {
      window.clearTimeout(fallbackTimer);
      unsubReels();
      unsubUsers();
    };
  }, [isOpen]);

  // Targeted Firestore username prefix search fallback for handles beyond the bounded live pool
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = searchTerm.trim();
    const parsed = normalizeSearchQuery(trimmed);
    if (!parsed.clean || parsed.mode === 'hashtag' || parsed.clean.length < 2) {
      setPrefixUsersPool([]);
      return;
    }

    const seq = ++prefixSearchSeqRef.current;
    const timer = window.setTimeout(async () => {
      const matched = await searchUsersByPrefixInFirebase(trimmed, 12);
      if (seq === prefixSearchSeqRef.current) {
        setPrefixUsersPool(matched);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [isOpen, searchTerm]);

  // Load selected user's fresh privacy status, reels & follow counts when tapped
  useEffect(() => {
    if (!selectedUser) {
      setSelectedUserFollowCounts(null);
      setSelectedUserFreshPrivate(null);
      setSelectedUserFreshPrivacy(null);
      setSelectedUserPresence(null);
      return;
    }
    if (
      blockedUsernames.includes(selectedUser.username) ||
      blockedByUsernames.includes(selectedUser.username)
    ) {
      setSelectedUserReels([]);
      setSelectedUserFollowCounts({ followers: 0, following: 0 });
      setIsLoadingUserReels(false);
      return;
    }

    const seq = ++userRequestSeqRef.current;
    const targetId = selectedUser.uid || selectedUser.username;
    const viewerIsOwner = Boolean(
      currentUserProfile &&
        !currentUserProfile.isGuest &&
        ((currentUserProfile.uid && currentUserProfile.uid === selectedUser.uid) ||
          currentUserProfile.username === selectedUser.username)
    );
    const viewerFollowsTarget = Boolean(
      !currentUserProfile?.isGuest &&
        currentUserProfile?.followingList?.includes(selectedUser.username)
    );

    setIsLoadingUserReels(true);

    const loadSelectedUserData = async () => {
      const freshProfile = targetId ? await getUserProfileFromFirebase(targetId) : null;
      if (seq !== userRequestSeqRef.current) return;

      const effectivePrivacy = freshProfile?.privacySettings || selectedUser.privacySettings || null;
      const effectivePrivate = Boolean(
        (freshProfile ? freshProfile.isPrivate : selectedUser.isPrivate) ||
          effectivePrivacy?.requireFollowApproval ||
          privateUsersSet.has(selectedUser.username)
      );
      setSelectedUserFreshPrivate(effectivePrivate);
      setSelectedUserFreshPrivacy(effectivePrivacy);

      const access = evaluateProfileAccess({
        targetIsPrivate: effectivePrivate,
        privacySettings: effectivePrivacy,
        isOwner: viewerIsOwner,
        isApprovedFollower: viewerFollowsTarget,
        isBlocked: false,
      });
      if (!access.canViewPosts) {
        setSelectedUserReels([]);
        setIsLoadingUserReels(false);
        return;
      }

      const [fetchedReels, counts] = await Promise.all([
        getUserReelsFromFirebase(selectedUser.username),
        targetId ? getUserFollowCountsFromFirebase(targetId) : Promise.resolve(null),
      ]);
      if (seq !== userRequestSeqRef.current) return;

      setSelectedUserReels(fetchedReels);
      if (counts) {
        setSelectedUserFollowCounts(counts);
      }
      setIsLoadingUserReels(false);
    };

    void loadSelectedUserData();
  }, [
    selectedUser,
    blockedUsernames,
    blockedByUsernames,
    privateUsersSet,
    currentUserProfile?.uid,
    currentUserProfile?.isGuest,
    currentUserProfile?.username,
    currentUserProfile?.followingList,
  ]);

  const blockedAllSet = new Set<string>([...blockedUsernames, ...blockedByUsernames]);

  const isFollowingSelectedUser = Boolean(
    selectedUser &&
      !currentUserProfile?.isGuest &&
      currentUserProfile?.followingList?.includes(selectedUser.username)
  );
  const isOwnProfile = Boolean(
    selectedUser &&
      currentUserProfile &&
      !currentUserProfile.isGuest &&
      ((currentUserProfile.uid && currentUserProfile.uid === selectedUser.uid) ||
        currentUserProfile.username === selectedUser.username)
  );
  const isSelectedUserBlocked = Boolean(
    selectedUser && blockedAllSet.has(selectedUser.username)
  );
  const selectedUserAccess = evaluateProfileAccess({
    targetIsPrivate: Boolean(
      selectedUser &&
        (selectedUserFreshPrivate !== null
          ? selectedUserFreshPrivate
          : Boolean(selectedUser.isPrivate) || privateUsersSet.has(selectedUser.username))
    ),
    privacySettings: selectedUserFreshPrivacy || selectedUser?.privacySettings || null,
    isOwner: isOwnProfile,
    isApprovedFollower: isFollowingSelectedUser,
    isBlocked: isSelectedUserBlocked,
  });
  const isSelectedUserPrivate = selectedUserAccess.effectivePrivate;
  const canViewSelectedUserPrivateContent = selectedUserAccess.canViewPosts;
  const hasSentRequestToSelectedUser = Boolean(
    selectedUser &&
      isSelectedUserPrivate &&
      !isFollowingSelectedUser &&
      sentRequestSet.has(selectedUser.username)
  );

  // Subscribe to selected profile's real-time presence when permitted by privacy controls
  useEffect(() => {
    if (
      !isOpen ||
      !selectedUser?.uid ||
      isOwnProfile ||
      isSelectedUserBlocked ||
      (!selectedUserAccess.canViewOnlineStatus && !selectedUserAccess.canViewLastSeen)
    ) {
      setSelectedUserPresence(null);
      return;
    }
    const unsub = subscribeToUserPresence(selectedUser.uid, (p) => {
      setSelectedUserPresence(p);
    });
    return () => unsub();
  }, [
    isOpen,
    selectedUser?.uid,
    isOwnProfile,
    isSelectedUserBlocked,
    selectedUserAccess.canViewOnlineStatus,
    selectedUserAccess.canViewLastSeen,
  ]);

  if (!isOpen) return null;

  const filterVisibleReel = (r: ReelItem) => {
    if (!r || !r.id || !r.videoUrl) return false;
    if (r.isAutoHidden || (r.reportsCount || 0) >= 7) return false;
    if (r.isArchived || r.isDeleted) return false;
    if (blockedAllSet.has(r.user)) return false;
    const isOwn = Boolean(!currentUserProfile?.isGuest && currentUserProfile?.username === r.user);
    if (r.isAccountHidden && !isOwn) return false;
    if (!isOwn) {
      if (onlyMeUsersSet.has(r.user)) return false;
      if (
        (privateUsersSet.has(r.user) || followersOnlyUsersSet.has(r.user)) &&
        !followingSet.has(r.user)
      ) {
        return false;
      }
    }
    return true;
  };

  // Merge real-time Firebase reels with local interaction flags
  const localReelsById = new Map<string, ReelItem>();
  for (const r of localReels) {
    if (r?.id) localReelsById.set(r.id, r);
  }
  const mergedReelsById = new Map<string, ReelItem>();
  for (const r of liveReelsPool) {
    if (!r?.id) continue;
    const local = localReelsById.get(r.id);
    mergedReelsById.set(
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
  for (const r of localReels) {
    if (r?.id && !mergedReelsById.has(r.id)) {
      mergedReelsById.set(r.id, r);
    }
  }
  const safeAllReels = Array.from(mergedReelsById.values()).filter(filterVisibleReel);

  // Merge real-time users pool + targeted prefix matches, strictly excluding both-side blocks
  const mergedUsersByKey = new Map<string, UserProfile>();
  for (const u of [...liveUsersPool, ...prefixUsersPool]) {
    if (!u || !u.username || blockedAllSet.has(u.username)) continue;
    const key = u.uid || u.username.toLowerCase();
    if (!mergedUsersByKey.has(key)) mergedUsersByKey.set(key, u);
  }
  const safeAllUsers = Array.from(mergedUsersByKey.values());

  const creatorFollowersMap = new Map<string, number>();
  for (const u of safeAllUsers) {
    creatorFollowersMap.set(u.username.toLowerCase(), u.followers || 0);
  }

  const trimmedTerm = searchTerm.trim();
  const parsedQuery = normalizeSearchQuery(trimmedTerm);

  const visibleUserResults = !parsedQuery.clean
    ? rankCreatorsForDiscovery(safeAllUsers, safeAllReels, {
        excludeUid: currentUserProfile?.isGuest ? undefined : currentUserProfile?.uid,
        excludeUsername: currentUserProfile?.isGuest ? undefined : currentUserProfile?.username,
        followingSet,
        maxCount: 6,
      })
    : parsedQuery.mode === 'hashtag'
      ? []
      : rankUsersForSearch(safeAllUsers, trimmedTerm, followingSet).slice(0, 12);

  const visibleReelResults = rankReelsForDiscovery(
    safeAllReels,
    trimmedTerm,
    affinityProfile,
    {
      diversify: true,
      maxConsecutivePerCreator: 2,
      creatorFollowersMap,
    }
  ).slice(0, 30);

  const visibleVideoReels = visibleReelResults.filter((r) => !isPostMediaItem(r));
  const visiblePostItems = visibleReelResults.filter((r) => isPostMediaItem(r));

  const allTrendingHashtags = computeTrendingHashtags(safeAllReels, 24);
  const effectiveTrendingHashtags: TrendingHashtagItem[] = !parsedQuery.clean
    ? allTrendingHashtags.slice(0, 10)
    : parsedQuery.mode === 'creator'
      ? []
      : allTrendingHashtags.filter((h) => h.tag.includes(parsedQuery.clean)).slice(0, 8);

  const liveSuggestions = buildLiveSuggestions({
    query: trimmedTerm,
    reels: safeAllReels,
    users: safeAllUsers,
    trendingHashtags: allTrendingHashtags,
    history: searchHistory,
    maxTotal: 6,
  });

  const displayedUsers =
    activeFilter === 'all' || activeFilter === 'creators' ? visibleUserResults : [];
  const displayedHashtags =
    activeFilter === 'all' || activeFilter === 'hashtags' ? effectiveTrendingHashtags : [];
  const displayedMedia =
    activeFilter === 'reels'
      ? visibleVideoReels
      : activeFilter === 'posts'
        ? visiblePostItems
        : activeFilter === 'all'
          ? visibleReelResults
          : [];

  const totalResultsCount =
    activeFilter === 'creators'
      ? visibleUserResults.length
      : activeFilter === 'reels'
        ? visibleVideoReels.length
        : activeFilter === 'posts'
          ? visiblePostItems.length
          : activeFilter === 'hashtags'
            ? effectiveTrendingHashtags.length
            : visibleUserResults.length + visibleReelResults.length;

  const commitSearchTermToHistory = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setSearchHistory((prev) => addSearchHistoryItem(historyUid, clean, prev));
  };

  const applyQuickSearch = (term: string, tab: SearchFilterTab = 'all') => {
    playClickSound();
    setSearchTerm(term);
    setActiveFilter(tab);
    setIsInputFocused(false);
    commitSearchTermToHistory(term);
  };

  const handleOpenReel = (reel: ReelItem) => {
    playClickSound();
    if (trimmedTerm) commitSearchTermToHistory(trimmedTerm);
    onSelectReel({
      ...reel,
      videoUrl: getAdaptiveVideoUrl(reel.videoUrl),
      posterUrl: getAdaptiveThumbnailUrl(reel.posterUrl || reel.videoUrl),
    });
    onClose();
  };

  const handleSelectUserProfile = (user: UserProfile) => {
    playClickSound();
    commitSearchTermToHistory(`@${user.username}`);
    setGuestFollowNotice(null);
    setShowBlockConfirm(false);
    setFollowListModalMode(null);
    setSelectedUserFollowCounts(null);
    setSelectedUserFreshPrivate(null);
    setSelectedUserReels([]);
    setSelectedUser(user);
  };

  const handleToggleFollowWithCountSync = (targetUsername: string) => {
    if (!onToggleFollow) return;
    const wasFollowing = Boolean(currentUserProfile?.followingList?.includes(targetUsername));
    onToggleFollow(targetUsername);
    const targetIsPriv =
      selectedUser && selectedUser.username === targetUsername
        ? isSelectedUserPrivate
        : privateUsersSet.has(targetUsername);
    if (selectedUser && selectedUser.username === targetUsername && (wasFollowing || !targetIsPriv)) {
      setSelectedUserFollowCounts((prev) => {
        const baseFollowers = prev ? prev.followers : selectedUser.followers || 0;
        const baseFollowing = prev ? prev.following : selectedUser.following || 0;
        return {
          followers: Math.max(0, baseFollowers + (wasFollowing ? -1 : 1)),
          following: baseFollowing,
        };
      });
    }
  };

  const displayedFollowersCount = selectedUserFollowCounts
    ? selectedUserFollowCounts.followers
    : selectedUser?.followers || 0;
  const displayedFollowingCount = selectedUserFollowCounts
    ? selectedUserFollowCounts.following
    : selectedUser?.following || 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 select-none">
      <div className="relative w-full max-w-sm h-[620px] max-h-[92vh] bg-[#121418] border border-zinc-800 rounded-2xl flex flex-col shadow-2xl overflow-hidden animate-scaleUp">
        {/* ---------------- VIEW A: TAPPED USER PROFILE ---------------- */}
        {selectedUser ? (
          <>
            {/* Profile Top Header */}
            <div className="px-3 py-3 border-b border-zinc-800 flex items-center justify-between bg-black/50 shrink-0">
              <button
                onClick={() => {
                  playClickSound();
                  setSelectedUser(null);
                }}
                className="flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white px-1.5 py-1 rounded-lg hover:bg-zinc-800/80 transition-colors"
              >
                <ChevronLeft size={16} />
                <span>वापस</span>
              </button>
              <span className="text-xs font-bold text-white truncate max-w-[170px]">
                @{selectedUser.username}
              </span>
              <button
                onClick={() => {
                  playClickSound();
                  onClose();
                }}
                className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800/80"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Profile Body */}
            {isSelectedUserBlocked ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
                <div className="w-14 h-14 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-rose-400">
                  <Ban size={24} />
                </div>
                <p className="text-sm font-bold text-white">यह प्रोफ़ाइल उपलब्ध नहीं है</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto no-scrollbar">
                {/* User Info Card */}
                <div className="p-4 border-b border-zinc-800/80 space-y-3">
                  {(() => {
                    const selectedBadge = getEffectiveBadgeStatus(selectedUser);
                    const selectedThemeHex = getActiveThemeColorHex(selectedUser);
                    return (
                      <div className="flex items-center gap-3.5">
                        <SmartImage
                          src={
                            selectedUser.avatarUrl ||
                            `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
                              selectedUser.username
                            )}`
                          }
                          alt={selectedUser.name}
                          preset="avatar"
                          sizes="68px"
                          className="w-16 h-16 rounded-full object-cover border-2 shrink-0 bg-zinc-900"
                          style={{ borderColor: selectedThemeHex }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-extrabold text-white truncate">
                              {selectedUser.name || selectedUser.username}
                            </h3>
                            {selectedBadge.isBlueActive && (
                              <CheckCircle2 size={14} className="fill-[#0095F6] text-white shrink-0" />
                            )}
                            {selectedBadge.isPremiumActive && (
                              <Crown size={14} className="fill-[#FFD700] text-[#FFD700] shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-zinc-400 truncate">@{selectedUser.username}</p>
                          {!isOwnProfile && (() => {
                            const status = formatPresenceStatus({
                              presence: selectedUserPresence,
                              canViewOnline: selectedUserAccess.canViewOnlineStatus,
                              canViewLastSeen: selectedUserAccess.canViewLastSeen,
                              isHindi: true,
                            });
                            if (!status.label) return null;
                            return (
                              <p className={`text-[10px] mt-0.5 flex items-center gap-1 ${status.isOnline ? 'text-[#00FF88]' : 'text-zinc-400'}`}>
                                {status.isOnline && <span className="w-1.5 h-1.5 rounded-full bg-[#00FF88]" />}
                                {status.label}
                              </p>
                            );
                          })()}

                      {canViewSelectedUserPrivateContent && (
                        <div className="flex items-center gap-4 mt-2 text-[11px]">
                          <div>
                            <span className="font-bold text-white">{selectedUserReels.length}</span>{' '}
                            <span className="text-zinc-400">रील्स</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playClickSound();
                              setFollowListModalMode('followers');
                            }}
                            className="hover:opacity-80 active:scale-95 transition-transform cursor-pointer"
                          >
                            <span className="font-bold text-white">{displayedFollowersCount}</span>{' '}
                            <span className="text-zinc-400 hover:text-zinc-200">फ़ॉलोअर्स</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              playClickSound();
                              setFollowListModalMode('following');
                            }}
                            className="hover:opacity-80 active:scale-95 transition-transform cursor-pointer"
                          >
                            <span className="font-bold text-white">{displayedFollowingCount}</span>{' '}
                            <span className="text-zinc-400 hover:text-zinc-200">फ़ॉलोइंग</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                    );
                  })()}

                  {selectedUser.bio && (
                    <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line">
                      {selectedUser.bio}
                    </p>
                  )}

                  {guestFollowNotice && (
                    <div className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold text-center">
                      {guestFollowNotice}
                    </div>
                  )}

                  {!isOwnProfile && (
                    <div className="flex items-center gap-2">
                      {onToggleFollow && (
                        <button
                          onClick={() => {
                            if (
                              !currentUserProfile ||
                              currentUserProfile.isGuest ||
                              !currentUserProfile.uid ||
                              currentUserProfile.uid === 'guest_user'
                            ) {
                              setGuestFollowNotice('लॉगिन करें');
                              setTimeout(() => setGuestFollowNotice(null), 3000);
                              return;
                            }
                            handleToggleFollowWithCountSync(selectedUser.username);
                          }}
                          className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 ${
                            isFollowingSelectedUser || hasSentRequestToSelectedUser
                              ? 'bg-zinc-900 border border-zinc-700 text-white hover:bg-zinc-800'
                              : 'bg-[#00FF88] text-black hover:bg-[#00e57a]'
                          }`}
                        >
                          {isFollowingSelectedUser
                            ? 'फ़ॉलो कर रहे हैं'
                            : hasSentRequestToSelectedUser
                            ? 'रिक्वेस्ट भेजी गई'
                            : isSelectedUserPrivate
                            ? 'रिक्वेस्ट भेजें'
                            : 'फ़ॉलो करें'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !currentUserProfile ||
                            currentUserProfile.isGuest ||
                            !currentUserProfile.uid ||
                            currentUserProfile.uid === 'guest_user'
                          ) {
                            setGuestFollowNotice('लॉगिन करें');
                            setTimeout(() => setGuestFollowNotice(null), 3000);
                            return;
                          }
                          playClickSound();
                          setShowBlockConfirm(true);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-500/15 border border-rose-500/40 text-rose-400 hover:bg-rose-500/25 transition-all active:scale-95 flex items-center gap-1.5 shrink-0"
                      >
                        <Ban size={13} />
                        <span>ब्लॉक करें</span>
                      </button>
                    </div>
                  )}

                  {!isOwnProfile && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(() => {
                        const isMuted = mutedUsernames.includes(selectedUser.username);
                        const isRestricted = restrictedUsernames.includes(selectedUser.username);
                        const guardGuest = () => {
                          if (
                            !currentUserProfile ||
                            currentUserProfile.isGuest ||
                            !currentUserProfile.uid ||
                            currentUserProfile.uid === 'guest_user'
                          ) {
                            setGuestFollowNotice('लॉगिन करें');
                            setTimeout(() => setGuestFollowNotice(null), 3000);
                            return true;
                          }
                          return false;
                        };
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                if (guardGuest()) return;
                                playClickSound();
                                if (isMuted) {
                                  void onUnmuteUser?.(selectedUser.username);
                                } else {
                                  void onMuteUser?.({
                                    username: selectedUser.username,
                                    uid: selectedUser.uid,
                                    name: selectedUser.name,
                                    avatarUrl: selectedUser.avatarUrl,
                                  });
                                }
                              }}
                              className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border flex items-center justify-center gap-1 transition-colors ${
                                isMuted
                                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                              }`}
                            >
                              <VolumeX size={11} />
                              <span>{isMuted ? 'अनम्यूट' : 'म्यूट'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (guardGuest()) return;
                                playClickSound();
                                if (isRestricted) {
                                  void onUnrestrictUser?.(selectedUser.username);
                                } else {
                                  void onRestrictUser?.({
                                    username: selectedUser.username,
                                    uid: selectedUser.uid,
                                    name: selectedUser.name,
                                    avatarUrl: selectedUser.avatarUrl,
                                  });
                                }
                              }}
                              className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border flex items-center justify-center gap-1 transition-colors ${
                                isRestricted
                                  ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                              }`}
                            >
                              <ShieldAlert size={11} />
                              <span>{isRestricted ? 'सीमित हटाएँ' : 'सीमित करें'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (guardGuest()) return;
                                playClickSound();
                                setShowReportUserModal(true);
                              }}
                              className="py-1.5 px-2 rounded-lg text-[10px] font-bold border bg-zinc-900 border-zinc-800 text-rose-300 hover:bg-rose-500/10 flex items-center justify-center gap-1 transition-colors"
                            >
                              <Flag size={11} />
                              <span>रिपोर्ट</span>
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* User's Real Firebase Reels Grid OR Private Account Gate */}
                <div className="p-2.5">
                  {!canViewSelectedUserPrivateContent ? (
                    <div className="py-14 px-5 flex flex-col items-center justify-center text-center bg-black/70 border border-zinc-800 rounded-2xl my-2">
                      <div className="w-14 h-14 rounded-full bg-zinc-950 border border-zinc-800 flex items-center justify-center mb-3 text-white">
                        <Lock size={24} />
                      </div>
                      <p className="text-sm font-extrabold text-white">
                        {selectedUserAccess.restrictionReason === 'only_me'
                          ? 'यह सामग्री निजी है'
                          : 'यह अकाउंट प्राइवेट है'}
                      </p>
                      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed max-w-[240px]">
                        {selectedUserAccess.restrictionReason === 'only_me'
                          ? 'इस यूज़र ने अपनी प्रोफ़ाइल/पोस्ट केवल स्वयं के लिए सीमित की हैं।'
                          : 'इनकी रीलें और पोस्ट देखने के लिए फ़ॉलो रिक्वेस्ट भेजें।'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5 px-1 pb-2">
                        <Film size={13} className="text-[#00FF88]" />
                        <span className="text-xs font-bold text-zinc-200">रील्स</span>
                      </div>

                      {isLoadingUserReels ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
                          <Loader2 size={20} className="animate-spin text-[#00FF88]" />
                          <span className="text-xs">रील्स लोड हो रही हैं...</span>
                        </div>
                      ) : selectedUserReels.length > 0 ? (
                        <div className="grid grid-cols-3 gap-1.5">
                          {selectedUserReels.map((reel) => {
                            const thumb = getAdaptiveThumbnailUrl(reel.posterUrl || reel.videoUrl);
                            return (
                              <div
                                key={reel.id}
                                onClick={() => handleOpenReel(reel)}
                                className="relative aspect-[3/4] bg-zinc-900 rounded-xl overflow-hidden cursor-pointer group border border-zinc-800/70 hover:border-[#00FF88]/60 transition-all"
                              >
                                {thumb && thumb !== reel.videoUrl ? (
                                  <SmartImage
                                    src={reel.posterUrl || reel.videoUrl}
                                    alt={reel.title}
                                    preset="grid"
                                    sizes="(max-width: 480px) 32vw, 140px"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                ) : (
                                  <video
                                    src={reel.videoUrl}
                                    muted
                                    playsInline
                                    preload="none"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
                                <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center text-white">
                                  <Play size={9} className="fill-white ml-0.5" />
                                </div>
                                <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 text-[10px] font-bold text-white drop-shadow">
                                  <Eye size={10} />
                                  <span>{reel.views}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-12 flex flex-col items-center justify-center text-center px-4">
                          <div className="w-11 h-11 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-2 text-zinc-500">
                            <Film size={18} />
                          </div>
                          <p className="text-xs font-semibold text-zinc-400">अभी कोई रील नहीं है</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Block Confirmation Dialog on Profile */}
            {showBlockConfirm && selectedUser && (
              <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
                <div className="w-full max-w-xs bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-4">
                  <div className="flex items-center gap-2 pb-2.5 border-b border-zinc-800">
                    <Ban size={18} className="text-rose-400 shrink-0" />
                    <h4 className="font-bold text-white text-sm">यूज़र को ब्लॉक करें</h4>
                  </div>

                  <p className="text-xs text-zinc-200 leading-relaxed">
                    क्या आप @{selectedUser.username} को ब्लॉक करना चाहते हैं? वह आपकी रीलें, स्टोरी और प्रोफ़ाइल नहीं देख पाएगा, और आप उसकी नहीं देख पाएँगे।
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
                      रद्द करें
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
                            username: selectedUser.username,
                            uid: selectedUser.uid,
                            name: selectedUser.name,
                            avatarUrl: selectedUser.avatarUrl,
                          });
                          setShowBlockConfirm(false);
                          setSelectedUser(null);
                        } finally {
                          setIsBlockingUser(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg active:scale-95 disabled:opacity-50"
                    >
                      {isBlockingUser ? 'ब्लॉक हो रहा है...' : 'हाँ, ब्लॉक करें'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Report User Profile Modal */}
            {showReportUserModal && selectedUser && (
              <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
                <div className="w-full max-w-xs bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
                    <div className="flex items-center gap-2">
                      <Flag size={16} className="text-rose-400" />
                      <h4 className="font-bold text-white text-sm">अकाउंट रिपोर्ट करें</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowReportUserModal(false)}
                      className="text-zinc-400 hover:text-white"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {[
                      'नकली अकाउंट (Fake Account)',
                      'स्पैम या ठगी (Spam / Scam)',
                      'उत्पीड़न या धमकी (Harassment)',
                      'गलत पहचान (Impersonation)',
                      'नफ़रत या अश्लील सामग्री',
                    ].map((reason) => (
                      <label
                        key={reason}
                        onClick={() => setSelectedUserReportReason(reason)}
                        className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer ${
                          selectedUserReportReason === reason
                            ? 'border-rose-500 bg-rose-500/10 text-white'
                            : 'border-zinc-800 bg-zinc-900/60 text-zinc-300'
                        }`}
                      >
                        <input
                          type="radio"
                          checked={selectedUserReportReason === reason}
                          onChange={() => setSelectedUserReportReason(reason)}
                          className="accent-rose-500"
                        />
                        <span>{reason}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                    <button
                      type="button"
                      disabled={isReportingUser}
                      onClick={() => setShowReportUserModal(false)}
                      className="px-3 py-1.5 rounded-xl text-xs bg-zinc-800 text-zinc-300"
                    >
                      रद्द करें
                    </button>
                    <button
                      type="button"
                      disabled={isReportingUser}
                      onClick={async () => {
                        if (!onReportUser) return;
                        playClickSound();
                        setIsReportingUser(true);
                        try {
                          await onReportUser(
                            {
                              username: selectedUser.username,
                              uid: selectedUser.uid,
                              avatarUrl: selectedUser.avatarUrl,
                              bio: selectedUser.bio,
                            },
                            selectedUserReportReason
                          );
                          setShowReportUserModal(false);
                        } finally {
                          setIsReportingUser(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
                    >
                      {isReportingUser ? 'भेजा जा रहा है...' : 'रिपोर्ट भेजें'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Selected User Followers / Following Modal (Privacy-Protected) */}
            {followListModalMode && (
              <FollowListModal
                isOpen={true}
                mode={followListModalMode}
                targetUid={selectedUser.uid}
                targetUsername={selectedUser.username}
                targetIsPrivate={isSelectedUserPrivate}
                totalCount={
                  followListModalMode === 'followers'
                    ? displayedFollowersCount
                    : displayedFollowingCount
                }
                currentUserProfile={currentUserProfile}
                blockedUsernames={blockedUsernames}
                blockedByUsernames={blockedByUsernames}
                sentFollowRequestUsernames={sentFollowRequestUsernames}
                onClose={() => setFollowListModalMode(null)}
                onToggleFollow={handleToggleFollowWithCountSync}
                onSelectUser={async (u: FollowListUser) => {
                  setFollowListModalMode(null);
                  const fullProfile = await resolveFullUserProfileForNavigation(u);
                  handleSelectUserProfile(fullProfile);
                }}
              />
            )}
          </>
        ) : (
          /* ---------------- VIEW B: SMART FIREBASE SEARCH & DISCOVERY ---------------- */
          <>
            {/* Search Input Bar */}
            <div className="p-3 border-b border-zinc-800 space-y-2 shrink-0 bg-black/50">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    autoFocus
                    value={searchTerm}
                    onFocus={() => setIsInputFocused(true)}
                    onBlur={() => setTimeout(() => setIsInputFocused(false), 180)}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchTerm.trim()) {
                        commitSearchTermToHistory(searchTerm.trim());
                        setIsInputFocused(false);
                      }
                    }}
                    placeholder={t.home.searchPlaceholder}
                    className="w-full pl-8 pr-7 py-2 bg-zinc-900 border border-zinc-800 rounded-full text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88]"
                  />
                  {searchTerm && (
                    <button
                      onClick={() => {
                        playClickSound();
                        setSearchTerm('');
                        setActiveFilter('all');
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs w-4 h-4 flex items-center justify-center rounded-full hover:bg-zinc-800"
                      title={t.home.clearSearch}
                    >
                      ✕
                    </button>
                  )}
                </div>
                <button
                  onClick={() => {
                    playClickSound();
                    onClose();
                  }}
                  className="text-xs text-zinc-400 hover:text-white px-2 py-1 rounded hover:bg-zinc-800 transition-colors"
                >
                  {t.common.close}
                </button>
              </div>

              {/* Compact Filter Tabs when searching */}
              {trimmedTerm && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                  {(
                    [
                      { id: 'all', label: 'सभी' },
                      { id: 'creators', label: `क्रिएटर्स (${visibleUserResults.length})` },
                      { id: 'reels', label: `रील्स (${visibleVideoReels.length})` },
                      { id: 'posts', label: `पोस्ट (${visiblePostItems.length})` },
                      { id: 'hashtags', label: `हैशटैग (${effectiveTrendingHashtags.length})` },
                    ] as Array<{ id: SearchFilterTab; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        playClickSound();
                        setActiveFilter(tab.id);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition-colors ${
                        activeFilter === tab.id
                          ? 'bg-white text-black'
                          : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:bg-zinc-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Instant Live Suggestions (Zero Firestore Reads) */}
            {isInputFocused && trimmedTerm && liveSuggestions.length > 0 && (
              <div className="px-2.5 py-2 border-b border-zinc-800/80 bg-zinc-950/95 shrink-0 space-y-1">
                {liveSuggestions.slice(0, 5).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (item.kind === 'creator' && item.user) {
                        handleSelectUserProfile(item.user);
                      } else if (item.kind === 'hashtag') {
                        applyQuickSearch(item.value, 'all');
                      } else {
                        applyQuickSearch(item.value, 'all');
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-900 text-left transition-colors"
                  >
                    <span className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                      {item.kind === 'history' ? (
                        <Clock size={11} className="text-zinc-400" />
                      ) : item.kind === 'hashtag' ? (
                        <Hash size={11} className="text-[#00FF88]" />
                      ) : item.kind === 'creator' ? (
                        <AtSign size={11} className="text-cyan-400" />
                      ) : (
                        <Search size={11} className="text-zinc-400" />
                      )}
                    </span>
                    <span className="text-[11px] font-semibold text-white truncate flex-1">
                      {item.label}
                    </span>
                    {item.sublabel && (
                      <span className="text-[10px] text-zinc-500 shrink-0">{item.sublabel}</span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Results Container */}
            <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col">
              {/* Empty-Query Discovery: Search History + Trending Hashtags */}
              {!trimmedTerm && (searchHistory.length > 0 || effectiveTrendingHashtags.length > 0) && (
                <div className="px-3 pt-3 pb-1 space-y-3 shrink-0">
                  {searchHistory.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Clock size={12} className="text-zinc-400" />
                          <span className="text-[11px] font-bold text-zinc-300">हाल की खोज</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setSearchHistory(clearSearchHistory(historyUid));
                          }}
                          className="text-[10px] text-zinc-400 hover:text-[#00FF88] font-semibold"
                        >
                          सभी हटाएं
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {searchHistory.map((term) => (
                          <div
                            key={term}
                            className="inline-flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-full pl-2.5 pr-1.5 py-1"
                          >
                            <button
                              type="button"
                              onClick={() => applyQuickSearch(term)}
                              className="text-[11px] font-medium text-zinc-200 hover:text-white max-w-[140px] truncate"
                            >
                              {term}
                            </button>
                            <button
                              type="button"
                              aria-label="Remove search item"
                              onClick={() => {
                                playClickSound();
                                setSearchHistory((prev) =>
                                  removeSearchHistoryItem(historyUid, term, prev)
                                );
                              }}
                              className="text-zinc-500 hover:text-white p-0.5"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {effectiveTrendingHashtags.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <TrendingUp size={12} className="text-[#00FF88]" />
                        <span className="text-[11px] font-bold text-zinc-300">ट्रेंडिंग हैशटैग</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {effectiveTrendingHashtags.slice(0, 8).map((tag) => (
                          <button
                            key={tag.tag}
                            type="button"
                            onClick={() => applyQuickSearch(`#${tag.displayTag}`, 'all')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-[#00FF88]/50 text-[11px] font-semibold text-zinc-100 transition-colors"
                          >
                            <span className="text-[#00FF88]">#</span>
                            <span>{tag.displayTag}</span>
                            <span className="text-[9px] text-zinc-500">{tag.count}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Section Header */}
              <div className="px-3 pt-3 pb-2 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5">
                  <Film size={13} className="text-[#00FF88]" />
                  <span className="text-[11px] font-bold text-zinc-200">
                    {trimmedTerm ? t.home.resultsFor(trimmedTerm) : t.home.latestReels}
                  </span>
                  {!isLoading && (
                    <span className="text-[10px] bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded-full font-semibold">
                      {totalResultsCount}
                    </span>
                  )}
                </div>

                {trimmedTerm && (
                  <button
                    onClick={() => {
                      playClickSound();
                      setSearchTerm('');
                      setActiveFilter('all');
                    }}
                    className="text-[10px] text-[#00FF88] hover:underline font-semibold"
                  >
                    {t.home.clearSearch}
                  </button>
                )}
              </div>

              {isLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2.5 py-16 text-zinc-400">
                  <Loader2 size={24} className="animate-spin text-[#00FF88]" />
                  <p className="text-xs font-medium">{t.home.searchingFirebase}</p>
                </div>
              ) : totalResultsCount === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
                  <div className="w-18 h-18 rounded-3xl bg-gradient-to-tr from-[#00FF88]/15 via-[#00E5FF]/10 to-purple-500/15 border border-[#00FF88]/30 flex items-center justify-center mb-4 shadow-[0_0_25px_rgba(0,255,136,0.12)]">
                    {trimmedTerm ? (
                      <Search size={26} className="text-zinc-400" />
                    ) : (
                      <Film size={28} className="text-[#00FF88]" />
                    )}
                  </div>
                  <p className="text-base font-extrabold text-white mb-1.5 leading-snug">
                    {trimmedTerm ? t.home.searchNoResultsTitle : t.home.noVideosTitle}
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed max-w-[260px] mb-5">
                    {trimmedTerm
                      ? t.home.searchNoResultsDesc(trimmedTerm)
                      : t.home.noVideosDesc}
                  </p>
                  {onOpenCreate && (
                    <button
                      onClick={() => {
                        playClickSound();
                        onClose();
                        onOpenCreate();
                      }}
                      className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#00FF88] to-[#00E5FF] text-black text-xs font-extrabold flex items-center gap-2 hover:brightness-105 transition-transform active:scale-95 shadow-[0_4px_20px_rgba(0,255,136,0.28)]"
                    >
                      <Video size={15} strokeWidth={2.5} />
                      <span>{t.home.createReelBtn}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="px-2.5 pb-4 space-y-4">
                  {/* Matched Hashtags (when searching) */}
                  {trimmedTerm && displayedHashtags.length > 0 && (activeFilter === 'hashtags' || activeFilter === 'all') && (
                    <div>
                      <div className="flex items-center gap-1.5 px-1 pb-2">
                        <Hash size={12} className="text-[#00FF88]" />
                        <span className="text-[11px] font-bold text-zinc-300">हैशटैग</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {displayedHashtags.map((tag) => (
                          <button
                            key={tag.tag}
                            type="button"
                            onClick={() => applyQuickSearch(`#${tag.displayTag}`, 'all')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900/85 hover:bg-zinc-800 border border-zinc-800 hover:border-[#00FF88]/50 text-xs font-semibold text-white transition-colors"
                          >
                            <span className="text-[#00FF88]">#</span>
                            <span>{tag.displayTag}</span>
                            <span className="text-[10px] text-zinc-400">{tag.count} पोस्ट</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matched Users (when searching) */}
                  {displayedUsers.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 px-1 pb-2">
                        <UserIcon size={12} className="text-[#00FF88]" />
                        <span className="text-[11px] font-bold text-zinc-300">यूज़र</span>
                      </div>
                      <div className="space-y-1.5">
                        {displayedUsers.map((user) => (
                          <button
                            key={user.uid || user.username}
                            type="button"
                            onClick={() => handleSelectUserProfile(user)}
                            className="w-full p-2.5 rounded-xl bg-zinc-900/80 hover:bg-zinc-800/90 border border-zinc-800/80 hover:border-[#00FF88]/40 flex items-center gap-3 text-left transition-all active:scale-[0.99]"
                          >
                            <SmartImage
                              src={
                                user.avatarUrl ||
                                `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
                                  user.username
                                )}`
                              }
                              alt={user.name || user.username}
                              preset="avatar"
                              sizes="44px"
                              className="w-10 h-10 rounded-full object-cover border border-zinc-700 shrink-0 bg-zinc-950"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-bold text-white truncate">
                                  {user.name || user.username}
                                </span>
                                {getEffectiveBadgeStatus(user).isBlueActive && (
                                  <CheckCircle2
                                    size={12}
                                    className="fill-[#0095F6] text-white shrink-0"
                                  />
                                )}
                                {getEffectiveBadgeStatus(user).isPremiumActive && (
                                  <Crown
                                    size={12}
                                    className="fill-[#FFD700] text-[#FFD700] shrink-0"
                                  />
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-400 truncate">@{user.username}</p>
                            </div>
                            <ChevronRight size={16} className="text-zinc-500 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matched or Discovered Reels & Posts */}
                  {displayedMedia.length > 0 && (
                    <div>
                      {(displayedUsers.length > 0 || (trimmedTerm && displayedHashtags.length > 0)) && (
                        <div className="flex items-center gap-1.5 px-1 pb-2">
                          {activeFilter === 'posts' ? (
                            <ImageIcon size={12} className="text-[#00FF88]" />
                          ) : (
                            <Film size={12} className="text-[#00FF88]" />
                          )}
                          <span className="text-[11px] font-bold text-zinc-300">
                            {activeFilter === 'posts' ? 'पोस्ट' : activeFilter === 'reels' ? 'रील्स' : 'रील्स और पोस्ट'}
                          </span>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        {displayedMedia.map((reel) => {
                          const isPost = isPostMediaItem(reel);
                          const rawThumb =
                            reel.posterUrl ||
                            (!isPost
                              ? getCloudinaryVideoThumbnailUrl(reel.videoUrl) ||
                                reel.cloudinary?.thumbnailUrl
                              : reel.videoUrl);
                          const thumb = rawThumb ? getAdaptiveThumbnailUrl(rawThumb) : undefined;
                          const canRenderImage = Boolean(
                            thumb && (isPost || !thumb.includes('/video/upload/') || thumb.endsWith('.jpg') || thumb.includes('.jpg?'))
                          );
                          return (
                            <div
                              key={reel.id}
                              onClick={() => handleOpenReel(reel)}
                              className="relative aspect-[3/4] bg-zinc-900 rounded-xl overflow-hidden cursor-pointer group border border-zinc-800/60 hover:border-[#00FF88]/60 transition-all shadow-md"
                            >
                              {canRenderImage && rawThumb ? (
                                <SmartImage
                                  src={rawThumb}
                                  alt={reel.title}
                                  preset="grid"
                                  sizes="(max-width: 480px) 48vw, 200px"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <video
                                  src={reel.videoUrl}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="w-full h-full object-cover"
                                />
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/25" />

                              {/* Creator Handle + Post/Reel Indicator */}
                              <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 text-white">
                                <p className="text-[10px] font-bold drop-shadow truncate">
                                  @{reel.user}
                                </p>
                                <span className="tile-blur w-5 h-5 rounded-full bg-black/55 flex items-center justify-center shrink-0">
                                  {isPost ? (
                                    <ImageIcon size={10} className="text-white" />
                                  ) : (
                                    <Play size={9} className="fill-white text-white ml-0.5" />
                                  )}
                                </span>
                              </div>

                              {/* Title/Caption preview */}
                              <div className="absolute bottom-7 left-2 right-2 text-white">
                                <p className="text-[10px] text-zinc-200 line-clamp-2 leading-tight drop-shadow">
                                  {reel.title}
                                </p>
                              </div>

                              {/* Bottom-left Views Badge */}
                              <div className="tile-blur absolute bottom-2 left-2 z-10 flex items-center gap-1 bg-black/65 backdrop-blur-md px-1.5 py-0.5 rounded text-[10px] font-bold text-white">
                                <span className="text-[#00FF88] text-[9px]">▶</span>
                                <span>{reel.views}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
