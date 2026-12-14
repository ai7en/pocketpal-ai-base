import {rest} from '../actions';
import {deathSave} from '../death';
import {addEntry, applyReply, applyRoll, newGame, nextTurn} from '../engine';
import {applyHp, newHero} from '../rules';
import {buy, shopOpen} from '../shop';
import type {Game} from '../types';
import {markRealDie} from '../world';

const party = () => [
  newHero('1', 'Мира', 'Аня', 'Эльф', 'Следопыт', () => 0.5),
  newHero('2', 'Борг', 'Саша', 'Дварф', 'Воин', () => 0.5),
];
const start = (): Game => newGame('t', 'normal', 'fair', party(), []);
const fallen = (): Game => {
  const game = start();
  return {...game, heroes: [game.heroes[0], {...game.heroes[1], hp: 0}]};
};

describe('death saves', () => {
  it('kills after three failures and nothing heals the dead', () => {
    let game = fallen();
    for (let i = 0; i < 3; i++) {
      game = nextTurn(game, () => 0.2);
    }
    expect(game.heroes[1].dead).toBe(true);
    expect(game.activeHero).toBe(0);
    expect(applyHp(game.heroes[1], 10, 'normal', 'fair').hp).toBe(0);
    expect(rest(game).heroes[1].hp).toBe(0);
  });

  it('wakes on a twenty and settles after three successes', () => {
    expect(deathSave(fallen(), 1, () => 0.999).heroes[1].hp).toBe(1);
    let game = fallen();
    for (let i = 0; i < 5; i++) {
      game = deathSave(game, 1, () => 0.6);
    }
    expect(game.heroes[1].dying).toEqual({ok: 3, fail: 0});
    expect(game.log.length).toBe(3);
  });
});

describe('coins and trade', () => {
  it('sells only where there is a trader and only for coins', () => {
    let game = start();
    expect(game.gold).toBe(20);
    expect(shopOpen(game)).toBe(false);
    expect(buy(game, '1', 'Бинты')).toEqual(game);
    game = applyReply(game, 'Лавка старьёвщика.\n@LOC Переулок\n@SHOP\n@GOLD +15');
    expect(game.gold).toBe(35);
    expect(shopOpen(game)).toBe(true);
    game = buy(game, '1', 'Бинты');
    expect(game.gold).toBe(27);
    expect(buy(game, '1', 'Зелье лечения')).toEqual(game);
    game = applyReply(game, 'Дорога.\n@LOC Тракт');
    expect(shopOpen(game)).toBe(false);
  });
});

describe('dice', () => {
  it('notes a roll made with a real die', () => {
    let game = addEntry(start(), 'player', 'Мира', 'бью в дверь');
    game = applyReply(game, 'Дверь.\n@CHECK Мира; СИЛ; 12; выбить дверь');
    const rolled = applyRoll(game, 15)!.game;
    expect(markRealDie(game, rolled).log[rolled.log.length - 1].text).toContain('настоящий кубик');
  });
});
