import durations from './durations.json';
import { LRCParser } from '../core/lrc-parser.js';

const mediaBase = (import.meta.env.VITE_MEDIA_BASE_URL || import.meta.env.BASE_URL).replace(
  /\/+$/,
  ''
);
export const mediaUrl = (lesson, ext = 'mp3') =>
  `${mediaBase}/NCE${lesson.book}/${encodeURI(lesson.filename)}.${ext}`;

export const keyOf = ({ book, lessonId }) => `${book}:${lessonId}`;
export const lessonUrl = ({ book, lessonId }, index) =>
  `lesson.html?book=${book}&lesson=${lessonId}${index == null ? '' : '&sentence=' + index}`;

export const formatTime = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':');

export async function catalog() {
  const res = await fetch(import.meta.env.BASE_URL + 'static/data.json');
  if (!res.ok) throw new Error('课程目录暂不可用');
  const data = await res.json();
  return Object.entries(data).flatMap(([b, list]) =>
    list.map((entry, index) => {
      const book = Number(b),
        lessonId = parseInt(entry.filename, 10);
      const title = book === 1 && lessonId === 49 ? "At the butcher's" : entry.title;
      return { ...entry, book, lessonId, title, duration: durations[b][index] };
    })
  );
}

export function requestedLesson(all) {
  const query = new URLSearchParams(location.search);
  // Keep links from nce-web (lesson.html#NCE1/049&050－...) working.
  const hash = location.hash.slice(1).split('/');
  const book = +(query.get('book') || hash[0] || '1').replace(/^nce/i, '');
  const id = parseInt(
    query.get('lesson') || query.get('lessonId') || hash[1] || (book === 1 ? '49' : '1'),
    10
  );
  return all.find(
    (l) => l.book === book && l.lessonId === (book === 1 && id % 2 === 0 ? id - 1 : id)
  );
}

export async function readLesson(lesson, signal) {
  const response = await fetch(mediaUrl(lesson, 'lrc'), { signal });
  if (!response.ok) throw new Error('暂时无法加载课文，请检查网络或媒体路径。');
  const { items } = LRCParser.parse(await response.text());
  if (!items.length) throw new Error('这课还没有可用的字幕。');
  const { book, lessonId, duration } = lesson;
  // Separate the spoken heading and opening question from the practice text.
  // Keeping their timestamps allows seeking through the introduction.
  const offset = book === 1 ? 4 : book === 2 ? 1 : 3;
  const lines = items.map(({ en, cn, start, end }, i) => {
    const sentenceIndex = i - offset;
    // Display fixes for known mistranslations. Keep source LRC and audio alignment intact.
    if (en === 'Yes, please.' && cn === '好的，请告诉我您需要翻译的内容吧。')
      cn = '好的，请给我一些。';
    if (book === 1 && lessonId === 49) {
      if (en === "This lamb's very good.") cn = '这羊肉很好。';
      if (en === 'This is a nice piece.') cn = '这块肉很好。';
      if (en === 'And a pound of mince, too.') cn = '还要一磅肉末。';
    }
    return {
      book,
      lessonId,
      lessonTitle: lesson.title,
      en,
      cn,
      start,
      end: end || duration,
      sentenceIndex,
      id: `${keyOf(lesson)}:${sentenceIndex}`,
    };
  });
  return {
    subtitle: book === 2 ? '' : items[1]?.cn,
    intro: lines.slice(0, offset),
    sentences: lines.slice(offset),
  };
}
