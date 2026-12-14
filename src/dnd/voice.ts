import {getEngine, SUPERTONIC_VOICES} from '../services/tts';
import type {Voice} from '../services/tts';
import type {LogEntry} from './core/types';

export const DEFAULT_NARRATOR = 'M3';

export interface VoiceChoice {
  narrator: string;
  /** Voice id by character name; others are picked by the name. */
  npcs: Record<string, string>;
}

let generation = 0;
let queue: Promise<void> = Promise.resolve();

const hash = (text: string): number =>
  [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The narrator keeps one voice; every other character gets their own. */
const pick = (voices: Voice[], entry: LogEntry, choice: VoiceChoice): Voice => {
  const narrator = voices.find(v => v.id === choice.narrator) ?? voices[0];
  if (entry.kind !== 'say') {
    return narrator;
  }
  const chosen = voices.find(v => v.id === choice.npcs[entry.speaker]);
  const others = voices.filter(v => v !== narrator);
  return chosen ?? (others.length ? others[hash(entry.speaker) % others.length] : narrator);
};

const speak = async (entries: LogEntry[], mine: number, choice: VoiceChoice): Promise<void> => {
  const supertonic = getEngine('supertonic');
  const neural = await supertonic.isInstalled();
  const engine = neural ? supertonic : getEngine('system');
  const voices = neural
    ? SUPERTONIC_VOICES
    : (await engine.getVoices()).filter(v => v.language?.toLowerCase().startsWith('ru'));
  if (voices.length === 0) {
    return;
  }
  for (const entry of entries) {
    if (mine !== generation) {
      return;
    }
    const text = entry.text.replace(/[*_#`«»]/g, '');
    const voice = pick(voices, entry, choice);
    await (engine.play as (t: string, v: Voice, o?: {language: string}) => Promise<void>).call(
      engine,
      text,
      voice,
      neural ? {language: 'ru'} : undefined,
    );
  }
};

export const speakEntries = (
  entries: LogEntry[],
  choice: VoiceChoice = {narrator: DEFAULT_NARRATOR, npcs: {}},
): void => {
  const mine = generation;
  const spoken = entries.filter(e => e.kind === 'gm' || e.kind === 'say');
  queue = queue
    .then(() => speak(spoken, mine, choice))
    .catch(error => console.warn('[dnd] speech failed', error));
};

export const stopSpeaking = (): void => {
  generation++;
  queue = Promise.resolve();
  for (const id of ['supertonic', 'system'] as const) {
    getEngine(id)
      .stop()
      .catch(() => {});
  }
};
