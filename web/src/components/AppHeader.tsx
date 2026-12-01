import { Link } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/hooks/useTheme';
import { useI18n } from '@/i18n';

export function AppHeader() {
  const { theme, toggle } = useTheme();
  const { t, locale, setLocale } = useI18n();
  const themeLabel = theme === 'dark' ? t('app.themeLight') : t('app.themeDark');
  return (
    <header className="sticky top-0 z-40 h-header shrink-0 border-b bg-background">
      <div className="mx-auto flex h-full max-w-content items-center justify-between gap-4 px-4 lg:px-6">
        <Link to="/" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${t('app.name')} — ${t('app.backHome')}`}>
          <Logo />
        </Link>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-btn-md min-w-touch font-display text-base uppercase tracking-label"
            onClick={() => setLocale(locale === 'fr' ? 'en' : 'fr')}
            aria-label={`${locale === 'fr' ? 'EN' : 'FR'} — ${t('app.language')} : ${locale === 'fr' ? 'English' : 'Français'}`}
          >
            {locale === 'fr' ? 'EN' : 'FR'}
          </Button>
          <Button variant="ghost" size="icon" onClick={toggle} aria-label={themeLabel} title={themeLabel}>
            {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
          </Button>
        </div>
      </div>
    </header>
  );
}
