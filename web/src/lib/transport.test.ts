import { beatsInWindow, formatTime, nextLoopState, TransportClock } from './transport';

function fakeClock(duration = 20) {
  let now = 100;
  const clock = new TransportClock(() => now, duration);
  return { clock, advance: (s: number) => (now += s), at: () => now };
}

describe('TransportClock', () => {
  it('avance avec le temps et s’arrête en pause', () => {
    const { clock, advance } = fakeClock();
    clock.play();
    advance(2);
    expect(clock.position).toBeCloseTo(2);
    clock.pause();
    advance(5);
    expect(clock.position).toBeCloseTo(2);
  });

  it('applique la vitesse sans saut de position', () => {
    const { clock, advance } = fakeClock();
    clock.play();
    advance(4);
    clock.setRate(0.5);
    expect(clock.position).toBeCloseTo(4);
    advance(2);
    expect(clock.position).toBeCloseTo(5);
  });

  it('borne la vitesse entre 50 et 100 %', () => {
    const { clock } = fakeClock();
    clock.setRate(0.2);
    expect(clock.rate).toBe(0.5);
    clock.setRate(1.5);
    expect(clock.rate).toBe(1);
  });

  it('reboucle de B vers A et le signale', () => {
    const { clock, advance } = fakeClock();
    clock.seek(4);
    clock.setLoop({ a: 4, b: 6 });
    clock.play();
    advance(2.5);
    const t = clock.tick();
    expect(t.wrapped).toBe(true);
    expect(t.position).toBeCloseTo(4.5);
    advance(0.5);
    expect(clock.tick().wrapped).toBe(false);
    expect(clock.position).toBeCloseTo(5);
  });

  it('place la tête en A si on crée une boucle en dehors', () => {
    const { clock } = fakeClock();
    clock.seek(10);
    clock.setLoop({ a: 2, b: 3 });
    expect(clock.position).toBe(2);
  });

  it('refuse une boucle trop courte', () => {
    const { clock } = fakeClock();
    clock.setLoop({ a: 2, b: 2.1 });
    expect(clock.loop).toBeNull();
  });

  it('s’arrête en fin de morceau puis repart du début', () => {
    const { clock, advance } = fakeClock(10);
    clock.seek(9);
    clock.play();
    advance(2);
    const t = clock.tick();
    expect(t.ended).toBe(true);
    expect(clock.playing).toBe(false);
    clock.play();
    expect(clock.position).toBe(0);
  });

  it('supporte un départ programmé (décompte)', () => {
    const { clock, advance, at } = fakeClock();
    clock.seek(3);
    clock.play(at() + 2);
    expect(clock.startsIn).toBeCloseTo(2);
    advance(1);
    expect(clock.position).toBe(3);
    advance(1.5);
    expect(clock.position).toBeCloseTo(3.5);
    expect(clock.startsIn).toBe(0);
  });

  it('change de source de temps sans perdre la position', () => {
    const { clock, advance } = fakeClock();
    clock.play();
    advance(3);
    let other = 0;
    clock.setSource(() => other);
    expect(clock.position).toBeCloseTo(3);
    other = 1;
    expect(clock.position).toBeCloseTo(4);
  });
});

describe('nextLoopState (touche L)', () => {
  it('A puis B puis effacement', () => {
    let s = nextLoopState({ kind: 'off' }, 2);
    expect(s).toEqual({ kind: 'armed', a: 2 });
    s = nextLoopState(s, 6);
    expect(s).toEqual({ kind: 'on', a: 2, b: 6 });
    expect(nextLoopState(s, 3)).toEqual({ kind: 'off' });
  });
  it('remet A et B dans l’ordre et ignore un B trop proche', () => {
    expect(nextLoopState({ kind: 'armed', a: 8 }, 5)).toEqual({ kind: 'on', a: 5, b: 8 });
    expect(nextLoopState({ kind: 'armed', a: 8 }, 8.1)).toEqual({ kind: 'armed', a: 8 });
  });
});

describe('beatsInWindow', () => {
  it('renvoie les temps dans ]from, to]', () => {
    expect(beatsInWindow([0, 0.5, 1, 1.5, 2], 0.5, 1.5)).toEqual([1, 1.5]);
    expect(beatsInWindow([0, 0.5], -0.001, 0)).toEqual([0]);
  });
});

it('formatTime', () => {
  expect(formatTime(0)).toBe('0:00');
  expect(formatTime(75.9)).toBe('1:15');
});
