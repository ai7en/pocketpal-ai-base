import {inCombat} from './combat';
import {addEntry} from './log';
import type {Game} from './types';

export const WARES: {name: string; price: number}[] = [
  {name: 'Зелье лечения', price: 50},
  {name: 'Бинты', price: 8},
  {name: 'Еда в дорогу', price: 3},
  {name: 'Факел', price: 2},
  {name: 'Верёвка', price: 5},
  {name: 'Стрелы', price: 4},
];

const TRADE = /лавк|рынок|базар|торгов|кузн/i;

/** Buying is possible only where the story has a trader. */
export const shopOpen = (game: Game): boolean =>
  !inCombat(game) && !game.pending && (game.shop === game.location || TRADE.test(game.location));

export const buy = (game: Game, heroId: string, ware: string): Game => {
  const item = WARES.find(w => w.name === ware);
  const hero = game.heroes.find(h => h.id === heroId);
  const gold = game.gold ?? 0;
  if (!item || !hero || hero.dead || !shopOpen(game) || gold < item.price || hero.items.length >= 30) {
    return game;
  }
  const heroes = game.heroes.map(h => (h.id === heroId ? {...h, items: [...h.items, item.name]} : h));
  return addEntry(
    {...game, heroes, gold: gold - item.price},
    'system',
    '',
    `${hero.name} покупает: ${item.name} за ${item.price} монет.`,
  );
};
