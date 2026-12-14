import type {Game, LogEntry} from './types';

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
  resolved: kind === 'player' ? undefined : game.resolved,
  nextId: game.nextId + 1,
});
