import type { ServiceCategoryId } from './categories';
import type { QueueTokenStatus } from '../services/types';

export type SupportedLanguage = 'en' | 'hi';

export interface LanguageMetadata {
  code: SupportedLanguage;
  nativeLabel: string;
  englishLabel: string;
  speechLocale: string;
}

/**
 * Scalable registry of supported SmartQ languages.
 * Additional Indian languages (e.g., Marathi `mr`) can be registered here
 * alongside a matching dictionary entry in `TRANSLATIONS`.
 */
export const SUPPORTED_LANGUAGES: readonly LanguageMetadata[] = [
  {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    speechLocale: 'en-IN',
  },
  {
    code: 'hi',
    nativeLabel: 'हिंदी',
    englishLabel: 'Hindi',
    speechLocale: 'hi-IN',
  },
] as const;

export function normalizeLanguageCode(value: unknown): SupportedLanguage {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'hi' || lower.startsWith('hi-')) return 'hi';
  }
  return 'en';
}

const EN_TRANSLATIONS = {
  // Navigation
  'nav.discover': 'Discover',
  'nav.modules': 'Modules',
  'nav.platform': 'Platform',
  'nav.home': 'Home',
  'nav.explore': 'Explore',
  'nav.myTokens': 'My Tokens',
  'nav.myOrders': 'My Orders',
  'nav.myHistory': 'My History',
  'nav.notifications': 'Notifications',
  'nav.staff': 'Staff Workspace',
  'nav.business': 'Business & Staff',
  'nav.admin': 'Admin',
  'nav.health': 'System Health',
  'nav.account': 'Account',
  'nav.signIn': 'Sign In',
  'nav.languageToggle': 'हिंदी',
  'nav.languageToggleAria': 'Switch language to Hindi',

  // Homepage
  'home.heroTitle': 'Find a Shop. Scan a QR. Speak Your Language. Skip the Queue.',
  'home.heroSubtitle':
    'Discover nearby Bhopal hospitals, salons, groceries, and local services — book digital tokens and track your live turn effortlessly.',
  'home.title': 'Find Local Services in Bhopal',
  'home.description':
    'Explore nearby hospitals, salons, groceries, utilities, and local businesses without signing in.',
  'home.liveMapCta': 'Bhopal Live Map',
  'home.searchPlaceholder': 'Search hospitals, salons, banks, or localities in Bhopal...',
  'home.searchCta': 'Explore',
  'home.howTitle': 'How SmartQ Works',
  'home.howSubtitle': 'Three simple steps from finding a shop to walking straight to the counter.',
  'home.step1Title': '1. Find a Shop or Scan QR',
  'home.step1Desc':
    'Explore nearby Bhopal businesses, browse the live map, or scan a shop entrance QR poster.',
  'home.step2Title': '2. Book by Tap or Voice',
  'home.step2Desc':
    'Pick a service to book your digital token — or ask the Voice Assistant in Hindi, Hinglish, or English.',
  'home.step3Title': '3. Track & Skip the Wait',
  'home.step3Desc':
    'Follow live queue updates and estimated wait times on your digital pass until your turn is called.',
  'home.categoriesTitle': 'Service Categories',
  'home.categoriesSubtitle': 'Choose a category to browse nearby Bhopal listings.',
  'home.viewAll': 'View all',
  'home.nearbyTitle': 'Nearby Services',
  'home.nearbySubtitle': 'Live listings near {location}.',
  'home.openExplore': 'Open Explore',
  'home.emptyNearby':
    'No active businesses are published in Supabase yet. Once businesses are added, they will appear here automatically.',
  'home.accountBannerAuthTitle': 'Manage Your SmartQ Account',
  'home.accountBannerGuestTitle': 'Own a Business or Track Your Tokens?',
  'home.accountBannerAuthDesc': 'View your profile role or open your permitted workspaces.',
  'home.accountBannerGuestDesc': 'Sign in or create a Customer or Business Owner account anytime.',
  'home.signInSignUp': 'Sign In / Sign Up',

  // Explore
  'explore.title': 'Explore Bhopal Services',
  'explore.description':
    'Search verified local businesses, filter by Bhopal locality and radius, or switch to the Bhopal Live Service Map.',
  'explore.listView': 'List View',
  'explore.mapView': 'Map View',
  'explore.searchPlaceholder': 'Search business name, locality (e.g. MP Nagar), or service...',
  'explore.searchButton': 'Search',
  'explore.radiusLabel': 'Radius:',
  'explore.radiusAll': 'All',
  'explore.radiusNeedsLocation': 'Select a locality or enable GPS to apply distance radius.',
  'explore.categoriesLabel': 'Service Categories',
  'explore.allCategories': 'All Categories',
  'explore.healthcareFocus': 'Healthcare Focus:',
  'explore.allHealthcare': 'All Healthcare',
  'explore.hospitalsOnly': 'Hospitals',
  'explore.resetFilters': 'Reset All Filters',
  'explore.previous': 'Previous',
  'explore.next': 'Next',
  'explore.loading': 'Loading businesses...',
  'explore.noResultsTitle': 'No matching businesses found',

  // Shop / Business Profile Booking
  'shop.backToExplore': 'Back to Explore',
  'shop.qrCheckinBanner':
    "Opened via Shop QR check-in. Select a service below to join today's digital queue.",
  'shop.joinQueueTitle': "Join Today's Queue",
  'shop.joinQueueSubtitle': 'Book a live digital token and track your turn in real time.',
  'shop.statusOpen': 'Booking Open',
  'shop.statusPaused': 'Queue Paused',
  'shop.statusDisabled': 'Booking Disabled',
  'shop.disabledTitle': 'Digital token booking is disabled',
  'shop.disabledDesc': 'This business has not enabled SmartQ digital queue booking at this time.',
  'shop.pausedTitle': 'Queue is currently paused',
  'shop.pausedDesc':
    'New token check-ins are temporarily paused by the business operator. Please check back in a few minutes.',
  'shop.signInToBookTitle': 'Sign in to book a token',
  'shop.signInToBookDesc':
    'Sign in or create a Customer account to receive your live queue token and verification QR code.',
  'shop.signInToBookCta': 'Sign In to Book',
  'shop.alreadyHasTokenTitle': 'You already have an active token today ({token})',
  'shop.viewMyToken': 'View My Token',
  'shop.selectService': 'Select Service',
  'shop.selectCounter': 'Counter Preference (Optional)',
  'shop.anyCounter': 'Any available counter',
  'shop.bookTokenCta': 'Book Token',
  'shop.bookingTokenCta': 'Booking Token...',

  // My Tokens
  'tokens.title': 'My Tokens',
  'tokens.description':
    'Track your live queue position, estimated wait time, Now Serving updates, and Token QR code in real time.',
  'tokens.enableAlerts': 'Enable Call Alerts',
  'tokens.alertsOn': 'Call Alerts On',
  'tokens.alertsBlocked': 'Alerts Blocked',
  'tokens.refresh': 'Refresh',
  'tokens.activeHeading': 'Active Tokens',
  'tokens.pastHeading': 'Past Tokens',
  'tokens.emptyTitle': 'No active tokens right now',
  'tokens.emptyDesc':
    'Explore Bhopal services or scan a Shop QR code to book your digital queue token.',
  'tokens.exploreServices': 'Explore Services',
  'tokens.yourTurn': 'It is your turn!',
  'tokens.finalCall': 'Final Call (Recalled):',
  'tokens.headToCounter': 'Please head to {counter} and show your Token QR code.',
  'tokens.pausedNotice':
    'This business has temporarily paused its queue. Your token spot is preserved.',
  'tokens.labelToken': 'Token',
  'tokens.labelStatus': 'Status',
  'tokens.labelNowServing': 'Now Serving',
  'tokens.labelAhead': 'Ahead of You',
  'tokens.labelEta': 'Estimated Wait',
  'tokens.labelTurnTime': 'Est. Turn Time',
  'tokens.nextUp': 'Next up',
  'tokens.now': 'Now',
  'tokens.etaEstimateMinutes': '~{minutes} min',
  'tokens.etaAroundTime': '~{time}',
  'tokens.etaUnavailable': 'Unavailable',
  'tokens.etaPaused': 'Paused',
  'tokens.etaNoCounters': 'No active counter',
  'tokens.etaDisclaimer':
    'Estimated wait is an approximation only (not guaranteed) and may change as queue speed varies.',
  'tokens.etaBasisHistorical':
    'Estimate based on recent service pace (~{minutes} min/turn) across {counters} active counter(s). Not guaranteed.',
  'tokens.etaBasisService':
    'Estimate based on service duration (~{minutes} min/turn) across {counters} active counter(s). Not guaranteed.',
  'tokens.etaBasisDefault':
    'Estimate based on standard queue pace (~{minutes} min/turn) across {counters} active counter(s). Not guaranteed.',
  'tokens.etaPausedDetail':
    'Queue is paused right now. Your spot is saved and your wait estimate will resume once service restarts.',
  'tokens.etaNoCountersDetail':
    'No counters are active right now. Your wait estimate will appear automatically once a counter opens.',
  'tokens.etaUnavailableDetail':
    'Live wait estimate is temporarily unavailable. Tap Refresh to check again.',
  'tokens.etaServingNow': 'Your turn is currently in progress at {counter}.',
  'tokens.realtimeSynced': 'Live ETA synced',
  'tokens.realtimeConnecting': 'Connecting live ETA...',
  'tokens.realtimeDisconnected':
    'Live updates were interrupted. Showing last synced ETA — tap Refresh to sync now.',
  'tokens.loadingTokens': 'Loading your live tokens and estimated wait times...',
  'tokens.cancelToken': 'Cancel Token',
  'tokens.confirmCancelPrompt': 'Cancel this token?',
  'tokens.confirmCancelYes': 'Yes, Cancel Token',
  'tokens.keepToken': 'Keep Token',
  'tokens.counterQrLabel': 'Counter Verification QR',
  'tokens.noPastTokens': 'No past tokens recorded yet.',

  // Token Statuses
  'tokenStatus.waiting': 'Waiting',
  'tokenStatus.called': 'Called',
  'tokenStatus.serving': 'Serving',
  'tokenStatus.recalled': 'Recalled',
  'tokenStatus.completed': 'Completed',
  'tokenStatus.cancelled': 'Cancelled',
  'tokenStatus.no_show': 'No Show',

  // Voice Assistant
  'voice.launcherLabel': 'Voice Assistant',
  'voice.title': 'SmartQ Voice Assistant',
  'voice.subtitle': 'Speak or type in English, Hindi, or Hinglish.',
  'voice.welcome':
    'Hello! Ask me to find nearby salons, hospitals, or shops, check your live token status, book a token, or cancel an active token.',
  'voice.listening': 'Listening ({locale})... Speak now.',
  'voice.tapMicHint': 'Tap Mic to speak or type below',
  'voice.inputPlaceholder': 'Type or speak: "Nearby clinic", "My token", "Book salon"...',
  'voice.send': 'Send',
  'voice.micUnsupported':
    'Voice microphone is not supported in this browser. You can use the text box and tap buttons below.',
  'voice.micDenied':
    'Microphone permission was blocked. You can still type your request or use the quick buttons below.',
  'voice.muteVoice': 'Mute spoken replies',
  'voice.unmuteVoice': 'Enable spoken replies',
  'voice.confirmBookingTitle': 'Confirm Token Booking',
  'voice.confirmBookingPrompt':
    'Book a live queue token at {shop}? Say "Yes" or tap Confirm below.',
  'voice.confirmCancelTitle': 'Confirm Token Cancellation',
  'voice.confirmCancelPrompt':
    'Cancel your active token {token} at {shop}? Say "Yes" or tap Confirm below.',
  'voice.confirmYesBtn': 'Yes, Confirm',
  'voice.confirmNoBtn': 'No, Cancel',
  'voice.cancelledAction': 'Okay, no action was taken.',
  'voice.signInRequired': 'Please sign in first to check, book, or cancel queue tokens.',
  'voice.signInCta': 'Go to Sign In',
  'voice.supabaseNotConnected':
    'Supabase is not connected yet, so live businesses and queue actions are unavailable right now.',
  'voice.openShop': 'Open Shop',
  'voice.bookThisShop': 'Book Token',
  'voice.openMyTokens': 'Open My Tokens',
  'voice.quickHospital': 'Nearby Hospital',
  'voice.quickSalon': 'Nearby Salon',
  'voice.quickMyToken': 'My Token Status',
  'voice.quickCancelToken': 'Cancel My Token',

  // Phase 13: Senior Citizen Priority Queue
  'priority.optionLabel': 'Request Senior Citizen Priority Assistance (Optional)',
  'priority.optionDesc':
    'For senior citizens or visitors needing priority queue assistance. No age proof or extra personal details are collected online.',
  'priority.policyNote':
    'Fair policy: up to {ratio} priority token(s) are served before 1 normal token when both queues are waiting, so everyone moves fairly.',
  'priority.badge': 'Senior Priority',
  'priority.normalLabel': 'Standard Queue',
  'priority.disabledNote': 'Priority queue assistance is not enabled at this business.',

  // Phase 14: Customer Booking & Order History
  'history.title': 'My History',
  'history.description':
    'Review your previous queue bookings, token statuses, priority visits, and pickup orders with Digital Bills.',
  'history.tabBookings': 'Queue Bookings',
  'history.tabOrders': 'Orders & Bills',
  'history.searchPlaceholder': 'Search by shop name, token, service, or bill #...',
  'history.filterAll': 'All',
  'history.filterWaiting': 'Waiting',
  'history.filterCompleted': 'Completed',
  'history.filterCancelled': 'Cancelled',
  'history.filterNoShow': 'No-Show',
  'history.dateAll': 'All Dates',
  'history.dateToday': 'Today',
  'history.date7Days': 'Last 7 Days',
  'history.date30Days': 'Last 30 Days',
  'history.emptyBookingsTitle': 'No matching queue bookings found',
  'history.emptyBookingsDesc':
    'Your past and active SmartQ queue tokens will appear here automatically.',
  'history.emptyOrdersTitle': 'No matching orders found',
  'history.emptyOrdersDesc':
    'Orders placed at SmartQ retail and food shops appear here with downloadable Digital Bills.',
  'history.loadMore': 'Load More',
  'history.loadingMore': 'Loading more...',
  'history.showingCount': 'Showing {shown} of {total} records',
  'history.serviceLabel': 'Service',
  'history.counterLabel': 'Counter',
  'history.completedAtLabel': 'Completed',
  'history.bookedAtLabel': 'Booked',
  'history.reasonLabel': 'Note',
  'history.businessUnavailable': 'Business no longer listed',
  'history.openBill': 'Digital Bill',
  'history.loading': 'Loading your activity history...',

  // Phase 15: Public Live Now Serving Display
  'liveDisplay.openButton': 'Live Now Serving Screen',
  'liveDisplay.title': 'Live Now Serving',
  'liveDisplay.subtitle': 'Public queue status — no login required.',
  'liveDisplay.nowServing': 'Now Serving',
  'liveDisplay.lastCalled': 'Recently Called',
  'liveDisplay.waitingCount': 'Waiting in Queue',
  'liveDisplay.approxWait': 'Approx. Wait',
  'liveDisplay.countersHeading': 'Counter Status',
  'liveDisplay.counterServing': 'Serving',
  'liveDisplay.counterLastCalled': 'Last Called',
  'liveDisplay.noCounters': 'No active counters configured yet.',
  'liveDisplay.lastUpdated': 'Updated',
  'liveDisplay.queueOpen': 'Queue Open',
  'liveDisplay.queuePaused': 'Queue Paused',
  'liveDisplay.counterOpen': 'Active',
  'liveDisplay.counterInactive': 'Paused / Closed',
  'liveDisplay.noTokenActive': 'Waiting for next call',
  'liveDisplay.notFoundTitle': 'Live Display Not Found',
  'liveDisplay.notFoundDesc': 'We could not find an active business for this live display link.',
  'liveDisplay.disabledTitle': 'Public Live Display Is Disabled',
  'liveDisplay.disabledDesc':
    'This business has turned off public queue display visibility in its privacy settings.',
  'liveDisplay.privacyFooter':
    'Only anonymized token numbers are shown. No personal customer details are displayed.',
  'liveDisplay.estimateNote':
    'Approximate wait time is an estimate only and may change based on service duration.',
  'liveDisplay.bookOnline': 'Book a Token',
  'liveDisplay.synced': 'Live updates connected',
  'liveDisplay.disconnected':
    'Live display updates were interrupted. Tap Refresh to sync current token numbers.',

  // Phase 16: Notification Centre & Web Push
  'notifications.title': 'Notifications',
  'notifications.description':
    'Live queue alerts, ETA turn reminders, order updates, and operational notices for your SmartQ account.',
  'notifications.bellAria': 'Open notifications ({count} unread)',
  'notifications.unreadBadge': '{count} unread',
  'notifications.allCaughtUp': 'All caught up',
  'notifications.markRead': 'Mark read',
  'notifications.markAllRead': 'Mark all as read',
  'notifications.markingAllRead': 'Updating...',
  'notifications.viewAll': 'View all notifications',
  'notifications.managePrefs': 'Notification Settings',
  'notifications.refresh': 'Refresh',
  'notifications.filterAll': 'All',
  'notifications.filterUnread': 'Unread',
  'notifications.filterQueue': 'Queue & ETA',
  'notifications.filterPriority': 'Priority',
  'notifications.filterOrders': 'Orders',
  'notifications.filterOwner': 'Business Alerts',
  'notifications.filterStaff': 'Counter & Staff',
  'notifications.filterSecurity': 'Security',
  'notifications.emptyTitle': 'No notifications yet',
  'notifications.emptyDesc':
    'Real updates for your queue tokens, ETA changes, orders, or counter operations will appear here automatically.',
  'notifications.emptyUnreadTitle': 'No unread notifications',
  'notifications.emptyUnreadDesc': 'You have reviewed all recent SmartQ notifications.',
  'notifications.loading': 'Loading notifications...',
  'notifications.loadMore': 'Load More',
  'notifications.loadingMore': 'Loading more...',
  'notifications.realtimeSynced': 'Live alerts active',
  'notifications.realtimeDisconnected':
    'Live notification stream paused. Tap Refresh to check for new alerts.',
  'notifications.openAction': 'Open',
  'notifications.migrationPendingTitle': 'Notification tables not yet applied in Supabase',
  'notifications.migrationPendingDesc':
    'The Phase 16 SQL migration (supabase/migrations/20261128_phase16_push_notification_system.sql) has not been executed in your Supabase project yet. Apply the migration to enable persisted notifications and push subscriptions.',
  'notifications.dropdownTitle': 'Recent Notifications',
  'notifications.category.queue': 'Queue',
  'notifications.category.eta': 'ETA Alert',
  'notifications.category.priority': 'Senior Priority',
  'notifications.category.order': 'Order',
  'notifications.category.staff': 'Staff Counter',
  'notifications.category.owner': 'Business',
  'notifications.category.security': 'Essential',
  'notifications.category.promotional': 'Updates',

  // Phase 16: Notification Preferences & Browser Push
  'pushPrefs.title': 'Notification & Push Preferences',
  'pushPrefs.description':
    'Choose which SmartQ alerts you receive in-app and manage browser push notifications for this device.',
  'pushPrefs.queueTitle': 'Queue & Priority Updates',
  'pushPrefs.queueDesc':
    'Booking confirmations, token called/recalled alerts, Senior Priority updates, and cancellations.',
  'pushPrefs.etaTitle': 'Live ETA & Turn-Approaching Alerts',
  'pushPrefs.etaDesc':
    'Alerts when your turn is next, when the queue pauses/resumes, or when wait estimates increase significantly.',
  'pushPrefs.orderTitle': 'Order & Payment Updates',
  'pushPrefs.orderDesc':
    'Order confirmations, preparation, ready-for-pickup notices, and payment status changes.',
  'pushPrefs.promoTitle': 'Promotional & Local Announcements',
  'pushPrefs.promoDesc':
    'Optional non-essential SmartQ updates and local business announcements (off by default).',
  'pushPrefs.securityNotice':
    'Essential account and security notifications cannot be disabled to keep your SmartQ account protected.',
  'pushPrefs.browserPushHeading': 'Browser Push Notifications',
  'pushPrefs.explainTitle': 'Why enable browser push?',
  'pushPrefs.explainDesc':
    'Receive instant token call, turn-approaching, order ready, and counter alerts even when SmartQ is in a background tab. Permission is only requested when you tap Enable below.',
  'pushPrefs.enablePush': 'Enable Browser Push',
  'pushPrefs.enablingPush': 'Enabling...',
  'pushPrefs.disablePush': 'Disable Browser Push',
  'pushPrefs.disablingPush': 'Disabling...',
  'pushPrefs.sendTestPush': 'Send Test Push',
  'pushPrefs.sendingTestPush': 'Sending test...',
  'pushPrefs.savePrefs': 'Save Preferences',
  'pushPrefs.savingPrefs': 'Saving...',
  'pushPrefs.savedToast': 'Notification preferences saved.',
  'pushPrefs.unsupportedMsg':
    'Browser push notifications are not supported in this browser or context. You will continue receiving all real-time alerts inside the Notification Centre.',
  'pushPrefs.deniedMsg':
    'Browser notification permission is currently blocked. To re-enable push alerts, allow notifications for this site in your browser settings and reload.',
  'pushPrefs.vapidMissingMsg':
    'Server Web Push credentials (VAPID keys & Supabase service role) are not configured on this deployment yet. In-app Realtime notifications remain fully available once the Phase 16 SQL migration is applied.',
  'pushPrefs.statusBrowser': 'Browser Support',
  'pushPrefs.statusPermission': 'Permission',
  'pushPrefs.statusDeviceSub': 'This Device',
  'pushPrefs.statusServerPush': 'Push Server (VAPID)',
  'pushPrefs.subscribed': 'Subscribed',
  'pushPrefs.notSubscribed': 'Not subscribed',
  'pushPrefs.configured': 'Configured',
  'pushPrefs.notConfigured': 'Not configured',

  // Landing Header, Language & Theme Controls
  'landing.nav.aria': 'Primary landing navigation',
  'landing.nav.features': 'Features',
  'landing.nav.howItWorks': 'How It Works',
  'landing.nav.forBusinesses': 'For Businesses',
  'landing.nav.showcase': 'Showcase',
  'landing.nav.explore': 'Explore',
  'landing.nav.openWorkspace': 'Open Workspace',
  'landing.nav.exploreDemo': 'Explore Demo',
  'landing.controls.languageAria': 'Select display language',
  'landing.controls.themeAria': 'Select visual theme',
  'landing.theme.light': 'Emerald Luxe',
  'landing.theme.dark': 'Obsidian Noir',
  'landing.theme.heritage': 'Bharat Heritage',
  'landing.theme.lightTitle': 'Emerald Luxe Theme',
  'landing.theme.darkTitle': 'Obsidian Noir Theme',
  'landing.theme.heritageTitle': 'Bharat Heritage Theme',

  // Landing Hero
  'landing.hero.eyebrow': 'SmartQ 2.0 · Local Queue & Service Platform',
  'landing.hero.headline': 'Skip the Wait. Live Smarter.',
  'landing.hero.description':
    'Discover nearby clinics, salons, pharmacies, and local service centers across Bhopal. Book a digital queue token in seconds, track live wait times, and arrive right when it is your turn.',

  // Landing Introduction
  'landing.intro.eyebrow': 'Introduction',
  'landing.intro.title': 'Everything Local. One Smart Platform.',
  'landing.intro.description':
    'SmartQ connects everyday customers with neighborhood businesses through real-time digital queues, clear wait estimates, and organized counter workflows—replacing crowded waiting rooms and uncertain walk-ins with calm, predictable visits.',
  'landing.intro.card1Eyebrow': 'For Visitors & Families',
  'landing.intro.card1Title': 'Arrive on time, never early',
  'landing.intro.card1Desc':
    'Check nearby services, reserve a digital token from home, and receive live turn updates in English or Hindi.',
  'landing.intro.card2Eyebrow': 'For Local Businesses',
  'landing.intro.card2Title': 'Calm front-desk operations',
  'landing.intro.card2Desc':
    'Manage counters, Senior Citizen Priority, QR check-ins, and product orders from one synchronized workspace.',
  'landing.intro.card3Eyebrow': 'For Waiting Rooms',
  'landing.intro.card3Title': 'Transparent live displays',
  'landing.intro.card3Desc':
    'Pair printable entrance QR posters with public Now Serving screens so walk-in and remote visitors stay aligned.',

  // Landing Features (10)
  'landing.features.eyebrow': 'Explore Features',
  'landing.features.title': 'Thoughtful tools for customers, owners, and counter staff',
  'landing.features.description':
    'Every capability in SmartQ is built around real neighborhood queues—from discovery and priority fairness to digital billing and bilingual accessibility.',
  'landing.features.f1Title': 'Nearby Business Discovery',
  'landing.features.f1Desc':
    'Find verified clinics, salons, pharmacies, and service centers by locality, category, or interactive map.',
  'landing.features.f2Title': 'Digital Queue Booking',
  'landing.features.f2Desc':
    'Reserve your place in line from your phone before leaving home without crowded waiting rooms.',
  'landing.features.f3Title': 'Intelligent Live ETA',
  'landing.features.f3Desc':
    'Real-time wait estimates calculated from active counters, queue length, and average service time.',
  'landing.features.f4Title': 'Senior Citizen Priority Queue',
  'landing.features.f4Desc':
    'Respectful priority turn balancing ensures senior visitors are served smoothly and fairly.',
  'landing.features.f5Title': 'QR-Based Access',
  'landing.features.f5Desc':
    'Scan a shop entrance QR to open its profile immediately, and verify check-in with your token QR.',
  'landing.features.f6Title': 'Public Live Queue Display',
  'landing.features.f6Desc':
    'Dedicated full-screen Now Serving boards keep waiting rooms informed on any TV or tablet.',
  'landing.features.f7Title': 'Business Management',
  'landing.features.f7Desc':
    'Configure services, counters, opening hours, queue pause controls, and printable shop QR posters.',
  'landing.features.f8Title': 'Staff Workspace',
  'landing.features.f8Desc':
    'Focused counter operator screens let front-desk staff call, recall, and complete tokens rapidly.',
  'landing.features.f9Title': 'Products, Orders and Digital Bills',
  'landing.features.f9Desc':
    'Browse in-stock shop items, place pay-at-shop orders, and download clean PDF digital bills.',
  'landing.features.f10Title': 'Hindi and English Support',
  'landing.features.f10Desc':
    'Switch seamlessly between English and conversational Hindi across menus, alerts, and voice search.',

  // Landing How SmartQ Works
  'landing.how.eyebrow': 'How SmartQ Works',
  'landing.how.title': 'Three calm steps from search to service',
  'landing.how.description':
    'No complicated setup. Visitors can discover open services, claim a token, and time their arrival in under a minute.',
  'landing.how.s1Title': 'Discover a nearby service',
  'landing.how.s1Desc':
    'Search across Bhopal localities or open the interactive map to see nearby businesses, services, and current queue status.',
  'landing.how.s2Title': 'Book a digital token',
  'landing.how.s2Desc':
    'Choose the right service counter, select Senior Citizen Priority when eligible, and receive an instant QR queue pass.',
  'landing.how.s3Title': 'Track your turn and visit at the right time',
  'landing.how.s3Desc':
    'Follow live queue progress and smart ETA updates from anywhere, then walk in just as your token is called.',

  // Landing For Businesses
  'landing.business.eyebrow': 'For Businesses & Staff',
  'landing.business.title': 'Run organized queues without front-desk chaos',
  'landing.business.description':
    'Built for local clinics, pharmacies, salons, diagnostics labs, and service offices. Give owners complete configuration control and equip staff with a focused counter console.',
  'landing.business.registerCta': 'Register Your Business',
  'landing.business.ownerDemoCta': 'Try Owner Demo',
  'landing.business.b1Title': 'Manage counters',
  'landing.business.b1Desc':
    'Open, pause, or route multiple service counters in real time to match front-desk staffing.',
  'landing.business.b2Title': 'Organize queues',
  'landing.business.b2Desc':
    'Call next, recall visitors, manage no-show grace windows, and balance Senior Priority turns automatically.',
  'landing.business.b3Title': 'Track customers',
  'landing.business.b3Desc':
    'Verify arriving visitors with instant token QR scans or secret codes for clear, orderly check-ins.',
  'landing.business.b4Title': 'Manage services and products',
  'landing.business.b4Desc':
    'Keep service durations, shop catalogues, stock availability, and incoming orders updated in one place.',
  'landing.business.b5Title': 'View live queue activity',
  'landing.business.b5Desc':
    'Monitor active waiting volume, completed turns, and synchronized public lobby display boards.',

  // Landing Vision
  'landing.vision.eyebrow': 'Our Vision',
  'landing.vision.title': 'Built Bhopal-first, designed to scale across Madhya Pradesh and beyond',
  'landing.vision.p1':
    'SmartQ begins right in the neighborhoods of Bhopal—from MP Nagar, Arera Colony, and New Market to Kolar Road and Habibganj—making everyday visits to clinics, pharmacies, salons, and civic offices effortless for every household.',
  'landing.vision.p2':
    'Our long-term vision is a calm, connected local service network across Madhya Pradesh and India where independent businesses get enterprise-grade queue clarity without losing their personal neighborhood touch.',
  'landing.vision.point1': 'Bhopal locality mapping and bilingual Hindi / English accessibility',
  'landing.vision.point2': 'Senior Citizen Priority built into the core queue experience',
  'landing.vision.point3': 'Verified listings and transparent data governance',
  'landing.vision.imgAlt':
    "Morning light along contemporary neighborhood storefronts overlooking Bhopal's Upper Lake",
  'landing.vision.fallbackTitle': 'Bhopal First · Madhya Pradesh',
  'landing.vision.fallbackDesc':
    'Connecting everyday neighborhood services with dignified digital queues.',

  // Landing Final CTA
  'landing.cta.title': 'Your Time Matters. Start with SmartQ.',
  'landing.cta.description':
    'Create your free Customer or Business Owner account in seconds, or explore a real live demo session right now.',
  'landing.cta.getStarted': 'Get Started',

  // Landing Footer & Legal
  'landing.footer.tagline':
    'Local service discovery, live digital queues, and counter management built for Bhopal, Madhya Pradesh.',
  'landing.footer.colCustomer': 'Explore & Customer',
  'landing.footer.exploreServices': 'Explore Services',
  'landing.footer.myTokens': 'My Tokens',
  'landing.footer.myOrdersBills': 'My Orders & Bills',
  'landing.footer.visitHistory': 'Visit History',
  'landing.footer.colWorkspaces': 'Workspaces',
  'landing.footer.businessPortal': 'Business Portal',
  'landing.footer.staffWorkspace': 'Staff Workspace',
  'landing.footer.adminGovernance': 'Admin Governance',
  'landing.footer.signInDemo': 'Sign In / Demo',
  'landing.footer.colPlatform': 'Platform & Legal',
  'landing.footer.systemHealth': 'System Health',
  'landing.footer.accountSettings': 'Account Settings',
  'landing.footer.privacyNotice': 'Privacy Notice',
  'landing.footer.termsOfUse': 'Terms of Use',
  'landing.footer.copyright': '© {year} SmartQ 2.0 · Bhopal, Madhya Pradesh',
  'landing.footer.supportNote':
    'Account support and service verification are managed directly inside SmartQ.',
  'landing.legal.privacyTitle': 'SmartQ Privacy Notice',
  'landing.legal.termsTitle': 'SmartQ Terms of Use',
  'landing.legal.privacyP1':
    'SmartQ stores account credentials, queue tokens, orders, and notification preferences in Supabase with Row-Level Security so each user and business accesses only authorized records.',
  'landing.legal.privacyP2':
    'Browser location access is optional and requested only when you choose GPS-based nearby discovery. Push notifications can be enabled or revoked anytime from your Account settings.',
  'landing.legal.termsP1':
    'Estimated wait times shown in SmartQ are live projections calculated from active counters and average service duration and may adjust as walk-ins or priority turns are served.',
  'landing.legal.termsP2':
    'Business owners are responsible for keeping their service hours, counter status, and product catalogue accurate. Demo sandbox accounts are intended strictly for evaluating SmartQ workflows.',
  'landing.legal.close': 'Close',
  'landing.legal.closeAria': 'Close dialog',

  // Smartphone Showcase
  'landing.phone.liveData': 'Live data',
  'landing.phone.visualPreview': 'Visual preview',
  'landing.phone.s1Title': 'Nearby Business Discovery',
  'landing.phone.s1Subtitle': 'Find clinics, salons, and pharmacies across Bhopal',
  'landing.phone.s2Title': 'Interactive Map & Local Venues',
  'landing.phone.s2Subtitle': 'Browse open services by locality and walking distance',
  'landing.phone.s3Title': 'Queue Token Booking',
  'landing.phone.s3Subtitle': 'Select a service and Senior Priority before you leave',
  'landing.phone.s4Title': 'Live Token Tracking & ETA',
  'landing.phone.s4Subtitle': 'Follow queue position and smart wait estimates in real time',
  'landing.phone.s5Title': 'Public Now Serving Display',
  'landing.phone.s5Subtitle': 'Clear counter callouts designed for waiting-room screens',
  'landing.phone.s6Title': 'Business Queue Dashboard',
  'landing.phone.s6Subtitle': 'Manage counters, call next tokens, and fulfill shop orders',
  'landing.phone.searchPlaceholder': 'Search clinics, salons, pharmacies...',
  'landing.phone.locationTag': 'MP Nagar · Bhopal',
  'landing.phone.sortedByProximity': 'Sorted by proximity',
  'landing.phone.catHealthcare': 'Healthcare',
  'landing.phone.catPharmacy': 'Pharmacy',
  'landing.phone.catServices': 'Services',
  'landing.phone.bookableNow': 'Bookable now',
  'landing.phone.listed': 'Listed',
  'landing.phone.clinicName': 'MP Nagar Care Clinic',
  'landing.phone.clinicMeta': 'Zone II, Bhopal · 2 active counters',
  'landing.phone.queueOpenWaiting': 'Queue open · 4 waiting',
  'landing.phone.viewProfile': 'View Profile →',
  'landing.phone.chooseServiceHint': 'Choose a service counter to book your token',
  'landing.phone.opdService': 'General OPD Consultation',
  'landing.phone.opdMeta': 'Desk 1 · 12 min avg.',
  'landing.phone.diagService': 'Diagnostics & Sample Desk',
  'landing.phone.diagMeta': 'Desk 2 · 8 min avg.',
  'landing.phone.twoWaiting': '2 waiting',
  'landing.phone.seniorTitle': 'Senior Citizen Priority',
  'landing.phone.seniorMeta': 'Fair 2:1 priority turn balancing',
  'landing.phone.bookDigitalToken': 'Book Digital Token',
  'landing.phone.activePass': 'Active Queue Pass',
  'landing.phone.confirmed': 'Confirmed',
  'landing.phone.yourToken': 'Your Token',
  'landing.phone.estimatedWait': 'Estimated Wait',
  'landing.phone.serving': 'Serving',
  'landing.phone.ahead': 'Ahead',
  'landing.phone.counter': 'Counter',
  'landing.phone.desk1': 'Desk 1',
  'landing.phone.qrReady': 'Check-In QR Ready',
  'landing.phone.qrReadySub': 'Show at Desk 1 when called',
  'landing.phone.alertNote': 'Push & voice alert enabled when 1 person remains ahead.',
  'landing.phone.lobbyBoard': 'Lobby Display Board',
  'landing.phone.liveSync': 'LIVE SYNC',
  'landing.phone.desk1Opd': 'Desk 1 · OPD',
  'landing.phone.nowServing': 'Now Serving',
  'landing.phone.desk2Priority': 'Desk 2 · Priority',
  'landing.phone.seniorCitizen': 'Senior Citizen',
  'landing.phone.upNext': 'Up Next in Queue',
  'landing.phone.scanQrFooter': 'Scan shop QR at entrance to join queue from your phone',
  'landing.phone.waitingLabel': 'Waiting',
  'landing.phone.avgTurnLabel': 'Avg. Turn',
  'landing.phone.desk1Active': 'Desk 1 Active Token',
  'landing.phone.markCompleted': 'Mark Completed',
  'landing.phone.callNext': 'Call Next (A-12)',
  'landing.phone.orderSample': 'Order #SQ-204 · ₹600',
  'landing.phone.orderMeta': '2 items · Pay Later at Shop',
  'landing.phone.confirm': 'Confirm',
  'landing.phone.prevAria': 'Previous SmartQ screen',
  'landing.phone.nextAria': 'Next SmartQ screen',
  'landing.phone.previewAria': 'Preview {title}',
  'landing.phone.resumeAria': 'Resume automatic preview rotation',
  'landing.phone.pauseAria': 'Pause automatic preview rotation',

  // Live Product Showcase Section
  'landing.showcase.eyebrow': 'Live Product Showcase',
  'landing.showcase.title': 'Built for every screen in the queue journey',
  'landing.showcase.description':
    'Inspect how SmartQ coordinates customer mobile passes, front-desk counter consoles, and lobby display boards in one synchronized workflow.',
  'landing.showcase.tabsAria': 'Workflow preview mode',
  'landing.showcase.tabCustomer': 'Customer Token & ETA',
  'landing.showcase.tabBusiness': 'Business Queue Console',
  'landing.showcase.tabDisplay': 'Public Now Serving Board',
  'landing.showcase.stageCaption': 'Interactive visual preview of SmartQ workflows',
  'landing.showcase.openDirectory': 'Open Live Directory →',
  'landing.showcase.tryDemo': 'Try in Demo Mode →',
  'landing.showcase.custScreenTitle': 'Customer Live Token Screen',
  'landing.showcase.activeToken': 'Active Token',
  'landing.showcase.nowServing': 'Now Serving',
  'landing.showcase.smartEta': 'Smart ETA',
  'landing.showcase.visitorsAhead': '3 visitors ahead',
  'landing.showcase.updatesAuto': 'Updates automatically',
  'landing.showcase.qrSecretNote': 'QR secret verified at counter check-in',
  'landing.showcase.billNote': 'Linked Digital Bill ready in /orders',
  'landing.showcase.custHeading': 'Real-time clarity from booking to check-in',
  'landing.showcase.custBody':
    'Customers never guess how fast a line is moving. SmartQ computes wait estimates from active counters and average service duration, updating every device via live sync.',
  'landing.showcase.custPoint1': 'One-tap self-cancellation if plans change',
  'landing.showcase.custPoint2': 'Bilingual English & Hindi notifications and voice support',
  'landing.showcase.custPoint3': 'Printable PDF digital bills alongside shop orders',
  'landing.showcase.bizConsoleTitle': 'Owner & Staff Queue Console',
  'landing.showcase.activeDesks': 'Active Desks',
  'landing.showcase.servedToday': 'Served Today',
  'landing.showcase.row1Label': 'Senior Priority · Desk 2',
  'landing.showcase.row1Status': 'Serving now',
  'landing.showcase.row2Label': 'General OPD · Desk 1',
  'landing.showcase.row2Status': 'Called · 4m grace',
  'landing.showcase.row3Label': 'Diagnostics · Desk 2',
  'landing.showcase.row3Status': 'Next in queue',
  'landing.showcase.bizHeading': 'Calm, one-handed counter control for busy desks',
  'landing.showcase.bizBody':
    'Shop owners and assigned counter staff work from dedicated workspaces to call, recall, verify QR codes, recover no-shows, and keep product orders moving.',
  'landing.showcase.launchOwnerDemo': 'Launch Owner Demo',
  'landing.showcase.displayTitle': 'Public Waiting-Room Display',
  'landing.showcase.proceedCounter': 'Please proceed to counter',
  'landing.showcase.priorityLaneActive': 'Priority lane active',
  'landing.showcase.upNext': 'Up Next:',
  'landing.showcase.autoRefresh': 'Auto-refreshing live feed',
  'landing.showcase.displayHeading': 'Turn any lobby screen into a live Now Serving display',
  'landing.showcase.displayBody':
    'Every bookable business gets a dedicated full-screen public queue URL designed for waiting-room TVs and tablets, keeping walk-in and mobile visitors aligned without shouting token numbers.',
  'landing.showcase.displayFootnote':
    'Pairs directly with printable A4 shop QR posters from your Business Portal.',

  // Hero Visual Composition & Genuine Metrics Strip
  'landing.hero.ctaExplore': 'Explore Nearby Services',
  'landing.hero.ctaDemo': 'Explore Live Demo',
  'landing.hero.viewStory': 'Live Scene',
  'landing.hero.viewApp': 'Interactive App',
  'landing.hero.sceneAlt':
    'Indian customer checking her live SmartQ digital queue pass on a smartphone at a sunlit Bhopal neighborhood clinic and cafe',
  'landing.hero.sceneCaption': 'MP Nagar & Arera Colony · Bhopal',
  'landing.hero.floatTokenLabel': 'Your Digital Token',
  'landing.hero.floatTokenValue': 'A-14',
  'landing.hero.floatTokenSub': 'OPD Desk 1 · Confirmed',
  'landing.hero.floatEtaLabel': 'Estimated Wait',
  'landing.hero.floatEtaValue': '~12 min',
  'landing.hero.floatEtaSub': 'Live counter pace',
  'landing.hero.floatStatusLabel': 'Live Queue Status',
  'landing.hero.floatStatusValue': 'Now Serving A-11 · 3 ahead',
  'landing.stats.businessesLabel': 'Live Bhopal Businesses',
  'landing.stats.localitiesLabel': 'Bhopal Localities Mapped',
  'landing.stats.languagesLabel': 'Native Languages (EN / हिंदी)',
  'landing.stats.themesLabel': 'Curated Visual Themes',
  'landing.stats.workflowsLabel': 'Integrated Queue Capabilities',

  // 15-Feature Visual Storytelling Chapters
  'landing.stories.eyebrow': 'Visual Feature Storytelling',
  'landing.stories.title': 'Every workflow, designed for real Indian neighborhoods',
  'landing.stories.description':
    'Explore how SmartQ simplifies discovery, QR check-ins, live ETA tracking, senior priority, counter operations, digital orders, and bilingual alerts.',
  'landing.stories.chapter1Label': '01. Customer Discovery & Queue Experience',
  'landing.stories.chapter2Label': '02. Dashboards, Staff, Orders & Inclusive Access',
  'landing.stories.filterAll': 'All Features',
  'landing.stories.filterCustomer': 'Customer Journey',
  'landing.stories.filterBusiness': 'Business & Staff',
  'landing.stories.filterAccess': 'Access & Alerts',

  'landing.stories.s1Tag': '01 · Business Discovery',
  'landing.stories.s1Title': 'Discover trusted local shops & clinics',
  'landing.stories.s1Desc':
    'Browse neighborhood clinics, pharmacies, salons, and service centers with live queue openness and verified locality details.',
  'landing.stories.s1Alt':
    'Sunlit Indian neighborhood market street in Bhopal with local clinic, pharmacy, boutique salon, and general store verandas',

  'landing.stories.s2Tag': '02 · Nearby Services',
  'landing.stories.s2Title': 'Bhopal localities & interactive live map',
  'landing.stories.s2Desc':
    'Filter by MP Nagar, Arera Colony, New Market, Kolar Road, or GPS radius to see open services closest to you.',
  'landing.stories.s2Alt':
    'Bhopal neighborhood streetscape overlooking Upper Lake with local businesses and serene daylight architecture',

  'landing.stories.s3Tag': '03 · Digital Token Booking',
  'landing.stories.s3Title': 'Book by tap or entrance QR standee',
  'landing.stories.s3Desc':
    'Scan a clean reception QR standee or reserve from home to receive a verified digital token in seconds.',
  'landing.stories.s3Alt':
    'Indian customer scanning an emerald and brass tabletop QR standee on a clinic reception counter with a smartphone',

  'landing.stories.s4Tag': '04 · Live Queue Tracking',
  'landing.stories.s4Title': 'Real-time token position on your phone',
  'landing.stories.s4Desc':
    'Watch Now Serving updates, exact visitors ahead, and counter assignments update automatically via Supabase Realtime.',

  'landing.stories.s5Tag': '05 · Intelligent ETA',
  'landing.stories.s5Title': 'Transparent, counter-aware wait estimates',
  'landing.stories.s5Desc':
    'Calculated dynamically from active counters, service duration, and live queue length so you arrive right on time.',

  'landing.stories.s6Tag': '06 · QR-Based Access',
  'landing.stories.s6Title': 'Instant shop check-in & token verification',
  'landing.stories.s6Desc':
    'Printable A4 shop entrance QR posters pair with each customer token secret for fast, orderly counter check-in.',

  'landing.stories.s7Tag': '07 · Senior Citizen Priority',
  'landing.stories.s7Title': 'Dignified priority assistance for elders',
  'landing.stories.s7Desc':
    'Respectful 2:1 fair turn balancing ensures senior citizens are guided smoothly without stalling standard queues.',
  'landing.stories.s7Alt':
    'Elderly Indian couple warmly greeted and guided first to a clinic reception counter by courteous Indian healthcare staff',

  'landing.stories.s8Tag': '08 · Customer Dashboard',
  'landing.stories.s8Title': 'Tokens, orders & visit history in one calm place',
  'landing.stories.s8Desc':
    'Track active tokens, revisit past visits, download PDF digital bills, and manage alerts from any smartphone.',
  'landing.stories.s8Alt':
    'Indian customer smiling while viewing her SmartQ dashboard on a smartphone in a bright neighborhood courtyard',

  'landing.stories.s9Tag': '09 · Business Owner Dashboard',
  'landing.stories.s9Title': 'Complete queue & shop control for owners',
  'landing.stories.s9Desc':
    'Configure services, opening hours, multiple counters, priority ratios, product stock, and printable QR posters.',
  'landing.stories.s9Alt':
    'Indian business owner and staff member managing live digital queues on a tablet at a modern wooden counter',

  'landing.stories.s10Tag': '10 · Staff Workspace',
  'landing.stories.s10Title': 'Focused one-handed counter operator screen',
  'landing.stories.s10Desc':
    'Dedicated front-desk controls to call next, recall visitors, verify token QRs, and mark service complete rapidly.',

  'landing.stories.s11Tag': '11 · Admin Dashboard',
  'landing.stories.s11Title': 'Verification governance & Bhopal directory tools',
  'landing.stories.s11Desc':
    'Review business verification applications, monitor platform analytics, and manage structured locality imports with audit logs.',

  'landing.stories.s12Tag': '12 · Digital Orders',
  'landing.stories.s12Title': 'Local shop catalogues & pickup digital bills',
  'landing.stories.s12Desc':
    'Browse neighborhood pharmacy and store catalogues, place pay-at-shop pickup orders, and get clean PDF receipts.',
  'landing.stories.s12Alt':
    'Indian neighborhood shopkeeper handing a packed pickup bag to a smiling customer holding a smartphone receipt',

  'landing.stories.s13Tag': '13 · Multilingual Support',
  'landing.stories.s13Title': 'Seamless English & हिंदी across every screen',
  'landing.stories.s13Desc':
    'Switch effortlessly between English and natural Hindi across navigation, token passes, voice search, and live alerts.',

  'landing.stories.s14Tag': '14 · Smart Notifications',
  'landing.stories.s14Title': 'Timely call, ETA & order-ready alerts',
  'landing.stories.s14Desc':
    'Receive instant in-app and browser push notifications when your turn approaches, counter calls you, or orders are ready.',

  // 4-Step Visual Journey (How SmartQ Works)
  'landing.how.s4Title': 'Arrive on time & complete with digital bill',
  'landing.how.s4Desc':
    'Verify your token QR at the counter, pick up pre-ordered items smoothly, and keep your PDF bill in Visit History.',
  'landing.how.step1Badge': 'Step 01 · Discover',
  'landing.how.step2Badge': 'Step 02 · Book / Scan QR',
  'landing.how.step3Badge': 'Step 03 · Track Live ETA',
  'landing.how.step4Badge': 'Step 04 · Complete Service',
  'landing.business.photoCaption': 'Synchronized counter tablet & owner console',
  'landing.showcase.photoNoteCustomer': 'Calm wait from home or nearby cafe',
  'landing.showcase.photoNoteBusiness': 'Real-time counter coordination for Indian shops',
  'landing.showcase.photoNoteDisplay': 'QR check-in paired with lobby TV screens',

  // Auth Card & Auth Page
  'auth.supabaseNotReadyTitle': 'Supabase not connected yet',
  'auth.supabaseNotReadyDesc':
    'Authentication and demo sessions require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
  'auth.systemHealth': 'System Health',
  'auth.activeDemoSession': 'Active Demo Sandbox Session',
  'auth.signedInLabel': 'Signed In',
  'auth.welcomeBack': 'Welcome back, {name}',
  'auth.memberFallback': 'SmartQ Member',
  'auth.accountRole': 'Account role:',
  'auth.openStaffWorkspace': 'Open Staff Workspace',
  'auth.openWorkspace': 'Open Workspace',
  'auth.exploreBhopal': 'Explore Bhopal',
  'auth.exitDemo': 'Exit Demo',
  'auth.signOut': 'Sign Out',
  'auth.modeAria': 'Authentication mode',
  'auth.tabSignIn': 'Sign In',
  'auth.tabSignUp': 'Create Account',
  'auth.tabDemo': 'Explore Demo',
  'auth.demoIntro':
    'Launch a real database-backed demo session to test live queue tokens, counter operations, or admin verification.',
  'auth.demoCustomerTitle': 'Customer Demo',
  'auth.demoCustomerDesc': 'Explore Bhopal listings, book tokens, and track live ETA.',
  'auth.demoCustomerCta': 'Launch Customer Demo',
  'auth.demoOwnerTitle': 'Shop Owner Demo',
  'auth.demoOwnerDesc': 'Run the queue console, call tokens, and manage orders.',
  'auth.demoOwnerCta': 'Launch Owner Demo',
  'auth.demoAdminTitle': 'Admin Demo',
  'auth.demoAdminPasscodeBadge': 'Passcode Required',
  'auth.demoAdminDesc': 'Verification queue, Bhopal data importer, and audit logs.',
  'auth.demoAdminUnlock': 'Unlock Admin',
  'auth.demoAdminDisabled': 'Disabled',
  'auth.demoAdminPasscodeLabel': 'Admin Demo Passcode',
  'auth.demoAdminPasscodePlaceholder': 'Enter Admin Demo Passcode',
  'auth.demoAdminVerifying': 'Verifying...',
  'auth.demoAdminVerifyCta': 'Verify & Sign In',
  'auth.demoSetupRequired': 'Setup Required',
  'auth.signingIn': 'Signing in...',
  'auth.creatingAccount': 'Creating account...',
  'auth.backToSignIn': 'Back to Sign In',
  'auth.protectedByRls': 'Protected by Supabase RLS',
  'auth.fullNameLabel': 'Full Name',
  'auth.fullNamePlaceholder': 'Aarav Sharma',
  'auth.accountRoleLabel': 'Account Role',
  'auth.roleCustomer': 'Customer',
  'auth.roleCustomerDesc': 'Discover nearby services, book tokens, and track live ETA.',
  'auth.roleOwner': 'Business Owner',
  'auth.roleOwnerDesc': 'Manage counters, live queues, products, and shop QR.',
  'auth.emailLabel': 'Email Address',
  'auth.emailPlaceholder': 'you@example.com',
  'auth.passwordLabel': 'Password',
  'auth.passwordPlaceholder': 'Minimum 6 characters',
  'auth.confirmPasswordLabel': 'Confirm Password',
  'auth.confirmPasswordPlaceholder': 'Re-enter your password',
  'auth.newToSmartQ': 'New to SmartQ? Create Account',
  'auth.errInvalidEmail': 'Enter a valid email address.',
  'auth.errShortPassword': 'Password must be at least 6 characters.',
  'auth.errShortName': 'Enter your full name (at least 2 characters).',
  'auth.errInvalidRole': 'Select either Customer or Business Owner.',
  'auth.errPasswordMismatch': 'Passwords do not match.',
  'auth.errAdminPasscodeRequired': 'Enter the restricted Admin Demo Passcode to authenticate.',
  'auth.signupSuccessConfirm':
    'Account created. Check your email inbox to confirm your address before signing in.',
  'auth.page.overview': 'Overview',
  'auth.page.backHome': 'Back to SmartQ Home',
  'auth.page.subtitle':
    'Sign in with your SmartQ account, create a Customer or Business Owner profile, or launch a live demo session.',
  'customer.hubTitle': 'Customer Queue & Orders Hub',
  'customer.hubDesc':
    'Monitor your live digital tokens, pickup orders, past visits, and turn alerts in one workspace.',
  'customer.activeTokensCard': 'Active Tokens',
  'customer.recentOrdersCard': 'Pickup Orders',
  'customer.bookNewVisit': 'Find Local Services',
  'customer.alertsSettings': 'Turn & Push Alerts',
  'tokens.switchCounter': 'Switch Counter',
  'tokens.switchingCounter': 'Updating counter...',
  'tokens.anyCounter': 'Any Available Counter',
  'tokens.bookAgain': 'Book Again',
  'tokens.pendingFeedbackBanner': 'You have completed visits ready for feedback.',
  'tokens.rateCompletedVisits': 'Review Visits',
} as const;

export type TranslationKey = keyof typeof EN_TRANSLATIONS;

const HI_TRANSLATIONS: Record<TranslationKey, string> = {
  // Navigation
  'nav.discover': 'खोजें',
  'nav.modules': 'सुविधाएँ',
  'nav.platform': 'प्लेटफ़ॉर्म',
  'nav.home': 'होम',
  'nav.explore': 'खोजें',
  'nav.myTokens': 'मेरे टोकन',
  'nav.myOrders': 'मेरे ऑर्डर',
  'nav.myHistory': 'मेरा इतिहास',
  'nav.notifications': 'सूचनाएँ',
  'nav.staff': 'स्टाफ़ काउंटर',
  'nav.business': 'दुकान / बिज़नेस',
  'nav.admin': 'एडमिन',
  'nav.health': 'सिस्टम हेल्थ',
  'nav.account': 'मेरा खाता',
  'nav.signIn': 'साइन इन',
  'nav.languageToggle': 'English',
  'nav.languageToggleAria': 'Switch language to English',

  // Homepage
  'home.heroTitle': 'दुकान खोजें। QR स्कैन करें। अपनी भाषा बोलें। लाइन से बचें।',
  'home.heroSubtitle':
    'भोपाल में पास के अस्पताल, सैलून, किराना और स्थानीय सेवाएँ खोजें — डिजिटल टोकन लें और अपनी बारी लाइव देखें।',
  'home.title': 'भोपाल में आस-पास की सेवाएँ खोजें',
  'home.description':
    'बिना साइन इन किए पास के अस्पताल, सैलून, किराना, सरकारी सेवाएँ और स्थानीय दुकानें देखें।',
  'home.liveMapCta': 'भोपाल लाइव मैप',
  'home.searchPlaceholder': 'भोपाल में अस्पताल, सैलून, बैंक या इलाका खोजें...',
  'home.searchCta': 'खोजें',
  'home.howTitle': 'SmartQ कैसे काम करता है',
  'home.howSubtitle': 'दुकान खोजने से काउंटर पर अपनी बारी आने तक सिर्फ़ 3 आसान कदम।',
  'home.step1Title': '1. दुकान खोजें या QR स्कैन करें',
  'home.step1Desc':
    'आस-पास की दुकानें और लाइव मैप देखें, या सीधे दुकान पर लगा SmartQ QR पोस्टर स्कैन करें।',
  'home.step2Title': '2. टैप या आवाज़ से टोकन लें',
  'home.step2Desc':
    'अपनी सेवा चुनकर तुरंत डिजिटल टोकन बुक करें — या हिंदी, Hinglish या English में वॉइस असिस्टेंट से कहें।',
  'home.step3Title': '3. लाइव बारी देखें, इंतज़ार बचाएँ',
  'home.step3Desc':
    'अपने डिजिटल टोकन पास पर लाइव लाइन नंबर और अनुमानित समय देखें और नंबर आने पर सीधे काउंटर जाएँ।',
  'home.categoriesTitle': 'सेवा की श्रेणियाँ',
  'home.categoriesSubtitle': 'आस-पास की दुकानें देखने के लिए कोई श्रेणी चुनें।',
  'home.viewAll': 'सभी देखें',
  'home.nearbyTitle': 'आस-पास की सेवाएँ',
  'home.nearbySubtitle': '{location} के पास की लाइव लिस्टिंग।',
  'home.openExplore': 'सभी खोजें',
  'home.emptyNearby':
    'अभी Supabase में कोई सक्रिय दुकान प्रकाशित नहीं है। जैसे ही दुकानें जुड़ेंगी, यहाँ दिखने लगेंगी।',
  'home.accountBannerAuthTitle': 'अपना SmartQ खाता संभालें',
  'home.accountBannerGuestTitle': 'अपनी दुकान जोड़ें या टोकन ट्रैक करें?',
  'home.accountBannerAuthDesc': 'अपनी भूमिका देखें या अपने डैशबोर्ड पर जाएँ।',
  'home.accountBannerGuestDesc': 'ग्राहक या दुकान मालिक के रूप में कभी भी साइन इन करें।',
  'home.signInSignUp': 'साइन इन / नया खाता',

  // Explore
  'explore.title': 'भोपाल की सेवाएँ खोजें',
  'explore.description':
    'स्थानीय दुकानें खोजें, इलाका और दूरी चुनें, या भोपाल लाइव मैप देखें।',
  'explore.listView': 'लिस्ट',
  'explore.mapView': 'मैप',
  'explore.searchPlaceholder': 'दुकान का नाम, इलाका (जैसे MP Nagar), या सेवा लिखें...',
  'explore.searchButton': 'खोजें',
  'explore.radiusLabel': 'दूरी:',
  'explore.radiusAll': 'सभी',
  'explore.radiusNeedsLocation': 'दूरी फ़िल्टर के लिए इलाका चुनें या GPS चालू करें।',
  'explore.categoriesLabel': 'सेवा की श्रेणियाँ',
  'explore.allCategories': 'सभी श्रेणियाँ',
  'explore.healthcareFocus': 'स्वास्थ्य फ़िल्टर:',
  'explore.allHealthcare': 'सभी स्वास्थ्य सेवाएँ',
  'explore.hospitalsOnly': 'अस्पताल',
  'explore.resetFilters': 'फ़िल्टर हटाएँ',
  'explore.previous': 'पिछला',
  'explore.next': 'अगला',
  'explore.loading': 'दुकानें लोड हो रही हैं...',
  'explore.noResultsTitle': 'कोई मिलती-जुलती दुकान नहीं मिली',

  // Shop / Business Profile Booking
  'shop.backToExplore': 'खोज पर वापस जाएँ',
  'shop.qrCheckinBanner':
    'शॉप QR स्कैन से खुले हैं। आज की डिजिटल लाइन में जुड़ने के लिए नीचे सेवा चुनें।',
  'shop.joinQueueTitle': 'आज की लाइन में जुड़ें',
  'shop.joinQueueSubtitle': 'डिजिटल टोकन बुक करें और अपनी बारी लाइव देखें।',
  'shop.statusOpen': 'बुकिंग चालू है',
  'shop.statusPaused': 'लाइन रुकी है',
  'shop.statusDisabled': 'बुकिंग बंद है',
  'shop.disabledTitle': 'डिजिटल टोकन बुकिंग अभी बंद है',
  'shop.disabledDesc': 'इस दुकान ने अभी SmartQ डिजिटल टोकन बुकिंग चालू नहीं की है।',
  'shop.pausedTitle': 'लाइन अभी अस्थायी रूप से रुकी है',
  'shop.pausedDesc': 'दुकान संचालक ने नई बुकिंग थोड़ी देर के लिए रोकी है। कृपया कुछ मिनट बाद देखें।',
  'shop.signInToBookTitle': 'टोकन बुक करने के लिए साइन इन करें',
  'shop.signInToBookDesc':
    'लाइव टोकन और वेरिफिकेशन QR कोड पाने के लिए साइन इन करें या ग्राहक खाता बनाएँ।',
  'shop.signInToBookCta': 'साइन इन करें',
  'shop.alreadyHasTokenTitle': 'आज आपका टोकन पहले से चालू है ({token})',
  'shop.viewMyToken': 'मेरा टोकन देखें',
  'shop.selectService': 'सेवा चुनें',
  'shop.selectCounter': 'काउंटर चुनें (वैकल्पिक)',
  'shop.anyCounter': 'कोई भी खाली काउंटर',
  'shop.bookTokenCta': 'टोकन बुक करें',
  'shop.bookingTokenCta': 'टोकन बुक हो रहा है...',

  // My Tokens
  'tokens.title': 'मेरे टोकन',
  'tokens.description':
    'अपनी लाइव लाइन स्थिति, अनुमानित इंतज़ार समय, अभी चल रहा नंबर और टोकन QR कोड देखें।',
  'tokens.enableAlerts': 'कॉल अलर्ट चालू करें',
  'tokens.alertsOn': 'कॉल अलर्ट चालू',
  'tokens.alertsBlocked': 'अलर्ट बंद हैं',
  'tokens.refresh': 'रिफ़्रेश',
  'tokens.activeHeading': 'चालू टोकन',
  'tokens.pastHeading': 'पुराने टोकन',
  'tokens.emptyTitle': 'अभी कोई चालू टोकन नहीं है',
  'tokens.emptyDesc': 'भोपाल की सेवाएँ खोजें या दुकान का QR स्कैन करके डिजिटल टोकन लें।',
  'tokens.exploreServices': 'सेवाएँ खोजें',
  'tokens.yourTurn': 'अब आपकी बारी है!',
  'tokens.finalCall': 'आख़िरी कॉल (दोबारा बुलाया गया):',
  'tokens.headToCounter': 'कृपया {counter} पर जाएँ और अपना टोकन QR कोड दिखाएँ।',
  'tokens.pausedNotice': 'दुकान ने अभी लाइन रोकी हुई है। आपका नंबर सुरक्षित है।',
  'tokens.labelToken': 'टोकन',
  'tokens.labelStatus': 'स्थिति',
  'tokens.labelNowServing': 'अभी चल रहा है',
  'tokens.labelAhead': 'आपसे आगे',
  'tokens.labelEta': 'अनुमानित इंतज़ार',
  'tokens.labelTurnTime': 'अनुमानित बारी',
  'tokens.nextUp': 'अगला नंबर आपका',
  'tokens.now': 'अभी',
  'tokens.etaEstimateMinutes': '~{minutes} मिनट',
  'tokens.etaAroundTime': 'लगभग {time}',
  'tokens.etaUnavailable': 'उपलब्ध नहीं',
  'tokens.etaPaused': 'लाइन रुकी है',
  'tokens.etaNoCounters': 'काउंटर बंद',
  'tokens.etaDisclaimer':
    'यह केवल अनुमानित समय है (निश्चित समय नहीं) और लाइन की गति के अनुसार बदल सकता है।',
  'tokens.etaBasisHistorical':
    'आज की सेवा गति (~{minutes} मिनट/बारी) और {counters} चालू काउंटर पर आधारित अनुमान। समय बदल सकता है।',
  'tokens.etaBasisService':
    'सेवा समय (~{minutes} मिनट/बारी) और {counters} चालू काउंटर पर आधारित अनुमान। समय बदल सकता है।',
  'tokens.etaBasisDefault':
    'सामान्य लाइन गति (~{minutes} मिनट/बारी) और {counters} चालू काउंटर पर आधारित अनुमान। समय बदल सकता है।',
  'tokens.etaPausedDetail':
    'दुकान ने अभी लाइन रोकी हुई है। आपका नंबर सुरक्षित है; सेवा फिर शुरू होते ही अनुमानित समय दिखने लगेगा।',
  'tokens.etaNoCountersDetail':
    'अभी कोई काउंटर चालू नहीं है। काउंटर खुलते ही आपका अनुमानित समय अपने आप अपडेट होगा।',
  'tokens.etaUnavailableDetail':
    'अनुमानित समय अभी उपलब्ध नहीं है। दोबारा जांचने के लिए रिफ़्रेश दबाएँ।',
  'tokens.etaServingNow': 'अभी {counter} पर आपकी सेवा चल रही है।',
  'tokens.realtimeSynced': 'लाइव ETA चालू',
  'tokens.realtimeConnecting': 'लाइव ETA जुड़ रहा है...',
  'tokens.realtimeDisconnected':
    'लाइव अपडेट अस्थायी रूप से रुका है। आखिरी अपडेट दिख रहा है — ताज़ा करने के लिए रिफ़्रेश दबाएँ।',
  'tokens.loadingTokens': 'आपके लाइव टोकन और अनुमानित समय लोड हो रहे हैं...',
  'tokens.cancelToken': 'टोकन रद्द करें',
  'tokens.confirmCancelPrompt': 'क्या आप यह टोकन रद्द करना चाहते हैं?',
  'tokens.confirmCancelYes': 'हाँ, रद्द करें',
  'tokens.keepToken': 'टोकन रखें',
  'tokens.counterQrLabel': 'काउंटर वेरिफिकेशन QR',
  'tokens.noPastTokens': 'अभी कोई पुराना टोकन नहीं है।',

  // Token Statuses
  'tokenStatus.waiting': 'इंतज़ार में',
  'tokenStatus.called': 'बुलाया गया',
  'tokenStatus.serving': 'सेवा चालू',
  'tokenStatus.recalled': 'आख़िरी कॉल',
  'tokenStatus.completed': 'पूरा हुआ',
  'tokenStatus.cancelled': 'रद्द',
  'tokenStatus.no_show': 'अनुपस्थित',

  // Voice Assistant
  'voice.launcherLabel': 'वॉइस असिस्टेंट',
  'voice.title': 'SmartQ वॉइस असिस्टेंट',
  'voice.subtitle': 'हिंदी, Hinglish या English में बोलें या लिखें।',
  'voice.welcome':
    'नमस्ते! आप मुझसे पास के अस्पताल, सैलून या दुकान खोजने, अपना टोकन देखने, नया टोकन बुक करने या टोकन रद्द करने के लिए कह सकते हैं।',
  'voice.listening': 'सुन रहा हूँ ({locale})... अब बोलिए।',
  'voice.tapMicHint': 'बोलने के लिए माइक दबाएँ या नीचे लिखें',
  'voice.inputPlaceholder': 'बोलें या लिखें: "पास का अस्पताल", "मेरा टोकन", "सैलून बुक करो"...',
  'voice.send': 'भेजें',
  'voice.micUnsupported':
    'इस ब्राउज़र में माइक उपलब्ध नहीं है। आप नीचे लिखकर या बटन दबाकर उपयोग कर सकते हैं।',
  'voice.micDenied':
    'माइक की अनुमति नहीं मिली। आप नीचे टाइप करके या क्विक बटन से काम कर सकते हैं।',
  'voice.muteVoice': 'आवाज़ बंद करें',
  'voice.unmuteVoice': 'आवाज़ चालू करें',
  'voice.confirmBookingTitle': 'टोकन बुकिंग की पुष्टि करें',
  'voice.confirmBookingPrompt':
    'क्या {shop} में टोकन बुक करें? "हाँ" बोलें या नीचे पुष्टि बटन दबाएँ।',
  'voice.confirmCancelTitle': 'टोकन रद्द करने की पुष्टि करें',
  'voice.confirmCancelPrompt':
    'क्या {shop} का आपका टोकन {token} रद्द करें? "हाँ" बोलें या नीचे पुष्टि बटन दबाएँ।',
  'voice.confirmYesBtn': 'हाँ, पुष्टि करें',
  'voice.confirmNoBtn': 'नहीं, छोड़ें',
  'voice.cancelledAction': 'ठीक है, कोई बदलाव नहीं किया गया।',
  'voice.signInRequired': 'टोकन देखने, बुक करने या रद्द करने के लिए पहले साइन इन करें।',
  'voice.signInCta': 'साइन इन पर जाएँ',
  'voice.supabaseNotConnected':
    'अभी Supabase जुड़ा नहीं है, इसलिए लाइव दुकानें और टोकन सेवा उपलब्ध नहीं है।',
  'voice.openShop': 'दुकान खोलें',
  'voice.bookThisShop': 'टोकन बुक करें',
  'voice.openMyTokens': 'मेरे टोकन देखें',
  'voice.quickHospital': 'पास का अस्पताल',
  'voice.quickSalon': 'पास का सैलून',
  'voice.quickMyToken': 'मेरा टोकन स्टेटस',
  'voice.quickCancelToken': 'टोकन रद्द करें',

  // Phase 13: Senior Citizen Priority Queue
  'priority.optionLabel': 'सीनियर सिटीजन प्राथमिकता सहायता चुनें (वैकल्पिक)',
  'priority.optionDesc':
    'वरिष्ठ नागरिकों या प्राथमिकता सहायता की ज़रूरत वाले ग्राहकों के लिए। ऑनलाइन कोई अतिरिक्त निजी जानकारी नहीं ली जाती।',
  'priority.policyNote':
    'निष्पक्ष नियम: दोनों लाइन में ग्राहक होने पर अधिकतम {ratio} प्राथमिकता टोकन के बाद 1 सामान्य टोकन बुलाया जाता है।',
  'priority.badge': 'सीनियर प्राथमिकता',
  'priority.normalLabel': 'सामान्य लाइन',
  'priority.disabledNote': 'इस दुकान में प्राथमिकता लाइन विकल्प चालू नहीं है।',

  // Phase 14: Customer Booking & Order History
  'history.title': 'मेरा इतिहास',
  'history.description':
    'अपनी पिछली टोकन बुकिंग, स्थिति, प्राथमिकता विज़िट और ऑर्डर के डिजिटल बिल एक साथ देखें।',
  'history.tabBookings': 'टोकन इतिहास',
  'history.tabOrders': 'ऑर्डर और बिल',
  'history.searchPlaceholder': 'दुकान का नाम, टोकन, सेवा या बिल नंबर खोजें...',
  'history.filterAll': 'सभी',
  'history.filterWaiting': 'इंतज़ार में',
  'history.filterCompleted': 'पूरा हुआ',
  'history.filterCancelled': 'रद्द',
  'history.filterNoShow': 'अनुपस्थित',
  'history.dateAll': 'सभी तारीख़',
  'history.dateToday': 'आज',
  'history.date7Days': 'पिछले 7 दिन',
  'history.date30Days': 'पिछले 30 दिन',
  'history.emptyBookingsTitle': 'कोई टोकन इतिहास नहीं मिला',
  'history.emptyBookingsDesc': 'आपकी चालू और पुरानी SmartQ टोकन बुकिंग यहाँ दिखाई देंगी।',
  'history.emptyOrdersTitle': 'कोई ऑर्डर नहीं मिला',
  'history.emptyOrdersDesc':
    'SmartQ दुकानों पर किए गए ऑर्डर और उनके डिजिटल बिल यहाँ दिखाई देंगे।',
  'history.loadMore': 'और देखें',
  'history.loadingMore': 'और लोड हो रहा है...',
  'history.showingCount': '{total} में से {shown} रिकॉर्ड दिख रहे हैं',
  'history.serviceLabel': 'सेवा',
  'history.counterLabel': 'काउंटर',
  'history.completedAtLabel': 'पूरा हुआ',
  'history.bookedAtLabel': 'बुकिंग समय',
  'history.reasonLabel': 'विवरण',
  'history.businessUnavailable': 'दुकान अब उपलब्ध नहीं है',
  'history.openBill': 'डिजिटल बिल',
  'history.loading': 'आपका इतिहास लोड हो रहा है...',

  // Phase 15: Public Live Now Serving Display
  'liveDisplay.openButton': 'लाइव चल रहा नंबर देखें',
  'liveDisplay.title': 'अभी चल रहा टोकन (लाइव)',
  'liveDisplay.subtitle': 'पब्लिक लाइव डिस्प्ले — बिना लॉगिन के देखें।',
  'liveDisplay.nowServing': 'अभी चल रहा है',
  'liveDisplay.lastCalled': 'अभी बुलाया गया',
  'liveDisplay.waitingCount': 'लाइन में प्रतीक्षा',
  'liveDisplay.approxWait': 'अनुमानित इंतज़ार',
  'liveDisplay.countersHeading': 'काउंटर स्थिति',
  'liveDisplay.counterServing': 'अभी सेवा',
  'liveDisplay.counterLastCalled': 'आख़िरी कॉल',
  'liveDisplay.noCounters': 'अभी कोई काउंटर सेट नहीं है।',
  'liveDisplay.lastUpdated': 'अपडेट',
  'liveDisplay.queueOpen': 'लाइन चालू है',
  'liveDisplay.queuePaused': 'लाइन रुकी है',
  'liveDisplay.counterOpen': 'चालू',
  'liveDisplay.counterInactive': 'बंद / रुका',
  'liveDisplay.noTokenActive': 'अगले कॉल की प्रतीक्षा',
  'liveDisplay.notFoundTitle': 'लाइव डिस्प्ले नहीं मिला',
  'liveDisplay.notFoundDesc': 'इस लिंक के लिए कोई सक्रिय दुकान नहीं मिली।',
  'liveDisplay.disabledTitle': 'पब्लिक लाइव डिस्प्ले बंद है',
  'liveDisplay.disabledDesc':
    'इस दुकान ने गोपनीयता सेटिंग में पब्लिक लाइव स्क्रीन बंद रखी है।',
  'liveDisplay.privacyFooter':
    'यहाँ केवल टोकन नंबर दिखते हैं। किसी ग्राहक की निजी जानकारी नहीं दिखाई जाती।',
  'liveDisplay.estimateNote':
    'अनुमानित समय केवल अंदाज़ा है और सेवा की गति के अनुसार बदल सकता है।',
  'liveDisplay.bookOnline': 'टोकन बुक करें',
  'liveDisplay.synced': 'लाइव अपडेट चालू',
  'liveDisplay.disconnected':
    'लाइव डिस्प्ले अपडेट अस्थायी रूप से रुका है। ताज़ा नंबर देखने के लिए रिफ़्रेश दबाएँ।',

  // Phase 16: Notification Centre & Web Push
  'notifications.title': 'सूचनाएँ',
  'notifications.description':
    'आपके SmartQ खाते के लिए लाइव टोकन अलर्ट, अनुमानित समय अपडेट, ऑर्डर स्थिति और काउंटर सूचनाएँ।',
  'notifications.bellAria': 'सूचनाएँ खोलें ({count} अपठित)',
  'notifications.unreadBadge': '{count} नई',
  'notifications.allCaughtUp': 'सब पढ़ लिया',
  'notifications.markRead': 'पढ़ा हुआ चिह्नित करें',
  'notifications.markAllRead': 'सभी को पढ़ा हुआ चिह्नित करें',
  'notifications.markingAllRead': 'अपडेट हो रहा है...',
  'notifications.viewAll': 'सभी सूचनाएँ देखें',
  'notifications.managePrefs': 'सूचना सेटिंग्स',
  'notifications.refresh': 'रिफ़्रेश',
  'notifications.filterAll': 'सभी',
  'notifications.filterUnread': 'अपठित',
  'notifications.filterQueue': 'लाइन और ETA',
  'notifications.filterPriority': 'प्राथमिकता',
  'notifications.filterOrders': 'ऑर्डर',
  'notifications.filterOwner': 'दुकान अलर्ट',
  'notifications.filterStaff': 'काउंटर / स्टाफ़',
  'notifications.filterSecurity': 'सुरक्षा',
  'notifications.emptyTitle': 'अभी कोई सूचना नहीं है',
  'notifications.emptyDesc':
    'टोकन बुकिंग, बारी आने, ऑर्डर अपडेट या काउंटर गतिविधि की सूचनाएँ यहाँ अपने आप दिखाई देंगी।',
  'notifications.emptyUnreadTitle': 'कोई अपठित सूचना नहीं है',
  'notifications.emptyUnreadDesc': 'आपने सभी हालिया SmartQ सूचनाएँ देख ली हैं।',
  'notifications.loading': 'सूचनाएँ लोड हो रही हैं...',
  'notifications.loadMore': 'और देखें',
  'notifications.loadingMore': 'और लोड हो रहा है...',
  'notifications.realtimeSynced': 'लाइव अलर्ट चालू',
  'notifications.realtimeDisconnected':
    'लाइव सूचना कनेक्शन अस्थायी रूप से रुका है। नई सूचनाओं के लिए रिफ़्रेश दबाएँ।',
  'notifications.openAction': 'खोलें',
  'notifications.migrationPendingTitle': 'Supabase में सूचना टेबल अभी लागू नहीं हैं',
  'notifications.migrationPendingDesc':
    'Phase 16 SQL माइग्रेशन (supabase/migrations/20261128_phase16_push_notification_system.sql) अभी आपके Supabase प्रोजेक्ट में नहीं चलाया गया है।',
  'notifications.dropdownTitle': 'ताज़ा सूचनाएँ',
  'notifications.category.queue': 'लाइन',
  'notifications.category.eta': 'ETA अलर्ट',
  'notifications.category.priority': 'सीनियर प्राथमिकता',
  'notifications.category.order': 'ऑर्डर',
  'notifications.category.staff': 'स्टाफ़ काउंटर',
  'notifications.category.owner': 'बिज़नेस',
  'notifications.category.security': 'आवश्यक',
  'notifications.category.promotional': 'अपडेट',

  // Phase 16: Notification Preferences & Browser Push
  'pushPrefs.title': 'सूचना और पुश सेटिंग्स',
  'pushPrefs.description':
    'चुनें कि आप कौन-से SmartQ अलर्ट पाना चाहते हैं और इस डिवाइस के लिए ब्राउज़र पुश नोटिफ़िकेशन नियंत्रित करें।',
  'pushPrefs.queueTitle': 'लाइन और प्राथमिकता अपडेट',
  'pushPrefs.queueDesc':
    'टोकन बुकिंग पुष्टि, टोकन बुलाए जाने, सीनियर प्राथमिकता और रद्दीकरण सूचनाएँ।',
  'pushPrefs.etaTitle': 'लाइव ETA और बारी आने के अलर्ट',
  'pushPrefs.etaDesc':
    'जब आपकी बारी करीब हो, लाइन रुके/शुरू हो, या अनुमानित इंतज़ार समय काफी बढ़ जाए।',
  'pushPrefs.orderTitle': 'ऑर्डर और भुगतान अपडेट',
  'pushPrefs.orderDesc':
    'ऑर्डर पुष्टि, तैयारी, पिकअप के लिए तैयार और भुगतान स्थिति बदलाव।',
  'pushPrefs.promoTitle': 'प्रोमोशनल और स्थानीय सूचनाएँ',
  'pushPrefs.promoDesc': 'वैकल्पिक SmartQ अपडेट और स्थानीय घोषणाएँ (डिफ़ॉल्ट रूप से बंद)।',
  'pushPrefs.securityNotice':
    'आपके खाते की सुरक्षा के लिए आवश्यक खाता और सुरक्षा सूचनाएँ बंद नहीं की जा सकतीं।',
  'pushPrefs.browserPushHeading': 'ब्राउज़र पुश नोटिफ़िकेशन',
  'pushPrefs.explainTitle': 'ब्राउज़र पुश क्यों चालू करें?',
  'pushPrefs.explainDesc':
    'SmartQ टैब बैकग्राउंड में होने पर भी टोकन कॉल, बारी आने, ऑर्डर तैयार और काउंटर अलर्ट तुरंत पाएँ। अनुमति तभी माँगी जाएगी जब आप नीचे बटन दबाएँगे।',
  'pushPrefs.enablePush': 'ब्राउज़र पुश चालू करें',
  'pushPrefs.enablingPush': 'चालू हो रहा है...',
  'pushPrefs.disablePush': 'ब्राउज़र पुश बंद करें',
  'pushPrefs.disablingPush': 'बंद हो रहा है...',
  'pushPrefs.sendTestPush': 'टेस्ट पुश भेजें',
  'pushPrefs.sendingTestPush': 'भेजा जा रहा है...',
  'pushPrefs.savePrefs': 'सेटिंग्स सहेजें',
  'pushPrefs.savingPrefs': 'सहेजा जा रहा है...',
  'pushPrefs.savedToast': 'सूचना सेटिंग्स सहेजी गईं।',
  'pushPrefs.unsupportedMsg':
    'इस ब्राउज़र में पुश नोटिफ़िकेशन उपलब्ध नहीं हैं। आपको ऐप के सूचना केंद्र में सभी लाइव अलर्ट मिलते रहेंगे।',
  'pushPrefs.deniedMsg':
    'ब्राउज़र नोटिफ़िकेशन अनुमति ब्लॉक है। दोबारा चालू करने के लिए ब्राउज़र सेटिंग में इस साइट के लिए अनुमति दें।',
  'pushPrefs.vapidMissingMsg':
    'इस सर्वर पर Web Push क्रेडेंशियल (VAPID और Supabase service role) अभी सेट नहीं हैं। Phase 16 SQL माइग्रेशन के बाद इन-ऐप लाइव सूचनाएँ काम करेंगी।',
  'pushPrefs.statusBrowser': 'ब्राउज़र सपोर्ट',
  'pushPrefs.statusPermission': 'अनुमति',
  'pushPrefs.statusDeviceSub': 'यह डिवाइस',
  'pushPrefs.statusServerPush': 'पुश सर्वर (VAPID)',
  'pushPrefs.subscribed': 'जुड़ा हुआ',
  'pushPrefs.notSubscribed': 'जुड़ा नहीं',
  'pushPrefs.configured': 'सेटअप पूरा',
  'pushPrefs.notConfigured': 'सेट नहीं है',

  // Landing Header, Language & Theme Controls
  'landing.nav.aria': 'मुख्य लैंडिंग नेविगेशन',
  'landing.nav.features': 'विशेषताएँ',
  'landing.nav.howItWorks': 'कैसे काम करता है',
  'landing.nav.forBusinesses': 'व्यवसायों के लिए',
  'landing.nav.showcase': 'लाइव झलक',
  'landing.nav.explore': 'खोजें',
  'landing.nav.openWorkspace': 'वर्कस्पेस खोलें',
  'landing.nav.exploreDemo': 'डेमो देखें',
  'landing.controls.languageAria': 'भाषा चुनें',
  'landing.controls.themeAria': 'थीम चुनें',
  'landing.theme.light': 'एमरल्ड लक्स',
  'landing.theme.dark': 'ऑब्सीडियन नोयर',
  'landing.theme.heritage': 'भारत हेरिटेज',
  'landing.theme.lightTitle': 'एमरल्ड लक्स थीम',
  'landing.theme.darkTitle': 'ऑब्सीडियन नोयर थीम',
  'landing.theme.heritageTitle': 'भारत हेरिटेज थीम',

  // Landing Hero
  'landing.hero.eyebrow': 'SmartQ 2.0 · स्थानीय कतार और सेवा प्लेटफ़ॉर्म',
  'landing.hero.headline': 'इंतज़ार छोड़ें। स्मार्ट तरीके से जिएँ।',
  'landing.hero.description':
    'भोपाल में आस-पास के क्लिनिक, सैलून, मेडिकल स्टोर और स्थानीय सेवा केंद्र खोजें। सेकंडों में डिजिटल टोकन बुक करें, लाइव इंतज़ार समय देखें और ठीक अपनी बारी पर पहुँचें।',

  // Landing Introduction
  'landing.intro.eyebrow': 'परिचय',
  'landing.intro.title': 'हर स्थानीय सेवा। एक स्मार्ट प्लेटफ़ॉर्म।',
  'landing.intro.description':
    'SmartQ आम नागरिकों को आस-पास के व्यवसायों से रियल-टाइम डिजिटल कतार, सटीक अनुमानित समय और व्यवस्थित काउंटर प्रबंधन के ज़रिए जोड़ता है—भीड़भाड़ वाले वेटिंग रूम को शांत और तय समय वाली विज़िट में बदलते हुए।',
  'landing.intro.card1Eyebrow': 'ग्राहकों और परिवारों के लिए',
  'landing.intro.card1Title': 'सही समय पर पहुँचें, पहले नहीं',
  'landing.intro.card1Desc':
    'आस-पास की सेवाएँ देखें, घर से ही डिजिटल टोकन बुक करें और हिंदी या अंग्रेजी में लाइव अपडेट पाएँ।',
  'landing.intro.card2Eyebrow': 'स्थानीय व्यवसायों के लिए',
  'landing.intro.card2Title': 'सुव्यवस्थित फ्रंट-डेस्क संचालन',
  'landing.intro.card2Desc':
    'काउंटर, सीनियर सिटीजन प्राथमिकता, QR चेक-इन और दुकान के ऑर्डर एक ही वर्कस्पेस से संभालें।',
  'landing.intro.card3Eyebrow': 'वेटिंग रूम के लिए',
  'landing.intro.card3Title': 'पारदर्शी लाइव डिस्प्ले',
  'landing.intro.card3Desc':
    'दुकान के प्रवेश द्वार पर QR पोस्टर और पब्लिक "अभी चल रहा नंबर" स्क्रीन जोड़ें ताकि हर ग्राहक को स्पष्ट जानकारी मिले।',

  // Landing Features (10)
  'landing.features.eyebrow': 'विशेषताएँ देखें',
  'landing.features.title': 'ग्राहकों, व्यवसाय मालिकों और काउंटर स्टाफ़ के लिए उपयोगी टूल्स',
  'landing.features.description':
    'SmartQ की हर सुविधा स्थानीय कतारों की वास्तविक ज़रूरतों के अनुसार बनी है—खोज और निष्पक्ष प्राथमिकता से लेकर डिजिटल बिल और द्विभाषी सहायता तक।',
  'landing.features.f1Title': 'आस-पास के व्यवसाय खोजें',
  'landing.features.f1Desc':
    'इलाके, श्रेणी या इंटरैक्टिव मैप के ज़रिए सत्यापित क्लिनिक, सैलून, मेडिकल स्टोर और सेवा केंद्र खोजें।',
  'landing.features.f2Title': 'डिजिटल कतार बुकिंग',
  'landing.features.f2Desc':
    'घर से निकलने से पहले ही अपने फ़ोन से लाइन में जगह सुरक्षित करें और भीड़ से बचें।',
  'landing.features.f3Title': 'बुद्धिमान लाइव ETA',
  'landing.features.f3Desc':
    'सक्रिय काउंटर, कतार की लंबाई और औसत सेवा समय से रियल-टाइम प्रतीक्षा अनुमान।',
  'landing.features.f4Title': 'सीनियर सिटीजन प्राथमिकता कतार',
  'landing.features.f4Desc':
    'सम्मानजनक और संतुलित प्राथमिकता प्रणाली से वरिष्ठ नागरिकों की सेवा सहजता से होती है।',
  'landing.features.f5Title': 'QR-आधारित त्वरित पहुँच',
  'landing.features.f5Desc':
    'दुकान का QR स्कैन कर तुरंत प्रोफ़ाइल खोलें और अपने टोकन QR से काउंटर पर चेक-इन सत्यापित करें।',
  'landing.features.f6Title': 'पब्लिक लाइव कतार डिस्प्ले',
  'landing.features.f6Desc':
    'किसी भी टीवी या टैबलेट पर फुल-स्क्रीन "अभी चल रहा टोकन" बोर्ड से वेटिंग रूम को सूचित रखें।',
  'landing.features.f7Title': 'व्यवसाय प्रबंधन',
  'landing.features.f7Desc':
    'सेवाएँ, काउंटर, खुलने का समय, कतार रोकना-चलाना और प्रिंट करने योग्य शॉप QR पोस्टर प्रबंधित करें।',
  'landing.features.f8Title': 'स्टाफ़ वर्कस्पेस',
  'landing.features.f8Desc':
    'काउंटर ऑपरेटर के लिए सरल स्क्रीन जिससे अगले टोकन बुलाना, रीकॉल करना और सेवा पूरी करना तेज़ हो।',
  'landing.features.f9Title': 'उत्पाद, ऑर्डर और डिजिटल बिल',
  'landing.features.f9Desc':
    'दुकान में उपलब्ध सामान देखें, शॉप पर भुगतान ऑर्डर करें और साफ़ PDF डिजिटल बिल डाउनलोड करें।',
  'landing.features.f10Title': 'हिंदी और अंग्रेजी सहायता',
  'landing.features.f10Desc':
    'मेनू, अलर्ट और वॉइस सर्च में अंग्रेजी और सहज हिंदी के बीच बिना रुकावट स्विच करें।',

  // Landing How SmartQ Works
  'landing.how.eyebrow': 'SmartQ कैसे काम करता है',
  'landing.how.title': 'खोज से सेवा तक तीन शांत और सरल कदम',
  'landing.how.description':
    'कोई जटिल सेटअप नहीं। ग्राहक एक मिनट से कम समय में खुली सेवा खोज सकते हैं, टोकन ले सकते हैं और सही समय पर पहुँच सकते हैं।',
  'landing.how.s1Title': 'आस-पास की सेवा खोजें',
  'landing.how.s1Desc':
    'भोपाल के इलाकों में खोजें या लाइव मैप खोलकर पास के व्यवसाय, सेवाएँ और वर्तमान कतार स्थिति देखें।',
  'landing.how.s2Title': 'डिजिटल टोकन बुक करें',
  'landing.how.s2Desc':
    'सही सेवा काउंटर चुनें, पात्र होने पर सीनियर सिटीजन प्राथमिकता चुनें और तुरंत QR टोकन पास पाएँ।',
  'landing.how.s3Title': 'अपनी बारी ट्रैक करें और सही समय पर पहुँचें',
  'landing.how.s3Desc':
    'कहीं से भी लाइव कतार प्रगति और स्मार्ट ETA देखें, और अपना नंबर आते ही सीधे काउंटर पहुँचें।',

  // Landing For Businesses
  'landing.business.eyebrow': 'व्यवसायों और स्टाफ़ के लिए',
  'landing.business.title': 'बिना अव्यवस्था के सुव्यवस्थित कतारें चलाएँ',
  'landing.business.description':
    'स्थानीय क्लिनिक, फार्मेसी, सैलून, डायग्नोस्टिक लैब और सेवा कार्यालयों के लिए निर्मित। मालिकों को पूरा नियंत्रण और स्टाफ़ को सरल काउंटर कंसोल दें।',
  'landing.business.registerCta': 'अपना व्यवसाय पंजीकृत करें',
  'landing.business.ownerDemoCta': 'ओनर डेमो आज़माएँ',
  'landing.business.b1Title': 'काउंटर प्रबंधित करें',
  'landing.business.b1Desc':
    'स्टाफ़ की उपलब्धता के अनुसार कई सेवा काउंटर रियल-टाइम में खोलें, रोकें या रूट करें।',
  'landing.business.b2Title': 'कतारें व्यवस्थित करें',
  'landing.business.b2Desc':
    'अगला टोकन बुलाएँ, रीकॉल करें, नो-शो ग्रेस समय संभालें और सीनियर प्राथमिकता अपने-आप संतुलित रखें।',
  'landing.business.b3Title': 'ग्राहकों को सत्यापित करें',
  'landing.business.b3Desc':
    'पहुँचने वाले ग्राहकों का त्वरित टोकन QR स्कैन या सीक्रेट कोड से स्पष्ट चेक-इन करें।',
  'landing.business.b4Title': 'सेवाएँ और उत्पाद संभालें',
  'landing.business.b4Desc':
    'सेवा अवधि, दुकान का कैटलॉग, स्टॉक स्थिति और नए ऑर्डर एक ही स्थान पर अपडेट रखें।',
  'landing.business.b5Title': 'लाइव कतार गतिविधि देखें',
  'landing.business.b5Desc':
    'प्रतीक्षारत ग्राहकों की संख्या, पूरी हुई बारियाँ और लाइव लॉबी डिस्प्ले बोर्ड एक साथ मॉनिटर करें।',

  // Landing Vision
  'landing.vision.eyebrow': 'हमारा दृष्टिकोण',
  'landing.vision.title': 'भोपाल से शुरुआत, मध्य प्रदेश और पूरे भारत के लिए निर्मित',
  'landing.vision.p1':
    'SmartQ की शुरुआत भोपाल के प्रमुख इलाकों—एमपी नगर, अरेरा कॉलोनी, न्यू मार्केट, कोलार रोड और हबीबगंज—से होती है, ताकि हर परिवार के लिए क्लिनिक, फार्मेसी, सैलून और नागरिक कार्यालयों की विज़िट सहज बन सके।',
  'landing.vision.p2':
    'हमारा लक्ष्य मध्य प्रदेश और भारत में एक शांत, जुड़ा हुआ स्थानीय सेवा नेटवर्क बनाना है जहाँ स्वतंत्र व्यवसायों को अपने आत्मीय स्थानीय स्पर्श के साथ आधुनिक कतार स्पष्टता मिले।',
  'landing.vision.point1': 'भोपाल इलाका मैपिंग और द्विभाषी हिंदी / अंग्रेजी सुगमता',
  'landing.vision.point2': 'मूल कतार अनुभव में निर्मित सीनियर सिटीजन प्राथमिकता',
  'landing.vision.point3': 'सत्यापित लिस्टिंग और पारदर्शी डेटा संचालन',
  'landing.vision.imgAlt':
    'भोपाल की बड़ी झील के पास आधुनिक स्थानीय दुकानों पर सुबह की सुनहरी रोशनी',
  'landing.vision.fallbackTitle': 'भोपाल प्रथम · मध्य प्रदेश',
  'landing.vision.fallbackDesc':
    'रोज़मर्रा की स्थानीय सेवाओं को सम्मानजनक डिजिटल कतारों से जोड़ना।',

  // Landing Final CTA
  'landing.cta.title': 'आपका समय कीमती है। SmartQ के साथ शुरुआत करें।',
  'landing.cta.description':
    'सेकंडों में अपना निःशुल्क ग्राहक या व्यवसाय मालिक खाता बनाएँ, या अभी लाइव डेमो सत्र आज़माएँ।',
  'landing.cta.getStarted': 'शुरू करें',

  // Landing Footer & Legal
  'landing.footer.tagline':
    'भोपाल, मध्य प्रदेश के लिए निर्मित स्थानीय सेवा खोज, लाइव डिजिटल कतार और काउंटर प्रबंधन।',
  'landing.footer.colCustomer': 'खोज और ग्राहक',
  'landing.footer.exploreServices': 'सेवाएँ खोजें',
  'landing.footer.myTokens': 'मेरे टोकन',
  'landing.footer.myOrdersBills': 'मेरे ऑर्डर और बिल',
  'landing.footer.visitHistory': 'विज़िट इतिहास',
  'landing.footer.colWorkspaces': 'वर्कस्पेस',
  'landing.footer.businessPortal': 'बिज़नेस पोर्टल',
  'landing.footer.staffWorkspace': 'स्टाफ़ वर्कस्पेस',
  'landing.footer.adminGovernance': 'एडमिन गवर्नेंस',
  'landing.footer.signInDemo': 'साइन इन / डेमो',
  'landing.footer.colPlatform': 'प्लेटफ़ॉर्म और कानूनी',
  'landing.footer.systemHealth': 'सिस्टम हेल्थ',
  'landing.footer.accountSettings': 'खाता सेटिंग्स',
  'landing.footer.privacyNotice': 'गोपनीयता सूचना',
  'landing.footer.termsOfUse': 'उपयोग की शर्तें',
  'landing.footer.copyright': '© {year} SmartQ 2.0 · भोपाल, मध्य प्रदेश',
  'landing.footer.supportNote':
    'खाता सहायता और सेवा सत्यापन सीधे SmartQ के भीतर प्रबंधित किया जाता है।',
  'landing.legal.privacyTitle': 'SmartQ गोपनीयता सूचना',
  'landing.legal.termsTitle': 'SmartQ उपयोग की शर्तें',
  'landing.legal.privacyP1':
    'SmartQ खाता विवरण, कतार टोकन, ऑर्डर और सूचना प्राथमिकताएँ Supabase में Row-Level Security के साथ सुरक्षित रखता है ताकि प्रत्येक उपयोगकर्ता और व्यवसाय केवल अधिकृत रिकॉर्ड ही देख सके।',
  'landing.legal.privacyP2':
    'ब्राउज़र लोकेशन अनुमति वैकल्पिक है और केवल GPS द्वारा आस-पास की सेवाएँ खोजते समय माँगी जाती है। पुश सूचनाएँ आप खाता सेटिंग्स से कभी भी चालू या बंद कर सकते हैं।',
  'landing.legal.termsP1':
    'SmartQ में दिखाया गया अनुमानित प्रतीक्षा समय सक्रिय काउंटर और औसत सेवा अवधि के आधार पर लाइव अनुमान है, जो वॉक-इन या प्राथमिकता बारियों के अनुसार बदल सकता है।',
  'landing.legal.termsP2':
    'व्यवसाय मालिक अपने सेवा समय, काउंटर स्थिति और उत्पाद कैटलॉग को सटीक रखने के लिए उत्तरदायी हैं। डेमो सैंडबॉक्स खाते केवल SmartQ कार्यप्रणाली के परीक्षण के लिए हैं।',
  'landing.legal.close': 'बंद करें',
  'landing.legal.closeAria': 'संवाद बंद करें',

  // Smartphone Showcase
  'landing.phone.liveData': 'लाइव डेटा',
  'landing.phone.visualPreview': 'विज़ुअल झलक',
  'landing.phone.s1Title': 'आस-पास के व्यवसाय खोजें',
  'landing.phone.s1Subtitle': 'भोपाल में क्लिनिक, सैलून और फार्मेसी खोजें',
  'landing.phone.s2Title': 'इंटरैक्टिव मैप और स्थानीय स्थान',
  'landing.phone.s2Subtitle': 'इलाके और दूरी के अनुसार खुली सेवाएँ देखें',
  'landing.phone.s3Title': 'कतार टोकन बुकिंग',
  'landing.phone.s3Subtitle': 'निकलने से पहले सेवा और सीनियर प्राथमिकता चुनें',
  'landing.phone.s4Title': 'लाइव टोकन ट्रैकिंग और ETA',
  'landing.phone.s4Subtitle': 'रियल-टाइम में कतार स्थिति और स्मार्ट प्रतीक्षा समय देखें',
  'landing.phone.s5Title': 'पब्लिक लाइव डिस्प्ले बोर्ड',
  'landing.phone.s5Subtitle': 'वेटिंग-रूम स्क्रीन के लिए स्पष्ट काउंटर सूचना',
  'landing.phone.s6Title': 'बिज़नेस कतार डैशबोर्ड',
  'landing.phone.s6Subtitle': 'काउंटर संभालें, अगले टोकन बुलाएँ और ऑर्डर पूरे करें',
  'landing.phone.searchPlaceholder': 'क्लिनिक, सैलून, फार्मेसी खोजें...',
  'landing.phone.locationTag': 'एमपी नगर · भोपाल',
  'landing.phone.sortedByProximity': 'नज़दीकी क्रम में',
  'landing.phone.catHealthcare': 'स्वास्थ्य',
  'landing.phone.catPharmacy': 'फार्मेसी',
  'landing.phone.catServices': 'सेवाएँ',
  'landing.phone.bookableNow': 'बुकिंग चालू',
  'landing.phone.listed': 'सूचीबद्ध',
  'landing.phone.clinicName': 'एमपी नगर केयर क्लिनिक',
  'landing.phone.clinicMeta': 'ज़ोन II, भोपाल · 2 सक्रिय काउंटर',
  'landing.phone.queueOpenWaiting': 'कतार खुली · 4 प्रतीक्षारत',
  'landing.phone.viewProfile': 'प्रोफ़ाइल देखें →',
  'landing.phone.chooseServiceHint': 'अपना टोकन बुक करने के लिए सेवा काउंटर चुनें',
  'landing.phone.opdService': 'सामान्य OPD परामर्श',
  'landing.phone.opdMeta': 'डेस्क 1 · औसत 12 मिनट',
  'landing.phone.diagService': 'डायग्नोस्टिक्स और सैंपल डेस्क',
  'landing.phone.diagMeta': 'डेस्क 2 · औसत 8 मिनट',
  'landing.phone.twoWaiting': '2 प्रतीक्षारत',
  'landing.phone.seniorTitle': 'सीनियर सिटीजन प्राथमिकता',
  'landing.phone.seniorMeta': 'निष्पक्ष 2:1 प्राथमिकता संतुलन',
  'landing.phone.bookDigitalToken': 'डिजिटल टोकन बुक करें',
  'landing.phone.activePass': 'सक्रिय टोकन पास',
  'landing.phone.confirmed': 'पुष्टि हुई',
  'landing.phone.yourToken': 'आपका टोकन',
  'landing.phone.estimatedWait': 'अनुमानित समय',
  'landing.phone.serving': 'अभी सेवा',
  'landing.phone.ahead': 'आपसे आगे',
  'landing.phone.counter': 'काउंटर',
  'landing.phone.desk1': 'डेस्क 1',
  'landing.phone.qrReady': 'चेक-इन QR तैयार',
  'landing.phone.qrReadySub': 'बुलाए जाने पर डेस्क 1 पर दिखाएँ',
  'landing.phone.alertNote': 'आपसे आगे 1 व्यक्ति शेष रहने पर पुश और वॉइस अलर्ट चालू।',
  'landing.phone.lobbyBoard': 'लॉबी डिस्प्ले बोर्ड',
  'landing.phone.liveSync': 'लाइव सिंक',
  'landing.phone.desk1Opd': 'डेस्क 1 · OPD',
  'landing.phone.nowServing': 'अभी चल रहा है',
  'landing.phone.desk2Priority': 'डेस्क 2 · प्राथमिकता',
  'landing.phone.seniorCitizen': 'वरिष्ठ नागरिक',
  'landing.phone.upNext': 'कतार में अगले नंबर',
  'landing.phone.scanQrFooter': 'फ़ोन से लाइन में जुड़ने के लिए प्रवेश द्वार का QR स्कैन करें',
  'landing.phone.waitingLabel': 'प्रतीक्षारत',
  'landing.phone.avgTurnLabel': 'औसत बारी',
  'landing.phone.desk1Active': 'डेस्क 1 सक्रिय टोकन',
  'landing.phone.markCompleted': 'पूर्ण चिह्नित करें',
  'landing.phone.callNext': 'अगला बुलाएँ (A-12)',
  'landing.phone.orderSample': 'ऑर्डर #SQ-204 · ₹600',
  'landing.phone.orderMeta': '2 आइटम · दुकान पर भुगतान',
  'landing.phone.confirm': 'पुष्टि करें',
  'landing.phone.prevAria': 'पिछली SmartQ स्क्रीन',
  'landing.phone.nextAria': 'अगली SmartQ स्क्रीन',
  'landing.phone.previewAria': '{title} झलक देखें',
  'landing.phone.resumeAria': 'ऑटो प्रीव्यू फिर शुरू करें',
  'landing.phone.pauseAria': 'ऑटो प्रीव्यू रोकें',

  // Live Product Showcase Section
  'landing.showcase.eyebrow': 'लाइव प्रोडक्ट झलक',
  'landing.showcase.title': 'कतार के हर चरण और हर स्क्रीन के लिए निर्मित',
  'landing.showcase.description':
    'देखें कि SmartQ ग्राहक मोबाइल पास, फ्रंट-डेस्क काउंटर कंसोल और लॉबी डिस्प्ले बोर्ड को एक साथ कैसे जोड़ता है।',
  'landing.showcase.tabsAria': 'कार्यप्रणाली झलक मोड',
  'landing.showcase.tabCustomer': 'ग्राहक टोकन और ETA',
  'landing.showcase.tabBusiness': 'बिज़नेस कतार कंसोल',
  'landing.showcase.tabDisplay': 'पब्लिक लाइव डिस्प्ले',
  'landing.showcase.stageCaption': 'SmartQ कार्यप्रणाली की इंटरैक्टिव झलक',
  'landing.showcase.openDirectory': 'लाइव डायरेक्टरी खोलें →',
  'landing.showcase.tryDemo': 'डेमो मोड में आज़माएँ →',
  'landing.showcase.custScreenTitle': 'ग्राहक लाइव टोकन स्क्रीन',
  'landing.showcase.activeToken': 'सक्रिय टोकन',
  'landing.showcase.nowServing': 'अभी चल रहा है',
  'landing.showcase.smartEta': 'स्मार्ट ETA',
  'landing.showcase.visitorsAhead': '3 ग्राहक आगे',
  'landing.showcase.updatesAuto': 'अपने-आप अपडेट होता है',
  'landing.showcase.qrSecretNote': 'काउंटर चेक-इन पर QR कोड से सत्यापन',
  'landing.showcase.billNote': 'जुड़ा हुआ डिजिटल बिल /orders में तैयार',
  'landing.showcase.custHeading': 'बुकिंग से चेक-इन तक रियल-टाइम स्पष्टता',
  'landing.showcase.custBody':
    'ग्राहकों को लाइन की गति का अंदाज़ा नहीं लगाना पड़ता। SmartQ सक्रिय काउंटर और औसत सेवा समय से प्रतीक्षा अनुमान निकालता है और हर डिवाइस पर लाइव अपडेट भेजता है।',
  'landing.showcase.custPoint1': 'योजना बदलने पर एक टैप में टोकन रद्द करने की सुविधा',
  'landing.showcase.custPoint2': 'हिंदी और अंग्रेजी में सूचनाएँ तथा वॉइस सहायता',
  'landing.showcase.custPoint3': 'दुकान के ऑर्डर के साथ प्रिंट करने योग्य PDF डिजिटल बिल',
  'landing.showcase.bizConsoleTitle': 'ओनर और स्टाफ़ कतार कंसोल',
  'landing.showcase.activeDesks': 'सक्रिय डेस्क',
  'landing.showcase.servedToday': 'आज पूर्ण सेवाएँ',
  'landing.showcase.row1Label': 'सीनियर प्राथमिकता · डेस्क 2',
  'landing.showcase.row1Status': 'अभी सेवा चालू',
  'landing.showcase.row2Label': 'सामान्य OPD · डेस्क 1',
  'landing.showcase.row2Status': 'बुलाया गया · 4 मि ग्रेस',
  'landing.showcase.row3Label': 'डायग्नोस्टिक्स · डेस्क 2',
  'landing.showcase.row3Status': 'कतार में अगला',
  'landing.showcase.bizHeading': 'व्यस्त काउंटरों के लिए शांत और सरल नियंत्रण',
  'landing.showcase.bizBody':
    'दुकान मालिक और काउंटर स्टाफ़ अलग-अलग वर्कस्पेस से टोकन बुलाने, रीकॉल करने, QR सत्यापित करने, नो-शो संभालने और ऑर्डर पूरे करने का काम आसानी से करते हैं।',
  'landing.showcase.launchOwnerDemo': 'ओनर डेमो शुरू करें',
  'landing.showcase.displayTitle': 'पब्लिक वेटिंग-रूम डिस्प्ले',
  'landing.showcase.proceedCounter': 'कृपया काउंटर पर पधारें',
  'landing.showcase.priorityLaneActive': 'प्राथमिकता लेन सक्रिय',
  'landing.showcase.upNext': 'अगले नंबर:',
  'landing.showcase.autoRefresh': 'स्वतः अपडेट होने वाला लाइव फ़ीड',
  'landing.showcase.displayHeading': 'किसी भी लॉबी स्क्रीन को लाइव डिस्प्ले बोर्ड बनाएँ',
  'landing.showcase.displayBody':
    'हर बुकिंग-सक्षम व्यवसाय को वेटिंग-रूम टीवी या टैबलेट के लिए एक समर्पित फुल-स्क्रीन पब्लिक URL मिलता है, जिससे वॉक-इन और ऑनलाइन ग्राहक बिना शोर के सही जानकारी पाते हैं।',
  'landing.showcase.displayFootnote':
    'आपके बिज़नेस पोर्टल से प्रिंट होने वाले A4 शॉप QR पोस्टर के साथ सहजता से जुड़ता है।',

  // Hero Visual Composition & Genuine Metrics Strip
  'landing.hero.ctaExplore': 'आस-पास की सेवाएँ खोजें',
  'landing.hero.ctaDemo': 'लाइव डेमो देखें',
  'landing.hero.viewStory': 'लाइव दृश्य',
  'landing.hero.viewApp': 'इंटरैक्टिव ऐप',
  'landing.hero.sceneAlt':
    'भोपाल के एक आधुनिक स्थानीय क्लिनिक और कैफ़े में स्मार्टफ़ोन पर अपना लाइव SmartQ डिजिटल टोकन देखती भारतीय ग्राहक',
  'landing.hero.sceneCaption': 'एमपी नगर और अरेरा कॉलोनी · भोपाल',
  'landing.hero.floatTokenLabel': 'आपका डिजिटल टोकन',
  'landing.hero.floatTokenValue': 'A-14',
  'landing.hero.floatTokenSub': 'OPD डेस्क 1 · पुष्टि हो गई',
  'landing.hero.floatEtaLabel': 'अनुमानित इंतज़ार',
  'landing.hero.floatEtaValue': '~12 मिनट',
  'landing.hero.floatEtaSub': 'लाइव काउंटर गति',
  'landing.hero.floatStatusLabel': 'लाइव कतार स्थिति',
  'landing.hero.floatStatusValue': 'अभी चल रहा है A-11 · 3 आगे',
  'landing.stats.businessesLabel': 'लाइव भोपाल व्यवसाय',
  'landing.stats.localitiesLabel': 'भोपाल के प्रमुख इलाके',
  'landing.stats.languagesLabel': 'भाषा समर्थन (EN / हिंदी)',
  'landing.stats.themesLabel': 'चुनिंदा विज़ुअल थीम',
  'landing.stats.workflowsLabel': 'एकीकृत कतार सुविधाएँ',

  // 15-Feature Visual Storytelling Chapters
  'landing.stories.eyebrow': 'विज़ुअल फ़ीचर स्टोरीटेलिंग',
  'landing.stories.title': 'भारतीय मोहल्लों और स्थानीय सेवाओं के लिए बनी हर सुविधा',
  'landing.stories.description':
    'जानें कि SmartQ किस तरह दुकान खोजने, QR चेक-इन, लाइव ETA, सीनियर प्राथमिकता, काउंटर प्रबंधन, डिजिटल ऑर्डर और द्विभाषी अलर्ट को सरल बनाता है।',
  'landing.stories.chapter1Label': '01. ग्राहक खोज और डिजिटल कतार अनुभव',
  'landing.stories.chapter2Label': '02. डैशबोर्ड, स्टाफ़, ऑर्डर और समावेशी पहुँच',
  'landing.stories.filterAll': 'सभी सुविधाएँ',
  'landing.stories.filterCustomer': 'ग्राहक यात्रा',
  'landing.stories.filterBusiness': 'दुकान और स्टाफ़',
  'landing.stories.filterAccess': 'भाषा और अलर्ट',

  'landing.stories.s1Tag': '01 · व्यवसाय खोज',
  'landing.stories.s1Title': 'भरोसेमंद स्थानीय दुकानें और क्लिनिक खोजें',
  'landing.stories.s1Desc':
    'अपने क्षेत्र के क्लिनिक, फ़ार्मेसी, सैलून और सेवा केंद्रों को लाइव कतार स्थिति और सत्यापित विवरण के साथ खोजें।',
  'landing.stories.s1Alt':
    'भोपाल के स्थानीय बाज़ार की सुबह की झलक जहाँ क्लिनिक, फ़ार्मेसी, सैलून और किराना दुकानें स्थित हैं',

  'landing.stories.s2Tag': '02 · आस-पास की सेवाएँ',
  'landing.stories.s2Title': 'भोपाल के इलाके और इंटरैक्टिव लाइव मैप',
  'landing.stories.s2Desc':
    'एमपी नगर, अरेरा कॉलोनी, न्यू मार्केट, कोलार रोड या GPS दूरी के अनुसार सबसे नज़दीकी खुली सेवाएँ देखें।',
  'landing.stories.s2Alt':
    'भोपाल की बड़ी झील के पास आधुनिक स्थानीय दुकानों और शांत सुबह की वास्तुकला का दृश्य',

  'landing.stories.s3Tag': '03 · डिजिटल टोकन बुकिंग',
  'landing.stories.s3Title': 'टैप से या प्रवेश द्वार QR से तुरंत बुकिंग',
  'landing.stories.s3Desc':
    'रिसेप्शन काउंटर पर रखा QR स्टैंडी स्कैन करें या घर से ही कुछ सेकंड में अपना सत्यापित डिजिटल टोकन लें।',
  'landing.stories.s3Alt':
    'आधुनिक भारतीय क्लिनिक काउंटर पर स्मार्टफ़ोन से QR कोड स्टैंडी स्कैन करती ग्राहक',

  'landing.stories.s4Tag': '04 · लाइव कतार ट्रैकिंग',
  'landing.stories.s4Title': 'फ़ोन पर हर पल अपडेट होता आपका नंबर',
  'landing.stories.s4Desc':
    'अभी चल रहा टोकन, आपसे आगे के ग्राहक और काउंटर की जानकारी Supabase Realtime से अपने-आप अपडेट होती है।',

  'landing.stories.s5Tag': '05 · स्मार्ट ETA',
  'landing.stories.s5Title': 'सक्रिय काउंटर पर आधारित सटीक प्रतीक्षा अनुमान',
  'landing.stories.s5Desc':
    'सक्रिय काउंटरों, सेवा समय और कतार की लंबाई के आधार पर सही समय पर पहुँचने का स्पष्ट अनुमान पाएँ।',

  'landing.stories.s6Tag': '06 · QR आधारित प्रवेश',
  'landing.stories.s6Title': 'तुरंत दुकान चेक-इन और टोकन सत्यापन',
  'landing.stories.s6Desc':
    'दुकान के प्रवेश द्वार पर प्रिंट किया गया A4 QR पोस्टर ग्राहक के टोकन QR के साथ मिलकर सुचारु चेक-इन सुनिश्चित करता है।',

  'landing.stories.s7Tag': '07 · सीनियर सिटीजन प्राथमिकता',
  'landing.stories.s7Title': 'वरिष्ठ नागरिकों के लिए सम्मानजनक प्राथमिकता',
  'landing.stories.s7Desc':
    'निष्पक्ष 2:1 संतुलन प्रणाली सुनिश्चित करती है कि वरिष्ठ नागरिकों को बिना किसी असुविधा के पहले सेवा मिले।',
  'landing.stories.s7Alt':
    'भारतीय क्लिनिक में वरिष्ठ दंपति का सम्मानपूर्वक स्वागत कर उन्हें पहले काउंटर तक ले जाती स्टाफ़ सदस्य',

  'landing.stories.s8Tag': '08 · ग्राहक डैशबोर्ड',
  'landing.stories.s8Title': 'टोकन, ऑर्डर और इतिहास एक ही जगह',
  'landing.stories.s8Desc':
    'चालू टोकन देखें, पुरानी विज़िट जाँचें, PDF डिजिटल बिल डाउनलोड करें और अपने अलर्ट आसानी से संभालें।',
  'landing.stories.s8Alt':
    'आरामदायक प्रांगण में बैठकर अपने स्मार्टफ़ोन पर SmartQ डैशबोर्ड देखती भारतीय ग्राहक',

  'landing.stories.s9Tag': '09 · व्यवसाय मालिक डैशबोर्ड',
  'landing.stories.s9Title': 'दुकान और कतार पर संपूर्ण नियंत्रण',
  'landing.stories.s9Desc':
    'सेवाएँ, खुलने का समय, एकाधिक काउंटर, प्राथमिकता नियम, उत्पाद स्टॉक और प्रिंट करने योग्य QR पोस्टर संभालें।',
  'landing.stories.s9Alt':
    'आधुनिक काउंटर पर टैबलेट के माध्यम से लाइव डिजिटल कतार प्रबंधित करती भारतीय व्यवसाय मालिक और स्टाफ़',

  'landing.stories.s10Tag': '10 · स्टाफ़ वर्कस्पेस',
  'landing.stories.s10Title': 'काउंटर ऑपरेटर के लिए तेज़ और सरल स्क्रीन',
  'landing.stories.s10Desc':
    'एक हाथ से अगला टोकन बुलाने, रीकॉल करने, QR सत्यापित करने और सेवा पूर्ण करने का सहज नियंत्रण।',

  'landing.stories.s11Tag': '11 · एडमिन डैशबोर्ड',
  'landing.stories.s11Title': 'व्यवसाय सत्यापन और भोपाल डायरेक्टरी प्रबंधन',
  'landing.stories.s11Desc':
    'दुकानों के सत्यापन आवेदन, प्लेटफ़ॉर्म विश्लेषण, डेटा इम्पोर्ट और ऑडिट लॉग्स को व्यवस्थित ढंग से संभालें।',

  'landing.stories.s12Tag': '12 · डिजिटल ऑर्डर',
  'landing.stories.s12Title': 'स्थानीय दुकान के उत्पाद और पिकअप डिजिटल बिल',
  'landing.stories.s12Desc':
    'फ़ार्मेसी और स्थानीय स्टोर का कैटलॉग देखें, दुकान पर भुगतान वाला ऑर्डर दें और साफ़ PDF बिल प्राप्त करें।',
  'landing.stories.s12Alt':
    'स्थानीय भारतीय स्टोर में दुकानदार द्वारा स्मार्टफ़ोन रसीद दिखाने वाली ग्राहक को तैयार पिकअप बैग सौंपते हुए',

  'landing.stories.s13Tag': '13 · बहुभाषी समर्थन',
  'landing.stories.s13Title': 'हर स्क्रीन पर सहज English और हिंदी',
  'landing.stories.s13Desc':
    'मेनू, टोकन पास, वॉइस असिस्टेंट और लाइव अलर्ट में बिना पेज रीलोड किए तुरंत भाषा बदलें।',

  'landing.stories.s14Tag': '14 · स्मार्ट सूचनाएँ',
  'landing.stories.s14Title': 'बारी आने, कॉल और ऑर्डर तैयार होने के अलर्ट',
  'landing.stories.s14Desc':
    'आपकी बारी पास आने, काउंटर से बुलाए जाने या ऑर्डर तैयार होने पर तुरंत इन-ऐप और पुश सूचनाएँ पाएँ।',

  // 4-Step Visual Journey (How SmartQ Works)
  'landing.how.s4Title': 'सही समय पर पहुँचें और डिजिटल बिल पाएँ',
  'landing.how.s4Desc':
    'काउंटर पर टोकन QR दिखाएँ, प्री-ऑर्डर किया सामान आसानी से लें और PDF बिल अपने इतिहास में सुरक्षित रखें।',
  'landing.how.step1Badge': 'चरण 01 · खोजें',
  'landing.how.step2Badge': 'चरण 02 · बुक / QR स्कैन',
  'landing.how.step3Badge': 'चरण 03 · लाइव ETA देखें',
  'landing.how.step4Badge': 'चरण 04 · सेवा पूर्ण',
  'landing.business.photoCaption': 'समन्वित काउंटर टैबलेट और ओनर कंसोल',
  'landing.showcase.photoNoteCustomer': 'घर या पास के कैफ़े से आरामदायक प्रतीक्षा',
  'landing.showcase.photoNoteBusiness': 'भारतीय दुकानों के लिए रियल-टाइम काउंटर समन्वय',
  'landing.showcase.photoNoteDisplay': 'लॉबी टीवी स्क्रीन के साथ प्रवेश QR चेक-इन',

  // Auth Card & Auth Page
  'auth.supabaseNotReadyTitle': 'Supabase अभी जुड़ा नहीं है',
  'auth.supabaseNotReadyDesc':
    'लॉगिन और डेमो सत्र के लिए VITE_SUPABASE_URL और VITE_SUPABASE_ANON_KEY आवश्यक हैं।',
  'auth.systemHealth': 'सिस्टम हेल्थ',
  'auth.activeDemoSession': 'सक्रिय डेमो सैंडबॉक्स सत्र',
  'auth.signedInLabel': 'साइन इन हैं',
  'auth.welcomeBack': 'वापसी पर स्वागत है, {name}',
  'auth.memberFallback': 'SmartQ सदस्य',
  'auth.accountRole': 'खाता भूमिका:',
  'auth.openStaffWorkspace': 'स्टाफ़ वर्कस्पेस खोलें',
  'auth.openWorkspace': 'वर्कस्पेस खोलें',
  'auth.exploreBhopal': 'भोपाल सेवाएँ खोजें',
  'auth.exitDemo': 'डेमो बंद करें',
  'auth.signOut': 'साइन आउट',
  'auth.modeAria': 'प्रमाणीकरण मोड',
  'auth.tabSignIn': 'साइन इन',
  'auth.tabSignUp': 'नया खाता',
  'auth.tabDemo': 'डेमो देखें',
  'auth.demoIntro':
    'लाइव कतार टोकन, काउंटर संचालन या एडमिन सत्यापन आज़माने के लिए वास्तविक डेटाबेस-आधारित डेमो सत्र शुरू करें।',
  'auth.demoCustomerTitle': 'ग्राहक डेमो',
  'auth.demoCustomerDesc': 'भोपाल की दुकानें खोजें, टोकन बुक करें और लाइव ETA देखें।',
  'auth.demoCustomerCta': 'ग्राहक डेमो शुरू करें',
  'auth.demoOwnerTitle': 'दुकान मालिक डेमो',
  'auth.demoOwnerDesc': 'कतार कंसोल चलाएँ, टोकन बुलाएँ और ऑर्डर संभालें।',
  'auth.demoOwnerCta': 'ओनर डेमो शुरू करें',
  'auth.demoAdminTitle': 'एडमिन डेमो',
  'auth.demoAdminPasscodeBadge': 'पासकोड आवश्यक',
  'auth.demoAdminDesc': 'सत्यापन कतार, भोपाल डेटा इम्पोर्टर और ऑडिट लॉग्स।',
  'auth.demoAdminUnlock': 'एडमिन खोलें',
  'auth.demoAdminDisabled': 'अक्षम',
  'auth.demoAdminPasscodeLabel': 'एडमिन डेमो पासकोड',
  'auth.demoAdminPasscodePlaceholder': 'एडमिन डेमो पासकोड दर्ज करें',
  'auth.demoAdminVerifying': 'सत्यापन हो रहा है...',
  'auth.demoAdminVerifyCta': 'सत्यापित करें और साइन इन',
  'auth.demoSetupRequired': 'सेटअप आवश्यक',
  'auth.signingIn': 'साइन इन हो रहा है...',
  'auth.creatingAccount': 'खाता बन रहा है...',
  'auth.backToSignIn': 'साइन इन पर लौटें',
  'auth.protectedByRls': 'Supabase RLS द्वारा सुरक्षित',
  'auth.fullNameLabel': 'पूरा नाम',
  'auth.fullNamePlaceholder': 'आरव शर्मा',
  'auth.accountRoleLabel': 'खाता भूमिका',
  'auth.roleCustomer': 'ग्राहक',
  'auth.roleCustomerDesc': 'आस-पास की सेवाएँ खोजें, टोकन लें और लाइव ETA देखें।',
  'auth.roleOwner': 'व्यवसाय मालिक',
  'auth.roleOwnerDesc': 'काउंटर, लाइव कतार, उत्पाद और शॉप QR प्रबंधित करें।',
  'auth.emailLabel': 'ईमेल पता',
  'auth.emailPlaceholder': 'you@example.com',
  'auth.passwordLabel': 'पासवर्ड',
  'auth.passwordPlaceholder': 'कम से कम 6 अक्षर',
  'auth.confirmPasswordLabel': 'पासवर्ड की पुष्टि करें',
  'auth.confirmPasswordPlaceholder': 'पासवर्ड दोबारा दर्ज करें',
  'auth.newToSmartQ': 'SmartQ पर नए हैं? नया खाता बनाएँ',
  'auth.errInvalidEmail': 'कृपया एक मान्य ईमेल पता दर्ज करें।',
  'auth.errShortPassword': 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।',
  'auth.errShortName': 'कृपया अपना पूरा नाम दर्ज करें (कम से कम 2 अक्षर)।',
  'auth.errInvalidRole': 'कृपया ग्राहक या व्यवसाय मालिक चुनें।',
  'auth.errPasswordMismatch': 'दोनों पासवर्ड मेल नहीं खाते।',
  'auth.errAdminPasscodeRequired': 'प्रमाणीकरण के लिए एडमिन डेमो पासकोड दर्ज करें।',
  'auth.signupSuccessConfirm':
    'खाता बन गया है। साइन इन करने से पहले कृपया अपना ईमेल इनबॉक्स जाँचकर पता सत्यापित करें।',
  'auth.page.overview': 'अवलोकन',
  'auth.page.backHome': 'SmartQ होम पर लौटें',
  'auth.page.subtitle':
    'अपने SmartQ खाते से साइन इन करें, ग्राहक या व्यवसाय मालिक प्रोफ़ाइल बनाएँ, या लाइव डेमो सत्र शुरू करें।',
  'customer.hubTitle': 'ग्राहक कतार और ऑर्डर हब',
  'customer.hubDesc':
    'अपने लाइव डिजिटल टोकन, पिकअप ऑर्डर, पिछली विज़िट और टर्न अलर्ट एक ही स्थान पर देखें।',
  'customer.activeTokensCard': 'सक्रिय टोकन',
  'customer.recentOrdersCard': 'पिकअप ऑर्डर',
  'customer.bookNewVisit': 'स्थानीय सेवाएँ खोजें',
  'customer.alertsSettings': 'टर्न और पुश अलर्ट',
  'tokens.switchCounter': 'काउंटर बदलें',
  'tokens.switchingCounter': 'काउंटर अपडेट हो रहा है...',
  'tokens.anyCounter': 'कोई भी उपलब्ध काउंटर',
  'tokens.bookAgain': 'फिर से बुक करें',
  'tokens.pendingFeedbackBanner': 'आपकी पूर्ण हुई विज़िट फ़ीडबैक के लिए तैयार हैं।',
  'tokens.rateCompletedVisits': 'विज़िट की समीक्षा करें',
};

const TRANSLATIONS: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en: EN_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
};

const HI_CATEGORY_LABELS: Record<
  ServiceCategoryId,
  { label: string; shortLabel: string; description: string }
> = {
  healthcare: {
    label: 'स्वास्थ्य सेवाएँ',
    shortLabel: 'स्वास्थ्य',
    description: 'अस्पताल, क्लिनिक, जांच केंद्र और मेडिकल स्टोर',
  },
  personal_care: {
    label: 'सैलून और बार्बर',
    shortLabel: 'सैलून / बार्बर',
    description: 'हेयर सैलून, नाई की दुकान, ब्यूटी पार्लर और स्पा',
  },
  shopping: {
    label: 'किराना और शॉपिंग',
    shortLabel: 'किराना / शॉपिंग',
    description: 'किराना स्टोर, सुपरमार्केट, फल-सब्ज़ी और रोज़मर्रा का सामान',
  },
  food: {
    label: 'खाना, रेस्टोरेंट और कैफे',
    shortLabel: 'खाना और कैफे',
    description: 'रेस्टोरेंट, कैफे, बेकरी, मिठाई और टेकअवे',
  },
  utilities: {
    label: 'सरकारी और बिल सेवाएँ',
    shortLabel: 'सरकारी / बिल',
    description: 'नगर निगम केंद्र, बिजली-पानी बिल और नागरिक सुविधा केंद्र',
  },
  automotive: {
    label: 'गाड़ी और रिपेयर',
    shortLabel: 'गाड़ी / रिपेयर',
    description: 'सर्विस सेंटर, गैराज, टायर और वाहन धुलाई',
  },
  financial: {
    label: 'बैंक और वित्तीय सेवाएँ',
    shortLabel: 'बैंक / फाइनेंस',
    description: 'बैंक शाखा, बीमा, टैक्स और अकाउंटिंग सेवाएँ',
  },
  education: {
    label: 'शिक्षा और कोचिंग',
    shortLabel: 'शिक्षा / कोचिंग',
    description: 'कोचिंग सेंटर, एडमिशन डेस्क, लाइब्रेरी और ट्रेनिंग',
  },
  home_services: {
    label: 'घरेलू सेवाएँ',
    shortLabel: 'घरेलू सेवाएँ',
    description: 'इलेक्ट्रीशियन, प्लंबर, एसी/उपकरण रिपेयर और सफाई',
  },
  other: {
    label: 'अन्य स्थानीय सेवाएँ',
    shortLabel: 'अन्य सेवाएँ',
    description: 'अन्य स्थानीय दुकानें और सामुदायिक सेवाएँ',
  },
};

export function translate(
  lang: SupportedLanguage,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const dict = TRANSLATIONS[lang] ?? EN_TRANSLATIONS;
  let template = dict[key] ?? EN_TRANSLATIONS[key] ?? key;

  if (vars) {
    for (const [varName, value] of Object.entries(vars)) {
      template = template.replace(new RegExp(`\\{${varName}\\}`, 'g'), String(value));
    }
  }

  return template;
}

export function getLocalizedCategoryText(
  lang: SupportedLanguage,
  categoryId: ServiceCategoryId,
  fallback: { label: string; shortLabel: string; description: string }
): { label: string; shortLabel: string; description: string } {
  if (lang === 'hi') {
    return HI_CATEGORY_LABELS[categoryId] ?? fallback;
  }
  return fallback;
}

export function getLocalizedTokenStatusLabel(
  lang: SupportedLanguage,
  status: QueueTokenStatus
): string {
  const key = `tokenStatus.${status}` as TranslationKey;
  return translate(lang, key);
}
