import {buildPrompt} from './prompt';
import type {Message} from './prompt';
import {visibleText} from './protocol';
import type {Game, LogEntry} from './types';

/** New log entries that make a chronicle record worth writing. */
export const CHRONICLE_EVERY = 6;
export const CHRONICLE_TOKENS = 160;

/** Entries not yet in the chronicle, once there are enough of them. */
export const unrecorded = (game: Game): LogEntry[] | null => {
  const last = game.chronicle?.[game.chronicle.length - 1]?.to ?? -1;
  const fresh = game.log.filter(e => e.id > last);
  return fresh.length >= CHRONICLE_EVERY ? fresh : null;
};

/**
 * The same conversation as the game's own request with a different last
 * message, so the engine keeps what it has already read.
 */
export const chroniclePrompt = (
  game: Game,
  fresh: LogEntry[],
  contextTokens: number,
): Message[] => {
  const from = fresh[0].text.replace(/\s+/g, ' ').slice(0, 60);
  return [
    ...buildPrompt(game, contextTokens).slice(0, -1),
    {
      role: 'user',
      content: `(Служебная запись, игроки её не услышат. Игру не продолжай. Запиши для летописи 2–3 коротких предложения о том, что произошло, начиная с момента «${from}»: кто что сделал, что нашли, кого встретили, что пообещали. Прошедшее время, только факты.)`,
    },
  ];
};

export const addChronicle = (game: Game, fresh: LogEntry[], reply: string): Game => {
  const text = visibleText(reply)
    .replace(/^\s*(летопись|запись)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 450);
  if (!text) {
    return game;
  }
  const record = {from: fresh[0].id, to: fresh[fresh.length - 1].id, text};
  return {...game, chronicle: [...(game.chronicle ?? []), record]};
};
