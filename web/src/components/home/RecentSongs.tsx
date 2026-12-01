import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { songHash, type SongSummary } from '@/lib/analysis';
import { formatTime } from '@/lib/transport';
import { useI18n } from '@/i18n';

export function RecentSongs() {
  const { t, locale } = useI18n();
  const [songs, setSongs] = useState<SongSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const remove = async (s: SongSummary) => {
    setConfirming(null);
    try {
      await api.deleteSong(s.id);
      setSongs((list) => list?.filter((x) => x.id !== s.id) ?? null);
      setStatus(t('home.deleted', { title: s.title }));
    } catch {
      setStatus(t('errors.generic'));
    }
  };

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
            <li key={s.id} className="flex items-stretch border-b">
              {confirming === s.id ? (
                <div className="flex min-h-touch flex-1 flex-wrap items-center gap-x-4 gap-y-2 bg-muted px-2 py-2">
                  <span className="min-w-0 flex-1 text-sm">{t('home.deleteConfirm', { title: s.title })}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive text-destructive-text"
                    onClick={() => remove(s)}
                    autoFocus
                  >
                    {t('home.deleteYes')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    {t('home.deleteNo')}
                  </Button>
                </div>
              ) : (
                <>
                  <Link
                    to={`/learn/${songHash(s.id)}`}
                    className="group flex min-h-touch min-w-0 flex-1 items-center gap-4 px-2 py-3 transition-colors duration-fast hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
                    <ChevronRight
                      className="size-5 text-muted-foreground transition-transform duration-fast group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="self-center text-muted-foreground hover:text-destructive-text"
                    aria-label={t('home.delete', { title: s.title })}
                    title={t('home.delete', { title: s.title })}
                    onClick={() => setConfirming(s.id)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {status}
      </p>
    </section>
  );
}
