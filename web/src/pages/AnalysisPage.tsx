import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, CircleExclamationPoint, LoaderCircle, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { api, ApiError, errorCodeFromMessage, type ErrorCode } from '@/lib/api';
import { JOB_STEPS, songHash, type Job } from '@/lib/analysis';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const POLL_MS = 1000;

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

  return (
    <main id="main" className="mx-auto flex w-full max-w-content flex-1 flex-col items-center px-4 py-8 lg:py-12">
      <Card className="w-full max-w-2xl" data-testid="analysis-progress">
        <CardContent className="flex flex-col gap-6 p-4 md:p-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-h2">{t('analysis.title')}</h1>
            <p className="text-muted-foreground">{done ? t('analysis.done') : t('analysis.subtitle')}</p>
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
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-semibold">{t('analysis.overall')}</span>
                <span className="font-mono text-h3 tabular">{pct} %</span>
              </div>
              <Progress value={pct} aria-label={t('analysis.overall')} aria-valuetext={`${pct} %`} />
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {job?.etaSec != null && !done ? t('analysis.remaining', { time: formatEta(job.etaSec) }) : !done ? t('analysis.remainingUnknown') : ''}
              </p>
            </div>
          )}

          <ol className="flex flex-col gap-3" aria-label={t('analysis.title')}>
            {steps.map((s) => {
              const status = s.status as keyof typeof statusIcon;
              const stepPct = Math.round(s.progress * 100);
              return (
                <li key={s.name} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1">
                  <span className={cn('flex size-6 items-center justify-center', status === 'done' ? 'text-action-text' : status === 'error' ? 'text-destructive-text' : 'text-muted-foreground')}>
                    {statusIcon[status] ?? statusIcon.pending}
                  </span>
                  <span className={cn('text-sm', status === 'running' ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                    {t(`analysis.steps.${s.name}`)}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular">
                    <span className="sr-only">{t(`analysis.stepStatus.${status}`)} </span>
                    {stepPct} %
                  </span>
                  <Progress
                    value={stepPct}
                    className="col-start-2 col-end-4 h-1"
                    indicatorClassName={status === 'done' ? 'bg-action' : 'bg-primary-text'}
                    aria-label={t(`analysis.steps.${s.name}`)}
                  />
                </li>
              );
            })}
          </ol>

          {!error && !done && (
            <Button data-testid="analysis-cancel" variant="outline" onClick={cancel} disabled={cancelling} className="self-start">
              <X aria-hidden />
              {t('analysis.cancel')}
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

const statusIcon = {
  pending: <span className="size-2 rounded-full bg-muted-foreground" />,
  running: <LoaderCircle className="size-5 animate-spin text-primary-text" />,
  done: <Check className="size-5" />,
  error: <CircleExclamationPoint className="size-5" />,
  skipped: <span className="size-2 rounded-full bg-muted" />,
} as const;
