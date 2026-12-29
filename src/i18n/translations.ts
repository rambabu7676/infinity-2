import { AppLanguage } from '../types';

export const DEFAULT_LANGUAGE: AppLanguage = 'hi';
export const LANGUAGE_STORAGE_KEY = 'infinity_app_language';

export const SUPPORTED_LANGUAGES: ReadonlyArray<{
  code: AppLanguage;
  label: string;
}> = [
  { code: 'hi', label: 'हिंदी' },
  { code: 'en', label: 'English' },
];

export interface TranslationBundle {
  languageName: string;
  common: {
    login: string;
    loginRequiredTitle: string;
    cancel: string;
    close: string;
    save: string;
    saving: string;
    understood: string;
    done: string;
    copied: string;
    copyLink: string;
    ok: string;
    error: string;
    success: string;
    pleaseLogin: string;
    choose: string;
    reel: string;
    post: string;
  };
  nav: {
    home: string;
    profile: string;
    createAria: string;
    addStory: string;
    uploadVideo: string;
    uploadShort: string;
    spinWinTitle: string;
    testDiamondsLabel: string;
    mobile: string;
    full: string;
    switchToFull: string;
    switchToMobile: string;
    tagline: string;
  };
  auth: {
    title: string;
    subtitle: string;
    phoneTab: string;
    googleTab: string;
    guestTab: string;
    referralLabel: string;
    referralPlaceholder: string;
    simPickerTitle: string;
    simChoose: string;
    mobileLabel: string;
    chooseFromSim: string;
    smsOtpLabel: string;
    autoDetectingOtp: string;
    resend: string;
    otpPlaceholder: string;
    pleaseWait: string;
    verifyAndLogin: string;
    sendOtp: string;
    detectedGoogleTitle: string;
    loginArrow: string;
    continueWithGoogle: string;
    privacyLink: string;
    invalidPhoneError: string;
    otpSentMsg: (last10: string) => string;
    otpAutoDetectedMsg: string;
    enterOtpError: string;
    otpFailedError: string;
    loginSuccessUser: (username: string) => string;
    googleSuccessMsg: (name: string) => string;
    oneTapGoogleSuccessMsg: (name: string) => string;
    friendUsernameLabel: string;
    friendUsernamePlaceholder: string;
    selfReferralError: string;
    referralCodeOptionalLabel: string;
    referralCodePlaceholder: string;
    referralChecking: string;
    referralValidMsg: (referrerUsername?: string) => string;
    referralInvalidMsg: (reason?: string) => string;
    clearReferralBtn: string;
    phoneVerificationNote: string;
    changeNumberBtn: string;
    resendOtpIn: (sec: number) => string;
    enter6DigitOtpMsg: string;
  };
  home: {
    accountDeletesIn: (days: number, hours: number, minutes: number) => string;
    stoppingDeletion: string;
    stopDeletion: string;
    messagesTitle: string;
    notificationsTitle: string;
    searchTitle: string;
    checkInternet: string;
    yourStory: string;
    addStoryTitle: string;
    forYou: string;
    following: string;
    trending: string;
    trendingTitle: string;
    optionsAria: string;
    noFollowedPostsTitle: string;
    noFollowedPostsDesc: string;
    discoverCreatorsBtn: string;
    noVideosTitle: string;
    noVideosDesc: string;
    createReelBtn: string;
    explorePlaceholder: string;
    searchPlaceholder: string;
    searchingFirebase: string;
    latestReels: string;
    resultsFor: (term: string) => string;
    clearSearch: string;
    searchNoResultsTitle: string;
    searchNoResultsDesc: (term: string) => string;
    noMessages: string;
  };
  profile: {
    diamondsTitle: string;
    testDiamondsBadgeLabel: string;
    premium: string;
    premiumTitle: string;
    verifiedTitle: string;
    settingsAria: string;
    changePhotoTitle: string;
    loginSignupLink: string;
    guestBannerTitle: string;
    guestBannerDesc: string;
    loginBtn: string;
    posts: string;
    followers: string;
    followersTitle: string;
    following: string;
    followingTitle: string;
    allLikes: string;
    allLikesTitle: string;
    editProfile: string;
    shareProfile: string;
    inviteFriends: string;
    postsTab: string;
    savedTab: string;
    highlightLabel: string;
    addBio: string;
    newHighlight: string;
    highlights: {
      highlight: string;
      travel: string;
      food: string;
      fitness: string;
      nature: string;
      friends: string;
    };
    noPostsInTab: string;
    highlightModal: {
      createTitle: string;
      nameLabel: string;
      namePlaceholder: string;
      selectStoriesLabel: string;
      selectedCount: (count: number) => string;
      loadingStories: string;
      noStoriesTitle: string;
      noStoriesDesc: string;
      addStoryBtn: string;
      createBtn: string;
      savingBtn: string;
      selectAtLeastOneError: string;
      emptyHighlightNotice: string;
      selectStoriesOrGalleryLabel: string;
      addFromGalleryBtn: string;
      galleryChecking: string;
      videoTooLongError: string;
      videoTooLargeError: string;
      invalidMediaError: string;
      uploadingGalleryMedia: string;
      galleryBadge: string;
    };
    editModal: {
      title: string;
      changePhoto: string;
      uploadingPhoto: string;
      nameLabel: string;
      namePlaceholder: string;
      usernameLabel: string;
      usernameHint: string;
      bioLabel: string;
      bioPlaceholder: string;
      saveBtn: string;
      savingBtn: string;
      cancelBtn: string;
      enterNameError: string;
      usernameMin3Error: string;
      usernamePatternError: string;
      usernameMax30Error: string;
      saveError: string;
      profileColorLabel: string;
      greenColor: string;
      pinkColor: string;
    };
    shareModal: {
      title: string;
      creatorFollowers: (count: string) => string;
      inviteCode: (code: string) => string;
      referralCodeBoxLabel: string;
      copyCode: string;
      codeCopiedToast: string;
      shareHeading: string;
      copyLink: string;
      copied: string;
      moreApps: string;
      close: string;
      linkReadyToast: (platform: string) => string;
      linkCopiedToast: string;
      profileSharedToast: string;
      sharePromoMsg: (username: string, refCode?: string) => string;
      referralShareMsg: string;
      shareTitle: (username: string) => string;
    };
    allLikesModal: {
      title: string;
      totalLikesPill: string;
      totalSummaryLarge: (totalFormatted: string, count: number) => string;
      totalSummarySmall: (count: number) => string;
      emptyState: string;
    };
    diamondsSheet: {
      title: string;
      currentDiamonds: string;
      comingSoonNote: string;
      luckySpinTitle: string;
      luckySpinSub: string;
      spinNow: string;
      earnReferralTitle: string;
      perFriendBadge: string;
      earnReferralDesc: string;
      copyLinkBtn: string;
      copiedBtn: string;
      closeBtn: string;
    };
    milestoneModal: {
      title: string;
      blueTickTitle: string;
      completedOf: (current: number, total: number) => string;
      blueTickRule: string;
      validity31Days: string;
      blueTickDesc: string;
      vipTitle: string;
      vipRule: string;
      vipDesc: string;
      openRewardsBtn: string;
      closeBtn: string;
    };
    vipStatusModal: {
      title: string;
      heading: string;
      bullet1: string;
      bullet2: string;
      bullet3: string;
      doneBtn: string;
    };
  };
  settings: {
    title: string;
    languageSectionTitle: string;
    languageSubtitle: string;
    infinityUser: string;
    switchAuth: string;
    logIn: string;
    badgesRewards: string;
    badgesRewardsSub: string;
    accountPrivacy: string;
    privacyPolicy: string;
    dailyLimits: string;
    dailyLimitsSub: string;
    diamondsRules: string;
    creatorMonetization: string;
    creatorMonetizationSub: string;
    royalGoldenLook: string;
    vipBadge: string;
    goldenActiveSub: string;
    goldenLockedSub: string;
    supportFeedback: string;
    newBadge: string;
    supportFeedbackSub: string;
    cloudinaryCloud: string;
    cloudinarySub: string;
    blockedUsers: string;
    aboutApp: string;
    logOut: string;
    stopDeletion: string;
    closeOrDeleteAccount: string;
    scheduledBadge: string;
    cancel: string;
    subModalTitles: {
      privacyPolicy: string;
      dailyLimits: string;
      diamondsRules: string;
      cloudinarySettings: string;
      creatorMonetization: string;
      supportFeedback: string;
      badgesRewards: string;
      aboutApp: string;
    };
    badgesRewardsModal: {
      launchOfferBadge: string;
      offerEnded: string;
      offerPaused: string;
      countdownDays: string;
      countdownHrs: string;
      countdownMin: string;
      countdownSec: string;
      participantsLabel: string;
      limitReachedWarning: string;
      yourReferralCodeLabel: string;
      currentReferralsLabel: string;
      lifetimeReferralsLabel: string;
      copyCode: string;
      shareInvite: string;
      blueBadgeTitle: string;
      blueBadgeRequirement: (req: number, days: number) => string;
      blueBadgeResetNote: string;
      premiumBadgeTitle: string;
      premiumBadgeRequirement: (req: number, days: number) => string;
      premiumIncludesBlue: string;
      premiumDirectOrPostBlueNote: (req: number) => string;
      claimBlueBtn: string;
      claimPremiumBtn: string;
      claimingBtn: string;
      activeStatus: string;
      includedViaPremiumStatus: string;
      activatedOnLabel: string;
      remainingDaysLabel: (days: number) => string;
      claimSuccessBlue: string;
      claimSuccessPremium: string;
      needMoreReferrals: (remaining: number) => string;
      loginToClaim: string;
      adminTitle: string;
      adminBlueReqLabel: string;
      adminPremiumReqLabel: string;
      adminDurationDaysLabel: string;
      adminMaxParticipantsLabel: string;
      adminOfferNameLabel: string;
      adminOfferStartLabel: string;
      adminOfferEndLabel: string;
      adminOfferActiveLabel: string;
      adminSaveBtn: string;
      adminSavingBtn: string;
      adminSavedMsg: string;
    };
    privacyModal: {
      heading: string;
      effective: string;
      s1Title: string;
      s1Body: string;
      s2Title: string;
      s2Body: string;
      s3Title: string;
      s3Body: string;
      s4Title: string;
      s4Body: string;
      s5Title: string;
      s5BodyBefore: string;
      s5BodyAfter: string;
    };
    limitsModal: {
      intro: string;
      followsToday: string;
      unfollowsToday: string;
      resetNote: string;
    };
    diamondsModal: {
      title: string;
      comingSoonNote: string;
    };
    cloudinaryModal: {
      featuresLabel: string;
      featuresPill: string;
      desc: string;
      connectionLabel: string;
      cloudNameLabel: string;
      cloudNameFallback: string;
      presetLabel: string;
      presetFallback: string;
      howToTitle: string;
      steps: [string, string, string, string, string];
      testingBtn: string;
      testBtn: string;
      verifiedMsg: string;
      uploadFailed: string;
    };
    monetizationModal: {
      comingSoonMessage: string;
    };
    aboutAppModal: {
      uploadRules: string;
    };
    feedbackModal: {
      thankYouTitle: string;
      thankYouDesc: string;
      wordLimitAlert: string;
      selectCategory: string;
      bugReport: string;
      featureIdea: string;
      feedback: string;
      yourMessage: string;
      wordsSuffix: string;
      messagePlaceholder: string;
      contactLabel: string;
      contactPlaceholder: string;
      sendingBtn: string;
      sendBtn: string;
    };
    blockedModal: {
      title: string;
      emptyState: string;
      unblockBtn: string;
      closeBtn: string;
    };
    accountClosureModal: {
      stepChoiceTitle: string;
      stepDeactivateTitle: string;
      stepDeleteDurationTitle: string;
      stepDeleteConfirmTitle: string;
      pendingDeletionNotice: string;
      stopDeletionBtn: string;
      deactivateBtn: string;
      deactivateCardDesc: string;
      deletePermanentBtn: string;
      deleteCardDesc: string;
      closeBtn: string;
      deactivateFullNotice: string;
      deactivatingBtn: string;
      deactivateFailedError: string;
      goBackBtn: string;
      chooseDaysPrompt: string;
      deleteIn7Days: string;
      deleteIn30Days: string;
      deleteTargetConfirmText: (formattedDate: string) => string;
      googleReauthNote: string;
      googleAuthError: string;
      scheduleFailedError: string;
      verifyingGoogleBtn: string;
      confirmScheduleBtn: string;
      cancelBtn: string;
    };
  };
  reelViewer: {
    backTitle: string;
    headerTitle: string;
    muteSound: string;
    unmuteSound: string;
    spinTitle: string;
    autoHiddenLabel: string;
    autoHiddenDesc: string;
    loginBtn: string;
    likeAction: string;
    followAction: string;
    guestActionAlert: (action: string) => string;
    guestSaveAlert: string;
    guestCommentAlert: string;
    guestMoreActionAlert: string;
    likeBtnTitle: string;
    commentBtnTitle: string;
    shareBtnTitle: string;
    saveBtnTitle: string;
    moreBtnTitle: string;
    originalAudio: string;
    followBtn: string;
    followingBtn: string;
    commentsHeader: (count: number) => string;
    safeModeration: string;
    noCommentsYet: string;
    guestCommentPrompt: string;
    blockedCommentNotice: string;
    quickLabel: string;
    listeningSpeakNow: string;
    doneBtn: string;
    commentPlaceholder: string;
    postBtn: string;
    abuseFilteredNotice: string;
    micPermissionNotice: string;
    voiceFallbackNotice: string;
    voiceAddedNotice: string;
    replyBtn: string;
    replyingToBanner: (username: string) => string;
    replyPlaceholder: (username: string) => string;
    viewRepliesBtn: (count: number) => string;
    hideRepliesBtn: string;
    deleteCommentBtn: string;
    reportCommentBtn: string;
    commentDeletedNotice: string;
    commentReportedNotice: string;
    commentReportDuplicateNotice: string;
    loadingComments: string;
    guestCommentLikeAlert: string;
    guestCommentReplyAlert: string;
    guestCommentDeleteAlert: string;
    moreMenu: {
      editCaption: string;
      deleteReel: string;
      dislikeReel: string;
      undislikeReel: string;
      dislikedBadge: string;
      blockCreator: string;
      reportReel: string;
      reportsBadge: (count: number) => string;
      copyLink: string;
      shareTo: string;
      cancel: string;
    };
    editCaptionModal: {
      title: string;
      placeholder: string;
      emptyError: string;
      saveFailedError: string;
      savingBtn: string;
      saveBtn: string;
      cancelBtn: string;
    };
    deleteReelModal: {
      title: string;
      confirmText: string;
      deleteFailedError: string;
      deletingBtn: string;
      confirmBtn: string;
      cancelBtn: string;
    };
    blockModal: {
      title: string;
      confirmText: (username: string) => string;
      blockingBtn: string;
      confirmBtn: string;
      cancelBtn: string;
    };
    reportModal: {
      title: string;
      submittedTitle: string;
      submittedDesc: string;
      okClose: string;
      selectReasonLabel: (username: string) => string;
      reasons: string[];
      protectionNoteTitle: string;
      protectionNoteBody: string;
      cancelBtn: string;
      submitBtn: string;
    };
  };
  spinModal: {
    title: string;
    subtitle: string;
    balanceLabel: string;
    spinningBtn: string;
    actionBtn: string;
    wonTitle: string;
    wonMessage: (amount: number) => string;
    explanationNote: string;
    collectBtn: (amount: number) => string;
  };
  toasts: {
    spinWinTitle: string;
    spinWinDesc: (win: number) => string;
    referralTitle: string;
    referralDesc: (count: number, milestoneNote: string) => string;
    blueTickUnlockedNote: string;
    goldenThemeUnlockedNote: string;
    logoutTitle: string;
    logoutDesc: string;
    likeLoginTitle: string;
    likeLoginDesc: string;
    saveLoginTitle: string;
    saveLoginDesc: string;
    savedTitle: string;
    unsavedTitle: string;
    savedDesc: string;
    unsavedDesc: string;
    followLoginTitle: string;
    followLoginDesc: string;
    followTitle: string;
    unfollowTitle: string;
    followDesc: (username: string) => string;
    unfollowDesc: (username: string) => string;
    commentLoginTitle: string;
    commentLoginDesc: string;
    commentBlockedTitle: string;
    commentBlockedDesc: string;
    commentPostedTitle: string;
    commentPostedDesc: (username: string) => string;
    reportSafetyTitle: string;
    reportSafetyDesc: string;
    reportSavedTitle: string;
    reportSavedDesc: string;
    guestActiveTitle: string;
    guestActiveDesc: string;
    publishedTitle: string;
    publishedDesc: (format: string) => string;
    storyLoginDesc: string;
    captionOnlyOwnError: string;
    captionEmptyError: string;
    captionSavedTitle: string;
    captionSavedDesc: string;
    captionSaveError: string;
    reelDeletedTitle: string;
    reelDeletedDesc: string;
    reelDeleteError: string;
    deactivatedTitle: string;
    deactivatedDesc: string;
    deletionScheduledTitle: string;
    deletionScheduledDesc: (days: number) => string;
    accountSafeTitle: string;
    accountSafeDesc: string;
    blockedTitle: string;
    blockedDesc: (username: string) => string;
    blockErrorDesc: string;
    unblockedTitle: string;
    unblockedDesc: (username: string) => string;
    unblockErrorDesc: string;
    welcomeTitle: string;
    welcomeDesc: (name: string) => string;
    profileEditLoginDesc: string;
    profileUpdatedTitle: string;
    profileUpdatedDesc: string;
    profileSaveError: string;
  };
}

export const translations: Record<AppLanguage, TranslationBundle> = {
  hi: {
    languageName: 'हिंदी',
    common: {
      login: 'लॉगिन',
      loginRequiredTitle: 'लॉगिन करें',
      cancel: 'रद्द करें',
      close: 'बंद करें',
      save: 'सेव',
      saving: 'सेव हो रहा है...',
      understood: 'समझ आ गया',
      done: 'हो गया',
      copied: 'कॉपी हो गया!',
      copyLink: 'लिंक कॉपी करें',
      ok: 'ठीक है',
      error: 'गड़बड़ हो गई',
      success: 'हो गया!',
      pleaseLogin: 'लॉगिन करें',
      choose: 'चुनें',
      reel: 'रील',
      post: 'पोस्ट',
    },
    nav: {
      home: 'होम',
      profile: 'प्रोफ़ाइल',
      createAria: 'रील या पोस्ट बनाएँ',
      addStory: 'स्टोरी लगाएँ',
      uploadVideo: 'वीडियो डालें',
      uploadShort: 'अपलोड',
      spinWinTitle: 'टेस्ट डायमंड',
      testDiamondsLabel: 'टेस्ट डायमंड',
      mobile: 'मोबाइल',
      full: 'बड़ी स्क्रीन',
      switchToFull: 'बड़ी स्क्रीन पर देखें',
      switchToMobile: 'मोबाइल साइज में देखें',
      tagline: 'आपकी दुनिया, चलते-फिरते',
    },
    auth: {
      title: 'INFINITY लॉगिन',
      subtitle: 'मोबाइल नंबर, गूगल या गेस्ट चुनें',
      phoneTab: 'मोबाइल नंबर',
      googleTab: 'गूगल',
      guestTab: 'गेस्ट',
      referralLabel: 'रेफ़रल कोड (ज़रूरी नहीं)',
      referralPlaceholder: 'रेफ़रल कोड लिखें (अगर हो तो)',
      simPickerTitle: 'सिम कार्ड नंबर चुनें',
      simChoose: 'चुनें',
      mobileLabel: 'मोबाइल नंबर',
      chooseFromSim: 'सिम से चुनें',
      smsOtpLabel: 'SMS ओटीपी',
      autoDetectingOtp: '● अपने-आप पढ़ा जा रहा है...',
      resend: 'फिर भेजें',
      otpPlaceholder: '6 अंकों का OTP लिखें',
      pleaseWait: 'थोड़ा रुकें...',
      verifyAndLogin: 'जाँचें और लॉगिन करें',
      sendOtp: 'ओटीपी भेजें →',
      detectedGoogleTitle: 'फ़ोन में मौजूद Google अकाउंट:',
      loginArrow: 'लॉगिन →',
      continueWithGoogle: 'Google से आगे बढ़ें',
      privacyLink: 'प्राइवेसी नियम और सेवा की शर्तें',
      invalidPhoneError: 'कृपया 10 अंकों का सही मोबाइल नंबर लिखें।',
      otpSentMsg: (last10) => `ओटीपी भेजा गया (+91 ${last10})। अपने-आप पढ़ा जा रहा है...`,
      otpAutoDetectedMsg: '✅ SMS ओटीपी अपने-आप भर गया (OTP: 749216)!',
      enterOtpError: 'कृपया ओटीपी लिखें।',
      otpFailedError: 'ओटीपी की जाँच नहीं हो पाई। कृपया फिर कोशिश करें।',
      loginSuccessUser: (username) => `लॉगिन हो गया! स्वागत है @${username}!`,
      googleSuccessMsg: (name) => `Google से लॉगिन हो गया! स्वागत है ${name}!`,
      oneTapGoogleSuccessMsg: (name) => `Google से लॉगिन हो गया! स्वागत है ${name}!`,
      friendUsernameLabel: 'दोस्त का रेफ़रल कोड (ज़रूरी नहीं)',
      friendUsernamePlaceholder: '6 अंकों का रेफ़रल कोड लिखें',
      selfReferralError: 'आप अपना ही रेफ़रल कोड नहीं डाल सकते',
      referralCodeOptionalLabel: 'रेफ़रल कोड (ज़रूरी नहीं)',
      referralCodePlaceholder: '6 अंकों का कोड लिखें (जैसे 482910)',
      referralChecking: 'रेफ़रल कोड की जाँच हो रही है...',
      referralValidMsg: (referrerUsername) =>
        referrerUsername
          ? `✅ मान्य रेफ़रल कोड! (@${referrerUsername} द्वारा आमंत्रित)`
          : '✅ मान्य रेफ़रल कोड!',
      referralInvalidMsg: (reason) => {
        if (reason === 'self_referral') return '❌ आप अपना ही रेफ़रल कोड या नंबर उपयोग नहीं कर सकते।';
        if (reason === 'offer_inactive') return '❌ लॉन्च ऑफ़र अभी सक्रिय नहीं है।';
        if (reason === 'limit_reached') return '❌ 11,000 यूज़र्स की ऑफ़र सीमा पूरी हो चुकी है।';
        return '❌ अमान्य रेफ़रल कोड। सही 6 अंकों का कोड लिखें या खाली छोड़ दें।';
      },
      clearReferralBtn: 'हटाएँ',
      phoneVerificationNote: 'Firebase OTP द्वारा सत्यापन। एक सत्यापित नंबर पर केवल 1 खाता बन सकता है।',
      changeNumberBtn: 'नंबर बदलें',
      resendOtpIn: (sec) => `${sec} सेकंड में फिर भेजें`,
      enter6DigitOtpMsg: 'कृपया आपके मोबाइल पर आया 6 अंकों का SMS OTP दर्ज करें।',
    },
    home: {
      accountDeletesIn: (days, hours, minutes) =>
        `आपका खाता ${days} दिन ${hours} घंटे ${minutes} मिनट में मिट जाएगा`,
      stoppingDeletion: 'रोका जा रहा है...',
      stopDeletion: 'मिटाना रोकें',
      messagesTitle: 'मैसेज',
      notificationsTitle: 'नोटिफ़िकेशन',
      searchTitle: 'खोजें',
      checkInternet: 'इंटरनेट जाँचें',
      yourStory: 'आपकी स्टोरी',
      addStoryTitle: 'स्टोरी लगाएँ',
      forYou: 'आपके लिए',
      following: 'फ़ॉलोइंग',
      trending: 'ट्रेंडिंग',
      trendingTitle: 'ट्रेंडिंग वीडियो',
      optionsAria: 'विकल्प',
      noFollowedPostsTitle: 'जिन्हें आप फ़ॉलो करते हैं उनकी कोई पोस्ट नहीं है',
      noFollowedPostsDesc: 'उनकी नई रीलें देखने के लिए "आपके लिए" से क्रिएटर्स को फ़ॉलो करें।',
      discoverCreatorsBtn: '"आपके लिए" में क्रिएटर देखें',
      noVideosTitle: 'अभी कोई रील नहीं है। पहली रील आप डालें!',
      noVideosDesc: 'कैमरा खोलकर अपनी पहली रील बनाएँ और सबके साथ शेयर करें।',
      createReelBtn: 'रील बनाएँ',
      explorePlaceholder: 'अकाउंट, ऑडियो या रील खोजें...',
      searchPlaceholder: 'रील, नाम या यूज़रनेम खोजें...',
      searchingFirebase: 'Firebase से खोज रहे हैं...',
      latestReels: 'सबसे नई रीलें',
      resultsFor: (term) => `"${term}" के नतीजे`,
      clearSearch: 'साफ़ करें',
      searchNoResultsTitle: 'कुछ नहीं मिला',
      searchNoResultsDesc: (term) =>
        `"${term}" से मेल खाती कोई रील या यूज़र नहीं मिला। कोई अन्य शब्द लिखकर देखें।`,
      noMessages: 'अभी कोई संदेश नहीं है',
    },
    profile: {
      diamondsTitle: 'टेस्ट डायमंड',
      testDiamondsBadgeLabel: 'टेस्ट डायमंड',
      premium: 'प्रीमियम',
      premiumTitle: 'प्रीमियम VIP स्टेटस (6 इनवाइट पर)',
      verifiedTitle: 'ब्लू टिक बैच (3 इनवाइट पर)',
      settingsAria: 'सेटिंग्स',
      changePhotoTitle: 'प्रोफ़ाइल फ़ोटो बदलने के लिए टैप करें',
      loginSignupLink: '+ लॉगिन / नया खाता बनाएँ',
      guestBannerTitle: '👀 आप गेस्ट मोड में हैं',
      guestBannerDesc: 'लाइक, कमेंट, फ़ॉलो या वीडियो डालने के लिए कृपया लॉगिन करें।',
      loginBtn: 'लॉगिन',
      posts: 'पोस्ट',
      followers: 'फ़ॉलोअर्स',
      followersTitle: 'फ़ॉलोअर्स देखें',
      following: 'फ़ॉलोइंग',
      followingTitle: 'फ़ॉलोइंग देखें',
      allLikes: 'ऑल लाइक्स',
      allLikesTitle: 'ऑल लाइक्स देखें',
      editProfile: 'प्रोफ़ाइल एडिट करें',
      shareProfile: 'प्रोफ़ाइल शेयर करें',
      inviteFriends: 'दोस्त बुलाओ',
      postsTab: 'पोस्ट',
      savedTab: 'सेव किए गए',
      highlightLabel: 'हाइलाइट',
      addBio: 'बायो जोड़ें',
      newHighlight: 'नया',
      highlights: {
        highlight: 'हाइलाइट',
        travel: 'यात्रा',
        food: 'खाना',
        fitness: 'फ़िटनेस',
        nature: 'प्रकृति',
        friends: 'दोस्त',
      },
      noPostsInTab: 'इस हिस्से में अभी कोई पोस्ट नहीं है।',
      highlightModal: {
        createTitle: 'नया हाइलाइट बनाएं',
        nameLabel: 'हाइलाइट का नाम',
        namePlaceholder: 'जैसे: यात्रा, यादें...',
        selectStoriesLabel: 'अपलोड की गई स्टोरी चुनें',
        selectedCount: (count: number) => `${count} चुनी गईं`,
        loadingStories: 'आपकी स्टोरी लोड हो रही हैं...',
        noStoriesTitle: 'अभी कोई स्टोरी अपलोड नहीं है',
        noStoriesDesc: 'हाइलाइट बनाने के लिए पहले अपनी कम से कम एक स्टोरी अपलोड करें।',
        addStoryBtn: 'स्टोरी लगाएं',
        createBtn: 'हाइलाइट बनाएं',
        savingBtn: 'सेव हो रहा है...',
        selectAtLeastOneError: 'कृपया कम से कम एक स्टोरी, फ़ोटो या वीडियो चुनें।',
        emptyHighlightNotice: 'इस हाइलाइट में कोई स्टोरी नहीं है।',
        selectStoriesOrGalleryLabel: 'स्टोरी या गैलरी से फ़ोटो / वीडियो चुनें',
        addFromGalleryBtn: 'गैलरी से चुनें (फ़ोटो / 1 मिनट वीडियो)',
        galleryChecking: 'मीडिया जाँचा जा रहा है...',
        videoTooLongError: 'हाइलाइट के लिए अधिकतम 1 मिनट (60 सेकंड) तक का वीडियो ही चुन सकते हैं।',
        videoTooLargeError: 'वीडियो फ़ाइल 50 MB से छोटी होनी चाहिए।',
        invalidMediaError: 'यह फ़ोटो या वीडियो फ़ाइल पढ़ी नहीं जा सकी। कृपया दूसरी फ़ाइल चुनें।',
        uploadingGalleryMedia: 'गैलरी मीडिया अपलोड हो रहा है...',
        galleryBadge: 'गैलरी',
      },
      editModal: {
        title: 'प्रोफ़ाइल एडिट करें',
        changePhoto: 'प्रोफ़ाइल फ़ोटो बदलें',
        uploadingPhoto: 'फ़ोटो अपलोड हो रही है...',
        nameLabel: 'नाम',
        namePlaceholder: 'अपना नाम लिखें',
        usernameLabel: 'यूज़रनेम',
        usernameHint: 'सिर्फ़ छोटे अंग्रेज़ी अक्षर (a-z), अंक (0-9) और अंडरस्कोर (_), कम से कम 3 अक्षर',
        bioLabel: 'बायो',
        bioPlaceholder: 'अपने बारे में लिखें...',
        saveBtn: 'सेव',
        savingBtn: 'सेव हो रहा है...',
        cancelBtn: 'रद्द करें',
        enterNameError: 'कृपया अपना नाम लिखें।',
        usernameMin3Error: 'यूज़रनेम कम से कम 3 अक्षरों का होना चाहिए।',
        usernamePatternError: 'यूज़रनेम में सिर्फ़ छोटे अंग्रेज़ी अक्षर (a-z), अंक (0-9) और अंडरस्कोर (_) चलेंगे।',
        usernameMax30Error: 'यूज़रनेम 30 अक्षरों से ज़्यादा नहीं हो सकता।',
        saveError: 'प्रोफ़ाइल सेव करने में दिक्कत आई।',
        profileColorLabel: 'प्रोफ़ाइल का रंग',
        greenColor: 'हरा',
        pinkColor: 'गुलाबी',
      },
      shareModal: {
        title: 'प्रोफ़ाइल और रेफ़रल शेयर करें',
        creatorFollowers: (count) => `INFINITY क्रिएटर · ${count} फ़ॉलोअर्स`,
        inviteCode: (code) => `रेफ़रल कोड: ${code}`,
        referralCodeBoxLabel: 'आपका 6 अंकों का रेफ़रल कोड',
        copyCode: 'कोड कॉपी करें',
        codeCopiedToast: 'रेफ़रल कोड कॉपी हो गया! 📋',
        shareHeading: 'ऐप्स पर शेयर करें और दोस्त बुलाएँ',
        copyLink: 'लिंक कॉपी करें',
        copied: 'कॉपी हो गया!',
        moreApps: 'अन्य ऐप्स',
        close: 'बंद करें',
        linkReadyToast: (platform) => `${platform} शेयर लिंक तैयार है और कॉपी हो गया! 🚀`,
        linkCopiedToast: 'रेफ़रल लिंक कॉपी हो गया! 📋',
        profileSharedToast: 'प्रोफ़ाइल शेयर हो गया! ✨',
        sharePromoMsg: (username, refCode) =>
          `🔥 INFINITY ऐप पर @${username} से जुड़ें! मज़ेदार शॉर्ट वीडियो, रील्स देखें और बैज जीतें।${
            refCode ? ` मेरा 6 अंकों का रेफ़रल कोड: ${refCode}` : ''
          }`,
        referralShareMsg: 'मैं Infinity पर हूँ, आप भी जुड़िए!',
        shareTitle: (username) => `INFINITY पर @${username}`,
      },
      allLikesModal: {
        title: 'ऑल लाइक्स',
        totalLikesPill: 'सभी रीलों और पोस्टों के कुल लाइक',
        totalSummaryLarge: (totalFormatted, count) => `${totalFormatted} कुल लाइक · ${count} रील/पोस्ट`,
        totalSummarySmall: (count) => `${count} रील/पोस्ट`,
        emptyState: '0 लाइक, अपनी पहली रील डालें',
      },
      diamondsSheet: {
        title: 'टेस्ट डायमंड',
        currentDiamonds: 'आपके टेस्ट डायमंड',
        comingSoonNote: '💎 असली डायमंड जल्द ही आने वाले हैं! तब तक टेस्ट डायमंड इस्तेमाल करके देखिए और सीखिए।',
        luckySpinTitle: 'टेस्ट डायमंड',
        luckySpinSub: '500 तक टेस्ट डायमंड आज़माएँ',
        spinNow: 'टेस्ट डायमंड →',
        earnReferralTitle: 'दोस्तों को बुलाकर टेस्ट डायमंड पाएँ',
        perFriendBadge: '+100 💎 टेस्ट डायमंड',
        earnReferralDesc:
          'दोस्तों को Infinity पर बुलाएँ। हर दोस्त के जुड़ने पर आपको 100 टेस्ट डायमंड मिलेंगे और ब्लू टिक व प्रीमियम बैज के करीब पहुँचेंगे!',
        copyLinkBtn: 'लिंक कॉपी करें',
        copiedBtn: 'कॉपी हो गया!',
        closeBtn: 'बंद करें',
      },
      milestoneModal: {
        title: 'बैज और प्रीमियम रिवार्ड्स',
        blueTickTitle: 'ब्लू टिक बैज',
        completedOf: (current, total) => `${current} / ${total} पूरे`,
        blueTickRule: '"3 सफल मोबाइल रजिस्ट्रेशन पर ब्लू बैज"',
        validity31Days: '31 दिन के लिए',
        blueTickDesc:
          'आपके रेफ़रल कोड/लिंक से 3 नए लोग मोबाइल OTP से जुड़ें, तो 31 दिनों के लिए ब्लू बैज क्लेम करें। क्लेम करने पर काउंट 0 हो जाता है।',
        vipTitle: 'प्रीमियम बैज (ब्लू बैज शामिल)',
        vipRule: '"7 सफल रेफ़रल पर प्रीमियम बैज"',
        vipDesc:
          '7 सफल रेफ़रल पूरे कर 31 दिनों के लिए प्रीमियम बैज (गोल्डन क्राउन + ब्लू बैज लाभ) क्लेम करें।',
        openRewardsBtn: 'Infinity Guide में क्लेम करें →',
        closeBtn: 'बंद करें',
      },
      vipStatusModal: {
        title: 'Infinity VIP और प्रीमियम स्टेटस',
        heading: '⭐ वेरीफ़ाइड क्रिएटर और VIP मेंबर',
        bullet1: '• ब्लू टिक बैज चालू है',
        bullet2: '• रॉयल VIP क्राउन चालू है',
        bullet3: '• 100% कमाई के हिस्से के लिए योग्य',
        doneBtn: 'ठीक है',
      },
    },
    settings: {
      title: 'सेटिंग्स और प्राइवेसी',
      languageSectionTitle: 'भाषा',
      languageSubtitle: 'ऐप की भाषा चुनें',
      infinityUser: 'Infinity यूज़र',
      switchAuth: 'खाता बदलें',
      logIn: 'लॉगिन',
      badgesRewards: 'Infinity Guide',
      badgesRewardsSub: 'ब्लू बैज (3 रेफ़रल) और प्रीमियम बैज (7 रेफ़रल)',
      accountPrivacy: 'प्राइवेट अकाउंट',
      privacyPolicy: '🛡️ प्राइवेसी नियम और शर्तें',
      dailyLimits: '📊 रोज़ की सीमा',
      dailyLimitsSub: '200 फ़ॉलो / 100 अनफ़ॉलो',
      diamondsRules: '💎 टेस्ट डायमंड',
      creatorMonetization: '💰 क्रिएटर कमाई',
      creatorMonetizationSub: 'मोनेटाइज़ेशन सिस्टम जल्द ही आ रहा है',
      royalGoldenLook: '✨ रॉयल गोल्डन लुक',
      vipBadge: 'VIP',
      goldenActiveSub: 'गोल्डन थीम चालू/बंद स्विच',
      goldenLockedSub: '7 सफल रेफ़रल पर प्रीमियम क्लेम करने पर खुलेगा',
      supportFeedback: '💬 मदद और सुझाव',
      newBadge: 'नया',
      supportFeedbackSub: 'कोई गड़बड़ी बताएँ या नया सुझाव भेजें',
      cloudinaryCloud: '☁️ मीडिया क्लाउड स्टोरेज',
      cloudinarySub: 'रील्स, स्टोरी और पोस्ट स्टोरेज',
      blockedUsers: 'ब्लॉक किए गए लोग',
      aboutApp: 'ऐप के बारे में',
      logOut: '🚪 लॉग आउट',
      stopDeletion: 'मिटाना रोकें',
      closeOrDeleteAccount: 'खाता बंद या मिटाएँ',
      scheduledBadge: 'तय है',
      cancel: 'रद्द करें',
      subModalTitles: {
        privacyPolicy: '🛡️ प्राइवेसी नियम और शर्तें',
        dailyLimits: '📊 रोज़ की सुरक्षा सीमा',
        diamondsRules: '💎 टेस्ट डायमंड',
        cloudinarySettings: '☁️ मीडिया क्लाउड स्टोरेज',
        creatorMonetization: '💰 क्रिएटर कमाई',
        supportFeedback: '💬 मदद और सुझाव भेजें',
        badgesRewards: '🏆 Infinity Guide',
        aboutApp: 'ऐप के बारे में',
      },
      badgesRewardsModal: {
        launchOfferBadge: '31 दिनों का स्पेशल लॉन्च ऑफ़र',
        offerEnded: 'लॉन्च ऑफ़र समाप्त हो गया',
        offerPaused: 'ऑफ़र अभी रुका हुआ है',
        countdownDays: 'दिन',
        countdownHrs: 'घंटे',
        countdownMin: 'मिनट',
        countdownSec: 'सेकंड',
        participantsLabel: 'कुल प्रतिभागी सीमा',
        limitReachedWarning: '11,000 यूज़र्स की रिवार्ड सीमा पूरी हो चुकी है।',
        yourReferralCodeLabel: 'आपका 6 अंकों का रेफ़रल कोड',
        currentReferralsLabel: 'सफल रेफ़रल',
        lifetimeReferralsLabel: 'कुल रेफ़रल',
        copyCode: 'कोड कॉपी',
        shareInvite: 'लिंक शेयर करें',
        blueBadgeTitle: 'ब्लू बैज (Blue Badge)',
        blueBadgeRequirement: (req, days) => `${req} सफल रेफ़रल = ${days} दिन का ब्लू बैज`,
        blueBadgeResetNote: 'ब्लू बैज क्लेम करने के बाद आपका रेफ़रल काउंटर 0 हो जाएगा। इसके बाद प्रीमियम के लिए 7 नए रेफ़रल चाहिए।',
        premiumBadgeTitle: 'प्रीमियम बैज (Premium Badge)',
        premiumBadgeRequirement: (req, days) => `${req} सफल रेफ़रल = ${days} दिन का प्रीमियम बैज`,
        premiumIncludesBlue: '✓ प्रीमियम में ब्लू बैज के सभी लाभ शामिल हैं',
        premiumDirectOrPostBlueNote: (req) => `अगर आपने ब्लू बैज क्लेम नहीं किया है, तो ${req} रेफ़रल पर आप सीधे प्रीमियम क्लेम कर सकते हैं।`,
        claimBlueBtn: 'ब्लू बैज क्लेम करें',
        claimPremiumBtn: 'प्रीमियम बैज क्लेम करें',
        claimingBtn: 'क्लेम हो रहा है...',
        activeStatus: 'सक्रिय',
        includedViaPremiumStatus: 'प्रीमियम के साथ सक्रिय',
        activatedOnLabel: 'शुरू होने की तारीख़',
        remainingDaysLabel: (days) => `${days} दिन शेष`,
        claimSuccessBlue: '🔵 बधाई हो! आपका ब्लू बैज 31 दिनों के लिए सक्रिय हो गया है और रेफ़रल काउंटर 0 पर रीसेट हो गया है।',
        claimSuccessPremium: '👑 बधाई हो! आपका प्रीमियम बैज (ब्लू बैज सहित) 31 दिनों के लिए सक्रिय हो गया है!',
        needMoreReferrals: (remaining) => `अनलॉक करने के लिए ${remaining} और सफल रेफ़रल चाहिए`,
        loginToClaim: 'रिवार्ड क्लेम करने के लिए कृपया मोबाइल या Google से लॉगिन करें।',
        adminTitle: 'एडमिन नियंत्रण (Admin Controls)',
        adminBlueReqLabel: 'ब्लू बैज के लिए रेफ़रल',
        adminPremiumReqLabel: 'प्रीमियम के लिए रेफ़रल',
        adminDurationDaysLabel: 'रिवार्ड अवधि (दिन)',
        adminMaxParticipantsLabel: 'अधिकतम प्रतिभागी सीमा',
        adminOfferNameLabel: 'ऑफ़र का नाम',
        adminOfferStartLabel: 'ऑफ़र शुरू तारीख़',
        adminOfferEndLabel: 'ऑफ़र समाप्ति तारीख़',
        adminOfferActiveLabel: 'ऑफ़र चालू रखें',
        adminSaveBtn: 'एडमिन सेटिंग्स सेव करें',
        adminSavingBtn: 'सेव हो रहा है...',
        adminSavedMsg: '✅ रिवार्ड और ऑफ़र सेटिंग्स Firebase में सेव हो गईं!',
      },
      privacyModal: {
        heading: 'Infinity ऐप - प्राइवेसी नियम',
        effective: 'लागू तारीख़: नवंबर 2026',
        s1Title: '1. हम क्या जानकारी लेते हैं',
        s1Body:
          'हम सिर्फ़ लॉगिन की जानकारी (जैसे मोबाइल नंबर या Google ईमेल), प्रोफ़ाइल का नाम, फ़ोटो, बायो और आपकी डाली हुई रीलें/वीडियो सेव करते हैं।',
        s2Title: '2. कैमरा और माइक की अनुमति',
        s2Body:
          'कैमरा और माइक का इस्तेमाल तभी होता है जब आप रील, स्टोरी या प्रोफ़ाइल फ़ोटो बनाते हैं। आपकी मर्ज़ी के बिना इनका इस्तेमाल नहीं होता।',
        s3Title: '3. आपका डेटा सुरक्षित है',
        s3Body:
          'Infinity आपकी निजी जानकारी किसी को नहीं बेचता या किराए पर नहीं देता। आपका अकाउंट Firebase सुरक्षा से सुरक्षित रहता है।',
        s4Title: '4. 7-रिपोर्ट सुरक्षा नियम',
        s4Body:
          'सही माहौल बनाए रखने के लिए अगर किसी वीडियो पर 7 या ज़्यादा रिपोर्ट आती हैं, तो वह अपने-आप पब्लिक फ़ीड से छुप जाता है।',
        s5Title: '5. संपर्क करें',
        s5BodyBefore: 'किसी मदद या खाते से जुड़े सवाल के लिए लिखें: ',
        s5BodyAfter: ' या ऐप के "मदद और सुझाव" से संदेश भेजें।',
      },
      limitsModal: {
        intro: 'असली और सुरक्षित माहौल बनाए रखने के लिए रोज़ की सीमा:',
        followsToday: 'आज फ़ॉलो किए:',
        unfollowsToday: 'आज अनफ़ॉलो किए:',
        resetNote: 'यह सीमा हर 24 घंटे में फिर से शून्य हो जाती है।',
      },
      diamondsModal: {
        title: '💎 टेस्ट डायमंड',
        comingSoonNote: '💎 असली डायमंड जल्द ही आने वाले हैं! तब तक टेस्ट डायमंड इस्तेमाल करके देखिए और सीखिए।',
      },
      cloudinaryModal: {
        featuresLabel: 'शामिल हिस्से:',
        featuresPill: 'रील्स · स्टोरी · पोस्ट',
        desc: 'कैप्शन, लाइक, कमेंट और प्रोफ़ाइल Firebase में रहते हैं, जबकि फ़ोटो और वीडियो Cloudinary पर सुरक्षित अपलोड होते हैं।',
        connectionLabel: 'Cloudinary जुड़ाव:',
        cloudNameLabel: 'क्लाउड नाम:',
        cloudNameFallback: 'सर्वर से जुड़ा है',
        presetLabel: 'अपलोड प्रीसेट:',
        presetFallback: 'Unsigned Preset',
        howToTitle: '⚙️ Cloudinary कैसे सेट करें:',
        steps: [
          'Cloudinary पर साइन अप या लॉगिन करें।',
          'डैशबोर्ड से अपना Cloud Name कॉपी करें।',
          'Settings ⚙️ → Upload → Upload Presets में जाएँ।',
          'Add Upload Preset दबाकर Signing Mode: Unsigned चुनें।',
          'प्रीसेट का नाम सेव करें (जैसे infinity_media)।',
        ],
        testingBtn: 'टेस्ट अपलोड चल रहा है...',
        testBtn: 'मीडिया अपलोड टेस्ट करें',
        verifiedMsg: 'अपलोड सही काम कर रहा है!',
        uploadFailed: 'अपलोड टेस्ट नहीं हो पाया',
      },
      monetizationModal: {
        comingSoonMessage: 'मोनेटाइज़ेशन सिस्टम जल्द ही आ रहा है',
      },
      aboutAppModal: {
        uploadRules: 'एक दिन में 5 वीडियो तक डाल सकते हैं। सभी वीडियो मिलाकर कुल साइज़ 200 MB तक होना चाहिए।',
      },
      feedbackModal: {
        thankYouTitle: 'धन्यवाद! आपका संदेश भेज दिया गया है।',
        thankYouDesc: 'Infinity टीम आपके सुझाव और रिपोर्ट को ज़रूर देखेगी।',
        wordLimitAlert: 'कृपया 300 शब्दों के अंदर लिखें।',
        selectCategory: 'विषय चुनें:',
        bugReport: '🐛 गड़बड़ी बताएँ',
        featureIdea: '✨ नया आइडिया',
        feedback: '💡 सुझाव',
        yourMessage: 'आपका संदेश',
        wordsSuffix: 'शब्द',
        messagePlaceholder: 'ऐप की कोई समस्या या अपना सुझाव सरल शब्दों में लिखें (अधिकतम 300 शब्द)...',
        contactLabel: 'ईमेल या मोबाइल नंबर (ज़रूरी नहीं)',
        contactPlaceholder: 'जैसे: yourname@gmail.com या +91...',
        sendingBtn: 'भेजा जा रहा है...',
        sendBtn: 'डेवलपर को भेजें',
      },
      blockedModal: {
        title: 'ब्लॉक किए गए लोग',
        emptyState: 'आपने अभी किसी को ब्लॉक नहीं किया है',
        unblockBtn: 'अनब्लॉक करें',
        closeBtn: 'बंद करें',
      },
      accountClosureModal: {
        stepChoiceTitle: 'खाता बंद या मिटाएँ',
        stepDeactivateTitle: 'खाता अस्थायी रूप से बंद करें',
        stepDeleteDurationTitle: 'खाता हमेशा के लिए मिटाएँ',
        stepDeleteConfirmTitle: 'खाता मिटाने की पुष्टि',
        pendingDeletionNotice: 'आपका खाता मिटने के लिए तय है। आप इसे अभी रोक सकते हैं।',
        stopDeletionBtn: 'मिटाना रोकें',
        deactivateBtn: 'खाता अस्थायी रूप से बंद करें',
        deactivateCardDesc:
          'प्रोफ़ाइल, रीलें और स्टोरी दूसरों को दिखनी बंद होंगी। दोबारा लॉगिन करते ही सब वापस चालू हो जाएगा।',
        deletePermanentBtn: 'खाता हमेशा के लिए मिटाएँ',
        deleteCardDesc:
          '7 दिन या 30 दिन चुनें। तय तारीख़ के बाद आपका पूरा खाता और डेटा हमेशा के लिए मिट जाएगा।',
        closeBtn: 'बंद करें',
        deactivateFullNotice:
          'आपकी प्रोफ़ाइल, रीलें और स्टोरी दूसरों को दिखनी बंद हो जाएँगी। जब भी आप दोबारा लॉगिन करेंगे, आपका खाता पहले जैसा चालू हो जाएगा।',
        deactivatingBtn: 'खाता बंद हो रहा है...',
        deactivateFailedError: 'खाता बंद करने में समस्या आई। कृपया फिर कोशिश करें।',
        goBackBtn: 'रोकें',
        chooseDaysPrompt: 'चुनें कि आप अपना खाता कितने दिन में हमेशा के लिए मिटाना चाहते हैं:',
        deleteIn7Days: '7 दिन में मिटाएँ',
        deleteIn30Days: '30 दिन में मिटाएँ',
        deleteTargetConfirmText: (formattedDate) =>
          `आपका खाता ${formattedDate} को हमेशा के लिए मिट जाएगा। आपकी प्रोफ़ाइल, रीलें, पोस्ट, स्टोरी और फ़ॉलोअर्स मिट जाएँगे। इस तारीख़ से पहले आप कभी भी इसे रोक सकते हैं।`,
        googleReauthNote: 'सुरक्षा के लिए आगे बढ़ने पर आपको दोबारा Google से लॉगिन करना होगा।',
        googleAuthError: 'Google लॉगिन पूरा नहीं हुआ। फिर कोशिश करें।',
        scheduleFailedError: 'खाता मिटाने का समय तय नहीं हो सका।',
        verifyingGoogleBtn: 'Google जाँच हो रही है...',
        confirmScheduleBtn: 'हाँ, मिटाने का समय तय करें',
        cancelBtn: 'रद्द करें',
      },
    },
    reelViewer: {
      backTitle: 'फ़ीड पर वापस जाएँ',
      headerTitle: 'Infinity रील्स',
      muteSound: 'आवाज़ बंद करें',
      unmuteSound: 'आवाज़ चालू करें',
      spinTitle: 'टेस्ट डायमंड',
      autoHiddenLabel: '⚠️ जाँच के लिए रोका गया:',
      autoHiddenDesc: '7 या ज़्यादा रिपोर्ट मिलने के कारण यह वीडियो पब्लिक फ़ीड से छुपाया गया है।',
      loginBtn: 'लॉगिन',
      likeAction: 'लाइक',
      followAction: 'फ़ॉलो',
      guestActionAlert: (action) => `रील ${action} करने के लिए कृपया पहले लॉगिन करें!`,
      guestSaveAlert: 'सेव करने के लिए लॉगिन करें',
      guestCommentAlert: 'कमेंट करने के लिए लॉगिन करें',
      guestMoreActionAlert: 'लॉगिन करें',
      likeBtnTitle: 'लाइक',
      commentBtnTitle: 'कमेंट',
      shareBtnTitle: 'शेयर',
      saveBtnTitle: 'सेव',
      moreBtnTitle: 'और विकल्प',
      originalAudio: 'ओरिजिनल ऑडियो',
      followBtn: 'फ़ॉलो करें',
      followingBtn: 'फ़ॉलोइंग',
      commentsHeader: (count) => `कमेंट्स (${count})`,
      safeModeration: 'सुरक्षित कमेंट्स',
      noCommentsYet: 'अभी कोई कमेंट नहीं है। पहला कमेंट लिखें!',
      guestCommentPrompt: 'कमेंट लिखने और देखने के लिए कृपया लॉगिन करें।',
      blockedCommentNotice: 'आप इस यूज़र पर कमेंट नहीं कर सकते',
      quickLabel: 'तेज़ लिखें:',
      listeningSpeakNow: 'सुन रहे हैं... बोलिए',
      doneBtn: 'हो गया ✓',
      commentPlaceholder: 'कमेंट लिखें या 🎙️ बोलकर टाइप करें...',
      postBtn: 'भेजें',
      abuseFilteredNotice: '🛡️ गाली या गलत शब्द हटा दिए गए',
      micPermissionNotice: '⚠️ बोलकर लिखने के लिए माइक की अनुमति दें',
      voiceFallbackNotice: '🎙️ सुझाव जोड़ दिया गया!',
      voiceAddedNotice: '🎙️ सुझाव जुड़ गया!',
      replyBtn: 'जवाब दें',
      replyingToBanner: (username) => `@${username} को जवाब`,
      replyPlaceholder: (username) => `@${username} को जवाब लिखें...`,
      viewRepliesBtn: (count) => `जवाब देखें (${count})`,
      hideRepliesBtn: 'जवाब छिपाएँ',
      deleteCommentBtn: 'मिटाएँ',
      reportCommentBtn: 'रिपोर्ट करें',
      commentDeletedNotice: 'कमेंट मिटाया गया',
      commentReportedNotice: 'कमेंट की रिपोर्ट दर्ज हो गई',
      commentReportDuplicateNotice: 'आप पहले ही रिपोर्ट कर चुके हैं',
      loadingComments: 'कमेंट्स लोड हो रहे हैं...',
      guestCommentLikeAlert: 'लॉगिन करें',
      guestCommentReplyAlert: 'लॉगिन करें',
      guestCommentDeleteAlert: 'लॉगिन करें',
      moreMenu: {
        editCaption: 'कैप्शन बदलें',
        deleteReel: 'रील मिटाएँ',
        dislikeReel: 'नापसंद करें',
        undislikeReel: 'नापसंद हटाएँ',
        dislikedBadge: 'नापसंद किया',
        blockCreator: 'ब्लॉक करें',
        reportReel: 'रिपोर्ट करें',
        reportsBadge: (count) => `${count} रिपोर्ट्स`,
        copyLink: 'लिंक कॉपी करें',
        shareTo: 'शेयर करें...',
        cancel: 'रद्द करें',
      },
      editCaptionModal: {
        title: 'कैप्शन बदलें',
        placeholder: 'नया कैप्शन लिखें...',
        emptyError: 'कैप्शन खाली नहीं हो सकता',
        saveFailedError: 'कैप्शन सेव नहीं हो सका, फिर कोशिश करें',
        savingBtn: 'सेव हो रहा है...',
        saveBtn: 'सेव',
        cancelBtn: 'रद्द करें',
      },
      deleteReelModal: {
        title: 'रील मिटाएँ',
        confirmText: 'क्या आप इस रील को हमेशा के लिए मिटाना चाहते हैं? इसके लाइक और कमेंट भी चले जाएँगे।',
        deleteFailedError: 'रील नहीं मिट सकी, फिर कोशिश करें',
        deletingBtn: 'मिटा रहे हैं...',
        confirmBtn: 'हाँ, मिटाएँ',
        cancelBtn: 'रद्द करें',
      },
      blockModal: {
        title: 'यूज़र को ब्लॉक करें',
        confirmText: (username) =>
          `क्या आप @${username} को ब्लॉक करना चाहते हैं? वह आपकी रीलें, स्टोरी और प्रोफ़ाइल नहीं देख पाएगा, और आप उसकी नहीं देख पाएँगे।`,
        blockingBtn: 'ब्लॉक हो रहा है...',
        confirmBtn: 'हाँ, ब्लॉक करें',
        cancelBtn: 'रद्द करें',
      },
      reportModal: {
        title: 'वीडियो की रिपोर्ट करें',
        submittedTitle: 'रिपोर्ट दर्ज हो गई!',
        submittedDesc:
          'आपकी रिपोर्ट भेज दी गई है। अगर इस रील पर 7 या ज़्यादा रिपोर्ट आती हैं, तो यह अपने-आप पब्लिक फ़ीड से हट जाएगी।',
        okClose: 'ठीक है',
        selectReasonLabel: (username) => `@${username} की इस रील की रिपोर्ट करने का कारण चुनें:`,
        reasons: [
          '🚫 स्पैम या गलत जानकारी',
          '🔞 अश्लील या गलत सामग्री',
          '🤬 नफ़रत फैलाने वाली बात',
          '⚠️ हिंसा या खतरनाक हरकत',
          '❌ झूठ या धोखाधड़ी',
        ],
        protectionNoteTitle: '🛡️ 7-रिपोर्ट सुरक्षा नियम:',
        protectionNoteBody: '7 रिपोर्ट होते ही वीडियो अपने-आप फ़ीड से हट जाता है ताकि सबके लिए सुरक्षित माहौल रहे।',
        cancelBtn: 'रद्द करें',
        submitBtn: 'रिपोर्ट भेजें',
      },
    },
    spinModal: {
      title: 'टेस्ट डायमंड',
      subtitle: 'टेस्ट डायमंड — आज़माएँ और सीखें',
      balanceLabel: 'टेस्ट डायमंड:',
      spinningBtn: 'टेस्ट डायमंड चल रहा है...',
      actionBtn: 'स्पिन करें',
      wonTitle: 'टेस्ट डायमंड! 🎉',
      wonMessage: (amount) => `बधाई हो! आपने 💎 ${amount} टेस्ट डायमंड जीते!`,
      explanationNote: '💎 असली डायमंड जल्द ही आने वाले हैं! तब तक टेस्ट डायमंड इस्तेमाल करके देखिए और सीखिए।',
      collectBtn: (amount) => `💎 ${amount} टेस्ट डायमंड लें`,
    },
    toasts: {
      spinWinTitle: 'टेस्ट डायमंड! 🎉',
      spinWinDesc: (win) => `बधाई हो! आपने 💎 ${win} टेस्ट डायमंड जीते!`,
      referralTitle: 'सफल इनवाइट!',
      referralDesc: (count, milestoneNote) =>
        `सफल रेफ़रल: ${count}। आपको 💎 +10 टेस्ट डायमंड मिले!${milestoneNote}`,
      blueTickUnlockedNote: ' 🔵 ब्लू टिक बैज खुल गया!',
      goldenThemeUnlockedNote: ' 👑 रॉयल गोल्ड VIP थीम खुल गई!',
      logoutTitle: 'लॉग आउट',
      logoutDesc: 'आप अपने खाते से बाहर आ गए हैं।',
      likeLoginTitle: 'लॉगिन करें',
      likeLoginDesc: 'लाइक करने के लिए कृपया पहले लॉगिन करें।',
      saveLoginTitle: 'लॉगिन करें',
      saveLoginDesc: 'सेव करने के लिए लॉगिन करें',
      savedTitle: 'सेव हो गया',
      unsavedTitle: 'सेव से हटाया गया',
      savedDesc: 'रील आपके खाते में सेव हो गई है।',
      unsavedDesc: 'रील सेव की सूची से हटा दी गई है।',
      followLoginTitle: 'लॉगिन करें',
      followLoginDesc: 'फ़ॉलो करने के लिए कृपया पहले लॉगिन करें।',
      followTitle: 'फ़ॉलो किया',
      unfollowTitle: 'अनफ़ॉलो किया',
      followDesc: (username) => `अब आप @${username} को फ़ॉलो करते हैं`,
      unfollowDesc: (username) => `आपने @${username} को अनफ़ॉलो कर दिया`,
      commentLoginTitle: 'लॉगिन करें',
      commentLoginDesc: 'कमेंट करने के लिए लॉगिन करें',
      commentBlockedTitle: 'कमेंट नहीं हो सकता',
      commentBlockedDesc: 'आप इस यूज़र पर कमेंट नहीं कर सकते',
      commentPostedTitle: 'कमेंट जुड़ गया',
      commentPostedDesc: (username) => `@${username} की रील पर आपका कमेंट दिख रहा है`,
      reportSafetyTitle: 'कम्युनिटी सुरक्षा 🛡️',
      reportSafetyDesc: '7+ रिपोर्ट मिलने पर यह वीडियो फ़ीड से छुपा दिया गया है।',
      reportSavedTitle: 'रिपोर्ट दर्ज',
      reportSavedDesc: 'आपकी रिपोर्ट सुरक्षित रूप से दर्ज हो गई है।',
      guestActiveTitle: 'गेस्ट मोड चालू! 👀',
      guestActiveDesc: 'आप बिना लॉगिन के रील्स देख सकते हैं। लाइक/कमेंट के लिए प्रोफ़ाइल से लॉगिन करें।',
      publishedTitle: 'डाल दिया गया! 🚀',
      publishedDesc: (format) => `आपका ${format === 'Post' ? 'पोस्ट' : 'रील'} अब सब देख सकते हैं।`,
      storyLoginDesc: 'स्टोरी लगाने के लिए कृपया पहले लॉगिन करें।',
      captionOnlyOwnError: 'आप सिर्फ़ अपनी ही रील का कैप्शन बदल सकते हैं',
      captionEmptyError: 'कैप्शन खाली नहीं हो सकता',
      captionSavedTitle: 'कैप्शन सेव हुआ ✓',
      captionSavedDesc: 'आपकी रील का नया कैप्शन सेव हो गया है।',
      captionSaveError: 'कैप्शन सेव नहीं हो सका, फिर कोशिश करें',
      reelDeletedTitle: 'रील मिटा दी गई',
      reelDeletedDesc: 'आपकी रील, लाइक और कमेंट हमेशा के लिए हटा दिए गए हैं।',
      reelDeleteError: 'रील नहीं मिट सकी, फिर कोशिश करें',
      deactivatedTitle: 'खाता अस्थायी रूप से बंद',
      deactivatedDesc: 'आपका खाता अस्थायी रूप से बंद हो गया है। दोबारा लॉगिन करते ही यह फिर चालू हो जाएगा।',
      deletionScheduledTitle: 'खाता मिटाने का समय तय',
      deletionScheduledDesc: (days) =>
        `आपका खाता ${days} दिन बाद हमेशा के लिए मिट जाएगा। इससे पहले आप कभी भी "मिटाना रोकें" दबा सकते हैं।`,
      accountSafeTitle: 'खाता सुरक्षित',
      accountSafeDesc: 'आपका खाता सुरक्षित है',
      blockedTitle: 'ब्लॉक किया गया',
      blockedDesc: (username) => `@${username} को ब्लॉक कर दिया गया है।`,
      blockErrorDesc: 'यूज़र को ब्लॉक करने में दिक्कत आई।',
      unblockedTitle: 'अनब्लॉक किया गया',
      unblockedDesc: (username) => `@${username} को अनब्लॉक कर दिया गया है।`,
      unblockErrorDesc: 'अनब्लॉक करने में दिक्कत आई।',
      welcomeTitle: 'स्वागत है!',
      welcomeDesc: (name) => `नमस्ते ${name}! आपका खाता तैयार है।`,
      profileEditLoginDesc: 'प्रोफ़ाइल एडिट करने के लिए कृपया लॉगिन करें।',
      profileUpdatedTitle: 'प्रोफ़ाइल सेव हुई',
      profileUpdatedDesc: 'आपकी प्रोफ़ाइल Firebase में सेव हो गई है।',
      profileSaveError: 'प्रोफ़ाइल सेव करने में दिक्कत आई।',
    },
  },
  en: {
    languageName: 'English',
    common: {
      login: 'Log In',
      loginRequiredTitle: 'Please Log In',
      cancel: 'Cancel',
      close: 'Close',
      save: 'Save',
      saving: 'Saving...',
      understood: 'Understood',
      done: 'Done',
      copied: 'Copied!',
      copyLink: 'Copy Link',
      ok: 'OK',
      error: 'Error',
      success: 'Success!',
      pleaseLogin: 'Please Log In',
      choose: 'Select',
      reel: 'Reel',
      post: 'Post',
    },
    nav: {
      home: 'Home',
      profile: 'Profile',
      createAria: 'Create Reel or Post',
      addStory: 'Add Story',
      uploadVideo: 'Upload Video',
      uploadShort: 'Upload',
      spinWinTitle: 'Test Diamonds',
      testDiamondsLabel: 'Test Diamonds',
      mobile: 'Mobile',
      full: 'Full',
      switchToFull: 'Switch to Full Width View',
      switchToMobile: 'Switch to Mobile Frame',
      tagline: 'Your world, in motion',
    },
    auth: {
      title: 'INFINITY Login',
      subtitle: 'Choose Mobile Number, Google, or Guest',
      phoneTab: 'Mobile',
      googleTab: 'Google',
      guestTab: 'Guest',
      referralLabel: 'Referral Code (Optional)',
      referralPlaceholder: 'Enter referral code (optional)',
      simPickerTitle: 'Select SIM Number',
      simChoose: 'Select',
      mobileLabel: 'Mobile Number',
      chooseFromSim: 'Pick from SIM',
      smsOtpLabel: 'SMS OTP',
      autoDetectingOtp: '● Auto-detecting...',
      resend: 'Resend',
      otpPlaceholder: 'Enter 6-digit OTP',
      pleaseWait: 'Please wait...',
      verifyAndLogin: 'Verify & Log In',
      sendOtp: 'Send OTP →',
      detectedGoogleTitle: 'Google Accounts on Device:',
      loginArrow: 'Log In →',
      continueWithGoogle: 'Continue with Google',
      privacyLink: 'Privacy Policy & Terms of Service',
      invalidPhoneError: 'Please enter a valid 10-digit mobile number.',
      otpSentMsg: (last10) => `OTP sent (+91 ${last10}). Auto-reading SMS...`,
      otpAutoDetectedMsg: '✅ SMS OTP auto-detected (OTP: 749216)!',
      enterOtpError: 'Please enter the OTP.',
      otpFailedError: 'OTP verification failed. Please try again.',
      loginSuccessUser: (username) => `Logged in! Welcome @${username}!`,
      googleSuccessMsg: (name) => `Signed in with Google! Welcome ${name}!`,
      oneTapGoogleSuccessMsg: (name) => `One-tap Google sign-in complete! Welcome ${name}!`,
      friendUsernameLabel: 'Referral Code (Optional)',
      friendUsernamePlaceholder: 'Enter 6-digit referral code',
      selfReferralError: 'You cannot use your own referral code',
      referralCodeOptionalLabel: 'Referral Code (Optional)',
      referralCodePlaceholder: 'Enter 6-digit code (e.g. 482910)',
      referralChecking: 'Checking referral code...',
      referralValidMsg: (referrerUsername) =>
        referrerUsername
          ? `✅ Valid referral code! (Invited by @${referrerUsername})`
          : '✅ Valid referral code!',
      referralInvalidMsg: (reason) => {
        if (reason === 'self_referral') return '❌ You cannot use your own referral code or mobile number.';
        if (reason === 'offer_inactive') return '❌ Launch offer is currently inactive.';
        if (reason === 'limit_reached') return '❌ The 11,000-user launch reward limit has been reached.';
        return '❌ Invalid referral code. Enter a valid 6-digit code or leave blank.';
      },
      clearReferralBtn: 'Clear',
      phoneVerificationNote: 'Verified via Firebase SMS OTP. Only 1 account allowed per verified mobile number.',
      changeNumberBtn: 'Change Number',
      resendOtpIn: (sec) => `Resend in ${sec}s`,
      enter6DigitOtpMsg: 'Enter the 6-digit OTP sent to your mobile via SMS.',
    },
    home: {
      accountDeletesIn: (days, hours, minutes) =>
        `Your account will be deleted in ${days}d ${hours}h ${minutes}m`,
      stoppingDeletion: 'Stopping...',
      stopDeletion: 'Cancel Deletion',
      messagesTitle: 'Messages',
      notificationsTitle: 'Notifications',
      searchTitle: 'Search',
      checkInternet: 'Check internet',
      yourStory: 'Your Story',
      addStoryTitle: 'Add Story',
      forYou: 'For You',
      following: 'Following',
      trending: 'Trending',
      trendingTitle: 'Trending Topics',
      optionsAria: 'Options',
      noFollowedPostsTitle: 'No posts from accounts you follow yet',
      noFollowedPostsDesc:
        'Follow creators from the "For You" feed to see their latest reels here.',
      discoverCreatorsBtn: 'Discover Creators on For You',
      noVideosTitle: 'No reels yet. Be the first to post a reel!',
      noVideosDesc: 'Open the camera to record and share your first reel.',
      createReelBtn: 'Create Reel',
      explorePlaceholder: 'Search accounts, audio, reels...',
      searchPlaceholder: 'Search reels, names, or usernames...',
      searchingFirebase: 'Searching Firebase...',
      latestReels: 'Latest Reels',
      resultsFor: (term) => `Results for "${term}"`,
      clearSearch: 'Clear',
      searchNoResultsTitle: 'Nothing found',
      searchNoResultsDesc: (term) =>
        `No reels or users matching "${term}". Try another keyword.`,
      noMessages: 'No messages yet',
    },
    profile: {
      diamondsTitle: 'Test Diamonds',
      testDiamondsBadgeLabel: 'Test Diamonds',
      premium: 'Premium',
      premiumTitle: 'Premium VIP Status (7 Referrals)',
      verifiedTitle: 'Verified Blue Badge (3 Referrals)',
      settingsAria: 'Settings',
      changePhotoTitle: 'Tap to change profile photo',
      loginSignupLink: '+ Log In / Sign Up',
      guestBannerTitle: '👀 You are in Guest Mode',
      guestBannerDesc: 'Please log in to like, comment, follow, or post videos.',
      loginBtn: 'Log In',
      posts: 'Posts',
      followers: 'Followers',
      followersTitle: 'View Followers',
      following: 'Following',
      followingTitle: 'View Following',
      allLikes: 'All Likes',
      allLikesTitle: 'View All Likes',
      editProfile: 'Edit Profile',
      shareProfile: 'Share Profile',
      inviteFriends: 'Invite Friends',
      postsTab: 'Posts',
      savedTab: 'Saved',
      highlightLabel: 'Highlight',
      addBio: 'Add bio',
      newHighlight: 'New',
      highlights: {
        highlight: 'Highlight',
        travel: 'Travel',
        food: 'Food',
        fitness: 'Fitness',
        nature: 'Nature',
        friends: 'Friends',
      },
      noPostsInTab: 'No posts found in this tab.',
      highlightModal: {
        createTitle: 'Create New Highlight',
        nameLabel: 'Highlight Name',
        namePlaceholder: 'e.g., Travel, Memories...',
        selectStoriesLabel: 'Select Uploaded Stories',
        selectedCount: (count: number) => `${count} selected`,
        loadingStories: 'Loading your stories...',
        noStoriesTitle: 'No stories uploaded yet',
        noStoriesDesc: 'Upload at least one story first to add it to a highlight.',
        addStoryBtn: 'Add Story',
        createBtn: 'Create Highlight',
        savingBtn: 'Saving...',
        selectAtLeastOneError: 'Please select at least one story, photo, or video.',
        emptyHighlightNotice: 'No stories found in this highlight.',
        selectStoriesOrGalleryLabel: 'Select Stories or Gallery Photo / Video',
        addFromGalleryBtn: 'Pick from Gallery (Photo / 1m Video)',
        galleryChecking: 'Checking media...',
        videoTooLongError: 'Videos for highlights must be 1 minute (60 seconds) or shorter.',
        videoTooLargeError: 'Video file must be under 50 MB.',
        invalidMediaError: 'Could not read this photo or video file. Please choose another file.',
        uploadingGalleryMedia: 'Uploading gallery media...',
        galleryBadge: 'Gallery',
      },
      editModal: {
        title: 'Edit Profile',
        changePhoto: 'Change Profile Photo',
        uploadingPhoto: 'Uploading photo...',
        nameLabel: 'Name',
        namePlaceholder: 'Enter your name',
        usernameLabel: 'Username',
        usernameHint: 'Only lowercase letters (a-z), numbers (0-9) and underscore (_), min 3 chars',
        bioLabel: 'Bio',
        bioPlaceholder: 'Write something about yourself...',
        saveBtn: 'Save',
        savingBtn: 'Saving...',
        cancelBtn: 'Cancel',
        enterNameError: 'Please enter your name.',
        usernameMin3Error: 'Username must be at least 3 characters.',
        usernamePatternError: 'Username can only contain lowercase letters (a-z), digits (0-9), and underscore (_).',
        usernameMax30Error: 'Username cannot exceed 30 characters.',
        saveError: 'Could not save profile changes.',
        profileColorLabel: 'Profile Color',
        greenColor: 'Green',
        pinkColor: 'Pink',
      },
      shareModal: {
        title: 'Share Profile & Referral',
        creatorFollowers: (count) => `INFINITY Creator · ${count} Followers`,
        inviteCode: (code) => `Referral Code: ${code}`,
        referralCodeBoxLabel: 'Your 6-Digit Referral Code',
        copyCode: 'Copy Code',
        codeCopiedToast: 'Referral code copied! 📋',
        shareHeading: 'Share link & code across apps',
        copyLink: 'Copy Link',
        copied: 'Copied!',
        moreApps: 'More Apps',
        close: 'Close',
        linkReadyToast: (platform) => `${platform} share link is ready and copied! 🚀`,
        linkCopiedToast: 'Referral link copied! 📋',
        profileSharedToast: 'Profile shared successfully! ✨',
        sharePromoMsg: (username, refCode) =>
          `🔥 Join @${username} on INFINITY! Watch awesome short videos, reels & earn badges.${
            refCode ? ` My 6-digit referral code: ${refCode}` : ''
          }`,
        referralShareMsg: 'I am on Infinity, join too!',
        shareTitle: (username) => `@${username} on INFINITY`,
      },
      allLikesModal: {
        title: 'All Likes',
        totalLikesPill: 'Total likes across all reels & posts',
        totalSummaryLarge: (totalFormatted, count) => `${totalFormatted} total likes · ${count} items`,
        totalSummarySmall: (count) => `${count} reels/posts`,
        emptyState: '0 likes yet, upload your first reel',
      },
      diamondsSheet: {
        title: 'Test Diamonds',
        currentDiamonds: 'Your Test Diamonds',
        comingSoonNote: '💎 Real diamonds are coming soon! Until then, use test diamonds to try and learn.',
        luckySpinTitle: 'Test Diamonds',
        luckySpinSub: 'Try up to 500 Test Diamonds daily',
        spinNow: 'Test Diamonds →',
        earnReferralTitle: 'Get Test Diamonds via Referrals',
        perFriendBadge: '+100 💎 Test Diamonds',
        earnReferralDesc:
          'Invite friends to join Infinity. Each friend signup gives you 100 Test Diamonds and counts towards your Blue Tick & Premium badge!',
        copyLinkBtn: 'Copy Link',
        copiedBtn: 'Copied!',
        closeBtn: 'Close',
      },
      milestoneModal: {
        title: 'Badges & Rewards',
        blueTickTitle: 'Blue Badge',
        completedOf: (current, total) => `${current} / ${total} Completed`,
        blueTickRule: '"Blue Badge at 3 successful referrals"',
        validity31Days: '31 Days Validity',
        blueTickDesc:
          'Unlock & claim the Blue Badge for 31 days once 3 verified mobile users sign up with your code. Claiming resets counter to 0.',
        vipTitle: 'Premium Badge (Includes Blue Badge)',
        vipRule: '"Premium Badge at 7 successful referrals"',
        vipDesc:
          'Reach 7 successful referrals to claim the Premium Badge (Royal Crown + Blue Badge benefits) for 31 days.',
        openRewardsBtn: 'Open Infinity Guide to Claim →',
        closeBtn: 'Close',
      },
      vipStatusModal: {
        title: 'Infinity VIP & Premium Status',
        heading: '⭐ Verified Creator & VIP Member',
        bullet1: '• Verified Blue Tick Badge Active',
        bullet2: '• Royal VIP Crown Tier Enabled',
        bullet3: '• 100% Monetization Revenue Share Eligibility',
        doneBtn: 'Done',
      },
    },
    settings: {
      title: 'Settings & Privacy',
      languageSectionTitle: 'Language',
      languageSubtitle: 'Choose app language',
      infinityUser: 'Infinity User',
      switchAuth: 'Switch / Auth',
      logIn: 'Log In',
      badgesRewards: 'Infinity Guide',
      badgesRewardsSub: 'Blue Badge (3 referrals) & Premium (7 referrals)',
      accountPrivacy: 'Private Account',
      privacyPolicy: '🛡️ Privacy Policy & Terms',
      dailyLimits: '📊 Daily Limits',
      dailyLimitsSub: '200 Follows / 100 Unfollows',
      diamondsRules: '💎 Test Diamonds',
      creatorMonetization: '💰 Creator Monetization',
      creatorMonetizationSub: 'Monetization system is coming soon',
      royalGoldenLook: '✨ Royal Golden Look',
      vipBadge: 'VIP',
      goldenActiveSub: 'Golden UI theme on/off switch',
      goldenLockedSub: 'Unlocks for 31 days when you claim Premium at 7 referrals',
      supportFeedback: '💬 Support & Feedback',
      newBadge: 'New',
      supportFeedbackSub: 'Report a bug, suggest a feature, or send feedback',
      cloudinaryCloud: '☁️ Cloudinary Media Cloud',
      cloudinarySub: 'Reels, Stories & Posts Storage',
      blockedUsers: 'Blocked Users',
      aboutApp: 'About App',
      logOut: '🚪 Log Out',
      stopDeletion: 'Cancel Deletion',
      closeOrDeleteAccount: 'Deactivate or Delete Account',
      scheduledBadge: 'Scheduled',
      cancel: 'Cancel',
      subModalTitles: {
        privacyPolicy: '🛡️ Privacy Policy & Terms',
        dailyLimits: '📊 Daily Safety Limits',
        diamondsRules: '💎 Test Diamonds',
        cloudinarySettings: '☁️ Cloudinary Media Cloud',
        creatorMonetization: '💰 Creator Monetization',
        supportFeedback: '💬 Send Feedback & Report',
        badgesRewards: '🏆 Infinity Guide',
        aboutApp: 'About App',
      },
      badgesRewardsModal: {
        launchOfferBadge: '31 Days Special Launch Offer',
        offerEnded: 'Launch Offer Ended',
        offerPaused: 'Offer Temporarily Paused',
        countdownDays: 'Days',
        countdownHrs: 'Hrs',
        countdownMin: 'Min',
        countdownSec: 'Sec',
        participantsLabel: 'Reward Participation Limit',
        limitReachedWarning: 'The 11,000-user participation limit has been reached.',
        yourReferralCodeLabel: 'Your 6-Digit Referral Code',
        currentReferralsLabel: 'Active Referrals',
        lifetimeReferralsLabel: 'Lifetime Referrals',
        copyCode: 'Copy Code',
        shareInvite: 'Share Link',
        blueBadgeTitle: 'Blue Badge',
        blueBadgeRequirement: (req, days) => `${req} successful referrals = ${days} days Blue Badge`,
        blueBadgeResetNote: 'Claiming Blue Badge resets your referral counter to 0. After that, 7 new referrals are required for Premium.',
        premiumBadgeTitle: 'Premium Badge',
        premiumBadgeRequirement: (req, days) => `${req} successful referrals = ${days} days Premium Badge`,
        premiumIncludesBlue: '✓ Premium includes all Blue Badge benefits',
        premiumDirectOrPostBlueNote: (req) => `If Blue Badge is not claimed at 3, you can directly claim Premium at ${req} referrals.`,
        claimBlueBtn: 'Claim Blue Badge',
        claimPremiumBtn: 'Claim Premium Badge',
        claimingBtn: 'Claiming...',
        activeStatus: 'Active',
        includedViaPremiumStatus: 'Included with Premium',
        activatedOnLabel: 'Activated On',
        remainingDaysLabel: (days) => `${days} days remaining`,
        claimSuccessBlue: '🔵 Blue Badge activated for 31 days! Referral counter reset to 0.',
        claimSuccessPremium: '👑 Premium Badge (with Blue Badge benefits) activated for 31 days!',
        needMoreReferrals: (remaining) => `Need ${remaining} more verified referrals to claim`,
        loginToClaim: 'Please sign in with Mobile or Google to claim rewards.',
        adminTitle: 'Admin Controls',
        adminBlueReqLabel: 'Blue Badge Referrals Required',
        adminPremiumReqLabel: 'Premium Referrals Required',
        adminDurationDaysLabel: 'Reward Duration (Days)',
        adminMaxParticipantsLabel: 'Max Participants Cap',
        adminOfferNameLabel: 'Offer Name',
        adminOfferStartLabel: 'Offer Start Date',
        adminOfferEndLabel: 'Offer End Date',
        adminOfferActiveLabel: 'Launch Offer Active',
        adminSaveBtn: 'Save Admin Config',
        adminSavingBtn: 'Saving...',
        adminSavedMsg: '✅ Admin reward & offer configuration saved to Firebase!',
      },
      privacyModal: {
        heading: 'Infinity Social Platform - Privacy Policy',
        effective: 'Effective Date: November 2026',
        s1Title: '1. Information We Collect',
        s1Body:
          'We collect account identifiers (such as mobile number or Google email), optional profile details (display name, avatar, bio), and short videos/reels uploaded by you.',
        s2Title: '2. Device Permissions (Camera & Audio)',
        s2Body:
          'Camera and Microphone access are used only when recording reels, stories, or updating profile photos. Media is never accessed without your action.',
        s3Title: '3. Zero Selling of Personal Data',
        s3Body:
          'Infinity does NOT sell, rent, or trade your personal data. Authentication is protected via Google Firebase Auth.',
        s4Title: '4. Community Moderation & 7-Report Rule',
        s4Body:
          'To keep content family-safe, any video receiving 7 or more community reports is automatically hidden from public discovery pending review.',
        s5Title: '5. Developer Contact',
        s5BodyBefore: 'For privacy requests or account help, contact ',
        s5BodyAfter: ' or use the in-app "Support & Feedback" tool.',
      },
      limitsModal: {
        intro: 'To prevent spam and foster genuine creator communities:',
        followsToday: 'Follows today:',
        unfollowsToday: 'Unfollows today:',
        resetNote: 'Limits reset every 24 hours.',
      },
      diamondsModal: {
        title: '💎 Test Diamonds',
        comingSoonNote: '💎 Real diamonds are coming soon! Until then, use test diamonds to try and learn.',
      },
      cloudinaryModal: {
        featuresLabel: 'Integrated Features:',
        featuresPill: 'Reels · Stories · Posts',
        desc: 'Captions, likes, comments, and profile data stay in Firebase. Photos & videos upload with automatic compression.',
        connectionLabel: 'Cloudinary Connection:',
        cloudNameLabel: 'Cloud Name:',
        cloudNameFallback: 'Configured via server or .env',
        presetLabel: 'Upload Preset:',
        presetFallback: 'Unsigned Preset',
        howToTitle: '⚙️ How to configure Cloudinary:',
        steps: [
          'Sign up or log in to Cloudinary Console.',
          'Copy your Cloud Name from the Dashboard.',
          'Go to Settings ⚙️ → Upload → Upload Presets.',
          'Click Add Upload Preset and choose Signing Mode: Unsigned.',
          'Save the preset name (e.g. infinity_media).',
        ],
        testingBtn: 'Running Test Upload...',
        testBtn: 'Test Upload Media Pipeline',
        verifiedMsg: 'Upload Pipeline Verified!',
        uploadFailed: 'Upload test failed',
      },
      monetizationModal: {
        comingSoonMessage: 'Monetization system is coming soon',
      },
      aboutAppModal: {
        uploadRules: 'You can upload up to 5 videos per day. The total size of all videos combined must not exceed 200 MB.',
      },
      feedbackModal: {
        thankYouTitle: 'Thank you! Your message has been sent.',
        thankYouDesc: 'The Infinity support team will review your feedback soon.',
        wordLimitAlert: 'Please stay within the 300-word limit.',
        selectCategory: 'Select Category:',
        bugReport: '🐛 Bug Report',
        featureIdea: '✨ Feature Idea',
        feedback: '💡 Feedback',
        yourMessage: 'Your Message',
        wordsSuffix: 'words',
        messagePlaceholder: 'Share an issue, suggestion, or feedback clearly (max 300 words)...',
        contactLabel: 'Email or Mobile Number (Optional)',
        contactPlaceholder: 'e.g. yourname@gmail.com or +91...',
        sendingBtn: 'Sending...',
        sendBtn: 'Send to Developer',
      },
      blockedModal: {
        title: 'Blocked Users',
        emptyState: 'You have not blocked anyone yet',
        unblockBtn: 'Unblock',
        closeBtn: 'Close',
      },
      accountClosureModal: {
        stepChoiceTitle: 'Deactivate or Delete Account',
        stepDeactivateTitle: 'Temporarily Deactivate Account',
        stepDeleteDurationTitle: 'Permanently Delete Account',
        stepDeleteConfirmTitle: 'Confirm Account Deletion',
        pendingDeletionNotice: 'Your account is scheduled for deletion. You can cancel it now.',
        stopDeletionBtn: 'Cancel Deletion',
        deactivateBtn: 'Temporarily Deactivate Account',
        deactivateCardDesc:
          'Your profile, reels, and stories will be hidden from others. Everything turns back on as soon as you log in again.',
        deletePermanentBtn: 'Permanently Delete Account',
        deleteCardDesc:
          'Choose 7 or 30 days. After the chosen date, your entire account and data will be permanently deleted.',
        closeBtn: 'Close',
        deactivateFullNotice:
          'Your profile, reels, and stories will stop showing to others. Whenever you log back in, your account will be restored just as before.',
        deactivatingBtn: 'Deactivating account...',
        deactivateFailedError: 'Could not deactivate account. Please try again.',
        goBackBtn: 'Go Back',
        chooseDaysPrompt: 'Choose how many days before your account is permanently deleted:',
        deleteIn7Days: 'Delete in 7 days',
        deleteIn30Days: 'Delete in 30 days',
        deleteTargetConfirmText: (formattedDate) =>
          `Your account will be permanently deleted on ${formattedDate}. Your profile, reels, posts, stories, and followers will be removed. You can cancel this anytime before that date.`,
        googleReauthNote: 'For security, you will need to verify with Google login to proceed.',
        googleAuthError: 'Google sign-in verification did not complete. Please try again.',
        scheduleFailedError: 'Could not schedule account deletion.',
        verifyingGoogleBtn: 'Verifying Google...',
        confirmScheduleBtn: 'Yes, Schedule Deletion',
        cancelBtn: 'Cancel',
      },
    },
    reelViewer: {
      backTitle: 'Back to Feed',
      headerTitle: 'Infinity Reels',
      muteSound: 'Mute Sound',
      unmuteSound: 'Unmute Sound',
      spinTitle: 'Test Diamonds',
      autoHiddenLabel: '⚠️ Under Review:',
      autoHiddenDesc: 'This video is hidden from public discovery after receiving 7 or more reports.',
      loginBtn: 'Log In',
      likeAction: 'like',
      followAction: 'follow',
      guestActionAlert: (action) => `Please log in to ${action} reels!`,
      guestSaveAlert: 'Please log in to save reels',
      guestCommentAlert: 'Please log in to comment',
      guestMoreActionAlert: 'Please log in',
      likeBtnTitle: 'Like',
      commentBtnTitle: 'Comment',
      shareBtnTitle: 'Share',
      saveBtnTitle: 'Save',
      moreBtnTitle: 'More Options',
      originalAudio: 'Original Audio',
      followBtn: 'Follow',
      followingBtn: 'Following',
      commentsHeader: (count) => `Comments (${count})`,
      safeModeration: 'Safe Moderation',
      noCommentsYet: 'No comments yet. Be the first to comment!',
      guestCommentPrompt: 'Please log in to post a comment.',
      blockedCommentNotice: 'You cannot comment on this user',
      quickLabel: 'Quick:',
      listeningSpeakNow: 'Listening... Speak now',
      doneBtn: 'Done ✓',
      commentPlaceholder: 'Write a comment or 🎙️ speak to type...',
      postBtn: 'Post',
      abuseFilteredNotice: '🛡️ Filtered abusive language',
      micPermissionNotice: '⚠️ Microphone permission required for voice typing',
      voiceFallbackNotice: '🎙️ Voice suggestion added!',
      voiceAddedNotice: '🎙️ Voice suggestion added!',
      replyBtn: 'Reply',
      replyingToBanner: (username) => `Replying to @${username}`,
      replyPlaceholder: (username) => `Reply to @${username}...`,
      viewRepliesBtn: (count) => `View replies (${count})`,
      hideRepliesBtn: 'Hide replies',
      deleteCommentBtn: 'Delete',
      reportCommentBtn: 'Report',
      commentDeletedNotice: 'Comment deleted',
      commentReportedNotice: 'Comment reported',
      commentReportDuplicateNotice: 'Already reported',
      loadingComments: 'Loading comments...',
      guestCommentLikeAlert: 'Please log in',
      guestCommentReplyAlert: 'Please log in',
      guestCommentDeleteAlert: 'Please log in',
      moreMenu: {
        editCaption: 'Edit Caption',
        deleteReel: 'Delete Reel',
        dislikeReel: 'Dislike Reel',
        undislikeReel: 'Remove Dislike',
        dislikedBadge: 'Disliked',
        blockCreator: 'Block',
        reportReel: 'Report Reel',
        reportsBadge: (count) => `${count} Reports`,
        copyLink: 'Copy link',
        shareTo: 'Share to...',
        cancel: 'Cancel',
      },
      editCaptionModal: {
        title: 'Edit Caption',
        placeholder: 'Write a new caption...',
        emptyError: 'Caption cannot be empty',
        saveFailedError: 'Could not save caption, please try again',
        savingBtn: 'Saving...',
        saveBtn: 'Save',
        cancelBtn: 'Cancel',
      },
      deleteReelModal: {
        title: 'Delete Reel',
        confirmText:
          'Are you sure you want to permanently delete this reel? Its likes and comments will also be removed.',
        deleteFailedError: 'Could not delete reel, please try again',
        deletingBtn: 'Deleting...',
        confirmBtn: 'Yes, Delete',
        cancelBtn: 'Cancel',
      },
      blockModal: {
        title: 'Block User',
        confirmText: (username) =>
          `Are you sure you want to block @${username}? They won't be able to see your reels, stories, or profile, and you won't see theirs.`,
        blockingBtn: 'Blocking...',
        confirmBtn: 'Yes, Block',
        cancelBtn: 'Cancel',
      },
      reportModal: {
        title: 'Report Video',
        submittedTitle: 'Report Submitted!',
        submittedDesc:
          'Your report has been recorded. Under Infinity safety rules, reels with 7 or more reports are automatically hidden from public discovery.',
        okClose: 'OK',
        selectReasonLabel: (username) => `Select reason for reporting @${username}:`,
        reasons: [
          '🚫 Spam or Misleading',
          '🔞 Adult or Inappropriate Content',
          '🤬 Hate Speech',
          '⚠️ Violence or Dangerous Activity',
          '❌ False Info or Scam',
        ],
        protectionNoteTitle: '🛡️ 7-Reports Auto-Protection:',
        protectionNoteBody: 'Once a reel receives 7 reports, it is automatically removed from public discovery.',
        cancelBtn: 'Cancel',
        submitBtn: 'Submit Report',
      },
    },
    spinModal: {
      title: 'Test Diamonds',
      subtitle: 'Test Diamonds — Try & Learn Mode',
      balanceLabel: 'Test Diamonds:',
      spinningBtn: 'Spinning Test Diamonds...',
      actionBtn: 'Try Test Diamonds',
      wonTitle: 'Test Diamonds! 🎉',
      wonMessage: (amount) => `Congratulations! You won 💎 ${amount} Test Diamonds!`,
      explanationNote: '💎 Real diamonds are coming soon! Until then, use test diamonds to try and learn.',
      collectBtn: (amount) => `Collect 💎 ${amount} Test Diamonds`,
    },
    toasts: {
      spinWinTitle: 'Test Diamonds! 🎉',
      spinWinDesc: (win) => `Congratulations! You won 💎 ${win} Test Diamonds!`,
      referralTitle: 'Invite Successful!',
      referralDesc: (count, milestoneNote) =>
        `Successful referrals: ${count}. You earned 💎 +10 Test Diamonds!${milestoneNote}`,
      blueTickUnlockedNote: ' 🔵 Blue Tick Verified Badge Unlocked!',
      goldenThemeUnlockedNote: ' 👑 Royal Gold VIP Theme Unlocked!',
      logoutTitle: 'Logged Out',
      logoutDesc: 'You have been logged out successfully.',
      likeLoginTitle: 'Log In Required',
      likeLoginDesc: 'Please log in first to like reels.',
      saveLoginTitle: 'Log In Required',
      saveLoginDesc: 'Please log in to save reels.',
      savedTitle: 'Saved',
      unsavedTitle: 'Removed from Saved',
      savedDesc: 'Reel saved to your account.',
      unsavedDesc: 'Reel removed from your saved list.',
      followLoginTitle: 'Log In Required',
      followLoginDesc: 'Please log in first to follow creators.',
      followTitle: 'Followed',
      unfollowTitle: 'Unfollowed',
      followDesc: (username) => `You are now following @${username}`,
      unfollowDesc: (username) => `Unfollowed @${username}`,
      commentLoginTitle: 'Log In Required',
      commentLoginDesc: 'Please log in to comment.',
      commentBlockedTitle: 'Cannot Comment',
      commentBlockedDesc: 'You cannot comment on this user.',
      commentPostedTitle: 'Comment Posted',
      commentPostedDesc: (username) => `Added comment to @${username}'s reel`,
      reportSafetyTitle: 'Community Safety 🛡️',
      reportSafetyDesc: 'This video was automatically hidden after receiving 7+ reports.',
      reportSavedTitle: 'Report Submitted',
      reportSavedDesc: 'Your report has been saved securely.',
      guestActiveTitle: 'Guest Mode Active! 👀',
      guestActiveDesc: 'You can watch reels without logging in. Log in from Profile to like or comment.',
      publishedTitle: 'Published! 🚀',
      publishedDesc: (format) => `Your media has been posted as a ${format}.`,
      storyLoginDesc: 'Please log in first to post a story.',
      captionOnlyOwnError: 'You can only edit captions on your own reels',
      captionEmptyError: 'Caption cannot be empty',
      captionSavedTitle: 'Caption Saved ✓',
      captionSavedDesc: 'Your new reel caption has been saved.',
      captionSaveError: 'Could not save caption, please try again',
      reelDeletedTitle: 'Reel Deleted',
      reelDeletedDesc: 'Your reel, likes, and comments have been permanently removed.',
      reelDeleteError: 'Could not delete reel, please try again',
      deactivatedTitle: 'Account Deactivated',
      deactivatedDesc: 'Your account is temporarily deactivated. Log back in anytime to restore it.',
      deletionScheduledTitle: 'Account Deletion Scheduled',
      deletionScheduledDesc: (days) =>
        `Your account will be permanently deleted in ${days} days. You can cancel deletion anytime before then.`,
      accountSafeTitle: 'Account Safe',
      accountSafeDesc: 'Your account is safe and active.',
      blockedTitle: 'Blocked',
      blockedDesc: (username) => `@${username} has been blocked.`,
      blockErrorDesc: 'Could not block user.',
      unblockedTitle: 'Unblocked',
      unblockedDesc: (username) => `@${username} has been unblocked.`,
      unblockErrorDesc: 'Could not unblock user.',
      welcomeTitle: 'Welcome!',
      welcomeDesc: (name) => `Hello ${name}! Your account is ready.`,
      profileEditLoginDesc: 'Please log in to edit your profile.',
      profileUpdatedTitle: 'Profile Updated',
      profileUpdatedDesc: 'Your profile has been saved to Firebase.',
      profileSaveError: 'Could not save profile changes.',
    },
  },
};
