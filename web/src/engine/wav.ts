/** WAV PCM : lecture (16/24/32 bits entiers, 32 bits flottants) et écriture 16 bits. */

export interface PcmAudio {
  channels: Float32Array[];
  sampleRate: number;
}

export function parseWav(buffer: ArrayBuffer): PcmAudio {
  const view = new DataView(buffer);
  const tag = (o: number) => String.fromCharCode(view.getUint8(o), view.getUint8(o + 1), view.getUint8(o + 2), view.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Fichier WAV invalide');
  let fmt: { format: number; nCh: number; sr: number; bits: number } | null = null;
  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      let format = view.getUint16(body, true);
      if (format === 0xfffe) format = view.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE
      fmt = { format, nCh: view.getUint16(body + 2, true), sr: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    } else if (id === 'data') {
      if (!fmt) throw new Error('WAV : bloc fmt manquant');
      const bytes = fmt.bits / 8;
      const n = Math.floor(Math.min(size, view.byteLength - body) / (bytes * fmt.nCh));
      const channels = Array.from({ length: fmt.nCh }, () => new Float32Array(n));
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < fmt.nCh; c++) {
          const o = body + (i * fmt.nCh + c) * bytes;
          let v: number;
          if (fmt.format === 3 && fmt.bits === 32) v = view.getFloat32(o, true);
          else if (fmt.bits === 16) v = view.getInt16(o, true) / 32768;
          else if (fmt.bits === 24) v = ((view.getUint8(o) | (view.getUint8(o + 1) << 8) | (view.getInt8(o + 2) << 16)) / 8388608);
          else if (fmt.bits === 32) v = view.getInt32(o, true) / 2147483648;
          else throw new Error(`WAV : ${fmt.bits} bits non pris en charge`);
          channels[c][i] = v;
        }
      }
      return { channels, sampleRate: fmt.sr };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV : bloc data manquant');
}

export function encodeWav16(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const nCh = channels.length;
  const n = channels[0]?.length ?? 0;
  const buffer = new ArrayBuffer(44 + n * nCh * 2);
  const view = new DataView(buffer);
  const writeTag = (o: number, s: string) => [...s].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
  writeTag(0, 'RIFF');
  view.setUint32(4, 36 + n * nCh * 2, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, nCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * nCh * 2, true);
  view.setUint16(32, nCh * 2, true);
  view.setUint16(34, 16, true);
  writeTag(36, 'data');
  view.setUint32(40, n * nCh * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nCh; c++) {
      const v = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(o, v < 0 ? v * 32768 : v * 32767, true);
      o += 2;
    }
  }
  return buffer;
}
