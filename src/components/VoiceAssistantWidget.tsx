import {
  CheckCircle2,
  Crosshair,
  MapPin,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useLocationContext } from '../contexts/LocationContext';
import { getCategoryById } from '../lib/categories';
import {
  getLocalizedCategoryText,
  getLocalizedTokenStatusLabel,
  type SupportedLanguage,
} from '../lib/i18n';
import {
  getBrowserPermissionStatus,
  isPermissionPolicyBlocked,
  isRunningInIframe,
} from '../lib/location';
import { canCustomerCancelToken, isActiveTokenStatus } from '../lib/queue';
import type { RankedBusinessItem } from '../lib/ranking';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  createSpeechRecognitionInstance,
  detectPreferredReplyLanguage,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  parseVoiceIntent,
  speakAssistantReply,
  stopAssistantSpeech,
  type BrowserSpeechRecognition,
} from '../lib/voiceAssistant';
import {
  businessService,
  queueService,
  type CustomerTokenLiveView,
} from '../services';

interface AssistantMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  businesses?: RankedBusinessItem[];
  tokens?: CustomerTokenLiveView[];
  requiresSignIn?: boolean;
  openTokensLink?: boolean;
}

type PendingConfirmation =
  | {
      type: 'book_token';
      business: RankedBusinessItem;
      replyLang: SupportedLanguage;
    }
  | {
      type: 'cancel_token';
      tokenView: CustomerTokenLiveView;
      replyLang: SupportedLanguage;
    };

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function VoiceAssistantWidget() {
  const { isAuthenticated, user, role } = useAuth();
  const {
    location,
    localities,
    isDetectingGps,
    gpsError,
    gpsPermissionState,
    selectLocality,
    detectGpsLocation,
    clearGpsError,
  } = useLocationContext();
  const { language, speechLocale, t } = useLanguage();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [micStatus, setMicStatus] = useState<
    'idle' | 'listening' | 'denied' | 'iframe_restricted' | 'no_speech' | 'error' | 'unsupported'
  >(() => (isSpeechRecognitionSupported() ? 'idle' : 'unsupported'));
  const [micFeedback, setMicFeedback] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const isManualStopRef = useRef(false);
  const lastDiscoveredRef = useRef<RankedBusinessItem[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const micSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();

  // Initialize welcome message when opening for the first time
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([
        {
          id: makeId(),
          sender: 'assistant',
          text: t('voice.welcome'),
        },
      ]);
    }
  }, [isOpen, messages.length, t]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingConfirmation, isProcessing]);

  // Passively clear stale denied state if user re-enables microphone in browser settings
  useEffect(() => {
    if (!micSupported) return;
    let active = true;
    let statusRef: PermissionStatus | null = null;

    const handleChange = () => {
      if (!active || !statusRef) return;
      if (statusRef.state === 'granted' || statusRef.state === 'prompt') {
        setMicStatus((prev) => (prev === 'denied' || prev === 'iframe_restricted' ? 'idle' : prev));
        setMicFeedback(null);
      }
    };

    void getBrowserPermissionStatus('microphone').then((status) => {
      if (!active || !status) return;
      statusRef = status;
      status.addEventListener?.('change', handleChange);
    });

    return () => {
      active = false;
      statusRef?.removeEventListener?.('change', handleChange);
    };
  }, [micSupported]);

  useEffect(() => {
    return () => {
      isManualStopRef.current = true;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      stopAssistantSpeech();
    };
  }, []);

  const pushAssistantReply = useCallback(
    (
      payload: Omit<AssistantMessage, 'id' | 'sender'>,
      replyLang: SupportedLanguage
    ) => {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          sender: 'assistant',
          ...payload,
        },
      ]);
      if (voiceOutputEnabled && ttsSupported) {
        const locale = replyLang === 'hi' ? 'hi-IN' : 'en-IN';
        speakAssistantReply(payload.text, locale);
      }
    },
    [voiceOutputEnabled, ttsSupported]
  );

  const promptBookConfirmation = useCallback(
    (business: RankedBusinessItem, replyLang: SupportedLanguage) => {
      if (!isAuthenticated || !user?.id) {
        pushAssistantReply(
          {
            text:
              replyLang === 'hi'
                ? 'टोकन बुक करने के लिए पहले साइन इन करें।'
                : 'Please sign in first to book a digital queue token.',
            requiresSignIn: true,
          },
          replyLang
        );
        return;
      }

      if (role !== 'customer') {
        pushAssistantReply(
          {
            text:
              replyLang === 'hi'
                ? 'टोकन केवल कस्टमर अकाउंट से बुक किए जा सकते हैं।'
                : 'Queue tokens can only be booked with a customer account.',
          },
          replyLang
        );
        return;
      }

      if (business.queue_paused) {
        pushAssistantReply(
          {
            text:
              replyLang === 'hi'
                ? `${business.name} की लाइन अभी अस्थायी रूप से रुकी हुई है। कृपया थोड़ी देर बाद कोशिश करें।`
                : `${business.name} has paused its queue right now. Please check back shortly.`,
          },
          replyLang
        );
        return;
      }

      if (!business.supports_smartq_booking) {
        pushAssistantReply(
          {
            text:
              replyLang === 'hi'
                ? `${business.name} पर अभी ऑनलाइन टोकन बुकिंग चालू नहीं है। आप दुकान का पेज देख सकते हैं।`
                : `${business.name} does not have digital token booking enabled right now.`,
            businesses: [business],
          },
          replyLang
        );
        return;
      }

      setPendingConfirmation({
        type: 'book_token',
        business,
        replyLang,
      });

      const promptText =
        replyLang === 'hi'
          ? `क्या मैं ${business.name}${business.locality ? ` (${business.locality})` : ''} के लिए आपका टोकन बुक करूँ? "हाँ" बोलें या नीचे पुष्टि बटन दबाएँ।`
          : `Confirm booking a live queue token at ${business.name}${business.locality ? ` (${business.locality})` : ''}? Say "Yes" or tap Confirm below.`;

      pushAssistantReply({ text: promptText }, replyLang);
    },
    [isAuthenticated, user?.id, role, pushAssistantReply]
  );

  const executePendingConfirmation = useCallback(
    async (confirmation: PendingConfirmation) => {
      setPendingConfirmation(null);
      setIsProcessing(true);

      const { replyLang } = confirmation;

      if (confirmation.type === 'book_token') {
        if (!user?.id) {
          setIsProcessing(false);
          pushAssistantReply(
            { text: t('voice.signInRequired'), requiresSignIn: true },
            replyLang
          );
          return;
        }

        const existingRes = await queueService.getTodayActiveTokenForBusiness(
          user.id,
          confirmation.business.id
        );
        if (existingRes.data) {
          setIsProcessing(false);
          const tok = existingRes.data;
          const text =
            replyLang === 'hi'
              ? `${confirmation.business.name} में आज आपका टोकन ${tok.display_token} पहले से चालू है।`
              : `You already have an active token ${tok.display_token} today at ${confirmation.business.name}.`;
          pushAssistantReply({ text, openTokensLink: true }, replyLang);
          return;
        }

        const booked = await queueService.bookQueueToken({
          businessId: confirmation.business.id,
          source: 'voice_assistant',
        });

        if (booked.error || !booked.data) {
          setIsProcessing(false);
          const errMsg = booked.error || 'Unable to book token right now.';
          const text =
            replyLang === 'hi'
              ? `टोकन बुक नहीं हो सका: ${errMsg}`
              : `Could not book token: ${errMsg}`;
          pushAssistantReply({ text }, replyLang);
          return;
        }

        // Fetch fresh live queue position and ETA from Supabase
        const liveRes = await queueService.getCustomerLiveTokens(user.id);
        const liveView = liveRes.data?.find((v) => v.token.id === booked.data?.id) ?? null;
        setIsProcessing(false);

        const tokenLabel = booked.data.display_token;
        const ahead = liveView?.positionAhead ?? 0;
        const eta = liveView?.estimatedWaitMinutes;

        const text =
          replyLang === 'hi'
            ? `आपका टोकन ${tokenLabel} ${confirmation.business.name} में बुक हो गया है। आपसे आगे ${ahead} लोग हैं${eta !== null && eta !== undefined ? ` और अनुमानित इंतज़ार समय लगभग ${eta} मिनट है` : ''}।`
            : `Token ${tokenLabel} is booked at ${confirmation.business.name}. People ahead of you: ${ahead}${eta !== null && eta !== undefined ? `, estimated wait ~${eta} min` : ''}.`;

        pushAssistantReply(
          {
            text,
            tokens: liveView ? [liveView] : undefined,
            openTokensLink: true,
          },
          replyLang
        );
        return;
      }

      // Cancel token confirmation
      const cancelRes = await queueService.updateTokenStatus({
        tokenId: confirmation.tokenView.token.id,
        newStatus: 'cancelled',
        reason: 'Cancelled via SmartQ Voice Assistant',
      });
      setIsProcessing(false);

      if (cancelRes.error) {
        const text =
          replyLang === 'hi'
            ? `टोकन रद्द नहीं हो सका: ${cancelRes.error}`
            : `Could not cancel token: ${cancelRes.error}`;
        pushAssistantReply({ text }, replyLang);
        return;
      }

      const shopName = confirmation.tokenView.token.business_name ?? 'SmartQ Business';
      const tokenNo = confirmation.tokenView.token.display_token;
      const text =
        replyLang === 'hi'
          ? `${shopName} का आपका टोकन ${tokenNo} सफलतापूर्वक रद्द कर दिया गया है।`
          : `Your token ${tokenNo} at ${shopName} has been cancelled.`;
      pushAssistantReply({ text, openTokensLink: true }, replyLang);
    },
    [user?.id, pushAssistantReply, t]
  );

  const handleDeclineConfirmation = useCallback(() => {
    if (!pendingConfirmation) return;
    const replyLang = pendingConfirmation.replyLang;
    setPendingConfirmation(null);
    pushAssistantReply(
      {
        text:
          replyLang === 'hi'
            ? 'ठीक है, कोई बदलाव नहीं किया गया।'
            : 'Okay, no action was taken.',
      },
      replyLang
    );
  }, [pendingConfirmation, pushAssistantReply]);

  const handleUserUtterance = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed || isProcessing) return;

      const replyLang = detectPreferredReplyLanguage(trimmed, language);

      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          sender: 'user',
          text: trimmed,
        },
      ]);
      setInputText('');
      setInterimTranscript('');

      const intent = parseVoiceIntent(trimmed, Boolean(pendingConfirmation));

      if (pendingConfirmation && intent.type === 'confirm_yes') {
        await executePendingConfirmation(pendingConfirmation);
        return;
      }

      if (pendingConfirmation && intent.type === 'confirm_no') {
        handleDeclineConfirmation();
        return;
      }

      // Handle conversational greetings & help requests reliably without triggering empty DB lookups
      const lowerTrimmed = trimmed.toLowerCase();
      if (
        /^(hi|hello|hey|namaste|namaskar|help|what can you do|guide|नमस्ते|मदद|सहायता)[!.?\s]*$/i.test(
          lowerTrimmed
        )
      ) {
        const helpText =
          replyLang === 'hi'
            ? 'नमस्ते! मैं भोपाल में नज़दीकी क्लिनिक, सैलून, बैंक या सरकारी केंद्र खोजने, आपका लाइव टोकन स्टेटस दिखाने, या टोकन बुक/रद्द करने में मदद कर सकता हूँ। नीचे कोई भी बटन दबाएँ या लिखें।'
            : 'Hello! I can help you find nearby clinics, hospitals, salons, or banks in Bhopal, check your live token & ETA, or book/cancel a queue token. Try "Nearby hospital" or "My token status".';
        pushAssistantReply({ text: helpText }, replyLang);
        return;
      }

      if (!isSupabaseConfigured) {
        pushAssistantReply({ text: t('voice.supabaseNotConnected') }, replyLang);
        return;
      }

      // Check active tokens
      if (intent.type === 'check_tokens') {
        if (!isAuthenticated || !user?.id) {
          pushAssistantReply(
            { text: t('voice.signInRequired'), requiresSignIn: true },
            replyLang
          );
          return;
        }

        setIsProcessing(true);
        const liveRes = await queueService.getCustomerLiveTokens(user.id);
        setIsProcessing(false);

        if (liveRes.error) {
          pushAssistantReply({ text: liveRes.error }, replyLang);
          return;
        }

        const active = (liveRes.data ?? []).filter((v) => isActiveTokenStatus(v.token.status));
        if (active.length === 0) {
          const text =
            replyLang === 'hi'
              ? 'अभी आपका कोई चालू टोकन नहीं है। आप मुझसे पास की दुकान खोजने के लिए कह सकते हैं।'
              : 'You have no active queue tokens right now. Ask me to find nearby shops or services.';
          pushAssistantReply({ text }, replyLang);
          return;
        }

        const top = active[0];
        const statusText = getLocalizedTokenStatusLabel(replyLang, top.token.status);
        const shopName = top.token.business_name ?? 'SmartQ Business';
        const etaPart =
          top.estimatedWaitMinutes !== null
            ? replyLang === 'hi'
              ? ` और अनुमानित समय लगभग ${top.estimatedWaitMinutes} मिनट है`
              : `, estimated wait ~${top.estimatedWaitMinutes} min`
            : '';

        const text =
          replyLang === 'hi'
            ? `${shopName} में आपका टोकन ${top.token.display_token} (${statusText}) है। आपसे आगे ${top.positionAhead} लोग हैं${etaPart}।`
            : `Your token ${top.token.display_token} at ${shopName} is ${statusText}. ${top.positionAhead} ahead of you${etaPart}.`;

        pushAssistantReply({ text, tokens: active, openTokensLink: true }, replyLang);
        return;
      }

      // Cancel active token (requires explicit confirmation)
      if (intent.type === 'cancel_token') {
        if (!isAuthenticated || !user?.id) {
          pushAssistantReply(
            { text: t('voice.signInRequired'), requiresSignIn: true },
            replyLang
          );
          return;
        }

        setIsProcessing(true);
        const liveRes = await queueService.getCustomerLiveTokens(user.id);
        setIsProcessing(false);

        if (liveRes.error) {
          pushAssistantReply({ text: liveRes.error }, replyLang);
          return;
        }

        const cancellable = (liveRes.data ?? []).find((v) =>
          canCustomerCancelToken(v.token.status)
        );
        if (!cancellable) {
          const text =
            replyLang === 'hi'
              ? 'अभी कोई रद्द करने योग्य चालू टोकन नहीं मिला।'
              : 'No waiting or recalled active token was found to cancel.';
          pushAssistantReply({ text }, replyLang);
          return;
        }

        setPendingConfirmation({
          type: 'cancel_token',
          tokenView: cancellable,
          replyLang,
        });

        const shopName = cancellable.token.business_name ?? 'SmartQ Business';
        const text =
          replyLang === 'hi'
            ? `क्या आप ${shopName} का टोकन ${cancellable.token.display_token} रद्द करना चाहते हैं? "हाँ" बोलें या नीचे पुष्टि दबाएँ।`
            : `Cancel your active token ${cancellable.token.display_token} at ${shopName}? Say "Yes" or tap Confirm below.`;

        pushAssistantReply({ text }, replyLang);
        return;
      }

      if (intent.type === 'confirm_yes' || intent.type === 'confirm_no') {
        const text =
          replyLang === 'hi'
            ? 'अभी कोई पुष्टि लंबित नहीं है। आप पूछ सकते हैं: "नज़दीकी सैलून दिखाओ", "मेरा टोकन स्टेटस", या "क्लिनिक के लिए टोकन बुक करो"।'
            : 'There is no action awaiting confirmation right now. Try "Find nearby barber", "Check my token status", or "Book a clinic token".';
        pushAssistantReply({ text }, replyLang);
        return;
      }

      // Book token OR Discover businesses via live Supabase search
      setIsProcessing(true);
      const isPureCategoryWord =
        Boolean(intent.category) &&
        /^(hospital|hospitals|clinic|clinics|doctor|medical|pharmacy|salon|saloon|barber|parlour|parlor|spa|grocery|kirana|store|mart|shop|food|restaurant|cafe|bakery|bank|atm|garage|mechanic|utility|government|coaching|school|plumber|electrician|अस्पताल|क्लिनिक|सैलून|नाई|किराना|बैंक|रेस्टोरेंट)$/i.test(
          intent.query.trim()
        );
      const searchQuery =
        intent.category && (intent.query.length <= 2 || isPureCategoryWord) ? '' : intent.query;
      const searchRes = await businessService.searchBusinesses({
        query: searchQuery || undefined,
        category: intent.category,
        userCoords: location.coords,
        radiusKm: null,
        page: 1,
        pageSize: 5,
      });
      setIsProcessing(false);

      if (searchRes.error) {
        pushAssistantReply({ text: searchRes.error }, replyLang);
        return;
      }

      let results = searchRes.data?.items ?? [];

      // If user said "book" without a specific query and we have previous search results, reuse them
      if (
        intent.type === 'book_token' &&
        results.length === 0 &&
        !intent.category &&
        !searchQuery &&
        lastDiscoveredRef.current.length > 0
      ) {
        results = lastDiscoveredRef.current;
      }

      if (results.length > 0) {
        lastDiscoveredRef.current = results;
      }

      if (results.length === 0) {
        const catDef = intent.category ? getCategoryById(intent.category) : null;
        const catLabel = catDef
          ? getLocalizedCategoryText(replyLang, catDef.id, catDef).shortLabel
          : trimmed;
        const text =
          replyLang === 'hi'
            ? `"${catLabel}" के लिए अभी कोई सक्रिय दुकान नहीं मिली। आप दूसरे नाम या श्रेणी से खोज सकते हैं।`
            : `No active businesses matched "${catLabel}" right now. Try another category or locality in Bhopal.`;
        pushAssistantReply({ text }, replyLang);
        return;
      }

      if (intent.type === 'book_token') {
        const bookable = results.filter((b) => b.supports_smartq_booking && !b.queue_paused);
        if (bookable.length === 1) {
          promptBookConfirmation(bookable[0], replyLang);
          return;
        }
        const text =
          replyLang === 'hi'
            ? `मुझे ${results.length} दुकानें मिलीं। टोकन बुक करने के लिए नीचे अपनी पसंदीदा दुकान चुनें।`
            : `I found ${results.length} matching businesses. Tap "Book Token" on the shop you want to join.`;
        pushAssistantReply({ text, businesses: results }, replyLang);
        return;
      }

      const catDef = intent.category ? getCategoryById(intent.category) : null;
      const catLabel = catDef
        ? getLocalizedCategoryText(replyLang, catDef.id, catDef).shortLabel
        : null;

      const text =
        replyLang === 'hi'
          ? `${catLabel ? `${catLabel} में ` : ''}${results.length} नज़दीकी विकल्प मिले। आप नीचे से दुकान खोल सकते हैं या सीधे टोकन बुक कर सकते हैं।`
          : `Found ${results.length} nearby ${catLabel ? `${catLabel} ` : ''}matches near ${location.label}. Tap any business to open or book a token.`;

      pushAssistantReply({ text, businesses: results }, replyLang);
    },
    [
      isProcessing,
      language,
      pendingConfirmation,
      executePendingConfirmation,
      handleDeclineConfirmation,
      isAuthenticated,
      user?.id,
      location.coords,
      location.label,
      pushAssistantReply,
      promptBookConfirmation,
      t,
    ]
  );

  const handleToggleMic = () => {
    if (!micSupported) {
      setMicStatus('unsupported');
      setMicFeedback(t('voice.micUnsupported'));
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setMicStatus('idle');
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setMicStatus('error');
      setMicFeedback(
        'Microphone access requires a secure HTTPS connection. You can still type your request or use the quick buttons below.'
      );
      return;
    }

    if (isPermissionPolicyBlocked('microphone')) {
      setMicStatus('iframe_restricted');
      setMicFeedback(
        'Microphone access is restricted inside this embedded preview frame. Open SmartQ directly in a browser tab and allow Microphone in browser settings, or type your request below.'
      );
      return;
    }

    stopAssistantSpeech();
    setMicFeedback(null);

    // Cleanly release any previous recognition instance before creating a fresh one
    if (recognitionRef.current) {
      isManualStopRef.current = true;
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore stale abort errors
      }
      recognitionRef.current = null;
    }

    const recognition = createSpeechRecognitionInstance(speechLocale);
    if (!recognition) {
      setMicStatus('unsupported');
      setMicFeedback(t('voice.micUnsupported'));
      return;
    }

    isManualStopRef.current = false;
    recognitionRef.current = recognition;
    let finalTranscript = '';

    recognition.onstart = () => {
      setIsListening(true);
      setMicStatus('listening');
      setMicFeedback(null);
      setInterimTranscript('');
    };

    recognition.onresult = (event) => {
      let rebuiltFinal = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          rebuiltFinal += `${text} `;
        } else {
          interim += text;
        }
      }
      finalTranscript = rebuiltFinal.trim();
      setInterimTranscript(`${finalTranscript} ${interim}`.trim());
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'aborted') {
        if (isManualStopRef.current) {
          isManualStopRef.current = false;
          setMicStatus('idle');
          return;
        }
        setMicStatus('error');
        setMicFeedback(
          'Voice input was interrupted. Tap Retry Mic to try again, or type your request below.'
        );
        return;
      }

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        const inFrame = isRunningInIframe();
        setMicStatus(inFrame ? 'iframe_restricted' : 'denied');
        setMicFeedback(
          inFrame
            ? 'Microphone permission was denied or restricted by the preview frame. Enable Microphone in your browser site settings (or open SmartQ outside the preview frame) and tap Retry, or type your request below.'
            : 'Microphone permission was denied. Enable Microphone for this site in your browser settings and tap Retry, or type your request and use quick buttons below.'
        );
      } else if (event.error === 'no-speech') {
        setMicStatus('no_speech');
        setMicFeedback('No speech detected. Tap Retry Mic to speak again, or type your message below.');
      } else if (event.error === 'audio-capture') {
        setMicStatus('error');
        setMicFeedback(
          'No microphone was found on this device. Connect a mic and tap Retry, or type your request below.'
        );
      } else if (event.error === 'network') {
        setMicStatus('error');
        setMicFeedback(
          'Speech recognition service could not connect right now. Tap Retry or type your request below.'
        );
      } else {
        setMicStatus('error');
        setMicFeedback(
          'Voice input was interrupted. Tap Retry Mic or type your request below.'
        );
      }
    };

    recognition.onend = () => {
      const wasManualAbort = isManualStopRef.current;
      isManualStopRef.current = false;
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      setIsListening(false);
      setMicStatus((prev) => (prev === 'listening' ? 'idle' : prev));
      const spoken = finalTranscript.trim();
      if (spoken && !wasManualAbort) {
        void handleUserUtterance(spoken);
      }
    };

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setMicStatus('error');
      setMicFeedback(
        'Unable to start the microphone right now. Tap Retry Mic or type your request below.'
      );
    }
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    void handleUserUtterance(inputText);
  };

  const quickActions = [
    {
      label: t('voice.quickHospital'),
      utterance: language === 'hi' ? 'पास का अस्पताल' : 'Nearby hospital',
    },
    {
      label: t('voice.quickSalon'),
      utterance: language === 'hi' ? 'पास का सैलून' : 'Nearby salon',
    },
    {
      label: t('voice.quickMyToken'),
      utterance: language === 'hi' ? 'मेरा टोकन स्टेटस' : 'My token status',
    },
    {
      label: t('voice.quickCancelToken'),
      utterance: language === 'hi' ? 'मेरा टोकन रद्द करें' : 'Cancel my token',
    },
  ];

  return (
    <div className="print:hidden">
      {/* Floating Voice Assistant Launcher — sits cleanly above the 64px mobile bottom nav */}
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label={t('voice.launcherLabel')}
          className="sq-btn-primary fixed bottom-[76px] right-4 md:bottom-6 md:right-6 z-40 inline-flex min-h-[50px] min-w-[50px] items-center justify-center gap-2 rounded-full px-4 py-3 text-xs font-semibold border border-[var(--sq-gold-border)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] whitespace-nowrap cursor-pointer"
        >
          <Mic className="h-5 w-5 shrink-0 text-[var(--sq-gold)]" aria-hidden="true" />
          <span className="hidden sm:inline">{t('voice.launcherLabel')}</span>
        </button>
      ) : null}

      {/* Mobile Bottom Sheet / Desktop Right Drawer */}
      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-slate-950/50 backdrop-blur-[2px] md:items-stretch"
          role="dialog"
          aria-modal="true"
          aria-labelledby="smartq-voice-assistant-title"
        >
          <div className="flex flex-col w-full max-h-[90dvh] md:max-h-none md:h-full md:max-w-md bg-[var(--sq-surface)] text-[var(--sq-text-strong)] border-t md:border-t-0 md:border-l border-[var(--sq-border)] rounded-t-3xl md:rounded-none shadow-2xl overflow-hidden">
            {/* Mobile Drag Handle Affordance */}
            <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0 bg-[var(--sq-nav-bg)]" aria-hidden="true">
              <span className="h-1.5 w-10 rounded-full bg-white/30" />
            </div>

            {/* Deep Emerald Drawer Header */}
            <div className="sq-nav-bar flex items-center justify-between gap-3 border-b px-4 py-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[image:var(--sq-btn-gold-bg)] text-[var(--sq-btn-gold-text)] shadow-xs"
                  aria-hidden="true"
                >
                  <Mic className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="smartq-voice-assistant-title"
                    className="text-sm font-bold text-[var(--sq-nav-text)] truncate"
                  >
                    {t('voice.title')}
                  </h2>
                  <p className="text-xs text-[var(--sq-nav-muted)] truncate">
                    {t('voice.subtitle')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {ttsSupported ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceOutputEnabled) stopAssistantSpeech();
                      setVoiceOutputEnabled((v) => !v);
                    }}
                    aria-label={
                      voiceOutputEnabled ? t('voice.muteVoice') : t('voice.unmuteVoice')
                    }
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--sq-nav-text)] hover:bg-white/12 transition-colors cursor-pointer"
                  >
                    {voiceOutputEnabled ? (
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <VolumeX className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    isManualStopRef.current = true;
                    recognitionRef.current?.abort();
                    recognitionRef.current = null;
                    stopAssistantSpeech();
                    setIsListening(false);
                    setIsOpen(false);
                  }}
                  aria-label="Close Voice Assistant"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--sq-nav-text)] hover:bg-white/12 transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Active Location + Manual Bhopal Area Fallback + GPS Trigger Strip */}
            <div className="border-b border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] px-4 py-2 flex items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <MapPin className="h-3.5 w-3.5 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                <label htmlFor="voice-bhopal-locality-select" className="sr-only">
                  Select Bhopal area manually
                </label>
                <select
                  id="voice-bhopal-locality-select"
                  value={location.localityId ?? ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      selectLocality(e.target.value);
                    }
                  }}
                  className="min-w-0 max-w-full truncate rounded-lg border border-[var(--sq-border)] bg-[var(--sq-surface)] px-2 py-1 text-xs font-medium text-[var(--sq-text-strong)]"
                >
                  {location.source !== 'locality' ? (
                    <option value="" disabled>
                      {location.label}
                    </option>
                  ) : null}
                  {localities.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void detectGpsLocation()}
                disabled={isDetectingGps}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--sq-border)] bg-[var(--sq-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-text-strong)] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Crosshair className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{isDetectingGps ? 'Locating...' : 'Use GPS'}</span>
              </button>
            </div>

            {gpsError ? (
              <div
                role="alert"
                className="border-b border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-2 text-xs text-[var(--sq-warn-text)] shrink-0 space-y-1.5"
              >
                <p className="leading-relaxed">{gpsError}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {gpsPermissionState !== 'unsupported' ? (
                    <button
                      type="button"
                      onClick={() => void detectGpsLocation()}
                      disabled={isDetectingGps}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--sq-warn-border)] bg-[var(--sq-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sq-text-strong)] hover:border-[var(--sq-accent)] disabled:opacity-60 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{isDetectingGps ? 'Retrying...' : 'Retry GPS'}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={clearGpsError}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ) : null}

            {/* Browser Mic Compatibility / Permission Fallback Notice */}
            {!micSupported ? (
              <div className="border-b border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-2.5 text-xs text-[var(--sq-warn-text)] shrink-0">
                {t('voice.micUnsupported')}
              </div>
            ) : micStatus === 'denied' ||
              micStatus === 'iframe_restricted' ||
              micStatus === 'no_speech' ||
              micStatus === 'error' ? (
              <div
                role="alert"
                className="border-b border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-2.5 text-xs text-[var(--sq-warn-text)] shrink-0 space-y-1.5"
              >
                <p className="leading-relaxed">{micFeedback ?? t('voice.micDenied')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={isProcessing}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--sq-warn-border)] bg-[var(--sq-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sq-text-strong)] hover:border-[var(--sq-accent)] disabled:opacity-60 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Retry Mic</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMicStatus('idle');
                      setMicFeedback(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ) : null}

            {/* Scrollable Conversation Area */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[var(--sq-bg-alt)]">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${
                    msg.sender === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.sender === 'user'
                        ? 'sq-hero-emerald shadow-xs'
                        : 'border border-[var(--sq-border)] bg-[var(--sq-surface)] text-[var(--sq-text-strong)]'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {msg.requiresSignIn ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        navigate('/auth');
                      }}
                      className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {t('voice.signInCta')}
                    </button>
                  ) : null}

                  {msg.openTokensLink ? (
                    <Link
                      to="/tokens"
                      onClick={() => setIsOpen(false)}
                      className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      {t('voice.openMyTokens')}
                    </Link>
                  ) : null}

                  {/* Real Supabase Business Cards */}
                  {msg.businesses && msg.businesses.length > 0 ? (
                    <div className="w-full space-y-2.5">
                      {msg.businesses.map((biz) => {
                        const profileUrl = biz.slug
                          ? `/shop/${encodeURIComponent(biz.slug)}`
                          : `/business-profile/${encodeURIComponent(biz.id)}`;
                        return (
                          <div
                            key={biz.id}
                            className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-3.5 space-y-2.5 shadow-xs"
                          >
                            <div className="space-y-0.5">
                              <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                                {biz.name}
                              </p>
                              <p className="text-xs text-[var(--sq-text-muted)]">
                                {[
                                  biz.locality,
                                  typeof biz.distanceKm === 'number'
                                    ? `${biz.distanceKm.toFixed(1)} km`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Bhopal'}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {biz.supports_smartq_booking && !biz.queue_paused ? (
                                <button
                                  type="button"
                                  onClick={() => promptBookConfirmation(biz, language)}
                                  className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  {t('voice.bookThisShop')}
                                </button>
                              ) : null}
                              <Link
                                to={profileUrl}
                                onClick={() => setIsOpen(false)}
                                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                              >
                                {t('voice.openShop')}
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Real Live Token Cards */}
                  {msg.tokens && msg.tokens.length > 0 ? (
                    <div className="w-full space-y-2">
                      {msg.tokens.map((view) => (
                        <div
                          key={view.token.id}
                          className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-3.5 space-y-1 text-xs shadow-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[var(--sq-text-strong)]">
                              {view.token.business_name ?? 'SmartQ Business'}
                            </span>
                            <span className="font-mono text-base font-extrabold tabular-nums text-[var(--sq-accent)]">
                              {view.token.display_token}
                            </span>
                          </div>
                          <p className="text-[var(--sq-text-muted)] font-mono tabular-nums">
                            {getLocalizedTokenStatusLabel(language, view.token.status)} ·{' '}
                            {t('tokens.labelAhead')}: {view.positionAhead}
                            {view.estimatedWaitMinutes !== null
                              ? ` · ~${view.estimatedWaitMinutes} min`
                              : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}

              {/* Explicit Confirmation Box (Required before book_queue_token or update_token_status) */}
              {pendingConfirmation ? (
                <div className="sq-sage-panel rounded-2xl border-2 border-[var(--sq-gold)] p-4 space-y-3 shadow-sm">
                  <p className="text-xs font-bold text-[var(--sq-accent)]">
                    {pendingConfirmation.type === 'book_token'
                      ? t('voice.confirmBookingTitle')
                      : t('voice.confirmCancelTitle')}
                  </p>
                  <p className="text-sm text-[var(--sq-text-strong)] leading-relaxed">
                    {pendingConfirmation.type === 'book_token'
                      ? t('voice.confirmBookingPrompt', {
                          shop: pendingConfirmation.business.name,
                        })
                      : t('voice.confirmCancelPrompt', {
                          token: pendingConfirmation.tokenView.token.display_token,
                          shop:
                            pendingConfirmation.tokenView.token.business_name ??
                            'SmartQ Business',
                        })}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void executePendingConfirmation(pendingConfirmation)}
                      className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('voice.confirmYesBtn')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={handleDeclineConfirmation}
                      className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('voice.confirmNoBtn')}</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {isListening ? (
                <div className="sq-sage-panel rounded-xl border px-3.5 py-2.5 text-xs text-[var(--sq-text-strong)]">
                  <p className="font-semibold text-[var(--sq-accent)]">
                    {t('voice.listening', { locale: speechLocale })}
                  </p>
                  {interimTranscript ? (
                    <p className="mt-1 text-[var(--sq-text-strong)]">“{interimTranscript}”</p>
                  ) : null}
                </div>
              ) : null}

              <div ref={scrollEndRef} />
            </div>

            {/* Quick Suggestion Buttons */}
            <div className="border-t border-[var(--sq-border-subtle)] px-4 py-2.5 flex flex-wrap gap-2 bg-[var(--sq-surface-soft)] shrink-0">
              {quickActions.map((qa) => (
                <button
                  key={qa.label}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleUserUtterance(qa.utterance)}
                  className="sq-btn-secondary min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {qa.label}
                </button>
              ))}
            </div>

            {/* Mic + Text Fallback Input Bar */}
            <form
              onSubmit={handleSubmitForm}
              className="border-t border-[var(--sq-border-subtle)] px-3 py-3 flex items-center gap-2 bg-[var(--sq-surface)] shrink-0"
            >
              {micSupported ? (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={isProcessing}
                  aria-label={isListening ? 'Stop listening' : t('voice.tapMicHint')}
                  className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all cursor-pointer ${
                    isListening
                      ? 'sq-btn-danger border-transparent shadow-sm'
                      : 'sq-btn-secondary text-[var(--sq-accent)]'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Mic className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              ) : null}

              <label htmlFor="voice-assistant-input" className="sr-only">
                {t('voice.inputPlaceholder')}
              </label>
              <input
                id="voice-assistant-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={t('voice.inputPlaceholder')}
                disabled={isProcessing}
                className="sq-input flex-1 min-w-0 min-h-[44px] px-3.5 py-2 text-sm"
              />

              <button
                type="submit"
                disabled={isProcessing || !inputText.trim()}
                aria-label={t('voice.send')}
                className="sq-btn-primary inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
