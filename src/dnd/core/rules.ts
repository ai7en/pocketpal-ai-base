import {rollAbility, Rng} from './dice';
import type {Ability, Check, Difficulty, Hero, Loyalty} from './types';

export const MAX_PLAYERS = 6;

export const ABILITIES: {key: Ability; short: string; name: string}[] = [
  {key: 'str', short: 'СИЛ', name: 'Сила'},
  {key: 'dex', short: 'ЛОВ', name: 'Ловкость'},
  {key: 'con', short: 'ТЕЛ', name: 'Телосложение'},
  {key: 'int', short: 'ИНТ', name: 'Интеллект'},
  {key: 'wis', short: 'МДР', name: 'Мудрость'},
  {key: 'cha', short: 'ХАР', name: 'Харизма'},
];

export const RACES = ['Человек', 'Эльф', 'Дварф', 'Полурослик', 'Полуорк', 'Гном', 'Тифлинг'];

export interface HeroClass {
  name: string;
  hitDie: number;
  armor: number;
  /** Abilities the class adds its proficiency bonus to, most important first. */
  strong: [Ability, Ability];
  items: string[];
}

export const CLASSES: HeroClass[] = [
  {name: 'Воин', hitDie: 10, armor: 16, strong: ['str', 'con'], items: ['Меч', 'Щит', 'Факел']},
  {name: 'Плут', hitDie: 8, armor: 14, strong: ['dex', 'int'], items: ['Два кинжала', 'Отмычки', 'Верёвка']},
  {name: 'Волшебник', hitDie: 6, armor: 11, strong: ['int', 'wis'], items: ['Посох', 'Книга заклинаний']},
  {name: 'Жрец', hitDie: 8, armor: 15, strong: ['wis', 'cha'], items: ['Булава', 'Священный символ', 'Бинты']},
  {name: 'Следопыт', hitDie: 10, armor: 14, strong: ['dex', 'wis'], items: ['Лук', 'Стрелы', 'Котелок']},
  {name: 'Бард', hitDie: 8, armor: 13, strong: ['cha', 'dex'], items: ['Лютня', 'Рапира']},
  {name: 'Варвар', hitDie: 12, armor: 13, strong: ['str', 'con'], items: ['Секира', 'Метательные топоры']},
];

export const DIFFICULTIES: Record<Difficulty, {name: string; dc: number; damage: number}> = {
  story: {name: 'Сюжет', dc: -3, damage: 0.5},
  normal: {name: 'Обычная', dc: 0, damage: 1},
  hard: {name: 'Трудная', dc: 2, damage: 1.25},
  deadly: {name: 'Смертельная', dc: 4, damage: 1.6},
};

export const LOYALTIES: Record<Loyalty, {name: string; prompt: string}> = {
  kind: {
    name: 'Добрый',
    prompt:
      'Ты добрый мастер: неудача осложняет дело, но не заводит в тупик, ты подсказываешь выходы, герои не погибают.',
  },
  fair: {
    name: 'Честный',
    prompt: 'Ты честный мастер: последствия следуют из действий и бросков, без поблажек и без придирок.',
  },
  strict: {
    name: 'Строгий',
    prompt:
      'Ты строгий мастер: ошибки имеют цену, противники действуют умно, подсказок не даёшь, гибель героя возможна.',
  },
};

export const modifier = (score: number): number => Math.floor((score - 10) / 2);

export const proficiency = (level: number): number => 2 + Math.floor((level - 1) / 4);

export const classOf = (name: string): HeroClass =>
  CLASSES.find(c => c.name === name) ?? CLASSES[0];

export const bonus = (hero: Hero, ability: Ability): number =>
  modifier(hero.abilities[ability]) +
  (classOf(hero.heroClass).strong.includes(ability) ? proficiency(hero.level) : 0);

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const adjustedDc = (dc: number, difficulty: Difficulty): number =>
  clamp(dc + DIFFICULTIES[difficulty].dc, 5, 30);

export interface CheckResult {
  die: number;
  total: number;
  success: boolean;
  critical: 'hit' | 'miss' | null;
}

export const resolveCheck = (hero: Hero, check: Check, die: number): CheckResult => {
  const total = die + bonus(hero, check.ability);
  const critical = die === 20 ? 'hit' : die === 1 ? 'miss' : null;
  const success = critical ? critical === 'hit' : total >= check.dc;
  return {die, total, success, critical};
};

/** Negative delta is damage, positive is healing. */
export const applyHp = (
  hero: Hero,
  delta: number,
  difficulty: Difficulty,
  loyalty: Loyalty,
): Hero => {
  // The dead are not healed by a story or a potion.
  if (hero.dead) {
    return hero;
  }
  const cap = hero.level * 6 + 8;
  let change = clamp(Math.trunc(delta), -cap, cap);
  if (change < 0) {
    change = -Math.max(1, Math.round(-change * DIFFICULTIES[difficulty].damage));
  }
  const floor = loyalty === 'kind' && hero.hp > 0 ? 1 : 0;
  const hp = clamp(hero.hp + change, floor, hero.maxHp);
  const real = hp - hero.hp;
  return {
    ...hero,
    hp,
    dying: hp > 0 ? undefined : hero.dying,
    stats: {
      ...hero.stats,
      damageTaken: hero.stats.damageTaken + Math.max(0, -real),
      healed: hero.stats.healed + Math.max(0, real),
    },
  };
};

export const addXp = (hero: Hero, amount: number): Hero => {
  const xp = hero.xp + clamp(Math.trunc(amount), 0, 500);
  const level = clamp(1 + Math.floor(xp / 500), hero.level, 20);
  const die = classOf(hero.heroClass).hitDie;
  const gain =
    (level - hero.level) * Math.max(1, Math.floor(die / 2) + 1 + modifier(hero.abilities.con));
  const perks = (hero.perks ?? 0) + level - hero.level;
  return {...hero, xp, level, perks, maxHp: hero.maxHp + gain, hp: hero.hp + gain};
};

/** Rolls six scores and gives the best ones to the class's strong abilities. */
export const rollAbilities = (className: string, rng?: Rng): Record<Ability, number> => {
  const scores = ABILITIES.map(() => rollAbility(rng)).sort((a, b) => b - a);
  const {strong} = classOf(className);
  const order: Ability[] = [...strong];
  for (const key of ['con', 'dex', 'wis', 'cha', 'str', 'int'] as Ability[]) {
    if (!order.includes(key)) {
      order.push(key);
    }
  }
  const result = {} as Record<Ability, number>;
  order.forEach((key, i) => (result[key] = scores[i]));
  return result;
};

export const newHero = (
  id: string,
  name: string,
  player: string,
  race: string,
  className: string,
  rng?: Rng,
): Hero => {
  const cls = classOf(className);
  const abilities = rollAbilities(className, rng);
  const maxHp = Math.max(1, cls.hitDie + modifier(abilities.con));
  return {
    id,
    name,
    player,
    race,
    heroClass: cls.name,
    level: 1,
    xp: 0,
    abilities,
    hp: maxHp,
    maxHp,
    armor: cls.armor,
    backstory: '',
    items: [...cls.items],
    portrait: 0,
    stats: {rolls: 0, successes: 0, crits: 0, fumbles: 0, damageTaken: 0, healed: 0},
  };
};
