import { keyOf } from '../data/catalog.js';

export const LADDER = [1, 3, 7, 15, 30];
const day = 86400000;
export function wordMistakeId(book, lessonId, word) {
  const slug = word
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${book}:${lessonId}:word-${slug}`;
}

export function validLine(line) {
  if (
    !line ||
    ![line.book, line.lessonId].every(Number.isSafeInteger) ||
    line.book < 1 ||
    line.book > 4 ||
    line.lessonId < 1 ||
    typeof line.id !== 'string' ||
    typeof line.en !== 'string' ||
    typeof line.cn !== 'string'
  )
    return false;
  if (line.source === 'word')
    return (
      /^\d+:\d+:word-[a-z0-9-]+$/.test(line.id) &&
      line.id === wordMistakeId(line.book, line.lessonId, line.en) &&
      [line.phonetic, line.pos, line.audioUrl].every((s) => s == null || typeof s === 'string') &&
      (!line.audioUrl || !/^\s*(?:blob|data):/i.test(line.audioUrl))
    );
  if (!Number.isSafeInteger(line.sentenceIndex) || line.sentenceIndex < 0) return false;
  if (line.source === 'ai')
    return line.id.startsWith(keyOf(line) + ':ai-') && /^(\d+:){2}ai-[a-z0-9-]+$/.test(line.id);
  return (
    line.id === `${keyOf(line)}:${line.sentenceIndex}` &&
    Number.isFinite(line.start) &&
    Number.isFinite(line.end) &&
    line.end > line.start &&
    line.start >= 0
  );
}

export function schedule(line, at, lessonTitle) {
  const { id, book, lessonId, sentenceIndex, en, cn, start, end, source } = line;
  return {
    id,
    book,
    lessonId,
    lessonTitle: line.lessonTitle || lessonTitle || `Lesson ${lessonId}`,
    sentenceIndex,
    en,
    cn,
    start,
    end,
    source,
    ...(source === 'word' && { phonetic: line.phonetic, pos: line.pos, audioUrl: line.audioUrl }),
    stage: 0,
    intervalDays: 1,
    reps: 0,
    lapses: 0,
    nextReviewAt: at,
    lastReviewedAt: null,
    updatedAt: at,
  };
}

// Also used for V1 imports and cloud rows created before reviewQueue existed.
export function migrateQueue(data) {
  const queue = { ...(data.reviewQueue || {}) };
  for (const line of data.saved_sentences) {
    if (!queue[line.id])
      queue[line.id] = schedule(line, line.createdAt, data.progress?.[keyOf(line)]?.lessonTitle);
  }
  return queue;
}
export function validReview([id, item]) {
  if (!item || id !== item.id || !Number.isFinite(Date.parse(item.updatedAt))) return false;
  if (item.removedAt) return Number.isFinite(Date.parse(item.removedAt));
  return (
    validLine(item) &&
    Number.isInteger(item.stage) &&
    item.stage >= 0 &&
    item.stage < LADDER.length &&
    LADDER[item.stage] === item.intervalDays &&
    [item.reps, item.lapses].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    Number.isFinite(Date.parse(item.nextReviewAt))
  );
}
export function nextStage(item, rating) {
  return rating === 'again' ? 0 : Math.min(4, item.stage + (rating === 'easy' ? 2 : 1));
}
export function rated(item, rating, at = Date.now()) {
  const stage = nextStage(item, rating),
    intervalDays = LADDER[stage],
    stamp = new Date(at).toISOString();
  return {
    ...item,
    stage,
    intervalDays,
    reps: item.reps + Number(rating !== 'again'),
    lapses: item.lapses + Number(rating === 'again'),
    lastReviewedAt: stamp,
    updatedAt: stamp,
    nextReviewAt: new Date(at + intervalDays * day).toISOString(),
  };
}
