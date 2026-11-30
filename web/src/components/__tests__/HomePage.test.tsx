import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomePage } from '@/pages/HomePage';
import { renderAt } from '@/test/render';
import { api } from '@/lib/api';

describe('Accueil', () => {
  beforeEach(() => {
    vi.spyOn(api, 'listSongs').mockResolvedValue([{ id: 'sha256:abc', title: 'Ma chanson', durationSec: 200, createdAt: '2026-11-01T00:00:00Z' }]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('analyse impossible tant que la déclaration n’est pas cochée', async () => {
    const create = vi.spyOn(api, 'createJob').mockResolvedValue({ jobId: 'j1', songId: 'abc' });
    renderAt('/', [{ path: '/', element: <HomePage /> }, { path: '/analysis/:jobId', element: <p>analyse</p> }]);
    const button = screen.getByTestId('analyze-button');
    expect(button).toBeDisabled();
    await userEvent.upload(screen.getByTestId('file-input'), new File(['x'], 'chanson.mp3', { type: 'audio/mpeg' }));
    expect(screen.getByText('chanson.mp3')).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(screen.getByText(/Coche la case/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('consent-checkbox'));
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(create).toHaveBeenCalledWith(expect.any(File), true);
    expect(await screen.findByText('analyse')).toBeInTheDocument();
  });

  it('refuse un format non pris en charge avec un message clair', async () => {
    renderAt('/', [{ path: '/', element: <HomePage /> }]);
    await userEvent.upload(screen.getByTestId('file-input'), new File(['x'], 'video.mp4', { type: 'audio/mpeg' }), { applyAccept: false });
    expect(screen.getByRole('alert')).toHaveTextContent(/format n’est pas pris en charge/);
    await userEvent.click(screen.getByTestId('consent-checkbox'));
    expect(screen.getByTestId('analyze-button')).toBeDisabled();
  });

  it('affiche les morceaux récents et le rappel de confidentialité', async () => {
    renderAt('/', [{ path: '/', element: <HomePage /> }]);
    expect(screen.getByText(/restent sur ton ordinateur/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Ma chanson').length).toBeGreaterThan(0));
    expect(screen.getAllByRole('link', { name: /Ma chanson/ })[0]).toHaveAttribute('href', '/learn/abc');
  });
});
