/**
 * Parité moteur navigateur (TS) / moteur Python sur les premiers morceaux du banc synthétique.
 *
 *   npx tsx scripts/parity.ts [--limit 10] [--python <venv/bin/python>] [--engine <dossier engine>]
 *
 * 1. Génère (ou réutilise) les morceaux avec engine/bench/synth.py dans data/bench/synth (gitignoré).
 * 2. Analyse chaque WAV avec le moteur TS (sans séparation) et avec le moteur Python (sans séparation).
 * 3. Note les deux documents avec bench.metrics.score_song et affiche le tableau des métriques.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { analyzeWithStems } from '../src/engine/analyze';
import { parseWav } from '../src/engine/wav';

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const root = resolve(import.meta.dirname, '../..');
const limit = Number(opt('limit', '10'));
const python = opt('python', process.env.GUITAREA_PYTHON ?? '/home/user/wt/1-moteur-audio/engine/.venv/bin/python');
const engineDir = resolve(opt('engine', join(root, 'engine')));
const benchDir = resolve(opt('out', join(root, 'data/bench/synth')));
const work = mkdtempSync(join(tmpdir(), 'guitarea-parity-'));
const env = { ...process.env, PYTHONPATH: engineDir, GUITAREA_DATA_DIR: join(work, 'py-data') };

const runPy = (code: string, ...rest: string[]) =>
  execFileSync(python, ['-c', code, ...rest], { env, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });

console.log(`Génération du banc (${limit} morceaux) dans ${benchDir}…`);
const jsons: string[] = JSON.parse(
  runPy(
    `import json,sys\nfrom pathlib import Path\nfrom bench.synth import generate\n` +
      `print(json.dumps([str(p) for p in generate(Path(sys.argv[1]))[: int(sys.argv[2])]]))`,
    benchDir,
    String(limit),
  ),
);

mkdirSync(join(work, 'ts'), { recursive: true });
const tsTimes: number[] = [];
for (const j of jsons) {
  const ann = JSON.parse(readFileSync(j, 'utf8'));
  const buf = readFileSync(join(benchDir, ann.audio));
  const pcm = parseWav(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const t0 = performance.now();
  const { doc } = await analyzeWithStems({ ...pcm, title: ann.id ?? basename(j), fileHash: 'parity' }, () => {});
  tsTimes.push((performance.now() - t0) / 1000);
  writeFileSync(join(work, 'ts', basename(j)), JSON.stringify(doc));
  process.stdout.write('.');
}
console.log(' TS fini.');

const PY_SCORE = `
import json, sys, time
from pathlib import Path
from bench.metrics import score_song
from guitarea.pipeline import analyze_file
jsons, ts_dir = json.loads(sys.argv[1]), Path(sys.argv[2])
rows = []
for j in jsons:
    ann = json.loads(Path(j).read_text())
    t0 = time.perf_counter()
    py = analyze_file(Path(j).parent / ann["audio"], use_separation=False)
    dt = time.perf_counter() - t0
    ts = json.loads((ts_dir / Path(j).name).read_text())
    def at(doc, t):
        return next((c["symbol"] for c in doc["chords"] if c["start"] <= t < c["end"]), "N")
    grid = [i * 0.1 for i in range(int(py["song"]["durationSec"] * 10))]
    agree = 100.0 * sum(at(py, t) == at(ts, t) for t in grid) / max(len(grid), 1)
    rows.append({"id": Path(j).stem, "agree": agree, "py": score_song(ann, py), "ts": score_song(ann, ts), "pySec": dt,
                 "pyKey": f'{py["key"]["tonic"]} {py["key"]["mode"]}', "tsKey": f'{ts["key"]["tonic"]} {ts["key"]["mode"]}',
                 "pyBpm": py["tempo"]["bpm"], "tsBpm": ts["tempo"]["bpm"], "refBpm": ann.get("bpm"),
                 "pySections": [s["label"] for s in py["sections"]], "tsSections": [s["label"] for s in ts["sections"]],
                 "pyRhythm": [r["pattern"] + "/" + str(r.get("style")) for r in py["rhythm"]],
                 "tsRhythm": [r["pattern"] + "/" + str(r.get("style")) for r in ts["rhythm"]]})
print(json.dumps(rows))
`;
console.log('Analyse Python…');
type Row = {
  id: string;
  agree: number;
  py: Record<string, number | null>;
  ts: Record<string, number | null>;
  pySec: number;
  pyKey: string;
  tsKey: string;
  pyBpm: number;
  tsBpm: number;
  refBpm: number;
  pySections: string[];
  tsSections: string[];
  pyRhythm: string[];
  tsRhythm: string[];
};
const rows: Row[] = JSON.parse(runPy(PY_SCORE, JSON.stringify(jsons), join(work, 'ts')));

const METRICS = ['majmin', 'sevenths', 'beat_f', 'tempo_acc1', 'key_mirex'] as const;
const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '   -  ' : v.toFixed(1).padStart(6));
console.log(`\n${'morceau'.padEnd(10)} ${METRICS.map((m) => `${m}(py/ts)`.padStart(16)).join(' ')}   tonalité py | ts`);
for (const r of rows) {
  console.log(`${r.id.padEnd(10)} ${METRICS.map((m) => `${fmt(r.py[m])}/${fmt(r.ts[m])}`.padStart(16)).join(' ')}   ${r.pyKey} | ${r.tsKey}`);
}
const avg = (side: 'py' | 'ts', m: string) => {
  const v = rows.map((r) => r[side][m]).filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
console.log(`${'moyenne'.padEnd(10)} ${METRICS.map((m) => `${fmt(avg('py', m))}/${fmt(avg('ts', m))}`.padStart(16)).join(' ')}`);
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
console.log(`\nTempo : écart TS/Python max ${Math.max(...rows.map((r) => Math.abs(r.tsBpm - r.pyBpm) / r.pyBpm * 100)).toFixed(2)} %`);
console.log(`Accords identiques TS/Python (pas de 0,1 s) : ${(rows.reduce((a, r) => a + r.agree, 0) / rows.length).toFixed(1)} %`);
console.log(`Tonalité identique : ${rows.filter((r) => r.pyKey === r.tsKey).length}/${rows.length}`);
console.log(`Sections identiques : ${rows.filter((r) => eq(r.pySections, r.tsSections)).length}/${rows.length}`);
console.log(`Rythmique identique (motif + style) : ${rows.filter((r) => eq(r.pyRhythm, r.tsRhythm)).length}/${rows.length}`);
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
console.log(`Temps d'analyse : TS ${total(tsTimes).toFixed(1)} s, Python ${total(rows.map((r) => r.pySec)).toFixed(1)} s`);
if (args.includes('--verbose')) for (const r of rows) console.log(r.id, r.pySections, r.tsSections, r.pyRhythm, r.tsRhythm);
