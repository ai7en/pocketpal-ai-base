import type {Ability, Tier} from './types';

export type Dice = [count: number, sides: number];

export interface Skill {
  id: string;
  name: string;
  /** strike: an attack roll with extra damage; spell: hits by itself. */
  kind: 'strike' | 'spell' | 'heal';
  uses: number;
  dice: Dice;
  /** Ability whose modifier is added to the result. */
  plus?: Ability;
  /** The heal can only be used on the hero who has it. */
  self?: boolean;
}

/** Skills come back after a rest. */
export const SKILLS: Record<string, Skill[]> = {
  Воин: [
    {id: 'power', name: 'Мощный удар', kind: 'strike', uses: 2, dice: [1, 8]},
    {id: 'wind', name: 'Второе дыхание', kind: 'heal', uses: 1, dice: [1, 10], plus: 'con', self: true},
  ],
  Плут: [{id: 'sneak', name: 'Скрытый удар', kind: 'strike', uses: 3, dice: [2, 6]}],
  Волшебник: [
    {id: 'missile', name: 'Волшебная стрела', kind: 'spell', uses: 3, dice: [3, 4], plus: 'int'},
    {id: 'flame', name: 'Огненный шар', kind: 'spell', uses: 1, dice: [4, 6]},
  ],
  Жрец: [
    {id: 'cure', name: 'Лечение', kind: 'heal', uses: 3, dice: [1, 8], plus: 'wis'},
    {id: 'light', name: 'Священное пламя', kind: 'spell', uses: 2, dice: [2, 8]},
  ],
  Следопыт: [
    {id: 'aim', name: 'Меткий выстрел', kind: 'strike', uses: 3, dice: [1, 6]},
    {id: 'herbs', name: 'Целебные травы', kind: 'heal', uses: 2, dice: [1, 6], plus: 'wis'},
  ],
  Бард: [
    {id: 'word', name: 'Лечащее слово', kind: 'heal', uses: 3, dice: [1, 4], plus: 'cha'},
    {id: 'mock', name: 'Злая насмешка', kind: 'spell', uses: 3, dice: [2, 4], plus: 'cha'},
  ],
  Варвар: [{id: 'rage', name: 'Ярость', kind: 'strike', uses: 3, dice: [2, 4]}],
};

export const WEAPON_DIE: Record<string, number> = {
  Воин: 8, Плут: 6, Волшебник: 8, Жрец: 6, Следопыт: 8, Бард: 8, Варвар: 12,
};

export interface EnemyKind {
  name: string;
  hp: number;
  armor: number;
  hit: number;
  dice: Dice;
  plus: number;
  xp: number;
  gold: number;
}

export const TIERS: Record<Tier, EnemyKind> = {
  weak: {name: 'слабый', hp: 7, armor: 11, hit: 3, dice: [1, 6], plus: 0, xp: 50, gold: 3},
  medium: {name: 'средний', hp: 15, armor: 13, hit: 4, dice: [1, 8], plus: 1, xp: 100, gold: 8},
  strong: {name: 'сильный', hp: 30, armor: 14, hit: 5, dice: [2, 6], plus: 2, xp: 200, gold: 20},
  boss: {name: 'главный', hp: 55, armor: 16, hit: 6, dice: [2, 8], plus: 3, xp: 500, gold: 60},
};

export interface Consumable {
  match: RegExp;
  heal?: Dice;
  plus?: number;
}

/** Items that are spent when used, recognised by name. */
export const CONSUMABLES: Consumable[] = [
  {match: /зель[еяю].*(леч|здоров|исцел)|лечебн\S* зель/i, heal: [2, 4], plus: 2},
  {match: /бинт|повязк/i, heal: [1, 4], plus: 1},
  {match: /зель|эликсир|свиток|паёк|паек|еда|яблок|хлеб|гранат|бомб/i},
];

export const consumable = (item: string): Consumable | undefined =>
  CONSUMABLES.find(c => c.match.test(item));
