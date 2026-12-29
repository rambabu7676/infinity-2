import {
  SafetyReportCategory,
  SafetyReportRecord,
  SafetyTargetType,
} from '../types';

export const REPORT_AUTO_HIDE_THRESHOLD = 7;
export const REPORT_MIN_COOLDOWN_MS = 4_000;
export const REPORT_BURST_WINDOW_MS = 5 * 60 * 1000;
export const REPORT_BURST_MAX_COUNT = 6;

const URL_REGEX = /https?:\/\/[^\s]+|www\.[^\s]+/gi;
const REPEATED_CHAR_REGEX = /(.)\1{5,}/;

const SPAM_SCAM_KEYWORDS = [
  'free money',
  'lottery',
  'crypto giveaway',
  'double your money',
  'earn daily',
  'work from home',
  'click link',
  'bit.ly',
  'tinyurl',
  't.me/',
  'telegram',
  'whatsapp me',
  'otp',
  'share otp',
  'bank account',
  'upi pin',
  'password',
  'free followers',
  'muft paisa',
  'लॉटरी',
  'फ्री पैसे',
  'पैसे कमाएं',
  'ओटीपी',
];

const HARASSMENT_KEYWORDS = [
  'kill yourself',
  'die',
  'idiot',
  'stupid',
  'loser',
  'slut',
  'bitch',
  'fake bitch',
  'threat',
  'blackmail',
  'leak',
  'mar ja',
  'gaali',
  'धमकी',
  'ब्लैकमेल',
  'गाली',
];

const FAKE_HANDLE_PATTERNS = [
  /(?:official|admin|support|helpdesk|verify|verified|meta|instagram|infinity)[._-]?\d{2,}/i,
  /\d{6,}$/,
  /^(?:user|acc|fake|spam)[._-]?\d{3,}$/i,
];

export function toSafeSafetyKey(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return (cleaned || 'unknown').slice(0, 80);
}

export function buildDeterministicReportId(
  targetType: SafetyTargetType,
  targetId: string,
  reporterUid: string
): string {
  const safeTarget = toSafeSafetyKey(targetId);
  const safeReporter = toSafeSafetyKey(reporterUid);
  return `${targetType}__${safeTarget}__${safeReporter}`.slice(0, 128);
}

export function classifyReportCategory(reasonText: string): SafetyReportCategory {
  const text = (reasonText || '').trim().toLowerCase();
  if (!text) return 'other';
  if (
    text.includes('impersonat') ||
    text.includes('रूपधारण') ||
    text.includes('किसी और')
  ) {
    return 'impersonation';
  }
  if (
    text.includes('harass') ||
    text.includes('bully') ||
    text.includes('उत्पीड़न') ||
    text.includes('धमकी') ||
    text.includes('परेशान')
  ) {
    return 'harassment';
  }
  if (text.includes('hate') || text.includes('नफरत') || text.includes('घृणा')) {
    return 'hate_speech';
  }
  if (
    text.includes('nudity') ||
    text.includes('sexual') ||
    text.includes('अश्लील') ||
    text.includes('नग्न')
  ) {
    return 'nudity';
  }
  if (
    text.includes('scam') ||
    text.includes('fraud') ||
    text.includes('ठगी') ||
    text.includes('धोखाधड़ी')
  ) {
    return 'scam';
  }
  if (
    text.includes('violence') ||
    text.includes('danger') ||
    text.includes('हिंसा') ||
    text.includes('खतरनाक')
  ) {
    return 'violence';
  }
  if (
    text.includes('spam') ||
    text.includes('स्पैम') ||
    text.includes('misleading')
  ) {
    return 'spam';
  }
  if (
    text.includes('fake') ||
    text.includes('नकली') ||
    text.includes('bot') ||
    text.includes('फर्जी')
  ) {
    return 'fake_account';
  }
  return 'other';
}

export interface SafetyRiskAssessment {
  riskScore: number; // 0..100
  riskFlags: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export function detectSpamOrAbuseSignals(params: {
  text?: string;
  targetUsername?: string;
  targetAvatarUrl?: string;
  category?: SafetyReportCategory;
  targetBio?: string;
  priorReportsCount?: number;
}): SafetyRiskAssessment {
  const combined = `${params.text || ''} ${params.targetBio || ''}`.toLowerCase();
  const flags: string[] = [];
  let score = 10;

  if (params.category === 'harassment' || params.category === 'violence') {
    score += 32;
    flags.push(params.category);
  } else if (params.category === 'scam' || params.category === 'nudity') {
    score += 35;
    flags.push(params.category);
  } else if (params.category === 'hate_speech' || params.category === 'impersonation') {
    score += 28;
    flags.push(params.category);
  } else if (params.category === 'fake_account' || params.category === 'spam') {
    score += 22;
    flags.push(params.category);
  }

  // Link & spam detection
  const urls = (params.text || '').match(URL_REGEX) || [];
  if (urls.length >= 2) {
    score += 18;
    flags.push('multiple_links');
  } else if (urls.length === 1 && /bit\.ly|tinyurl|t\.me/i.test(urls[0])) {
    score += 16;
    flags.push('suspicious_link');
  }

  if (REPEATED_CHAR_REGEX.test(params.text || '')) {
    score += 10;
    flags.push('spam_pattern');
  }

  if (SPAM_SCAM_KEYWORDS.some((kw) => combined.includes(kw))) {
    score += 22;
    flags.push('spam_or_scam_keyword');
  }

  if (HARASSMENT_KEYWORDS.some((kw) => combined.includes(kw))) {
    score += 24;
    flags.push('harassment_keyword');
  }

  // Fake account heuristics
  const uname = (params.targetUsername || '').trim();
  if (uname && FAKE_HANDLE_PATTERNS.some((re) => re.test(uname))) {
    score += 18;
    flags.push('fake_handle_pattern');
  }
  const avatar = (params.targetAvatarUrl || '').trim();
  if (!avatar || avatar.includes('dicebear.com')) {
    score += 6;
    if (params.category === 'fake_account' || params.category === 'impersonation') {
      flags.push('default_avatar');
    }
  }

  // Repeated reports escalate priority cleanly
  const prior = Math.max(0, params.priorReportsCount || 0);
  if (prior >= 6) {
    score += 25;
    flags.push('auto_hide_threshold');
  } else if (prior >= 3) {
    score += 15;
    flags.push('repeated_reports');
  }

  const clamped = Math.min(100, Math.max(0, Math.round(score)));
  const uniqueFlags = Array.from(new Set(flags));
  const severity: SafetyRiskAssessment['severity'] =
    clamped >= 75
      ? 'critical'
      : clamped >= 50
        ? 'high'
        : clamped >= 28
          ? 'medium'
          : 'low';

  return {
    riskScore: clamped,
    riskFlags: uniqueFlags,
    severity,
  };
}

export function evaluateReportRateLimit(
  recentTimestamps: number[],
  nowMs: number = Date.now()
): { allowed: boolean; waitSeconds: number; reason?: 'cooldown' | 'burst_limit' } {
  const valid = recentTimestamps
    .filter((ts) => typeof ts === 'number' && ts > 0 && nowMs - ts < REPORT_BURST_WINDOW_MS)
    .sort((a, b) => b - a);

  if (valid.length > 0) {
    const elapsed = nowMs - valid[0];
    if (elapsed < REPORT_MIN_COOLDOWN_MS) {
      return {
        allowed: false,
        waitSeconds: Math.max(1, Math.ceil((REPORT_MIN_COOLDOWN_MS - elapsed) / 1000)),
        reason: 'cooldown',
      };
    }
  }

  if (valid.length >= REPORT_BURST_MAX_COUNT) {
    const oldest = valid[REPORT_BURST_MAX_COUNT - 1];
    const remaining = REPORT_BURST_WINDOW_MS - (nowMs - oldest);
    return {
      allowed: false,
      waitSeconds: Math.max(1, Math.ceil(remaining / 1000)),
      reason: 'burst_limit',
    };
  }

  return { allowed: true, waitSeconds: 0 };
}

export function isMutuallyBlocked(
  targetUsername: string,
  blockedByMeSet: Set<string>,
  blockedByOthersSet: Set<string>
): boolean {
  const clean = (targetUsername || '').trim();
  if (!clean) return false;
  return blockedByMeSet.has(clean) || blockedByOthersSet.has(clean);
}

export function shouldHideCommentForSafety(params: {
  commentAuthor: string;
  currentUsername?: string;
  blockedAllSet: Set<string>;
  restrictedByMeSet: Set<string>;
}): boolean {
  const author = (params.commentAuthor || '').trim();
  if (!author) return false;
  if (params.blockedAllSet.has(author)) return true;
  if (params.currentUsername && author === params.currentUsername) return false;
  return params.restrictedByMeSet.has(author);
}

export function sanitizeReportReason(input: string, maxLen = 500): string {
  return (input || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sortSafetyReportsForAdmin(reports: SafetyReportRecord[]): SafetyReportRecord[] {
  const statusWeight: Record<SafetyReportRecord['status'], number> = {
    pending: 0,
    under_review: 1,
    action_taken: 2,
    dismissed: 3,
  };
  return [...reports].sort((a, b) => {
    const sw = (statusWeight[a.status] ?? 9) - (statusWeight[b.status] ?? 9);
    if (sw !== 0) return sw;
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function getSafetyReportCategoryLabel(category: SafetyReportCategory, isHindi = true): string {
  const labels: Record<SafetyReportCategory, { hi: string; en: string }> = {
    spam: { hi: 'स्पैम', en: 'Spam' },
    fake_account: { hi: 'नकली अकाउंट', en: 'Fake Account' },
    harassment: { hi: 'उत्पीड़न / धमकी', en: 'Harassment' },
    hate_speech: { hi: 'नफ़रत भरी भाषा', en: 'Hate Speech' },
    nudity: { hi: 'अश्लील सामग्री', en: 'Nudity' },
    scam: { hi: 'ठगी / स्कैम', en: 'Scam / Fraud' },
    impersonation: { hi: 'गलत पहचान', en: 'Impersonation' },
    violence: { hi: 'हिंसा / खतरा', en: 'Violence' },
    other: { hi: 'अन्य', en: 'Other' },
  };
  const entry = labels[category] || labels.other;
  return isHindi ? entry.hi : entry.en;
}
