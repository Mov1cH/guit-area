import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { LevelSelector } from '@/components/learn/LevelSelector';
import type { LevelKey } from '@/lib/analysis';

function Harness() {
  const [v, setV] = useState<LevelKey>('beginner');
  return <LevelSelector value={v} onChange={setV} />;
}

it('sélecteur segmenté : une seule position active, clic pour changer', async () => {
  render(<Harness />);
  expect(screen.getByTestId('level-beginner')).toHaveAttribute('data-state', 'on');
  await userEvent.click(screen.getByTestId('level-intermediate'));
  expect(screen.getByTestId('level-intermediate')).toHaveAttribute('data-state', 'on');
  expect(screen.getByTestId('level-beginner')).toHaveAttribute('data-state', 'off');
  // recliquer sur la position active ne la désélectionne pas
  await userEvent.click(screen.getByTestId('level-intermediate'));
  expect(screen.getByTestId('level-intermediate')).toHaveAttribute('data-state', 'on');
  expect(screen.getByTestId('level-advanced')).toHaveAttribute('aria-keyshortcuts', '4');
});
