import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { api } from '@/lib/api';
import { songHash, type SongSummary } from '@/lib/analysis';
import { formatTime } from '@/lib/transport';
import { useI18n } from '@/i18n';

export function RecentSongs() {
  const { t, locale } = useI18n();
  const [songs, setSongs] = useState<SongSummary[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .listSongs()
      .then((s) => alive && setSongs([...s].sort((a, b) => b.createdAt.localeCompare(a.createdAt))))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section aria-labelledby="recent-title" className="flex flex-col gap-3">
      <h2 id="recent-title" className="label-caps text-muted-foreground">
        {t('home.recentTitle')}
      </h2>
      {error && <p className="text-sm text-muted-foreground">{t('home.recentError')}</p>}
      {!error && songs === null && <div className="h-btn-lg animate-pulse rounded-lg bg-muted" aria-hidden />}
      {songs && songs.length === 0 && <p className="text-sm text-muted-foreground">{t('home.recentEmpty')}</p>}
      {songs && songs.length > 0 && (
        <ul className="flex flex-col border-t">
          {songs.slice(0, 8).map((s, i) => (
            <li key={s.id}>
              <Link
                to={`/learn/${songHash(s.id)}`}
                className="group flex min-h-touch items-center gap-4 border-b px-2 py-3 transition-colors duration-fast hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="w-8 font-mono text-sm text-muted-foreground tabular" aria-hidden>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1 truncate font-display text-h3 font-semibold">{s.title}</span>
                <span className="hidden text-sm text-muted-foreground md:block">
                  {new Date(s.createdAt).toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-GB')}
                </span>
                <span className="w-12 text-right font-mono text-sm text-muted-foreground tabular">{formatTime(s.durationSec)}</span>
                <span className="sr-only">{t('home.open')}</span>
                <ChevronRight className="size-5 text-muted-foreground transition-transform duration-fast group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
