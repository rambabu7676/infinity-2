import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Phone,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Gift,
  Eye,
  ShieldCheck,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  logInWithGoogle,
  sendPhoneVerificationOtp,
  completePhoneOtpSignIn,
  clearPhoneRecaptcha,
  getAuthErrorMessage,
} from '../firebase/authService';
import {
  validateReferralCodeInput,
  ReferralValidationResult,
} from '../firebase/referralRewardsService';
import { AppLanguage, UserProfile } from '../types';
import { playClickSound, playWinChime } from '../utils/audio';
import { useLanguage } from '../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (profile: UserProfile) => void;
  onContinueAsGuest?: () => void;
  onOpenPrivacy?: () => void;
  onAddBonusDiamonds?: (amount: number) => void;
  initialMode?: 'phone' | 'google';
  canClose?: boolean;
  onLanguageChange?: (lang: AppLanguage) => void;
}

const COUNTRY_CODES = [
  { code: '+91', label: '🇮🇳 +91' },
  { code: '+1', label: '🇺🇸 +1' },
  { code: '+44', label: '🇬🇧 +44' },
  { code: '+971', label: '🇦🇪 +971' },
  { code: '+61', label: '🇦🇺 +61' },
  { code: '+65', label: '🇸🇬 +65' },
];

// Simulated device Google Accounts for 1-Tap Google Sign-In fallback (preserved unchanged)
const DETECTED_GOOGLE_ACCOUNTS = [
  {
    name: 'Sonali Singh',
    email: 'sonalisonalsingh7@gmail.com',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
  },
  {
    name: 'Infinity Social Creator',
    email: 'infinity.creator@gmail.com',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&auto=format&fit=crop&q=80',
  },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess,
  onContinueAsGuest,
  onOpenPrivacy,
  initialMode = 'phone',
  canClose = true,
  onLanguageChange,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const [authMethod, setAuthMethod] = useState<'phone' | 'google'>(initialMode);

  // Firebase Phone Auth State
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(0);
  const confirmationResultRef = useRef<ConfirmationResult | null>(null);

  // Optional Referral code state (Mobile Number Registration ONLY)
  const [referralCode, setReferralCode] = useState('');
  const [referralChecking, setReferralChecking] = useState(false);
  const [referralValidation, setReferralValidation] = useState<ReferralValidationResult>({
    status: 'empty',
  });

  // Common Feedback State
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Compute E.164 phone number safely
  const getE164Phone = (): string | null => {
    const digits = phoneNumber.replace(/[^0-9]/g, '');
    if (!digits) return null;
    if (countryCode === '+91') {
      if (digits.length === 10) return `+91${digits}`;
      if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
      return null;
    }
    const ccDigits = countryCode.replace('+', '');
    const combined = digits.startsWith(ccDigits) && digits.length >= 10 ? `+${digits}` : `${countryCode}${digits}`;
    return /^\+[1-9]\d{7,14}$/.test(combined) ? combined : null;
  };

  // Parse ref query param from URL on open
  useEffect(() => {
    if (isOpen && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const refParam = params.get('ref');
      if (refParam && refParam.trim()) {
        setReferralCode(refParam.trim());
      }
    }
  }, [isOpen]);

  // Cleanup reCAPTCHA when closing or unmounting
  useEffect(() => {
    if (!isOpen) {
      clearPhoneRecaptcha();
      confirmationResultRef.current = null;
      setOtpSent(false);
      setOtpValue('');
      setOtpCountdown(0);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
    return () => {
      clearPhoneRecaptcha();
    };
  }, [isOpen]);

  // Handle OTP countdown timer
  useEffect(() => {
    if (!otpSent || otpCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpSent, otpCountdown]);

  // Live backend validation of optional referral code (debounced, phone registration only)
  useEffect(() => {
    if (!isOpen || authMethod !== 'phone') return;
    const trimmed = referralCode.trim();
    if (!trimmed) {
      setReferralChecking(false);
      setReferralValidation({ status: 'empty' });
      return;
    }

    let cancelled = false;
    setReferralChecking(true);
    const e164 = getE164Phone() || undefined;

    const timer = window.setTimeout(async () => {
      try {
        const res = await validateReferralCodeInput(trimmed, {
          excludePhoneE164: e164,
        });
        if (!cancelled) {
          setReferralValidation(res);
          setReferralChecking(false);
        }
      } catch {
        if (!cancelled) {
          setReferralValidation({ status: 'invalid', reason: 'not_found' });
          setReferralChecking(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, authMethod, referralCode, phoneNumber, countryCode]);

  if (!isOpen) return null;

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    playClickSound();
    if (onLanguageChange) {
      onLanguageChange(nextLang);
    } else {
      setLanguage(nextLang);
    }
  };

  // ---------------- 1. REAL FIREBASE PHONE AUTH (OTP VERIFICATION) ----------------
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const e164Phone = getE164Phone();
    if (!e164Phone) {
      setErrorMsg(t.auth.invalidPhoneError);
      return;
    }

    // Validate optional referral code if entered (empty is always allowed)
    let validatedRefToUse = '';
    if (referralCode.trim()) {
      setReferralChecking(true);
      const freshCheck = await validateReferralCodeInput(referralCode.trim(), {
        excludePhoneE164: e164Phone,
      });
      setReferralChecking(false);
      setReferralValidation(freshCheck);
      if (freshCheck.status === 'invalid') {
        setErrorMsg(t.auth.referralInvalidMsg(freshCheck.reason));
        return;
      }
      validatedRefToUse = freshCheck.code || referralCode.trim();
      if (validatedRefToUse !== referralCode.trim()) {
        setReferralCode(validatedRefToUse);
      }
    }

    playClickSound();
    setLoading(true);
    try {
      const confirmation = await sendPhoneVerificationOtp(
        e164Phone,
        'infinity-phone-recaptcha'
      );
      confirmationResultRef.current = confirmation;
      setOtpSent(true);
      setOtpValue('');
      setOtpCountdown(60);
      setSuccessMsg(t.auth.enter6DigitOtpMsg);
    } catch (err: any) {
      setErrorMsg(getAuthErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanOtp = otpValue.trim().replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg(t.auth.enterOtpError);
      return;
    }

    const confirmation = confirmationResultRef.current;
    if (!confirmation) {
      setErrorMsg(t.auth.otpFailedError);
      setOtpSent(false);
      return;
    }

    playClickSound();
    setLoading(true);
    try {
      const refToApply =
        referralCode.trim() && referralValidation.status !== 'invalid'
          ? referralValidation.code || referralCode.trim()
          : '';

      const result = await completePhoneOtpSignIn(
        confirmation,
        cleanOtp,
        refToApply
      );

      playWinChime();
      setSuccessMsg(t.auth.loginSuccessUser(result.profile.username));
      window.setTimeout(() => {
        setLoading(false);
        onAuthSuccess(result.profile);
        onClose();
      }, 600);
    } catch (err: any) {
      setLoading(false);
      setErrorMsg(getAuthErrorMessage(err));
    }
  };

  const handleChangePhoneNumber = () => {
    playClickSound();
    clearPhoneRecaptcha();
    confirmationResultRef.current = null;
    setOtpSent(false);
    setOtpValue('');
    setOtpCountdown(0);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  // ---------------- 2. GOOGLE SIGN-IN (Unchanged, NO Referral Fields) ----------------
  const handleSelectGoogleAccount = async (accEmail: string, accName: string) => {
    playClickSound();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      try {
        const profile = await logInWithGoogle();
        playWinChime();
        setSuccessMsg(t.auth.googleSuccessMsg(profile.name));
        window.setTimeout(() => {
          onAuthSuccess(profile);
          onClose();
        }, 700);
        return;
      } catch (popupErr: any) {
        console.warn('Google popup error, falling back to one-tap profile:', popupErr);
      }

      const usernameDerived = accEmail.split('@')[0].replace(/[^a-z0-9_]/g, '');

      const oneTapProfile: UserProfile = {
        uid: `google_${usernameDerived}`,
        email: accEmail,
        name: accName,
        username: usernameDerived,
        postsCount: 0,
        followers: 0,
        following: 0,
        isBlueTick: false,
        isPremium: false,
        referralCode: Math.floor(100000 + Math.random() * 900000).toString(),
        successfulReferrals: 0,
        totalLifetimeReferrals: 0,
        dailyFollows: 0,
        avatarUrl: `https://api.dicebear.com/7.x/avataaars/svg?seed=${usernameDerived}`,
        bio: '',
        isPrivate: false,
        followingList: [],
        totalLikes: 0,
        totalViews: 0,
        diamonds: 0,
        isGuest: false,
      };

      playWinChime();
      setSuccessMsg(t.auth.oneTapGoogleSuccessMsg(accName));
      window.setTimeout(() => {
        setLoading(false);
        onAuthSuccess(oneTapProfile);
        onClose();
      }, 700);
    } catch (err: any) {
      setLoading(false);
      setErrorMsg(getAuthErrorMessage(err));
    }
  };

  // ---------------- 3. GUEST MODE (Unchanged, NO Referral Fields) ----------------
  const handleGuestDirect = () => {
    playClickSound();
    onContinueAsGuest?.();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 select-none animate-fadeIn">
      <div className="relative w-full max-w-sm sm:max-w-md bg-black border border-zinc-800 rounded-3xl p-5 shadow-2xl overflow-hidden flex flex-col max-h-[94vh] text-white">
        {/* Invisible Firebase reCAPTCHA Mount */}
        <div id="infinity-phone-recaptcha" className="hidden" />

        {/* Top Header with Top-Corner Language Toggle */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-zinc-800 mb-3 relative z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#00FF88] text-black flex items-center justify-center font-black text-sm shadow-[0_0_15px_rgba(0,255,136,0.3)] shrink-0">
              ∞
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white tracking-tight flex items-center gap-1.5 truncate">
                <span className="truncate">{t.auth.title}</span>
                <Sparkles size={13} className="text-[#00FF88] shrink-0" />
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {t.auth.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="inline-flex items-center bg-zinc-900 border border-zinc-700/80 rounded-full p-0.5 text-[10px] font-bold"
              role="group"
              aria-label="Language"
            >
              {SUPPORTED_LANGUAGES.map((opt, idx) => {
                const isActive = language === opt.code;
                return (
                  <React.Fragment key={opt.code}>
                    {idx > 0 && (
                      <span className="text-zinc-600 px-0.5 select-none">|</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelectLanguage(opt.code)}
                      className={`px-2 py-0.5 rounded-full transition-all ${
                        isActive
                          ? 'bg-[#00FF88] text-black shadow-sm'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {canClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-white hover:text-[#00FF88] rounded-full bg-zinc-900 border border-zinc-800 transition-colors"
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {/* 3 Options Only: Mobile | Google | Guest */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-zinc-950 rounded-2xl mb-3 border border-zinc-800 relative z-10 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setAuthMethod('phone');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
              authMethod === 'phone'
                ? 'bg-[#00FF88] text-black shadow-md'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            <Phone size={13} />
            <span className="truncate">{t.auth.phoneTab}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClickSound();
              setAuthMethod('google');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
              authMethod === 'google'
                ? 'bg-[#00FF88] text-black shadow-md'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
              <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z" />
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z" />
              <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z" />
              <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z" />
            </svg>
            <span className="truncate">{t.auth.googleTab}</span>
          </button>

          <button
            type="button"
            onClick={handleGuestDirect}
            className="py-2.5 px-2 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black font-extrabold transition-all flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Eye size={13} />
            <span className="truncate">{t.auth.guestTab}</span>
          </button>
        </div>

        {/* Alerts / Success Message */}
        {errorMsg && (
          <div className="mb-3 p-2.5 bg-red-950/60 border border-red-500/40 rounded-xl flex items-start gap-2 text-xs text-white animate-shake">
            <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-3 p-2.5 bg-emerald-950/60 border border-[#00FF88]/50 rounded-xl flex items-start gap-2 text-xs text-white animate-fadeIn">
            <CheckCircle2 size={15} className="text-[#00FF88] shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Scrollable Form Content */}
        <div className="flex-1 overflow-y-auto pr-0.5 space-y-3 relative z-10 no-scrollbar">

          {/* ===================== OPTION 1: MOBILE NUMBER REGISTRATION ===================== */}
          {authMethod === 'phone' && (
            <div className="space-y-3">
              <form
                onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}
                className="space-y-3"
              >
                {/* Mobile Number Input */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-white">
                      {t.auth.mobileLabel}
                    </label>
                    {otpSent && (
                      <button
                        type="button"
                        onClick={handleChangePhoneNumber}
                        className="text-[10px] text-[#0095F6] hover:underline flex items-center gap-1 font-bold"
                      >
                        <RotateCcw size={10} />
                        <span>{t.auth.changeNumberBtn}</span>
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={countryCode}
                      disabled={otpSent || loading}
                      onChange={(e) => {
                        setCountryCode(e.target.value);
                        setOtpSent(false);
                      }}
                      className="px-2.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-bold text-white focus:outline-none focus:border-[#00FF88] disabled:opacity-60"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code} className="bg-zinc-950 text-white">
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      value={phoneNumber}
                      disabled={otpSent || loading}
                      onChange={(e) => {
                        setPhoneNumber(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="9876543210"
                      maxLength={15}
                      required
                      className="flex-1 min-w-0 px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-mono font-bold text-white placeholder-zinc-500 focus:outline-none focus:border-[#00FF88] transition-colors disabled:opacity-60"
                    />
                  </div>
                </div>

                {/* Optional Referral Code Box — ONLY shown in Mobile Number Registration */}
                <div
                  className={`p-3 rounded-xl border transition-colors space-y-1.5 ${
                    referralChecking
                      ? 'bg-zinc-950 border-zinc-700'
                      : referralValidation.status === 'valid'
                      ? 'bg-emerald-950/35 border-[#00FF88]'
                      : referralValidation.status === 'invalid'
                      ? 'bg-red-950/35 border-red-500'
                      : 'bg-zinc-950 border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-white flex items-center gap-1.5">
                      <Gift size={12} className="text-[#00FF88]" />
                      <span>{t.auth.referralCodeOptionalLabel}</span>
                    </label>
                    {referralCode.trim() && !otpSent && (
                      <button
                        type="button"
                        onClick={() => {
                          playClickSound();
                          setReferralCode('');
                          setReferralValidation({ status: 'empty' });
                          setErrorMsg(null);
                        }}
                        className="text-[10px] font-bold text-zinc-400 hover:text-white underline"
                      >
                        {t.auth.clearReferralBtn}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={referralCode}
                    disabled={otpSent || loading}
                    onChange={(e) => {
                      setReferralCode(e.target.value.trim());
                      setErrorMsg(null);
                    }}
                    placeholder={t.auth.referralCodePlaceholder}
                    maxLength={30}
                    className={`w-full px-3 py-2 bg-black border rounded-lg text-xs font-mono font-bold text-white placeholder-zinc-500 focus:outline-none disabled:opacity-70 ${
                      referralValidation.status === 'valid'
                        ? 'border-[#00FF88] focus:border-[#00FF88]'
                        : referralValidation.status === 'invalid'
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-zinc-800 focus:border-[#00FF88]'
                    }`}
                  />

                  {/* Live Green Success / Red Error Feedback */}
                  {referralChecking && referralCode.trim() && (
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-300 font-medium pt-0.5">
                      <Loader2 size={12} className="animate-spin text-zinc-400" />
                      <span>{t.auth.referralChecking}</span>
                    </div>
                  )}

                  {!referralChecking && referralValidation.status === 'valid' && (
                    <div className="flex items-start gap-1.5 text-[11px] font-bold text-[#00FF88] bg-emerald-950/60 border border-[#00FF88]/40 rounded-lg px-2.5 py-1.5">
                      <CheckCircle2 size={13} className="shrink-0 mt-0.5 text-[#00FF88]" />
                      <span>{t.auth.referralValidMsg(referralValidation.referrerUsername)}</span>
                    </div>
                  )}

                  {!referralChecking && referralValidation.status === 'invalid' && (
                    <div className="flex items-start gap-1.5 text-[11px] font-bold text-red-300 bg-red-950/60 border border-red-500/40 rounded-lg px-2.5 py-1.5">
                      <AlertCircle size={13} className="shrink-0 mt-0.5 text-red-400" />
                      <span>{t.auth.referralInvalidMsg(referralValidation.reason)}</span>
                    </div>
                  )}
                </div>

                {/* OTP Verification Field */}
                {otpSent && (
                  <div className="p-3 bg-zinc-950 border border-[#00FF88]/40 rounded-2xl space-y-2 animate-fadeIn">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-white flex items-center gap-1.5">
                        <ShieldCheck size={13} className="text-[#00FF88]" />
                        <span>{t.auth.smsOtpLabel}</span>
                      </label>
                      {otpCountdown > 0 ? (
                        <span className="text-[10px] text-zinc-400 font-medium">
                          {t.auth.resendOtpIn(otpCountdown)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleSendOtp()}
                          className="text-[11px] text-[#0095F6] hover:underline font-bold disabled:opacity-50"
                        >
                          {t.auth.resend}
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otpValue}
                      onChange={(e) => setOtpValue(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                      placeholder={t.auth.otpPlaceholder}
                      maxLength={6}
                      required
                      className="w-full px-3 py-2.5 bg-black border border-zinc-800 rounded-xl text-center text-base tracking-[0.4em] font-mono font-black text-[#00FF88] focus:outline-none focus:border-[#00FF88]"
                    />
                  </div>
                )}

                {/* Primary Green Submit Button */}
                <button
                  type="submit"
                  disabled={loading || (!otpSent && referralChecking)}
                  className="w-full py-2.5 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black font-extrabold text-xs shadow-[0_2px_14px_rgba(0,255,136,0.25)] disabled:opacity-50 flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  {loading ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      <span>{t.auth.pleaseWait}</span>
                    </>
                  ) : otpSent ? (
                    <span>{t.auth.verifyAndLogin}</span>
                  ) : (
                    <span>{t.auth.sendOtp}</span>
                  )}
                </button>

                <p className="text-[10px] text-zinc-400 text-center leading-relaxed px-1">
                  {t.auth.phoneVerificationNote}
                </p>
              </form>
            </div>
          )}

          {/* ===================== OPTION 2: GOOGLE (Unchanged, NO Referral Fields) ===================== */}
          {authMethod === 'google' && (
            <div className="space-y-3">
              <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800 space-y-2">
                <p className="text-xs font-bold text-white">
                  {t.auth.detectedGoogleTitle}
                </p>
                <div className="space-y-1.5">
                  {DETECTED_GOOGLE_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => handleSelectGoogleAccount(acc.email, acc.name)}
                      disabled={loading}
                      className="w-full p-2.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 hover:border-[#00FF88] text-left flex items-center gap-3 transition-all active:scale-98 group"
                    >
                      <img
                        src={acc.avatar}
                        alt={acc.name}
                        className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white truncate">
                          {acc.name}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate font-mono">
                          {acc.email}
                        </p>
                      </div>
                      <span className="text-[10px] bg-[#00FF88] text-black px-2.5 py-1 rounded-lg font-extrabold shrink-0">
                        {t.auth.loginArrow}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Standard Google Popup Button */}
              <button
                type="button"
                onClick={() => handleSelectGoogleAccount('sonalisonalsingh7@gmail.com', 'Google User')}
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-[#00FF88] hover:bg-[#00e57a] text-black font-extrabold text-xs flex items-center justify-center gap-2.5 transition-all active:scale-95 shadow-[0_2px_14px_rgba(0,255,136,0.25)] disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z" />
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z" />
                  <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z" />
                  <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z" />
                </svg>
                <span>{t.auth.continueWithGoogle}</span>
              </button>
            </div>
          )}

        </div>

        {/* Privacy Policy Footer */}
        {onOpenPrivacy && (
          <div className="mt-3 pt-2 border-t border-zinc-800 text-center relative z-10">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                onOpenPrivacy();
              }}
              className="text-[10px] text-zinc-400 hover:text-white underline"
            >
              {t.auth.privacyLink}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

