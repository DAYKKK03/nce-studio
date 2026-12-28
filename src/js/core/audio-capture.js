const RATE = 16000;
const MAX_SECONDS = 30;
const MIN_SECONDS = 0.3;
const TOO_SHORT = '录音太短，请再试一次';
const formats = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

function micError(error) {
  if (['NotAllowedError', 'SecurityError'].includes(error.name))
    return new Error('麦克风权限被拒绝，请在浏览器设置中允许访问。');
  if (error.name === 'NotFoundError') return new Error('没有找到可用的麦克风。');
  if (error.name === 'NotReadableError') return new Error('麦克风正被占用，请稍后重试。');
  return new Error('无法启动麦克风，请检查设备和浏览器权限。');
}

function record(stream, signal, onStart, onStop) {
  return new Promise((resolve, reject) => {
    const mimeType = formats.find((type) => MediaRecorder.isTypeSupported?.(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    const chunks = [];
    let stopped;
    const release = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      stream.getTracks().forEach((track) => track.stop());
    };
    function stop() {
      if (stopped != null) return;
      stopped = performance.now();
      // stop() queues the final dataavailable event. Do not wait for it to release the mic.
      if (recorder.state !== 'inactive') recorder.stop();
      release();
      if (!signal.aborted) onStop();
    }
    function cancel() {
      stop();
      reject(new DOMException('Recording cancelled', 'AbortError'));
    }
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = () => {
      recorder.onstop = null;
      release();
      reject(new Error('录音中断，请重新录制。'));
    };
    recorder.onstop = () => {
      stop();
      if (!chunks.length || stopped - started < MIN_SECONDS * 1000)
        return reject(new Error(TOO_SHORT));
      resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
    };
    recorder.start();
    const started = performance.now();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(stop, MAX_SECONDS * 1000);
    onStart(stop);
  });
}

function pcmWave(buffer) {
  // decodeAudioData resamples to the decoding context's rate. Mix all channels to mono.
  const count = Math.min(buffer.length, MAX_SECONDS * RATE);
  if (count < MIN_SECONDS * RATE) throw new Error(TOO_SHORT);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i)
  );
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
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (const channel of channels) sum += channel[i];
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}

function encode(bytes) {
  // Multiples of three prevent padding in the middle of the Base64 string.
  const chunkSize = 3 * 4096,
    parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(btoa(String.fromCharCode(...chunk)));
  }
  return parts.join('');
}

export async function captureAudio({ signal, onStart, onStop }) {
  const Decoder = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!window.isSecureContext) throw new Error('录音需要 HTTPS 或本机 localhost。');
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !Decoder)
    throw new Error('当前浏览器不支持录音，请使用新版 Safari 或 Chrome。');
  let stream, raw;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (signal.aborted) throw new DOMException('Recording cancelled', 'AbortError');
    raw = await record(stream, signal, onStart, onStop);
  } catch (error) {
    if (signal.aborted || error.message === TOO_SHORT || error.message === '录音中断，请重新录制。')
      throw error;
    throw micError(error);
  } finally {
    // Also covers a late permission grant, recorder construction or start failure.
    stream?.getTracks().forEach((track) => {
      if (track.readyState !== 'ended') track.stop();
    });
  }
  let decoded;
  try {
    const context = new Decoder(1, 1, RATE);
    decoded = await context.decodeAudioData(await raw.arrayBuffer());
    if (decoded.sampleRate !== RATE) throw new Error();
  } catch {
    throw new Error('这段录音无法解码，请重新录制或更新浏览器。');
  }
  if (signal.aborted) throw new DOMException('Recording cancelled', 'AbortError');
  const bytes = pcmWave(decoded);
  const wavBase64 = encode(bytes);
  // Replay exactly the same bounded WAV as the one sent to the coach.
  const blob = new Blob([bytes], { type: 'audio/wav' });
  return {
    blob,
    url: URL.createObjectURL(blob),
    wavBase64,
    format: 'wav',
    durationSec: (bytes.length - 44) / (2 * RATE),
    sizeBytes: bytes.length,
  };
}

export function releaseClip(clip) {
  if (clip?.url) URL.revokeObjectURL(clip.url);
}
