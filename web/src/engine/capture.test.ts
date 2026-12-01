import { CaptureBuffer } from './capture';

const SR = 1000;
const chunk = (n: number, v: number) => new Float32Array(n).fill(v);

describe('CaptureBuffer', () => {
  it('écrit chaque bloc à la position de la vidéo', () => {
    const b = new CaptureBuffer(10, SR);
    b.push(chunk(500, 0.1), 0.5, true); // [0 ; 0,5 s]
    b.push(chunk(500, 0.2), 1.0, true); // contigu
    expect(b.data[0]).toBeCloseTo(0.1);
    expect(b.data[700]).toBeCloseTo(0.2);
    expect(b.coveredSec).toBe(1);
  });

  it('ignore le son quand la vidéo ne joue pas', () => {
    const b = new CaptureBuffer(10, SR);
    b.push(chunk(500, 0.5), 0.5, false);
    expect(b.coverage).toBe(0);
  });

  it('se recale après un saut dans la vidéo', () => {
    const b = new CaptureBuffer(10, SR);
    b.push(chunk(500, 0.1), 0.5, true);
    b.push(chunk(500, 0.3), 6.5, true); // saut à 6 s
    expect(b.data[6200]).toBeCloseTo(0.3);
    expect(b.data[1200]).toBe(0);
  });

  it('reste contigu malgré une position du lecteur imprécise', () => {
    const b = new CaptureBuffer(10, SR);
    b.push(chunk(500, 0.1), 0.5, true);
    b.push(chunk(500, 0.2), 1.2, true); // 200 ms d'écart : tolérés
    expect(b.data[999]).toBeCloseTo(0.2);
    expect(b.data[1100]).toBe(0);
  });

  it('n’écrit plus quand le lecteur est figé (publicité, attente)', () => {
    const b = new CaptureBuffer(10, SR);
    for (let i = 0; i < 6; i++) b.push(chunk(250, 0.4), 2, true);
    // 1,5 s de son reçu alors que la vidéo reste à 2 s : le dernier bloc n'est pas écrit
    expect(b.coveredSec).toBeLessThanOrEqual(2);
  });

  it('ne déborde pas en fin de vidéo', () => {
    const b = new CaptureBuffer(1, SR);
    expect(() => b.push(chunk(500, 0.1), 1.4, true)).not.toThrow();
  });
});
