import {attack, canRest, choosePerk, rest, skillsLeft, consumeItem, castSkill} from '../actions';
import {addEnemy, advance, inCombat} from '../combat';
import {addEntry, applyReply, newGame} from '../engine';
import {ADVENTURES, READY_HEROES} from '../presets';
import {turnTask} from '../prompt';
import {addXp, CLASSES, newHero, RACES} from '../rules';
import {chunkStory} from '../story';
import type {Game} from '../types';
import {addAnalysis, analysisParts, emptyPlan, exportText, isRepeat} from '../world';

const party = () => [
  newHero('1', 'Мира', 'Аня', 'Эльф', 'Следопыт', () => 0.5),
  newHero('2', 'Севера', 'Саша', 'Человек', 'Жрец', () => 0.5),
];
const start = (): Game => newGame('t', 'normal', 'fair', party(), []);
const high = () => 0.99;
const low = () => 0;

describe('combat', () => {
  it('starts from a command and keeps the turn order', () => {
    let game = addEntry(start(), 'player', 'Мира', 'иду в пещеру');
    game = applyReply(game, 'Из тьмы выходят гоблины.\n@ENEMY Гоблин; слабый\n@ENEMY Гоблин; слабый\n@HP Мира; -5');
    expect(inCombat(game)).toBe(true);
    expect(game.enemies!.map(e => e.name)).toEqual(['Гоблин', 'Гоблин 2']);
    expect(game.order!.length).toBe(4);
    expect(game.order![game.slot!]).toBe(`h:${game.heroes[game.activeHero].id}`);
  });

  it('settles attacks itself and ends with experience', () => {
    let game = addEnemy(start(), 'Гоблин', 'weak', low);
    const who = game.activeHero;
    game = attack(game, 1, 20, high);
    expect(inCombat(game)).toBe(false);
    expect(game.heroes[who].stats.crits).toBe(1);
    expect(game.heroes[0].xp).toBe(25);
    expect(game.resolved).toBe('fight');
    expect(turnTask(game)).toContain('чем закончилась схватка');
    // The story about it cannot hurt anyone a second time.
    const after = applyReply(game, 'Гоблин падает.\n@HP Мира; -5\n@ENEMY Волк; средний');
    expect(after.heroes[0].hp).toBe(game.heroes[0].hp);
    expect(inCombat(after)).toBe(false);
  });

  it('lets enemies answer and skills run out', () => {
    let game = addEnemy(start(), 'Огр', 'boss', low);
    game = {...game, activeHero: 1, slot: game.order!.indexOf('h:2')};
    const hurt = {...game, heroes: [{...game.heroes[0], hp: 1}, game.heroes[1]]};
    const healed = castSkill(hurt, '2', 'cure', {heroId: '1'}, low);
    expect(healed.heroes[0].stats.healed).toBeGreaterThan(0);
    expect(skillsLeft(healed.heroes[1]).find(x => x.skill.id === 'cure')!.left).toBe(2);
    expect(healed.log.length).toBeGreaterThan(hurt.log.length);
    // Not this hero's turn: nothing happens.
    expect(castSkill({...hurt, activeHero: 0}, '2', 'cure', {heroId: '1'})).toEqual({...hurt, activeHero: 0});
    expect(advance(start())).toEqual(start());
  });

  it('spends one potion and limits rests', () => {
    let game = start();
    game = applyReply(game, 'Сундук.\n@ITEM Мира; +Зелье лечения\n@ITEM Мира; +Зелье лечения');
    expect(game.heroes[0].items.filter(i => i === 'Зелье лечения').length).toBe(2);
    game = {...game, heroes: [{...game.heroes[0], hp: 1}, game.heroes[1]]};
    game = consumeItem(game, '1', 'Зелье лечения', low);
    expect(game.heroes[0].hp).toBe(5);
    expect(game.heroes[0].items.filter(i => i === 'Зелье лечения').length).toBe(1);
    expect(canRest(game)).toBe(true);
    game = rest(game);
    expect(game.resolved).toBe('rest');
    expect(canRest(game)).toBe(false);
  });

  it('offers a choice on a new level', () => {
    const hero = addXp(party()[0], 500);
    expect(hero.perks).toBe(1);
    const stronger = choosePerk(hero, 'dex');
    expect(stronger.abilities.dex).toBe(hero.abilities.dex + 1);
    expect(choosePerk(stronger, 'hp')).toEqual(stronger);
  });
});

describe('world', () => {
  it('tracks quests, characters and places not yet visited', () => {
    let game = start();
    game = applyReply(game, 'Площадь.\n@LOC Площадь\n@NPC Агата; староста; друг\n@QUEST Найти пропавших жителей\n@PATH Мельница');
    expect(game.npcs![0].attitude).toBe('friend');
    expect(game.places[1].unvisited).toBe(true);
    game = applyReply(game, 'Вот они.\n@DONE найти пропавших\n@LOC Мельница');
    expect(game.quests![0].done).toBe(true);
    expect(game.places.length).toBe(2);
    expect(game.places[1].unvisited).toBe(false);
  });

  it('reads a plan from the story and hides characters until met', () => {
    const story = chunkStory(ADVENTURES[0].story);
    expect(analysisParts(story).length).toBeGreaterThan(0);
    const plan = addAnalysis(emptyPlan(), 'ЦЕЛЬ: спасти деревню\n- СЦЕНА: Брод — следы\nПЕРСОНАЖ: Ефим — паромщик — нейтрален\nлишнее', 0);
    expect(plan.goal).toBe('спасти деревню');
    expect(plan.scenes.length).toBe(1);
    expect(plan.npcs[0].met).toBe(false);
    let game = newGame('t', 'normal', 'fair', party(), story, [], plan);
    game = applyReply(game, 'У воды сидит Ефим.\n@SCENE');
    expect(game.npcs![0].met).toBe(true);
    expect(game.scene).toBe(0);
  });

  it('notices a repeated answer and exports the game', () => {
    const text = 'Старая дверь медленно открывается и за ней видна тёмная лестница вниз в подвал мельницы';
    const game = applyReply(start(), text);
    expect(isRepeat(game, text)).toBe(true);
    expect(isRepeat(game, 'Крыса пробегает под ногами, роняя кувшин с полки, и слышится чей-то кашель наверху')).toBe(false);
    expect(exportText(game)).toContain('лестница');
  });

  it('ships adventures and heroes that are consistent', () => {
    for (const adventure of ADVENTURES) {
      const chunks = chunkStory(adventure.story).length;
      expect(adventure.plan.scenes.every(s => s.chunk < chunks)).toBe(true);
    }
    for (const hero of READY_HEROES) {
      expect(RACES.includes(hero.race) && CLASSES.some(c => c.name === hero.heroClass)).toBe(true);
    }
  });
});

describe('story piece', () => {
  it('stays put between moves so that the request start is stable', () => {
    const story = ['Лес и тропа.', 'Подвал мельницы и крысы.', 'Часовня и колокол.'];
    let game = newGame('t', 'normal', 'fair', party(), story);
    game = {...game, turn: 1, storyMoved: 0};
    const moved = applyReply(game, 'Колокол звонит в часовне.\n@LOC Часовня');
    expect(moved.storyPos).toBe(game.storyPos);
    const later = applyReply({...game, turn: 4}, 'Колокол звонит в часовне.\n@LOC Часовня');
    expect(later.storyPos).toBe(2);
    expect(later.storyMoved).toBe(4);
  });
});
