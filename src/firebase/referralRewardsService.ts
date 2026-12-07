import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  runTransaction,
  collection,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';
import { db } from './config';
import { DAY_MS, getEffectiveBadgeStatus } from '../utils/theme';
import { RewardClaimRecord, RewardsOfferConfig, UserProfile } from '../types';
import { handleFirestoreError, OperationType } from './services';

export const ADMIN_EMAIL = 'sonalisonalsingh7@gmail.com';
export const REWARDS_CONFIG_DOC_PATH = 'rewardsOffer';
export const DEFAULT_OFFER_START_MS = Date.parse('2026-11-30T00:00:00.000Z');

export const DEFAULT_REWARDS_CONFIG: RewardsOfferConfig = {
  offerName: '31 Days Special Launch Offer',
  offerStartAt: DEFAULT_OFFER_START_MS,
  offerEndAt: DEFAULT_OFFER_START_MS + 31 * DAY_MS,
  blueBadgeReferralsRequired: 3,
  premiumBadgeReferralsRequired: 7,
  rewardDurationDays: 31,
  maxParticipants: 11000,
  currentParticipants: 0,
  isOfferActive: true,
  updatedAt: DEFAULT_OFFER_START_MS,
  updatedBy: ADMIN_EMAIL,
};

let serverTimeOffsetMs = 0;

export function getSyncedNowMs(): number {
  return Date.now() + serverTimeOffsetMs;
}

export async function syncServerTimeOffset(): Promise<number> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return serverTimeOffsetMs;
  }
  try {
    const before = Date.now();
    const res = await fetch('/api/rewards/time', { cache: 'no-store' });
    const after = Date.now();
    if (!res.ok) return serverTimeOffsetMs;
    const data = (await res.json()) as { serverTime?: number };
    if (typeof data.serverTime === 'number' && Number.isFinite(data.serverTime)) {
      const midpoint = Math.round((before + after) / 2);
      serverTimeOffsetMs = data.serverTime - midpoint;
    }
  } catch {
    // Keep existing offset if offline
  }
  return serverTimeOffsetMs;
}

export function isAdminUser(profileOrEmail?: UserProfile | string | null): boolean {
  if (!profileOrEmail) return false;
  const email =
    typeof profileOrEmail === 'string'
      ? profileOrEmail
      : profileOrEmail.email || '';
  return email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export function normalizePhoneKey(phoneE164: string): string {
  return (phoneE164 || '').replace(/[^0-9]/g, '');
}

export function normalizeRewardsConfig(raw?: Partial<RewardsOfferConfig> | null): RewardsOfferConfig {
  const start =
    typeof raw?.offerStartAt === 'number' && Number.isFinite(raw.offerStartAt)
      ? raw.offerStartAt
      : DEFAULT_REWARDS_CONFIG.offerStartAt;
  const end =
    typeof raw?.offerEndAt === 'number' && Number.isFinite(raw.offerEndAt)
      ? raw.offerEndAt
      : start + 31 * DAY_MS;

  return {
    offerName:
      typeof raw?.offerName === 'string' && raw.offerName.trim()
        ? raw.offerName.trim()
        : DEFAULT_REWARDS_CONFIG.offerName,
    offerStartAt: start,
    offerEndAt: Math.max(start + 60_000, end),
    blueBadgeReferralsRequired:
      typeof raw?.blueBadgeReferralsRequired === 'number' && raw.blueBadgeReferralsRequired >= 1
        ? Math.floor(raw.blueBadgeReferralsRequired)
        : 3,
    premiumBadgeReferralsRequired:
      typeof raw?.premiumBadgeReferralsRequired === 'number' && raw.premiumBadgeReferralsRequired >= 1
        ? Math.floor(raw.premiumBadgeReferralsRequired)
        : 7,
    rewardDurationDays:
      typeof raw?.rewardDurationDays === 'number' && raw.rewardDurationDays >= 1
        ? Math.floor(raw.rewardDurationDays)
        : 31,
    maxParticipants:
      typeof raw?.maxParticipants === 'number' && raw.maxParticipants >= 1
        ? Math.floor(raw.maxParticipants)
        : 11000,
    currentParticipants:
      typeof raw?.currentParticipants === 'number' && raw.currentParticipants >= 0
        ? Math.floor(raw.currentParticipants)
        : 0,
    isOfferActive: typeof raw?.isOfferActive === 'boolean' ? raw.isOfferActive : true,
    updatedAt:
      typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : DEFAULT_REWARDS_CONFIG.updatedAt,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : ADMIN_EMAIL,
  };
}

export async function getOrInitRewardsConfig(): Promise<RewardsOfferConfig> {
  const ref = doc(db, 'appConfig', REWARDS_CONFIG_DOC_PATH);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return normalizeRewardsConfig(snap.data() as Partial<RewardsOfferConfig>);
    }
    try {
      await setDoc(ref, DEFAULT_REWARDS_CONFIG);
    } catch {
      // Another client or rules might prevent init when unauthenticated; still return defaults
    }
    return { ...DEFAULT_REWARDS_CONFIG };
  } catch (err) {
    console.warn('Could not fetch rewards config, using defaults:', err);
    return { ...DEFAULT_REWARDS_CONFIG };
  }
}

export function subscribeToRewardsConfig(
  onUpdate: (config: RewardsOfferConfig) => void
): () => void {
  const ref = doc(db, 'appConfig', REWARDS_CONFIG_DOC_PATH);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onUpdate(normalizeRewardsConfig(snap.data() as Partial<RewardsOfferConfig>));
      } else {
        onUpdate({ ...DEFAULT_REWARDS_CONFIG });
      }
    },
    (err) => {
      console.warn('Rewards config subscription error:', err);
    }
  );
}

export async function updateRewardsConfigByAdmin(
  adminProfile: UserProfile,
  updates: Partial<RewardsOfferConfig>
): Promise<{ success: boolean; config?: RewardsOfferConfig; error?: string }> {
  if (!isAdminUser(adminProfile)) {
    return { success: false, error: 'Unauthorized: Admin access only.' };
  }

  const ref = doc(db, 'appConfig', REWARDS_CONFIG_DOC_PATH);
  try {
    const updated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists()
        ? normalizeRewardsConfig(snap.data() as Partial<RewardsOfferConfig>)
        : { ...DEFAULT_REWARDS_CONFIG };

      const merged = normalizeRewardsConfig({
        ...current,
        ...updates,
        updatedAt: getSyncedNowMs(),
        updatedBy: adminProfile.email || ADMIN_EMAIL,
      });

      tx.set(ref, merged, { merge: true });
      return merged;
    });

    return { success: true, config: updated };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `appConfig/${REWARDS_CONFIG_DOC_PATH}`);
  }
}

export function isValidSixDigitCode(code: string): boolean {
  return /^\d{6}$/.test((code || '').trim());
}

function randomSixDigitCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function generateUniqueSixDigitReferralCode(
  uid: string,
  username: string
): Promise<string> {
  const cleanUsername = (username || uid).trim().toLowerCase();
  const now = getSyncedNowMs();

  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = randomSixDigitCode();
    const codeRef = doc(db, 'referralCodes', candidate);

    try {
      const claimed = await runTransaction(db, async (tx) => {
        const snap = await tx.get(codeRef);
        if (snap.exists()) {
          const existingUid = snap.data()?.uid as string | undefined;
          if (existingUid === uid) {
            return true;
          }
          return false;
        }
        tx.set(codeRef, {
          code: candidate,
          uid,
          username: cleanUsername,
          createdAt: now,
        });
        return true;
      });

      if (claimed) {
        return candidate;
      }
    } catch (err) {
      console.warn('Attempt to claim 6-digit referral code failed:', attempt, err);
    }
  }

  // Deterministic fallback derived from uid hash if random retries somehow collide
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) % 900000;
  }
  const fallbackCode = String(100000 + Math.abs(hash));
  try {
    await setDoc(
      doc(db, 'referralCodes', fallbackCode),
      { code: fallbackCode, uid, username: cleanUsername, createdAt: now },
      { merge: true }
    );
  } catch {
    // ignore fallback collision
  }
  return fallbackCode;
}

export async function ensureUserReferralCodeInFirebase(
  profile: UserProfile
): Promise<UserProfile> {
  if (!profile || profile.isGuest || !profile.uid || profile.uid === 'guest_user') {
    return profile;
  }

  const uid = profile.uid;
  const cleanUsername = (profile.username || uid).trim().toLowerCase();
  const existingCode = (profile.referralCode || '').trim();

  if (isValidSixDigitCode(existingCode)) {
    const codeRef = doc(db, 'referralCodes', existingCode);
    try {
      const codeSnap = await getDoc(codeRef);
      if (!codeSnap.exists()) {
        await setDoc(codeRef, {
          code: existingCode,
          uid,
          username: cleanUsername,
          createdAt: getSyncedNowMs(),
        });
        return profile;
      }
      if (codeSnap.data()?.uid === uid) {
        if (codeSnap.data()?.username !== cleanUsername) {
          await setDoc(codeRef, { username: cleanUsername }, { merge: true }).catch(() => {});
        }
        return profile;
      }
    } catch (err) {
      console.warn('Could not verify existing referralCode doc:', err);
      return profile;
    }
  }

  // Missing or legacy 5-digit referral code -> upgrade to unique 6-digit code
  const newCode = await generateUniqueSixDigitReferralCode(uid, cleanUsername);
  const now = getSyncedNowMs();
  try {
    await setDoc(
      doc(db, 'users', uid),
      { referralCode: newCode, updatedAt: now },
      { merge: true }
    );
    if (profile.username && profile.username !== uid) {
      await setDoc(
        doc(db, 'users', profile.username),
        { referralCode: newCode, updatedAt: now },
        { merge: true }
      ).catch(() => {});
    }
  } catch (err) {
    console.warn('Failed to update user 6-digit referralCode:', err);
  }

  return {
    ...profile,
    referralCode: newCode,
  };
}

export interface ReferralValidationResult {
  status: 'empty' | 'valid' | 'invalid';
  code?: string;
  referrerUid?: string;
  referrerUsername?: string;
  reason?:
    | 'not_found'
    | 'self_referral'
    | 'offer_inactive'
    | 'limit_reached'
    | 'invalid_format';
}

export async function validateReferralCodeInput(
  rawInput: string,
  context?: {
    excludeUid?: string;
    excludePhoneE164?: string;
    excludeCode?: string;
  }
): Promise<ReferralValidationResult> {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { status: 'empty' };
  }

  const cleanUpper = trimmed.replace(/^@/, '').trim();
  let resolvedUid: string | undefined;
  let resolvedCode: string | undefined;
  let resolvedUsername: string | undefined;
  let referrerData: Partial<UserProfile> | undefined;

  if (isValidSixDigitCode(cleanUpper)) {
    const codeSnap = await getDoc(doc(db, 'referralCodes', cleanUpper));
    if (codeSnap.exists()) {
      const codeData = codeSnap.data();
      resolvedCode = cleanUpper;
      resolvedUid = codeData?.uid as string | undefined;
      resolvedUsername = codeData?.username as string | undefined;
    } else {
      // Fallback check on users collection in case a user doc has a 6-digit code
      const usersSnap = await getDocs(
        query(collection(db, 'users'), where('referralCode', '==', cleanUpper), limit(1))
      );
      if (!usersSnap.empty) {
        const d = usersSnap.docs[0];
        const data = d.data() as Partial<UserProfile>;
        resolvedUid = data.uid || d.id;
        resolvedCode = cleanUpper;
        resolvedUsername = data.username;
        referrerData = data;
      }
    }
  } else if (/^[a-z0-9_]{3,30}$/i.test(cleanUpper)) {
    // Support legacy ?ref=username link resolution
    const lowerUsername = cleanUpper.toLowerCase();
    const unameSnap = await getDoc(doc(db, 'usernames', lowerUsername));
    if (unameSnap.exists()) {
      resolvedUid = unameSnap.data()?.uid as string | undefined;
    }
    if (resolvedUid) {
      const uSnap = await getDoc(doc(db, 'users', resolvedUid));
      if (uSnap.exists()) {
        referrerData = uSnap.data() as Partial<UserProfile>;
        resolvedCode = referrerData.referralCode;
        resolvedUsername = referrerData.username || lowerUsername;
      }
    } else {
      const mirrorSnap = await getDoc(doc(db, 'users', lowerUsername));
      if (mirrorSnap.exists()) {
        referrerData = mirrorSnap.data() as Partial<UserProfile>;
        resolvedUid = referrerData.uid || mirrorSnap.id;
        resolvedCode = referrerData.referralCode;
        resolvedUsername = referrerData.username || lowerUsername;
      }
    }
  } else {
    return { status: 'invalid', reason: 'invalid_format' };
  }

  if (!resolvedUid || !resolvedCode || !isValidSixDigitCode(resolvedCode)) {
    return { status: 'invalid', reason: 'not_found' };
  }

  if (!referrerData) {
    const userSnap = await getDoc(doc(db, 'users', resolvedUid));
    if (!userSnap.exists()) {
      return { status: 'invalid', reason: 'not_found' };
    }
    referrerData = userSnap.data() as Partial<UserProfile>;
  }

  if (referrerData.isGuest || referrerData.accountStatus === 'pending_deletion') {
    return { status: 'invalid', reason: 'not_found' };
  }

  // Verify the /referralCodes/{code} index exists and belongs to resolvedUid so backend transaction & rules succeed
  const indexSnap = await getDoc(doc(db, 'referralCodes', resolvedCode));
  if (!indexSnap.exists() || indexSnap.data()?.uid !== resolvedUid) {
    return { status: 'invalid', reason: 'not_found' };
  }

  const excludePhoneKey = context?.excludePhoneE164
    ? normalizePhoneKey(context.excludePhoneE164)
    : '';
  const referrerPhoneKey = referrerData.phone ? normalizePhoneKey(referrerData.phone) : '';

  if (
    (context?.excludeUid && resolvedUid === context.excludeUid) ||
    (context?.excludeCode && resolvedCode === context.excludeCode) ||
    (excludePhoneKey && referrerPhoneKey && excludePhoneKey === referrerPhoneKey)
  ) {
    return { status: 'invalid', reason: 'self_referral' };
  }

  // Check launch offer status & participant cap
  const cfg = await getOrInitRewardsConfig();
  const nowMs = getSyncedNowMs();
  if (!cfg.isOfferActive || nowMs < cfg.offerStartAt || nowMs > cfg.offerEndAt) {
    return { status: 'invalid', reason: 'offer_inactive' };
  }

  const partSnap = await getDoc(doc(db, 'rewardParticipants', resolvedUid));
  if (!partSnap.exists() && cfg.currentParticipants >= cfg.maxParticipants) {
    return { status: 'invalid', reason: 'limit_reached' };
  }

  return {
    status: 'valid',
    code: resolvedCode,
    referrerUid: resolvedUid,
    referrerUsername: resolvedUsername || referrerData.username || '',
  };
}

export async function processPhoneRegistrationReferralTransaction(params: {
  newUid: string;
  newUsername: string;
  newPhoneE164: string;
  newReferralCode: string;
  rawReferralInput: string;
}): Promise<{
  applied: boolean;
  referrerUid?: string;
  referrerUsername?: string;
  resolvedCode?: string;
  errorReason?: string;
}> {
  const { newUid, newPhoneE164, newReferralCode, rawReferralInput } = params;
  const trimmed = (rawReferralInput || '').trim();
  if (!trimmed) {
    return { applied: false };
  }

  const validation = await validateReferralCodeInput(trimmed, {
    excludeUid: newUid,
    excludePhoneE164: newPhoneE164,
    excludeCode: newReferralCode,
  });

  if (validation.status !== 'valid' || !validation.referrerUid || !validation.code) {
    return {
      applied: false,
      errorReason: validation.reason || 'invalid',
    };
  }

  const referrerUid = validation.referrerUid;
  const resolvedCode = validation.code;
  const newPhoneKey = normalizePhoneKey(newPhoneE164);

  if (!newPhoneKey || newPhoneKey.length < 7) {
    return { applied: false, errorReason: 'invalid_phone' };
  }

  const nowMs = getSyncedNowMs();
  const cfgRef = doc(db, 'appConfig', REWARDS_CONFIG_DOC_PATH);
  const referralDocRef = doc(db, 'referrals', newUid);
  const phoneLockRef = doc(db, 'referralPhoneLocks', newPhoneKey);
  const referrerUserRef = doc(db, 'users', referrerUid);
  const newUserRef = doc(db, 'users', newUid);
  const participantRef = doc(db, 'rewardParticipants', referrerUid);

  try {
    const result = await runTransaction(db, async (tx) => {
      const [cfgSnap, refSnap, phoneLockSnap, referrerUserSnap, newUserSnap, participantSnap] =
        await Promise.all([
          tx.get(cfgRef),
          tx.get(referralDocRef),
          tx.get(phoneLockRef),
          tx.get(referrerUserRef),
          tx.get(newUserRef),
          tx.get(participantRef),
        ]);

      if (refSnap.exists() || phoneLockSnap.exists()) {
        return { applied: false, errorReason: 'duplicate_referral' as const };
      }

      if (!referrerUserSnap.exists()) {
        return { applied: false, errorReason: 'not_found' as const };
      }

      const referrerData = referrerUserSnap.data() as Partial<UserProfile>;
      if (referrerUid === newUid || referrerData.isGuest) {
        return { applied: false, errorReason: 'self_referral' as const };
      }

      const referrerPhoneKey = normalizePhoneKey(referrerData.phone || '');
      if (referrerPhoneKey && referrerPhoneKey === newPhoneKey) {
        return { applied: false, errorReason: 'self_referral' as const };
      }

      const cfg = cfgSnap.exists()
        ? normalizeRewardsConfig(cfgSnap.data() as Partial<RewardsOfferConfig>)
        : { ...DEFAULT_REWARDS_CONFIG };

      if (!cfg.isOfferActive || nowMs < cfg.offerStartAt || nowMs > cfg.offerEndAt) {
        return { applied: false, errorReason: 'offer_inactive' as const };
      }

      if (!participantSnap.exists()) {
        if (cfg.currentParticipants >= cfg.maxParticipants) {
          return { applied: false, errorReason: 'limit_reached' as const };
        }
        tx.set(participantRef, {
          uid: referrerUid,
          joinedAt: nowMs,
          reason: 'referral',
        });
        if (cfgSnap.exists()) {
          tx.update(cfgRef, {
            currentParticipants: cfg.currentParticipants + 1,
            updatedAt: nowMs,
          });
        } else {
          tx.set(cfgRef, {
            ...DEFAULT_REWARDS_CONFIG,
            currentParticipants: 1,
            updatedAt: nowMs,
          });
        }
      }

      const nextSuccessful = Math.max(0, referrerData.successfulReferrals || 0) + 1;
      const nextLifetime = Math.max(
        nextSuccessful,
        (referrerData.totalLifetimeReferrals || referrerData.successfulReferrals || 0) + 1
      );
      const nextDiamonds = Math.max(0, referrerData.diamonds || 0) + 100;

      // Write immutable phone lock and referral record
      tx.set(phoneLockRef, {
        phoneKey: newPhoneKey,
        referredUid: newUid,
        referrerUid,
        createdAt: nowMs,
      });

      tx.set(referralDocRef, {
        referredUid: newUid,
        referredPhoneKey: newPhoneKey,
        referrerUid,
        referrerUsername: referrerData.username || validation.referrerUsername || '',
        referralCode: resolvedCode,
        status: 'verified',
        createdAt: nowMs,
      });

      // Increment referrer's referral counter and diamonds
      tx.update(referrerUserRef, {
        successfulReferrals: nextSuccessful,
        totalLifetimeReferrals: nextLifetime,
        diamonds: nextDiamonds,
        updatedAt: nowMs,
      });

      // Record referrer attribution on new user doc
      if (newUserSnap.exists()) {
        tx.set(
          newUserRef,
          {
            referredBy: referrerData.username || validation.referrerUsername || referrerUid,
            referredByCode: resolvedCode,
            updatedAt: nowMs,
          },
          { merge: true }
        );
      }

      return {
        applied: true,
        referrerUid,
        referrerUsername: referrerData.username || validation.referrerUsername || '',
        resolvedCode,
      };
    });

    return result;
  } catch (err) {
    console.warn('Referral transaction failed:', err);
    return { applied: false, errorReason: 'transaction_failed' };
  }
}

export async function claimBadgeRewardTransaction(
  userProfile: UserProfile,
  badgeType: 'blue' | 'premium'
): Promise<{
  success: boolean;
  profile?: UserProfile;
  claim?: RewardClaimRecord;
  error?: string;
}> {
  const uid = userProfile.uid;
  if (!uid || userProfile.isGuest || uid === 'guest_user') {
    return { success: false, error: 'Please log in first.' };
  }

  const nowMs = getSyncedNowMs();
  const cfgRef = doc(db, 'appConfig', REWARDS_CONFIG_DOC_PATH);
  const userRef = doc(db, 'users', uid);
  const participantRef = doc(db, 'rewardParticipants', uid);
  const claimId = `claim_${uid}_${badgeType}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
  const claimRef = doc(db, 'rewardClaims', claimId);
  const mirrorUsernameRef =
    userProfile.username && userProfile.username !== uid
      ? doc(db, 'users', userProfile.username)
      : null;

  try {
    const txResult = await runTransaction(db, async (tx) => {
      const [cfgSnap, userSnap, participantSnap, mirrorSnap] = await Promise.all([
        tx.get(cfgRef),
        tx.get(userRef),
        tx.get(participantRef),
        mirrorUsernameRef ? tx.get(mirrorUsernameRef) : Promise.resolve(null),
      ]);

      if (!userSnap.exists()) {
        throw new Error('user_not_found');
      }

      const cfg = cfgSnap.exists()
        ? normalizeRewardsConfig(cfgSnap.data() as Partial<RewardsOfferConfig>)
        : { ...DEFAULT_REWARDS_CONFIG };

      if (!cfg.isOfferActive || nowMs < cfg.offerStartAt || nowMs > cfg.offerEndAt) {
        throw new Error('offer_inactive');
      }

      if (!participantSnap.exists()) {
        if (cfg.currentParticipants >= cfg.maxParticipants) {
          throw new Error('limit_reached');
        }
        tx.set(participantRef, {
          uid,
          joinedAt: nowMs,
          reason: `claim_${badgeType}`,
        });
        if (cfgSnap.exists()) {
          tx.update(cfgRef, {
            currentParticipants: cfg.currentParticipants + 1,
            updatedAt: nowMs,
          });
        } else {
          tx.set(cfgRef, {
            ...DEFAULT_REWARDS_CONFIG,
            currentParticipants: 1,
            updatedAt: nowMs,
          });
        }
      }

      const currentData = userSnap.data() as UserProfile;
      const currentReferrals = Math.max(0, currentData.successfulReferrals || 0);
      const durationMs = cfg.rewardDurationDays * DAY_MS;
      const expiresAt = nowMs + durationMs;

      let userPatch: Partial<UserProfile>;
      let referralsSpent = 0;

      if (badgeType === 'blue') {
        const required = cfg.blueBadgeReferralsRequired;
        if (currentReferrals < required) {
          throw new Error('insufficient_referrals');
        }
        referralsSpent = currentReferrals;
        const currentStatus = getEffectiveBadgeStatus(currentData, nowMs);
        const maxExpiry = Math.max(expiresAt, currentStatus.premiumExpiresAt || 0);

        userPatch = {
          isBlueTick: true,
          blueBadgeActivatedAt: nowMs,
          blueBadgeExpiresAt: expiresAt,
          badgeExpiryDate: maxExpiry,
          // Requirement 6: After claiming Blue Badge, reset referral counter to zero
          successfulReferrals: 0,
          blueBadgeClaimCount: (currentData.blueBadgeClaimCount || 0) + 1,
        };
      } else {
        const required = cfg.premiumBadgeReferralsRequired;
        if (currentReferrals < required) {
          throw new Error('insufficient_referrals');
        }
        referralsSpent = required;
        const remainingReferrals = Math.max(0, currentReferrals - required);
        const existingBlueExpiry =
          typeof currentData.blueBadgeExpiresAt === 'number'
            ? currentData.blueBadgeExpiresAt
            : 0;

        userPatch = {
          isPremium: true,
          // Requirement 5: Premium includes Blue Badge benefits
          isBlueTick: true,
          premiumActivatedAt: nowMs,
          premiumBadgeExpiresAt: expiresAt,
          blueBadgeActivatedAt: currentData.blueBadgeActivatedAt || nowMs,
          blueBadgeExpiresAt: Math.max(expiresAt, existingBlueExpiry),
          badgeExpiryDate: expiresAt,
          goldenThemeEnabled: true,
          successfulReferrals: remainingReferrals,
          premiumBadgeClaimCount: (currentData.premiumBadgeClaimCount || 0) + 1,
        };
      }

      const claimRecord: RewardClaimRecord = {
        id: claimId,
        uid,
        badgeType,
        referralsSpent,
        activatedAt: nowMs,
        expiresAt,
        durationDays: cfg.rewardDurationDays,
      };

      const nextProfile: UserProfile = {
        ...userProfile,
        ...currentData,
        ...userPatch,
      };

      tx.set(
        userRef,
        {
          ...userPatch,
          updatedAt: nowMs,
        },
        { merge: true }
      );

      if (mirrorUsernameRef && mirrorSnap && mirrorSnap.exists()) {
        tx.set(
          mirrorUsernameRef,
          {
            ...userPatch,
            updatedAt: nowMs,
          },
          { merge: true }
        );
      }

      tx.set(claimRef, claimRecord);

      return { profile: nextProfile, claim: claimRecord };
    });

    return {
      success: true,
      profile: txResult.profile,
      claim: txResult.claim,
    };
  } catch (err: any) {
    const msg = err?.message || '';
    if (msg === 'insufficient_referrals') {
      return { success: false, error: 'insufficient_referrals' };
    }
    if (msg === 'limit_reached') {
      return { success: false, error: 'limit_reached' };
    }
    if (msg === 'offer_inactive') {
      return { success: false, error: 'offer_inactive' };
    }
    console.warn('Failed to claim badge reward:', err);
    return { success: false, error: msg || 'claim_failed' };
  }
}

export async function reconcileExpiredBadges(
  profile: UserProfile,
  nowMs: number = getSyncedNowMs()
): Promise<UserProfile> {
  if (!profile || profile.isGuest || !profile.uid || profile.uid === 'guest_user') {
    return profile;
  }

  const status = getEffectiveBadgeStatus(profile, nowMs);
  const nextIsPremium = status.isPremiumActive;
  const nextIsBlue = status.isBlueActive;
  const nextGolden = nextIsPremium ? Boolean(profile.goldenThemeEnabled) : false;

  const needsSync =
    Boolean(profile.isPremium) !== nextIsPremium ||
    Boolean(profile.isBlueTick) !== nextIsBlue ||
    (!nextIsPremium && Boolean(profile.goldenThemeEnabled));

  if (!needsSync) {
    return profile;
  }

  const patch: Partial<UserProfile> = {
    isPremium: nextIsPremium,
    isBlueTick: nextIsBlue,
    goldenThemeEnabled: nextGolden,
    blueBadgeExpiresAt: status.blueExpiresAt || 0,
    premiumBadgeExpiresAt: status.premiumExpiresAt || 0,
    badgeExpiryDate: status.premiumExpiresAt || status.blueExpiresAt || 0,
  };

  const nextProfile: UserProfile = {
    ...profile,
    ...patch,
  };

  try {
    await setDoc(
      doc(db, 'users', profile.uid),
      { ...patch, updatedAt: nowMs },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not persist expired badge downgrade:', err);
  }

  return nextProfile;
}

export function subscribeToUserProfileDoc(
  uid: string,
  onUpdate: (data: Partial<UserProfile>) => void
): () => void {
  if (!uid || uid === 'guest_user') {
    return () => {};
  }
  const userRef = doc(db, 'users', uid);
  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) return;
      onUpdate(snap.data() as Partial<UserProfile>);
    },
    (err) => {
      console.warn('User profile doc snapshot listener error:', err);
    }
  );
}

