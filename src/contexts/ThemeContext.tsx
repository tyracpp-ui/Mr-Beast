import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type SmartQTheme = 'light' | 'dark' | 'heritage';

const THEME_STORAGE_KEY = 'smartq_theme_v2';

const THEME_META_COLORS: Record<SmartQTheme, string> = {
  dark: '#09090D',
  light: '#102E2A',
  heritage: '#185B40',
};

export function normalizeTheme(value: unknown): SmartQTheme {
  if (value === 'dark' || value === 'heritage' || value === 'light') {
    return value;
  }
  return 'dark';
}

function readStoredTheme(): SmartQTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

function writeStoredTheme(theme: SmartQTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export interface ThemeContextValue {
  theme: SmartQTheme;
  setTheme: (nextTheme: SmartQTheme) => void;
  cycleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const THEME_ORDER: readonly SmartQTheme[] = ['dark', 'light', 'heritage'] as const;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<SmartQTheme>(() => readStoredTheme());

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle('dark', theme === 'dark');

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', THEME_META_COLORS[theme]);
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme: SmartQTheme) => {
    const normalized = normalizeTheme(nextTheme);
    setThemeState(normalized);
    writeStoredTheme(normalized);
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeState((current) => {
      const idx = THEME_ORDER.indexOf(current);
      const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      writeStoredTheme(next);
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      cycleTheme,
    }),
    [theme, setTheme, cycleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
