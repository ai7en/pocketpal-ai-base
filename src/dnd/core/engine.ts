import {addEnemy, advance, endCombat, inCombat} from './combat';
import {deathSave} from './death';
import type {Rng} from './dice';
import {addEntry} from './log';
import {addXp, adjustedDc, applyHp, resolveCheck, clamp, ABILITIES, CheckResult} from './rules';
import {parseReply} from './protocol';
import {consumable} from './skills';
import {findChunk, stems} from './story';
import type {Difficulty, Game, Hero, Length, Loyalty, Plan, Tone} from './types';
import {meetNpc, noticeNpcs, parseAttitude, parseTier} from './world';

export {addEntry};

/** Turns between two moves of the story piece shown to the master. */
const STORY_EVERY = 4;

export const newGame = (
  title: string,
  difficulty: Difficulty,
  loyalty: Loyalty,
  heroes: Hero[],
  story: string[],
  guide: string[] = [],
  plan?: Plan,
  style?: {length: Length; tone: Tone},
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
  length: style?.length ?? 'normal',
  tone: style?.tone ?? 'neutral',
  npcs: plan?.npcs ?? [],
  quests: plan?.goal ? [{title: plan.goal, done: false}] : [],
  scenes: plan?.scenes ?? [],
  scene: 0,
  enemies: [],
  gold: 10 * heroes.length,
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

/**
 * Moves the turn to the next hero who is still standing. The fallen ones
 * passed on the way throw for their lives.
 */
export const nextTurn = (game: Game, rng?: Rng): Game => {
  const n = game.heroes.length;
  let next = game;
  for (let step = 1; step <= n; step++) {
    const i = (game.activeHero + step) % n;
    next = deathSave(next, i, rng);
    if (next.heroes[i].hp > 0) {
      return {...next, activeHero: i, turn: game.turn + 1};
    }
  }
  return {...next, turn: game.turn + 1};
};

/** Puts a model reply into the game. All numbers are computed here. */
export const applyReply = (game: Game, raw: string): Game => {
  const {narration, commands} = parseReply(raw);
  // What the app has already counted must not be counted again.
  const counted = !!game.resolved;
  const fighting = inCombat(game);
  let next: Game = {...game, pending: null, rolled: false, resolved: undefined};
  const mayCheck = game.acted && !game.rolled && !counted;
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
      if (findHero(heroes, command.speaker) < 0) {
        next = {...next, npcs: meetNpc(next.npcs ?? [], command.speaker)};
      }
      continue;
    }
    if (command.type === 'place') {
      const known = next.places.some(p => p.name.toLowerCase() === command.name.toLowerCase());
      const here = command.name.toLowerCase();
      next = {
        ...next,
        places: known
          ? next.places.map(p =>
              p.name.toLowerCase() === here && p.unvisited
                ? {...p, unvisited: false, from: next.location || p.from}
                : p,
            )
          : [...next.places, {name: command.name, from: next.location || undefined}],
        location: next.places.find(p => p.name.toLowerCase() === here)?.name ?? command.name,
      };
      continue;
    }
    if (command.type === 'fact') {
      if (!next.facts.includes(command.text)) {
        next = {...next, facts: [...next.facts, command.text].slice(-20)};
      }
      continue;
    }
    if (command.type === 'path') {
      const known = next.places.some(p => p.name.toLowerCase() === command.name.toLowerCase());
      if (!known) {
        const place = {name: command.name, from: next.location || undefined, unvisited: true};
        next = {...next, places: [...next.places, place]};
      }
      continue;
    }
    if (command.type === 'npc') {
      if (findHero(heroes, command.name) < 0) {
        const attitude = command.attitude ? parseAttitude(command.attitude) : undefined;
        next = {...next, npcs: meetNpc(next.npcs ?? [], command.name, command.about, attitude)};
      }
      continue;
    }
    if (command.type === 'quest') {
      const quests = next.quests ?? [];
      const wanted = stems(command.title);
      // The master rarely repeats a title word for word.
      const at = quests.findIndex(q => {
        const words = new Set(stems(q.title));
        return wanted.filter(w => words.has(w)).length >= Math.max(1, Math.ceil(wanted.length * 0.6));
      });
      if (command.done && at >= 0 && !quests[at].done) {
        next = {...next, quests: quests.map((q, k) => (k === at ? {...q, done: true} : q))};
        next = addEntry(next, 'system', '', `Задание выполнено: ${quests[at].title}`);
      } else if (!command.done && at < 0) {
        next = {...next, quests: [...quests, {title: command.title, done: false}].slice(-12)};
        next = addEntry(next, 'system', '', `Новое задание: ${command.title}`);
      }
      continue;
    }
    if (command.type === 'gold') {
      // Loot from a fight is already counted by the app.
      if (!counted) {
        const before = next.gold ?? 0;
        const gold = Math.max(0, before + clamp(command.delta, -200, 200));
        if (gold !== before) {
          next = {...next, gold};
          next = addEntry(next, 'system', '', `Монеты отряда: ${gold > before ? '+' : ''}${gold - before} (всего ${gold})`);
        }
      }
      continue;
    }
    if (command.type === 'shop') {
      next = {...next, shop: next.location};
      continue;
    }
    if (command.type === 'scene') {
      const scene = (next.scene ?? 0) + 1;
      if (next.scenes && scene < next.scenes.length) {
        next = {...next, scene, storyPos: next.scenes[scene].chunk};
      }
      continue;
    }
    if (command.type === 'enemy') {
      if (game.resolved !== 'fight') {
        next = addEnemy({...next, heroes}, command.name, parseTier(command.tier));
        heroes.splice(0, heroes.length, ...next.heroes);
      }
      continue;
    }
    if (command.type === 'endfight') {
      if (!counted && inCombat(next)) {
        next = addEntry(endCombat(next), 'system', '', 'Бой окончен.');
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
      // In a fight damage comes from the dice, not from the story.
      if (counted || fighting) {
        continue;
      }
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
      const same = (x: string) => x.toLowerCase() === command.item.toLowerCase();
      let items = hero.items;
      if (command.remove) {
        const at = items.findIndex(same);
        items = items.filter((_, k) => k !== at);
      } else if (consumable(command.item) || !items.some(same)) {
        // Potions and the like can be carried more than once.
        items = [...items, command.item].slice(-30);
      }
      heroes[i] = {...hero, items};
    }
  }
  next = {...next, heroes, npcs: noticeNpcs(next.npcs ?? [], narration)};
  const query = `${next.location} ${narration}`;
  // The piece of the story sits in the start of the request, so moving it
  // makes the engine read everything again. Let it move only now and then.
  if (next.turn - (next.storyMoved ?? -STORY_EVERY) >= STORY_EVERY) {
    const pos = findChunk(next.story, query, next.storyPos);
    next = pos === next.storyPos ? next : {...next, storyPos: pos, storyMoved: next.turn};
  }
  if (next.pending || !next.acted || next.log.length === game.log.length) {
    return next;
  }
  if (fighting) {
    return advance({...next, acted: false});
  }
  // A fight that has just begun already chose who moves first.
  return inCombat(next) ? {...next, acted: false} : nextTurn({...next, acted: false});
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
