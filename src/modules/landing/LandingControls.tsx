import { Gem, Moon } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme, type SmartQTheme } from '../../contexts/ThemeContext';

function LotusThemeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M10 3.2C11.8 5.8 12.1 9.1 10 12.6C7.9 9.1 8.2 5.8 10 3.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M10 12.8C6.9 11.4 5.2 9.1 5.6 6.4C7.5 7.5 9 9.7 10 12.8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M10 12.8C13.1 11.4 14.8 9.1 14.4 6.4C12.5 7.5 11 9.7 10 12.8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M3.6 14.6C5.9 15.8 14.1 15.8 16.4 14.6"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface LandingHeaderControlsProps {
  variant?: 'navbar' | 'surface';
}

export function LandingHeaderControls({ variant = 'surface' }: LandingHeaderControlsProps) {
  const { language, setLanguage, t } = useLanguage();
  const { theme, setTheme } = useTheme();

  const themeOptions: Array<{
    id: SmartQTheme;
    label: string;
    title: string;
  }> = [
    { id: 'dark', label: t('landing.theme.dark'), title: t('landing.theme.darkTitle') },
    { id: 'light', label: t('landing.theme.light'), title: t('landing.theme.lightTitle') },
    { id: 'heritage', label: t('landing.theme.heritage'), title: t('landing.theme.heritageTitle') },
  ];

  const isNavbar = variant === 'navbar';

  const groupClass = isNavbar
    ? 'inline-flex items-center rounded-xl p-0.5 bg-white/10 border border-white/15'
    : 'sq-theme-segment inline-flex items-center rounded-xl p-0.5 border border-[var(--sq-border)]';

  const activeBtnClass = isNavbar
    ? 'bg-white/20 text-[var(--sq-nav-text)] shadow-xs'
    : 'sq-theme-segment-active text-[var(--sq-text-strong)]';

  const inactiveBtnClass = isNavbar
    ? 'text-[var(--sq-nav-muted)] hover:text-[var(--sq-nav-text)] hover:bg-white/5'
    : 'text-[var(--sq-text-subtle)] hover:text-[var(--sq-text-strong)]';

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      {/* Compact Language Switcher (English | हिंदी) */}
      <div
        role="group"
        aria-label={t('landing.controls.languageAria')}
        className={groupClass}
      >
        <button
          type="button"
          onClick={() => setLanguage('en')}
          aria-pressed={language === 'en'}
          title="English"
          className={`min-h-[34px] rounded-[10px] px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] ${
            language === 'en' ? activeBtnClass : inactiveBtnClass
          }`}
        >
          <span className="sm:hidden">EN</span>
          <span className="hidden sm:inline">English</span>
        </button>
        <button
          type="button"
          onClick={() => setLanguage('hi')}
          aria-pressed={language === 'hi'}
          title="हिंदी"
          className={`min-h-[34px] rounded-[10px] px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] ${
            language === 'hi' ? activeBtnClass : inactiveBtnClass
          }`}
        >
          हिंदी
        </button>
      </div>

      {/* Compact Theme Switcher (Emerald Luxe | Midnight Pro | Bharat Heritage) */}
      <div
        role="radiogroup"
        aria-label={t('landing.controls.themeAria')}
        className={groupClass}
      >
        {themeOptions.map((option) => {
          const active = theme === option.id;
          const activeIconTint = isNavbar
            ? 'text-[var(--sq-gold)]'
            : option.id === 'heritage'
              ? 'text-[var(--sq-gold-text)]'
              : 'text-[var(--sq-accent)]';

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={option.title}
              title={option.title}
              onClick={() => setTheme(option.id)}
              className={`inline-flex min-h-[34px] min-w-[34px] items-center justify-center gap-1.5 rounded-[10px] px-2 py-1 text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] ${
                active ? `${activeBtnClass} ${activeIconTint}` : inactiveBtnClass
              }`}
            >
              {option.id === 'light' ? <Gem className="h-3.5 w-3.5 shrink-0" /> : null}
              {option.id === 'dark' ? <Moon className="h-3.5 w-3.5 shrink-0" /> : null}
              {option.id === 'heritage' ? (
                <LotusThemeIcon className="h-3.5 w-3.5 shrink-0" />
              ) : null}
              <span
                className={`hidden xl:inline ${
                  active
                    ? isNavbar
                      ? 'text-[var(--sq-nav-text)]'
                      : 'text-[var(--sq-text-strong)]'
                    : isNavbar
                      ? 'text-[var(--sq-nav-muted)]'
                      : 'text-[var(--sq-text-subtle)]'
                }`}
              >
                {option.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
