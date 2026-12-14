import {addXp, adjustedDc, applyHp, resolveCheck, clamp, ABILITIES, CheckResult} from './rules';
import {parseReply} from './protocol';
import {findChunk} from './story';
import type {Difficulty, Game, Hero, LogEntry, Loyalty} from './types';

export const newGame = (
  title: string,
  difficulty: Difficulty,
  loyalty: Loyalty,
  heroes: Hero[],
  story: string[],
  guide: string[] = [],
): Game => ({
  title,
  difficulty,
  loyalty,
  heroes,
  activeHero: 0,
  turn: 1,
  acted: false,
  log: [],
  nextId: 1,
  pending: null,
  places: [],
  location: '',
  facts: [],
  story,
  storyPos: 0,
  guide,
});

export const addEntry = (
  game: Game,
  kind: LogEntry['kind'],
  speaker: string,
  text: string,
): Game => ({
  ...game,
  log: [...game.log, {id: game.nextId, kind, speaker, text}],
  acted: game.acted || kind === 'player',
  rolled: kind === 'player' ? false : game.rolled,
  nextId: game.nextId + 1,
});

const findHero = (heroes: Hero[], name: string): number => {
  const wanted = name.trim().toLowerCase();
  const exact = heroes.findIndex(h => h.name.toLowerCase() === wanted);
  if (exact >= 0) {
    return exact;
  }
  // Russian names change their ending with the case: "Мира" / "Миру".
  const stem = wanted.slice(0, Math.max(3, wanted.length - 2));
  return heroes.findIndex(h => h.name.toLowerCase().startsWith(stem));
};

/** Moves the turn to the next hero who is still standing. */
export const nextTurn = (game: Game): Game => {
  const n = game.heroes.length;
  for (let step = 1; step <= n; step++) {
    const i = (game.activeHero + step) % n;
    if (game.heroes[i].hp > 0) {
      return {...game, activeHero: i, turn: game.turn + 1};
    }
  }
  return {...game, turn: game.turn + 1};
};

/** Puts a model reply into the game. All numbers are computed here. */
export const applyReply = (game: Game, raw: string): Game => {
  const {narration, commands} = parseReply(raw);
  let next: Game = {...game, pending: null, rolled: false};
  const mayCheck = game.acted && !game.rolled;
  const asksCheck =
    mayCheck &&
    commands.some(c => {
      const i = c.type === 'check' ? findHero(game.heroes, c.hero) : -1;
      return i >= 0 && game.heroes[i].hp > 0;
    });
  // A question next to a die request reads as two different demands.
  const told = asksCheck
    ? narration.replace(/(^|[.!…»]\s+)[^.!?…\n]*\?\s*$/, '$1').trim()
    : narration;
  if (told) {
    next = addEntry(next, 'gm', 'Мастер', told);
  }
  const heroes = [...next.heroes];
  for (const command of commands) {
    if (command.type === 'say') {
      next = addEntry(next, 'say', command.speaker, command.text);
      continue;
    }
    if (command.type === 'place') {
      const known = next.places.some(p => p.name.toLowerCase() === command.name.toLowerCase());
      next = {
        ...next,
        places: known
          ? next.places
          : [...next.places, {name: command.name, from: next.location || undefined}],
        location: command.name,
      };
      continue;
    }
    if (command.type === 'fact') {
      if (!next.facts.includes(command.text)) {
        next = {...next, facts: [...next.facts, command.text].slice(-20)};
      }
      continue;
    }
    const i = findHero(heroes, command.hero);
    if (i < 0) {
      continue;
    }
    const hero = heroes[i];
    if (command.type === 'check') {
      if (mayCheck && !next.pending && hero.hp > 0) {
        next = {
          ...next,
          activeHero: i,
          pending: {
            heroId: hero.id,
            ability: command.ability,
            dc: adjustedDc(command.dc, next.difficulty),
            reason: command.reason,
          },
        };
      }
    } else if (command.type === 'hp') {
      heroes[i] = applyHp(hero, command.delta, next.difficulty, next.loyalty);
      const change = heroes[i].hp - hero.hp;
      if (change !== 0) {
        next = addEntry(
          next,
          'system',
          '',
          `${hero.name}: ${change > 0 ? '+' : ''}${change} здоровья (${heroes[i].hp}/${heroes[i].maxHp})`,
        );
      }
    } else if (command.type === 'xp') {
      heroes[i] = addXp(hero, command.amount);
    } else {
      const items = hero.items.filter(x => x.toLowerCase() !== command.item.toLowerCase());
      heroes[i] = {...hero, items: command.remove ? items : [...items, command.item]};
    }
  }
  next = {...next, heroes};
  const query = `${next.location} ${narration}`;
  next = {...next, storyPos: findChunk(next.story, query, next.storyPos)};
  if (next.pending || !next.acted || next.log.length === game.log.length) {
    return next;
  }
  return nextTurn({...next, acted: false});
};

/** Records a die result for the pending check. */
export const applyRoll = (game: Game, die: number): {game: Game; result: CheckResult} | null => {
  const check = game.pending;
  const i = game.heroes.findIndex(h => h.id === check?.heroId);
  if (!check || i < 0) {
    return null;
  }
  const value = clamp(Math.trunc(die), 1, 20);
  const hero = game.heroes[i];
  const result = resolveCheck(hero, check, value);
  const heroes = [...game.heroes];
  heroes[i] = {
    ...hero,
    stats: {
      ...hero.stats,
      rolls: hero.stats.rolls + 1,
      successes: hero.stats.successes + (result.success ? 1 : 0),
      crits: hero.stats.crits + (result.critical === 'hit' ? 1 : 0),
      fumbles: hero.stats.fumbles + (result.critical === 'miss' ? 1 : 0),
    },
  };
  const ability = ABILITIES.find(a => a.key === check.ability)?.name ?? '';
  const verdict =
    result.critical === 'hit'
      ? 'критический успех'
      : result.critical === 'miss'
        ? 'критический провал'
        : result.success
          ? 'успех'
          : 'провал';
  const text = `${hero.name}, ${check.reason} (${ability}): ${value} на кубике, итог ${result.total} против ${check.dc} — ${verdict}`;
  const after = addEntry({...game, heroes, pending: null}, 'system', '', text);
  return {game: {...after, rolled: true}, result};
};
