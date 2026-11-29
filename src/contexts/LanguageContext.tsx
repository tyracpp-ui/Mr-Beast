import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  SUPPORTED_LANGUAGES,
  normalizeLanguageCode,
  translate,
  type LanguageMetadata,
  type SupportedLanguage,
  type TranslationKey,
} from '../lib/i18n';
import { profileService } from '../services';
import { useAuth } from './AuthContext';

const LANGUAGE_STORAGE_KEY = 'smartq_preferred_language';

function readStoredLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    return normalizeLanguageCode(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

function writeStoredLanguage(lang: SupportedLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export interface LanguageContextValue {
  language: SupportedLanguage;
  speechLocale: string;
  supportedLanguages: readonly LanguageMetadata[];
  setLanguage: (nextLang: SupportedLanguage) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [language, setLanguageState] = useState<SupportedLanguage>(() => readStoredLanguage());
  const syncedUserIdRef = useRef<string | null>(null);

  // Sync preferred_language from public.profiles when a user signs in
  useEffect(() => {
    if (!user?.id) {
      syncedUserIdRef.current = null;
      return;
    }

    if (profile?.preferred_language && syncedUserIdRef.current !== user.id) {
      const normalized = normalizeLanguageCode(profile.preferred_language);
      setLanguageState(normalized);
      writeStoredLanguage(normalized);
      syncedUserIdRef.current = user.id;
    }
  }, [user?.id, profile?.preferred_language]);

  // Keep <html lang="..."> synced for screen readers and browser speech helpers
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = useCallback(
    (nextLang: SupportedLanguage) => {
      const normalized = normalizeLanguageCode(nextLang);
      setLanguageState(normalized);
      writeStoredLanguage(normalized);

      if (user?.id) {
        syncedUserIdRef.current = user.id;
        void profileService.updatePreferredLanguage(user.id, normalized);
      }
    },
    [user?.id]
  );

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'en' ? 'hi' : 'en');
  }, [language, setLanguage]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(language, key, vars),
    [language]
  );

  const speechLocale = useMemo(() => {
    return (
      SUPPORTED_LANGUAGES.find((entry) => entry.code === language)?.speechLocale ?? 'en-IN'
    );
  }, [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      speechLocale,
      supportedLanguages: SUPPORTED_LANGUAGES,
      setLanguage,
      toggleLanguage,
      t,
    }),
    [language, speechLocale, setLanguage, toggleLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
