import { Storage } from './storage.js';

const KEY = 'nce.studio.ai.v1';
export const presets = {
  'Google Gemini': ['https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-3.5-flash-lite'],
  OpenAI: ['https://api.openai.com/v1', 'gpt-4o-mini'],
  DeepSeek: ['https://api.deepseek.com/v1', 'deepseek-chat'],
  OpenRouter: ['https://openrouter.ai/api/v1', 'openai/gpt-4o-mini'],
  '自定义 OpenAI 兼容接口': ['', ''],
};
export const aiConfig = () =>
  Storage.get(KEY) || {
    provider: 'Google Gemini',
    baseUrl: presets['Google Gemini'][0],
    model: presets['Google Gemini'][1],
    apiKey: '',
  };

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
    Storage.remove(KEY);
    return;
  }
  endpoint(config);
  if (!Storage.set(KEY, config)) throw new Error('本机存储不可用，未保存设置。');
}

// Keep credentials out of prompts, error strings and anything that can be starred.
export async function askAI(prompt, signal, config = aiConfig()) {
  const url = endpoint(config);
  if (prompt.includes(config.apiKey)) throw new Error('练习内容中含有密钥，请删除后重试。');
  const pending = new AbortController();
  const abort = () => pending.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 35000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      signal: pending.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.apiKey },
      body: JSON.stringify({ model: config.model, messages: [{ role: 'user', content: prompt }] }),
    }).catch(() => {
      throw new Error('无法连接，请检查网络、接口地址和跨域设置。');
    });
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

export async function feedback(prompt, scene, signal) {
  const config = aiConfig();
  const text = await askAI(prompt, signal, config);
  try {
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const keys = scene ? ['reply', 'hint', 'tip'] : ['praise', 'fix', 'native', 'translation'];
    for (const field of keys) {
      if (
        typeof data[field] !== 'string' ||
        !data[field].trim() ||
        data[field].includes(config.apiKey)
      )
        throw new Error();
    }
    return data;
  } catch {
    throw new Error('回复格式不完整，请重试，或复制给 ChatGPT 点评。');
  }
}
