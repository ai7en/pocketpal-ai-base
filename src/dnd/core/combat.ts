import {deathSave} from './death';
import {roll, Rng} from './dice';
import {addEntry} from './log';
import {addXp, applyHp, bonus, classOf, modifier} from './rules';
import {Dice, Skill, TIERS, WEAPON_DIE} from './skills';
import type {Enemy, Game, Hero, Tier} from './types';

export const MAX_ENEMIES = 6;

export const inCombat = (game: Game): boolean => (game.enemies ?? []).some(e => e.hp > 0);

export const rollDice = ([count, sides]: Dice, rng?: Rng): number => {
  let sum = 0;
  for (let i = 0; i < count; i++) {
    sum += roll(sides, rng);
  }
  return sum;
};

const initiative = (game: Game, rng?: Rng): string[] =>
  [
    ...game.heroes.map(h => ({key: `h:${h.id}`, score: roll(20, rng) + modifier(h.abilities.dex)})),
    ...(game.enemies ?? []).map(e => ({key: `e:${e.id}`, score: roll(20, rng) + 1})),
  ]
    .sort((a, b) => b.score - a.score)
    .map(x => x.key);

/** Adds an enemy; the first one starts the fight and sets the order. */
export const addEnemy = (game: Game, name: string, tier: Tier, rng?: Rng): Game => {
  const fighting = inCombat(game);
  const before = fighting ? game.enemies! : [];
  if (before.filter(e => e.hp > 0).length >= MAX_ENEMIES) {
    return game;
  }
  const same = before.filter(e => e.name.replace(/ \d+$/, '') === name).length;
  const id = before.reduce((max, e) => Math.max(max, e.id), 0) + 1;
  const {hp} = TIERS[tier];
  const enemy: Enemy = {id, name: same ? `${name} ${same + 1}` : name, tier, hp, maxHp: hp};
  const next: Game = {...game, enemies: [...before, enemy]};
  if (fighting) {
    return {...next, order: [...(game.order ?? []), `e:${id}`]};
  }
  const order = initiative(next, rng);
  const slot = order.findIndex(key => next.heroes.some(h => key === `h:${h.id}` && h.hp > 0));
  const activeHero = next.heroes.findIndex(h => `h:${h.id}` === order[slot]);
  return addEntry(
    {...next, order, slot: Math.max(0, slot), activeHero: Math.max(0, activeHero)},
    'system',
    '',
    'Начинается бой!',
  );
};

export const endCombat = (game: Game): Game => ({...game, enemies: [], order: [], slot: 0});

const victory = (game: Game): Game => {
  const total = (game.enemies ?? []).reduce((sum, e) => sum + TIERS[e.tier].xp, 0);
  const coins = (game.enemies ?? []).reduce((sum, e) => sum + TIERS[e.tier].gold, 0);
  const share = Math.round(total / Math.max(1, game.heroes.length));
  const heroes = game.heroes.map(h => (h.dead ? h : addXp(h, share)));
  return addEntry(
    endCombat({...game, heroes, gold: (game.gold ?? 0) + coins}),
    'system',
    '',
    `Победа! Каждый получает ${share} опыта, в кошельке отряда +${coins} монет.`,
  );
};

const enemyStrike = (game: Game, enemy: Enemy, rng?: Rng): Game => {
  const standing = game.heroes.filter(h => h.hp > 0);
  const target = standing[Math.floor((rng ?? Math.random)() * standing.length)];
  if (!target) {
    return game;
  }
  const kind = TIERS[enemy.tier];
  const die = roll(20, rng);
  if (die === 1 || (die !== 20 && die + kind.hit < target.armor)) {
    return addEntry(game, 'system', '', `${enemy.name} нападает на героя ${target.name}: промах.`);
  }
  const damage = rollDice(kind.dice, rng) + (die === 20 ? rollDice(kind.dice, rng) : 0) + kind.plus;
  const hurt = applyHp(target, -damage, game.difficulty, game.loyalty);
  return addEntry(
    {...game, heroes: game.heroes.map(h => (h.id === target.id ? hurt : h))},
    'system',
    '',
    `${enemy.name} ранит героя ${target.name}: ${hurt.hp - target.hp} здоровья (${hurt.hp}/${hurt.maxHp}).`,
  );
};

/** Ends the current hero's turn and plays the enemies up to the next hero. */
export const advance = (game: Game, rng?: Rng): Game => {
  if (!game.enemies?.length) {
    return game;
  }
  if (!inCombat(game)) {
    return victory(game);
  }
  const order = game.order ?? [];
  let next: Game = game;
  let slot = game.slot ?? 0;
  for (let step = 0; step < order.length; step++) {
    slot = (slot + 1) % order.length;
    const [kind, id] = order[slot].split(':');
    if (kind === 'h') {
      const i = next.heroes.findIndex(h => h.id === id);
      next = deathSave(next, i, rng);
      if (i >= 0 && next.heroes[i].hp > 0) {
        return {...next, slot, activeHero: i, turn: next.turn + 1};
      }
    } else {
      const enemy = next.enemies!.find(e => String(e.id) === id && e.hp > 0);
      if (enemy) {
        next = enemyStrike(next, enemy, rng);
      }
    }
  }
  if (next.heroes.every(h => h.hp <= 0)) {
    return addEntry(endCombat(next), 'system', '', 'Весь отряд повержен.');
  }
  return {...next, turn: next.turn + 1};
};

export const attackBonus = (hero: Hero): number => bonus(hero, classOf(hero.heroClass).strong[0]);

const wound = (game: Game, enemy: Enemy, damage: number): {game: Game; left: number} => {
  const left = Math.max(0, enemy.hp - damage);
  const enemies = game.enemies!.map(e => (e.id === enemy.id ? {...e, hp: left} : e));
  return {game: {...game, enemies}, left};
};

/** A weapon attack with a d20 result, optionally with a skill on top. */
export const heroStrike = (
  game: Game,
  enemyId: number,
  die: number,
  skill?: Skill,
  rng?: Rng,
): Game => {
  const hero = game.heroes[game.activeHero];
  const enemy = game.enemies?.find(e => e.id === enemyId && e.hp > 0);
  if (!hero || !enemy) {
    return game;
  }
  const total = die + attackBonus(hero);
  const crit = die === 20;
  const hit = die !== 1 && (crit || total >= TIERS[enemy.tier].armor);
  const stats = {
    ...hero.stats,
    rolls: hero.stats.rolls + 1,
    successes: hero.stats.successes + (hit ? 1 : 0),
    crits: hero.stats.crits + (crit ? 1 : 0),
    fumbles: hero.stats.fumbles + (die === 1 ? 1 : 0),
  };
  const heroes = game.heroes.map(h => (h.id === hero.id ? {...h, stats} : h));
  const label = `${hero.name}${skill ? ` (${skill.name})` : ''} атакует, цель: ${enemy.name}. ${die} на кубике, итог ${total} против ${TIERS[enemy.tier].armor}`;
  if (!hit) {
    return addEntry({...game, heroes}, 'system', '', `${label}: промах.`);
  }
  const weapon: Dice = [1, WEAPON_DIE[hero.heroClass] ?? 6];
  const extra = skill ? rollDice(skill.dice, rng) : 0;
  const damage = Math.max(
    1,
    rollDice(weapon, rng) +
      (crit ? rollDice(weapon, rng) : 0) +
      extra +
      modifier(hero.abilities[classOf(hero.heroClass).strong[0]]),
  );
  const result = wound({...game, heroes}, enemy, damage);
  const fate = result.left ? `${result.left}/${enemy.maxHp}` : 'повержен';
  return addEntry(result.game, 'system', '', `${label}: ${crit ? 'критическое ' : ''}попадание, урон ${damage} (${enemy.name}: ${fate}).`);
};

/** A spell that needs no attack roll. */
export const heroSpell = (game: Game, enemyId: number, skill: Skill, rng?: Rng): Game => {
  const hero = game.heroes[game.activeHero];
  const enemy = game.enemies?.find(e => e.id === enemyId && e.hp > 0);
  if (!hero || !enemy) {
    return game;
  }
  const damage = Math.max(1, rollDice(skill.dice, rng) + (skill.plus ? modifier(hero.abilities[skill.plus]) : 0));
  const result = wound(game, enemy, damage);
  const fate = result.left ? `${result.left}/${enemy.maxHp}` : 'повержен';
  return addEntry(result.game, 'system', '', `${hero.name}: ${skill.name}, урон ${damage} (${enemy.name}: ${fate}).`);
};
