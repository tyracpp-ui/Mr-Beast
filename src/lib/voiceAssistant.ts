import type { ServiceCategoryId } from './categories';
import type { SupportedLanguage } from './i18n';

export interface BrowserSpeechRecognitionEvent {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

export interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

export interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function createSpeechRecognitionInstance(
  locale: string
): BrowserSpeechRecognition | null {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) return null;
  const instance = new Ctor();
  instance.lang = locale;
  instance.interimResults = true;
  instance.continuous = false;
  instance.maxAlternatives = 1;
  return instance;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakAssistantReply(text: string, locale: string): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 0.98;
    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(locale.slice(0, 2).toLowerCase()));
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser autoplay / synthesis restrictions
  }
}

export function stopAssistantSpeech(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}

export type ParsedVoiceIntent =
  | { type: 'confirm_yes' }
  | { type: 'confirm_no' }
  | { type: 'check_tokens' }
  | { type: 'cancel_token' }
  | { type: 'book_token'; category: ServiceCategoryId | null; query: string }
  | { type: 'discover'; category: ServiceCategoryId | null; query: string };

const CATEGORY_KEYWORDS: Array<{ category: ServiceCategoryId; terms: string[] }> = [
  {
    category: 'healthcare',
    terms: [
      'hospital',
      'clinic',
      'doctor',
      'dr ',
      'medical',
      'pharmacy',
      'chemist',
      'dentist',
      'pathology',
      'lab',
      'dawai',
      'aspatal',
      'अस्पताल',
      'क्लिनिक',
      'डॉक्टर',
      'दवाई',
      'मेडिकल',
      'स्वास्थ्य',
    ],
  },
  {
    category: 'personal_care',
    terms: [
      'barber',
      'salon',
      'saloon',
      'haircut',
      'hair',
      'parlour',
      'parlor',
      'spa',
      'grooming',
      'naai',
      'nai',
      'सैलून',
      'नाई',
      'बार्बर',
      'पार्लर',
      'बाल',
    ],
  },
  {
    category: 'shopping',
    terms: [
      'grocery',
      'kirana',
      'supermarket',
      'store',
      'mart',
      'vegetable',
      'sabzi',
      'किराना',
      'शॉपिंग',
      'सब्ज़ी',
      'राशन',
    ],
  },
  {
    category: 'food',
    terms: [
      'food',
      'restaurant',
      'cafe',
      'bakery',
      'sweet',
      'mithai',
      'dhaba',
      'chai',
      'khana',
      'खाना',
      'रेस्टोरेंट',
      'कैफे',
      'मिठाई',
      'ढाबा',
    ],
  },
  {
    category: 'utilities',
    terms: [
      'utility',
      'electricity',
      'bijli',
      'water',
      'bill',
      'municipal',
      'nagar nigam',
      'government',
      'sarkari',
      'बिजली',
      'सरकारी',
      'नगर निगम',
    ],
  },
  {
    category: 'automotive',
    terms: [
      'garage',
      'mechanic',
      'car wash',
      'bike',
      'puncture',
      'automotive',
      'tyre',
      'गैराज',
      'मैकेनिक',
      'गाड़ी',
      'रिपेयर',
    ],
  },
  {
    category: 'financial',
    terms: ['bank', 'atm', 'insurance', 'tax', 'finance', 'बैंक', 'एटीएम', 'फाइनेंस'],
  },
  {
    category: 'education',
    terms: ['coaching', 'school', 'tuition', 'college', 'library', 'कोचिंग', 'स्कूल', 'पढ़ाई'],
  },
  {
    category: 'home_services',
    terms: [
      'plumber',
      'electrician',
      'carpenter',
      'ac repair',
      'cleaning',
      'प्लंबर',
      'इलेक्ट्रीशियन',
      'घरेलू',
    ],
  },
];

const YES_PATTERNS = [
  'yes',
  'yeah',
  'yep',
  'confirm',
  'ok',
  'okay',
  'sure',
  'haan',
  'han',
  'ha',
  'ji',
  'theek hai',
  'kar do',
  'kardo',
  'book karo',
  'हाँ',
  'हां',
  'जी',
  'ठीक है',
  'पुष्टि',
  'कर दो',
];

const NO_PATTERNS = [
  'no',
  'nope',
  'nah',
  'nahi',
  'nahin',
  'mat karo',
  'ruko',
  'chhodo',
  'stop',
  'नहीं',
  'मत करो',
  'छोड़ो',
  'रुकिए',
];

const CANCEL_PATTERNS = [
  'cancel',
  'radd',
  'hatana',
  'hatao',
  'छोड़ना',
  'रद्द',
  'कैंसल',
  'कैंसिल',
];

const TOKEN_STATUS_PATTERNS = [
  'my token',
  'token status',
  'queue status',
  'check token',
  'check queue',
  'kitna time',
  'kitna waqt',
  'kitne log',
  'mera token',
  'mera number',
  'meri bari',
  'मेरा टोकन',
  'टोकन स्टेटस',
  'मेरा नंबर',
  'कितना समय',
  'कितनी देर',
  'अपना टोकन',
];

const BOOK_PATTERNS = [
  'book',
  'token lo',
  'token lena',
  'token banao',
  'number lagao',
  'line mein',
  'join queue',
  'appointment',
  'बुक',
  'टोकन लो',
  'टोकन बनाओ',
  'नंबर लगाओ',
  'लाइन में',
];

function detectCategory(normalized: string): ServiceCategoryId | null {
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.terms.some((term) => normalized.includes(term))) {
      return entry.category;
    }
  }
  return null;
}

function cleanSearchQuery(raw: string): string {
  const fillers = [
    /\b(find|search|show|near me|nearby|please|book|token|queue|at|for|in|my|a|the|me|ko|ka|ki|ke|mein|me|paas|pass|karo|kardo|dikhao|chahiye|chahie|lena|hai)\b/gi,
    /(पास का|पास की|पास के|आस-पास|आसपास|दिखाओ|खोजो|बुक करो|टोकन|कृपया|मुझे|के लिए|में)/g,
  ];
  let cleaned = raw;
  for (const rx of fillers) {
    cleaned = cleaned.replace(rx, ' ');
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function parseVoiceIntent(
  rawText: string,
  hasPendingConfirmation: boolean
): ParsedVoiceIntent {
  const normalized = rawText.trim().toLowerCase();

  if (hasPendingConfirmation) {
    const isYes = YES_PATTERNS.some(
      (p) => normalized === p || normalized.startsWith(`${p} `) || normalized.includes(` ${p}`)
    );
    const isNo = NO_PATTERNS.some(
      (p) => normalized === p || normalized.startsWith(`${p} `) || normalized.includes(` ${p}`)
    );
    if (isYes && !isNo) return { type: 'confirm_yes' };
    if (isNo) return { type: 'confirm_no' };
  }

  if (CANCEL_PATTERNS.some((p) => normalized.includes(p))) {
    return { type: 'cancel_token' };
  }

  if (TOKEN_STATUS_PATTERNS.some((p) => normalized.includes(p))) {
    return { type: 'check_tokens' };
  }

  const category = detectCategory(normalized);
  const query = cleanSearchQuery(rawText);

  if (BOOK_PATTERNS.some((p) => normalized.includes(p))) {
    return {
      type: 'book_token',
      category,
      query,
    };
  }

  return {
    type: 'discover',
    category,
    query,
  };
}

export function detectPreferredReplyLanguage(
  rawText: string,
  currentLanguage: SupportedLanguage
): SupportedLanguage {
  // If Devanagari script is detected, reply in Hindi; otherwise honor current app language
  if (/[\u0900-\u097F]/.test(rawText)) {
    return 'hi';
  }
  return currentLanguage;
}
