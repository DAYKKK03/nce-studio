import { aiConfig, isGeminiConfig, synthesizeBritishSpeech } from './ai-client.js';

let player, active;

function resetPlayer() {
  if (!player?.hasAttribute('src')) return;
  player.onended = player.onerror = null;
  player.pause();
  player.removeAttribute('src');
  player.load();
}

export function stopSpeech() {
  active?.abort();
  resetPlayer();
  window.speechSynthesis?.cancel();
}
window.addEventListener('pagehide', stopSpeech);

function preferredVoice(voices) {
  const british = voices.filter((v) => /^en[-_]GB\b/i.test(v.lang));
  return (
    british.find((v) => /Google UK English|Serena|Daniel|Martha|Arthur/i.test(v.name)) ||
    british[0] ||
    voices.find((v) => /^en[-_]US\b/i.test(v.lang))
  );
}

export async function readAloud(text, onError, options = {}) {
  stopSpeech();
  const request = (active = new AbortController());
  const { signal } = request;
  const state = (value) => options.onState?.(value);
  const finish = () => {
    if (active !== request) return;
    active = null;
    state('idle');
  };
  signal.addEventListener('abort', finish, { once: true });
  const config = aiConfig();
  if (
    options.natural !== false &&
    config.apiKey &&
    config.ttsEnabled !== false &&
    isGeminiConfig(config)
  ) {
    state('loading');
    try {
      const url = await synthesizeBritishSpeech(text, signal, config);
      if (signal.aborted) return;
      player ??= new Audio();
      player.src = url;
      player.onended = finish;
      await player.play();
      if (active !== request) return;
      player.onerror = fallback;
      state('playing');
      return;
    } catch {
      // A failed/unsupported provider response should never interrupt the exercise.
    }
  }
  fallback();

  function fallback() {
    if (active !== request) return;
    resetPlayer();
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      finish();
      return onError?.('当前浏览器不支持朗读。');
    }
    function failed(event) {
      if (active !== request) return;
      finish();
      if (!['canceled', 'interrupted'].includes(event.error))
        onError?.('暂时无法朗读，请检查设备语音设置。');
    }
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = preferredVoice(synth.getVoices?.() || []);
      if (voice) utterance.voice = voice;
      utterance.lang = 'en-GB';
      utterance.rate = 0.96;
      utterance.onend = finish;
      utterance.onerror = failed;
      state('playing');
      synth.speak(utterance);
    } catch (error) {
      failed(error);
    }
  }
}
