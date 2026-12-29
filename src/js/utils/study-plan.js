import durations from '../data/durations.json';
import { keyOf } from '../data/catalog.js';

export const lamps = ['listened', 'challenged', 'spoken'];
const keys = Object.entries(durations).flatMap(([book, entries]) =>
  entries.map((_, i) => book + ':' + (book === '1' ? i * 2 + 1 : i + 1))
);
const lessons = new Set(keys);
export const validLessonKey = (key) => lessons.has(key);

const stages = [
  ['开口破冰期', '听懂简单问候，试着用一句英语回应。', '1:1', '1:11'],
  ['日常对话期', '从身边的人和物说起，练习一问一答。', '1:13', '1:47'],
  ['核心时态期', '用不同的时态，说清昨天、今天和明天的事。', '1:49', '1:95'],
  ['进阶与故事复述', '抓住关键细节，用自己的话复述一段故事。', '1:97', '2:96'],
].map(([title, goal, first, last], i) => ({
  stageTitle: `阶段 ${i + 1} · ${title}`,
  goal,
  lessonKeys: keys.slice(keys.indexOf(first), keys.indexOf(last) + 1),
  nextAction: '',
  coachNote: '',
  source: 'builtin',
  updatedAt: 0,
}));

export function planFields(plan) {
  if (
    typeof plan?.stageTitle !== 'string' ||
    !plan.stageTitle.trim() ||
    typeof plan.goal !== 'string' ||
    !plan.goal.trim() ||
    !Array.isArray(plan.lessonKeys) ||
    !plan.lessonKeys.length ||
    !plan.lessonKeys.every(validLessonKey) ||
    (plan.nextAction != null && typeof plan.nextAction !== 'string')
  )
    throw new Error('请检查阶段标题、目标和课号。第一册使用单数课号，如 1:1。');
  return {
    stageTitle: plan.stageTitle.trim(),
    goal: plan.goal.trim(),
    lessonKeys: [...new Set(plan.lessonKeys)],
    nextAction: plan.nextAction?.trim() || '',
  };
}

export function currentPlan({ plan, completed_lessons: done }) {
  if (plan && plan.source !== 'coach') return plan;
  const stage = stages.find((s) => s.lessonKeys.some((key) => !done[key])) || stages.at(-1);
  return plan ? { ...stage, coachNote: plan.coachNote } : stage;
}

export function nextLesson(list, study, plan = currentPlan(study)) {
  const { completed_lessons: done, last_session: last } = study;
  const remaining = plan.lessonKeys.filter((key) => !done[key]);
  const resume =
    last && !done[keyOf(last)] && (plan.source === 'builtin' || remaining.includes(keyOf(last)));
  const key = resume ? keyOf(last) : remaining[0];
  return (
    list.find((lesson) => keyOf(lesson) === key) ||
    list.find((lesson) => !done[keyOf(lesson)]) ||
    list[0]
  );
}
