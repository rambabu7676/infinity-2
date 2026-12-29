import React, { useEffect, useState } from 'react';
import {
  X,
  Archive,
  Trash2,
  RotateCcw,
  Download,
  ShieldCheck,
  Film,
  Image as ImageIcon,
  Clock,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  ContentVaultItem,
  ReelItem,
  StorySlide,
  UserProfile,
  VaultItemStatus,
  VaultItemType,
} from '../types';
import {
  getUserContentVaultFromFirebase,
  moveVaultItemToRecentlyDeletedInFirebase,
  restoreVaultItemInFirebase,
  permanentlyDeleteVaultItemInFirebase,
  RECENTLY_DELETED_RETENTION_MS,
} from '../firebase/services';
import { useLanguage } from '../i18n/LanguageContext';
import { playClickSound, playWinChime } from '../utils/audio';
import { SmartImage } from './SmartImage';

interface ArchiveAndDeletedModalProps {
  isOpen: boolean;
  mode: VaultItemStatus; // 'archived' | 'deleted'
  onClose: () => void;
  userProfile: UserProfile;
  onRestoredReel?: (reel: ReelItem) => void;
  onRestoredStory?: (slide: StorySlide, active: boolean) => void;
  onShowToast?: (title: string, desc: string) => void;
}

function getDaysRemaining(item: ContentVaultItem): number {
  const target =
    item.permanentDeleteAt || (item.deletedAt ? item.deletedAt + RECENTLY_DELETED_RETENTION_MS : 0);
  if (!target) return 30;
  const diff = Math.max(0, target - Date.now());
  return Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

function formatDate(ts: number | null | undefined, isHi: boolean): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString(isHi ? 'hi-IN' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function downloadBackupFile(item: ContentVaultItem): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'Infinity',
    itemType: item.itemType,
    originalId: item.originalId,
    title: item.title,
    mediaUrl: item.mediaUrl,
    posterUrl: item.posterUrl || null,
    mediaType: item.mediaType,
    cloudinary: item.cloudinary || null,
    archivedAt: item.archivedAt || null,
    deletedAt: item.deletedAt || null,
    backup: item.reelBackup || item.postBackup || item.storySlideBackup || null,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `infinity-backup-${item.itemType}-${item.originalId}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ArchiveAndDeletedModal: React.FC<ArchiveAndDeletedModalProps> = ({
  isOpen,
  mode,
  onClose,
  userProfile,
  onRestoredReel,
  onRestoredStory,
  onShowToast,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const [items, setItems] = useState<ContentVaultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterType, setFilterType] = useState<'all' | VaultItemType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmPermanentItem, setConfirmPermanentItem] = useState<ContentVaultItem | null>(null);
  const [backupDownloadedIds, setBackupDownloadedIds] = useState<Record<string, boolean>>({});
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'info' | 'err'; text: string } | null>(null);

  const loadVault = async () => {
    const uid = userProfile.uid;
    if (!uid || userProfile.isGuest || uid === 'guest_user') {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const all = await getUserContentVaultFromFirebase(uid);
      setItems(all);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setConfirmPermanentItem(null);
      setConfirmChecked(false);
      setStatusBanner(null);
      return;
    }
    setFilterType('all');
    setStatusBanner(null);
    void loadVault();
  }, [isOpen, mode, userProfile.uid]);

  if (!isOpen) return null;

  const isArchiveMode = mode === 'archived';
  const modeItems = items.filter((item) => item.status === mode);
  const visibleItems =
    filterType === 'all' ? modeItems : modeItems.filter((item) => item.itemType === filterType);

  const handleDownloadBackup = (item: ContentVaultItem) => {
    playClickSound();
    downloadBackupFile(item);
    setBackupDownloadedIds((prev) => ({ ...prev, [item.id]: true }));
    setStatusBanner({
      type: 'ok',
      text: isHi
        ? 'सुरक्षित JSON बैकअप डाउनलोड हो गया है।'
        : 'Safe JSON backup downloaded.',
    });
  };

  const handleRestore = async (item: ContentVaultItem) => {
    playClickSound();
    setBusyId(item.id);
    setStatusBanner(null);
    try {
      const result = await restoreVaultItemInFirebase(userProfile, item);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      playWinChime();

      if (result.restoredReel && onRestoredReel) {
        onRestoredReel(result.restoredReel);
      }
      if (result.restoredStorySlide && onRestoredStory) {
        onRestoredStory(result.restoredStorySlide, Boolean(result.restoredToActiveStory));
      }

      const msg =
        item.itemType === 'story'
          ? result.restoredToActiveStory
            ? isHi
              ? 'स्टोरी वापस आपकी सक्रिय स्टोरी और आर्काइव में आ गई है।'
              : 'Story restored to active ring and archive.'
            : isHi
            ? 'स्टोरी 24 घंटे पुरानी है, इसलिए यह आपके Story Archive में वापस आ गई है।'
            : 'Story is older than 24h, so it was restored to your Story Archive.'
          : isHi
          ? 'आइटम वापस आपकी प्रोफ़ाइल और फ़ीड में Restore हो गया है।'
          : 'Item restored back to your profile and feed.';

      setStatusBanner({ type: 'ok', text: msg });
      onShowToast?.(isHi ? 'वापस आ गया! ✓' : 'Restored ✓', msg);
    } catch {
      setStatusBanner({
        type: 'err',
        text: isHi ? 'Restore करने में समस्या आई। कृपया पुनः प्रयास करें।' : 'Failed to restore item.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveArchiveToDeleted = async (item: ContentVaultItem) => {
    if (!userProfile.uid) return;
    playClickSound();
    setBusyId(item.id);
    setStatusBanner(null);
    try {
      const updated = await moveVaultItemToRecentlyDeletedInFirebase(userProfile.uid, item);
      setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
      const msg = isHi
        ? 'आइटम हाल ही में हटाए गए (Recently Deleted) में 30 दिनों के लिए भेज दिया गया। Cloudinary फ़ाइल सुरक्षित है।'
        : 'Moved to Recently Deleted for 30 days. Cloudinary file is safe.';
      setStatusBanner({ type: 'info', text: msg });
      onShowToast?.(isHi ? 'Recently Deleted में भेजा गया' : 'Moved to Recently Deleted', msg);
    } catch {
      setStatusBanner({
        type: 'err',
        text: isHi ? 'आइटम हटाने में समस्या आई।' : 'Failed to move item to Recently Deleted.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    const item = confirmPermanentItem;
    if (!item || !confirmChecked) return;
    playClickSound();
    setBusyId(item.id);
    setStatusBanner(null);
    try {
      const res = await permanentlyDeleteVaultItemInFirebase(userProfile, item, {
        userDownloadedBackup: Boolean(backupDownloadedIds[item.id]),
      });
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setConfirmPermanentItem(null);
      setConfirmChecked(false);

      let note = isHi
        ? 'आइटम हमेशा के लिए हटा दिया गया है (बैकअप रिकॉर्ड सुरक्षित रखा गया)।'
        : 'Item permanently deleted (backup manifest kept safely).';

      if (res.cloudinaryStatus === 'blocked_no_secret') {
        note = isHi
          ? 'आइटम Infinity से हटा दिया गया। सर्वर पर Cloudinary API Key/Secret सेट नहीं हैं, इसलिए आपकी Cloudinary फ़ाइल सुरक्षित रखी गई है।'
          : 'Removed from Infinity. Cloudinary API Key/Secret are not set, so your Cloudinary file was kept safe.';
      } else if (res.cloudinaryStatus === 'blocked_shared_ref') {
        note = isHi
          ? 'आइटम हटा दिया गया। यही मीडिया कहीं और भी इस्तेमाल हो रहा था, इसलिए Cloudinary फ़ाइल सुरक्षित रखी गई।'
          : 'Removed from Infinity. This media is referenced elsewhere, so the Cloudinary file was kept safe.';
      } else if (res.cloudinaryStatus === 'verified_deleted') {
        note = isHi
          ? 'आइटम और Cloudinary फ़ाइल जाँच और सुरक्षित बैकअप के बाद हमेशा के लिए हटा दी गईं।'
          : 'Item and Cloudinary file permanently deleted after verification and backup.';
      }

      setStatusBanner({ type: 'info', text: note });
      onShowToast?.(isHi ? 'हमेशा के लिए हटाया गया' : 'Permanently Deleted', note);
    } catch {
      setStatusBanner({
        type: 'err',
        text: isHi
          ? 'बैकअप जाँच पूरी नहीं हो सकी, इसलिए कोई भी फ़ाइल डिलीट नहीं की गई।'
          : 'Backup verification failed, so nothing was deleted.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const tabOptions: { id: 'all' | VaultItemType; label: string }[] = [
    { id: 'all', label: isHi ? 'सभी' : 'All' },
    { id: 'reel', label: isHi ? 'रील्स' : 'Reels' },
    { id: 'post', label: isHi ? 'पोस्ट्स' : 'Posts' },
    { id: 'story', label: isHi ? 'स्टोरीज़' : 'Stories' },
  ];

  const getTypeLabel = (t: VaultItemType) => {
    if (t === 'reel') return isHi ? 'रील' : 'Reel';
    if (t === 'post') return isHi ? 'पोस्ट' : 'Post';
    return isHi ? 'स्टोरी' : 'Story';
  };

  return (
    <div className="fixed inset-0 z-70 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
      <div className="w-full max-w-md max-h-[88vh] bg-[#14161B] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between bg-[#1A1A1A]">
          <div className="flex items-center gap-2.5">
            {isArchiveMode ? (
              <Archive size={18} className="text-[#00E5FF]" />
            ) : (
              <Trash2 size={18} className="text-rose-400" />
            )}
            <div>
              <h3 className="text-sm font-bold text-white leading-tight">
                {isArchiveMode
                  ? isHi
                    ? 'आर्काइव (Archive)'
                    : 'Archive'
                  : isHi
                  ? 'हाल ही में हटाए गए (Recently Deleted)'
                  : 'Recently Deleted'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {isArchiveMode
                  ? isHi
                    ? 'छुपी हुई पोस्ट, रील और स्टोरी — कभी भी वापस लाएँ'
                    : 'Hidden posts, reels & stories you can restore anytime'
                  : isHi
                  ? '30 दिनों तक सुरक्षित बैकअप के साथ Restore करें'
                  : 'Restore within 30 days with safe backup'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playClickSound();
              onClose();
            }}
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            aria-label={isHi ? 'बंद करें' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        {/* Safety Notice */}
        <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center gap-2 text-[11px] text-emerald-300">
          <ShieldCheck size={14} className="text-[#00FF88] shrink-0" />
          <span>
            {isHi
              ? 'Cloudinary की कोई भी फ़ाइल बिना जाँच और सुरक्षित बैकअप के डिलीट नहीं होती।'
              : 'No Cloudinary file is deleted without verification and a safe backup.'}
          </span>
        </div>

        {/* Filter Tabs */}
        <div className="px-4 pt-3 pb-2 flex items-center gap-1.5 border-b border-zinc-800/70">
          {tabOptions.map((tab) => {
            const active = filterType === tab.id;
            const count =
              tab.id === 'all'
                ? modeItems.length
                : modeItems.filter((x) => x.itemType === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playClickSound();
                  setFilterType(tab.id);
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Status Banner */}
        {statusBanner && (
          <div
            className={`mx-4 mt-3 px-3 py-2 rounded-xl text-[11px] flex items-start gap-2 border ${
              statusBanner.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : statusBanner.type === 'err'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
            }`}
          >
            {statusBanner.type === 'ok' ? (
              <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-[#00FF88]" />
            ) : (
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        {/* List Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
          {loading ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              {isHi ? 'लोड हो रहा है...' : 'Loading...'}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 mx-auto flex items-center justify-center text-zinc-500">
                {isArchiveMode ? <Archive size={22} /> : <Trash2 size={22} />}
              </div>
              <p className="text-sm font-semibold text-zinc-200">
                {isArchiveMode
                  ? isHi
                    ? 'आर्काइव खाली है'
                    : 'Archive is empty'
                  : isHi
                  ? 'हाल ही में हटाए गए में कुछ नहीं है'
                  : 'Nothing in Recently Deleted'}
              </p>
              <p className="text-[11px] text-zinc-500 max-w-xs mx-auto">
                {isArchiveMode
                  ? isHi
                    ? 'अपनी किसी भी पोस्ट, रील या स्टोरी के मेनू (⋮) से "आर्काइव करें" चुनें।'
                    : 'Use the (⋮) menu on your Post, Reel, or Story to Archive it.'
                  : isHi
                  ? 'हटाई गई पोस्ट, रील और स्टोरी यहाँ 30 दिनों तक सुरक्षित रहती हैं।'
                  : 'Deleted Posts, Reels, and Stories stay safely here for 30 days.'}
              </p>
            </div>
          ) : (
            visibleItems.map((item) => {
              const isBusy = busyId === item.id;
              const rawThumb = item.posterUrl || item.mediaUrl;
              const isCloudinaryThumb = Boolean(rawThumb && rawThumb.includes('res.cloudinary.com'));
              const showVideoElement =
                item.mediaType === 'video' && !item.posterUrl && !isCloudinaryThumb;
              const daysLeft = getDaysRemaining(item);
              return (
                <div
                  key={item.id}
                  className="bg-[#1A1A1A] border border-zinc-800 rounded-2xl p-3 flex gap-3"
                >
                  {/* Thumbnail */}
                  <div className="w-16 h-20 rounded-xl overflow-hidden bg-zinc-900 shrink-0 relative border border-zinc-800">
                    {showVideoElement ? (
                      <video
                        src={item.mediaUrl}
                        muted
                        playsInline
                        preload="none"
                        className="w-full h-full object-cover"
                      />
                    ) : rawThumb ? (
                      <SmartImage
                        src={rawThumb}
                        alt={item.title || item.itemType}
                        preset="thumb"
                        sizes="72px"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-500">
                        {item.mediaType === 'video' ? <Film size={18} /> : <ImageIcon size={18} />}
                      </div>
                    )}
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-white uppercase">
                      {getTypeLabel(item.itemType)}
                    </span>
                  </div>

                  {/* Info & Actions */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-white truncate">
                        {item.title || (isHi ? `बिना कैप्शन ${getTypeLabel(item.itemType)}` : `Untitled ${getTypeLabel(item.itemType)}`)}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                        <span>
                          {formatDate(
                            isArchiveMode ? item.archivedAt || item.updatedAt : item.deletedAt || item.updatedAt,
                            isHi
                          )}
                        </span>
                        {!isArchiveMode && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-semibold">
                            <Clock size={10} />
                            {isHi ? `${daysLeft} दिन बाकी` : `${daysLeft}d left`}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRestore(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#00FF88]/15 hover:bg-[#00FF88]/25 border border-[#00FF88]/30 text-[#00FF88] text-[11px] font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        <RotateCcw size={12} />
                        <span>{isHi ? 'Restore' : 'Restore'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDownloadBackup(item)}
                        className="px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium flex items-center gap-1 transition-colors disabled:opacity-50"
                        title={isHi ? 'बैकअप डाउनलोड करें' : 'Download backup'}
                      >
                        <Download size={12} />
                      </button>

                      {isArchiveMode ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMoveArchiveToDeleted(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition-colors disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                          <span>{isHi ? 'हटाएँ' : 'Delete'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            playClickSound();
                            setConfirmPermanentItem(item);
                            setConfirmChecked(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition-colors disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                          <span>{isHi ? 'हमेशा के लिए' : 'Delete Forever'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 2-Step Safe Permanent Delete Confirmation */}
      {confirmPermanentItem && (
        <div className="fixed inset-0 z-80 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-sm bg-[#161A1D] border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
              <AlertTriangle size={18} className="text-rose-400 shrink-0" />
              <h4 className="text-sm font-bold text-white">
                {isHi ? 'हमेशा के लिए हटाएँ?' : 'Permanently Delete?'}
              </h4>
            </div>

            <p className="text-xs text-zinc-200 leading-relaxed">
              {isHi
                ? 'यह आइटम आपके अकाउंट से हमेशा के लिए हट जाएगा और इसे Restore नहीं किया जा सकेगा। हटाने से पहले सुरक्षित बैकअप रिकॉर्ड अपने आप सेव किया जाएगा।'
                : 'This item will be permanently removed and cannot be restored. A safe backup manifest will be saved automatically first.'}
            </p>

            {/* Download Backup Action inside Confirm Dialog */}
            <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2">
              <div className="text-[11px] text-zinc-300">
                <p className="font-semibold text-white">
                  {isHi ? 'सुरक्षित बैकअप' : 'Safe Backup'}
                </p>
                <p className="text-[10px] text-zinc-400">
                  {backupDownloadedIds[confirmPermanentItem.id]
                    ? isHi
                      ? 'बैकअप डाउनलोड हो चुका है ✓'
                      : 'Backup downloaded ✓'
                    : isHi
                    ? 'हटाने से पहले JSON बैकअप सेव करें'
                    : 'Save a JSON backup before deleting'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadBackup(confirmPermanentItem)}
                className="px-2.5 py-1.5 rounded-lg bg-[#00E5FF]/15 hover:bg-[#00E5FF]/25 border border-[#00E5FF]/30 text-[#00E5FF] text-[11px] font-bold flex items-center gap-1 shrink-0"
              >
                <Download size={12} />
                <span>{isHi ? 'सेव' : 'Save'}</span>
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200 flex items-start gap-2">
              <ShieldCheck size={14} className="text-[#00FF88] shrink-0 mt-0.5" />
              <span>
                {isHi
                  ? 'Cloudinary सुरक्षा: फ़ाइल तभी डिलीट होगी जब कोई दूसरा उपयोग न हो और सर्वर पर API Key/Secret मौजूद हों — वरना फ़ाइल सुरक्षित रखी जाएगी।'
                  : 'Cloudinary safety: files are only removed if unreferenced elsewhere and server API credentials exist — otherwise kept safe.'}
              </span>
            </div>

            <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 accent-rose-500"
              />
              <span>
                {isHi
                  ? 'मैं समझता हूँ कि यह आइटम Infinity से हमेशा के लिए हट जाएगा।'
                  : 'I understand this item will be permanently deleted from Infinity.'}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                disabled={busyId === confirmPermanentItem.id}
                onClick={() => {
                  setConfirmPermanentItem(null);
                  setConfirmChecked(false);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={!confirmChecked || busyId === confirmPermanentItem.id}
                onClick={() => void handleConfirmPermanentDelete()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-40"
              >
                {busyId === confirmPermanentItem.id
                  ? isHi
                    ? 'हटाया जा रहा है...'
                    : 'Deleting...'
                  : isHi
                  ? 'हमेशा के लिए हटाएँ'
                  : 'Delete Forever'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
