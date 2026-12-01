import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomePage } from '@/pages/HomePage';
import { renderAt } from '@/test/render';
import { api } from '@/lib/api';

// jsdom n'a ni Worker ni Web Audio : on simule un navigateur compatible (ou non, au cas par cas).
const support = vi.hoisted(() => ({ value: { ok: true, missing: [] as string[] } }));
vi.mock('@/lib/browserSupport', () => ({ browserSupport: () => support.value }));
// Séparation : un modèle « hébergé » de 80 Mo, cache simulé (aucun réseau dans les tests).
const model = vi.hoisted(() => ({ cached: false, download: vi.fn() }));
vi.mock('@/engine/client', () => ({ separationSupport: () => ({ available: true, backend: 'wasm', modelSizeMb: 80 }) }));
vi.mock('@/engine/separation/config', () => ({ separationConfig: () => ({ modelUrl: 'https://modeles.test/htdemucs.onnx', modelSizeMb: 80 }) }));
vi.mock('@/engine/separation/cache', () => ({
  isModelCached: async () => model.cached,
  downloadModel: (...a: unknown[]) => model.download(...a),
}));

describe('Accueil', () => {
  beforeEach(() => {
    vi.spyOn(api, 'listSongs').mockResolvedValue([{ id: 'sha256:abc', title: 'Ma chanson', durationSec: 200, createdAt: '2026-11-01T00:00:00Z' }]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    support.value = { ok: true, missing: [] };
    localStorage.clear();
    model.download.mockReset();
  });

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
    expect(create).toHaveBeenCalledWith(expect.any(File), true, { separate: false });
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
    expect(screen.getByText(/se fait dans ton navigateur/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Ma chanson').length).toBeGreaterThan(0));
    expect(screen.getAllByRole('link', { name: /Ma chanson/ })[0]).toHaveAttribute('href', '/learn/abc');
  });

  it('navigateur incompatible : message clair, pas de dépôt, démo proposée', async () => {
    support.value = { ok: false, missing: ['Web Workers', 'IndexedDB'] };
    renderAt('/', [{ path: '/', element: <HomePage /> }]);
    expect(screen.getByTestId('browser-unsupported')).toHaveTextContent(/Web Workers, IndexedDB/);
    // Pas de dépôt trompeur : on propose directement la démo.
    expect(screen.queryByTestId('dropzone')).not.toBeInTheDocument();
    expect(screen.queryByTestId('analyze-button')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /morceau de démo/ })).toHaveAttribute('href', '/learn/demo');
  });

  it('la séparation est désactivée par défaut, ne télécharge le modèle qu’après accord, puis est transmise', async () => {
    model.cached = false;
    model.download.mockImplementation(async (_url: string, onProgress: (l: number, t: number | null) => void) => {
      onProgress(40e6, 80e6);
      model.cached = true;
    });
    const create = vi.spyOn(api, 'createJob').mockResolvedValue({ jobId: 'j1', songId: 'abc' });
    renderAt('/', [{ path: '/', element: <HomePage /> }, { path: '/analysis/:jobId', element: <p>analyse</p> }]);
    const sw = screen.getByRole('switch', { name: /Séparer les instruments/ });
    expect(sw).not.toBeChecked();
    expect(sw).toHaveAccessibleDescription(/télécharger un modèle d’environ 80 Mo/);
    await userEvent.click(sw);
    // Activer l'option ne télécharge rien : il faut cliquer sur le bouton qui affiche la taille.
    const dl = await screen.findByRole('button', { name: 'Télécharger le modèle d’environ 80 Mo' });
    expect(model.download).not.toHaveBeenCalled();
    await userEvent.upload(screen.getByTestId('file-input'), new File(['x'], 'chanson.mp3', { type: 'audio/mpeg' }));
    await userEvent.click(screen.getByTestId('consent-checkbox'));
    await userEvent.click(dl);
    expect(model.download).toHaveBeenCalledWith('https://modeles.test/htdemucs.onnx', expect.any(Function), expect.any(AbortSignal));
    await screen.findByText(/Modèle prêt/);
    await userEvent.click(screen.getByTestId('analyze-button'));
    expect(create).toHaveBeenCalledWith(expect.any(File), true, { separate: true });
  });

  it('sans le modèle en cache, l’analyse se fait sans séparation', async () => {
    model.cached = false;
    const create = vi.spyOn(api, 'createJob').mockResolvedValue({ jobId: 'j1', songId: 'abc' });
    renderAt('/', [{ path: '/', element: <HomePage /> }, { path: '/analysis/:jobId', element: <p>analyse</p> }]);
    await userEvent.click(screen.getByRole('switch', { name: /Séparer les instruments/ }));
    await screen.findByRole('button', { name: /Télécharger le modèle/ });
    await userEvent.upload(screen.getByTestId('file-input'), new File(['x'], 'chanson.mp3', { type: 'audio/mpeg' }));
    await userEvent.click(screen.getByTestId('consent-checkbox'));
    await userEvent.click(screen.getByTestId('analyze-button'));
    expect(create).toHaveBeenCalledWith(expect.any(File), true, { separate: false });
    expect(model.download).not.toHaveBeenCalled();
  });

  it('supprime un morceau après confirmation', async () => {
    const del = vi.spyOn(api, 'deleteSong').mockResolvedValue();
    renderAt('/', [{ path: '/', element: <HomePage /> }]);
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer « Ma chanson »' }));
    await userEvent.click(screen.getByRole('button', { name: 'Garder' }));
    expect(del).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer « Ma chanson »' }));
    await userEvent.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    expect(del).toHaveBeenCalledWith('sha256:abc');
    await waitFor(() => expect(screen.queryByRole('link', { name: /Ma chanson/ })).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent(/a été supprimé/);
  });
});
