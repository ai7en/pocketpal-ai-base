import type {Ability} from './types';

export type Command =
  | {type: 'say'; speaker: string; text: string}
  | {type: 'check'; hero: string; ability: Ability; dc: number; reason: string}
  | {type: 'hp'; hero: string; delta: number}
  | {type: 'item'; hero: string; item: string; remove: boolean}
  | {type: 'xp'; hero: string; amount: number}
  | {type: 'place'; name: string}
  | {type: 'fact'; text: string}
  | {type: 'enemy'; name: string; tier: string}
  | {type: 'endfight'}
  | {type: 'npc'; name: string; about: string; attitude: string}
  | {type: 'quest'; title: string; done: boolean}
  | {type: 'path'; name: string}
  | {type: 'scene'}
  | {type: 'gold'; delta: number}
  | {type: 'shop'};

export interface Reply {
  narration: string;
  commands: Command[];
}

const ABILITY_WORDS: [string, Ability][] = [
  ['сил', 'str'], ['лов', 'dex'], ['тел', 'con'], ['вын', 'con'], ['инт', 'int'],
  ['муд', 'wis'], ['мдр', 'wis'], ['хар', 'cha'], ['str', 'str'], ['dex', 'dex'],
  ['con', 'con'], ['int', 'int'], ['wis', 'wis'], ['cha', 'cha'],
];

export const parseAbility = (word: string): Ability | null => {
  const w = word.trim().toLowerCase();
  // "СИЛ|ЛОВ|..." is the model copying the description of the command.
  if (w.includes('|') || w.includes('/')) {
    return null;
  }
  return ABILITY_WORDS.find(([prefix]) => w.startsWith(prefix))?.[1] ?? null;
};

const parseLine = (name: string, args: string[]): Command | null => {
  const [a = '', b = '', c = '', d = ''] = args;
  const num = (s: string) => Number(s.replace(/[−–]/g, '-').replace(/[^\d+-]/g, ''));
  switch (name) {
    case 'SAY':
    case 'РЕПЛИКА':
      return a && b ? {type: 'say', speaker: a, text: args.slice(1).join('; ')} : null;
    case 'CHECK':
    case 'ПРОВЕРКА': {
      const ability = parseAbility(b);
      if (!a || !ability) {
        return null;
      }
      const dc = /^\d{1,2}$/.test(c) ? Number(c) : 12;
      const reason = d && !/сложност|что провер|\d/i.test(d) ? d : 'проверка';
      return {type: 'check', hero: a, ability, dc: Math.min(20, Math.max(5, dc)), reason};
    }
    case 'HP':
    case 'ЗДОРОВЬЕ':
      return a && num(b) ? {type: 'hp', hero: a, delta: num(b)} : null;
    case 'ITEM':
    case 'ПРЕДМЕТ':
      return a && b
        ? {type: 'item', hero: a, item: b.replace(/^[+\-−]\s*/, ''), remove: /^[-−]/.test(b)}
        : null;
    case 'XP':
    case 'ОПЫТ':
      return a && num(b) > 0 ? {type: 'xp', hero: a, amount: num(b)} : null;
    case 'LOC':
    case 'МЕСТО':
      return a ? {type: 'place', name: a.slice(0, 40)} : null;
    case 'FACT':
    case 'ФАКТ':
      return a ? {type: 'fact', text: args.join('; ').slice(0, 200)} : null;
    case 'ENEMY':
    case 'ВРАГ':
      return a ? {type: 'enemy', name: a.slice(0, 30), tier: b} : null;
    case 'ENDFIGHT':
    case 'КОНЕЦБОЯ':
      return {type: 'endfight'};
    case 'NPC':
      return a ? {type: 'npc', name: a.slice(0, 40), about: b, attitude: c} : null;
    case 'QUEST':
    case 'ЗАДАНИЕ':
      return a ? {type: 'quest', title: a.slice(0, 120), done: false} : null;
    case 'DONE':
    case 'ВЫПОЛНЕНО':
      return a ? {type: 'quest', title: a.slice(0, 120), done: true} : null;
    case 'PATH':
    case 'ПУТЬ':
      return a ? {type: 'path', name: a.slice(0, 40)} : null;
    case 'GOLD':
    case 'МОНЕТЫ':
      return num(a) ? {type: 'gold', delta: num(a)} : null;
    case 'SHOP':
    case 'ЛАВКА':
      return {type: 'shop'};
    case 'SCENE':
    case 'СЦЕНА':
      return {type: 'scene'};
    default:
      return null;
  }
};

/** Splits a model reply into the text to read aloud and the game commands. */
export const parseReply = (raw: string): Reply => {
  const commands: Command[] = [];
  const narration: string[] = [];
  for (const line of raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').split('\n')) {
    const match = line.trim().match(/^[*`>\s-]*@\s*([A-Za-zА-Яа-яЁё]+)\s*[:;]?\s*(.*?)[*`]*$/);
    if (!match) {
      narration.push(line);
      continue;
    }
    const args = match[2].split(';').map(s => s.trim().replace(/^«|»$/g, ''));
    const command = parseLine(match[1].toUpperCase(), args);
    if (command) {
      commands.push(command);
    }
  }
  return {
    narration: narration.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    commands,
  };
};

/** The part of a still-streaming reply that is safe to show. */
export const visibleText = (partial: string): string =>
  partial
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .split('\n')
    .filter(line => !/^[*`>\s-]*@/.test(line))
    .join('\n')
    .trim();
