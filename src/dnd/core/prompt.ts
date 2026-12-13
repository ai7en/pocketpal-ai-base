import {ABILITIES, DIFFICULTIES, LOYALTIES, bonus} from './rules';
import type {Game, LogEntry} from './types';

/** Rough size of one token of Russian text. Deliberately on the low side. */
const CHARS_PER_TOKEN = 2.4;
export const REPLY_TOKENS = 500;

export const systemPrompt = (game: Game): string =>
  [
    'Ты — мастер настольной ролевой игры. Веди игру по-русски, живо и коротко: 2–5 предложений за ход.',
    'Следуй сюжету из раздела СЮЖЕТ. Не решай за героев, что они делают и говорят.',
    LOYALTIES[game.loyalty].prompt,
    `Сложность: ${DIFFICULTIES[game.difficulty].name}.`,
    'Кубики бросает приложение. Не выдумывай результаты бросков и не считай здоровье сам.',
    'После повествования добавляй служебные строки, каждую с новой строки:',
    '@SAY имя персонажа мира; реплика',
    '@CHECK имя героя; СИЛ|ЛОВ|ТЕЛ|ИНТ|МДР|ХАР; сложность 8–18; что проверяем — если исход действия не очевиден; после этой строки остановись',
    '@HP имя героя; -5 или +4',
    '@ITEM имя героя; +предмет или -предмет',
    '@XP имя героя; 50',
    '@LOC название места — когда герои пришли в новое место',
    '@FACT важный факт, который нельзя забыть',
    'Заканчивай ход вопросом к тому герою, чья очередь.',
  ].join('\n');

const party = (game: Game): string =>
  game.heroes
    .map(h => {
      const stats = ABILITIES.map(a => {
        const b = bonus(h, a.key);
        return `${a.short} ${b >= 0 ? '+' : ''}${b}`;
      }).join(', ');
      return `${h.name} (${h.race}, ${h.heroClass} ${h.level} ур.) здоровье ${h.hp}/${h.maxHp}${h.hp <= 0 ? ' БЕЗ СОЗНАНИЯ' : ''}; ${stats}; вещи: ${h.items.join(', ') || 'нет'}. ${h.backstory.slice(0, 160)}`;
    })
    .join('\n');

const line = (e: LogEntry): string =>
  e.kind === 'system' ? `[${e.text}]` : `${e.speaker}: ${e.text}`;

export interface Prompt {
  system: string;
  user: string;
  /** Id of the oldest log entry that fitted in. */
  oldestId: number;
}

/** The oldest log entry moves in steps of this size, not every turn. */
const TRIM_STEP = 8;

/**
 * The model has no memory of its own: every turn gets the sheets, the facts,
 * the summary, a piece of the story and as much recent log as fits.
 *
 * The order matters for speed. The engine reuses the work done on a prompt up
 * to the first changed character, so what rarely changes goes first, the log
 * (which only grows) next, and what changes every turn last.
 */
export const buildPrompt = (game: Game, task: string, contextTokens: number): Prompt => {
  const system = systemPrompt(game);
  const budget = Math.floor((contextTokens - REPLY_TOKENS - 100) * CHARS_PER_TOKEN);
  const head: string[] = [];
  const chunk = game.story[game.storyPos];
  if (chunk) {
    const following = game.story[game.storyPos + 1] ?? '';
    const room = Math.max(400, Math.floor(budget * 0.3));
    head.push(`СЮЖЕТ (знаешь только ты):\n${`${chunk} ${following}`.slice(0, room)}`);
  }
  if (game.summary) {
    head.push(`РАНЕЕ:\n${game.summary}`);
  }
  const tail: string[] = [`ГЕРОИ:\n${party(game)}`];
  if (game.facts.length) {
    tail.push(`ПОМНИ:\n- ${game.facts.join('\n- ')}`);
  }
  if (game.location) {
    tail.push(`СЕЙЧАС: ${game.location}`);
  }
  const fixed = [...head, ...tail].join('\n\n');
  let left = budget - system.length - fixed.length - task.length - 40;

  let start = game.log.length;
  while (start > 0) {
    const size = line(game.log[start - 1]).length + 1;
    if (size > left && game.log.length - start >= 2) {
      break;
    }
    left -= size;
    start--;
  }
  if (start > 0) {
    const stepped = Math.ceil(start / TRIM_STEP) * TRIM_STEP;
    start = Math.min(stepped, Math.max(start, game.log.length - 2));
  }
  const recent = game.log.slice(start).map(e => line(e).slice(-Math.max(200, budget / 3)));
  const oldestId = game.log[start]?.id ?? game.nextId;

  const user = [
    ...head,
    recent.length ? `ПОСЛЕДНИЕ СОБЫТИЯ:\n${recent.join('\n')}` : '',
    ...tail,
    task,
  ]
    .filter(Boolean)
    .join('\n\n');
  return {system, user, oldestId};
};

export const turnTask = (game: Game): string => {
  if (game.log.length === 0) {
    return 'Начни приключение: опиши, где находятся герои и что они видят. Добавь @LOC.';
  }
  const hero = game.heroes[game.activeHero];
  return `Продолжи игру. Сейчас действует ${hero.name}.`;
};

/** Entries that fell out of the window and are not in the summary yet. */
export const forgotten = (game: Game, oldestId: number): LogEntry[] =>
  game.log.filter(e => e.id > game.summarizedUpTo && e.id < oldestId);

export const summaryPrompt = (game: Game, entries: LogEntry[]): string =>
  `Кратко перескажи события ролевой игры одним абзацем не длиннее 700 знаков. Сохрани имена, обещания, находки и нерешённые дела.\n\n${game.summary ? `Было раньше: ${game.summary}\n\n` : ''}Новое:\n${entries.map(line).join('\n').slice(-3000)}`;
