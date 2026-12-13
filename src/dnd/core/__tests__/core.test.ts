import {parseManualRoll, rollAbility} from '../dice';
import {addEntry, applyReply, applyRoll, newGame} from '../engine';
import {buildPrompt, forgotten} from '../prompt';
import {parseReply, visibleText} from '../protocol';
import {applyHp, newHero} from '../rules';
import {chunkStory, findChunk} from '../story';

const party = () => [
  newHero('1', 'Мира', 'Аня', 'Эльф', 'Следопыт', () => 0.5),
  newHero('2', 'Борг', 'Саша', 'Дварф', 'Воин', () => 0.5),
];

describe('dnd core', () => {
  it('rolls abilities inside the 3-18 range and validates typed rolls', () => {
    expect(rollAbility(() => 0)).toBe(3);
    expect(rollAbility(() => 0.999)).toBe(18);
    expect(parseManualRoll(' 17 ', 20)).toBe(17);
    expect(parseManualRoll('21', 20)).toBe(null);
    expect(parseManualRoll('1.5', 20)).toBe(null);
  });

  it('separates narration from commands', () => {
    const reply = parseReply(
      'Дверь скрипит.\n@SAY Звонарь; Уходите!\n@CHECK Мира; ЛОВ; 13; скрытность\n@HP Борг; −4',
    );
    expect(reply.narration).toBe('Дверь скрипит.');
    expect(reply.commands).toEqual([
      {type: 'say', speaker: 'Звонарь', text: 'Уходите!'},
      {type: 'check', hero: 'Мира', ability: 'dex', dc: 13, reason: 'скрытность'},
      {type: 'hp', hero: 'Борг', delta: -4},
    ]);
    expect(visibleText('Темно.\n@CHE')).toBe('Темно.');
  });

  it('asks for a roll, then records it', () => {
    const game = newGame('t', 'hard', 'fair', party(), []);
    const asked = applyReply(game, 'Тихо.\n@CHECK Борга; СИЛ; 12; выбить дверь');
    expect(asked.activeHero).toBe(1);
    expect(asked.pending?.dc).toBe(14);
    expect(asked.turn).toBe(1);
    const rolled = applyRoll(asked, 20)!;
    expect(rolled.result.success).toBe(true);
    expect(rolled.game.pending).toBe(null);
    expect(rolled.game.heroes[1].stats.crits).toBe(1);
  });

  it('passes the turn and keeps places connected', () => {
    let game = newGame('t', 'normal', 'fair', party(), []);
    game = applyReply(game, 'Брод.\n@LOC Брод');
    // The opening scene is not anyone's move.
    expect(game.activeHero).toBe(0);
    game = addEntry(game, 'player', 'Мира', 'иду дальше');
    game = applyReply(game, 'Мельница.\n@LOC Мельница');
    expect(game.places).toEqual([
      {name: 'Брод', from: undefined},
      {name: 'Мельница', from: 'Брод'},
    ]);
  });

  it('does not let a kind master kill a hero', () => {
    const hero = party()[0];
    expect(applyHp(hero, -999, 'deadly', 'kind').hp).toBe(1);
    expect(applyHp(hero, -999, 'deadly', 'strict').hp).toBe(0);
  });

  it('finds the matching story chunk', () => {
    const chunks = chunkStory(
      'У брода стоит старая ива.\n\nВ часовне под водой лежит колокол.',
      40,
    );
    expect(chunks.length).toBe(2);
    expect(findChunk(chunks, 'идём к колоколу в часовню', 0)).toBe(1);
  });

  it('keeps the prompt inside the context window', () => {
    let game = newGame('t', 'normal', 'fair', party(), chunkStory('Слово и дело. '.repeat(2000)));
    for (let i = 0; i < 200; i++) {
      game = addEntry(game, 'player', 'Мира', `Ход номер ${i}: осматриваю стены и пол.`);
    }
    const prompt = buildPrompt(game, 'Продолжи.', 4096);
    expect(prompt.system.length + prompt.user.length).toBeLessThan((4096 - 500) * 2.5);
    expect(prompt.user.includes('Ход номер 199')).toBe(true);
    expect(forgotten(game, prompt.oldestId).length).toBeGreaterThan(0);

    // The next turn starts its log at the same place, so the engine can reuse it.
    const later = buildPrompt(addEntry(game, 'gm', 'Мастер', 'Тихо.'), 'Продолжи.', 4096);
    const reused = prompt.user.indexOf('\n\nГЕРОИ:');
    expect(later.user.slice(0, reused)).toBe(prompt.user.slice(0, reused));
  });
});
