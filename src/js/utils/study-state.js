import { Storage } from './storage.js';
import { guideContent } from '../data/guide-schema.js';

import { migrateQueue, validReview, validLine, schedule, rated, wordMistakeId } from './review.js';
import { lamps, validLessonKey, planFields, currentPlan } from './study-plan.js';
import { keyOf } from '../data/catalog.js';
const KEY = 'nce.studio.v1';
const studyId = /^\d+:\d+(?::(?:-?\d+|(?:ai|word)-[a-z0-9-]+))?$/;
export { wordMistakeId };
const defaults = { theme: 'light', languageMode: 'both', speed: 1, playMode: 'normal' };
const now = () => new Date().toISOString();
const deviceId =
  Storage.get('nce.device') || crypto.randomUUID?.() || Math.random().toString(36).slice(2);
Storage.set('nce.device', deviceId);
const deviceLabel =
  navigator.userAgent.match(/iPhone|iPad|Android|Mac|Windows|Linux/)?.[0] || '浏览器';

function blank() {
  return {
    version: 1,
    updated_at: '',
    last_session: null,
    completed_lessons: {},
    saved_sentences: [],
    wrong_words: {},
    daily_study_logs: {},
    devices: {},
    preferences: { ...defaults },
    preferences_at: '',
    removed: {},
    progress: {},
    challenges: {},
    reviewQueue: {},
    mastery: {},
    plan: null,
    customNotes: {},
    aiGuides: {},
  };
}
// All three persistence boundaries use the same study-only schema.
const fields = Object.keys(blank());
const wordFields = new Set(
  (
    'id book lessonId lessonTitle word phonetic pos meaning audioUrl wrongCount lastWrongAt ' +
    'source en cn stage intervalDays reps lapses nextReviewAt lastReviewedAt updatedAt removedAt'
  ).split(' ')
);
export function studySnapshot(data = state) {
  const picked = Object.fromEntries(fields.map((key) => [key, data[key]]));
  return JSON.parse(
    JSON.stringify(picked, function (key, val) {
      if (
        /^(?:nce\.studio\.ai\.v1|ai|aiConfig|credentials|api[_-]?key|authorization|password|(?:access|refresh|id)?[_-]?token|nce\.supabase|secret|input_audio|wavBase64|audio|clip|blob|objectURL)$/i.test(
          key
        ) ||
        (typeof val === 'string' && /data:audio\/|UklGR[A-Za-z0-9+/]{32}|^blob:/i.test(val))
      )
        return undefined;
      // Only study fields from imported word records can travel to other devices.
      if (
        val &&
        (this === data.wrong_words || (this === data.reviewQueue && val.source === 'word'))
      )
        return Object.fromEntries(Object.entries(val).filter(([field]) => wordFields.has(field)));
      return val;
    })
  );
}
const stored = Storage.get(KEY);
export const state = Object.assign(blank(), stored && studySnapshot(stored));
state.reviewQueue = migrateQueue(state);
if (stored && !stored.reviewQueue) Storage.set(KEY, studySnapshot());
export const reviewItems = () => Object.values(state.reviewQueue).filter((item) => !item.removedAt);
export function dueItems() {
  const at = Date.now();
  return reviewItems()
    .filter((item) => Date.parse(item.nextReviewAt) <= at)
    .sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt));
}
export function enqueueReview(line, fromChallenge = false) {
  const item = state.reviewQueue[line.id],
    stamp = now();
  if (!item || item.removedAt) {
    state.reviewQueue[line.id] = schedule(line, stamp, state.progress[keyOf(line)]?.lessonTitle);
  } else if (fromChallenge && line.source === 'word') {
    state.reviewQueue[line.id] = { ...item, ...line, nextReviewAt: stamp, updatedAt: stamp };
  } else if (fromChallenge && Date.parse(item.nextReviewAt) > Date.now()) {
    state.reviewQueue[line.id] = { ...item, nextReviewAt: stamp, updatedAt: stamp };
  } else return false;
  if (fromChallenge) change('review');
  return true;
}
export function rateReview(id, rating) {
  const item = state.reviewQueue[id];
  if (!item || item.removedAt) return;
  state.reviewQueue[id] = rated(item, rating);
  change('review');
}
export function removeReview(id, stamp = now()) {
  if (!state.reviewQueue[id]) return;
  state.reviewQueue[id] = { ...state.reviewQueue[id], removedAt: stamp, updatedAt: stamp };
  change('review');
}
export function wrongWords() {
  return Object.values(state.wrong_words)
    .filter((item) => !item.removedAt)
    .sort((a, b) => b.lastWrongAt.localeCompare(a.lastWrongAt));
}

function wordReviewLine(item) {
  return {
    id: item.id,
    book: item.book,
    lessonId: item.lessonId,
    lessonTitle: item.lessonTitle,
    source: 'word',
    en: item.word,
    cn: item.meaning,
    phonetic: item.phonetic,
    pos: item.pos,
    audioUrl: item.audioUrl,
  };
}

function validMistake([id, item]) {
  return (
    item &&
    id === item.id &&
    validLessonKey(keyOf(item)) &&
    validLine(wordReviewLine(item)) &&
    typeof item.lessonTitle === 'string' &&
    Number.isSafeInteger(item.wrongCount) &&
    item.wrongCount > 0 &&
    [item.lastWrongAt, item.updatedAt, item.removedAt ?? item.updatedAt].every(
      (s) => typeof s === 'string' && Number.isFinite(Date.parse(s))
    )
  );
}

export function recordWrongWord(item, lesson) {
  const { book, lessonId } = lesson;
  const { word, meaning, phonetic = '', pos = '', audioUrl = null } = item;
  const id = wordMistakeId(book, lessonId, word);
  const previous = state.wrong_words[id];
  const stamp = new Date(
    Math.max(Date.now(), (Date.parse(state.removed[id]) || 0) + 1)
  ).toISOString();
  const entry = {
    id,
    book,
    lessonId,
    lessonTitle: lesson.title || lesson.lessonTitle || `Lesson ${lessonId}`,
    word,
    phonetic,
    pos,
    meaning,
    audioUrl,
    wrongCount: (previous?.wrongCount || 0) + 1,
    lastWrongAt: stamp,
    updatedAt: stamp,
  };
  if (!validMistake([id, entry])) return;
  state.wrong_words[id] = entry;
  enqueueReview(wordReviewLine(entry), true);
  change('words');
}

export function removeWrongWord(id) {
  removeWrongWords([id]);
}

export function removeWrongWords(ids) {
  const active = ids.map((id) => state.wrong_words[id]).filter((item) => item && !item.removedAt);
  if (!active.length) return;
  const stamp = now();
  for (const item of active) {
    const { id } = item;
    state.removed[id] = stamp;
    state.wrong_words[id] = { ...item, removedAt: stamp, updatedAt: stamp };
    if (state.reviewQueue[id])
      state.reviewQueue[id] = { ...state.reviewQueue[id], removedAt: stamp, updatedAt: stamp };
  }
  change('words');
}
export const today = () => new Date().toLocaleDateString('sv-SE');
export const minutes = () => Math.floor((state.daily_study_logs[today()] || 0) / 60);
export const starred = (id) => state.saved_sentences.some((x) => x.id === id);
function save(reason = 'change') {
  document.documentElement.dataset.theme = state.preferences.theme;
  const saved = Storage.set(KEY, studySnapshot());
  if (!saved) window.dispatchEvent(new Event('storage-full'));
  window.dispatchEvent(new CustomEvent('study-change', { detail: reason }));
  return saved;
}
function change(reason) {
  state.updated_at = now();
  return save(reason);
}
export function prefer(patch) {
  Object.assign(state.preferences, patch);
  state.preferences_at = now();
  change('preferences');
}
export function visit({ book, lessonId, title }, sentenceIndex) {
  state.last_session = {
    book,
    lessonId,
    lessonTitle: title,
    sentenceIndex,
    deviceLabel,
    updatedAt: now(),
  };
  state.progress[keyOf(state.last_session)] = state.last_session;
  change('visit');
}
export function challengeProgress(key, index, total, outline, queues) {
  state.challenges[key] = {
    index,
    total,
    ...(outline && { outline }),
    ...queues,
    updatedAt: now(),
  };
  change('challenge');
}
export function saveGuide(key, content) {
  state.aiGuides[key] = { ...content, updatedAt: Date.now() };
  return change('guide');
}
function cleared(record) {
  return lamps.every((lamp) => record[lamp]);
}
export function markMastery(key, lamp) {
  if (!validLessonKey(key) || !lamps.includes(lamp) || state.mastery[key]?.[lamp])
    return { allCleared: false };
  const record = (state.mastery[key] ||= {});
  record[lamp] = true;
  record.updatedAt = Date.now();
  const allCleared = cleared(record);
  if (allCleared && !state.completed_lessons[key]) complete(key);
  else change('mastery');
  return { allCleared };
}

export function applyFeedback({ plan, coachNote, notes, focusSentences }, source) {
  const updatedAt = Date.now();
  if (plan || coachNote) {
    const base = plan || currentPlan(state);
    state.plan = {
      ...base,
      coachNote: coachNote || '',
      source: !plan && base.source === 'builtin' ? 'coach' : source,
      updatedAt,
    };
  }
  for (const [key, markdown] of Object.entries(notes))
    state.customNotes[key] = { markdown, source, updatedAt };
  const stamp = new Date(updatedAt).toISOString();
  for (const line of focusSentences) {
    const existing = state.reviewQueue[line.id];
    state.reviewQueue[line.id] =
      existing && !existing.removedAt
        ? { ...existing, nextReviewAt: stamp, updatedAt: stamp }
        : schedule(line, stamp);
  }
  return change('agent');
}

export function complete(key, done = true) {
  if (done) state.completed_lessons[key] = { completedAt: now() };
  else {
    delete state.completed_lessons[key];
    state.removed[key] = now();
  }
  change('lessons');
}
export function star(line) {
  if (starred(line.id)) {
    state.saved_sentences = state.saved_sentences.filter((l) => l.id !== line.id);
    const stamp = (state.removed[line.id] = now());
    if (state.reviewQueue[line.id])
      state.reviewQueue[line.id] = {
        ...state.reviewQueue[line.id],
        removedAt: stamp,
        updatedAt: stamp,
      };
  } else {
    if (!validLine(line) || line.source === 'word') return;
    state.saved_sentences.unshift({ ...line, createdAt: now() });
    enqueueReview(line);
  }
  change('stars');
}
let activeUntil = 0;
export function practice() {
  activeUntil = Date.now() + 30000;
}
export function endPractice() {
  activeUntil = 0;
}
const sources = [];
export function trackStudy(isPlaying) {
  sources.push(isPlaying);
  if (sources.length > 1) return;
  setInterval(() => {
    if (!sources.some((active) => active()) && (document.hidden || Date.now() >= activeUntil))
      return;
    const date = today();
    const counts = (state.devices[date] ||= {});
    counts[deviceId] = (counts[deviceId] || 0) + 1;
    state.daily_study_logs[date] = Object.values(counts).reduce((a, b) => a + b, 0);
    change('time');
  }, 1000);
}

const latest = (a, b, field) => ((b?.[field] || '') > (a?.[field] || '') ? b : a);
function union(a, b, field, challenges = false) {
  const result = { ...a };
  for (const [key, value] of Object.entries(b || {})) {
    if (
      studyId.test(key) ||
      (challenges && key.endsWith(':focus') && validLessonKey(key.slice(0, -6)))
    )
      result[key] = latest(a[key], value, field);
  }
  return result;
}
function mergeLearning(result, src) {
  const validStamp = (item) =>
    Number.isSafeInteger(item?.updatedAt) &&
    item.updatedAt >= 0 &&
    item.updatedAt <= 8640000000000000;
  const source = (item) => (typeof item.source === 'string' ? item.source : 'agent');
  for (const [key, guide] of Object.entries(src.aiGuides || {})) {
    if (
      !validLessonKey(key) ||
      !validStamp(guide) ||
      guide.updatedAt <= (result.aiGuides[key]?.updatedAt ?? -1)
    )
      continue;
    const content = guideContent(guide);
    if (content) result.aiGuides[key] = { ...content, updatedAt: guide.updatedAt };
  }
  for (const [key, record] of Object.entries(src.mastery || {})) {
    if (!validLessonKey(key) || !validStamp(record)) continue;
    const target = (result.mastery[key] ||= { updatedAt: 0 });
    for (const lamp of lamps) if (record[lamp] === true) target[lamp] = true;
    target.updatedAt = Math.max(target.updatedAt, record.updatedAt);
  }
  const plan = src.plan;
  if (validStamp(plan) && plan.updatedAt > (result.plan?.updatedAt ?? -1)) {
    result.plan = {
      ...planFields(plan),
      coachNote: typeof plan.coachNote === 'string' ? plan.coachNote : '',
      source: source(plan),
      updatedAt: plan.updatedAt,
    };
  }
  for (const [key, note] of Object.entries(src.customNotes || {})) {
    if (!validLessonKey(key) || !validStamp(note) || typeof note.markdown !== 'string') continue;
    if (note.updatedAt > (result.customNotes[key]?.updatedAt ?? -1))
      result.customNotes[key] = {
        markdown: note.markdown,
        source: source(note),
        updatedAt: note.updatedAt,
      };
  }
}

// A removal beats older copies even when a second device reconnects later.
export function merge(local, remote) {
  if (remote == null) return local;
  remote = studySnapshot(remote);
  const position = (p) =>
    p &&
    [p.book, p.lessonId, p.sentenceIndex].every(Number.isSafeInteger) &&
    p.book >= 1 &&
    p.book <= 4 &&
    p.lessonId > 0 &&
    p.sentenceIndex >= 0;
  if (
    remote.version !== 1 ||
    !Array.isArray(remote.saved_sentences) ||
    !remote.saved_sentences.every(
      (l) => validLine(l) && l.source !== 'word' && typeof l.createdAt === 'string'
    ) ||
    (remote.wrong_words != null &&
      (typeof remote.wrong_words !== 'object' ||
        Array.isArray(remote.wrong_words) ||
        !Object.entries(remote.wrong_words).every(validMistake))) ||
    !Object.entries(remote.reviewQueue || {}).every(validReview) ||
    !['light', 'dark'].includes(remote.preferences?.theme) ||
    !['en', 'cn', 'both'].includes(remote.preferences.languageMode) ||
    ![0.75, 1, 1.25, 1.5].includes(remote.preferences.speed) ||
    !['normal', 'shadow'].includes(remote.preferences.playMode) ||
    (remote.last_session && !position(remote.last_session)) ||
    !Object.values(remote.progress || {}).every(position) ||
    !Object.values(remote.challenges || {}).every(
      (c) => c && Number.isSafeInteger(c.index) && c.index >= 0 && c.index <= c.total
    )
  )
    throw new Error('请选择 NCE Studio 导出的有效 JSON 文件');
  const result = blank();
  result.updated_at = latest(local, remote, 'updated_at').updated_at;
  result.last_session = latest(local.last_session, remote.last_session, 'updatedAt');
  const prefs = latest(local, remote, 'preferences_at');
  result.preferences = prefs.preferences;
  result.preferences_at = prefs.preferences_at;
  for (const field of ['progress', 'challenges'])
    result[field] = union(local[field], remote[field], 'updatedAt', field === 'challenges');
  for (const src of [local, remote]) {
    mergeLearning(result, src);
    for (const [id, stamp] of Object.entries(src.removed || {})) {
      if (studyId.test(id) && stamp > (result.removed[id] || '')) result.removed[id] = stamp;
    }
    // Per-device high-water marks avoid doubling time on repeated imports.
    for (const [date, counts] of Object.entries(src.devices || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const total = (result.devices[date] ||= {});
      for (const [id, seconds] of Object.entries(counts)) {
        if (/^[a-z0-9-]+$/.test(id) && Number.isSafeInteger(seconds) && seconds >= 0)
          total[id] = Math.max(total[id] || 0, seconds);
      }
      result.daily_study_logs[date] = Object.values(total).reduce((a, b) => a + b, 0);
    }
  }
  const done = union(local.completed_lessons, remote.completed_lessons, 'completedAt');
  for (const [key, item] of Object.entries(done)) {
    if (item?.completedAt > (result.removed[key] || '')) result.completed_lessons[key] = item;
  }
  // Two devices may have lit different lamps while offline. Respect later manual undo.
  for (const [key, record] of Object.entries(result.mastery)) {
    if (!cleared(record) || result.completed_lessons[key]) continue;
    const completedAt = new Date(record.updatedAt).toISOString();
    if (completedAt > (result.removed[key] || '')) result.completed_lessons[key] = { completedAt };
  }
  const asMap = (list) => Object.fromEntries(list.map((item) => [item.id, item]));
  result.saved_sentences = Object.values(
    union(asMap(local.saved_sentences), asMap(remote.saved_sentences), 'createdAt')
  )
    .filter((item) => item?.createdAt > (result.removed[item.id] || ''))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const words = union(local.wrong_words || {}, remote.wrong_words, 'lastWrongAt');
  for (const [id, item] of Object.entries(words)) {
    const a = local.wrong_words?.[id],
      b = remote.wrong_words?.[id];
    const wrongCount = Math.max(a?.wrongCount || 0, b?.wrongCount || 0);
    const removed = [result.removed[id], a?.removedAt, b?.removedAt].filter(Boolean).sort().pop();
    if (removed) result.removed[id] = removed;
    result.wrong_words[id] =
      removed >= item.lastWrongAt
        ? { ...item, wrongCount, removedAt: removed, updatedAt: removed }
        : { ...item, wrongCount };
  }
  result.reviewQueue = union(local.reviewQueue, migrateQueue(remote), 'updatedAt');
  for (const [id, item] of Object.entries(result.reviewQueue)) {
    const removed = result.removed[id];
    if (
      removed &&
      (item.source === 'word'
        ? result.wrong_words[id]?.removedAt || !result.wrong_words[id]
        : removed > item.updatedAt)
    )
      result.reviewQueue[id] = { ...item, updatedAt: removed, removedAt: removed };
  }
  return result;
}

export function applyState(data, reason = 'remote') {
  const merged = merge(state, data);
  if (JSON.stringify(merged) === JSON.stringify(state)) return;
  Object.assign(state, merged);
  save(reason);
}
window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue) applyState(JSON.parse(e.newValue), 'tab');
});
