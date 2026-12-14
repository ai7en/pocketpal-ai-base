import {parseManualRoll, rollAbility} from '../dice';
import {addEntry, applyReply, applyRoll, newGame} from '../engine';
import {buildPrompt} from '../prompt';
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
    const game = addEntry(newGame('t', 'hard', 'fair', party(), []), 'player', 'Мира', 'бью в дверь');
    const asked = applyReply(game, 'Тихо.\n@CHECK Борга; СИЛ; 12; выбить дверь');
    expect(asked.activeHero).toBe(1);
    expect(asked.pending?.dc).toBe(14);
    expect(asked.turn).toBe(1);
    const rolled = applyRoll(asked, 20)!;
    expect(rolled.result.success).toBe(true);
    expect(rolled.game.pending).toBe(null);
    expect(rolled.game.heroes[1].stats.crits).toBe(1);
    // The answer to a roll cannot ask for another one.
    expect(applyReply(rolled.game, 'Готово.\n@CHECK Борг; СИЛ; 12; ещё раз').pending).toBe(null);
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

  it('ignores a check copied from the instructions and drops the question', () => {
    const copied = parseReply('@CHECK Мира; СИЛ|ЛОВ|ТЕЛ; сложность 8–18; что проверяем');
    expect(copied.commands).toEqual([]);
    let game = addEntry(newGame('t', 'normal', 'fair', party(), []), 'player', 'Мира', 'прыгаю');
    game = applyReply(game, 'Провал широк. Что ты делаешь?\n@CHECK Мира; ЛОВ; 12; прыжок');
    expect(game.log[game.log.length - 1].text).toBe('Провал широк.');
    // No check on the opening scene: nobody has done anything yet.
    const opening = newGame('t', 'normal', 'fair', party(), []);
    expect(applyReply(opening, 'Утро.\n@CHECK Мира; ЛОВ; 12; встать').pending).toBe(null);
  });

  it('sends chat turns with the latest action last and fits the window', () => {
    let game = newGame('t', 'normal', 'fair', party(), chunkStory('Слово и дело. '.repeat(2000)));
    game = applyReply(game, 'Вы у брода.');
    for (let i = 0; i < 100; i++) {
      game = addEntry(game, 'player', 'Мира', `Ход номер ${i}: осматриваю стены и пол.`);
      game = addEntry(game, 'gm', 'Мастер', 'За стеной что-то скрипит, и пыль сыплется с потолка.');
    }
    game = addEntry(game, 'player', 'Мира', 'открываю люк');
    const messages = buildPrompt(game, 4096);
    const size = messages.reduce((n, m) => n + m.content.length, 0);
    expect(size).toBeLessThan((4096 - 500) * 2.5);
    expect(messages[0].role).toBe('system');
    expect(messages[1].role).toBe('user');
    messages.slice(2).forEach((m, i) => expect(m.role === messages[i + 1].role).toBe(false));
    const last = messages[messages.length - 1].content;
    expect(last.startsWith('Мира: открываю люк')).toBe(true);
    expect(last.includes('Ответь, что происходит')).toBe(true);

    // The next turn keeps the same beginning, so the engine can reuse it.
    const later = buildPrompt(addEntry(game, 'gm', 'Мастер', 'Тихо.'), 4096);
    expect(later.slice(0, 6)).toEqual(messages.slice(0, 6));
  });

  it('gives the master the instructions of the players', () => {
    const short = newGame('t', 'normal', 'fair', party(), [], ['Без смертей.']);
    expect(buildPrompt(short, 4096)[0].content.includes('Без смертей.')).toBe(true);
    const book = ['Общие правила. '.repeat(400), 'Плавание под водой требует проверки.'];
    let long = newGame('t', 'normal', 'fair', party(), [], book);
    long = addEntry(long, 'player', 'Мира', 'начинаю плавание под водой');
    const messages = buildPrompt(long, 4096);
    expect(messages[messages.length - 1].content.includes('Из правил:')).toBe(true);
  });
});
