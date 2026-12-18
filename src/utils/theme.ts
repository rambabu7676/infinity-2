import { UserProfile } from '../types';

// Centralized theme constants for Infinity Social (Premium Dark Theme)
export const THEME = {
  bg: 'bg-black text-white',
  cardBg: 'bg-[#121212] border border-zinc-800/80 rounded-2xl',
  cardBgSubtle: 'bg-zinc-900/90 border border-zinc-800/60 rounded-xl',
  primaryText: 'text-white',
  secondaryText: 'text-zinc-400',
  primaryButton: 'bg-[#00FF88] hover:bg-[#00e57a] text-black font-extrabold rounded-xl min-h-[44px] px-4 py-2.5 transition-all active:scale-95 shadow-sm',
  secondaryButton: 'bg-zinc-800/80 hover:bg-zinc-750 text-zinc-200 font-bold rounded-xl min-h-[44px] px-4 py-2.5 transition-all active:scale-95 border border-zinc-700/50',
  linkText: 'text-[#0095F6] hover:underline',
  blueTick: 'text-[#0095F6]',
  bottomBar: 'fixed bottom-0 left-0 right-0 z-40 bg-black/95 backdrop-blur-md border-t border-zinc-900',
};

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface EffectiveBadgeStatus {
  isPremiumActive: boolean;
  isBlueActive: boolean;
  blueActivatedAt: number | null;
  blueExpiresAt: number | null;
  blueRemainingDays: number;
  premiumActivatedAt: number | null;
  premiumExpiresAt: number | null;
  premiumRemainingDays: number;
  includedBlueViaPremium: boolean;
}

export function getEffectiveBadgeStatus(
  profile?: UserProfile | null,
  nowMs: number = Date.now()
): EffectiveBadgeStatus {
  if (!profile || profile.isGuest) {
    return {
      isPremiumActive: false,
      isBlueActive: false,
      blueActivatedAt: null,
      blueExpiresAt: null,
      blueRemainingDays: 0,
      premiumActivatedAt: null,
      premiumExpiresAt: null,
      premiumRemainingDays: 0,
      includedBlueViaPremium: false,
    };
  }

  const rawPremiumExpiry =
    typeof profile.premiumBadgeExpiresAt === 'number'
      ? profile.premiumBadgeExpiresAt
      : profile.isPremium && typeof profile.badgeExpiryDate === 'number'
      ? profile.badgeExpiryDate
      : 0;

  const isPremiumActive = Boolean(profile.isPremium && rawPremiumExpiry > nowMs);
  const premiumExpiresAt = isPremiumActive ? rawPremiumExpiry : null;
  const premiumActivatedAt = isPremiumActive ? profile.premiumActivatedAt || null : null;
  const premiumRemainingDays =
    isPremiumActive && premiumExpiresAt
      ? Math.max(1, Math.ceil((premiumExpiresAt - nowMs) / DAY_MS))
      : 0;

  const rawBlueExpiry =
    typeof profile.blueBadgeExpiresAt === 'number'
      ? profile.blueBadgeExpiresAt
      : profile.isBlueTick && typeof profile.badgeExpiryDate === 'number'
      ? profile.badgeExpiryDate
      : 0;

  const isDirectBlueActive = Boolean(profile.isBlueTick && rawBlueExpiry > nowMs);
  // Premium includes Blue Badge benefits
  const isBlueActive = Boolean(isPremiumActive || isDirectBlueActive);
  const effectiveBlueExpiry = Math.max(
    isDirectBlueActive ? rawBlueExpiry : 0,
    isPremiumActive && premiumExpiresAt ? premiumExpiresAt : 0
  );
  const blueExpiresAt = isBlueActive && effectiveBlueExpiry > 0 ? effectiveBlueExpiry : null;
  const blueActivatedAt = isBlueActive
    ? profile.blueBadgeActivatedAt || premiumActivatedAt || null
    : null;
  const blueRemainingDays =
    isBlueActive && blueExpiresAt
      ? Math.max(1, Math.ceil((blueExpiresAt - nowMs) / DAY_MS))
      : 0;

  return {
    isPremiumActive,
    isBlueActive,
    blueActivatedAt,
    blueExpiresAt,
    blueRemainingDays,
    premiumActivatedAt,
    premiumExpiresAt,
    premiumRemainingDays,
    includedBlueViaPremium: Boolean(isPremiumActive && !isDirectBlueActive),
  };
}

export function getActiveThemeColorHex(profile?: UserProfile, nowMs: number = Date.now()): string {
  if (!profile || profile.isGuest) return '#00FF88'; // green
  const status = getEffectiveBadgeStatus(profile, nowMs);
  if (status.isPremiumActive) return '#FFD700'; // gold
  if (status.isBlueActive) return '#0095F6'; // blue
  if (profile.profileColor === 'pink') return '#EC4899'; // pink
  return '#00FF88'; // default green
}

export interface ProfileHeaderGradientTheme {
  tier: 'gold' | 'blue' | 'pink' | 'guest';
  baseGradient: string;
  primaryGlow: string;
  secondaryGlow: string;
}

export function getProfileHeaderGradientTheme(
  profile?: UserProfile | null,
  nowMs: number = Date.now()
): ProfileHeaderGradientTheme {
  const isGuest = Boolean(
    !profile || profile.isGuest || !profile.uid || profile.uid === 'guest_user'
  );

  if (isGuest) {
    return {
      tier: 'guest',
      baseGradient:
        'radial-gradient(ellipse 85% 92% at 0% 0%, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.02) 45%, transparent 90%)',
      primaryGlow: 'none',
      secondaryGlow: 'none',
    };
  }

  const status = getEffectiveBadgeStatus(profile, nowMs);

  // Priority 1: Premium (or Premium + Blue Tick combined) -> Golden Glow from top-left
  if (status.isPremiumActive) {
    return {
      tier: 'gold',
      baseGradient:
        'radial-gradient(ellipse 85% 92% at 0% 0%, rgba(255, 215, 0, 0.30) 0%, rgba(255, 215, 0, 0.14) 40%, rgba(255, 215, 0, 0.04) 68%, transparent 96%)',
      primaryGlow:
        'radial-gradient(circle at 0% 0%, rgba(255, 215, 0, 0.28) 0%, rgba(255, 215, 0, 0.08) 45%, transparent 72%)',
      secondaryGlow: 'none',
    };
  }

  // Priority 2: Blue Tick User -> Blue Glow from top-left
  if (status.isBlueActive) {
    return {
      tier: 'blue',
      baseGradient:
        'radial-gradient(ellipse 85% 92% at 0% 0%, rgba(0, 149, 246, 0.30) 0%, rgba(0, 149, 246, 0.14) 40%, rgba(0, 149, 246, 0.04) 68%, transparent 96%)',
      primaryGlow:
        'radial-gradient(circle at 0% 0%, rgba(0, 149, 246, 0.28) 0%, rgba(0, 149, 246, 0.08) 45%, transparent 72%)',
      secondaryGlow: 'none',
    };
  }

  // Priority 3: Normal User (Google/Mobile Login) -> Pink Glow from top-left
  return {
    tier: 'pink',
    baseGradient:
      'radial-gradient(ellipse 85% 92% at 0% 0%, rgba(255, 20, 147, 0.30) 0%, rgba(255, 20, 147, 0.14) 40%, rgba(255, 20, 147, 0.04) 68%, transparent 96%)',
    primaryGlow:
      'radial-gradient(circle at 0% 0%, rgba(255, 20, 147, 0.28) 0%, rgba(255, 20, 147, 0.08) 45%, transparent 72%)',
    secondaryGlow: 'none',
  };
}
