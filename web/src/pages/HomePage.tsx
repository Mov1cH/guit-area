import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AudioLines, CircleExclamationPoint, Gauge, LoaderCircle, Lock, Play, Upload } from 'lucide-react';
import { Dropzone } from '@/components/home/Dropzone';
import { RecentSongs } from '@/components/home/RecentSongs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { api, ApiError, USE_FIXTURE, validateAudioFile, type ErrorCode } from '@/lib/api';
import { useI18n } from '@/i18n';

export function HomePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [sending, setSending] = useState(false);
  const consentId = useId();
  const hintId = useId();
  const errorId = useId();

  const pickFile = (f: File | null) => {
    setFile(f);
    setError(f ? validateAudioFile(f) : null);
  };

  const canAnalyze = !!file && consent && !error && !sending;

  const analyze = async () => {
    if (!file) return;
    if (!consent) return setError('consent');
    setSending(true);
    try {
      const { jobId } = await api.createJob(file, consent);
      navigate(`/analysis/${encodeURIComponent(jobId)}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'generic');
      setSending(false);
    }
  };

  const steps = [
    { icon: Upload, title: t('home.steps.one'), hint: t('home.steps.oneHint') },
    { icon: AudioLines, title: t('home.steps.two'), hint: t('home.steps.twoHint') },
    { icon: Gauge, title: t('home.steps.three'), hint: t('home.steps.threeHint') },
  ];

  return (
    <main id="main" className="mx-auto grid w-full max-w-content flex-1 gap-8 px-4 py-8 lg:grid-cols-2 lg:gap-12 lg:px-6 lg:py-12">
      <section className="flex flex-col gap-6" aria-labelledby="home-title">
        <div className="flex flex-col gap-3">
          <h1 id="home-title" className="text-h1">
            {t('home.title')}
          </h1>
          <p className="text-lg text-muted-foreground">{t('home.intro')}</p>
        </div>
        <ol className="grid gap-3 md:grid-cols-3 lg:grid-cols-1">
          {steps.map((s, i) => (
            <li key={s.title} className="flex items-start gap-3 rounded-lg border bg-card p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted font-mono font-semibold text-primary-text" aria-hidden>
                {i + 1}
              </span>
              <span className="flex flex-col">
                <span className="flex items-center gap-2 font-semibold">
                  <s.icon className="size-4 text-primary-text" aria-hidden />
                  {s.title}
                </span>
                <span className="text-sm text-muted-foreground">{s.hint}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="hidden lg:block">
          <RecentSongs />
        </div>
      </section>

      <section aria-label={t('home.dropTitle')} className="flex flex-col gap-4">
        <Card>
          <CardContent className="flex flex-col gap-5 p-4 md:p-6">
            <Dropzone file={file} onFile={pickFile} invalid={!!error && error !== 'consent'} describedBy={error ? errorId : undefined} />

            {error && (
              <Alert variant="destructive" id={errorId}>
                <CircleExclamationPoint aria-hidden />
                <AlertDescription>{t(`errors.${error}`)}</AlertDescription>
              </Alert>
            )}

            <div className="flex items-start gap-3">
              <Checkbox
                id={consentId}
                data-testid="consent-checkbox"
                checked={consent}
                onCheckedChange={(v) => {
                  setConsent(v === true);
                  if (error === 'consent') setError(null);
                }}
                className="mt-0.5"
                aria-describedby={!consent && file ? hintId : undefined}
              />
              <Label htmlFor={consentId} className="text-sm font-normal leading-normal">
                {t('home.consent')}
              </Label>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                data-testid="analyze-button"
                variant="action"
                size="lg"
                className="w-full"
                disabled={!canAnalyze}
                onClick={analyze}
              >
                {sending ? <LoaderCircle className="animate-spin" aria-hidden /> : <AudioLines aria-hidden />}
                {sending ? t('home.analyzing') : t('home.analyze')}
              </Button>
              {file && !consent && (
                <p id={hintId} className="text-center text-sm text-muted-foreground">
                  {t('home.consentRequired')}
                </p>
              )}
            </div>

            <p className="flex items-center justify-center gap-2 text-center text-sm text-muted-foreground">
              <Lock className="size-4 shrink-0 text-action-text" aria-hidden />
              {t('home.privacy')}
            </p>
          </CardContent>
        </Card>

        {USE_FIXTURE && (
          <Card>
            <CardContent className="flex flex-col items-start gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <p className="text-sm text-muted-foreground">{t('home.demoHint')}</p>
              <Button asChild variant="outline">
                <Link to="/learn/demo">
                  <Play aria-hidden />
                  {t('home.demo')}
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="lg:hidden">
          <RecentSongs />
        </div>
      </section>
    </main>
  );
}
