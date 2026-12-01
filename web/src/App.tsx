import { Route, Routes } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppHeader } from '@/components/AppHeader';
import { HomePage } from '@/pages/HomePage';
import { AnalysisPage } from '@/pages/AnalysisPage';
import { LearnPage } from '@/pages/LearnPage';
import { YouTubePage } from '@/pages/YouTubePage';
import { useI18n } from '@/i18n';

export function App() {
  const { t } = useI18n();
  return (
    <TooltipProvider delayDuration={300}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        {t('app.skipToContent')}
      </a>
      <div className="flex min-h-dvh flex-col">
        <AppHeader />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/analysis/:jobId" element={<AnalysisPage />} />
          <Route path="/learn/:songId" element={<LearnPage />} />
          <Route path="/youtube/:videoId" element={<YouTubePage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </div>
    </TooltipProvider>
  );
}
