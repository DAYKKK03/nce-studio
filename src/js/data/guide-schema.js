// Keep only learning content. A provider or imported backup may include unrelated fields.
export function guideContent(value, secret) {
  const text = (s) =>
    typeof s === 'string' &&
    s.trim() &&
    s.length <= 500 &&
    !(secret && s.includes(secret)) &&
    !/data:audio\/|UklGR[A-Za-z0-9+/]{32}|blob:https?:/i.test(s);
  const list = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max;
  const { goal, points, keyWords, keySentenceIndexes, pitfall, speakingPrompt } = value || {};
  if (
    ![goal, pitfall, speakingPrompt].every(text) ||
    !list(points, 2, 3) ||
    !points.every((p) => [p?.title, p?.explain, p?.example].every(text)) ||
    !list(keyWords, 3, 6) ||
    !keyWords.every(text) ||
    new Set(keyWords.map((w) => w.trim().toLowerCase())).size !== keyWords.length ||
    !list(keySentenceIndexes, 2, 3) ||
    !keySentenceIndexes.every((i) => Number.isSafeInteger(i) && i >= 0) ||
    new Set(keySentenceIndexes).size !== keySentenceIndexes.length
  )
    return null;
  return {
    goal,
    points: points.map(({ title, explain, example }) => ({ title, explain, example })),
    keyWords: keyWords.map((w) => w.trim()),
    keySentenceIndexes,
    pitfall,
    speakingPrompt,
  };
}
