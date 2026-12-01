import { useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CircleExclamationPoint, LoaderCircle, Lock, MonitorX } from 'lucide-react';
import { Dropzone } from '@/components/home/Dropzone';
import { RecentSongs } from '@/components/home/RecentSongs';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FretboardBand } from '@/components/brand/FretboardBand';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { separationSupport } from '@/engine/client';
import { useLocalState } from '@/hooks/useLocalState';
import { ANALYSIS_MODE, api, ApiError, USE_FIXTURE, validateAudioFile, type ErrorCode } from '@/lib/api';
import { browserSupport } from '@/lib/browserSupport';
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
  const separateId = useId();
  const separateHintId = useId();
  // Mode navigateur : l'analyse tourne ici, on vérifie que le navigateur en est capable.
  const inBrowser = ANALYSIS_MODE === 'browser' && !USE_FIXTURE;
  const support = useMemo(() => (inBrowser ? browserSupport() : { ok: true, missing: [] }), [inBrowser]);
  const separation = useMemo(() => (inBrowser ? separationSupport() : null), [inBrowser]);
  const [separate, setSeparate] = useLocalState('guitarea.separate', false);
  const separateOn = !!separation?.available && separate;

  const pickFile = (f: File | null) => {
    setFile(f);
    setError(f ? validateAudioFile(f) : null);
  };

  const canAnalyze = support.ok && !!file && consent && !error && !sending;

  const analyze = async () => {
    if (!file) return;
    if (!consent) return setError('consent');
    setSending(true);
    try {
      const { jobId } = await api.createJob(file, consent, { separate: separateOn });
      navigate(`/analysis/${encodeURIComponent(jobId)}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'generic');
      setSending(false);
    }
  };

  const steps = [
    { title: t('home.steps.one'), hint: t('home.steps.oneHint') },
    { title: t('home.steps.two'), hint: t(inBrowser ? 'home.steps.twoHintBrowser' : 'home.steps.twoHint') },
    { title: t('home.steps.three'), hint: t('home.steps.threeHint') },
  ];

  return (
    <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 lg:px-6">
      <div className="grid gap-10 py-10 lg:grid-cols-12 lg:gap-16 lg:py-16">
        <section className="flex flex-col gap-5 lg:col-span-7" aria-labelledby="home-title">
          <p className="label-caps text-primary-text">{t('home.eyebrow')}</p>
          <h1 id="home-title" className="display-tight text-display font-bold uppercase 2xl:text-display-xl">
            <span className="block">{t('home.titleLead')}</span>
            <span className="block text-muted-foreground">{t('home.titleTail')}</span>
          </h1>
          <p className="max-w-prose text-lg text-muted-foreground">{t('home.intro')}</p>
        </section>

        <section aria-labelledby="form-title" className="flex flex-col gap-4 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1">
          <div className="overflow-hidden rounded-lg bg-card shadow-md">
            <FretboardBand />
            <div className="flex flex-col gap-5 p-5 md:p-6">
              <h2 id="form-title" className="label-caps text-muted-foreground">
                {t('home.formTitle')}
              </h2>
              {!support.ok ? (
                <>
                  <Alert data-testid="browser-unsupported">
                    <MonitorX aria-hidden />
                    <AlertTitle>{t('home.unsupportedTitle')}</AlertTitle>
                    <AlertDescription>{t('home.unsupported', { missing: support.missing.join(', ') })}</AlertDescription>
                  </Alert>
                  <Button asChild variant="action" size="lg" className="w-full">
                    <Link to="/learn/demo">
                      {t('home.demo')}
                      <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Dropzone
                    file={file}
                    onFile={pickFile}
                    invalid={!!error && error !== 'consent'}
                    describedBy={error ? errorId : undefined}
                  />

                  {error && (
                    <Alert variant="destructive" id={errorId}>
                      <CircleExclamationPoint aria-hidden />
                      <AlertDescription>{t(`errors.${error}`)}</AlertDescription>
                    </Alert>
                  )}

                  {separation && support.ok && (
                    <div className="flex items-start gap-3 border-y py-4">
                      <Switch
                        id={separateId}
                        data-testid="separation-switch"
                        checked={separateOn}
                        onCheckedChange={setSeparate}
                        disabled={!separation.available}
                        aria-describedby={separateHintId}
                        className="mt-0.5"
                      />
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={separateId} className="font-semibold">
                          {t('home.separate')}
                        </Label>
                        <p id={separateHintId} className="text-sm text-muted-foreground">
                          {separation.available
                            ? t('home.separateHint', {
                                size: separation.modelSizeMb ? t('home.separateSize', { mb: separation.modelSizeMb }) : '',
                              })
                            : t('home.separateUnavailable')}
                        </p>
                      </div>
                    </div>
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
                    <Label htmlFor={consentId} className="text-sm font-normal leading-normal text-muted-foreground">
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
                      {sending && <LoaderCircle className="animate-spin" aria-hidden />}
                      {sending ? t('home.analyzing') : t('home.analyze')}
                    </Button>
                    {file && !consent && (
                      <p id={hintId} className="text-center text-sm text-muted-foreground">
                        {t('home.consentRequired')}
                      </p>
                    )}
                  </div>
                </>
              )}

              <p className="flex items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
                <Lock className="size-4 shrink-0 text-primary-text" aria-hidden />
                {t(inBrowser ? 'home.privacyBrowser' : 'home.privacy')}
              </p>
            </div>
          </div>

          {(USE_FIXTURE || ANALYSIS_MODE === 'browser') && support.ok && (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {t('home.demoHint')}
              <Button asChild variant="link" className="h-btn-md px-0 text-sm">
                <Link to="/learn/demo">
                  {t('home.demo')}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </p>
          )}
        </section>
        <section className="flex flex-col gap-3 lg:col-span-7 lg:col-start-1 lg:row-start-2" aria-labelledby="how-title">
          <h2 id="how-title" className="label-caps text-muted-foreground">
            {t('home.howTitle')}
          </h2>
          <ol className="grid border-t md:grid-cols-3">
            {steps.map((s, i) => (
              <li
                key={s.title}
                className="flex gap-4 border-b py-4 md:flex-col md:gap-2 md:border-b-0 md:py-5 md:pr-5 md:[&:not(:first-child)]:border-l md:[&:not(:first-child)]:pl-5"
              >
                <span className="font-display text-h1 font-semibold leading-none text-primary-text" aria-hidden>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="flex flex-col gap-1">
                  <span className="font-semibold">{s.title}</span>
                  <span className="text-sm text-muted-foreground">{s.hint}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className="border-t py-10">
        <RecentSongs />
      </div>
    </main>
  );
}
