import { Storage } from './storage.js';
import { monoWave } from './wav.js';

const KEY = 'nce.studio.ai.v1';
export const presets = {
  'Google Gemini': [
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'gemini-3.5-flash-lite',
  ],
  OpenAI: ['https://api.openai.com/v1', 'gpt-4o-mini'],
  DeepSeek: ['https://api.deepseek.com/v1', 'deepseek-chat'],
  OpenRouter: ['https://openrouter.ai/api/v1', 'openai/gpt-4o-mini'],
  '自定义 OpenAI 兼容接口': ['', ''],
};
export const aiConfig = () => ({
  ttsEnabled: true,
  ttsVoice: 'female',
  ...(Storage.get(KEY) || {
    provider: 'Google Gemini',
    baseUrl: presets['Google Gemini'][0],
    model: presets['Google Gemini'][1],
    apiKey: '',
  }),
});

const geminiHost = 'generativelanguage.googleapis.com';
const speechUrl = `https://${geminiHost}/v1beta/models/gemini-3.8-flash-lite-tts:generateContent`;
const clips = new Map();

export function isGeminiConfig(config) {
  // A Gemini preset can be edited to point to a proxy with an unrelated key.
  try {
    const url = new URL(config.baseUrl);
    return (
      (!config.provider || config.provider === 'Google Gemini') &&
      url.protocol === 'https:' &&
      url.hostname === geminiHost
    );
  } catch {
    return false;
  }
}

function clearSpeechCache() {
  for (const url of clips.values()) URL.revokeObjectURL(url);
  clips.clear();
}
globalThis.addEventListener?.('pagehide', clearSpeechCache);

function speechBlob({ data, mimeType } = {}) {
  if (!data || !mimeType) throw new Error('Missing speech');
  const type = mimeType.split(';')[0].trim().toLowerCase();
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  if (['audio/l16', 'audio/pcm', 'audio/raw', 'audio/x-pcm'].includes(type)) {
    if (!bytes.length || bytes.length % 2) throw new Error('Invalid PCM');
    const wav = monoWave(bytes.length / 2, 24000);
    wav.set(bytes, 44);
    return new Blob([wav], { type: 'audio/wav' });
  }
  if (!['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3'].includes(type))
    throw new Error('Unsupported speech format');
  return new Blob([bytes], { type });
}

export async function synthesizeBritishSpeech(text, signal, config = aiConfig()) {
  if (!config.apiKey || config.ttsEnabled === false || !isGeminiConfig(config)) return null;
  if (!text.trim() || text.includes(config.apiKey)) throw new Error('Invalid speech text');
  signal?.throwIfAborted();
  const voiceName = config.ttsVoice === 'male' ? 'Puck' : 'Kore';
  const key = `${voiceName}|${text}`;
  if (clips.has(key)) {
    const url = clips.get(key);
    clips.delete(key);
    clips.set(key, url);
    return url;
  }
  const prompt =
    'Speak naturally in a warm British English (London RP) conversational accent at a clear, relaxed pace. Read ONLY the text after the colon without adding any words: ' +
    text;
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch(speechUrl, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
      },
    }),
  });
  if (!response.ok) throw new Error('Speech unavailable');
  const data = await response.json();
  signal?.throwIfAborted();
  const blob = speechBlob(data?.candidates?.[0]?.content?.parts?.[0]?.inlineData);
  if (clips.has(key)) return clips.get(key);
  const url = URL.createObjectURL(blob);
  clips.set(key, url);
  if (clips.size > 40) {
    const oldest = clips.keys().next().value;
    URL.revokeObjectURL(clips.get(oldest));
    clips.delete(oldest);
  }
  return url;
}

function endpoint(config) {
  let url;
  try {
    url = new URL(config.baseUrl);
  } catch {
    throw new Error('请填写有效的 Base URL。');
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw new Error('请使用不含密钥与查询参数的 HTTPS 地址。');
  if (!config.model || !config.apiKey) throw new Error('请填写 Model 和 API Key。');
  return url.href.replace(/\/+$/, '') + '/chat/completions';
}
export function saveAI(config) {
  if (!config) {
    clearSpeechCache();
    Storage.remove(KEY);
    return;
  }
  endpoint(config);
  if (!Storage.set(KEY, config)) throw new Error('本机存储不可用，未保存设置。');
}

// Keep credentials out of prompts, error strings and anything that can be starred.
export async function askAI(prompt, signal, config = aiConfig(), audio = null) {
  const url = endpoint(config);
  if (prompt.includes(config.apiKey)) throw new Error('练习内容中含有密钥，请删除后重试。');
  const content = audio?.data
    ? [
        { type: 'text', text: prompt },
        { type: 'input_audio', input_audio: { data: audio.data, format: audio.format || 'wav' } },
      ]
    : prompt;
  const pending = new AbortController();
  const abort = () => pending.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, audio?.data ? 45000 : 35000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      signal: pending.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.apiKey },
      body: JSON.stringify({ model: config.model, messages: [{ role: 'user', content }] }),
    }).catch(() => {
      throw new Error('无法连接，请检查网络、接口地址和跨域设置。');
    });
    if (audio?.data && [400, 404, 415, 422].includes(response.status))
      throw new Error(
        `当前服务商或模型可能不支持直接听语音（HTTP ${response.status}），建议使用 Google Gemini 或改用下方文字输入。`
      );
    if (!response.ok)
      throw new Error(`连接失败（HTTP ${response.status}），请检查模型、额度和密钥。`);
    const data = await response.json().catch(() => null);
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim() || text.includes(config.apiKey))
      throw new Error('接口未返回有效内容，请更换模型或重试。');
    return text.trim();
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

export async function feedback(prompt, scene, signal, audio = null) {
  const config = aiConfig();
  const text = await askAI(prompt, signal, config, audio);
  try {
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const voice = !!audio?.data;
    const keys = scene
      ? ['reply', 'hint', 'tip']
      : voice
        ? ['heard', 'pronunciation', 'fix', 'native', 'translation']
        : ['praise', 'fix', 'native', 'translation'];
    if (voice && !scene) {
      if (!data.heard?.trim() && data.praise) data.heard = '本次未返回听写文本。';
      if (!data.pronunciation?.trim())
        data.pronunciation = data.praise || '本次未返回发音建议，可再录一次。';
    }
    if (scene && voice && typeof data.heard === 'string' && data.heard.trim()) keys.push('heard');
    // Never pass through provider metadata, echoed input or unexpected fields to study items.
    const result = {};
    for (const key of keys) {
      const field = data[key];
      if (
        typeof field !== 'string' ||
        !field.trim() ||
        field.includes(config.apiKey) ||
        /data:audio\/|UklGR[A-Za-z0-9+/]{32}|blob:https?:/i.test(field) ||
        (voice && field.includes(audio.data.slice(0, 64)))
      )
        throw new Error();
      result[key] = field.trim();
    }
    return result;
  } catch {
    throw new Error('回复格式不完整，请重试，或复制给 ChatGPT 点评。');
  }
}

export async function judgeSentence(targetEn, targetCn, signal, audio, word = false) {
  const config = aiConfig();
  const prompt = [
    '你是宽容、鼓励式的英语口语考官。',
    `目标英语${word ? '单词或短语' : '句子'}：${JSON.stringify(targetEn)}`,
    targetCn ? `中文意思：${JSON.stringify(targetCn)}` : '',
    word
      ? '直接听原声，目标词发音能辨认就通过，允许口音。读成别的词、没听清或静音不通过。不要照抄目标。'
      : '请直接听学习者的这段原声录音，判断他是否已经正确说出了目标句子的意思。允许正常中国口音、轻微连读或个别尾音不够清晰；只有明显漏掉关键词、说错意思、或只说了一小半时才判不通过。',
    '只返回以下 JSON，不加 Markdown：{"pass":true,"heard":"你听到的英文","tip":"一句简短中文鼓励或发音小贴士（不超过25字）"}',
  ]
    .filter(Boolean)
    .join('\n');
  const text = await askAI(prompt, signal, config, audio);
  try {
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (typeof data.pass !== 'boolean') throw new Error();
    const heard =
      typeof data.heard === 'string' && data.heard.trim() ? data.heard.trim() : targetEn;
    const tip =
      typeof data.tip === 'string' && data.tip.trim()
        ? data.tip.trim()
        : data.pass
          ? '发音清晰，过关！'
          : '再听一遍原音，重点把关键词说清楚。';
    for (const field of [heard, tip]) {
      if (
        field.includes(config.apiKey) ||
        /data:audio\/|UklGR[A-Za-z0-9+/]{32}|blob:https?:/i.test(field) ||
        (audio?.data && field.includes(audio.data.slice(0, 64)))
      )
        throw new Error();
    }
    return { pass: data.pass, heard, tip };
  } catch {
    throw new Error('AI 评判格式异常，请再说一次。');
  }
}
