import {roll, Rng} from './dice';
import {addEntry} from './log';
import type {Game, Hero} from './types';

export const isStable = (hero: Hero): boolean => (hero.dying?.ok ?? 0) >= 3;

/**
 * A hero at zero health throws for their life each time their turn comes:
 * three successes and they hold on, three failures and they die, 20 wakes them.
 */
export const deathSave = (game: Game, index: number, rng?: Rng): Game => {
  const hero = game.heroes[index];
  if (!hero || hero.hp > 0 || hero.dead || isStable(hero)) {
    return game;
  }
  const die = roll(20, rng);
  const before = hero.dying ?? {ok: 0, fail: 0};
  const ok = before.ok + (die >= 10 ? 1 : 0);
  const fail = before.fail + (die === 1 ? 2 : die < 10 ? 1 : 0);
  let next: Hero = {...hero, dying: {ok, fail}};
  let outcome = `успехов ${ok} из 3, провалов ${Math.min(fail, 3)} из 3`;
  if (die === 20) {
    next = {...hero, hp: 1, dying: undefined};
    outcome = 'приходит в себя';
  } else if (fail >= 3) {
    next = {...hero, dying: {ok, fail: 3}, dead: true};
    outcome = 'погибает';
  } else if (ok >= 3) {
    outcome = 'состояние стабильно, но без сознания';
  }
  return addEntry(
    {...game, heroes: game.heroes.map((h, i) => (i === index ? next : h))},
    'system',
    '',
    `${hero.name}, спасбросок от смерти: ${die} на кубике — ${outcome}.`,
  );
};
