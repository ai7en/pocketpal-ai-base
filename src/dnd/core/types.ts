export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type Difficulty = 'story' | 'normal' | 'hard' | 'deadly';
export type Loyalty = 'kind' | 'fair' | 'strict';

export interface Hero {
  id: string;
  name: string;
  player: string;
  race: string;
  heroClass: string;
  level: number;
  xp: number;
  abilities: Record<Ability, number>;
  hp: number;
  maxHp: number;
  armor: number;
  backstory: string;
  items: string[];
  portrait: number;
  photoUri?: string;
  stats: HeroStats;
}

export interface HeroStats {
  rolls: number;
  successes: number;
  crits: number;
  fumbles: number;
  damageTaken: number;
  healed: number;
}

export interface LogEntry {
  id: number;
  kind: 'gm' | 'say' | 'player' | 'system';
  speaker: string;
  text: string;
}

export interface Check {
  heroId: string;
  ability: Ability;
  dc: number;
  reason: string;
}

export interface Place {
  name: string;
  from?: string;
}

export interface Game {
  title: string;
  difficulty: Difficulty;
  loyalty: Loyalty;
  heroes: Hero[];
  activeHero: number;
  turn: number;
  /** A player has moved and the master has not finished answering. */
  acted: boolean;
  /** A die was just rolled; the answer must tell the outcome, not ask again. */
  rolled?: boolean;
  log: LogEntry[];
  nextId: number;
  pending: Check | null;
  places: Place[];
  location: string;
  facts: string[];
  story: string[];
  /** The user's own instructions for the master, cut into pieces. */
  guide?: string[];
  storyPos: number;
  /** Short records of past events, kept apart from the dialogue. */
  chronicle?: {from: number; to: number; text: string}[];
}
