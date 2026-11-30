import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ListMusic } from 'lucide-react';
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
      <h2 id="recent-title" className="flex items-center gap-2 text-h3">
        <ListMusic className="size-5 text-primary-text" aria-hidden />
        {t('home.recentTitle')}
      </h2>
      {error && <p className="text-sm text-muted-foreground">{t('home.recentError')}</p>}
      {!error && songs === null && <div className="h-btn-lg animate-pulse rounded-lg bg-muted" aria-hidden />}
      {songs && songs.length === 0 && <p className="text-sm text-muted-foreground">{t('home.recentEmpty')}</p>}
      {songs && songs.length > 0 && (
        <ul className="flex flex-col gap-2">
          {songs.slice(0, 8).map((s) => (
            <li key={s.id}>
              <Link
                to={`/learn/${songHash(s.id)}`}
                className="flex min-h-touch items-center gap-3 rounded-lg border bg-card px-4 py-3 transition-colors duration-fast hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.title}</span>
                  <span className="block font-mono text-xs text-muted-foreground">
                    {formatTime(s.durationSec)} · {new Date(s.createdAt).toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-GB')}
                  </span>
                </span>
                <span className="sr-only">{t('home.open')}</span>
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
