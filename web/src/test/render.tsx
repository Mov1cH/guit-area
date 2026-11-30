import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactElement } from 'react';
import { I18nProvider } from '@/i18n';
import { TooltipProvider } from '@/components/ui/tooltip';

export function renderAt(path: string, routes: { path: string; element: ReactElement }[]) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <TooltipProvider>
          <Routes>
            {routes.map((r) => (
              <Route key={r.path} path={r.path} element={r.element} />
            ))}
          </Routes>
        </TooltipProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}
