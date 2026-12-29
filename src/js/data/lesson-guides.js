import hasAudio from 'virtual:word-audio';
import { keyOf } from './catalog.js';
import { guideContent } from './guide-schema.js';
import { state, saveGuide } from '../utils/study-state.js';
import { aiConfig, askAI } from '../utils/ai-client.js';

const base = import.meta.env.BASE_URL;
const books = new Map();
let curated;
async function json(path) {
  const response = await fetch(base + path);
  if (!response.ok) throw new Error('未能读取本课资料');
  return response.json();
}
export function prefetchBook1Guide() {
  curated ??= json('guides/nce1.json').catch(() => {
    curated = null;
    return {};
  });
  return curated;
}
export function wordBook(book) {
  if (!books.has(book)) {
    books.set(
      book,
      json(`words/nce${book}.json`).catch((error) => {
        books.delete(book);
        throw error;
      })
    );
  }
  return books.get(book);
}
export async function lessonVocabulary({ book, lessonId }) {
  const data = await wordBook(book);
  return data.lessons
    .filter((l) => +l.lessonNumber === lessonId || (book === 1 && +l.lessonNumber === lessonId + 1))
    .flatMap((l) => l.words);
}

const stop = new Set(
  'a an the is am are was were be been being my your yes no it this that i you he she in on to of and sir please we they him her his its our us me them their these those at for or with by from as do does did have has had so too'.split(
    ' '
  )
);
const name = (word) => word.toLowerCase();
const useful = (w) => w.meaning && !stop.has(name(w.word)) && w.word.length > 1;
const unique = (words) => [...new Map(words.map((w) => [name(w.word), w])).values()];

// Fill gaps in the source dictionary without editing the protected word lists.
const phrases = {
  'taxi driver': 'ˈtæksi ˌdraɪvə',
  'sales reps': 'ˈseɪlz reps',
  'take off': 'teɪk ɒf',
  'turn off': 'tɜːn ɒf',
  'in front of': 'ɪn ˈfrʌnt əv',
  'how long': 'haʊ lɒŋ',
  'stand up': 'stænd ʌp',
  'as well': 'əz wel',
  'a little': 'ə ˈlɪtəl',
  'a few': 'ə fjuː',
  'at least': 'ət liːst',
  'get married': 'ɡet ˈmærid',
  'get on': 'ɡet ɒn',
  'pop singer': 'pɒp ˈsɪŋə',
  'ticket office': 'ˈtɪkɪt ˌɒfɪs',
};
function resolveWord({ word, phonetic, pos, meaning, id }, book) {
  const folder = id?.split('-')[0] || 'nce' + book;
  // Match the real filename, including case, on case-sensitive deployments.
  const folders = new Set([folder, 'nce1', 'nce2', 'nce3', 'nce4']);
  const audio = [...folders]
    .flatMap((dir) => ['a', 'e'].map((accent) => `words/${dir}/${word}_${accent}.mp3`))
    .find((path) => hasAudio('/' + path));
  return {
    word,
    phonetic: phonetic?.[0] || phrases[name(word)] || '',
    pos,
    meaning,
    audioUrl: audio ? base + encodeURI(audio) : null,
  };
}

function sentenceScore({ en }) {
  const length = en.split(/\s+/).length;
  const clause = /\b(but|because|when|although|while|if|that|which|who|so)\b|[,;]/i.test(en);
  return (
    Math.min(length, 18) +
    (clause ? 6 : 0) +
    (en.includes('?') ? 8 : 0) -
    (length > 26 ? 6 : 0) -
    (/[,;:]["'’”]?$/.test(en) ? 10 : 0) -
    (/[.?!]["'’”]?$/.test(en) ? 0 : 4)
  );
}

function pattern({ en, cn }) {
  const rules = [
    [/\?/, '借用原句提问', '保留开头的问法，换掉想问的人或事。'],
    [/\bin the end\b/i, 'In the end, …', '用这三个词引出事情最后的结果。'],
    [
      /\b(was|were) \w+ing\b/i,
      '当时正在做什么',
      '用 was 或 were 接动作的 -ing 形式，描述当时正在发生的事。',
    ],
    [/\b(because|since)\b/i, '补充原因或背景', '先找出发生的事，再看后半句补充了什么。'],
    [/\b(but|although|however)\b/i, '说出转折', '找一找前后的不同，读到转折处稍作停顿。'],
    [/\b(when|while|before|after)\b/i, '交代时间', '先说发生了什么，听清两件事的先后关系。'],
    [/^if\b/i, '用 if 引出条件', '把条件和结果分开读，再连成一句。'],
    [
      /\b(could not|cannot|can['’]t)\b/i,
      '说说什么做不到',
      '保留表示“不能”的部分，把后面的动作换成自己的。',
    ],
    [/\b(said|asked|told)\b/i, '转述别人的话', '听清谁说了什么，再换个人物练一次。'],
    [
      /\b(at|on|behind|under|in front of)\b/i,
      '补充具体细节',
      '听清动作发生的时间、地点或对象，换一个细节再说。',
    ],
  ];
  const rule = rules.find(([re]) => re.test(en));
  const lead = en
    .replace(/^["'“‘]/, '')
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  return {
    title: rule?.[1] || `从 “${lead}…” 说起`,
    explain: rule?.[2] || cn || '听清句子，再换成自己的经历。',
    example: en,
  };
}

function fallback(lesson, sentences, words) {
  const keySentenceIndexes = sentences
    .map((line, i) => ({ i, score: sentenceScore(line) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ i }) => i)
    .sort((a, b) => a - b);
  const points = keySentenceIndexes.map((i) => pattern(sentences[i]));
  const body = name(sentences.map((l) => l.en).join(' '));
  const score = (w) =>
    Number(body.includes(name(w.word))) * 4 + Number(!!w.audioUrl) * 8 + Number(!!w.phonetic);
  const keyWords = words
    .filter(useful)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 6)
    .map((w) => w.word);
  return {
    goal: `听懂《${lesson.title}》，用本课的词复述两个关键细节。`,
    points,
    keyWords,
    keySentenceIndexes,
    pitfall: '先听清谁做了什么，再跟读整句。留意表示时间的词和动词的变化。',
    speakingPrompt: `借用《${lesson.title}》中的一句话，聊聊你的真实经历。试着用上 ${keyWords.slice(0, 2).join(' 或 ')}。`,
  };
}

function aligned(guide, sentences, words) {
  return (
    guide &&
    guide.keySentenceIndexes.every((i) => sentences[i]?.en) &&
    guide.keyWords.every((w) => words.some((item) => name(item.word) === name(w) && useful(item)))
  );
}

export async function loadLessonGuide(lesson, sentences, lessonWords) {
  const key = keyOf(lesson);
  const bookOne = await wordBook(1).catch(() => ({ lessons: [] }));
  const pool = unique(bookOne.lessons.flatMap((l) => l.words).filter(useful));
  let words = unique(lessonWords);
  // A few units have fewer than three entries. Supplement only with words actually in the text.
  if (words.filter(useful).length < 3) {
    const tokens = new Set(name(sentences.map((l) => l.en).join(' ')).match(/[a-z'-]+/g));
    const book = await wordBook(lesson.book).catch(() => ({ lessons: [] }));
    const extra = [...book.lessons.flatMap((l) => l.words), ...pool].filter(
      (w) => useful(w) && tokens.has(name(w.word))
    );
    const learned = new Set(words.map((w) => name(w.word)));
    words = [
      ...words,
      ...unique(extra)
        .filter((w) => !learned.has(name(w.word)))
        .slice(0, 3 - words.filter(useful).length),
    ];
  }
  const vocabulary = words.map((w) => resolveWord(w, lesson.book));
  let entry;
  if (lesson.book === 1) {
    entry = (await prefetchBook1Guide())[key];
  }
  const saved = guideContent(state.aiGuides[key]);
  const ai = aligned(saved, sentences, vocabulary) ? saved : null;
  const content = entry || ai || fallback(lesson, sentences, vocabulary);
  const keyWords = content.keyWords
    .map((w) => vocabulary.find((item) => name(item.word) === name(w)))
    .filter(Boolean);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const urls = keyWords
      .filter((w) => w.audioUrl)
      .map((w) => new URL(w.audioUrl, location.href).href);
    navigator.serviceWorker.ready.then((reg) =>
      reg.active?.postMessage({ type: 'cache-lesson', urls })
    );
  }
  return {
    ...content,
    keyWords,
    vocabulary,
    distractors: (pool.length ? pool : words).map((w) => w.word),
    source: entry ? 'curated' : ai ? 'ai' : 'fallback',
    note: state.customNotes[key]?.markdown,
  };
}

export async function refineGuide(lesson, sentences, vocabulary, signal) {
  const config = aiConfig();
  const words = vocabulary.filter(useful).map((w) => w.word);
  const prompt = [
    '你是英语老师。根据下方课文提炼实用重点。只返回 JSON，说明用简短中文，不用语法术语。',
    'points 给 2～3 条，example 用英语。keyWords 从词表原样选 3～6 个，keySentenceIndexes 选 2～3 个不同的正文序号。speakingPrompt 引导学生说一句自己的真话。',
    '{"goal":"目标","points":[{"title":"用法","explain":"解释","example":"English"}],"keyWords":[],"keySentenceIndexes":[],"pitfall":"易错点","speakingPrompt":"口语题"}',
    JSON.stringify({ title: lesson.title, words, lines: sentences.map(({ en }, i) => [i, en]) }),
  ].join('\n');
  const response = await askAI(prompt, signal, config);
  if (signal.aborted) return;
  let content;
  try {
    content = guideContent(
      JSON.parse(response.slice(response.indexOf('{'), response.lastIndexOf('}') + 1)),
      config.apiKey
    );
  } catch {
    /* Same feedback for malformed or misaligned output. */
  }
  if (!aligned(content, sentences, vocabulary))
    throw new Error('提炼结果与课文或词表不符，已保留原重点，请重试。');
  saveGuide(keyOf(lesson), content);
}
