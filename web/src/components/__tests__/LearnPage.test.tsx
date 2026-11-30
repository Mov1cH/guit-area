import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderAt } from '@/test/render';
import { LearnPage } from '@/pages/LearnPage';
import { fixtureApi } from '@/mocks/fixtureApi';

vi.mock('@/lib/api', async (orig) => {
  const mod = await orig<typeof import('@/lib/api')>();
  const { fixtureApi } = await import('@/mocks/fixtureApi');
  return { ...mod, api: fixtureApi, USE_FIXTURE: true };
});
// Pas de Web Audio dans jsdom : on vérifie le repli sur l'horloge seule.
vi.mock('tone', () => ({ start: () => Promise.reject(new Error('no webaudio')) }));

const TESTIDS = [
  'learn-screen', 'current-chord', 'next-chord', 'level-beginner', 'level-easy', 'level-intermediate', 'level-advanced',
  'play-button', 'speed-control', 'loop-button', 'metronome-button', 'transpose-control', 'capo-indicator',
  'rhythm-panel', 'chord-edit', 'track-vocals', 'track-drums', 'track-bass', 'track-guitar', 'track-piano', 'track-other',
];

async function open() {
  localStorage.clear();
  renderAt('/learn/demo', [{ path: '/learn/:songId', element: <LearnPage /> }]);
  await screen.findByTestId('current-chord');
}

describe('Apprentissage (démo)', () => {
  it('expose tous les data-testid du contrat', async () => {
    await open();
    for (const id of TESTIDS) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByTestId('current-chord')).toHaveTextContent('G');
    expect(screen.getByTestId('next-chord')).toHaveTextContent('D');
  });

  it('Débutant masque les arpèges, les autres niveaux les montrent', async () => {
    await open();
    expect(screen.queryByTestId('arpeggio-panel')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('level-intermediate'));
    expect(screen.getByTestId('arpeggio-panel')).toBeInTheDocument();
  });

  it('raccourcis : 1-4 niveau, L boucle, M métronome, +/- transposition', async () => {
    await open();
    fireEvent.keyDown(window, { key: '3' });
    expect(screen.getByTestId('level-intermediate')).toHaveAttribute('data-state', 'on');
    fireEvent.keyDown(window, { key: 'l' });
    expect(screen.getByTestId('loop-button')).toHaveAttribute('data-loop-state', 'armed');
    fireEvent.keyDown(window, { key: 'm' });
    expect(screen.getByTestId('metronome-button')).toHaveAttribute('data-state', 'on');
    fireEvent.keyDown(window, { key: '+' });
    fireEvent.keyDown(window, { key: '+' });
    expect(within(screen.getByTestId('transpose-control')).getByText('+2')).toBeInTheDocument();
    expect(screen.getByTestId('capo-indicator')).toHaveTextContent('Capo 2');
  });

  it('espace lance la lecture même sans Web Audio (horloge seule)', async () => {
    await open();
    await userEvent.click(screen.getByRole('switch', { name: /Décompte/ })); // pas de décompte
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    await waitFor(() => expect(screen.getByTestId('play-button')).toHaveAttribute('aria-label', 'Pause'));
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    await waitFor(() => expect(screen.getByTestId('play-button')).toHaveAttribute('aria-label', 'Lire'));
  });

  it('correction d’accord (PATCH) depuis le bouton chord-edit', async () => {
    const patch = vi.spyOn(fixtureApi, 'patchChord');
    await open();
    await userEvent.click(screen.getByTestId('chord-edit'));
    const input = await screen.findByTestId('chord-edit-input');
    await userEvent.clear(input);
    await userEvent.type(input, 'H9');
    await userEvent.click(screen.getByTestId('chord-edit-save'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/pas reconnu/);
    await userEvent.clear(input);
    await userEvent.type(input, 'Em');
    await act(async () => {
      await userEvent.click(screen.getByTestId('chord-edit-save'));
    });
    expect(patch).toHaveBeenCalledWith('demo', { index: 0, symbol: 'Em' });
    await waitFor(() => expect(screen.getByTestId('current-chord')).toHaveTextContent('Em'));
  });
});
