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
  /** Uses of class skills spent since the last rest, by skill id. */
  used?: Record<string, number>;
  /** Death saving throws while the hero lies at zero health. */
  dying?: {ok: number; fail: number};
  dead?: boolean;
  /** Level-up choices the player has not made yet. */
  perks?: number;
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
  /** Seen or heard of, but nobody has been there yet. */
  unvisited?: boolean;
  /** The players' own note. */
  note?: string;
}

export type Length = 'short' | 'normal' | 'long';
export type Tone = 'neutral' | 'grim' | 'fun' | 'epic';
export type Tier = 'weak' | 'medium' | 'strong' | 'boss';
export type Attitude = 'friend' | 'neutral' | 'foe';

export interface Npc {
  name: string;
  about: string;
  attitude: Attitude;
  /** False for characters known from the plot that nobody has met. */
  met: boolean;
  /** Chosen voice; otherwise one is picked by name. */
  voice?: string;
}

export interface Quest {
  title: string;
  done: boolean;
}

export interface Scene {
  title: string;
  /** Piece of the story the scene comes from. */
  chunk: number;
}

/** What the model found in the story before the game. */
export interface Plan {
  goal: string;
  scenes: Scene[];
  npcs: Npc[];
}

export interface Enemy {
  id: number;
  name: string;
  tier: Tier;
  hp: number;
  maxHp: number;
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
  /** Turn of the last move of storyPos. */
  storyMoved?: number;
  /** Short records of past events, kept apart from the dialogue. */
  chronicle?: {from: number; to: number; text: string}[];
  length?: Length;
  tone?: Tone;
  npcs?: Npc[];
  quests?: Quest[];
  scenes?: Scene[];
  scene?: number;
  /** A fight is on while there are enemies. */
  enemies?: Enemy[];
  /** Initiative order: "h:<hero id>" and "e:<enemy id>". */
  order?: string[];
  slot?: number;
  /** The app has just settled something itself; the master only tells it. */
  resolved?: 'fight' | 'rest';
  lastRest?: number;
  /** Coins shared by the party. */
  gold?: number;
  /** Place where the master said a trader is. */
  shop?: string;
  epilogue?: string;
}
