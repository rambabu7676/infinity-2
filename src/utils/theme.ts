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

export function getActiveThemeColorHex(profile?: UserProfile): string {
  if (!profile || profile.isGuest) return '#00FF88'; // green
  if (profile.isPremium) return '#FFD700'; // gold
  if (profile.isBlueTick) return '#0095F6'; // blue
  if (profile.profileColor === 'pink') return '#EC4899'; // pink
  return '#00FF88'; // default green
}
