import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, CircleExclamationPoint, LoaderCircle, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FretboardBand } from '@/components/brand/FretboardBand';
import { Progress } from '@/components/ui/progress';
import { ANALYSIS_MODE, api, ApiError, errorCodeFromMessage, USE_FIXTURE, type ErrorCode } from '@/lib/api';
import { JOB_STEPS, songHash, type Job } from '@/lib/analysis';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const IN_BROWSER = ANALYSIS_MODE === 'browser' && !USE_FIXTURE;
/** En mode navigateur, l'état du job est en mémoire : on le lit plus souvent pour une progression fluide. */
const POLL_MS = IN_BROWSER ? 250 : 1000;

export function formatEta(sec: number): string {
  if (sec < 60) return `${Math.max(1, Math.round(sec))} s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s ? `${m} min ${String(s).padStart(2, '0')}` : `${m} min`;
}

export function AnalysisPage() {
  const { jobId = '' } = useParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const stopped = useRef(false);

  useEffect(() => {
    stopped.current = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const j = await api.getJob(jobId);
        if (stopped.current) return;
        setJob(j);
        if (j.status === 'done' && j.songId) {
          timer = setTimeout(() => navigate(`/learn/${songHash(j.songId!)}`, { replace: true }), 600);
          return;
        }
        if (j.status === 'error') return setError(errorCodeFromMessage(j.error));
        if (j.status === 'cancelled') return;
      } catch (e) {
        if (stopped.current) return;
        setError(e instanceof ApiError ? e.code : 'generic');
        return;
      }
      timer = setTimeout(poll, POLL_MS);
    };
    poll();
    return () => {
      stopped.current = true;
      clearTimeout(timer);
    };
  }, [jobId, navigate]);

  const cancel = async () => {
    setCancelling(true);
    stopped.current = true;
    try {
      await api.cancelJob(jobId);
    } catch {
      /* on revient à l'accueil quoi qu'il arrive */
    }
    navigate('/', { replace: true });
  };

  const pct = Math.round((job?.progress ?? 0) * 100);
  const steps = job?.steps?.length ? job.steps : JOB_STEPS.map((name) => ({ name, status: 'pending', progress: 0 }));
  const done = job?.status === 'done';
  const running = !error && !done && job?.status !== 'cancelled';

  // L'analyse vit dans cet onglet : prévenir avant de le fermer en cours de route.
  useEffect(() => {
    if (!IN_BROWSER || !running) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  return (
    <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 lg:px-6">
      <div data-testid="analysis-progress" className="grid gap-10 py-10 lg:grid-cols-12 lg:gap-16 lg:py-16">
        <section className="flex flex-col gap-8 lg:col-span-7">
          <div className="flex flex-col gap-3">
            <h1 className="display-tight text-display font-bold uppercase">{t('analysis.title')}</h1>
            <p className="max-w-prose text-lg text-muted-foreground">{done ? t('analysis.done') : t('analysis.subtitle')}</p>
            {IN_BROWSER && running && <p className="label-caps text-primary-text">{t('analysis.keepTab')}</p>}
          </div>

          {error ? (
            <Alert variant="destructive">
              <CircleExclamationPoint aria-hidden />
              <AlertTitle>{t('errors.analysisFailed')}</AlertTitle>
              <AlertDescription className="flex flex-col items-start gap-3">
                <p>{t(`errors.${error}`)}</p>
                <Button asChild variant="outline">
                  <Link to="/">{t('errors.retry')}</Link>
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-end justify-between gap-4">
                <span className="label-caps text-muted-foreground">{t('analysis.overall')}</span>
                <span className="display-tight text-display-xl font-bold tabular" aria-hidden>
                  {pct}
                  <span className="text-h1 text-muted-foreground"> %</span>
                </span>
              </div>
              <div className="overflow-hidden rounded-md">
                <FretboardBand progress={pct} className="h-16" />
              </div>
              <Progress value={pct} className="sr-only" aria-label={t('analysis.overall')} aria-valuetext={`${pct} %`} />
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {job?.etaSec != null && !done ? t('analysis.remaining', { time: formatEta(job.etaSec) }) : !done ? t('analysis.remainingUnknown') : ''}
              </p>
            </div>
          )}

          {!error && !done && (
            <Button data-testid="analysis-cancel" variant="outline" onClick={cancel} disabled={cancelling} className="self-start">
              <X aria-hidden />
              {t('analysis.cancel')}
            </Button>
          )}
        </section>

        <ol className="flex flex-col border-t lg:col-span-5" aria-label={t('analysis.title')}>
          {steps.map((s, i) => {
            const status = s.status as keyof typeof statusIcon;
            const stepPct = Math.round(s.progress * 100);
            const running = status === 'running';
            return (
              <li key={s.name} className={cn('relative grid grid-cols-[auto_auto_1fr_auto] items-center gap-x-3 border-b px-2 py-3', running && 'bg-card')}>
                <span className="w-6 font-mono text-xs text-muted-foreground tabular" aria-hidden>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className={cn('flex size-6 items-center justify-center', status === 'done' ? 'text-foreground' : status === 'error' ? 'text-destructive-text' : 'text-muted-foreground')}>
                  {statusIcon[status] ?? statusIcon.pending}
                </span>
                <span className={cn('font-display text-lg font-semibold uppercase tracking-label', running || status === 'done' ? 'text-foreground' : 'text-muted-foreground')}>
                  {t(`analysis.steps.${s.name}`)}
                </span>
                <span className="font-mono text-sm text-muted-foreground tabular">
                  <span className="sr-only">{t(`analysis.stepStatus.${status}`)} </span>
                  {stepPct} %
                </span>
                {running && (
                  <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-muted">
                    <span className="block h-full bg-action transition-all duration-slow" style={{ width: `${stepPct}%` }} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </main>
  );
}

const statusIcon = {
  pending: <span className="size-2 rounded-full bg-muted-foreground" />,
  running: <LoaderCircle className="size-5 animate-spin text-action-text" />,
  done: <Check className="size-5" />,
  error: <CircleExclamationPoint className="size-5" />,
  skipped: <span className="size-2 rounded-full bg-muted" />,
} as const;
