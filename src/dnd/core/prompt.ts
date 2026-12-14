import {inCombat} from './combat';
import {DIFFICULTIES, LOYALTIES} from './rules';
import {TIERS} from './skills';
import {findChunk, stems} from './story';
import type {Game, Length, LogEntry, Tone} from './types';

/** Rough size of one token of Russian text. Deliberately on the low side. */
const CHARS_PER_TOKEN = 2.4;
export const REPLY_TOKENS = 500;

export const LENGTHS: Record<Length, {name: string; prompt: string; tokens: number}> = {
  short: {name: 'Кратко', prompt: '1–2 коротких предложения', tokens: 350},
  normal: {name: 'Обычно', prompt: '2–4 предложения', tokens: REPLY_TOKENS},
  long: {name: 'Подробно', prompt: '4–7 предложений', tokens: 750},
};

export const TONES: Record<Tone, {name: string; prompt: string}> = {
  neutral: {name: 'Обычный', prompt: ''},
  grim: {name: 'Мрачный', prompt: 'Тон мрачный и тревожный.'},
  fun: {name: 'Весёлый', prompt: 'Тон лёгкий, с юмором.'},
  epic: {name: 'Героический', prompt: 'Тон торжественный, героический.'},
};

export const replyTokens = (game: Game): number => LENGTHS[game.length ?? 'normal'].tokens;

export const systemPrompt = (game: Game): string =>
  [
    `Ты — мастер настольной ролевой игры. Отвечай по-русски, ${LENGTHS[game.length ?? 'normal'].prompt}. ${TONES[game.tone ?? 'neutral'].prompt}`.trim(),
    'Игрок пишет, что делает его герой. Ты отвечаешь, что из этого вышло: что герой нашёл, увидел или услышал, кто и как отозвался, что изменилось.',
    'Каждый ответ добавляет новое и двигает сюжет. Не повторяй действие игрока своими словами и не описывай то же самое второй раз.',
    'Не решай за героев, что они делают, говорят и чувствуют.',
    'Как вести игру: у каждой сцены есть цель, препятствие и выход. Давай героям зацепки: следы, людей, предметы. Если они топчутся на месте, пусть случится событие. Успех открывает путь, неудача приносит осложнение, но не тупик.',
    'Помни, где герои и что у них есть. Не вводи то, что противоречит уже сказанному.',
    LOYALTIES[game.loyalty].prompt,
    `Сложность: ${DIFFICULTIES[game.difficulty].name}.`,
    'Кубики бросает приложение. Не выдумывай результаты бросков и не считай здоровье сам.',
    'Проверку проси редко: только когда действие опасно или может не получиться. Осмотреться, подойти, спросить или взять вещь можно без проверки.',
    'Служебные строки пиши после рассказа, только когда они нужны, подставляя настоящие значения:',
    '@CHECK имя; характеристика (одна из СИЛ, ЛОВ, ТЕЛ, ИНТ, МДР, ХАР); число от 8 до 18; что делает герой',
    '@SAY имя; реплика персонажа мира',
    '@HP имя; изменение здоровья, например -3',
    '@ITEM имя; +предмет',
    '@XP имя; 50',
    '@LOC название нового места',
    '@FACT важный факт, который нельзя забыть',
    '@NPC имя; кто это; друг, нейтрален или враг (когда герои впервые встречают кого-то)',
    '@QUEST новое задание',
    '@DONE выполненное задание',
    '@PATH название места, которое видно, но герои там ещё не были',
    '@GOLD +число или -число (когда герои находят, получают или тратят монеты)',
    '@SHOP (когда герои пришли к торговцу)',
    '@ENEMY кто; слабый, средний, сильный или главный (только когда начинается бой; по строке на каждого врага)',
    ...(game.scenes?.length ? ['@SCENE (когда герои прошли текущую сцену)'] : []),
  ].join('\n');

/** What never changes during a game. */
const cast = (game: Game): string =>
  game.heroes
    .map(h => `${h.name} — ${h.race}, ${h.heroClass}. ${h.backstory.slice(0, 200)}`)
    .join('\n');

/** What changes from turn to turn. */
const state = (game: Game): string => {
  const lines = game.heroes.map(
    h =>
      `${h.name}: здоровье ${h.hp}/${h.maxHp}${h.dead ? ' (погиб)' : h.hp <= 0 ? ' (без сознания)' : ''}, вещи: ${h.items.join(', ') || 'нет'}`,
  );
  lines.push(`Монеты отряда: ${game.gold ?? 0}`);
  if (game.location) {
    lines.push(`Место: ${game.location}`);
  }
  if (game.places.length > 1) {
    lines.push(`Уже были: ${game.places.map(x => x.name).slice(-12).join(', ')}`);
  }
  if (game.facts.length) {
    lines.push(`Помни: ${game.facts.join('; ')}`);
  }
  const scenes = game.scenes ?? [];
  const scene = game.scene ?? 0;
  if (scenes[scene]) {
    lines.push(`Сейчас сцена: ${scenes[scene].title}`);
    if (scenes[scene + 1]) {
      lines.push(`Следующая сцена: ${scenes[scene + 1].title}`);
    }
  }
  const open = (game.quests ?? []).filter(q => !q.done).slice(0, 4);
  if (open.length) {
    lines.push(`Задания: ${open.map(q => q.title).join('; ')}`);
  }
  // Only characters that matter right now, so the message stays short.
  const recent = new Set(stems(`${game.location} ${game.log.slice(-4).map(e => `${e.speaker} ${e.text}`).join(' ')}`));
  const near = (game.npcs ?? []).filter(n => stems(n.name).some(w => recent.has(w))).slice(0, 4);
  const attitudes = {friend: 'друг', neutral: 'нейтрален', foe: 'враг'};
  for (const n of near) {
    lines.push(`${n.name}: ${n.about || 'персонаж мира'} (${attitudes[n.attitude]})`);
  }
  if (inCombat(game)) {
    const foes = game.enemies!
      .filter(e => e.hp > 0)
      .map(e => `${e.name} (${TIERS[e.tier].name}, ${e.hp < e.maxHp ? 'ранен' : 'цел'})`);
    lines.push(`Идёт бой. Враги: ${foes.join(', ')}. Урон считает приложение. Если бой прекратился без победы, напиши @ENDFIGHT.`);
  }
  return lines.join('\n');
};

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const turn = (e: LogEntry): Message => {
  if (e.kind === 'gm') {
    return {role: 'assistant', content: e.text};
  }
  if (e.kind === 'say') {
    return {role: 'assistant', content: `${e.speaker}: «${e.text}»`};
  }
  if (e.kind === 'player') {
    return {role: 'user', content: `${e.speaker}: ${e.text}`};
  }
  return {role: 'user', content: `[${e.text}]`};
};

/** What the master is asked to do now, given what happened last. */
export const turnTask = (game: Game): string => {
  if (game.log.length === 0) {
    return 'Начни приключение по сюжету: где герои, что они видят и что происходит прямо сейчас. Добавь @LOC.';
  }
  const hero = game.heroes[game.activeHero];
  if (game.resolved === 'rest') {
    return `Коротко опиши привал и что отряд замечает, пока отдыхает. Затем спроси ${hero.name}, что дальше.`;
  }
  if (game.resolved === 'fight') {
    return inCombat(game)
      ? `Красочно опиши эти удары по записям в квадратных скобках, не меняя чисел и исходов. Затем спроси ${hero.name}, что делать.`
      : 'Опиши, чем закончилась схватка, по записям в квадратных скобках, и что герои видят теперь.';
  }
  if (game.rolled) {
    return 'Расскажи, чем закончилось это действие с таким результатом броска. Новую проверку не проси.';
  }
  const last = game.log[game.log.length - 1];
  if (last.kind === 'player') {
    return `Ответь, что происходит в ответ на это действие. Затем спроси ${last.speaker}, что дальше.`;
  }
  return `Развивай события: пусть что-то произойдёт. Сейчас ход героя ${hero.name}.`;
};

/** The oldest remembered entry moves in steps of this size, not every turn. */
const TRIM_STEP = 4;

/**
 * The model has no memory of its own. The story and the heroes go in the system
 * message, the log becomes ordinary chat turns, and the last message carries
 * the current state and what to do with the latest action. Everything before
 * that last message stays the same between turns, so the engine can reuse it.
 */
export const buildPrompt = (game: Game, contextTokens: number): Message[] => {
  const budget = Math.floor((contextTokens - REPLY_TOKENS - 100) * CHARS_PER_TOKEN);
  const parts = [systemPrompt(game)];
  const chunk = game.story[game.storyPos];
  if (chunk) {
    const following = game.story[game.storyPos + 1] ?? '';
    const room = Math.max(400, Math.floor(budget * 0.3));
    parts.push(`СЮЖЕТ (знаешь только ты, веди по нему):\n${`${chunk} ${following}`.slice(0, room)}`);
  }
  // Instructions that are short go in whole. From a long rulebook the start is
  // always kept, and one more piece is picked to suit the latest events.
  const guide = game.guide ?? [];
  const guideRoom = Math.floor(budget * 0.25);
  let extraRule = '';
  if (guide.length) {
    const whole = guide.join(' ');
    if (whole.length <= guideRoom) {
      parts.push(`ИНСТРУКЦИИ ОТ ИГРОКОВ (соблюдай их):\n${whole}`);
    } else {
      parts.push(`ИНСТРУКЦИИ ОТ ИГРОКОВ (соблюдай их):\n${guide[0].slice(0, guideRoom)}`);
      const query = game.log.slice(-2).map(e => e.text).join(' ');
      const found = findChunk(guide, query, 0);
      if (found > 0) {
        extraRule = `Из правил: ${guide[found]}\n`;
      }
    }
  }
  parts.push(`ГЕРОИ:\n${cast(game)}`);
  const system = parts.join('\n\n');
  const closing = `(Для мастера.\n${extraRule}${state(game)}\n${turnTask(game)})`;

  const records = game.chronicle ?? [];
  const recordRoom = records.length ? Math.floor(budget * 0.12) : 0;
  let left = budget - system.length - closing.length - recordRoom;
  let start = game.log.length;
  while (start > 0) {
    const size = turn(game.log[start - 1]).content.length + 1;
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

  // Chat templates want the roles to take turns, beginning with the user.
  const messages: Message[] = [];
  const push = (m: Message) => {
    const last = messages[messages.length - 1];
    if (last?.role === m.role) {
      last.content += `\n${m.content}`;
    } else {
      messages.push({...m});
    }
  };
  if (game.log[start]?.kind === 'gm' || game.log[start]?.kind === 'say') {
    push({role: 'user', content: 'Начинаем игру.'});
  }
  for (const entry of game.log.slice(start)) {
    const m = turn(entry);
    push({...m, content: m.content.slice(-Math.max(200, Math.floor(budget / 3)))});
  }
  push({role: 'user', content: closing});

  // Only what has dropped out of the dialogue is worth recalling; the newest
  // records win when there is no room for all of them.
  const firstKept = game.log[start]?.id ?? 0;
  const recalled: string[] = [];
  let room = recordRoom;
  for (const record of records.filter(r => r.text && r.from < firstKept).reverse()) {
    room -= record.text.length + 1;
    if (room < 0) {
      break;
    }
    recalled.unshift(record.text);
  }
  const memory = recalled.length
    ? `\n\nЛЕТОПИСЬ (что было раньше; помни это, но не пересказывай):\n${recalled.join('\n')}`
    : '';
  return [{role: 'system', content: system + memory}, ...messages];
};

/** The game so far with a one-off task instead of the usual one. */
const sideTask = (game: Game, task: string, contextTokens: number): Message[] => {
  const messages = buildPrompt(game, contextTokens);
  const last = messages[messages.length - 1];
  return [...messages.slice(0, -1), {...last, content: last.content.replace(turnTask(game), () => task)}];
};

/** A question to the master that is not anyone's move and leaves no trace. */
export const asidePrompt = (game: Game, question: string, contextTokens: number): Message[] =>
  sideTask(
    game,
    `Игроки спрашивают вне игры: «${question}». Это не ход героя. Ответь коротко и прямо, историю не продолжай, тайны сюжета не раскрывай, команды с @ не пиши.`,
    contextTokens,
  );

export const epiloguePrompt = (game: Game, contextTokens: number): Message[] =>
  sideTask(
    game,
    'Приключение окончено. Напиши эпилог в 5–8 предложениях: чем всё кончилось и что стало с каждым героем. Команды с @ не пиши.',
    contextTokens,
  );
