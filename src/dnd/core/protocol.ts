import type {Ability} from './types';

export type Command =
  | {type: 'say'; speaker: string; text: string}
  | {type: 'check'; hero: string; ability: Ability; dc: number; reason: string}
  | {type: 'hp'; hero: string; delta: number}
  | {type: 'item'; hero: string; item: string; remove: boolean}
  | {type: 'xp'; hero: string; amount: number}
  | {type: 'place'; name: string}
  | {type: 'fact'; text: string};

export interface Reply {
  narration: string;
  commands: Command[];
}

const ABILITY_WORDS: [string, Ability][] = [
  ['сил', 'str'], ['лов', 'dex'], ['тел', 'con'], ['вын', 'con'], ['инт', 'int'],
  ['муд', 'wis'], ['мдр', 'wis'], ['хар', 'cha'], ['str', 'str'], ['dex', 'dex'],
  ['con', 'con'], ['int', 'int'], ['wis', 'wis'], ['cha', 'cha'],
];

export const parseAbility = (word: string): Ability => {
  const w = word.trim().toLowerCase();
  return ABILITY_WORDS.find(([prefix]) => w.startsWith(prefix))?.[1] ?? 'dex';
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
      const dc = num(c);
      return a && b
        ? {type: 'check', hero: a, ability: parseAbility(b), dc: dc || 12, reason: d || 'проверка'}
        : null;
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
