import {advance, heroSpell, heroStrike, inCombat, rollDice} from './combat';
import {Rng} from './dice';
import {addEntry} from './log';
import {applyHp, modifier} from './rules';
import {consumable, Skill, SKILLS} from './skills';
import type {Ability, Game, Hero} from './types';

/** Turns between two rests, so that resting is not a way to cheat. */
export const REST_EVERY = 8;

export const skillsLeft = (hero: Hero): {skill: Skill; left: number}[] =>
  (SKILLS[hero.heroClass] ?? []).map(skill => ({
    skill,
    left: Math.max(0, skill.uses - (hero.used?.[skill.id] ?? 0)),
  }));

const spend = (game: Game, heroId: string, skill: Skill): Game => ({
  ...game,
  heroes: game.heroes.map(h =>
    h.id === heroId ? {...h, used: {...h.used, [skill.id]: (h.used?.[skill.id] ?? 0) + 1}} : h,
  ),
});

/** Closes a turn the app has settled itself; the master then describes it. */
const settle = (game: Game, rng?: Rng): Game => ({
  ...advance(game, rng),
  acted: false,
  pending: null,
  rolled: false,
  resolved: 'fight',
});

export const attack = (game: Game, enemyId: number, die: number, rng?: Rng): Game =>
  inCombat(game) ? settle(heroStrike(game, enemyId, die, undefined, rng), rng) : game;

/**
 * Uses a class skill. Attacks and spells take an enemy, heals take a hero;
 * a die is needed for strikes only.
 */
export const castSkill = (
  game: Game,
  heroId: string,
  skillId: string,
  target: {enemyId?: number; heroId?: string; die?: number},
  rng?: Rng,
): Game => {
  const index = game.heroes.findIndex(h => h.id === heroId);
  const hero = game.heroes[index];
  const found = hero && skillsLeft(hero).find(x => x.skill.id === skillId);
  if (!found || !found.left || hero.hp <= 0) {
    return game;
  }
  const {skill} = found;
  const fighting = inCombat(game);
  // In a fight only the hero whose turn it is may act.
  if (fighting && index !== game.activeHero) {
    return game;
  }
  if (skill.kind === 'heal') {
    const patient = game.heroes.find(h => h.id === (skill.self ? heroId : target.heroId ?? heroId));
    if (!patient || patient.dead || patient.hp >= patient.maxHp) {
      return game;
    }
    const amount = Math.max(1, rollDice(skill.dice, rng) + (skill.plus ? modifier(hero.abilities[skill.plus]) : 0));
    const healed = applyHp(patient, amount, game.difficulty, game.loyalty);
    const spent = spend(game, heroId, skill);
    const next = addEntry(
      {...spent, heroes: spent.heroes.map(h => (h.id === patient.id ? healed : h))},
      'system',
      '',
      `${hero.name}: ${skill.name}, ${patient.name} +${healed.hp - patient.hp} здоровья (${healed.hp}/${healed.maxHp}).`,
    );
    return fighting ? settle(next, rng) : next;
  }
  if (!fighting || !game.enemies!.some(e => e.id === target.enemyId && e.hp > 0)) {
    return game;
  }
  if (skill.kind === 'strike') {
    return target.die
      ? settle(heroStrike(spend(game, heroId, skill), target.enemyId!, target.die, skill, rng), rng)
      : game;
  }
  return settle(heroSpell(spend(game, heroId, skill), target.enemyId!, skill, rng), rng);
};

export const consumeItem = (game: Game, heroId: string, item: string, rng?: Rng): Game => {
  const index = game.heroes.findIndex(h => h.id === heroId);
  const hero = game.heroes[index];
  const kind = consumable(item);
  const at = hero?.items.indexOf(item) ?? -1;
  if (!kind || at < 0 || hero.dead) {
    return game;
  }
  const fighting = inCombat(game);
  if (fighting && (index !== game.activeHero || hero.hp <= 0)) {
    return game;
  }
  const items = hero.items.filter((_, i) => i !== at);
  let used: Hero = {...hero, items};
  let text = `${hero.name} использует: ${item}.`;
  if (kind.heal) {
    used = applyHp(used, rollDice(kind.heal, rng) + (kind.plus ?? 0), game.difficulty, game.loyalty);
    text = `${hero.name} использует: ${item}, +${used.hp - hero.hp} здоровья (${used.hp}/${used.maxHp}).`;
  }
  const next = addEntry(
    {...game, heroes: game.heroes.map(h => (h.id === heroId ? used : h))},
    'system',
    '',
    text,
  );
  return fighting ? settle(next, rng) : next;
};

export const canRest = (game: Game): boolean =>
  !inCombat(game) && !game.pending && game.turn - (game.lastRest ?? -REST_EVERY) >= REST_EVERY;

/** Skills come back and everyone recovers half of their health. */
export const rest = (game: Game): Game => {
  if (!canRest(game)) {
    return game;
  }
  const heroes = game.heroes.map(h => {
    if (h.dead) {
      return h;
    }
    const hp = Math.min(h.maxHp, Math.max(0, h.hp) + Math.ceil(h.maxHp / 2));
    return {...h, used: {}, dying: undefined, hp, stats: {...h.stats, healed: h.stats.healed + hp - h.hp}};
  });
  const next = addEntry({...game, heroes, lastRest: game.turn}, 'system', '', 'Отряд устраивает привал: силы и умения восстановлены.');
  return {...next, acted: false, resolved: 'rest'};
};

/** A level-up choice: +1 to an ability or more health. */
export const choosePerk = (hero: Hero, choice: Ability | 'hp'): Hero => {
  if (!hero.perks) {
    return hero;
  }
  const left = hero.perks - 1;
  if (choice === 'hp') {
    return {...hero, perks: left, maxHp: hero.maxHp + 4, hp: hero.hp + 4};
  }
  const score = Math.min(20, hero.abilities[choice] + 1);
  return {...hero, perks: left, abilities: {...hero.abilities, [choice]: score}};
};
