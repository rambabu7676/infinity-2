import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  X,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Eye,
  Ban,
  UserCheck,
  History,
  Flag,
} from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ModerationActionLog,
  SafetyAdminAction,
  SafetyReportRecord,
  SafetyReportStatus,
  UserProfile,
} from '../types';
import {
  executeAdminModerationActionInFirebase,
  getAdminSafetyReportsPageFromFirebase,
  getModerationActionLogsFromFirebase,
} from '../firebase/services';
import { getSafetyReportCategoryLabel } from '../utils/safety';
import { playClickSound } from '../utils/audio';

interface AdminSafetyModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminProfile: UserProfile;
  onShowToast?: (title: string, desc: string) => void;
}

const STATUS_TABS: Array<{ id: SafetyReportStatus | 'all'; label: string }> = [
  { id: 'pending', label: 'लंबित' },
  { id: 'under_review', label: 'समीक्षा में' },
  { id: 'action_taken', label: 'कार्रवाई हुई' },
  { id: 'dismissed', label: 'खारिज' },
  { id: 'all', label: 'सभी' },
];

const SEVERITY_STYLES: Record<SafetyReportRecord['severity'], string> = {
  critical: 'bg-rose-600/25 text-rose-300 border-rose-500/50',
  high: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  low: 'bg-zinc-800 text-zinc-300 border-zinc-700',
};

const ACTION_LABELS: Record<SafetyAdminAction, string> = {
  none: 'समीक्षा में',
  dismiss: 'खारिज',
  warn_user: 'चेतावनी',
  hide_content: 'कंटेंट छुपाया',
  restore_content: 'कंटेंट बहाल',
  restrict_account: 'अकाउंट सीमित',
  suspend_account: 'अकाउंट सस्पेंड',
  restore_account: 'अकाउंट बहाल',
};

export const AdminSafetyModal: React.FC<AdminSafetyModalProps> = ({
  isOpen,
  onClose,
  adminProfile,
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<'reports' | 'logs'>('reports');
  const [statusFilter, setStatusFilter] = useState<SafetyReportStatus | 'all'>('pending');
  const [reports, setReports] = useState<SafetyReportRecord[]>([]);
  const [logs, setLogs] = useState<ModerationActionLog[]>([]);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const [notesByReportId, setNotesByReportId] = useState<Record<string, string>>({});
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadReports = useCallback(
    async (reset: boolean) => {
      if (reset) {
        setLoading(true);
        setErrorText(null);
      } else {
        setLoadingMore(true);
      }
      try {
        const res = await getAdminSafetyReportsPageFromFirebase({
          statusFilter,
          pageSize: 20,
          lastDoc: reset ? null : lastDoc,
        });
        setReports((prev) => (reset ? res.reports : [...prev, ...res.reports]));
        setLastDoc(res.lastDoc);
        setHasMore(res.hasMore);
      } catch (err) {
        console.warn('Failed to load admin safety reports:', err);
        setErrorText('रिपोर्ट लोड करने में समस्या आई। कृपया पुनः प्रयास करें।');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [statusFilter, lastDoc]
  );

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorText(null);
    try {
      const items = await getModerationActionLogsFromFirebase(30);
      setLogs(items);
    } catch (err) {
      console.warn('Failed to load moderation logs:', err);
      setErrorText('कार्रवाई इतिहास लोड करने में समस्या आई।');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (viewMode === 'reports') {
      void loadReports(true);
    } else {
      void loadLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, viewMode, statusFilter]);

  if (!isOpen) return null;

  const handleAction = async (report: SafetyReportRecord, action: SafetyAdminAction) => {
    playClickSound();
    setBusyReportId(report.id);
    setErrorText(null);
    try {
      const note = (notesByReportId[report.id] || '').trim();
      await executeAdminModerationActionInFirebase({
        adminProfile,
        report,
        action,
        note,
      });
      setReports((prev) =>
        prev.map((item) =>
          item.id === report.id
            ? {
                ...item,
                status:
                  action === 'dismiss'
                    ? 'dismissed'
                    : action === 'none'
                      ? 'under_review'
                      : 'action_taken',
                adminAction: action,
                adminNote: note,
                reviewedBy: adminProfile.email || '',
                reviewedAt: Date.now(),
              }
            : item
        )
      );
      onShowToast?.('कार्रवाई सेव हुई', `@${report.targetUsername} पर '${ACTION_LABELS[action]}' लागू किया गया।`);
    } catch (err) {
      console.warn('Admin action failed:', err);
      setErrorText('कार्रवाई पूरी नहीं हो सकी। कृपया Admin अनुमतियाँ जाँचें।');
    } finally {
      setBusyReportId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-70 bg-black/92 backdrop-blur-md flex items-center justify-center p-3 select-none">
      <div className="w-full max-w-md h-[84vh] bg-[#14161A] border border-zinc-800 rounded-2xl flex flex-col shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between shrink-0 bg-black/40">
          <div className="flex items-center gap-2">
            <ShieldAlert size={18} className="text-[#00FF88]" />
            <div>
              <h4 className="text-sm font-extrabold text-white">Admin Safety & Reports</h4>
              <p className="text-[10px] text-zinc-400">सुरक्षित रिपोर्ट समीक्षा और कार्रवाई पैनल</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-full hover:bg-zinc-800"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="px-3 pt-2.5 pb-2 border-b border-zinc-800/80 space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setViewMode('reports');
              }}
              className={`py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                viewMode === 'reports'
                  ? 'bg-[#00FF88] text-black'
                  : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:bg-zinc-800'
              }`}
            >
              <Flag size={13} />
              <span>रिपोर्ट्स</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setViewMode('logs');
              }}
              className={`py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                viewMode === 'logs'
                  ? 'bg-[#00FF88] text-black'
                  : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:bg-zinc-800'
              }`}
            >
              <History size={13} />
              <span>कार्रवाई इतिहास</span>
            </button>
          </div>

          {viewMode === 'reports' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setStatusFilter(tab.id);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-white text-black'
                      : 'bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-3 space-y-2.5">
          {errorText && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
              {errorText}
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 size={22} className="animate-spin text-[#00FF88]" />
              <span className="text-xs">डेटा लोड हो रहा है...</span>
            </div>
          ) : viewMode === 'reports' ? (
            reports.length === 0 ? (
              <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                <CheckCircle2 size={32} className="text-[#00FF88] mb-2" />
                <p className="text-sm font-bold text-white">इस श्रेणी में कोई रिपोर्ट नहीं है</p>
                <p className="text-xs text-zinc-400 mt-1">कम्युनिटी सुरक्षित है।</p>
              </div>
            ) : (
              <>
                {reports.map((report) => {
                  const isBusy = busyReportId === report.id;
                  const noteVal = notesByReportId[report.id] ?? report.adminNote ?? '';
                  return (
                    <div
                      key={report.id}
                      className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200">
                              {report.targetType}
                            </span>
                            <span className="text-xs font-extrabold text-white truncate">
                              @{report.targetUsername}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-400 mt-0.5">
                            श्रेणी: {getSafetyReportCategoryLabel(report.category, true)} • रिपोर्टर: @{report.reporterUsername}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                            SEVERITY_STYLES[report.severity]
                          }`}
                        >
                          जोखिम {report.riskScore}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-200 bg-black/40 rounded-lg p-2 border border-zinc-800/80">
                        {report.reason}
                        {report.details ? ` — ${report.details}` : ''}
                      </p>

                      {report.riskFlags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {report.riskFlags.slice(0, 5).map((flag) => (
                            <span
                              key={flag}
                              className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800/90 text-amber-300 font-semibold"
                            >
                              {flag.replace(/_/g, ' ')}
                            </span>
                          ))}
                        </div>
                      )}

                      <input
                        type="text"
                        value={noteVal}
                        onChange={(e) =>
                          setNotesByReportId((prev) => ({
                            ...prev,
                            [report.id]: e.target.value,
                          }))
                        }
                        placeholder="Admin नोट लिखें (वैकल्पिक)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-800 text-[11px] text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88]"
                      />

                      {/* Action Buttons */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAction(report, 'dismiss')}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold text-zinc-200 disabled:opacity-50"
                        >
                          खारिज
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAction(report, 'warn_user')}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[10px] font-bold text-amber-300 flex items-center gap-1 disabled:opacity-50"
                        >
                          <AlertTriangle size={10} /> चेतावनी
                        </button>
                        {report.targetType === 'reel' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(report, 'hide_content')}
                              className="px-2.5 py-1 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-[10px] font-bold text-orange-300 flex items-center gap-1 disabled:opacity-50"
                            >
                              <EyeOff size={10} /> छुपाएँ
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(report, 'restore_content')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 flex items-center gap-1 disabled:opacity-50"
                            >
                              <Eye size={10} /> बहाल
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAction(report, 'restrict_account')}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[10px] font-bold text-rose-300 flex items-center gap-1 disabled:opacity-50"
                        >
                          <Ban size={10} /> सीमित करें
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAction(report, 'suspend_account')}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-[10px] font-bold text-white disabled:opacity-50"
                        >
                          सस्पेंड
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAction(report, 'restore_account')}
                          className="px-2.5 py-1 rounded-lg bg-[#00FF88]/15 hover:bg-[#00FF88]/25 border border-[#00FF88]/40 text-[10px] font-bold text-[#00FF88] flex items-center gap-1 disabled:opacity-50"
                        >
                          <UserCheck size={10} /> अकाउंट बहाल
                        </button>
                      </div>
                    </div>
                  );
                })}

                {hasMore && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadReports(false)}
                    className="w-full py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-[#00FF88]"
                  >
                    {loadingMore ? 'लोड हो रहा है...' : 'और रिपोर्ट्स लोड करें'}
                  </button>
                )}
              </>
            )
          ) : logs.length === 0 ? (
            <div className="py-14 text-center text-xs text-zinc-400">
              अभी कोई Admin कार्रवाई रिकॉर्ड नहीं हुई है।
            </div>
          ) : (
            logs.map((log) => (
              <div
                key={log.id}
                className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">
                    @{log.targetUsername} • {ACTION_LABELS[log.action]}
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    {log.createdAt
                      ? new Date(log.createdAt).toLocaleDateString('hi-IN', {
                          day: 'numeric',
                          month: 'short',
                        })
                      : ''}
                  </span>
                </div>
                {log.note && <p className="text-[11px] text-zinc-300">{log.note}</p>}
                <p className="text-[10px] text-zinc-500">Admin: {log.adminEmail}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
