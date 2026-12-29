import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  reauthenticateWithPopup,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  deleteUser,
  User,
} from 'firebase/auth';
import { deleteField, doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './config';
import { UserProfile } from '../types';
import {
  getUserPrivateContactFromFirebase,
  handleFirestoreError,
  OperationType,
  saveUserPrivateContactInFirebase,
  stripPrivateContactFields,
} from './services';
import {
  ensureUserReferralCodeInFirebase,
  generateUniqueSixDigitReferralCode,
  normalizePhoneKey,
  processPhoneRegistrationReferralTransaction,
} from './referralRewardsService';

let activeRecaptchaVerifier: RecaptchaVerifier | null = null;
let phoneAuthRegistrationInProgress = false;

export function isPhoneAuthRegistrationInProgress(): boolean {
  return phoneAuthRegistrationInProgress;
}

// Standardized error message translator
export function getAuthErrorMessage(error: any): string {
  if (!error) return 'An unknown error occurred.';
  const code = error.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'यह ईमेल पहले से रजिस्टर्ड है। कृपया लॉग इन करें। (Email is already registered. Please log in.)';
    case 'auth/invalid-email':
      return 'कृपया एक वैध ईमेल पता दर्ज करें। (Please enter a valid email address.)';
    case 'auth/weak-password':
      return 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए। (Password must be at least 6 characters.)';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'ईमेल या पासवर्ड अमान्य है। (Incorrect email or password.)';
    case 'auth/operation-not-allowed':
      return 'Firebase Console में यह साइन-इन तरीका (Phone/Email) अभी चालू नहीं है। कृपया Firebase Console > Authentication > Sign-in Method में जाकर इसे चालू करें। (Sign-in provider is not enabled in Firebase Console yet.)';
    case 'auth/invalid-phone-number':
    case 'auth/missing-phone-number':
      return 'कृपया सही मोबाइल नंबर देश कोड के साथ दर्ज करें (जैसे +919876543210)। (Please enter a valid mobile number with country code.)';
    case 'auth/invalid-verification-code':
      return 'गलत OTP दर्ज किया गया है। कृपया SMS में आया सही 6 अंकों का OTP लिखें। (Invalid OTP code. Please check your SMS.)';
    case 'auth/code-expired':
      return 'OTP की समय सीमा समाप्त हो गई है। कृपया नया OTP मँगाएँ। (OTP has expired. Please request a new one.)';
    case 'auth/captcha-check-failed':
      return 'सुरक्षा जाँच (reCAPTCHA) पूरी नहीं हो सकी। कृपया दोबारा प्रयास करें। (Security verification failed. Please try again.)';
    case 'auth/quota-exceeded':
      return 'आज की SMS OTP सीमा पूरी हो गई है। कृपया थोड़ी देर बाद प्रयास करें। (SMS quota exceeded. Try again later.)';
    case 'auth/unauthorized-domain':
      return 'यह डोमेन Firebase Authorized Domains में जुड़ा नहीं है। कृपया Firebase Console > Authentication > Settings > Authorized domains में जोड़ें। (Domain not authorized in Firebase Console.)';
    case 'auth/billing-not-enabled':
      return 'Firebase Phone SMS भेजने के लिए Blaze Plan या Test Phone Numbers की आवश्यकता होती है। (Firebase Phone Auth requires billing or test phone numbers.)';
    case 'auth/too-many-requests':
      return 'बहुत सारे प्रयास हो गए हैं। कृपया थोड़ी देर बाद पुनः प्रयास करें। (Too many attempts. Try again later.)';
    case 'auth/popup-closed-by-user':
      return 'लॉग इन पॉपअप बंद कर दिया गया। (Sign-in popup was closed.)';
    default:
      return error.message || 'Authentication failed. Please check your credentials.';
  }
}

// Generate default avatar URL
export function generateDefaultAvatar(seed: string): string {
  return `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(seed)}`;
}

async function allocateUniqueUsername(baseRaw: string, uid: string): Promise<string> {
  const cleanBase =
    baseRaw
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 22) || `user_${uid.slice(0, 6).toLowerCase()}`;

  const firstCandidate = cleanBase.length >= 3 ? cleanBase : `${cleanBase}_inf`;
  const candidates = [
    firstCandidate,
    `${firstCandidate.slice(0, 20)}_${uid.slice(0, 4).toLowerCase()}`,
    `u_${uid.slice(0, 8).toLowerCase()}_${Math.floor(100 + Math.random() * 900)}`,
  ];

  for (const candidate of candidates) {
    try {
      const claimSnap = await getDoc(doc(db, 'usernames', candidate));
      if (!claimSnap.exists() || claimSnap.data()?.uid === uid) {
        return candidate;
      }
    } catch {
      return candidate;
    }
  }
  return `user_${Date.now().toString().slice(-6)}`;
}

async function persistPublicAndPrivateUser(
  uid: string,
  username: string,
  profile: UserProfile,
  now: number,
  options: { mirrorUsername?: boolean; includeCreatedAtOnMirror?: boolean } = {}
): Promise<void> {
  const publicProfile = stripPrivateContactFields(profile);
  const privateContact = {
    email: typeof profile.email === 'string' ? profile.email : undefined,
    phone: typeof profile.phone === 'string' ? profile.phone : undefined,
  };

  await setDoc(
    doc(db, 'users', uid),
    { ...publicProfile, createdAt: now, updatedAt: now },
    { merge: true }
  );
  await saveUserPrivateContactInFirebase(uid, privateContact);
  await setDoc(
    doc(db, 'usernames', username),
    { uid, username, updatedAt: now },
    { merge: true }
  );
  if (options.mirrorUsername && username !== uid) {
    const mirrorPayload = options.includeCreatedAtOnMirror
      ? { ...publicProfile, createdAt: now, updatedAt: now }
      : { ...publicProfile, updatedAt: now };
    await setDoc(doc(db, 'users', username), mirrorPayload, { merge: true });
  }
}

// Sign Up with Email and Password
export async function signUpWithEmail(
  email: string,
  pass: string,
  name: string,
  username: string
): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanUsernameBase =
    username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') ||
    `user_${Date.now().toString().slice(-4)}`;

  const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, pass);
  const user = userCredential.user;
  const cleanUsername = await allocateUniqueUsername(cleanUsernameBase, user.uid);
  const cleanName = name.trim() || cleanUsername;
  const defaultAvatar = generateDefaultAvatar(cleanUsername);
  const uniqueCode = await generateUniqueSixDigitReferralCode(user.uid, cleanUsername);

  try {
    await updateProfile(user, {
      displayName: cleanName,
      photoURL: defaultAvatar,
    });
  } catch (err) {
    console.warn('Could not update Auth profile displayName/photoURL:', err);
  }

  const newProfile: UserProfile = {
    uid: user.uid,
    email: cleanEmail,
    name: cleanName,
    username: cleanUsername,
    postsCount: 0,
    followers: 0,
    following: 0,
    isBlueTick: false,
    isPremium: false,
    referralCode: uniqueCode,
    successfulReferrals: 0,
    totalLifetimeReferrals: 0,
    dailyFollows: 0,
    avatarUrl: defaultAvatar,
    bio: '',
    isPrivate: false,
    followingList: [],
    totalLikes: 0,
    totalViews: 0,
    diamonds: 0,
  };

  const now = Date.now();
  try {
    await persistPublicAndPrivateUser(user.uid, cleanUsername, newProfile, now, {
      mirrorUsername: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  return newProfile;
}

// Log In with Email and Password
export async function logInWithEmail(email: string, pass: string): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, pass);
  const user = userCredential.user;

  let profile = await fetchUserProfile(user.uid);

  if (!profile) {
    const cleanUsername = await allocateUniqueUsername(
      user.displayName || cleanEmail.split('@')[0],
      user.uid
    );
    const uniqueCode = await generateUniqueSixDigitReferralCode(user.uid, cleanUsername);

    profile = {
      uid: user.uid,
      email: cleanEmail,
      name: user.displayName || cleanUsername,
      username: cleanUsername,
      postsCount: 0,
      followers: 0,
      following: 0,
      isBlueTick: false,
      isPremium: false,
      referralCode: uniqueCode,
      successfulReferrals: 0,
      totalLifetimeReferrals: 0,
      dailyFollows: 0,
      avatarUrl: user.photoURL || generateDefaultAvatar(user.uid),
      bio: '',
      isPrivate: false,
      followingList: [],
      totalLikes: 0,
      totalViews: 0,
      diamonds: 0,
    };
    const now = Date.now();
    try {
      await persistPublicAndPrivateUser(user.uid, cleanUsername, profile, now);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  } else {
    profile = await ensureUserReferralCodeInFirebase(profile);
  }

  return profile;
}

// Log In with Google (Popup) — unchanged, no referral field
export async function logInWithGoogle(): Promise<UserProfile> {
  const provider = new GoogleAuthProvider();
  const userCredential = await signInWithPopup(auth, provider);
  const user = userCredential.user;

  let profile = await fetchUserProfile(user.uid);

  if (!profile) {
    const rawUsername = await allocateUniqueUsername(
      user.email?.split('@')[0] || `user_${user.uid.slice(0, 6)}`,
      user.uid
    );
    const uniqueCode = await generateUniqueSixDigitReferralCode(user.uid, rawUsername);
    const now = Date.now();

    profile = {
      uid: user.uid,
      email: user.email || '',
      name: user.displayName || rawUsername,
      username: rawUsername,
      postsCount: 0,
      followers: 0,
      following: 0,
      isBlueTick: false,
      isPremium: false,
      referralCode: uniqueCode,
      successfulReferrals: 0,
      totalLifetimeReferrals: 0,
      dailyFollows: 0,
      avatarUrl: user.photoURL || generateDefaultAvatar(rawUsername),
      bio: '',
      isPrivate: false,
      followingList: [],
      totalLikes: 0,
      totalViews: 0,
      diamonds: 0,
    };

    try {
      await persistPublicAndPrivateUser(user.uid, rawUsername, profile, now);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  } else {
    profile = await ensureUserReferralCodeInFirebase(profile);
  }

  return profile;
}

// Clear cached reCAPTCHA instance cleanly
export function clearPhoneRecaptcha(): void {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore cleanup error
    }
    activeRecaptchaVerifier = null;
  }
}

// Real Firebase Phone Auth Step 1: Send OTP
export async function sendPhoneVerificationOtp(
  phoneE164: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  clearPhoneRecaptcha();
  const container = typeof document !== 'undefined' ? document.getElementById(recaptchaContainerId) : null;
  if (container) {
    container.innerHTML = '';
  }

  activeRecaptchaVerifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
    size: 'invisible',
  });

  try {
    const confirmationResult = await signInWithPhoneNumber(
      auth,
      phoneE164,
      activeRecaptchaVerifier
    );
    return confirmationResult;
  } catch (err) {
    clearPhoneRecaptcha();
    throw err;
  }
}

// Real Firebase Phone Auth Step 2: Verify OTP & Enforce 1 Account Per Verified Mobile + Referral Transaction
export async function completePhoneOtpSignIn(
  confirmationResult: ConfirmationResult,
  otpCode: string,
  referralCodeInput?: string
): Promise<{
  profile: UserProfile;
  isNewUser: boolean;
  referralApplied: boolean;
  referralErrorReason?: string;
}> {
  const cleanOtp = otpCode.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new Error('कृपया 6 अंकों का सही OTP दर्ज करें। (Please enter a valid 6-digit OTP.)');
  }

  phoneAuthRegistrationInProgress = true;
  try {
    const credential = await confirmationResult.confirm(cleanOtp);
    const user = credential.user;
    const verifiedPhoneE164 = user.phoneNumber || '';
    const phoneKey = normalizePhoneKey(verifiedPhoneE164);

    if (!phoneKey) {
      throw new Error('सत्यापित मोबाइल नंबर प्राप्त नहीं हुआ। (Could not verify phone number.)');
    }

    // Check 1-account-per-mobile lock
    const phoneLockRef = doc(db, 'phoneNumbers', phoneKey);
    const phoneLockSnap = await getDoc(phoneLockRef);
    if (phoneLockSnap.exists()) {
      const lockOwnerUid = phoneLockSnap.data()?.uid as string | undefined;
      if (lockOwnerUid && lockOwnerUid !== user.uid) {
        const currentDocSnap = await getDoc(doc(db, 'users', user.uid));
        if (!currentDocSnap.exists()) {
          await signOut(auth).catch(() => {});
        }
        throw new Error(
          'इस मोबाइल नंबर पर पहले से एक खाता बना हुआ है। एक मोबाइल नंबर से केवल एक ही खाता बन सकता है। (Only one account is allowed per verified mobile number.)'
        );
      }
    }

    let existingProfile = await fetchUserProfile(user.uid);
    if (existingProfile) {
      existingProfile = await ensureUserReferralCodeInFirebase(existingProfile);
      // Ensure phoneNumbers lock doc is populated for this verified user
      if (!phoneLockSnap.exists()) {
        await setDoc(phoneLockRef, {
          phoneKey,
          phoneE164: verifiedPhoneE164,
          uid: user.uid,
          createdAt: Date.now(),
        }).catch(() => {});
      }
      return {
        profile: existingProfile,
        isNewUser: false,
        referralApplied: false,
      };
    }

    // Brand-new Mobile Account Registration
    const phoneSuffix = phoneKey.slice(-4) || Math.floor(1000 + Math.random() * 9000).toString();
    const uniqueUsername = await allocateUniqueUsername(`user_${phoneSuffix}`, user.uid);
    const uniqueSixDigitCode = await generateUniqueSixDigitReferralCode(user.uid, uniqueUsername);
    const now = Date.now();

    const newProfile: UserProfile = {
      uid: user.uid,
      phone: verifiedPhoneE164,
      email: '',
      name: uniqueUsername,
      username: uniqueUsername,
      postsCount: 0,
      followers: 0,
      following: 0,
      isBlueTick: false,
      isPremium: false,
      goldenThemeEnabled: false,
      referralCode: uniqueSixDigitCode,
      successfulReferrals: 0,
      totalLifetimeReferrals: 0,
      dailyFollows: 0,
      avatarUrl: generateDefaultAvatar(uniqueUsername),
      bio: '',
      isPrivate: false,
      followingList: [],
      totalLikes: 0,
      totalViews: 0,
      diamonds: 0,
      isGuest: false,
    };

    try {
      await persistPublicAndPrivateUser(user.uid, uniqueUsername, newProfile, now, {
        mirrorUsername: true,
        includeCreatedAtOnMirror: true,
      });
      await setDoc(phoneLockRef, {
        phoneKey,
        phoneE164: verifiedPhoneE164,
        uid: user.uid,
        createdAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }

    let referralApplied = false;
    let referralErrorReason: string | undefined;

    if (referralCodeInput && referralCodeInput.trim()) {
      const txResult = await processPhoneRegistrationReferralTransaction({
        newUid: user.uid,
        newUsername: uniqueUsername,
        newPhoneE164: verifiedPhoneE164,
        newReferralCode: uniqueSixDigitCode,
        rawReferralInput: referralCodeInput.trim(),
      });
      referralApplied = txResult.applied;
      referralErrorReason = txResult.errorReason;
      if (txResult.applied) {
        newProfile.referredBy = txResult.referrerUsername || txResult.referrerUid;
        newProfile.referredByCode = txResult.resolvedCode;
      }
    }

    return {
      profile: newProfile,
      isNewUser: true,
      referralApplied,
      referralErrorReason,
    };
  } finally {
    phoneAuthRegistrationInProgress = false;
  }
}

// Log Out
export async function logOutUser(): Promise<void> {
  await signOut(auth);
}

// Reset Password
export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

// Fetch User Profile from Firestore by UID or username
export async function fetchUserProfile(uidOrUsername: string): Promise<UserProfile | null> {
  try {
    const docRef = doc(db, 'users', uidOrUsername);
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      return null;
    }

    const rawData = snap.data() as UserProfile & { email?: string; phone?: string };
    const publicProfile = stripPrivateContactFields(rawData);
    const currentUid = auth.currentUser?.uid || '';
    const isOwner = Boolean(
      currentUid && (rawData.uid === currentUid || uidOrUsername === currentUid)
    );

    if (!isOwner) {
      return publicProfile;
    }

    const privateContact = await getUserPrivateContactFromFirebase(currentUid);
    const legacyEmail = typeof rawData.email === 'string' ? rawData.email : undefined;
    const legacyPhone = typeof rawData.phone === 'string' ? rawData.phone : undefined;
    const resolvedEmail = privateContact?.email ?? legacyEmail ?? auth.currentUser?.email ?? '';
    const resolvedPhone = privateContact?.phone ?? legacyPhone ?? auth.currentUser?.phoneNumber ?? undefined;

    // One-time silent migration: move legacy public email/phone into private subcollection and scrub public docs
    if ('email' in rawData || 'phone' in rawData) {
      void (async () => {
        try {
          await saveUserPrivateContactInFirebase(currentUid, {
            email: resolvedEmail,
            phone: resolvedPhone,
          });
          await setDoc(
            doc(db, 'users', currentUid),
            { email: deleteField(), phone: deleteField(), updatedAt: Date.now() },
            { merge: true }
          );
          if (rawData.username && rawData.username !== currentUid) {
            await setDoc(
              doc(db, 'users', rawData.username),
              { email: deleteField(), phone: deleteField(), updatedAt: Date.now() },
              { merge: true }
            ).catch(() => {});
          }
        } catch {
          // best-effort legacy field cleanup
        }
      })();
    }

    return {
      ...publicProfile,
      email: resolvedEmail,
      ...(resolvedPhone !== undefined ? { phone: resolvedPhone } : {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uidOrUsername}`);
    return null;
  }
}

// Auth State Observer
export function subscribeToAuthState(
  onUserChanged: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, onUserChanged);
}

// Guest Mode Profile Generator
export function createGuestProfile(): UserProfile {
  return {
    uid: 'guest_user',
    email: '',
    name: '',
    username: 'guest',
    postsCount: 0,
    followers: 0,
    following: 0,
    isBlueTick: false,
    isPremium: false,
    referralCode: '',
    successfulReferrals: 0,
    totalLifetimeReferrals: 0,
    dailyFollows: 0,
    avatarUrl: '',
    bio: '',
    isPrivate: false,
    followingList: [],
    totalLikes: 0,
    totalViews: 0,
    diamonds: 0,
    isGuest: true,
  };
}

let googleReauthInProgress = false;

export function isGoogleReauthInProgress(): boolean {
  return googleReauthInProgress;
}

export async function reauthenticateWithGoogleForAccountAction(
  currentProfile?: UserProfile
): Promise<{ verified: boolean; error?: string }> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  googleReauthInProgress = true;
  try {
    const existingAuthUser = auth.currentUser;
    const isGoogleAuthLinked = Boolean(
      existingAuthUser?.providerData?.some((p) => p.providerId === 'google.com')
    );

    const credential =
      existingAuthUser && isGoogleAuthLinked
        ? await reauthenticateWithPopup(existingAuthUser, provider)
        : await signInWithPopup(auth, provider);

    const verifiedEmail = credential.user.email?.trim().toLowerCase() || '';
    const profileEmail = currentProfile?.email?.trim().toLowerCase() || '';

    if (
      profileEmail &&
      !profileEmail.endsWith('@infinity.app') &&
      verifiedEmail &&
      profileEmail !== verifiedEmail
    ) {
      return {
        verified: false,
        error: 'कृपया उसी Google खाते से लॉगिन करें जिससे यह खाता जुड़ा है।',
      };
    }

    // If a phone/local session verified via Google popup, don't leave a mismatched Auth session active
    if (
      currentProfile?.uid &&
      (currentProfile.uid.startsWith('phone_') || currentProfile.uid.startsWith('google_')) &&
      credential.user.uid !== currentProfile.uid
    ) {
      try {
        await signOut(auth);
      } catch {
        // ignore transient cleanup failure
      }
    }

    return { verified: true };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        verified: false,
        error: 'Google लॉगिन रद्द कर दिया गया। खाता मिटाने के लिए दोबारा Google लॉगिन ज़रूरी है।',
      };
    }
    if (code === 'auth/user-mismatch') {
      return {
        verified: false,
        error: 'कृपया उसी Google खाते से लॉगिन करें जिससे यह खाता जुड़ा है।',
      };
    }
    if (code === 'auth/popup-blocked') {
      return {
        verified: false,
        error: 'पॉपअप ब्लॉक हो गया है। कृपया ब्राउज़र में पॉपअप की अनुमति देकर दोबारा प्रयास करें।',
      };
    }
    return {
      verified: false,
      error: 'Google सत्यापन पूरा नहीं हो सका। कृपया दोबारा प्रयास करें।',
    };
  } finally {
    googleReauthInProgress = false;
  }
}

export async function deleteFirebaseAuthUserIfSignedIn(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteUser(user);
  } catch (err) {
    console.warn('Could not delete Firebase Auth user directly, signing out instead:', err);
    try {
      await signOut(auth);
    } catch {
      // ignore signOut fallback failure
    }
  }
}
