import type {Message} from './prompt';
import {visibleText} from './protocol';
import {stems} from './story';
import type {Attitude, Game, Npc, Plan, Tier} from './types';

export const emptyPlan = (): Plan => ({goal: '', scenes: [], npcs: []});

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const parseAttitude = (word: string): Attitude =>
  /друг|союз|добр/i.test(word) ? 'friend' : /враг|зл|против/i.test(word) ? 'foe' : 'neutral';

export const parseTier = (word: string): Tier =>
  /глав|босс/i.test(word) ? 'boss' : /сильн/i.test(word) ? 'strong' : /слаб/i.test(word) ? 'weak' : 'medium';

/** Adds a character or learns more about a known one. */
export const meetNpc = (npcs: Npc[], name: string, about = '', attitude?: Attitude): Npc[] => {
  const at = npcs.findIndex(n => same(n.name, name));
  if (at < 0) {
    const npc: Npc = {name, about: about.slice(0, 160), attitude: attitude ?? 'neutral', met: true};
    return [...npcs, npc].slice(-30);
  }
  const old = npcs[at];
  const npc = {...old, met: true, about: about.slice(0, 160) || old.about, attitude: attitude ?? old.attitude};
  return npcs.map((n, i) => (i === at ? npc : n));
};

/** A character from the plot counts as met once the narration names them. */
export const noticeNpcs = (npcs: Npc[], text: string): Npc[] => {
  const words = new Set(stems(text));
  return npcs.map(n => (!n.met && stems(n.name).some(w => words.has(w)) ? {...n, met: true} : n));
};

const PART = 3000;
const MAX_PARTS = 6;

/** A few pieces spread over the whole story, so reading it stays quick. */
export const analysisParts = (story: string[]): {chunk: number; text: string}[] => {
  const groups: {chunk: number; text: string}[] = [];
  story.forEach((piece, chunk) => {
    const last = groups[groups.length - 1];
    if (last && last.text.length + piece.length < PART) {
      last.text += ` ${piece}`;
    } else {
      groups.push({chunk, text: piece.slice(0, PART)});
    }
  });
  if (groups.length <= MAX_PARTS) {
    return groups;
  }
  return Array.from({length: MAX_PARTS}, (_, i) => groups[Math.round((i * (groups.length - 1)) / (MAX_PARTS - 1))]);
};

export const analysisPrompt = (text: string): Message[] => [
  {
    role: 'system',
    content: 'Ты готовишь мастера ролевой игры. Отвечай по-русски и только строками заданного вида.',
  },
  {
    role: 'user',
    content: [
      'Выпиши из фрагмента приключения:',
      'ЦЕЛЬ: чего должны добиться герои (одна строка, если видно)',
      'СЦЕНА: короткое название — что в ней происходит (не больше двух строк СЦЕНА)',
      'ПЕРСОНАЖ: имя — кто это — друг, нейтрален или враг',
      '',
      `Фрагмент:\n${text}`,
    ].join('\n'),
  },
];

export const addAnalysis = (plan: Plan, reply: string, chunk: number): Plan => {
  let {goal, scenes, npcs} = plan;
  for (const raw of visibleText(reply).split('\n')) {
    const match = raw.replace(/[*#`]/g, '').trim().match(/^[-•\d.)\s]*(ЦЕЛЬ|СЦЕНА|ПЕРСОНАЖ)\s*:\s*(.+)$/i);
    if (!match) {
      continue;
    }
    const kind = match[1].toUpperCase();
    const value = match[2].trim();
    if (kind === 'ЦЕЛЬ') {
      goal = goal || value.slice(0, 120);
    } else if (kind === 'СЦЕНА') {
      const title = value.slice(0, 140);
      if (scenes.length < 14 && !scenes.some(s => same(s.title, title))) {
        scenes = [...scenes, {title, chunk}];
      }
    } else {
      const [name, about = '', attitude = ''] = value.split(/\s+[—–-]\s+|;\s*/);
      if (name && name.length <= 40 && npcs.length < 20 && !npcs.some(n => same(n.name, name))) {
        npcs = [...npcs, {name: name.trim(), about: about.slice(0, 160), attitude: parseAttitude(attitude), met: false}];
      }
    }
  }
  return {goal, scenes, npcs};
};

/** True when the narration mostly says what was already said. */
export const isRepeat = (game: Game, narration: string): boolean => {
  const words = new Set(stems(narration));
  if (words.size < 8) {
    return false;
  }
  return game.log
    .filter(e => e.kind === 'gm')
    .slice(-6)
    .some(entry => {
      const old = new Set(stems(entry.text));
      let shared = 0;
      words.forEach(w => (shared += old.has(w) ? 1 : 0));
      return shared / words.size > 0.7;
    });
};

/** The whole adventure as a text file to send to the players. */
export const exportText = (game: Game): string => {
  const heroes = game.heroes
    .map(h => `${h.name}: ${h.race}, ${h.heroClass}, ${h.level} ур. ${h.backstory}`.trim())
    .join('\n');
  const chronicle = (game.chronicle ?? []).map(r => r.text).filter(Boolean).join('\n');
  const log = game.log
    .map(e => (e.kind === 'system' ? `[${e.text}]` : `${e.speaker}: ${e.text}`))
    .join('\n\n');
  const epilogue = game.epilogue && `Эпилог\n${game.epilogue}`;
  return [game.title, `Герои\n${heroes}`, chronicle && `Летопись\n${chronicle}`, `Игра целиком\n${log}`, epilogue]
    .filter(Boolean)
    .join('\n\n');
};

/** Notes in the log that the new rolls came from a die on the table. */
export const markRealDie = (before: Game, after: Game): Game => ({
  ...after,
  log: after.log.map(e =>
    e.id >= before.nextId && e.kind === 'system' && e.text.includes('на кубике') && !e.text.includes('спасбросок')
      ? {...e, text: `${e.text} (настоящий кубик)`}
      : e,
  ),
});
