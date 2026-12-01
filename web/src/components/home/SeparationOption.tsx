import { useEffect, useId, useState } from 'react';
import { CircleCheck, Download, LoaderCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import type { SeparationSupport } from '@/engine/client';
// Imports ciblés : l'index de la séparation charge onnxruntime-web, inutile sur l'accueil.
import { downloadModel, isModelCached } from '@/engine/separation/cache';
import { separationConfig } from '@/engine/separation/config';
import { useI18n } from '@/i18n';

type ModelState = 'unknown' | 'absent' | 'downloading' | 'ready' | 'error';

interface Props {
  support: SeparationSupport;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  /** Vrai quand la séparation peut réellement servir : option active et modèle en cache. */
  onReadyChange: (ready: boolean) => void;
}

/**
 * Option « Séparer les instruments ». Rien ne part sur le réseau tant que l'utilisateur n'a pas
 * cliqué sur « Télécharger le modèle » (taille affichée) ; le modèle reste ensuite en Cache Storage.
 */
export function SeparationOption({ support, checked, onCheckedChange, onReadyChange }: Props) {
  const { t } = useI18n();
  const switchId = useId();
  const hintId = useId();
  const statusId = useId();
  const modelUrl = separationConfig().modelUrl;
  const [model, setModel] = useState<ModelState>('unknown');
  const [loaded, setLoaded] = useState<{ done: number; total: number | null }>({ done: 0, total: null });
  const [controller, setController] = useState<AbortController | null>(null);
  const on = support.available && checked;

  // Lecture du cache seulement (aucune requête réseau).
  useEffect(() => {
    if (!on || !modelUrl || model !== 'unknown') return;
    let live = true;
    isModelCached(modelUrl)
      .then((hit) => live && setModel(hit ? 'ready' : 'absent'))
      .catch(() => live && setModel('absent'));
    return () => {
      live = false;
    };
  }, [on, modelUrl, model]);

  useEffect(() => onReadyChange(on && model === 'ready'), [on, model, onReadyChange]);
  useEffect(() => () => controller?.abort(), [controller]);

  const download = async () => {
    if (!modelUrl) return;
    const ctrl = new AbortController();
    setController(ctrl);
    setModel('downloading');
    setLoaded({ done: 0, total: null });
    try {
      await downloadModel(modelUrl, (done, total) => setLoaded({ done, total }), ctrl.signal);
      setModel('ready');
    } catch (e) {
      setModel(e instanceof DOMException && e.name === 'AbortError' ? 'absent' : 'error');
    } finally {
      setController(null);
    }
  };

  const size = support.modelSizeMb ? t('home.separateSize', { mb: support.modelSizeMb }) : '';
  const mb = (bytes: number) => Math.round(bytes / 1e6);
  const pct = loaded.total ? Math.round((100 * loaded.done) / loaded.total) : null;
  const unavailable = !modelUrl ? t('home.separateNotHosted') : t('home.separateUnavailable');

  return (
    <div className="flex flex-col gap-3 border-y py-4">
      <div className="flex items-start gap-3">
        <Switch
          id={switchId}
          data-testid="separation-switch"
          checked={on}
          onCheckedChange={onCheckedChange}
          disabled={!support.available}
          aria-describedby={hintId}
          className="mt-0.5"
        />
        <div className="flex flex-col gap-1">
          <Label htmlFor={switchId} className="font-semibold">
            {t('home.separate')}
          </Label>
          <p id={hintId} className="text-sm text-muted-foreground">
            {support.available ? t('home.separateHint', { size }) : unavailable}
          </p>
        </div>
      </div>

      {on && (
        <div className="flex flex-col gap-2" data-testid="separation-model" aria-live="polite" id={statusId}>
          {(model === 'absent' || model === 'error') && (
            <>
              {model === 'error' && <p className="text-sm text-destructive-text">{t('home.modelError')}</p>}
              <Button variant="outline" size="sm" className="self-start" onClick={download} data-testid="model-download">
                <Download aria-hidden />
                {t('home.modelDownload', { size })}
              </Button>
              <p className="text-sm text-muted-foreground">{t('home.modelAbsent')}</p>
            </>
          )}
          {model === 'downloading' && (
            <>
              <div className="flex items-center gap-2 text-sm">
                <LoaderCircle className="size-4 animate-spin text-primary-text" aria-hidden />
                <span className="font-mono tabular-nums">
                  {pct === null ? t('home.modelLoading', { mb: mb(loaded.done) }) : t('home.modelLoadingPct', { pct })}
                </span>
                <Button variant="ghost" size="sm" className="ml-auto" onClick={() => controller?.abort()}>
                  <X aria-hidden />
                  {t('home.modelCancel')}
                </Button>
              </div>
              <Progress value={pct ?? 0} aria-label={t('home.modelProgress')} aria-valuetext={pct === null ? undefined : `${pct} %`} />
            </>
          )}
          {model === 'ready' && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleCheck className="size-4 text-primary-text" aria-hidden />
              {t('home.modelReady')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
