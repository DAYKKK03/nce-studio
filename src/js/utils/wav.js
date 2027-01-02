// Mono, little-endian signed 16-bit PCM. Callers fill samples starting at byte 44.
export function monoWave(count, rate) {
  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  function tag(i, text) {
    for (let n = 0; n < text.length; n++) bytes[i + n] = text.charCodeAt(n);
  }
  tag(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, count * 2, true);
  return bytes;
}
